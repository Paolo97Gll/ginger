import type { ComponentChildren } from 'preact';

/** Setting row with a switch (provisional Settings tab). */
export function Toggle(props: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      class="setting setting-toggle"
      role="switch"
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
    >
      <span class="setting-text">
        <span class="setting-label">{props.label}</span>
        {props.hint && <span class="setting-hint">{props.hint}</span>}
      </span>
      <span class="switch" aria-hidden="true" />
    </button>
  );
}

/**
 * Radio group keyboard model shared by the choice controls: one tab stop (the selected radio), arrows move the
 * selection and the focus with wrap-around.
 */
function radioKeys<T extends string>(values: T[], value: T, onChange: (value: T) => void) {
  return (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = values.indexOf(value);
    const next = at < 0 ? (step > 0 ? 0 : values.length - 1) : (at + step + values.length) % values.length;
    onChange(values[next]);
    (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=radio]')[next].focus();
  };
}

/** Choice between two to five short options: segments of equal width under the title. */
export function Segmented<T extends string>(props: {
  label: string;
  /** Hide the visible label (the section title already says it); it stays for screen readers. */
  hideLabel?: boolean;
  /** Short muted description shown under the options (typically of the selected one). */
  hint?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const onKeyDown = radioKeys(
    props.options.map((option) => option.value),
    props.value,
    props.onChange,
  );
  // A value outside the options (the sky slider between two contacts) leaves the first segment as the tab stop.
  const focusable = props.options.some((option) => option.value === props.value) ? props.value : props.options[0].value;
  return (
    <div class="setting setting-choice" role="radiogroup" aria-label={props.label}>
      <span class={props.hideLabel ? 'sr-only' : 'setting-label'}>{props.label}</span>
      <div class="segmented" onKeyDown={onKeyDown}>
        {props.options.map((option) => (
          <button
            key={option.value}
            role="radio"
            aria-checked={option.value === props.value}
            tabIndex={option.value === focusable ? 0 : -1}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {props.hint && <span class="setting-hint">{props.hint}</span>}
    </div>
  );
}

/** Choice between a few options that need a description: a list of rows, each with title, hint and a selection mark. */
export function OptionList<T extends string>(props: {
  label: string;
  value: T;
  options: { value: T; label: string; hint: string }[];
  onChange: (value: T) => void;
}) {
  const onKeyDown = radioKeys(
    props.options.map((option) => option.value),
    props.value,
    props.onChange,
  );
  return (
    <div class="option-list" role="radiogroup" aria-label={props.label} onKeyDown={onKeyDown}>
      {props.options.map((option) => (
        <button
          key={option.value}
          class="option"
          role="radio"
          aria-checked={option.value === props.value}
          tabIndex={option.value === props.value ? 0 : -1}
          onClick={() => props.onChange(option.value)}
        >
          <span class="setting-text">
            <span class="option-title">{option.label}</span>
            <span class="setting-hint">{option.hint}</span>
          </span>
          <span class="option-mark" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** Card with a title, for the grouped sections of Settings. */
export function Section(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="card section">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  );
}
