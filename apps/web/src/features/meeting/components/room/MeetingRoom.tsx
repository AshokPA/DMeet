import { useEffect } from 'react';
import { useMeeting, useMeetingState } from '@dmeet/react';
import { useNotifier } from '@dmeet/shared';
import { SettingsDialog } from '@/components/settings/SettingsDialog';
import { useMeetingNotifications } from '@dmeet/shared';
import { useRunAction } from '@dmeet/shared';
import { useRoomUi } from '@dmeet/shared';
import { SidePanel } from '../panels/SidePanel';
import { ReconnectingBanner } from '../status/ReconnectingBanner';
import { ControlBar } from './ControlBar';
import { EndMeetingDialog } from './EndMeetingDialog';
import { RemoteAudio } from './RemoteAudio';
import { VideoStage } from './VideoStage';

/** The in-call screen. */
export function MeetingRoom() {
  const meeting = useMeeting();
  const state = useMeetingState();
  const run = useRunAction();
  const notifier = useNotifier();
  const settingsOpen = useRoomUi((s) => s.settingsOpen);
  const setSettingsOpen = useRoomUi((s) => s.setSettingsOpen);
  useMeetingNotifications();

  // Fresh UI state for every call; call toasts don't outlive the call.
  useEffect(
    () => () => {
      useRoomUi.getState().reset();
      notifier.dismiss();
    },
    [notifier],
  );

  const onDeviceChange = (kind: 'microphoneId' | 'cameraId' | 'speakerId', id: string) => {
    if (!id) return; // "Default" applies on the next join
    if (kind === 'microphoneId') void run(() => meeting.switchMicrophone(id));
    if (kind === 'cameraId' && meeting.isCameraEnabled) {
      void run(() => meeting.switchCamera(id));
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-canvas" data-testid="meeting-room">
      {state === 'reconnecting' && <ReconnectingBanner />}
      <div className="flex min-h-0 flex-1 gap-3 p-3 pb-0">
        <VideoStage className="flex-1" />
        <SidePanel />
      </div>
      <ControlBar />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onDeviceChange={onDeviceChange} />
      <EndMeetingDialog />
      <RemoteAudio />
    </div>
  );
}
