# Host controls 2

Status: built

Scope, from the request: (1) stop someone's screen share, (2) removed people can't rejoin, (3) change chat, reactions and screen-share permission during the call, (4) stop people unmuting themselves after "Mute all" (hard mute), (5) lower all raised hands at once.

## Research

### Daily

**1. Stop someone's screen share**
- `call.updateParticipant(sessionId, { setScreenShare: false })` stops a remote participant's share. Only `false` is accepted; it needs participant admin rights (`canAdmin: 'participants'` or owner). The docs don't say whether the person can start sharing again ([updateParticipant](https://docs.daily.co/reference/daily-js/instance-methods/update-participant)).
- To stop someone sharing again, remove `screenVideo` / `screenAudio` from their `canSend` permission ([DailyParticipantPermissions](https://docs.daily.co/reference/daily-js/types/daily-participant-permissions.md)).

**2. Removed people can't rejoin**
- In the client: `updateParticipant(sessionId, { eject: true })` (admin only) ([updateParticipant](https://docs.daily.co/reference/daily-js/instance-methods/update-participant)). The ejected participant gets an `error` event of type `ejected`, followed by `left-meeting`. Everyone else gets `participant-left` ([error events](https://docs.daily.co/reference/daily-js/events/error-events), [participant events](https://docs.daily.co/reference/daily-js/events/participant-events)).
- Over REST: `POST /v1/rooms/:name/eject` with `ids` (session ids, at most 100), `user_ids` (at most 100) and `ban` (boolean, default `false`): "If true, participants are prevented from (re)joining with the given user_ids." It returns `ejectedIds`. The ban is keyed on `user_id`, not on the session. The docs don't say how long a ban lasts or how to lift it ([eject](https://docs.daily.co/reference/rest-api/rooms/eject)). Not found: a ban flag in the client `eject`.
- A guest without a token-assigned `user_id` can't be banned reliably (inferred from the ban being keyed on `user_id`, not checked).

**3. Change options during the call**
- Room properties: `enable_chat` (default false), `enable_screenshare` (default true; "This property cannot be changed after a session starts"), and `enable_emoji_reactions` / `enable_hand_raising` (Prebuilt only). `permissions` sets the default permissions for non-owners; a token overrides the room and the room overrides the domain ([set room config](https://docs.daily.co/reference/rest-api/rooms/set-room-config)).
- During a call, Daily changes what people can do through per-participant permissions, not room options:
  - `updateParticipant(id, { updatePermissions: { canSend, canReceive, canAdmin, hasPresence } })`. Fields you leave out keep their values. Everyone gets `participant-updated` ([permissions guide](https://docs.daily.co/docs/daily-js/guides/permissions.md)).
  - `updateParticipants({ '*': {...} })` applies to everyone, in one batch ([updateParticipants](https://docs.daily.co/reference/daily-js/instance-methods/update-participants)).
  - REST: `POST /v1/rooms/:name/update-permissions` with `data` keyed by participant id or `'*'` ([update-permissions](https://docs.daily.co/reference/rest-api/rooms/session/update-permissions)).
- For app-level switches such as chat off, there is shared session state: `setMeetingSessionData(data, 'replace' | 'shallow-merge')`, at most 100 KB, event `meeting-session-state-updated`. It lasts only for the session ([setMeetingSessionData](https://docs.daily.co/reference/daily-js/instance-methods/set-meeting-session-data)). The docs don't say whether late joiners receive it.

**4. Hard mute**
- `updateParticipant(id, { setAudio: false })` and `updateParticipants({ '*': { setAudio: false } })` mute only; the person can unmute again. Only meeting owners can unmute others, and Daily "strongly discourage[s]" it ([updateParticipant](https://docs.daily.co/reference/daily-js/instance-methods/update-participant), [updateParticipants](https://docs.daily.co/reference/daily-js/instance-methods/update-participants)).
- Hard mute means taking away `'audio'` from `canSend`. The docs don't say what happens to a live track when the permission is taken away. In Daily's demo, the client turns audio back on itself when `participant-updated` shows `canSend` includes audio again ([permissions guide](https://docs.daily.co/docs/daily-js/guides/permissions.md)).
- Asking to speak: Daily's audio-only guide has the owner grant `canSend: ['audio']` to someone whose hand is raised ([audio-only guide](https://docs.daily.co/docs/guides/features/audio-only)).

**5. Lower all hands**
- Not found in daily-js: hand raising is app-built, typically with `setUserData`, and a participant can't change someone else's userData ([hand-raising blog](https://www.daily.co/blog/add-hand-raising-to-your-custom-video-app-with-the-daily-user-data-api/)). Prebuilt has `enable_hand_raising`, but no owner "lower all" was found.

**Scaling:** Daily states nothing specific. Permissions, ejection and bans are enforced by Daily's servers (the REST endpoints act on a live session). No engineering post found.

### Zoom

**1. Stop someone's screen share**
- Zoom app:
  - "Who can share: Host only / All participants" and "Who can start sharing when someone else is sharing", under Host tools for share. "Changing these settings during a meeting only affects this current session" ([sharing settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0058641)).
  - The Security menu has "Allow all participants to: Share screen" ([security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231)).
  - A per-person "Stop Participant's Sharing" under View Options is described only in a community answer ([community](https://community.zoom.com/meetings-2/zoom-settings-screen-sharing-of-participants-18734)). Not found in official articles.
  - "Suspend participant activities" stops all video, audio and sharing at once and locks the meeting ([security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231)).
- Video SDK (web):
  - `stream.lockShare(true)` limits sharing to host and manager. Anyone else who is sharing is "forcibly stopped" and gets `passively-stop-share` with `reason === 'PrivilegeChange'`.
  - `stream.isShareLocked()` reports the lock. `stream.setSharePrivilege(privilege)` also exists.
  - No method to stop one specific user's share was found ([Stream reference](https://marketplacefront.zoom.us/sdk/custom/web/modules/stream.html), [media.stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/media.stream.html)).

**2. Removed people can't rejoin**
- The rejoin block is on by default: "The participant can not rejoin unless Allow removed participants to rejoin is enabled in Meeting settings" ([security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231), [managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- Key: they can't rejoin "using the same email address". Scope: the live session only; they "will be able to rejoin a future session".
- The setting is at account, group or user level, and admins can lock it. Changing it doesn't affect a running meeting: "the session must be stopped and restarted". The article doesn't cover guests ([rejoin setting](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066980)).
- When removing someone, the host can also report them to Trust and Safety ([managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- SDKs:
  - Meeting SDK (Windows): `ExpelUser` ([IMeetingParticipantsController](https://marketplacefront.zoom.us/sdk/meeting/windows/class_i_meeting_participants_controller.html)).
  - Meeting SDK (web): `ZoomMtg.expel({ userId })`. A forum thread reports that co-hosts couldn't expel in an old version ([forum](https://devforum.zoom.us/t/using-expel-while-being-a-co-host/13423)).
  - Video SDK (web): `client.removeUser(userId)` ([forum](https://devforum.zoom.us/t/how-to-enable-audio-block-audio-unblock-and-user-remove-features-for-zoom-video-sdk/146163)).
  - No rejoin-ban parameter was found in the SDKs.

**3. Change options during the call**
- Security menu, for host or co-host: "Allow all participants to": Share screen, Chat, Rename themselves, Unmute themselves, Start video, Annotate, Share whiteboards, Share notes, recording requests, and more.
- Settings an admin has locked at account or group level can't be changed in the meeting ([security settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231)).
- In-meeting changes last for that session only ([sharing settings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0058641)).
- Meeting SDK (Windows): `AllowParticipantsToChat`, `AllowParticipantsToRename`, `AllowParticipantsToUnmuteSelf`, `AllowParticipantsToShareWhiteBoard` ([IMeetingParticipantsController](https://marketplacefront.zoom.us/sdk/meeting/windows/class_i_meeting_participants_controller.html)).

**4. Hard mute**
- Mute all opens a confirmation with an "Allow participants to unmute themselves" checkbox (on mobile, a yes/no question).
- If the host clears it, participants who try to unmute get a notice that the host isn't allowing it. The host can turn it back on later under Participants > More > "Unmute Themselves".
- The host can never unmute someone directly (privacy). "Ask to Unmute" or "Ask all to unmute" prompts the person instead ([mute article](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066716), [managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- Mute upon entry doesn't mute people already there ([mute on entry](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063916)).
- Limit: "Ask all to unmute" isn't supported with 1,000 or more participants ([large meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0057887)).
- Under hard mute, a host's "Ask to unmute" on one person (for example someone with a raised hand) lets that person unmute (from general knowledge, not checked).
- Video SDK (native):
  - `muteAllAudio(allowUnmuteBySelf: bool)`. Passing `false` keeps people muted "until the host unmutes them or enables self-unmute with `allowAudioUnmutedBySelf`".
  - `allowAudioUnmutedBySelf(bool)` can be changed "at any time".
  - `unMuteAllAudio()` asks everyone to unmute; each person gets `onHostAskUnmute`.
  - These calls work only for the session host ([Video SDK host audio controls](https://developers.zoom.us/docs/video-sdk/windows/audio/host-controls.md)).
- Video SDK (web):
  - `stream.muteAudio(userId)` mutes someone, for host or manager only.
  - `stream.unmuteAudio(userId)` sends a consent request: the target gets `host-ask-unmute-audio` / `unmute-audio-consent`.
  - `stream.isAllowToUnmute()` reports whether self-unmute is allowed ([Stream reference](https://marketplacefront.zoom.us/sdk/custom/web/modules/stream.html)).
  - The forum points to `allowAudioUnmutedBySelf(enable)` as a session-wide setting in web too ([forum](https://devforum.zoom.us/t/how-to-enable-audio-block-audio-unblock-and-user-remove-features-for-zoom-video-sdk/146163)).

**5. Lower all hands**
- The participants list orders raised hands "first raised to last raised". The desktop More menu can clear all feedback, including raised hands ([managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).
- Meeting SDK:
  - `LowerHand(userId)` and `LowerAllHands`. In newer versions, `LowerAllHands` takes a `forWebinarAttendees` flag ([Windows reference](https://marketplacefront.zoom.us/sdk/meeting/windows/class_i_meeting_participants_controller.html), [iOS 5.10.1 changelog](https://developers.zoom.us/changelog/meeting-sdk/ios/5.10.1)).
  - Hosts, co-hosts and panelists get an `onAllHandsLowered` callback ([Android InMeetingServiceListener](https://marketplacefront.zoom.us/sdk/meeting/android/us/zoom/sdk/InMeetingServiceListener.html)).
- Video SDK: apps send a `lower_all_hands` command over the command channel ([command channel](https://developers.zoom.us/docs/video-sdk/android/command-channel/)).

**Roles:** the host and co-hosts can use all of the above. There is one host and any number of co-hosts. Only the host can make co-hosts ([managing participants](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566)).

**Scaling:** not found (no engineering post on these controls).

### Google Meet

All of these need **Host management** to be on. Every Workspace edition has it; it's switched on in Host controls during the meeting, or in Calendar where it is "off by default" ([manage host controls](https://support.google.com/meet/answer/16229038?hl=en&co=GENIE.Platform%3DDesktop)). The host and co-hosts can use them ([co-hosts](https://support.google.com/meet/answer/10885841?hl=en-IE&co=GENIE.Platform%3DDesktop)).

**1. Stop someone's screen share**
- Host controls has a "Share their screen" on/off switch (present lock) ([access tips](https://support.google.com/a/users/answer/11989526?hl=en), [present](https://support.google.com/meet/answer/9308856?hl=en&co=GENIE.Platform%3DAndroid)).
- If someone presents while another person is presenting, the first presentation pauses ([present](https://support.google.com/meet/answer/9308856?hl=en&co=GENIE.Platform%3DAndroid)).
- Not found: a host button that stops one specific person's presentation. A community thread asks for it ([community](https://support.google.com/meet/thread/33813974/is-there-a-way-to-stop-other-people-presenting?hl=en)).
- A participant whose video is locked can't present; the host has to make them a co-host ([lock audio and video](https://support.google.com/meet/answer/11274707?hl=en&co=GENIE.Platform%3DDesktop)).

**2. Removed people can't rejoin**
- "Remove from the call" opens a box with Remove, Fill out an abuse report, or Block. Removing alone doesn't block.
- A block covers "the current meeting or concurrent meetings which use the same meeting code"; the person can still join the host's other meetings. To undo it, the person "must be manually re-invited from within the meeting" ([add or remove people](https://support.google.com/meet/answer/9303164?hl=en&co=GENIE.Platform%3DDesktop)).
- With Host management on, only the host or a co-host can remove someone. With it off, anyone from the organizer's domain can ([add or remove people](https://support.google.com/meet/answer/9303164?hl=en&co=GENIE.Platform%3DDesktop)).
- Since 2022, Block is a separate choice made when removing someone, for personal and Workspace accounts, with no admin control ([2022 update](https://workspaceupdates.googleblog.com/2022/06/improvements-for-removing-users-from-a-google-meet-call.html)).
- A 2020 update said ejected people can't rejoin or knock again, even if they are in the domain or on the invite ([2020 update](https://workspaceupdates.googleblog.com/2020/08/block-google-meet-participants-from.html)). This is older than the 2022 change, so the current rule is: block only when the host chooses it.

**3. Change options during the call**
- Host controls switches: Share their screen, Send chat messages (people can still read the chat), Send reactions (the icon stays but can't be clicked), Turn on their microphone, Turn on their video ([access tips](https://support.google.com/a/users/answer/11989526?hl=en), [reactions](https://support.google.com/meet/answer/13151720?hl=en)).
- Persistence: in recurring meetings and meetings that reuse a code, "the setting is saved for the next scheduled meeting". In one-time, nicknamed and instant meetings, it turns back on after the meeting ends ([access tips](https://support.google.com/a/users/answer/11989526?hl=en)).

**4. Hard mute (Audio lock)**
- Audio lock mutes participants "and block[s] them from re-enabling them until the host unlocks". Video lock does the same for cameras. Locks "don't apply to the meeting host or co-hosts".
- After the host unlocks, people have to turn their microphones back on themselves.
- Locks can be set only from a computer or iOS, but they apply on every device.
- Mixed versions: mobile participants on app versions that don't support locks are **removed** when a lock goes on, and can rejoin once it's off ([lock audio and video](https://support.google.com/meet/answer/11274707?hl=en&co=GENIE.Platform%3DDesktop), [2021 update](https://workspaceupdates.googleblog.com/2021/10/google-meet-meeting-hosts-now-have-more.html)).
- Not found: whether a host can let one person speak while the lock is on, other than making them a co-host.

**5. Lower all hands**
- The People panel has a "Raised hands" section with **Lower all**, on computer, Android, iOS and Meet hardware. Only the host or a co-host can use it ([raise hand](https://support.google.com/meet/answer/10159750?hl=en&co=GENIE.Platform%3DDesktop), [Meet hardware](https://support.google.com/meethardware/answer/11227928?hl=en)).

**Scaling:** not found.

### Teams (for reference)

- "Allow mic for attendees" and "Allow camera for attendees" can be set before or during the meeting. During the meeting, organizers, co-organizers and presenters can turn off mic or camera for all attendees or for one person.
- This works only when "Who can present" isn't Everyone, because presenters can't be hard-muted. People who dial in by phone aren't blocked. "Mute all" is a separate, soft mute ([attendee audio and video](https://support.microsoft.com/en-us/teams/meetings/manage-attendee-audio-and-video-permissions-in-microsoft-teams-meetings)).
- A removed attendee "can rejoin if they still have the meeting invitation". The practical way to keep them out is the lobby ([remove a person](https://support.microsoft.com/en-us/outlook/remove-a-person-from-a-meeting), [Q&A](https://learn.microsoft.com/en-us/answers/questions/4394510/remove-attendee-from-meeting)).
- Lower all hands: not found.

### Comparison

| | Daily | Zoom | Google Meet |
|---|---|---|---|
| Who can use them | Participant admin (`canAdmin: 'participants'`) or owner | Host and co-host (some web SDK calls host only) | Host and co-host, with Host management on |
| Stop one person's share | `setScreenShare: false`; block further sharing via `canSend` | Lock share for everyone (`lockShare`, "Host only"); a per-person stop is reported only in the community | No per-person stop found; "Share their screen" switch for everyone |
| Removed people can't rejoin | Optional `ban` on REST eject, keyed on `user_id`; no client flag found | On by default; keyed on email; this session only; changed at account, group or user level, takes effect on the next start | Optional "Block" at removal; this meeting code only; undone by re-inviting from the meeting |
| Options during the call | Per-participant permissions (`canSend`), `'*'` for everyone; `enable_screenshare` fixed once a session starts | Security menu "Allow participants to…" (chat, share, unmute, video, rename…); this session only | Switches for chat, present, reactions, mic, video; kept for recurring meetings or the same code |
| Hard mute | Take `audio` out of `canSend` | "Allow participants to unmute themselves" in Mute all; `muteAllAudio(false)`, `allowAudioUnmutedBySelf` | Audio lock; hosts and co-hosts exempt; old mobile clients are removed |
| Host unmutes someone | Owners only, discouraged | Never directly; asks for consent | Never; people unmute themselves after unlock |
| Lower all hands | Not built in (hands are app data) | `LowerAllHands`, `onAllHandsLowered` callback | "Lower all" in People panel |
| Notice to the affected person | `error` type `ejected`; `participant-updated` on permission change | A notice when an unmute attempt is blocked; `passively-stop-share` reason `PrivilegeChange` | Not found in the docs |

### What DMeet has today

From [docs/features.md](../features.md), [docs/feature-gaps.md](../feature-gaps.md) and [docs/plan.md](../plan.md). Item 156 in plan.md lists exactly these five controls as open. feature-gaps lists "let people unmute themselves, or not" and "turn chat or reactions off during the meeting".

| Request | Today | Code |
|---|---|---|
| 1. Stop someone's share | Not possible: no method to stop another person's share. `assertCanShare` checks `screenShare: 'hosts'` only when a share **starts** (in `publish` and `setMediaState`) | `middleware/src/meetings/meeting.ts` (`assertCanShare`, `setMediaState`) |
| 2. Removed can't rejoin | `remove-participant` → `removeByHost`: kicks the media feed, sends `removed { byId }`, emits `participant-left` reason `removed`, closes the socket with 4001. No block list, so the same link, ticket or user can join again. Identity for a block: signed-in users have `identity.userId` (also used to resume a seat); guests have only a `resumeToken` | `meeting.ts` `removeByHost`, `findAway`; `protocol.ts` `remove-participant`, `removed` event |
| 3. Options during the call | `chat`, `reactions` and `screenShare` come from `MeetingPolicy.settings` (join ticket or Valkey `dmeet:meeting:<code>`). They are sent to clients as `features` in the meeting info and enforced in `sendChat`, the reaction handler and `assertCanShare`. In the call, only `set-locked` and `set-waiting-room` exist | `packages/contracts/src/settings.ts`; `meeting.ts` (`info()` `features`, `sendChat`, reactions, `assertCanShare`) |
| 4. Hard mute | `mute-all` loops over `muteOne`: it moderates the mic at the media server and sets `moderated.audio = true`. But `setMediaState` with `micMuted: false` clears `moderated.audio` and un-moderates the stream, so anyone can unmute straight away. `request-unmute` sends `unmute-requested` | `meeting.ts` `muteAll`, `muteOne`, `setMediaState`, `moderateStream` |
| 5. Lower all hands | Only `lower-hand { participantId }` for one person | `meeting.ts` `lowerHand`; `protocol.ts` `lower-hand` |

The "Muted icon", the "muted by host" notice (`muted-by-host`), `video-stopped-by-host` and the "asking you to unmute" notice already exist on the client.

### Must have / nice to have

**Must have**
- A host or co-host can stop one person's screen share, and the person sees a notice saying who stopped it. All three can stop sharing (Daily per person; Zoom and Meet through a lock for everyone), and the user asked for the per-person stop.
- Removed people can't rejoin the same meeting. All three can do it (Zoom by default, Daily and Meet when the host chooses). Decide: identify signed-in users by user id; guests have no stable id. Scope: the live session, as all three do. A host can undo it (Meet re-invites; Zoom only changes it for the next start).
- In-call switches for chat, reactions and who can share (everyone or hosts). They reach everyone, late joiners included, and the server enforces them. Zoom and Meet both have these; Daily does it through permissions.
- Hard mute: "Mute all" with an "allow people to unmute themselves" choice, which the host can change later. The server refuses unmute while it is off, and hosts and co-hosts are exempt, as in all three. The person sees why they can't unmute.
- Hosts never unmute people directly; they keep "ask to unmute" (Zoom, Meet, and Daily's advice).
- Lower all hands (Zoom, Meet).
- Co-hosts can use all of these, as in Zoom and Meet. The existing rule that a co-host can't remove the host stays.

**Nice to have**
- Let one person speak during a hard mute, for example someone with a raised hand, without lifting the lock for everyone. Daily grants `canSend` per person; in Zoom, asking that person to unmute lets them (from general knowledge, not checked).
- When sharing is set to hosts only, stop shares already running (Zoom's `lockShare`).
- An account or company setting for whether removal blocks by default (Zoom), versus a "Block" choice at removal (Meet).
- Lock cameras (Meet's video lock; Zoom's "Start video").
- Keep in-call option changes for the next session of a recurring or personal-room meeting (Meet). Zoom and Daily keep them for the session only.
- SDK parity: a REST endpoint to remove and ban (Daily `POST /rooms/:name/eject` with `ban`) and to change permissions (`update-permissions`).
- Report abuse when removing someone (Zoom, Meet).

**Leave out**
- Hosts unmuting people directly: all three avoid it for privacy.
- Removing clients that don't support hard mute (Meet's approach): DMeet enforces on the server and the media server, so old clients can't get round it.
- "Suspend participant activities" (Zoom's panic button): bigger than this request. Note it for a later safety feature.
- Daily's general `canReceive` / `hasPresence` model: wider than these five controls; already listed in feature-gaps as "permissions per participant".

### Sources

Daily
- https://docs.daily.co/reference/daily-js/instance-methods/update-participant
- https://docs.daily.co/reference/daily-js/instance-methods/update-participants
- https://docs.daily.co/reference/rest-api/rooms/eject
- https://docs.daily.co/reference/rest-api/rooms/session/update-permissions
- https://docs.daily.co/docs/daily-js/guides/permissions.md
- https://docs.daily.co/reference/daily-js/types/daily-participant-permissions.md
- https://docs.daily.co/reference/rest-api/rooms/set-room-config
- https://docs.daily.co/reference/daily-js/instance-methods/set-meeting-session-data
- https://docs.daily.co/reference/daily-js/events/error-events
- https://docs.daily.co/reference/daily-js/events/participant-events
- https://docs.daily.co/docs/guides/features/audio-only
- https://www.daily.co/blog/add-hand-raising-to-your-custom-video-app-with-the-daily-user-data-api/

Zoom
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061231
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066980
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065566
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066716
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063916
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0057887
- https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0058641
- https://community.zoom.com/meetings-2/zoom-settings-screen-sharing-of-participants-18734
- https://developers.zoom.us/docs/video-sdk/windows/audio/host-controls.md
- https://marketplacefront.zoom.us/sdk/custom/web/modules/stream.html
- https://marketplacefront.zoom.us/sdk/custom/web/modules/media.stream.html
- https://marketplacefront.zoom.us/sdk/meeting/windows/class_i_meeting_participants_controller.html
- https://marketplacefront.zoom.us/sdk/meeting/android/us/zoom/sdk/InMeetingServiceListener.html
- https://developers.zoom.us/changelog/meeting-sdk/ios/5.10.1
- https://developers.zoom.us/docs/video-sdk/android/command-channel/
- https://devforum.zoom.us/t/how-to-enable-audio-block-audio-unblock-and-user-remove-features-for-zoom-video-sdk/146163
- https://devforum.zoom.us/t/using-expel-while-being-a-co-host/13423

Google Meet
- https://support.google.com/meet/answer/16229038?hl=en&co=GENIE.Platform%3DDesktop
- https://support.google.com/meet/answer/10885841?hl=en-IE&co=GENIE.Platform%3DDesktop
- https://support.google.com/meet/answer/9303164?hl=en&co=GENIE.Platform%3DDesktop
- https://workspaceupdates.googleblog.com/2022/06/improvements-for-removing-users-from-a-google-meet-call.html
- https://workspaceupdates.googleblog.com/2020/08/block-google-meet-participants-from.html
- https://support.google.com/a/users/answer/11989526?hl=en
- https://support.google.com/meet/answer/13151720?hl=en
- https://support.google.com/meet/answer/9308856?hl=en&co=GENIE.Platform%3DAndroid
- https://support.google.com/meet/thread/33813974/is-there-a-way-to-stop-other-people-presenting?hl=en
- https://support.google.com/meet/answer/11274707?hl=en&co=GENIE.Platform%3DDesktop
- https://workspaceupdates.googleblog.com/2021/10/google-meet-meeting-hosts-now-have-more.html
- https://support.google.com/meet/answer/10159750?hl=en&co=GENIE.Platform%3DDesktop
- https://support.google.com/meethardware/answer/11227928?hl=en

Teams
- https://support.microsoft.com/en-us/teams/meetings/manage-attendee-audio-and-video-permissions-in-microsoft-teams-meetings
- https://support.microsoft.com/en-us/outlook/remove-a-person-from-a-meeting
- https://learn.microsoft.com/en-us/answers/questions/4394510/remove-attendee-from-meeting

## Design

### Summary

All five controls are **live-meeting state on the DMeet server**, kept on the `Meeting` object like `locked` and `spotlight` (`middleware/src/meetings/meeting.ts:69,88`) and enforced there and at StreamHub. There is no REST, database or StreamHub change.

- **Options during the call.** `MeetingInfo.features` becomes live and changeable: `chat`, `reactions`, `screenShare` and a new `selfUnmute`. A new `set-features` patch request changes it, and the existing `meeting-updated` event and the join result carry it. Late joiners and reconnects get it for free.
- **Hard mute.** `mute-all { selfUnmute: false }` sets the flag and mutes. While it is off, the server refuses `set-media-state { micMuted: false }`, and StreamHub's `moderate` keeps the mic muted even if a client ignores the refusal. "Ask to unmute" lets one person speak. Hosts and co-hosts are never locked.
- **Removal and blocking.** `remove-participant` gains `block` (on by default), keyed on the signed-in user id for the live session. `unblock-participant` undoes it. Guests can't be blocked reliably; the host is told so.
- **The rest.** `stop-screen-share` and `lower-all-hands` are new. Bulk changes go out as **one** `participants-changed` event, not one broadcast per person, which turns today's O(n²) "Mute all" fan-out into O(n).

### Where it lives

| Part | Where | Packages |
|---|---|---|
| Features (chat, reactions, share, self-unmute), hard mute, per-person "may unmute" | Live meeting, in the DMeet server's memory | `packages/core/src/protocol.ts`, `middleware/src/signaling/{handlers,rate-limit}.ts`, `middleware/src/meetings/{meeting,participant}.ts` + a new `middleware/src/meetings/moderation.ts` |
| Enforcement of mute and stopped shares on the media path | StreamHub's existing room-plugin `moderate` request, sent only by the DMeet server (`meeting.ts:1108-1112`) | `middleware` only. Apps never talk to StreamHub |
| Blocklist (session scope) | DMeet server memory, on the `Meeting` | `middleware/src/meetings/moderation.ts` |
| SDK methods, events, getters | Client SDK | `packages/core/src/meeting.ts`, `participant.ts`, `error-ids.ts`, `README.md`, `CHANGELOG.md` |
| Store mirror and hooks | `@dmeet/react` | `packages/react/src/{store,hooks,index}.ts` |
| Notices (toasts), "what can I do" logic | `@dmeet/shared` | `packages/shared/src/hooks/use-meeting-notifications.ts`, and a new `lib/meeting-permissions.ts` (pure) |
| Screens | Web UI | `apps/web/src/features/meeting/components/panels/*`, `room/ControlBar.tsx`, `room/TileMenu.tsx`, `room/ScreenShareTile.tsx`, `status/EndedScreen.tsx` |
| Text | i18n | `packages/i18n/src/locales/{en,ar}.json` |
| Insights records | Valkey queue, then the worker (stored as generic `rtc_events`) | `packages/contracts/src/rtc.ts`; optionally `services/worker/src/insights/detector.ts` |

Why no REST or database:
- In-call changes last for the session only (open question 3), as in Zoom and Daily.
- The DMeet server must not touch PostgreSQL (CLAUDE.md).
- A blocklist scoped to the live session needs nothing that outlives the `Meeting` object.

The meeting's saved options keep coming from the ticket or the Valkey policy. `applyPolicy` applies them once per `Meeting` (`meeting.ts:120-125`), so a policy republished during the call can't overwrite live changes.

### Interfaces

**Protocol (`packages/core/src/protocol.ts`)**

```ts
export interface ParticipantInfo {
  // …existing (protocol.ts:30-46)
  /**
   * While self-unmute is off: a host let this person speak ("Ask to unmute"). Cleared when a host mutes
   * them again, on "Mute all", or when self-unmute is turned back on. Absent from older servers: false.
   */
  unmuteAllowed?: boolean;
}

export interface MeetingFeatures {
  chat: boolean;                       // false: participants can't send (everyone can still read). Hosts and co-hosts can (open question 7)
  reactions: boolean;                  // false: participants can't send reactions
  screenShare: 'everyone' | 'hosts';
  /**
   * Participants may unmute themselves. False after "Mute all" with the switch off, or a host's choice.
   * Hosts and co-hosts always can. Absent from older servers: treat as true (and don't offer the switch).
   */
  selfUnmute?: boolean;
}
// MeetingInfo.features (protocol.ts:56) becomes always present on servers with this feature.

/** Someone a host removed and blocked from rejoining this session. Sent only to hosts and co-hosts. */
export interface BlockedParticipant {
  id: string;            // their participant id at removal (a signed-in user keeps it, meeting.ts:226-229)
  displayName: string;
  blockedAt: number;     // Unix ms
  byId: string;
}

export interface JoinedResult {
  // …existing (protocol.ts:112-129)
  /** Hosts and co-hosts only: people blocked from rejoining. Absent for others and on older servers. */
  blocked?: BlockedParticipant[];
}
```

Requests, all in the "Host and co-host only" block (`protocol.ts:294-312`), so all of them are `moderator: true`:

| Request | Params | Result | Notes |
|---|---|---|---|
| `stop-screen-share` | `{ participantId: string }` | `{}` | Stops one person's share. A no-op if they aren't sharing |
| `remove-participant` (changed) | `{ participantId: string; block?: boolean }` | `{ blocked: boolean }` | `block` absent means **true** (the product rule, open question 1). `blocked: false` when blocking wasn't possible: a guest, or the meeting's organizer |
| `unblock-participant` | `{ participantId: string }` | `{}` | Idempotent. The id is a `BlockedParticipant.id` |
| `set-features` | `Partial<MeetingFeatures>`, with at least one key | `{}` | Shallow merge: fields left out keep their values, so two hosts changing different switches don't overwrite each other (Daily's "fields you leave out keep their values") |
| `mute-all` (changed) | `{ selfUnmute?: boolean }` | `{}` | Absent: self-unmute stays as it is (today's behaviour). `false`: hard mute, set **before** muting, in one request (Zoom `muteAllAudio(allowUnmuteBySelf)`) |
| `lower-all-hands` | `{}` | `{}` | Zoom `LowerAllHands`, Meet "Lower all" |
| `request-unmute` (meaning extended) | unchanged | unchanged | While `selfUnmute` is false, it also sets `unmuteAllowed` on that person (open question 4) |

Events (`protocol.ts:325-349`):

| Event | Data | Sent to |
|---|---|---|
| `screen-share-stopped-by-host` | `{ byId: string; reason: 'host' \| 'hosts-only' }` | the person concerned only (like `video-stopped-by-host`, `protocol.ts:338`) |
| `removed` (changed) | `{ byId: string; blocked?: boolean }` | the person concerned only |
| `participants-changed` | `{ participantIds: string[]; changes: Partial<Pick<ParticipantInfo, 'micMuted' \| 'handRaised' \| 'unmuteAllowed'>>; byId: string \| null }` | everyone. One message for a bulk change ("Mute all", "Lower all hands") instead of one `participant-updated` per person |
| `blocked-updated` | `{ blocked: BlockedParticipant[] }` | hosts and co-hosts only (like `waiting-room-updated`, `meeting.ts:1172-1175`) |
| `meeting-updated` | unchanged; now also on `set-features` and hard mute | everyone |

Single-person changes (`stop-screen-share`, `mute-participant`, `request-unmute` granting `unmuteAllowed`) keep using `participant-updated`.

**Server (`middleware`)**

- **`handlers.ts` schemas** (next to `handlers.ts:101-115`):
  - `'stop-screen-share': z.object({ participantId: id })`
  - `'remove-participant': z.object({ participantId: id, block: z.boolean().optional() })`
  - `'unblock-participant': z.object({ participantId: id })`
  - `'set-features'`: `z.object({ chat: z.boolean().optional(), reactions: z.boolean().optional(), screenShare: z.enum(['everyone','hosts']).optional(), selfUnmute: z.boolean().optional() }).strict()` with a refine that at least one key is present. `.strict()` refuses unknown keys.
  - `'mute-all': z.object({ selfUnmute: z.boolean().optional() })`. This replaces `empty`, which today accepts anything (`handlers.ts:15,102`).
  - `'lower-all-hands': empty`
  - All of them get `moderator: true` in `handlers` (`handlers.ts:170-194`), checked at `handlers.ts:228-230`.
- **`rate-limit.ts:32`:** add `mute-all`, `remove-participant`, `stop-screen-share`, `set-features` and `lower-all-hands` to `BROADCAST_LIMIT` (3 a second, burst 10), because each sends to everyone.
- **`meetings/moderation.ts`** (new). `meeting.ts` is 1,186 lines, three times the 400-line guideline, so follow the `spotlight.ts` precedent. It holds:
  - `class Blocklist`:
    - `byUser: Map<userId, BlockedParticipant>`
    - `has(userId)`, `add(p, by)`, `remove(participantId)` (returns whether anything changed), `list()`
    - a cap of 1,000 entries, dropping the oldest. Each entry costs a real join, so this is only a backstop.
  - `resolveFeatures(policy)`: the starting features from `policy.settings` (`chat`, `reactions`, `screenShare`, with `selfUnmute: true`), or everything on when there's no policy (unit tests only).
  - `mayUnmute(p, features)`: `isModerator(p.role) || features.selfUnmute !== false || p.unmuteAllowed`.
  - `mapLimit(items, 16, fn)`: a small concurrency helper for bulk StreamHub calls, with no dependency.
- **`meeting.ts` changes:**
  - **State:** `features: MeetingFeatures` (seeded in `applyPolicy`, `meeting.ts:120-125`), plus `blocklist = new Blocklist()`. `info()` (`meeting.ts:107-117`) always returns `features: { ...this.features }`.
  - **Enforcement switches from the policy to the live features:**
    - `sendChat` (`meeting.ts:874`): `if (!this.features.chat && !isModerator(p.role)) throw CHAT_OFF`
    - `sendReaction` (`meeting.ts:897`): the same rule
    - `assertCanShare` (`meeting.ts:1135-1139`): `this.features.screenShare === 'hosts' && !isModerator(p.role)`
  - **`tryJoin`** (`meeting.ts:203`): straight after the `ended` check and **before** `findAway` and the resume paths (`meeting.ts:207-219`), `if (identity.userId && this.blocklist.has(identity.userId)) throw new RequestError(REMOVED_FROM_MEETING)`. The existing catch in `join()` records `participant.join_failed` with the id (`meeting.ts:191-198`), and the detector already files code `denied` under `host_action` (`services/worker/src/insights/detector.ts:265`).
  - **`removeByHost(by, targetId, block = true)`** (`meeting.ts:930-942`):
    - Check the existing rules first (`CANNOT_REMOVE_SELF`, `COHOST_CANNOT_REMOVE_HOST`).
    - `blocked = block && !!t.identity.userId && t.identity.ticketRole !== 'host'`. The organizer can never be locked out of their own meeting, for example by a co-host while someone else holds host.
    - When `blocked`:
      - add the entry;
      - also remove **every other seat of the same user**: another device in `participants`, a resumable seat (`meeting.ts:82`), and a waiting-room entry, which gets `denied` (`meeting.ts:997-1006`);
      - send `blocked-updated` to moderators.
    - Send `removed { byId, blocked }`, then continue as today: kick, `participant-left` reason `removed`, close 4001.
    - Return `{ blocked }`.
  - **`unblock(by, participantId)`:** remove the entry; if anything changed, send `blocked-updated` and record `participant.unblocked`.
  - **`setFeatures(by, patch)`:**
    - Compute the changed fields only. If nothing changed, return with no broadcast.
    - Assign them, record `meeting.features_changed { changes }` and broadcast `meeting-updated`.
    - When `selfUnmute` turns true, clear every `unmuteAllowed` without a broadcast; the flag only matters while self-unmute is off.
    - When `screenShare` turns `'hosts'`, call `stopShare(by, p, 'hosts-only')` for every non-moderator with `p.screenSharing` or a `screen` stream (open question 5).
  - **`muteAll(by, selfUnmute?)`** (`meeting.ts:907-911`):
    1. If `selfUnmute` is given, apply it through `setFeatures` first, synchronously, before any `await`. That way a concurrent unmute that starts afterwards is refused.
    2. Clear `unmuteAllowed` on everyone.
    3. Mute everyone except `by` with `mapLimit(…, 16, muteOne)`, collecting the ids that changed. `muteOne` stops broadcasting `participant-updated` itself (`meeting.ts:1121`); it still sends the direct `muted-by-host` and records `media.muted_by_host`.
    4. Broadcast **one** `participants-changed { participantIds: changed, changes: { micMuted: true, unmuteAllowed: false }, byId }`.
  - **`muteParticipant`** (single): keeps its own `participant-updated` broadcast and also clears that person's `unmuteAllowed`.
  - **`requestUnmute`** (`meeting.ts:913-915`): if `features.selfUnmute === false` and the target can't unmute, set `t.unmuteAllowed = true` and broadcast `participant-updated`. Then send `unmute-requested` as today.
  - **`setMediaState`** (`meeting.ts:848-871`): reorder it so **all checks run before any state change or Insights event** (today the events are emitted first, `meeting.ts:850-854`).
    - New check: `state.micMuted === false && !mayUnmute(p)` throws `UNMUTE_NOT_ALLOWED`.
    - Fix a race found while reading the code. Today `p.moderated.audio = false` is set **after** `await moderateStream(…, false)` (`meeting.ts:857-860`). A `muteOne` that runs during that await sets `moderated.audio = true` and moderates at StreamHub, and is then overwritten to `false`. StreamHub stays muted while the server thinks it isn't, so the next unmute never un-moderates and the mic stays silent.
    - The rule for every moderation path: **change the in-memory flags synchronously, then send the StreamHub request**. The shared control handle sends in order.
  - **`stopShare(by, t, reason)`:**
    - Set `t.moderated.screen = true` (a new field in `Participant.moderated`, `participant.ts:66`) and `t.screenSharing = false`.
    - Moderate the `screen` and `screen-audio` mids at StreamHub.
    - Send `screen-share-stopped-by-host { byId, reason }` to `t`, broadcast `participant-updated`, and call `syncOthers(t)`.
    - `syncSubscriptions` (`meeting.ts:600-607`) skips `screen` and `screen-audio` streams of anyone with `moderated.screen`. Viewers unsubscribe at once, even if the sharer's client ignores the event.
    - `stopScreenShare(by, targetId)` is the request entry point:
      - `COHOST_CANNOT_STOP_HOST_SHARE` when a co-host targets the host, mirroring `meeting.ts:933`.
      - A no-op when the target isn't sharing.
  - **`publish`** (`meeting.ts:539-559`):
    - Under `moderated.screen`, a new screen share passes `assertCanShare`, then un-moderates the screen mids and clears the flag. The SDK reuses the earlier screen transceiver, and so its mid (`packages/core/src/media/publisher.ts:65`), so StreamHub would otherwise keep it muted.
    - A publish whose streams no longer include `screen` also clears the flag.
    - Afterwards, call `enforceHardMute(p)`.
  - **`enforceHardMute(p)`:** if `!mayUnmute(p)`, set `p.micMuted = true` and, when a mic stream exists, `moderated.audio = true` plus StreamHub `moderate` (mute). It's called:
    - at the end of `publish()`. This covers late joiners, people admitted from the waiting room, and rejoins with new media (`enter` resets `moderated`, `meeting.ts:257`).
    - in `resumeInPlace`, which today trusts the client's `micMuted` (`meeting.ts:394`). The kept StreamHub feed is still moderated there.
    - in `setRole` (`meeting.ts:1012-1027`) when someone loses co-host or host.
  - **Resume-in-place fix:** whenever `p.moderated.audio` is true, `resumeInPlace` keeps `p.micMuted = true` and sends `muted-by-host` after the result. Today a soft-muted person who reconnects shows as unmuted while StreamHub still drops their audio.
  - **`lowerAllHands(by)`:**
    - Collect the people with `handRaised`. If there are none, return with no broadcast.
    - Clear their hands and broadcast one `participants-changed { changes: { handRaised: false } }`.
    - Record `meeting.hands_lowered { count }`.
  - **Moderators learn the blocklist** wherever they learn the waiting list:
    - `joinedResult` (`meeting.ts:328`) adds `blocked` for moderators;
    - `setRole` and `ensureHost` (`meeting.ts:1026,1161`) send `blocked-updated`.
  - **`broadcast()`** (`meeting.ts:1181-1185`): serialize once and send the same string to every client, through a new `ClientConnection.sendRaw(text)` beside `send` (`client-connection.ts:80-84`). Today every recipient re-runs `JSON.stringify`.
  - **Metrics:** a counter `dmeet_media_moderate_failures_total{source}` where `moderateStream` logs "moderate failed" (`meeting.ts:1111`). A failed moderate is the one way hard mute or a stopped share can leak, so it needs to show up.
- **`participant.ts`:**
  - `moderated: { audio, video, screen }`
  - `unmuteAllowed = false`
  - `info()` adds `unmuteAllowed` only when true, to keep messages small.

**Error ids (`packages/core/src/error-ids.ts`, next free in each category)**

| Id | Name | `code` | Cause | Who sees it |
|---|---|---|---|---|
| 20007 | `REMOVED_FROM_MEETING` | `denied` | A host removed you and blocked rejoining this live session | Join or rejoin. `denied` is already in the SDK's `STOP_RECONNECT` (`packages/core/src/meeting.ts:114`), so the reconnect loop stops |
| 21103 | `UNMUTE_NOT_ALLOWED` | `forbidden` | A host turned off self-unmute, and you are a participant who wasn't asked to speak | `setMicEnabled(true)` |
| 21302 | `COHOST_CANNOT_STOP_HOST_SHARE` | `forbidden` | A co-host tried to stop the host's share | `stopParticipantScreenShare` |

No other new ids are needed:
- Unblocking someone not on the list is a no-op.
- Stopping a share that isn't running is a no-op.
- An empty `set-features` is `WS_INVALID_PARAMS` from zod.

Each id also gets the snapshot entry, `errors.<id>` in en and ar, and a regenerated `docs/errors.md` (dmeet-standards, Errors).

**SDK (`packages/core/src/meeting.ts`)**

| API | Shape | Notes |
|---|---|---|
| `stopParticipantScreenShare(id)` | `Promise<void>` | `moderate('stop-screen-share')` (`meeting.ts:856-860`). Same naming as `stopParticipantVideo` (`meeting.ts:472`); Daily: `updateParticipant(id, { setScreenShare: false })` |
| `removeParticipant(id, options?: { block?: boolean })` | `Promise<{ blocked: boolean }>` | Default `block: true`. The return type was `void`, so existing callers are unaffected |
| `unblockParticipant(id)` | `Promise<void>` | |
| `blockedParticipants` | `readonly BlockedParticipant[]` (getter) | Hosts and co-hosts; `[]` for others |
| `setFeatures(patch: Partial<MeetingFeatures>)` | `Promise<void>` | Validates keys locally, then `moderate('set-features')` |
| `muteAll(options?: { allowSelfUnmute?: boolean })` | `Promise<void>` | Sends `selfUnmute` only when given; Zoom `muteAllAudio(allowUnmuteBySelf)` |
| `lowerAllHands()` | `Promise<void>` | Zoom `LowerAllHands` |
| `features` | `Required<MeetingFeatures>` (getter) | `info.features` with defaults (everything on, `selfUnmute: true`) for older servers |
| `canUnmute` / `canChat` / `canReact` | `boolean` (getters) | Like `canShareScreen` (`meeting.ts:217-219`): a moderator, or the feature allows it, or (unmute) `local.unmuteAllowed` |
| event `featuresChanged` | `{ features: Required<MeetingFeatures>; previous: Required<MeetingFeatures> }` | Fired on `meeting-updated` and in `onJoined` when the features differ, the same pattern as `spotlightChanged` (`meeting.ts:862-866`) |
| event `screenShareStoppedByHost` | `{ by: Participant \| null; reason: 'host' \| 'hosts-only' }` | Fired after the SDK has stopped its screen tracks itself (`stopScreenShare()`, `meeting.ts:357-366`) |
| event `blockedParticipantsUpdated` | `BlockedParticipant[]` | Hosts and co-hosts |
| `ended` | unchanged shape | When removed with `blocked`, `error` is `fail(REMOVED_FROM_MEETING)`, so apps can tell "removed" from "removed and blocked" without a new field |
| `Participant.unmuteAllowed` | `boolean` | Applied in `_applyInfo` |

SDK behaviour changes:
- **`setMicEnabled(true)` while `!canUnmute`:** send `set-media-state` **first**, and enable the track only if the server agrees.
  - Today the track is enabled before the request (`meeting.ts:309-313`). Under hard mute that would show "unmuted" and send audio that StreamHub drops.
  - With the request first, a refusal rejects with 21103 and a server `ref`, nothing changes locally, and no audio leaves the device.
  - When unmuting is allowed (the normal case), the order stays track-first, so unmuting stays instant.
- **`participants-changed`:**
  - For each id, apply `changes` to the participant and emit `participantUpdated` per participant, keeping the public contract.
  - If the local id is included with `micMuted: true`, mute the local track, as `muted-by-host` does (`meeting.ts:782-789`). That covers it even if the direct event is lost.
- **`onJoined`** (`meeting.ts:580-633`): if `!canUnmute` after applying the result, disable the mic track before publishing and set local `micMuted`. The server forces the same.
- **`removed`** (`meeting.ts:811-813`): read `blocked`.
- **Checked locally to fail fast** (the server decides in the end): `sendMessage` (21101) and `sendReaction` (21102), only when `!canChat` / `!canReact`, like `startScreenShare` (`meeting.ts:341`).

**React (`packages/react`)**

- **`store.ts`:** add `blocked: BlockedParticipant[]` to `MeetingStoreState` (`store.ts:31-50`), filled by `snapshot()` and `blockedParticipantsUpdated`. `info.features` is already mirrored (`store.ts:146`).
- **`hooks.ts`:**
  - `useMeetingFeatures()` returns the resolved features (shallow).
  - `useLocalMedia()` (`hooks.ts:64-73`) adds `canUnmute`, `canChat` and `canReact`, using the same pure rule as the SDK.
  - `useBlockedParticipants()`.
  - `useRaisedHandCount()` is a number selector, so it doesn't re-render on unrelated changes.
- **Batching:** `bindMeetingStore`'s `updateParticipant` (`store.ts:113-127`) collects changed participants and commits them in one `setState` per microtask (`queueMicrotask` is ES2020 and on Hermes). A 499-person "Mute all" is then one store update instead of 499, and the same helps bursts of `speaking` events.

**Shared (`packages/shared`)**

- **`lib/meeting-permissions.ts`** (pure): `canUnmute`, `canChat`, `canReact` and `canShare` from `(role, features, unmuteAllowed)`. The SDK getters and the hooks both use this one rule.
- **`hooks/use-meeting-notifications.ts`** (`use-meeting-notifications.ts:54-61`):
  - `screenShareStoppedByHost`: a warning, `notify.shareStoppedByHost` or `notify.shareHostsOnly`.
  - `featuresChanged`: one toast per field that changed, for **participants only** (hosts changed it, so they don't need telling): chat off or on, reactions off or on, sharing limited, self-unmute off or on.
  - `mutedByHost` while `!canUnmute`: `notify.mutedLocked`, with a "Raise hand" action.
- **`unmuteRequested`:** unchanged. Its Unmute button now works under hard mute, because the request granted `unmuteAllowed`.

**Web UI (DMeet's own design, `apps/web/CLAUDE.md`)**

- **`panels/HostControls.tsx`** (today: Mute all, Lock and Waiting room on `bg-surface-muted rounded-2xl`):
  - "Mute all" opens a new `MuteAllDialog` (the `Dialog` primitive). It has a short Lagoon-toned description, a `Switch` "Let people unmute themselves" (on by default), a `secondary` Cancel and a `primary` "Mute all" with the `sheen`.
  - Below Lock and Waiting room, a second group under an `overline` "What people can do", with four `Switch`es: Send chat messages, Send reactions, Share their screen, Unmute themselves.
    - The share switch's `description` warns that turning it off stops shares that are running.
    - The group shows only when `info.features.selfUnmute !== undefined`, which means the server supports it.
  - When `useRaisedHandCount() > 0`, a `soft` `Button` with the `Hand` icon, "Lower all hands (n)", sits beside Mute all.
- **`panels/ParticipantRow.tsx`** (`ParticipantRow.tsx:64-91`):
  - A "Stop sharing" `MenuItem` (lucide `ScreenShareOff`) when `p.screenSharing`. It's hidden for a co-host looking at the host.
  - "Remove from meeting" now opens `RemoveDialog`: a title with the name, a `Switch` "Don't let them rejoin this meeting" (on), and a `danger` "Remove".
  - After removal, the toast follows the `blocked` result: `people.removedBlocked`, or `people.removedGuest`, which suggests locking the meeting and carries a "Lock meeting" action.
- **`panels/PeoplePanel.tsx`:** a collapsible "Removed (n)" group for moderators, under the waiting list, built like `WaitingList.tsx`. Each row has an `Avatar`, the name, and a `ghost` "Allow back" button.
- **`room/ScreenShareTile.tsx` / `TileMenu.tsx`:** moderators get "Stop sharing" in the shared screen's tile menu.
- **`room/ControlBar.tsx`:**
  - The mic button (`ControlBar.tsx:44`) shows a small `Lock` badge while `!canUnmute` (tooltip `controls.micLocked`). It stays clickable; a refusal shows as the 21103 toast.
  - The reaction picker (`ControlBar.tsx:71`) is a disabled `ControlButton` with `controls.reactionsOff` while `!canReact`.
- **`panels/ChatPanel.tsx`:** while `!canChat`, the composer (`ChatPanel.tsx:90-100`) is replaced by a `Caption` note, `chat.offNotice`, on `bg-surface-muted`. History stays readable.
- **`status/EndedScreen.tsx`** (`EndedScreen.tsx:17`): if `endError?.errorId === 20007`, the removed variant uses `ended.removedBlockedText`. A blocked rejoin attempt lands on the same screen.
- Motion: only the existing `animate-enter` on the new groups, switched off under reduced motion.

**i18n keys (en / ar)**

| Key | en | ar |
|---|---|---|
| `people.muteAllTitle` | Mute everyone? | كتم صوت الجميع؟ |
| `people.muteAllText` | Everyone except you is muted. Hosts and co-hosts can always unmute. | سيُكتم صوت الجميع باستثنائك. يستطيع المضيفون والمضيفون المشاركون إلغاء الكتم دائمًا. |
| `people.allowSelfUnmute` | Let people unmute themselves | السماح للمشاركين بإلغاء كتم صوتهم |
| `people.mutedAllLocked` | Everyone else is muted and can't unmute | تم كتم صوت الآخرين ولا يمكنهم إلغاء الكتم |
| `people.whatPeopleCan` | What people can do | ما يمكن للمشاركين فعله |
| `people.allowChat` | Send chat messages | إرسال رسائل في الدردشة |
| `people.allowReactions` | Send reactions | إرسال التفاعلات |
| `people.allowShare` | Share their screen | مشاركة الشاشة |
| `people.allowShareHint` | Turning this off stops shares by participants | إيقاف هذا الخيار يوقف المشاركات الجارية للمشاركين |
| `people.allowUnmute` | Unmute themselves | إلغاء كتم صوتهم |
| `people.lowerAllHands` | Lower all hands ({{count}}) | خفض كل الأيدي ({{count}}) |
| `people.handsLowered` | All hands lowered | تم خفض كل الأيدي |
| `people.stopShare` | Stop sharing | إيقاف المشاركة |
| `people.removeTitle` | Remove {{name}}? | إزالة {{name}}؟ |
| `people.removeBlock` | Don't let them rejoin this meeting | منع العودة إلى هذا الاجتماع |
| `people.removeConfirm` | Remove | إزالة |
| `people.removedBlocked` | {{name}} was removed and can't rejoin | تمت إزالة {{name}} مع منع العودة |
| `people.removedGuest` | {{name}} was removed. Guests can come back with the link, so lock the meeting to keep them out. | تمت إزالة {{name}}. يمكن للضيوف العودة عبر الرابط، لذا اقفل الاجتماع لمنعهم. |
| `people.removedList` | Removed ({{count}}) | المُزالون ({{count}}) |
| `people.letBackIn` | Allow back | السماح بالعودة |
| `notify.shareStoppedByHost` | {{name}} stopped your screen share | أوقف {{name}} مشاركة شاشتك |
| `notify.shareHostsOnly` | Only hosts can share now, so your share stopped | المشاركة متاحة للمضيفين فقط الآن، لذا توقفت مشاركتك |
| `notify.chatOff` / `notify.chatOn` | A host turned off chat / Chat is back on | أوقف أحد المضيفين الدردشة / عادت الدردشة |
| `notify.reactionsOff` / `notify.reactionsOn` | A host turned off reactions / Reactions are back on | أوقف أحد المضيفين التفاعلات / عادت التفاعلات |
| `notify.shareLimited` / `notify.shareOpen` | Only hosts can share their screen now / Everyone can share their screen again | مشاركة الشاشة للمضيفين فقط الآن / يمكن للجميع مشاركة الشاشة مجددًا |
| `notify.mutedLocked` | {{name}} muted everyone. Raise your hand to ask to speak. | كتم {{name}} صوت الجميع. ارفع يدك لطلب الكلام. |
| `notify.unmuteUnlocked` | You can unmute yourself again | يمكنك إلغاء كتم صوتك مجددًا |
| `controls.micLocked` | A host turned off unmuting | أوقف أحد المضيفين إلغاء الكتم |
| `controls.reactionsOff` | Reactions are off | التفاعلات متوقفة |
| `chat.offNotice` | A host turned off chat. You can still read messages. | أوقف أحد المضيفين الدردشة. لا يزال بإمكانك قراءة الرسائل. |
| `ended.removedBlockedText` | A host removed you, and you can't rejoin this meeting. | أزالك أحد المضيفين، ولا يمكنك العودة إلى هذا الاجتماع. |
| `errors.20007` | A host removed you from this meeting, so you can't rejoin it. | أزالك أحد المضيفين من هذا الاجتماع، لذا لا يمكنك العودة إليه. |
| `errors.21103` | A host turned off unmuting. Raise your hand to ask to speak. | أوقف أحد المضيفين إلغاء الكتم. ارفع يدك لطلب الكلام. |
| `errors.21302` | Co-hosts can't stop the host's screen share. | لا يمكن للمضيف المشارك إيقاف مشاركة شاشة المضيف. |

**data-testids:**

| Area | Test ids |
|---|---|
| Mute all dialog | `mute-all`, `mute-all-dialog`, `mute-all-allow-unmute`, `mute-all-confirm` |
| Feature switches | `feature-chat`, `feature-reactions`, `feature-screenShare`, `feature-selfUnmute` |
| Hands | `lower-all-hands` |
| People row | `row-stop-share` |
| Tile menu | `tile-stop-share` |
| Remove dialog | `remove-dialog`, `remove-block`, `remove-confirm` |
| Removed list | `blocked-list`, `blocked-row` (with `data-participant`), `blocked-allow` |
| Your controls | `mic-locked` (the badge), `chat-off-notice` |

Keep every existing id; `apps/web/CLAUDE.md` gets the new ones.

**Contracts (`packages/contracts/src/rtc.ts:31-67`)**

New event types, all stored as generic `rtc_events` by `services/worker/src/ingest.ts:111-125`:

| Event | Data and ids |
|---|---|
| `meeting.features_changed` | `{ changes }`; `participantId` = by |
| `meeting.hands_lowered` | `{ count }` |
| `media.screen_share_stopped_by_host` | `{ reason }`; `participantId` = by, `targetParticipantId` = whose share |
| `participant.unblocked` | |

`participant.removed` gains `data: { blocked }`.

Optional: the detector (`detector.ts:331`) can show a stopped share as a `host_action` incident, like removal.

**REST and database:** none. `organizations.plan` exists (`packages/db/src/schema.ts:93`), but nothing reads it, so there is no plan gating (open question 6).

### Permissions and security

- **Who:** hosts and co-hosts for every new request, through `moderator: true` (`handlers.ts:228-230`), checked on every request against the current role. A demoted co-host loses the rights at once. The SDK's `moderate()` check only fails fast. The rules carried over or added:
  - A co-host can't remove the host (`meeting.ts:933`), and can't stop the host's share (21302).
  - Nobody can block the meeting's organizer (`ticketRole === 'host'`, `participant.ts:46-47`). A co-host who is temporarily in charge can't lock the owner out.
  - Hard mute, chat off and reactions off never apply to hosts and co-hosts (Meet: "locks don't apply to the meeting host or co-hosts"). Screen share already works this way (`meeting.ts:1136`).
  - Hosts never unmute anyone. "Ask to unmute" only *lets* a person unmute; they choose (Zoom, Meet, Daily's advice).
- **Input limits:** zod as above. `participantId` is at most 64 characters (`handlers.ts:13`). `set-features` is `.strict()` with enumerated values. `block` and `selfUnmute` are booleans. `mute-all` is no longer `passthrough`.
- **Rate limits:** the five broadcast-causing methods join `BROADCAST_LIMIT` (3 a second, burst 10) on top of the per-connection 20 a second. Flooding closes the socket (`client-connection.ts:142-156`). Worst case for one host at 500 people: 3 `set-features` a second, which is 1,500 messages of about 300 B a second. Bounded.
- **What a malicious client could try:**
  - *A participant who ignores `muted-by-host` and sends audio anyway:* StreamHub drops it (`moderate`). Their `set-media-state { micMuted: false }` is refused with 21103, so the moderation is never lifted.
  - *A participant who rejoins with `micMuted: false` or `keepMedia`:* `enforceHardMute` runs in `publish()` and `resumeInPlace`.
  - *A sharer who ignores `screen-share-stopped-by-host`:* the screen is moderated at StreamHub and dropped from every viewer's subscription (`syncSubscriptions` skips it). If they re-publish a screen while sharing is hosts-only, `assertCanShare` refuses it.
  - *A blocked user:* their user id is refused on every path (new join, `findAway` by user id, the resumable seat by user id, the waiting room), because the check runs before all of them (`meeting.ts:207-219`). A new ticket doesn't help; the id comes from the API-signed ticket (`admission.ts:57-67`).
  - *A guest:* has no stable id (`ANONYMOUS`, `participant.ts:50`; guest tickets have `userId: null`). After removal their resume token is gone (`removeParticipant` with `resumable = false`), but a fresh page load is a fresh person. This is a stated limit: the host is told, and offered Lock (open question 2).
  - *A co-host spamming remove and unblock:* each needs a real target, and the blocklist is capped.
  - *Forged `participants-changed`:* only the server sends events.
- **Privacy and retention:**
  - The blocklist (user id, display name, time, who blocked) is in memory only and goes with the `Meeting` (session end, empty-meeting cleanup in `registry.ts:59-72`, or a server restart).
  - Only moderators receive names from it.
  - The Insights events carry ids only and follow the existing `rtc_events` retention (`services/worker/src/retention.ts`).
  - No IP addresses are used for blocking.

### Scaling

Assumed sizes: `ParticipantInfo` about 350 B, `MeetingInfo` about 300 B, an id about 39 B in a JSON array. "n" is the number of people, "u" the number actually unmuted at "Mute all", and "h" the number of raised hands.

| Action | 2 people | 50 people | 500 people (`maxParticipants` max, `settings.ts:33`) | Several DMeet servers |
|---|---|---|---|---|
| **Mute all (hard)**, new | 1 request, 1 StreamHub `moderate`, 1 `muted-by-host`, 2 `meeting-updated`, 2 `participants-changed`: about 5 messages | ≤49 `moderate`s (16 at a time), ≤49 direct, 50 + 50 broadcasts: about 150 messages, under 200 KB | ≤499 `moderate`s in about 32 rounds of 16 (well under 1 s locally), ≤499 direct, 500 `meeting-updated` (150 KB) + 500 `participants-changed` (typical u = 20: 0.8 KB each, 400 KB; worst u = 499: 19.5 KB each, about 9.8 MB, serialized once). **O(n)** | Per process. A meeting lives in one process (`registry.ts:8`, decision F16 in `docs/plan.md:232`) |
| Mute all, **today** for comparison (`meeting.ts:907-911,1121`) | 2 `participant-updated` | 49 × 50 = 2,450 (about 860 KB) | 499 × 500 = **249,500 messages, about 87 MB**, plus 499 sequential `moderate` round trips. **O(n²)**: fixed by this design | |
| **Lower all hands** | 1 request, 2 messages | 1 request, 50 messages | 1 request, 500 messages × (h × 39 B). With h = 50: about 1 MB. Today one at a time it is h requests and h × n messages = 25,000, and the host hits the rate limit | Per process |
| **Stop one share** | 1–2 `moderate`, 1 direct, 2 `participant-updated`, 1 subscriber renegotiation | 50 updates + 49 renegotiations (StreamHub `update` + offer + answer each) | 500 updates + 499 renegotiations: the **same cost as an ordinary share stop today** (`syncOthers`, `meeting.ts:562-566`). The sharer's own unpublish later causes no second round, because the screen is already out of the wanted set | Per process |
| **Set features** | 2 `meeting-updated` | 50 | 500 × 300 B = 150 KB. Switching to hosts-only adds k × "stop one share" (k is usually 0–1) | Per process |
| **Remove + block** | 1 `kick`, 1 direct, 1 `participant-left`, 1 `blocked-updated` | 1 + 49 + m (m = moderators, usually 1–3) | 1 + 499 + m. Same as today plus m small messages | Blocklist local to the meeting's process |
| **Refused unmute** | 1 request and 1 response, 0 fan-out | same | same. Capped at 20 a second per connection | — |
| **Join under hard mute** | +1 StreamHub `moderate` per joiner | same | same | — |
| **State** | In memory on `Meeting`: features, flags, blocklist (≤1,000 entries, about 100 B each) | same | same, under 100 KB per meeting | No Valkey, no database. With F16's "one meeting, one process", nothing crosses servers |
| **Restart** | A DMeet server restart ends the session (`registry.ts:48-57`, Insights `server_restart`). Clients rejoin a **new** session that starts from the saved options: hard mute off, blocklist empty, as `locked` and `spotlight` today | same | same | Deferred: a Valkey mirror (option C) |
| **Database** | 0 writes from the DMeet server. Insights: 1 event per action, plus u `media.muted_by_host` (already the case) | same | same: at most a few hundred rows per "Mute all", batched every second (`valkey.ts`) | Worker unchanged |

Hot paths:
- Nothing runs per packet, frame or stats tick in DMeet code. StreamHub's existing moderation drops packets inside its own forwarding loop.
- `mayUnmute` is O(1) per `set-media-state`.
- `syncSubscriptions` gains one flag check per stream, inside a loop that is already O(n · streams).
- Serializing `broadcast()` once removes n−1 `JSON.stringify` calls from **every** broadcast, including `speaking` (the most frequent).

### Client performance

- **Bundle:** no new dependency. The two new dialogs are small and use existing primitives, so there's nothing to lazy-load. The SDK grows by about 2 KB.
- **Re-renders:**
  - A bulk change is applied in the SDK in one pass, and the store commits once per microtask, so a 499-person "Mute all" re-renders the People list once, not 499 times.
  - Tiles already read their own participant by id (`hooks.ts:33`), so only tiles whose mic icon changed re-render.
  - `useRaisedHandCount` and `useMeetingFeatures` are scalar and shallow selectors.
- **Phones (CPU and battery):** nothing periodic is added. Under hard mute the mic track is `enabled = false`, so silence is sent (or nothing, under moderation) and no extra encoding happens.
- **Memory:** the blocklist on the client is moderator-only, at most a few hundred entries.
- **React Native:**
  - Everything new in `@dmeet/core`, `@dmeet/react` and `@dmeet/shared` is DOM-free.
  - `queueMicrotask` is available in Hermes, and the SDK stays ES2020.
  - The web-only parts are the dialogs and the control-bar badge.

### Failure modes

- **Reconnect partway through (30 s seat, media kept):**
  - `resumeInPlace` keeps the person's StreamHub feed, which stays moderated, and the server now forces `micMuted = true` when `!mayUnmute` or `moderated.audio` (today it trusts the client, `meeting.ts:394`).
  - The join result carries the current `features`, `unmuteAllowed` and, for moderators, `blocked`.
  - The SDK fires `featuresChanged` if they changed while it was away.
  - Reconnecting with new media goes through `enter` → `publish` → `enforceHardMute`.
- **A blocked person's own SDK reconnecting:** it doesn't. `removed` ends the meeting (`meeting.ts:811-813`), and a manual rejoin gets 20007 (`denied`, which stops the reconnect loop).
- **A blocked user with a second device:** removing them removes every seat of that user (in the meeting, away, resumable, waiting).
- **A late joiner** gets `meeting.features` in the result (`joinedResult`, `meeting.ts:321-333`). People let in from the waiting room get it through `admitted` (`meeting.ts:988-989`). Under hard mute they arrive muted and moderated, whatever their pre-join choice.
- **The host leaves:** all of this is meeting state, so it stays. `ensureHost` promotes someone (`meeting.ts:1151-1162`), who receives `blocked-updated` and can change anything. If the last moderator leaves for good, the promoted participant becomes exempt and can lift the hard mute.
- **Two hosts at once:**
  - `set-features` merges per field.
  - `mute-all { selfUnmute: false }` sets the flag synchronously before its first `await`. Whichever flag change runs last wins, and everyone converges on the final `meeting-updated`.
  - Two "Lower all hands" requests: the second finds no hands and sends nothing.
  - Remove and unblock of the same person in flight: the last one wins. Both are idempotent.
  - An unmute racing a hard "Mute all": the flags-then-StreamHub ordering (Interfaces, `setMediaState`) leaves the person muted and consistent.
- **A participant promoted or demoted:**
  - Promoted to co-host: exempt at once and can unmute.
  - Demoted under hard mute: `enforceHardMute` mutes them, and they get `muted-by-host`.
- **StreamHub is down:**
  - Meetings are reset today (`registry.ts:48-57`), and all of this state goes with them.
  - A single failed `moderate` is logged, counted (`dmeet_media_moderate_failures_total`) and recorded as a warning event. The server state still says "muted" and refuses unmute, so the only leak is audio from a client that ignored the event, until the next moderation.
- **Valkey is down:** only the Insights events are affected (buffered or dropped, `valkey.ts:65-70`). The controls don't use Valkey.
- **Older SDK, newer server:**
  - It ignores unknown events (`meeting.ts:721` has no `default:`), so `participants-changed` is ignored and bulk mute icons and hands go stale for that viewer until that person's next `participant-updated`, or a reconnect.
  - An old sharer keeps capturing after `stop-screen-share`, but nobody receives it.
  - An old client clicking unmute under hard mute enables its track locally and gets a 21103 error it can't translate. StreamHub still drops the audio.
  - Enforcement never depends on the client, unlike Meet, which removes old clients. Old reference-app pages (`frontend/`) behave the same way. The SDK is 0.x, and the CHANGELOG notes this.
- **Newer SDK, older server:**
  - `features.selfUnmute` is absent, so the UI hides the "What people can do" group and the switch in "Mute all".
  - The new methods reject with `invalid-request` ("Unknown method", `handlers.ts:209`).
  - `removeParticipant` resolves with `{ blocked: false }` when the result has no field.

### Options considered (and the recommendation)

**Where the rules live**

| Option | Complexity | Cost and scale | Time | Notes |
|---|---|---|---|---|
| **A. Live meeting state on the DMeet server: features + hard-mute flag + per-person `unmuteAllowed` + in-memory blocklist keyed on user id; one batched event (recommended)** | Low to medium: reuses `meeting-updated`, the join result and `moderate` | O(n) per action, no new storage | About 4–5 days across the layers | Matches Zoom's session-only model and Meet's switches. Enforced on the server and in StreamHub |
| B. Daily-style permissions per participant (`canSend` / `canAdmin` per person, with `'*'`) | High: a new permission model in every `ParticipantInfo`, merge rules, and an SDK surface to sell | Similar fan-out, larger messages | 2+ weeks | More general; it's the separate "permissions per participant" item in feature-gaps. Deferred. A's `unmuteAllowed` is a narrow first step in that direction |
| C. A, plus a Valkey mirror of the blocklist, features and hard mute (`dmeet:meeting:<code>:moderation`, 12 h TTL, loaded when a `Meeting` is created) | Medium: a load path, TTL edge cases (a personal room's next-day session inheriting a stale block), and fail-open or fail-closed choices | +1 Valkey write per change, +1 read per new `Meeting` | +2 days | Keeps a block across a DMeet server restart, and is a natural fit with F16's multi-server routing. Deferred until F16 is decided (open question 8) |

**Bulk fan-out**

| Option | Notes |
|---|---|
| Keep one `participant-updated` per person | Works with old SDKs, but 87 MB per "Mute all" at 500. Rejected |
| **One `participants-changed { participantIds, changes }` (recommended)** | O(n), with exact ids. Old SDKs show stale icons only. Reused for "Lower all hands" |
| `{ allExcept: [...] }` form | Smaller at the worst case, but ambiguous with people away or reconnecting. Rejected |

**Stopping a share:** moderating plus taking it out of subscriptions on the server (recommended: it works against a client that ignores the event), compared with only asking the client to stop (Daily's documented behaviour; a modified client could keep sharing). Rejected.

**Recommendation: A**, with the batched event, the flags-then-StreamHub ordering, and the two fixes found in the existing code: the resume-in-place mic state and the `setMediaState` race. It's the smallest change that's enforced on the server, holds at 500 people (O(n) per action, no per-packet work), and needs nothing across servers while a meeting lives on one process. **Deferred:**
- persistence to the meeting (open question 3);
- the Valkey mirror (C);
- per-participant permissions (B);
- camera lock;
- abuse reports;
- a REST eject or ban for SDK customers.

### Build plan

Following CLAUDE.md's layer order. There's no REST part.

1. **Contracts.** Add the four event types to `packages/contracts/src/rtc.ts`, with `blocked` in `participant.removed`'s comment. Check `services/worker/src/ingest.ts` stores them generically; optionally map `media.screen_share_stopped_by_host` in `services/worker/src/insights/detector.ts`.
2. **Error ids.** Add 20007, 21103 and 21302 to `packages/core/src/error-ids.ts`, `packages/core/test/error-ids.snapshot.json`, and `errors.<id>` in `packages/i18n/src/locales/{en,ar}.json`. Then run `npx tsx packages/core/scripts/error-docs.ts`, which writes `docs/errors.md` and the README table.
3. **Protocol** (`packages/core/src/protocol.ts`):
   - `ParticipantInfo.unmuteAllowed?`, `MeetingFeatures.selfUnmute?`, `BlockedParticipant`, `JoinedResult.blocked?`;
   - requests `stop-screen-share`, `unblock-participant`, `set-features`, `lower-all-hands`, and the changed `remove-participant` and `mute-all`;
   - events `screen-share-stopped-by-host`, `participants-changed`, `blocked-updated`, and the changed `removed`.
4. **Server:**
   - `middleware/src/signaling/handlers.ts`: schemas and moderator handlers.
   - `middleware/src/signaling/rate-limit.ts`: the `BROADCAST_LIMIT` additions.
   - `middleware/src/meetings/moderation.ts` (new): `Blocklist`, `resolveFeatures`, `mayUnmute`, `mapLimit`.
   - `middleware/src/meetings/participant.ts`: `moderated.screen`, `unmuteAllowed`, `info()`.
   - `middleware/src/meetings/meeting.ts`:
     - features state and enforcement;
     - the block check in `tryJoin`; `removeByHost` with block and all seats; `unblock`;
     - `setFeatures`, the `muteAll` rewrite, `requestUnmute`;
     - the `setMediaState` reorder and race fix;
     - `stopScreenShare` / `stopShare`, plus the `syncSubscriptions` and `publish` changes;
     - `enforceHardMute` in `publish`, `resumeInPlace` and `setRole`; the resume-in-place mute fix;
     - `lowerAllHands`; `blocked` in `joinedResult`, `setRole` and `ensureHost`;
     - serialize-once `broadcast`.
   - `middleware/src/signaling/client-connection.ts`: `sendRaw`.
   - `middleware/src/metrics.ts`: the moderate-failure counter.
5. **SDK:**
   - `packages/core/src/meeting.ts`: the methods, getters and events in the SDK table, the `setMicEnabled` ordering, `participants-changed`, `onJoined` hard mute, and the `removed` / `ended` error.
   - `packages/core/src/participant.ts`: `unmuteAllowed`.
   - Export `BlockedParticipant` from `packages/core/src/index.ts`.
   - `packages/core/README.md`: the "Host and co-host controls", "State", "Events" and "Errors" sections. `canShareScreen` gets companions at `README.md:146`.
   - `CHANGELOG.md`: a minor version (0.3.0), including the old-SDK notes.
6. **React store:** `packages/react/src/store.ts` (`blocked`, microtask batching), `hooks.ts` (`useMeetingFeatures`, `useBlockedParticipants`, `useRaisedHandCount`, and `useLocalMedia` additions), and `index.ts` exports.
7. **Shared:** `packages/shared/src/lib/meeting-permissions.ts` (new, pure), `hooks/use-meeting-notifications.ts` (new toasts), and the `src/index.ts` exports.
8. **Web:**
   - `apps/web/src/features/meeting/components/panels/`: `HostControls.tsx`, a new `MuteAllDialog.tsx`, a new `RemoveDialog.tsx`, `ParticipantRow.tsx`, `PeoplePanel.tsx`, a new `BlockedList.tsx`, `ChatPanel.tsx`.
   - `room/ControlBar.tsx`, `room/TileMenu.tsx`, `room/ScreenShareTile.tsx`.
   - `status/EndedScreen.tsx`.
   - The data-testids in `apps/web/CLAUDE.md`.
9. **i18n:** the keys above in `en.json` and `ar.json`. `npm run typecheck` checks them.
10. **Docs:**
    - `docs/features.md`: five ticks under "Host controls and meeting safety".
    - `docs/plan.md`: Status; the Decisions log (session-scoped live features; hard mute enforced by StreamHub moderation; block keyed on user id, organizer never blockable, guests not blockable; batched `participants-changed`); remove the open item at `plan.md:156`; deferred items for option C and persistence.
    - `docs/designs/host-controls-2.md`: Status `built`.

### Test plan

**Unit tests**

- **`middleware/test/meeting.test.ts`**, a new `describe('host controls 2')`:
  - **Permissions:** every new method is `forbidden` (21002) for a participant through `handleRequest`; allowed for a co-host; 21302 for a co-host stopping the host's share.
  - **Stopping a share:**
    - `stopScreenShare` moderates `screen` and `screen-audio` (fake control handle), sets `screenSharing: false`, and sends `screen-share-stopped-by-host` to the target only.
    - Other participants' next `syncSubscriptions` unsubscribes the screen.
    - A later share by the same person un-moderates the reused mid.
    - It's a no-op when they aren't sharing.
  - **Blocking:**
    - Remove with the default blocks a signed-in user. Their rejoin gets 20007, including through the `findAway` and resumable-seat paths and the waiting room.
    - A second device of the same user is removed too.
    - A guest gets `blocked: false` and can rejoin.
    - The organizer (`ticketRole: 'host'`) is never blocked.
    - `block: false` doesn't block.
    - `unblock` lets them back.
    - `blocked-updated` goes to moderators only, and `joinedResult.blocked` only to moderators.
    - The cap drops the oldest entry.
  - **Features:**
    - `setFeatures` merges per field and broadcasts only on a change.
    - Chat and reactions off refuse participants (21101 / 21102) but not hosts.
    - `screenShare: 'hosts'` stops running participant shares (reason `hosts-only`) and not a co-host's.
    - A late joiner's result carries the live features, not the policy's.
  - **Hard mute:**
    - `mute-all { selfUnmute: false }` sets the flag before any `moderate` call, which an ordered fake proves.
    - A participant's unmute gets 21103 and leaves the stream moderated.
    - A co-host can unmute.
    - `request-unmute` sets `unmuteAllowed`, and that person can then unmute.
    - `mute-participant` clears it.
    - `set-features { selfUnmute: true }` lets people unmute.
    - A joiner under hard mute is moderated after `publish` even with `micMuted: false`.
    - Demotion under hard mute mutes.
    - The race: an unmute in flight plus a hard "Mute all" ends with `moderated.audio === true` and StreamHub muted.
  - **Fan-out:**
    - `muteAll` at n = 50 sends exactly one `participants-changed` per client (count `send` calls on fake clients) and no per-person `participant-updated`.
    - `lowerAllHands` sends one event, and none when no hands are raised.
- **`middleware/test/reconnect.test.ts`:**
  - A hard-muted person resuming in place with `micMuted: false` stays muted and moderated.
  - A soft-muted (moderated) person resuming in place gets `micMuted: true` and `muted-by-host`.
  - A blocked user's resume token is refused.
- **`middleware/test/rate-limit.test.ts`:** the new methods count toward `BROADCAST_LIMIT`.
- **`middleware/test/errors.test.ts`:** 20007, 21103 and 21302 are on the wire with `ref`.
- **`packages/core/test/host-controls.test.ts`** (new; fake WebSocket and WebRTC, like `spotlight.test.ts`):
  - `setMicEnabled(true)` under hard mute sends the request **before** enabling the track, and on refusal the track stays disabled and the local state is unchanged.
  - `participants-changed` applies changes and emits `participantUpdated` per participant, and mutes the local track when included.
  - `screen-share-stopped-by-host` stops the local screen tracks and calls `set-media-state`.
  - `featuresChanged` fires on `meeting-updated` and after a reconnect snapshot.
  - `removed { blocked: true }` ends with error 20007.
  - `removeParticipant` resolves `{ blocked }`, with `false` when the field is absent (older server).
  - The `canUnmute` / `canChat` / `canReact` getters.
  - The fail-fast `forbidden` for participants.
- **`packages/core/test/error-registry.test.ts`:** picks up the new ids through the snapshot.
- **`packages/react/test/store.test.ts`:** `blocked` mirrored; batched updates give one `setState` for 100 `participantUpdated` events in one tick; the `useLocalMedia` additions.
- **`packages/shared/test/helpers.test.ts`:** the `meeting-permissions.ts` truth table (role × features × `unmuteAllowed`).

**Browser test (`tests/e2e/web.test.mjs`)**, after "people panel and host actions" (about line 365), with Ashok (host), Priya and Ravi:

1. Priya raises her hand, then Ravi raises his. Ashok sees `lower-all-hands` reading 2 and clicks it. Both hands are down for all three (`window.meeting.participants.every(p => !p.handRaised)`).
2. Ashok clicks `mute-all`, turns `mute-all-allow-unmute` off and confirms.
   - Priya's `mic-locked` badge shows. Clicking `control-mic` gives a toast with `error-ref` `data-error-id="21103"` and a 10-character ref, and `window.meeting.isMicEnabled` stays false.
   - This replaces the chat-off refusal as the toast-with-ref check (`web.test.mjs:649-700`). With chat off the composer is now a note (`chat-off-notice`), so that step changes to assert the note, and keeps its light and dark screenshot, clipboard and axe checks on the 21103 toast.
3. Ashok uses Ask to unmute on Priya. Priya's toast Unmute button works, and `isMicEnabled` becomes true.
4. Priya drops her socket (`window.__sockets.at(-1).close()`, as at line 600). After the reconnect, Ravi is still locked, so `window.meeting.canUnmute === false` on Ravi.
5. Ashok turns `feature-selfUnmute` on. Ravi gets `notify.unmuteUnlocked` and can unmute.
6. Ashok turns `feature-chat` off. Priya sees `chat-off-notice`. Ashok can still send, and Priya receives it.
7. Ashok turns `feature-reactions` off. Priya's reaction button is disabled.
8. Ravi starts a share (fake screen through `--auto-select-desktop-capture-source`, as in the existing share step at line 550). Ashok uses `row-stop-share`.
   - Ravi gets the toast.
   - `tile-screen` disappears for Ashok and Priya within 5 s.
   - Ravi shares again, which works. Ashok turns `feature-screenShare` off, and Ravi's share stops with the `hosts-only` reason.
9. Ashok removes Priya with `remove-block` on (Priya joins signed in for this step, through `tests/e2e/lib/api.mjs`).
   - Priya sees `ended-title` with the blocked text.
   - Reloading and joining again shows the 20007 text.
   - Ashok sees her in `blocked-list`, clicks `blocked-allow`, and Priya can join.
10. Ashok removes guest Ravi. The toast is `people.removedGuest` with a Lock action, and Ravi can rejoin.
11. Screenshots: the Mute-all dialog and the People panel with "What people can do", in desktop English light and in phone (390×844) Arabic dark. axe on both.
12. A server-side check without the UI: Priya runs `window.meeting.setFeatures({ chat: true })` and gets `forbidden 21002`.

**Performance, to measure**

- "Mute all" at 50 simulated clients (the `middleware/test` fake clients). Count messages: 1 `meeting-updated` + 1 `participants-changed` per client. Time from request to response: target under 300 ms with a real StreamHub on WSL at 50, measured from the `requests{method="mute-all"}` duration.
- StreamHub `moderate` calls per "Mute all" and their p95, from the DMeet server debug log or a histogram.
- React store commits per bulk change (expect 1), with a counter in `store.test.ts`.
- Event-loop delay (`perf_hooks.monitorEventLoopDelay`) during a 500-client synthetic broadcast, before and after the serialize-once `broadcast`.
- `dmeet_media_moderate_failures_total` stays 0 in `test:web` runs.

### Open questions

**Approved on 2026-12-11.** The user approved the design and chose the proposed answer for questions 1, 2 and 5 (remove blocks by default, block signed-in users only, switching to hosts-only stops running participant shares). Questions 3, 4 and 6–9 take the proposed answers below.

1. **Does removal always block, or is there "Remove" and "Remove and block"?** Proposed: one "Remove" dialog with a switch, "Don't let them rejoin this meeting", **on by default**. The protocol defaults to blocking when `block` is absent. This gives Zoom's default (blocked unless allowed) with Meet's choice at removal, in one step, and older apps get the new rule automatically.
2. **Guests, who have no stable identity.** Proposed: block **signed-in users only**, by user id. A removed guest loses their seat and resume token but can come back with the link. The host is told so and offered Lock. Daily's ban is keyed on `user_id` for the same reason. Alternative, not recommended for v1: send joins from a removed guest's network (the hashed IP the server already computes, `client-connection.ts:49`) to the waiting room with a "removed earlier" flag. It works for one person at home, but it would catch a whole office behind one address.
3. **In-call option changes: session only, or saved to the meeting?** Proposed: **session only**, like Zoom ("only affects this current session") and Daily. Saving for recurring meetings and personal rooms (Meet's behaviour) can come later, with the host app calling the existing meeting `PATCH` in the API, which has its own permission check. The DMeet server can't write to the database.
4. **During hard mute, can a host let one person speak?** Proposed: **yes, through the existing "Ask to unmute"**. It sets `unmuteAllowed` for that person until a host mutes them again or uses "Mute all" again. There's no new button, and a raised hand followed by "Ask to unmute" is the natural flow. It matches Daily's per-person `canSend` grant and Zoom's ask-to-unmute.
5. **Switching screen share to hosts only: stop shares already running?** Proposed: **yes**, with the notice "Only hosts can share now, so your share stopped" (Zoom's `lockShare`). Hosts' and co-hosts' shares keep running.
6. **Plans and paid tiers.** Proposed: **every plan**. `organizations.plan` exists (`packages/db/src/schema.ts:93`), but nothing reads it, and these are safety controls.
7. **(New) Chat and reactions off: do hosts and co-hosts still send?** Proposed: **yes**. The switches limit participants, as in Meet and Zoom, so a host can still post announcements that everyone reads. This also changes the meeting option `chat: false` to "participants can't send" (today it blocks hosts too, `meeting.ts:874`).
8. **(New) Should a block survive a DMeet server restart?** Proposed: **no in v1**. A restart ends the session (Insights records `server_restart`), and like Zoom's "they can rejoin a future session", the new session starts clean, as `locked` and `spotlight` already do. If you want blocks to survive deploys, option C (a Valkey mirror) adds about 2 days and fits best once F16 (several DMeet servers) is decided.
9. **(New) After a host stops someone's share, can they share again?** Proposed: **yes**, unless sharing is set to hosts only. To keep someone from sharing, the host switches "Share their screen" off. This keeps one per-person action simple. Daily's docs don't say, and Zoom's per-person stop is only in community answers.

## Built

Built on 2026-12-11, as designed, with these differences:

- **The permission rules live in `@dmeet/core`**, not only in `@dmeet/shared`: `DEFAULT_FEATURES`, `resolveFeatures`, `mayUnmute`, `mayChat`, `mayReact` and `mayShareScreen` are exported from `packages/core/src/protocol.ts`, because the SDK getters (`canUnmute`, `canChat`, `canReact`, `canShareScreen`) and `@dmeet/react` can't import `@dmeet/shared`. The DMeet server uses the same functions (through `middleware/src/meetings/moderation.ts`). `@dmeet/shared` wraps them in one `meetingPermissions(role, features, unmuteAllowed)` helper instead of separate helpers.
- **A screen that a host stopped stays moderated** in StreamHub until the person shares again: a publish without a screen doesn't clear `moderated.screen`; the next new share un-moderates the reused m-line first.
- **Turning self-unmute back on** also sends one `participants-changed` with `unmuteAllowed: false`, only if someone had been allowed, so no app keeps a stale flag.
- **A person who joins during a hard mute** is marked muted before their `join` result, so their first state is already correct.
- **Server tests** are in a new `middleware/test/host-controls.test.ts` (25 tests) plus additions to `reconnect.test.ts`, `rate-limit.test.ts`, `errors.test.ts` and `meeting.test.ts`, rather than one new describe in `meeting.test.ts`.
- **"Stop sharing" on a tile** is an item in `TileActionItems` (`room/TileMenu.tsx`); `ScreenShareTile` itself is unchanged.
- **The browser test** moved the "Error … · Ref" toast checks (light, dark Arabic, clipboard, axe) from the refused chat to the refused unmute (21103), since hosts can now chat with chat off.
- **Not done:** the optional detector mapping for the new event types in the worker (they are stored generically), and the version bump: the SDK changes are under `0.3.0 (unreleased)` in `packages/core/CHANGELOG.md`; `package.json`, `VERSION` and the `^0.2.0` ranges in the DMeet server, the API and `@dmeet/react` move at release.
