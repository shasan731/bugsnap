import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  captureFullPage,
  captureVisibleTab,
  getActiveTabContext,
  openScreenshotEditor,
  pickElement
} from "../shared/chromeApi";
import { generateCsvReport } from "../shared/csv";
import { formatDateTime } from "../shared/date";
import {
  createBugReportFileName,
  createCsvReportFileName,
  createScreenshotFileName,
  dataUrlToBlob,
  downloadImageDataUrl,
  downloadTextFile
} from "../shared/file";
import { generateHtmlReport, generateJiraMarkdown, generateMarkdownReport } from "../shared/markdown";
import {
  clearDraft,
  deleteDraft,
  listDrafts,
  loadDraft,
  loadDraftById,
  loadSettings,
  saveDraft,
  saveSettings,
  type DraftIndexEntry
} from "../shared/storage";
import { applyTheme, watchSystemTheme } from "../shared/theme";
import { submitToTracker } from "../shared/trackers";
import {
  DEFAULT_SETTINGS,
  type BugDraft,
  type BugReportForm,
  type ExportFormat,
  type ExtensionSettings,
  type PageContext,
  type SaveStatus,
  type Screenshot,
  type TrackerConfig,
  type ValidationErrors
} from "../shared/types";
import {
  hasValidationErrors,
  validateBugReportForm,
  validateField,
  validationOrder
} from "../shared/validators";
import { BugReportForm as BugReportFormComponent, type FormFieldRefs } from "./components/BugReportForm";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { CsvPreviewTable } from "./components/CsvPreviewTable";
import { DraftsPanel } from "./components/DraftsPanel";
import { Header } from "./components/Header";
import { PageContextCard } from "./components/PageContextCard";
import { ScreenshotCard } from "./components/ScreenshotCard";
import { ScreenshotsGallery } from "./components/ScreenshotsGallery";
import { SettingsPanel } from "./components/SettingsPanel";
import { StepIndicator } from "./components/StepIndicator";

type PopupTab = "report" | "screenshot" | "export" | "drafts" | "settings";

const STEP_DEFINITIONS: { id: PopupTab; label: string }[] = [
  { id: "report", label: "Report" },
  { id: "screenshot", label: "Screenshot" },
  { id: "export", label: "Export" }
];

const TAB_TO_STEP: Record<PopupTab, PopupTab | null> = {
  report: "report",
  screenshot: "screenshot",
  export: "export",
  drafts: null,
  settings: null
};

type ConfirmRequest = {
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
};

function createEmptyForm(settings: ExtensionSettings): BugReportForm {
  return {
    title: "",
    severity: settings.defaultSeverity,
    priority: settings.defaultPriority,
    environment: settings.defaultEnvironment,
    module: settings.defaultModule,
    stepsToReproduce: "",
    expectedResult: "",
    actualResult: "",
    notes: ""
  };
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

function getScreenshotFileName(
  form: BugReportForm,
  context: PageContext | null,
  screenshotDataUrl: string | null,
  imageFormat: ExtensionSettings["imageFormat"]
): string | null {
  return screenshotDataUrl
    ? createScreenshotFileName(form.title, context?.capturedAt, imageFormat)
    : null;
}

function toYaml(form: BugReportForm, context: PageContext | null): string {
  const indent = (value: string): string =>
    value
      .split("\n")
      .map((line) => `  ${line}`)
      .join("\n");

  const safe = (value: string): string => JSON.stringify(value ?? "");

  return [
    `title: ${safe(form.title)}`,
    `severity: ${safe(form.severity)}`,
    `priority: ${safe(form.priority)}`,
    `environment: ${safe(form.environment)}`,
    `module: ${safe(form.module)}`,
    `context:`,
    indent(`url: ${safe(context?.url ?? "")}`),
    indent(`title: ${safe(context?.title ?? "")}`),
    indent(`userAgent: ${safe(context?.userAgent ?? "")}`),
    indent(`viewport: ${safe(`${context?.viewportWidth ?? ""}x${context?.viewportHeight ?? ""}`)}`),
    `stepsToReproduce: ${safe(form.stepsToReproduce)}`,
    `expectedResult: ${safe(form.expectedResult)}`,
    `actualResult: ${safe(form.actualResult)}`,
    `notes: ${safe(form.notes)}`
  ].join("\n");
}

function toJson(form: BugReportForm, context: PageContext | null): string {
  return JSON.stringify({ form, context }, null, 2);
}

export function Popup() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<PopupTab>("report");
  const [form, setForm] = useState<BugReportForm>(() => createEmptyForm(DEFAULT_SETTINGS));
  const [context, setContext] = useState<PageContext | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [originalScreenshotDataUrl, setOriginalScreenshotDataUrl] = useState<string | null>(null);
  const [screenshots, setScreenshots] = useState<Screenshot[]>([]);
  const [activeScreenshotIndex, setActiveScreenshotIndex] = useState<number>(-1);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("ready");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [operationSuccess, setOperationSuccess] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [showValidationSummary, setShowValidationSummary] = useState(false);
  const [drafts, setDrafts] = useState<DraftIndexEntry[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("markdown");
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [trackerSubmitting, setTrackerSubmitting] = useState(false);
  const [csvAsTable, setCsvAsTable] = useState(true);
  const supportsFullPage = typeof OffscreenCanvas !== "undefined";

  const hasHydratedRef = useRef(false);
  const pauseAutosaveUntilRef = useRef(0);
  const lastSavedAtRef = useRef<string | null>(null);
  const formRef = useRef(form);
  const draftIdRef = useRef<string | null>(null);
  const fieldRefs: FormFieldRefs = useRef({});
  const popupContentRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Partial<Record<PopupTab, HTMLButtonElement | null>>>({});

  function pauseAutosave(durationMs = 1500): void {
    pauseAutosaveUntilRef.current = Date.now() + durationMs;
  }

  useEffect(() => {
    lastSavedAtRef.current = lastSavedAt;
  }, [lastSavedAt]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    draftIdRef.current = draftId;
  }, [draftId]);

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== "auto") {
      return;
    }
    return watchSystemTheme(() => applyTheme(settings.theme));
  }, [settings.theme]);

  const screenshotFileName = getScreenshotFileName(
    form,
    context,
    screenshotDataUrl,
    settings.imageFormat
  );

  const markdownPreview = useMemo(
    () =>
      generateMarkdownReport({
        form,
        context,
        screenshotDataUrl,
        originalScreenshotDataUrl,
        screenshotFileName,
        template: settings.markdownTemplate
      }),
    [
      context,
      form,
      originalScreenshotDataUrl,
      screenshotDataUrl,
      screenshotFileName,
      settings.markdownTemplate
    ]
  );

  const csvPreview = useMemo(
    () =>
      generateCsvReport({
        form,
        context,
        screenshotDataUrl,
        originalScreenshotDataUrl,
        screenshotFileName
      }),
    [context, form, originalScreenshotDataUrl, screenshotDataUrl, screenshotFileName]
  );

  const exportContent = useMemo(() => {
    switch (exportFormat) {
      case "csv":
        return csvPreview;
      case "json":
        return toJson(form, context);
      case "yaml":
        return toYaml(form, context);
      case "jira":
        return generateJiraMarkdown(markdownPreview);
      case "html":
        return generateHtmlReport(markdownPreview);
      case "markdown":
      default:
        return markdownPreview;
    }
  }, [context, csvPreview, exportFormat, form, markdownPreview]);

  const buildDraft = useCallback(
    (overrides: Partial<BugDraft> = {}): BugDraft => ({
      id: draftId ?? undefined,
      name: form.title || undefined,
      form,
      context,
      screenshotDataUrl,
      originalScreenshotDataUrl,
      screenshots,
      updatedAt: new Date().toISOString(),
      ...overrides
    }),
    [
      context,
      draftId,
      form,
      originalScreenshotDataUrl,
      screenshotDataUrl,
      screenshots
    ]
  );

  const refreshDraftList = useCallback(async () => {
    try {
      const list = await listDrafts();
      setDrafts(list);
    } catch {
      // ignore
    }
  }, []);

  function applyDraft(loadedDraft: BugDraft): void {
    setForm({ ...createEmptyForm(settings), ...loadedDraft.form });
    setContext(loadedDraft.context);
    setScreenshotDataUrl(loadedDraft.screenshotDataUrl);
    setOriginalScreenshotDataUrl(loadedDraft.originalScreenshotDataUrl);
    setScreenshots(loadedDraft.screenshots ?? []);
    setActiveScreenshotIndex(-1);
    setLastSavedAt(loadedDraft.updatedAt);
    setSaveStatus("saved");
    setDraftId(loadedDraft.id ?? null);
  }

  const refreshDraftAssets = useCallback(async () => {
    try {
      const loadedDraft = await loadDraft();

      if (!loadedDraft || loadedDraft.updatedAt === lastSavedAtRef.current) {
        return;
      }

      setContext(loadedDraft.context);
      setScreenshotDataUrl(loadedDraft.screenshotDataUrl);
      setOriginalScreenshotDataUrl(loadedDraft.originalScreenshotDataUrl);
      setScreenshots(loadedDraft.screenshots ?? []);
      setLastSavedAt(loadedDraft.updatedAt);
      setOperationSuccess("Screenshot preview refreshed from editor.");
      setSaveStatus("saved");
    } catch {
      setOperationError("Draft refresh failed.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initializePopup(): Promise<void> {
      let loadedDraft: BugDraft | null = null;
      let loadedSettings: ExtensionSettings = DEFAULT_SETTINGS;

      try {
        loadedSettings = await loadSettings();
        if (!cancelled) {
          setSettings(loadedSettings);
        }
      } catch {
        // use defaults
      }

      try {
        loadedDraft = await loadDraft();
      } catch {
        if (!cancelled) {
          setOperationError("Draft load failed.");
        }
      }

      if (cancelled) {
        return;
      }

      if (loadedDraft) {
        applyDraft(loadedDraft);
      } else {
        setForm(createEmptyForm(loadedSettings));
      }

      try {
        const activeContext = await getActiveTabContext();

        if (!cancelled) {
          setContext(activeContext);
        }
      } catch {
        if (!cancelled) {
          setOperationError("Active tab context could not be collected.");
        }
      }

      if (cancelled) {
        return;
      }

      hasHydratedRef.current = true;

      if (!loadedDraft) {
        setSaveStatus("ready");
      }

      void refreshDraftList();
    }

    initializePopup();

    return () => {
      cancelled = true;
    };
  }, [refreshDraftList]);

  useEffect(() => {
    function handleVisibilityChange(): void {
      if (document.visibilityState === "visible") {
        void refreshDraftAssets();
      }
    }

    window.addEventListener("focus", refreshDraftAssets);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let storageListener:
      | ((changes: Record<string, chrome.storage.StorageChange>) => void)
      | null = null;
    if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
      storageListener = (changes) => {
        if ("bugsnapQaDraftsIndex" in changes) {
          void refreshDraftList();
        }
      };
      chrome.storage.onChanged.addListener(storageListener);
    }

    return () => {
      window.removeEventListener("focus", refreshDraftAssets);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (storageListener && chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(storageListener);
      }
    };
  }, [refreshDraftAssets, refreshDraftList]);

  useEffect(() => {
    if (!hasHydratedRef.current) {
      return;
    }

    if (Date.now() < pauseAutosaveUntilRef.current) {
      return;
    }

    setSaveStatus("unsaved");

    const timerId = window.setTimeout(async () => {
      if (Date.now() < pauseAutosaveUntilRef.current) {
        return;
      }
      try {
        const nextDraft = buildDraft();
        setSaveStatus("saving");
        const result = await saveDraft(nextDraft);
        if (!draftIdRef.current && result.id) {
          setDraftId(result.id);
        }
        setLastSavedAt(nextDraft.updatedAt);
        setSaveStatus("saved");
        if (result.warning) {
          setStorageWarning(result.warning);
        } else {
          setStorageWarning(null);
        }
        await refreshDraftList();
      } catch {
        setSaveStatus("unsaved");
        setOperationError("Draft save failed. Use Save Draft to retry.");
      }
    }, 500);

    return () => window.clearTimeout(timerId);
  }, [buildDraft, refreshDraftList]);

  const contextRef = useRef(context);
  const screenshotDataUrlRef = useRef(screenshotDataUrl);
  const originalScreenshotDataUrlRef = useRef(originalScreenshotDataUrl);
  const screenshotsRef = useRef(screenshots);

  useEffect(() => {
    contextRef.current = context;
  }, [context]);
  useEffect(() => {
    screenshotDataUrlRef.current = screenshotDataUrl;
  }, [screenshotDataUrl]);
  useEffect(() => {
    originalScreenshotDataUrlRef.current = originalScreenshotDataUrl;
  }, [originalScreenshotDataUrl]);
  useEffect(() => {
    screenshotsRef.current = screenshots;
  }, [screenshots]);

  useEffect(() => {
    async function flushOnHide(): Promise<void> {
      if (document.visibilityState !== "hidden" || !hasHydratedRef.current) {
        return;
      }
      try {
        const result = await saveDraft({
          id: draftIdRef.current ?? undefined,
          name: formRef.current.title || undefined,
          form: formRef.current,
          context: contextRef.current,
          screenshotDataUrl: screenshotDataUrlRef.current,
          originalScreenshotDataUrl: originalScreenshotDataUrlRef.current,
          screenshots: screenshotsRef.current,
          updatedAt: new Date().toISOString()
        });
        if (!draftIdRef.current && result.id) {
          draftIdRef.current = result.id;
        }
      } catch {
        // best effort.
      }
    }

    function handleHide(): void {
      void flushOnHide();
    }

    document.addEventListener("visibilitychange", handleHide);
    window.addEventListener("pagehide", handleHide);
    // Note: do NOT listen to "blur" — it fires when the popup loses focus to
    // its own ConfirmDialog overlay, causing wasted saves on every confirm.

    return () => {
      document.removeEventListener("visibilitychange", handleHide);
      window.removeEventListener("pagehide", handleHide);
    };
  }, []);

  function focusField(field: keyof BugReportForm): void {
    setActiveTab("report");
    window.setTimeout(() => fieldRefs.current[field]?.focus(), 0);
  }

  function focusFirstInvalidField(validationErrors: ValidationErrors): void {
    const firstInvalidField = validationOrder.find((field) => validationErrors[field]);
    if (!firstInvalidField) {
      return;
    }
    focusField(firstInvalidField);
  }

  function validateForExport(): boolean {
    const validationErrors = validateBugReportForm(form, settings.requiredFields);
    setErrors(validationErrors);
    setShowValidationSummary(hasValidationErrors(validationErrors));

    if (hasValidationErrors(validationErrors)) {
      focusFirstInvalidField(validationErrors);
      return false;
    }

    return true;
  }

  function handleFormChange<Field extends keyof BugReportForm>(
    field: Field,
    value: BugReportForm[Field]
  ): void {
    setOperationSuccess(null);
    setForm((current) => ({
      ...current,
      [field]: value
    }));

    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const nextErrors = { ...current };
      delete nextErrors[field];
      return nextErrors;
    });
  }

  function handleBlurField(field: keyof BugReportForm): void {
    const error = validateField({ ...form }, field, settings.requiredFields);
    setErrors((current) => {
      const next = { ...current };
      if (error) {
        next[field] = error;
      } else {
        delete next[field];
      }
      return next;
    });
  }

  const handleCaptureScreenshot = useCallback(
    async (options: { confirmIfAnnotated?: boolean; mode?: "visible" | "full" } = {}) => {
      const { confirmIfAnnotated = true, mode = "visible" } = options;

      const hasAnnotated =
        screenshotDataUrl &&
        originalScreenshotDataUrl &&
        screenshotDataUrl !== originalScreenshotDataUrl;

      if (confirmIfAnnotated && hasAnnotated) {
        setConfirmRequest({
          title: "Replace annotated screenshot?",
          message:
            "Capturing a new screenshot will discard the current annotations. This cannot be undone.",
          confirmLabel: "Capture & Replace",
          destructive: true,
          onConfirm: () => {
            setConfirmRequest(null);
            void handleCaptureScreenshot({ confirmIfAnnotated: false, mode });
          }
        });
        return;
      }

      setIsCapturing(true);
      setCaptureError(null);
      setOperationError(null);
      setOperationSuccess(null);

      try {
        const dataUrl = mode === "full" ? await captureFullPage() : await captureVisibleTab();
        setScreenshotDataUrl(dataUrl);
        setOriginalScreenshotDataUrl(dataUrl);
        setActiveTab("screenshot");
        setSaveStatus("unsaved");
        setOperationSuccess(mode === "full" ? "Full page captured." : "Screenshot captured.");

        try {
          setContext(await getActiveTabContext());
        } catch {
          setOperationError("Screenshot captured, but page context could not be refreshed.");
        }
      } catch (error) {
        setSaveStatus("error");
        setCaptureError(errorMessage(error, "Screenshot capture failed."));
      } finally {
        setIsCapturing(false);
      }
    },
    [originalScreenshotDataUrl, screenshotDataUrl]
  );

  async function handleSaveDraft(): Promise<void> {
    setOperationError(null);
    setOperationSuccess(null);
    setSaveStatus("saving");

    try {
      const nextDraft = buildDraft();
      const result = await saveDraft(nextDraft);
      if (!draftIdRef.current && result.id) {
        setDraftId(result.id);
      }
      setLastSavedAt(nextDraft.updatedAt);
      setSaveStatus("saved");
      setOperationSuccess("Draft saved.");
      if (result.warning) {
        setStorageWarning(result.warning);
      } else {
        setStorageWarning(null);
      }
      await refreshDraftList();
    } catch {
      setSaveStatus("unsaved");
      setOperationError("Draft save failed.");
    }
  }

  async function handleCopyMarkdown(): Promise<void> {
    if (!validateForExport()) {
      return;
    }

    setIsExporting(true);
    setOperationError(null);
    setOperationSuccess(null);

    try {
      await navigator.clipboard.writeText(markdownPreview);
      setOperationSuccess("Markdown copied.");
      setSaveStatus("copied-md");
    } catch {
      setOperationError("Clipboard write failed. Use Download Markdown instead.");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleCopyExport(): Promise<void> {
    if (!validateForExport()) {
      return;
    }

    setIsExporting(true);
    setOperationError(null);
    setOperationSuccess(null);

    try {
      await navigator.clipboard.writeText(exportContent);
      setOperationSuccess(`${exportFormat.toUpperCase()} copied.`);
      setSaveStatus(exportFormat === "csv" ? "copied-csv" : "copied-md");
    } catch {
      setOperationError("Clipboard write failed.");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleCopyScreenshot(): Promise<void> {
    if (!screenshotDataUrl) {
      return;
    }

    setOperationError(null);
    setOperationSuccess(null);

    try {
      if (!("ClipboardItem" in window)) {
        throw new Error("Image clipboard is unavailable.");
      }

      const blob = await dataUrlToBlob(screenshotDataUrl);
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type || "image/png"]: blob
        })
      ]);
      setOperationSuccess("Screenshot copied.");
      setSaveStatus("copied-png");
    } catch {
      setOperationError("Screenshot copy failed. Use Download instead.");
    }
  }

  async function handleCopyRich(): Promise<void> {
    if (!validateForExport()) {
      return;
    }

    setOperationError(null);
    setOperationSuccess(null);

    try {
      if (!("ClipboardItem" in window)) {
        throw new Error("Rich clipboard is unavailable.");
      }
      const htmlBlob = new Blob([generateHtmlReport(markdownPreview)], { type: "text/html" });
      const textBlob = new Blob([markdownPreview], { type: "text/plain" });
      const items: Record<string, Blob> = {
        "text/html": htmlBlob,
        "text/plain": textBlob
      };

      if (screenshotDataUrl) {
        const imageBlob = await dataUrlToBlob(screenshotDataUrl);
        items[imageBlob.type || "image/png"] = imageBlob;
      }

      await navigator.clipboard.write([new ClipboardItem(items)]);
      setOperationSuccess("Rich content copied (HTML + image).");
      setSaveStatus("copied-rich");
    } catch {
      setOperationError("Rich clipboard write failed.");
    }
  }

  function handleDownloadExport(): void {
    if (!validateForExport()) {
      return;
    }

    const extByFormat: Record<ExportFormat, string> = {
      markdown: "md",
      csv: "csv",
      json: "json",
      yaml: "yaml",
      jira: "txt",
      html: "html"
    };
    const mimeByFormat: Record<ExportFormat, string> = {
      markdown: "text/markdown;charset=utf-8",
      csv: "text/csv;charset=utf-8",
      json: "application/json;charset=utf-8",
      yaml: "text/yaml;charset=utf-8",
      jira: "text/plain;charset=utf-8",
      html: "text/html;charset=utf-8"
    };

    try {
      const filename =
        exportFormat === "csv"
          ? createCsvReportFileName(form.title, context?.capturedAt)
          : createBugReportFileName(form.title, context?.capturedAt, extByFormat[exportFormat]);
      downloadTextFile(filename, exportContent, mimeByFormat[exportFormat]);
      setOperationError(null);
      setOperationSuccess(`${exportFormat.toUpperCase()} downloaded.`);
    } catch {
      setOperationError("Download failed.");
    }
  }

  async function handleDownloadImage(): Promise<void> {
    if (!screenshotDataUrl) {
      return;
    }

    try {
      const match = /^data:image\/(png|jpeg|webp)/.exec(screenshotDataUrl);
      const actualExt = match ? match[1] : settings.imageFormat;
      await downloadImageDataUrl(
        createScreenshotFileName(form.title, context?.capturedAt, actualExt),
        screenshotDataUrl
      );
      setOperationError(null);
      setOperationSuccess("Screenshot downloaded.");
    } catch {
      setOperationError("Download failed.");
    }
  }

  function handleResetForm(): void {
    setConfirmRequest({
      title: "Reset form fields?",
      message: "Form values will be cleared. The screenshot stays.",
      confirmLabel: "Reset",
      destructive: true,
      onConfirm: () => {
        setConfirmRequest(null);
        pauseAutosave();
        setForm(createEmptyForm(settings));
        setErrors({});
        setShowValidationSummary(false);
        setOperationError(null);
        setOperationSuccess("Form reset.");
        setSaveStatus("ready");
        setActiveTab("report");
        window.setTimeout(() => fieldRefs.current.title?.focus(), 0);
      }
    });
  }

  function handleNewBugReport(): void {
    setConfirmRequest({
      title: "Start a new bug report?",
      message: "The current draft (including screenshots and annotations) will be cleared.",
      confirmLabel: "New Report",
      destructive: true,
      onConfirm: async () => {
        setConfirmRequest(null);
        pauseAutosave();
        setOperationError(null);
        setOperationSuccess(null);

        try {
          await clearDraft();
          setForm(createEmptyForm(settings));
          setScreenshotDataUrl(null);
          setOriginalScreenshotDataUrl(null);
          setScreenshots([]);
          setDraftId(null);
          setLastSavedAt(null);
          setErrors({});
          setCaptureError(null);
          setShowValidationSummary(false);
          setSaveStatus("ready");
          setActiveTab("report");
          setOperationSuccess("New bug report started.");
          await refreshDraftList();
          // Re-fetch page context so "Add Browser Details" stays usable.
          try {
            const nextContext = await getActiveTabContext();
            setContext(nextContext);
          } catch {
            setContext(null);
          }
        } catch {
          setOperationError("Draft clear failed.");
        }
      }
    });
  }

  function handleRemoveScreenshot(): void {
    setScreenshotDataUrl(null);
    setOriginalScreenshotDataUrl(null);
    setCaptureError(null);
    setOperationSuccess("Screenshot removed.");
  }

  async function handleOpenEditor(mode: "annotate" | "crop"): Promise<void> {
    if (!screenshotDataUrl) {
      return;
    }

    setOperationError(null);
    setOperationSuccess(null);

    try {
      const nextDraft = buildDraft();
      const result = await saveDraft(nextDraft);
      if (!draftIdRef.current && result.id) {
        setDraftId(result.id);
      }
      setLastSavedAt(nextDraft.updatedAt);
      setSaveStatus("saved");
      await openScreenshotEditor(mode);
    } catch (error) {
      setOperationError(errorMessage(error, "Editor could not be opened."));
    }
  }

  async function handleCaptureArea(): Promise<void> {
    setIsCapturing(true);
    setCaptureError(null);
    setOperationError(null);
    setOperationSuccess(null);

    try {
      const dataUrl = await captureVisibleTab();
      let nextContext = context;

      try {
        nextContext = await getActiveTabContext();
      } catch {
        setOperationError("Screenshot captured, but page context could not be refreshed.");
      }

      const nextDraft = buildDraft({
        context: nextContext,
        screenshotDataUrl: dataUrl,
        originalScreenshotDataUrl: dataUrl
      });
      setContext(nextContext);
      setScreenshotDataUrl(dataUrl);
      setOriginalScreenshotDataUrl(dataUrl);
      setActiveTab("screenshot");
      const saveResult = await saveDraft(nextDraft);
      if (!draftIdRef.current && saveResult.id) {
        setDraftId(saveResult.id);
      }
      setLastSavedAt(nextDraft.updatedAt);
      setSaveStatus("saved");
      await openScreenshotEditor("crop");
    } catch (error) {
      setSaveStatus("error");
      setCaptureError(errorMessage(error, "Screenshot capture failed."));
    } finally {
      setIsCapturing(false);
    }
  }

  async function handleAddScreenshot(): Promise<void> {
    setIsCapturing(true);
    setOperationError(null);
    setOperationSuccess(null);
    try {
      const dataUrl = await captureVisibleTab();
      const newShot: Screenshot = {
        id: `screenshot-${Date.now().toString(36)}`,
        label: `Screenshot ${screenshots.length + 1}`,
        dataUrl,
        originalDataUrl: dataUrl,
        annotations: [],
        createdAt: new Date().toISOString()
      };
      const nextShots = [...screenshots, newShot];
      setScreenshots(nextShots);
      setActiveScreenshotIndex(nextShots.length - 1);
      if (!screenshotDataUrl) {
        setScreenshotDataUrl(dataUrl);
        setOriginalScreenshotDataUrl(dataUrl);
      }
      setSaveStatus("unsaved");
      setOperationSuccess("Screenshot added to gallery.");
    } catch (error) {
      setOperationError(errorMessage(error, "Screenshot capture failed."));
    } finally {
      setIsCapturing(false);
    }
  }

  function handleSelectGalleryScreenshot(index: number): void {
    const screenshot = screenshots[index];
    if (!screenshot) {
      return;
    }
    setActiveScreenshotIndex(index);
    setScreenshotDataUrl(screenshot.dataUrl);
    setOriginalScreenshotDataUrl(screenshot.originalDataUrl ?? screenshot.dataUrl);
  }

  function handleRemoveGalleryScreenshot(id: string): void {
    setScreenshots((current) => current.filter((shot) => shot.id !== id));
    if (activeScreenshotIndex >= 0) {
      setActiveScreenshotIndex(-1);
    }
  }

  function handleUpdateScreenshotLabel(id: string, label: string): void {
    setScreenshots((current) =>
      current.map((shot) => (shot.id === id ? { ...shot, label } : shot))
    );
  }

  async function handleAnnotateGalleryScreenshot(id: string): Promise<void> {
    const screenshot = screenshots.find((shot) => shot.id === id);
    if (!screenshot) {
      return;
    }

    setOperationError(null);
    setOperationSuccess(null);

    try {
      // Persist current draft so the editor reads the latest gallery entry.
      const nextDraft = buildDraft();
      const result = await saveDraft(nextDraft);
      if (!draftIdRef.current && result.id) {
        setDraftId(result.id);
      }
      setLastSavedAt(nextDraft.updatedAt);
      setSaveStatus("saved");
      await openScreenshotEditor("annotate", id);
    } catch (error) {
      setOperationError(errorMessage(error, "Editor could not be opened."));
    }
  }

  async function handlePickElement(): Promise<void> {
    setOperationError(null);
    setOperationSuccess(null);
    try {
      const info = await pickElement();
      const append =
        `Element selector: ${info.selector}\nElement HTML: ${info.outerHTML.replace(/\s+/g, " ")}`;
      const trimmed = form.notes.trim();
      handleFormChange("notes", trimmed ? `${trimmed}\n\n${append}` : append);
      setOperationSuccess("Element details added to notes.");
    } catch (error) {
      setOperationError(errorMessage(error, "Element pick cancelled."));
    }
  }

  async function handleLoadDraft(id: string): Promise<void> {
    try {
      const loaded = await loadDraftById(id);
      if (!loaded) {
        setOperationError("Draft could not be loaded.");
        return;
      }
      pauseAutosave();
      applyDraft(loaded);
      setActiveTab("report");
      setOperationSuccess("Draft loaded.");
    } catch {
      setOperationError("Draft load failed.");
    }
  }

  async function handleDuplicateDraft(id: string): Promise<void> {
    try {
      const loaded = await loadDraftById(id);
      if (!loaded) {
        return;
      }
      const newId = `draft-${Date.now().toString(36)}`;
      const duplicate: BugDraft = {
        ...loaded,
        id: newId,
        name: `${loaded.name ?? loaded.form.title ?? "Untitled"} (copy)`,
        updatedAt: new Date().toISOString()
      };
      await saveDraft(duplicate);
      await refreshDraftList();
      setOperationSuccess("Draft duplicated.");
    } catch {
      setOperationError("Draft duplicate failed.");
    }
  }

  function handleDeleteDraft(id: string): void {
    setConfirmRequest({
      title: "Delete draft?",
      message: "This permanently removes the draft.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: async () => {
        setConfirmRequest(null);
        try {
          await deleteDraft(id);
          if (id === draftId) {
            pauseAutosave();
            setForm(createEmptyForm(settings));
            setContext(null);
            setScreenshotDataUrl(null);
            setOriginalScreenshotDataUrl(null);
            setScreenshots([]);
            setDraftId(null);
            setLastSavedAt(null);
            setSaveStatus("ready");
          }
          await refreshDraftList();
          setOperationSuccess("Draft deleted.");
        } catch {
          setOperationError("Draft delete failed.");
        }
      }
    });
  }

  async function handleSettingsChange(next: ExtensionSettings): Promise<void> {
    setSettings(next);
    try {
      await saveSettings(next);
      setOperationSuccess("Settings saved.");
    } catch {
      setOperationError("Settings save failed.");
    }
  }

  async function handleSubmitToTracker(config: TrackerConfig): Promise<void> {
    if (!validateForExport()) {
      return;
    }
    setTrackerSubmitting(true);
    setOperationError(null);
    setOperationSuccess(null);
    try {
      const result = await submitToTracker(config, {
        title: form.title || "Untitled Bug",
        body: markdownPreview
      });
      setOperationSuccess(`Created ${result.id}: ${result.url}`);
    } catch (error) {
      setOperationError(errorMessage(error, "Tracker submission failed."));
    } finally {
      setTrackerSubmitting(false);
    }
  }

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;

      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "Enter" &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        void handleCopyMarkdown();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void handleSaveDraft();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void handleCaptureScreenshot();
        return;
      }
      if (!inEditable && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === "1") {
          event.preventDefault();
          setActiveTab("report");
        }
        if (event.key === "2") {
          event.preventDefault();
          setActiveTab("screenshot");
        }
        if (event.key === "3") {
          event.preventDefault();
          setActiveTab("export");
        }
        const tabsList: PopupTab[] = ["report", "screenshot", "export", "drafts", "settings"];
        if (event.key === "ArrowRight" && target?.getAttribute("role") === "tab") {
          event.preventDefault();
          const currentIndex = tabsList.indexOf(activeTab);
          const nextTab = tabsList[(currentIndex + 1) % tabsList.length];
          setActiveTab(nextTab);
          window.setTimeout(() => tabRefs.current[nextTab]?.focus(), 0);
        }
        if (event.key === "ArrowLeft" && target?.getAttribute("role") === "tab") {
          event.preventDefault();
          const currentIndex = tabsList.indexOf(activeTab);
          const nextTab =
            tabsList[(currentIndex - 1 + tabsList.length) % tabsList.length];
          setActiveTab(nextTab);
          window.setTimeout(() => tabRefs.current[nextTab]?.focus(), 0);
        }
        if (event.key === "Home" && target?.getAttribute("role") === "tab") {
          event.preventDefault();
          setActiveTab(tabsList[0]);
          window.setTimeout(() => tabRefs.current[tabsList[0]]?.focus(), 0);
        }
        if (event.key === "End" && target?.getAttribute("role") === "tab") {
          event.preventDefault();
          const last = tabsList[tabsList.length - 1];
          setActiveTab(last);
          window.setTimeout(() => tabRefs.current[last]?.focus(), 0);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, handleCaptureScreenshot]);

  const validationEntries = Object.entries(errors) as [keyof BugReportForm, string][];
  const stepId = TAB_TO_STEP[activeTab];

  return (
    <div className="popup-shell">
      <Header status={saveStatus} />

      <main ref={popupContentRef} className="popup-content">
        {operationError ? (
          <div className="alert" role="alert">
            {operationError}
          </div>
        ) : null}

        {operationSuccess ? (
          <div className="success-alert" role="status" aria-live="polite">
            {operationSuccess}
          </div>
        ) : null}

        {storageWarning ? (
          <div className="warning-alert" role="status">
            {storageWarning}
          </div>
        ) : null}

        <div className="tabs" role="tablist" aria-label="BugSnap sections">
          {(["report", "screenshot", "export", "drafts", "settings"] as const).map((tab) => (
            <button
              key={tab}
              ref={(node) => {
                tabRefs.current[tab] = node;
              }}
              className={activeTab === tab ? "tab-button is-active" : "tab-button"}
              type="button"
              role="tab"
              id={`tab-${tab}`}
              aria-selected={activeTab === tab}
              aria-controls={`panel-${tab}`}
              tabIndex={activeTab === tab ? 0 : -1}
              onClick={() => setActiveTab(tab)}
            >
              {tab === "report"
                ? "Report"
                : tab === "screenshot"
                  ? "Screenshot"
                  : tab === "export"
                    ? "Export"
                    : tab === "drafts"
                      ? "Drafts"
                      : "Settings"}
            </button>
          ))}
        </div>

        {stepId ? (
          <StepIndicator
            steps={STEP_DEFINITIONS}
            activeId={stepId}
            onSelect={(id) => {
              const tab = id as PopupTab;
              setActiveTab(tab);
              window.setTimeout(() => tabRefs.current[tab]?.focus(), 0);
            }}
          />
        ) : null}

        <section className="quick-capture-bar" aria-label="Screenshot quick actions">
          <button
            className="button button--primary"
            type="button"
            title="Capture visible page (Ctrl+Shift+S)"
            onClick={() => handleCaptureScreenshot()}
            disabled={isCapturing}
          >
            {isCapturing ? "Capturing…" : "Capture"}
          </button>
          {supportsFullPage ? (
            <button
              className="button"
              type="button"
              title="Capture full page (scrolling)"
              onClick={() => handleCaptureScreenshot({ mode: "full" })}
              disabled={isCapturing}
            >
              Full Page
            </button>
          ) : (
            <button
              className="button"
              type="button"
              title="Full-page capture needs OffscreenCanvas (Chrome 91+ / Edge 122+)."
              disabled
            >
              Full Page
            </button>
          )}
          <button
            className="button"
            type="button"
            title="Capture area (opens crop editor)"
            onClick={handleCaptureArea}
            disabled={isCapturing}
          >
            Area
          </button>
          <button
            className="button"
            type="button"
            onClick={() => void handleOpenEditor("annotate")}
            disabled={!screenshotDataUrl || isCapturing}
          >
            Annotate
          </button>
        </section>

        <p className="autosave-meta muted">
          Autosaved locally — never leaves this browser.
          {lastSavedAt ? ` · Last saved at ${formatDateTime(lastSavedAt)}` : null}
        </p>

        <div
          role="tabpanel"
          id="panel-report"
          aria-labelledby="tab-report"
          hidden={activeTab !== "report"}
        >
          {activeTab === "report" ? (
            <>
              {showValidationSummary && validationEntries.length > 0 ? (
                <section className="validation-summary" aria-labelledby="validation-summary-heading">
                  <h2 id="validation-summary-heading">Required fields missing</h2>
                  <ul>
                    {validationEntries.map(([field, message]) => (
                      <li key={field}>
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => focusField(field)}
                        >
                          {message}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <BugReportFormComponent
                key={draftId ?? "new"}
                form={form}
                errors={errors}
                fieldRefs={fieldRefs}
                context={context}
                requiredFields={settings.requiredFields}
                modulePresets={settings.modulePresets}
                onChange={handleFormChange}
                onBlurField={handleBlurField}
              />

              <div className="button-row" style={{ marginTop: 8 }}>
                <button className="button button--subtle" type="button" onClick={() => void handlePickElement()}>
                  Pick Element
                </button>
              </div>
            </>
          ) : null}
        </div>

        <div
          role="tabpanel"
          id="panel-screenshot"
          aria-labelledby="tab-screenshot"
          hidden={activeTab !== "screenshot"}
        >
          {activeTab === "screenshot" ? (
            <>
              <PageContextCard context={context} />
              <ScreenshotCard
                screenshotDataUrl={screenshotDataUrl}
                originalScreenshotDataUrl={originalScreenshotDataUrl}
                error={captureError}
                onRemove={handleRemoveScreenshot}
                onDownload={() => void handleDownloadImage()}
                onCopy={() => void handleCopyScreenshot()}
                onAnnotate={() => void handleOpenEditor("annotate")}
                onCrop={() => void handleOpenEditor("crop")}
              />
              <ScreenshotsGallery
                screenshots={screenshots}
                activeIndex={activeScreenshotIndex}
                onSelect={handleSelectGalleryScreenshot}
                onRemove={handleRemoveGalleryScreenshot}
                onAnnotate={(id) => void handleAnnotateGalleryScreenshot(id)}
                onUpdateLabel={handleUpdateScreenshotLabel}
              />
              <div className="button-row">
                <button
                  type="button"
                  className="button"
                  onClick={() => void handleAddScreenshot()}
                  disabled={isCapturing}
                >
                  + Add to Gallery
                </button>
              </div>
            </>
          ) : null}
        </div>

        <div
          role="tabpanel"
          id="panel-export"
          aria-labelledby="tab-export"
          hidden={activeTab !== "export"}
        >
          {activeTab === "export" ? (
            <section className="panel export-preview-panel" aria-labelledby="export-preview-heading">
              <div className="panel-heading">
                <h2 id="export-preview-heading">Export Preview</h2>
                <select
                  value={exportFormat}
                  onChange={(event) =>
                    setExportFormat(event.currentTarget.value as ExportFormat)
                  }
                  aria-label="Export format"
                >
                  <option value="markdown">Markdown</option>
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                  <option value="yaml">YAML</option>
                  <option value="jira">Jira Wiki</option>
                  <option value="html">HTML</option>
                </select>
              </div>

              {exportFormat === "csv" && csvAsTable ? (
                <CsvPreviewTable csv={csvPreview} />
              ) : (
                <pre className="preview-box">{exportContent}</pre>
              )}

              {exportFormat === "csv" ? (
                <div className="button-row">
                  <button
                    type="button"
                    className="button button--subtle"
                    onClick={() => setCsvAsTable((current) => !current)}
                  >
                    {csvAsTable ? "Show raw CSV" : "Show table"}
                  </button>
                </div>
              ) : null}

              {settings.trackers.length > 0 ? (
                <div className="tracker-actions">
                  <h3>Send to Tracker</h3>
                  <div className="button-row">
                    {settings.trackers.map((tracker, index) => (
                      <button
                        key={`${tracker.type}-${index}`}
                        type="button"
                        className="button"
                        disabled={trackerSubmitting}
                        onClick={() => void handleSubmitToTracker(tracker)}
                      >
                        {trackerSubmitting
                          ? "Sending…"
                          : `Send to ${tracker.type.toUpperCase()} ${tracker.project}`}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        <div
          role="tabpanel"
          id="panel-drafts"
          aria-labelledby="tab-drafts"
          hidden={activeTab !== "drafts"}
        >
          {activeTab === "drafts" ? (
            <DraftsPanel
              drafts={drafts}
              activeDraftId={draftId}
              onLoad={(id) => void handleLoadDraft(id)}
              onDuplicate={(id) => void handleDuplicateDraft(id)}
              onDelete={handleDeleteDraft}
            />
          ) : null}
        </div>

        <div
          role="tabpanel"
          id="panel-settings"
          aria-labelledby="tab-settings"
          hidden={activeTab !== "settings"}
        >
          {activeTab === "settings" ? (
            <SettingsPanel
              settings={settings}
              onChange={(next) => void handleSettingsChange(next)}
            />
          ) : null}
        </div>

        <section className="panel action-panel" aria-label="Report actions">
          {activeTab === "report" ? (
            <div className="button-row">
              <button
                className="button button--primary"
                type="button"
                onClick={() => setActiveTab("screenshot")}
              >
                Next: Screenshot
              </button>
              <button
                className="button"
                type="button"
                onClick={handleSaveDraft}
                title="Save draft (Ctrl+S)"
              >
                Save Draft
              </button>
              <button
                className="button"
                type="button"
                onClick={handleNewBugReport}
                title="Clear everything and start fresh"
              >
                New Report
              </button>
              <button
                className="button button--danger"
                type="button"
                onClick={handleResetForm}
                title="Clear form fields only"
              >
                Reset Form
              </button>
            </div>
          ) : null}

          {activeTab === "screenshot" ? (
            <div className="button-row">
              <button
                className="button button--primary"
                type="button"
                onClick={() => setActiveTab("export")}
              >
                Next: Export
              </button>
              <button
                className="button"
                type="button"
                onClick={() => void handleDownloadImage()}
                disabled={!screenshotDataUrl}
              >
                Download
              </button>
              <button
                className="button"
                type="button"
                onClick={() => void handleCopyScreenshot()}
                disabled={!screenshotDataUrl}
              >
                Copy
              </button>
              <button
                className="button button--danger"
                type="button"
                onClick={handleRemoveScreenshot}
                disabled={!screenshotDataUrl}
              >
                Remove
              </button>
            </div>
          ) : null}

          {activeTab === "export" ? (
            <div className="button-row">
              <button
                className="button button--primary"
                type="button"
                disabled={isExporting}
                onClick={handleCopyExport}
                title="Copy export (Ctrl+Enter for Markdown)"
              >
                {isExporting ? "Copying…" : `Copy ${exportFormat.toUpperCase()}`}
              </button>
              <button className="button" type="button" onClick={handleDownloadExport}>
                Download {exportFormat.toUpperCase()}
              </button>
              <button
                className="button"
                type="button"
                onClick={() => void handleCopyRich()}
                disabled={isExporting}
              >
                Copy Rich
              </button>
            </div>
          ) : null}
        </section>
      </main>

      <ConfirmDialog
        open={confirmRequest !== null}
        title={confirmRequest?.title ?? ""}
        message={confirmRequest?.message ?? ""}
        confirmLabel={confirmRequest?.confirmLabel}
        destructive={confirmRequest?.destructive}
        onConfirm={() => confirmRequest?.onConfirm()}
        onCancel={() => setConfirmRequest(null)}
      />
    </div>
  );
}
