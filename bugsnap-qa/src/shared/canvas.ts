import type {
  Annotation,
  AnnotationColor,
  CropRect,
  Point,
  StrokeSize
} from "./types";

export function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Annotation image load failed."));
    image.src = dataUrl;
  });
}

export function drawBaseImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
}

export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  annotation: Annotation
): void {
  switch (annotation.type) {
    case "pen":
      drawPen(ctx, annotation.points, annotation.color, annotation.strokeSize);
      break;
    case "rectangle":
      drawRectangle(ctx, annotation.start, annotation.end, annotation.color, annotation.strokeSize);
      break;
    case "arrow":
      drawArrow(ctx, annotation.start, annotation.end, annotation.color, annotation.strokeSize);
      break;
    case "text":
      drawText(ctx, annotation.position, annotation.text, annotation.color, annotation.fontSize);
      break;
    case "blur":
      drawBlur(ctx, annotation.start, annotation.end);
      break;
    case "highlight":
      drawHighlight(ctx, annotation.start, annotation.end, annotation.color);
      break;
    case "step":
      drawStep(ctx, annotation.position, annotation.number, annotation.color, annotation.fontSize);
      break;
  }
}

function withOutline(
  color: AnnotationColor,
  strokeSize: StrokeSize,
  ctx: CanvasRenderingContext2D,
  drawShape: () => void
): void {
  if (color === "#ffffff") {
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = strokeSize + 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    drawShape();
    ctx.restore();
  }
}

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): void {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const headLength = Math.max(12, strokeSize * 5);

  const draw = () => {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(
      end.x - headLength * Math.cos(angle - Math.PI / 6),
      end.y - headLength * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      end.x - headLength * Math.cos(angle + Math.PI / 6),
      end.y - headLength * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  };

  withOutline(color, strokeSize, ctx, draw);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeSize;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  draw();
  ctx.restore();
}

export function drawRectangle(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): void {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);

  withOutline(color, strokeSize, ctx, () => ctx.strokeRect(x, y, width, height));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeSize;
  ctx.lineJoin = "round";
  ctx.strokeRect(x, y, width, height);
  ctx.restore();
}

export function drawPen(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: AnnotationColor,
  strokeSize: StrokeSize
): void {
  if (points.length === 0) {
    return;
  }

  const drawPath = () => {
    if (points.length === 1) {
      // Single-point click — render as a filled dot of stroke diameter.
      ctx.beginPath();
      ctx.arc(points[0].x, points[0].y, Math.max(1, strokeSize / 2), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);

    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const midpoint = {
        x: (previous.x + current.x) / 2,
        y: (previous.y + current.y) / 2
      };
      ctx.quadraticCurveTo(previous.x, previous.y, midpoint.x, midpoint.y);
    }

    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);

    ctx.stroke();
  };

  withOutline(color, strokeSize, ctx, drawPath);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeSize;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  drawPath();
  ctx.restore();
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  position: Point,
  text: string,
  color: AnnotationColor,
  fontSize: number
): void {
  const safeText = text.trim().slice(0, 120);

  if (!safeText) {
    return;
  }

  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = "top";

  const paddingX = 6;
  const paddingY = 4;
  const metrics = ctx.measureText(safeText);
  const ascent = metrics.actualBoundingBoxAscent ?? fontSize * 0.8;
  const descent = metrics.actualBoundingBoxDescent ?? fontSize * 0.25;
  const boxWidth = metrics.width + paddingX * 2;
  const boxHeight = ascent + descent + paddingY * 2;
  const boxX = position.x - paddingX;
  const boxY = position.y - paddingY;

  ctx.fillStyle = color === "#000000" ? "rgba(255,255,255,0.92)" : "rgba(17,24,39,0.85)";
  ctx.fillRect(boxX, boxY, boxWidth, boxHeight);

  if (color === "#ffffff") {
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);
  }

  ctx.fillStyle = color;
  ctx.fillText(safeText, position.x, position.y);
  ctx.restore();
}

export function drawHighlight(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: AnnotationColor
): void {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);

  ctx.save();
  // Use a regular source-over alpha blend (40%) so the highlight is visible on
  // both opaque and partially transparent canvases. White stays white — visible
  // on dark screenshots, intentionally faint on light ones.
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
}

export function drawStep(
  ctx: CanvasRenderingContext2D,
  position: Point,
  num: number,
  color: AnnotationColor,
  fontSize: number
): void {
  const radius = Math.max(14, fontSize * 0.8);
  ctx.save();
  ctx.beginPath();
  ctx.arc(position.x, position.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color === "#ffffff" ? "#111827" : "#ffffff";
  ctx.stroke();

  ctx.fillStyle = color === "#ffffff" || color === "#eab308" ? "#111827" : "#ffffff";
  ctx.font = `800 ${Math.round(radius * 1.05)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(num), position.x, position.y + 1);
  ctx.restore();
}

export function drawBlur(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point
): void {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.max(2, Math.abs(end.x - start.x));
  const height = Math.max(2, Math.abs(end.y - start.y));

  // Sample from whatever is currently on the canvas at this point in the
  // annotation render order — so previously-drawn pen/text/etc. are blurred
  // too, not just the un-annotated base image.
  const scale = Math.max(0.05, Math.min(0.2, 30 / Math.max(width, height)));
  const tmpCanvas = document.createElement("canvas");
  tmpCanvas.width = Math.max(2, Math.round(width * scale));
  tmpCanvas.height = Math.max(2, Math.round(height * scale));
  const tmpCtx = tmpCanvas.getContext("2d");

  if (!tmpCtx) {
    return;
  }

  try {
    tmpCtx.imageSmoothingEnabled = true;
    tmpCtx.drawImage(ctx.canvas, x, y, width, height, 0, 0, tmpCanvas.width, tmpCanvas.height);
  } catch {
    // Tainted canvas — fall back to an opaque overlay rather than crash.
    ctx.save();
    ctx.fillStyle = "rgba(80, 80, 100, 0.85)";
    ctx.fillRect(x, y, width, height);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "low";
  ctx.drawImage(tmpCanvas, 0, 0, tmpCanvas.width, tmpCanvas.height, x, y, width, height);
  ctx.restore();
}

export function renderAnnotations(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  annotations: Annotation[],
  previewAnnotation?: Annotation | null
): void {
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Canvas rendering context is unavailable.");
  }

  drawBaseImage(ctx, image, canvas.width, canvas.height);
  annotations.forEach((annotation) => drawAnnotation(ctx, annotation));

  if (previewAnnotation) {
    drawAnnotation(ctx, previewAnnotation);
  }
}

export function exportCanvasAsPng(canvas: HTMLCanvasElement): string {
  const dataUrl = canvas.toDataURL("image/png");

  if (!dataUrl.startsWith("data:image/png")) {
    throw new Error("Canvas export failed.");
  }

  return dataUrl;
}

export function exportCanvasAs(
  canvas: HTMLCanvasElement,
  format: "png" | "jpeg" | "webp",
  quality = 0.92
): string {
  const mime = format === "png" ? "image/png" : `image/${format}`;
  const dataUrl = canvas.toDataURL(mime, format === "png" ? undefined : quality);

  if (!dataUrl.startsWith(`data:${mime}`)) {
    throw new Error("Canvas export failed.");
  }

  return dataUrl;
}

export function normalizeCropRect(
  start: Point,
  end: Point,
  maxWidth: number,
  maxHeight: number
): CropRect {
  const rawX = Math.min(start.x, end.x);
  const rawY = Math.min(start.y, end.y);
  const rawWidth = Math.abs(end.x - start.x);
  const rawHeight = Math.abs(end.y - start.y);
  const x = Math.max(0, Math.min(rawX, maxWidth));
  const y = Math.max(0, Math.min(rawY, maxHeight));
  const width = Math.max(1, Math.min(rawWidth, maxWidth - x));
  const height = Math.max(1, Math.min(rawHeight, maxHeight - y));

  return { x, y, width, height };
}

export function cropCanvasAsPng(canvas: HTMLCanvasElement, cropRect: CropRect): string {
  return cropCanvasAs(canvas, cropRect, "png");
}

export function cropCanvasAs(
  canvas: HTMLCanvasElement,
  cropRect: CropRect,
  format: "png" | "jpeg" | "webp",
  quality = 0.92
): string {
  const outputCanvas = document.createElement("canvas");
  const outputContext = outputCanvas.getContext("2d");

  if (!outputContext) {
    throw new Error("Canvas crop failed.");
  }

  outputCanvas.width = Math.round(cropRect.width);
  outputCanvas.height = Math.round(cropRect.height);
  outputContext.drawImage(
    canvas,
    cropRect.x,
    cropRect.y,
    cropRect.width,
    cropRect.height,
    0,
    0,
    outputCanvas.width,
    outputCanvas.height
  );

  return exportCanvasAs(outputCanvas, format, quality);
}

export function getCanvasPoint(event: PointerEvent, canvas: HTMLCanvasElement): Point {
  const rect = canvas.getBoundingClientRect();

  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height
  };
}

export function hitTestPenStroke(
  points: Point[],
  point: Point,
  threshold = 8
): boolean {
  if (points.length === 0) {
    return false;
  }

  if (points.length === 1) {
    return Math.hypot(points[0].x - point.x, points[0].y - point.y) <= threshold;
  }

  for (let index = 1; index < points.length; index += 1) {
    if (distanceToSegment(point, points[index - 1], points[index]) <= threshold) {
      return true;
    }
  }
  return false;
}

export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared === 0) {
    return Math.hypot(point.x - a.x, point.y - a.y);
  }

  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}
