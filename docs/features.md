# DMeet: features available today

As of 2026-12-08. Everything below is built and working in the code today. Items that are still planned are listed in [plan.md](plan.md), not here; what Daily and Zoom have that we don't is in [feature-gaps.md](feature-gaps.md).

## Joining and meeting basics

- [x] Meeting codes in a friendly three-part form (for example `abc-defg-hij`), generated and checked
- [x] Shareable meeting links, with a copy-link button
- [x] Home page: start a new meeting or join one by code or link
- [x] Pre-join screen with a live camera preview
- [x] Microphone level meter on the pre-join screen
- [x] Choose microphone, camera and speaker before joining
- [x] Join with the mic or camera already off
- [x] Your name, remembered for next time
- [x] Guest join for open meetings, no account needed
- [x] Signed-in join with a join ticket from the DMeet API (company meetings)
- [x] Meeting passcodes, checked in constant time
- [x] Who can join: anyone, signed-in people only, or company members only
- [x] Join before the host, or wait until a host arrives
- [x] Roles: host, co-host and participant
- [x] The first person in an open meeting becomes host
- [x] Automatic host hand-over when the host leaves for good (co-host first, then the longest present)
- [x] The organizer takes host back on arrival; someone promoted meanwhile becomes co-host
- [x] Leave the meeting, with a "meeting ended" screen
- [x] Maximum participants per meeting (2 to 500)
- [x] Mute on entry and camera off on entry, as meeting options
- [x] A signed-in user keeps the same participant id when rejoining the same session

## In the call

- [x] Turn the microphone on and off
- [x] Turn the camera on and off; turning it off releases the camera, so its light goes off
- [x] Share your screen alongside your camera
- [x] Share screen audio with the screen
- [x] Stopping a share from the browser's own "Stop sharing" bar also works
- [x] Switch microphone, camera or speaker in the middle of a call, without reconnecting
- [x] Flip between front and back camera (phones)
- [x] Camera and mic are released before joining, for cameras that can't be opened twice
- [x] Video gallery that resizes to the number of people
- [x] Presentation layout while someone shares their screen, with a filmstrip of cameras
- [x] Gallery, speaker and auto layouts, switchable from the Layout menu and remembered on each device (gallery by default; auto turns into speaker view when tiles get small); speaker view holds the speaker so it doesn't flicker, and never shows you
- [x] Pin someone's video, or a shared screen, for yourself, from the tile menu or the People panel
- [x] Spotlight someone for everyone (hosts and co-hosts, checked on the server); late joiners see it, it survives a short reconnect, and the person spotlighted is told
- [x] The big tile gets the large camera layer and the filmstrip small ones (with simulcast), and cameras without a tile default to the small layer
- [x] Your own video mirrored, like a mirror
- [x] Avatar with initials when someone's camera is off
- [x] Speaking ring around the person who is talking
- [x] Active speaker tracking
- [x] Audio bars on the name label while someone speaks
- [x] Muted icon on each tile
- [x] Raised-hand badge on each tile
- [x] "Reconnecting…" label on the tile of someone whose connection dropped
- [x] Everyone's audio plays through its own audio element, so you hear people whose camera is off
- [x] Audio that the browser blocked from autoplay starts on your first click or key press
- [x] Audio plays through the speaker you chose
- [x] "You're the only one here" card with the meeting link to invite others
- [x] Meeting details: title, link and copy button
- [x] Leave, or end the meeting for everyone (host), with a confirmation dialog
- [x] Settings dialog during the call: devices, theme and language
- [x] "Connection lost. Reconnecting…" banner while your own connection recovers

## Call quality and networks

- [x] Voice before video: audio is sent at high priority, video at low, so the browser slows video first when bandwidth drops
- [x] Network marking (DSCP) for voice, for routers that honour it
- [x] Opus in-band error correction for audio, on by default
- [x] Simulcast as an SDK option (`simulcast: true`, off by default): the camera is sent in three sizes
- [x] Each tile asks for the camera size that fits it, so thumbnails get small streams
- [x] Automatic step down in video quality when your network loses packets, and back up when it recovers
- [x] Pick the size you receive from one person (`setVideoQuality`)
- [x] Maximum video bitrate per sender, set on the server
- [x] Network changes (Wi-Fi to mobile data) recover in place: same connections, ICE restarted, media kept
- [x] ICE restart by itself when only the media path breaks
- [x] Automatic reconnect when the connection drops, retrying for about 25 seconds
- [x] Your seat is held for 30 seconds after a drop: same id, role and chat history
- [x] Others see you as reconnecting, not as leaving and joining again
- [x] Missed updates are sent again after you reconnect
- [x] Dead connections detected by the server (ping)
- [x] TURN relay for strict networks, with credentials made per participant and valid 12 hours
- [x] STUN for direct connections

## Chat, reactions and notifications

- [x] Chat with everyone in the meeting
- [x] Private messages to one person
- [x] Chat history for people who join later (up to 500 messages)
- [x] Unread badge on the chat button
- [x] Chat can be turned off by the meeting's options
- [x] Reactions: 👍 ❤️ 😂 🎉 👏 😮, floating up over the sender's tile
- [x] Reactions can be turned off by the meeting's options
- [x] Raise and lower your hand
- [x] Notification when someone joins or leaves
- [x] Notification for a new chat message, with the text
- [x] Notification when a host mutes you or turns off your camera
- [x] "Asking you to unmute" notification with an Unmute button
- [x] "Wants to join" notification for hosts, with an Admit button
- [x] "Meeting link copied" confirmation
- [x] Device and media errors shown as readable messages

## Host controls and meeting safety

Hosts and co-hosts can do everything here; making someone host and ending for all are host only. The DMeet server checks every one of these, not only the app.

- [x] Mute one person
- [x] Mute everyone except yourself
- [x] Ask someone to unmute (they choose)
- [x] Turn off someone's camera
- [x] Lower someone's raised hand
- [x] Remove someone from the meeting
- [x] Make someone co-host, participant or host (making someone host turns you into co-host)
- [x] End the meeting for everyone
- [x] Lock the meeting so no new people can join
- [x] Waiting room: turn it on or off during the meeting
- [x] Admit or deny one person, or admit everyone waiting
- [x] Waiting screen for people waiting, with the reason (waiting room, or host not here yet)
- [x] Who skips the waiting room: organizers, company members or everyone
- [x] Screen sharing for everyone or hosts only
- [x] People panel with search, each person's state and a host menu
- [x] People count on the People button, with a dot when someone is waiting
- [x] Rate limit on meeting requests (20 a second, bursts of 60; fewer for chat, reactions and hands)

## Accounts, companies and the portal

- [x] Register and sign in with email and password
- [x] Sign out, with rotating refresh tokens
- [x] Signed-in devices list, and sign a device out
- [x] Profile: name and language
- [x] A personal workspace, or a company
- [x] Switch between your workspace and companies
- [x] Company roles: owner, admin, member and guest
- [x] Platform admin (granted from the command line)
- [x] Invite people by link; see and cancel open invitations
- [x] Accept an invitation from its link, signing up if needed
- [x] People page: change someone's role, deactivate them
- [x] Company page: name and default meeting options
- [x] Audit log of company changes
- [x] Platform page for platform admins
- [x] Portal sidebar shows only the pages your role allows; the API checks permissions again
- [x] Instant meetings and scheduled meetings
- [x] Edit and delete meetings
- [x] Meeting options: who can join, waiting room, lobby bypass, join before host, mute and camera off on entry, chat, screen share, reactions, maximum participants
- [x] Passcodes and co-hosts on a meeting
- [x] Find a meeting by its code, and get a join ticket for it
- [x] Editing a meeting that someone else changed meanwhile fails safely (conflict) instead of overwriting
- [x] Creating a meeting twice by accident is prevented (Idempotency-Key)
- [x] Long lists come in pages
- [x] Old data is deleted on a schedule (retention)
- [x] An email queue (emails are logged; no email provider yet)

## Meeting Insights

- [x] Every live session recorded: sessions, participants, connections and events
- [x] Connection quality from each person every 10 seconds: packet loss, round trip, jitter, bitrate, frame rate, network path
- [x] Device errors, failed connections and ICE failures reported by the SDK
- [x] Telemetry can be turned off in the SDK (`telemetry: false`)
- [x] Problem detector, live and at the end: drops, mass disconnects, server restarts, device errors, ICE and TURN problems, poor quality, load after someone joins or shares
- [x] Health score per session
- [x] Session list
- [x] Session page with incidents, attendance, quality chart, devices and timeline
- [x] Attendance download as CSV
- [x] Events never lost if the worker stops halfway through a batch

## Web app experience

- [x] Light and dark themes, plus following the system setting
- [x] English and Arabic, with full right-to-left layout
- [x] Arabic text loaded only when needed
- [x] Phone layout (tested at 390 px wide), with a More menu for the extra controls
- [x] Keyboard and screen-reader friendly: labelled buttons, tooltips, accessibility checks in the browser tests
- [x] Everything is switched off for people who prefer reduced motion
- [x] Design system: Typography, Button, IconButton, text fields, select, switch, segmented control, popover, menu, dialog, tooltip, avatar, badge, card, spinner
- [x] DMeet brand: logo, Lagoon and Coral colours, entrance animations
- [x] Localized crash page
- [x] Not-found page
- [x] Security headers and a Content-Security-Policy in production
- [x] Reference app in plain JavaScript, as a no-framework sample

## SDK for customers

- [x] `@dmeet/core`: the meeting SDK in TypeScript, with zero runtime dependencies
- [x] Builds for ES modules, CommonJS, a script tag (`window.DMeetSDK`) and type definitions
- [x] Every public method returns a Promise that rejects with a `DMeetError` (code and message)
- [x] Error codes with translated messages in English and Arabic
- [x] Events for people joining, leaving and changing, chat, reactions, speaking, waiting room and more
- [x] List devices and check WebRTC support (`DMeet.isSupported()`)
- [x] Options: custom STUN/TURN servers, log level, your own logger, request timeout, reconnect, telemetry, simulcast
- [x] `@dmeet/react`: `DMeetProvider`, `MeetingProvider`, a store that mirrors the meeting, and hooks such as `useParticipants` and `useMeetingSession`
- [x] `@dmeet/react` has no browser-only code, so it works on React Native
- [x] React Native hook-in: pass `react-native-webrtc` as the `webrtc` option (not tested on a phone yet)
- [x] Shared app logic for every platform in `@dmeet/shared`: stores, meeting codes, gallery layout, notifications, video quality hints
- [x] Shared translations in `@dmeet/i18n`
- [x] Typed REST client `@dmeet/api-client`, using only `fetch`
- [x] Integration guide (`packages/core/README.md`) and a changelog
- [x] One wire protocol (`dmeet.v1`) shared by the SDK and the server

## Platform, security and operations

- [x] DMeet StreamHub, our own media server build, used only by the DMeet server
- [x] DMeet server for live meetings over WebSocket, with a `/health` check
- [x] DMeet API (REST, `/api/v1`) and a background worker
- [x] PostgreSQL database with migrations, and Valkey for the policy cache and event queue
- [x] Settings checked at startup, with clear errors
- [x] `/metrics` on the DMeet server, API and worker, reachable only from the machine
- [x] Media server runs as its own user; every service is sandboxed
- [x] Media server reachable only from the machine itself, with an admin key
- [x] Short-lived TURN credentials
- [x] Nightly database backups
- [x] One-command deploy to a cloud server with https and TURN (demo at dmeet.duckdns.org)
- [x] Start and stop the cloud server from the command line
- [x] Local setup scripts for the database, cache and media server in WSL
- [x] Unit tests for the SDK, React store, shared helpers, DMeet server, API and worker
- [x] Browser tests for the web app, the reference app, the portal and the production build
- [x] Lint, formatting checks, CI on GitHub, Dependabot, a pre-commit hook and a pull request template
- [x] Automatic rule checks for the project's own standards
