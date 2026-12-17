import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  resolveMeetingSettings,
  type ChangePasswordRequest,
  type CreateMeetingRequest,
  type InviteRequest,
  type MeetingDto,
  type MeetingSettings,
  type MeetingSettingsPatch,
  type MeetingView,
  type OrgDto,
  type ResetPasswordRequest,
  type UpdateMeRequest,
  type UpdateMeetingRequest,
  type UpdateMemberRequest,
  type UpdateOrgRequest,
  type UpdatePersonalRoomRequest,
} from '@dmeet/contracts';
import { useApi, useAuth, useCan } from '../auth/auth';
import { usePreferences } from '../stores/preferences';
import { usePaged, type Callbacks } from './paged';

/**
 * Server data for every DMeet app (web, desktop, React Native): TanStack Query hooks over the DMeet
 * API. Pages call these hooks, never `api.*` with their own keys, so one list of keys decides what a
 * change refreshes.
 */
export type MeetingScope = 'upcoming' | 'past' | 'all';
export type SessionFilter = { meetingId?: string; all?: boolean; orgId?: string | null };

export const queryKeys = {
  /** Whether accounts need an invitation (changes only with a deploy). */
  registrationOptions: () => ['registration-options'] as const,
  resetAvailable: () => ['reset-available'] as const,
  invitation: (token: string) => ['invitation', token] as const,
  org: (orgId: string) => ['org', orgId] as const,
  /** Every page of the directory; add `q` for one search. */
  members: (orgId: string, q?: string) => (q === undefined ? (['members', orgId] as const) : (['members', orgId, q] as const)),
  /** The company's roles (Admin, Employee and custom ones). */
  roles: (orgId: string) => ['roles', orgId] as const,
  invitations: (orgId: string) => ['invitations', orgId] as const,
  auditLog: (orgId: string) => ['audit', orgId] as const,
  platformOrgs: () => ['platform-orgs'] as const,
  emailStatus: () => ['email-status'] as const,
  /** Every sessions list; add a filter for one of them. */
  sessions: (filter?: SessionFilter) => (filter ? (['sessions', filter] as const) : (['sessions'] as const)),
  session: (id: string) => ['session', id] as const,
  /** Where this account is signed in (not camera and microphone devices). */
  signedInDevices: () => ['signed-in-devices'] as const,
  /** Every meetings list; add the company, scope and view for one of them. */
  meetings: (orgId?: string | null, scope?: MeetingScope, view?: MeetingView) => (orgId === undefined ? (['meetings'] as const) : (['meetings', orgId, scope, view] as const)),
  meeting: (id: string) => ['meeting', id] as const,
  /** The signed-in person's one personal room: the same whichever company is active. */
  personalRoom: (userId: string) => ['personal-room', userId] as const,
};

// ---------------------------------------------------------------- invitations and companies

/** `invite` (accounts only from an invitation link) or `open`. Fetched once per app start. */
export function useRegistrationOptions() {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.registrationOptions(), queryFn: () => api.registrationOptions(), staleTime: Infinity, retry: 1 });
}

export function useInvitation(token: string | undefined, opts: { retry?: boolean } = {}) {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.invitation(token ?? ''), queryFn: () => api.invitation(token!), enabled: !!token, ...opts });
}

export function useOrg(orgId: string | null | undefined) {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.org(orgId ?? ''), queryFn: () => api.org(orgId!), enabled: !!orgId });
}

export function useUpdateOrg(orgId: string, cb: Callbacks<OrgDto> = {}) {
  const { api, reloadMe } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateOrgRequest) => api.updateOrg(orgId, body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(queryKeys.org(orgId), saved);
      // Company defaults change what every meeting shows as its effective options.
      void queryClient.invalidateQueries({ queryKey: queryKeys.meetings() });
      cb.onSuccess?.(saved);
      await reloadMe();
    },
  });
}

/** Switches the active company and refreshes everything. */
export function useSwitchOrg() {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orgId: string) => api.switchOrg(orgId),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** The directory a page at a time, by name; `q` (debounce it) matches the start of a name or an email. */
export function useMembers(orgId: string, q = '', opts: { enabled?: boolean } = {}) {
  const { api } = useApi();
  const search = q.trim();
  return usePaged(queryKeys.members(orgId, search), (cursor) => api.members(orgId, { q: search || undefined, cursor }), opts);
}

/** Send the member's `updatedAt`: a `conflict` error means someone else changed them first. */
export function useUpdateMember(orgId: string) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, body }: { memberId: string; body: UpdateMemberRequest }) => api.updateMember(orgId, memberId, body),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.members(orgId) });
      // Role member counts change with a role.
      void queryClient.invalidateQueries({ queryKey: queryKeys.roles(orgId) });
    },
  });
}

export function useInvitations(orgId: string, enabled = true) {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.invitations(orgId), queryFn: () => api.invitations(orgId), enabled });
}

export function useInvite(orgId: string) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: InviteRequest) => api.invite(orgId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(orgId) }),
  });
}

/** A new link for an invitation (a fresh 48 hours); the old link stops working. The result carries `link`. */
export function useResendInvitation(orgId: string) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.resendInvitation(orgId, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(orgId) }),
  });
}

export function useRevokeInvitation(orgId: string) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.revokeInvitation(orgId, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(orgId) }),
  });
}

export function useAuditLog(orgId: string) {
  const { api } = useApi();
  return usePaged(queryKeys.auditLog(orgId), (cursor) => api.auditLog(orgId, { cursor }));
}

export function usePlatformOrgs() {
  const { api } = useApi();
  return usePaged(queryKeys.platformOrgs(), (cursor) => api.platformOrgs({ cursor }));
}

/** Whether the server can send email (DMeet staff only). Fetched again every minute while shown. */
export function useEmailStatus() {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.emailStatus(), queryFn: () => api.emailStatus(), refetchInterval: 60_000 });
}

// ---------------------------------------------------------------- the signed-in account

export function useSignedInDevices() {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.signedInDevices(), queryFn: () => api.devices() });
}

export function useRevokeDevice() {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.revokeDevice(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.signedInDevices() }),
  });
}

export function useUpdateMe(cb: Callbacks<unknown> = {}) {
  const { api, reloadMe } = useApi();
  return useMutation({
    mutationFn: (body: UpdateMeRequest) => api.updateMe(body),
    onSuccess: async (me) => {
      await reloadMe();
      cb.onSuccess?.(me);
    },
  });
}

/** Whether a forgotten password can be reset by email. Asked each time the page opens: it changes while the server runs. */
export function useResetAvailable() {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.resetAvailable(), queryFn: async () => (await api.registrationOptions()).email, staleTime: 0, gcTime: 0, retry: 1 });
}

/** Ask for a reset link. It succeeds for every email, so it never says whether there is an account. */
export function useForgotPassword() {
  const { api } = useApi();
  return useMutation({ mutationFn: (email: string) => api.forgotPassword({ email, locale: usePreferences.getState().language }) });
}

/** Set a new password with the token from an emailed link. */
export function useResetPassword() {
  const { api, logout } = useApi();
  return useMutation({
    mutationFn: (body: ResetPasswordRequest) => api.resetPassword(body),
    onSuccess: () => {
      // Every session ended, this one too if there is one.
      if (useAuth.getState().status === 'signed-in') void logout();
    },
  });
}

/** Change your password. Your other devices are signed out, so the device list is fetched again. */
export function useChangePassword(cb: Callbacks<void> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => api.changePassword(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.signedInDevices() });
      cb.onSuccess?.();
    },
  });
}

// ---------------------------------------------------------------- meetings

/**
 * `view` 'mine': meetings you organize, co-host or are invited to, in every company. 'company': every
 * meeting of the active company (needs meetings.manage_all).
 */
export function useMeetings(scope: MeetingScope, view: MeetingView = 'mine') {
  const { api } = useApi();
  const orgId = useAuth((s) => s.me?.activeOrgId ?? null);
  return usePaged(queryKeys.meetings(orgId, scope, view), (cursor) => api.meetings(scope, view, { cursor }));
}

export function useMeeting(id: string) {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.meeting(id), queryFn: () => api.meeting(id) });
}

function useMeetingSaved() {
  const queryClient = useQueryClient();
  return (saved: MeetingDto) => {
    queryClient.setQueryData(queryKeys.meeting(saved.id), saved);
    void queryClient.invalidateQueries({ queryKey: queryKeys.meetings() });
  };
}

/**
 * Pass the same `idempotencyKey` for every try of one create (make it when the form opens): if the
 * answer is lost and the user presses again, the API returns the first meeting.
 */
export function useCreateMeeting(cb: Callbacks<MeetingDto> = {}) {
  const { api } = useApi();
  const saved = useMeetingSaved();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: CreateMeetingRequest; idempotencyKey?: string }) => api.createMeeting(body, { idempotencyKey }),
    onSuccess: (m) => {
      saved(m);
      cb.onSuccess?.(m);
    },
  });
}

/** Include the meeting's `updatedAt` in the body: a `conflict` error means someone else saved first. */
export function useUpdateMeeting(id: string, cb: Callbacks<MeetingDto> = {}) {
  const { api } = useApi();
  const saved = useMeetingSaved();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeetingRequest) => api.updateMeeting(id, body),
    onSuccess: (m) => {
      saved(m);
      cb.onSuccess?.(m);
    },
    onError: (err) => {
      // Someone else saved first: fetch their version, so the next try starts from it.
      if ((err as { errorId?: number }).errorId === 12002) void queryClient.invalidateQueries({ queryKey: queryKeys.meeting(id) });
    },
  });
}

export function useCancelMeeting(id: string, cb: Callbacks<void> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancelMeeting(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.meetings() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.meeting(id) });
      cb.onSuccess?.();
    },
  });
}

// ---------------------------------------------------------------- creating meetings and the personal room

/**
 * Where a new meeting from the home page goes: the active company if the person may create meetings
 * there, otherwise their own personal workspace (everyone has one).
 */
export function useCreatesInPersonalWorkspace(): boolean {
  const can = useCan();
  return !can('meetings.create');
}

/**
 * The options a new meeting starts from: platform defaults, then the saved defaults of where it is
 * created (the active company, or the personal workspace). A personal workspace that isn't the active
 * one can't be read from here, so it shows the platform defaults.
 */
export function useMeetingDefaults({ personalWorkspace = false }: { personalWorkspace?: boolean } = {}): MeetingSettings {
  const me = useAuth((s) => s.me);
  const activeIsPersonal = me?.memberships.find((m) => m.orgId === me.activeOrgId)?.orgType === 'personal';
  const readable = !personalWorkspace || activeIsPersonal;
  const org = useOrg(readable ? me?.activeOrgId : null);
  return resolveMeetingSettings(org.data?.meetingDefaults, {});
}

export interface InstantMeetingOptions {
  /** Only the options the person changed; the rest come from the saved defaults. */
  settings?: MeetingSettingsPatch;
  passcode?: string | null;
  title?: string;
}

/**
 * Starts an instant meeting with a localized title, in the active company or (when the person can't
 * create there) their personal workspace. One idempotency key per hook: a double click or a retry
 * after a lost answer gets the same meeting.
 */
export function useStartInstantMeeting(cb: Callbacks<MeetingDto> = {}) {
  const { api } = useApi();
  const { t } = useTranslation();
  const name = useAuth((s) => s.me?.user.displayName ?? '');
  const inPersonalWorkspace = useCreatesInPersonalWorkspace();
  const saved = useMeetingSaved();
  const [idempotencyKey, setKey] = useState(newKey);
  return useMutation({
    mutationFn: (o: InstantMeetingOptions = {}) =>
      api.createMeeting(
        {
          type: 'instant',
          title: o.title?.trim() || t('meetings.instantTitle', { name }),
          settings: o.settings,
          passcode: o.passcode || undefined,
          inPersonalWorkspace: inPersonalWorkspace || undefined,
        },
        { idempotencyKey },
      ),
    onSuccess: (m) => {
      saved(m);
      setKey(newKey());
      cb.onSuccess?.(m);
    },
  });
}

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`);

/** Your personal room, made the first time it is asked for. Only for signed-in people. */
export function usePersonalRoom({ enabled = true }: { enabled?: boolean } = {}) {
  const { api } = useApi();
  const { t } = useTranslation();
  const me = useAuth((s) => s.me);
  return useQuery({
    queryKey: queryKeys.personalRoom(me?.user.id ?? ''),
    queryFn: () => api.personalRoom(t('meetings.personalRoom.ofName', { name: me!.user.displayName })),
    enabled: !!me && enabled,
    staleTime: 60_000,
  });
}

function usePersonalRoomSaved() {
  const queryClient = useQueryClient();
  const userId = useAuth((s) => s.me?.user.id ?? '');
  return (saved: MeetingDto) => {
    queryClient.setQueryData(queryKeys.personalRoom(userId), saved);
    queryClient.setQueryData(queryKeys.meeting(saved.id), saved);
  };
}

/** Include the room's `updatedAt`: a `conflict` error means it changed elsewhere (it is reloaded). */
export function useUpdatePersonalRoom(cb: Callbacks<MeetingDto> = {}) {
  const { api } = useApi();
  const saved = usePersonalRoomSaved();
  const queryClient = useQueryClient();
  const userId = useAuth((st) => st.me?.user.id ?? '');
  return useMutation({
    mutationFn: (body: UpdatePersonalRoomRequest) => api.updatePersonalRoom(body),
    onSuccess: (m) => {
      saved(m);
      cb.onSuccess?.(m);
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.personalRoom(userId) }),
  });
}

/** A new link for your personal room; the old one stops working at once. */
export function useRegeneratePersonalRoomCode(cb: Callbacks<MeetingDto> = {}) {
  const { api } = useApi();
  const saved = usePersonalRoomSaved();
  const queryClient = useQueryClient();
  const userId = useAuth((st) => st.me?.user.id ?? '');
  return useMutation({
    mutationFn: (updatedAt: string) => api.regeneratePersonalRoomCode(updatedAt),
    onSuccess: (m) => {
      saved(m);
      cb.onSuccess?.(m);
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.personalRoom(userId) }),
  });
}

// ---------------------------------------------------------------- Insights

export function useSessions(filter: SessionFilter, opts: { enabled?: boolean; refetchInterval?: number } = {}) {
  const { api } = useApi();
  const { meetingId, all } = filter;
  return usePaged(queryKeys.sessions(filter), (cursor) => api.sessions({ meetingId, all: all || undefined, cursor }), opts);
}

/** A session's detail. While it's live it refreshes every `liveRefreshMs` (default 10 s). */
export function useSession(id: string, liveRefreshMs = 10_000) {
  const { api } = useApi();
  return useQuery({
    queryKey: queryKeys.session(id),
    queryFn: () => api.session(id),
    refetchInterval: (q) => (q.state.data?.session.live ? liveRefreshMs : false),
  });
}
