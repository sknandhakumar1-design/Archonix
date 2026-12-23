export function stripUnsafeMermaidMarkup(code: string): string {
  return code
    .trim()
    .replace(/^```(?:mermaid)?\s*/i, "")
    .replace(/\s*```$/, "")
    .replace(/<\s*(script|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|iframe|object|embed)[^>]*\/?\s*>/gi, "")
    .replace(/\bon[a-z]+\s*=/gi, "")
    .trim();
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadSvg(svgMarkup: string, filename: string): void {
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename.endsWith(".svg") ? filename : `${filename}.svg`);
  URL.revokeObjectURL(url);
}

export async function downloadPngFromSvg(
  svgElement: SVGSVGElement,
  filename: string,
  backgroundColor: string
): Promise<boolean> {
  try {
    const clone = svgElement.cloneNode(true) as SVGSVGElement;
    // Reset svg-pan-zoom transform so full diagram exports crisply
    const viewport = clone.querySelector(".svg-pan-zoom_viewport");
    if (viewport) {
      viewport.removeAttribute("transform");
      viewport.removeAttribute("style");
    }

    const bbox = svgElement.getBBox();
    const padding = 32;
    const width = Math.max(Math.ceil(bbox.width + padding * 2), 400);
    const height = Math.max(Math.ceil(bbox.height + padding * 2), 300);

    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    clone.setAttribute(
      "viewBox",
      `${bbox.x - padding} ${bbox.y - padding} ${width} ${height}`
    );
    clone.style.maxWidth = "none";

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clone);
    const svgBase64 = btoa(unescape(encodeURIComponent(svgString)));
    const dataUrl = `data:image/svg+xml;base64,${svgBase64}`;

    const img = new Image();
    const loaded = await new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = dataUrl;
    });
    if (!loaded) return false;

    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngUrl = canvas.toDataURL("image/png");
    triggerDownload(pngUrl, filename.endsWith(".png") ? filename : `${filename}.png`);
    return true;
  } catch {
    return false;
  }
}

function triggerDownload(url: string, filename: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
