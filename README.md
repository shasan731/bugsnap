# BugSnap QA

**A Chrome extension for testers who need fast, structured bug reports — screenshot, annotate, fill in a few fields, and export to Markdown, CSV, JSON, YAML, Jira, HTML, or push directly to GitHub / GitLab / Jira.**

Everything happens locally in your browser. No backend, no analytics, no telemetry. Drafts and screenshots are stored in your browser's local storage and IndexedDB.

---

## Table of contents

1. [Install](#install)
2. [First time you open it](#first-time-you-open-it)
3. [The workflow at a glance](#the-workflow-at-a-glance)
4. [Capturing screenshots](#capturing-screenshots)
5. [Filling in the bug report](#filling-in-the-bug-report)
6. [The annotation editor](#the-annotation-editor)
7. [Exporting](#exporting)
8. [Issue-tracker integration (GitHub / GitLab / Jira)](#issue-tracker-integration)
9. [Drafts](#drafts)
10. [Settings](#settings)
11. [Element picker](#element-picker)
12. [Keyboard shortcuts](#keyboard-shortcuts)
13. [Privacy & data](#privacy--data)
14. [Troubleshooting](#troubleshooting)
15. [Build from source](#build-from-source)
16. [License](#license)

---

## Install

BugSnap QA isn't on the Chrome Web Store yet, so you install it as an **unpacked extension** from a local build. Takes about a minute.

### Prerequisites

- Chrome 91 or newer (Chrome 127+ recommended — the keyboard shortcut needs `chrome.action.openPopup`, which arrived in 127).
- [Node.js 18+](https://nodejs.org/) and npm. Only needed for the one-time build; you don't need Node to use the extension after that.

### Step 1 — Clone

```bash
git clone https://github.com/shasan731/bugsnap.git
cd bugsnap/bugsnap-qa
```

### Step 2 — Build

```bash
npm install
npm run build
```

The build emits the unpacked extension into `bugsnap-qa/dist/`.

### Step 3 — Load into Chrome

1. Open `chrome://extensions/`.
2. Toggle **Developer mode** on (top-right).
3. Click **Load unpacked**.
4. Select the **`bugsnap-qa/dist`** folder you just built.
5. The toolbar now shows a BugSnap icon. Click the puzzle-piece icon next to the address bar and **pin** BugSnap so it stays visible.

### Step 4 — (Optional) Set the keyboard shortcut

By default `Ctrl+Shift+B` (`Cmd+Shift+B` on Mac) opens BugSnap. You can change it at `chrome://extensions/shortcuts`.

### Updating

When you pull a new version of the repo, rebuild and click the refresh icon on the BugSnap card in `chrome://extensions/`.

```bash
git pull
cd bugsnap-qa
npm install        # only if package.json changed
npm run build
```

---

## First time you open it

Open any normal web page (not `chrome://` or the Chrome Web Store — Chrome blocks all extensions there), then click the BugSnap icon (or press `Ctrl+Shift+B`).

You'll see a 460 × 700 popup with five tabs along the top:

| Tab | What it's for |
|---|---|
| **Report** | The bug-details form (title, severity, steps, expected vs actual, …) |
| **Screenshot** | Page context + your captured screenshots |
| **Export** | Preview and copy / download / send the report |
| **Drafts** | Saved drafts, load / duplicate / delete |
| **Settings** | Theme, defaults, required-fields, templates, tracker integrations |

A "Step 1 of 3 — Report" indicator sits below the tabs for the first three. You can ignore it and jump anywhere with `1`/`2`/`3` or `Tab` + arrow keys.

A line below the toolbar reads **"Autosaved locally — never leaves this browser."** That's true: every keystroke triggers a 500 ms debounced save to `chrome.storage.local`; screenshots go to IndexedDB. Nothing is uploaded anywhere unless you explicitly click a "Send to tracker" button you configured.

---

## The workflow at a glance

```
Capture screenshot ─┐
                    ├─► Annotate ─► Fill in form ─► Export
Open the page ──────┘                                │
                                                     ├─► Copy to clipboard
                                                     ├─► Download (MD / CSV / JSON / YAML / Jira / HTML / PNG)
                                                     └─► Push directly to GitHub / GitLab / Jira
```

You can do the steps in any order. The form autosaves as you type, so close the popup mid-flow and pick up where you left off.

---

## Capturing screenshots

In the popup's quick-capture bar (always visible at the top):

| Button | What it does |
|---|---|
| **Capture** | Captures the **visible viewport** of the active tab. Fast. |
| **Full Page** | Scrolls the active tab from top to bottom and stitches the captures into one tall PNG. CSS animations are paused while it captures. Takes a few seconds. Disabled with a tooltip if your browser doesn't support `OffscreenCanvas`. |
| **Area** | Captures the visible viewport, then opens the editor in **Crop mode** so you can select the section you want to keep. |
| **Annotate** | Opens the editor in **Annotate mode** for the most recently captured screenshot. Disabled if you have no screenshot yet. |

A few notes:

- **Restricted pages.** Chrome blocks screenshots on `chrome://`, `chrome-extension://`, the Web Store, view-source, and some extension surfaces. BugSnap will tell you when this happens.
- **Rate limit.** Chrome allows ~2 visible-tab captures per second. If you hammer the button, you'll see a "Wait a moment" message — the extension auto-retries up to twice.
- **Multiple screenshots.** Open the **Screenshot** tab and click **+ Add to Gallery** to capture more than one screenshot for the same report (before/after, console, network panel, etc.). Each gallery item can be relabeled, re-annotated, or removed independently. The "main" screenshot in the report stays whichever one was captured most recently from the quick-capture bar.

If a capture replaces an already-annotated screenshot, BugSnap pops a confirmation dialog first ("Replace annotated screenshot?") so you don't accidentally throw work away.

---

## Filling in the bug report

On the **Report** tab:

- **Bug Title** \* — short summary, 120-character limit (counter goes red at the limit).
- **Severity** \* — Blocker / Critical / Major / Minor / Trivial. The dropdown border tints to match.
- **Priority** \* — P0 / P1 / P2 / P3.
- **Environment** \* — Production / Staging / Development / Local / UAT.
- **Steps to Reproduce** \* — one step per line; rendered as a numbered list in Markdown.
- **Expected Result** \*
- **Actual Result** \*
- **Optional Details** (collapsible)
  - **Module / Feature** — free-text, with one-click chips for your team's common modules (configurable in Settings).
  - **Additional Notes** — 1000-character limit. The **Add Browser Details** button appends `Browser: ...`, viewport, DPR, page title, and URL. Click it again to **Remove** the appended block.

Fields marked with `*` are required and validated on blur. The set of required fields is configurable in Settings.

When you try to **Copy** or **Download** with missing fields, you'll see a "Required fields missing" summary at the top with clickable items that focus the offending field.

> ✏️ **Tip.** You can also click **Pick Element** at the bottom of the Report tab to interactively click any element on the active page; BugSnap appends its CSS selector and a snippet of `outerHTML` to your notes. Press `Escape` to cancel the picker.

---

## The annotation editor

Click **Annotate** to open the editor in a new tab. (Opens in **Crop** mode if you came from the **Area** capture button, otherwise **Pen** is the default tool.)

The left sidebar shows the tools, color, stroke, text-size slider, undo/redo, z-order, and a list of all keyboard shortcuts. The right side is the screenshot you're editing.

### Tools

| Tool | Shortcut | What it does |
|---|---|---|
| **Select** | `V` | Click an annotation to select it; drag to move it. Once selected, **Bring to Front** / **Send to Back** buttons appear, and `Delete` removes it. |
| **Crop** | `C` | Drag to draw a crop rectangle. Eight handles let you resize it. **Save Crop** clips the screenshot (and your annotations, translated into the new coordinate space). **Clear Crop** discards the selection. |
| **Pan** | `H` | Drag the canvas around while zoomed in. The cursor switches to a hand. |
| **Pen** | `P` | Smooth freehand strokes with the current color and size. A single click drops a dot. |
| **Arrow** | `A` | Drag to draw a straight arrow with a filled head. |
| **Rectangle** | `R` | Drag to draw a stroked rectangle. |
| **Text** | `T` | Click anywhere; a text box appears at the size set by the slider. Type and press `Enter` (or click away). `Escape` cancels. |
| **Mark / Highlight** | `M` | Translucent fill — like a marker pen. Good for highlighting buttons / regions. |
| **Blur** | `B` | Drag a rectangle to redact / pixelate that area. Samples whatever has already been rendered on the canvas, so it blurs both the underlying screenshot **and** any annotations you've drawn below it. Use this for PII (emails, names, IDs). |
| **Step** | `N` | Drops a numbered circle (1, 2, 3 …) at the click point. Auto-increments. |
| **Eraser** | `E` | Click an annotation to delete it. Uses pixel-accurate hit testing for pen strokes (not the full bounding box). |

### Annotations stay editable

The editor saves your strokes as **vector data** alongside the screenshot. Re-open the editor later and the strokes are still individual shapes — you can move them, recolor them, or erase them. The exported PNG / clipboard image is a flattened version produced on demand.

### Crop translates annotation coordinates

If you draw arrows on top of a region and then crop, the arrows are translated into the new (cropped) coordinate space. Annotations that fall entirely outside the crop are dropped. On re-open they show up in the right places.

### Color, stroke, text size

- **Color** — six swatches. White has a checkerboard background in the sidebar so you can tell it apart from "blank"; on the canvas it gets a dark outline automatically so it stays visible on light pages.
- **Stroke** — Small / Medium / Large (2 / 4 / 6 px).
- **Text size** — slider from 14 to 72 px. The slider value is used for new text boxes and new step markers. When you select an existing text annotation, **Smaller** / **Larger** buttons appear and let you fine-tune it in 2 px steps.

### Undo / redo / clear

Standard `Ctrl+Z` / `Ctrl+Y` (or `Ctrl+Shift+Z`). **Clear Annotations** wipes all strokes; **Clear Crop** removes only the crop selection.

### Saving from the editor

Click **Save Changes** (or **Save Crop** if you have a crop selection) to write back to the draft. The popup's screenshot preview updates and the editor stays open so you can keep working. **Close Editor** closes the tab — if you have unsaved annotations it asks for confirmation.

---

## Exporting

The **Export** tab shows a live preview of the report in the format you select. Six formats are supported:

| Format | When to use |
|---|---|
| **Markdown** | Default. Works in Jira, GitHub, GitLab, Notion, Slack, Linear. |
| **CSV** | Spreadsheet import. Multi-line cells are quoted correctly. Cells starting with `=`, `+`, `-`, `@`, or whitespace are prefixed with `'` to defeat CSV-injection in Excel / Sheets / Numbers. The preview renders as a table by default — click "Show raw CSV" to see the comma-separated text. |
| **JSON** | Programmatic ingestion. |
| **YAML** | Programmatic ingestion, friendlier for humans than JSON. |
| **Jira Wiki** | Jira's legacy wiki markup. Use this if you're pasting into a non-cloud Jira. |
| **HTML** | A self-contained HTML page for archival. |

### Copy / Download / Copy Rich

- **Copy [format]** — writes plaintext to the clipboard.
- **Download [format]** — saves to a file named like `bug-report-<slug>-<timestamp>.<ext>`.
- **Copy Rich** — writes **HTML + plaintext + image** to the clipboard at once. Paste into Jira or Slack and you get a formatted block with the screenshot embedded, not just text.

### Customizable Markdown template

Settings → Markdown Template lets you replace the default template. Placeholders like `{{title}}`, `{{severity}}`, `{{url}}`, `{{steps}}`, `{{viewport}}`, `{{browser}}`, `{{reportedAt}}` are substituted. Click **Reset to Default** to restore the original.

### Image format

Settings → Image Format chooses **PNG** (lossless, default), **JPEG** (~10× smaller, lossy), or **WebP** (smallest, modern). The format you pick is applied when the editor saves; the **Download Screenshot** button uses whatever format is currently stored. JPEG/WebP enable the Quality slider.

---

## Issue-tracker integration

Settings → Issue Tracker Integrations lets you add **GitHub**, **GitLab**, or **Jira** accounts. Tokens are stored locally in `chrome.storage.local` — nothing leaves the browser except the actual submission to the tracker you configured.

| Tracker | Project field | Base URL | Notes |
|---|---|---|---|
| **GitHub** | `owner/repo` | leave blank (uses `api.github.com`) | Token: a [fine-grained personal access token](https://github.com/settings/tokens?type=beta) with `Issues: write` on the repo. |
| **GitLab** | numeric ID **or** `group/project` | `https://gitlab.com` (or your self-hosted URL) | Token: a [personal access token](https://gitlab.com/-/user_settings/personal_access_tokens) with `api` scope. |
| **Jira** | `PROJECT-KEY` | `https://yourdomain.atlassian.net` | Username = email. Token = [Jira API token](https://id.atlassian.com/manage-profile/security/api-tokens). The submission converts Markdown to Atlassian Document Format (headings, lists, bold, code) and links you to `/browse/PROJ-NNN` in the success message. |

Once a tracker is configured, the **Export** tab grows a "Send to GITHUB / GITLAB / JIRA" button. Click it, validation runs on the form, and BugSnap POSTs the report. The new issue's URL appears as a success banner.

> **For self-hosted GitLab / on-prem Jira**, you'll see a Chrome prompt asking permission to access that host (BugSnap declares `optional_host_permissions` for non-default URLs). Approve it once.

---

## Drafts

Every change is autosaved as the "current draft" — the same one that loads when you re-open the popup. The **Drafts** tab shows the last 20 drafts with timestamps.

| Action | Effect |
|---|---|
| **Load** | Switches the popup to that draft. |
| **Duplicate** | Clones it with `(copy)` appended to the title. Useful for "same bug, different page". |
| **Delete** | Permanent. A confirmation modal appears first. |

If another BugSnap popup in a different window modifies the index, this list refreshes automatically (via `chrome.storage.onChanged`).

---

## Settings

The **Settings** tab covers:

- **Theme** — Auto (follows the OS), Light, Dark. Applies to both popup and editor immediately.
- **Default Severity / Priority / Environment / Module** — pre-fill new reports.
- **Image Format** — PNG / JPEG / WebP, plus Quality slider for the lossy formats.
- **Show Checkerboard Background** — toggle the editor's transparency-style checkerboard.
- **Required Fields** — pick which fields block Copy/Download. Defaults to title + severity + priority + environment + steps + expected + actual.
- **Module Presets** — chips that appear under the Module field. Type a value, hit `Enter`, and it's added. Click an existing chip to remove it.
- **Markdown Template** — see [Customizable Markdown template](#customizable-markdown-template) above.
- **Issue Tracker Integrations** — see above.
- **Reset All** — top-right of the panel. Restores every setting to defaults after a confirmation.

---

## Element picker

On the **Report** tab, the **Pick Element** button (below Optional Details) lets you click any element on the active page. The picker shows a translucent overlay with a hint banner; hover any element to highlight it; click to select; press `Escape` to cancel.

The selected element's CSS selector and a 1500-char `outerHTML` snippet are appended to your **Additional Notes**. The picker captures the click so the page's own click handlers don't fire — clicking a link or button selects it without navigating.

---

## Keyboard shortcuts

### Popup

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + Shift + B` | Open BugSnap (configurable at `chrome://extensions/shortcuts`) |
| `Ctrl/Cmd + S` | Save draft |
| `Ctrl/Cmd + Shift + S` | Capture visible tab |
| `Ctrl/Cmd + Enter` | Copy Markdown (when focus is not in a textarea) |
| `1` / `2` / `3` | Jump to Report / Screenshot / Export tab |
| `←` / `→` (focus on a tab) | Previous / next tab (wraps) |
| `Home` / `End` (focus on a tab) | First / last tab |

### Editor

| Shortcut | Action |
|---|---|
| `V` | Select |
| `C` | Crop |
| `H` | Pan |
| `P` | Pen |
| `A` | Arrow |
| `R` | Rectangle |
| `T` | Text |
| `M` | Mark (highlight) |
| `B` | Blur |
| `N` | Step marker |
| `E` | Eraser |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` | Redo |
| `Ctrl/Cmd + ]` | Bring selected annotation to front |
| `Ctrl/Cmd + [` | Send selected annotation to back |
| `Delete` / `Backspace` | Remove selected annotation (only when focus is on the canvas) |
| `F` | Fit screenshot to screen |
| `0` | Actual size (100%) |
| `Enter` (in text input) | Commit text annotation |
| `Escape` (in text input) | Cancel text annotation |

---

## Privacy & data

- **Nothing is uploaded by default.** Every screenshot, draft, setting, and token sits in your browser's local storage (`chrome.storage.local`) or IndexedDB (`bugsnap-qa` database).
- **The only outbound network calls** are the tracker submissions you trigger explicitly via "Send to GitHub / GitLab / Jira" buttons. Tokens for those go directly to the tracker's API, never to a BugSnap server (there isn't one).
- **No analytics, no telemetry, no remote scripts**, no CDN dependencies, no fingerprinting.
- **Permissions declared** in [manifest.json](bugsnap-qa/manifest.json):
  - `activeTab` — capture only the tab the user clicked into BugSnap from.
  - `tabs` — read active tab title / URL.
  - `storage` — local draft/settings storage.
  - `scripting` — inject a small viewport-measurement / element-picker / full-page-scroll function.
  - `clipboardWrite` — Copy / Copy Rich.
  - `notifications` — fallback message when the keyboard shortcut can't open the popup (older Chrome).
  - `host_permissions: api.github.com, gitlab.com, *.atlassian.net` — only used if you configure a tracker.
  - `optional_host_permissions: <all hosts>` — requested at runtime, only when you configure a self-hosted GitLab or on-prem Jira.

To completely wipe BugSnap from your browser, uninstall the extension and Chrome will purge its storage.

---

## Troubleshooting

**The Capture button does nothing.**
You're probably on a restricted page (`chrome://`, `chrome-extension://`, Chrome Web Store, view-source, devtools). Open a normal HTTP(S) page first.

**"Screenshot capture failed" / rate limit hint.**
Chrome only allows ~2 captures per second. Wait a beat and try again, or use Full Page which paces itself.

**Full Page is missing or disabled.**
Full-page stitching requires `OffscreenCanvas`. If your browser is too old, the button is disabled with an explanatory tooltip. Update Chrome to 91+ (or Edge 122+).

**Annotations look wrong after I re-open the editor.**
This was a bug in v1.0.0. Make sure you've built from the latest code on `main`. The current version (`1.1.0`) preserves annotations as vectors and renders them once on top of the un-annotated base.

**Tracker submission fails with CORS / network errors.**
The first time you submit, Chrome shows a permission prompt for the host. Approve it. For self-hosted instances, manifest changes are required — bring it up in an issue.

**Ctrl+Shift+B doesn't open the popup.**
- The shortcut needs `chrome.action.openPopup` (Chrome 127+). On older Chrome you'll see a desktop notification asking you to click the icon.
- The shortcut also requires Chrome to be the foreground window. If you pressed it while another app had focus, it silently fails.
- Check `chrome://extensions/shortcuts` to make sure it's still bound — Chrome reserves `Ctrl+Shift+B` for "Show bookmarks bar" on some builds, and may decline our binding.

**My draft list keeps growing with empty drafts.**
Old build. The autosave-id propagation bug (§1.3 in [QA_FINDINGS.md](QA_FINDINGS.md)) is fixed in `1.1.0`. Rebuild from latest `main`.

**Where are my drafts physically stored?**
- Form fields, context, settings: `chrome.storage.local` (see `chrome://extensions/?id=<your-extension-id>` → "Inspect views: background page" → Application tab in DevTools → Storage → Local Storage).
- Screenshots and screenshot gallery: IndexedDB database `bugsnap-qa`, object store `screenshots`.

---

## Build from source

You did this in [Install](#install). Other commands:

```bash
cd bugsnap-qa

npm install            # install deps
npm run dev            # Vite dev server (popup auto-reloads in dev)
npm run build          # production build into ./dist
npm run lint           # ESLint check
```

The build pipeline is plain Vite + TypeScript + React 18, no custom loaders or transformers. `vite.config.ts` emits three entry points: `popup.html`, `editor.html`, and `service-worker.js`. The `manifest.json` is copied to the output as-is by a small Vite plugin.

To re-package the unpacked build as a `.crx` for distribution, use Chrome itself (`chrome://extensions/` → developer mode → **Pack extension** → point at `bugsnap-qa/dist`) or any third-party packer. **Never commit your `.pem` private signing key** — it's in `.gitignore` for a reason; anyone with the key can publish updates that Chrome accepts as legitimately yours.

---

## License

This repository does not currently declare a license. All rights reserved by the author until a license file is added. If you want to fork or redistribute, open an issue.

---

For the engineering audit trail of issues raised and fixed in this release, see [BUGS_AND_IMPROVEMENTS.md](BUGS_AND_IMPROVEMENTS.md) (v1.0.0 audit) and [QA_FINDINGS.md](QA_FINDINGS.md) (regression audit + fixes for v1.1.0).
