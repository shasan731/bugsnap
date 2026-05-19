import {
  DEFAULT_SETTINGS,
  environmentOptions,
  priorityOptions,
  severityOptions,
  type Annotation,
  type BugDraft,
  type BugReportForm,
  type ExtensionSettings,
  type PageContext,
  type Screenshot
} from "./types";

const SEVERITY_SET = new Set<string>(severityOptions);
const PRIORITY_SET = new Set<string>(priorityOptions);
const ENVIRONMENT_SET = new Set<string>(environmentOptions);

const CURRENT_DRAFT_KEY = "bugsnapQaDraft";
const DRAFTS_INDEX_KEY = "bugsnapQaDraftsIndex";
const SETTINGS_KEY = "bugsnapQaSettings";
const METADATA_DRAFT_PREFIX = "bugsnapQaDraftMeta:";

const IDB_NAME = "bugsnap-qa";
const IDB_VERSION = 1;
const IDB_STORE_SCREENSHOTS = "screenshots";

const MAX_DRAFT_CHARS_FOR_LOCAL = 4_000_000;

export type DraftIndexEntry = {
  id: string;
  name: string;
  updatedAt: string;
  hasScreenshot: boolean;
};

function getLocalStorageArea(): chrome.storage.StorageArea {
  if (typeof chrome === "undefined" || !chrome.storage?.local) {
    throw new Error("Chrome local storage is unavailable.");
  }

  return chrome.storage.local;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPageContext(value: unknown): value is PageContext {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value.url === "string" && typeof value.title === "string";
}

function isAnnotationArray(value: unknown): value is Annotation[] {
  return Array.isArray(value);
}

function isScreenshotArray(value: unknown): value is Screenshot[] {
  return Array.isArray(value);
}

function isValidEnumOrEmpty(value: unknown, allowed: Set<string>): boolean {
  return typeof value === "string" && (value === "" || allowed.has(value));
}

function isBugReportForm(value: unknown): value is BugReportForm {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.title === "string" &&
    typeof value.stepsToReproduce === "string" &&
    typeof value.expectedResult === "string" &&
    typeof value.actualResult === "string" &&
    typeof value.module === "string" &&
    typeof value.notes === "string" &&
    isValidEnumOrEmpty(value.severity, SEVERITY_SET) &&
    isValidEnumOrEmpty(value.priority, PRIORITY_SET) &&
    isValidEnumOrEmpty(value.environment, ENVIRONMENT_SET)
  );
}

function isBugDraft(value: unknown): value is BugDraft {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.updatedAt !== "string") {
    return false;
  }
  if (!isBugReportForm(value.form)) {
    return false;
  }
  if (value.context !== null && !isPageContext(value.context)) {
    return false;
  }
  if (value.screenshotDataUrl !== null && typeof value.screenshotDataUrl !== "string") {
    return false;
  }
  if (
    value.originalScreenshotDataUrl !== null &&
    typeof value.originalScreenshotDataUrl !== "string"
  ) {
    return false;
  }
  if (value.annotations !== undefined && !isAnnotationArray(value.annotations)) {
    return false;
  }
  if (value.screenshots !== undefined && !isScreenshotArray(value.screenshots)) {
    return false;
  }

  return true;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable."));
      return;
    }

    const request = indexedDB.open(IDB_NAME, IDB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE_SCREENSHOTS)) {
        db.createObjectStore(IDB_STORE_SCREENSHOTS);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed."));
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openIdb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_SCREENSHOTS, "readwrite");
    tx.objectStore(IDB_STORE_SCREENSHOTS).put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("IndexedDB write failed."));
    };
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_SCREENSHOTS, "readonly");
    const request = tx.objectStore(IDB_STORE_SCREENSHOTS).get(key);
    request.onsuccess = () => {
      db.close();
      resolve((request.result as T | undefined) ?? null);
    };
    request.onerror = () => {
      db.close();
      reject(request.error ?? new Error("IndexedDB read failed."));
    };
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openIdb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_SCREENSHOTS, "readwrite");
    tx.objectStore(IDB_STORE_SCREENSHOTS).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("IndexedDB delete failed."));
    };
  });
}

type ScreenshotPayload = {
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  screenshots: Screenshot[];
};

function screenshotPayloadKey(draftId: string): string {
  return `draft:${draftId}:images`;
}

function chromeStorageSet(items: Record<string, unknown>): Promise<void> {
  const storageArea = getLocalStorageArea();
  return new Promise((resolve, reject) => {
    storageArea.set(items, () => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message || "Storage write failed."));
        return;
      }
      resolve();
    });
  });
}

function chromeStorageGet<T = unknown>(keys: string | string[]): Promise<Record<string, T>> {
  const storageArea = getLocalStorageArea();
  return new Promise((resolve, reject) => {
    storageArea.get(keys, (items) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message || "Storage read failed."));
        return;
      }
      resolve(items as Record<string, T>);
    });
  });
}

function chromeStorageRemove(keys: string | string[]): Promise<void> {
  const storageArea = getLocalStorageArea();
  return new Promise((resolve, reject) => {
    storageArea.remove(keys, () => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message || "Storage remove failed."));
        return;
      }
      resolve();
    });
  });
}

function ensureDraftId(draft: BugDraft): BugDraft {
  if (draft.id) {
    return draft;
  }
  const fresh =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return { ...draft, id: `draft-${fresh}` };
}

function splitDraft(draft: BugDraft): { metadata: BugDraft; images: ScreenshotPayload } {
  const metadata: BugDraft = {
    ...draft,
    screenshotDataUrl: null,
    originalScreenshotDataUrl: null,
    screenshots: undefined
  };

  const images: ScreenshotPayload = {
    screenshotDataUrl: draft.screenshotDataUrl,
    originalScreenshotDataUrl: draft.originalScreenshotDataUrl,
    screenshots: draft.screenshots ?? []
  };

  return { metadata, images };
}

function joinDraft(metadata: BugDraft, images: ScreenshotPayload | null): BugDraft {
  if (!images) {
    return {
      ...metadata,
      screenshotDataUrl: null,
      originalScreenshotDataUrl: null,
      screenshots: []
    };
  }
  return {
    ...metadata,
    screenshotDataUrl: images.screenshotDataUrl,
    originalScreenshotDataUrl: images.originalScreenshotDataUrl,
    screenshots: images.screenshots
  };
}

export type SaveDraftResult = {
  ok: true;
  id: string;
  warning?: string;
};

let indexMutationChain: Promise<void> = Promise.resolve();

function withIndexLock<T>(task: () => Promise<T>): Promise<T> {
  const next = indexMutationChain.then(task, task);
  indexMutationChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export async function saveDraft(draft: BugDraft): Promise<SaveDraftResult> {
  const draftWithId = ensureDraftId(draft);
  const draftId = draftWithId.id ?? "current";
  const { metadata, images } = splitDraft(draftWithId);

  let warning: string | undefined;
  let imageSaveOk = true;

  try {
    await idbPut(screenshotPayloadKey(draftId), images);
  } catch (error) {
    imageSaveOk = false;
    const totalChars =
      (images.screenshotDataUrl?.length ?? 0) +
      (images.originalScreenshotDataUrl?.length ?? 0) +
      images.screenshots.reduce(
        (acc, shot) => acc + shot.dataUrl.length + (shot.originalDataUrl?.length ?? 0),
        0
      );

    if (totalChars > MAX_DRAFT_CHARS_FOR_LOCAL) {
      warning =
        "Screenshot too large to autosave. Download or export now, or storage may evict it.";
    } else {
      warning = `Screenshot save failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`;
    }
  }

  const metadataKey = `${METADATA_DRAFT_PREFIX}${draftId}`;
  const persisted: BugDraft = { ...metadata, id: draftId };

  await chromeStorageSet({
    [CURRENT_DRAFT_KEY]: persisted,
    [metadataKey]: persisted
  });

  await withIndexLock(async () => {
    const previousEntry = (await listDrafts()).find((entry) => entry.id === draftId);
    await upsertDraftIndex({
      id: draftId,
      name: draftWithId.name || metadata.form.title || "Untitled draft",
      updatedAt: draftWithId.updatedAt,
      hasScreenshot: imageSaveOk
        ? Boolean(images.screenshotDataUrl)
        : (previousEntry?.hasScreenshot ?? false)
    });
  });

  return warning ? { ok: true, id: draftId, warning } : { ok: true, id: draftId };
}

async function loadDraftMetadata(): Promise<BugDraft | null> {
  const result = await chromeStorageGet<BugDraft>(CURRENT_DRAFT_KEY);
  const value = result[CURRENT_DRAFT_KEY];
  return isBugDraft(value) ? value : null;
}

export async function loadDraft(): Promise<BugDraft | null> {
  const metadata = await loadDraftMetadata();
  if (!metadata) {
    return null;
  }

  const draftId = metadata.id ?? "current";

  try {
    const images = await idbGet<ScreenshotPayload>(screenshotPayloadKey(draftId));
    return joinDraft(metadata, images);
  } catch {
    return joinDraft(metadata, null);
  }
}

export async function loadDraftById(draftId: string): Promise<BugDraft | null> {
  const metadataKey = `${METADATA_DRAFT_PREFIX}${draftId}`;
  const result = await chromeStorageGet<BugDraft>(metadataKey);
  const metadata = result[metadataKey];

  if (!isBugDraft(metadata)) {
    return null;
  }

  try {
    const images = await idbGet<ScreenshotPayload>(screenshotPayloadKey(draftId));
    return joinDraft(metadata, images);
  } catch {
    return joinDraft(metadata, null);
  }
}

export async function clearDraft(): Promise<void> {
  const metadata = await loadDraftMetadata();
  const draftId = metadata?.id ?? "current";
  await chromeStorageRemove([CURRENT_DRAFT_KEY, `${METADATA_DRAFT_PREFIX}${draftId}`]);
  try {
    await idbDelete(screenshotPayloadKey(draftId));
  } catch {
    // Swallow — best effort cleanup.
  }
  await removeFromDraftIndex(draftId);
}

export async function listDrafts(): Promise<DraftIndexEntry[]> {
  const result = await chromeStorageGet<DraftIndexEntry[]>(DRAFTS_INDEX_KEY);
  const entries = result[DRAFTS_INDEX_KEY];
  return Array.isArray(entries) ? entries : [];
}

async function upsertDraftIndex(entry: DraftIndexEntry): Promise<void> {
  const drafts = await listDrafts();
  const next = drafts.filter((draft) => draft.id !== entry.id);
  next.unshift(entry);
  await chromeStorageSet({ [DRAFTS_INDEX_KEY]: next.slice(0, 20) });
}

async function removeFromDraftIndex(id: string): Promise<void> {
  await withIndexLock(async () => {
    const drafts = await listDrafts();
    await chromeStorageSet({
      [DRAFTS_INDEX_KEY]: drafts.filter((draft) => draft.id !== id)
    });
  });
}

export async function deleteDraft(id: string): Promise<void> {
  const currentMetadata = await loadDraftMetadata();
  const keysToRemove = [`${METADATA_DRAFT_PREFIX}${id}`];

  if (currentMetadata?.id === id) {
    keysToRemove.push(CURRENT_DRAFT_KEY);
  }

  await chromeStorageRemove(keysToRemove);
  try {
    await idbDelete(screenshotPayloadKey(id));
  } catch {
    // best effort.
  }
  await removeFromDraftIndex(id);
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const result = await chromeStorageGet<ExtensionSettings>(SETTINGS_KEY);
  const stored = result[SETTINGS_KEY];

  if (!isRecord(stored)) {
    return { ...DEFAULT_SETTINGS };
  }

  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    trackers: Array.isArray(stored.trackers) ? stored.trackers : DEFAULT_SETTINGS.trackers,
    requiredFields: Array.isArray(stored.requiredFields)
      ? (stored.requiredFields as ExtensionSettings["requiredFields"])
      : DEFAULT_SETTINGS.requiredFields,
    modulePresets: Array.isArray(stored.modulePresets)
      ? (stored.modulePresets as string[])
      : DEFAULT_SETTINGS.modulePresets
  };
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await chromeStorageSet({ [SETTINGS_KEY]: settings });
}
