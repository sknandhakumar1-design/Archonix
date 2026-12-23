declare module "svg-pan-zoom" {
  namespace SvgPanZoom {
    interface Options {
      viewportSelector?: string | SVGElement;
      panEnabled?: boolean;
      controlIconsEnabled?: boolean;
      zoomEnabled?: boolean;
      dblClickZoomEnabled?: boolean;
      mouseWheelZoomEnabled?: boolean;
      preventMouseEventsDefault?: boolean;
      zoomScaleSensitivity?: number;
      minZoom?: number;
      maxZoom?: number;
      fit?: boolean;
      contain?: boolean;
      center?: boolean;
      refreshRate?: number | "auto";
      onZoom?: (newZoom: number) => void;
    }

    interface Instance {
      enablePan(): Instance;
      disablePan(): Instance;
      isPanEnabled(): boolean;
      enableZoom(): Instance;
      disableZoom(): Instance;
      isZoomEnabled(): boolean;
      zoomIn(): Instance;
      zoomOut(): Instance;
      zoom(scale: number): Instance;
      getZoom(): number;
      resetZoom(): Instance;
      fit(): Instance;
      center(): Instance;
      resize(): Instance;
      destroy(): null;
    }
  }

  function svgPanZoom(
    svg: SVGElement | string,
    options?: SvgPanZoom.Options
  ): SvgPanZoom.Instance;

  export default svgPanZoom;
}

declare namespace SvgPanZoom {
  interface Instance {
    enablePan(): Instance;
    disablePan(): Instance;
    isPanEnabled(): boolean;
    enableZoom(): Instance;
    disableZoom(): Instance;
    isZoomEnabled(): boolean;
    zoomIn(): Instance;
    zoomOut(): Instance;
    zoom(scale: number): Instance;
    getZoom(): number;
    resetZoom(): Instance;
    fit(): Instance;
    center(): Instance;
    resize(): Instance;
    destroy(): null;
  }
}
