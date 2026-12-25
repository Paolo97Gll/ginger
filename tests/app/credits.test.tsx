// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import { credits } from '../../src/app/credits';
import CreditsScreen from '../../src/app/CreditsScreen';
import { parseHash } from '../../src/app/nav';
import { I18nProvider } from '../../src/i18n';

const host = document.createElement('div');

afterEach(() => render(null, host));

describe('credits route', () => {
  it('parses #settings/credits and ignores it elsewhere', () => {
    expect(parseHash('#settings/credits')).toEqual({ tab: 'settings', detail: 'credits' });
    expect(parseHash('#settings')).toEqual({ tab: 'settings' });
    expect(parseHash('#today/credits')).toEqual({ tab: 'today' });
  });
});

describe('credits data', () => {
  it('never has an empty field', () => {
    credits.forEach((credit) => {
      expect(credit.author.trim()).not.toBe('');
      expect(credit.license.trim()).not.toBe('');
    });
  });
});

describe('CreditsScreen', () => {
  it('lists every source with an external link', async () => {
    await act(() =>
      render(
        <I18nProvider language="en">
          <CreditsScreen />
        </I18nProvider>,
        host,
      ),
    );
    const links = [...host.querySelectorAll<HTMLAnchorElement>('a.credit-name')];
    expect(links).toHaveLength(credits.length + 1);
    credits.forEach((credit, i) => {
      expect(links[i].textContent).toBe(credit.name);
      expect(links[i].getAttribute('href')).toBe(credit.url);
      expect(links[i].getAttribute('target')).toBe('_blank');
      expect(links[i].getAttribute('rel')).toBe('noopener noreferrer');
    });
    const licenses = links[credits.length];
    expect(licenses.textContent).toBe('Full licence texts of fonts and map library');
    expect(licenses.getAttribute('href')).toBe('/THIRD-PARTY-LICENSES.txt');
    expect(licenses.getAttribute('target')).toBe('_blank');
    expect(licenses.getAttribute('rel')).toBe('noopener noreferrer');
    expect(host.textContent).toContain('MIT');
    expect(host.querySelector('.detail-back')).toBeTruthy();
  });
});
