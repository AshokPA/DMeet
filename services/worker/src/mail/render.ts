import type { EmailLocale } from '@dmeet/contracts';
import ar from '@dmeet/i18n/emails/ar.json' with { type: 'json' };
import en from '@dmeet/i18n/emails/en.json' with { type: 'json' };

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const TEXTS: Record<EmailLocale, typeof en> = { en, ar };
export type MessageKey = Exclude<keyof typeof en, 'common' | 'roles'>;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A company's or person's name, safe to show. Whoever can invite chooses it, so it can't hold a link,
 * a second line, or characters that turn the text around it the other way.
 */
export function cleanName(name: string): string {
  const oneLine = name
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replaceAll('://', ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...oneLine];
  return chars.length > 80 ? `${chars.slice(0, 79).join('').trimEnd()}…` : oneLine;
}

/** A moment in UTC, in the email's language: there is no time zone to rely on. */
export function formatUtc(iso: string, locale: EmailLocale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso));
}

/** The role's name: the built-in ones are translated (their names are reserved), others are shown as written. */
export function roleName(role: string | undefined, locale: EmailLocale): string {
  const key = (role ?? 'employee').toLowerCase();
  const { roles } = TEXTS[locale];
  return key === 'admin' || key === 'employee' ? roles[key] : cleanName(role ?? '');
}

const fill = (text: string, params: Record<string, string>, show: (value: string) => string) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, name: string) => (params[name] === undefined ? all : show(params[name])));

const FONT = "font-family:'IBM Plex Sans','IBM Plex Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif;";
const BODY = `margin:0 0 16px;font-size:16px;line-height:1.6;color:#12201d;${FONT}`;
const SMALL = `margin:0 0 8px;font-size:13px;line-height:1.6;color:#55635f;${FONT}`;
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** One message: the HTML layout and its plain-text version. Names in `params` must already be clean. */
export function renderEmail(input: { message: MessageKey; locale: EmailLocale; params: Record<string, string>; link: string }): RenderedEmail {
  const { locale, params, link } = input;
  const t = TEXTS[locale][input.message];
  const { common } = TEXTS[locale];
  const rtl = locale === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const side = rtl ? 'right' : 'left';
  // A Latin name inside Arabic (or the other way round) must not reorder the words next to it.
  const plain = (s: string) => fill(s, params, (v) => (rtl ? `\u2068${v}\u2069` : v));
  const html = (s: string) => fill(escapeHtml(s), params, (v) => `<bdi>${escapeHtml(v)}</bdi>`);
  const href = escapeHtml(link);

  return {
    subject: plain(t.subject),
    text: `${[plain(t.heading), plain(t.body), plain(t.more), `${t.button}:\n${link}`, t.footer, common.automatic].join('\n\n')}\n`,
    html: `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(plain(t.subject))}</title>
</head>
<body style="margin:0;padding:0;background:#f6f5f1;">
<table ${TABLE} width="100%" dir="${dir}" style="background:#f6f5f1;">
<tr><td align="center" style="padding:32px 16px;">
<table ${TABLE} width="100%" style="max-width:520px;">
<tr><td align="${side}" style="padding:0 8px 16px;font-size:20px;font-weight:700;color:#0b7a66;${FONT}">DMeet</td></tr>
<tr><td align="${side}" style="background:#ffffff;border:1px solid #e4e1d8;border-radius:16px;padding:32px 28px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.35;font-weight:700;color:#12201d;${FONT}">${html(t.heading)}</h1>
<p style="${BODY}">${html(t.body)}</p>
<p style="${BODY}">${html(t.more)}</p>
<table ${TABLE} style="margin:24px 0;"><tr>
<td style="background:#0b7a66;border-radius:12px;"><a href="${href}" style="display:inline-block;padding:13px 24px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;${FONT}">${escapeHtml(t.button)}</a></td>
</tr></table>
<p style="${SMALL}">${escapeHtml(common.linkHelp)}</p>
<p dir="ltr" align="${side}" style="margin:0;font-size:13px;line-height:1.6;word-break:break-all;${FONT}"><a href="${href}" style="color:#0b7a66;">${href}</a></p>
</td></tr>
<tr><td align="${side}" style="padding:20px 8px 0;">
<p style="${SMALL}">${escapeHtml(t.footer)}</p>
<p style="${SMALL}">${escapeHtml(common.automatic)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`,
  };
}
