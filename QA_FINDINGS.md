# BugSnap QA — QA Engineer Audit

**Auditor role:** Senior QA engineer reviewing the v1.1.0 rewrite that landed on top of the original v1.0.0 audit ([BUGS_AND_IMPROVEMENTS.md](BUGS_AND_IMPROVEMENTS.md)).
**Audit date:** 2026-05-19
**Scope:** Static review of [bugsnap-qa/src/](bugsnap-qa/src/) + [manifest.json](bugsnap-qa/manifest.json) after the §1/§2/§3 fix wave. No runtime testing performed — Chrome reload steps and manual verification are recommended for every CRIT/HIGH item.

**Severity legend:**
- **[CRIT]** — data loss, blocks core flow, security issue, or claim-vs-reality mismatch on an advertised feature.
- **[HIGH]** — wrong behavior in a common path, broken accessibility, or correctness regression vs. the previous audit's fix.
- **[MED]** — minor bug, edge-case correctness, or UX confusion.
- **[LOW]** — polish, dead code, minor wording.

---

## 1. Critical Findings

### 1.1 [CRIT] Re-opening editor on a saved draft draws every annotation TWICE
File: [bugsnap-qa/src/editor/EditorApp.tsx:603-637](bugsnap-qa/src/editor/EditorApp.tsx#L603-L637), [EditorApp.tsx:1141-1165](bugsnap-qa/src/editor/EditorApp.tsx#L1141-L1165)

`handleSaveChanges` flattens the canvas (`renderAnnotations` bakes the strokes into the image, then `exportCanvasAsPng`) **and** writes the same annotation list into `draft.annotations`. The screenshot data URL stored as `screenshotDataUrl` already contains the strokes.

On re-open, the editor reads back the draft and:
1. `setScreenshotDataUrl(loadedDraft.screenshotDataUrl)` → flattened image is loaded into `imageRef`.
2. `setAnnotationsLive(loadedDraft.annotations)` → the same vector strokes are re-applied on top.

Result: the user sees every previous annotation rendered twice (once baked in, once vector). Audit §3.2 "persisted vector annotations (re-editable)" is broken in practice.

**Fix:** when storing annotations, also keep `screenshotDataUrl === originalScreenshotDataUrl` (don't flatten); render vector strokes on top at view time. Flatten only on Copy/Download. OR load `originalScreenshotDataUrl` as the editor base whenever `loadedDraft.annotations.length > 0`.

### 1.2 [CRIT] Crop + saved annotations corrupts the next edit session
File: [bugsnap-qa/src/editor/EditorApp.tsx:1147-1161](bugsnap-qa/src/editor/EditorApp.tsx#L1147-L1161)

When the user saves with both annotations and a crop:
- `screenshotDataUrl` becomes the cropped flattened image.
- `originalScreenshotDataUrl` becomes the cropped original.
- `annotations` are saved with their pre-crop canvas coordinates.

On re-open, the canvas is sized to the cropped image (e.g. 400×300) but the annotations still reference original coords (e.g. point (1200, 800)). They are drawn far off-canvas — invisible — yet still consume canvas, persistence, and undo memory.

**Fix:** translate every annotation's `points`/`start`/`end`/`position` by `(-cropRect.x, -cropRect.y)` before persistence, and clamp/clip strokes that lay outside the crop.

### 1.3 [CRIT] Autosave produces a fresh draft ID every cycle until a draft is loaded
Files: [bugsnap-qa/src/popup/Popup.tsx:260-279](bugsnap-qa/src/popup/Popup.tsx#L260-L279), [storage.ts:224-228](bugsnap-qa/src/shared/storage.ts#L224-L228), [storage.ts:272-320](bugsnap-qa/src/shared/storage.ts#L272-L320)

`buildDraft` builds `{ id: draftId ?? undefined, … }`. Storage's `ensureDraftId` mints a fresh ID when `id` is undefined. `saveDraft` returns `{ ok: true; warning? }` — **the assigned id is never returned to the caller**, so the popup's `draftId` state stays `null`. The next 500 ms autosave again sends `id: undefined`, storage mints another id, and `upsertDraftIndex` appends another entry.

Visible symptoms:
- The Drafts tab fills up with duplicate "Untitled draft" entries one per autosave cycle, capped at 20.
- Each entry's IDB blob is a copy of the same screenshot — storage bloats fast (`MAX_DRAFT_CHARS_FOR_LOCAL` is 4 MB but the on-disk footprint multiplies).
- "Load Draft" lands you on whichever id you randomly pick; subsequent autosaves orphan it.

**Fix:** `saveDraft` must return the assigned id, and the popup must `setDraftId(id)` once after the first successful save. Alternatively, mint the id in `applyDraft`/`handleNewBugReport` so it's set in popup state before autosave runs.

### 1.4 [CRIT] Tracker submissions (GitHub / GitLab / Jira) will fail — host_permissions missing
Files: [bugsnap-qa/manifest.json](bugsnap-qa/manifest.json), [bugsnap-qa/src/shared/trackers.ts](bugsnap-qa/src/shared/trackers.ts)

The popup `fetch()`s `https://api.github.com/...`, `https://gitlab.com/...`, and `https://*.atlassian.net/...`. MV3 extensions cannot perform cross-origin fetches without either `<all_urls>` in `permissions` or specific entries in `host_permissions`. The manifest declares **neither**.

Real-world behavior:
- GitHub / GitLab block the request because the response has no CORS header that allows the extension's `chrome-extension://…` origin.
- Jira responds, but cookies aren't sent (and CORS is similarly tight).

The "Send to GitHub" / "Send to GitLab" / "Send to Jira" buttons in the Export tab will fail with cryptic CORS or network errors. Audit §3.5 is non-functional as shipped.

**Fix:** add to `manifest.json`:
```json
"host_permissions": [
  "https://api.github.com/*",
  "https://gitlab.com/*",
  "https://*.atlassian.net/*"
],
"optional_host_permissions": ["<all_urls>"]
```
…and prompt the user for permission via `chrome.permissions.request` if they configure a custom Jira / on-prem GitLab host that isn't in the static list.

### 1.5 [CRIT] CSV preview can crash for cells with commas inside quotes
File: [bugsnap-qa/src/popup/components/CsvPreviewTable.tsx:5-34](bugsnap-qa/src/popup/components/CsvPreviewTable.tsx#L5-L34)

The parser correctly handles escaped quotes but `csv.trim().split(/\n/)` splits on every `\n` — including newlines that are **inside quoted fields** (e.g. multi-line "Steps to Reproduce"). The resulting "row" arrays have wrong column counts, and React renders a jagged table where headers don't align with values. On long notes it can also throw because `row.map((cell, cellIndex) => ...)` receives fewer cells than headers expect.

**Fix:** parse the entire CSV as a state machine that tracks `inQuotes` across newlines, or run the existing per-line parser and accumulate row state across lines when `inQuotes` is still true.

---

## 2. High Findings

### 2.1 [HIGH] Deleting the active draft can resurrect it as an empty draft
File: [bugsnap-qa/src/popup/Popup.tsx:994-1022](bugsnap-qa/src/popup/Popup.tsx#L994-L1022), [Popup.tsx:405-437](bugsnap-qa/src/popup/Popup.tsx#L405-L437)

`handleDeleteDraft` sets `skipNextAutosaveRef.current = true` then calls multiple setStates. The autosave effect depends on `buildDraft`, which re-creates whenever ANY of its deps change. Each subsequent `setForm(empty)`, `setContext(null)`, `setScreenshotDataUrl(null)`… re-fires the effect, but `skipNextAutosaveRef` is consumed after the **first** call. The last setState's debounced timer fires after 500 ms with `draftId = null` → storage mints a brand new id → an empty draft appears in the Drafts tab.

**Fix:** raise the skip from a one-shot ref to a counted/temporal gate (e.g. `pauseAutosaveUntilRef = Date.now() + 1000`), and have the autosave effect early-return if that timestamp is in the future. Same flaw applies to `handleResetForm` and `handleNewBugReport`.

### 2.2 [HIGH] Optional Details (`<details>`) never opens for drafts with module/notes
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:73](bugsnap-qa/src/popup/components/BugReportForm.tsx#L73)

```ts
const [optionalOpen, setOptionalOpen] = useState(() => Boolean(form.module || form.notes));
```

This was the v1 audit §1.5 fix. But the component now mounts **before** the popup's `applyDraft` resolves — so `form.module` and `form.notes` are still the empty strings at first render. The lazy initializer runs once, gets `false`, and the section stays collapsed even after the draft hydrates.

**Fix:** in the parent, render `BugReportFormComponent` with a `key` tied to draftId (forcing remount once the draft loads), or move the section's controlled state into the parent.

### 2.3 [HIGH] "Annotate" from gallery silently desyncs the gallery item
Files: [bugsnap-qa/src/popup/Popup.tsx:932-940](bugsnap-qa/src/popup/Popup.tsx#L932-L940), [bugsnap-qa/src/editor/EditorApp.tsx:1141-1165](bugsnap-qa/src/editor/EditorApp.tsx#L1141-L1165)

The Annotate-on-gallery button only sets `screenshotDataUrl` / `originalScreenshotDataUrl` and opens the editor. The editor saves back to `draft.screenshotDataUrl` / `draft.originalScreenshotDataUrl` (the main slot), not to `screenshots[index].dataUrl`. So when the user reopens the popup, the "main" preview now shows the edited gallery item but the gallery thumbnail still shows the unedited copy. Two truth sources, no reconciliation.

**Fix:** thread the gallery screenshot ID through to the editor (e.g. `editor.html?id=screenshot-...`); the editor writes the result back into `draft.screenshots[i]` instead of the main slot. Or eliminate the dual storage entirely and treat the "main" screenshot as `screenshots[0]`.

### 2.4 [HIGH] Tab roles point to panels that don't exist
File: [bugsnap-qa/src/popup/Popup.tsx:1133-1157](bugsnap-qa/src/popup/Popup.tsx#L1133-L1157)

Every tab button declares `aria-controls={panel-${tab}}`, but only the active tab's panel is rendered (`id={panel-${activeTab}}`). When a user is on Report, the Screenshot tab button still has `aria-controls="panel-screenshot"` — which references nothing. This is an ARIA validation failure and confuses screen readers that try to follow the relationship.

Also: arrow-key tab navigation changes `activeTab` but never moves DOM focus to the newly-active tab button (it still has `tabIndex={0}`/`tabIndex={-1}` resolved on next render only). The user ends up with focus on a now-`tabIndex=-1` button.

**Fix:** keep all five panels mounted (hide non-active with `hidden` attribute), and explicitly focus the new tab's button via ref after arrow navigation.

### 2.5 [HIGH] Element picker is fooled by page-native click handlers
File: [bugsnap-qa/src/background/service-worker.ts:493-563](bugsnap-qa/src/background/service-worker.ts#L493-L563)

The injected overlay sets `pointer-events: none`, so the click that "selects" an element actually fires on the underlying element first. On any page where the picked element is a link or a submit button, **the page navigates / submits before our window-level `click` listener resolves the promise**. The picker then either silently fails or returns the wrong selector for the page after navigation.

Also: `executeScript`'s function returning a Promise is awaited only on Chrome ≥ 119; on older stable channels the function returns to the service worker before the Promise resolves, and `pickElement` rejects with "Script execution returned no result."

**Fix:** the overlay should set `pointer-events: auto` and call `event.preventDefault() + event.stopPropagation()` itself (using `elementsFromPoint(clientX, clientY)` to find the underneath target). For older Chrome, polyfill by storing the result in a known DOM attribute and polling with `executeScript`.

### 2.6 [HIGH] Full-page capture uses initial viewport metrics for height calculation
File: [bugsnap-qa/src/background/service-worker.ts:357-413](bugsnap-qa/src/background/service-worker.ts#L357-L413)

`scrollAndMeasure` re-reads `scrollHeight` every iteration (good), but the **viewport** dimensions are taken from each iteration too — overwriting `viewportHeight` and `viewportWidth`. If the page resizes (responsive layout reacts to scrollY by adding/removing a sticky banner that shifts viewport height) the loop's `cursor = actualScrollY + viewportHeight` jumps to the wrong place and you miss a band. The first slice's bitmap also has the **original** width; later slices may have a different bitmap width if a scrollbar appears/disappears.

**Fix:** lock the viewport dimensions captured at the start of the loop. If the bitmap width ever changes mid-loop, abort with a clear "page changed size during capture" error rather than producing a malformed stitched image.

### 2.7 [HIGH] Blur tool samples the original image, not the rendered canvas
File: [bugsnap-qa/src/shared/canvas.ts:283-313](bugsnap-qa/src/shared/canvas.ts#L283-L313), called from [bugsnap-qa/src/shared/canvas.ts:32](bugsnap-qa/src/shared/canvas.ts#L32) with `baseImage` = the un-annotated image.

If a tester redacts PII that was added by their own arrow/text annotation, the blur tile copies the **unannotated** pixels of the screenshot and pastes them over the area — leaving the original (potentially sensitive) content visible through what should be a blur. This is the opposite of what users expect from a "redact" tool.

**Fix:** sample from a snapshot of the rendered canvas state immediately before this annotation's draw call (e.g. cache `canvas.toDataURL` once at render start and read from that), or render annotations strictly below the blur in z-order.

### 2.8 [HIGH] "Highlight (white)" silently uses yellow
File: [bugsnap-qa/src/shared/canvas.ts:236-238](bugsnap-qa/src/shared/canvas.ts#L236-L238)

```ts
ctx.fillStyle = color === "#ffffff" ? "rgba(250, 220, 60, 0.4)" : `${color}66`;
```

If the user has white selected as their global annotation color and picks the highlight tool, they expect a white highlight. Instead they get yellow. This is surprising and undocumented.

**Fix:** keep white-on-white from being invisible by blending with a darker stroke (already done for solid annotations via `withOutline`) instead of swapping the color. Or hide the "white" swatch from the highlight tool's color row only.

### 2.9 [HIGH] Pen smoothing regressed at p0 / p1 joint
File: [bugsnap-qa/src/shared/canvas.ts:149-171](bugsnap-qa/src/shared/canvas.ts#L149-L171)

The §1.20 fix added a `lineTo(last)` to terminate the curve, but the loop indices were shifted to start at `points[index]` / `points[index+1]`, so the smoothing pass through `p1` is skipped. The very first segment goes directly from `p0` to `mid(p1, p2)` via control `p1` — a long un-smoothed curve. On short strokes (3-4 points) the start of the line has a visible kink that wasn't there in the v1 algorithm.

**Fix:** restore the original loop bounds (`for index in [1, N)`, `previous = points[index-1]`, `current = points[index]`, quadraticCurveTo(previous, mid)) and keep the new `lineTo(last)` after the loop.

### 2.10 [HIGH] `saveDraft` swallows screenshot save failures but reports success
File: [bugsnap-qa/src/shared/storage.ts:272-320](bugsnap-qa/src/shared/storage.ts#L272-L320)

When `idbPut(images)` throws (quota exceeded, db locked, …), the function still writes the metadata to `chrome.storage.local` and updates the drafts index, then returns `{ ok: true, warning: "..." }`. Callers that check `result.warning` show a banner; callers that don't see "OK" and assume the screenshot is durable. A second popup session that loads this draft gets the metadata back but `idbGet` returns null → screenshot silently gone.

**Fix:** either roll back the metadata write when the image write fails, or change the contract so callers must explicitly opt in to "metadata-only" saves. Also stop marking `hasScreenshot: false` in the index when the **last successful** save did include a screenshot — currently a single failure marks the index entry as "no screenshot" forever.

### 2.11 [HIGH] Hover/keyboard reads "Ctrl+S" — but Chrome browser intercepts Ctrl+S in extension pages
File: [bugsnap-qa/src/popup/Popup.tsx:1067-1075](bugsnap-qa/src/popup/Popup.tsx#L1067-L1075)

The popup's keydown listener calls `event.preventDefault()` for Ctrl+S, but if a textarea/input has focus, `inEditable` is true and the listener's guard at the bottom (`if (!inEditable && !ctrl…)`) doesn't apply to the **top** Ctrl+S branch — it does suppress the browser's default save dialog. Good. **But** Ctrl+Enter is hijacked even when typing in the "Steps to Reproduce" textarea where many testers expect Ctrl+Enter to insert a paragraph break.

**Fix:** in `inEditable === true` keep `Ctrl+S` (save makes sense from any field) but pass through `Ctrl+Enter` so users can insert paragraphs in textareas.

### 2.12 [HIGH] `chrome.action.openPopup()` requires user gesture + Chrome ≥ 127
File: [bugsnap-qa/src/background/service-worker.ts:611-619](bugsnap-qa/src/background/service-worker.ts#L611-L619)

The handler for the `open-bugsnap` command does `chrome.action.openPopup().catch(() => {})`. Two issues:
- On Chrome < 127 (stable in many enterprise deployments) the method doesn't exist — the call throws synchronously, not via Promise rejection. The `.catch` won't fire and the error surfaces in the service worker log.
- Even on Chrome ≥ 127, the API requires the call to be within a few hundred ms of a user gesture **delivered to the same window**. The command event qualifies, but only if Chrome was the foreground window. If the user pressed the shortcut while their VS Code window had focus, opening the popup in Chrome will fail.

**Fix:** wrap in `typeof chrome.action.openPopup === "function" ? … : void 0` and surface a notification (`chrome.notifications.create`) telling the user to click the action icon instead, if the API isn't available.

### 2.13 [HIGH] OffscreenCanvas + service worker is gated on Chrome ≥ 91 — but `convertToBlob` returns the wrong type on some Firefox-derived browsers
File: [bugsnap-qa/src/background/service-worker.ts:434-454](bugsnap-qa/src/background/service-worker.ts#L434-L454)

This is Chrome-only, so technically fine for "BugSnap QA — a Manifest V3 Chrome extension." But the README/manifest doesn't say "Chrome only" and the dist is loadable in Edge/Brave. On Edge < 122 the OffscreenCanvas inside a service worker is restricted; stitched output is `null`. The error path throws a generic "Full page capture failed" with no hint about the browser version.

**Fix:** at module load, feature-detect `typeof OffscreenCanvas !== "undefined"` and store a flag. If absent, hide the "Full Page" button in the popup and surface a tooltip explaining why.

### 2.14 [HIGH] PNG export forces `image/png` even when settings say JPEG/WebP
File: [bugsnap-qa/src/editor/EditorApp.tsx:1143](bugsnap-qa/src/editor/EditorApp.tsx#L1143), [bugsnap-qa/src/shared/canvas.ts:333-348](bugsnap-qa/src/shared/canvas.ts#L333-L348)

`handleSaveChanges` always calls `exportCanvasAsPng(canvas)`, ignoring `settings.imageFormat`. The popup's "Image Format" setting therefore only affects the **filename extension** in `createScreenshotFileName`, not the actual encoding. A user who picks "WebP (smallest)" still gets a PNG renamed `.webp` — broken file.

**Fix:** thread `settings.imageFormat`/`imageQuality` into the editor (or read settings inside `handleSaveChanges`) and call `exportCanvasAs(canvas, format, quality)` (which already exists and is unused).

### 2.15 [HIGH] `handleNewBugReport` wipes `context` but doesn't re-fetch it
File: [bugsnap-qa/src/popup/Popup.tsx:781-814](bugsnap-qa/src/popup/Popup.tsx#L781-L814)

Confirming "New Report" sets `setContext(null)` and never calls `getActiveTabContext()` again. The next bug report will have **no** page context until the user closes and reopens the popup. The "Add Browser Details" button in BugReportForm is disabled (`disabled={!context}`).

**Fix:** after clearing, immediately `await getActiveTabContext()` and `setContext(...)`.

---

## 3. Medium Findings

### 3.1 [MED] `flushOnHide` listener re-binds on every screenshot change
File: [bugsnap-qa/src/popup/Popup.tsx:439-473](bugsnap-qa/src/popup/Popup.tsx#L439-L473)

Dep list `[context, originalScreenshotDataUrl, screenshotDataUrl, screenshots]`. Every state change tears down the listeners and re-attaches. Functionally OK but doubles the work of every keystroke (because each autosave commits a new array reference for `screenshots`, and the focus/blur listeners cycle). Move state reads into a ref and depend on nothing (`[]`).

### 3.2 [MED] `setLastSavedAt` set before `await saveDraft` completes
File: [bugsnap-qa/src/popup/Popup.tsx:866-869](bugsnap-qa/src/popup/Popup.tsx#L866-L869) in `handleCaptureArea`

This is the exact regression flagged in audit §1.6 — fixed in the autosave path but `handleCaptureArea` still optimistically sets `lastSavedAt` (and thus the StatusBadge to "saved") **before** awaiting `saveDraft`. If `saveDraft` throws, the badge keeps showing "saved" even though nothing was persisted.

### 3.3 [MED] Backspace inside a non-editable region deletes the selected annotation — even in StepIndicator
File: [bugsnap-qa/src/editor/EditorApp.tsx:751-756](bugsnap-qa/src/editor/EditorApp.tsx#L751-L756)

The Delete/Backspace handler fires on `selectedAnnotationId` without checking that the keystroke originated near the canvas. If the user clicks the sidebar (focus moves to a button), then presses Backspace (which on Mac sometimes means "back navigation"), the selected annotation is deleted. The `isEditableElement` guard catches inputs but not buttons.

### 3.4 [MED] Pen tool doesn't pre-render a single point as a dot
File: [bugsnap-qa/src/shared/canvas.ts:166-168](bugsnap-qa/src/shared/canvas.ts#L166-L168)

`points.length === 1` does `lineTo(points[0].x + 0.1, points[0].y + 0.1)` — a tiny diagonal that's invisible on small strokes. A click-without-drag with the pen tool leaves no mark. The pen should render a dot of `strokeSize` diameter on single-point.

### 3.5 [MED] Highlight uses `globalCompositeOperation = "multiply"` which fails on transparent areas
File: [bugsnap-qa/src/shared/canvas.ts:228-242](bugsnap-qa/src/shared/canvas.ts#L228-L242)

Captured screenshots are typically opaque, so multiply works visually. But once the user crops to include partly-transparent regions (cleared by Clear Crop then redrawn) the highlight becomes invisible on those pixels. Use `globalAlpha` over a regular `source-over` instead.

### 3.6 [MED] Pen smoothing regression compounds at low sampling rates
File: [bugsnap-qa/src/shared/canvas.ts:149-171](bugsnap-qa/src/shared/canvas.ts#L149-L171)

Related to 2.9. On high-DPI displays where pointer events fire ~30–60 Hz, the user gets `N=10+` points per stroke and the regression is barely visible. On low-DPI or touch displays the sampling can drop to ~10 Hz, the index shift becomes obvious, and short strokes look like elbow joints.

### 3.7 [MED] `getCanvasPoint` returns negative coordinates near the edges
File: [bugsnap-qa/src/shared/canvas.ts:393-401](bugsnap-qa/src/shared/canvas.ts#L393-L401)

Pointer can be at `clientX === rect.left - 1` (off the canvas) momentarily during a fast drag. `normalizePoint` clamps after, but `getCanvasPoint` itself returns negatives. Currently harmless because every caller pipes through `normalizePoint`, but it's a foot-gun for future callers (e.g. eraser uses `findAnnotationAt` which doesn't clamp).

### 3.8 [MED] `chrome.tabs.captureVisibleTab` rate-limit retry can loop forever on a perma-throttled tab
File: [bugsnap-qa/src/background/service-worker.ts:280-303](bugsnap-qa/src/background/service-worker.ts#L280-L303)

`attempt < 3` caps retries — good — but `MIN_CAPTURE_INTERVAL = 600ms` plus 3 retries with 700/1100/1500 ms backoff means up to 4.7 s of waiting before the error surfaces. With `MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND` the cooldown should be ~500 ms; 4.7 s of waiting is excessive.

### 3.9 [MED] `editor-text-input` `outline: 2px solid` overrides focus ring
File: [bugsnap-qa/src/editor/editor.css:430-447](bugsnap-qa/src/editor/editor.css#L430-L447)

The blue outline is intentional, but it persists even when the input loses focus (text not yet committed). Combined with the focus rings on the canvas underneath, the user sees two overlapping focus indicators.

### 3.10 [MED] `Math.max(18, textSize * zoom * 0.7)` makes the input font tiny at low zoom
File: [bugsnap-qa/src/editor/EditorApp.tsx:1457-1468](bugsnap-qa/src/editor/EditorApp.tsx#L1457-L1468)

At zoom=0.25, a 28 px text annotation displays in the input at 18 px (lower bound) but the committed text on the canvas is ~7 px (28 × 0.25). The preview lies. The user thinks they're typing a large label but commits a tiny one.

### 3.11 [MED] `executeScriptInTab(..., () => Promise<…>)` only awaits on Chrome ≥ 119
File: [bugsnap-qa/src/background/service-worker.ts:172-207](bugsnap-qa/src/background/service-worker.ts#L172-L207)

Affects element picker (2.5) and any future async injection.

### 3.12 [MED] Storage `upsertDraftIndex` is racy
File: [bugsnap-qa/src/shared/storage.ts:379-384](bugsnap-qa/src/shared/storage.ts#L379-L384)

Read-modify-write on `DRAFTS_INDEX_KEY` with no locking. Two concurrent `saveDraft` calls (one from autosave, one from explicit Save Draft button) can interleave: A reads, B reads, A writes, B writes (overwriting A's change). One entry vanishes.

### 3.13 [MED] `isBugDraft` accepts arbitrary strings for severity/priority/environment
File: [bugsnap-qa/src/shared/storage.ts:56-66](bugsnap-qa/src/shared/storage.ts#L56-L66)

Corrupted storage (or a hostile/old-build write) with `severity: "Bug"` will pass `isBugDraft` and feed through to the form's `<select>` — which renders the invalid option as empty. The `severityClassNames[form.severity]` lookup returns undefined, leading to `data-tone="undefined"` on the select.

### 3.14 [MED] `clearDraft` removes only the active draft entry, not all CURRENT_DRAFT_KEY references after `deleteDraft`
Files: [bugsnap-qa/src/shared/storage.ts:361-371](bugsnap-qa/src/shared/storage.ts#L361-L371), [storage.ts:391-399](bugsnap-qa/src/shared/storage.ts#L391-L399)

`deleteDraft(id)` removes the metadata + IDB blob + index entry **but not** `CURRENT_DRAFT_KEY` — even if `id === metadata.id` of the current draft. On next popup open, `loadDraftMetadata` returns the now-orphaned metadata; `loadDraft` then `idbGet` returns null, so the user sees a draft with form filled in but the screenshot missing. Confusing.

### 3.15 [MED] `cropBaseImageAsPng` uses the *current* image, which may already be flattened
File: [bugsnap-qa/src/editor/EditorApp.tsx:432-455](bugsnap-qa/src/editor/EditorApp.tsx#L432-L455), called from [EditorApp.tsx:1149-1151](bugsnap-qa/src/editor/EditorApp.tsx#L1149-L1151)

Related to 1.1. The function is documented as "crop the original (un-annotated) image" but `image` is `imageRef.current`, which is loaded from `screenshotDataUrl` — which is the previously flattened version. So the cropped "original" still has the prior session's annotations baked in.

### 3.16 [MED] ConfirmDialog has no backdrop dismiss, no focus trap, no return focus
File: [bugsnap-qa/src/popup/components/ConfirmDialog.tsx](bugsnap-qa/src/popup/components/ConfirmDialog.tsx)

- Clicking the gray backdrop doesn't dismiss (industry standard).
- Tabbing past the Confirm button moves focus to elements behind the dialog (a11y violation; modal must trap).
- Closing the dialog doesn't restore focus to the trigger button.

### 3.17 [MED] ConfirmDialog re-binds keydown listener on every parent render
File: [bugsnap-qa/src/popup/components/ConfirmDialog.tsx:26-39](bugsnap-qa/src/popup/components/ConfirmDialog.tsx#L26-L39)

`onCancel` is passed inline (`onCancel={() => setConfirmRequest(null)}`) so its identity changes every render. Effect deps `[open, onCancel]` thrash. Minor.

### 3.18 [MED] Generic `input { width: 100%; height: 34px }` mangles the SettingsPanel checkbox
File: [bugsnap-qa/src/popup/popup.css:595-612](bugsnap-qa/src/popup/popup.css#L595-L612)

The "Show Checkerboard Background" checkbox is not inside `.settings-pill`, so it inherits `width: 100%` and `height: 34px`. Renders as a full-width, tall checkbox — visually jarring.

### 3.19 [MED] Jira `description` field discards Markdown formatting
File: [bugsnap-qa/src/shared/trackers.ts:96-105](bugsnap-qa/src/shared/trackers.ts#L96-L105)

The whole Markdown body is dumped as a single ADF text node inside one paragraph. Headings, lists, link tables — all flattened into one wall of text. The user copies a beautifully formatted report and Jira shows it as a single paragraph.

### 3.20 [MED] Jira tracker result URL is the API endpoint, not the user-facing URL
File: [bugsnap-qa/src/shared/trackers.ts:117](bugsnap-qa/src/shared/trackers.ts#L117)

`payload.self` is `https://YOUR_DOMAIN.atlassian.net/rest/api/3/issue/PROJ-123`. The popup shows that to the user as "Created PROJ-123: https://…/rest/api/3/issue/PROJ-123". Clicking it shows JSON, not the issue page.

**Fix:** construct `${config.baseUrl}/browse/${payload.key}`.

### 3.21 [MED] `getInitialMode` parses URL query once at component-mount but never refreshes
File: [bugsnap-qa/src/editor/EditorApp.tsx:226-233](bugsnap-qa/src/editor/EditorApp.tsx#L226-L233)

If the user manually changes the URL hash to switch mode, nothing reacts. Edge case but worth a note.

### 3.22 [MED] CSV cell escape catches `=`/`+`/`-`/`@` only at position 0, misses leading whitespace tricks
File: [bugsnap-qa/src/shared/csv.ts:13-19](bugsnap-qa/src/shared/csv.ts#L13-L19)

A value starting with `" =SUM(A1:A2)"` (note the leading space) is **not** caught by `/^[=+\-@\t\r]/` and will still be interpreted as a formula in some spreadsheet apps that strip leading whitespace. Tighten to `/^\s*[=+\-@\t\r]/` and strip the whitespace too.

### 3.23 [MED] `escapeMarkdownInline` allows `>` only when inline — but page titles can include `>`
File: [bugsnap-qa/src/shared/markdown.ts:14](bugsnap-qa/src/shared/markdown.ts#L14)

The §1.34 audit fix removed `+`/`-`/`(`/`)` from the regex but kept `>`. A page title like "Foo > Bar" renders as a Markdown blockquote inside a list. Surprising.

### 3.24 [MED] Image download for screenshots ignores requested image format
File: [bugsnap-qa/src/popup/Popup.tsx:743-758](bugsnap-qa/src/popup/Popup.tsx#L743-L758)

`handleDownloadImage` uses `screenshotDataUrl` directly — which is whatever format was last written (always PNG in current code, see 2.14). The filename ext is taken from settings. Mismatch.

### 3.25 [MED] `OPEN_POPUP` runtime message references `chrome.action.openPopup` from anywhere
File: [bugsnap-qa/src/background/service-worker.ts:594-598](bugsnap-qa/src/background/service-worker.ts#L594-L598)

The handler attempts to open the popup in response to a message from a content script (or editor). This works only if Chrome is the foreground window. The contract isn't documented anywhere.

### 3.26 [MED] No "Clear Settings" action — corrupted settings persist forever
File: [bugsnap-qa/src/popup/components/SettingsPanel.tsx](bugsnap-qa/src/popup/components/SettingsPanel.tsx)

If a user types garbage into the markdown template (e.g. unmatched `{{`) and saves, every export from then on is broken. No reset-to-defaults except for the template button. Settings should have a "Reset all" action.

### 3.27 [MED] StepIndicator clicks change tab but not focus
File: [bugsnap-qa/src/popup/components/StepIndicator.tsx](bugsnap-qa/src/popup/components/StepIndicator.tsx)

The numbered chips are `<button>`, but clicking them only updates `activeTab` — the corresponding tab button doesn't receive focus. Keyboard users following the step indicator lose their place.

### 3.28 [MED] Editor save dialog uses `window.confirm` despite audit §1.14 fix elsewhere
File: [bugsnap-qa/src/editor/EditorApp.tsx:1177-1187](bugsnap-qa/src/editor/EditorApp.tsx#L1177-L1187)

Inconsistent with the in-popup ConfirmDialog. The editor is a normal tab so `window.confirm` works, but the visual mismatch is jarring.

### 3.29 [MED] `getInitialTool('annotate')` always returns `'pen'` — wipes user's prior tool
File: [bugsnap-qa/src/editor/EditorApp.tsx:232-234](bugsnap-qa/src/editor/EditorApp.tsx#L232-L234)

§1.17 audit said "annotate should default to pen." Implemented — but if a user is mid-flow with the eraser/highlight/blur and closes/reopens the editor, the tool resets to pen instead of remembering. Minor but annoying.

### 3.30 [MED] `BugReportForm` calls `getContextDetails(context)` in render for the "Remove vs Add Browser Details" label
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:323-329](bugsnap-qa/src/popup/components/BugReportForm.tsx#L323-L329)

Recomputes a 5-line string for every keystroke in the form. Minor perf; bigger problem is correctness: `notes.trim().endsWith(getContextDetails(context))` only matches when the **exact** current page context matches — if the user moves between tabs after appending, the "Remove" button reverts to "Add" and the user can't easily detach the appended block.

### 3.31 [MED] Visibility flush writes draft from `formRef` but `context`/`screenshots` from closure
File: [bugsnap-qa/src/popup/Popup.tsx:439-473](bugsnap-qa/src/popup/Popup.tsx#L439-L473)

Mixing ref and closure reads. If the user types in the title (form updates), then quickly closes the popup (visibilitychange fires), the flush sees the **latest** form but possibly stale context/screenshots from the effect's closure (depending on render timing). Use refs for all of them or none.

---

## 4. Low / Polish

### 4.1 [LOW] `StorageWarning` class is exported but never used
File: [bugsnap-qa/src/shared/storage.ts:265-270](bugsnap-qa/src/shared/storage.ts#L265-L270)

Dead code.

### 4.2 [LOW] `Math.min(tabsList.length - 1, currentIndex + 1)` doesn't wrap
File: [bugsnap-qa/src/popup/Popup.tsx:1090-1099](bugsnap-qa/src/popup/Popup.tsx#L1090-L1099)

ARIA tablist convention is that ArrowRight on the last tab wraps to the first. Currently clamps.

### 4.3 [LOW] Magic numbers everywhere
- Pen stroke padding `+ 8` ([EditorApp.tsx:111](bugsnap-qa/src/editor/EditorApp.tsx#L111))
- Crop handle clamp `- 10` ([EditorApp.tsx:320](bugsnap-qa/src/editor/EditorApp.tsx#L320))
- Step radius `Math.max(14, fontSize * 0.8)` ([canvas.ts:254](bugsnap-qa/src/shared/canvas.ts#L254))
…hard-coded with no symbolic names. Refactor candidate.

### 4.4 [LOW] `appendContextDetails` toggle label flickers between renders
See 3.30.

### 4.5 [LOW] Drafts list doesn't auto-refresh after another tab modifies it
No `chrome.storage.onChanged` listener. If the user opens the popup in two windows simultaneously and saves in one, the other's Drafts tab is stale.

### 4.6 [LOW] No keyboard shortcut to switch screenshots in the gallery
The gallery has clickable thumbnails but no arrow-key navigation.

### 4.7 [LOW] `Header` does not announce status changes politely
File: [bugsnap-qa/src/popup/components/Header.tsx](bugsnap-qa/src/popup/components/Header.tsx), [StatusBadge.tsx](bugsnap-qa/src/popup/components/StatusBadge.tsx)

The StatusBadge has `aria-live="polite"` (good) but it changes label across many distinct events (saving/saved/error/copied-*). Screen readers will read every transition, which is chatty during typing.

### 4.8 [LOW] No way to copy the screenshot file path or open the file location after download
Standard Chrome download-bar behavior. Just a UX note.

### 4.9 [LOW] Tracker token field is `type="password"` — but the username field for Jira is `type="text"`
File: [bugsnap-qa/src/popup/components/SettingsPanel.tsx:325-336](bugsnap-qa/src/popup/components/SettingsPanel.tsx#L325-L336)

Username/email is OK as plaintext, but consider an autocomplete="email" hint.

### 4.10 [LOW] `chrome.commands` shortcut Ctrl+Shift+B can collide with Chrome's "Show bookmarks bar"
File: [bugsnap-qa/manifest.json:27-35](bugsnap-qa/manifest.json#L27-L35)

Ctrl+Shift+B is reserved on some Chrome builds. The shortcut may silently not register. Document that users can rebind via `chrome://extensions/shortcuts`.

### 4.11 [LOW] `formatIsoDateTime` doesn't fall back on bad input
File: [bugsnap-qa/src/shared/date.ts:25-27](bugsnap-qa/src/shared/date.ts#L25-L27)

`toDate` falls back to `new Date()`, but `formatIsoDateTime` calls `.toISOString()` — if `toDate` returns `Invalid Date` somehow (which it shouldn't with the guard), `.toISOString()` throws RangeError. Defensive only.

### 4.12 [LOW] Editor's `Math.min(1, ...)` for fitToScreen clamps to 100% max
File: [bugsnap-qa/src/editor/EditorApp.tsx:560-566](bugsnap-qa/src/editor/EditorApp.tsx#L560-L566)

Actually `Math.min(2, ...)` — so fit can zoom up to 200%. On a small screenshot in a wide viewport, "Fit" will zoom way past 100%, making pixel art look soft.

### 4.13 [LOW] No telemetry/log opt-in / opt-out anywhere
File: [bugsnap-qa/src/popup/components/SettingsPanel.tsx](bugsnap-qa/src/popup/components/SettingsPanel.tsx)

Not really a bug — but the "Autosaved locally — never leaves this browser" line in the popup is a load-bearing privacy claim. There's no telemetry yet, but the moment one is added, it should be off-by-default and visible in settings.

### 4.14 [LOW] Lint disabled for `react-hooks/exhaustive-deps`
File: [bugsnap-qa/eslint.config.js](bugsnap-qa/eslint.config.js)

The plugin isn't installed; missing-dep bugs (which caused 1.3 in this audit) aren't caught.

### 4.15 [LOW] `flushOnHide` runs on `window.blur` — fires when popup loses focus to its own dialog
The autosave runs on every confirm-dialog open. Not harmful but unnecessary.

---

## 5. Suggested Priority Order

If one engineer-day is available, ship in this order:

1. **§1.3** Drafts proliferating (data corruption, user-visible).
2. **§1.1 + §1.2 + §3.15** Annotation persistence (loses work, advertised feature).
3. **§1.4** Tracker host permissions (advertised feature non-functional).
4. **§2.10 + §3.12 + §3.14** Storage robustness (silent failures).
5. **§1.5** CSV preview parser (visible crash on multi-line steps).
6. **§2.3** Gallery + editor desync (user-visible mismatch).
7. **§2.11** Ctrl+Enter in textarea (frequent user surprise).
8. **§2.14 + §3.24** Image format setting (silent broken feature).
9. **§2.6 + §3.8** Full-page capture edge cases.
10. **§2.4** ARIA tab panels.

---

## 6. Test Plan Recommended Before v1.1.1

The following scenarios are not currently covered by any automated test and need manual verification:

1. **Annotation persistence round-trip:** Capture → annotate → save → close editor → re-open editor. Verify annotations appear ONCE, not twice. (Currently broken — §1.1.)
2. **Crop + annotations round-trip:** Capture → annotate → crop → save → re-open editor. Verify annotations align with cropped bounds. (Currently broken — §1.2.)
3. **Autosave duplication:** Type a title, observe Drafts tab. Wait 1 s. Type again. Expect a single draft entry. (Currently broken — §1.3.)
4. **GitHub submission:** Configure a personal-access token in Settings, click "Send to GITHUB". Expect issue created. (Currently broken — §1.4.)
5. **CSV with multi-line steps:** Type "Open page\nClick login\nObserve error" in Steps. View Export → CSV → table. Expect table with one data row. (Currently broken — §1.5.)
6. **Optional Details on draft load:** Open popup after closing one with module="X" and notes="Y". Expect Optional Details expanded. (Currently broken — §2.2.)
7. **Multi-screenshot gallery:** Capture 3 screenshots → annotate #2 → re-open. Expect #2 shows annotations, others unchanged. (Currently broken — §2.3.)
8. **Full-page on lazy-loaded page (Reddit, Twitter feed):** Expect stitched image includes content loaded during scroll.
9. **Element picker on a link:** Click a `<a href>`. Expect picker returns the link, not navigates.
10. **Keyboard tab navigation through popup tabs:** Tab into the tablist, ArrowRight, ArrowLeft. Expect focus follows.
11. **Image format setting:** Set to JPEG quality 60%. Capture, save annotations, download. Expect a JPEG file smaller than the equivalent PNG. (Currently broken — §2.14.)
12. **Theme switch:** Set Settings → Theme → Dark. Expect popup and editor both update without reload.
13. **Restricted page:** Open popup on `chrome://extensions/`. Expect graceful "capture not allowed" message.
14. **Storage quota:** Capture a 20 MB full-page screenshot. Expect "screenshot too large to autosave" warning.
15. **Concurrent popups:** Open two popups for the same window (impossible in stock Chrome but possible with two profiles). Expect drafts not to clobber each other. (Currently racy — §3.12.)

---

## 7. Summary

The v1.1.0 fix wave addressed the 40 bugs from the original audit but introduced 5 critical regressions and 15 high-severity issues. The most damaging are:

- **Annotation persistence is fundamentally broken** (§1.1, §1.2). The "re-editable annotations" feature does not work — it draws annotations twice on reload and corrupts coordinates after crop.
- **Autosave creates duplicate drafts** (§1.3). The draft history feature can fill chrome.storage in 10 keystrokes.
- **Tracker integrations cannot connect** (§1.4). The manifest needs `host_permissions` for any external API.
- **CSV preview parser misparses multi-line cells** (§1.5).

Recommend blocking v1.1.0 release until §1.1–§1.5 land, and the test plan in §6 passes.

*End of audit.*
