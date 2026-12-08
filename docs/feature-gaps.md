# DMeet: what we're missing compared with Daily and Zoom

As of 2026-12-08. Features that Daily (a meeting SDK, like ours) or Zoom (a meeting product, like our app) have and DMeet doesn't yet, by priority. Tick an item when it ships and move it to [features.md](features.md). Items already on the roadmap say "(in plan)", see [plan.md](plan.md).

Each item names where it comes from: **Daily** (from its docs), **Zoom** (from its feature pages) or **Zoom, general** (a well-known Zoom feature that the pages read for this list didn't cover).

Priorities:

- **P1:** expected in any meeting product, or blocks selling the SDK. Next.
- **P2:** strong differentiators and the suite's next steps.
- **P3:** specialised, or for later.

## P1: next

### In the call

- [ ] Pin someone's video for yourself (Zoom, general)
- [ ] Spotlight someone for everyone, set by a host (Zoom, general)
- [ ] Speaker view as well as gallery view, switchable (Zoom, general)
- [ ] Hide people without video from the gallery (Zoom, general)
- [ ] Gallery pages for large meetings, receiving only the visible tiles' video (Daily: pagination with track subscriptions)
- [ ] Rename yourself during the call, and let hosts rename people (Zoom, general; Daily `setUserName`)
- [ ] Raised hands in the order they were raised (Zoom, general)
- [ ] Join and waiting-room sounds, on or off (Daily `setPlayNewParticipantSound`)
- [ ] Fullscreen and picture-in-picture (Daily Prebuilt; Zoom, general)
- [ ] Network quality badge on each tile: good, low or bad (Daily `network-quality-change`; Zoom, general)

### Devices and media

- [ ] Background blur and virtual backgrounds (Daily video processors; Zoom) (in plan)
- [ ] Noise suppression (Daily `noise-cancellation`; Zoom) (in plan)
- [ ] Switch device automatically when the one in use is unplugged or the default changes (Daily)
- [ ] Precise device errors: camera in use by another app, blocked by the browser or by the operating system, not found (Daily `camera-error` types)
- [ ] Pre-call test of camera, mic, speaker and network, with a verdict (Daily `testCallQuality`, `testNetworkConnectivity`; Zoom test page)
- [ ] Screen-share presets: sharp text, or smooth motion (Daily screen-share presets; Zoom frame-rate limit)
- [ ] Pause a screen share (Zoom)

### Recording and captions

- [ ] Cloud recording of the meeting, with a recording indicator for everyone (Daily `startRecording`; Zoom Smart Recording) (in plan)
- [ ] Live captions (Daily `startTranscription`; Zoom captions)
- [ ] Meeting transcript saved after the call (Daily transcript storage; Zoom My Notes)

### Collaboration and host controls

- [ ] Breakout rooms: create, assign by hand or automatically, move people, broadcast a message, timer, ask for help (Zoom; Daily Prebuilt) (in plan)
- [ ] Polls (Zoom, general) (in plan)
- [ ] Host setting: let people unmute themselves, or not (Zoom, general)
- [ ] Host setting: turn chat or reactions off during the meeting (Zoom, general)
- [ ] Suspend everyone's activities in an emergency (Zoom, general)
- [ ] Report a participant (Zoom, general)

### SDK

- [ ] Send custom messages between participants (Daily `sendAppMessage`)
- [ ] Custom data per participant, seen by everyone including late joiners (Daily `setUserData`)
- [ ] Shared meeting state for apps (Daily `setMeetingSessionData`)
- [ ] Permissions per participant: who may send audio, video or screen, and who may receive (Daily `canSend`, `canReceive`, `canAdmin`)
- [ ] Choose which tracks to receive, for large calls (Daily `subscribeToTracksAutomatically`, `setSubscribedTracks`)
- [ ] Network quality and stats in the public API (Daily `getNetworkStats`, `network-quality-change`)
- [ ] React Native example app, tested on Android and iOS (Daily `react-native-daily-js`) (in plan)
- [ ] Ready-made React components for video, audio and tiles (Daily `DailyVideo`, `DailyAudio`) (in plan)
- [ ] Webhooks for meeting events: started, ended, participant joined or left, recording ready (Daily webhooks)

### Product basics

- [ ] Real email sending for invitations and account emails (Zoom; we only queue and log them) (in plan)
- [ ] Tested on Firefox and Safari (Daily supported browsers) (in plan)

## P2: soon after

### Meetings and events

- [ ] Personal meeting room with a fixed link (Zoom, general)
- [ ] Calendar integration: Google and Microsoft 365, invitations (Zoom) (in plan)
- [ ] Registration before joining, with custom questions (Zoom)
- [ ] Webinars: view-only attendees, panelists, Q&A (Zoom)
- [ ] Live streaming to YouTube and other RTMP services (Daily `startLiveStreaming`; Zoom, general)
- [ ] Join by phone (PSTN dial-in with a PIN) (Daily dial-in; Zoom, general)

### Sharing and collaboration

- [ ] Whiteboard (Zoom)
- [ ] Annotate on a shared screen; the host can turn it off (Zoom)
- [ ] Several screen shares at the same time (Zoom)
- [ ] Share a video file with its sound, or a second camera (Zoom)
- [ ] Remote control of a shared screen (Zoom, general)
- [ ] Ask to share when sharing is limited to hosts (Zoom)

### AI and recordings

- [ ] AI meeting summary with key points and action items (Zoom My Notes)
- [ ] Ask questions about a meeting after it ends (Zoom My Notes)
- [ ] Translated captions (Zoom)
- [ ] Recording layouts: grid, active speaker, one person, audio only (Daily recording layouts)
- [ ] Recording list, download and delete in the portal (Daily recordings API)
- [ ] Store recordings in our own S3 bucket (Daily custom storage)

### SDK and platform

- [ ] Drop-in meeting UI in an iframe, for customers who don't build their own (Daily Prebuilt `createFrame`)
- [ ] Send settings: maximum quality, bitrate and frame rate per layer (Daily `updateSendSettings`)
- [ ] Starting bitrate for receiving (Daily `initialReceiveBitrate`)
- [ ] CPU load detection that lowers video when the device struggles (Daily `cpu-load-change`)
- [ ] Remote audio levels in the API (Daily `startRemoteParticipantsAudioLevelObserver`)
- [ ] Custom tracks: music in stereo, or a canvas as video (Daily `startCustomTrack`)
- [ ] Peer-to-peer for one-to-one calls (Daily `setNetworkTopology`)
- [ ] Custom ICE servers and a proxy at runtime, for strict company networks (Daily `setIceConfig`, `setProxyUrl`)
- [ ] REST: who is in a room right now, remove someone, send a message (Daily rooms presence, eject, app message)
- [ ] End-to-end encryption (Zoom E2EE)
- [ ] Desktop app (Electron) and mobile app (React Native) (Zoom apps) (in plan)
- [ ] API keys, customer dashboard and usage metering (Daily dashboard) (in plan)

## P3: later

- [ ] Filters, avatars and touch-up appearance (Zoom)
- [ ] Green-screen mode and AI-generated backgrounds (Zoom)
- [ ] Focus mode: people see only the host's video (Zoom, general)
- [ ] Phone dial-out, SIP, DTMF tones, buying phone numbers (Daily telephony)
- [ ] Meeting room hardware (Zoom Rooms)
- [ ] App marketplace and custom panels inside the meeting (Zoom Marketplace; Daily custom integrations)
- [ ] Several meetings at once in one app (Daily multiple call instances)
- [ ] Room and ticket start and expiry times (Daily `nbf`, `exp`)
- [ ] Custom stream and recording layouts with graphics (Daily VCS)
- [ ] Face detection (Daily `face-detection`)
- [ ] HIPAA compliance (Daily)

## Sources

- Daily: [daily-js introduction](https://docs.daily.co/docs/daily-js/introduction), [instance methods](https://docs.daily.co/reference/daily-js/instance-methods), [events](https://docs.daily.co/reference/daily-js/events), [guides](https://docs.daily.co/guides), plus its recording, live streaming, transcription, custom tracks, dial-in and dial-out, screen sharing, network quality, waiting room, custom messages, permissions, `setNetworkTopology` and `updateReceiveSettings` pages.
- Zoom: [Zoom Meetings](https://www.zoom.com/en/products/virtual-meetings/), [features](https://www.zoom.com/en/products/virtual-meetings/features/), [screen sharing](https://www.zoom.com/en/products/virtual-meetings/features/screen-sharing/), [backgrounds and filters](https://www.zoom.com/en/products/virtual-meetings/features/backgrounds-filters/), [breakout rooms](https://www.zoom.com/en/products/virtual-meetings/features/breakout-rooms/), [AI note taking](https://www.zoom.com/en/products/ai-assistant/features/ai-note-taking/).
