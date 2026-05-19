type Step = {
  id: string;
  label: string;
};

type StepIndicatorProps = {
  steps: Step[];
  activeId: string;
  onSelect?: (id: string) => void;
};

export function StepIndicator({ steps, activeId, onSelect }: StepIndicatorProps) {
  const activeIndex = steps.findIndex((step) => step.id === activeId);
  const progress = activeIndex >= 0 ? (activeIndex + 1) / steps.length : 0;

  return (
    <div className="step-indicator" aria-label="Workflow progress">
      <p className="step-indicator-label">
        Step {Math.max(1, activeIndex + 1)} of {steps.length}
        {steps[activeIndex] ? ` — ${steps[activeIndex].label}` : ""}
      </p>
      <div className="step-indicator-bar" aria-hidden="true">
        <div className="step-indicator-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <ol className="step-indicator-list">
        {steps.map((step, index) => {
          const isActive = step.id === activeId;
          const isComplete = activeIndex > index;
          return (
            <li
              key={step.id}
              className={
                isActive
                  ? "step-indicator-item is-active"
                  : isComplete
                    ? "step-indicator-item is-complete"
                    : "step-indicator-item"
              }
            >
              <button
                type="button"
                onClick={() => onSelect?.(step.id)}
                aria-current={isActive ? "step" : undefined}
              >
                <span className="step-indicator-dot">{index + 1}</span>
                <span className="step-indicator-name">{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
