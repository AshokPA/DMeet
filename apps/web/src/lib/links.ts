import { meetingLink } from '@dmeet/shared';

/** The shareable link to a meeting on this web app. */
export const shareLink = (code: string) => meetingLink(code, location.origin);
