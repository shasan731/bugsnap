import { useState } from "react";
import {
  DEFAULT_MARKDOWN_TEMPLATE,
  DEFAULT_SETTINGS,
  environmentOptions,
  priorityOptions,
  severityOptions,
  type BugReportForm,
  type ExtensionSettings,
  type TrackerConfig,
  type TrackerType
} from "../../shared/types";

type SettingsPanelProps = {
  settings: ExtensionSettings;
  onChange: (settings: ExtensionSettings) => void;
};

const requiredFieldOptions: { value: keyof BugReportForm; label: string }[] = [
  { value: "title", label: "Bug Title" },
  { value: "severity", label: "Severity" },
  { value: "priority", label: "Priority" },
  { value: "environment", label: "Environment" },
  { value: "module", label: "Module" },
  { value: "stepsToReproduce", label: "Steps to Reproduce" },
  { value: "expectedResult", label: "Expected Result" },
  { value: "actualResult", label: "Actual Result" },
  { value: "notes", label: "Notes" }
];

const trackerTypeOptions: { value: TrackerType; label: string }[] = [
  { value: "github", label: "GitHub" },
  { value: "gitlab", label: "GitLab" },
  { value: "jira", label: "Jira" }
];

function emptyTracker(): TrackerConfig {
  return { type: "github", baseUrl: "", project: "", token: "", username: "" };
}

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const [presetInput, setPresetInput] = useState("");

  function update<K extends keyof ExtensionSettings>(field: K, value: ExtensionSettings[K]): void {
    onChange({ ...settings, [field]: value });
  }

  function toggleRequiredField(field: keyof BugReportForm): void {
    const next = settings.requiredFields.includes(field)
      ? settings.requiredFields.filter((current) => current !== field)
      : [...settings.requiredFields, field];
    update("requiredFields", next);
  }

  function addModulePreset(): void {
    const value = presetInput.trim();
    if (!value || settings.modulePresets.includes(value)) {
      return;
    }
    update("modulePresets", [...settings.modulePresets, value]);
    setPresetInput("");
  }

  function removeModulePreset(value: string): void {
    update(
      "modulePresets",
      settings.modulePresets.filter((preset) => preset !== value)
    );
  }

  function updateTracker(index: number, partial: Partial<TrackerConfig>): void {
    const next = settings.trackers.map((tracker, currentIndex) =>
      currentIndex === index ? { ...tracker, ...partial } : tracker
    );
    update("trackers", next);
  }

  function removeTracker(index: number): void {
    update(
      "trackers",
      settings.trackers.filter((_tracker, currentIndex) => currentIndex !== index)
    );
  }

  function addTracker(): void {
    update("trackers", [...settings.trackers, emptyTracker()]);
  }

  function resetAll(): void {
    if (
      window.confirm(
        "Reset every setting (theme, templates, defaults, trackers) to factory defaults?"
      )
    ) {
      onChange({ ...DEFAULT_SETTINGS });
    }
  }

  return (
    <section className="panel" aria-labelledby="settings-heading">
      <div className="panel-heading">
        <h2 id="settings-heading">Settings</h2>
        <button type="button" className="button button--subtle" onClick={resetAll}>
          Reset All
        </button>
      </div>

      <label className="field">
        <span>Theme</span>
        <select
          value={settings.theme}
          onChange={(event) =>
            update("theme", event.currentTarget.value as ExtensionSettings["theme"])
          }
        >
          <option value="auto">Auto (system)</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>

      <div className="field-grid">
        <label className="field">
          <span>Default Severity</span>
          <select
            value={settings.defaultSeverity}
            onChange={(event) =>
              update(
                "defaultSeverity",
                event.currentTarget.value as ExtensionSettings["defaultSeverity"]
              )
            }
          >
            <option value="">No default</option>
            {severityOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Default Priority</span>
          <select
            value={settings.defaultPriority}
            onChange={(event) =>
              update(
                "defaultPriority",
                event.currentTarget.value as ExtensionSettings["defaultPriority"]
              )
            }
          >
            <option value="">No default</option>
            {priorityOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="field-grid">
        <label className="field">
          <span>Default Environment</span>
          <select
            value={settings.defaultEnvironment}
            onChange={(event) =>
              update(
                "defaultEnvironment",
                event.currentTarget.value as ExtensionSettings["defaultEnvironment"]
              )
            }
          >
            <option value="">No default</option>
            {environmentOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Default Module</span>
          <input
            type="text"
            value={settings.defaultModule}
            onChange={(event) => update("defaultModule", event.currentTarget.value)}
          />
        </label>
      </div>

      <div className="field-grid">
        <label className="field">
          <span>Image Format</span>
          <select
            value={settings.imageFormat}
            onChange={(event) =>
              update(
                "imageFormat",
                event.currentTarget.value as ExtensionSettings["imageFormat"]
              )
            }
          >
            <option value="png">PNG (lossless)</option>
            <option value="jpeg">JPEG (smaller)</option>
            <option value="webp">WebP (smallest)</option>
          </select>
        </label>

        <label className="field">
          <span>Image Quality {Math.round(settings.imageQuality * 100)}%</span>
          <input
            type="range"
            min="0.5"
            max="1"
            step="0.05"
            value={settings.imageQuality}
            disabled={settings.imageFormat === "png"}
            onChange={(event) => update("imageQuality", Number(event.currentTarget.value))}
          />
        </label>
      </div>

      <label className="field">
        <span>Show Checkerboard Background</span>
        <input
          type="checkbox"
          checked={settings.showCheckerboard}
          onChange={(event) => update("showCheckerboard", event.currentTarget.checked)}
        />
      </label>

      <fieldset className="settings-group">
        <legend>Required Fields</legend>
        <div className="settings-pills">
          {requiredFieldOptions.map((option) => (
            <label key={option.value} className="settings-pill">
              <input
                type="checkbox"
                checked={settings.requiredFields.includes(option.value)}
                onChange={() => toggleRequiredField(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="settings-group">
        <legend>Module Presets</legend>
        <div className="settings-pills">
          {settings.modulePresets.map((preset) => (
            <button
              key={preset}
              type="button"
              className="chip-button"
              onClick={() => removeModulePreset(preset)}
              title="Remove preset"
            >
              {preset} ×
            </button>
          ))}
        </div>
        <div className="button-row">
          <input
            type="text"
            value={presetInput}
            placeholder="Add new module preset"
            onChange={(event) => setPresetInput(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addModulePreset();
              }
            }}
          />
          <button type="button" className="button" onClick={addModulePreset}>
            Add
          </button>
        </div>
      </fieldset>

      <fieldset className="settings-group">
        <legend>Markdown Template</legend>
        <p className="muted">
          Use placeholders like {"{{title}}"}, {"{{severity}}"}, {"{{url}}"}, {"{{steps}}"}.
        </p>
        <textarea
          rows={10}
          value={settings.markdownTemplate}
          onChange={(event) => update("markdownTemplate", event.currentTarget.value)}
        />
        <div className="button-row">
          <button
            type="button"
            className="button"
            onClick={() => update("markdownTemplate", DEFAULT_MARKDOWN_TEMPLATE)}
          >
            Reset to Default
          </button>
        </div>
      </fieldset>

      <fieldset className="settings-group">
        <legend>Issue Tracker Integrations</legend>
        <p className="muted">Tokens are stored locally in chrome.storage — never sent anywhere except the tracker you configure.</p>
        {settings.trackers.map((tracker, index) => (
          <div key={index} className="tracker-card">
            <div className="field-grid">
              <label className="field">
                <span>Type</span>
                <select
                  value={tracker.type}
                  onChange={(event) =>
                    updateTracker(index, { type: event.currentTarget.value as TrackerType })
                  }
                >
                  {trackerTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Project / Repo Key</span>
                <input
                  type="text"
                  value={tracker.project}
                  placeholder={tracker.type === "github" ? "owner/repo" : "PROJECT-KEY"}
                  onChange={(event) => updateTracker(index, { project: event.currentTarget.value })}
                />
              </label>
            </div>
            <label className="field">
              <span>Base URL</span>
              <input
                type="text"
                value={tracker.baseUrl}
                placeholder={
                  tracker.type === "github"
                    ? "https://api.github.com (leave blank)"
                    : tracker.type === "gitlab"
                      ? "https://gitlab.com"
                      : "https://your-domain.atlassian.net"
                }
                onChange={(event) => updateTracker(index, { baseUrl: event.currentTarget.value })}
              />
            </label>
            {tracker.type === "jira" ? (
              <label className="field">
                <span>Username (email)</span>
                <input
                  type="text"
                  value={tracker.username ?? ""}
                  onChange={(event) =>
                    updateTracker(index, { username: event.currentTarget.value })
                  }
                />
              </label>
            ) : null}
            <label className="field">
              <span>Token</span>
              <input
                type="password"
                value={tracker.token}
                onChange={(event) => updateTracker(index, { token: event.currentTarget.value })}
              />
            </label>
            <div className="button-row">
              <button
                type="button"
                className="button button--danger"
                onClick={() => removeTracker(index)}
              >
                Remove Tracker
              </button>
            </div>
          </div>
        ))}
        <div className="button-row">
          <button type="button" className="button" onClick={addTracker}>
            Add Tracker
          </button>
        </div>
      </fieldset>
    </section>
  );
}
