import { formatTimestampForFile } from "./date";

const FALLBACK_TITLE = "untitled-bug";

export function sanitizeFilenamePart(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return slug || FALLBACK_TITLE;
}

export function createBugReportFileName(title: string, timestamp?: string | Date, ext = "md"): string {
  return `bug-report-${sanitizeFilenamePart(title)}-${formatTimestampForFile(timestamp)}.${ext}`;
}

export function createCsvReportFileName(title: string, timestamp?: string | Date): string {
  return `bug-report-${sanitizeFilenamePart(title)}-${formatTimestampForFile(timestamp)}.csv`;
}

export function createScreenshotFileName(
  title: string,
  timestamp?: string | Date,
  ext = "png"
): string {
  return `bug-screenshot-${sanitizeFilenamePart(title)}-${formatTimestampForFile(timestamp)}.${ext}`;
}

function triggerDownload(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/markdown;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  try {
    triggerDownload(url, filename);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function downloadImageDataUrl(filename: string, dataUrl: string): Promise<void> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);

  try {
    triggerDownload(url, filename);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function downloadPngDataUrl(filename: string, dataUrl: string): void {
  if (!dataUrl.startsWith("data:image/")) {
    throw new Error("Download failed because the screenshot is not an image data URL.");
  }

  void downloadImageDataUrl(filename, dataUrl);
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const response = await fetch(dataUrl);
  return response.blob();
}
