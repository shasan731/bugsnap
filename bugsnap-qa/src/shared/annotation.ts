import { createId } from "./id";
import type {
  Annotation,
  AnnotationColor,
  ArrowAnnotation,
  BlurAnnotation,
  HighlightAnnotation,
  PenAnnotation,
  Point,
  RectangleAnnotation,
  StepAnnotation,
  StrokeSize,
  TextAnnotation
} from "./types";

export function createAnnotationId(): string {
  return createId("annotation");
}

export function createPenAnnotation(
  point: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): PenAnnotation {
  return {
    id: createAnnotationId(),
    type: "pen",
    points: [point],
    color,
    strokeSize
  };
}

export function appendPenPoint(annotation: PenAnnotation, point: Point): PenAnnotation {
  return {
    ...annotation,
    points: [...annotation.points, point]
  };
}

export function createRectangleAnnotation(
  start: Point,
  end: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): RectangleAnnotation {
  return {
    id: createAnnotationId(),
    type: "rectangle",
    start,
    end,
    color,
    strokeSize
  };
}

export function createArrowAnnotation(
  start: Point,
  end: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): ArrowAnnotation {
  return {
    id: createAnnotationId(),
    type: "arrow",
    start,
    end,
    color,
    strokeSize
  };
}

export function createTextAnnotation(
  position: Point,
  text: string,
  color: AnnotationColor,
  fontSize = 22
): TextAnnotation {
  return {
    id: createAnnotationId(),
    type: "text",
    position,
    text,
    color,
    fontSize
  };
}

export function createBlurAnnotation(start: Point, end: Point): BlurAnnotation {
  return {
    id: createAnnotationId(),
    type: "blur",
    start,
    end
  };
}

export function createHighlightAnnotation(
  start: Point,
  end: Point,
  color: AnnotationColor
): HighlightAnnotation {
  return {
    id: createAnnotationId(),
    type: "highlight",
    start,
    end,
    color
  };
}

export function createStepAnnotation(
  position: Point,
  number: number,
  color: AnnotationColor,
  fontSize = 28
): StepAnnotation {
  return {
    id: createAnnotationId(),
    type: "step",
    position,
    number,
    color,
    fontSize
  };
}

export function normalizePoint(point: Point, width: number, height: number): Point {
  return {
    x: Math.min(Math.max(point.x, 0), width),
    y: Math.min(Math.max(point.y, 0), height)
  };
}

export function clearAnnotations(): Annotation[] {
  return [];
}

export function isMeaningfulDrag(start: Point, end: Point): boolean {
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  return distance >= 4;
}

export function nextStepNumber(annotations: Annotation[]): number {
  return (
    annotations.filter((annotation) => annotation.type === "step").length + 1
  );
}

function translatePoint(point: Point, dx: number, dy: number): Point {
  return { x: point.x + dx, y: point.y + dy };
}

function rectIntersects(
  rect: { x: number; y: number; width: number; height: number },
  pointA: Point,
  pointB: Point
): boolean {
  const minX = Math.min(pointA.x, pointB.x);
  const minY = Math.min(pointA.y, pointB.y);
  const maxX = Math.max(pointA.x, pointB.x);
  const maxY = Math.max(pointA.y, pointB.y);
  return (
    maxX >= rect.x &&
    minX <= rect.x + rect.width &&
    maxY >= rect.y &&
    minY <= rect.y + rect.height
  );
}

export function translateAndClipAnnotations(
  annotations: Annotation[],
  cropRect: { x: number; y: number; width: number; height: number }
): Annotation[] {
  const dx = -cropRect.x;
  const dy = -cropRect.y;
  const cropBox = { x: 0, y: 0, width: cropRect.width, height: cropRect.height };
  const next: Annotation[] = [];

  for (const annotation of annotations) {
    if (annotation.type === "pen") {
      const shifted = annotation.points.map((point) => translatePoint(point, dx, dy));
      const visible = shifted.some(
        (point) =>
          point.x >= cropBox.x &&
          point.x <= cropBox.x + cropBox.width &&
          point.y >= cropBox.y &&
          point.y <= cropBox.y + cropBox.height
      );
      if (visible) {
        next.push({ ...annotation, points: shifted });
      }
      continue;
    }

    if (
      annotation.type === "rectangle" ||
      annotation.type === "arrow" ||
      annotation.type === "highlight" ||
      annotation.type === "blur"
    ) {
      const start = translatePoint(annotation.start, dx, dy);
      const end = translatePoint(annotation.end, dx, dy);
      if (rectIntersects(cropBox, start, end)) {
        next.push({ ...annotation, start, end });
      }
      continue;
    }

    const position = translatePoint(annotation.position, dx, dy);
    if (
      position.x >= cropBox.x - 32 &&
      position.x <= cropBox.x + cropBox.width + 32 &&
      position.y >= cropBox.y - 32 &&
      position.y <= cropBox.y + cropBox.height + 32
    ) {
      next.push({ ...annotation, position });
    }
  }

  return next;
}

export function bringToFront(annotations: Annotation[], id: string): Annotation[] {
  const target = annotations.find((annotation) => annotation.id === id);
  if (!target) {
    return annotations;
  }
  return [...annotations.filter((annotation) => annotation.id !== id), target];
}

export function sendToBack(annotations: Annotation[], id: string): Annotation[] {
  const target = annotations.find((annotation) => annotation.id === id);
  if (!target) {
    return annotations;
  }
  return [target, ...annotations.filter((annotation) => annotation.id !== id)];
}
