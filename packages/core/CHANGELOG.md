# Changelog: @dmeet/core

This package follows [semantic versioning](https://semver.org): a change that can break an app that uses it gets a new major version. Each release lists what changed for people who integrate the SDK.

## Unreleased

### Added

- Error code `rate-limited`: the DMeet server refuses requests sent too fast (more than 20 a second on average, or more than 3 chat messages, reactions or hand changes a second). Slow down and try again.
- `join()` returns TURN servers with a credential for that participant only, valid 12 hours.
- Option `simulcast` on `new DMeet()` (default false): your camera is sent in three sizes (full, half, quarter), and the media server forwards one to each viewer. `meeting.setVideoQuality(participantId, 'low' | 'medium' | 'high')` picks the size you receive from someone who sends simulcast, `meeting.isSimulcast` says whether you send it, and the SDK lowers quality by itself while your network loses video packets. Viewers need no setting; with the option off, nothing changes. Type `VideoQuality`.
- Spotlight for everyone: hosts and co-hosts call `meeting.spotlightParticipant(id)`, `removeSpotlight(id)` and `clearSpotlight()`; everyone reads `meeting.spotlight` (the people here now), `meeting.spotlightIds` and `info.spotlight`, and gets the `spotlightChanged` event. One person at a time: a new spotlight replaces the current one. The server checks the role, keeps the spotlight through a 30-second reconnect, and drops it when the person leaves for good. Needs a DMeet server with this release; older servers reject the calls with `invalid-request`, and `spotlight` stays empty.
- `meeting.setVideoQuality('*', quality)`: one default for everyone you haven't asked about by id, sent in one request. Use `'low'` so cameras without a tile on screen arrive small. With a default set, a change in your network sends one request instead of one per person. Older servers reject `'*'` with `not-found`, and the SDK then keeps asking per person.

- `meeting.canShareScreen`: false when only hosts and co-hosts may share in this meeting and you aren't one. `startScreenShare()` then rejects with `forbidden` before the screen picker opens.

- Error codes `meeting-not-found` (the code isn't a meeting the DMeet API knows, or it was replaced) and `service-unavailable` (the server can't check the meeting right now; try again).

### Changed

- Fixed: when the DMeet server refused a screen share (`forbidden`), the refused screen stayed on your sending connection, so every later renegotiation (an ICE restart after a network change, another try) was refused too. The SDK now rolls the offer back and removes the screen, leaving the connection as it was. A renegotiation that fails for any other reason is rolled back the same way.

- **Breaking for open meetings:** the DMeet server no longer creates a meeting when someone joins an unknown code. Every meeting is made in the DMeet API; `join()` rejects with `meeting-not-found` for a made-up code, and with `meeting-ended` for one that ended or was cancelled. A person without a join ticket joins as a participant: the organizer needs a ticket to be host.
- Reconnecting stops at once, without retrying, when the rejoin is refused with `meeting-ended`, `meeting-not-found`, `ticket-invalid`, `denied` or `meeting-locked`; you get `ended` with reason `connection-lost` and that refusal as `error`. `service-unavailable` is retried like a dropped connection.
- Network changes no longer drop the call. When the socket drops, the SDK keeps its media connections, rejoins, and restarts ICE on them, so audio and video move to the new network in place. Others see `participant.reconnecting` instead of you leaving and joining again. If the media path alone breaks, the SDK restarts ICE without reconnecting. Needs a DMeet server with this release; with an older one the SDK creates new connections, as before.
- Voice before video: microphone and screen-share audio are sent at high priority (bandwidth share and network marking), video at low. When bandwidth runs short, the browser slows video first and speech keeps flowing. Nothing to change in your app; WebRTC implementations without these settings send as before.

- Publishing media now always rejects with a `DMeetError`: `invalid-state` when the connection isn't ready, `media-error` (with the original error as `cause`) when the browser fails.

## 0.1.0

- First version: meetings, roles, waiting room, chat, reactions, host controls, screen share, device switching, automatic reconnect and telemetry.
