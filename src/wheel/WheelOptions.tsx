import type { HubData, NorthMode, WheelOptions as Options } from '../app/types';
import { OptionList, Section, Segmented, Toggle } from '../components/Controls';
import { useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';

const HUBS: HubData[] = ['position', 'shadow', 'transition', 'none'];
const NORTHS: NorthMode[] = ['true', 'magnetic'];

/**
 * The wheel options as two cards: what the centre shows (a list with descriptions), and the display and calculation options. Used by the wheel
 * detail screen and by the Settings tab, so labels and descriptions exist once. Each option explains itself with a
 * short muted line; the segmented controls describe the selected choice.
 */
export function WheelOptions(props: { options: Options; onChange: (change: Partial<Options>) => void }) {
  const t = useT();
  const { options, onChange } = props;
  return (
    <>
      <Section title={t('options.centre.title')}>
        <p class="muted wheel-lead">{t('options.centre.desc')}</p>
        <OptionList<HubData>
          label={t('options.centre.title')}
          value={options.hub}
          options={HUBS.map((hub) => ({
            value: hub,
            label: t(`options.hub.${hub}` as TranslationKey),
            hint: t(`options.hub.${hub}Hint` as TranslationKey),
          }))}
          onChange={(hub) => onChange({ hub })}
        />
      </Section>
      <Section title={t('options.title')}>
        <Toggle
          label={t('options.arcs')}
          hint={t('options.arcsHint')}
          checked={options.showMagicLight}
          onChange={(showMagicLight) => onChange({ showMagicLight })}
        />
        <Segmented<NorthMode>
          label={t('options.north')}
          value={options.north}
          hint={t(`options.north.${options.north}Hint` as TranslationKey)}
          options={NORTHS.map((north) => ({ value: north, label: t(`options.north.${north}` as TranslationKey) }))}
          onChange={(north) => onChange({ north })}
        />
        <Toggle
          label={t('options.altitude')}
          hint={t('options.altitudeHint')}
          checked={options.elevationCorrection}
          onChange={(elevationCorrection) => onChange({ elevationCorrection })}
        />
      </Section>
    </>
  );
}
