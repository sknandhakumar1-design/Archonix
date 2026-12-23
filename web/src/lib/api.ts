import type {
  AnalysisResult,
  AnalyzeRequest,
  HealthResponse,
  LanguagesResponse,
  SSEEventPayload,
} from "@/types/archonix";

export class ArchonixApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ArchonixApiError";
    this.status = status;
  }
}

function cleanBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown; error?: string };
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    if (typeof data.error === "string") return data.error;
  } catch {
    // Ignore JSON parse failure
  }
  return `Request failed with status ${response.status}.`;
}

export async function fetchHealth(
  baseUrl: string,
  signal?: AbortSignal
): Promise<HealthResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  const combined = signal
    ? anySignal([signal, controller.signal])
    : controller.signal;

  try {
    const response = await fetch(`${cleanBase(baseUrl)}/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: combined,
    });
    if (!response.ok) {
      throw new ArchonixApiError(await parseErrorDetail(response), response.status);
    }
    return (await response.json()) as HealthResponse;
  } catch (err) {
    if (err instanceof ArchonixApiError) throw err;
    throw new ArchonixApiError("Unable to reach Archonix backend API.");
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchSupportedLanguages(
  baseUrl: string,
  signal?: AbortSignal
): Promise<string[]> {
  const response = await fetch(`${cleanBase(baseUrl)}/analyze/languages`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new ArchonixApiError(await parseErrorDetail(response), response.status);
  }
  const data = (await response.json()) as LanguagesResponse;
  return data.languages || [];
}

export async function analyzeRepositorySync(
  baseUrl: string,
  request: AnalyzeRequest,
  signal?: AbortSignal
): Promise<AnalysisResult> {
  const response = await fetch(`${cleanBase(baseUrl)}/analyze/repository`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    throw new ArchonixApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as AnalysisResult;
}

/**
 * Consume POST /analyze/stream using fetch() + ReadableStream (because native
 * browser EventSource only supports GET requests).
 */
export async function streamAnalysis(
  baseUrl: string,
  request: AnalyzeRequest,
  handlers: {
    onEvent: (event: SSEEventPayload) => void;
    signal: AbortSignal;
  }
): Promise<AnalysisResult> {
  const response = await fetch(`${cleanBase(baseUrl)}/analyze/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(request),
    signal: handlers.signal,
  });

  if (!response.ok) {
    throw new ArchonixApiError(await parseErrorDetail(response), response.status);
  }
  if (!response.body) {
    throw new ArchonixApiError("Streaming response body is unavailable.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let completeResult: AnalysisResult | null = null;

  const processChunk = (chunk: string) => {
    const dataLines = chunk
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) return;

    const rawJson = dataLines.join("\n");
    let parsed: SSEEventPayload;
    try {
      parsed = JSON.parse(rawJson) as SSEEventPayload;
    } catch {
      return;
    }

    handlers.onEvent(parsed);

    if (parsed.status === "error") {
      throw new ArchonixApiError(parsed.error || "Analysis failed.");
    }
    if (parsed.status === "complete") {
      completeResult = {
        status: "success",
        message: parsed.message || "Analysis completed.",
        mermaid_diagram: parsed.mermaid_diagram ?? null,
        business_flow_diagram: parsed.business_flow_diagram ?? null,
        repository_overview: parsed.repository_overview ?? null,
        ai_analysis_insight: parsed.ai_analysis_insight ?? null,
        ai_recommendations: parsed.ai_recommendations ?? null,
        analysis_summary: parsed.analysis_summary ?? null,
      };
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        if (buffer.trim()) {
          processChunk(buffer);
          buffer = "";
        }
        break;
      }
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = chunks.pop() ?? "";

      for (const chunk of chunks) {
        processChunk(chunk);
      }
    }
  } finally {
    if (handlers.signal.aborted) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancellation cleanup errors
      }
    }
    reader.releaseLock();
  }

  if (!completeResult) {
    throw new ArchonixApiError("Stream ended before a final analysis result was received.");
  }
  return completeResult;
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort();
      break;
    }
    s.addEventListener("abort", onAbort, { once: true });
  }
  return controller.signal;
}
