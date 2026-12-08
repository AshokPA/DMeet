/**
 * Fixed identifiers of DMeet StreamHub's wire protocol (the media server).
 * They must match the names StreamHub is built with (setup/streamhub/brand.sh),
 * and are kept here so no other file needs them.
 */

/** WebSocket subprotocol StreamHub accepts. */
export const SUBPROTOCOL = 'streamhub-protocol';

/** Key that carries the message type in every StreamHub message. */
export const TYPE_KEY = 'streamhub';

/** Id of the room (SFU) plugin that carries meeting media. */
export const ROOM_PLUGIN = 'streamhub.plugin.videoroom';
