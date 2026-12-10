import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AuthResponse,
  CreateCompanyRequest,
  CreateRoleRequest,
  OwnerInvitationCreatedDto,
  PlatformCompanyCreatedDto,
  RoleDto,
  TransferOwnerRequest,
  UpdateRoleRequest,
} from '@dmeet/contracts';
import { useApi } from '../auth/auth';
import type { Callbacks } from './paged';
import { queryKeys } from './queries';

/**
 * Company administration for every DMeet app: roles, the Super admin seat, and (DMeet staff) creating
 * companies. Pages call these hooks; the API checks every permission again.
 */

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`);

// ---------------------------------------------------------------- roles

export function useRoles(orgId: string | null | undefined, opts: { enabled?: boolean } = {}) {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.roles(orgId ?? ''), queryFn: () => api.roles(orgId!), enabled: !!orgId && opts.enabled !== false });
}

/** One idempotency key per hook: a double click or a retry after a lost answer makes one role. */
export function useCreateRole(orgId: string, cb: Callbacks<RoleDto> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  const [idempotencyKey, setKey] = useState(newKey);
  return useMutation({
    mutationFn: (body: CreateRoleRequest) => api.createRole(orgId, body, { idempotencyKey }),
    onSuccess: (role) => {
      setKey(newKey());
      void queryClient.invalidateQueries({ queryKey: queryKeys.roles(orgId) });
      cb.onSuccess?.(role);
    },
  });
}

/** Send the role's `updatedAt`: a `conflict` error means someone else saved first (the list reloads). */
export function useUpdateRole(orgId: string, cb: Callbacks<RoleDto> = {}) {
  const { api, reloadMe } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleId, body }: { roleId: string; body: UpdateRoleRequest }) => api.updateRole(orgId, roleId, body),
    onSuccess: async (role) => {
      cb.onSuccess?.(role);
      // My own role may have changed what I can see.
      await reloadMe();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.roles(orgId) }),
  });
}

/** `reassignTo`: where the role's people move (needed when anyone holds it). */
export function useDeleteRole(orgId: string, cb: Callbacks<void> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleId, reassignTo }: { roleId: string; reassignTo?: string }) => api.deleteRole(orgId, roleId, reassignTo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.roles(orgId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.members(orgId) });
      cb.onSuccess?.();
    },
  });
}

// ---------------------------------------------------------------- the Super admin seat

export function useTransferOwnership(orgId: string, cb: Callbacks<AuthResponse> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TransferOwnerRequest) => api.transferOwnership(orgId, body),
    onSuccess: (auth) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.members(orgId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.org(orgId) });
      cb.onSuccess?.(auth);
    },
  });
}

// ---------------------------------------------------------------- DMeet staff: companies and their Super admin

/** A new company and its Super admin invitation. One idempotency key per hook: a double click makes one company. */
export function useCreateCompany(cb: Callbacks<PlatformCompanyCreatedDto> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  const [idempotencyKey, setKey] = useState(newKey);
  return useMutation({
    mutationFn: (body: CreateCompanyRequest) => api.createCompany(body, { idempotencyKey }),
    onSuccess: (created) => {
      setKey(newKey());
      void queryClient.invalidateQueries({ queryKey: queryKeys.platformOrgs() });
      cb.onSuccess?.(created);
    },
  });
}

/** A new Super admin link (the email may change) for a company nobody has joined yet. */
export function useSendOwnerInvitation(cb: Callbacks<OwnerInvitationCreatedDto> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ orgId, email }: { orgId: string; email: string }) => api.sendOwnerInvitation(orgId, { email }),
    onSuccess: (sent) => cb.onSuccess?.(sent),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.platformOrgs() }),
  });
}

export function useRevokeOwnerInvitation(cb: Callbacks<void> = {}) {
  const { api } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orgId: string) => api.revokeOwnerInvitation(orgId),
    onSuccess: () => cb.onSuccess?.(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.platformOrgs() }),
  });
}
