export type Severity = "Blocker" | "Critical" | "Major" | "Minor" | "Trivial";

export type Priority = "P0" | "P1" | "P2" | "P3";

export type Environment = "Production" | "Staging" | "Development" | "Local" | "UAT";

export type PageContext = {
  url: string;
  title: string;
  userAgent: string;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  capturedAt: string;
  extensionVersion: string;
};

export type BugReportForm = {
  title: string;
  severity: Severity | "";
  priority: Priority | "";
  environment: Environment | "";
  module: string;
  stepsToReproduce: string;
  expectedResult: string;
  actualResult: string;
  notes: string;
};

export type Screenshot = {
  id: string;
  label: string;
  dataUrl: string;
  originalDataUrl: string | null;
  annotations: Annotation[];
  createdAt: string;
};

export type BugDraft = {
  id?: string;
  name?: string;
  form: BugReportForm;
  context: PageContext | null;
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  annotations?: Annotation[];
  screenshots?: Screenshot[];
  updatedAt: string;
};

export type ValidationErrors = Partial<Record<keyof BugReportForm, string>>;

export type RuntimeMessage =
  | { type: "GET_ACTIVE_TAB_CONTEXT" }
  | { type: "CAPTURE_VISIBLE_TAB" }
  | { type: "CAPTURE_FULL_PAGE" }
  | { type: "PICK_ELEMENT" }
  | { type: "OPEN_POPUP" };

export type ElementInfo = {
  selector: string;
  outerHTML: string;
  tag: string;
};

export type RuntimeResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type AnnotationTool =
  | "pen"
  | "arrow"
  | "rectangle"
  | "text"
  | "blur"
  | "highlight"
  | "step";

export type AnnotationColor =
  | "#ef4444"
  | "#eab308"
  | "#22c55e"
  | "#3b82f6"
  | "#000000"
  | "#ffffff";

export type StrokeSize = 2 | 4 | 6;

export type Point = {
  x: number;
  y: number;
};

export type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PenAnnotation = {
  id: string;
  type: "pen";
  points: Point[];
  color: AnnotationColor;
  strokeSize: StrokeSize;
};

export type RectangleAnnotation = {
  id: string;
  type: "rectangle";
  start: Point;
  end: Point;
  color: AnnotationColor;
  strokeSize: StrokeSize;
};

export type ArrowAnnotation = {
  id: string;
  type: "arrow";
  start: Point;
  end: Point;
  color: AnnotationColor;
  strokeSize: StrokeSize;
};

export type TextAnnotation = {
  id: string;
  type: "text";
  position: Point;
  text: string;
  color: AnnotationColor;
  fontSize: number;
};

export type BlurAnnotation = {
  id: string;
  type: "blur";
  start: Point;
  end: Point;
};

export type HighlightAnnotation = {
  id: string;
  type: "highlight";
  start: Point;
  end: Point;
  color: AnnotationColor;
};

export type StepAnnotation = {
  id: string;
  type: "step";
  position: Point;
  number: number;
  color: AnnotationColor;
  fontSize: number;
};

export type Annotation =
  | PenAnnotation
  | RectangleAnnotation
  | ArrowAnnotation
  | TextAnnotation
  | BlurAnnotation
  | HighlightAnnotation
  | StepAnnotation;

export type EditorMode = "annotate" | "crop";

export type SaveStatus =
  | "ready"
  | "unsaved"
  | "saving"
  | "saved"
  | "error"
  | "copied-md"
  | "copied-csv"
  | "copied-png"
  | "copied-rich";

export type ExportFormat = "markdown" | "csv" | "json" | "yaml" | "jira" | "html";

export type TrackerType = "jira" | "github" | "gitlab";

export type TrackerConfig = {
  type: TrackerType;
  baseUrl: string;
  project: string;
  token: string;
  username?: string;
};

export type ExtensionSettings = {
  theme: "light" | "dark" | "auto";
  defaultEnvironment: Environment | "";
  defaultSeverity: Severity | "";
  defaultPriority: Priority | "";
  defaultModule: string;
  markdownTemplate: string;
  imageFormat: "png" | "jpeg" | "webp";
  imageQuality: number;
  trackers: TrackerConfig[];
  requiredFields: (keyof BugReportForm)[];
  modulePresets: string[];
  showCheckerboard: boolean;
  enableSounds: boolean;
};

export const DEFAULT_MARKDOWN_TEMPLATE = `# Bug Report: {{title}}

## Summary

- Severity: {{severity}}
- Priority: {{priority}}
- Environment: {{environment}}
- Module / Feature: {{module}}
- Reported At: {{reportedAt}}

## Page Context

- Page Title: {{pageTitle}}
- URL: {{url}}
- Viewport: {{viewport}}
- Device Pixel Ratio: {{devicePixelRatio}}
- Browser: {{browser}}
- Extension Version: {{extensionVersion}}

## Steps to Reproduce

{{steps}}

## Expected Result

{{expectedResult}}

## Actual Result

{{actualResult}}

## Additional Notes

{{notes}}

## Screenshot

Screenshot captured: {{screenshotCaptured}}
Screenshot annotated: {{screenshotAnnotated}}
Screenshot file: {{screenshotFile}}
`;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  theme: "auto",
  defaultEnvironment: "",
  defaultSeverity: "",
  defaultPriority: "",
  defaultModule: "",
  markdownTemplate: DEFAULT_MARKDOWN_TEMPLATE,
  imageFormat: "png",
  imageQuality: 0.92,
  trackers: [],
  requiredFields: [
    "title",
    "severity",
    "priority",
    "environment",
    "stepsToReproduce",
    "expectedResult",
    "actualResult"
  ],
  modulePresets: ["Authentication", "Billing", "Dashboard", "User Management", "Reports"],
  showCheckerboard: true,
  enableSounds: false
};

export const severityOptions: Severity[] = ["Blocker", "Critical", "Major", "Minor", "Trivial"];
export const priorityOptions: Priority[] = ["P0", "P1", "P2", "P3"];
export const environmentOptions: Environment[] = [
  "Production",
  "Staging",
  "Development",
  "Local",
  "UAT"
];
