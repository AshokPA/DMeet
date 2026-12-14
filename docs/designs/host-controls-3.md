# Host controls 3

Status: built

Scope, from the request: "implement turn off others video. Request to turn on video. Block messages for a participant."

1. Turn off someone's camera: already built (`stop-video`, `video-stopped-by-host`). Research only how others behave afterwards: can the person turn it back on, and is there a hard-off like hard mute.
2. **New:** a host or co-host asks one participant to turn their camera on (the camera counterpart of "Ask to unmute").
3. **New:** stop one participant sending chat messages while chat stays on for everyone else.

## Research

### Daily

**1. After a camera is turned off**
- `updateParticipant(sessionId, { setVideo: false })` turns a remote camera off; it "Requires participant admin permission". Failed calls are "Silently ignored if not possible" ([updateParticipant](https://docs.daily.co/reference/daily-js/instance-methods/update-participant)).
- This is a soft off: the docs say nothing that stops the person turning the camera back on. The hard off is taking `'video'` out of `canSend` ("Camera video track"). The docs don't say what happens to a track already being sent when the permission is removed ([DailyParticipantPermissions](https://docs.daily.co/reference/daily-js/types/daily-participant-permissions.md)). Permission changes reach everyone as `participant-updated` ([permissions guide](https://docs.daily.co/docs/daily-js/guides/permissions.md)).

**2. Ask to turn the camera on**
- Not found: no "ask to start video" method or event in daily-js.
- Daily lets an admin turn a remote camera **on** directly with `setVideo: true`, with a warning: "Remotely controlling another participant's camera or microphone is a potential privacy issue. Use deliberately." The browser must have been given camera access at least once. For audio, only owners may unmute others, and it "is strongly discouraged as a privacy concern" ([updateParticipant](https://docs.daily.co/reference/daily-js/instance-methods/update-participant)).
- An app can build a request itself with `sendAppMessage(data, sessionId)`: at most 4 KB per message, no rate limit, not stored, late joiners don't get it ([custom messages](https://docs.daily.co/docs/daily-js/guides/custom-messages)).
- Granting `canSend` video back to a person (for example after a raised hand) is how Daily's own audio guide handles "may speak" ([audio-only guide](https://docs.daily.co/docs/guides/features/audio-only)); the camera works the same way through `canSend`.

**3. Block chat for one person**
- Not found. `canSend`, `canReceive`, `canAdmin` and `hasPresence` cover media and admin rights only; there is no chat or app-message permission ([DailyParticipantPermissions](https://docs.daily.co/reference/daily-js/types/daily-participant-permissions.md)).
- Prebuilt chat is on or off per room (`enable_chat`) ([set room config](https://docs.daily.co/reference/rest-api/rooms/set-room-config), [chat blog](https://www.daily.co/blog/three-ways-to-add-chat-to-your-video-calls-with-the-daily-api/)). Custom apps build chat on `sendAppMessage`, which has no sender restrictions; blocking one person would have to be done by the app ([custom messages](https://docs.daily.co/docs/daily-js/guides/custom-messages), [messaging events](https://docs.daily.co/reference/daily-js/events/messaging-events)).

**Scaling:** not found.

### Zoom

**1. After a camera is turned off**
- The host or co-host can "Stop the participant's video stream or prompt them to start their video" from the participant's video icon or menu, on desktop, mobile and web ([managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- A participant whose video the host stopped can't start it again until the host asks them to; the client shows "You cannot start your video because the host has stopped it" (from general knowledge, not checked). The message exists ([dev forum](https://devforum.zoom.us/t/you-cannot-start-your-video-because-the-host-has-stopped-it/60037.md)). A community member writes that after "Ask to Start Video" the person can start at once or answer No, and either way "their ability to start later is restored" (not tested by them, not official) ([community](https://community.zoom.com/meetings-2/stopping-video-and-starting-video-for-participants-14644)).
- Meeting-wide hard off: Security menu, "Allow all participants to: Start video". The article doesn't say what happens to cameras already on. It doesn't apply in breakout rooms. "Suspend participant activities" turns off all video, audio and sharing and locks the meeting ([security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231)).

**2. Ask to turn the camera on**
- Host or co-host: "Ask to start video" (mobile: "Stop video/Ask to start video"; web: "Ask For Start Video") from the person's tile or the participants list. It's shown only when that person's video is off ([managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- The person gets a pop-up asking for permission and chooses ([community](https://community.zoom.com/meetings-2/stopping-video-and-starting-video-for-participants-14644)). The host can never start someone's camera directly (from general knowledge, not checked).
- With "Allow participants to start video" off, the host loses "Ask to Start Video" in the participants list (community answer, not official) ([community](https://community.zoom.com/meetings-2/stopping-video-and-starting-video-for-participants-14644)).
- Consent: Zoom's "Request permission to unmute participants" pre-approval is for audio. Not found: any pre-approved consent for video ([Caltech guide](https://www.imss.caltech.edu/services/voice-mobile-conference-calls/zoom/mute-or-unmute-all-participants)).
- No "ask everyone to start video" found. Rate limits or repeat-ask rules: not found.
- Meeting SDK (Windows): `CanAskAttendeeToStartVideo(userid)`, `AskAttendeeToStartVideo(userid)`, `CanStopAttendeeVideo(userid)`, `StopAttendeeVideo(userid)`; all return `SDKERR_SUCCESS` or an unnamed error. Requests arrive through an `IRequestStartVideoHandler` ([IMeetingVideoController](https://marketplacefront.zoom.us/sdk/meeting/windows/class_i_meeting_video_controller.html)).
- Meeting SDK (mobile): Android `onHostAskStartVideo`, iOS `onSinkMeetingVideoRequestUnmuteByHost`; one developer reports the iOS callback not firing ([dev forum](https://devforum.zoom.us/t/how-to-know-when-host-ask-to-start-video/29494.md)). Developers have asked to hide the web SDK's "The host has asked you to start your video" pop-up ([dev forum](https://devforum.zoom.us/t/is-it-possible-to-hide-the-host-has-asked-you-to-start-your-video-popup-by-web-sdk/31130)).
- Video SDK (web): not found. `Stream` has no method to stop or ask for another user's video; only own `stopVideo()`, and the audio counterpart `unmuteAudio(userId)` that sends a consent request (`host-ask-unmute-audio`) ([Stream reference](https://marketplacefront.zoom.us/sdk/custom/web/modules/stream.html)).

**3. Block chat for one person**
- Not in meetings. Zoom staff, 2020: "The feature you are looking for is not yet available in the Zoom client, so the SDK does not have this feature as well" ([dev forum](https://devforum.zoom.us/t/ability-for-host-to-disable-enable-chat-for-a-specific-participant/25706.md)). Users still ask for it ([community](https://community.zoom.com/chat-3/can-host-block-a-specific-user-from-sending-chat-messages-51248)). The current help article lists only meeting-wide chat, no per-person control ([managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- Meeting-wide: Security menu "Chat" on or off ([security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231)), and "Participants can chat with" (no one, host and co-hosts, everyone, everyone and directly). With "host and co-hosts", a participant picks one host to message; some users report it blocked chat completely ([university guide](https://answers.atlassian.syr.edu/wiki/spaces/whit/pages/152406761/Zoom+-+Chat+settings), [community](https://community.zoom.com/meetings-2/participants-can-t-message-hosts-even-when-host-only-option-is-enabled-17530)).
- Video SDK (web): `chatClient.setPrivilege(ChatPrivilege)` (host or manager), values `All`, `NoOne`, `EveryonePublicly` (public chat only, no private). Session-wide, not per user. A blocked `send()` rejects with `INSUFFICIENT_PRIVILEGES`; others: `IMPROPER_MEETING_STATE`, `INVALID_PARAMETERS` ([ChatClient](https://marketplacefront.zoom.us/sdk/custom/web/modules/chatclient.html)).

**Scaling:** not found.

### Google Meet

All host controls need Host management on; "Only hosts can access these controls" (host and co-hosts) ([host controls](https://support.google.com/meet/answer/16229038?hl=en&co=GENIE.Platform%3DDesktop)).

**1. After a camera is turned off**
- Not found: a host action that turns off one person's camera. "Don't watch" on a tile hides that video for the viewer only ([pin or mute](https://support.google.com/meet/answer/7501121?hl=en)).
- Hard off for everyone: Video lock ("Turn on their video" switch). Locked people can't turn the camera on until unlocked; hosts and co-hosts are exempt; after unlock "participants must manually turn on their cameras". Set from computer or iOS only, applies on every device; mobile apps too old for locks are removed and can rejoin when the lock is off ([lock audio and video](https://support.google.com/meet/answer/11274707?hl=en&co=GENIE.Platform%3DDesktop)). Locks carry into breakout rooms started later ([2021 update](https://workspaceupdates.googleblog.com/2021/10/google-meet-meeting-hosts-now-have-more.html)).

**2. Ask to turn the camera on**
- Not found. Meet's guidance for the mic is "For privacy reasons, you cannot unmute another person. Ask the participant to unmute their audio" (that is, ask out loud); nothing for cameras ([pin or mute](https://support.google.com/meet/answer/7501121?hl=en)).

**3. Block chat for one person**
- Not found per person. Meeting-wide "Send chat messages" switch; "participants can still read messages". Saved for the next meeting in recurring meetings or the same code; back on after one-time and instant meetings ([access tips](https://support.google.com/a/users/answer/11989526?hl=en)).

**Scaling:** not found.

### Teams (for reference)

- Camera: organizers, co-organizers and presenters can turn cameras off for all attendees or one person and stop them turning them back on ("Allow camera"); attendees switch the camera on themselves when allowed. Doesn't work when "Who can present" is Everyone. No "ask to turn on camera" found ([attendee audio and video](https://support.microsoft.com/en-us/teams/meetings/manage-attendee-audio-and-video-permissions-in-microsoft-teams-meetings); the per-person part is from host-controls-2 research, this fetch only showed the all-attendees switch).
- Chat: meeting-wide only (On, Off, In meeting only); per-user limits come from admin policies, not from the organizer during a meeting ([manage meeting chat](https://learn.microsoft.com/nb-no/MicrosoftTeams/manage-meeting-chat), [Q&A](https://learn.microsoft.com/en-us/answers/questions/4382012/turn-off-chat-function-during-live-meeting)). Anonymous participants can be stopped from chatting by admin policy ([sensitive meetings](https://learn.microsoft.com/pl-pl/microsoftteams/manage-chat-sensitive-meetings)).

### Comparison

| | Daily | Zoom | Google Meet |
|---|---|---|---|
| Who can use it | Participant admin (`canAdmin: 'participants'`) | Host and co-host | Host and co-host, Host management on |
| Stop one person's camera | `setVideo: false` (soft) | Stop video; person can't restart until asked (general knowledge) | Not found (only Video lock for all) |
| Hard camera off | Remove `video` from `canSend`, per person | "Allow participants to start video" off, meeting-wide | Video lock, meeting-wide; hosts exempt |
| Ask to turn camera on | Not built in; `setVideo: true` turns it on directly, with a privacy warning | "Ask to start video" per person, consent pop-up; hidden when video is locked (community) | Not found |
| Ask everyone | No | Not found | No |
| Rate limit on asking | Not found | Not found | n/a |
| Per-person chat block | Not found (no chat permission) | Not available (staff, 2020); meeting-wide only | Not found; meeting-wide "Send chat messages" |
| Chat-off: can still read | n/a | Not found | Yes |
| Meeting-wide chat API | `enable_chat` room property | `setPrivilege(All / NoOne / EveryonePublicly)`, `INSUFFICIENT_PRIVILEGES` on send | Switch only |

### What DMeet has today

From [docs/features.md](../features.md) (Host controls section), [docs/plan.md](../plan.md) (items 105-106, 158) and [docs/feature-gaps.md](../feature-gaps.md) ("Permissions per participant: who may send audio, video or screen", line 55, open). Neither "ask to turn on camera" nor a per-person chat block is listed anywhere.

| Request | Today | Code |
|---|---|---|
| 1. Turn off someone's camera | Built. `stop-video` → `stopVideo`: moderates the camera at StreamHub, sets `moderated.video` and `cameraOff`, sends `video-stopped-by-host { byId }`, broadcasts `participant-updated`. The SDK turns the local camera off and emits `videoStoppedByHost`. **Soft only:** `setMediaState({ cameraOff: false })` clears `moderated.video` and un-moderates, so the person can turn it straight back on. No camera lock exists (`MeetingFeatures` has `chat`, `reactions`, `screenShare`, `selfUnmute`, no video). `stopVideo` has no co-host-vs-host check, unlike `stopScreenShare` and `removeByHost` | `middleware/src/meetings/meeting.ts` (`stopVideo`, `setMediaState`); `packages/core/src/meeting.ts` (`video-stopped-by-host` case); `packages/core/src/protocol.ts` |
| 2. Ask to turn on camera | Not built. The audio pattern to mirror: `request-unmute` → `requestUnmute` sends `unmute-requested { byId }` to the person; under hard mute it also sets `unmuteAllowed`. SDK `requestUnmute()` and event `unmuteRequested`; web notice with an Unmute button. `request-unmute` and `stop-video` are only in the general limit (20/s, burst 60), not `BROADCAST_LIMIT`; there is no per-target cooldown | `meeting.ts` `requestUnmute`; `protocol.ts`; `middleware/src/signaling/rate-limit.ts`; `packages/shared/src/hooks/use-meeting-notifications.ts`; `apps/web/src/features/meeting/components/panels/ParticipantRow.tsx` |
| 3. Block chat for one person | Not built. Only the meeting-wide `features.chat` (`mayChat(role, features)`, hosts and co-hosts always may), checked in `sendChat` (error `CHAT_OFF`). Chat is public or private (`toId`); history (last 500) is sent on join, filtered to public plus your own private messages, so a blocked person could still read. `send-chat` has its own tighter limit (3/s, burst 10) | `meeting.ts` `sendChat`, join result `messages`; `protocol.ts` `mayChat`; `packages/react/src/hooks.ts` (`canChat`); `packages/shared/src/lib/meeting-permissions.ts` |
| Rejoin | Per-person flags (`moderated`, `unmuteAllowed`) are reset in `enter()` for a new or resumed seat. A per-person block would be lost on rejoin unless kept by user id, like the removal `blocklist` | `meeting.ts` `tryJoin`, `enter` |

### Must have / nice to have

**Must have**
- **Ask to turn on camera**, per person, host and co-host. The person gets a prompt naming who asked and chooses; the server never turns a camera on. Zoom has the request; Daily and Meet treat remote turn-on as a privacy risk (Daily warns, Meet refuses for mics), so consent is the expected rule. Mirror DMeet's own `request-unmute` (method, event to the target only, SDK method and event, a notice with a "Turn on camera" action, localized).
- Only offer it when the person's camera is off, as Zoom does. Refuse it on the server for someone not in the meeting (`PARTICIPANT_NOT_FOUND`).
- Repeat asks don't spam: a short per-target cooldown or putting it in `BROADCAST_LIMIT`. None of the three document a limit, so this is DMeet's own safety rule.
- **Block chat for one person**, host and co-host, undoable. Server-enforced in `sendChat`, for public and private messages, with a clear error (like `INSUFFICIENT_PRIVILEGES` in Zoom's SDK, `CHAT_OFF` in DMeet). None of the three offer it per person, but the user asked for it and Zoom users request it. The person can still read chat (Meet's rule for its chat switch), and sees a notice and a disabled composer saying the host turned their chat off. Others see an indicator on that person in the People panel, at least hosts.
- Hosts and co-hosts can't be chat-blocked (as every lock in all three exempts them). A co-host can't block the host (DMeet's existing rule for stop-share and remove).
- The chat block survives a drop and rejoin in the same session for signed-in users (keyed by user id, like the removal blocklist); otherwise leaving and joining again undoes it.
- SDK shape for customers: a per-person flag on `ParticipantInfo` (Daily puts permissions on the participant and sends `participant-updated`), a `mayChat` that takes it into account, and README updates.

**Nice to have**
- **Hard camera off**, the camera counterpart of hard mute: a meeting-wide "participants can turn on their camera" switch (`features`), enforced at StreamHub, hosts exempt, with "Ask to turn on camera" letting one person turn it on (like `unmuteAllowed`). Zoom and Meet have it meeting-wide; Daily per person via `canSend`. Today `stop-video` is soft.
- Per-person camera hard off ("stop video and keep it off"), as Zoom does (general knowledge) and Daily `canSend`.
- Co-host may not stop the host's camera (consistency with stop-share and remove).
- Chat block also stops reactions or hand raise (not asked; nobody does it per person).
- "Ask everyone to turn on camera": none of the three has it.
- A REST/server-side way to change one person's permissions (Daily `update-permissions`), already in feature-gaps as "Permissions per participant".

**Leave out**
- Turning someone's camera on directly (Daily `setVideo: true`): privacy risk; Daily warns against it and Zoom and Meet don't allow it.
- Pre-approved consent so a host can start cameras without asking (Zoom does it only for audio): the same privacy risk.
- Hiding chat from the blocked person (stopping them reading): no product found does this, and it cuts them off from links and instructions. Removal covers bad actors.
- Meet's removal of old mobile clients when a lock goes on: DMeet enforces on the server, so old clients can't get round it.
- Daily's full `canSend` / `canReceive` model: wider than this request; stays in feature-gaps.

### Sources

Daily
- https://docs.daily.co/reference/daily-js/instance-methods/update-participant
- https://docs.daily.co/reference/daily-js/types/daily-participant-permissions.md
- https://docs.daily.co/docs/daily-js/guides/permissions.md
- https://docs.daily.co/docs/guides/features/audio-only
- https://docs.daily.co/docs/daily-js/guides/custom-messages
- https://docs.daily.co/reference/daily-js/events/messaging-events
- https://docs.daily.co/reference/rest-api/rooms/set-room-config
- https://www.daily.co/blog/three-ways-to-add-chat-to-your-video-calls-with-the-daily-api/

Zoom
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231
- https://community.zoom.com/meetings-2/stopping-video-and-starting-video-for-participants-14644
- https://devforum.zoom.us/t/you-cannot-start-your-video-because-the-host-has-stopped-it/60037.md
- https://devforum.zoom.us/t/how-to-know-when-host-ask-to-start-video/29494.md
- https://devforum.zoom.us/t/is-it-possible-to-hide-the-host-has-asked-you-to-start-your-video-popup-by-web-sdk/31130
- https://marketplacefront.zoom.us/sdk/meeting/windows/class_i_meeting_video_controller.html
- https://marketplacefront.zoom.us/sdk/custom/web/modules/stream.html
- https://marketplacefront.zoom.us/sdk/custom/web/modules/chatclient.html
- https://devforum.zoom.us/t/ability-for-host-to-disable-enable-chat-for-a-specific-participant/25706.md
- https://community.zoom.com/chat-3/can-host-block-a-specific-user-from-sending-chat-messages-51248
- https://community.zoom.com/meetings-2/participants-can-t-message-hosts-even-when-host-only-option-is-enabled-17530
- https://answers.atlassian.syr.edu/wiki/spaces/whit/pages/152406761/Zoom+-+Chat+settings
- https://www.imss.caltech.edu/services/voice-mobile-conference-calls/zoom/mute-or-unmute-all-participants

Google Meet
- https://support.google.com/meet/answer/16229038?hl=en&co=GENIE.Platform%3DDesktop
- https://support.google.com/meet/answer/11274707?hl=en&co=GENIE.Platform%3DDesktop
- https://support.google.com/meet/answer/7501121?hl=en
- https://support.google.com/a/users/answer/11989526?hl=en
- https://workspaceupdates.googleblog.com/2021/10/google-meet-meeting-hosts-now-have-more.html

Teams
- https://support.microsoft.com/en-us/teams/meetings/manage-attendee-audio-and-video-permissions-in-microsoft-teams-meetings
- https://learn.microsoft.com/nb-no/MicrosoftTeams/manage-meeting-chat
- https://learn.microsoft.com/en-us/answers/questions/4382012/turn-off-chat-function-during-live-meeting
- https://learn.microsoft.com/pl-pl/microsoftteams/manage-chat-sensitive-meetings

## Design

### Summary

We'll add two live-meeting host actions, both on the DMeet server over WebSocket. Neither touches StreamHub or the database.
- **Ask to turn on camera** (`request-video`): sends a prompt to one person only. The server never turns a camera on. A per-person cooldown of 10 seconds quietly drops repeat asks.
- **Turn off chat for one person** (`set-chat-blocked`): a `chatBlocked` flag on the participant, enforced in `sendChat` for public and private messages. The person can still read chat. A signed-in user stays blocked across rejoins in the same session (kept by user id, like the removal blocklist). A guest stays blocked only while their 30-second seat is held.

"Turn off camera" stays soft for now. The design recommends one change: co-hosts may no longer turn off the host's camera. A hard camera lock is described as a later option.

### Where it lives

| Part | Where | Why |
|---|---|---|
| Ask to turn on camera | Live meeting (DMeet server, WebSocket) | It's a prompt to someone connected now, and nothing is stored. It mirrors `request-unmute` (`middleware/src/meetings/meeting.ts:977-984`). |
| Per-person chat block | Live meeting, in-memory session state | Chat itself is live session state (`Meeting.chat`, `meeting.ts:96`). The DMeet server never touches the database (CLAUDE.md), and the removal blocklist is already per session and in memory (`moderation.ts:14-46`, decision 2026-12-11). |
| Insights records | Background (worker), through the existing Valkey event queue | New `rtc_events` types only. `rtc_events.type` is a `text` column (`packages/db/src/schema.ts:466`), so no migration is needed. |
| Media (StreamHub) | Not involved | The person turns the camera on through their own normal `setCameraEnabled(true)` and publish path. |
| REST / PostgreSQL | Not involved | Nothing here is saved to the meeting. A saved per-person permission is deferred (feature-gaps "Permissions per participant"). |

Packages that change:
- `packages/core`:
  - `protocol.ts`, `meeting.ts`, `participant.ts`, `error-ids.ts` and the README.
  - The generated `docs/errors.md`.
- `middleware`:
  - `signaling/handlers.ts` and `signaling/rate-limit.ts`.
  - `meetings/meeting.ts`, `meetings/participant.ts` and `meetings/moderation.ts`.
- `packages/contracts`: only the `RTC_EVENT_TYPES` entries in `rtc.ts`.
- `packages/react`: `store.ts` and `hooks.ts`.
- `packages/shared`:
  - `lib/meeting-permissions.ts`.
  - `hooks/use-meeting-notifications.ts`.
- `packages/i18n`: `en.json` and `ar.json`.
- `apps/web`:
  - `ParticipantRow.tsx`.
  - `ChatPanel.tsx`.
  - `HostControls.tsx`: unchanged. The per-person actions belong in the row's ⋯ menu, not in the collapsed switch group.

Logic stays in the SDK and the shared packages, and only the UI is in `apps/web`.

### Interfaces

#### Protocol (`packages/core/src/protocol.ts`)

**Models**
- `ParticipantInfo.chatBlocked?: boolean`:
  - True while a host or co-host has turned off this person's chat.
  - Sent only when true, like `unmuteAllowed` (`protocol.ts:50`, `middleware/src/meetings/participant.ts:116-117`), so messages stay small.
  - Absent means false, and older servers never send it.
  - The flag is never set on hosts or co-hosts.
- `JoinedResult.capabilities?: ServerCapability[]`, where `type ServerCapability = 'request-video' | 'chat-block'`:
  - Lists the host actions this server understands. Absent on older servers, which means none.
  - Why it's needed: today the SDK spots newer servers by whether a field is present (`features.selfUnmute`, `spotlight`; see `HostControls.tsx:26-27`). `chatBlocked` is absent whenever it's false, so it can't serve as that signal.
  - It's sent once per join, not in every `meeting-updated`. Clients ignore names they don't know.
- `mayChat(role, features, chatBlocked = false)`:
  - Hosts and co-hosts always may chat.
  - Otherwise, not while `chatBlocked`, and not while `features.chat` is false.
  - The third parameter is optional, so existing callers (`hooks.ts:96`, `meeting-permissions.ts:19`) keep compiling.

**Requests (host and co-host)**

| Method | Params | Result | Rules |
|---|---|---|---|
| `request-video` | `{ participantId: string }` | `{}` | The target must be in the meeting (`PARTICIPANT_NOT_FOUND` 21201). It does nothing when the target is you, their camera is already on, they are reconnecting (no socket), or they were asked within the last 10 s. Nothing changes on the server except the time of the last ask. |
| `set-chat-blocked` | `{ participantId: string; blocked: boolean }` | `{}` | The target must be in the meeting (21201). The target must be a participant: a host or co-host target gets new error 21105 `CANNOT_BLOCK_MODERATOR_CHAT`. Asking for the state they're already in does nothing (no broadcast). |

Zod in `handlers.ts`:
- `'request-video': z.object({ participantId: id })`.
- `'set-chat-blocked': z.object({ participantId: id, blocked: z.boolean() })`.
- Both are `moderator: true`. Where `id` is defined: `handlers.ts:13`.

**Events**

| Event | Data | To |
|---|---|---|
| `video-requested` | `{ byId: string }` | The target only |
| `chat-block-changed` | `{ byId: string; blocked: boolean }` | The target only, on every device they have in the meeting |
| `participant-updated` (existing) | `ParticipantInfo` with `chatBlocked` | Everyone, once per change |

**Changed (recommended, see Options):**
- `stop-video`: a co-host targeting the host gets new error 21303 `COHOST_CANNOT_STOP_HOST_VIDEO`. This is the same rule as stop-share and remove (`meeting.ts:1015`, `meeting.ts:1068`).

#### Error ids (`packages/core/src/error-ids.ts`, category 21)

| Id | Const | Code | Developer message | `errors.<id>` (en) |
|---|---|---|---|---|
| 21104 | `CHAT_BLOCKED` | `forbidden` | `A host turned off chat for this participant.` | "A host turned off chat for you. You can still read messages." |
| 21105 | `CANNOT_BLOCK_MODERATOR_CHAT` | `forbidden` | `Hosts and co-hosts can always chat.` | "Hosts and co-hosts can always chat." |
| 21303 | `COHOST_CANNOT_STOP_HOST_VIDEO` | `forbidden` | `Co-hosts cannot turn off the host's camera.` | "Co-hosts can't turn off the host's camera." |

21104 is kept separate from `CHAT_OFF` (21101, `error-ids.ts:577`), following the "one id per exact cause" rule. When both apply, `sendChat` checks the block first because it's the more specific reason. The ids 21104, 21105 and 21303 are the next free numbers in their groups (`error-ids.ts:569-595`). The ar texts are added in the same change.

#### Server state (`middleware`)

`Participant` (`participant.ts:52`) gets two fields:
- `chatBlocked = false`.
- `lastVideoAskAt = 0`, the cooldown clock.

`info()` adds `...(this.chatBlocked ? { chatBlocked: true } : {})`.

`moderation.ts` gets `class ChatBlocks`:
- It maps user id to `{ byId, at }`, capped at `MAX_BLOCKED` (1000, `moderation.ts:6`). Past the cap the oldest entry goes, just like `Blocklist`.
- Methods: `has(userId)`, `set(userId, byId)`, `delete(userId)`.

`Meeting` changes:
- **`chatBlocks` field:** `private readonly chatBlocks = new ChatBlocks()`.
- **`requestVideo(by, targetId)`:**
  1. Calls `this.target(id)` (`meeting.ts:1325`).
  2. Returns early if `t === by`, `!t.cameraOff`, `!t.client`, or `now - t.lastVideoAskAt < VIDEO_ASK_COOLDOWN_MS` (10 000).
  3. Otherwise sets `lastVideoAskAt`, sends `video-requested`, and records `media.video_requested`.
- **`setChatBlocked(by, targetId, blocked)`:**
  1. Gets the target and refuses moderators (21105).
  2. If nothing changes, returns.
  3. Sets the flag on every seat of the same signed-in user: in the meeting, in `resumable`, and on the user-id map. For guests, only on that participant.
  4. Sends `chat-block-changed` to each seat with a client.
  5. Broadcasts `participant-updated` for each live seat.
  6. Records `participant.chat_blocked` with `data: { blocked }`.
- **`sendChat`** (`meeting.ts:916-917`): becomes `if (p.chatBlocked && !isModerator(p.role)) throw CHAT_BLOCKED;` before the existing `mayChat` check.
- **`enter()`** (`meeting.ts:266-273`): when `!resumed`, set `p.chatBlocked = !!userId && this.chatBlocks.has(userId)`. Resumed seats keep their object, so they keep their flag. Don't reset `chatBlocked` together with `moderated` (`meeting.ts:273`).
- **Role changes:** `setRole` (`meeting.ts:1187`), `assignRole` (`meeting.ts:449`) and `ensureHost` (`meeting.ts:1352`) clear the flag and the user-id entry when someone becomes host or co-host. A later demotion then doesn't bring back an old block.
- **`stopVideo`** (`meeting.ts:1047-1054`):
  - Add the co-host check.
  - Set `moderated.video` and `cameraOff` before awaiting `moderateStream`. This is the "flags first" rule used by `muteOne` (`meeting.ts:1315-1322`) and `stopShare` (`meeting.ts:1023-1026`). Today it awaits StreamHub first (`meeting.ts:1049`), so a `set-media-state { cameraOff:false }` that arrives meanwhile is overwritten.
  - Record `media.video_stopped_by_host`, which is missing today.

`RTC_EVENT_TYPES` (`packages/contracts/src/rtc.ts:31-80`) gets three new types:
- `'media.video_stopped_by_host'`
- `'media.video_requested'`
- `'participant.chat_blocked'` (data `{ blocked }`)

For all three, `participantId` is the host or co-host who did it, and `targetParticipantId` is the person it applied to.

#### SDK (`@dmeet/core`)

Daily has no names for either action, so the names follow DMeet's own `requestUnmute` and `stopParticipantVideo` (`packages/core/src/meeting.ts:586`, `613`).

**Methods**
- `meeting.requestVideo(participantId: string): Promise<void>`:
  - Asks someone to turn their camera on, and they choose.
  - It resolves even when no prompt was shown (camera already on, asked moments ago).
  - It rejects with `DMeetError`: 21002 not a moderator, 21201 not found, 90101 on an older server.
- `meeting.setParticipantChatBlocked(participantId: string, blocked: boolean): Promise<void>`:
  - Rejects with 21105, 21201 or 21002.
- `meeting.supports(capability: ServerCapability): boolean`:
  - True when the connected server advertised the capability.
  - It's refreshed on every (re)join, because a reconnect can land on a different server version.

**Properties**
- `Participant.chatBlocked: boolean`:
  - Read from info, and also compared in `_applyInfo` (`packages/core/src/participant.ts:112-131`).
- `meeting.canChat`:
  - Becomes `mayChat(role, features, local.chatBlocked)` (`meeting.ts:284-286`).
  - `sendMessage` then rejects locally with 21104 or 21101, depending on the cause (`meeting.ts:559`).

**Events** (`MeetingEvents`, `meeting.ts:105-115`)
- `videoRequested: { by: Participant | null }`. The SDK never touches the camera on this event. The README says apps must not turn the camera on automatically.
- `chatBlockChanged: { blocked: boolean; by: Participant | null }`. It also fires after a reconnect if `local.chatBlocked` changed while away; then `by` is null. This is the same pattern as `emitFeaturesIfChanged` in `onJoined` (`meeting.ts:731-760`).

#### React and shared

- `ParticipantView.chatBlocked`, set in `toParticipantView` (`packages/react/src/store.ts:61-81`).
- `MeetingStoreState.capabilities: ServerCapability[]`, from the snapshot.
- `selectLocalMedia` (`packages/react/src/hooks.ts:82-99`):
  - `canChat` uses `mayChat(role, features, local?.chatBlocked)`.
  - Add `chatBlocked: !!local?.chatBlocked`, so the composer can say why.
- `useServerSupports(cap)`, a selector hook returning a boolean.
- `meetingPermissions(role, features, unmuteAllowed, chatBlocked = false)` (`packages/shared/src/lib/meeting-permissions.ts:16`).
- `useMeetingNotifications` (`packages/shared/src/hooks/use-meeting-notifications.ts:85-91`):
  - On `videoRequested`, show an info notice with id `VIDEO_REQUEST_NOTIFICATION_ID`:
    - The id means a repeat replaces the notice instead of stacking.
    - Duration 10 s.
    - Action "Turn on camera", which calls `run(() => meeting.setCameraEnabled(true))`.
  - On `chatBlockChanged`:
    - Blocked: a warning, "{{name}} turned off chat for you. You can still read messages."
    - Unblocked: an info notice, "You can chat again".

#### Web UI (DMeet design system)

All actions sit in the People panel row's ⋯ menu (`ParticipantRow.tsx:60-114`), using the existing `Menu`/`MenuItem` primitives and lucide icons. Nothing goes in the collapsed Host controls section (`HostControls.tsx:15-24`).

**`ParticipantRow.tsx` (`apps/web/src/features/meeting/components/panels/`)**

| Item | Shown when | Icon | Calls | `data-testid` |
|---|---|---|---|---|
| "Ask to turn on camera" | `canModerate && p.cameraOff && !p.reconnecting && supports('request-video')` | `Video` | `run(() => meeting.requestVideo(p.id))`, then a success notice "Asked {{name}} to turn on their camera" | `row-ask-video` |
| "Turn off camera" (existing, `ParticipantRow.tsx:88`) | As today, plus `isHost \|\| p.role !== 'host'`, which mirrors `canStopShare` (`ParticipantRow.tsx:22`) | (existing) | (existing) | `row-stop-video` (add it) |
| "Turn off their chat" | `canModerate && p.role === 'participant' && !p.chatBlocked && supports('chat-block')` | `MessageSquareOff` | `run(() => meeting.setParticipantChatBlocked(p.id, true))` | `row-block-chat` |
| "Let them chat again" | Same, but when `p.chatBlocked` | `MessageSquare` | `run(() => meeting.setParticipantChatBlocked(p.id, false))` | `row-allow-chat` |

A status mark goes in the row's icon cluster (`ParticipantRow.tsx:39-58`):
- A `MessageSquareOff` icon in `text-fg-subtle`, with `aria-label` "Chat turned off" and `data-testid="row-chat-blocked"`.
- It shows when `p.chatBlocked` and the viewer is a moderator or the person themself.

**`ChatPanel.tsx`**
- The notice at `ChatPanel.tsx:80-85`:
  - Reads `chatBlocked` from `useLocalMedia()`.
  - Shows `chat.blockedNotice` instead of `chat.offNotice`.
  - Keeps `data-testid="chat-off-notice"` and adds `data-reason="blocked" | "meeting"`.
- The message list stays visible and live.

Layouts stay RTL-safe and use logical classes only.

**i18n keys (en and ar)**

| Key | English |
|---|---|
| `people.askVideo` | "Ask to turn on camera" |
| `people.askedVideo` | "Asked {{name}} to turn on their camera" |
| `people.blockChat` | "Turn off their chat" |
| `people.allowChatAgain` | "Let them chat again" |
| `people.chatBlocked` | "Chat turned off" |
| `notify.videoRequested` | "{{name}} is asking you to turn on your camera" |
| `notify.turnOnCamera` | "Turn on camera" |
| `notify.chatBlocked` | "{{name}} turned off chat for you. You can still read messages." |
| `notify.chatUnblocked` | "You can chat again" |
| `chat.blockedNotice` | "A host turned off chat for you. You can still read messages." |
| `errors.21104`, `errors.21105`, `errors.21303` | As in the error table above |

### Permissions and security

**Who may do it**
- Both new methods are `moderator: true` in `handlers.ts`, checked at `handlers.ts:247-249`.
- `Meeting` checks again:
  - Moderators can't be chat-blocked (21105), which covers a co-host blocking the host and blocking yourself.
  - A co-host can't stop the host's camera (21303).
- The SDK and the UI only hide what the server refuses.

**Consent**
- `request-video` changes no media state on the server and sends nothing to StreamHub.
- Only the person's own `setCameraEnabled(true)` starts the camera, which takes the normal capture and publish path. A modified host client therefore can't turn anyone's camera on.

**Enforcement**
- The chat block is checked in `sendChat` on the server for both public and private messages (`toId`).
- A modified client that ignores `canChat` still gets 21104.
- Others' private messages *to* the blocked person still arrive.
- The person keeps receiving chat events and the history on join (`meeting.ts:345`). That follows the research: they can still read, which only Meet documents.

**Input limits**
- `participantId` is at most 64 characters (`handlers.ts:13`), and `blocked` is a boolean.
- Neither method takes free text.

**Rate limits**
- Both methods fall under the general per-connection bucket: 20/s, burst 60 (`client-connection.ts:35`, `149`).
- `set-chat-blocked` broadcasts to everyone, so it joins `BROADCAST_LIMIT` (3/s, burst 10, `rate-limit.ts:32-47`).
- `request-video` only reaches one person, so it stays out of `BROADCAST_LIMIT`. Instead there's a **per-target cooldown of 10 s** that every host shares:
  - A repeat ask inside the window is dropped without an error.
  - The first prompt is still on screen (10 s duration), so the person loses nothing.
  - A malicious host client can show at most one prompt per person every 10 s.
- The same cooldown is recommended for `request-unmute`, which has none today (`meeting.ts:977-984`). Under hard mute it must still grant `unmuteAllowed` and only suppress the duplicate prompt. Otherwise "mute, then ask again within 10 s" would leave the person unable to speak, because muting clears the grant (`meeting.ts:950`). See the open questions.

**What a malicious client could try, and what happens**

| Attempt | Result |
|---|---|
| A participant calls `set-chat-blocked` or `request-video` | 21002 |
| A host spams asks to one person | The cooldown drops them |
| A host spams asks across 500 people | Each person gets one prompt. The general bucket caps the rate. |
| Block or unblock toggled fast | `BROADCAST_LIMIT`, then the abuse close at 100 refusals in 10 s (`rate-limit.ts:49-50`) |
| A blocked user rejoins as a new seat | The user-id map puts the block back (signed in) |
| A blocked guest opens a new tab after the grace period | They arrive unblocked. Guests have no stable identity, the same as the removal block (decision 2026-12-11). The host can remove them and Lock the meeting. |

**Privacy and retention**
- Nothing is written to the database except the three Insights events, which have no message content. These follow the existing `rtc_events` retention.
- The chat-block map lives in memory for the session and goes when the meeting ends or the server restarts.
- `chatBlocked` goes to everyone on `ParticipantInfo` (cheap, one serialized broadcast, `meeting.ts:1394-1401`), but the web app shows the mark only to moderators and the person themself. See the open questions.

### Scaling

| | 2 people | 50 people | 500 people | Many meetings, several servers |
|---|---|---|---|---|
| `request-video` fan-out | 1 event, 1 response | 1 event | 1 event: O(1) | Per meeting, nothing shared |
| Accepting the ask (camera on) | The existing publish and renegotiation: 1 subscriber update | 49 subscriber updates, as for any camera turned on today | 499. This is the existing cost of one camera turning on, and asks are one person at a time, rate-bounded by a human host | Unchanged |
| `set-chat-blocked` fan-out | 1 targeted + 2 broadcast | 1 + 50 | 1 + 500: O(n) per action, serialized once | Unchanged |
| `sendChat` check | One boolean read | Same | Same, O(1) | — |
| Server memory | A few bytes per participant, plus at most 1000 map entries a meeting (about 100 KB worst case) | Same | Same | Per process |
| StreamHub | None | None | None | None |
| Database | 1 event row per action, through the Valkey batch | Same | Same: tiny | Worker unchanged |
| Hot paths | No per-packet, per-frame or stats-tick work | Same | Same | — |

- **State and restarts:**
  - All of this lives in the meeting's process memory.
  - When a DMeet server restarts, the meeting session ends and clients reconnect, so blocks and cooldowns go with it. That's the same as the removal blocklist and `features` (decisions 2026-12-11).
- **Several servers:**
  - A meeting lives on one server today (F16 is open, `docs/plan.md:234`). Nothing here crosses servers.
  - When F16 brings Valkey pub/sub or a Valkey mirror, `ChatBlocks` moves together with `Blocklist`. Their interfaces match on purpose.
- **What's deferred:** a Valkey mirror. It isn't needed while one process owns a meeting.

### Client performance

- **Bundle:** two lucide icons and a few strings. No new dependency, nothing to lazy-load. The SDK stays dependency-free and ES2020.
- **Re-renders:**
  - The rows already re-render per `ParticipantView`. `chatBlocked` changes only the target's view object (`store.ts:61-81`).
  - The composer reads `canChat` and `chatBlocked` through the shallow `useLocalMedia` selector (`hooks.ts:101-103`), so other participants' changes don't re-render it.
  - `useServerSupports` returns a boolean.
- **CPU, battery and memory:** no timers on the client. The cooldown lives on the server, and the notifier id dedupes on the client.
- **React Native:**
  - The SDK, store and shared parts have no DOM.
  - The "Turn on camera" action goes through `meeting.setCameraEnabled`, which uses `resolveWebRTC()`.

### Failure modes

**Reconnects**
- **Target reconnecting when asked:**
  - The menu item is hidden while `p.reconnecting`, and the server ignores the ask when `!t.client` (`markAway` clears the client, `meeting.ts:369-380`).
  - Asks aren't queued, since a stale prompt after a reconnect would surprise them.
- **Target reconnecting when blocked:**
  - The flag is set on the held seat (`resumable` or away).
  - On resume (`comeBack`/`resumeInPlace`, `meeting.ts:393-438`), `self.chatBlocked` arrives in the `JoinedResult` (`meeting.ts:339-352`). The SDK compares it with the previous value and emits `chatBlockChanged` with `by: null`, so the notice falls back to "A host" (`use-meeting-notifications.ts:30`).
- **Signed-in user leaves and rejoins, or opens a second device:**
  - The user-id map applies the block in `enter()`, and every seat of that user is blocked.
  - The same user keeps their participant id (`meeting.ts:243-245`).
- **Guest leaves after the grace period:** comes back unblocked (see the open questions).

**Late joiner**
- They get each person's `chatBlocked` in `participants` and their own in `self`. No other state is needed.
- Asks are momentary and are never replayed.

**Host leaves**
- Blocks stay, because they're meeting state.
- `ensureHost` promotes a co-host or the longest-present person (`meeting.ts:1352-1363`). If that person was chat-blocked, the promotion clears it, since moderators may always chat.

**Two hosts at once**
- Block and unblock are idempotent per state: a no-op broadcasts nothing, and the last write wins. Each real change goes out as one `participant-updated`, so every client converges.
- Two asks at once: the cooldown lets only one prompt through.
- "Stop camera" and "ask" crossing: both apply in order, and the person sees "turned off your camera" followed by the ask. That's harmless.

**Role changes**
- Promoting a blocked participant clears the block (the `setRole` hook).
- Demoting a co-host gives no block back.

**Services down**
- StreamHub down: asks and blocks still work. Accepting fails the same way any camera start does today: a `mediaError` toast.
- Valkey down: no effect. Only joins and the event queue use it, and `record()` already copes when the queue is unreachable.

**Version mismatches**
- **Older SDK, newer server:**
  - The older SDK ignores the unknown `video-requested` and `chat-block-changed` events (the `switch` at `meeting.ts:946-993` has no default case) and the unknown `chatBlocked` field.
  - A blocked person on an old app still sees the composer, and sending fails with 21104. Old apps without that translation show the generic `forbidden` text through the legacy `code`.
  - Old host apps simply don't offer the actions.
- **Newer SDK, older server:**
  - `capabilities` is absent, so `supports()` is false and the UI hides both items.
  - Calling the methods anyway rejects with 90101 (`handlers.ts:228`).
  - The 21303 check simply doesn't exist there.

### Options considered (and the recommendation)

**Ask to turn on camera**

| | Option | Trade-offs |
|---|---|---|
| A (recommended) | A dedicated `request-video` method and `video-requested` event, mirroring `request-unmute` | Least code: about ½ day end to end. Clear for SDK customers, since it sits next to `requestUnmute`. Backwards compatible. |
| B | A generic `ask { participantId, kind: 'unmute' \| 'video' }` | One method for future asks, but it either duplicates `request-unmute` or renames a public method, which is a major-version change. |
| C | Remote turn-on (Daily `setVideo: true`) | Left out: a privacy risk (research, Leave out). |

**Per-person chat block**

| | Option | Trade-offs |
|---|---|---|
| A (recommended) | A `chatBlocked` flag on `ParticipantInfo` plus an in-memory user-id map, enforced in `sendChat` | About 1 day. O(n) per action, O(1) per message. The same lifetime rules as the removal blocklist, which people already understand. |
| B | A plus a Valkey mirror | Survives restarts and is ready for several servers. About +1 day, and it belongs with the F16 decision and the blocklist's own mirror (decision 2026-12-11, option C). Deferred. |
| C | Daily-style per-person permissions `{ canChat, canSendVideo, … }` on the participant, with one `update-permissions` method | The most general, and it covers the "Permissions per participant" feature gap. 3 to 4 days, and it reshapes `mayUnmute` and `unmuteAllowed`. Deferred: wider than this request. A's flag can later be folded into it without breaking the wire, since a missing field means allowed. |

**Turn off camera: soft or hard, and co-host vs host** (not a must-build)

| | Option | Trade-offs |
|---|---|---|
| A | Keep it soft (today): the person can turn the camera back on at once (`meeting.ts:904-909`) | Nothing to build. Matches Daily's `setVideo:false`. Weak against a determined disrupter, but removal covers them. |
| B | Per-person hard off: a `videoLocked` flag that `set-media-state {cameraOff:false}` refuses (new 21106), and `request-video` lifts | About 1 day. Needs the SDK's ask-first path for the camera, as `setMicEnabled` does (`packages/core/src/meeting.ts:387-400`). Otherwise `setCameraEnabled` (`meeting.ts:404-427`) opens the camera locally before the refusal, and the light comes on. The flag must survive `enter()` resetting `moderated` (`middleware/src/meetings/meeting.ts:273`). |
| C | Meeting-wide camera lock: `features.selfVideo` plus a per-person `videoAllowed` grant from `request-video`, the exact mirror of hard mute (decision 2026-12-11) | About 2 days. Matches Zoom's and Meet's meeting-wide locks with hosts exempt, and reuses the pattern DMeet already tested. |

Recommendation:
- Build A now. If a camera lock is wanted, make it option C as its own small feature later.
- `request-video` is shaped so it can grant `videoAllowed` later, the way `request-unmute` grants `unmuteAllowed`, without a protocol change.
- **Co-host vs host:** build the 21303 check now. It's one line, matches stop-share and remove, and has no compatibility cost.
- `mute-participant` from a co-host to the host stays allowed (`meeting.ts:946-955` has no role check). Muting is less invasive, and Zoom lets co-hosts mute anyone. See the open questions.
- In the same change, fix the "flags first" order in `stopVideo`.

### Build plan

The layer order follows CLAUDE.md. There is no contracts or API change except the event type list.

1. **Error ids.**
   - Files:
     - `packages/core/src/error-ids.ts`: 21104 `CHAT_BLOCKED`, 21105 `CANNOT_BLOCK_MODERATOR_CHAT`, 21303 `COHOST_CANNOT_STOP_HOST_VIDEO`.
     - `packages/core/test/error-ids.snapshot.json`.
     - `errors.21104`, `errors.21105` and `errors.21303` in `packages/i18n/src/locales/en.json` and `ar.json`.
   - Then run `npx tsx packages/core/scripts/error-docs.ts`.
2. **Contracts.** `packages/contracts/src/rtc.ts`: add the three event types.
3. **Protocol.** `packages/core/src/protocol.ts`:
   - `ParticipantInfo.chatBlocked?`.
   - `ServerCapability` and `JoinedResult.capabilities?`.
   - The `request-video` and `set-chat-blocked` requests.
   - The `video-requested` and `chat-block-changed` events.
   - The `mayChat(role, features, chatBlocked?)` signature.
   - Then run `npx tsup` in `packages/core`, not `npm run build`, because the server loads `dist`.
4. **Server.**
   - `middleware/src/meetings/participant.ts`: `chatBlocked`, `lastVideoAskAt` and `info()`.
   - `middleware/src/meetings/moderation.ts`: `ChatBlocks` and `VIDEO_ASK_COOLDOWN_MS`.
   - `middleware/src/meetings/meeting.ts`:
     - `requestVideo` and `setChatBlocked`.
     - The `sendChat` check.
     - `enter()` applying the block.
     - Clearing on promotion in `setRole`, `assignRole` and `ensureHost`.
     - `stopVideo`: the co-host check, flags first, and the Insights event.
     - `capabilities` in `joinedResult`.
     - Optional: the cooldown in `requestUnmute`.
   - `middleware/src/signaling/handlers.ts`: the schemas and handlers.
   - `middleware/src/signaling/rate-limit.ts`: add `set-chat-blocked` to `BROADCAST_LIMIT`.
   - This is a `middleware/src` change, so `tsx watch` restarts the dev server. Check `/health` for live users first (CLAUDE.md Gotchas).
5. **SDK.**
   - `packages/core/src/participant.ts`: `chatBlocked`.
   - `packages/core/src/meeting.ts`:
     - `requestVideo`, `setParticipantChatBlocked` and `supports`.
     - `canChat` and the `sendMessage` cause.
     - The event cases.
     - `chatBlockChanged` on rejoin.
     - Storing `capabilities` in `onJoined`.
   - `packages/core/src/index.ts` exports, if a type such as `ServerCapability` needs it.
6. **React store.**
   - `packages/react/src/store.ts`: `chatBlocked` and `capabilities`.
   - `packages/react/src/hooks.ts`: `selectLocalMedia` (`canChat`, `chatBlocked`) and `useServerSupports`.
7. **Shared.**
   - `packages/shared/src/lib/meeting-permissions.ts`.
   - `packages/shared/src/hooks/use-meeting-notifications.ts`: `videoRequested` and `chatBlockChanged`, plus `VIDEO_REQUEST_NOTIFICATION_ID`.
8. **Web.**
   - `apps/web/src/features/meeting/components/panels/ParticipantRow.tsx`: the menu items, the mark and `row-stop-video`.
   - `apps/web/src/features/meeting/components/panels/ChatPanel.tsx`: the blocked notice and `data-reason`.
   - `apps/web/CLAUDE.md`: list the new test ids.
9. **i18n.** The keys listed under Interfaces, in en and natural Arabic. Then run `npm run typecheck -w @dmeet/i18n`.
10. **Docs.**
    - `packages/core/README.md`:
      - The new methods, events, `Participant.chatBlocked` and `supports()`.
      - The note: "never turn the camera on automatically in `videoRequested`".
      - The co-host rule on `stopParticipantVideo`.
    - `packages/core/CHANGELOG.md`: a minor version.
    - `docs/features.md`: tick "Ask someone to turn on their camera" and "Turn off chat for one person" under Host controls (`docs/features.md:108-133`).
    - `docs/plan.md`: a decisions-log line (per-session chat block keyed by user id; ask cooldown; co-host can't stop the host's camera).

Estimate: about 2 to 2½ days including tests.

### Test plan

**Unit tests**

`middleware/test/host-controls.test.ts`:
- **`request-video`:**
  - Reaches only the target.
  - Does nothing when their camera is on, when the target is you, or when they're reconnecting.
  - A second ask within 10 s, from the same or another co-host, sends nothing. One after 10 s does: use an injectable clock, or set `lastVideoAskAt` back.
  - A participant caller gets 21002. An unknown id gets 21201.
  - The server's camera state is unchanged.
- **`set-chat-blocked`:**
  - Public and private `send-chat` get 21104. Others can still send privately to the blocked person.
  - The blocked person still receives chat, and the join history includes public messages.
  - Blocking a host or co-host, or yourself, gets 21105. A co-host blocking the host gets 21105.
  - `participant-updated` has `chatBlocked: true`, and the field is absent after unblocking.
  - Repeating the same state broadcasts nothing.
  - Promotion to co-host clears the block, and demotion doesn't restore it.
  - `ensureHost` promoting a blocked person clears it.
  - CHAT_BLOCKED takes precedence over CHAT_OFF when both apply.
- **`stop-video`:**
  - A co-host targeting the host gets 21303. The host targeting a co-host succeeds.
  - Flags are set before StreamHub answers: a `set-media-state` landing mid-request isn't overwritten.

`middleware/test/reconnect.test.ts`:
- A blocked participant who drops and resumes, in place and with new media, stays blocked.
- A signed-in user who leaves and rejoins as a new seat is still blocked, and so is a second device.
- A guest who rejoins as a new seat after the grace period is not blocked.
- `capabilities` is in `JoinedResult`.

`middleware/test/rate-limit.test.ts`: `set-chat-blocked` is in `BROADCAST_LIMIT`.

`packages/core/test/host-controls.test.ts`, with the fake WebSocket:
- `requestVideo` sends `request-video`.
- `video-requested` emits `videoRequested` with `by` and doesn't touch the camera.
- `chat-block-changed` emits `chatBlockChanged`.
- `canChat` is false when local `chatBlocked`, and `sendMessage` rejects locally with 21104 (21101 when only the meeting's chat is off).
- `supports()` is true or false with and without `capabilities`.
- On rejoin, `chatBlockChanged` fires with `by: null` when the flag changed while away.

`packages/core/test/error-registry.test.ts`: the snapshot is updated.

`packages/react/test/store.test.ts`:
- `ParticipantView.chatBlocked`.
- `selectLocalMedia().canChat` and `.chatBlocked`.
- `capabilities` in the snapshot.

`packages/shared/test/helpers.test.ts`: `meetingPermissions` with `chatBlocked`, for a participant and for a host.

**Browser test: `tests/e2e/web.test.mjs`**

These go in the host-controls block, after "Chat on, reactions off" (around line 837), before the removal of Priya:
1. Chat block:
   1. Ashok opens Ravi's row menu and clicks `row-block-chat`.
   2. Check that Ravi gets `chat-off-notice[data-reason="blocked"]` and the toast "turned off chat for you".
   3. Check that Priya still has `chat-input`.
   4. Check that `window.meeting.sendMessage('x')` on Ravi rejects with errorId 21104.
   5. Check that Ravi still receives Priya's message.
   6. Check that Ashok sees `row-chat-blocked` on Ravi's row.
   7. Take a screenshot and run axe (light, then dark Arabic through Lina's view of the notice where it applies).
2. Persistence:
   1. Block Priya (signed in). She leaves and rejoins (`rejoin(b)`).
   2. Check that she still has `data-reason="blocked"`.
   3. Use the existing network-change helper on Ravi (a guest) and check that he's still blocked after reconnecting.
3. Unblock: `row-allow-chat` brings back `chat-input` and the "You can chat again" toast.
4. Hosts can't be blocked: the row menu for Priya once she's a co-host has no `row-block-chat`.
5. Ask to turn on camera:
   1. Ravi turns his camera off.
   2. Ashok clicks `row-ask-video`.
   3. Check that Ravi gets one toast "asking you to turn on your camera" and that `window.meeting.isCameraEnabled` is still false after 1 s.
   4. A second ask from Ashok right away gives no second toast. Count toasts with that text.
   5. Clicking the toast's "Turn on camera" turns Ravi's camera on, and Ashok sees a live video in Ravi's tile.
   6. `row-ask-video` disappears and `row-stop-video` appears.
6. Co-host vs host: with Priya as co-host, her row menu on Ashok's row has no `row-stop-video`, and her `window.meeting.stopParticipantVideo(<Ashok>)` rejects with 21303.

**What to measure**
- No performance-sensitive path changes.
- Confirm with the server's existing metrics in a 50-bot load run, if one is available: the broadcast count per block action is n.
- Confirm that `participant-updated` size grows only when `chatBlocked` is true (+19 bytes).
- No change to `sendChat` latency.

### Open questions

1. **Who sees that someone's chat is off?**
   - (a) Hosts, co-hosts and the person only, in the UI. The flag is still on the wire for everyone, which is simplest.
   - (b) Strictly hosts only on the wire: a separate moderator-only list, about ½ day more.
   - (c) Everyone sees the mark.
   - *Recommend (a).*
2. **Can a blocked person still send private messages to hosts?**
   - (a) No: the block covers all chat.
   - (b) Yes: private to hosts and co-hosts only, like Zoom's "hosts and co-hosts" mode.
   - *Recommend (a)* for now. (b) can come later.
3. **Repeat asks:**
   - (a) A 10 s per-person cooldown, with silent dedupe, for "Ask to turn on camera" only.
   - (b) The same cooldown for "Ask to unmute" too, still granting the unmute.
   - (c) No cooldown.
   - *Recommend (b).*
4. **Guests and rejoin:**
   - (a) A guest's chat block lasts only through the 30 s held seat, and leaving and rejoining clears it. Signed-in users stay blocked for the session.
   - (b) Try to keep guests blocked too, by resume token or device. This can be bypassed and isn't reliable.
   - *Recommend (a).* Removal plus Lock is the tool for persistent guests.
5. **Promotion clears the block:**
   - (a) Yes: making someone co-host or host lifts their chat block for good.
   - (b) Keep it dormant and bring it back on demotion.
   - *Recommend (a).*
6. **Hard camera off:**
   - (a) Keep "Turn off camera" soft (today).
   - (b) A per-person hard off.
   - (c) Later, a meeting-wide camera lock mirroring hard mute, as its own small feature.
   - *Recommend (a) now and (c) later if wanted.*
7. **Co-hosts and the host's camera:**
   - (a) Co-hosts can't turn off the host's camera (new 21303), the same as stop-share and remove.
   - (b) Leave it as today.
   - *Recommend (a).* Also confirm that co-hosts muting the host stays allowed.
8. **Should a chat block also stop reactions or raising a hand?**
   - (a) No, chat only.
   - (b) Also reactions.
   - *Recommend (a).*

## Answers (2026-12-14)

The user approved the design ("Approve and build") with:
- Blocked person's private messages: **no, full block** (public and private refused; they can still read).
- Who sees a chat block: **hosts, co-hosts and that person only** in the UI (option a; the flag may still be on the wire).
- The other open questions take the recommended options: a 10-second cooldown on repeat asks for both camera and "Ask to unmute" (unmute still granted); guests stay blocked only while their 30-second seat is held; promoting someone to co-host or host clears their block for good; a chat block doesn't stop reactions or hand raising; "Turn off camera" stays soft, with a meeting-wide camera lock as a later option; co-hosts can't turn off the host's camera (21303), but can still mute the host.

## Built (2026-12-14)

Built as designed. Small differences and details decided during the build:
- **`meeting.capabilities`:** besides `supports()`, the SDK has a public `capabilities` getter, which the React store reads for `MeetingStoreState.capabilities`.
- **Promotion:** lifting the block on promotion sends no `chat-block-changed` (the `participant-updated` clears `chatBlocked`, and a new co-host gets no "You can chat again" notice). Only the promoted seat and the user-id entry are cleared; another device of the same user that is still a participant keeps its flag until a host lets them chat again.
- **Notifications:** the "your chat is off / on again" notice has its own id (`CHAT_BLOCK_NOTIFICATION_ID`), so blocking and unblocking replace each other. Both notification ids are exported from `@dmeet/shared`.
- **SDK order:** the server sends `chat-block-changed` before `participant-updated`; the SDK applies the flag to `local` when the event arrives, so `canChat` is already right when `chatBlockChanged` fires.
- **Changelog:** added to the unreleased 0.3.0 entry rather than a new minor version, since 0.3.0 hasn't been released.
- **Tests:** the middleware host-control fakes moved into `middleware/test/host-fakes.ts`, shared by `host-controls.test.ts` and the new `host-controls-3.test.ts` (which also holds the reconnect cases, so `reconnect.test.ts` is unchanged). The SDK cases are in `packages/core/test/host-controls.test.ts`.
