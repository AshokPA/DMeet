import type { ChangeEvent, ReactNode } from 'react';
import { Ban, Check, Droplet, Droplets, ImagePlus, X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NO_BACKGROUND, UPLOAD_LIMITS, backgroundKey, checkBackgroundUpload, useNotifier, useRunAction, type BackgroundChoice } from '@dmeet/shared';
import type { VideoEffectsUnsupportedReason } from '@dmeet/core';
import { Badge, Description, IconButton, Spinner, Typography } from '@/components/ui';
import { cn } from '@/lib/cn';
import { PRESET_IMAGES, useAddBackground, useBackgroundUploads, useRemoveBackground, useVideoEffectsSupport } from './use-video-effects';

export interface BackgroundPickerProps {
  value: BackgroundChoice;
  onChange: (choice: BackgroundChoice) => void;
  /** The engine is warming up (first use): shows "Getting your background ready". */
  preparing?: boolean;
  className?: string;
}

const UNSUPPORTED = {
  'no-webgl2': 'effects.unsupported.noWebgl2',
  'software-renderer': 'effects.unsupported.softwareRenderer',
  'no-worker': 'effects.unsupported.noWorker',
  'no-wasm': 'effects.unsupported.noWasm',
  'blocked-by-csp': 'effects.unsupported.blockedByCsp',
  'mobile-browser': 'effects.unsupported.mobileBrowser',
  'no-engine': 'effects.unsupported.noEngine',
} as const satisfies Record<VideoEffectsUnsupportedReason, string>;

/** The grid of backgrounds: none, two blurs, DMeet's pictures and your uploads (kept on this device). */
export function BackgroundPicker({ value, onChange, preparing, className }: BackgroundPickerProps) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const run = useRunAction();
  const support = useVideoEffectsSupport();
  const uploads = useBackgroundUploads();
  const add = useAddBackground();
  const remove = useRemoveBackground();
  const selected = backgroundKey(value);

  if (support.isPending) {
    return (
      <div className={cn('flex justify-center py-8', className)}>
        <Spinner />
      </div>
    );
  }
  if (!support.data?.supported) {
    const reason = support.data?.reason ?? 'no-engine';
    return (
      <div className={cn('rounded-2xl bg-surface-muted p-4', className)} data-testid="effects-unsupported" data-reason={reason}>
        <Typography variant="label" className="block">
          {t('effects.unsupportedTitle')}
        </Typography>
        <Description className="mt-1">{t(UNSUPPORTED[reason])}</Description>
      </div>
    );
  }

  const stored = uploads.data ?? [];
  const pick = (choice: BackgroundChoice) => onChange(choice);

  const upload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // the same file can be picked again after removing it
    if (!file) return;
    const problem = checkBackgroundUpload({ type: file.type, size: file.size, stored: stored.length });
    if (problem) return notifier.error(t(problem, { maxMb: UPLOAD_LIMITS.maxMb, max: UPLOAD_LIMITS.maxStored }));
    void run(async () => pick({ kind: 'upload', id: await add.mutateAsync(file) }));
  };

  const removeUpload = (id: string) => {
    if (value.kind === 'upload' && value.id === id) pick(NO_BACKGROUND);
    void run(() => remove.mutateAsync(id));
  };

  let index = 0;
  const tile = (choice: BackgroundChoice, label: string, content: ReactNode, extra?: ReactNode) => {
    const key = backgroundKey(choice);
    const isSelected = key === selected;
    return (
      <li key={key} className="relative animate-enter" style={{ animationDelay: `${index++ * 25}ms` }}>
        <button
          type="button"
          aria-pressed={isSelected}
          aria-label={label}
          title={label}
          data-testid="effect-option"
          data-effect={key}
          onClick={() => pick(choice)}
          className={cn(
            'relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl bg-surface-muted text-fg-muted transition',
            'hover:ring-2 hover:ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            isSelected && 'ring-2 ring-primary hover:ring-primary',
          )}
        >
          {content}
          {isSelected && (
            <Badge data-testid="effect-selected" className="absolute end-1.5 top-1.5 size-5 justify-center bg-accent p-0 text-white">
              <Check aria-hidden strokeWidth={3} />
            </Badge>
          )}
        </button>
        {extra}
      </li>
    );
  };
  const iconTile = (choice: BackgroundChoice, label: string, Icon: LucideIcon) =>
    tile(
      choice,
      label,
      <span className="flex flex-col items-center gap-1 px-1">
        <Icon aria-hidden className="size-5" />
        <Typography variant="caption" tone="inherit" truncate className="max-w-full">
          {label}
        </Typography>
      </span>,
    );

  return (
    <div className={cn('relative space-y-3', className)} data-testid="effects-picker">
      {preparing && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-primary-soft px-3 py-2 text-primary-soft-fg" data-testid="effects-preparing">
          <Spinner className="size-4" />
          <Typography variant="body-sm" tone="inherit">
            {t('effects.preparing')}
          </Typography>
        </div>
      )}
      <ul className="grid grid-cols-3 gap-2" aria-label={t('effects.title')}>
        {iconTile(NO_BACKGROUND, t('effects.none'), Ban)}
        {iconTile({ kind: 'blur', level: 'soft' }, t('effects.blurSoft'), Droplet)}
        {iconTile({ kind: 'blur', level: 'full' }, t('effects.blurFull'), Droplets)}
        {PRESET_IMAGES.map((p) =>
          tile({ kind: 'preset', id: p.id }, t(p.altKey), p.thumbnail ? <img src={p.thumbnail} alt="" className="size-full object-cover" draggable={false} /> : null),
        )}
        {stored.map((u, i) =>
          tile(
            { kind: 'upload', id: u.id },
            t('effects.uploaded', { n: i + 1 }),
            <img src={u.thumbnailUrl} alt="" className="size-full object-cover" draggable={false} />,
            <IconButton
              icon={X}
              label={t('effects.remove')}
              tooltip={false}
              size="sm"
              data-testid="effect-remove"
              className="absolute -end-1.5 -top-1.5 size-6 min-w-6 rounded-full border-2 border-surface bg-fg p-0 text-canvas hover:bg-fg/80 [&_svg]:size-3.5"
              onClick={() => removeUpload(u.id)}
            />,
          ),
        )}
        {stored.length < UPLOAD_LIMITS.maxStored && (
          <li className="animate-enter" style={{ animationDelay: `${index * 25}ms` }}>
            <label
              className={cn(
                'flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-border px-1 text-fg-muted transition',
                'hover:border-primary hover:text-primary focus-within:ring-2 focus-within:ring-primary',
              )}
            >
              {add.isPending ? <Spinner className="size-5" /> : <ImagePlus aria-hidden className="size-5" />}
              <Typography variant="caption" tone="inherit" truncate className="max-w-full">
                {t('effects.upload')}
              </Typography>
              <input type="file" accept={UPLOAD_LIMITS.types.join(',')} className="sr-only" data-testid="effects-upload" disabled={add.isPending} onChange={upload} />
            </label>
          </li>
        )}
      </ul>
      <Description>{t('effects.uploadHint', { maxMb: UPLOAD_LIMITS.maxMb })}</Description>
    </div>
  );
}

export default BackgroundPicker;
