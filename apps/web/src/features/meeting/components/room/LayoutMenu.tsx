import { Grid2x2, LayoutDashboard, SquareUserRound, WandSparkles, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePreferences, type LayoutChoice } from '@dmeet/shared';
import { IconButton, Menu, MenuItem, Popover } from '@/components/ui';

const CHOICES: { value: LayoutChoice; icon: LucideIcon }[] = [
  { value: 'gallery', icon: Grid2x2 },
  { value: 'speaker', icon: SquareUserRound },
  { value: 'auto', icon: WandSparkles },
];

/** Gallery, Speaker and Auto as radio items. Remembered on this device (usePreferences). */
export function LayoutChoices({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const layout = usePreferences((s) => s.layout);
  const setLayout = usePreferences((s) => s.setLayout);
  return (
    <>
      {CHOICES.map(({ value, icon }) => (
        <MenuItem
          key={value}
          icon={icon}
          label={t(`layout.${value}`)}
          description={t(`layout.${value}Hint`)}
          checked={layout === value}
          data-testid={`layout-${value}`}
          onSelect={() => {
            close();
            setLayout(value);
          }}
        />
      ))}
    </>
  );
}

/** Desktop: the Layout button in the control bar. */
export function LayoutButton() {
  const { t } = useTranslation();
  return (
    <Popover
      side="top"
      align="end"
      trigger={({ open, toggle }) => (
        <IconButton
          icon={LayoutDashboard}
          label={t('controls.layout')}
          tooltip={!open}
          size="lg"
          variant={open ? 'soft' : 'ghost'}
          aria-expanded={open}
          aria-haspopup="menu"
          data-testid="control-layout"
          onClick={toggle}
        />
      )}
    >
      {({ close }) => (
        <Menu label={t('controls.layout')}>
          <LayoutChoices close={close} />
        </Menu>
      )}
    </Popover>
  );
}
