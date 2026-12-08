/* DMeet client settings (loaded before the app). */
/* eslint-disable no-unused-vars */

// The DMeet server, over WebSocket only. The browser never talks to the media server directly.
var server = (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.hostname + ':4000';

// STUN/TURN servers. null = use the ones the DMeet server provides.
var iceServers = null;
