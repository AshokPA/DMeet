# Pin, spotlight and speaker view

Status: built

Three requests from [feature-gaps.md](../feature-gaps.md), researched together:

- Pin someone's video for yourself.
- Spotlight someone for everyone, set by a host.
- Speaker view as well as gallery view, switchable.

## Research

### Daily

**Behaviour (Daily Prebuilt)**

- Each person chooses between active speaker view and grid view. In active speaker view the speaker takes most of the screen, and the other people are in a participant bar. In grid view everyone is the same size and the grid is split into pages ([Prebuilt announcement](https://www.daily.co/blog/announcing-the-new-daily-prebuilt-for-developers/), [DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)).
- Default: active speaker mode (`activeSpeakerMode: true`). An app sets `false` to start in grid ([DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)).
- Daily's announcement says participants can "pin" a caller ([announcement](https://www.daily.co/blog/announcing-the-new-daily-prebuilt-for-developers/)). Current Prebuilt docs for pinning (limits, behaviour): not found.
- Host "spotlight for everyone" in Prebuilt: not found.
- The layout is local only: changing it affects only your own view ([set-active-speaker-mode](https://docs.daily.co/reference/daily-js/instance-methods/set-active-speaker-mode)).
- Phones: Prebuilt picks the mobile layout from the user agent when it loads, not from the window width. The mobile layout shows up to 3 people per page, which can't be changed. `activeSpeakerMode`, `setActiveSpeakerMode()` and `layoutConfig` have no effect on it ([Customize Prebuilt](https://docs.daily.co/docs/prebuilt/customizing-daily-prebuilt)).
- Speaker view options: `showParticipantsBar` (default true) hides the other people in speaker view. `showLocalVideo` (default true) hides self view. Both are suggested for webinars ([DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)).

**Limits**

- Grid `layoutConfig.grid.maxTilesPerPage`: default 24, limit 49 (more by contacting Daily). `minTilesPerPage`: default 4, minimum 1 ([DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)).
- Tiles are at least 280 px wide at 16:9, unless `minTilesPerPage` forces narrower tiles ([Customize Prebuilt](https://docs.daily.co/docs/prebuilt/customizing-daily-prebuilt)).

**API shape (daily-js, Daily React)**

| API | What it does |
|---|---|
| `setActiveSpeakerMode(enabled: boolean)` | Prebuilt only. Returns `this`. No effect before `join()`. No errors documented ([ref](https://docs.daily.co/reference/daily-js/instance-methods/set-active-speaker-mode)) |
| `activeSpeakerMode()` | Prebuilt only. Always `false` in call-object mode ([ref](https://docs.daily.co/reference/daily-js/instance-methods/active-speaker-mode)) |
| `active-speaker-change` event | "Fires when the active speaker — the participant whose audio input is currently loudest — changes". Payload `{ action, callClientId, activeSpeaker: { peerId } }`. Whether local or muted people are included, and any debounce: not stated ([participant events](https://docs.daily.co/reference/daily-js/events/participant-events)) |
| `active-speaker-mode-change` event | Prebuilt UI event, linked from [set-active-speaker-mode](https://docs.daily.co/reference/daily-js/instance-methods/set-active-speaker-mode). Payload not found |
| `useActiveSpeakerId({ filter?, ignoreLocal? }): string \| null` | Daily React. Returns the `session_id` from the last `active-speaker-change`. `null` if nobody has unmuted. `ignoreLocal` skips yourself; `filter` limits who can become active speaker ([ref](https://docs.daily.co/reference/daily-react/use-active-speaker-id)) |
| `updateReceiveSettings({ '*': { video: { layer: 0 } }, [id]: { video: { layer: 2 } } })` | Picks a simulcast layer per person. `'inherit'` resets. Event: `receive-settings-updated` ([scaling guide](https://docs.daily.co/docs/guides/scaling-calls/best-practices-to-scale-large-experiences)) |
| `updateParticipant(id, { setSubscribedTracks })` | `subscribed`: `true`, `false` or `'staged'` (connection kept, no media). Needs `subscribeToTracksAutomatically: false`, which Prebuilt doesn't support ([scaling guide](https://docs.daily.co/docs/guides/scaling-calls/best-practices-to-scale-large-experiences), [DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)) |
| Recording or streaming `layout` | Presets `default` (grid, `max_cam_streams` up to 20), `single-participant` (`session_id`), `active-participant`, `portrait`, `custom`. Change it during a session with `updateRecording()` or `updateLiveStreaming()` ([layout config](https://docs.daily.co/reference/daily-js/types/daily-streaming-layout-config)) |

- In custom apps, Daily has no "spotlight for everyone" call. The closest server-side tool is the `single-participant` recording layout. Apps usually broadcast their own state with `sendAppMessage` (from general knowledge, not checked).

**Video quality for the big tile**

- Daily's own pattern: set everyone to layer 0 with `'*'`, then raise the active speaker to a higher layer, with one `updateReceiveSettings()` call per speaker change ([scaling guide](https://docs.daily.co/docs/guides/scaling-calls/best-practices-to-scale-large-experiences)).
- Default desktop layers: layer 0 is 320x180 at 90 kbps and 15 fps; layer 2 is 1280x720 at 680 kbps and 30 fps. Mobile and React Native send 2 layers ([scaling guide](https://docs.daily.co/docs/guides/scaling-calls/best-practices-to-scale-large-experiences)).

**How the speaker is chosen (Daily sample app)**

- "Daily determines whose microphone is the loudest" ([blog](https://www.daily.co/blog/highlight-the-active-speaker-on-a-video-call)). Where this runs (client or server): not stated.
- Daily's sample app never shows the local person in the big tile, and ignores events for the local id ([blog](https://www.daily.co/blog/highlight-the-active-speaker-on-a-video-call)).
- Fallbacks in the same sample:
  - If nobody else has unmuted yet, it shows the first remote person with camera on, otherwise the first remote person.
  - After that it shows the most recent speaker, and falls back again when that person leaves ([blog](https://www.daily.co/blog/highlight-the-active-speaker-on-a-video-call)).
- The filmstrip moves the speaker to the top and highlights them, but not while someone is screen sharing ([blog](https://www.daily.co/blog/highlight-the-active-speaker-on-a-video-call)).

### Zoom

**Speaker view and gallery view (Zoom Workplace app)**

- Choose a layout from **View** (top right): Speaker, Gallery, Multi-speaker and others. The web app offers Speaker, Gallery and Multi-speaker ([layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)).
- **Speaker view:**
  - Shows the person talking in the large window. It needs 3 or more people.
  - With 2 people, your video is small at the top and theirs is below.
  - Options: **Hide Self View** and **Hide Non-video Participants** ([layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)).
- You aren't shown as the active speaker on your own screen unless you turn on the setting "Show me as an active speaker when I talk" ([spotlight](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066300)).
- **Gallery view:**
  - Shows 25 or 49 people per screen, depending on CPU. Further pages can be browsed, up to 1,000 thumbnails.
  - The active speaker is moved onto the page you're viewing, unless you set a custom order ([layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)).
- **Multi-speaker view:** enlarges up to 4 active speakers. It needs at least 5 people. Pinning works there; spotlight doesn't ([layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)).
- **Phones:**
  - The app defaults to Active Speaker view. Swipe left for Gallery (needs 3 or more people), swipe right to go back.
  - On iPad, Gallery needs 2 people and shows up to 16 to 49 depending on the model ([layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)).
- **Screen share:**
  - Standard view puts the content below, with video tiles along the top.
  - Side-by-side modes split the window and the split can be adjusted. "Side-by-side: Speaker" shows only the active speaker. "Side-by-side: Gallery" shows 6 to 49 tiles ([layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)).
- **Follow Host's Video Order:** the host can make everyone use the host's tile order in Gallery and Active Speaker views. Participants can't reorder while it's on ([custom gallery order](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064618)).

**Pin (local)**

- Only your own view changes. Desktop: tile **...** menu, then **Pin**. Mobile: Gallery, long-press the tile, then **Pin**. **Remove pin** returns you to active speaker view ([pin](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)).
- **How many:** up to 9 with multi-pin.
  - Desktop 6.4.0 and later: multi-pin is on for everyone.
  - Before 6.4.0: only hosts and co-hosts can multi-pin, unless a host chooses **Allow to multi-pin** for a person ([pin](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)).
- **Minimum size:** 2 people on desktop, 3 on mobile ([pin](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)).
- **Large meetings:**
  - Pinning isn't supported with 1,000 or more people, and multi-pin isn't supported with 500 or more.
  - Exception: hosts and co-hosts can still pin, and the host can still multi-pin (desktop 6.7.5 and later) ([pin](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)).
- **Recordings:** a pin shows in your local recording. It doesn't affect cloud recordings ([pin](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)).
- Pinned person leaves, turns their camera off or shares their screen: not found in the docs.

**Spotlight (everyone)**

- Host or co-host only. It makes up to 9 people "the primary active speakers for all participants". Everyone else stays visible at the top of the window ([spotlight](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066300)).
- **Needs:** in meetings, 3 or more participants with video on. In webinars, 2 or more panelists with at least one camera on ([spotlight](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066300)).
- **Steps:**
  - Desktop: tile **...** menu, **Spotlight for everyone**, then **Add spotlight** for more people.
  - Remove: **Remove spotlight** on the tile, or **View > Remove all spotlights**, which goes back to Speaker or Gallery.
  - Mobile: from the Participants list, one person at a time ([spotlight](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066300)).
- Works during screen sharing ([spotlight](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066300)). Exactly how it is placed in side-by-side mode: not found.
- Community reports say spotlight stays on until the meeting drops to 1 or 2 people ([community, not official](https://community.zoom.com/t5/Zoom-Meetings/How-to-spotlight-host-for-everyone-even-with-only-one/m-p/234772)).
- What happens when a spotlit person leaves or turns their camera off: not found in official docs.
- **Late joiners:** not stated. Spotlight is meeting state, so late joiners probably see it (inference, not checked).
- **Pin and spotlight together:** precedence isn't stated ([pin](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)).
- **Recordings:**
  - Cloud: gallery-view recordings capture 2 to 9 spotlit people. One spotlit person combined with Follow Host's Video Order is not captured. During sharing, only the active speaker is recorded ([recording layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062314)).
  - Local: follows the recorder's view, including pins and spotlight in Speaker view ([recording layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062314)).

**Zoom Video SDK (web)**

| API | What it does |
|---|---|
| `stream.spotlightVideo(userId: number, isReplaced?: boolean): ExecutedResult` | Host or manager. `isReplaced: true` replaces all spotlights; otherwise it adds one. Returns `''` or an `Error` ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)) |
| `stream.removeSpotlightedVideo(userId?: number)` | Without an id: removes your own spotlight. With an id: host or manager only ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)) |
| `stream.removeAllSpotlightedVideos()` | Host only ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)) |
| `stream.getSpotlightedUserList(): Participant[]` | Current spotlight list ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)) |
| `video-spotlight-change` event | Payload is the current spotlight list ([Zoom Video SDK docs, search summary](https://developers.zoom.us/docs/video-sdk/web/recording/)) |
| `active-speaker` event | Fires often, gives an array of speakers. Meant for speaking rings and icons ([audio](https://developers.zoom.us/docs/video-sdk/web/audio/)) |
| `video-active-change` event | For layout changes. Fires after someone talks "for more than one second", whether their camera is on or off ([Twilio migration](https://developers.zoom.us/docs/video-sdk/twilio/web/)). A spotlit user stays the active user even when silent, and "Record active speaker" recordings follow them ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)) |
| `stream.attachVideo(userId, videoQuality, element?)` | The app picks the quality per tile: 90P, 180P, 360P, 720P or 1080P ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)) |
| `getMaxRenderableVideos()` | Depends on the device. The guide says 25 videos at once on desktop browsers, 4 on mobile browsers, and at most 720p on web ([Stream](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html), [Twilio migration](https://developers.zoom.us/docs/video-sdk/twilio/web/)) |

- Native Video SDKs: `spotLightVideo(user)` (the user must have video on), `unSpotLightVideo`, `unSpotlightAllVideos`, `getSpotlightedVideoUserList`, and the callback `onSpotlightVideoChanged`. Session host only ([Windows](https://developers.zoom.us/docs/video-sdk/windows/video/spotlight/)).
- There is no SDK "pin": pinning is the app's own layout.

### Google Meet

**Layouts**

- Change it with **More > Change layout** ([view people](https://support.google.com/meet/answer/9292748?hl=en)). The choice carries over to future meetings ([view people](https://support.google.com/meet/answer/9292748?hl=en)).
- **Auto (dynamic):** the default. It sizes tiles by window size, the number of people and whether there's a presentation, and allows portrait tiles.
- **Tiled (legacy):** a grid of up to 49 people when nobody is presenting. A slider sets the tile count (default 16), and the setting is saved ([view people](https://support.google.com/meet/answer/9292748?hl=en)).
- **Spotlight:** the active speaker or the shared screen fills the window ([view people](https://support.google.com/meet/answer/9292748?hl=en)).
- **Sidebar:** the active speaker or the shared screen is the main image, with thumbnails at the side ([view people](https://support.google.com/meet/answer/9292748?hl=en)).
- Dynamic layouts are on by default and admins have no setting for them. They are available to all Workspace and personal accounts ([Workspace Updates 2025](https://workspaceupdates.googleblog.com/2025/03/dynamic-layouts-for-google-meet.html?hl=en)).
- **Options:**
  - "Hide tiles without video" applies to your own view only.
  - Self view floats in a 2-person meeting; with 3 or more you choose floating or in the grid ([view people](https://support.google.com/meet/answer/9292748?hl=en)).
- **Phones (Android):**
  - Up to 8 tiles. Self view is fixed in the bottom-right corner.
  - A screen share auto-pins the sharer's tile. An auto-pin can't be unpinned except by pinning someone else.
  - Pins stay on the first page when you flip pages ([view people, Android](https://support.google.com/meet/answer/9292748?hl=en&co=GENIE.Platform%3DAndroid)).

**Pin (yourself)**

- Hover over a tile, click **Pin**, then choose **For myself only**. You can pin people who aren't on screen from the People panel ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)).
- **How many:** up to 6 tiles or presentations. A prompt appears at the limit ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)). The limit was raised from 3 to 6 in 2025 ([Workspace Updates 2025](https://workspaceupdates.googleblog.com/2025/03/dynamic-layouts-for-google-meet.html?hl=en)). Mobile help pages still say 3 ([Android](https://support.google.com/meet/answer/7501121?hl=en&co=GENIE.Platform%3DAndroid)).
- You need full audio and video to pin. Pinning isn't available in companion mode ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)).

**Pin for everyone (Meet's form of spotlight)**

- Hosts and co-hosts choose **For everyone** and can pin up to 3 tiles for others. Unpin with **Unpin for everyone**, which asks for confirmation ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)).
- **Platforms:**
  - Only hosts on a computer can pin for everyone.
  - People on a computer or Meet hardware see it. People on the Android or iOS apps don't.
  - It isn't available in companion mode or live streams ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)).
- **Participants:**
  - Each person can unpin a host pin on their own screen.
  - If someone already has 6 pins, a host pin replaces their most recent one ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)).
- **Edge cases:**
  - "If a pinned participant leaves and rejoins the meeting, the hosts have to pin them again" ([pin](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)).
  - Late joiners and recordings: not found.
- No admin action is needed, and it is available to all Workspace customers ([Workspace Updates 2024](https://workspaceupdates.googleblog.com/2024/02/pin-multiple-tiles-for-meeting-participants-google-meet.html)).
- Not found: how the speaker is chosen, any debounce, and quality handling for the big tile.

### Comparison

| | Daily | Zoom | Google Meet |
|---|---|---|---|
| Speaker / gallery switch | Prebuilt: active speaker or grid, per person | Speaker, Gallery, Multi-speaker (and others), per person | Auto, Tiled, Spotlight, Sidebar, per person |
| Default layout | Active speaker (`activeSpeakerMode: true`) | Speaker view on mobile; desktop default not stated | Auto (dynamic) |
| Layout remembered | Not found | Custom gallery order can be saved | Yes, carried to future meetings |
| Pin for yourself | Prebuilt mentions pinning; details not found | Anyone; up to 9 (multi-pin on by default from 6.4.0) | Anyone; up to 6 (3 on mobile) |
| Spotlight for everyone | Not in the API; recording layout `single-participant` | Host or co-host; up to 9; needs 3 or more people with video on | Host or co-host "pin for everyone"; up to 3; computers only; anyone can unpin locally |
| Pinned person leaves | Not found | Not found | Host must pin them again after a rejoin |
| Screen share | Sample app: filmstrip stops reordering during a share | Spotlight works during a share; side-by-side modes | Spotlight and Sidebar show the share; Android auto-pins the sharer |
| Speaker choice | Loudest mic; sample ignores yourself | `video-active-change` after more than 1 s of talking; yourself hidden unless you opt in | Not found |
| Spotlight in recordings | Set by the app through the recording layout | Cloud gallery recordings capture 2 to 9 spotlit people; local recordings follow your view | Not found |
| Phones | 3 per page, no layout switch | Swipe between Speaker and Gallery | Up to 8 tiles; host pins not shown in mobile apps |
| Big tile quality | App raises the speaker's layer with `updateReceiveSettings` | App passes the quality to `attachVideo` | Not found |
| Limits for large meetings | Grid up to 49 per page | No pin at 1,000+, no multi-pin at 500+ (hosts exempt) | Tiled up to 49 |

### What DMeet has today

- **Built** ([features.md](../features.md)): gallery that resizes, presentation layout while sharing with a filmstrip, speaking ring, active speaker tracking, simulcast with a size hint per tile, host controls.
- **Not built:** pin, spotlight and speaker view are open items in [feature-gaps.md](../feature-gaps.md) (lines 17 to 19). Recording layouts, including active speaker and one person, are a separate gap (line 95). Nothing about them is in [plan.md](../plan.md). No pin or spotlight code exists anywhere (searched with grep).
- **Layout:** [VideoStage.tsx](../../apps/web/src/features/meeting/components/room/VideoStage.tsx) picks the layout by itself:
  - If anyone shares a screen, it uses `PresentationLayout`. The first sharer is the main tile; other shares and all cameras go in a filmstrip (a side column on desktop, a 112 px strip below on phones).
  - Otherwise it uses `GalleryLayout`, sized with `galleryLayout()` from [gallery-layout.ts](../../packages/shared/src/lib/gallery-layout.ts). Phones in portrait get 3:4 tiles.
  - There is no layout switch and no layout state in [room-ui.ts](../../packages/shared/src/stores/room-ui.ts).
- **Active speaker:**
  - **Server:** StreamHub's audio-level events (`audiolevel_event`, `audio_active_packets: 25`, `audio_level_average: 40`) become a `speaking` broadcast in [middleware/src/meetings/meeting.ts](../../middleware/src/meetings/meeting.ts) (about lines 774 to 782 and 1024).
  - **SDK:** `meeting.activeSpeaker` and the `activeSpeakerChanged` event are the most recent person to start speaking, and become `null` when that person leaves ([packages/core/src/meeting.ts](../../packages/core/src/meeting.ts), about lines 70, 121 and 668 to 703). The SDK doesn't skip yourself and has no hold time beyond StreamHub's packet window.
  - **React:** `useActiveSpeaker()` exists ([packages/react/src/hooks.ts](../../packages/react/src/hooks.ts), with `activeSpeakerId` in [store.ts](../../packages/react/src/store.ts)), but the web app doesn't use it yet.
- **Quality per tile:**
  - [ParticipantTile.tsx](../../apps/web/src/features/meeting/components/room/ParticipantTile.tsx) calls `useVideoQualityHint` ([use-video-quality-hint.ts](../../packages/shared/src/hooks/use-video-quality-hint.ts)), which waits for resizing to settle.
  - [video-quality.ts](../../packages/shared/src/lib/video-quality.ts) maps the tile width in device pixels to low (400 px or less), medium (800 px or less) or high.
  - `meeting.setVideoQuality()` goes to the server's `set-video-quality`, which sets the StreamHub substream per subscriber and keeps the choice across resubscribes. The network cap can still lower it.
  - So a large speaker or spotlight tile would already ask for `high` without any new quality code.
- **Roles:** host, co-host and participant are checked on the server ([features.md](../features.md)), so "hosts and co-hosts can spotlight" fits the existing permission model.

### Must have / nice to have

- **Must have:**
  - Gallery and speaker view, switchable by each person, with the choice remembered (Daily, Zoom and Meet all do this).
  - In speaker view, the big tile is the active speaker:
    - Never yourself by default (Zoom, Daily sample).
    - Kept on the last speaker while everyone is silent.
    - A fallback when that person leaves (Daily sample).
    - The other people in a filmstrip.
  - A short hold time, so the big tile doesn't flicker (Zoom `video-active-change` waits more than 1 s).
  - Pin someone for yourself from the tile menu and from the People panel (Zoom, Meet). Unpin returns to the previous view (Zoom). Local only.
  - Spotlight for everyone, by hosts and co-hosts only, checked on the server (Zoom; Meet "pin for everyone"):
    - It overrides the active speaker for everyone, including late joiners, because it is meeting state.
    - Remove one, or remove all.
  - Clear rules for screen share. Today a share takes over the layout. Zoom allows spotlight during a share; Meet's Spotlight and Sidebar layouts show the share in the main area.
  - A pin or spotlight on someone who leaves for good is cleared. Within the 30-second rejoin window it should be kept, because the participant id stays the same. (Meet makes hosts pin again, which users find annoying; Zoom: not found.)
  - High quality only for the big tile, small layers for the filmstrip (Daily's documented pattern). DMeet's size hints already do this.
  - SDK: `meeting.spotlight`, a spotlight event and errors for spotlight changes, so customers can build their own layouts (Zoom Video SDK `spotlightVideo` / `video-spotlight-change`). Pin and the layout choice stay in the app, as in both SDKs.
  - A phone layout: speaker view with a filmstrip or swipe (Zoom), or a limited tile count (Meet 8, Daily 3).
- **Nice to have:**
  - Several pins or spotlights (Zoom up to 9, Meet up to 6 pins or 3 host pins). One of each is enough at first.
  - Speaker view options "Hide self view" and "Hide tiles without video" (Zoom, Meet).
  - "Show me as active speaker" for yourself (Zoom setting).
  - Spotlight in recordings and live streams. Recording doesn't exist yet; this ties to the recording-layouts gap.
  - Side-by-side controls for screen share (Zoom).
  - A tile-count slider (Meet).
- **Leave out:**
  - Multi-speaker view (Zoom only, desktop only).
  - Immersive view (Zoom only).
  - Dynamic face cropping (Meet only, needs AI framing).
  - Follow Host's Video Order (Zoom only, and DMeet has no custom gallery order to follow).
  - Pin limits for large meetings (Zoom's 500 and 1,000 thresholds are above the 500-participant cap DMeet allows). Revisit with paging.

### Sources

- Daily: [Prebuilt announcement](https://www.daily.co/blog/announcing-the-new-daily-prebuilt-for-developers/)
- Daily: [DailyCallOptions](https://docs.daily.co/reference/daily-js/daily-iframe-class/properties)
- Daily: [Customize Daily Prebuilt](https://docs.daily.co/docs/prebuilt/customizing-daily-prebuilt)
- Daily: [setActiveSpeakerMode()](https://docs.daily.co/reference/daily-js/instance-methods/set-active-speaker-mode)
- Daily: [activeSpeakerMode()](https://docs.daily.co/reference/daily-js/instance-methods/active-speaker-mode)
- Daily: [Participant events](https://docs.daily.co/reference/daily-js/events/participant-events)
- Daily: [useActiveSpeakerId](https://docs.daily.co/reference/daily-react/use-active-speaker-id)
- Daily: [Best practices to scale large experiences](https://docs.daily.co/docs/guides/scaling-calls/best-practices-to-scale-large-experiences)
- Daily: [DailyStreamingLayoutConfig](https://docs.daily.co/reference/daily-js/types/daily-streaming-layout-config)
- Daily: [Highlight the active speaker (blog)](https://www.daily.co/blog/highlight-the-active-speaker-on-a-video-call)
- Zoom: [Adjusting your video layout](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063672)
- Zoom: [Pinning participant videos](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065767)
- Zoom: [Spotlighting participants' videos](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0066300)
- Zoom: [Adjusting recording video layouts](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062314)
- Zoom: [Setting a custom gallery view order](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064618)
- Zoom: [Community: spotlight persistence](https://community.zoom.com/t5/Zoom-Meetings/How-to-spotlight-host-for-everyone-even-with-only-one/m-p/234772) (user reports, not official)
- Zoom: [Video SDK web Stream reference](https://marketplacefront.zoom.us/sdk/custom/web/modules/Stream.html)
- Zoom: [Video SDK web audio](https://developers.zoom.us/docs/video-sdk/web/audio/)
- Zoom: [Video SDK web cloud recording](https://developers.zoom.us/docs/video-sdk/web/recording/)
- Zoom: [Video SDK Twilio migration (web)](https://developers.zoom.us/docs/video-sdk/twilio/web/)
- Zoom: [Video SDK Windows spotlight](https://developers.zoom.us/docs/video-sdk/windows/video/spotlight/)
- Google: [Learn how to view people in Google Meet](https://support.google.com/meet/answer/9292748?hl=en)
- Google: [Learn how to view people in Google Meet (Android)](https://support.google.com/meet/answer/9292748?hl=en&co=GENIE.Platform%3DAndroid)
- Google: [Pin or mute Google Meet participants (computer)](https://support.google.com/meet/answer/7501121?co=GENIE.Platform%3DDesktop&hl=en)
- Google: [Pin or mute Google Meet participants (Android)](https://support.google.com/meet/answer/7501121?hl=en&co=GENIE.Platform%3DAndroid)
- Google: [Workspace Updates: hosts can pin multiple tiles for everyone (2024)](https://workspaceupdates.googleblog.com/2024/02/pin-multiple-tiles-for-meeting-participants-google-meet.html)
- Google: [Workspace Updates: dynamic layouts (2025)](https://workspaceupdates.googleblog.com/2025/03/dynamic-layouts-for-google-meet.html?hl=en)

## Design

### Summary

- **Spotlight** is meeting state on the DMeet server. It is a list of participant ids in `MeetingInfo.spotlight`, so the existing `meeting-updated` event, the join result and the reconnect snapshot all carry it. Two new host and co-host requests change it: `set-spotlight` and `clear-spotlight`. The list can hold several ids, but the server caps it at 1 for now.
- **Pin and the layout choice** are client only. Pins go in `useRoomUi` and the layout choice (`auto` / `gallery` / `speaker`) in `usePreferences`, which is persisted. Both live in `@dmeet/shared`.
- **One pure function**, `stageLayout()` in `@dmeet/shared`, decides what goes on the main tile and what goes in the filmstrip. Its order is: pin, then screen share, then spotlight, then the held active speaker. A pure reducer, `nextStageSpeaker()`, supplies the speaker. It skips yourself, needs 500 ms of speech before switching and keeps each speaker for at least 2 s.
- **Video quality:** the big tile asks for `high` through the existing `useVideoQualityHint`. We also add `setVideoQuality('*', 'low')`, a default for everyone, as in Daily's `'*'`. Without it, cameras with no tile on screen arrive at the top layer, which stops working at 500 people.

### Where it lives

| Part | Where | Packages |
|---|---|---|
| Spotlight (who, permission, lifetime) | Live meeting, over WebSocket, in the DMeet server's memory | `packages/core/src/protocol.ts`, `middleware/src/signaling/handlers.ts`, `middleware/src/meetings/meeting.ts`, `packages/core/src/meeting.ts`, `packages/react` |
| Default receive quality (`'*'`) | Live meeting + media (one StreamHub `configure` per change) | protocol, `middleware/src/meetings/{meeting,participant}.ts`, `packages/core/src/meeting.ts` |
| Pin, layout choice, held speaker, precedence | Client only, shared logic | `packages/shared` (stores, `lib/stage-layout.ts`, `lib/stage-speaker.ts`, hooks) |
| Tiles, menus, layout switch, phone layout | Client only, web UI | `apps/web/src/features/meeting/components/room/*`, `panels/ParticipantRow.tsx` |
| Text | i18n | `packages/i18n/src/locales/{en,ar}.json` |
| Insights record of spotlight changes | Valkey event queue, then the worker | `packages/contracts/src/rtc.ts` (one new event type). No API or database schema change |

No REST, no migration and no StreamHub change. The DMeet server keeps away from the database, because spotlight is in memory like `locked` (`middleware/src/meetings/meeting.ts:67`). The apps keep away from StreamHub: quality goes through `set-video-quality` (`meeting.ts:729`).

### Interfaces

**Protocol (`packages/core/src/protocol.ts`)**

```ts
export interface MeetingInfo {
  // …existing fields (protocol.ts:48-57)
  /**
   * Participant ids a host or co-host spotlighted for everyone, oldest first (at most 1 today; more later).
   * Can name someone whose connection dropped: show them again when they're back. Absent from older servers: treat as [].
   */
  spotlight?: string[];
}

// Requests, in the "Host and co-host only" block (protocol.ts:274)
'set-spotlight': { params: { participantId: string; on: boolean }; result: Record<string, never> };
'clear-spotlight': { params: Record<string, never>; result: Record<string, never> };

// set-video-quality (protocol.ts:269): participantId may be '*' = the default for everyone you haven't asked about.
```

- **No new event.** Spotlight changes go out as `meeting-updated` (`protocol.ts:302`), as `setLocked` already does (`meeting.ts:903-907`).
- **Why per-id `on/off` and not "replace the list":** two hosts acting at once merge per person instead of overwriting each other, and repeating a request is harmless.
- **`on: true` when the list is full:** the oldest entry is dropped. With a cap of 1, a new spotlight replaces the current one, as Meet does when someone is at their pin limit.
- **No new error codes.** The server uses the existing `forbidden`, `not-found`, `invalid-request` and `rate-limited` (`protocol.ts:138-155`), so no new `errors.*` keys are needed.

**Server (`middleware`)**

- **`handlers.ts`:**
  - Schemas: `'set-spotlight': z.object({ participantId: id, on: z.boolean() })` and `'clear-spotlight': empty`.
  - Both handlers use `moderator: true`, through the same check as the other host actions (`handlers.ts:217-219`).
  - `set-video-quality` keeps `participantId: id`, which already accepts `'*'` (`handlers.ts:12,94`).
- **`meeting.ts`:**
  - Add `const MAX_SPOTLIGHT = 1` and `private spotlight: string[] = []`.
  - `info()` (`meeting.ts:103-112`) adds `spotlight: [...this.spotlight]`. The join result picks this up through `meeting: this.info()` (`meeting.ts:321`).
  - `setSpotlight(by, targetId, on)`:
    - `on`: calls `this.target(targetId)`, which gives `not-found` for anyone not in the meeting (`meeting.ts:1058-1062`). If the person is already in the list, nothing happens. Otherwise they are pushed, and the oldest entry is shifted out above `MAX_SPOTLIGHT`.
    - `off`: removes the person if they're in the list, with no error if they aren't.
    - Either way it broadcasts `meeting-updated` only when the list changed, and records `meeting.spotlight_changed`.
  - `clearSpotlight(by)` works the same way for the whole list.
  - `private dropSpotlight(id)` removes an id and broadcasts if it was there. It is called:
    - in `removeParticipant` when `!resumable` (`meeting.ts:476-505`). This covers left, removed, and the away timer running out (`markAway` → `removeParticipant(…, false)`, `meeting.ts:351-354`).
    - in the resumable seat's timer (`meeting.ts:494-499`).
  - It is **not** called in `markAway` (`meeting.ts:346`) or when the resumable seat opens, so the 30-second window keeps the spotlight.
  - The broadcast on removal matters. A signed-in user who comes back later gets the **same participant id** (`meeting.ts:223-225`). Without the broadcast, clients holding a stale list would spotlight them again.
- **`setVideoQuality(p, '*', q)`:**
  - Store it as `p.defaultQuality`, then send **one** subscriber `configure` with a `streams` array covering every subscribed camera that has no wish of its own (the call shape at `meeting.ts:744` already takes an array).
  - `applySubscribedStreams` (`meeting.ts:710-721`) applies `defaultQuality` to newly subscribed cameras that have no wish.
  - This is needed because StreamHub's video-room plugin starts every new simulcast subscription at `substream_target = 2`, the top layer (StreamHub plugin source, `streamhub/src/plugins/`, the video-room plugin at about line 3329). So a camera without a hint arrives at `h`, which is 650 kbps (`packages/core/src/media/publisher.ts:175`).
- **`contracts/src/rtc.ts`:** add `'meeting.spotlight_changed'` next to `'meeting.locked'` (`rtc.ts:35`). Data is `{ participantIds, action: 'on' | 'off' | 'clear' }`; `participantId` is who did it and `targetParticipantId` is who it was about.
- **`rate-limit.ts`:** add both methods to `BROADCAST_LIMIT` (3 a second, burst 10; `rate-limit.ts:32`), because each one sends a message to everyone.

**SDK (`packages/core/src/meeting.ts`)**

| API | Shape | Notes |
|---|---|---|
| `meeting.spotlight` | `readonly Participant[]` (getter) | The ids from `info.spotlight` that are in the meeting right now (local or remote), in order |
| `meeting.spotlightIds` | `readonly string[]` | The raw list, which can include someone who is reconnecting |
| `spotlightParticipant(id)` | `Promise<void>` | Uses `moderate('set-spotlight', { participantId, on: true })` (`meeting.ts:781-785`). Rejects with `invalid-state`, `forbidden` or `not-found`, and `invalid-request` from an older server ("Unknown method") |
| `removeSpotlight(id)` | `Promise<void>` | `on: false` |
| `clearSpotlight()` | `Promise<void>` | `clear-spotlight` |
| `spotlightChanged` event | `{ participantIds: string[]; participants: Participant[] }` | Fires when `info.spotlight` changes, on `meeting-updated` **and** in `onJoined` (`meeting.ts:516-523`), compared with the list before. A change missed during a reconnect comes from the snapshot, which is how the rest of the reconnect logic catches up (`meeting.ts:545-553`) |
| `setVideoQuality('*', q)` | `Promise<void>` | Sets the default for everyone you haven't asked about |

Details for `setVideoQuality('*', q)`:

- It skips the `remotes.has` check (`meeting.ts:387`).
- `sendVideoQuality` uses `wish ?? defaultWish ?? 'high'` (`meeting.ts:845`).
- `checkNetworkQuality` sends `'*'` with `min(defaultWish, cap)` and per-id requests only for explicit wishes, once a default is set. Today it sends one request per remote on each cap change (`meeting.ts:839`): 499 requests at 500 people, which would hit the 20 a second, burst 60 limit (`middleware/src/config.ts:51-52`).
- `startQualityChecks` sends `'*'` again after a reconnect (`meeting.ts:812`).

The names follow Zoom's Video SDK (`spotlightVideo` / `removeSpotlightedVideo` / `removeAllSpotlightedVideos` / `video-spotlight-change`) in DMeet's `verbParticipant` style (`muteParticipant`, `removeParticipant`). Daily has no spotlight API; `'*'` is Daily's `updateReceiveSettings` key.

**React (`packages/react`)**

- **No new store field.** `info` is already mirrored (`store.ts:146`).
- Add `useSpotlight(): ParticipantView[]`, built with `useMeetingStoreShallow` from `s.info?.spotlight ?? EMPTY` mapped to `s.participants[id]`, keeping only people who are present.
- Export it from `index.ts`.

**Shared (`packages/shared`)**

`lib/stage-layout.ts` (pure, no React):

```ts
export type LayoutChoice = 'auto' | 'gallery' | 'speaker';
export type StageSource = 'camera' | 'screen';
export interface StageItem { participantId: string; source: StageSource }
export interface StageInput {
  choice: LayoutChoice;
  localId: string | null;
  order: readonly string[];          // you first, then join order (store.order)
  sharing: readonly string[];        // ids with a screenStream, join order
  withVideo: ReadonlySet<string>;    // camera on (for the fallback)
  spotlight: readonly string[];      // raw ids from info.spotlight
  pins: readonly StageItem[];        // useRoomUi; at most 1 today
  speakerId: string | null;          // held speaker from nextStageSpeaker()
  area: { width: number; height: number; gap: number; aspect: number };
  stripMax: number;                  // 25 desktop, 9 phone
}
export interface StageLayout {
  kind: 'gallery' | 'stage';
  main: (StageItem & { reason: 'pin' | 'screen' | 'spotlight' | 'speaker' }) | null;
  tiles: StageItem[];                // gallery tiles or filmstrip, already capped
  more: number;                      // people not shown ("+N" tile)
  columns: number; tileWidth: number; // gallery only (galleryLayout())
}
export function stageLayout(input: StageInput): StageLayout;
```

**The precedence rule.** The first match fills the main tile. Ids that aren't in `order` are skipped, which is how someone away or reconnecting is handled.

1. **Pin** (yours): the first pin whose person is present. A `screen` pin also needs them to still be sharing.
2. **Screen share:** if a spotlighted person is sharing, their screen; otherwise the first sharer in join order. This is today's rule (`VideoStage.tsx:48`).
3. **Spotlight:** the first spotlighted person who is present, **other than you**. Your own screen shows the speaker instead, so the person spotlighted can see the room.
4. **Layout choice:**
   - `gallery`, or `auto` when the gallery tiles would still be at least 180 css px wide (`galleryLayout()`, `gallery-layout.ts:91`): use the gallery, with no main tile.
   - Otherwise speaker view, with `speakerId` as the main tile.
   - Anyone alone always gets the gallery with `AloneCard` (`VideoStage.tsx:24-38`).

When a pin, share or spotlight fills the main tile, the layout is always `stage`, even if the choice is `gallery`. A spotlight has to reach people in gallery view.

**Filmstrip and gallery order.** The order is stable, so nothing jumps around:

- you;
- then whoever is spotlighted or pinned, if they aren't on the main tile;
- then other shared screens;
- then join order, except that the held speaker is swapped into the last visible slot when they would otherwise be hidden. Zoom also moves the active speaker onto the page you're viewing.

The filmstrip is capped at `stripMax`. The gallery is capped at **49 tiles** (Zoom and Daily's limit) and puts the speaker in the same way. The rest becomes `more`, a "+N" tile that opens the People panel. Paging is deferred.

`lib/stage-speaker.ts` (pure reducer, time passed in):

```ts
export interface SpeakerState { shownId: string | null; shownAt: number; history: string[] /* last 3, newest first */ }
export interface SpeakerInput { localId: string | null; present: ReadonlySet<string>; activeId: string | null; activeSpeaking: boolean; activeSince: number; firstWithVideo: string | null; firstRemote: string | null }
export const CONFIRM_MS = 500;   // speech needed before switching (on top of StreamHub's ~0.5 s window, audio_active_packets: 25)
export const MIN_HOLD_MS = 2000; // shortest time a speaker stays on the main tile
export function nextStageSpeaker(prev: SpeakerState, input: SpeakerInput, now: number): { state: SpeakerState; recheckAt: number | null };
```

How the reducer picks the speaker:

- **Never yourself:** `activeId === localId` is ignored (Zoom; the Daily sample).
- **The first speaker** with nobody shown yet is shown at once.
- **A new speaker** is shown once they've been speaking for `CONFIRM_MS` and the current one has been shown for `MIN_HOLD_MS`. Until then the reducer returns `recheckAt`.
- **Silence:** the last speaker stays. The SDK's `activeSpeaker` only clears when that person leaves (`packages/core/src/meeting.ts:668-671,701-704`).
- **The shown person leaves:** the newest `history` entry who is still present, then `firstWithVideo`, then `firstRemote` (the Daily sample's fallback).

Hooks and stores:

- **`hooks/use-stage-speaker.ts`:** reads `activeSpeakerId` and that one person's `speaking`, `localId` and the remote ids, all through store selectors. It runs the reducer and keeps one `setTimeout` for `recheckAt`, cleared on unmount.
- **`hooks/use-stage-layout.ts`:** gathers the store selectors, `useRoomUi` pins, the `usePreferences` layout and the held speaker, then calls `stageLayout()` in a `useMemo`. The platform passes in `area` and `stripMax`. It also calls `meeting.setVideoQuality('*', 'low')` once per join, while the meeting is joined.
- **`stores/room-ui.ts`:**
  - Add `pins: StageItem[]`, `pin(item)` (replaces the pin, because the cap is 1), `unpin(participantId)` and `clearPins`.
  - `reset()` already runs on leaving the room (`MeetingRoom.tsx:26-32`).
  - A participant who leaves with reason `left` or `removed` is unpinned. `disconnected` keeps the pin, like spotlight.
- **`stores/preferences.ts`:** add `layout: LayoutChoice` (default `'auto'`) and `setLayout`. Zustand's `persist` fills in the new field's default when it merges older saved data, so the version stays at 1 (`preferences.ts:47`).
- **`hooks/use-meeting-notifications.ts`:** on `spotlightChanged`, tell **you** with a toast when you're added ("You're spotlighted for everyone"). Nobody else gets a toast; the stage changing is the signal.

**REST and database:** none.

### Permissions and security

- **Who can spotlight:** hosts and co-hosts, checked on the server by `moderator: true` (`handlers.ts:217`). The role is read on every request, so someone demoted loses the right at once. The SDK checks too (`moderate()`), but only to fail fast.
- **What the server accepts:**
  - Who can be spotlighted: only people in the meeting, not waiting-room ids (`target()` uses `participants`). Hosts can spotlight themselves.
  - The id is at most 64 characters (`handlers.ts:12`). The list is capped by `MAX_SPOTLIGHT` on the server, whatever the client sends.
- **Rate:**
  - The per-connection bucket (20 a second, `config.ts:51`) applies, plus `BROADCAST_LIMIT` (3 a second, burst 10).
  - Flooding past that closes the connection (`client-connection.ts:133-150`).
  - Worst case for one host flooding a 500-person meeting: 3 changes a second, so 1,500 messages a second of about 300 bytes, which is bounded.
- **What a malicious client could try:**
  - A participant sending `set-spotlight` gets `forbidden`.
  - Spotlighting a made-up id gets `not-found`.
  - Removing a spotlight that doesn't exist is a no-op.
  - Sending `'*'` quality only changes what *you* receive.
  - A modified client can ignore the spotlight in its own UI. That's acceptable, because spotlight is a layout hint, not access control.
- **Pin and layout** are local and private. The server never learns them.
- **Privacy and retention:**
  - Spotlight state lives in memory only and is gone when the meeting object goes.
  - The `meeting.spotlight_changed` Insights event stores ids only (no names) and follows the existing rtc events retention.
  - The layout choice is stored on the device (`dmeet.preferences`).

### Scaling

| | 2 people | 50 people | 500 people (max allowed, `contracts/src/settings.ts:30`) | Several DMeet servers |
|---|---|---|---|---|
| Spotlight fan-out | 1 request → 2 `meeting-updated` | 50 messages, O(n) per change | 500 messages, about 150 KB per change; human-rate and capped at 3 a second per host | Each meeting lives in one process today (`registry.ts`). Spotlight sits on the `Meeting` object, so it goes wherever the meeting goes. Nothing crosses servers |
| Speaker view (selection) | Client only: 0 messages | 0 | 0. It reads the `speaking` broadcast that already exists (O(n) per talk start/stop, `meeting.ts:773-783`) | Same |
| Quality requests per speaker switch | 0 to 2 per viewer | about 2 per viewer = about 100 at the server, at most once per `MIN_HOLD_MS` | about 1,000 per switch; with the 2 s hold, at most about 500 a second to the server and StreamHub. **The heaviest new load: measure it** | Per process |
| StreamHub | No new handles and no renegotiation: a layer switch is a `configure` on the existing subscriber handle | Same; one batched `configure` for `'*'` at join | Same | Same |
| Downlink per viewer, simulcast on | 1 × h (650 kbps) | 1 × h + 49 × l (100 kbps) ≈ 5.5 Mbps | 1 × h + up to 99 × l ≈ 10.5 Mbps, because the room allows 100 publishers (`meeting.ts:1021`) and **everyone subscribes to every stream** (`meeting.ts:579-595`) | Same |
| Downlink without simulcast (today's web default, `VITE_DMEET_SIMULCAST` off) | Full stream | 49 × full, whatever the layout | Not workable, in any layout | Same |
| State on restart | In memory: a restart of the DMeet server ends the meeting object, clients rejoin a fresh one, and the spotlight is lost (as are lock and chat). The 30 s seat keeps it across one person's drop | Same | Same | Same |
| Client CPU | 2 videos | Speaker view: 1 large + up to 25 small (desktop) or 9 (phone) rendered | Same as at 50 people: the caps hold the DOM and decoding work steady. Forced gallery: 49 tiles | |

Deferred, and why:

- **"Last-N", meaning unsubscribing from video you can't see.** It's the real fix for 500 people, but it needs a wanted set per subscriber in `syncSubscriptions` and an SDP renegotiation for each change (scroll, speaker). That's a separate feature for every layout, not just speaker view.
- **Moving meeting state into Valkey** goes with the open decision on several servers (`docs/plan.md:215`).

Hot paths:

- None per packet or per frame.
- The speaker reducer runs once per `speaking` event, in constant time.
- `stageLayout()` is O(n) for each change in the store keys it uses: ids, sharers, who has video, spotlight, pins and the held speaker. It doesn't re-run on speaking rings.

### Client performance

- **Re-renders:**
  - Today `VideoStage` uses `useParticipants()` (`VideoStage.tsx:15`). Every speaking toggle makes a new `ParticipantView` (`store.ts:114-127`), which re-renders the whole stage and all of its tiles. At 500 people that's real work.
  - New shape: `useStageLayout` selects only ids, sharers and who has video (shallow), and each tile is `memo`'d. Each tile reads its own participant with `useParticipant(id)` (`hooks.ts:33`), so a speaking ring re-renders one tile.
- **Bundle:** no new dependencies, only a few KB of shared logic and components, so nothing needs lazy loading.
- **Phones:**
  - The filmstrip is capped at 9, and each tile is about 200 css px wide, which asks for `l`.
  - Only the main tile decodes `h`, and on a 390 px screen at DPR 3 that's `high` (`video-quality.ts:81-86`). That's intended for the one big tile.
- **Memory:** at most 26 `<video>` elements in speaker view (49 + 1 in gallery), whatever the meeting size.
- **React Native:**
  - `stage-layout.ts`, `stage-speaker.ts`, the hooks and the stores have no DOM.
  - The platform measures the area itself (`useElementSize` on web, `onLayout` on RN) and passes it in, like `useVideoQualityHint` (`use-video-quality-hint.ts:65`).
  - The SDK additions are ES2020 with no dependencies.

### Failure modes

- **A spotlighted person drops (30 s seat).**
  - If they're marked away (`markAway`, `meeting.ts:346`), they stay in `participants` with `reconnecting: true`, the spotlight stays, and the main tile shows their frozen video with the "Reconnecting…" overlay (`ParticipantTile.tsx:53-60`).
  - If they're in the resumable seat (`meeting.ts:493-500`), others get `participant-left`. The id stays in the spotlight list, `stageLayout()` skips them and falls through to the speaker, and they come back on the main tile when they rejoin with the same id.
  - When the seat expires, `dropSpotlight` broadcasts the removal.
- **A host reconnects partway through:**
  - Their resume join result includes `meeting.spotlight` (`resumeInPlace` → `joinedResult`, `meeting.ts:392`).
  - The SDK compares it with what it had in `onJoined` and fires `spotlightChanged` if it changed while they were away.
  - Pins and layout are local and survive, because `useRoomUi` isn't reset by a reconnect, only by leaving the room.
- **A late joiner** gets `meeting.spotlight` in `JoinedResult.meeting`. People let in from the waiting room get it the same way, through the `admitted` event (`meeting.ts:923`).
- **The host who set it leaves:** the spotlight stays. It's meeting state, as on Zoom. `ensureHost` promotes someone (`meeting.ts:1085-1096`), who can remove it.
- **Two hosts at once:**
  - The `Meeting` object handles one request at a time.
  - With a cap of 1, the last `on` wins. An `off` from a stale screen is a no-op if the person is already gone.
  - Everyone converges on the final `meeting-updated`.
- **Pinned or spotlighted person stops sharing or turns the camera off:**
  - A screen pin no longer matches, so the next rule applies.
  - A camera pin or spotlight shows their avatar on the main tile. Spotlight doesn't require a camera.
- **StreamHub is down:** meetings are reset today (`registry.ts` `resetAll`), and spotlight goes with them. A failed quality `configure` is logged at debug level and ignored (`meeting.ts:745-747`), so the layout still works.
- **Valkey is down:** the Insights event is lost or buffered, as for every `record()`. Spotlight itself doesn't touch Valkey.
- **Older SDK, newer server:**
  - `MeetingInfo.spotlight` is just an extra field. The old SDK keeps the object as it is (`meeting.ts:676`) and has no `default:` case for unknown events (`meeting.ts:649-742`).
  - Old apps keep their own layout; they don't show the spotlight. That's acceptable, and Meet's mobile apps behave the same way.
  - The plain-JS reference app (`frontend`) is in the same position.
- **Newer SDK, older server:**
  - `spotlight` is absent and treated as `[]`.
  - `set-spotlight` rejects with `invalid-request` ("Unknown method", `handlers.ts:198`). The web UI shows the spotlight item only when `info.spotlight !== undefined`, which signals that the server supports it.
  - `setVideoQuality('*')` gets `not-found` from `target('*')`, and the hook ignores the error.

### Options considered (and the recommendation)

**Spotlight transport**

| Option | Complexity | Scale | Notes |
|---|---|---|---|
| **A. `MeetingInfo.spotlight` + `meeting-updated` (recommended)** | Lowest: the snapshot, resume and late-join paths already carry `info()` | O(n) per change | The broadcast doesn't say who did it. The Insights event records that, and the UI doesn't need it in v1 |
| B. A separate `spotlight-updated { participantIds, byId }` event plus a `spotlight` field in `JoinedResult` | Medium: a second state path to keep in step on resume | Same | Allows a "Host spotlighted X" toast. Can be added later without breaking anything |
| C. Clients broadcast it themselves, as apps on Daily do with `sendAppMessage` | Low | Same | No server permission check, and late joiners don't see it: **rejected** (CLAUDE.md: permission checks on the server) |

**Big tile quality at 500 people**

| Option | Complexity | Scale | Notes |
|---|---|---|---|
| 1. Hints per tile only (today) | None | Fails: cameras with no tile get layer `h` (StreamHub's default), and moving every hidden camera to `low` would need one request each, over the rate limit | — |
| **2. A `'*'` default + filmstrip and gallery caps (recommended)** | Small: one branch on the server, three SDK lines, a constant in shared | One batched StreamHub `configure` per change | Daily's documented pattern |
| 3. Last-N subscriptions | High: renegotiation per change, and a new subscription model | Best | Deferred, as its own feature for every layout |

**Where pins go:** in `useRoomUi` in `@dmeet/shared` (recommended, because React Native needs it), or in component state in the web app (rejected, because it would be lost between components and not shared).

**Recommendation:** A + 2. It's the smallest change that holds at 500 people and on several servers. It adds three requests (`set-spotlight`, `clear-spotlight`, `set-video-quality '*'`) and no events, keeps all layout logic in one tested pure function, and leaves room for more spotlights or pins later by raising one constant.

### Build plan

Following CLAUDE.md's layer order (there's no REST part):

1. **Contracts:** add `'meeting.spotlight_changed'` to `packages/contracts/src/rtc.ts`. Check that `services/worker/src/ingest.ts` stores it as a generic event.
2. **Protocol:** `packages/core/src/protocol.ts` gets `MeetingInfo.spotlight?`, `set-spotlight`, `clear-spotlight`, and a doc note that `'*'` works in `set-video-quality`.
3. **Server:**
   - `middleware/src/signaling/handlers.ts`: schemas and moderator handlers.
   - `middleware/src/signaling/rate-limit.ts`: add both methods to `BROADCAST_LIMIT`.
   - `middleware/src/meetings/meeting.ts`: the spotlight list, `info()`, `setSpotlight`, `clearSpotlight`, `dropSpotlight` in `removeParticipant` and the resumable timer, and the `'*'` branch in `setVideoQuality` and `applySubscribedStreams`.
   - `middleware/src/meetings/participant.ts`: `defaultQuality`.
   - The file is at 1,120 lines, well past the 400-line guideline. Put the spotlight methods in a small `meetings/spotlight.ts` helper class owned by `Meeting`.
4. **SDK:** `packages/core/src/meeting.ts` gets `spotlight`, `spotlightIds`, `spotlightParticipant`, `removeSpotlight`, `clearSpotlight`, `spotlightChanged` (on `meeting-updated` and in `onJoined`) and the `'*'` default in `setVideoQuality`, `sendVideoQuality`, `checkNetworkQuality` and `startQualityChecks`. Update `packages/core/README.md` and `CHANGELOG.md` (a minor version).
5. **React store:** add `useSpotlight()` in `packages/react/src/hooks.ts` and export it from `index.ts`.
6. **Shared:**
   - `packages/shared/src/lib/stage-layout.ts` and `lib/stage-speaker.ts`.
   - `hooks/use-stage-speaker.ts` and `hooks/use-stage-layout.ts`.
   - `stores/room-ui.ts` (pins) and `stores/preferences.ts` (layout).
   - `hooks/use-meeting-notifications.ts` (the spotlight toast).
   - Exports in `src/index.ts`.
7. **Web:**
   - **Split `VideoStage.tsx`** into `GalleryLayout.tsx` and `StageLayout.tsx` (main tile + filmstrip; desktop side column `w-56 xl:w-64`, phone strip `h-28` below, both as today, `VideoStage.tsx:51-53`), plus `MoreTile.tsx`.
   - **`TileMenu.tsx`:** a `⋯` `IconButton` at the top end of the tile with Pin/Unpin, Spotlight for everyone and Remove spotlight. Hosts and co-hosts also see "Remove spotlight" for anyone spotlighted.
   - **`LayoutMenu.tsx`:** Auto, Gallery and Speaker, shown as `menuitemradio` with `aria-checked`.
   - **`ParticipantTile.tsx`:** `memo`, select by id, and Pinned and Spotlighted badges.
   - **`ControlBar.tsx`:** a desktop "Layout" button in the right cluster (`ControlBar.tsx:125-152`), and a "Layout" item in the phone More menu (`ControlBar.tsx:84-118`) that opens the same choices.
   - **`panels/ParticipantRow.tsx`:** the `⋯` menu is shown for **everyone** (today it's moderators only, `ParticipantRow.tsx:102`), with Pin for all and the moderator items below a separator.
   - **`ScreenShareTile.tsx`:** add the tile menu, so a presentation can be pinned.
8. **i18n:** `en.json` and `ar.json` (below).
9. **Docs:**
   - `docs/features.md`: three ticks under "In the call".
   - `docs/plan.md`: Status, the Decisions log (spotlight is meeting state in `MeetingInfo`, cap 1, the precedence rule, `'*'` default quality) and a deferred item for Last-N and gallery paging.
   - Update `apps/web/CLAUDE.md`'s data-testid list.

**i18n keys (en / ar)**

| Key | en | ar |
|---|---|---|
| `room.tileActions` | More options for {{name}} | خيارات أخرى لـ {{name}} |
| `room.pin` | Pin | تثبيت |
| `room.unpin` | Unpin | إلغاء التثبيت |
| `room.pinned` | Pinned | مثبّت |
| `room.spotlight` | Spotlight for everyone | إبراز للجميع |
| `room.removeSpotlight` | Remove spotlight | إلغاء الإبراز |
| `room.spotlighted` | Spotlighted | مُبرَز |
| `room.more_*` (plural) | +{{count}} more | +{{count}} آخرون (Arabic needs `_zero/_one/_two/_few/_many/_other`) |
| `controls.layout` | Layout | التخطيط |
| `layout.auto` / `layout.gallery` / `layout.speaker` | Auto / Gallery / Speaker | تلقائي / شبكة / المتحدث |
| `layout.autoHint` | Speaker view when tiles get small | عرض المتحدث عندما تصغر المربعات |
| `notify.youSpotlighted` | You're spotlighted for everyone | أنت مُبرَز للجميع الآن |

**Accessibility:**

- The tile `⋯` button is a real button in the tab order. It shows on hover and on `group-focus-within`, and always shows on coarse pointers.
- The label `room.tileActions` gives the name.
- The menu uses the existing `Popover` + `Menu` (`role="menu"`, `Menu.tsx:9`). `Menu` has no arrow-key handling today, so Tab works. Adding arrow keys to `Menu` is an improvement to the primitive and optional here.
- Check that Escape closes the menu and focus goes back to the trigger.
- Badges use `role="img"` with `aria-label`, like the raised hand (`ParticipantTile.tsx:63-66`).
- When the main tile changes, announce nothing; it would be noise for screen readers. Only spotlighting you gets a toast.

**data-testids:**

| Area | Test ids |
|---|---|
| Stage | `stage-main` (with `data-participant` and `data-reason`), `stage-strip`, `strip-more` |
| Tile menu | `tile-menu`, `tile-pin`, `tile-unpin`, `tile-spotlight`, `tile-remove-spotlight` |
| Badges | `badge-pinned`, `badge-spotlighted` |
| Layout switch | `control-layout`, `layout-auto`, `layout-gallery`, `layout-speaker` |
| People panel | `row-menu` |

Keep `tile-local`, `tile-remote` and `tile-screen`.

### Test plan

**Unit tests**

- **`packages/shared/test/stage-layout.test.ts`:**
  - Alone → gallery.
  - `auto` turns into speaker view below 180 px tiles.
  - Precedence: pin > share > spotlight > speaker, with a pin on a screen whose sharing stopped.
  - Spotlight on yourself is skipped locally.
  - An absent spotlight id falls through.
  - The spotlighted sharer's screen wins among several sharers.
  - Strip order and caps, and the speaker swapped into the last visible slot.
  - Gallery capped at 49, with `more`.
  - A 2-person call in speaker view: main is the other person, the strip is you.
- **`packages/shared/test/stage-speaker.test.ts`** (fake clock):
  - The local speaker is ignored.
  - The first speaker is shown at once.
  - A switch needs 500 ms of speech and a 2 s hold, and `recheckAt` is right.
  - Silence keeps the speaker.
  - When the shown person leaves: history, then first with video, then first remote.
- **`packages/shared/test/helpers.test.ts`:**
  - `room-ui` pin replaces the pin (cap 1).
  - Unpin on `left` but not on `disconnected`.
  - `preferences.layout` defaults to `auto` when the saved data is older.
- **`middleware/test/meeting.test.ts`:**
  - Moderator only (`forbidden` for a participant, via `handleRequest`).
  - `not-found` for an unknown id or a waiting-room id.
  - Cap 1 replaces the oldest.
  - `off` and `clear` are idempotent with no broadcast.
  - The join result includes `spotlight`.
  - `meeting-updated` is broadcast on change only.
  - Cleared on leave and remove.
  - Kept through `markAway` and cleared when the away timer runs out.
  - Kept in the resumable seat and cleared when its timer expires.
  - A signed-in user who returns later with the same id is not spotlighted again.
  - A late joiner sees it.
- **`middleware/test/reconnect.test.ts`:** a resume in place returns the current spotlight.
- **`middleware/test/simulcast.test.ts`:**
  - `'*'` sends one `configure` with every camera that has no wish.
  - A new subscription gets the default.
  - An explicit wish beats the default.
- **`middleware/test/rate-limit.test.ts`:** the spotlight methods count toward `BROADCAST_LIMIT`.
- **`packages/core/test/spotlight.test.ts`** (fake WebSocket + fake WebRTC):
  - The getters.
  - `spotlightChanged` on `meeting-updated` and after a reconnect snapshot that differs.
  - `forbidden` before sending for a participant.
  - `invalid-request` from a server without the method.
  - `'*'` sent again after a reconnect.
  - A network cap change sends `'*'` instead of one request per remote.
- **`packages/react/test/store.test.ts`:** `useSpotlight` selector, filtering out absent ids.

**Browser test (`tests/e2e/web.test.mjs`)**, after the chat step and before screen share, with Ashok (host), Priya and Ravi:

1. Priya opens `control-layout` → `layout-speaker`. Check that `stage-main` exists, its `data-participant` isn't Priya, and `tile-local` is in `stage-strip`.
2. Priya opens Ravi's `tile-menu` → `tile-pin`. Check that `stage-main[data-reason=pin]` is Ravi. Then `tile-unpin` puts it back to `speaker`.
3. Ashok opens Ravi's `row-menu` in People → `tile-spotlight`.
   - Ravi gets the toast.
   - Priya, now in gallery view, gets `stage-main[data-reason=spotlight]` = Ravi, with `badge-spotlighted`.
   - Ravi's own main tile isn't Ravi.
4. Priya runs `window.meeting.spotlightParticipant(<Ashok id>)` (`?debug=true`). It rejects with `forbidden`.
5. Reuse the existing reconnect step (about line 280): after Ravi's socket drops and comes back, Priya still sees Ravi spotlighted.
6. Priya reloads the page and rejoins as a late joiner. She sees the spotlight, and `localStorage['dmeet.preferences']` keeps `layout: "gallery"`.
7. Ashok → `tile-remove-spotlight`, and the stage goes back to the gallery.
8. Screenshots of speaker view and the open tile menu, at 390×844 in Arabic and dark, and at desktop in English and light. axe passes on both.
9. With `VITE_DMEET_SIMULCAST` on, check that Priya's `stage-main` video reaches more than 640 px width and a strip tile stays at 320 px or less (the same method as the simulcast check at about line 194).

**Performance, to measure**

- Time from a speaker change to a sharp main tile: the `videoWidth` jump on `stage-main`. Target under 1.5 s after the 2 s hold.
- `set-video-quality` requests per speaker switch, from the server's `requests{method}` metric. Expect about 2 per viewer.
- `VideoStage` and tile renders per `speaking` event with 50 people (React Profiler, or a render counter in a debug build). Target: only the speaking tile re-renders.
- Downlink per viewer in speaker view at 10 and 50 people, with simulcast on, from `quality.sample` telemetry.
- CPU on a mid-range phone, speaker view compared with gallery at 9 people.
- Size of the main web bundle before and after (`check.sh`).

### Open questions

Each question has a proposed default, used unless you say otherwise.

1. **Default layout.** Proposed: `auto`, which shows the gallery until tiles would be narrower than 180 px and speaker view after that, remembered per device. Why: it keeps today's behaviour for small calls and changes by itself for big ones. The alternative is `speaker` (Daily's default) or `gallery` (today's).
2. **How many spotlights.** Proposed: the server caps it at 1 (`MAX_SPOTLIGHT`), and the list shape allows more later (Meet 3, Zoom 9) with no protocol change. A new spotlight replaces the current one.
3. **How many pins.** Proposed: 1 per person, stored as a list so multi-pin can come later.
4. **Pin compared with spotlight.** Proposed: your own pin beats the host's spotlight on your screen only. It's an explicit local choice, and Meet lets everyone unpin a host pin locally. The other option is that spotlight always wins (closer to Zoom's "for all participants").
5. **Screen share compared with spotlight.** Proposed: a screen share keeps the main tile, and the spotlighted camera leads the filmstrip (Zoom allows spotlight during a share). A spotlighted person who is sharing shows their screen.
6. **Spotlighting yourself.** Proposed: hosts and co-hosts can spotlight themselves. The person spotlighted sees the speaker, not themselves.
7. **The host leaves.** Proposed: the spotlight stays until someone removes it, or the person leaves for good (after the 30 s seat).
8. **Can a participant remove their own spotlight?** Proposed: no in v1, moderators only (Zoom allows it). This is a one-line rule change later.
9. **Camera off.** Proposed: spotlight and pin don't need a camera, and the avatar shows on the main tile. Zoom requires video on.
10. **Who is told.** Proposed: only the person spotlighted gets a toast. Nobody gets "Host spotlighted X".
11. **Speaker timing.** Proposed: 500 ms of speech before switching and at least 2 s on screen (Zoom waits more than 1 s). "Show me as active speaker" is deferred.
12. **Simulcast on by default in the web app.** It's off today. Without it, speaker view saves no bandwidth. Proposed: decide separately, but before 50-person meetings are promoted.
13. **500-person meetings.** The room allows 100 publishers, and everyone subscribes to every stream. Proposed: record "Last-N subscriptions" and gallery paging as follow-ups in `plan.md`, not part of this feature.

### Answers (2026-12-09)

The user approved the design. They answered:

- **Default layout: `gallery`, not `auto`.** People start in gallery. `auto` and `speaker` stay as choices in the Layout menu, and the choice is remembered on each device. This overrides every "default `auto`" in the Design above.
- **Spotlights: 1 at a time.** A new spotlight replaces the current one. Keep the list shape so the limit can go up later.
- **Screen share vs spotlight:** the screen share keeps the main tile, and the spotlighted camera leads the filmstrip.
- **Everything else:** the proposed defaults above stand (questions 3, 4 and 6 to 11). Questions 12 and 13 are follow-ups outside this feature.

### Built (2026-12-09)

Built as designed, with the Answers applied: the default layout is `gallery` (`auto` and `speaker` are in the Layout menu), one spotlight at a time, and a screen share keeps the big tile. What differs:

- **`stageLayout()` input:** no `withVideo` field. The stand-in speaker (first remote with video, else the first remote) is picked by `nextStageSpeaker()`, so the layout function doesn't need it, and leaving it out avoids a re-run on every camera toggle. The output has an extra `alone` flag for the invite card.
- **Speaker reducer state:** two extra fields. `fallback` means the shown person is a stand-in, so the first real speaker replaces them at once. `confirmedId` keeps the turn of someone who spoke for 500 ms until the 2 s hold ends, even if they paused.
- **Caps include the "+N" cell:** 49 gallery cells and 25 or 9 filmstrip cells, "+N" included. The held speaker takes the last visible slot unless that slot is you, the spotlighted or the pinned person.
- **i18n:** `room.more` is one key ("+{{count}} more" / "+{{count}} آخرين") instead of plural forms, because the key check needs the same keys in both files and Arabic has six plural forms. Added `layout.galleryHint` and `layout.speakerHint` next to `layout.autoHint`.
- **Phone layout menu:** the three choices are a group inside the phone More menu (`control-more`), not a second menu.
- **Primitives:** `MenuItem` gained `checked` (`menuitemradio` with `aria-checked`) and `data-testid`. `Popover` returns focus to its trigger when it closes and focus would otherwise be lost. `IconButton` puts a visible badge count in its name ("Chat 1"): axe flagged the old name once the new screenshot ran with an unread chat.
- **Filmstrip tiles** show only the icon of the "Reconnecting…" label (the words stay for screen readers), because the label didn't fit.
- **Server timer tests** (away timer, resumable seat, resume in place) are in `middleware/test/reconnect.test.ts`, which runs with an 80 ms grace period, not in `meeting.test.ts`.
- **Browser test:** Priya reloads after choosing **speaker** (not gallery), so the check proves the choice is remembered rather than the default. The test's preferences seed now only fills an empty localStorage, so a reload keeps what the app saved. A fourth person (Lina, phone, Arabic, dark) joins for the phone screenshots. The desktop tile menu is opened from the keyboard, which also checks that Escape returns focus. Step 4 also sends the raw `set-spotlight` request, so the server's `forbidden` is checked too.
- **Not measured yet:** the performance items in the test plan (time to a sharp main tile, requests per speaker switch, renders per speaking event, downlink, phone CPU, bundle size before and after).
