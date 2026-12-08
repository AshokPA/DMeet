import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateMeetingRequest, InviteRequest, MeetingDto, OrgDto, Page, UpdateMeRequest, UpdateMeetingRequest, UpdateMemberRequest, UpdateOrgRequest } from '@dmeet/contracts';
import { useApi, useAuth } from '../auth/auth';

/**
 * Server data for every DMeet app (web, desktop, React Native): TanStack Query hooks over the DMeet
 * API. Pages call these hooks, never `api.*` with their own keys, so one list of keys decides what a
 * change refreshes.
 */
export type MeetingScope = 'upcoming' | 'past' | 'all';
export type SessionFilter = { meetingId?: string; all?: boolean; orgId?: string | null };

export const queryKeys = {
  invitation: (token: string) => ['invitation', token] as const,
  org: (orgId: string) => ['org', orgId] as const,
  members: (orgId: string) => ['members', orgId] as const,
  invitations: (orgId: string) => ['invitations', orgId] as const,
  auditLog: (orgId: string) => ['audit', orgId] as const,
  platformOrgs: () => ['platform-orgs'] as const,
  /** Every sessions list; add a filter for one of them. */
  sessions: (filter?: SessionFilter) => (filter ? (['sessions', filter] as const) : (['sessions'] as const)),
  session: (id: string) => ['session', id] as const,
  /** Where this account is signed in (not camera and microphone devices). */
  signedInDevices: () => ['signed-in-devices'] as const,
  /** Every meetings list; add the company, scope and flag for one of them. */
  meetings: (orgId?: string | null, scope?: MeetingScope, all?: boolean) => (orgId === undefined ? (['meetings'] as const) : (['meetings', orgId, scope, all] as const)),
  meeting: (id: string) => ['meeting', id] as const,
};

/** One list loaded a page at a time ("Load more"); `items` is every page so far. */
function usePaged<T>(key: readonly unknown[], fetchPage: (cursor?: string) => Promise<Page<T>>, opts: { enabled?: boolean; refetchInterval?: number } = {}) {
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    ...opts,
  });
  return { ...query, items: query.data?.pages.flatMap((p) => p.items) ?? [] };
}

type Callbacks<T> = { onSuccess?: (data: T) => void };

// ---------------------------------------------------------------- invitations and companies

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

/** Creates a company and switches to it: everything cached belonged to the old one. */
export function useCreateOrg(cb: Callbacks<unknown> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.createOrg(name),
    onSuccess: (me) => {
      void queryClient.invalidateQueries();
      cb.onSuccess?.(me);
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

export function useMembers(orgId: string) {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.members(orgId), queryFn: () => api.members(orgId) });
}

export function useUpdateMember(orgId: string) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, body }: { memberId: string; body: UpdateMemberRequest }) => api.updateMember(orgId, memberId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(orgId) }),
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

// ---------------------------------------------------------------- meetings

export function useMeetings(scope: MeetingScope, all: boolean) {
  const { api } = useApi();
  const orgId = useAuth((s) => s.me?.activeOrgId ?? null);
  return usePaged(queryKeys.meetings(orgId, scope, all), (cursor) => api.meetings(scope, all, { cursor }));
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
      if ((err as { code?: string }).code === 'conflict') void queryClient.invalidateQueries({ queryKey: queryKeys.meeting(id) });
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
