import type {
  ElementInfo,
  PageContext,
  RuntimeMessage,
  RuntimeResponse
} from "../shared/types";

type ViewportInfo = Pick<PageContext, "viewportWidth" | "viewportHeight" | "devicePixelRatio">;

type FullPageMetrics = {
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  devicePixelRatio: number;
};

const CAPTURE_RATE_LIMIT_HINT =
  "Screenshot capture rate limit reached. Wait a moment before capturing again.";

let lastCaptureAt = 0;
const MIN_CAPTURE_INTERVAL = 600;

function createSuccessResponse<T>(data: T): RuntimeResponse<T> {
  return { ok: true, data };
}

function createErrorResponse<T>(error: string): RuntimeResponse<T> {
  return { ok: false, error };
}

function userMessageFromError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Operation failed.";
}

function isRestrictedUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }

  return /^(chrome|chrome-extension|edge|about|devtools|view-source):/i.test(url);
}

function queryActiveTab(): Promise<chrome.tabs.Tab> {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const runtimeError = chrome.runtime.lastError;

      if (runtimeError) {
        reject(new Error(runtimeError.message || "Active tab is not available."));
        return;
      }

      const activeTab = tabs[0];

      if (!activeTab) {
        reject(new Error("Active tab is not available."));
        return;
      }

      resolve(activeTab);
    });
  });
}

function executeViewportScript(tabId: number): Promise<ViewportInfo> {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        func: () => ({
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          devicePixelRatio: window.devicePixelRatio || 1
        })
      },
      (results) => {
        const runtimeError = chrome.runtime.lastError;

        if (runtimeError) {
          reject(new Error(runtimeError.message || "Viewport collection failed."));
          return;
        }

        const viewport = results?.[0]?.result as ViewportInfo | undefined;

        if (!viewport) {
          reject(new Error("Viewport collection failed."));
          return;
        }

        resolve(viewport);
      }
    );
  });
}

async function getViewportInfo(tab: chrome.tabs.Tab): Promise<ViewportInfo> {
  if (!tab.id || isRestrictedUrl(tab.url)) {
    return {
      viewportWidth: tab.width ?? 0,
      viewportHeight: tab.height ?? 0,
      devicePixelRatio: 1
    };
  }

  try {
    return await executeViewportScript(tab.id);
  } catch {
    return {
      viewportWidth: tab.width ?? 0,
      viewportHeight: tab.height ?? 0,
      devicePixelRatio: 1
    };
  }
}

async function getActiveTabContext(): Promise<PageContext> {
  const activeTab = await queryActiveTab();
  const viewport = await getViewportInfo(activeTab);

  return {
    url: activeTab.url ?? "",
    title: activeTab.title ?? "Untitled page",
    userAgent: navigator.userAgent,
    viewportWidth: viewport.viewportWidth,
    viewportHeight: viewport.viewportHeight,
    devicePixelRatio: viewport.devicePixelRatio,
    capturedAt: new Date().toISOString(),
    extensionVersion: chrome.runtime.getManifest().version
  };
}

function throttleCapture(): void {
  const now = Date.now();
  const elapsed = now - lastCaptureAt;
  if (elapsed < MIN_CAPTURE_INTERVAL) {
    throw new Error(CAPTURE_RATE_LIMIT_HINT);
  }
  lastCaptureAt = now;
}

async function captureVisibleTab(): Promise<string> {
  const activeTab = await queryActiveTab();

  if (isRestrictedUrl(activeTab.url)) {
    throw new Error("Chrome does not allow screenshot capture on this page.");
  }

  throttleCapture();

  return new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(activeTab.windowId, { format: "png" }, (dataUrl) => {
      const runtimeError = chrome.runtime.lastError;

      if (runtimeError) {
        const message = runtimeError.message || "Screenshot capture failed.";
        if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(message)) {
          reject(new Error(CAPTURE_RATE_LIMIT_HINT));
          return;
        }
        reject(new Error(message));
        return;
      }

      if (!dataUrl) {
        reject(new Error("Screenshot capture failed."));
        return;
      }

      resolve(dataUrl);
    });
  });
}

function executeScriptInTab<TArgs extends readonly unknown[], TResult>(
  tabId: number,
  func: (...args: TArgs) => TResult,
  args: TArgs
): Promise<TResult> {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        func: func as unknown as (...injected: unknown[]) => unknown,
        args: args as unknown as unknown[]
      },
      (results) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          reject(new Error(runtimeError.message || "Script execution failed."));
          return;
        }
        const result = results?.[0]?.result as TResult | undefined;
        if (result === undefined) {
          reject(new Error("Script execution returned no result."));
          return;
        }
        resolve(result);
      }
    );
  });
}

async function getFullPageMetrics(tabId: number): Promise<FullPageMetrics> {
  return executeScriptInTab(
    tabId,
    () => {
      const body = document.body;
      const documentElement = document.documentElement;
      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollWidth: Math.max(body.scrollWidth, documentElement.scrollWidth, window.innerWidth),
        scrollHeight: Math.max(body.scrollHeight, documentElement.scrollHeight, window.innerHeight),
        devicePixelRatio: window.devicePixelRatio || 1
      };
    },
    [] as const
  );
}

async function scrollAndMeasure(
  tabId: number,
  targetY: number
): Promise<{ actualScrollY: number; scrollHeight: number; viewportHeight: number; viewportWidth: number }> {
  return executeScriptInTab(
    tabId,
    (toY: number) => {
      window.scrollTo(0, toY);
      const body = document.body;
      const docEl = document.documentElement;
      return {
        actualScrollY: window.scrollY,
        scrollHeight: Math.max(body.scrollHeight, docEl.scrollHeight, window.innerHeight),
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth
      };
    },
    [targetY] as const
  );
}

async function scrollTab(tabId: number, x: number, y: number): Promise<void> {
  await executeScriptInTab(
    tabId,
    (toX: number, toY: number) => {
      window.scrollTo(toX, toY);
      return true;
    },
    [x, y] as const
  );
}

async function installFullPageStyleFreeze(tabId: number): Promise<void> {
  await executeScriptInTab(
    tabId,
    () => {
      const existing = document.getElementById("__bugsnap-full-page-fix");
      if (existing) {
        return true;
      }
      const style = document.createElement("style");
      style.id = "__bugsnap-full-page-fix";
      style.textContent = `
        *, *::before, *::after {
          animation-duration: 0s !important;
          animation-delay: 0s !important;
          transition-duration: 0s !important;
          transition-delay: 0s !important;
          caret-color: transparent !important;
        }
        html { scroll-behavior: auto !important; }
      `;
      document.documentElement.appendChild(style);
      return true;
    },
    [] as const
  );
}

async function removeFullPageStyleFreeze(tabId: number): Promise<void> {
  await executeScriptInTab(
    tabId,
    () => {
      document.getElementById("__bugsnap-full-page-fix")?.remove();
      return true;
    },
    [] as const
  );
}

function waitForFrame(durationMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}

async function captureVisibleTabRaw(
  windowId: number,
  attempt = 0
): Promise<string> {
  try {
    return await new Promise<string>((resolve, reject) => {
      chrome.tabs.captureVisibleTab(windowId, { format: "png" }, (result) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          const message = runtimeError.message || "Screenshot capture failed.";
          reject(new Error(message));
          return;
        }
        if (!result) {
          reject(new Error("Screenshot capture failed."));
          return;
        }
        resolve(result);
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (
      attempt < 2 &&
      /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(message)
    ) {
      await waitForFrame(550 + attempt * 200);
      return captureVisibleTabRaw(windowId, attempt + 1);
    }
    throw error;
  }
}

async function captureFullPage(): Promise<string> {
  const activeTab = await queryActiveTab();

  if (!activeTab.id || activeTab.windowId === undefined) {
    throw new Error("Active tab is not available.");
  }

  if (isRestrictedUrl(activeTab.url)) {
    throw new Error("Chrome does not allow screenshot capture on this page.");
  }

  const tabId = activeTab.id;
  const windowId = activeTab.windowId;

  const initialMetrics = await getFullPageMetrics(tabId);
  const originalScroll = await executeScriptInTab(
    tabId,
    () => ({ x: window.scrollX, y: window.scrollY }),
    [] as const
  );

  await installFullPageStyleFreeze(tabId);

  // Viewport dimensions are LOCKED at the start of the loop — if the page
  // resizes mid-capture (sticky banner shifts, viewport changes), we'd
  // otherwise miss a band or stitch slices with mismatched widths.
  const viewportHeight = initialMetrics.viewportHeight;
  const viewportWidth = initialMetrics.viewportWidth;

  const slices: { dataUrl: string; actualScrollY: number }[] = [];
  const capturedScrollYs = new Set<number>();
  let lastCaptureAt = 0;
  let maxScrollHeight = initialMetrics.scrollHeight;
  let firstSliceWidth: number | null = null;

  try {
    let cursor = 0;
    let safetyCounter = 0;

    while (safetyCounter < 60) {
      safetyCounter += 1;

      const measurement = await scrollAndMeasure(tabId, cursor);
      const actualScrollY = measurement.actualScrollY;
      maxScrollHeight = Math.max(maxScrollHeight, measurement.scrollHeight);

      if (capturedScrollYs.has(actualScrollY)) {
        break;
      }

      await waitForFrame(150);

      const elapsed = Date.now() - lastCaptureAt;
      const minInterval = 550;
      if (lastCaptureAt > 0 && elapsed < minInterval) {
        await waitForFrame(minInterval - elapsed);
      }

      const dataUrl = await captureVisibleTabRaw(windowId);
      lastCaptureAt = Date.now();

      // Verify the captured bitmap width hasn't drifted — that would mean a
      // scrollbar appeared/disappeared mid-capture and slices won't align.
      if (firstSliceWidth === null) {
        firstSliceWidth = await measureDataUrlWidth(dataUrl);
      } else {
        const sliceWidth = await measureDataUrlWidth(dataUrl);
        if (sliceWidth !== firstSliceWidth) {
          throw new Error(
            "Page width changed mid-capture (scrollbar shift or layout reflow). Try again."
          );
        }
      }

      slices.push({ dataUrl, actualScrollY });
      capturedScrollYs.add(actualScrollY);

      const reachedBottom = actualScrollY + viewportHeight >= maxScrollHeight - 1;
      if (reachedBottom) {
        break;
      }

      cursor = actualScrollY + viewportHeight;
    }
  } finally {
    await scrollTab(tabId, originalScroll.x, originalScroll.y).catch(() => undefined);
    await removeFullPageStyleFreeze(tabId).catch(() => undefined);
  }

  return stitchSlices(slices, {
    viewportWidth,
    viewportHeight,
    scrollWidth: Math.max(initialMetrics.scrollWidth, viewportWidth),
    scrollHeight: maxScrollHeight,
    devicePixelRatio: initialMetrics.devicePixelRatio
  });
}

async function measureDataUrlWidth(dataUrl: string): Promise<number> {
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const width = bitmap.width;
  bitmap.close();
  return width;
}

async function stitchSlices(
  slices: { dataUrl: string; actualScrollY: number }[],
  metrics: FullPageMetrics
): Promise<string> {
  if (slices.length === 0) {
    throw new Error("Full page capture failed.");
  }

  const firstBitmap = await createImageBitmap(await (await fetch(slices[0].dataUrl)).blob());
  const dpr = firstBitmap.width / metrics.viewportWidth || metrics.devicePixelRatio;
  const fullCanvasWidth = firstBitmap.width;
  const fullCanvasHeight = Math.round(metrics.scrollHeight * dpr);

  if (typeof OffscreenCanvas === "undefined") {
    firstBitmap.close();
    throw new Error("OffscreenCanvas is unavailable in this browser.");
  }

  const canvas = new OffscreenCanvas(fullCanvasWidth, fullCanvasHeight);
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    firstBitmap.close();
    throw new Error("OffscreenCanvas 2D context is unavailable.");
  }

  ctx.drawImage(firstBitmap, 0, Math.round(slices[0].actualScrollY * dpr));
  firstBitmap.close();

  for (let index = 1; index < slices.length; index += 1) {
    const slice = slices[index];
    const blob = await (await fetch(slice.dataUrl)).blob();
    const bitmap = await createImageBitmap(blob);
    ctx.drawImage(bitmap, 0, Math.round(slice.actualScrollY * dpr));
    bitmap.close();
  }

  const blob = await canvas.convertToBlob({ type: "image/png" });
  return blobToDataUrl(blob);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Full page encoding failed."));
      reader.readAsDataURL(blob);
    });
  }

  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + chunkSize))
    );
  }
  return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
}

async function pickElement(): Promise<ElementInfo> {
  const activeTab = await queryActiveTab();

  if (!activeTab.id) {
    throw new Error("Active tab is not available.");
  }

  if (isRestrictedUrl(activeTab.url)) {
    throw new Error("Chrome does not allow element picking on this page.");
  }

  // Returning a Promise from executeScript's func only awaits on Chrome >=119.
  // Use a hidden DOM marker as a fallback channel and poll for the result.
  const markerAttr = "data-bugsnap-element-pick";
  await executeScriptInTab(
    activeTab.id,
    (attr: string) => {
      // Remove any stale pick from a prior cancelled run.
      document.querySelectorAll(`[${attr}]`).forEach((node) => node.removeAttribute(attr));

      const overlay = document.createElement("div");
      overlay.setAttribute("data-bugsnap-overlay", "1");
      overlay.style.position = "fixed";
      overlay.style.inset = "0";
      overlay.style.zIndex = "2147483647";
      overlay.style.cursor = "crosshair";
      overlay.style.background = "transparent";
      // pointer-events: auto so the overlay captures the click and we can
      // preventDefault/stopPropagation before the underlying page sees it.
      overlay.style.pointerEvents = "auto";

      const highlight = document.createElement("div");
      highlight.style.position = "absolute";
      highlight.style.border = "2px solid #2367c7";
      highlight.style.background = "rgba(35, 103, 199, 0.2)";
      highlight.style.pointerEvents = "none";
      highlight.style.transition = "all 60ms ease";
      overlay.appendChild(highlight);

      const hint = document.createElement("div");
      hint.textContent = "BugSnap: click an element to capture · Esc to cancel";
      hint.style.position = "fixed";
      hint.style.top = "12px";
      hint.style.left = "50%";
      hint.style.transform = "translateX(-50%)";
      hint.style.background = "rgba(17,24,39,0.92)";
      hint.style.color = "#fff";
      hint.style.padding = "6px 12px";
      hint.style.borderRadius = "999px";
      hint.style.font = "600 12px system-ui, sans-serif";
      hint.style.zIndex = "2147483647";
      hint.style.pointerEvents = "none";
      overlay.appendChild(hint);

      document.body.appendChild(overlay);

      function buildSelector(element: Element): string {
        if (element.id) {
          return `#${element.id}`;
        }
        const parts: string[] = [];
        let current: Element | null = element;
        while (current && parts.length < 5) {
          let part = current.tagName.toLowerCase();
          if (current.className && typeof current.className === "string") {
            const cls = current.className.trim().split(/\s+/).slice(0, 2).join(".");
            if (cls) {
              part += `.${cls}`;
            }
          }
          parts.unshift(part);
          current = current.parentElement;
        }
        return parts.join(" > ");
      }

      function elementAt(x: number, y: number): HTMLElement | null {
        overlay.style.pointerEvents = "none";
        const candidates = document.elementsFromPoint(x, y);
        overlay.style.pointerEvents = "auto";
        return (candidates.find(
          (el) => el !== overlay && el !== highlight && !overlay.contains(el)
        ) as HTMLElement | undefined) ?? null;
      }

      function record(target: HTMLElement, status: "ok" | "cancel"): void {
        const marker = document.createElement("script");
        marker.setAttribute(attr, "1");
        marker.type = "application/json";
        marker.textContent = JSON.stringify({
          status,
          selector: status === "ok" ? buildSelector(target) : "",
          outerHTML: status === "ok" ? target.outerHTML.slice(0, 1500) : "",
          tag: status === "ok" ? target.tagName.toLowerCase() : ""
        });
        document.documentElement.appendChild(marker);
      }

      function cleanup(): void {
        overlay.removeEventListener("mousemove", onMouseMove, true);
        overlay.removeEventListener("click", onClick, true);
        window.removeEventListener("keydown", onKeyDown, true);
        overlay.remove();
      }

      function onMouseMove(event: MouseEvent): void {
        const target = elementAt(event.clientX, event.clientY);
        if (!target) {
          return;
        }
        const rect = target.getBoundingClientRect();
        highlight.style.top = `${rect.top}px`;
        highlight.style.left = `${rect.left}px`;
        highlight.style.width = `${rect.width}px`;
        highlight.style.height = `${rect.height}px`;
      }

      function onClick(event: MouseEvent): void {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        const target = elementAt(event.clientX, event.clientY);
        if (!target) {
          cleanup();
          record(document.body, "cancel");
          return;
        }
        cleanup();
        record(target, "ok");
      }

      function onKeyDown(event: KeyboardEvent): void {
        if (event.key === "Escape") {
          event.preventDefault();
          cleanup();
          record(document.body, "cancel");
        }
      }

      overlay.addEventListener("mousemove", onMouseMove, true);
      overlay.addEventListener("click", onClick, true);
      window.addEventListener("keydown", onKeyDown, true);
      return true;
    },
    [markerAttr] as const
  );

  // Poll for the marker the injected script writes when the user picks/cancels.
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    await waitForFrame(180);
    const result = await executeScriptInTab(
      activeTab.id,
      (attr: string) => {
        const node = document.querySelector(`[${attr}]`);
        if (!node) {
          return null;
        }
        const text = node.textContent ?? "";
        node.remove();
        try {
          return JSON.parse(text) as {
            status: string;
            selector: string;
            outerHTML: string;
            tag: string;
          };
        } catch {
          return null;
        }
      },
      [markerAttr] as const
    ).catch(() => null);

    if (!result) {
      continue;
    }
    if (result.status === "cancel") {
      throw new Error("Element pick cancelled.");
    }
    return {
      selector: result.selector,
      outerHTML: result.outerHTML,
      tag: result.tag
    };
  }

  // Timed out — clean up.
  await executeScriptInTab(
    activeTab.id,
    () => {
      document.querySelector('[data-bugsnap-overlay="1"]')?.remove();
      return true;
    },
    [] as const
  ).catch(() => undefined);
  throw new Error("Element pick timed out.");
}

async function handleRuntimeMessage(
  message: RuntimeMessage
): Promise<RuntimeResponse<PageContext | string | ElementInfo | boolean>> {
  try {
    switch (message.type) {
      case "GET_ACTIVE_TAB_CONTEXT":
        return createSuccessResponse(await getActiveTabContext());
      case "CAPTURE_VISIBLE_TAB":
        return createSuccessResponse(await captureVisibleTab());
      case "CAPTURE_FULL_PAGE":
        return createSuccessResponse(await captureFullPage());
      case "PICK_ELEMENT":
        return createSuccessResponse(await pickElement());
      case "OPEN_POPUP":
        if (chrome.action?.openPopup) {
          await chrome.action.openPopup();
        }
        return createSuccessResponse(true);
      default:
        return createErrorResponse("Unsupported runtime message.");
    }
  } catch (error) {
    return createErrorResponse(userMessageFromError(error));
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  handleRuntimeMessage(message).then(sendResponse);
  return true;
});

function notifyUser(message: string): void {
  if (!chrome.notifications?.create) {
    return;
  }
  try {
    chrome.notifications.create({
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
      title: "BugSnap QA",
      message
    });
  } catch {
    // Notifications permission may not be granted; ignore.
  }
}

if (chrome.commands?.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    if (command !== "open-bugsnap") {
      return;
    }
    if (typeof chrome.action?.openPopup !== "function") {
      notifyUser("Click the BugSnap icon to open it (Chrome 127+ is required for the shortcut).");
      return;
    }
    try {
      const maybePromise = chrome.action.openPopup();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {
          notifyUser("Click the BugSnap icon to open it.");
        });
      }
    } catch {
      notifyUser("Click the BugSnap icon to open it.");
    }
  });
}

export {};
