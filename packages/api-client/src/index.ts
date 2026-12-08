import {
  API_PREFIX,
  IDEMPOTENCY_HEADER,
  type Page,
  type ApiErrorBody,
  type AuditEntryDto,
  type AuthResponse,
  type CreateMeetingRequest,
  type DeviceSessionDto,
  type InvitationDto,
  type InvitationPreviewDto,
  type InviteRequest,
  type JoinTicketRequest,
  type JoinTicketResponse,
  type LoginRequest,
  type MeResponse,
  type MeetingDto,
  type MeetingPreviewDto,
  type MemberDto,
  type OrgDto,
  type PlatformOrgDto,
  type RegisterRequest,
  type SessionDetailDto,
  type SessionSummaryDto,
  type UpdateMeRequest,
  type UpdateMeetingRequest,
  type UpdateMemberRequest,
  type UpdateOrgRequest,
} from '@dmeet/contracts';

/** Paging for list methods: `cursor` is the previous page's `nextCursor`; `limit` is 1–100 (default 50). */
export interface PageOptions {
  cursor?: string;
  limit?: number;
}

/** An error answer from the API (`code` is one of API_ERROR_CODES, or 'network-error'). */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  /** Origin of the API, e.g. '' (web, same origin) or 'https://meet.example.com'. Paths get /api/v1 added. */
  baseUrl: string;
  /** Called when the session can't be refreshed any more (signed out elsewhere, expired). */
  onSignedOut?: () => void;
  /** Called with every new access token (after sign-in and each refresh). */
  onAuth?: (auth: AuthResponse) => void;
}

type Query = Record<string, string | number | boolean | undefined>;

/**
 * The DMeet REST API. Keeps the short-lived access token in memory; the refresh token is an
 * httpOnly cookie the API sets, so a page reload signs in again with `refresh()`.
 */
export class ApiClient {
  private accessToken: string | null = null;
  private expiresAt = 0;
  private refreshing: Promise<AuthResponse | null> | null = null;

  constructor(private readonly options: ApiClientOptions) {}

  get signedIn(): boolean {
    return !!this.accessToken;
  }

  // ---------------------------------------------------------------- auth

  register(body: RegisterRequest) {
    return this.auth('/auth/register', body);
  }
  login(body: LoginRequest) {
    return this.auth('/auth/login', body);
  }
  /** Signs in again from the refresh cookie. Resolves null when there's no session. */
  refresh(): Promise<AuthResponse | null> {
    // 204: no session cookie (not signed in).
    this.refreshing ??= this.call<AuthResponse | undefined>('POST', '/auth/refresh', { auth: false })
      .then((r) => {
        if (r) return this.accept(r);
        this.clear();
        return null;
      })
      .catch((err) => {
        if (err instanceof ApiError && err.code !== 'network-error') {
          this.clear();
          return null;
        }
        throw err;
      })
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }
  async logout(): Promise<void> {
    try {
      await this.call('POST', '/auth/logout', { auth: false });
    } finally {
      this.clear();
    }
  }

  // ---------------------------------------------------------------- me

  me = () => this.call<MeResponse>('GET', '/me');
  updateMe = (body: UpdateMeRequest) => this.call<MeResponse>('PATCH', '/me', { body });
  async switchOrg(orgId: string): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', '/session/org', { body: { orgId } }));
  }
  devices = () => this.call<DeviceSessionDto[]>('GET', '/me/sessions');
  revokeDevice = (id: string) => this.call<void>('DELETE', `/me/sessions/${id}`);

  // ---------------------------------------------------------------- companies

  async createOrg(name: string): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', '/orgs', { body: { name } }));
  }
  org = (orgId: string) => this.call<OrgDto>('GET', `/orgs/${orgId}`);
  updateOrg = (orgId: string, body: UpdateOrgRequest) => this.call<OrgDto>('PATCH', `/orgs/${orgId}`, { body });
  members = (orgId: string) => this.call<MemberDto[]>('GET', `/orgs/${orgId}/members`);
  updateMember = (orgId: string, memberId: string, body: UpdateMemberRequest) => this.call<MemberDto>('PATCH', `/orgs/${orgId}/members/${memberId}`, { body });
  invite = (orgId: string, body: InviteRequest) => this.call<InvitationDto>('POST', `/orgs/${orgId}/invitations`, { body });
  invitations = (orgId: string) => this.call<InvitationDto[]>('GET', `/orgs/${orgId}/invitations`);
  revokeInvitation = (orgId: string, id: string) => this.call<void>('DELETE', `/orgs/${orgId}/invitations/${id}`);
  invitation = (token: string) => this.call<InvitationPreviewDto>('GET', `/invitations/${encodeURIComponent(token)}`, { auth: false });
  async acceptInvitation(token: string): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', `/invitations/${encodeURIComponent(token)}/accept`));
  }
  /** One page, newest first. Pass the previous page's `nextCursor` for the next one. */
  auditLog = (orgId: string, page: PageOptions = {}) => this.call<Page<AuditEntryDto>>('GET', `/orgs/${orgId}/audit-log`, { query: { ...page } });
  platformOrgs = (page: PageOptions = {}) => this.call<Page<PlatformOrgDto>>('GET', '/platform/orgs', { query: { ...page } });

  // ---------------------------------------------------------------- meetings

  meetings = (scope: 'upcoming' | 'past' | 'all' = 'upcoming', all = false, page: PageOptions = {}) =>
    this.call<Page<MeetingDto>>('GET', '/meetings', { query: { scope, all: all || undefined, ...page } });
  meeting = (id: string) => this.call<MeetingDto>('GET', `/meetings/${id}`);
  /**
   * `idempotencyKey`: reuse the same key when retrying one create (a double click, a lost answer)
   * and the API returns the first meeting instead of making a second one.
   */
  createMeeting = (body: CreateMeetingRequest, opts: { idempotencyKey?: string } = {}) =>
    this.call<MeetingDto>('POST', '/meetings', { body, headers: opts.idempotencyKey ? { [IDEMPOTENCY_HEADER]: opts.idempotencyKey } : undefined });
  /** Send the `updatedAt` you last saw: if someone changed it since, this fails with code `conflict`. */
  updateMeeting = (id: string, body: UpdateMeetingRequest) => this.call<MeetingDto>('PATCH', `/meetings/${id}`, { body });
  cancelMeeting = (id: string) => this.call<void>('DELETE', `/meetings/${id}`);
  /** Resolves null when no company meeting has this code (an open meeting; the API answers 204). */
  async meetingPreview(code: string): Promise<MeetingPreviewDto | null> {
    return (await this.call<MeetingPreviewDto | undefined>('GET', `/meetings/by-code/${encodeURIComponent(code)}`, { auth: 'optional' })) ?? null;
  }
  joinTicket = (code: string, body: JoinTicketRequest = {}) =>
    this.call<JoinTicketResponse>('POST', `/meetings/by-code/${encodeURIComponent(code)}/join-ticket`, { body, auth: 'optional' });

  // ---------------------------------------------------------------- insights

  sessions = (query: { meetingId?: string; all?: boolean } & PageOptions = {}) => this.call<Page<SessionSummaryDto>>('GET', '/insights/sessions', { query: { ...query } });
  session = (id: string) => this.call<SessionDetailDto>('GET', `/insights/sessions/${id}`);
  /** The attendance report as CSV text. */
  attendanceCsv = (id: string) => this.call<string>('GET', `/insights/sessions/${id}/attendance.csv`, { text: true });

  // ---------------------------------------------------------------- plumbing

  private async auth(path: string, body: unknown): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', path, { body, auth: false }));
  }

  private accept(r: AuthResponse): AuthResponse {
    this.accessToken = r.accessToken;
    this.expiresAt = r.expiresAt;
    this.options.onAuth?.(r);
    return r;
  }

  private clear(): void {
    const had = !!this.accessToken;
    this.accessToken = null;
    this.expiresAt = 0;
    if (had) this.options.onSignedOut?.();
  }

  /** A token that is good for at least 30 more seconds, refreshing first if needed. */
  private async token(): Promise<string | null> {
    if (this.accessToken && this.expiresAt - Date.now() > 30_000) return this.accessToken;
    if (!this.accessToken && !this.expiresAt && !this.refreshing) return null;
    const r = await this.refresh();
    return r?.accessToken ?? null;
  }

  private async call<T>(
    method: string,
    path: string,
    opts: { body?: unknown; query?: Query; headers?: Record<string, string>; auth?: boolean | 'optional'; text?: boolean; retried?: boolean } = {},
  ): Promise<T> {
    const auth = opts.auth ?? true;
    const headers: Record<string, string> = { ...opts.headers, accept: opts.text ? 'text/csv' : 'application/json' };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (auth) {
      const token = await this.token();
      if (token) headers.authorization = `Bearer ${token}`;
      else if (auth === true) throw new ApiError('unauthorized', 'Sign in first.', 401);
    }
    const qs = opts.query
      ? Object.entries(opts.query)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    let res: Response;
    try {
      res = await fetch(`${this.options.baseUrl}${API_PREFIX}${path}${qs ? `?${qs}` : ''}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        credentials: 'include',
      });
    } catch {
      throw new ApiError('network-error', 'Could not reach the DMeet API.', 0);
    }
    // The token was revoked or expired early: refresh once and retry.
    if (res.status === 401 && auth && headers.authorization && !opts.retried) {
      this.expiresAt = 1;
      if (await this.refresh()) return this.call<T>(method, path, { ...opts, retried: true });
    }
    if (res.status === 204) return undefined as T;
    if (opts.text && res.ok) return (await res.text()) as T;
    const json = (await res.json().catch(() => null)) as T | ApiErrorBody | null;
    if (!res.ok) {
      const error = (json as ApiErrorBody | null)?.error;
      throw new ApiError(error?.code ?? 'internal-error', error?.message ?? res.statusText, res.status);
    }
    return json as T;
  }
}
