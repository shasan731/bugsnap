# BugSnap QA

BugSnap QA is a lightweight Chrome Extension for software testers who need fast, structured bug reports. It captures the current tab context, captures a visible-tab screenshot, supports screenshot annotation, and exports a clean Markdown report for Jira, GitLab, GitHub, or any issue tracker that accepts Markdown.

## Features

- Manifest V3 Chrome extension.
- Popup bug report form with severity, priority, environment, module, reproduction steps, expected result, actual result, and notes.
- Three-step popup workflow with Report, Screenshot, and Export tabs.
- Validation summary, stronger inline errors, character counters, module quick picks, and browser detail autofill for notes.
- Automatic active tab context collection: title, URL, viewport, device pixel ratio, user agent, timestamp, and extension version.
- Visible tab screenshot capture through `chrome.tabs.captureVisibleTab`.
- Area capture workflow that captures the visible tab and opens a crop editor so only the selected section is saved.
- Screenshot preview, removal, PNG download, and local draft persistence.
- Large screenshot editor with crop, select/move, pan, pen, arrow, rectangle, typed text labels, eraser, colors, stroke sizes, text sizing, zoom, undo, redo, clear, and save.
- Markdown and CSV previews.
- Markdown copy, CSV copy, screenshot copy, and Markdown/CSV/PNG downloads.
- Debounced autosave to `chrome.storage.local`.
- Inline validation and focus management for required fields.
- No backend, analytics, tracking, cloud sync, external APIs, CDN scripts, or remote executable code.

## Screenshot Annotation

After capturing a screenshot, select **Annotate** to open a larger canvas editor in a browser tab. The editor supports selection, moving annotations, individual erase, pan, drawing, arrows, rectangles, typed labels, crop selection, text sizing, undo/redo, keyboard shortcuts, and zoom. Saving converts the canvas to a PNG data URL and replaces the current screenshot preview, draft screenshot, and PNG export source.

Editor shortcuts:

```txt
V select
C crop
H pan
P pen
A arrow
R rectangle
T text
E erase
Ctrl+Z undo
Ctrl+Y redo
F fit to screen
0 actual size
```

## Privacy

BugSnap QA does not send data to any external server. Bug reports, screenshots, annotations, and drafts are stored locally in the browser.

The extension does not collect cookies, passwords, form values, page HTML, website storage, analytics data, or tracking data.

## Permissions

- activeTab: Allows the extension to capture the currently active tab only after the user clicks the extension.
- tabs: Allows the extension to read the active tab title and URL.
- storage: Saves local draft reports on the user's device.
- scripting: Used only to collect viewport size and device pixel ratio from the active tab.

The extension does not request `<all_urls>` or host permissions.

## Development Setup

Install dependencies:

```bash
npm install
```

Run Vite during development:

```bash
npm run dev
```

## Build

Create a production build:

```bash
npm run build
```

The built unpacked extension is emitted to:

```txt
dist/
```

## Load Unpacked Extension In Chrome

1. Build the extension with `npm run build`.
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the `bugsnap-qa/dist` folder.
6. Pin **BugSnap QA** from the Chrome toolbar.
7. Open a normal webpage and click the extension icon.

## Manual Test Checklist

- [ ] Extension loads without manifest errors.
- [ ] Popup opens from Chrome toolbar.
- [ ] Current page URL is detected.
- [ ] Current page title is detected.
- [ ] Screenshot capture works on normal websites.
- [ ] Capture Area opens the crop editor.
- [ ] Saving a crop replaces the screenshot with the selected section.
- [ ] Screenshot capture failure is handled on restricted pages.
- [ ] Screenshot preview is shown.
- [ ] Annotate button is disabled when no screenshot exists.
- [ ] Large annotation editor opens after screenshot capture.
- [ ] Report, Screenshot, and Export tabs work.
- [ ] Workflow progress indicators update.
- [ ] New Bug Report starts a clean draft.
- [ ] Pen tool works.
- [ ] Rectangle tool works.
- [ ] Arrow tool works.
- [ ] Text tool allows typed labels on the screenshot.
- [ ] Select tool moves annotations.
- [ ] Eraser removes individual annotations.
- [ ] Pan tool moves the workspace while zoomed.
- [ ] Zoom control makes the screenshot larger.
- [ ] Fit and actual-size zoom controls work.
- [ ] Color selection works.
- [ ] Stroke size selection works.
- [ ] Undo annotation works.
- [ ] Redo annotation works.
- [ ] Clear annotations works.
- [ ] Text size control applies to new labels.
- [ ] Selected text labels can be resized.
- [ ] Cancel annotation leaves screenshot unchanged.
- [ ] Save annotation updates screenshot preview.
- [ ] Download PNG exports annotated screenshot.
- [ ] Required field validation works.
- [ ] Validation summary appears for missing required fields.
- [ ] First invalid field receives focus.
- [ ] Module quick-pick chips work.
- [ ] Browser details can be added to notes.
- [ ] Markdown preview is shown.
- [ ] CSV preview is shown.
- [ ] Markdown copy works.
- [ ] CSV copy works.
- [ ] Screenshot copy works.
- [ ] Markdown download works.
- [ ] CSV download works.
- [ ] Screenshot download works.
- [ ] Draft autosaves after editing.
- [ ] Draft reloads after popup closes and opens again.
- [ ] Clear draft works.
- [ ] Reset form works.
- [ ] No external network requests are made.
- [ ] No console errors during normal use.

## Known Limitations

- Chrome blocks screenshot capture and script injection on restricted pages such as `chrome://` pages and some browser-owned surfaces.
- The extension captures the visible viewport only, not the full page.
- Previously saved annotations are flattened into the PNG screenshot.
- Large screenshots may exceed local storage limits in some browsers; the form data remains local and exportable.

## Future Improvements

- Optional persisted vector annotations for reopening and editing previous annotation actions.
- Full-page screenshot stitching.
- Configurable Markdown templates.
- Optional issue tracker field presets stored locally.
