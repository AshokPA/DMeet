import {
  API_PREFIX,
  IDEMPOTENCY_HEADER,
  type Page,
  type ApiErrorBody,
  type AcceptInvitationRequest,
  type AuditEntryDto,
  type AuthResponse,
  type ChangePasswordRequest,
  type CreateCompanyRequest,
  type CreateMeetingRequest,
  type CreateRoleRequest,
  type DeviceSessionDto,
  type EmailStatusDto,
  type MeetingView,
  type OwnerInvitationCreatedDto,
  type OwnerInvitationRequest,
  type PlatformCompanyCreatedDto,
  type RegistrationOptionsDto,
  type ResetPasswordRequest,
  type RoleDto,
  type TransferOwnerRequest,
  type UpdateRoleRequest,
  type ForgotPasswordRequest,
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
  type RegenerateCodeRequest,
  type RegisterRequest,
  type SessionDetailDto,
  type SessionSummaryDto,
  type UpdateMeRequest,
  type UpdateMeetingRequest,
  type UpdateMemberRequest,
  type UpdateOrgRequest,
  type UpdatePersonalRoomRequest,
} from '@dmeet/contracts';
import { API_UNREACHABLE, NOT_SIGNED_IN_CLIENT } from '@dmeet/core/errors';

/** Paging for list methods: `cursor` is the previous page's `nextCursor`; `limit` is 1–100 (default 50). */
export interface PageOptions {
  cursor?: string;
  limit?: number;
}

/**
 * An error answer from the API. `errorId` is the five-digit id of the exact cause and `ref` the
 * request id support can look up; `code` (one of API_ERROR_CODES, or 'network-error') is the older
 * string code. `errorId` and `ref` are undefined only for an answer that isn't from the DMeet API.
 */
export class ApiError extends Error {
  readonly errorId?: number;
  readonly ref?: string;
  readonly params?: Record<string, string | number>;

  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    details: { errorId?: number; ref?: string; params?: Record<string, string | number> } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.errorId = details.errorId;
    this.ref = details.ref;
    this.params = details.params;
  }
}

/** The error fields of a body, checked: it may come from a proxy, not the API. */
function errorDetails(error: Partial<ApiErrorBody['error']> | undefined, requestId: string | null) {
  const params: Record<string, string | number> = {};
  if (error?.params && typeof error.params === 'object') {
    for (const [k, v] of Object.entries(error.params)) if (typeof v === 'string' || typeof v === 'number') params[k] = v;
  }
  return {
    errorId: typeof error?.errorId === 'number' && Number.isInteger(error.errorId) ? error.errorId : undefined,
    ref: typeof error?.ref === 'string' && error.ref ? error.ref : (requestId ?? undefined),
    params: Object.keys(params).length ? params : undefined,
  };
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

  /** Whether an account can be made without an invitation (`invite`: only from an invitation link). */
  registrationOptions = () => this.call<RegistrationOptionsDto>('GET', '/auth/options', { auth: false });
  /** Sign up. Needs `inviteToken` unless the server is in open mode (code `invitation-required`). */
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

  /** Emails a reset link if the email has an account. The answer is the same either way. Code `service-unavailable` when email doesn't work. */
  forgotPassword = (body: ForgotPasswordRequest) => this.call<void>('POST', '/auth/password/forgot', { body, auth: false });
  /** Sets a new password with the token from the link, and signs out every device. Sign in with it next. */
  resetPassword = (body: ResetPasswordRequest) => this.call<void>('POST', '/auth/password/reset', { body, auth: false });

  // ---------------------------------------------------------------- me

  me = () => this.call<MeResponse>('GET', '/me');
  updateMe = (body: UpdateMeRequest) => this.call<MeResponse>('PATCH', '/me', { body });
  /** Needs the current password. Every other device is signed out; this one stays signed in. */
  changePassword = (body: ChangePasswordRequest) => this.call<void>('POST', '/me/password', { body });
  async switchOrg(orgId: string): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', '/session/org', { body: { orgId } }));
  }
  devices = () => this.call<DeviceSessionDto[]>('GET', '/me/sessions');
  revokeDevice = (id: string) => this.call<void>('DELETE', `/me/sessions/${id}`);

  // ---------------------------------------------------------------- companies

  org = (orgId: string) => this.call<OrgDto>('GET', `/orgs/${orgId}`);
  updateOrg = (orgId: string, body: UpdateOrgRequest) => this.call<OrgDto>('PATCH', `/orgs/${orgId}`, { body });
  /** One page of the directory, by name. `q` matches the start of a name or an email. */
  members = (orgId: string, query: { q?: string } & PageOptions = {}) =>
    this.call<Page<MemberDto>>('GET', `/orgs/${orgId}/members`, { query: { ...query, q: query.q || undefined } });
  updateMember = (orgId: string, memberId: string, body: UpdateMemberRequest) => this.call<MemberDto>('PATCH', `/orgs/${orgId}/members/${memberId}`, { body });
  invite = (orgId: string, body: InviteRequest) => this.call<InvitationDto>('POST', `/orgs/${orgId}/invitations`, { body });
  invitations = (orgId: string) => this.call<InvitationDto[]>('GET', `/orgs/${orgId}/invitations`);
  revokeInvitation = (orgId: string, id: string) => this.call<void>('DELETE', `/orgs/${orgId}/invitations/${id}`);
  /** A new link for a pending or lapsed invitation (a fresh 48 hours); the old link stops working. */
  resendInvitation = (orgId: string, id: string) => this.call<InvitationDto>('POST', `/orgs/${orgId}/invitations/${id}/resend`, { body: {} });
  /** Give your Super admin seat to an Admin (re-enter your password). You stay an Admin. */
  async transferOwnership(orgId: string, body: TransferOwnerRequest): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', `/orgs/${orgId}/owner/transfer`, { body }));
  }
  invitation = (token: string) => this.call<InvitationPreviewDto>('GET', `/invitations/${encodeURIComponent(token)}`, { auth: false });
  /** `companyName` only with a Super admin invitation (the company name, confirmed or edited). */
  async acceptInvitation(token: string, body: AcceptInvitationRequest = {}): Promise<AuthResponse> {
    return this.accept(await this.call<AuthResponse>('POST', `/invitations/${encodeURIComponent(token)}/accept`, { body }));
  }
  /** One page, newest first. Pass the previous page's `nextCursor` for the next one. */
  auditLog = (orgId: string, page: PageOptions = {}) => this.call<Page<AuditEntryDto>>('GET', `/orgs/${orgId}/audit-log`, { query: { ...page } });

  // ---------------------------------------------------------------- DMeet staff (platform)

  platformOrgs = (page: PageOptions = {}) => this.call<Page<PlatformOrgDto>>('GET', '/platform/orgs', { query: { ...page } });
  /** A new company with nobody in it, and its Super admin invitation. Reuse `idempotencyKey` when retrying one create. */
  createCompany = (body: CreateCompanyRequest, opts: { idempotencyKey?: string } = {}) =>
    this.call<PlatformCompanyCreatedDto>('POST', '/platform/companies', { body, headers: opts.idempotencyKey ? { [IDEMPOTENCY_HEADER]: opts.idempotencyKey } : undefined });
  /** A new Super admin link (the email may change) for a company nobody has joined yet. */
  sendOwnerInvitation = (orgId: string, body: OwnerInvitationRequest) => this.call<OwnerInvitationCreatedDto>('POST', `/platform/companies/${orgId}/owner-invitation`, { body });
  revokeOwnerInvitation = (orgId: string) => this.call<void>('DELETE', `/platform/companies/${orgId}/owner-invitation`);

  /** Whether the server can send email, and how much of the mailbox's daily limit is used. */
  emailStatus = () => this.call<EmailStatusDto>('GET', '/platform/email-status');

  // ---------------------------------------------------------------- roles (the active company)

  roles = (orgId: string) => this.call<RoleDto[]>('GET', `/orgs/${orgId}/roles`);
  /** Reuse `idempotencyKey` when retrying one create. */
  createRole = (orgId: string, body: CreateRoleRequest, opts: { idempotencyKey?: string } = {}) =>
    this.call<RoleDto>('POST', `/orgs/${orgId}/roles`, { body, headers: opts.idempotencyKey ? { [IDEMPOTENCY_HEADER]: opts.idempotencyKey } : undefined });
  /** Send the role's `updatedAt`: if someone changed it since, this fails with code `conflict`. */
  updateRole = (orgId: string, roleId: string, body: UpdateRoleRequest) => this.call<RoleDto>('PATCH', `/orgs/${orgId}/roles/${roleId}`, { body });
  /** A role people hold needs `reassignTo` (otherwise code `role-in-use`). */
  deleteRole = (orgId: string, roleId: string, reassignTo?: string) => this.call<void>('DELETE', `/orgs/${orgId}/roles/${roleId}`, { query: { reassignTo } });

  // ---------------------------------------------------------------- meetings

  /**
   * `view` 'mine' (default): meetings you organize, co-host or are invited to, in every company.
   * 'company': every meeting of the active company (needs meetings.manage_all).
   */
  meetings = (scope: 'upcoming' | 'past' | 'all' = 'upcoming', view: MeetingView = 'mine', page: PageOptions = {}) =>
    this.call<Page<MeetingDto>>('GET', '/meetings', { query: { scope, view, ...page } });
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
  /** Resolves null when there is no such meeting (DMeet never made this code, or its link was replaced). Other failures reject. */
  async meetingPreview(code: string): Promise<MeetingPreviewDto | null> {
    try {
      return await this.call<MeetingPreviewDto>('GET', `/meetings/by-code/${encodeURIComponent(code)}`, { auth: 'optional' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  }
  joinTicket = (code: string, body: JoinTicketRequest = {}) =>
    this.call<JoinTicketResponse>('POST', `/meetings/by-code/${encodeURIComponent(code)}/join-ticket`, { body, auth: 'optional' });

  // ---------------------------------------------------------------- your personal room (the same in every company)

  /** Your one personal room, made on first use. `title` (localized) is used only when it is created. */
  personalRoom = (title?: string) => this.call<MeetingDto>('GET', '/me/personal-room', { query: { title } });
  /** Send the `updatedAt` you last saw: if it changed since, this fails with code `conflict`. */
  updatePersonalRoom = (body: UpdatePersonalRoomRequest) => this.call<MeetingDto>('PATCH', '/me/personal-room', { body });
  /** A new link for your personal room; the old one stops working at once. */
  regeneratePersonalRoomCode = (updatedAt: RegenerateCodeRequest['updatedAt']) =>
    this.call<MeetingDto>('POST', '/me/personal-room/regenerate-code', { body: { updatedAt } satisfies RegenerateCodeRequest });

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
      else if (auth === true) throw new ApiError(NOT_SIGNED_IN_CLIENT.code, NOT_SIGNED_IN_CLIENT.message, 401, { errorId: NOT_SIGNED_IN_CLIENT.id });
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
      throw new ApiError(API_UNREACHABLE.code, API_UNREACHABLE.message, 0, { errorId: API_UNREACHABLE.id });
    }
    // The token was revoked or expired early: refresh once and retry.
    if (res.status === 401 && auth && headers.authorization && !opts.retried) {
      this.expiresAt = 1;
      if (await this.refresh()) return this.call<T>(method, path, { ...opts, retried: true });
    }
    if (res.status === 204 || res.status === 202) return undefined as T;
    if (opts.text && res.ok) return (await res.text()) as T;
    const json = (await res.json().catch(() => null)) as T | ApiErrorBody | null;
    if (!res.ok) {
      const error = (json as Partial<ApiErrorBody> | null)?.error;
      throw new ApiError(error?.code ?? 'internal-error', error?.message ?? res.statusText, res.status, errorDetails(error, res.headers.get('x-request-id')));
    }
    return json as T;
  }
}
