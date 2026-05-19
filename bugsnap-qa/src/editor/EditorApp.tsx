import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from "react";
import {
  appendPenPoint,
  bringToFront,
  clearAnnotations,
  createArrowAnnotation,
  createBlurAnnotation,
  createHighlightAnnotation,
  createPenAnnotation,
  createRectangleAnnotation,
  createStepAnnotation,
  createTextAnnotation,
  isMeaningfulDrag,
  nextStepNumber,
  normalizePoint,
  sendToBack,
  translateAndClipAnnotations
} from "../shared/annotation";
import {
  cropCanvasAs,
  distanceToSegment,
  exportCanvasAs,
  exportCanvasAsPng,
  getCanvasPoint,
  hitTestPenStroke,
  loadImage,
  normalizeCropRect,
  renderAnnotations
} from "../shared/canvas";
import { loadDraft, loadSettings, saveDraft } from "../shared/storage";
import { applyTheme } from "../shared/theme";
import type {
  Annotation,
  AnnotationColor,
  AnnotationTool,
  BugDraft,
  CropRect,
  EditorMode,
  ExtensionSettings,
  Point,
  StrokeSize,
  TextAnnotation
} from "../shared/types";
import { DEFAULT_SETTINGS } from "../shared/types";

type EditorTool = "select" | "crop" | "pan" | "eraser" | AnnotationTool;

type TextDraft = {
  position: Point;
  left: number;
  top: number;
  value: string;
  color: AnnotationColor;
};

type AnnotationBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type CropHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "move";

type DragState =
  | { kind: "pan"; clientX: number; clientY: number; scrollLeft: number; scrollTop: number }
  | { kind: "move"; annotationId: string; last: Point; start: Point; baseAnnotations: Annotation[] }
  | { kind: "draw"; start: Point }
  | { kind: "crop-resize"; handle: CropHandle; original: CropRect; startPoint: Point };

const colorOptions: { label: string; value: AnnotationColor }[] = [
  { label: "Red", value: "#ef4444" },
  { label: "Yellow", value: "#eab308" },
  { label: "Green", value: "#22c55e" },
  { label: "Blue", value: "#3b82f6" },
  { label: "Black", value: "#000000" },
  { label: "White", value: "#ffffff" }
];

const strokeOptions: { label: string; value: StrokeSize }[] = [
  { label: "Small", value: 2 },
  { label: "Medium", value: 4 },
  { label: "Large", value: 6 }
];

const toolOptions: { value: EditorTool; label: string; shortcut: string; hint: string }[] = [
  { value: "select", label: "Select", shortcut: "V", hint: "Select and drag annotations." },
  { value: "crop", label: "Crop", shortcut: "C", hint: "Drag to select the section to keep." },
  { value: "pan", label: "Pan", shortcut: "H", hint: "Drag the canvas while zoomed in." },
  { value: "pen", label: "Pen", shortcut: "P", hint: "Draw freehand marks." },
  { value: "arrow", label: "Arrow", shortcut: "A", hint: "Drag an arrow toward the issue." },
  { value: "rectangle", label: "Rect", shortcut: "R", hint: "Drag a box around a broken area." },
  { value: "text", label: "Text", shortcut: "T", hint: "Click and type a label." },
  { value: "highlight", label: "Mark", shortcut: "M", hint: "Highlight an area with translucent color." },
  { value: "blur", label: "Blur", shortcut: "B", hint: "Drag to redact / blur PII." },
  { value: "step", label: "Step", shortcut: "N", hint: "Drop numbered step markers." },
  { value: "eraser", label: "Erase", shortcut: "E", hint: "Click one annotation to remove it." }
];

function getInitialMode(): EditorMode {
  const mode = new URLSearchParams(window.location.search).get("mode");
  return mode === "crop" ? "crop" : "annotate";
}

function getInitialScreenshotId(): string | null {
  return new URLSearchParams(window.location.search).get("screenshotId");
}

function getInitialTool(mode: EditorMode): EditorTool {
  return mode === "crop" ? "crop" : "pen";
}

function updateLatestPen(annotations: Annotation[], point: Point): Annotation[] {
  const latest = annotations[annotations.length - 1];

  if (!latest || latest.type !== "pen") {
    return annotations;
  }

  return [...annotations.slice(0, -1), appendPenPoint(latest, point)];
}

function getAnnotationBounds(annotation: Annotation): AnnotationBounds {
  if (annotation.type === "pen") {
    const xs = annotation.points.map((point) => point.x);
    const ys = annotation.points.map((point) => point.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const padding = annotation.strokeSize + 8;

    return {
      x: minX - padding,
      y: minY - padding,
      width: maxX - minX + padding * 2,
      height: maxY - minY + padding * 2
    };
  }

  if (
    annotation.type === "rectangle" ||
    annotation.type === "arrow" ||
    annotation.type === "highlight" ||
    annotation.type === "blur"
  ) {
    const stroke = "strokeSize" in annotation ? annotation.strokeSize : 4;
    const minX = Math.min(annotation.start.x, annotation.end.x);
    const minY = Math.min(annotation.start.y, annotation.end.y);
    const maxX = Math.max(annotation.start.x, annotation.end.x);
    const maxY = Math.max(annotation.start.y, annotation.end.y);
    const padding = stroke + 8;

    return {
      x: minX - padding,
      y: minY - padding,
      width: maxX - minX + padding * 2,
      height: maxY - minY + padding * 2
    };
  }

  if (annotation.type === "step") {
    const radius = Math.max(14, annotation.fontSize * 0.8);
    return {
      x: annotation.position.x - radius,
      y: annotation.position.y - radius,
      width: radius * 2,
      height: radius * 2
    };
  }

  return {
    x: annotation.position.x - 8,
    y: annotation.position.y - 8,
    width: annotation.text.length * annotation.fontSize * 0.62 + 22,
    height: annotation.fontSize + 18
  };
}

function hitTestAnnotation(annotation: Annotation, point: Point): boolean {
  switch (annotation.type) {
    case "pen":
      return hitTestPenStroke(annotation.points, point, annotation.strokeSize + 6);
    case "rectangle": {
      const minX = Math.min(annotation.start.x, annotation.end.x);
      const minY = Math.min(annotation.start.y, annotation.end.y);
      const maxX = Math.max(annotation.start.x, annotation.end.x);
      const maxY = Math.max(annotation.start.y, annotation.end.y);
      const stroke = annotation.strokeSize + 4;
      const onTop = point.y >= minY - stroke && point.y <= minY + stroke && point.x >= minX - stroke && point.x <= maxX + stroke;
      const onBottom = point.y >= maxY - stroke && point.y <= maxY + stroke && point.x >= minX - stroke && point.x <= maxX + stroke;
      const onLeft = point.x >= minX - stroke && point.x <= minX + stroke && point.y >= minY - stroke && point.y <= maxY + stroke;
      const onRight = point.x >= maxX - stroke && point.x <= maxX + stroke && point.y >= minY - stroke && point.y <= maxY + stroke;
      return onTop || onBottom || onLeft || onRight;
    }
    case "arrow":
      return distanceToSegment(point, annotation.start, annotation.end) <= annotation.strokeSize + 8;
    case "highlight":
    case "blur": {
      const minX = Math.min(annotation.start.x, annotation.end.x);
      const minY = Math.min(annotation.start.y, annotation.end.y);
      const maxX = Math.max(annotation.start.x, annotation.end.x);
      const maxY = Math.max(annotation.start.y, annotation.end.y);
      return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
    }
    case "step": {
      const radius = Math.max(14, annotation.fontSize * 0.8);
      return Math.hypot(point.x - annotation.position.x, point.y - annotation.position.y) <= radius;
    }
    case "text": {
      const bounds = getAnnotationBounds(annotation);
      return (
        point.x >= bounds.x &&
        point.x <= bounds.x + bounds.width &&
        point.y >= bounds.y &&
        point.y <= bounds.y + bounds.height
      );
    }
  }
}

function findAnnotationAt(annotations: Annotation[], point: Point): Annotation | null {
  for (let index = annotations.length - 1; index >= 0; index -= 1) {
    const annotation = annotations[index];
    if (hitTestAnnotation(annotation, point)) {
      return annotation;
    }
  }
  return null;
}

function translateAnnotation(annotation: Annotation, dx: number, dy: number): Annotation {
  if (annotation.type === "pen") {
    return {
      ...annotation,
      points: annotation.points.map((point) => ({ x: point.x + dx, y: point.y + dy }))
    };
  }

  if (
    annotation.type === "rectangle" ||
    annotation.type === "arrow" ||
    annotation.type === "highlight" ||
    annotation.type === "blur"
  ) {
    return {
      ...annotation,
      start: { x: annotation.start.x + dx, y: annotation.start.y + dy },
      end: { x: annotation.end.x + dx, y: annotation.end.y + dy }
    };
  }

  return {
    ...annotation,
    position: { x: annotation.position.x + dx, y: annotation.position.y + dy }
  };
}

function detectCropHandle(point: Point, cropRect: CropRect, handleSize: number): CropHandle | null {
  const right = cropRect.x + cropRect.width;
  const bottom = cropRect.y + cropRect.height;
  const centerX = cropRect.x + cropRect.width / 2;
  const centerY = cropRect.y + cropRect.height / 2;
  const handlesByPosition: { handle: CropHandle; pt: Point }[] = [
    { handle: "nw", pt: { x: cropRect.x, y: cropRect.y } },
    { handle: "n", pt: { x: centerX, y: cropRect.y } },
    { handle: "ne", pt: { x: right, y: cropRect.y } },
    { handle: "e", pt: { x: right, y: centerY } },
    { handle: "se", pt: { x: right, y: bottom } },
    { handle: "s", pt: { x: centerX, y: bottom } },
    { handle: "sw", pt: { x: cropRect.x, y: bottom } },
    { handle: "w", pt: { x: cropRect.x, y: centerY } }
  ];

  for (const entry of handlesByPosition) {
    if (
      Math.abs(point.x - entry.pt.x) <= handleSize &&
      Math.abs(point.y - entry.pt.y) <= handleSize
    ) {
      return entry.handle;
    }
  }

  if (
    point.x >= cropRect.x &&
    point.x <= right &&
    point.y >= cropRect.y &&
    point.y <= bottom
  ) {
    return "move";
  }

  return null;
}

function resizeCrop(
  original: CropRect,
  handle: CropHandle,
  startPoint: Point,
  current: Point,
  maxWidth: number,
  maxHeight: number
): CropRect {
  let x = original.x;
  let y = original.y;
  let width = original.width;
  let height = original.height;
  const dx = current.x - startPoint.x;
  const dy = current.y - startPoint.y;

  if (handle === "move") {
    x = Math.max(0, Math.min(maxWidth - width, original.x + dx));
    y = Math.max(0, Math.min(maxHeight - height, original.y + dy));
    return { x, y, width, height };
  }

  if (handle.includes("w")) {
    const nextX = Math.max(0, Math.min(original.x + original.width - 10, original.x + dx));
    width = original.width - (nextX - original.x);
    x = nextX;
  }
  if (handle.includes("e")) {
    width = Math.max(10, Math.min(maxWidth - x, original.width + dx));
  }
  if (handle.includes("n")) {
    const nextY = Math.max(0, Math.min(original.y + original.height - 10, original.y + dy));
    height = original.height - (nextY - original.y);
    y = nextY;
  }
  if (handle.includes("s")) {
    height = Math.max(10, Math.min(maxHeight - y, original.height + dy));
  }

  return { x, y, width, height };
}

function drawCropOverlay(ctx: CanvasRenderingContext2D, cropRect: CropRect): void {
  const right = cropRect.x + cropRect.width;
  const bottom = cropRect.y + cropRect.height;
  const handleSize = Math.max(12, Math.min(ctx.canvas.width, ctx.canvas.height) * 0.012);
  const handles = [
    { x: cropRect.x, y: cropRect.y },
    { x: cropRect.x + cropRect.width / 2, y: cropRect.y },
    { x: right, y: cropRect.y },
    { x: right, y: cropRect.y + cropRect.height / 2 },
    { x: right, y: bottom },
    { x: cropRect.x + cropRect.width / 2, y: bottom },
    { x: cropRect.x, y: bottom },
    { x: cropRect.x, y: cropRect.y + cropRect.height / 2 }
  ];

  ctx.save();
  ctx.fillStyle = "rgba(15, 23, 42, 0.52)";
  ctx.fillRect(0, 0, ctx.canvas.width, cropRect.y);
  ctx.fillRect(0, bottom, ctx.canvas.width, ctx.canvas.height - bottom);
  ctx.fillRect(0, cropRect.y, cropRect.x, cropRect.height);
  ctx.fillRect(right, cropRect.y, ctx.canvas.width - right, cropRect.height);
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 8]);
  ctx.strokeRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
  ctx.setLineDash([]);
  ctx.strokeStyle = "#2367c7";
  ctx.lineWidth = 3;
  ctx.strokeRect(cropRect.x + 2, cropRect.y + 2, cropRect.width - 4, cropRect.height - 4);

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#2367c7";
  ctx.lineWidth = 2;
  handles.forEach((handle) => {
    ctx.fillRect(handle.x - handleSize / 2, handle.y - handleSize / 2, handleSize, handleSize);
    ctx.strokeRect(handle.x - handleSize / 2, handle.y - handleSize / 2, handleSize, handleSize);
  });

  ctx.font = "700 18px system-ui, sans-serif";
  ctx.fillStyle = "rgba(17, 24, 39, 0.86)";
  ctx.fillRect(cropRect.x + 10, cropRect.y + 10, 158, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(
    `${Math.round(cropRect.width)} x ${Math.round(cropRect.height)}`,
    cropRect.x + 20,
    cropRect.y + 17
  );
  ctx.restore();
}

function drawSelection(ctx: CanvasRenderingContext2D, annotation: Annotation): void {
  const bounds = getAnnotationBounds(annotation);

  ctx.save();
  ctx.strokeStyle = "#2367c7";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 5]);
  ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.setLineDash([]);
  ctx.fillStyle = "#2367c7";
  ctx.fillRect(bounds.x - 4, bounds.y - 4, 8, 8);
  ctx.fillRect(bounds.x + bounds.width - 4, bounds.y - 4, 8, 8);
  ctx.fillRect(bounds.x + bounds.width - 4, bounds.y + bounds.height - 4, 8, 8);
  ctx.fillRect(bounds.x - 4, bounds.y + bounds.height - 4, 8, 8);
  ctx.restore();
}

function renderEditorCanvas(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  annotations: Annotation[],
  previewAnnotation: Annotation | null,
  cropRect: CropRect | null,
  selectedAnnotationId: string | null
): void {
  renderAnnotations(canvas, image, annotations, previewAnnotation);

  const selectedAnnotation = annotations.find((annotation) => annotation.id === selectedAnnotationId);
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Canvas rendering context is unavailable.");
  }

  if (selectedAnnotation) {
    drawSelection(ctx, selectedAnnotation);
  }

  if (cropRect) {
    drawCropOverlay(ctx, cropRect);
  }
}

function cropBaseImageAsPng(image: HTMLImageElement, cropRect: CropRect): string {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Canvas crop failed.");
  }

  canvas.width = Math.round(cropRect.width);
  canvas.height = Math.round(cropRect.height);
  ctx.drawImage(
    image,
    cropRect.x,
    cropRect.y,
    cropRect.width,
    cropRect.height,
    0,
    0,
    canvas.width,
    canvas.height
  );

  return exportCanvasAsPng(canvas);
}

function isEditableElement(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

export function EditorApp() {
  const initialMode = getInitialMode();
  const galleryScreenshotId = getInitialScreenshotId();
  const baseImageUrlRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const annotationsRef = useRef<Annotation[]>([]);

  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<BugDraft | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [tool, setTool] = useState<EditorTool>(() => getInitialTool(initialMode));
  const [color, setColor] = useState<AnnotationColor>("#ef4444");
  const [strokeSize, setStrokeSize] = useState<StrokeSize>(4);
  const [textSize, setTextSize] = useState(28);
  const [zoom, setZoom] = useState(1);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [pastAnnotations, setPastAnnotations] = useState<Annotation[][]>([]);
  const [futureAnnotations, setFutureAnnotations] = useState<Annotation[][]>([]);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [previewAnnotation, setPreviewAnnotation] = useState<Annotation | null>(null);
  const [cropSelection, setCropSelection] = useState<CropRect | null>(null);
  const [cropPreview, setCropPreview] = useState<CropRect | null>(null);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const hasUnsavedRef = useRef(false);

  const activeCrop = cropPreview ?? cropSelection;
  const activeTool = toolOptions.find((option) => option.value === tool);
  const selectedAnnotation = annotations.find((annotation) => annotation.id === selectedAnnotationId) ?? null;

  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    hasUnsavedRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  function markDirty(): void {
    if (!hasUnsavedRef.current) {
      setHasUnsavedChanges(true);
    }
  }

  function setAnnotationsLive(nextAnnotations: Annotation[]): void {
    annotationsRef.current = nextAnnotations;
    setAnnotations(nextAnnotations);
  }

  function commitAnnotations(nextAnnotations: Annotation[]): void {
    setPastAnnotations((current) => [...current, annotationsRef.current]);
    setFutureAnnotations([]);
    setAnnotationsLive(nextAnnotations);
    markDirty();
  }

  const undoAnnotations = useCallback((): void => {
    setPastAnnotations((currentPast) => {
      const previous = currentPast[currentPast.length - 1];
      if (!previous) {
        return currentPast;
      }
      setFutureAnnotations((currentFuture) => [annotationsRef.current, ...currentFuture]);
      setAnnotationsLive(previous);
      setSelectedAnnotationId(null);
      markDirty();
      return currentPast.slice(0, -1);
    });
  }, []);

  const redoAnnotations = useCallback((): void => {
    setFutureAnnotations((currentFuture) => {
      const next = currentFuture[0];
      if (!next) {
        return currentFuture;
      }
      setPastAnnotations((currentPast) => [...currentPast, annotationsRef.current]);
      setAnnotationsLive(next);
      setSelectedAnnotationId(null);
      markDirty();
      return currentFuture.slice(1);
    });
  }, []);

  const fitToScreen = useCallback(() => {
    const canvas = canvasRef.current;
    const scrollContainer = scrollRef.current;

    if (!canvas || !scrollContainer) {
      return;
    }

    const nextZoom = Math.max(0.25, Math.min(2, (scrollContainer.clientWidth - 28) / canvas.width));
    setZoom(Number(nextZoom.toFixed(2)));
  }, []);

  const scheduleRender = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;

    if (!canvas || !image) {
      return;
    }

    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
    }

    frameRef.current = requestAnimationFrame(() => {
      try {
        renderEditorCanvas(
          canvas,
          image,
          annotations,
          previewAnnotation,
          activeCrop,
          selectedAnnotationId
        );
      } catch {
        setError("Canvas render failed.");
      } finally {
        frameRef.current = null;
      }
    });
  }, [activeCrop, annotations, previewAnnotation, selectedAnnotationId]);

  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  useEffect(() => {
    let cancelled = false;

    Promise.all([loadDraft(), loadSettings()])
      .then(([loadedDraft, loadedSettings]) => {
        if (cancelled) {
          return;
        }

        setSettings(loadedSettings);

        if (!loadedDraft) {
          setError("No screenshot is available. Capture a screenshot from the popup first.");
          setIsLoading(false);
          return;
        }

        let sourceAnnotations: Annotation[] = [];
        let baseForEditor: string | null = null;
        let originalForEditor: string | null = null;

        if (galleryScreenshotId) {
          const target = (loadedDraft.screenshots ?? []).find(
            (shot) => shot.id === galleryScreenshotId
          );
          if (!target) {
            setError("Gallery screenshot not found. Did you delete it?");
            setIsLoading(false);
            return;
          }
          baseForEditor = target.originalDataUrl ?? target.dataUrl;
          originalForEditor = target.originalDataUrl ?? target.dataUrl;
          sourceAnnotations = target.annotations ?? [];
          setStatus(`Editing "${target.label}"`);
        } else {
          const hasSavedAnnotations =
            Array.isArray(loadedDraft.annotations) && loadedDraft.annotations.length > 0;
          baseForEditor =
            hasSavedAnnotations && loadedDraft.originalScreenshotDataUrl
              ? loadedDraft.originalScreenshotDataUrl
              : loadedDraft.screenshotDataUrl ?? loadedDraft.originalScreenshotDataUrl;
          originalForEditor =
            loadedDraft.originalScreenshotDataUrl ?? loadedDraft.screenshotDataUrl;
          sourceAnnotations = hasSavedAnnotations ? loadedDraft.annotations ?? [] : [];
          if (hasSavedAnnotations) {
            setStatus("Loaded saved annotations — keep editing.");
          }
        }

        if (!baseForEditor) {
          setError("No screenshot is available. Capture a screenshot from the popup first.");
          setIsLoading(false);
          return;
        }

        setDraft(loadedDraft);
        setScreenshotDataUrl(baseForEditor);
        baseImageUrlRef.current = originalForEditor;
        if (sourceAnnotations.length > 0) {
          setAnnotationsLive(sourceAnnotations);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Draft load failed.");
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!screenshotDataUrl) {
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);
    setPreviewAnnotation(null);
    setCropSelection(null);
    setCropPreview(null);

    loadImage(screenshotDataUrl)
      .then((image) => {
        if (cancelled) {
          return;
        }

        const canvas = canvasRef.current;
        imageRef.current = image;

        if (canvas) {
          canvas.width = image.naturalWidth || image.width;
          canvas.height = image.naturalHeight || image.height;
          renderEditorCanvas(canvas, image, annotationsRef.current, null, null, null);
        }

        setIsLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Annotation image load failed.");
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, [screenshotDataUrl]);

  useEffect(() => {
    scheduleRender();
  }, [scheduleRender]);

  const textDraftActive = textDraft !== null;
  useEffect(() => {
    if (!textDraftActive) {
      return;
    }
    const node = textInputRef.current;
    if (!node) {
      return;
    }
    const id = window.requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      node.setSelectionRange(node.value.length, node.value.length);
    });
    return () => window.cancelAnimationFrame(id);
  }, [textDraftActive]);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      if (!hasUnsavedRef.current) {
        return;
      }
      event.preventDefault();
      event.returnValue = "Your annotations or crop have not been saved.";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent): void {
      if (isEditableElement(event.target)) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();

        if (event.shiftKey) {
          redoAnnotations();
        } else {
          undoAnnotations();
        }

        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redoAnnotations();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === "]" && selectedAnnotationId) {
        event.preventDefault();
        commitAnnotations(bringToFront(annotationsRef.current, selectedAnnotationId));
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === "[" && selectedAnnotationId) {
        event.preventDefault();
        commitAnnotations(sendToBack(annotationsRef.current, selectedAnnotationId));
        return;
      }

      if ((event.key === "Delete" || event.key === "Backspace") && selectedAnnotationId) {
        // Only allow annotation deletion when focus is on the canvas or its
        // workspace — not when a sidebar button is focused.
        const target = event.target as HTMLElement | null;
        const inCanvasContext =
          target instanceof HTMLCanvasElement ||
          (target instanceof HTMLElement && target.closest(".editor-workspace") !== null);
        if (!inCanvasContext) {
          return;
        }
        event.preventDefault();
        commitAnnotations(annotationsRef.current.filter((a) => a.id !== selectedAnnotationId));
        setSelectedAnnotationId(null);
        return;
      }

      const key = event.key.toLowerCase();
      const shortcutTool = toolOptions.find((option) => option.shortcut.toLowerCase() === key);

      if (shortcutTool) {
        event.preventDefault();
        setTool(shortcutTool.value);
        return;
      }

      if (key === "0") {
        event.preventDefault();
        setZoom(1);
      }

      if (key === "f") {
        event.preventDefault();
        fitToScreen();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fitToScreen, redoAnnotations, selectedAnnotationId, undoAnnotations]);

  function getPoint(event: ReactPointerEvent<HTMLCanvasElement>): Point {
    const canvas = event.currentTarget;
    return normalizePoint(getCanvasPoint(event.nativeEvent, canvas), canvas.width, canvas.height);
  }

  function openTextInput(event: ReactPointerEvent<HTMLCanvasElement>, point: Point): void {
    const rect = event.currentTarget.getBoundingClientRect();

    setTextDraft({
      position: point,
      left: event.clientX - rect.left,
      top: event.clientY - rect.top,
      value: "",
      color
    });
  }

  function commitTextDraft(): void {
    if (!textDraft) {
      return;
    }

    const value = textDraft.value.trim();

    if (value) {
      commitAnnotations([
        ...annotationsRef.current,
        createTextAnnotation(textDraft.position, value, textDraft.color, textSize)
      ]);
    }

    setTextDraft(null);
  }

  function cancelTextDraft(): void {
    setTextDraft(null);
  }

  function updateSelectedTextSize(delta: number): void {
    if (!selectedAnnotation || selectedAnnotation.type !== "text") {
      return;
    }

    const nextAnnotations = annotationsRef.current.map((annotation) => {
      if (annotation.id !== selectedAnnotation.id || annotation.type !== "text") {
        return annotation;
      }

      return {
        ...annotation,
        fontSize: Math.max(14, Math.min(72, annotation.fontSize + delta))
      };
    });

    commitAnnotations(nextAnnotations);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>): void {
    if (isLoading || isSaving || textDraft) {
      return;
    }

    event.preventDefault();
    const point = getPoint(event);

    if (tool === "pan") {
      const scrollContainer = scrollRef.current;
      if (!scrollContainer) {
        return;
      }

      dragStateRef.current = {
        kind: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        scrollLeft: scrollContainer.scrollLeft,
        scrollTop: scrollContainer.scrollTop
      };
      setIsDrawing(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (tool === "crop" && cropSelection) {
      const canvas = event.currentTarget;
      const handleSize = Math.max(14, Math.min(canvas.width, canvas.height) * 0.014);
      const handle = detectCropHandle(point, cropSelection, handleSize);
      if (handle) {
        dragStateRef.current = {
          kind: "crop-resize",
          handle,
          original: { ...cropSelection },
          startPoint: point
        };
        setIsDrawing(true);
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
    }

    if (tool === "text") {
      openTextInput(event, point);
      return;
    }

    if (tool === "step") {
      commitAnnotations([
        ...annotationsRef.current,
        createStepAnnotation(point, nextStepNumber(annotationsRef.current), color, textSize)
      ]);
      return;
    }

    if (tool === "eraser") {
      const annotation = findAnnotationAt(annotationsRef.current, point);
      if (annotation) {
        commitAnnotations(annotationsRef.current.filter((item) => item.id !== annotation.id));
        setSelectedAnnotationId(null);
      }
      return;
    }

    if (tool === "select") {
      const annotation = findAnnotationAt(annotationsRef.current, point);
      setSelectedAnnotationId(annotation?.id ?? null);

      if (annotation) {
        dragStateRef.current = {
          kind: "move",
          annotationId: annotation.id,
          last: point,
          start: point,
          baseAnnotations: annotationsRef.current
        };
        setIsDrawing(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }

      return;
    }

    dragStateRef.current = { kind: "draw", start: point };
    setIsDrawing(true);
    event.currentTarget.setPointerCapture(event.pointerId);

    if (tool === "pen") {
      setPastAnnotations((current) => [...current, annotationsRef.current]);
      setFutureAnnotations([]);
      setAnnotationsLive([...annotationsRef.current, createPenAnnotation(point, color, strokeSize)]);
      markDirty();
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const dragState = dragStateRef.current;

    if (!isDrawing || isLoading || isSaving || !dragState) {
      return;
    }

    event.preventDefault();

    if (dragState.kind === "pan") {
      const scrollContainer = scrollRef.current;
      if (!scrollContainer) {
        return;
      }

      scrollContainer.scrollLeft = dragState.scrollLeft - (event.clientX - dragState.clientX);
      scrollContainer.scrollTop = dragState.scrollTop - (event.clientY - dragState.clientY);
      return;
    }

    const point = getPoint(event);

    if (dragState.kind === "crop-resize") {
      const canvas = event.currentTarget;
      const next = resizeCrop(
        dragState.original,
        dragState.handle,
        dragState.startPoint,
        point,
        canvas.width,
        canvas.height
      );
      setCropSelection(next);
      return;
    }

    if (dragState.kind === "move") {
      const dx = point.x - dragState.last.x;
      const dy = point.y - dragState.last.y;

      dragStateRef.current = { ...dragState, last: point };
      setAnnotationsLive(
        annotationsRef.current.map((annotation) =>
          annotation.id === dragState.annotationId ? translateAnnotation(annotation, dx, dy) : annotation
        )
      );
      return;
    }

    if (tool === "pen") {
      setAnnotationsLive(updateLatestPen(annotationsRef.current, point));
      return;
    }

    if (tool === "rectangle") {
      setPreviewAnnotation(createRectangleAnnotation(dragState.start, point, color, strokeSize));
      return;
    }

    if (tool === "arrow") {
      setPreviewAnnotation(createArrowAnnotation(dragState.start, point, color, strokeSize));
      return;
    }

    if (tool === "highlight") {
      setPreviewAnnotation(createHighlightAnnotation(dragState.start, point, color));
      return;
    }

    if (tool === "blur") {
      setPreviewAnnotation(createBlurAnnotation(dragState.start, point));
      return;
    }

    if (tool === "crop") {
      const canvas = event.currentTarget;
      setCropPreview(normalizeCropRect(dragState.start, point, canvas.width, canvas.height));
    }
  }

  function finishPointer(event: ReactPointerEvent<HTMLCanvasElement>): void {
    const dragState = dragStateRef.current;

    if (!isDrawing || !dragState) {
      setIsDrawing(false);
      return;
    }

    if (dragState.kind === "move") {
      if (isMeaningfulDrag(dragState.start, dragState.last)) {
        setPastAnnotations((current) => [...current, dragState.baseAnnotations]);
        setFutureAnnotations([]);
        markDirty();
      }
    }

    if (dragState.kind === "crop-resize") {
      markDirty();
    }

    if (dragState.kind === "draw") {
      const endPoint = getPoint(event);

      if (isMeaningfulDrag(dragState.start, endPoint)) {
        if (tool === "rectangle") {
          commitAnnotations([
            ...annotationsRef.current,
            createRectangleAnnotation(dragState.start, endPoint, color, strokeSize)
          ]);
        }

        if (tool === "arrow") {
          commitAnnotations([
            ...annotationsRef.current,
            createArrowAnnotation(dragState.start, endPoint, color, strokeSize)
          ]);
        }

        if (tool === "highlight") {
          commitAnnotations([
            ...annotationsRef.current,
            createHighlightAnnotation(dragState.start, endPoint, color)
          ]);
        }

        if (tool === "blur") {
          commitAnnotations([
            ...annotationsRef.current,
            createBlurAnnotation(dragState.start, endPoint)
          ]);
        }

        if (tool === "crop") {
          const canvas = event.currentTarget;
          setCropSelection(normalizeCropRect(dragState.start, endPoint, canvas.width, canvas.height));
          markDirty();
        }
      }
    }

    setIsDrawing(false);
    setPreviewAnnotation(null);
    setCropPreview(null);
    dragStateRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  useEffect(() => {
    function handleGlobalPointerUp(): void {
      if (dragStateRef.current && isDrawing) {
        setIsDrawing(false);
        setPreviewAnnotation(null);
        setCropPreview(null);
        dragStateRef.current = null;
      }
    }
    window.addEventListener("pointerup", handleGlobalPointerUp);
    window.addEventListener("blur", handleGlobalPointerUp);
    return () => {
      window.removeEventListener("pointerup", handleGlobalPointerUp);
      window.removeEventListener("blur", handleGlobalPointerUp);
    };
  }, [isDrawing]);

  async function handleSaveChanges(): Promise<void> {
    const canvas = canvasRef.current;
    const image = imageRef.current;

    if (!canvas || !image) {
      setError("Annotation save failed.");
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const latestDraft = await loadDraft();
      const baseDraft: BugDraft = latestDraft
        ? latestDraft
        : draft ?? {
            form: {
              title: "",
              severity: "",
              priority: "",
              environment: "",
              module: "",
              stepsToReproduce: "",
              expectedResult: "",
              actualResult: "",
              notes: ""
            },
            context: null,
            screenshotDataUrl,
            originalScreenshotDataUrl: screenshotDataUrl,
            updatedAt: new Date().toISOString()
          };

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas rendering context is unavailable.");
      }

      const format = settings.imageFormat;
      const quality = settings.imageQuality;

      let nextAnnotations = annotationsRef.current;
      let nextBaseDataUrl: string;
      let nextOriginalDataUrl: string;
      let nextFlattenedDataUrl: string;

      if (cropSelection) {
        // Crop both the base image and the rendered (flattened) canvas so they share
        // identical bounds; translate annotation coords into the new origin.
        nextBaseDataUrl = cropBaseImageAsPng(image, cropSelection);

        renderAnnotations(canvas, image, annotationsRef.current, null);
        nextFlattenedDataUrl = cropCanvasAs(canvas, cropSelection, format, quality);

        nextAnnotations = translateAndClipAnnotations(annotationsRef.current, cropSelection);
        nextOriginalDataUrl =
          baseDraft.originalScreenshotDataUrl === screenshotDataUrl
            ? nextBaseDataUrl
            : (baseDraft.originalScreenshotDataUrl ?? nextBaseDataUrl);
      } else {
        nextBaseDataUrl = screenshotDataUrl ?? exportCanvasAsPng(canvas);
        renderAnnotations(canvas, image, annotationsRef.current, null);
        nextFlattenedDataUrl = exportCanvasAs(canvas, format, quality);
        nextOriginalDataUrl = baseDraft.originalScreenshotDataUrl ?? nextBaseDataUrl;
      }

      const hasAnnotations = nextAnnotations.length > 0;
      const updatedAt = new Date().toISOString();

      let nextDraft: BugDraft;
      if (galleryScreenshotId) {
        // Save back into the gallery entry rather than the main slot.
        const existingShots = baseDraft.screenshots ?? [];
        const nextShots = existingShots.map((shot) =>
          shot.id === galleryScreenshotId
            ? {
                ...shot,
                dataUrl: nextFlattenedDataUrl,
                originalDataUrl: nextBaseDataUrl,
                annotations: nextAnnotations
              }
            : shot
        );
        nextDraft = {
          ...baseDraft,
          screenshots: nextShots,
          updatedAt
        };
      } else {
        nextDraft = {
          ...baseDraft,
          // When annotations live as vectors, the "screenshotDataUrl" the rest of the
          // app consumes is the flattened export so previews/exports look correct,
          // and we keep the base for the editor in originalScreenshotDataUrl.
          screenshotDataUrl: hasAnnotations ? nextFlattenedDataUrl : nextBaseDataUrl,
          originalScreenshotDataUrl: hasAnnotations ? nextBaseDataUrl : nextOriginalDataUrl,
          annotations: hasAnnotations ? nextAnnotations : [],
          updatedAt
        };
      }

      await saveDraft(nextDraft);
      setDraft(nextDraft);
      // Editor stays on the un-flattened base so vector strokes remain editable.
      setScreenshotDataUrl(nextBaseDataUrl);
      setAnnotationsLive(nextAnnotations);
      setSelectedAnnotationId(null);
      setCropSelection(null);
      setHasUnsavedChanges(false);
      setStatus(
        hasAnnotations
          ? "Saved — annotations stay editable, popup preview shows flattened result."
          : "Saved to draft. Return to the popup to continue exporting."
      );
    } catch {
      setError("Annotation save failed.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleCloseEditor(): void {
    if (hasUnsavedRef.current) {
      const confirmed = window.confirm(
        "You have unsaved annotations or a crop selection. Close anyway?"
      );
      if (!confirmed) {
        return;
      }
    }
    window.close();
  }

  function handleTextKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    event.stopPropagation();

    if (event.key === "Enter") {
      event.preventDefault();
      commitTextDraft();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      cancelTextDraft();
    }
  }

  function clearAllAnnotations(): void {
    if (annotationsRef.current.length === 0) {
      return;
    }

    commitAnnotations(clearAnnotations());
    setSelectedAnnotationId(null);
  }

  const selectedTextAnnotation =
    selectedAnnotation && selectedAnnotation.type === "text"
      ? (selectedAnnotation as TextAnnotation)
      : null;

  const canvasStyle = {
    "--editor-canvas-width": canvasRef.current ? `${canvasRef.current.width * zoom}px` : "100%"
  } as CSSProperties;

  const checkerboardClass = settings.showCheckerboard ? "" : "editor-canvas-scroll--plain";

  return (
    <div className="editor-shell">
      <header className="editor-header">
        <div>
          <h1>BugSnap QA Editor</h1>
          <p>
            {status}
            {hasUnsavedChanges ? " · Unsaved changes" : ""}
          </p>
        </div>
        <div className="editor-header-actions">
          <button className="editor-button" type="button" onClick={handleCloseEditor}>
            Close Editor
          </button>
          <button
            className="editor-button editor-button--primary"
            type="button"
            onClick={handleSaveChanges}
            disabled={isSaving || isLoading || !screenshotDataUrl}
          >
            {isSaving ? "Saving…" : cropSelection ? "Save Crop" : "Save Changes"}
          </button>
        </div>
      </header>

      <main className="editor-main">
        <aside className="editor-sidebar">
          <div className="editor-tool-grid" role="radiogroup" aria-label="Editor tools">
            {toolOptions.map((option) => (
              <button
                key={option.value}
                className={tool === option.value ? "editor-tool is-selected" : "editor-tool"}
                type="button"
                role="radio"
                aria-checked={tool === option.value}
                aria-keyshortcuts={option.shortcut}
                title={`${option.hint} Shortcut: ${option.shortcut}`}
                onClick={() => setTool(option.value)}
              >
                <span>[{option.shortcut}]</span>
                {option.label}
              </button>
            ))}
          </div>

          <p className="tool-hint">{activeTool?.hint}</p>

          <div className="editor-field">
            <span>Zoom</span>
            <div className="zoom-row">
              <button
                className="editor-button"
                type="button"
                title="Fit to screen (F)"
                onClick={fitToScreen}
              >
                Fit
              </button>
              <button
                className="editor-button"
                type="button"
                title="Actual size (0)"
                onClick={() => setZoom(1)}
              >
                100%
              </button>
            </div>
            <input
              type="range"
              min="0.25"
              max="2"
              step="0.05"
              value={zoom}
              aria-label="Zoom"
              onChange={(event) => setZoom(Number(event.currentTarget.value))}
            />
            <span className="editor-value">{Math.round(zoom * 100)}%</span>
          </div>

          <div className="editor-field">
            <span>Color</span>
            <div className="editor-swatches" role="radiogroup" aria-label="Annotation color">
              {colorOptions.map((option) => (
                <button
                  key={option.value}
                  className={`editor-swatch ${color === option.value ? "is-selected" : ""} ${
                    option.value === "#ffffff" ? "editor-swatch--checker" : ""
                  }`}
                  type="button"
                  role="radio"
                  style={{ backgroundColor: option.value }}
                  title={option.label}
                  aria-label={option.label}
                  aria-checked={color === option.value}
                  onClick={() => setColor(option.value)}
                />
              ))}
            </div>
          </div>

          <div className="editor-field">
            <span>Stroke</span>
            <div className="editor-segmented" role="radiogroup" aria-label="Stroke size">
              {strokeOptions.map((option) => (
                <button
                  key={option.value}
                  className={strokeSize === option.value ? "is-selected" : ""}
                  type="button"
                  role="radio"
                  aria-checked={strokeSize === option.value}
                  onClick={() => setStrokeSize(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="editor-field">
            <span>Text / Step Size</span>
            <input
              type="range"
              min="14"
              max="72"
              step="2"
              value={textSize}
              aria-label="Text or step marker size"
              onChange={(event) => setTextSize(Number(event.currentTarget.value))}
            />
            <span className="editor-value">{textSize}px</span>
            {selectedTextAnnotation ? (
              <div className="zoom-row">
                <button
                  className="editor-button"
                  type="button"
                  onClick={() => updateSelectedTextSize(-2)}
                >
                  Smaller
                </button>
                <button
                  className="editor-button"
                  type="button"
                  onClick={() => updateSelectedTextSize(2)}
                >
                  Larger
                </button>
              </div>
            ) : null}
          </div>

          {selectedAnnotation ? (
            <div className="editor-field">
              <span>Z-Order</span>
              <div className="zoom-row">
                <button
                  className="editor-button"
                  type="button"
                  title="Bring to front (Ctrl+])"
                  onClick={() =>
                    commitAnnotations(bringToFront(annotationsRef.current, selectedAnnotation.id))
                  }
                >
                  Bring Front
                </button>
                <button
                  className="editor-button"
                  type="button"
                  title="Send to back (Ctrl+[)"
                  onClick={() =>
                    commitAnnotations(sendToBack(annotationsRef.current, selectedAnnotation.id))
                  }
                >
                  Send Back
                </button>
              </div>
            </div>
          ) : null}

          <div className="editor-actions">
            <button
              className="editor-button"
              type="button"
              disabled={pastAnnotations.length === 0 || isSaving}
              title="Undo (Ctrl+Z)"
              onClick={undoAnnotations}
            >
              Undo
            </button>
            <button
              className="editor-button"
              type="button"
              disabled={futureAnnotations.length === 0 || isSaving}
              title="Redo (Ctrl+Y)"
              onClick={redoAnnotations}
            >
              Redo
            </button>
            <button
              className="editor-button"
              type="button"
              disabled={annotations.length === 0 || isSaving}
              onClick={clearAllAnnotations}
            >
              Clear Annotations
            </button>
            <button
              className="editor-button"
              type="button"
              disabled={!cropSelection || isSaving}
              onClick={() => setCropSelection(null)}
            >
              Clear Crop
            </button>
          </div>

          <div className="shortcut-card">
            <strong>Shortcuts</strong>
            <span>V select, C crop, H pan, P pen, A arrow, R rect, T text, M mark, B blur, N step, E erase.</span>
            <span>Ctrl+Z undo, Ctrl+Y redo, Ctrl+[ back, Ctrl+] front, F fit, 0 actual.</span>
          </div>
        </aside>

        <section className="editor-workspace" aria-label="Screenshot workspace">
          {error ? (
            <div className="editor-alert" role="alert">
              {error}
            </div>
          ) : null}

          <div ref={scrollRef} className={`editor-canvas-scroll ${checkerboardClass}`}>
            <div className="editor-canvas-wrap" style={canvasStyle}>
              <canvas
                ref={canvasRef}
                className={`editor-canvas editor-canvas--${tool} ${
                  isDrawing && tool === "pan" ? "editor-canvas--panning" : ""
                }`}
                aria-label="Screenshot editing canvas"
                tabIndex={0}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishPointer}
                onPointerCancel={finishPointer}
              />
              {textDraft ? (
                <input
                  ref={textInputRef}
                  className="editor-text-input"
                  type="text"
                  autoFocus
                  value={textDraft.value}
                  style={{
                    left: textDraft.left,
                    top: textDraft.top,
                    color: textDraft.color,
                    // Match the on-canvas size at the current zoom so the preview
                    // is a true WYSIWYG. Clamp to 12px so very small zooms remain
                    // readable while the user types.
                    fontSize: `${Math.max(12, textSize * zoom)}px`
                  }}
                  aria-label="Screenshot text label"
                  onChange={(event) => {
                    const nextValue = event.currentTarget.value;
                    setTextDraft((current) =>
                      current ? { ...current, value: nextValue } : current
                    );
                  }}
                  onBlur={commitTextDraft}
                  onKeyDown={handleTextKeyDown}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                />
              ) : null}
              {isLoading ? <div className="editor-loading">Loading screenshot…</div> : null}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
