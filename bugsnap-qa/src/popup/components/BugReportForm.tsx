import { useMemo, useState, type MutableRefObject } from "react";
import {
  environmentOptions,
  priorityOptions,
  severityOptions,
  type BugReportForm,
  type PageContext,
  type ValidationErrors
} from "../../shared/types";
import { FieldError } from "./FieldError";

export type FormFieldRefs = MutableRefObject<
  Partial<Record<keyof BugReportForm, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>>
>;

type BugReportFormProps = {
  form: BugReportForm;
  errors: ValidationErrors;
  fieldRefs: FormFieldRefs;
  context: PageContext | null;
  requiredFields: (keyof BugReportForm)[];
  modulePresets: string[];
  onChange: <Field extends keyof BugReportForm>(field: Field, value: BugReportForm[Field]) => void;
  onBlurField: (field: keyof BugReportForm) => void;
};

const TITLE_MAX = 120;
const NOTES_MAX = 1000;

const severityClassNames: Record<string, string> = {
  Blocker: "tone-critical",
  Critical: "tone-critical",
  Major: "tone-major",
  Minor: "tone-minor",
  Trivial: "tone-neutral"
};

const priorityClassNames: Record<string, string> = {
  P0: "tone-critical",
  P1: "tone-major",
  P2: "tone-minor",
  P3: "tone-neutral"
};

function fieldErrorId(field: keyof BugReportForm): string {
  return `${field}-error`;
}

function getContextDetails(context: PageContext | null): string {
  if (!context) {
    return "";
  }

  return [
    `Browser: ${context.userAgent}`,
    `Viewport: ${context.viewportWidth}x${context.viewportHeight}`,
    `Device Pixel Ratio: ${context.devicePixelRatio}`,
    `Page: ${context.title}`,
    `URL: ${context.url}`
  ].join("\n");
}

export function BugReportForm({
  form,
  errors,
  fieldRefs,
  context,
  requiredFields,
  modulePresets,
  onChange,
  onBlurField
}: BugReportFormProps) {
  const [optionalOpen, setOptionalOpen] = useState(() => Boolean(form.module || form.notes));
  const contextDetails = useMemo(() => getContextDetails(context), [context]);
  const browserDetailsAppended =
    contextDetails !== "" && form.notes.trim().endsWith(contextDetails);

  function appendContextDetails(): void {
    if (!contextDetails) {
      return;
    }

    const trimmedNotes = form.notes.trim();
    if (browserDetailsAppended) {
      onChange("notes", trimmedNotes.slice(0, -contextDetails.length).trimEnd());
      return;
    }

    onChange("notes", trimmedNotes ? `${trimmedNotes}\n\n${contextDetails}` : contextDetails);
  }

  const isRequired = (field: keyof BugReportForm): boolean => requiredFields.includes(field);

  return (
    <section className="panel" aria-labelledby="bug-details-heading">
      <div className="panel-heading">
        <h2 id="bug-details-heading">Bug Details</h2>
        <p className="muted">
          <span className="required-marker" aria-hidden="true">*</span> indicates a required field.
        </p>
      </div>

      <label className="field" htmlFor="bug-title">
        <span>
          Bug Title
          {isRequired("title") ? <span className="required-marker" aria-hidden="true">*</span> : null}
        </span>
        <input
          id="bug-title"
          ref={(node) => {
            fieldRefs.current.title = node;
          }}
          type="text"
          value={form.title}
          maxLength={TITLE_MAX}
          aria-invalid={Boolean(errors.title)}
          aria-required={isRequired("title")}
          aria-describedby={errors.title ? fieldErrorId("title") : undefined}
          placeholder="Example: Login button does not respond after invalid password"
          onChange={(event) => onChange("title", event.currentTarget.value)}
          onBlur={() => onBlurField("title")}
        />
        <span
          className={
            form.title.length >= TITLE_MAX
              ? "field-counter field-counter--limit"
              : "field-counter"
          }
        >
          {form.title.length}/{TITLE_MAX}
        </span>
        <FieldError id={fieldErrorId("title")} message={errors.title} />
      </label>

      <div className="field-grid">
        <label className="field" htmlFor="bug-severity">
          <span>
            Severity
            {isRequired("severity") ? <span className="required-marker" aria-hidden="true">*</span> : null}
          </span>
          <select
            id="bug-severity"
            ref={(node) => {
              fieldRefs.current.severity = node;
            }}
            value={form.severity}
            data-tone={form.severity ? severityClassNames[form.severity] : undefined}
            aria-invalid={Boolean(errors.severity)}
            aria-required={isRequired("severity")}
            aria-describedby={errors.severity ? fieldErrorId("severity") : undefined}
            onChange={(event) =>
              onChange("severity", event.currentTarget.value as BugReportForm["severity"])
            }
            onBlur={() => onBlurField("severity")}
          >
            <option value="">Select severity</option>
            {severityOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError id={fieldErrorId("severity")} message={errors.severity} />
        </label>

        <label className="field" htmlFor="bug-priority">
          <span>
            Priority
            {isRequired("priority") ? <span className="required-marker" aria-hidden="true">*</span> : null}
          </span>
          <select
            id="bug-priority"
            ref={(node) => {
              fieldRefs.current.priority = node;
            }}
            value={form.priority}
            data-tone={form.priority ? priorityClassNames[form.priority] : undefined}
            aria-invalid={Boolean(errors.priority)}
            aria-required={isRequired("priority")}
            aria-describedby={errors.priority ? fieldErrorId("priority") : undefined}
            onChange={(event) =>
              onChange("priority", event.currentTarget.value as BugReportForm["priority"])
            }
            onBlur={() => onBlurField("priority")}
          >
            <option value="">Select priority</option>
            {priorityOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError id={fieldErrorId("priority")} message={errors.priority} />
        </label>
      </div>

      <div className="field-grid">
        <label className="field" htmlFor="bug-environment">
          <span>
            Environment
            {isRequired("environment") ? <span className="required-marker" aria-hidden="true">*</span> : null}
          </span>
          <select
            id="bug-environment"
            ref={(node) => {
              fieldRefs.current.environment = node;
            }}
            value={form.environment}
            aria-invalid={Boolean(errors.environment)}
            aria-required={isRequired("environment")}
            aria-describedby={errors.environment ? fieldErrorId("environment") : undefined}
            onChange={(event) =>
              onChange("environment", event.currentTarget.value as BugReportForm["environment"])
            }
            onBlur={() => onBlurField("environment")}
          >
            <option value="">Select environment</option>
            {environmentOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError id={fieldErrorId("environment")} message={errors.environment} />
        </label>
      </div>

      <label className="field" htmlFor="bug-steps">
        <span>
          Steps to Reproduce
          {isRequired("stepsToReproduce") ? <span className="required-marker" aria-hidden="true">*</span> : null}
        </span>
        <textarea
          id="bug-steps"
          ref={(node) => {
            fieldRefs.current.stepsToReproduce = node;
          }}
          value={form.stepsToReproduce}
          rows={4}
          aria-invalid={Boolean(errors.stepsToReproduce)}
          aria-required={isRequired("stepsToReproduce")}
          aria-describedby={errors.stepsToReproduce ? fieldErrorId("stepsToReproduce") : undefined}
          placeholder={"Open login page\nEnter invalid password\nClick Login"}
          onChange={(event) => onChange("stepsToReproduce", event.currentTarget.value)}
          onBlur={() => onBlurField("stepsToReproduce")}
        />
        <FieldError id={fieldErrorId("stepsToReproduce")} message={errors.stepsToReproduce} />
      </label>

      <label className="field" htmlFor="bug-expected">
        <span>
          Expected Result
          {isRequired("expectedResult") ? <span className="required-marker" aria-hidden="true">*</span> : null}
        </span>
        <textarea
          id="bug-expected"
          ref={(node) => {
            fieldRefs.current.expectedResult = node;
          }}
          value={form.expectedResult}
          rows={3}
          aria-invalid={Boolean(errors.expectedResult)}
          aria-required={isRequired("expectedResult")}
          aria-describedby={errors.expectedResult ? fieldErrorId("expectedResult") : undefined}
          placeholder="Example: The login button should submit the form and show a validation message."
          onChange={(event) => onChange("expectedResult", event.currentTarget.value)}
          onBlur={() => onBlurField("expectedResult")}
        />
        <FieldError id={fieldErrorId("expectedResult")} message={errors.expectedResult} />
      </label>

      <label className="field" htmlFor="bug-actual">
        <span>
          Actual Result
          {isRequired("actualResult") ? <span className="required-marker" aria-hidden="true">*</span> : null}
        </span>
        <textarea
          id="bug-actual"
          ref={(node) => {
            fieldRefs.current.actualResult = node;
          }}
          value={form.actualResult}
          rows={3}
          aria-invalid={Boolean(errors.actualResult)}
          aria-required={isRequired("actualResult")}
          aria-describedby={errors.actualResult ? fieldErrorId("actualResult") : undefined}
          placeholder="Example: The login button becomes unresponsive and no validation appears."
          onChange={(event) => onChange("actualResult", event.currentTarget.value)}
          onBlur={() => onBlurField("actualResult")}
        />
        <FieldError id={fieldErrorId("actualResult")} message={errors.actualResult} />
      </label>

      <details
        className="optional-details"
        open={optionalOpen}
        onToggle={(event) => setOptionalOpen(event.currentTarget.open)}
      >
        <summary>
          <span>Optional Details</span>
          <small className="muted">Module, notes, browser info — skip if you don’t need them.</small>
        </summary>

        <label className="field" htmlFor="bug-module">
          <span>
            Module / Feature
            {isRequired("module") ? <span className="required-marker" aria-hidden="true">*</span> : null}
          </span>
          <input
            id="bug-module"
            ref={(node) => {
              fieldRefs.current.module = node;
            }}
            type="text"
            value={form.module}
            placeholder="Authentication, Billing, Dashboard"
            aria-required={isRequired("module")}
            aria-invalid={Boolean(errors.module)}
            aria-describedby={errors.module ? fieldErrorId("module") : undefined}
            onChange={(event) => onChange("module", event.currentTarget.value)}
            onBlur={() => onBlurField("module")}
          />
          <FieldError id={fieldErrorId("module")} message={errors.module} />
        </label>

        <div className="quick-picks" aria-label="Module presets">
          {modulePresets.map((preset) => {
            const isSelected = form.module === preset;
            return (
              <button
                key={preset}
                type="button"
                className={
                  isSelected ? "chip-button is-selected" : "chip-button"
                }
                aria-pressed={isSelected}
                onClick={() => onChange("module", isSelected ? "" : preset)}
              >
                {preset}
              </button>
            );
          })}
        </div>

        <label className="field" htmlFor="bug-notes">
          <span>
            Additional Notes
            {isRequired("notes") ? <span className="required-marker" aria-hidden="true">*</span> : null}
          </span>
          <textarea
            id="bug-notes"
            ref={(node) => {
              fieldRefs.current.notes = node;
            }}
            value={form.notes}
            rows={3}
            maxLength={NOTES_MAX}
            placeholder="Add logs, frequency, account type, or other context."
            aria-required={isRequired("notes")}
            aria-invalid={Boolean(errors.notes)}
            aria-describedby={errors.notes ? fieldErrorId("notes") : undefined}
            onChange={(event) => onChange("notes", event.currentTarget.value)}
            onBlur={() => onBlurField("notes")}
          />
          <span
            className={
              form.notes.length >= NOTES_MAX
                ? "field-counter field-counter--limit"
                : "field-counter"
            }
          >
            {form.notes.length}/{NOTES_MAX}
          </span>
          <FieldError id={fieldErrorId("notes")} message={errors.notes} />
        </label>

        <button
          className="button button--subtle"
          type="button"
          onClick={appendContextDetails}
          disabled={!context}
        >
          {browserDetailsAppended ? "Remove Browser Details" : "Add Browser Details"}
        </button>
      </details>
    </section>
  );
}
