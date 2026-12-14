import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { ArrowRight, Check, KeyRound, Link2, LogIn, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NO_BACKGROUND, useAuth, useErrorDetails, useNotifier, type MeetingAccess } from '@dmeet/shared';
import { DMeet, type JoinOptions } from '@dmeet/core';
import { useMeeting } from '@dmeet/react';
import { Badge, Button, buttonStyles, Card, ErrorReference, IconButton, TextField, Typography } from '@/components/ui';
import { AppHeader } from '@/components/layout/AppHeader';
import { DeviceSelect } from '@/components/settings/DeviceSelect';
import { SettingsDialog } from '@/components/settings/SettingsDialog';
import { useCopy } from '@/hooks/use-copy';
import { shareLink } from '@/lib/links';
import { usePreferences } from '@dmeet/shared';
import { useAudioLevel } from '../../hooks/use-audio-level';
import { useCameraPreview } from '../../hooks/use-camera-preview';
import { LazyBackgroundPicker } from '../../effects/LazyBackgroundPicker';
import { usePrepareVideoEffects, useResolvedBackground, useVideoEffectsSupport } from '../../effects/use-video-effects';
import { PreviewTile } from './PreviewTile';

export interface PreJoinScreenProps {
  /** The meeting preview and join ticket (useMeetingAccess). */
  access: MeetingAccess;
  joining: boolean;
  error: unknown;
  onJoin: (options: JoinOptions) => void;
}

/** "Ready to join?": camera preview, device choice and your name. */
export function PreJoinScreen({ access, joining, error, onJoin }: PreJoinScreenProps) {
  const { t } = useTranslation();
  const notifier = useNotifier();
  const errorDetails = useErrorDetails();
  const meeting = useMeeting();
  const prefs = usePreferences();
  const me = useAuth((s) => s.me);
  const location = useLocation();
  const [name, setName] = useState(prefs.displayName || me?.user.displayName || '');
  const [passcode, setPasscode] = useState('');
  const [accessError, setAccessError] = useState<unknown>(null);
  const [preparing, setPreparing] = useState(false);
  const [queued, setQueued] = useState(false);
  const { preview } = access;
  // Company meetings use the account name of signed-in people.
  const accountName = preview && me ? me.user.displayName : null;
  const needsSignIn = !!preview && preview.signInRequired && !access.signedIn;
  const showPasscode = !!preview?.passcodeRequired && !needsSignIn;
  const busy = joining || preparing;
  const [nameError, setNameError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { copy, copied } = useCopy();
  const supported = DMeet.isSupported();

  // Background effects: the saved choice runs in the preview, and the engine warms up here (first use
  // takes a few seconds) so the meeting starts with the effect already on.
  const [effectsOpen, setEffectsOpen] = useState(false);
  const effectsSupport = useVideoEffectsSupport();
  const background = useResolvedBackground();
  const prepare = usePrepareVideoEffects(effectsOpen || background.choice.kind !== 'none');
  const showEffects = !!effectsSupport.data && effectsSupport.data.reason !== 'no-engine';

  // Release the devices while joining so the meeting can take them.
  const camera = useCameraPreview(prefs.cameraEnabled && !joining, prefs.cameraId, background, () => {
    // Fail closed, as in the meeting: the camera goes off and the choice is cleared.
    prefs.setVideoEffect(NO_BACKGROUND);
    prefs.setCameraEnabled(false);
  });
  const mic = useAudioLevel(prefs.micEnabled && !joining, prefs.microphoneId);

  const join = async () => {
    const displayName = (accountName ?? name).trim();
    setAccessError(null);
    setPreparing(true);
    try {
      // Ask the API for a join ticket first, while the camera preview still runs.
      const ticket = await access.prepare({ displayName, passcode });
      if (!accountName) prefs.setDisplayName(displayName);
      // Free the camera and mic first: some devices can't be opened twice.
      camera.release();
      mic.release();
      onJoin({
        displayName: ticket.displayName,
        token: ticket.token,
        audio: prefs.microphoneId ? { deviceId: prefs.microphoneId } : true,
        video: prefs.cameraId ? { deviceId: prefs.cameraId } : true,
        micMuted: !prefs.micEnabled || !!ticket.settings?.muteOnEntry,
        cameraOff: !prefs.cameraEnabled || !!ticket.settings?.videoOffOnEntry,
        videoEffect: background.effect,
      });
    } catch (err) {
      setAccessError(err);
    } finally {
      setPreparing(false);
    }
  };

  // A click before we know what the meeting needs runs once that is known.
  useEffect(() => {
    if (queued && !access.loading) {
      setQueued(false);
      if (!needsSignIn) void join();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, access.loading]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!(accountName ?? name).trim()) return setNameError(t('prejoin.nameRequired'));
    if (access.loading) return setQueued(true);
    void join();
  };

  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="animate-enter space-y-4">
          <PreviewTile
            name={name}
            stream={camera.stream}
            starting={camera.starting}
            micEnabled={prefs.micEnabled}
            cameraEnabled={prefs.cameraEnabled}
            micLevel={mic.level}
            onToggleMic={() => prefs.setMicEnabled(!prefs.micEnabled)}
            onToggleCamera={() => prefs.setCameraEnabled(!prefs.cameraEnabled)}
            onOpenSettings={() => setSettingsOpen(true)}
            applyingEffect={camera.applying}
            effectsOpen={effectsOpen}
            onToggleEffects={showEffects ? () => setEffectsOpen((o) => !o) : undefined}
          />
          {background.unavailable && (
            <Typography variant="body-sm" role="status" className="block rounded-xl bg-warning/15 px-3 py-2" data-testid="effects-saved-unavailable">
              {t('effects.savedUnavailable')}
            </Typography>
          )}
          {effectsOpen && showEffects && (
            <Card className="animate-enter p-4" data-testid="effects-panel">
              <div className="mb-3 flex items-center justify-between gap-2">
                <Typography variant="title">{t('effects.title')}</Typography>
                <IconButton icon={X} label={t('common.close')} size="sm" onClick={() => setEffectsOpen(false)} />
              </div>
              <LazyBackgroundPicker value={prefs.videoEffect} onChange={prefs.setVideoEffect} preparing={prepare.isFetching || camera.applying} />
            </Card>
          )}
          {!!camera.error && (
            <div role="alert" data-testid="preview-error">
              <Typography variant="caption" tone="danger" className="block">
                {errorDetails(camera.error).message}
              </Typography>
              <ErrorReference reference={errorDetails(camera.error).reference} />
            </div>
          )}
          <div className="hidden gap-3 sm:grid sm:grid-cols-2">
            <DeviceSelect kind="microphone" hideLabel value={prefs.microphoneId} onValueChange={(id) => prefs.setDevice('microphoneId', id)} />
            <DeviceSelect kind="camera" hideLabel value={prefs.cameraId} onValueChange={(id) => prefs.setDevice('cameraId', id)} />
          </div>
        </section>

        <section className="animate-enter space-y-6 [animation-delay:100ms]">
          <div className="space-y-2">
            {preview && (
              <div className="flex flex-wrap items-center gap-2" data-testid="meeting-preview">
                <Typography variant="title" dir="auto">
                  {preview.title}
                </Typography>
                <Badge dir="auto">{preview.orgName}</Badge>
                {preview.isHost && <Badge tone="primary">{t('roles.host')}</Badge>}
              </div>
            )}
            <Typography variant="h1">{t('prejoin.title')}</Typography>
            <div className="flex items-center gap-1">
              <Typography variant="description" dir="auto">
                {t('prejoin.meetingCode', { code: meeting.id })}
              </Typography>
              <Button
                variant="link"
                size="sm"
                startIcon={copied ? Check : Link2}
                className="ms-2"
                onClick={() => void copy(shareLink(meeting.id)).then(() => notifier.success(t('prejoin.linkCopied')))}
              >
                {copied ? t('common.copied') : t('prejoin.copyLink')}
              </Button>
            </div>
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <TextField
              label={t('prejoin.nameLabel')}
              placeholder={t('prejoin.namePlaceholder')}
              value={accountName ?? name}
              readOnly={!!accountName}
              hint={accountName ? t('meetingAccess.nameFromAccount', { name: accountName }) : undefined}
              maxLength={40}
              autoFocus
              autoComplete="name"
              disabled={busy}
              error={nameError}
              data-testid="display-name"
              onChange={(e) => {
                setName(e.target.value);
                setNameError('');
              }}
            />
            {showPasscode && (
              <TextField
                label={t('meetingAccess.passcode')}
                placeholder={t('meetingAccess.passcodePlaceholder')}
                startIcon={KeyRound}
                value={passcode}
                maxLength={20}
                autoComplete="off"
                disabled={busy}
                dir="ltr"
                data-testid="meeting-passcode-input"
                onChange={(e) => setPasscode(e.target.value)}
              />
            )}
            {needsSignIn && (
              <div className="space-y-3 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-soft-fg" data-testid="sign-in-required">
                <p>{preview.companyOnly ? t('meetingAccess.companyOnly', { org: preview.orgName }) : t('meetingAccess.signInToJoin')}</p>
                <Link to="/login" search={{ redirect: location.href }} className={buttonStyles({ size: 'sm' })}>
                  <LogIn className="size-4 rtl:-scale-x-100" aria-hidden />
                  {t('auth.signIn')}
                </Link>
              </div>
            )}
            {!!accessError && (
              <div role="alert" className="space-y-1 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-fg" data-testid="access-error">
                <div>{errorDetails(accessError).message}</div>
                <ErrorReference reference={errorDetails(accessError).reference} onDanger />
              </div>
            )}
            {!!error && (
              <div role="alert" className="space-y-1 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-fg" data-testid="join-error">
                <div>{errorDetails(error).message}</div>
                <ErrorReference reference={errorDetails(error).reference} onDanger />
              </div>
            )}
            {!supported && (
              <div role="alert" className="rounded-xl bg-warning/15 px-4 py-3 text-sm text-fg">
                {t('prejoin.notSupported')}
              </div>
            )}
            <Button type="submit" size="lg" fullWidth endIcon={ArrowRight} loading={busy || queued} disabled={!supported || needsSignIn} data-testid="join-button">
              {busy ? t('prejoin.joining') : t('prejoin.join')}
            </Button>
          </form>
        </section>
      </main>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
