import asyncio
import json
import logging
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, HttpUrl

from app.core.config import settings
from app.services.ai_service import AIService
from app.services.dependency_analyzer import DependencyAnalyzer
from app.services.enhanced_git_service import EnhancedGitAnalyzer, SUPPORTED_EXTENSIONS
from app.utils.security import (
    RepoCloneError,
    RepoCloneTimeoutError,
    RepoValidationError,
    sanitize_error_message,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/analyze", tags=["Repository Analysis"])
_analysis_semaphore = asyncio.Semaphore(settings.MAX_CONCURRENT_ANALYSES)


class AnalyzeRequest(BaseModel):
    repository_url: HttpUrl
    analysis_type: Literal["dependencies", "structure", "full"] = "dependencies"
    include_tests: bool = False
    max_depth: int = Field(default=3, ge=1, le=10)
    custom_instructions: Optional[str] = Field(default=None, max_length=1000)


class AnalyzeResponse(BaseModel):
    status: str
    message: str
    mermaid_diagram: Optional[str] = None
    business_flow_diagram: Optional[str] = None
    repository_overview: Optional[Dict[str, Any]] = None
    ai_analysis_insight: Optional[Dict[str, Any]] = None
    ai_recommendations: Optional[Dict[str, Any]] = None
    analysis_summary: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


def _build_slim_folder_summaries(main_folders: list) -> list:
    """Return compact folder metadata without huge per-file arrays in SSE payloads."""
    summaries = []
    for folder in main_folders[:30]:
        summaries.append(
            {
                "name": folder.get("name"),
                "path": folder.get("path"),
                "type": folder.get("type", "general"),
                "file_count": folder.get("file_count", 0),
                "total_size": folder.get("total_size", 0),
                "languages": folder.get("languages", {}),
                "entry_points": (folder.get("entry_points") or [])[:5],
            }
        )
    return summaries


def _build_analysis_summary(repo_data: Dict[str, Any], dependencies: Dict[str, Any], include_extended: bool = False) -> Dict[str, Any]:
    summary: Dict[str, Any] = {
        "total_files": repo_data.get("total_files", len(repo_data.get("files", []))),
        "languages": repo_data.get("languages", {}),
        "dependencies_found": len(dependencies.get("nodes", [])),
        "relationships": len(dependencies.get("edges", [])),
        "internal_edges": dependencies.get("internal_edges_count", 0),
        "external_packages": len(dependencies.get("external_dependencies", [])),
        "repository_info": repo_data.get("repository_info", {}),
        "top_external_packages": (dependencies.get("top_external_packages") or [])[:20],
        "manifest_dependencies": repo_data.get("dependencies_summary", {}),
    }
    if include_extended:
        summary["main_folders"] = _build_slim_folder_summaries(repo_data.get("main_folders", []))
        summary["folder_structure"] = dependencies.get("folder_structure", {})
        summary["inter_folder_dependencies"] = (dependencies.get("inter_folder_dependencies") or [])[:50]
        summary["folder_dependency_matrix"] = dependencies.get("folder_dependency_matrix", {})
    return summary


def _sse_event(payload: Dict[str, Any]) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def _build_completion_message(ai_service: AIService, outputs: list) -> str:
    if not ai_service.configured:
        return "Repository analyzed successfully (structural fallback mode — no AI API key configured)."
    fallbacks = sum(1 for item in outputs if isinstance(item, dict) and item.get("metadata", {}).get("is_fallback"))
    if fallbacks == len(outputs):
        return "Repository analyzed successfully, but AI generation fell back to structural output due to API limits or errors."
    if fallbacks > 0:
        return "Repository analyzed successfully with partial AI fallback."
    return "Analysis completed successfully."


@router.post("/repository", response_model=AnalyzeResponse)
async def analyze_repository(request: AnalyzeRequest):
    """Analyze a public Git repository and return full structured results."""
    async with _analysis_semaphore:
        try:
            git_analyzer = EnhancedGitAnalyzer()
            dependency_analyzer = DependencyAnalyzer()
            ai_service = AIService()

            repo_data = await git_analyzer.analyze_repository(str(request.repository_url))
            dependencies = await dependency_analyzer.analyze_dependencies(
                repo_data,
                analysis_type=request.analysis_type,
                include_tests=request.include_tests,
                max_depth=request.max_depth,
            )
            # Strip raw source text before any further processing or serialization
            repo_data.pop("_file_contents", None)

            (
                mermaid_diagram,
                business_flow_result,
                repository_overview_result,
                ai_analysis_result,
                ai_recommendations_result,
            ) = await asyncio.gather(
                ai_service.generate_mermaid_diagram_async(
                    dependencies, repo_data, custom_instructions=request.custom_instructions
                ),
                ai_service.generate_business_flow_diagram_async(repo_data, dependencies),
                ai_service.generate_repository_overview_async(repo_data, dependencies),
                ai_service.generate_ai_analysis_insight_async(repo_data, dependencies),
                ai_service.generate_ai_recommendations_async(repo_data, dependencies),
            )

            message = _build_completion_message(
                ai_service,
                [
                    business_flow_result,
                    repository_overview_result,
                    ai_analysis_result,
                    ai_recommendations_result,
                ],
            )

            return AnalyzeResponse(
                status="success",
                message=message,
                mermaid_diagram=mermaid_diagram,
                business_flow_diagram=business_flow_result.get("mermaid_code", ""),
                repository_overview=repository_overview_result,
                ai_analysis_insight=ai_analysis_result,
                ai_recommendations=ai_recommendations_result,
                analysis_summary=_build_analysis_summary(repo_data, dependencies, include_extended=True),
            )

        except RepoValidationError as exc:
            raise HTTPException(status_code=400, detail=sanitize_error_message(exc)) from exc
        except RepoCloneTimeoutError as exc:
            raise HTTPException(status_code=504, detail=sanitize_error_message(exc)) from exc
        except RepoCloneError as exc:
            raise HTTPException(status_code=502, detail=sanitize_error_message(exc)) from exc
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("Unhandled error analyzing repository")
            raise HTTPException(status_code=500, detail=sanitize_error_message(exc, "Failed to analyze repository.")) from exc


@router.post("/stream")
async def analyze_repository_stream(request: AnalyzeRequest):
    """Stream real-time repository analysis lifecycle events via POST-based Server-Sent Events."""

    async def event_generator():
        async with _analysis_semaphore:
            try:
                yield _sse_event({"status": "started", "message": "Initializing analysis..."})

                git_analyzer = EnhancedGitAnalyzer()
                dependency_analyzer = DependencyAnalyzer()
                ai_service = AIService()

                yield _sse_event({"status": "cloning", "message": "Cloning repository (shallow clone)..."})
                repo_data = await git_analyzer.analyze_repository(str(request.repository_url))

                files_count = repo_data.get("total_files", len(repo_data.get("files", [])))
                yield _sse_event(
                    {"status": "cloned", "message": f"Repository cloned. Scanned {files_count} files."}
                )

                yield _sse_event({"status": "analyzing", "message": "Extracting imports and dependencies..."})
                dependencies = await dependency_analyzer.analyze_dependencies(
                    repo_data,
                    analysis_type=request.analysis_type,
                    include_tests=request.include_tests,
                    max_depth=request.max_depth,
                )
                repo_data.pop("_file_contents", None)

                nodes_count = len(dependencies.get("nodes", []))
                edges_count = len(dependencies.get("edges", []))
                yield _sse_event(
                    {
                        "status": "dependencies_found",
                        "message": f"Mapped {nodes_count} components and {edges_count} relationships.",
                    }
                )

                yield _sse_event({"status": "generating", "message": "Generating dependency diagram..."})
                mermaid_diagram = await ai_service.generate_mermaid_diagram_async(
                    dependencies, repo_data, custom_instructions=request.custom_instructions
                )

                yield _sse_event({"status": "generating_business", "message": "Generating workflow diagram..."})
                business_flow_result = await ai_service.generate_business_flow_diagram_async(
                    repo_data, dependencies
                )

                yield _sse_event({"status": "generating_overview", "message": "Generating repository overview..."})
                repository_overview_result = await ai_service.generate_repository_overview_async(
                    repo_data, dependencies
                )

                yield _sse_event({"status": "generating_insight", "message": "Generating analysis insights..."})
                ai_analysis_result = await ai_service.generate_ai_analysis_insight_async(
                    repo_data, dependencies
                )

                yield _sse_event(
                    {"status": "generating_recommendations", "message": "Generating recommendations..."}
                )
                ai_recommendations_result = await ai_service.generate_ai_recommendations_async(
                    repo_data, dependencies
                )

                message = _build_completion_message(
                    ai_service,
                    [
                        business_flow_result,
                        repository_overview_result,
                        ai_analysis_result,
                        ai_recommendations_result,
                    ],
                )

                payload: Dict[str, Any] = {
                    "status": "complete",
                    "message": message,
                    "mermaid_diagram": mermaid_diagram,
                    "business_flow_diagram": business_flow_result.get("mermaid_code", ""),
                    "repository_overview": repository_overview_result,
                    "ai_analysis_insight": ai_analysis_result,
                    "ai_recommendations": ai_recommendations_result,
                    "analysis_summary": _build_analysis_summary(repo_data, dependencies, include_extended=True),
                }
                yield _sse_event(payload)

            except Exception as exc:
                logger.warning("Stream analysis failed: %s", exc)
                yield _sse_event(
                    {
                        "status": "error",
                        "error": sanitize_error_message(exc, "Failed to analyze repository."),
                    }
                )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/languages")
async def get_supported_languages():
    """Return all programming languages recognized by the analyzer."""
    excluded_non_code = {"JSON", "YAML", "XML", "Markdown", "HTML", "CSS", "SCSS", "SASS", "TOML"}
    languages = sorted(
        {lang for lang in SUPPORTED_EXTENSIONS.values() if lang not in excluded_non_code}
    )
    return {"languages": languages}
