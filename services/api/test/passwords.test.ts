import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { changePasswordSchema, loginSchema, PASSWORD_MIN_LENGTH, registerSchema } from '@dmeet/contracts';
import { PASSWORD_TOO_COMMON } from '@dmeet/core/errors';
import { COMMON_PASSWORDS } from '../src/lib/common-passwords.js';
import { ApiError } from '../src/lib/errors.js';
import { assertUncommonPassword, isCommonPassword } from '../src/lib/passwords.js';

const EMAIL = 'olivia.owner@acme.test';
const accepts = (newPassword: string) => changePasswordSchema.safeParse({ currentPassword: 'x', newPassword }).success;

describe('the length of a new password', () => {
  it('is 12 to 128 characters, the same for sign-up and change', () => {
    assert.equal(PASSWORD_MIN_LENGTH, 12);
    for (const [length, ok] of [
      [11, false],
      [12, true],
      [128, true],
      [129, false],
    ] as const) {
      const password = 'k'.repeat(length);
      assert.equal(accepts(password), ok, `change, ${length}`);
      assert.equal(registerSchema.safeParse({ displayName: 'A', email: EMAIL, password }).success, ok, `sign-up, ${length}`);
    }
  });

  it('has no other rule: spaces, Arabic and a single kind of character are fine', () => {
    for (const password of ['four quiet green boats', 'قهوة الصباح مع الجيران', 'تسعةكواكبصغيرة', '  leading and trailing  ']) {
      assert.ok(accepts(password), password);
      assert.equal(isCommonPassword(password, EMAIL), false, password);
    }
  });

  it("doesn't apply to a password someone already has", () => {
    assert.ok(loginSchema.safeParse({ email: EMAIL, password: 'old-pass' }).success);
    assert.ok(changePasswordSchema.safeParse({ currentPassword: 'old-pass', newPassword: 'four quiet green boats' }).success);
  });
});

describe('common passwords', () => {
  it('are a list of about 2,000, all long enough to matter, in lower case', () => {
    assert.ok(COMMON_PASSWORDS.size > 1900 && COMMON_PASSWORDS.size <= 2000, String(COMMON_PASSWORDS.size));
    for (const p of COMMON_PASSWORDS) {
      assert.ok(p.length >= PASSWORD_MIN_LENGTH, p);
      assert.equal(p, p.toLowerCase());
      assert.ok(!p.includes('@'), p);
    }
  });

  it('are refused in any case, with 10106', () => {
    for (const p of ['1qaz2wsx3edc', '1QAZ2wsx3edc', 'Administrator', '123456789012']) {
      assert.throws(
        () => assertUncommonPassword(p, EMAIL),
        (e: unknown) => e instanceof ApiError && e.def === PASSWORD_TOO_COMMON,
        p,
      );
    }
  });

  it('include your own email and "dmeet" with little added', () => {
    for (const p of ['olivia.owner@acme.test', 'Olivia.Owner1', 'oliviaowner123', 'dmeet-dmeet-1', 'DMeet20262026', 'Password123456', 'acmeacmeacme!!'])
      assert.ok(isCommonPassword(p, EMAIL), p);
  });

  it("don't include a good password that happens to contain one of those words", () => {
    for (const p of ['owner of seven kites', 'dmeet runs on cold coffee', 'e2e-dev-password-1']) assert.equal(isCommonPassword(p, EMAIL), false, p);
    // A short name is part of many words, so it doesn't count.
    assert.equal(isCommonPassword('alabaster-plinth', 'al@acme.test'), false);
  });
});
