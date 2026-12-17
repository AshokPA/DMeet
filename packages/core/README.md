# @dmeet/core

The DMeet client SDK. Use it to build your own video meeting UI in any framework: React, Vue, Angular, Svelte, plain JavaScript, or React Native.

The SDK handles signaling, WebRTC, media capture, reconnecting and meeting state. You draw the screens. It has no runtime dependencies, ships with TypeScript types, and targets ES2020, so it also runs on React Native's Hermes engine.

```
Your UI ──► @dmeet/core ──WebSocket (dmeet.v1)──► DMeet server ──► media server
                 ▲                                                        │
                 └──────────────── audio/video (WebRTC) ──────────────────┘
```

## Install

```bash
npm install @dmeet/core
```

| Build | File | Use it with |
|---|---|---|
| ES module | `dist/index.js` | Vite, webpack, Next.js, Metro (React Native) |
| CommonJS | `dist/index.cjs` | Older bundlers and Jest |
| Script tag | `dist/dmeet.global.js` | No bundler: `<script src="dmeet.global.js">` exposes `window.DMeetSDK` |
| Types | `dist/index.d.ts` | Picked up automatically |

## Quick start

```js
import { DMeet } from '@dmeet/core';

const dmeet = new DMeet({ serverUrl: 'wss://meet.example.com' });
// The code of a meeting made in the DMeet portal or API (the server never makes one from a made-up code).
const meeting = dmeet.meeting('abc-defg-hij');

meeting.on('participantJoined', (p) => addTile(p));
meeting.on('participantUpdated', (p) => updateTile(p));
meeting.on('participantLeft', ({ participant }) => removeTile(participant));
meeting.on('ended', ({ reason }) => showEndScreen(reason));

await meeting.join({ displayName: 'Priya', token: ticket }); // a join ticket from the API, see below
addTile(meeting.local); // your own preview

function updateTile(p) {
  const video = tileFor(p).querySelector('video');
  if (video.srcObject !== p.stream) video.srcObject = p.stream;
  tileFor(p).classList.toggle('muted', p.micMuted);
  tileFor(p).classList.toggle('speaking', p.speaking);
}
```

Each participant has a ready-made `stream`: camera video, plus audio for remote people. Attach it to a `<video autoplay playsinline>` element. Mute your own tile's element so you don't hear yourself. A screen share comes as a separate `screenStream`.

The SDK gives you a new `MediaStream` object whenever a participant's tracks change. That means comparing `video.srcObject !== p.stream` tells you when to re-attach, and React and Vue see the change.

## Concepts

| Object | What it is |
|---|---|
| `DMeet` | The client: one per app. Holds the server URL and options, and lists devices. |
| `Meeting` | One meeting. Join, leave, control your media, chat, and use host controls. |
| `Participant` | One person in the meeting, including you (`meeting.local`). Holds name, role, state and media. |

Every method that talks to the server returns a Promise. It rejects with a `DMeetError` that has an `errorId` and a `code` (see [Errors](#errors)).

## `DMeet`

```ts
new DMeet({
  serverUrl: 'wss://meet.example.com', // required
  iceServers: [{ urls: 'turn:turn.example.com', username: 'u', credential: 'p' }], // default: from the server
  logLevel: 'warn',          // 'debug' | 'info' | 'warn' | 'error' | 'silent'
  logger: myLogger,          // { debug, info, warn, error }; default console
  webrtc: { ... },           // React Native only, see below
  requestTimeoutMs: 15000,
  reconnect: true,           // rejoin automatically after a dropped connection
  telemetry: true,           // connection quality and client events for Meeting Insights; or { sampleIntervalMs, sendIntervalMs }; false to turn off
  simulcast: false,          // true: send your camera in three sizes, so each viewer gets the one that fits
  videoEffects: () => import('@dmeet/effects').then((m) => m.createVideoEffects()), // background blur and images, see below
});
```

**Simulcast.** With `simulcast: true` your camera goes out in three sizes (full, half and quarter resolution, about 1 Mbps in all), and the media server forwards one to each viewer. A viewer gets a small stream for a thumbnail or on a weak network, while others still get the full one. Viewers need no setting: their SDK asks for a size (`setVideoQuality()`, plus an automatic step down while their network loses packets), and the server ignores that for people who send one size. It costs the sender more upload, so it is off by default.

**Telemetry.** While joined, the SDK reads `getStats()` every 10 seconds (packet loss, round trip, jitter, bitrate, frame rate, which network path was picked) and sends a batch over the meeting socket every 30 seconds, along with device errors and failed connections. It never contains media, chat or device names. The DMeet server stores it for Meeting Insights, where hosts and admins see why a call went wrong. Pass `telemetry: false` to turn it off.

| Member | Description |
|---|---|
| `meeting(id)` | Returns a `Meeting`. The id can use letters, digits, `-` and `_`, up to 64 characters. The meeting must exist in the DMeet API: the DMeet server admits a code only with a join ticket or the policy the API published for it, and `join()` rejects with `meeting-not-found` otherwise. |
| `devices.list()` | `{ microphones, cameras, speakers }`. Device names are empty until the user grants permission. |
| `devices.requestPermissions({ audio, video })` | Asks for permission up front, for example on a device-check screen. Rejects with a `DMeetError` with its 30xxx id (about the camera when `video` is asked for). |
| `devices.onChange(fn)` | Called when a device is plugged in or removed. Returns an unsubscribe function. |
| `DMeet.isSupported()` | `false` if this environment has no WebRTC. |
| `checkVideoEffectsSupport()` | `{ supported, reason?, tier? }`: whether background effects can run here. Never rejects. `reason` is `no-engine` without a `videoEffects` option (or when it couldn't be loaded), otherwise the engine's (`no-webgl2`, `software-renderer`, `mobile-browser`, `blocked-by-csp`…). See [Background effects](#background-effects). |

## `Meeting`

### Joining and leaving

```ts
await meeting.join({
  displayName: 'Priya',
  audio: true,                       // or { deviceId }
  video: { facingMode: 'user' },     // or true / false / { deviceId, width, height, frameRate }
  micMuted: false,                   // join muted (the mic is still captured, so unmuting is instant)
  cameraOff: false,                  // join with the camera off (the camera isn't opened)
  videoEffect: { type: 'background-blur' }, // optional: the camera is processed before anything is sent
  token,                             // join ticket, for company meetings (see below)
});
await meeting.leave();
```

`join()` resolves once you are in the meeting. If the waiting room is on, the state goes to `waiting` first, and `join()` resolves when a host admits you. If a host denies you, `join()` rejects with code `denied`.

If you can't get a camera or microphone, the join still goes ahead without it, and the problem is reported through the `mediaError` event.

**Join tickets.** Every meeting is created in the DMeet portal or API, and can require sign-in, company membership or a passcode. A meeting open to anyone can be joined without a ticket; otherwise get a join ticket from the DMeet API and pass it as `token` (the organizer needs one to join as host):

```ts
// GET /api/v1/meetings/by-code/:code says whether the meeting exists and can be joined (404: no such meeting;
// status 'ended' or 'cancelled': it's over).
const res = await fetch(`/api/v1/meetings/by-code/${code}/join-ticket`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
  body: JSON.stringify({ displayName, passcode }),
});
const { ticket, displayName: name, settings } = await res.json();
await meeting.join({ displayName: name, token: ticket, micMuted: settings.muteOnEntry, cameraOff: settings.videoOffOnEntry });
```

The ticket sets your name, role (the organizer joins as host, co-hosts as co-host) and whether you skip the waiting room. Joining a meeting that needs one without it fails with `ticket-required`.

### State

| Property | Description |
|---|---|
| `state` | `idle` → `connecting` → (`waiting`) → `joined` ⇄ `reconnecting` → `ended` |
| `info` | `{ id, title, locked, waitingRoomEnabled, startedAt, features, spotlight }` once joined. `features` (`{ chat, reactions, screenShare, selfUnmute }`) says what participants may do right now: it starts from the meeting's options, and hosts and co-hosts can change it during the call. `spotlight` is the ids spotlighted for everyone; it is absent on servers without spotlight. |
| `waitingReason` | While `waiting`: `'lobby'` (a host must admit you) or `'host-not-here'` (the meeting starts when a host joins) |
| `local` | Your `Participant` |
| `participants` | Everyone else, in join order |
| `allParticipants` | You first, then everyone else |
| `getParticipant(id)` | One participant, or `null` |
| `activeSpeaker` | The last person who started speaking. It stays on them while everyone is silent, and is `null` when they leave. It can be you: skip `local` if you build a speaker view. |
| `spotlight` | The people a host or co-host spotlighted for everyone who are in the meeting now (you or others), oldest first. One at a time today. |
| `spotlightIds` | The raw ids, which can include someone who is reconnecting: show them again when they're back |
| `messages` | Chat history, including messages sent before you joined |
| `waitingRoom` | People waiting to be admitted (hosts and co-hosts only) |
| `isJoined`, `canModerate`, `isMicEnabled`, `isCameraEnabled`, `isScreenSharing` | Shortcuts |
| `canShareScreen` | False when the meeting lets only hosts and co-hosts share (`info.features.screenShare === "hosts"`) and you aren't one. Use it to turn off your Present button. |
| `features` | `info.features` with defaults filled in (everything allowed, `selfUnmute: true`) for older servers |
| `canUnmute` | False while a host has turned off self-unmute and you are a participant they haven't asked to speak. Show why your mic can't come on. |
| `canChat` / `canReact` | False when a host turned chat or reactions off and you aren't a host or co-host. You can still read chat. `canChat` is also false while a host turned off chat for you alone (`local.chatBlocked`). |
| `supports(capability)` / `capabilities` | Whether the connected server understands a newer host action: `'request-video'` (`requestVideo`) or `'chat-block'` (`setParticipantChatBlocked`). Checked again on every (re)join, as a reconnect can reach a different server version. Hide the action when it's false. |
| `blockedParticipants` | Hosts and co-hosts: people removed and blocked from rejoining this session (`{ id, displayName, blockedAt, byId }`). Empty for others. |
| `isSimulcast` | You send your camera in three sizes (the `simulcast` option of `new DMeet()`) |

### Your media

| Method | Description |
|---|---|
| `setMicEnabled(on)` | Mute or unmute. While `canUnmute` is false, unmuting asks the server first and rejects with `forbidden` (21103) without sending any audio. |
| `setCameraEnabled(on)` | Turning the camera off releases it, so the camera light goes off. |
| `startScreenShare({ audio })` / `stopScreenShare()` | Shares alongside your camera. Stopping from the browser's own "Stop sharing" bar also works. Rejects with `forbidden`, before the screen picker opens, when `canShareScreen` is false; the DMeet server checks again. |
| `switchMicrophone(deviceId)` / `switchCamera(deviceId)` | Changes device mid-call without renegotiating. |
| `flipCamera()` | Switches between front and back camera (mobile). |
| `setVideoEffect(effect)` | Blurs or replaces your camera's background: `{ type: 'background-blur', strength? }` (0 to 1, default 1), `{ type: 'background-image', source }` (a URL or the image bytes) or `{ type: 'none' }`. Works before `join()` too (applied at join) and while the camera is off (applied when it comes on). Needs the `videoEffects` option: otherwise anything but `none` rejects with 91009. If the effect can't start, your camera turns off rather than sending the unprocessed video, and it rejects (304xx). See [Background effects](#background-effects). |
| `videoEffect` | The effect in use (`{ type: 'none' }` when there is none) |
| `setVideoQuality(participantId, quality)` | `'low'`, `'medium'` or `'high'`: the size of someone's camera you want to receive, for example `'low'` for a thumbnail. Has an effect for people who send simulcast; for others it is kept and does nothing. The SDK also steps quality down by itself when your network loses packets, and back up when it recovers; you get the lower of the two. Rejects with `not-found` for someone not in the meeting. `participantId` `'*'` sets the default for everyone you haven't asked about, in one request: `setVideoQuality('*', 'low')` makes cameras you show no tile for arrive small, while each tile asks for its own size. Kept across reconnects; servers before this release reject `'*'` with `not-found`. |

### Interaction

| Method | Description |
|---|---|
| `sendMessage(text, { toId })` | Sends chat to everyone, or privately to one person with `toId`. Rejects with `forbidden` while `canChat` is false: 21104 when a host turned off chat for you, otherwise 21101. |
| `raiseHand()` / `lowerHand()` | Raises or lowers your hand. |
| `sendReaction(emoji)` | A short-lived reaction, for example `'👍'`. Rejects with `forbidden` (21102) while `canReact` is false. |

### Host and co-host controls

These need `meeting.canModerate` to be true. Otherwise they reject with `forbidden`.

| Method | Description |
|---|---|
| `muteParticipant(id)` / `muteAll({ allowSelfUnmute })` | Mutes one person, or everyone except you. People can unmute themselves afterwards, unless you pass `allowSelfUnmute: false` (hard mute): then participants stay muted until a host turns `selfUnmute` back on or asks them to unmute. Left out, self-unmute stays as it is. Hosts and co-hosts can always unmute. The server enforces it, also at the media server. |
| `requestUnmute(id)` | Asks someone to unmute. They get an `unmuteRequested` event. While self-unmute is off, this also lets that one person unmute (`participant.unmuteAllowed`), until a host mutes them again. Hosts never unmute anyone directly. A person gets at most one prompt every 10 seconds, whoever asks (the permission is still given). |
| `setFeatures({ chat, reactions, screenShare, selfUnmute })` | Changes what participants may do, for this call only. Fields you leave out keep their values. `screenShare: 'hosts'` also stops participants' running shares. Hosts and co-hosts are never limited. Everyone gets `meetingUpdated` and `featuresChanged`, late joiners included. |
| `stopParticipantScreenShare(id)` | Stops someone's screen share; they get `screenShareStoppedByHost`. Nothing happens if they aren't sharing. They can share again unless sharing is hosts-only. Co-hosts can't stop the host's share (`forbidden`, 21302). |
| `lowerAllHands()` | Lowers every raised hand at once. |
| `stopParticipantVideo(id)` | Turns off someone's camera; they get `videoStoppedByHost` and can turn it back on. Co-hosts can't turn off the host's camera (`forbidden`, 21303). |
| `requestVideo(id)` | Asks someone to turn their camera on; they get `videoRequested` and choose. Nobody can turn on someone else's camera. Resolves even when no prompt was shown: their camera is already on, they are reconnecting, or anyone asked them in the last 10 seconds. Needs `supports('request-video')`. |
| `setParticipantChatBlocked(id, blocked)` | Turns chat off (`true`) or back on for one participant, public and private messages alike. They can still read, and get `chatBlockChanged`. A signed-in person stays blocked if they leave and rejoin this session, on every device; a guest only while their seat is held after a drop. Hosts and co-hosts can always chat (`forbidden`, 21105), and making someone co-host or host lifts their block for good. Needs `supports('chat-block')`. |
| `lowerParticipantHand(id)` | Lowers someone's raised hand. |
| `removeParticipant(id, { block })` | Removes someone from the meeting. They get `ended` with reason `removed`. By default (`block: true`) a signed-in person also can't rejoin this live session, on any device: their `ended` carries `error` 20007, and a rejoin is refused with `denied` (20007). Resolves with `{ blocked }`: `false` for a guest (no account to block: lock the meeting to keep them out) and for the meeting's organizer, who is never blocked. |
| `unblockParticipant(id)` | Lets someone you blocked join again (an id from `blockedParticipants`). |
| `lock()` / `unlock()` | While locked, no new people can join. |
| `setWaitingRoomEnabled(on)` | New people wait until a host admits them. |
| `admit(id)` / `deny(id)` / `admitAll()` | Manages the waiting room. |
| `spotlightParticipant(id)` | Spotlights someone for everyone (yourself included): apps show them on the main tile. One at a time: a new spotlight replaces the current one. Rejects with `not-found` for someone not in the meeting (or still in the waiting room), and with `invalid-request` on a server without spotlight. |
| `removeSpotlight(id)` / `clearSpotlight()` | Removes one spotlight, or all. Nothing happens if there is none. |

Feature switches, hard mute, blocks and chat blocks last for this live session: a new session of the same meeting starts from its saved options, with nobody blocked.

A spotlight is meeting state on the server: late joiners and people who reconnect get it, and it stays while the spotlighted person reconnects (30 seconds). It goes when they leave for good, or when a host removes it. Pinning someone on your own screen, and choosing gallery or speaker view, are up to your app.

**Host only:**

| Method | Description |
|---|---|
| `setRole(id, 'host' \| 'cohost' \| 'participant')` | Making someone host turns you into a co-host. |
| `endForAll()` | Ends the meeting for everyone. |

The first person to join becomes the host. If the host leaves, someone else is promoted automatically.

### Events

`meeting.on(event, fn)` returns an unsubscribe function. `once` and `off` also exist.

| Event | Payload | When |
|---|---|---|
| `stateChanged` | `{ state, previous }` | Every state change |
| `ended` | `{ reason, error? }` | The final event. `reason` is one of `left`, `ended-by-host`, `removed`, `denied`, `connection-lost`, `join-failed`. |
| `participantJoined` | `Participant` | Someone joined |
| `participantLeft` | `{ participant, reason }` | Someone left. `reason` is `left`, `removed` or `disconnected`. |
| `participantUpdated` | `Participant` | Any change to anyone, including you: mic, camera, screen, hand, role, speaking, tracks |
| `activeSpeakerChanged` | `Participant \| null` | A new person is speaking |
| `meetingUpdated` | `MeetingInfo` | The meeting was locked or unlocked, the waiting room was turned on or off, the spotlight or the features changed. Role changes arrive as `participantUpdated`. |
| `spotlightChanged` | `{ participantIds, participants }` | Who is spotlighted changed: a host set or removed it, or the person left for good. Also fires after a reconnect if it changed meanwhile. `participants` are the ones here now. |
| `featuresChanged` | `{ features, previous }` | A host changed what participants may do (chat, reactions, screen share, self-unmute). Also fires after a reconnect if it changed meanwhile. |
| `chatMessage` | `ChatMessage` | `{ id, fromId, fromName, toId, text, sentAt }`. `toId` is `null` for everyone. |
| `reaction` | `{ participant, emoji }` | Someone reacted |
| `mutedByHost` | `{ by }` | A host muted you. Your mic is already off when this fires. |
| `videoStoppedByHost` | `{ by }` | A host turned off your camera |
| `screenShareStoppedByHost` | `{ by, reason }` | A host stopped your share (`reason: 'host'`), or sharing became hosts-only (`'hosts-only'`). Your share has already stopped. |
| `unmuteRequested` | `{ by }` | A host asked you to unmute. Ask the user first, then call `setMicEnabled(true)`. |
| `videoRequested` | `{ by }` | A host asked you to turn your camera on. The SDK doesn't touch the camera: ask the user, and call `setCameraEnabled(true)` only if they agree. Never turn it on automatically. |
| `chatBlockChanged` | `{ blocked, by }` | A host turned your chat off (`blocked: true`; you can still read) or back on. `canChat` is already updated. Also fires after a reconnect if it changed meanwhile, with `by` null. |
| `waitingRoomUpdated` | `WaitingParticipant[]` | Hosts and co-hosts: someone is waiting, or the list changed |
| `blockedParticipantsUpdated` | `BlockedParticipant[]` | Hosts and co-hosts: the list of people removed and blocked changed |
| `mediaError` | `DMeetError` | A device failed (`errorId` 30xxx says which device and why). The meeting goes on without it. |
| `videoEffectChanged` | `{ effect, previous }` | Your background effect changed, including when a failure reset it to `none` |
| `videoEffectError` | `DMeetError` | Your background effect failed (304xx) while starting or running. Your camera is already off: nothing unprocessed was sent. Tell the person; they can turn the camera on without the effect, or choose it again. |

## `Participant`

| Property | Description |
|---|---|
| `id`, `displayName`, `isLocal`, `joinedAt` | Identity |
| `role`, `isHost`, `canModerate` | `role` is `host`, `cohost` or `participant` |
| `micMuted`, `cameraOff`, `screenSharing`, `handRaised`, `speaking` | Live state |
| `unmuteAllowed` | While self-unmute is off: a host asked them to unmute, so they may |
| `chatBlocked` | A host or co-host turned off their chat: they can still read, but not send. Never true for hosts and co-hosts. Every app receives it; DMeet's own apps show it only to hosts, co-hosts and the person. |
| `reconnecting` | Their connection dropped (for example a network change); they're expected back in place within a few seconds, so show it on their tile rather than removing it |
| `stream` | Camera video, plus audio for remote people. `null` when there's nothing to show. |
| `screenStream` | Screen video, plus screen audio if shared. Otherwise `null`. |
| `audioTrack`, `videoTrack`, `screenTrack`, `screenAudioTrack` | The raw tracks, if you'd rather build your own streams |

`participant.on('updated', fn)` lets a single tile component listen only to its own participant.

## Errors

Every failure is a `DMeetError` with:

| Field | What |
|---|---|
| `errorId` | A five-digit **error id** for one exact cause, for example `20005` (the meeting is locked) or `30005` (another app holds the camera). The first two digits are the category. Ids never change meaning and are never reused. |
| `code` | The older string code for the same cause (several ids share one code). Unchanged from 0.1, so existing `if (e.code === …)` checks keep working. |
| `message` | Fixed English text for developers, the same every time for an id. It never contains browser or server internals. Show your own text to people, chosen by `errorId`. |
| `ref` | Server errors only: a reference such as `7KQ2M9XD4P`. The DMeet server writes the same string in its log line, so support can find exactly what happened. |
| `params` | The values in the message, when it has any (`{ state: 'idle' }`). |
| `cause` | The original error, when there is one (for example the browser's `NotReadableError`). |

Show the id (and the ref, when there is one) small and copyable under your error message, for example "Error 20005 · Ref 7KQ2M9XD4P", so people can quote it to support. `errorId` is undefined only for errors from a DMeet server older than 0.2.0; fall back to `code` then.

Name the ids with the `@dmeet/core/errors` subpath; each constant has the exact cause on hover in your editor:

```js
import { MEETING_LOCKED, CAMERA_IN_USE } from '@dmeet/core/errors';

try {
  await meeting.join({ displayName });
} catch (e) {
  if (e.errorId === MEETING_LOCKED.id) alert('This meeting is locked. Ask the host to unlock it.');
  else alert(`${e.message} (Error ${e.errorId ?? e.code})`);
}
meeting.on('mediaError', (e) => {
  if (e.errorId === CAMERA_IN_USE.id) showHint('Close the other app that uses your camera.');
});
```

The main `@dmeet/core` entry (and the `<script>` build) doesn't include the full list, so it stays small. Device errors from your own previews can be classified the same way with `toMediaError(err, 'camera' | 'microphone' | 'screen')`, which returns a `DMeetError` with its 30xxx id.

The ids the SDK and the DMeet server produce (the DMeet API's own ids, 10xxx to 14xxx, are in `docs/errors.md` of the DMeet repository):

<!-- error-ids:start (written by packages/core/scripts/error-docs.ts; do not edit by hand) -->

| Id | Name | Code | Cause |
|---|---|---|---|
| 20001 | `MEETING_CODE_UNKNOWN` | `meeting-not-found` | No meeting has this code: it was never made in DMeet, or its link was replaced. |
| 20002 | `MEETING_ENDED` | `meeting-ended` | The host ended the meeting, or its link ended with it. |
| 20003 | `MEETING_CANCELLED` | `meeting-ended` (API: `meeting-cancelled`) | The meeting was cancelled (`meeting-ended` on the WebSocket, `meeting-cancelled` in the API). |
| 20004 | `MEETING_ENDED_WHILE_JOINING` | `meeting-ended` | The meeting ended (or your connection closed) while you were being put into the media room. |
| 20005 | `MEETING_LOCKED` | `meeting-locked` | A host locked the meeting: nobody new can join. |
| 20006 | `MEETING_FULL` | `meeting-full` | The meeting has as many people (in it and waiting) as its settings allow. |
| 20007 | `REMOVED_FROM_MEETING` | `denied` | A host removed this signed-in user and blocked them from rejoining this live session of the meeting. |
| 20101 | `JOIN_TICKET_REQUIRED` | `ticket-required` | The meeting needs a join ticket (sign-in, company only or passcode), and the join had none. |
| 20102 | `JOIN_TICKET_INVALID` | `ticket-invalid` | The join ticket's signature is wrong or it has expired. Merged on purpose: telling them apart helps only someone forging tickets. The server log keeps which one it was. |
| 20103 | `JOIN_TICKET_OTHER_MEETING` | `ticket-invalid` | The join ticket was issued for another meeting code. |
| 20104 | `SIGN_IN_TO_JOIN` | `sign-in-required` | The meeting is for signed-in people, and the request has no account. |
| 20105 | `COMPANY_MEMBERS_ONLY` | `company-only` | The meeting is for its company's members, and you aren't one. |
| 20106 | `PASSCODE_REQUIRED` | `passcode-required` | The meeting has a passcode, and none was given. |
| 20107 | `PASSCODE_WRONG` | `passcode-wrong` | The passcode given doesn't match the meeting's. |
| 20108 | `NAME_REQUIRED` | `invalid-request` | A join ticket was asked for without a display name (and there is no account name to use). |
| 20201 | `NOT_ADMITTED` | `denied` | A host turned down your request to join from the waiting room. |
| 20202 | `REJOIN_SENT_TO_WAITING_ROOM` | `denied` | On reconnect, the meeting put you in its waiting room instead of back in (for example it was locked). |
| 20203 | `JOIN_CANCELLED` | `connection-failed` | You left (or the connection closed) while waiting to be let in. |
| 21001 | `NOT_IN_MEETING` | `not-joined` | A request arrived before joining, or after leaving or being removed. |
| 21002 | `HOSTS_AND_COHOSTS_ONLY` | `forbidden` | A host or co-host action from a participant. |
| 21003 | `HOST_ONLY_END` | `forbidden` | Ending the meeting for everyone, by someone who isn't the host. |
| 21004 | `HOST_ONLY_ROLES` | `forbidden` | Changing someone's role, by someone who isn't the host. |
| 21101 | `CHAT_OFF` | `forbidden` | Chat is turned off in this meeting's settings, and someone sent a chat message. |
| 21102 | `REACTIONS_OFF` | `forbidden` | Reactions are turned off in this meeting's settings, and someone sent one. |
| 21103 | `UNMUTE_NOT_ALLOWED` | `forbidden` | A host turned off self-unmute, and a participant who wasn't asked to speak tried to unmute. |
| 21104 | `CHAT_BLOCKED` | `forbidden` | A host or co-host turned off chat for this one participant, and they sent a message (public or private). |
| 21105 | `CANNOT_BLOCK_MODERATOR_CHAT` | `forbidden` | A host or co-host tried to turn off chat for a host or co-host (or themselves): they can always chat. |
| 21201 | `PARTICIPANT_NOT_FOUND` | `not-found` | The person an action names isn't in the meeting (they left). |
| 21202 | `WAITING_PERSON_GONE` | `not-found` | Admitting or denying someone who is no longer waiting: already let in or turned away (maybe by another host), or they left. |
| 21203 | `CANNOT_REMOVE_SELF` | `invalid-request` | A host or co-host tries to remove themselves (that's leaving). |
| 21204 | `COHOST_CANNOT_REMOVE_HOST` | `forbidden` | A co-host tries to remove the host. |
| 21205 | `CANNOT_CHANGE_OWN_ROLE` | `invalid-request` | The host tries to change their own role (hand over host to someone else instead). |
| 21301 | `SCREEN_SHARE_HOSTS_ONLY` | `forbidden` | Screen sharing is for hosts and co-hosts in this meeting, and a participant tried to share. |
| 21302 | `COHOST_CANNOT_STOP_HOST_SHARE` | `forbidden` | A co-host tried to stop the host's screen share. |
| 21303 | `COHOST_CANNOT_STOP_HOST_VIDEO` | `forbidden` | A co-host tried to turn off the host's camera. |
| 30001 | `CAMERA_BLOCKED_BY_BROWSER` | `media-permission-denied` | `NotAllowedError`: the site's camera permission is set to Block in the browser. |
| 30002 | `CAMERA_BLOCKED_BY_SYSTEM` | `media-permission-denied` | `NotAllowedError` "by system": the operating system's privacy settings block the camera for the browser. |
| 30003 | `CAMERA_PROMPT_DISMISSED` | `media-permission-denied` | `NotAllowedError` "dismissed": the permission prompt was closed without a choice. Asking again can work. |
| 30004 | `CAMERA_NOT_ALLOWED_HERE` | `media-permission-denied` | `SecurityError`: the page isn't secure (https), or an iframe lacks `allow="camera"`. |
| 30005 | `CAMERA_IN_USE` | `media-error` | `NotReadableError` / `TrackStartError`: another app holds the camera (common on Windows), or a driver fault. |
| 30006 | `CAMERA_NOT_FOUND` | `media-device-not-found` | `NotFoundError` / `DevicesNotFoundError`: there is no camera at all. |
| 30007 | `CAMERA_SELECTED_MISSING` | `media-device-not-found` | `OverconstrainedError` on `deviceId`: the chosen camera was unplugged. |
| 30008 | `CAMERA_SETTINGS_UNSUPPORTED` | `media-device-not-found` | `OverconstrainedError` on another constraint: the camera can't do the requested size or frame rate. |
| 30009 | `CAMERA_START_ABORTED` | `media-error` | `AbortError`: the browser stopped starting the camera. |
| 30010 | `CAMERA_FAILED` | `media-error` | Any other camera failure. The browser's own error is the `cause`. |
| 30101 | `MICROPHONE_BLOCKED_BY_BROWSER` | `media-permission-denied` | `NotAllowedError`: the site's microphone permission is set to Block in the browser. |
| 30102 | `MICROPHONE_BLOCKED_BY_SYSTEM` | `media-permission-denied` | `NotAllowedError` "by system": the operating system's privacy settings block the microphone for the browser. |
| 30103 | `MICROPHONE_PROMPT_DISMISSED` | `media-permission-denied` | `NotAllowedError` "dismissed": the permission prompt was closed without a choice. Asking again can work. |
| 30104 | `MICROPHONE_NOT_ALLOWED_HERE` | `media-permission-denied` | `SecurityError`: the page isn't secure (https), or an iframe lacks `allow="microphone"`. |
| 30105 | `MICROPHONE_IN_USE` | `media-error` | `NotReadableError` / `TrackStartError`: another app holds the microphone, or a driver fault. |
| 30106 | `MICROPHONE_NOT_FOUND` | `media-device-not-found` | `NotFoundError` / `DevicesNotFoundError`: there is no microphone at all. |
| 30107 | `MICROPHONE_SELECTED_MISSING` | `media-device-not-found` | `OverconstrainedError` on `deviceId`: the chosen microphone was unplugged. |
| 30108 | `MICROPHONE_SETTINGS_UNSUPPORTED` | `media-device-not-found` | `OverconstrainedError` on another constraint: the microphone can't do the requested settings. |
| 30109 | `MICROPHONE_START_ABORTED` | `media-error` | `AbortError`: the browser stopped starting the microphone. |
| 30110 | `MICROPHONE_FAILED` | `media-error` | Any other microphone failure. The browser's own error is the `cause`. |
| 30201 | `SCREEN_SHARE_CANCELLED` | `media-permission-denied` | `NotAllowedError` from `getDisplayMedia` without "system": the person closed the screen picker. |
| 30202 | `SCREEN_SHARE_BLOCKED_BY_SYSTEM` | `media-permission-denied` | "Permission denied by system": the operating system blocks screen recording for the browser (macOS Screen Recording). |
| 30203 | `SCREEN_SHARE_NOT_ALLOWED_HERE` | `media-permission-denied` | `SecurityError`: the page isn't secure, or an iframe lacks `allow="display-capture"`. |
| 30204 | `SCREEN_SHARE_NOT_SUPPORTED` | `media-error` | There is no `getDisplayMedia` here (most mobile browsers, or React Native without screen capture). |
| 30205 | `SCREEN_SHARE_UNREADABLE` | `media-error` | `NotReadableError`: the screen could not be read (a protected window, or an OS fault). |
| 30206 | `SCREEN_SHARE_FAILED` | `media-error` | Any other screen sharing failure. The browser's own error is the `cause`. |
| 30301 | `DEVICE_SWITCH_FAILED` | `media-error` | Swapping the camera or microphone track on the sending connection failed (`replaceTrack`). |
| 30401 | `VIDEO_EFFECT_NOT_SUPPORTED` | `media-error` | This browser or device can't run background effects. `reason` says why: no-webgl2, software-renderer, mobile-browser, no-worker or no-wasm. |
| 30402 | `VIDEO_EFFECT_BLOCKED_BY_CSP` | `media-error` | The page's Content-Security-Policy blocks the effects engine: `'wasm-unsafe-eval'` or `worker-src` is missing. |
| 30403 | `VIDEO_EFFECT_LOAD_FAILED` | `media-error` | The effects engine's model, WebAssembly or worker couldn't be downloaded (offline, or a wrong asset URL). |
| 30404 | `VIDEO_EFFECT_IMAGE_INVALID` | `media-error` | The background image couldn't be read: a type other than JPEG, PNG or WebP, a corrupt file, or a URL that failed. |
| 30405 | `VIDEO_EFFECT_IMAGE_TOO_LARGE` | `media-error` | The background image is over the size limit (`maxMb`). |
| 30406 | `VIDEO_EFFECT_START_FAILED` | `media-error` | Any other failure while starting a background effect. The camera was turned off so the raw background isn't sent. |
| 30407 | `VIDEO_EFFECT_STOPPED` | `media-error` | A running background effect failed (GPU context lost, frames stalled). The camera was turned off so the raw background isn't sent. |
| 31001 | `MEDIA_SERVER_UNREACHABLE` | `media-server-error` | The DMeet server couldn't open a session on the media server. |
| 31002 | `MEDIA_ROOM_CREATE_FAILED` | `media-server-error` | The media server refused to create the meeting's media room. |
| 31003 | `MEDIA_ROOM_JOIN_FAILED` | `media-server-error` | The media server refused to put you into the meeting's media room. |
| 31004 | `PUBLISH_FAILED` | `media-server-error` | The media server refused your media offer (`publish`). |
| 31005 | `PUBLISH_NO_ANSWER` | `media-server-error` | The media server accepted your offer but sent no answer. |
| 31006 | `NO_SUBSCRIBER_OFFER` | `invalid-request` | `subscriber-answer` without a subscriber offer to answer. |
| 31007 | `MEDIA_NOT_CONNECTED` | `not-joined` | A media request while you have no media connection on the server (it was lost, or is being rebuilt). |
| 31101 | `START_SENDING_FAILED` | `media-error` | The browser couldn't make or apply the offer/answer for sending media. |
| 40001 | `SERVER_UNREACHABLE` | `connection-failed` | The WebSocket to the DMeet server never opened. |
| 40002 | `CONNECTION_CLOSED` | `connection-failed` | The WebSocket closed while requests were waiting for an answer. |
| 40003 | `NOT_CONNECTED` | `connection-failed` | A request was made while the WebSocket was down. |
| 40004 | `SERVER_TIMEOUT` | `timeout` | The DMeet server didn't answer within the request timeout (`requestTimeoutMs`). |
| 40005 | `CLOSED_BY_APP` | `connection-failed` | The app closed the connection (leave, or a new connection) while requests were waiting. |
| 40006 | `CONNECTION_LOST` | `connection-failed` | The connection dropped while reconnecting was off, or before there was a seat to come back to. |
| 40007 | `RECONNECT_FAILED` | `connection-failed` | About 25 seconds of reconnect attempts all failed. |
| 40101 | `API_UNREACHABLE` | `network-error` | `fetch` to the DMeet API threw: offline, DNS, CORS or the API is down. |
| 40102 | `CREATE_STILL_RUNNING` | `conflict` | An `Idempotency-Key` retry arrived while the first request was still running. |
| 41001 | `TOO_MANY_MEETING_REQUESTS` | `rate-limited` | The connection sent more requests than its limit allows. Flooding on gets the connection closed (1008). |
| 41002 | `TOO_MANY_API_REQUESTS` | `rate-limited` | The DMeet API's request limit for this client or route was reached. |
| 41003 | `TOO_MANY_PASSWORD_TRIES` | `rate-limited` | Too many wrong passwords for this email (10 in 15 minutes from one address, or 100 in 24 hours from anywhere). The same for an email that has no account, so it doesn't reveal which ones do. |
| 50001 | `MEETING_SERVER_INTERNAL` | `internal-error` | An unexpected failure on the DMeet server. The log line with the same ref has the details. |
| 50002 | `API_INTERNAL` | `internal-error` | An unexpected failure in the DMeet API. The log line with the same ref has the details. |
| 50003 | `MEETING_STORE_UNAVAILABLE` | `service-unavailable` | The DMeet server can't reach its meeting store (Valkey) and has no cached policy for this code. |
| 50004 | `JOIN_TICKETS_NOT_CONFIGURED` | `ticket-invalid` | The DMeet server has no secret to check join tickets with (a configuration fault). |
| 50005 | `MEETING_CODE_NOT_CREATED` | `internal-error` | The API couldn't find a free meeting code after several tries. |
| 50006 | `SDK_UNEXPECTED` | `internal-error` | Something that isn't a DMeetError was thrown inside `join()` (a bug in the SDK or the platform). |
| 50007 | `EMAIL_UNAVAILABLE` | `service-unavailable` | Asking for a password reset while the server can't send email (not set up, refused by the mailbox, or over its limit). The same for every email. |
| 90001 | `API_INVALID_INPUT` | `invalid-request` | The request body or query doesn't match the API's schema. `field` is where, `issue` the schema's text. |
| 90002 | `API_BODY_NOT_JSON` | `invalid-request` | The request body isn't JSON, or is empty while the content type says JSON. |
| 90003 | `API_BODY_TOO_LARGE` | `invalid-request` | The request body is larger than the API accepts. |
| 90004 | `API_UNSUPPORTED_CONTENT_TYPE` | `invalid-request` | The request's content type isn't one the API reads. |
| 90005 | `API_BAD_REQUEST` | `invalid-request` | Any other request the web framework refused before it reached a route. The raw reason is logged. |
| 90006 | `API_UNKNOWN_ENDPOINT` | `not-found` | No API endpoint matches this method and path. |
| 90007 | `PAGE_LINK_INVALID` | `invalid-request` | A list cursor (page link) that can't be decoded. |
| 90101 | `WS_UNKNOWN_METHOD` | `invalid-request` | A WebSocket request names a method the protocol doesn't have. The name is in the server log. |
| 90102 | `WS_INVALID_PARAMS` | `invalid-request` | A WebSocket request's params don't match the method's schema. `field` is where. |
| 90103 | `WS_ALREADY_JOINED` | `already-joined` | `join` on a connection that already joined (or waits to join) a meeting. |
| 91001 | `WEBRTC_NOT_SUPPORTED` | `webrtc-not-supported` | No WebRTC here: a page not served over https or localhost, or React Native without `webrtc` passed in. |
| 91002 | `JOIN_ALREADY_CALLED` | `invalid-state` | `join()` was called on a Meeting that already joined or ended. Make a new one with `dmeet.meeting()`. |
| 91003 | `DISPLAY_NAME_REQUIRED` | `invalid-request` | `join()` without a display name. |
| 91004 | `UNKNOWN_VIDEO_QUALITY` | `invalid-request` | `setVideoQuality()` with a quality other than low, medium or high. |
| 91005 | `NOT_CONNECTED_YET` | `invalid-state` | A request before the meeting connected, or after it ended. |
| 91006 | `NOT_IN_MEETING_STATE` | `invalid-state` | A method that needs you in the meeting was called in another state (connecting, waiting, ended…). |
| 91007 | `NOT_SENDING_SOURCE` | `invalid-state` | A track swap for a source that has no sending slot yet. |
| 91008 | `SERVER_URL_INVALID` | `connection-failed` | `serverUrl` isn't a URL the platform's WebSocket accepts. The URL is in the `cause`. |
| 91009 | `VIDEO_EFFECTS_NOT_CONFIGURED` | `invalid-state` | `setVideoEffect()` or `JoinOptions.videoEffect` with an effect, but no `videoEffects` engine was passed to `new DMeet()`. |
| 91010 | `VIDEO_EFFECT_INVALID` | `invalid-request` | A background effect with an unknown `type`, a `strength` outside 0 to 1, or no `source`. `field` is where. |

<!-- error-ids:end -->

Older code checks, still valid:

| Code | Meaning |
|---|---|
| `connection-failed`, `timeout` | Can't reach the server, or it didn't answer |
| `webrtc-not-supported` | No WebRTC here. On React Native, pass the `webrtc` option. |
| `media-permission-denied`, `media-device-not-found`, `media-error` | Camera, microphone or screen problems |
| `invalid-state` | Called at the wrong time, for example `setMicEnabled` before `join` |
| `forbidden` | Your role can't do that |
| `rate-limited` | Too many requests too fast: on average more than 20 a second, or more than 3 chat messages, reactions or hand changes a second. Wait a moment and try again. A client that keeps flooding is disconnected. |
| `meeting-locked`, `denied`, `meeting-ended`, `meeting-full` | Join refused. `meeting-ended` is also the answer for a meeting that ended or was cancelled in the API. |
| `meeting-not-found` | No such meeting: the code was never made in the DMeet API, or it was replaced by a new one. Show a "check the link" page, not a retry. |
| `service-unavailable` | The DMeet server can't check the meeting right now (its policy store is down). Try again in a moment. |
| `ticket-required`, `ticket-invalid` | The meeting needs a join ticket, or the one given is wrong or expired |
| `not-found`, `invalid-request`, `not-joined`, `already-joined` | Bad request |
| `media-server-error`, `internal-error` | A server-side problem |

## Background effects

Blur your background or replace it with a picture. The video is processed on the device, before it's sent: other people (and the DMeet server) only ever get the processed video, and receivers need nothing new.

The engine is a separate package, `@dmeet/effects`, so the SDK stays small and dependency-free. Pass it to `new DMeet()`, ideally as a loader so it downloads only when someone first uses an effect:

```ts
const dmeet = new DMeet({
  serverUrl,
  videoEffects: () => import('@dmeet/effects').then((m) => m.createVideoEffects()),
});

const support = await dmeet.checkVideoEffectsSupport(); // { supported: true, tier: 'full' }
if (support.supported) await meeting.setVideoEffect({ type: 'background-blur', strength: 0.5 });
await meeting.setVideoEffect({ type: 'background-image', source: '/backgrounds/office.webp' });
await meeting.setVideoEffect({ type: 'none' });
```

- **Fail closed.** If an effect can't start, or fails while it runs (for example the GPU is reset), the camera turns off instead of sending the unprocessed video. `setVideoEffect` (or the `videoEffectError` event) gives the reason: 30401 not supported here, 30402 blocked by the page's Content-Security-Policy, 30403 the engine couldn't be downloaded, 30404/30405 the picture can't be read or is over 15 MB, 30406 the effect couldn't start, 30407 it stopped while running. The effect is reset to `none`; the person can turn the camera back on.
- **Camera changes keep the effect.** Switching or flipping the camera, turning it off and on, and reconnecting all keep it, without sending a single unprocessed frame. Effect changes are queued: the last call wins.
- **Pre-join.** Pass `videoEffect` to `join()` so the first frame sent is already processed. A preview before joining can use the engine directly (`createVideoEffects()`'s `start(track, effect)`); stop it before `join()`, as you release a preview camera.
- **Your own engine.** `videoEffects` takes any `VideoEffectsEngine` (`checkSupport()` and `start(track, effect)` returning a processor with `output`, `setInput`, `update`, `onError`, `stats` and `stop`). React Native has no engine yet: `checkVideoEffectsSupport()` says `no-engine`.

`@dmeet/effects` runs in desktop Chrome, Edge, Firefox and Safari, on a GPU (mobile browsers aren't supported yet). It needs `'wasm-unsafe-eval'` in `script-src` and `worker-src 'self'` in your Content-Security-Policy; its README has the details.

## Reconnecting

If the network drops, the state goes to `reconnecting`, and the SDK rejoins in the background, retrying for about 25 seconds. The server holds your seat for 30 seconds. You keep your id, role and chat history. Show a banner while `state === 'reconnecting'`. If the SDK can't get back in, you get `ended` with reason `connection-lost`. It stops at once, without retrying, when the rejoin is refused with `meeting-ended`, `meeting-not-found`, `ticket-invalid`, `denied` or `meeting-locked`, and `ended.error` is that refusal; `service-unavailable` and connection errors are retried.

**Network changes** (Wi-Fi to mobile data, a VPN going up, a new Wi-Fi network) don't drop the call:

- Your media connections are kept while the SDK reconnects. Video freezes for a moment instead of disappearing, and the server keeps its side of your media for those 30 seconds. Once back, the SDK restarts ICE on the same connections, so media moves to the new network without new connections, camera prompts or tiles rebuilding.
- Other people see you with `reconnecting: true` (show it on your tile), never as leaving and joining again.
- If only the media path breaks and the socket stays up, the SDK notices from the connection state and restarts ICE by itself.
- When media can't be kept (the DMeet server restarted, or the 30 seconds ran out), the SDK creates new connections, as before.

## React

There's no React package yet. A small hook covers most apps:

```tsx
import { useEffect, useReducer, useRef } from 'react';
import type { Meeting, Participant } from '@dmeet/core';

export function useMeeting(meeting: Meeting) {
  const [, rerender] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const events = ['stateChanged', 'participantJoined', 'participantLeft', 'participantUpdated',
      'meetingUpdated', 'chatMessage', 'waitingRoomUpdated', 'activeSpeakerChanged', 'spotlightChanged',
      'featuresChanged', 'blockedParticipantsUpdated', 'videoEffectChanged'] as const;
    const offs = events.map((e) => meeting.on(e, rerender));
    return () => offs.forEach((off) => off());
  }, [meeting]);
  return meeting;
}

export function VideoTile({ participant }: { participant: Participant }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = participant.stream;
  }, [participant.stream]);
  return <video ref={ref} autoPlay playsInline muted={participant.isLocal} />;
}
```

## React Native

The same SDK works with [react-native-webrtc](https://github.com/react-native-webrtc/react-native-webrtc). Pass its classes through the `webrtc` option:

```bash
npm install @dmeet/core react-native-webrtc
```

```tsx
import { RTCPeerConnection, MediaStream, mediaDevices, RTCView } from 'react-native-webrtc';
import { DMeet } from '@dmeet/core';

const dmeet = new DMeet({
  serverUrl: 'wss://meet.example.com',
  webrtc: { RTCPeerConnection, MediaStream, mediaDevices },
});

const meeting = dmeet.meeting('team-standup');
await meeting.join({ displayName: 'Priya', video: { facingMode: 'user' } });

// Render a participant
<RTCView
  streamURL={participant.stream?.toURL()}
  objectFit="cover"
  mirror={participant.isLocal}
  style={{ flex: 1 }}
/>
```

Calling `registerGlobals()` from react-native-webrtc also works, in place of the `webrtc` option.

Remote audio plays by itself on React Native, so there's no audio element to manage. `flipCamera()` switches between the front and back cameras.

**Permissions to add to the app:**

- **Android** (`AndroidManifest.xml`): `CAMERA`, `RECORD_AUDIO`, `INTERNET`, `MODIFY_AUDIO_SETTINGS`, and `BLUETOOTH_CONNECT` for headsets.
- **iOS** (`Info.plist`): `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`.

**Screen sharing on mobile** needs native setup on top of `startScreenShare()`:

- **Android:** a foreground service of type `mediaProjection`.
- **iOS:** a Broadcast Upload Extension.

See react-native-webrtc's screen-sharing guide for both.

**Speaker or earpiece routing** isn't part of WebRTC. Use a library such as `react-native-incall-manager`.

## Script tag (no bundler)

```html
<script src="https://your-cdn/dmeet.global.js"></script>
<script>
  const dmeet = new DMeetSDK.DMeet({ serverUrl: 'wss://meet.example.com' });
</script>
```

## Browser support

The SDK uses only standard WebRTC APIs, so it's meant for current Chrome, Edge, Firefox and Safari. Screen sharing needs a desktop browser, and so do background effects (`@dmeet/effects`).

Tested so far: Chrome on Windows, through the automated end-to-end suite. Firefox, Safari and React Native haven't been tested yet.
