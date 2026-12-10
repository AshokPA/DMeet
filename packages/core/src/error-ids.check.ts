// Type-only guard, never bundled: fails `npm run typecheck` when DMeetErrorId (written by
// scripts/error-docs.ts) no longer lists exactly the ids of the registry's entries.
import type * as Registry from './error-ids.js';
import type { DMeetErrorId } from './error-ids.js';

type Derived = Extract<(typeof Registry)[keyof typeof Registry], { readonly id: number; readonly code: string }>['id'];
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export const errorIdUnionIsCurrent: Same<Derived, DMeetErrorId> & Same<number extends DMeetErrorId ? false : true, true> = true;
