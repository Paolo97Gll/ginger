import type { EclipseSky } from '../../eclipse';
import { compassLabel } from '../../format';
import type { Language } from '../../i18n';
import { compassMarks, elevationLines, moonOffset, project, type SkyFrame, VIEW_HEIGHT, VIEW_WIDTH } from './layout';

/** Radius in SVG units at which the Sun is drawn in the wide view (about 12 times its true size). */
export const DRAWN_SUN_RADIUS = 13;
/** Arrowhead of the Moon's track in disc units: length and half width. */
const ARROW_LENGTH = 0.16;
const ARROW_WIDTH = 0.1;
/** Compass labels closer than this to the edge of the view are left out (they would be cut). */
const LABEL_MARGIN = 14;

/** Sun with the Moon in front of it, centred at the origin of the current SVG coordinate system. */
function EclipseDisc(props: { sky: EclipseSky; radius: number; filterStyle?: boolean }) {
  const { sky, radius } = props;
  const moon = moonOffset(sky.separation, sky.vertexAngle, radius);
  return (
    <g>
      <circle r={radius} class={props.filterStyle ? 'sky-sun-filter' : 'sky-sun'} />
      <circle
        cx={moon.x}
        cy={moon.y}
        r={(radius * sky.moonRadius) / sky.sunRadius}
        class={props.filterStyle ? 'sky-moon sky-moon-filter' : 'sky-moon'}
      />
    </g>
  );
}

/** Colour class of the sky for the elevation of the Sun's centre. */
function skyClass(elevation: number): string {
  if (elevation < -12) return 'sky-night';
  if (elevation < -2) return 'sky-twilight';
  if (elevation < 8) return 'sky-low';
  return 'sky-day';
}

/**
 * Wide view of the sky towards the Sun over a flat open horizon, zenith up, the Sun's azimuth in the middle. The Sun
 * and the Moon are drawn enlarged (see `magnification` in the caption); the dashed arc is the Sun's path between the
 * first and the last contact.
 */
export function SkyView(props: {
  sky: EclipseSky;
  frame: SkyFrame;
  path: readonly { azimuth: number; elevation: number }[];
  /** Magnetic declination in degrees when the chosen north is magnetic, 0 for true north. */
  declination: number;
  language: Language;
  label: string;
  belowLabel: string;
}) {
  const { sky, frame, language } = props;
  const centre = sky.sun.azimuth;
  const horizonY = project(frame, centre, centre, 0).y;
  const sun = project(frame, centre, centre, sky.sun.apparentElevation);
  const path = props.path.map((p) => project(frame, centre, p.azimuth, p.elevation));
  // Skip the arc when it would wrap around the view (very wide windows near the zenith).
  const arc = path.every((p, i) => i === 0 || Math.abs(p.x - path[i - 1].x) < VIEW_WIDTH / 2)
    ? path.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    : '';
  const marks = compassMarks(frame, centre, props.declination);
  return (
    <svg
      class={`sky-view ${skyClass(sky.sun.elevation)}`}
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      role="img"
      aria-label={props.label}
    >
      <defs>
        <linearGradient id="sky-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="sky-stop-top" />
          <stop offset="1" class="sky-stop-bottom" />
        </linearGradient>
      </defs>
      <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#sky-gradient)" />
      {elevationLines(frame).map((e) => {
        const y = project(frame, centre, centre, e).y;
        return (
          <g key={e} class="sky-scale">
            <line x1="0" x2={VIEW_WIDTH} y1={y} y2={y} />
            <text x="4" y={y - 2}>{`${e}°`}</text>
          </g>
        );
      })}
      {arc && <polyline points={arc} class="sky-path" />}
      <g transform={`translate(${sun.x} ${sun.y})`}>
        <EclipseDisc sky={sky} radius={DRAWN_SUN_RADIUS} />
      </g>
      <rect y={horizonY} width={VIEW_WIDTH} height={VIEW_HEIGHT - horizonY} class="sky-ground" />
      <line x1="0" x2={VIEW_WIDTH} y1={horizonY} y2={horizonY} class="sky-horizon" />
      {marks.map((m) => (
        <g key={m.bearing}>
          <line x1={m.x} x2={m.x} y1={horizonY} y2={horizonY + (m.major ? 6 : 3)} class="sky-tick" />
          {m.major && m.x > LABEL_MARGIN && m.x < VIEW_WIDTH - LABEL_MARGIN && (
            <text x={m.x} y={horizonY + 17} class="sky-compass">
              {compassLabel(m.bearing, language)}
            </text>
          )}
        </g>
      ))}
      {!sky.sunUp && (
        <text x={sun.x} y={Math.min(VIEW_HEIGHT - 6, sun.y + DRAWN_SUN_RADIUS + 14)} class="sky-below">
          {props.belowLabel}
        </text>
      )}
    </svg>
  );
}

/**
 * The track of the Moon's centre across the Sun from the first to the last contact, with an arrowhead at one third and
 * at two thirds of it. In the horizon frame (zenith up) the track is a curve, because the Sun's direction turns
 * relative to the zenith during the eclipse. The part the Moon has already travelled (`progress`, 0 to 1, evenly
 * spaced samples) is fainter. Disc units: Sun radius = 1.
 */
function MoonTrack(props: { track: readonly { x: number; y: number }[]; progress: number }) {
  const { track } = props;
  const last = track.length - 1;
  if (last < 3) return null;
  const now = Math.round(props.progress * last);
  const points = (list: readonly { x: number; y: number }[]) =>
    list.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' ');
  const heads = [Math.round(last / 3), Math.round((2 * last) / 3)].map((at) => {
    const from = track[at - 1];
    const to = track[at + 1];
    return { at: track[at], angle: (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI };
  });
  return (
    <g class="sky-motion" aria-hidden="true">
      {now > 0 && <polyline class="sky-motion-past" points={points(track.slice(0, now + 1))} />}
      <polyline points={points(track.slice(now))} />
      {heads.map((head, i) => (
        <path
          key={i}
          d={`M${-ARROW_LENGTH} ${-ARROW_WIDTH} L0 0 L${-ARROW_LENGTH} ${ARROW_WIDTH}`}
          transform={`translate(${head.at.x} ${head.at.y}) rotate(${head.angle})`}
        />
      ))}
    </g>
  );
}

/**
 * Magnified view of the eclipse in the horizon frame (zenith up), like seen through a solar filter: the Sun's disc with
 * the Moon's dark silhouette in front. Lengths are in Sun radii.
 */
export function DiscView(props: {
  sky: EclipseSky;
  label: string;
  zenith: string;
  /** Positions of the Moon's centre (right, down, Sun radii) over the whole eclipse, drawn as a dashed curve with an arrowhead when given. */
  track?: readonly { x: number; y: number }[];
  /** How far along the track the Moon is, 0 to 1: the part already travelled is drawn fainter. */
  trackProgress?: number;
}) {
  const { sky, track } = props;
  const moonRadius = sky.moonRadius / sky.sunRadius;
  const extent = 1 + moonRadius + 0.2;
  return (
    <svg
      class="sky-disc"
      viewBox={`${-extent} ${-extent} ${2 * extent} ${2 * extent}`}
      role="img"
      aria-label={props.label}
    >
      <defs>
        <radialGradient id="sky-sun-gradient">
          <stop offset="0.55" class="sky-sun-centre" />
          <stop offset="1" class="sky-sun-limb" />
        </radialGradient>
        <radialGradient id="sky-glow-gradient">
          <stop offset="0.3" class="sky-glow-inner" />
          <stop offset="0.75" class="sky-glow-outer" />
        </radialGradient>
      </defs>
      <rect x={-extent} y={-extent} width={2 * extent} height={2 * extent} class="sky-disc-bg" />
      <circle r={extent} fill="url(#sky-glow-gradient)" />
      <EclipseDisc sky={sky} radius={1} filterStyle />
      {track && <MoonTrack track={track} progress={props.trackProgress ?? 0} />}
      <text y={-extent + 0.3} class="sky-zenith" style={{ fontSize: `${extent * 0.085}px` }}>
        {`↑ ${props.zenith}`}
      </text>
    </svg>
  );
}
