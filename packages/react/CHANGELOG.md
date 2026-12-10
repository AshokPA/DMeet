# Changelog: @dmeet/react

This package follows [semantic versioning](https://semver.org): a change that can break an app that uses it gets a new major version.

## Unreleased

### Added

- `useLocalMedia()` also returns `canShareScreen` (as `meeting.canShareScreen`), for turning off a Present button when only hosts may share.
- `useSpotlight()`: the people a host spotlighted for everyone who are in the meeting now (needs @dmeet/core with spotlight). `selectSpotlight(state)` is the same as a store selector.

## 0.1.0

- First version: `DMeetProvider`, `MeetingProvider`, the meeting store and hooks (`useParticipants`, `useMeetingSession`, `useChatMessages` and more). Works on React Native.
