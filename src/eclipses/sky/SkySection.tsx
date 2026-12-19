import './sky.css';

import { useEffect, useMemo, useState } from 'preact/hooks';

import { Segmented } from '../../components/Controls';
import { type ContactType, type EclipseCircumstances, eclipseSkyAt } from '../../eclipse';
import { sunPosition } from '../../engine';
import { azimuthFor, compassLabel, formatAzimuth, formatTime } from '../../format';
import { useLanguage, useT } from '../../i18n';
import type { TranslationKey } from '../../i18n/en';
import { formatMagnitude, formatObscuration } from '../format';
import { magnification, skyFrame } from './layout';
import { peakFinderUrl } from './peakfinder';
import { DiscView, DRAWN_SUN_RADIUS, SkyView } from './SkyView';

const CONTACTS: ContactType[] = ['c1', 'c2', 'max', 'c3', 'c4'];
/** Granularity of the slider in seconds; the contact segments reach the exact contact times. */
const SLIDER_STEP = 30;
const PATH_SAMPLES = 12;

/** True while the browser reports a network connection. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const update = (): void => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    update();
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** The optional link to PeakFinder, with the notice about what it sends; disabled while offline. */
function PeakFinder(props: { circumstances: EclipseCircumstances }) {
  const t = useT();
  const online = useOnline();
  const { max, place } = props.circumstances;
  const url = peakFinderUrl(place, max.sun.azimuth, max.sun.apparentElevation, max.time);
  return (
    <div class="sky-peak">
      <h3>{t('eclipse.sky.peak.title')}</h3>
      <p id="sky-peak-text" class="muted">
        {t('eclipse.sky.peak.text')}
      </p>
      {online ? (
        <a
          class="btn btn-secondary sky-peak-link"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-describedby="sky-peak-text"
        >
          {t('eclipse.sky.peak.link')} ↗
        </a>
      ) : (
        <>
          <span
            class="btn btn-secondary sky-peak-link"
            role="link"
            aria-disabled="true"
            aria-describedby="sky-peak-note"
          >
            {t('eclipse.sky.peak.link')} ↗
          </span>
          <p id="sky-peak-note" class="muted" role="status">
            {t('eclipse.sky.peak.offline')}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Local sky preview of an eclipse: the sky towards the Sun over an open horizon and a magnified view of the discs, at an
 * instant chosen with the contact buttons or a slider (the maximum by default), plus the optional PeakFinder link.
 */
export default function SkySection(props: {
  circumstances: EclipseCircumstances;
  zone: string;
  /** Magnetic declination when the north setting is magnetic (and known), otherwise undefined. */
  declination?: number;
}) {
  const t = useT();
  const language = useLanguage();
  const { circumstances, zone } = props;
  const { c1, c4, max } = circumstances;
  const [selected, setSelected] = useState<ContactType | number>('max');
  const path = useMemo(() => {
    const points = [];
    for (let i = 0; i <= PATH_SAMPLES; i++) {
      const sun = sunPosition(c1.time + ((c4.time - c1.time) * i) / PATH_SAMPLES, circumstances.place);
      points.push({ azimuth: sun.azimuth, elevation: sun.apparentElevation });
    }
    return points;
  }, [circumstances]);

  const time = typeof selected === 'number' ? selected : (circumstances[selected]?.time ?? max.time);
  const sky = eclipseSkyAt(circumstances, time);
  const frame = skyFrame([c1.sun, max.sun, c4.sun, sky.sun].map((s) => s.apparentElevation));
  const declination = props.declination ?? 0;
  const clock = formatTime(sky.time, zone, true);
  const magnitude = formatMagnitude(sky.magnitude, language);
  const obscuration = formatObscuration(sky.obscuration, language);
  const azimuth = azimuthFor(sky.sun.azimuth, props.declination);
  const fill = (text: string): string =>
    text
      .replace('{time}', clock)
      .replace('{magnitude}', magnitude)
      .replace('{obscuration}', obscuration)
      .replace('{altitude}', `${Math.abs(sky.sun.apparentElevation).toFixed(1)}°`)
      .replace('{azimuth}', formatAzimuth(azimuth))
      .replace('{direction}', compassLabel(azimuth, language));
  const seconds = Math.round((c4.time - c1.time) / 1000);

  return (
    <section class="card eclipse-sky" aria-labelledby="eclipse-sky-title">
      <h2 id="eclipse-sky-title">{t('eclipse.sky.title')}</h2>
      <SkyView
        sky={sky}
        frame={frame}
        path={path}
        declination={declination}
        language={language}
        label={fill(t(sky.sunUp ? 'eclipse.sky.summary' : 'eclipse.sky.summaryBelow'))}
        belowLabel={t('eclipse.sky.below')}
      />
      <p class="setting-hint">
        {t('eclipse.sky.wideCaption')
          .replace('{north}', t(props.declination !== undefined ? 'north.magnetic' : 'north.true'))
          .replace('{n}', `×${Math.round(magnification(frame, DRAWN_SUN_RADIUS, sky.sunRadius))}`)}
      </p>

      <div class="sky-controls">
        <Segmented<ContactType>
          label={t('eclipse.sky.instant')}
          hideLabel
          value={typeof selected === 'string' ? selected : undefined}
          options={CONTACTS.filter((type) => circumstances[type]).map((type) => ({
            value: type,
            label: t(`eclipse.sky.contact.${type}` as TranslationKey),
          }))}
          onChange={setSelected}
        />
        <p class="sky-readout">
          <span class="sky-time">{clock}</span>
          <span class="sky-readout-detail">{fill(t('eclipse.sky.readout'))}</span>
          {!sky.sunUp && <span class="tag tag-warn">{t('eclipse.sky.below')}</span>}
        </p>
        <input
          class="sky-slider"
          type="range"
          min={0}
          max={seconds}
          step={SLIDER_STEP}
          value={Math.round((sky.time - c1.time) / 1000)}
          aria-label={t('eclipse.sky.slider')}
          aria-valuetext={fill(t('eclipse.sky.valueText'))}
          onInput={(event) => setSelected(c1.time + Number((event.currentTarget as HTMLInputElement).value) * 1000)}
        />
        <div class="sky-disc-row">
          <DiscView sky={sky} label={fill(t('eclipse.sky.discLabel'))} zenith={t('eclipse.sky.zenith')} />
          <p class="setting-hint">{t('eclipse.sky.discCaption')}</p>
        </div>
      </div>

      <PeakFinder circumstances={circumstances} />
    </section>
  );
}
