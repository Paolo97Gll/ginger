import './wheel.css';

import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';

import type { SolarWheelProps } from '../app/types';
import { sunPosition } from '../engine';
import { azimuthFor, compassLabel, formatCountdown, formatDayOffset, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import { type TranslationKey } from '../i18n/en';
import {
  angleOf,
  angleOfPoint,
  arcPath,
  DIAL,
  followAngle,
  midnightGapPath,
  type OuterPhase,
  polarPoint,
  radialPath,
  ringSegmentPath,
  stepTime,
  timeOfAngle,
  wheelModel,
} from './geometry';
import { useLightState } from './useLightState';
import { fitFontSize, formatElevation, formatShadow, shadowRatio } from './values';

const HUB_WIDTH = 120;
/** Narrower hub of the detail page: its value must stay well clear of the inner arcs. */
const CENTRE_WIDTH = 104;
const UNIT_SCALE = 0.6;
const SMALL_UNIT_SCALE = 0.85;
/** Phase of the outer ring in the order of the legend, with its token colour class. */
export const OUTER_PHASES: OuterPhase[] = ['day', 'civil', 'nautical', 'astronomical', 'night'];

/** Centre line: a value in the mono font followed by a small unit in the UI font, shrunk to fit the hub. */
function HubLine(props: { y: number; max: number; value: string; unit?: string; unitScale?: number; width?: number }) {
  const unit = props.unit ?? '';
  const unitScale = props.unitScale ?? UNIT_SCALE;
  const units = props.value.length * 0.6 + unit.length * unitScale * 0.55;
  const size = fitFontSize(units, props.width ?? HUB_WIDTH, props.max);
  return (
    <text x={DIAL.centre} y={props.y} text-anchor="middle" class="wheel-hub-value" style={{ fontSize: size }}>
      <tspan class="wheel-mono">{props.value}</tspan>
      {unit && (
        <tspan class="wheel-unit" style={{ fontSize: `${unitScale}em` }}>
          {unit}
        </tspan>
      )}
    </text>
  );
}

/** Caption line in the UI font, shrunk to fit the hub. */
function HubCaption(props: { y: number; max: number; text: string; strong?: boolean; width?: number }) {
  const size = fitFontSize(props.text.length * 0.55, props.width ?? HUB_WIDTH, props.max);
  return (
    <text
      x={DIAL.centre}
      y={props.y}
      text-anchor="middle"
      class={props.strong ? 'wheel-hub-strong' : 'wheel-hub-caption'}
      style={{ fontSize: size }}
    >
      {props.text}
    </text>
  );
}

/** Legend of the wheel: outer ring bands and, when drawn, the inner magic-light arcs. */
export function WheelLegend(props: { showMagicLight: boolean }) {
  const t = useT();
  return (
    <div class="wheel-legend">
      <span class="wheel-legend-title">{t('wheel.legend.ring')}</span>
      <span class="wheel-legend-items">
        {OUTER_PHASES.map((phase) => (
          <span class="wheel-legend-item" key={phase}>
            <span class={`wheel-swatch wheel-fill-${phase}`} />
            {t(`wheel.band.${phase}` as TranslationKey)}
          </span>
        ))}
      </span>
      {props.showMagicLight && (
        <>
          <span class="wheel-legend-title">{t('wheel.legend.arc')}</span>
          <span class="wheel-legend-items">
            <span class="wheel-legend-item">
              <span class="wheel-line wheel-stroke-golden" />
              {t('wheel.golden')}
            </span>
            <span class="wheel-legend-item">
              <span class="wheel-line wheel-stroke-blue" />
              {t('wheel.blue')}
            </span>
          </span>
        </>
      )}
    </div>
  );
}

/** Keys of the Sun marker slider and the minutes they move the time by. */
const SLIDER_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 15,
  PageDown: -15,
};

/**
 * Solar Wheel: 24-hour dial of the local date with noon at the top, outer ring bands, inner magic-light arcs, hour
 * ticks, the Sun marker and the centre data, followed by the legend. The static model is memoized per place, date and
 * options; only the marker and the centre follow `now`. With `onTimeChange` the marker is a slider: it can be dragged
 * along the dial (the day does not wrap around midnight) or moved with the keyboard, to pick the time of day. With
 * `centre` it is the wheel of the day alone, without marker.
 */
export function SolarWheel(props: SolarWheelProps) {
  const t = useT();
  const language = useLanguage();
  const { location, date, now, options, centre } = props;
  const model = wheelModel(location, date, options);
  // A day view (with `centre`) has no instant: no marker and nothing computed for one.
  const sun = centre ? undefined : sunPosition(now, location);
  const markerAngle = centre ? 0 : angleOf(model, now);
  const marker = polarPoint(markerAngle, DIAL.markerRadius);
  const { onTimeChange } = props;
  const interactive = !centre && onTimeChange !== undefined && model.endTime > model.startTime;
  const svg = useRef<SVGSVGElement>(null);
  // Last angle of the marker while it is being dragged, null otherwise.
  const dragging = useRef<number | null>(null);
  const state = useLightState(location, options.elevationCorrection, now, !centre && options.hub === 'transition');
  const aria = centre
    ? t('wheel.ariaDay').replace('{length}', centre.value)
    : t('wheel.aria')
        .replace('{time}', formatTime(now, location.timezone))
        .replace('{elevation}', formatElevation(sun.apparentElevation));
  const style = props.size ? { width: props.size, height: props.size } : undefined;

  const onPointerDown = (event: PointerEvent) => {
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    dragging.current = markerAngle;
  };
  const onPointerMove = (event: PointerEvent) => {
    if (dragging.current === null) return;
    const rect = svg.current.getBoundingClientRect();
    const scale = DIAL.size / rect.width;
    const raw = angleOfPoint((event.clientX - rect.left) * scale, (event.clientY - rect.top) * scale);
    dragging.current = followAngle(raw, dragging.current);
    onTimeChange(timeOfAngle(model, dragging.current));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const minutes = SLIDER_STEPS[event.key];
    if (!minutes || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    onTimeChange(stepTime(model, now, minutes));
  };

  let hub: ComponentChildren = null;
  if (centre) {
    hub = (
      <>
        <HubLine y={156} max={32} width={CENTRE_WIDTH} value={centre.value} />
        <HubCaption y={178} max={13} width={CENTRE_WIDTH} text={centre.caption} />
      </>
    );
  } else if (options.hub === 'position') {
    const azimuth = azimuthFor(sun.azimuth, options.north === 'magnetic' ? props.magneticDeclination : undefined);
    // Without a declination (loading, or the model can't be trusted here) the azimuth is a true one: say so.
    const reference = t(props.magneticDeclination === undefined ? 'north.true' : 'north.magnetic');
    hub = (
      <>
        <HubLine y={152} max={40} value={formatElevation(sun.apparentElevation)} unit="°" />
        <HubCaption y={174} max={13} text={t('wheel.elevation')} />
        <HubLine
          y={194}
          max={15}
          unitScale={SMALL_UNIT_SCALE}
          value={String(Math.round(azimuth) % 360)}
          unit={`° ${compassLabel(azimuth, language)}${options.north === 'magnetic' ? ` · ${reference}` : ''}`}
        />
      </>
    );
  } else if (options.hub === 'shadow') {
    const ratio = shadowRatio(sun.apparentElevation);
    hub = (
      <>
        <HubLine y={158} max={40} value={formatShadow(ratio)} unit={ratio === null ? '' : '×'} />
        <HubCaption y={182} max={13} text={t('wheel.shadowCaption')} />
      </>
    );
  } else if (options.hub === 'transition') {
    const next = state?.next;
    hub = next ? (
      <>
        <HubLine y={150} max={30} value={formatCountdown(next.time - now)} />
        <HubCaption y={174} max={13} text={t(`wheel.phase.${next.to}` as TranslationKey)} />
        <HubLine
          y={194}
          max={15}
          unitScale={SMALL_UNIT_SCALE}
          value={formatTime(next.time, location.timezone)}
          unit={` ${formatDayOffset(next.time, date, location.timezone, t)}`.trimEnd()}
        />
      </>
    ) : (
      <>
        <HubLine y={158} max={40} value="—" />
        <HubCaption y={182} max={13} text={t('wheel.nextNone')} />
      </>
    );
  }

  return (
    <div class="wheel">
      <svg
        ref={svg}
        viewBox={`0 0 ${DIAL.size} ${DIAL.size}`}
        role={interactive ? 'group' : 'img'}
        aria-label={aria}
        class="wheel-svg"
        style={style}
      >
        {model.segments.map((segment) => (
          <path
            key={segment.start}
            d={ringSegmentPath(segment.start, segment.end)}
            class={`wheel-seg wheel-fill-${segment.phase}${segment.end - segment.start >= 360 ? ' wheel-seg-full' : ''}`}
          />
        ))}
        <path d={midnightGapPath()} class="wheel-midnight" />
        {model.arcs.map((arc) => (
          <path
            key={`${arc.kind}${arc.start}`}
            d={arcPath(arc.start, arc.end)}
            class={`wheel-arc wheel-stroke-${arc.kind}`}
          />
        ))}
        {model.ticks.map((tick) => {
          const length = [3.6, 5.4, 8][tick.level];
          return (
            <path
              key={tick.angle}
              d={radialPath(tick.angle, DIAL.tickStart, DIAL.tickStart + length)}
              class={`wheel-tick wheel-tick-${tick.level}`}
            />
          );
        })}
        {model.ticks.map((tick) => {
          if (!tick.label) return null;
          const [x, y] = polarPoint(tick.angle, DIAL.labelRadius);
          return (
            <text
              key={tick.angle}
              x={x}
              y={y + 3.7}
              text-anchor="middle"
              class={`wheel-label wheel-label-${tick.level}`}
            >
              {tick.label}
            </text>
          );
        })}
        {interactive ? (
          <g
            class="wheel-slider"
            role="slider"
            tabindex={0}
            aria-label={t('wheel.sunSlider')}
            aria-valuemin={0}
            aria-valuemax={Math.round((model.endTime - model.startTime) / 60_000) - 1}
            aria-valuenow={Math.round((now - model.startTime) / 60_000)}
            aria-valuetext={formatTime(now, location.timezone)}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => (dragging.current = null)}
            onPointerCancel={() => (dragging.current = null)}
            onKeyDown={onKeyDown}
            onClick={(event) => event.stopPropagation()}
          >
            <circle cx={marker[0]} cy={marker[1]} r="22" class="wheel-hit" />
            <circle cx={marker[0]} cy={marker[1]} r="13" class="wheel-halo" />
            <circle cx={marker[0]} cy={marker[1]} r="12" class="wheel-marker" />
          </g>
        ) : (
          !centre && <circle cx={marker[0]} cy={marker[1]} r="12" class="wheel-marker" />
        )}
        {hub}
      </svg>
      <WheelLegend showMagicLight={options.showMagicLight} />
    </div>
  );
}
