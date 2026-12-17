# apps/web: DMeet web app

React 19 + Vite 8 + TypeScript, with:

- TanStack Router (file-based) and TanStack Query
- Zustand
- Tailwind CSS 4
- lucide-react icons
- i18next (en, ar)
- sonner toasts

The desktop app (Electron) will load this same app. Dev server: `npm run dev:web` → http://localhost:5173. The DMeet server must be on :4000.

## Where code goes

What's shared and what's web-only decides where code goes. Code that could run on React Native does **not** belong in this app.

| Kind of code | Location |
|---|---|
| WebSocket, signaling, WebRTC, reconnect | `packages/core` (`@dmeet/core`) |
| Meeting state and hooks (`MeetingProvider`, `useParticipants`, `useMeetingSession`…) | `packages/react` (`@dmeet/react`) |
| Translations, language metadata (RTL), i18next setup, error message keys | `packages/i18n` (`@dmeet/i18n`) |
| App logic with no DOM: stores (preferences, call UI), meeting codes, gallery layout, notification and action hooks | `packages/shared` (`@dmeet/shared`) |
| Server data: TanStack Query hooks for the DMeet API and the shared `queryKeys` list (pages only call the hooks) | `packages/shared` (`@dmeet/shared`) |
| DOM and web UI | `apps/web/src` (this app) |

What belongs in `apps/web/src`:

- Components and Tailwind styling.
- Hooks that touch the DOM: media queries, the theme class, clipboard, getUserMedia previews, ResizeObserver.
- The sonner notifier adapter.

If a new hook or store has no DOM code, put it in `@dmeet/shared` instead.

## Layout of `src/`

```
app/            providers.tsx (Query, DMeet, Notifier, i18n, theme/lang sync, Toaster), router.ts
routes/         TanStack file routes: __root, index (home), $meetingId (meeting), new (starts an instant meeting; `?options=1` opens the options first), login, register, invite.$token, app.* (portal). routeTree.gen.ts is generated, don't edit it
components/ui/  design-system primitives: Typography, Button, IconButton, Tooltip, Avatar, Badge, Card,
                Switch, TextField, TextArea, Select, SegmentedControl, Popover, Menu, Dialog, Spinner (export via index.ts)
components/layout/   AppHeader, Logo, ThemeToggle, LanguageSwitcher, NotFound
components/settings/ SettingsDialog, DeviceSelect
features/auth/       sign-in, sign-up (invite-only: from an invitation link, or the "you need an invitation" card), invitation pages
features/portal/     /app portal: PortalLayout (role-based sidebar, RequirePage), meetings, insights, admin (people with invitations and resend, roles, company with the Super admin card, audit, profile, platform with new company and Super admin links in platform/)
features/home/       home page and NewMeetingMenu (instant, instant with options, for later, personal room; sign-in link when signed out)
features/meeting-setup/ MeetingSetupDialog (instant, later and personal-room modes, lazy-loaded), MeetingOptionsForm, PasscodeField, InviteesField, NewMeetingPage (/new)
features/meeting/    MeetingGate (checks the code with the API and lazy-loads MeetingPage only for a joinable meeting) → MeetingPage (pre-join → waiting → room → ended)
  components/prejoin | room | panels | status (MeetingUnavailable: no such meeting, ended, cancelled, can't reach DMeet)
  hooks/             web-only: use-camera-preview (runs the preview through the chosen background), use-audio-level
  effects/           background effects: engine (lazy @dmeet/effects with Vite asset URLs), use-video-effects (support, warm-up, uploads, the saved choice resolved), background-library (uploads in IndexedDB, this device only), BackgroundPicker (lazy), BackgroundPanel (in-call side panel)
hooks/          web-only: use-theme, use-language, use-media-query, use-devices (TanStack Query),
                use-click-outside, use-copy, use-element-size
lib/            cn, dmeet-client (the one DMeet instance, with the lazy effects engine), effects-debug (test hooks under ?debug=true), api (the one API client, createApi from @dmeet/shared), notifier (sonner adapter), links, redirect
config/env.ts   VITE_DMEET_SIMULCAST (true: cameras send three sizes; default off), VITE_DMEET_API_URL (API origin; default this site, Vite proxies /api to :4100), VITE_DMEET_SERVER_URL, from .env.development (dev: ws://localhost:4000) or
                .env.production (build and deploy: wss://<domain>/ws; the deploy scripts read the domain from it)
styles/index.css design tokens (light + .dark), fonts, animations
```

## Rules

- **Text:** everything goes through `t()`, with keys in `packages/i18n/src/locales/en.json` and `ar.json`, and both files updated together. `t()` is typed against en.json. Run `npm run typecheck -w @dmeet/i18n`: it fails on missing keys. Never put a hard-coded user-visible string in JSX.
- **Typography:** use `<Typography variant=…>` for text. The variants are display, h1–h4, title, body-lg, body, body-sm, description, label, caption and overline; they take an optional `tone`, `weight`, `align`, `truncate` and `as`. Don't hand-roll font sizes.
- **Buttons:**
  - `<Button>` takes `variant` (primary, secondary, outline, ghost, soft, danger, danger-soft, link), `size` (sm–xl), `shape`, `startIcon`/`endIcon` and `loading`.
  - For an icon on its own, use `<IconButton icon label>`. `label` is required: it's the aria-label and the tooltip.
  - Call controls use `ControlButton` with `state` set to on, off or active.
- **Icons:** lucide-react only. Pass the component (`icon={Mic}`), not an element. Icons that point a direction (arrows, send) get `flipInRtl`, or `rtl:-scale-x-100`.
- **Colors:** use the semantic tokens only: `bg-canvas`, `bg-surface`, `bg-surface-muted`, `text-fg`, `text-fg-muted`, `text-fg-subtle`, `border-border`, `bg-primary`, `bg-primary-soft`, `bg-danger`, `bg-tile` and so on. Never hard-code hex values or `dark:` color pairs. Both themes come from the CSS variables in `styles/index.css`. Video tiles stay dark in both themes.
- **RTL:** use logical classes only: `ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`, `rounded-s-`/`rounded-e-`. Never use `ml`/`mr`/`left`/`right`. When something is centred with a translate, add an `rtl:` counterpart (see Tooltip).
- **Layout:** what goes on the big tile and in the filmstrip is decided by `useStageLayout` / `stageLayout()` in `@dmeet/shared` (pin, then screen share, then spotlight, then the layout choice). `VideoStage` only measures the area and draws `GalleryLayout` or `StageLayout`. Tiles take a `participantId` and read their own participant, so a speaking ring re-renders one tile.
- **State:**
  - Meeting data comes from `@dmeet/react` hooks.
  - Meeting actions are called on `useMeeting()` and wrapped in `run()` from `useRunAction()`, so errors show as toasts.
  - App-wide preferences use `usePreferences`, and call-screen UI uses `useRoomUi` (both from `@dmeet/shared`).
  - Component state stays local.
  - Don't use Redux. Don't make a new React context unless a value really is per-subtree.
- **Notifications:** use `useNotifier()` from `@dmeet/shared`, not sonner directly. Only `lib/notifier.ts` and the `<Toaster>` import sonner.
- **Data fetching:** use TanStack Query for anything async and cacheable, such as the device list and every API call (`useApi().api`). Meeting state is never stored in Query.
- **Auth and roles:** `useAuth()` (who is signed in), `useCan()` and `portalPages()` from `@dmeet/shared`. Wrap portal pages in `<RequirePage page=…>`; the API checks permissions again.
- **Brand and motion:** Lagoon (`primary`) and Coral (`accent`, `accent-soft`) on warm neutrals; the logo is `LogoMark` in `components/layout/Logo.tsx` (keep `public/favicon.svg` and `frontend/favicon.svg` in step; after changing the mark, regenerate `public/favicon.ico` and `public/apple-touch-icon.png` with `node apps/web/scripts/make-icons.mjs .`). The six background pictures in `src/assets/backgrounds` are DMeet's own, drawn by `node apps/web/scripts/make-backgrounds.mjs .` (1280×720 WebP plus 320×180 thumbnails); their ids are `BACKGROUND_PRESETS` in `@dmeet/shared`. Animations: `animate-enter` (stagger with `animationDelay`), `animate-live`, `animate-drift`, `animate-bob`, the `lift` card utility, `sheen` on primary buttons, `<Aurora />` behind hero pages. All of it is switched off under prefers-reduced-motion.
- **Charts:** series colors come from `--series-1…8` in `styles/index.css` (validated palette, light and dark); follow the dataviz skill.
- **Password and email tests** (`tests/e2e/email.portal.mjs`, part of `npm run test:portal`): keep password-card, current-password, new-password, new-password-again, change-password, forgot-link, forgot-email, forgot-submit, forgot-sent, forgot-unavailable, reset-submit, reset-done, reset-sign-in, reset-invalid and email-banner.
- **Tests:** keep the `data-testid` hooks that `tests/e2e/web.test.mjs` uses (display-name, join-button, meeting-room, tile-local/remote/screen, control-* (including control-screen, turned off when only hosts may share, control-layout and the phone control-more), participant-row (with data-participant) and its row-menu, chat-input, ended-title, preview; for host controls: mute-all, mute-all-dialog, mute-all-allow-unmute, mute-all-confirm, feature-chat, feature-reactions, feature-screenShare, feature-selfUnmute, lower-all-hands, row-stop-share, tile-stop-share, remove-dialog, remove-block, remove-confirm, blocked-list, blocked-row (with data-participant), blocked-allow, mic-locked, chat-off-notice (with data-reason: blocked or meeting), control-react, row-stop-video, row-ask-video, row-block-chat, row-allow-chat, row-chat-blocked; for layouts: stage-main (with data-participant and data-reason: pin, screen, spotlight or speaker), stage-strip, strip-more, tile-menu, tile-pin, tile-unpin, tile-spotlight, tile-remove-spotlight, badge-pinned, badge-spotlighted, layout-auto, layout-gallery, layout-speaker; for creating meetings: new-meeting, new-instant, new-instant-options, new-later, new-personal-room, meeting-setup, setup-title, setup-submit, meeting-passcode, option-screenShare, option-chat, later-link, later-join, unavailable-title (with data-reason), unavailable-retry, unavailable-start-new; in the portal: personal-room-card, personal-room-code, personal-room-start, personal-room-copy, personal-room-edit, personal-room-regenerate, confirm-regenerate, start-instant-options; for roles and companies (`tests/e2e/portal.test.mjs`): my-role, owner-badge, member-row (with data-email), member-role, member-actions, member-role-option-<key or name>, members-search, invite-role, roles-page, role-new, role-card (with data-role-key and data-role-name), role-locked, role-edit, role-delete, role-dialog, role-name, role-perm-<permission>, role-save, role-reassign, role-delete-confirm, owner-card, transfer-owner, transfer-to, transfer-password, transfer-confirm, ownerless-banner, meeting-invitees, invitee-chip, invitee-suggestion, meeting-relation (with data-relation), meeting-org, meeting-invitee-list, option-lobbyBypass, empty-state; for invite-only sign-up: register-invite-only, register-join-meeting, login-invite-hint, register-owner-badge, register-company-name, invite-invalid (with data-reason: expired, revoked, accepted, not-found), invite-owner-badge, invite-expires, invite-company-name, invite-register, invite-accept, invite-link, invitation-row (with data-email), invitation-resend, invitation-expired, company-invite-only, platform-new-company, platform-company-name, platform-owner-email, platform-create-submit, platform-invite-link, platform-org-row (with data-org), platform-owner-status (with data-status: owner, pending, expired, none), platform-resend-owner, platform-resend-email, platform-resend-submit, platform-withdraw-owner; for background effects (`tests/e2e/effects.web.mjs`): effects-open, effects-panel, effect-option (with data-effect: none, blur-soft, blur-full, preset-<id>, upload-<id>), effect-selected, effects-upload (the file input), effect-remove, effects-unsupported (with data-reason), effects-preparing, effects-saved-unavailable, control-backgrounds, tile-backgrounds). With `?debug=true`, `&effects=allow-software` lets effects run on a software GPU and `&effects=unsupported` shows the unsupported state; `window.__dmeetEffectsFail()` fails the running effect and `window.__dmeetEffectsSelfTest()` is used by `npm run test:prod`. `?debug=true` exposes `window.meeting`.

## Checks

```powershell
npm run typecheck -w @dmeet/web      # tsc -b
npm run build -w @dmeet/web          # production bundle → apps/web/dist
npm run test:web                     # browser e2e (needs media server + DMeet server + dev server)
```
