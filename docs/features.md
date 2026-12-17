# DMeet: features available today

As of 2026-12-09. Everything below is built and working in the code today. Items that are still planned are listed in [plan.md](plan.md), not here; what Daily and Zoom have that we don't is in [feature-gaps.md](feature-gaps.md).

## Joining and meeting basics

- [x] Meeting codes in a friendly three-part form (for example `abc-defg-hij`), generated and checked
- [x] Shareable meeting links, with a copy-link button
- [x] Home page: start a new meeting or join one by code or link
- [x] "New meeting" menu on the home page: start an instant meeting in one click (your saved defaults), start one with options, create a meeting for later, or open your personal room; signed out, it asks you to sign in first
- [x] Every way of making a meeting shows the full meeting options form
- [x] Meetings for later: a link with no set time, usable until you delete it
- [x] Personal room: one fixed link per person, in your personal workspace (waiting room on and no joining before you by default), with edit, copy, start and a new code that turns the old link off
- [x] "No such meeting", "This meeting has ended" and "Can't reach DMeet" pages instead of a pre-join for a code that can't be joined; the SDK stops reconnecting to a meeting that is gone
- [x] An instant meeting's link ends when the meeting ends
- [x] Pre-join screen with a live camera preview
- [x] Microphone level meter on the pre-join screen
- [x] Choose microphone, camera and speaker before joining
- [x] Join with the mic or camera already off
- [x] Your name, remembered for next time
- [x] Guest join without an account, for meetings that allow anyone (the meeting must exist in the DMeet API)
- [x] The DMeet server never creates a meeting from a made-up code, and refuses joins it can't check (fails closed when Valkey is down)
- [x] Signed-in join with a join ticket from the DMeet API (company meetings)
- [x] Meeting passcodes, checked in constant time
- [x] Who can join: anyone, signed-in people only, or company members only
- [x] Join before the host, or wait until a host arrives
- [x] Roles: host, co-host and participant
- [x] The organizer and co-hosts get their role from their join ticket; everyone else joins as a participant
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
- [x] Background effects: slight or full blur, six DMeet pictures, or your own images (kept on this device), chosen on the pre-join screen with a live preview or during the call from a side panel; the engine warms up while you're on the pre-join screen, and if an effect fails the camera turns off instead of showing your real background (desktop browsers; [design](designs/background-effects.md))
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
- [x] "Asking you to turn on your camera" notification with a "Turn on camera" button
- [x] Notification when a host turns your chat off or back on
- [x] "Wants to join" notification for hosts, with an Admit button
- [x] "Meeting link copied" confirmation
- [x] Device and media errors shown as readable messages

## Host controls and meeting safety

Hosts and co-hosts can do everything here; making someone host and ending for all are host only. The DMeet server checks every one of these, not only the app.

- [x] Mute one person
- [x] Mute everyone except yourself
- [x] Mute everyone and stop them unmuting themselves (hard mute); "Ask to unmute" lets one person speak, and a switch lets everyone unmute again
- [x] Ask someone to unmute (they choose); one prompt every 10 seconds at most
- [x] Turn off someone's camera (co-hosts can't turn off the host's)
- [x] Ask someone to turn on their camera (they choose; one prompt every 10 seconds at most) (2026-12-14, [design](designs/host-controls-3.md))
- [x] Turn off chat for one person: they can still read, but can't send public or private messages; signed-in people stay blocked if they rejoin this session; only hosts, co-hosts and the person see it (2026-12-14, [design](designs/host-controls-3.md))
- [x] Lower someone's raised hand
- [x] Lower all raised hands at once
- [x] Stop someone's screen share (they can share again unless sharing is hosts only)
- [x] Remove someone from the meeting
- [x] Removed people can't rejoin (signed-in people, for this session; on by default, with a "Removed" list to let them back in). A removed guest can come back with the link, so the host is offered Lock
- [x] Change during the call what participants can do: chat, reactions, screen sharing (switching to hosts only stops running shares) and unmuting themselves. Hosts and co-hosts can always chat and react
- [x] Make someone co-host, participant or host (making someone host turns you into co-host)
- [x] End the meeting for everyone
- [x] Lock the meeting so no new people can join
- [x] Waiting room: turn it on or off during the meeting
- [x] Admit or deny one person, or admit everyone waiting
- [x] Waiting screen for people waiting, with the reason (waiting room, or host not here yet)
- [x] Who skips the waiting room: organizers, organizers and invited people, company members or everyone
- [x] Screen sharing for everyone or hosts only; when it's hosts only, the Present button is turned off for everyone else
- [x] People panel with search, each person's state and a host menu
- [x] People count on the People button, with a dot when someone is waiting
- [x] Rate limit on meeting requests (20 a second, bursts of 60; fewer for chat, reactions and hands)

## Accounts, companies and the portal

- [x] Sign in with email and password; accounts are made only from an invitation link (invite-only sign-up, 2026-12-09, [design](designs/invite-only-registration.md)); `REGISTRATION_MODE=open` lets self-hosted installs allow accounts with just a personal workspace
- [x] Change your password on the Profile page (2026-12-17, [design](designs/passwords-and-email.md)): needs the current one, at least 12 characters for a new one, common ones refused; every other device is signed out, meetings in progress continue, and an email tells you
- [x] Forgot password (2026-12-17): an emailed link that works once for 60 minutes; the page never says whether an email has an account; support can make a link by hand while email is down (`reset-link`)
- [x] Too many wrong passwords for one email make sign-in wait (10 in 15 minutes from one address, 100 a day from anywhere); a reset ends the wait
- [x] Sign out, with rotating refresh tokens
- [x] Signed-in devices list, and sign a device out
- [x] Profile: name and language
- [x] A personal workspace, or a company
- [x] Switch between your workspace and companies
- [x] Company roles: one role per person; built-in Admin (every permission, locked) and Employee (editable, the default for new people), plus up to 50 custom roles
- [x] Roles page: create, edit and delete roles from a permission list grouped by area; you can only give permissions you hold, and deleting a role people hold asks where they move
- [x] Super admin: one seat per company, shown with a badge; nobody can change or remove them; they hand it to an Admin with their password (audited)
- [x] Admins and the Super admin can make and remove Admins; nobody can change themselves
- [x] DMeet staff can restore a company's Super admin from the command line (`set-company-owner`, audited)
- [x] Platform admin, for DMeet staff (granted from the command line)
- [x] DMeet staff create a company (its name and its Super admin's email) and send its Super admin invitation; whoever accepts takes the seat and confirms or edits the company name; staff can resend, change the email or withdraw it while nobody has joined
- [x] First staff account from the command line (`create-account --staff`)
- [x] Invite people by link, with the role they'll get; every link works for 48 hours; see and cancel open invitations
- [x] Resend an invitation (fresh 48 hours; the old link stops working), and see recently expired ones to resend
- [x] Accept an invitation from its link, signing up if needed; expired, replaced and used links each say why
- [x] People page: search by name or email, change someone's role and deactivate them
- [x] Company page: name and default meeting options
- [x] Audit log of company changes
- [x] Platform page for platform admins
- [x] Portal sidebar shows only the pages your role allows; the API checks permissions again
- [x] Instant meetings and scheduled meetings
- [x] Edit and delete meetings
- [x] Meeting options: who can join, waiting room, lobby bypass, join before host, mute and camera off on entry, chat, screen share, reactions, maximum participants
- [x] Passcodes and co-hosts on a meeting
- [x] Invite people to a meeting (up to 500): colleagues see it in their Meetings list with an "Invited" badge, skip the passcode and can join "company only" meetings; outside emails are recorded only for now
- [x] "My meetings" lists what you organize, co-host or are invited to across all your companies, with the company name; admins can switch to the whole company's meetings
- [x] Find a meeting by its code, and get a join ticket for it (rate-limited)
- [x] Editing a meeting that someone else changed meanwhile fails safely (conflict) instead of overwriting
- [x] Creating a meeting twice by accident is prevented (Idempotency-Key)
- [x] Long lists come in pages
- [x] Old data is deleted on a schedule (retention)
- [x] Email for invitations, password resets and password changes, in English and Arabic (2026-12-17, [design](designs/passwords-and-email.md)): sent by the worker over SMTP from any mailbox or provider (settings only), with retries, a daily limit that keeps room for password emails, and a banner for DMeet staff when it isn't working. Off until a mailbox is set up ([deploy/README.md](../deploy/README.md#email))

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
- [x] Numeric error ids with a copyable reference: every error has a five-digit id and its own English and Arabic text, and server errors a ref that matches the server log ([list](errors.md))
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
