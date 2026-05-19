import type {
  EditorMode,
  ElementInfo,
  PageContext,
  RuntimeMessage,
  RuntimeResponse
} from "./types";

function sendTypedMessage<T>(message: RuntimeMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      reject(new Error("Chrome extension runtime is unavailable."));
      return;
    }

    chrome.runtime.sendMessage(message, (response: RuntimeResponse<T> | undefined) => {
      const runtimeError = chrome.runtime.lastError;

      if (runtimeError) {
        reject(new Error(runtimeError.message || "Chrome runtime message failed."));
        return;
      }

      if (!response) {
        reject(new Error("Chrome runtime returned an empty response."));
        return;
      }

      if (!response.ok) {
        reject(new Error(response.error));
        return;
      }

      resolve(response.data);
    });
  });
}

export function getActiveTabContext(): Promise<PageContext> {
  return sendTypedMessage<PageContext>({ type: "GET_ACTIVE_TAB_CONTEXT" });
}

export function captureVisibleTab(): Promise<string> {
  return sendTypedMessage<string>({ type: "CAPTURE_VISIBLE_TAB" });
}

export function captureFullPage(): Promise<string> {
  return sendTypedMessage<string>({ type: "CAPTURE_FULL_PAGE" });
}

export function pickElement(): Promise<ElementInfo> {
  return sendTypedMessage<ElementInfo>({ type: "PICK_ELEMENT" });
}

export function getExtensionVersion(): string {
  if (typeof chrome === "undefined" || !chrome.runtime?.getManifest) {
    return "0.0.0";
  }

  return chrome.runtime.getManifest().version;
}

export function openScreenshotEditor(mode: EditorMode, screenshotId?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.getURL || !chrome.tabs?.create) {
      reject(new Error("Chrome tabs API is unavailable."));
      return;
    }

    const params = new URLSearchParams({ mode });
    if (screenshotId) {
      params.set("screenshotId", screenshotId);
    }
    const url = chrome.runtime.getURL(`editor.html?${params.toString()}`);

    chrome.tabs.create({ url }, () => {
      const runtimeError = chrome.runtime.lastError;

      if (runtimeError) {
        reject(new Error(runtimeError.message || "Editor could not be opened."));
        return;
      }

      resolve();
    });
  });
}
