import { useCallback, useEffect, useId, useRef, useState } from "react";
import mermaid from "mermaid";
import svgPanZoom from "svg-pan-zoom";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Scan,
  Lock,
  Unlock,
  Code2,
  Copy,
  Check,
  Download,
  Image as ImageIcon,
  AlertTriangle,
} from "lucide-react";
import type { ThemeMode } from "@/types/archonix";
import { Button } from "@/components/ui/button";
import {
  copyToClipboard,
  downloadPngFromSvg,
  downloadSvg,
  stripUnsafeMermaidMarkup,
} from "@/lib/mermaid-export";
import { cn } from "@/lib/utils";

interface DiagramViewerProps {
  title: string;
  code: string;
  theme: ThemeMode;
  filenamePrefix?: string;
  heightClassName?: string;
}

export function DiagramViewer({
  title,
  code,
  theme,
  filenamePrefix = "archonix-diagram",
  heightClassName = "h-[540px]",
}: DiagramViewerProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const panZoomRef = useRef<SvgPanZoom.Instance | null>(null);
  const svgMarkupRef = useRef<string>("");

  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [locked, setLocked] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sanitizedCode = stripUnsafeMermaidMarkup(code);

  const destroyPanZoom = useCallback(() => {
    if (panZoomRef.current) {
      try {
        panZoomRef.current.destroy();
      } catch {
        // Ignore teardown issues
      }
      panZoomRef.current = null;
    }
  }, []);

  const initPanZoom = useCallback(
    (svgEl: SVGSVGElement) => {
      destroyPanZoom();
      svgEl.style.width = "100%";
      svgEl.style.height = "100%";
      svgEl.style.maxWidth = "none";

      try {
        const instance = svgPanZoom(svgEl, {
          zoomEnabled: !locked,
          panEnabled: !locked,
          controlIconsEnabled: false,
          fit: true,
          center: true,
          minZoom: 0.15,
          maxZoom: 8,
          zoomScaleSensitivity: 0.25,
          dblClickZoomEnabled: true,
          mouseWheelZoomEnabled: true,
          onZoom: (level) => setZoomPct(Math.round(level * 100)),
        });
        instance.fit();
        instance.center();
        setZoomPct(Math.round(instance.getZoom() * 100));
        panZoomRef.current = instance;
      } catch {
        // SVG might have zero dimensions while hidden
      }
    },
    [destroyPanZoom, locked]
  );

  // Render Mermaid locally with strict security level
  useEffect(() => {
    let cancelled = false;
    const host = canvasRef.current;
    if (!host) return;

    if (!sanitizedCode) {
      setRenderError("No diagram definition provided.");
      host.innerHTML = "";
      return;
    }

    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: theme === "dark" ? "dark" : "default",
      flowchart: {
        useMaxWidth: false,
        htmlLabels: false,
        curve: "basis",
        nodeSpacing: 50,
        rankSpacing: 65,
        padding: 20,
      },
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
    });

    const renderId = `cs_mermaid_${reactId}_${Date.now()}`;
    setRenderError(null);

    mermaid
      .render(renderId, sanitizedCode)
      .then(({ svg }) => {
        if (cancelled || !canvasRef.current) return;
        svgMarkupRef.current = svg;
        canvasRef.current.innerHTML = svg;
        const svgEl = canvasRef.current.querySelector("svg");
        if (svgEl) {
          initPanZoom(svgEl);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        destroyPanZoom();
        const message =
          err instanceof Error
            ? err.message
            : "Unable to parse Mermaid diagram syntax.";
        setRenderError(message);
        if (canvasRef.current) canvasRef.current.innerHTML = "";
      });

    return () => {
      cancelled = true;
      destroyPanZoom();
    };
  }, [sanitizedCode, theme, reactId, initPanZoom, destroyPanZoom]);

  // Keep locked state synchronized without re-rendering Mermaid
  useEffect(() => {
    const inst = panZoomRef.current;
    if (!inst) return;
    if (locked) {
      inst.disableZoom();
      inst.disablePan();
    } else {
      inst.enableZoom();
      inst.enablePan();
    }
  }, [locked]);

  // ResizeObserver replaces the fragile fixed setTimeout approach
  useEffect(() => {
    const host = canvasRef.current;
    if (!host || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const inst = panZoomRef.current;
      if (inst) {
        try {
          inst.resize();
          inst.fit();
          inst.center();
        } catch {
          // Ignore resize errors
        }
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // Sync fullscreen state
  useEffect(() => {
    const handler = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  const handleZoomIn = () => panZoomRef.current?.zoomIn();
  const handleZoomOut = () => panZoomRef.current?.zoomOut();
  const handleReset = () => {
    panZoomRef.current?.resetZoom();
    panZoomRef.current?.center();
    setZoomPct(100);
  };
  const handleFit = () => {
    panZoomRef.current?.fit();
    panZoomRef.current?.center();
    if (panZoomRef.current) {
      setZoomPct(Math.round(panZoomRef.current.getZoom() * 100));
    }
  };
  const handleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen API unavailable
    }
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(sanitizedCode);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleExportSvg = () => {
    if (!svgMarkupRef.current) return;
    downloadSvg(svgMarkupRef.current, `${filenamePrefix}.svg`);
  };

  const handleExportPng = async () => {
    const svgEl = canvasRef.current?.querySelector("svg");
    if (!svgEl) return;
    setExportingPng(true);
    try {
      await downloadPngFromSvg(
        svgEl,
        `${filenamePrefix}.png`,
        theme === "dark" ? "#0f0f12" : "#ffffff"
      );
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        "flex flex-col rounded-lg border border-border bg-surface shadow-panel overflow-hidden",
        isFullscreen && "rounded-none border-0 h-screen w-screen bg-background"
      )}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-xs font-semibold text-foreground truncate">{title}</h3>
          <span className="rounded bg-surface-elevated border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {zoomPct}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="icon" onClick={handleZoomOut} title="Zoom out" aria-label="Zoom out">
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleZoomIn} title="Zoom in" aria-label="Zoom in">
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleFit} title="Fit to screen" aria-label="Fit to screen">
            <Scan className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleReset} title="Reset zoom" aria-label="Reset zoom">
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={locked ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setLocked((l) => !l)}
            title={locked ? "Unlock pan/zoom" : "Lock pan/zoom"}
            aria-label={locked ? "Unlock pan/zoom" : "Lock pan/zoom"}
          >
            {locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </Button>

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          <Button
            variant={showCode ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setShowCode((s) => !s)}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Code</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={handleCopy} title="Copy Mermaid code">
            {copied ? (
              <Check className="h-3.5 w-3.5 text-success" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportSvg}
            disabled={Boolean(renderError)}
            title="Export SVG"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">SVG</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportPng}
            disabled={Boolean(renderError) || exportingPng}
            title="Export PNG"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{exportingPng ? "..." : "PNG"}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleFullscreen}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Canvas & optional code split */}
      <div
        className={cn(
          "relative flex-1 cs-grid-bg bg-background/60",
          isFullscreen ? "h-full" : heightClassName
        )}
      >
        {renderError && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="max-w-md rounded-lg border border-warning/30 bg-surface p-5 shadow-panel space-y-2">
              <AlertTriangle className="mx-auto h-5 w-5 text-warning" />
              <div className="text-sm font-semibold text-foreground">
                Diagram could not be rendered
              </div>
              <p className="text-xs text-muted-foreground break-words">
                {renderError}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowCode(true)}
                className="mt-2"
              >
                Inspect Mermaid Code
              </Button>
            </div>
          </div>
        )}

        <div
          ref={canvasRef}
          className={cn(
            "h-full w-full overflow-hidden",
            renderError && "hidden",
            locked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          )}
        />
      </div>

      {/* Collapsible Code Drawer */}
      {showCode && (
        <div className="border-t border-border bg-surface-elevated">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Mermaid Source
            </span>
            <Button variant="ghost" size="sm" onClick={handleCopy}>
              {copied ? (
                <Check className="h-3 w-3 text-success" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copied ? "Copied" : "Copy source"}
            </Button>
          </div>
          <pre className="max-h-56 overflow-auto p-4 font-mono text-xs leading-relaxed text-foreground">
            <code>{sanitizedCode}</code>
          </pre>
        </div>
      )}
    </div>
  );
}
