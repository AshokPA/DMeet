/**
 * Platform-agnostic DMeet app logic. Used unchanged by the web app, the
 * desktop app (Electron) and the React Native app. Rules: no DOM, no
 * react-native imports; platform features come in through adapters
 * (Notifier, setPersistStorage).
 */

// Notifications: each platform provides the UI
export { NotifierProvider, useNotifier, type Notifier, type NotifyOptions, type ErrorReference } from './notify/notifier';

// Account and API (the platform passes the base URL)
export { createApi, ApiProvider, useApi, useAuth, useCan, useIsOwner, type AppApi, type AuthState, type AuthStatus } from './auth/auth';
export { ApiError } from '@dmeet/api-client';

// Server data (TanStack Query hooks over the DMeet API; the app provides the QueryClient)
export * from './data/queries';
export * from './data/company-queries';

// State
export { usePreferences, resolveTheme, type PreferencesState, type ThemePreference, type DeviceKind } from './stores/preferences';
export { useRoomUi, type RoomPanel, type FloatingReaction } from './stores/room-ui';
export { setPersistStorage } from './stores/storage';

// Meeting helpers
export { isValidMeetingCode, parseMeetingCode, meetingLink, REACTIONS } from './lib/meeting-code';
export { galleryLayout } from './lib/gallery-layout';
export {
  stageLayout,
  GALLERY_MAX,
  AUTO_MIN_TILE_WIDTH,
  type LayoutChoice,
  type StageItem,
  type StageSource,
  type StageReason,
  type StageInput,
  type StageLayout,
} from './lib/stage-layout';
export { nextStageSpeaker, INITIAL_SPEAKER, CONFIRM_MS, MIN_HOLD_MS, type SpeakerState, type SpeakerInput } from './lib/stage-speaker';
export { videoQualityFor } from './lib/video-quality';
export {
  BACKGROUND_PRESETS,
  UPLOAD_LIMITS,
  BLUR_STRENGTH,
  NO_BACKGROUND,
  checkBackgroundUpload,
  toVideoEffect,
  backgroundKey,
  parseBackgroundChoice,
  type BackgroundChoice,
  type BackgroundImages,
  type PresetId,
  type UploadProblem,
} from './lib/background-effects';
export { portalPages, PORTAL_PAGES, type PortalPage } from './lib/portal-access';
export { roleLabel, membershipLabel, BUILT_IN_ROLE_LABELS } from './lib/role-label';
export { meetingPermissions, type MeetingPermissions } from './lib/meeting-permissions';

// Hooks
export {
  useMeetingNotifications,
  CHAT_NOTIFICATION_ID,
  CHAT_BLOCK_NOTIFICATION_ID,
  MIC_LOCKED_NOTIFICATION_ID,
  VIDEO_EFFECT_NOTIFICATION_ID,
  VIDEO_REQUEST_NOTIFICATION_ID,
} from './hooks/use-meeting-notifications';
export { useRunAction } from './hooks/use-run-action';
export { useVideoQualityHint } from './hooks/use-video-quality-hint';
export { useStageLayout } from './hooks/use-stage-layout';
export { useStageSpeaker } from './hooks/use-stage-speaker';
export { useErrorMessage } from './hooks/use-error-message';
export { useErrorDetails, errorReference, type ErrorDetails } from './hooks/use-error-details';
export { useFormat } from './hooks/use-format';
export { useSyncLanguage } from './hooks/use-sync-language';
export { useNow } from './hooks/use-now';
export { useDebouncedValue } from './hooks/use-debounced-value';
export { useMeetingAccess, accessStatus, type MeetingAccess, type JoinAccess, type AccessStatus, type PreviewResult } from './hooks/use-meeting-access';
