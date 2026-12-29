// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { settingsStore } from '../../src/app/settings';
import { defaultSettings, type Location } from '../../src/app/types';
import { visibleMaximum } from '../../src/eclipse';
import { eclipseId, getCatalog } from '../../src/eclipses/catalog';
import { EclipseDetail } from '../../src/eclipses/EclipseDetail';
import { buildRows, EclipseList } from '../../src/eclipses/EclipseList';
import EclipseTile from '../../src/eclipses/EclipseTile';
import { I18nProvider, type Language } from '../../src/i18n';

const tarifa: Location = {
  name: 'Tarifa',
  latitude: 36.0143,
  longitude: -5.6044,
  elevation: 10,
  timezone: 'Europe/Madrid',
  source: 'city',
};
const milan: Location = {
  ...tarifa,
  name: 'Milan',
  latitude: 45.46,
  longitude: 9.19,
  elevation: 120,
  timezone: 'Europe/Rome',
};
const kiritimati: Location = { ...tarifa, name: 'Elsewhere', timezone: 'Pacific/Kiritimati' };

let container: HTMLElement;

async function show(node: preact.ComponentChild, language: Language = 'en') {
  await act(async () => {
    render(<I18nProvider language={language}>{node}</I18nProvider>, container);
    await vi.dynamicImportSettled();
  });
}
const text = () => container.textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(Date.parse('2026-12-19T12:00:00Z'));
  container = document.createElement('div');
  document.body.append(container);
  location.hash = '';
});
afterEach(() => {
  act(() => render(null, container));
  container.remove();
  vi.useRealTimers();
});

const NOW = Date.parse('2026-12-19T12:00:00Z');

describe('list model', () => {
  it('lists the upcoming eclipses only, filtered by catalog type', () => {
    const all = buildRows('all', false, tarifa, NOW);
    expect(all.length).toBeLessThan(463);
    expect(eclipseId(all[0].entry.record)).toBe('2027-02-06');
    expect(all.every((row) => row.entry.record.year >= 2026)).toBe(true);
    const total = buildRows('total', false, tarifa, NOW);
    const annular = buildRows('annular', false, tarifa, NOW);
    expect(eclipseId(total[0].entry.record)).toBe('2027-08-02');
    expect(total.every((row) => ['total', 'hybrid'].includes(row.entry.category))).toBe(true);
    expect(annular.every((row) => ['annular', 'hybrid'].includes(row.entry.category))).toBe(true);
    const hybrid = all.filter((row) => row.entry.category === 'hybrid').map((row) => row.entry.index);
    expect(hybrid.length).toBeGreaterThan(0);
    for (const index of hybrid) {
      expect(total.some((row) => row.entry.index === index)).toBe(true);
      expect(annular.some((row) => row.entry.index === index)).toBe(true);
    }
    expect(buildRows('partial', false, tarifa, NOW).every((row) => row.entry.category === 'partial')).toBe(true);
  });

  it('combines visible here with the type seen from the place', () => {
    const all = buildRows('all', false, tarifa, NOW);
    const visible = buildRows('all', true, tarifa, NOW);
    expect(visible.length).toBeGreaterThan(10);
    expect(visible.length).toBeLessThan(all.length);
    expect(visible.every((row) => row.circumstances?.visible)).toBe(true);
    for (const type of ['total', 'annular', 'partial'] as const) {
      const rows = buildRows(type, true, tarifa, NOW);
      expect(rows.every((row) => visibleMaximum(row.circumstances).kind === type)).toBe(true);
      expect(rows.length).toBe(visible.filter((row) => visibleMaximum(row.circumstances).kind === type).length);
    }
    // 2005-style hybrids: the local kind decides, so a hybrid seen as annular is not under Total.
    const hybridSeen = visible.filter((row) => row.entry.category === 'hybrid' && row.circumstances.kind === 'annular');
    for (const row of hybridSeen) {
      expect(buildRows('total', true, tarifa, NOW).some((r) => r.entry.index === row.entry.index)).toBe(false);
      expect(buildRows('annular', true, tarifa, NOW).some((r) => r.entry.index === row.entry.index)).toBe(true);
    }
  });

  it('hides an eclipse once it is over but keeps one in progress today', () => {
    const during = Date.parse('2027-08-02T09:30:00Z');
    expect(buildRows('all', false, tarifa, during).map((r) => eclipseId(r.entry.record))).toContain('2027-08-02');
    const after = Date.parse('2027-08-02T15:00:00Z');
    expect(buildRows('all', false, tarifa, after).map((r) => eclipseId(r.entry.record))).not.toContain('2027-08-02');
  });

  it('counts a visible eclipse as past from its last local contact', () => {
    // Over in Tarifa, within 4 hours of the global maximum.
    const over = Date.parse('2027-08-02T12:00:00Z');
    expect(buildRows('all', false, tarifa, over).map((r) => eclipseId(r.entry.record))).not.toContain('2027-08-02');
    const withPast = buildRows('all', false, tarifa, over, true);
    expect(withPast.find((r) => eclipseId(r.entry.record) === '2027-08-02').past).toBe(true);
    expect(eclipseId(withPast.find((r) => !r.past).entry.record)).not.toBe('2027-08-02');
  });
});

describe('EclipseList', () => {
  const radios = () => [...container.querySelectorAll<HTMLElement>('.eclipse-filters [role=radio]')];
  const radio = (label: string) => radios().find((r) => r.textContent === label);
  const visibleSwitch = () => container.querySelector<HTMLElement>('.eclipse-filters [role=switch]');

  it('starts on the next eclipse, without the past, with the shared controls', async () => {
    await show(<EclipseList location={tarifa} />);
    expect(radios().map((r) => r.textContent)).toEqual(['All', 'Total', 'Annular', 'Partial']);
    expect(container.querySelector('[role=radiogroup]')).not.toBeNull();
    expect(visibleSwitch().textContent).toBe('Visible here');
    expect(visibleSwitch().getAttribute('aria-checked')).toBe('false');
    const rows = container.querySelectorAll('.eclipse-row');
    expect(rows.length).toBe(buildRows('all', false, tarifa, NOW).length);
    expect(rows[0].parentElement.getAttribute('data-next')).toBe('');
    expect(rows[0].textContent).toContain('Next');
    expect(rows[0].textContent).toContain('Saturday 6 February 2027');
    expect(container.querySelector('.subtitle').textContent).toBe(tarifa.name);
    expect(text()).not.toContain('Saros');
  });

  it('filters by type and by visibility together, and shows the empty state', async () => {
    await show(<EclipseList location={tarifa} />);
    await act(async () => radio('Total').click());
    expect(radio('Total').getAttribute('aria-checked')).toBe('true');
    expect(radio('All').getAttribute('aria-checked')).toBe('false');
    expect(container.querySelectorAll('.eclipse-row').length).toBe(buildRows('total', false, tarifa, NOW).length);
    expect(container.querySelector('[data-next]').textContent).toContain('Monday 2 August 2027');

    await act(async () => visibleSwitch().click());
    expect(visibleSwitch().getAttribute('aria-checked')).toBe('true');
    expect(radio('Total').getAttribute('aria-checked')).toBe('true');
    const rows = [...container.querySelectorAll('.eclipse-row')];
    expect(rows.length).toBe(buildRows('total', true, tarifa, NOW).length);
    expect(rows.every((row) => row.textContent.includes('visible, total'))).toBe(true);

    // Same filters (Total, visible here) near the North Pole: no upcoming eclipse is total there.
    await show(<EclipseList location={{ ...tarifa, latitude: 89, longitude: 0 }} />);
    expect(container.querySelectorAll('.eclipse-row').length).toBe(0);
    expect(text()).toContain('No eclipse matches this filter.');
  });

  it('says when an eclipse is not visible and speaks Italian', async () => {
    await show(<EclipseList location={milan} />, 'it');
    expect(text()).toContain('Non visibile qui');
    expect(text()).toContain('Prossima');
    expect(radios().map((r) => r.textContent)).toEqual(['Tutte', 'Totali', 'Anulari', 'Parziali']);
    expect(visibleSwitch().textContent).toBe('Visibili qui');
    expect(text()).not.toContain('Saros');
  });
});

describe('EclipseList past and dates', () => {
  it('adds the past eclipses above the next one on demand', async () => {
    await show(<EclipseList location={tarifa} />);
    const upcoming = container.querySelectorAll('.eclipse-row').length;
    await act(async () => [...container.querySelectorAll<HTMLElement>('.eclipse-filters [role=switch]')][1].click());
    const rows = [...container.querySelectorAll('.eclipse-item')];
    const next = rows.findIndex((row) => row.hasAttribute('data-next'));
    expect(rows.length).toBe(upcoming + next);
    expect(rows[next].textContent).toContain('6 February 2027');
    expect(rows[0].textContent).toContain('years ago');
    expect(rows[next - 1].textContent).toMatch(/\d+ days ago/);
  });

  it('shows the date of the local maximum, not the catalog one', async () => {
    const anchorage = { ...tarifa, latitude: 61.22, longitude: -149.9, timezone: 'America/Anchorage' };
    await show(<EclipseList location={anchorage} />);
    expect(text()).toContain('11 June 2029');
    expect(text()).not.toContain('12 June 2029');
  });
});

describe('EclipseDetail', () => {
  it('shows kind, contacts with seconds, durations, magnitude and the safety notice', async () => {
    await show(<EclipseDetail id="2027-08-02" location={tarifa} />);
    expect(container.querySelector('h1').textContent).toBe('Total solar eclipse');
    expect(text()).toContain('Seen from hereTotal');
    const rows = [...container.querySelectorAll('.contact')];
    expect(rows.map((row) => row.querySelector('.contact-tag').textContent)).toEqual(['C1', 'C2', 'MAX', 'C3', 'C4']);
    expect(rows[0].querySelector('.contact-clock').textContent).toBe('09:40:45');
    expect(rows[2].querySelector('.contact-clock').textContent).toBe('10:47:19');
    expect(rows[4].querySelector('.contact-clock').textContent).toBe('12:00:36');
    expect(rows[1].textContent).toContain('Totality starts');
    expect(rows[0].textContent).toMatch(/Alt [+−]\d+\.\d°Az \d+° [A-Z]+/);
    expect(rows[0].textContent).toMatch(/in \d+ d \d+ h/);
    expect(text()).toContain('4 min 38 s');
    expect(text()).toContain('Magnitude');
    expect(text()).toContain('Obscuration');
    expect(text()).toContain('100.0%');
    expect(container.querySelector('.eclipse-safety').textContent).toContain('ISO 12312-2');
    expect(container.querySelector('.eclipse-safety').textContent).toContain('Only during totality');
    expect(container.querySelector('.badge-indicative')).toBeNull();
    expect(container.querySelector('.live-button')).toBeNull();
  });

  it('opens a past eclipse by its direct route', async () => {
    await show(<EclipseDetail id="2026-08-12" location={tarifa} />);
    expect(container.querySelector('h1').textContent).toBe('Total solar eclipse');
    expect(text()).not.toContain('Saros');
  });

  it('names a hybrid eclipse annular–total and explains it', async () => {
    await show(<EclipseDetail id="2031-11-14" location={tarifa} />);
    expect(container.querySelector('h1').textContent).toBe('Annular–total (hybrid) solar eclipse');
    expect(container.querySelector('.eclipse-hybrid-note').textContent).toContain('curvature of the Earth');
    await show(<EclipseDetail id="2031-11-14" location={tarifa} />, 'it');
    expect(container.querySelector('h1').textContent).toBe('Eclissi solare anulare-totale (ibrida)');
    expect(container.querySelector('.eclipse-hybrid-note').textContent).toContain('curvatura della Terra');
    expect(text()).not.toContain('Saros');
    await show(<EclipseDetail id="2027-08-02" location={tarifa} />);
    expect(container.querySelector('.eclipse-hybrid-note')).toBeNull();
  });

  it('writes the day offset when a contact falls on another local date', async () => {
    await show(<EclipseDetail id="2027-08-02" location={kiritimati} />);
    const last = container.querySelectorAll('.contact')[4];
    expect(last.querySelector('.contact-clock').textContent).toBe('00:00:36');
    expect(last.querySelector('.time-offset').textContent).toBe('+1 d');
    expect(container.querySelectorAll('.contact')[0].querySelector('.time-offset')).toBeNull();
  });

  it('marks the contacts with the Sun below the horizon as not visible', async () => {
    await show(<EclipseDetail id="2003-05-31" location={milan} />);
    const rows = [...container.querySelectorAll('.contact')];
    expect(rows[0].textContent).toContain('Not visible');
    expect(rows.at(-1).textContent).not.toContain('Not visible');
    expect(rows[0].querySelector('.contact-clock').textContent).toMatch(/^\d\d:\d\d:\d\d$/);
  });

  it('is honest about an eclipse the place does not see, and about unknown ones', async () => {
    await show(<EclipseDetail id="2027-02-06" location={milan} />);
    expect(text()).toContain('Not visible');
    expect(container.querySelector('.contacts')).toBeNull();
    await show(<EclipseDetail id="2031-01-01" location={milan} />);
    expect(text()).toContain('Eclipse not found');
  });

  describe('magnetic north', () => {
    beforeEach(() => settingsStore.update({ north: 'magnetic' }));
    afterEach(() => settingsStore.update({ ...defaultSettings }));
    const flush = () => act(() => vi.dynamicImportSettled());

    it('uses the declination of the eclipse day while the model covers it', async () => {
      await show(<EclipseDetail id="2027-08-02" location={tarifa} />);
      await flush();
      expect(text()).toContain('from magnetic north');
      expect(container.querySelector('.notice')).toBeNull();
    });

    it('falls back to true north with a notice for an eclipse after the model validity', async () => {
      const later = buildRows('all', true, tarifa, NOW).find((row) => row.entry.record.year >= 2031);
      await show(<EclipseDetail id={eclipseId(later.entry.record)} location={tarifa} />);
      await flush();
      expect(text()).toContain('from true north');
      expect(container.querySelector('.notice')?.textContent).toContain('true north instead of magnetic north');
    });
  });

  it('flags far eclipses as indicative', async () => {
    const far = getCatalog()
      .list()
      .find((e) => e.record.year >= 2160 && getCatalog().isVisible(e.index, tarifa));
    await show(<EclipseDetail id={eclipseId(far.record)} location={tarifa} />);
    expect(container.querySelector('.badge-indicative').textContent).toMatch(/^Times are indicative, ±\d+ s$/);
  });

  it('follows the clock: countdown, current obscuration and the live button', async () => {
    vi.setSystemTime(Date.parse('2027-08-02T08:00:00Z'));
    await show(<EclipseDetail id="2027-08-02" location={tarifa} />);
    expect(container.querySelector('.eclipse-progress')).not.toBeNull();
    expect(container.querySelector('.live-button').textContent).toBe('Eclipse in progress');
    const rows = [...container.querySelectorAll('.contact')];
    expect(rows[0].textContent).toContain('ago');
    expect(rows[1].textContent).toMatch(/in 45 min/);
    expect(rows[1].className).toContain('contact-next');
    expect(container.querySelector('.eclipse-progress').textContent).toContain('Partial phase');
  });

  it('offers the live screen on the day before the first contact only', async () => {
    vi.setSystemTime(Date.parse('2027-08-02T05:00:00Z'));
    await show(<EclipseDetail id="2027-08-02" location={tarifa} />);
    expect(container.querySelector('.live-button')).not.toBeNull();
    expect(container.querySelector('.eclipse-progress')).toBeNull();
  });
});

describe('EclipseTile', () => {
  it('shows the next eclipse with its countdown', async () => {
    await show(<EclipseTile location={tarifa} />);
    expect(text()).toContain('Solar Eclipses');
    expect(text()).toContain('Annular solar eclipse');
    expect(text()).toContain('Sat 6 Feb 2027');
    expect(text()).toMatch(/in \d+ d \d+ h/);
    expect(container.querySelector('.eclipse-card-live')).toBeNull();
  });

  it('highlights an eclipse in progress with the current obscuration', async () => {
    vi.setSystemTime(Date.parse('2027-08-02T08:47:00Z'));
    await show(<EclipseTile location={tarifa} />);
    expect(container.querySelector('.eclipse-card-live')).not.toBeNull();
    expect(text()).toContain('In progress');
    expect(text()).toMatch(/9\d\.\d%|100\.0%/);
  });

  it('has an empty state after the last eclipse of the catalog', async () => {
    vi.setSystemTime(Date.parse('2201-01-01T00:00:00Z'));
    await show(<EclipseTile location={tarifa} />);
    expect(text()).toContain('No eclipse visible here until 2200');
  });

  it('opens the list from the header and the detail from the body', async () => {
    await show(<EclipseTile location={tarifa} />);
    await act(async () => container.querySelector<HTMLElement>('.card-head').click());
    expect(location.hash).toBe('#eclipses');
    await act(async () => container.querySelector<HTMLElement>('.eclipse-tile-body').click());
    expect(location.hash).toBe('#eclipses/2027-02-06');
  });
});

describe('Sun below the horizon', () => {
  const hidden: Location = { ...tarifa, name: 'Ocean', latitude: -16, longitude: 100, timezone: 'UTC' };

  it('lists what is seen at sunset, not the geometric maximum', async () => {
    await show(<EclipseList location={milan} />);
    const row = [...container.querySelectorAll('.eclipse-row')].find((r) => r.textContent.includes('26 January 2028'));
    expect(row.textContent).toMatch(/visible, partial · \d\d\.\d% at sunset/);
    expect(buildRows('total', true, hidden, NOW).map((r) => eclipseId(r.entry.record))).not.toContain('2027-08-02');
    expect(buildRows('partial', true, hidden, NOW).map((r) => eclipseId(r.entry.record))).toContain('2027-08-02');
  });

  it('explains a hidden totality in the detail, without the advice to remove the filter', async () => {
    await show(<EclipseDetail id="2027-08-02" location={hidden} />);
    expect(text()).toContain('Seen from herePartial');
    expect(text()).toContain('Here totality happens with the Sun below the horizon');
    expect(text()).toContain('The maximum (100.0%) happens with the Sun below the horizon.');
    expect(text()).toContain('At sunset');
    expect(text()).not.toContain('No central phase here');
    expect(container.querySelector('.eclipse-safety').textContent).not.toContain('Only during totality');
  });

  it('says so on the tile instead of a growing percentage', async () => {
    // Milan, after sunset and before the last contact.
    vi.setSystemTime(Date.parse('2028-01-26T16:50:00Z'));
    await show(<EclipseTile location={milan} />);
    expect(text()).toContain('Sun below the horizon');
    expect(text()).not.toContain('In progress');
    expect(container.querySelector('.eclipse-card-live')).toBeNull();
  });
});
