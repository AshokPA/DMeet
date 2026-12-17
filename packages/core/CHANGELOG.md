# Changelog: @dmeet/core

This package follows [semantic versioning](https://semver.org): a change that can break an app that uses it gets a new major version. Each release lists what changed for people who integrate the SDK.

## 0.3.0 (unreleased)

More host controls, and background effects. Needs a DMeet server with this release for the new host methods; see "With older versions" below. Background effects need no server change.

### Added

- **Background effects:** blur your background or replace it with a picture, processed on the device before anything is sent. `meeting.setVideoEffect(effect)` (`background-blur` with `strength` 0 to 1, `background-image` with a URL or bytes, or `none`), `meeting.videoEffect`, `JoinOptions.videoEffect` (the first frame sent is already processed), the `videoEffectChanged` and `videoEffectError` events, and `dmeet.checkVideoEffectsSupport()`. The engine is the new `@dmeet/effects` package, passed as the `videoEffects` option of `new DMeet()` (an engine, or a loader for one); the SDK itself gains no dependency and stays ES2020. Effects fail closed: if one can't start or stops while running, the camera turns off rather than sending unprocessed video. Camera switches, camera off and on, and reconnects keep the effect. Types `VideoEffect`, `ActiveVideoEffect`, `VideoEffectsEngine`, `VideoEffectProcessor`, `VideoEffectsSupport`, `VideoEffectsUnsupportedReason`, `VideoEffectsOption`, and `MAX_EFFECT_IMAGE_BYTES`.
- Error ids 30401 to 30407 (background effects: not supported, blocked by the page's CSP, couldn't load, picture invalid or too large, couldn't start, stopped while running; `deviceOfErrorId` says `camera`), 91009 (an effect without a `videoEffects` engine) and 91010 (an invalid effect, with `field`).
- **Stop someone's screen share:** `meeting.stopParticipantScreenShare(id)` (hosts and co-hosts; co-hosts can't stop the host's, 21302). The person gets `screenShareStoppedByHost` (`{ by, reason: 'host' | 'hosts-only' }`) after the SDK has stopped sending their screen. The server also stops forwarding it, so it ends for viewers even if an app ignores the event. They can share again unless sharing is hosts-only.
- **Removed people can't rejoin:** `removeParticipant(id, { block })` now resolves with `{ blocked }`. `block` defaults to `true`: a signed-in person is kept out of this live session on every device (error 20007, `denied`, which stops the reconnect loop), and their `ended` event carries that error. Guests have no account to block, and the meeting's organizer is never blocked: `blocked` is `false` for them. `unblockParticipant(id)`, `meeting.blockedParticipants` and the `blockedParticipantsUpdated` event (hosts and co-hosts). Type `BlockedParticipant`.
- **Change options during the call:** `setFeatures({ chat, reactions, screenShare, selfUnmute })` changes what participants may do, for this session; fields left out keep their values. `meeting.features` (with defaults for older servers) and the `featuresChanged` event (`{ features, previous }`, also after a reconnect). `canChat`, `canReact` and `canUnmute` join `canShareScreen`. Switching sharing to hosts-only stops participants' running shares. Type `MeetingFeatures` (new field `selfUnmute`).
- **Hard mute:** `muteAll({ allowSelfUnmute: false })` mutes everyone and stops participants unmuting themselves, until a host turns `selfUnmute` back on. The server refuses their unmute (`forbidden`, 21103) and keeps the mic muted at the media server; people who join or reconnect arrive muted. `requestUnmute(id)` lets one person speak meanwhile (`participant.unmuteAllowed`). Hosts and co-hosts are never limited.
- **Lower all hands:** `lowerAllHands()`.
- The rules as functions, for apps: `resolveFeatures`, `mayUnmute`, `mayChat`, `mayReact`, `mayShareScreen` and `DEFAULT_FEATURES`.
- Error ids 20007 (removed and blocked), 21103 (unmuting turned off) and 21302 (a co-host can't stop the host's share).
- **Ask to turn on camera:** `meeting.requestVideo(id)` (hosts and co-hosts). The person gets `videoRequested` (`{ by }`) and chooses; the SDK never turns a camera on by itself. A person gets at most one prompt every 10 seconds, whoever asks.
- **Turn off chat for one person:** `meeting.setParticipantChatBlocked(id, blocked)` (hosts and co-hosts). The person can still read, but can't send public or private messages (`forbidden`, 21104); they get `chatBlockChanged` (`{ blocked, by }`, also after a reconnect), and `canChat` follows. `Participant.chatBlocked`. A signed-in person stays blocked if they rejoin this session; hosts and co-hosts can't be blocked (21105), and a promotion lifts the block.
- `meeting.supports(capability)` and `meeting.capabilities`: which newer host actions the connected server understands (`'request-video'`, `'chat-block'`). Type `ServerCapability`. `mayChat()` takes an optional third argument, `chatBlocked`.
- Error ids 21104 (your chat is turned off), 21105 (hosts and co-hosts can always chat) and 21303 (a co-host can't turn off the host's camera).
- Error ids used by the DMeet API, not by meetings: 10106 (password too common), 10107 (password unchanged), 10108 (reset link can't be used), 41003 (too many wrong passwords, with `minutes`) and 50007 (email isn't working).

### Changed

- `setMicEnabled(true)` while `canUnmute` is false asks the server before turning the track on, so a refusal changes nothing and sends no audio. When unmuting is allowed it still turns the track on first, so unmuting stays instant.
- `sendMessage()` and `sendReaction()` reject at once with `forbidden` (21101, 21102) when chat or reactions are off for you. Chat and reactions turned off (in the meeting's options or during the call) now limit participants only: hosts and co-hosts can still send.
- "Mute all" and "Lower all hands" reach everyone as one event, applied in one pass; you still get one `participantUpdated` per person.
- `stopParticipantVideo(id)` from a co-host to the host is refused (`forbidden`, 21303), as for stopping the host's share.
- `requestUnmute(id)` shows a person at most one prompt every 10 seconds, whoever asks. Under hard mute it still lets them unmute every time.
- A person muted by a host who reconnects comes back muted (before, they could show as unmuted while the media server still dropped their audio).

### Fixed

- Leaving a meeting (removed, ended or left) during a subscription renegotiation no longer logs "subscriber negotiation failed" as an error.

### With older versions

- An older SDK on a new server: it ignores the new bulk event, so mute icons and hands after "Mute all" or "Lower all hands" can look stale for that viewer until the next change or a reconnect. Its unmute under hard mute is refused (and the media server keeps the mic muted).
- This SDK on an older server: `supports()` is false for every capability, `requestVideo` and `setParticipantChatBlocked` reject with `invalid-request` (90101), and a co-host can still turn off the host's camera. The other new methods reject with `invalid-request`, `features.selfUnmute` is absent (treat it as allowed), and `removeParticipant` resolves with `{ blocked: false }`.

## 0.2.0

Everything below ships in 0.2.0. Error codes are unchanged: an app that checks `err.code` keeps working.

### Added

- **Error ids.** `DMeetError` has three new fields: `errorId` (a five-digit number for the exact cause, for example `20005` meeting locked; the first two digits are the category), `ref` (for errors the DMeet server or API reports: the same string is in the server log line, so support can find what happened) and `params` (values for the message, such as `{ field }`). Every error this SDK makes has an `errorId`; errors relayed from a server older than this release have none. The README's Errors section lists every id; the full table is in `docs/errors.md`. Show the id and ref to people who need to contact support.
- `ProtocolError` on the wire carries `errorId`, `ref` and `params` too.
- Subpath `@dmeet/core/errors`: one named export per error (`import { MEETING_LOCKED } from '@dmeet/core/errors'`, then `err.errorId === MEETING_LOCKED.id`), with `ERROR_CATEGORIES` and `formatErrorMessage`. Unused entries are dropped by your bundler. Types `DMeetErrorId`, `ErrorParams`, `ErrorDef` and `DMeetErrorDetails` from the main entry.
- `toMediaError(err, 'camera' | 'microphone' | 'screen')`: turns a `getUserMedia` or `getDisplayMedia` failure into a `DMeetError` with the same id and text the SDK uses in a meeting, for your own previews.
- Finer device causes: blocked in the browser, blocked by the system, prompt dismissed, in use by another app, not found, the chosen device is gone, settings not supported, start aborted and blocked by page security each have their own id per device (camera 300xx, microphone 301xx, screen 302xx). `code` stays as before.
- `DMeetError` takes an optional fourth constructor argument, `{ errorId, ref, params }`. The three-argument form is unchanged.

- Error code `rate-limited`: the DMeet server refuses requests sent too fast (more than 20 a second on average, or more than 3 chat messages, reactions or hand changes a second). Slow down and try again.
- `join()` returns TURN servers with a credential for that participant only, valid 12 hours.
- Option `simulcast` on `new DMeet()` (default false): your camera is sent in three sizes (full, half, quarter), and the media server forwards one to each viewer. `meeting.setVideoQuality(participantId, 'low' | 'medium' | 'high')` picks the size you receive from someone who sends simulcast, `meeting.isSimulcast` says whether you send it, and the SDK lowers quality by itself while your network loses video packets. Viewers need no setting; with the option off, nothing changes. Type `VideoQuality`.
- Spotlight for everyone: hosts and co-hosts call `meeting.spotlightParticipant(id)`, `removeSpotlight(id)` and `clearSpotlight()`; everyone reads `meeting.spotlight` (the people here now), `meeting.spotlightIds` and `info.spotlight`, and gets the `spotlightChanged` event. One person at a time: a new spotlight replaces the current one. The server checks the role, keeps the spotlight through a 30-second reconnect, and drops it when the person leaves for good. Needs a DMeet server with this release; older servers reject the calls with `invalid-request`, and `spotlight` stays empty.
- `meeting.setVideoQuality('*', quality)`: one default for everyone you haven't asked about by id, sent in one request. Use `'low'` so cameras without a tile on screen arrive small. With a default set, a change in your network sends one request instead of one per person. Older servers reject `'*'` with `not-found`, and the SDK then keeps asking per person.

- `meeting.canShareScreen`: false when only hosts and co-hosts may share in this meeting and you aren't one. `startScreenShare()` then rejects with `forbidden` before the screen picker opens.

- Error codes `meeting-not-found` (the code isn't a meeting the DMeet API knows, or it was replaced) and `service-unavailable` (the server can't check the meeting right now; try again).

### Changed

- Error `message` texts no longer include browser, media server or server address details; that detail is in `cause` and in the server log. Apps that compared `message` strings should compare `code` or `errorId` instead.
- `Devices.requestPermissions()` rejects with a `DMeetError` (from `toMediaError`) instead of the browser's raw error.
- Requests still waiting when the app closes the connection reject at once with `connection-failed` and `errorId` 40005 (closed by the app), told apart from a dropped connection (40002).
- A screen share that fails because no screen was found or its settings aren't supported now gives `media-error` (it was `media-device-not-found`); `errorId` says which.

- Fixed: when the DMeet server refused a screen share (`forbidden`), the refused screen stayed on your sending connection, so every later renegotiation (an ICE restart after a network change, another try) was refused too. The SDK now rolls the offer back and removes the screen, leaving the connection as it was. A renegotiation that fails for any other reason is rolled back the same way.
- Fixed: sharing the screen again after stopping a share failed with `media-error` (31101). The SDK stopped the screen's transceiver, the browser put the next share in the freed m-line under a new mid, and the media server answered with the old mid, which the browser rejected. The SDK now keeps the transceiver, inactive, and sends the next share on it.

- **Breaking for open meetings:** the DMeet server no longer creates a meeting when someone joins an unknown code. Every meeting is made in the DMeet API; `join()` rejects with `meeting-not-found` for a made-up code, and with `meeting-ended` for one that ended or was cancelled. A person without a join ticket joins as a participant: the organizer needs a ticket to be host.
- Reconnecting stops at once, without retrying, when the rejoin is refused with `meeting-ended`, `meeting-not-found`, `ticket-invalid`, `denied` or `meeting-locked`; you get `ended` with reason `connection-lost` and that refusal as `error`. `service-unavailable` is retried like a dropped connection.
- Network changes no longer drop the call. When the socket drops, the SDK keeps its media connections, rejoins, and restarts ICE on them, so audio and video move to the new network in place. Others see `participant.reconnecting` instead of you leaving and joining again. If the media path alone breaks, the SDK restarts ICE without reconnecting. Needs a DMeet server with this release; with an older one the SDK creates new connections, as before.
- Voice before video: microphone and screen-share audio are sent at high priority (bandwidth share and network marking), video at low. When bandwidth runs short, the browser slows video first and speech keeps flowing. Nothing to change in your app; WebRTC implementations without these settings send as before.

- Publishing media now always rejects with a `DMeetError`: `invalid-state` when the connection isn't ready, `media-error` (with the original error as `cause`) when the browser fails.

## 0.1.0

- First version: meetings, roles, waiting room, chat, reactions, host controls, screen share, device switching, automatic reconnect and telemetry.
