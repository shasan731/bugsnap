import { formatDateTime, formatIsoDateTime } from "./date";
import type { BugReportForm, PageContext } from "./types";

type GenerateCsvInput = {
  form: BugReportForm;
  context: PageContext | null;
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  screenshotFileName: string | null;
};

const DANGEROUS_LEADING_CHARS = /^\s*[=+\-@\t\r]/;

function csvCell(value: string | number | null | undefined): string {
  let text = String(value ?? "").replace(/\r\n/g, "\n");

  if (DANGEROUS_LEADING_CHARS.test(text)) {
    // Strip any leading whitespace so the apostrophe lands on the formula char.
    text = `'${text.replace(/^\s+/, "")}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function generateCsvReport({
  form,
  context,
  screenshotDataUrl,
  originalScreenshotDataUrl,
  screenshotFileName
}: GenerateCsvInput): string {
  const screenshotCaptured = screenshotDataUrl ? "Yes" : "No";
  const screenshotAnnotated =
    screenshotDataUrl && originalScreenshotDataUrl && screenshotDataUrl !== originalScreenshotDataUrl
      ? "Yes"
      : "No";

  const headers = [
    "Bug Title",
    "Severity",
    "Priority",
    "Environment",
    "Module / Feature",
    "Reported At",
    "Reported At (ISO)",
    "Page Title",
    "URL",
    "Viewport",
    "Device Pixel Ratio",
    "Browser",
    "Extension Version",
    "Steps to Reproduce",
    "Expected Result",
    "Actual Result",
    "Additional Notes",
    "Screenshot Captured",
    "Screenshot Annotated",
    "Screenshot File"
  ];

  const row = [
    form.title,
    form.severity,
    form.priority,
    form.environment,
    form.module,
    context ? formatDateTime(context.capturedAt) : formatDateTime(),
    context ? formatIsoDateTime(context.capturedAt) : formatIsoDateTime(),
    context?.title,
    context?.url,
    context ? `${context.viewportWidth}x${context.viewportHeight}` : "",
    context?.devicePixelRatio,
    context?.userAgent,
    context?.extensionVersion,
    form.stepsToReproduce,
    form.expectedResult,
    form.actualResult,
    form.notes,
    screenshotCaptured,
    screenshotAnnotated,
    screenshotFileName ?? ""
  ];

  return `${headers.map(csvCell).join(",")}\n${row.map(csvCell).join(",")}\n`;
}
