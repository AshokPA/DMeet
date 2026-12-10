---
name: dmeet-frontend
description: Build or change DMeet UI the agreed way. Covers adding or editing a screen, component, hook, store, translation, theme token or meeting feature in apps/web, and deciding what goes in the shared packages (@dmeet/react, @dmeet/shared, @dmeet/i18n) so the future React Native and Electron apps can reuse it. Use for any frontend task in DMeet.
---

# DMeet frontend work

Read `apps/web/CLAUDE.md` first: it has the folder map and the rules. This skill is the step-by-step version.

## 1. Decide where the code lives

Ask: "Would the React Native app need this exact logic?"

- **Yes, and there's no DOM or UI in it** → `packages/shared` (`@dmeet/shared`): stores, helpers, hooks that turn meeting events into behavior. Anything platform-specific (toasts, storage) comes in through an adapter: `Notifier` / `NotifierProvider`, or `setPersistStorage`.
- **It's generic meeting state for any customer's app** → `packages/react` (`@dmeet/react`). This package is sold, so give it a stable API, JSDoc, and update `packages/react` exports.
- **It's user-visible text** → `packages/i18n/src/locales/en.json` and `ar.json`. Write both; the Arabic must be real, natural Arabic, not left in English.
- **It loads or changes server data** → a hook in `packages/shared` (`useMembers`, `useCreateMeeting`…) using a cache name from the shared `queryKeys` list. Pages never call `useQuery`/`useMutation` with `api.*` themselves. Queries over browser APIs (devices, permissions) stay in `apps/web/src/hooks`.
- **It needs the DOM, CSS or a browser API** → `apps/web/src`. Heavy code that only one page needs (the SDK, charts, the Arabic translations) is loaded on demand.

Never import `react-dom`, `window`, `document`, `localStorage`, `navigator.mediaDevices` or sonner inside `packages/shared`, `packages/react` or `packages/i18n`.

## 2. Build UI from the primitives

Compose from `@/components/ui`:

- **Text:** `Typography` (or the `Heading`/`Text`/`Description`/`Caption` shorthands).
- **Buttons:** `Button`, `IconButton`.
- **Form controls:** `TextField`, `Select`, `Switch`, `SegmentedControl`.
- **Overlays:** `Popover` + `Menu`/`MenuItem`, `Dialog`, `Tooltip`.
- **Display:** `Avatar`, `Badge`, `Card`, `Spinner`.

If something is missing, add a new primitive to `components/ui` (cva variants, `cn()`, forwarded ref, exported from `index.ts`) rather than styling one-off markup in a feature.

Styling checklist:

- [ ] Semantic color tokens only (`bg-surface`, `text-fg-muted`, `bg-primary`…). If a new token is needed, add it to `:root`, `.dark` and `@theme inline` in `styles/index.css`.
- [ ] Logical spacing and position (`ms/me/ps/pe/start/end`) so Arabic mirrors correctly. Directional icons get `flipInRtl`.
- [ ] Every interactive icon has an accessible label (`IconButton label`).
- [ ] Works at 390 px wide (phone) and in both themes.

## 3. Meeting features end to end

A new meeting capability touches these layers in order:

1. **Protocol:** `packages/core/src/protocol.ts`.
2. **Server:** `middleware/src/signaling/handlers.ts` (zod schema), then `middleware/src/meetings/meeting.ts`.
3. **SDK:** `packages/core/src/meeting.ts`, plus its README.
4. **Store mirror** (if it's new state): `packages/react/src/store.ts`, plus a hook in `hooks.ts`.
5. **Shared behavior** (notifications, UI state): `packages/shared`.
6. **Web UI:** `apps/web/src/features/meeting/...`.
7. **Translations:** `en.json` and `ar.json`.

## 4. Verify

```powershell
npm run typecheck            # all workspaces, including the i18n key check
npm run test:web             # needs the stack running (use the dmeet-stack skill)
bash .claude/skills/dmeet-review/check.sh   # project rule checks
```

Errors are shown by id: `useErrorDetails()` / `describeError()` give the text (`errors.<id>`, then its category, then the legacy code) and the reference; show it with `<FormError error={err} />`, a toast through `useRunAction`, or `<ErrorReference reference>`. A new error id needs `errors.<id>` in both `en.json` and `ar.json` (see Errors in `dmeet-standards`).

Then look at the screenshots in `tests/e2e/shots/web-*.png`: light and dark, English and Arabic. For layout changes, also check a phone viewport (390×844).
