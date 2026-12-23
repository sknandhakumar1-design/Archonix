import { Sparkles, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SectionMetadata } from "@/types/archonix";

interface ProviderBadgeProps {
  metadata?: SectionMetadata | null;
}

export function ProviderBadge({ metadata }: ProviderBadgeProps) {
  if (!metadata) return null;
  if (metadata.is_fallback) {
    const reason = metadata.fallback_reason
      ? ` · ${metadata.fallback_reason.replace(/_/g, " ")}`
      : "";
    return (
      <Badge variant="warning" title="Generated from static repository scanning without an active LLM call.">
        <Layers className="h-3 w-3" />
        Structural Fallback{reason}
      </Badge>
    );
  }
  return (
    <Badge variant="success" title={`Generated via ${metadata.ai_provider || "AI"}`}>
      <Sparkles className="h-3 w-3" />
      {metadata.ai_provider || "AI"}
      {metadata.model_used ? ` · ${metadata.model_used}` : ""}
    </Badge>
  );
}
