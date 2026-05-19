import type { BugReportForm, ValidationErrors } from "./types";

export const validationOrder: (keyof BugReportForm)[] = [
  "title",
  "severity",
  "priority",
  "environment",
  "stepsToReproduce",
  "expectedResult",
  "actualResult"
];

const fieldLabels: Record<keyof BugReportForm, string> = {
  title: "Bug title",
  severity: "Severity",
  priority: "Priority",
  environment: "Environment",
  module: "Module",
  stepsToReproduce: "Steps to reproduce",
  expectedResult: "Expected result",
  actualResult: "Actual result",
  notes: "Notes"
};

function isEmpty(form: BugReportForm, field: keyof BugReportForm): boolean {
  const value = form[field];
  return typeof value === "string" ? !value.trim() : !value;
}

export function validateBugReportForm(
  form: BugReportForm,
  requiredFields: (keyof BugReportForm)[] = validationOrder
): ValidationErrors {
  const errors: ValidationErrors = {};

  for (const field of requiredFields) {
    if (isEmpty(form, field)) {
      errors[field] = `${fieldLabels[field]} is required`;
    }
  }

  return errors;
}

export function validateField(
  form: BugReportForm,
  field: keyof BugReportForm,
  requiredFields: (keyof BugReportForm)[] = validationOrder
): string | undefined {
  if (!requiredFields.includes(field)) {
    return undefined;
  }

  return isEmpty(form, field) ? `${fieldLabels[field]} is required` : undefined;
}

export function hasValidationErrors(errors: ValidationErrors): boolean {
  return Object.keys(errors).length > 0;
}
