# BugSnap QA — Bugs & Improvement Audit

**Project:** BugSnap QA — a Manifest V3 Chrome extension that lets QA testers capture page context, take and annotate screenshots of the active tab, and export structured bug reports as Markdown / CSV / PNG.

**Audit date:** 2026-05-17
**Scope:** [bugsnap-qa/src/](bugsnap-qa/src/) (popup, editor, background service worker, shared utilities), [bugsnap-qa/manifest.json](bugsnap-qa/manifest.json), [bugsnap-qa/README.md](bugsnap-qa/README.md), [bugsnap-qa/vite.config.ts](bugsnap-qa/vite.config.ts)

Each finding is annotated with a severity tag:

- **[CRIT]** — data loss, broken core flow, or security
- **[HIGH]** — clearly wrong behavior or missing UX guard rails
- **[MED]** — minor bug, confusing UX, or quality concern
- **[LOW]** — polish, tidy-up, or nice-to-have

---

## 1. Bugs

### 1.1 [CRIT] Editor save can clobber unsaved popup form edits
File: [bugsnap-qa/src/editor/EditorApp.tsx:834-841](bugsnap-qa/src/editor/EditorApp.tsx#L834-L841)

The editor opens in a new tab and at mount calls `loadDraft()` to grab `draft`. On save it writes back `{ ...draft, screenshotDataUrl, originalScreenshotDataUrl, updatedAt }` — including the `form` snapshot from the moment the editor opened. If the user kept editing form fields in the popup while the editor was open (or the popup autosaved newer field values), the editor's save reverts `form` to the older copy. The popup's `refreshDraftAssets` only re-reads `context` / `screenshotDataUrl` / `originalScreenshotDataUrl`, not `form`, so the regression silently sticks.

**Fix:** Re-`loadDraft()` immediately before writing in [EditorApp.tsx:802](bugsnap-qa/src/editor/EditorApp.tsx#L802) and merge only the image fields back, or send a `SAVE_SCREENSHOT_ONLY` runtime message to the popup instead of full-draft round-trips.

### 1.2 [CRIT] CSV export is vulnerable to spreadsheet formula injection
File: [bugsnap-qa/src/shared/csv.ts:12-15](bugsnap-qa/src/shared/csv.ts#L12-L15)

`csvCell` only escapes quotes. If a user (or pasted notes) starts a field with `=`, `+`, `-`, `@`, or tab/CR, the value is interpreted as a formula by Excel/Sheets/Numbers — classic CSV injection. Since bug titles and notes often come from untrusted page content, this is a real risk when the CSV is reopened on a teammate's machine.

**Fix:** When the first char of a cell is in `[= + - @ \t \r]`, prepend a single quote `'` (or wrap with `\t`) inside the quoted string.

### 1.3 [HIGH] StatusBadge label for `saving` says "Unsaved changes"
File: [bugsnap-qa/src/popup/components/StatusBadge.tsx:11](bugsnap-qa/src/popup/components/StatusBadge.tsx#L11)

```ts
saving: "Unsaved changes",
```

While a save is in flight the user sees "Unsaved changes" — wrong feedback. Should be "Saving…" (the README and codex spec both promise distinct `Saving` vs `Unsaved changes` states; see Codex prompt §12).

### 1.4 [HIGH] StatusBadge `copied` is hard-coded to "Markdown copied"
File: [bugsnap-qa/src/popup/components/StatusBadge.tsx:14](bugsnap-qa/src/popup/components/StatusBadge.tsx#L14)

The same `"copied"` `SaveStatus` is used after copying CSV ([Popup.tsx:365](bugsnap-qa/src/popup/Popup.tsx#L365)) and after copying the PNG path implicitly (success toast says "Screenshot copied" but the badge still says "Markdown copied"). The badge lies for CSV/PNG copy actions.

**Fix:** Either widen `SaveStatus` (e.g. `"copied-md" | "copied-csv" | "copied-png"`) or read the label from a separate state.

### 1.5 [HIGH] `<details>` `open` is a controlled prop and silently re-closes
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:224](bugsnap-qa/src/popup/components/BugReportForm.tsx#L224)

```tsx
<details className="optional-details" open={Boolean(form.module || form.notes)}>
```

`open` is being driven by a React prop, but the user clicking the `<summary>` toggles the DOM attribute. On the next render React forces it back to the computed value. Practical effect: once the user types anything in `module` or `notes` they can no longer close Optional Details, and before that they cannot keep it open while empty.

**Fix:** Use local state (`useState`) for the toggle and seed it from form content only on mount, or drop the controlled `open` entirely.

### 1.6 [HIGH] Race: `setLastSavedAt` runs before `saveDraft` in `handleCaptureArea`
File: [bugsnap-qa/src/popup/Popup.tsx:546-553](bugsnap-qa/src/popup/Popup.tsx#L546-L553)

`setLastSavedAt(nextDraft.updatedAt)` is called before `await saveDraft(nextDraft)`. If `saveDraft` throws (quota, unavailable), the badge already advertises a save that never happened. `handleCaptureScreenshot` doesn't autosave at all and relies on the debounced autosave instead — inconsistent.

### 1.7 [HIGH] Quick "Capture" silently discards in-progress annotations
File: [bugsnap-qa/src/popup/Popup.tsx:162-186](bugsnap-qa/src/popup/Popup.tsx#L162-L186)

Clicking **Capture** replaces `screenshotDataUrl` and `originalScreenshotDataUrl` immediately. If the user has already annotated the previous capture (flattened into `screenshotDataUrl`) they lose it without a confirmation prompt. **New** and **Reset** both confirm; capture does not.

### 1.8 [HIGH] First-open auto-capture fires without user intent
File: [bugsnap-qa/src/popup/Popup.tsx:228-234](bugsnap-qa/src/popup/Popup.tsx#L228-L234)

`initializePopup` calls `handleCaptureScreenshot()` whenever there is no draft screenshot. Opening the popup on a restricted page surfaces a `Chrome does not allow screenshot capture on this page.` error before the tester has done anything. It also burns the `chrome.tabs.captureVisibleTab` rate budget when the user only wanted to type a bug title.

**Fix:** Capture only when the user clicks Capture; show a friendly "Click Capture to grab a screenshot" empty state.

### 1.9 [HIGH] Autosave is lost when popup closes within the 500 ms debounce
File: [bugsnap-qa/src/popup/Popup.tsx:260-286](bugsnap-qa/src/popup/Popup.tsx#L260-L286)

If the user types a field and then dismisses the popup (clicking off, ESC, switching tabs), the popup page is torn down. The pending `setTimeout(..., 500)` is cancelled, so the latest keystrokes never reach `chrome.storage.local`.

**Fix:** On `visibilitychange === "hidden"` / `pagehide`, fire a synchronous flush of `saveDraft` (works because `chrome.storage.local.set` accepts a fire-and-forget pattern on unload in MV3 popups).

### 1.10 [HIGH] `refreshDraftAssets` is rewired on every render
File: [bugsnap-qa/src/popup/Popup.tsx:143-258](bugsnap-qa/src/popup/Popup.tsx#L143-L258)

`refreshDraftAssets` depends on `lastSavedAt`, and the effect that attaches `focus` / `visibilitychange` listeners depends on `refreshDraftAssets`. After every autosave the listeners are removed and re-added. Not catastrophic, but every focus refresh becomes a fresh `loadDraft()` call.

**Fix:** Read `lastSavedAt` from a ref inside `refreshDraftAssets`, then drop the dependency.

### 1.11 [HIGH] `isBugDraft` only checks two fields
File: [bugsnap-qa/src/shared/storage.ts:33-39](bugsnap-qa/src/shared/storage.ts#L33-L39)

```ts
return isRecord(value.form) && typeof value.updatedAt === "string";
```

A draft missing `screenshotDataUrl`, `originalScreenshotDataUrl`, or with a non-object `context` still passes validation and crashes downstream (e.g. `loadedDraft.context` flowing into `PageContextCard` and `markdown.ts`). A corrupted storage value from an older build will brick the popup on open.

**Fix:** Validate every required field, or wrap consumers in defensive defaults.

### 1.12 [HIGH] `fitDraftToLocalStorage` drops screenshots silently
File: [bugsnap-qa/src/shared/storage.ts:14-27](bugsnap-qa/src/shared/storage.ts#L14-L27)

If `screenshotDataUrl + originalScreenshotDataUrl > 7.5M chars`, both are set to `null` on save **without telling the user**. After an autosave round-trip + refocus, `refreshDraftAssets` will pull back the now-null screenshot. The user effectively loses their annotated screenshot the moment they switch tabs.

**Fix:** Surface a "Screenshot too large to autosave — download or export now" warning; or stop autosaving the screenshot and persist only via explicit Save Draft.

### 1.13 [MED] Captured screenshot still saved as data URL — `chrome.storage.local` is JSON-only
File: [bugsnap-qa/src/shared/storage.ts:41-57](bugsnap-qa/src/shared/storage.ts#L41-L57)

Two large base64 PNGs in one draft (`screenshotDataUrl` + `originalScreenshotDataUrl`) easily reach 10 MB and storage.local has a 10 MB quota. The current 7.5 M char threshold is conservative but counts characters, not actual stored bytes (UTF-16 internally).

**Fix:** Store screenshots as `Blob` in `IndexedDB` keyed by draft id, keep only metadata in `chrome.storage.local`.

### 1.14 [MED] `handleResetForm` confirmation is `window.confirm` inside the popup
File: [bugsnap-qa/src/popup/Popup.tsx:462](bugsnap-qa/src/popup/Popup.tsx#L462), [Popup.tsx:478](bugsnap-qa/src/popup/Popup.tsx#L478)

`window.confirm` inside a MV3 popup closes the popup on some Chromium builds (the prompt is modal to the *window*, not the popup). User clicks Reset → popup vanishes → reopens with an unreset form.

**Fix:** Use an in-popup confirmation dialog component.

### 1.15 [MED] `handleCopyScreenshot` doesn't update `saveStatus`, so the badge desyncs
File: [bugsnap-qa/src/popup/Popup.tsx:373-396](bugsnap-qa/src/popup/Popup.tsx#L373-L396)

Markdown copy and CSV copy set `saveStatus = "copied"`. PNG copy doesn't. The badge keeps the previous "Draft saved" while the success toast says "Screenshot copied." Inconsistent.

### 1.16 [MED] Editor `handleCloseEditor` uses `window.close()` without guarding unsaved annotations
File: [bugsnap-qa/src/editor/EditorApp.tsx:857-859](bugsnap-qa/src/editor/EditorApp.tsx#L857-L859)

`window.close()` discards unsaved annotations or crop selection silently. Many testers will spend time annotating, then close the tab thinking it auto-saved (the popup does autosave; the editor does not).

**Fix:** Beforeunload prompt when `annotations.length > 0 || cropSelection`.

### 1.17 [MED] Editor `getInitialMode` only sets initial *mode*, not initial tool, when annotate is requested
File: [bugsnap-qa/src/editor/EditorApp.tsx:89-92](bugsnap-qa/src/editor/EditorApp.tsx#L89-L92), [EditorApp.tsx:318](bugsnap-qa/src/editor/EditorApp.tsx#L318)

If the user clicked **Annotate** in the popup, the editor opens with the `select` tool active. They have to manually switch to pen/arrow/rectangle. A sensible default is `pen`.

### 1.18 [MED] `updateSelectedTextSize` delta (±4) doesn't match the slider step (2)
File: [bugsnap-qa/src/editor/EditorApp.tsx:603-620](bugsnap-qa/src/editor/EditorApp.tsx#L603-L620), [EditorApp.tsx:994](bugsnap-qa/src/editor/EditorApp.tsx#L994)

The Smaller/Larger buttons step by 4, the slider for **new** labels steps by 2, and `createTextAnnotation` ignores both — it hard-codes `fontSize: 22` ([annotation.ts:81](bugsnap-qa/src/shared/annotation.ts#L81)) which is then overridden by `commitTextDraft` re-spreading `fontSize: textSize`. Three separate sources of truth, all mismatched.

### 1.19 [MED] `commitTextDraft` re-creates the annotation just to swap `fontSize`
File: [bugsnap-qa/src/editor/EditorApp.tsx:586-595](bugsnap-qa/src/editor/EditorApp.tsx#L586-L595)

```ts
{
  ...createTextAnnotation(textDraft.position, value, textDraft.color),
  fontSize: textSize
}
```

Works, but `createTextAnnotation` ought to accept `fontSize`.

### 1.20 [MED] Pen quadratic curve never reaches the final point
File: [bugsnap-qa/src/shared/canvas.ts:118-135](bugsnap-qa/src/shared/canvas.ts#L118-L135)

The loop draws to the midpoint between `previous` and `current` on each step, so the curve terminates one half-segment short of the last sampled point. Strokes feel like they "trail behind" the cursor on quick movements.

**Fix:** After the loop, add `ctx.lineTo(points[points.length - 1].x, ...)` before `stroke()`.

### 1.21 [MED] Eraser uses axis-aligned bounding boxes, not pixel hits
File: [bugsnap-qa/src/editor/EditorApp.tsx:104-164](bugsnap-qa/src/editor/EditorApp.tsx#L104-L164)

`findAnnotationAt` checks the bbox of an annotation with an 8 px padding. A thin diagonal pen stroke or arrow has a huge bbox; clicking *near* the stroke (inside the bbox but far from the pixels) erases it. Confusing for users.

### 1.22 [MED] Eraser cursor is `not-allowed`
File: [bugsnap-qa/src/editor/editor.css:340-342](bugsnap-qa/src/editor/editor.css#L340-L342)

`cursor: not-allowed` is the universally understood "operation disabled" cursor. On a working eraser tool it makes users think the tool is broken. Use a custom eraser-shaped cursor or a `cell`/`crosshair`.

### 1.23 [MED] `drawText` background box doesn't size for descender height
File: [bugsnap-qa/src/shared/canvas.ts:139-169](bugsnap-qa/src/shared/canvas.ts#L139-L169)

`boxHeight = fontSize + paddingY * 2` is an approximation. Letters with descenders (g, p, y) hang outside the background at small sizes. Use `metrics.actualBoundingBoxAscent + actualBoundingBoxDescent` when available.

### 1.24 [MED] White text on near-white screenshots is invisible without an outline
File: [bugsnap-qa/src/shared/canvas.ts:164](bugsnap-qa/src/shared/canvas.ts#L164)

Background fill is dark for non-black colors, but the white text itself sits on a `rgba(17,24,39,0.78)` plate — fine. Black text gets a white plate. But pen strokes / arrows / rectangles drawn in **white** on a white page background have zero contrast. Provide an outline (e.g. a 1 px darker stroke behind every annotation) when the chosen color is white.

### 1.25 [MED] `aria-pressed` on tool buttons (radio-style behavior)
Files: [editor/EditorApp.tsx:920](bugsnap-qa/src/editor/EditorApp.tsx#L920), [popup/components/AnnotationEditor.tsx:293](bugsnap-qa/src/popup/components/AnnotationEditor.tsx#L293)

The tool buttons are mutually exclusive (radio semantics) but use `aria-pressed` (toggle semantics). Screen readers announce e.g. "Pen, toggle button, pressed", not "Pen, radio button, selected, 4 of 8".

**Fix:** Wrap in `role="radiogroup"` and use `role="radio"` + `aria-checked`.

### 1.26 [MED] Tabs section is missing tablist/tabpanel semantics
File: [bugsnap-qa/src/popup/Popup.tsx:581-594](bugsnap-qa/src/popup/Popup.tsx#L581-L594)

The buttons have `role="tab"` and `aria-selected`, but the three section bodies below don't have `role="tabpanel"`, `id`, or `aria-labelledby` linking them. Keyboard users can't `Tab` through panels in an expected way; arrow-key navigation between tabs is also missing.

### 1.27 [MED] `setTextDraft` rebuilds object every keystroke, retriggering focus effect
File: [bugsnap-qa/src/editor/EditorApp.tsx:510-512](bugsnap-qa/src/editor/EditorApp.tsx#L510-L512)

`useEffect(() => { textInputRef.current?.focus(); }, [textDraft])` runs on every keystroke (new object identity each time). Re-focusing an already-focused input is mostly a no-op but can fight with IME composition and selection.

**Fix:** Run focus once on mount of the input (effect tied to `textDraft != null`).

### 1.28 [MED] Annotation editor canvas does not propagate `setIsDrawing(false)` if pointer leaves window mid-drag
File: [bugsnap-qa/src/editor/EditorApp.tsx:753-800](bugsnap-qa/src/editor/EditorApp.tsx#L753-L800)

`onPointerUp` and `onPointerCancel` only fire if the pointer comes back over the canvas. If the user drags off-window with the mouse button held and releases there, `isDrawing` stays true and the next click extends the previous stroke. Pointer capture mostly mitigates this but tabbing away during a drag is still a known quirk.

### 1.29 [MED] Editor keydown handler captures stale `redoAnnotations` / `undoAnnotations` references
File: [bugsnap-qa/src/editor/EditorApp.tsx:514-560](bugsnap-qa/src/editor/EditorApp.tsx#L514-L560)

Dependency array contains only `fitToScreen`. The closures over `undoAnnotations` / `redoAnnotations` happen to be safe because those functions touch state via setters and a ref, but this is fragile — any future refactor that reads `pastAnnotations` directly inside `undoAnnotations` will silently use stale values.

### 1.30 [MED] Crop preview lives separately from crop selection — no resize handles
File: [bugsnap-qa/src/editor/EditorApp.tsx:337](bugsnap-qa/src/editor/EditorApp.tsx#L337), [EditorApp.tsx:188-232](bugsnap-qa/src/editor/EditorApp.tsx#L188-L232)

`drawCropOverlay` paints handles, but they're decorative — there is no pointer handler that lets the user grab a handle to resize. The user must "Clear Crop" and re-drag. Inconsistent with the visual affordance.

### 1.31 [MED] `appendContextDetails` duplicates content on repeat clicks
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:60-68](bugsnap-qa/src/popup/components/BugReportForm.tsx#L60-L68)

Each click appends another `Browser: …` block to `notes`. There is no de-dup. Easy to end up with three or four copies.

**Fix:** Check whether the current `notes` already ends with the rendered block, or toggle (add / remove on subsequent click).

### 1.32 [MED] `notes` and `title` show a `/120` / `/1000` counter but have no `maxLength`
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:89](bugsnap-qa/src/popup/components/BugReportForm.tsx#L89), [BugReportForm.tsx:264](bugsnap-qa/src/popup/components/BugReportForm.tsx#L264)

The counter goes red? No — it just keeps counting. The limit is purely cosmetic. Either enforce it (`maxLength={120}` / `maxLength={1000}`) or remove the counter.

### 1.33 [MED] Markdown `Reported At` uses local timezone with no UTC offset
File: [bugsnap-qa/src/shared/date.ts:14-29](bugsnap-qa/src/shared/date.ts#L14-L29)

Reports flowing to remote teams across time zones become ambiguous: `2026-05-17 09:32:11` — UTC? Reporter's local? Add ISO-8601 with offset, or stamp the timezone.

### 1.34 [LOW] `escapeMarkdownInline` over-escapes `+`, `-`, `(`, `)`
File: [bugsnap-qa/src/shared/markdown.ts:12-14](bugsnap-qa/src/shared/markdown.ts#L12-L14)

These characters only need escaping in narrow contexts (list start, link). Escaping them inline produces noisy output like `\(P1\)` in titles. Won't break Markdown — just ugly.

### 1.35 [LOW] Dead code: `popup/components/AnnotationEditor.tsx`
File: [bugsnap-qa/src/popup/components/AnnotationEditor.tsx](bugsnap-qa/src/popup/components/AnnotationEditor.tsx)

The popup never imports `AnnotationEditor` — annotation happens exclusively in the standalone editor tab driven by [EditorApp.tsx](bugsnap-qa/src/editor/EditorApp.tsx). The popup component still uses `window.prompt` for text annotations (codex prompt explicitly allowed this as a fallback), but it's no longer reachable. ~360 lines of unused code.

### 1.36 [LOW] Service worker injects `collectViewportInfo` with `window` reference at top level
File: [bugsnap-qa/src/background/service-worker.ts:29-35](bugsnap-qa/src/background/service-worker.ts#L29-L35)

Functionally fine (it's serialized for `executeScript`), but `window` is `undefined` in MV3 service workers. If someone later calls `collectViewportInfo()` from worker code by mistake it will throw with no compile-time hint.

**Fix:** Inline the function literal inside `executeScript`, or annotate the function with a typed `// eslint-disable-line` comment to mark it as injected-only.

### 1.37 [LOW] `chrome.tabs.captureVisibleTab` has a rate limit (~2/s) that isn't surfaced
File: [bugsnap-qa/src/background/service-worker.ts:123-147](bugsnap-qa/src/background/service-worker.ts#L123-L147)

Rapid Capture clicks (or Capture-then-Area in fast succession) silently fail with a generic "Screenshot capture failed." User gets no hint that they should wait a second.

### 1.38 [LOW] PNG download anchor stays in `<body>` for one frame
File: [bugsnap-qa/src/shared/file.ts:28-36](bugsnap-qa/src/shared/file.ts#L28-L36)

`document.body.append(anchor); anchor.click(); anchor.remove();` works, but for PNG downloads using a data URL (not a blob URL), there's no `URL.revokeObjectURL`. Fine, but inconsistent with `downloadTextFile` which does revoke. Just a style note.

### 1.39 [LOW] `createId` falls back to `Math.random` when crypto unavailable
File: [bugsnap-qa/src/shared/id.ts:1-7](bugsnap-qa/src/shared/id.ts#L1-L7)

`crypto.randomUUID` is universally available in Chrome 92+; the fallback path is dead code. Not a bug, just clutter.

### 1.40 [LOW] `formatSteps` numbers blank-trimmed lines but Markdown renderers may not auto-renumber
File: [bugsnap-qa/src/shared/markdown.ts:26-37](bugsnap-qa/src/shared/markdown.ts#L26-L37)

Manually numbered output (`1.`, `2.`, `3.`) is fine; if the user wants `1. 1. 1.` they can't (GFM auto-numbering would require all lines as `1.`).

---

## 2. UI / UX / Usability Improvements

### 2.1 [HIGH] No Saving feedback while autosave is in flight
The dedicated `saving` state exists but is mislabeled (see §1.3). Once fixed, the badge will already show "Saving…", but consider a subtle spinner or pulse so testers know the form is being persisted.

### 2.2 [HIGH] Validation only fires on export
File: [bugsnap-qa/src/popup/Popup.tsx:320-331](bugsnap-qa/src/popup/Popup.tsx#L320-L331)

The form silently accepts empty required fields all the way until the user hits Copy/Download. A required-field marker (`*`) and `onBlur` validation would set expectations earlier. Bonus: announce errors via `aria-live` polite, not `role="alert"` per field (currently disrupts screen readers on every keystroke).

### 2.3 [HIGH] No keyboard shortcuts in the popup
The editor has nice shortcuts (V, C, H, P, A, R, T, E, Ctrl+Z, …). The popup has none. Add:

- `Ctrl/Cmd + Enter` → Copy Markdown
- `Ctrl/Cmd + S` → Save draft
- `Ctrl/Cmd + Shift + S` → Capture screenshot
- `1` / `2` / `3` to switch tabs

### 2.4 [HIGH] Tabs use side-by-side tab buttons but content is still scrollable in one container
File: [bugsnap-qa/src/popup/Popup.tsx:581-728](bugsnap-qa/src/popup/Popup.tsx#L581-L728)

The popup is 420×680 and three "tabs" simulate a stepper. There's no progress indicator showing the user where they are in the flow (the README mentions "Workflow progress indicators" but I don't see any). Add a `Step 1 of 3 — Report` line and a thin progress bar.

### 2.5 [HIGH] Color **White** swatch is hard to find on the white toolbar background
File: [bugsnap-qa/src/editor/editor.css:215-227](bugsnap-qa/src/editor/editor.css#L215-L227)

The 2 px gray border makes it visible, but compared to other swatches it looks "empty". Add a subtle checkerboard background to the white swatch (like Figma does).

### 2.6 [MED] `Severity` and `Priority` pills duplicate the dropdown value
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:114-118](bugsnap-qa/src/popup/components/BugReportForm.tsx#L114-L118)

A pill that just repeats the selected option below the `<select>` adds visual noise without information. Color the `<select>` border by tone instead, or drop the pill.

### 2.7 [MED] Validation summary doesn't link to fields
File: [bugsnap-qa/src/popup/Popup.tsx:622-631](bugsnap-qa/src/popup/Popup.tsx#L622-L631)

Each `<li>` is just text. Render as `<a href="#title">Bug title is required</a>` (and add an `onClick` handler) so users on long forms can jump straight to the offending field.

### 2.8 [MED] `Module / Feature` quick-picks overwrite, never toggle
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:240-251](bugsnap-qa/src/popup/components/BugReportForm.tsx#L240-L251)

Clicking the same chip a second time should clear, not write the same value. Bonus: highlight the chip that matches the current value.

### 2.9 [MED] No visible "draft autosave on/off" indicator
Even though saving happens automatically, the only confirmation is the corner badge and a "Last saved at …" line. New users have no idea why no Save button exists by default. A subtle "Auto-saved locally — never leaves this browser" line in the header would build trust.

### 2.10 [MED] Buttons in the action panel use generic labels
File: [bugsnap-qa/src/popup/Popup.tsx:675-727](bugsnap-qa/src/popup/Popup.tsx#L675-L727)

"Reset" sits next to "New" — what's the difference at a glance? Add hover tooltips or rename:

- **New Report** (clears everything including screenshot)
- **Reset Form** (clears form fields only)

### 2.11 [MED] Sticky action panel covers the bottom of the export preview on short popups
File: [bugsnap-qa/src/popup/popup.css:662-668](bugsnap-qa/src/popup/popup.css#L662-L668)

`.action-panel { position: sticky; bottom: -12px; ... }`. The `-12px` lets it cling but the box-shadow casts upward, leaving an awkward gap above. On Chrome popups that cap at 600 px the export preview scrolls behind the panel without padding-bottom.

**Fix:** Add `padding-bottom: 12px` plus a scroll-padding for `.popup-content`.

### 2.12 [MED] Editor sidebar tools have keyboard shortcut chips like `[V]` — but `aria-label` excludes them
File: [bugsnap-qa/src/editor/EditorApp.tsx:914-927](bugsnap-qa/src/editor/EditorApp.tsx#L914-L927)

The `title` includes the shortcut, but screen readers read the bare label ("Select"). Add `aria-keyshortcuts` on each tool button.

### 2.13 [MED] Editor canvas is always rendered on a checkerboard background — visually noisy for screenshots that already use alpha
File: [bugsnap-qa/src/editor/editor.css:294-312](bugsnap-qa/src/editor/editor.css#L294-L312)

Most QA screenshots are opaque. The checkerboard adds unnecessary visual chrome.

### 2.14 [MED] No way to reorder annotations / change z-order
File: [bugsnap-qa/src/editor/EditorApp.tsx](bugsnap-qa/src/editor/EditorApp.tsx)

If a tester drops a rectangle on top of a text label by accident, they can't bring the text back to front without erasing and redrawing.

### 2.15 [LOW] CSV preview is one giant scrollable `<pre>` of CSV text
File: [bugsnap-qa/src/popup/Popup.tsx:665-669](bugsnap-qa/src/popup/Popup.tsx#L665-L669)

Render as a table when in the popup preview — easier to scan whether each field is populated.

### 2.16 [LOW] Status badge has a max-width of 132 px and ellipsizes
File: [bugsnap-qa/src/popup/popup.css:73-88](bugsnap-qa/src/popup/popup.css#L73-L88)

"Markdown copied" is ~110 px, but localized strings could overflow. Either remove the ellipsis cap or shorten the text ("MD copied").

### 2.17 [LOW] Touch / pointer cursor mismatches in editor
File: [bugsnap-qa/src/editor/editor.css:328-346](bugsnap-qa/src/editor/editor.css#L328-L346)

- `.editor-canvas--pan` is `grab`, but during drag it doesn't switch to `grabbing`.
- `.editor-canvas--eraser` is `not-allowed` (see §1.22).

### 2.18 [LOW] Editor "Close Editor" sits next to the destructive-looking "Save Changes" primary
File: [bugsnap-qa/src/editor/EditorApp.tsx:893-908](bugsnap-qa/src/editor/EditorApp.tsx#L893-L908)

Close is secondary, save is primary — good — but Close should sit on the left, Save on the right (or vice versa) consistently with Windows conventions.

### 2.19 [LOW] Optional Details section title is bold-only, no help text
File: [bugsnap-qa/src/popup/components/BugReportForm.tsx:224-275](bugsnap-qa/src/popup/components/BugReportForm.tsx#L224-L275)

Tell the user *what's* optional ("Module, notes, browser info — skip if you don't need them.").

### 2.20 [LOW] No visual diff between original and annotated screenshot
The Markdown report says `Screenshot annotated: Yes/No` but the user can't see the original any more once annotations are flattened. Provide a "View original" link / button.

---

## 3. Feature Improvements

### 3.1 [HIGH] Full-page screenshot stitching
Listed in README's "Future Improvements" already. `chrome.tabs.captureVisibleTab` only grabs the viewport; a tester reporting a layout bug below the fold has to capture, scroll, capture, manually stitch. With `chrome.scripting.executeScript` to scroll the page in chunks plus canvas stitching, this is achievable without new permissions.

### 3.2 [HIGH] Persisted vector annotations (re-editable)
Listed in README's "Future Improvements". Today, once Save Annotation is clicked, the annotations are flattened into PNG and the original strokes are unrecoverable. Store the annotation list in the draft so users can reopen the editor and tweak.

### 3.3 [HIGH] Multiple screenshots per report
The bug report struct only has `screenshotDataUrl` + `originalScreenshotDataUrl`. Real bugs often need before/after, console screenshot, network panel screenshot, etc. Extend to `screenshots: Screenshot[]`.

### 3.4 [HIGH] Console log & network log capture
File: [bugsnap-qa/manifest.json:26](bugsnap-qa/manifest.json#L26)

Currently impossible without a content script. With `chrome.debugger` API behind an opt-in toggle (requires user gesture each session), the extension could attach to the active tab and capture recent console errors / failed network requests. This is the single most-requested feature in QA tooling.

### 3.5 [HIGH] Issue tracker integration (Jira / GitHub / GitLab)
Right now the workflow is "copy Markdown, switch to Jira, paste". Add optional "Send to Jira/GitHub/GitLab" buttons that prompt the user for an API token (stored encrypted in `chrome.storage.local`) and post the report directly. Tokens stay local, no backend needed.

### 3.6 [MED] Configurable Markdown templates
Listed in README's "Future Improvements". Add a simple Mustache-like template editor so teams can match their existing issue templates.

### 3.7 [MED] Issue tracker field presets
Listed in README's "Future Improvements". Save commonly-used Module values, Severity defaults, environment defaults per profile.

### 3.8 [MED] Blur / pixelate / redaction tool
File: [bugsnap-qa/src/editor/EditorApp.tsx](bugsnap-qa/src/editor/EditorApp.tsx)

Bug reports often contain PII (emails, names, addresses). A blur-rectangle tool is a near-universal expectation in modern annotation tools (Skitch, Cleanshot, Slack screenshot tool).

### 3.9 [MED] Highlight tool (semi-transparent yellow fill)
Common annotation tool, missing from the current set.

### 3.10 [MED] Numbered step markers (1, 2, 3 circles)
Lets a reporter mark a sequence of clicks on a single screenshot.

### 3.11 [MED] Element picker (XPath / CSS selector capture)
On the popup's Screenshot tab, an "Inspect element" button that injects a content script (with permission) to let the user click an element on the page — the extension records the selector and outerHTML snippet into the bug report.

### 3.12 [MED] Draft history (more than one rolling draft)
File: [bugsnap-qa/src/shared/storage.ts:3](bugsnap-qa/src/shared/storage.ts#L3)

`DRAFT_STORAGE_KEY` is a single key. Allow named drafts: "current", "yesterday's broken checkout", etc.

### 3.13 [MED] Duplicate-report button
For repetitive testing ("I see the same bug on three pages"), let the user clone the previous report into a new draft.

### 3.14 [MED] Light/dark theme toggle
File: [bugsnap-qa/src/popup/popup.css:1-9](bugsnap-qa/src/popup/popup.css#L1-L9)

Currently light-only. `prefers-color-scheme: dark` would be cheap and is expected.

### 3.15 [MED] Keyboard shortcut to open extension
Wire `chrome.commands` in [bugsnap-qa/manifest.json](bugsnap-qa/manifest.json#L26) so the user can bind `Ctrl+Shift+B` at `chrome://extensions/shortcuts`.

### 3.16 [MED] JSON / YAML / Markdown-table / Jira-syntax export
Currently MD + CSV. Different teams want different formats; add a format dropdown in the Export tab.

### 3.17 [MED] PDF export
A one-click "Download as PDF" that pipes the Markdown through a minimal client-side renderer + the screenshot into a PDF blob.

### 3.18 [LOW] Image-format choice (PNG vs JPEG vs WebP)
PNG is correct for UI screenshots but huge for high-res screens; offer WebP at quality 0.85 for big reports.

### 3.19 [LOW] Video / screen-recording mode
Requires `chrome.tabCapture` or `getDisplayMedia` and bumps permissions, but useful for race-condition bugs that don't reproduce in a still frame.

### 3.20 [LOW] Built-in accessibility audit of active tab
Inject a lightweight axe-core run on demand, append the findings to the report.

### 3.21 [LOW] Bug-report templates per Severity
"Blocker" reports auto-fill steps placeholder text with "Reproduction: 100%" etc.

### 3.22 [LOW] Per-team configurable required fields
Some teams require a "Reporter" field; others require "Test Suite". Make required-fields configurable via a settings page.

### 3.23 [LOW] Export to clipboard as rich image+text (HTML clipboard item)
File: [bugsnap-qa/src/popup/Popup.tsx:373-396](bugsnap-qa/src/popup/Popup.tsx#L373-L396)

`ClipboardItem` can hold multiple MIME types — pasting into Jira/Slack would carry the screenshot and the text in one go.

---

## 4. Suggested Priority Ordering

If only one engineer-week is available:

1. **§1.1 Editor data-loss** — fix immediately, silent regression.
2. **§1.2 CSV injection** — security.
3. **§1.3 + §1.4 + §1.5** Badge / details — wrong feedback users notice immediately.
4. **§1.7 + §1.8 + §1.16** Confirm/guard destructive capture & close — cheap, high-impact.
5. **§1.9 Autosave flush on popup hide** — prevents real keystroke loss.
6. **§1.12 + §1.11 Storage robustness** — silent failure mode.
7. **§2.4 + §2.3 Workflow indicator + keyboard shortcuts** — biggest perceived polish.
8. **§3.1 / §3.2 Full-page + re-editable annotations** — highest-ranked README "future" items.

---

*End of audit.*
