import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classify, refusalCodes, type Refusal } from '../src/mail/classify.js';

const smtp = (responseCode: number, response: string, command: string, code = 'EENVELOPE') =>
  Object.assign(new Error(response), { code, responseCode, response: `${responseCode} ${response}`, command });

describe('what a failed send means', () => {
  const cases: [string, unknown, Refusal][] = [
    ['the Gmail daily limit, at the recipient', smtp(550, '5.4.5 Daily user sending limit exceeded. For more information', 'RCPT TO'), 'limited'],
    ['the Gmail daily limit, at the content', smtp(550, '5.4.5 Daily user sending limit exceeded.', 'DATA', 'EMESSAGE'), 'limited'],
    ['a Workspace relay limit', smtp(550, '5.4.5 Daily SMTP relay limit exceeded for user.', 'RCPT TO'), 'limited'],
    ['another provider limit', smtp(451, '4.7.1 Sending quota exceeded', 'MAIL FROM'), 'limited'],
    ['a full mailbox of the recipient', smtp(552, '5.2.2 The recipient is over quota', 'RCPT TO'), 'address'],
    ['an address that does not exist', smtp(550, '5.1.1 The email account that you tried to reach does not exist', 'RCPT TO'), 'address'],
    ['a wrong app password', smtp(535, '5.7.8 Username and Password not accepted', 'AUTH PLAIN', 'EAUTH'), 'rejected'],
    ['a sign-in that fails for now', smtp(454, '4.7.0 Temporary authentication failure', 'AUTH PLAIN', 'EAUTH'), 'temporary'],
    ['a sender the server refuses', smtp(553, '5.1.8 Sender address rejected', 'MAIL FROM'), 'rejected'],
    ['a temporary refusal', smtp(421, '4.3.0 Try again later', 'RCPT TO'), 'temporary'],
    ['a refused message', smtp(552, '5.7.0 Message content not allowed', 'DATA', 'EMESSAGE'), 'message'],
    ['no connection', Object.assign(new Error('connect'), { code: 'ESOCKET' }), 'unreachable'],
    ['a time-out', Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }), 'unreachable'],
    ['no encryption', smtp(500, 'command not recognized', 'STARTTLS', 'ETLS'), 'unreachable'],
    ['anything else', new Error('what'), 'temporary'],
  ];
  for (const [name, err, expected] of cases) it(`${name}: ${expected}`, () => assert.equal(classify(err), expected));

  it('keeps only the codes for the log', () => {
    assert.deepEqual(refusalCodes(smtp(550, '5.1.1 <sara@example.com> unknown', 'RCPT TO')), { code: 'EENVELOPE', smtp: '550 5.1.1' });
  });
});
