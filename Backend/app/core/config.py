import os
from typing import List
from dotenv import load_dotenv

load_dotenv()


def _parse_bool(value: str, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_int(value: str, default: int) -> int:
    try:
        return int(value) if value is not None else default
    except (TypeError, ValueError):
        return default


def _parse_csv(value: str, default: List[str]) -> List[str]:
    if not value:
        return list(default)
    return [item.strip() for item in value.split(",") if item.strip()]


class Settings:
    PROJECT_NAME: str = "Archonix"
    VERSION: str = "1.1.0"
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

    # Azure OpenAI (Primary)
    AZURE_OPENAI_API_KEY: str = os.getenv("AZURE_OPENAI_API_KEY", "").strip()
    AZURE_OPENAI_ENDPOINT: str = os.getenv("AZURE_OPENAI_ENDPOINT", "").strip()
    OPENAI_API_VERSION: str = os.getenv("OPENAI_API_VERSION", "2024-02-15-preview").strip()
    AZURE_OPENAI_DEPLOYMENT: str = os.getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o").strip()

    # Standard OpenAI (Fallback)
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "").strip()
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o").strip()

    # AI reliability limits
    AI_REQUEST_TIMEOUT_SECONDS: int = _parse_int(os.getenv("AI_REQUEST_TIMEOUT_SECONDS"), 60)
    AI_MAX_RETRIES: int = _parse_int(os.getenv("AI_MAX_RETRIES"), 2)

    # Repository cloning & analysis guardrails
    GIT_CLONE_TIMEOUT_SECONDS: int = _parse_int(os.getenv("GIT_CLONE_TIMEOUT_SECONDS"), 90)
    MAX_REPO_SIZE_MB: int = _parse_int(os.getenv("MAX_REPO_SIZE_MB"), 250)
    MAX_FILES_TO_ANALYZE: int = _parse_int(os.getenv("MAX_FILES_TO_ANALYZE"), 5000)
    MAX_SOURCE_FILE_BYTES: int = _parse_int(os.getenv("MAX_SOURCE_FILE_BYTES"), 512_000)
    MAX_TOTAL_SOURCE_CACHE_BYTES: int = _parse_int(os.getenv("MAX_TOTAL_SOURCE_CACHE_BYTES"), 15 * 1024 * 1024)
    MAX_CONCURRENT_ANALYSES: int = max(1, _parse_int(os.getenv("MAX_CONCURRENT_ANALYSES"), 3))

    # Security / SSRF protection
    ALLOWED_GIT_HOSTS: List[str] = _parse_csv(
        os.getenv("ALLOWED_GIT_HOSTS"),
        ["github.com", "gitlab.com", "bitbucket.org", "codeberg.org"],
    )
    ALLOW_PRIVATE_GIT_HOSTS: bool = _parse_bool(os.getenv("ALLOW_PRIVATE_GIT_HOSTS"), False)

    # CORS
    ALLOWED_ORIGINS: List[str] = _parse_csv(
        os.getenv("ALLOWED_ORIGINS"),
        [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:8501",
            "http://127.0.0.1:8501",
        ],
    )

    @property
    def is_azure_configured(self) -> bool:
        """Check if Azure OpenAI is configured with non-placeholder credentials."""
        return bool(
            self.AZURE_OPENAI_API_KEY
            and self.AZURE_OPENAI_ENDPOINT
            and not self.AZURE_OPENAI_API_KEY.startswith("your_")
            and "your-resource-name" not in self.AZURE_OPENAI_ENDPOINT
        )

    @property
    def is_openai_configured(self) -> bool:
        """Check if standard OpenAI is configured with a non-placeholder key."""
        return bool(
            self.OPENAI_API_KEY
            and not self.OPENAI_API_KEY.startswith("your_")
        )

    @property
    def active_ai_provider(self) -> str:
        if self.is_azure_configured:
            return "azure_openai"
        if self.is_openai_configured:
            return "openai"
        return "fallback"


settings = Settings()
