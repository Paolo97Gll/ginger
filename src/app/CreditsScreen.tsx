import { icons } from '../components/Icons';
import { useT } from '../i18n';
import { credits } from './credits';
import { goBackTo } from './nav';

/** Credits screen (`#settings/credits`): sources, authors and licences; links open only on tap. */
export default function CreditsScreen() {
  const t = useT();
  return (
    <div class="detail credits">
      <header class="detail-head">
        <button class="icon-btn detail-back" aria-label={t('credits.back')} onClick={() => goBackTo('#settings')}>
          {icons.prev}
        </button>
        <div class="detail-title">
          <h1 class="title">{t('settings.credits')}</h1>
          <p class="subtitle">{t('credits.subtitle')}</p>
        </div>
      </header>

      <section class="card">
        <ul class="credit-list">
          {credits.map((credit) => (
            <li class="credit-row" key={credit.name}>
              <a class="credit-name" href={credit.url} target="_blank" rel="noopener noreferrer">
                {credit.name}
              </a>
              <p class="setting-hint">{t(credit.usedFor)}</p>
              <p class="setting-hint">{[credit.author, credit.license].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
          <li class="credit-row">
            <a class="credit-name" href="/THIRD-PARTY-LICENSES.txt" target="_blank" rel="noopener noreferrer">
              {t('credits.licenses')}
            </a>
          </li>
        </ul>
        <p class="setting-hint">{t('credits.dataNote')}</p>
        <p class="setting-hint">{t('credits.own')}</p>
      </section>
    </div>
  );
}
