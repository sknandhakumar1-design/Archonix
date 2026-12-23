import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownPanelProps {
  content: string;
}

/**
 * Safely renders backend Markdown (react-markdown skips raw HTML by default).
 */
export function MarkdownPanel({ content }: MarkdownPanelProps) {
  return (
    <div className="cs-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
