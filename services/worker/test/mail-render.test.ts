import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanName, renderEmail, roleName, type MessageKey } from '../src/mail/render.js';

const messages: MessageKey[] = ['password-reset', 'invitation', 'owner-invitation', 'password-changed', 'test'];
const params = { org: 'Acme', inviter: 'Sara', role: 'Admin', minutes: '60', at: '17 December 2026', until: '19 December 2026' };
const link = 'https://meet.example.com/invite/a?b=1&c=2';

describe('email messages', () => {
  for (const message of messages) {
    for (const locale of ['en', 'ar'] as const) {
      it(`${message} in ${locale} is complete, as HTML and as text`, () => {
        const mail = renderEmail({ message, locale, params, link });
        for (const part of [mail.subject, mail.html, mail.text]) {
          assert.ok(part.trim());
          assert.doesNotMatch(part, /\{\{|undefined/);
        }
        assert.ok(mail.text.includes(link));
        assert.ok(mail.html.includes('href="https://meet.example.com/invite/a?b=1&#38;c=2"'));
        assert.match(mail.html, locale === 'ar' ? /<html lang="ar" dir="rtl">/ : /<html lang="en" dir="ltr">/);
        // The link reads left to right in Arabic too, and nothing is loaded from outside.
        assert.match(mail.html, /<p dir="ltr"/);
        assert.doesNotMatch(mail.html, /<img|<script|url\(/);
        assert.doesNotMatch(mail.subject, /[\r\n]/);
      });
    }
  }

  it('escapes names in the HTML', () => {
    const { html } = renderEmail({ message: 'invitation', locale: 'en', link, params: { ...params, org: '<a href="x">Acme</a>' } });
    assert.ok(!html.includes('<a href="x">'));
    assert.ok(html.includes('&#60;a href=&#34;x&#34;&#62;'));
  });

  it('keeps a Latin name in its place in Arabic text', () => {
    assert.ok(renderEmail({ message: 'invitation', locale: 'ar', link, params }).subject.includes('\u2068Acme\u2069'));
  });
});

describe('names in emails', () => {
  it('lose line breaks, direction characters and links', () => {
    assert.equal(cleanName('Acme\r\nBcc: x@example.com'), 'Acme Bcc: x@example.com');
    assert.equal(cleanName('\u202eAcme\u2066\u200b'), 'Acme');
    assert.equal(cleanName('Win https://evil.example'), 'Win https evil.example');
    assert.equal(cleanName('شركة النور'), 'شركة النور');
  });

  it('are cut to 80 characters', () => {
    assert.equal([...cleanName('😀'.repeat(200))].length, 80);
  });

  it('translate only the built-in roles', () => {
    assert.equal(roleName('Admin', 'ar'), 'مسؤول');
    assert.equal(roleName(undefined, 'en'), 'Employee');
    assert.equal(roleName('Sales', 'ar'), 'Sales');
  });
});
