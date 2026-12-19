import type { ComponentChildren } from 'preact';

/**
 * Numeric value in the mono font with a small unit next to it. Put it inside a `.value-cell` (see `Cell`): the font
 * size follows the cell width. `long` is for values with seconds ("23:59:59") that need a smaller size.
 */
export function Value(props: { value: string | number; unit?: string; long?: boolean }) {
  return (
    <span class={props.long ? 'value value-long' : 'value'}>
      <span class="value-num">{props.value}</span>
      {props.unit && <span class="value-unit">{props.unit}</span>}
    </span>
  );
}

/** A time of day in mono; the "+1 d" / "−1 d" suffix sits beside it and wraps below it when the cell is narrow. */
export function TimeValue(props: { time: string; offset?: string; long?: boolean }) {
  return (
    <span class="time-value">
      <Value value={props.time} long={props.long} />
      {props.offset && <span class="time-offset">{props.offset}</span>}
    </span>
  );
}

/**
 * One cell of the dashboard grids: small label, main value, one-line detail. `span` makes it take a whole grid row
 * (used for the single explanatory cell that replaces several empty values).
 */
export function Cell(props: {
  label: string;
  sub?: ComponentChildren;
  children: ComponentChildren;
  span?: boolean;
  tone?: 'gold' | 'blue';
}) {
  return (
    <div class={props.span ? 'cell value-cell cell-span' : 'cell value-cell'}>
      <div class="cell-label">{props.label}</div>
      <div class={props.tone ? `cell-main tone-${props.tone}` : 'cell-main'}>{props.children}</div>
      {props.sub !== undefined && <div class="cell-sub">{props.sub}</div>}
    </div>
  );
}
