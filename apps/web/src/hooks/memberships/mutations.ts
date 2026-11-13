import type { DeletedResponse, MembershipResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type AddMemberInput,
  addMember,
  type ChangeMemberRoleInput,
  changeMemberRole,
  type RemoveMemberInput,
  removeMember,
} from "../../api/memberships.js";
import type { MerchantScope } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { merchantKeys } from "../merchants/keys.js";
import { membershipKeys } from "./keys.js";

export interface MemberChange<TBody> {
  readonly userId: string;
  readonly body: TBody;
}

/** Roles shown in the user's merchant list may have changed too. */
function invalidateMembers(queryClient: QueryClient, scope: MerchantScope) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: membershipKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: membershipKeys.infiniteLists(scope) }),
    queryClient.invalidateQueries({ queryKey: merchantKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: merchantKeys.infiniteLists(scope) }),
  ]);
}

function storeMembership(queryClient: QueryClient, scope: MerchantScope, data: MembershipResponse) {
  queryClient.setQueryData(membershipKeys.detail(scope, data.membership.userId), data);
  return invalidateMembers(queryClient, scope);
}

export function useAddMember(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, AddMemberInput, MembershipResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      addMember(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => storeMembership(queryClient, scope, data),
  });
}

/** Owner-only. `expectedRole` makes a concurrent change fail with 409 instead of overwriting. */
export function useChangeMemberRole(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, MemberChange<ChangeMemberRoleInput>, MembershipResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      changeMemberRole(
        context.client,
        credentialFor(context, scope),
        scope,
        input.userId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeMembership(queryClient, scope, data),
  });
}

export function useRemoveMember(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, MemberChange<RemoveMemberInput>, DeletedResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      removeMember(
        context.client,
        credentialFor(context, scope),
        scope,
        input.userId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) => {
      queryClient.removeQueries({ queryKey: membershipKeys.detail(scope, input.userId) });
      return invalidateMembers(queryClient, scope);
    },
  });
}
