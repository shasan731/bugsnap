import { formatDateTime, formatIsoDateTime } from "./date";
import { DEFAULT_MARKDOWN_TEMPLATE, type BugReportForm, type PageContext } from "./types";

type GenerateMarkdownInput = {
  form: BugReportForm;
  context: PageContext | null;
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  screenshotFileName: string | null;
  template?: string;
};

function escapeMarkdownInline(value: string): string {
  // Backslash first, then characters that have special meaning inline. `>` is
  // included so page titles like "Foo > Bar" don't accidentally become a
  // blockquote when interpolated inside a list item.
  return value.replace(/\\/g, "\\\\").replace(/([`*_{}[\]#!|>])/g, "\\$1");
}

function inlineValue(value: string | number | null | undefined, fallback = "Not available"): string {
  const text = String(value ?? "").trim();
  return text ? escapeMarkdownInline(text) : fallback;
}

function blockValue(value: string, fallback = "Not provided"): string {
  const text = value.trim().replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return text || fallback;
}

function formatSteps(value: string): string {
  const steps = value
    .split(/\r?\n/)
    .map((step) => step.trim())
    .filter(Boolean);

  if (steps.length === 0) {
    return "Not provided";
  }

  return steps.map((step, index) => `${index + 1}. ${escapeMarkdownInline(step)}`).join("\n");
}

export function generateMarkdownReport({
  form,
  context,
  screenshotDataUrl,
  originalScreenshotDataUrl,
  screenshotFileName,
  template
}: GenerateMarkdownInput): string {
  const screenshotCaptured = screenshotDataUrl ? "Yes" : "No";
  const screenshotAnnotated =
    screenshotDataUrl && originalScreenshotDataUrl && screenshotDataUrl !== originalScreenshotDataUrl
      ? "Yes"
      : "No";
  const viewport = context
    ? `${context.viewportWidth}x${context.viewportHeight}`
    : "Not available";

  const reportedAtRaw = context ? context.capturedAt : new Date().toISOString();
  const reportedAt = `${formatDateTime(reportedAtRaw)} [ISO: ${formatIsoDateTime(reportedAtRaw)}]`;

  const values: Record<string, string> = {
    title: inlineValue(form.title, "Untitled Bug"),
    severity: inlineValue(form.severity),
    priority: inlineValue(form.priority),
    environment: inlineValue(form.environment),
    module: inlineValue(form.module, "Not provided"),
    reportedAt,
    pageTitle: inlineValue(context?.title),
    url: inlineValue(context?.url),
    viewport,
    devicePixelRatio: inlineValue(context?.devicePixelRatio),
    browser: inlineValue(context?.userAgent),
    extensionVersion: inlineValue(context?.extensionVersion),
    steps: formatSteps(form.stepsToReproduce),
    expectedResult: blockValue(form.expectedResult),
    actualResult: blockValue(form.actualResult),
    notes: blockValue(form.notes),
    screenshotCaptured,
    screenshotAnnotated,
    screenshotFile: screenshotFileName ?? "Not available"
  };

  const source = template && template.trim() ? template : DEFAULT_MARKDOWN_TEMPLATE;

  return source.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    return values[key] !== undefined ? values[key] : `{{${key}}}`;
  });
}

export function generateJiraMarkdown(markdown: string): string {
  return markdown
    .replace(/^# (.+)$/gm, "h1. $1")
    .replace(/^## (.+)$/gm, "h2. $1")
    .replace(/^### (.+)$/gm, "h3. $1")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/^- /gm, "* ");
}

export function generateHtmlReport(markdown: string): string {
  const escapeHtml = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const html = escapeHtml(markdown)
    .replace(/^# (.+)$/gm, "<h1>$1</h1>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^- (.+)$/gm, "<li>$1</li>")
    .replace(/\n\n/g, "</p><p>");

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Bug Report</title>
<style>body{font-family:system-ui,sans-serif;max-width:780px;margin:2rem auto;padding:0 1rem;color:#172033}h1{font-size:24px}h2{font-size:18px;margin-top:24px}h3{font-size:14px}li{margin:4px 0}</style>
</head><body><p>${html}</p></body></html>`;
}
