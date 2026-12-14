# Changelog: @dmeet/react

This package follows [semantic versioning](https://semver.org): a change that can break an app that uses it gets a new major version.

## Unreleased

### Added

- `useLocalMedia()` also returns `canShareScreen` (as `meeting.canShareScreen`), for turning off a Present button when only hosts may share.
- `useSpotlight()`: the people a host spotlighted for everyone who are in the meeting now (needs @dmeet/core with spotlight). `selectSpotlight(state)` is the same as a store selector.
- Host controls (needs @dmeet/core 0.3.0): `useLocalMedia()` also returns `canUnmute`, `canChat` and `canReact` (the same rules as the SDK); `useMeetingFeatures()` (what participants may do, with defaults for older servers); `useBlockedParticipants()` (hosts and co-hosts) and the store's `blocked`; `useRaisedHandCount()`, a number that re-renders only when the count changes. `ParticipantView.unmuteAllowed`. `selectLocalMedia` and `selectRaisedHandCount` are the store selectors.
- `useVideoEffect()` and the store's `videoEffect`: your camera's background effect (needs @dmeet/core 0.3.0), updated on `videoEffectChanged`, including when a failure resets it to `none`. The peer range for @dmeet/core now includes 0.3.

### Changed

- Participant changes are committed to the store together, a microtask after the SDK event: a "Mute all" for 499 people (or a burst of speaking changes) is one store update and one re-render, not one per person. Code that reads the store synchronously right after a `participantUpdated` event sees the change one microtask later.

## 0.1.0

- First version: `DMeetProvider`, `MeetingProvider`, the meeting store and hooks (`useParticipants`, `useMeetingSession`, `useChatMessages` and more). Works on React Native.
