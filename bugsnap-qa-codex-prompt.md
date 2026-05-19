# Codex Prompt: Build BugSnap QA Chrome Extension

## Project

Build a production-quality Chrome Extension named **BugSnap QA**.

Purpose:  
A lightweight QA bug reporting extension for software testers. The extension lets a tester capture the current browser state, take a screenshot, annotate the screenshot, write a structured bug report, and export/copy the report in clean Markdown.

The extension must be optimized, secure, maintainable, and built with **Chrome Extension Manifest V3**.

Reference constraints:
- Chrome Extensions Manifest V3 uses service workers for background logic.
- `chrome.tabs.captureVisibleTab()` can capture the visible area of the active tab.
- Use `chrome.storage.local` for local draft persistence.
- Manifest V3 does not allow remotely hosted executable code.
- Do not use broad permissions unless absolutely required.

Useful Chrome references:
- Manifest V3 migration: https://developer.chrome.com/docs/extensions/develop/migrate
- Service workers: https://developer.chrome.com/docs/extensions/develop/migrate/to-service-workers
- Tabs API: https://developer.chrome.com/docs/extensions/reference/api/tabs
- Storage API: https://developer.chrome.com/docs/extensions/reference/api/storage
- Remote hosted code policy: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
- Improve extension security: https://developer.chrome.com/docs/extensions/develop/migrate/improve-security

---

# 1. Core Tech Requirements

Use:

- Chrome Extension Manifest V3
- TypeScript
- React
- Vite
- Plain CSS or CSS Modules
- HTML Canvas API for screenshot annotation
- No backend
- No database
- No remote scripts
- No CDN-loaded JavaScript
- No external API calls
- No unnecessary permissions
- No broad host permissions like `<all_urls>`
- No analytics
- No tracking
- No cloud sync

The extension must work fully offline after installation.

---

# 2. Main Feature Summary

The user clicks the Chrome extension icon.

The popup opens and shows a bug report form.

The extension should automatically collect:

- Current page URL
- Page title
- Browser user agent
- Viewport width
- Viewport height
- Device pixel ratio
- Timestamp
- Extension version
- Screenshot of the visible tab, when captured

The tester manually fills:

- Bug title
- Severity
- Priority
- Environment
- Module / Feature
- Steps to reproduce
- Expected result
- Actual result
- Additional notes

The tester can:

- Capture screenshot
- Preview screenshot
- Annotate screenshot
- Draw freehand marks on screenshot
- Draw arrows
- Draw rectangles
- Add text labels
- Choose annotation color
- Undo last annotation
- Clear all annotations
- Save annotated screenshot
- Remove screenshot
- Download screenshot as `.png`
- Copy Markdown bug report
- Download Markdown bug report as `.md`
- Save draft locally
- Clear draft
- Reset form
- See validation errors

---

# 3. User Interface Requirements

Create a polished popup UI.

Popup size:

- Width: around `420px`
- Min height: `600px`
- Max height: `680px`
- Scrollable content if needed

Design:

- Clean QA/dev-tool style
- Compact but readable
- Professional
- Mobile-like card layout
- Clear labels
- No visual clutter
- Good keyboard navigation
- Good contrast
- Accessible focus states

Use these sections:

## 3.1 Header

Show:

- App name: `BugSnap QA`
- Small subtitle: `Fast bug reports for testers`
- Status badge:
  - `Draft saved`
  - `Unsaved changes`
  - `Ready`
  - `Capture failed`
  - `Markdown copied`

## 3.2 Page Context Card

Show auto-collected data:

- Page title
- URL
- Viewport
- Timestamp

Use truncated URL display in the popup but keep the full URL in export.

## 3.3 Screenshot Card

Show:

- `Capture Screenshot` button
- Screenshot preview thumbnail
- `Annotate` button
- `Remove Screenshot` button
- `Download PNG` button

When screenshot capture fails, show a clear error message.

## 3.4 Screenshot Annotation Panel

The user must be able to mark/annotate the captured screenshot.

Implement an annotation mode inside the popup.

When the user clicks `Annotate`:

- Show screenshot on a canvas.
- User can draw on top of the screenshot.
- Annotation tools appear above or below the canvas.
- User can save the annotated screenshot.
- The saved annotated screenshot replaces the original screenshot data URL.
- The updated screenshot is used for preview, draft storage, and PNG export.

Required annotation tools:

1. Select Tool
   - Allows the user to switch tool mode.
   - Tool options:
     - Pen
     - Arrow
     - Rectangle
     - Text
     - Eraser or Clear

2. Pen Tool
   - Freehand drawing.
   - Use pointer events.
   - Smooth enough for quick bug marking.
   - Keep implementation lightweight.

3. Rectangle Tool
   - User drags from start point to end point.
   - Draws rectangle outline.
   - Used to mark broken UI areas.

4. Arrow Tool
   - User drags from start point to end point.
   - Draws line with arrow head.
   - Used to point to exact broken element.

5. Text Tool
   - User clicks on screenshot.
   - Prompt or inline input appears.
   - User enters short text.
   - Text is drawn on the canvas.
   - Example labels:
     - `Button broken`
     - `Missing validation`
     - `Wrong price`
     - `Layout issue`

6. Color Picker
   - Default color: red.
   - Options:
     - Red
     - Yellow
     - Green
     - Blue
     - Black
     - White

7. Stroke Size
   - Options:
     - Small
     - Medium
     - Large

8. Undo
   - Undo last annotation action.
   - Must work for pen, rectangle, arrow, and text.
   - Implement by storing annotation actions, not by storing multiple huge image copies.

9. Clear Annotations
   - Removes all annotations.
   - Restores the original captured screenshot view inside canvas.
   - Does not delete screenshot itself.

10. Save Annotation
   - Converts canvas to PNG data URL.
   - Updates `screenshotDataUrl`.
   - Saves to draft.
   - Closes annotation mode or shows success state.

11. Cancel Annotation
   - Leaves screenshot unchanged.
   - Exits annotation mode.

Canvas behavior:

- Canvas should preserve screenshot aspect ratio.
- Canvas should fit inside popup width.
- For high-DPI displays, use canvas scaling:
  - CSS size controls display size.
  - Internal canvas resolution uses real image dimensions or scaled ratio.
- Coordinates must map correctly between displayed canvas size and actual canvas bitmap.
- Avoid blurry output where reasonably possible.
- Keep annotation state small.

Annotation architecture:

- Store original screenshot as `originalScreenshotDataUrl`.
- Store current edited screenshot as `screenshotDataUrl`.
- Store annotations as structured vector actions while editing.

Suggested annotation types:

```ts
export type AnnotationTool = "pen" | "arrow" | "rectangle" | "text";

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

export type Annotation =
  | PenAnnotation
  | RectangleAnnotation
  | ArrowAnnotation
  | TextAnnotation;
```

Rendering strategy:

- Load screenshot image onto canvas.
- Render base screenshot first.
- Render annotations on top.
- Re-render entire canvas whenever annotations change.
- Do not store multiple full-size canvas images for every undo step.
- Undo should remove the last item from `annotations`.

Performance requirements for annotation:

- Do not use heavy canvas libraries unless absolutely necessary.
- Prefer native Canvas 2D API.
- Do not install Fabric.js/Konva unless implementation becomes too complex.
- Avoid storing large history snapshots.
- Keep only:
  - original screenshot data URL
  - current screenshot data URL
  - current vector annotation list while editing
- Throttle or batch pen drawing if needed.
- Use `requestAnimationFrame` when redrawing during active drawing.

---

# 4. Bug Details Form

Fields:

## 4.1 Bug Title

- Required
- Text input
- Placeholder: `Example: Login button does not respond after invalid password`

## 4.2 Severity

- Required
- Select options:
  - Blocker
  - Critical
  - Major
  - Minor
  - Trivial

## 4.3 Priority

- Required
- Select options:
  - P0
  - P1
  - P2
  - P3

## 4.4 Environment

- Required
- Select options:
  - Production
  - Staging
  - Development
  - Local
  - UAT

## 4.5 Module / Feature

- Optional
- Text input
- Placeholder examples:
  - Authentication
  - Billing
  - Dashboard
  - User Management
  - Reports

## 4.6 Steps to Reproduce

- Required
- Multiline textarea
- Support one step per line
- Placeholder:

```txt
Open login page
Enter invalid password
Click Login
```

## 4.7 Expected Result

- Required
- Multiline textarea

## 4.8 Actual Result

- Required
- Multiline textarea

## 4.9 Additional Notes

- Optional
- Multiline textarea

---

# 5. Action Buttons

Primary:

- `Copy Markdown`

Secondary:

- `Download Markdown`
- `Save Draft`
- `Clear Draft`
- `Reset`
- `Capture Screenshot`
- `Annotate`
- `Download PNG`

Button behavior:

- Disable `Download PNG` when no screenshot exists.
- Disable `Annotate` when no screenshot exists.
- Show loading state while capturing screenshot.
- Show loading state while saving annotation.
- Show user-friendly error if any operation fails.

---

# 6. Manifest V3 Requirements

Create a valid `manifest.json`.

Use minimum permissions.

Base permissions:

```json
{
  "permissions": [
    "activeTab",
    "tabs",
    "storage"
  ]
}
```

If viewport collection uses injected script, add:

```json
{
  "permissions": [
    "activeTab",
    "tabs",
    "storage",
    "scripting"
  ]
}
```

Do not add `<all_urls>`.

Do not add host permissions unless absolutely necessary.

Use:

```json
"background": {
  "service_worker": "service-worker.js",
  "type": "module"
}
```

Use:

```json
"action": {
  "default_popup": "popup.html",
  "default_title": "BugSnap QA"
}
```

Include icons:

- 16x16
- 32x32
- 48x48
- 128x128

If real icon assets are not available, generate simple placeholder SVG/PNG icons inside the project.

---

# 7. Project Structure

Use this structure:

```txt
bugsnap-qa/
  public/
    icons/
      icon-16.png
      icon-32.png
      icon-48.png
      icon-128.png
  src/
    background/
      service-worker.ts
    popup/
      Popup.tsx
      main.tsx
      popup.html
      popup.css
      components/
        Header.tsx
        PageContextCard.tsx
        ScreenshotCard.tsx
        AnnotationEditor.tsx
        BugReportForm.tsx
        FieldError.tsx
        StatusBadge.tsx
    shared/
      annotation.ts
      canvas.ts
      chromeApi.ts
      markdown.ts
      storage.ts
      types.ts
      validators.ts
      file.ts
      date.ts
      id.ts
  manifest.json
  package.json
  tsconfig.json
  vite.config.ts
  README.md
```

---

# 8. File Responsibilities

## 8.1 `service-worker.ts`

Handles extension-level Chrome API calls.

Responsibilities:

- Receive message from popup:
  - `GET_ACTIVE_TAB_CONTEXT`
  - `CAPTURE_VISIBLE_TAB`
- Query active tab.
- Capture visible tab screenshot.
- Return structured response.
- Never store long-lived app state in global variables.
- Use async/await.
- Handle errors safely.
- Return typed responses only.

## 8.2 `chromeApi.ts`

Provide typed wrapper functions:

- `getActiveTabContext()`
- `captureVisibleTab()`
- `getExtensionVersion()`

All Chrome API access should be isolated here where possible.

## 8.3 `storage.ts`

Use `chrome.storage.local`.

Store draft:

```ts
type BugDraft = {
  form: BugReportForm;
  context: PageContext | null;
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  updatedAt: string;
};
```

Functions:

- `saveDraft(draft)`
- `loadDraft()`
- `clearDraft()`

Do not use `localStorage`.

## 8.4 `markdown.ts`

Generate clean Markdown bug report.

The exported Markdown must include:

```md
# Bug Report: [Bug Title]

## Summary

- Severity:
- Priority:
- Environment:
- Module / Feature:
- Reported At:

## Page Context

- Page Title:
- URL:
- Viewport:
- Device Pixel Ratio:
- Browser:
- Extension Version:

## Steps to Reproduce

1. ...

## Expected Result

...

## Actual Result

...

## Additional Notes

...

## Screenshot

Screenshot captured: Yes/No
Screenshot annotated: Yes/No
Screenshot file: bugsnap-screenshot-[timestamp].png
```

Convert textarea steps into numbered Markdown steps.

Example input:

```txt
Open login page
Enter invalid password
Click Login
```

Output:

```md
1. Open login page
2. Enter invalid password
3. Click Login
```

## 8.5 `validators.ts`

Validate required fields:

- Bug title required
- Severity required
- Priority required
- Environment required
- Steps required
- Expected result required
- Actual result required

Return typed validation errors.

## 8.6 `file.ts`

Handle:

- Download Markdown as file.
- Download PNG screenshot from data URL.
- Safe filename generation.

Filename format:

```txt
bug-report-[slug-title]-[YYYYMMDD-HHmmss].md
bug-screenshot-[slug-title]-[YYYYMMDD-HHmmss].png
```

Sanitize filenames.

## 8.7 `annotation.ts`

Pure annotation logic.

Responsibilities:

- Create annotation IDs.
- Normalize points.
- Convert screen coordinates to canvas coordinates.
- Create annotation objects.
- Update pen annotation points.
- Undo annotation.
- Clear annotations.

## 8.8 `canvas.ts`

Canvas rendering helpers.

Responsibilities:

- Load image from data URL.
- Draw base screenshot.
- Draw pen annotation.
- Draw rectangle annotation.
- Draw arrow annotation.
- Draw text annotation.
- Render all annotations.
- Export canvas to PNG data URL.
- Calculate canvas scaling and coordinate mapping.

---

# 9. Strong TypeScript Types

Create strong TypeScript types.

```ts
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

export type BugDraft = {
  form: BugReportForm;
  context: PageContext | null;
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  updatedAt: string;
};

export type ValidationErrors = Partial<Record<keyof BugReportForm, string>>;

export type RuntimeMessage =
  | { type: "GET_ACTIVE_TAB_CONTEXT" }
  | { type: "CAPTURE_VISIBLE_TAB" };

export type RuntimeResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type AnnotationTool = "pen" | "arrow" | "rectangle" | "text";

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

export type Annotation =
  | PenAnnotation
  | RectangleAnnotation
  | ArrowAnnotation
  | TextAnnotation;
```

---

# 10. Screenshot Capture Logic

Do not use page DOM screenshot libraries.

Use Chrome API:

- `chrome.tabs.captureVisibleTab`

Flow:

1. User clicks `Capture Screenshot`.
2. Popup sends message to service worker.
3. Service worker calls `chrome.tabs.captureVisibleTab`.
4. Return PNG data URL.
5. Popup displays preview.
6. Store screenshot in draft only if size is reasonable.
7. Set both:
   - `originalScreenshotDataUrl`
   - `screenshotDataUrl`

Performance rule:

- Do not auto-capture screenshot repeatedly.
- Capture only:
  - On first popup open, if no screenshot exists
  - Or when user clicks `Capture Screenshot`
- Avoid calling screenshot capture more than necessary.

Handle errors:

- Restricted Chrome page.
- No active tab.
- Permission failure.
- Capture API failure.

Show user-friendly messages.

---

# 11. Page Context Collection

Use active tab data from Chrome APIs where possible:

- URL
- Title

Use popup page browser APIs for:

- `navigator.userAgent`

For accurate viewport size and device pixel ratio of the target page, use `chrome.scripting.executeScript` if needed.

If using `chrome.scripting`, add the `scripting` permission.

Preferred approach:

- Start with current active tab title/url from `chrome.tabs.query`.
- For viewport and DPR, inject a small static function with `chrome.scripting.executeScript`.

Injected function must be static, bundled, and safe:

```ts
function collectViewportInfo() {
  return {
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio
  };
}
```

No dynamic string execution.

No `eval`.

No `new Function`.

If injection fails, fallback to popup window dimensions and mark context as fallback internally.

---

# 12. Draft Saving

Implement autosave.

Rules:

- Debounce autosave by 500ms.
- Save form, context, screenshot, original screenshot, and updatedAt.
- Show `Draft saved` after successful save.
- Show `Unsaved changes` while waiting.
- Load existing draft when popup opens.
- Clear Draft removes saved draft and resets status.
- Reset clears form but does not clear saved draft unless user clicks Clear Draft.

Avoid excessive writes to `chrome.storage.local`.

Do not save on every keystroke without debounce.

---

# 13. Clipboard

Use browser clipboard API from popup:

```ts
await navigator.clipboard.writeText(markdown);
```

If clipboard write fails:

- Use fallback or show clear error.
- Do not silently fail.

After successful copy, show:

```txt
Markdown copied
```

---

# 14. Validation and UX Rules

Before copying or downloading Markdown:

- Validate required fields.
- If errors exist:
  - Display inline field errors.
  - Focus first invalid field.
  - Do not generate export.

Field errors must be specific:

- `Bug title is required`
- `Severity is required`
- `Priority is required`
- `Environment is required`
- `Steps to reproduce are required`
- `Expected result is required`
- `Actual result is required`

Buttons:

- Disable Copy Markdown while validation is running.
- Disable Download Screenshot if no screenshot exists.
- Disable Annotate if no screenshot exists.
- Show loading state while capturing screenshot.
- Show loading state while saving annotation.

---

# 15. Markdown Export Requirements

Generated report must be clean, readable, and useful for Jira/GitLab/GitHub issue descriptions.

Example final Markdown:

```md
# Bug Report: Login button does not respond after invalid password

## Summary

- Severity: Major
- Priority: P1
- Environment: Staging
- Module / Feature: Authentication
- Reported At: 2026-05-14 15:30:22

## Page Context

- Page Title: Login | Example App
- URL: https://example.com/login
- Viewport: 1366x768
- Device Pixel Ratio: 1
- Browser: Mozilla/5.0 ...
- Extension Version: 1.0.0

## Steps to Reproduce

1. Open the login page.
2. Enter a valid email.
3. Enter an invalid password.
4. Click the Login button.

## Expected Result

The system should show a validation message and keep the user on the login page.

## Actual Result

The Login button becomes unresponsive and no validation message appears.

## Additional Notes

Issue occurs only after the second failed login attempt.

## Screenshot

Screenshot captured: Yes
Screenshot annotated: Yes
Screenshot file: bug-screenshot-login-button-does-not-respond-after-invalid-password-20260514-153022.png
```

---

# 16. Optimization Requirements

Implement these optimizations:

- Keep bundle small.
- Avoid heavy UI libraries.
- Avoid large dependencies.
- Use native Canvas 2D API for annotation.
- Avoid large screenshot history.
- Use React state carefully.
- Debounce autosave.
- Avoid unnecessary re-renders.
- Memoize generated Markdown only when needed.
- Do not keep multiple large screenshot copies in memory.
- Store one original screenshot data URL and one current screenshot data URL.
- Store annotation actions as vector objects while editing.
- Revoke object URLs after download if used.
- Use safe error handling.
- Avoid repeated calls to Chrome APIs.
- Avoid broad permissions.
- Avoid content scripts running on every page.
- Inject script only on user action or popup open.
- Never poll.
- Use `requestAnimationFrame` for active canvas redraws where useful.

---

# 17. Security Requirements

Must not:

- Use `eval`.
- Use `new Function`.
- Load remote scripts.
- Load remote CSS.
- Send data to external servers.
- Add analytics.
- Add tracking.
- Request `<all_urls>`.
- Request unnecessary permissions.
- Read page DOM except viewport metadata.
- Collect cookies.
- Collect website localStorage/sessionStorage.
- Collect passwords or form data.
- Collect full page HTML.

Must:

- Keep all data local.
- Use minimal permissions.
- Sanitize exported filenames.
- Escape Markdown-sensitive values where appropriate.
- Handle restricted pages safely.
- Make privacy clear in README.

---

# 18. Error Handling

Create user-friendly error states for:

- Screenshot capture failed.
- Active tab not available.
- Cannot access Chrome internal page.
- Clipboard write failed.
- Download failed.
- Draft save failed.
- Draft load failed.
- Annotation image load failed.
- Canvas export failed.
- Annotation save failed.

Do not expose raw stack traces in UI.

Log developer-friendly errors using `console.error` only in development.

---

# 19. README Requirements

Create a complete `README.md` with:

- Project name.
- What the extension does.
- Features.
- Screenshot annotation feature.
- Privacy statement.
- Required permissions and why they are needed.
- Development setup.
- Build command.
- How to load unpacked extension in Chrome.
- How to test manually.
- Known limitations.
- Future improvements.

Permissions explanation:

```md
## Permissions

- activeTab: Allows the extension to capture the currently active tab only after the user clicks the extension.
- tabs: Allows the extension to read the active tab title and URL.
- storage: Saves local draft reports on the user's device.
- scripting: Used only to collect viewport size and device pixel ratio from the active tab.
```

Privacy statement:

```md
BugSnap QA does not send data to any external server. Bug reports, screenshots, annotations, and drafts are stored locally in the browser.
```

---

# 20. Manual Testing Checklist

Add this checklist to README:

```md
## Manual Test Checklist

- [ ] Extension loads without manifest errors.
- [ ] Popup opens from Chrome toolbar.
- [ ] Current page URL is detected.
- [ ] Current page title is detected.
- [ ] Screenshot capture works on normal websites.
- [ ] Screenshot capture failure is handled on restricted pages.
- [ ] Screenshot preview is shown.
- [ ] Annotate button is disabled when no screenshot exists.
- [ ] Annotation editor opens after screenshot capture.
- [ ] Pen tool works.
- [ ] Rectangle tool works.
- [ ] Arrow tool works.
- [ ] Text tool works.
- [ ] Color selection works.
- [ ] Stroke size selection works.
- [ ] Undo annotation works.
- [ ] Clear annotations works.
- [ ] Cancel annotation leaves screenshot unchanged.
- [ ] Save annotation updates screenshot preview.
- [ ] Download PNG exports annotated screenshot.
- [ ] Required field validation works.
- [ ] First invalid field receives focus.
- [ ] Markdown copy works.
- [ ] Markdown download works.
- [ ] Screenshot download works.
- [ ] Draft autosaves after editing.
- [ ] Draft reloads after popup closes and opens again.
- [ ] Clear draft works.
- [ ] Reset form works.
- [ ] No external network requests are made.
- [ ] No console errors during normal use.
```

---

# 21. Build Scripts

`package.json` must include:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "lint": "eslint ."
  }
}
```

If ESLint setup is too much for first implementation, include TypeScript strict mode at minimum.

Use:

```json
{
  "compilerOptions": {
    "strict": true
  }
}
```

in `tsconfig.json`.

---

# 22. Acceptance Criteria

The task is complete only when:

1. The extension builds successfully.
2. `manifest.json` is valid Manifest V3.
3. Chrome can load the built extension as unpacked.
4. Popup UI works.
5. Active tab context is collected.
6. Screenshot capture works.
7. Screenshot preview works.
8. Screenshot annotation works.
9. Pen annotation works.
10. Rectangle annotation works.
11. Arrow annotation works.
12. Text annotation works.
13. Undo annotation works.
14. Clear annotations works.
15. Saved annotated screenshot replaces screenshot preview.
16. Annotated screenshot downloads correctly as PNG.
17. Bug report validation works.
18. Markdown copy works.
19. Markdown download works.
20. Screenshot download works.
21. Draft autosave works with `chrome.storage.local`.
22. No broad permissions are used.
23. No external API calls are made.
24. No remote scripts are loaded.
25. README is complete.
26. Code is clean, typed, and modular.

---

# 23. Implementation Order

Build in this order:

1. Create Vite + React + TypeScript project.
2. Configure Manifest V3 build output.
3. Create manifest.
4. Create service worker.
5. Create typed Chrome API wrapper.
6. Create popup UI shell.
7. Implement page context collection.
8. Implement screenshot capture.
9. Implement screenshot preview.
10. Implement annotation editor shell.
11. Implement canvas image loading.
12. Implement pen annotation.
13. Implement rectangle annotation.
14. Implement arrow annotation.
15. Implement text annotation.
16. Implement color and stroke controls.
17. Implement undo and clear annotations.
18. Implement save annotated screenshot.
19. Implement form state.
20. Implement validation.
21. Implement Markdown generation.
22. Implement clipboard copy.
23. Implement file downloads.
24. Implement draft autosave.
25. Add error states and loading states.
26. Polish UI.
27. Add README.
28. Run build.
29. Fix TypeScript errors.
30. Verify extension manually.

---

# 24. Important Coding Rules

- Do not create unnecessary abstractions.
- Do not over-engineer.
- Keep files small and focused.
- Prefer pure functions for Markdown, validation, filename generation, date formatting, and canvas rendering.
- Use TypeScript types everywhere.
- Avoid `any`.
- Use discriminated unions for message passing.
- Use async/await.
- Always handle `chrome.runtime.lastError` where callback APIs are used.
- Prefer Promise-based Chrome APIs where available.
- Keep UI responsive.
- Use accessible labels.
- Ensure keyboard navigation works.
- Do not silently swallow errors.
- Keep annotation implementation lightweight.
- Use native Canvas 2D API unless there is a strong reason not to.
- Keep screenshot and annotation data local.

---

# 25. Chrome Message Types

Use typed messages:

```ts
export type RuntimeMessage =
  | { type: "GET_ACTIVE_TAB_CONTEXT" }
  | { type: "CAPTURE_VISIBLE_TAB" };

export type RuntimeResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
```

Service worker must respond with this shape only.

---

# 26. Annotation Rendering Details

Implement these helper functions:

```ts
export function loadImage(dataUrl: string): Promise<HTMLImageElement>;

export function drawBaseImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number
): void;

export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  annotation: Annotation
): void;

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): void;

export function drawRectangle(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: AnnotationColor,
  strokeSize: StrokeSize
): void;

export function drawPen(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: AnnotationColor,
  strokeSize: StrokeSize
): void;

export function drawText(
  ctx: CanvasRenderingContext2D,
  position: Point,
  text: string,
  color: AnnotationColor,
  fontSize: number
): void;

export function exportCanvasAsPng(canvas: HTMLCanvasElement): string;
```

Arrow head logic:

- Draw main line from start to end.
- Calculate angle using `Math.atan2`.
- Draw two arrow head lines.
- Arrow head size should scale with stroke size.

Text logic:

- Use readable font.
- Add optional shadow or background rectangle if needed for visibility.
- Keep it simple.

Coordinate mapping:

```ts
function getCanvasPoint(
  event: PointerEvent,
  canvas: HTMLCanvasElement
): Point {
  const rect = canvas.getBoundingClientRect();

  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height
  };
}
```

---

# 27. Popup State Model

Suggested top-level popup state:

```ts
type SaveStatus =
  | "ready"
  | "unsaved"
  | "saving"
  | "saved"
  | "error"
  | "copied";

type PopupState = {
  form: BugReportForm;
  context: PageContext | null;
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  errors: ValidationErrors;
  saveStatus: SaveStatus;
  isCapturing: boolean;
  isAnnotating: boolean;
  operationError: string | null;
};
```

---

# 28. Final Output Required From Codex

After implementation, provide:

1. Summary of what was built.
2. Exact commands to install dependencies.
3. Exact command to build.
4. Exact path of built extension folder.
5. Manual steps to load in Chrome.
6. Any limitations.

Do not skip files.  
Do not leave TODOs.  
Do not use placeholder logic except generated icons.  
Build the working extension end-to-end.
