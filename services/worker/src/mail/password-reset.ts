import { createResetToken, resetLink, resettableAccount, type Db } from '@dmeet/db';

/** The part of a reset email that needs the database: whether there is an account, and its link. */
export interface ResetLinks {
  /** Null: nobody to send to (no such account, deactivated, or without a password). */
  account: (email: string) => Promise<{ userId: string } | null>;
  /** Makes the link just before it is sent. The one before it stops working. */
  create: (userId: string) => Promise<string>;
}

export const resetLinks = (db: Db, publicWebUrl: string): ResetLinks => ({
  account: (email) => resettableAccount(db, email),
  create: async (userId) => resetLink(publicWebUrl, await createResetToken(db, userId)),
});
