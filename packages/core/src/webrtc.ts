import { DMeetError } from './errors.js';

/**
 * The WebRTC APIs the SDK uses. Browsers provide them globally.
 * On React Native pass them from `react-native-webrtc`
 * (or call its `registerGlobals()` once at startup).
 */
export interface WebRTCImplementation {
  RTCPeerConnection: typeof RTCPeerConnection;
  MediaStream: typeof MediaStream;
  mediaDevices: MediaDevices;
  WebSocket: typeof WebSocket;
}

export function resolveWebRTC(overrides: Partial<WebRTCImplementation> = {}): WebRTCImplementation {
  const g = globalThis as unknown as Partial<WebRTCImplementation> & { navigator?: { mediaDevices?: MediaDevices } };
  const impl = {
    RTCPeerConnection: overrides.RTCPeerConnection ?? g.RTCPeerConnection,
    MediaStream: overrides.MediaStream ?? g.MediaStream,
    mediaDevices: overrides.mediaDevices ?? g.navigator?.mediaDevices,
    WebSocket: overrides.WebSocket ?? g.WebSocket,
  };
  const missing = Object.entries(impl)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    throw new DMeetError(
      'webrtc-not-supported',
      `WebRTC is not available here (missing ${missing.join(', ')}). ` +
        'In a browser, serve the page over https or localhost. On React Native, pass `webrtc` from react-native-webrtc.',
    );
  }
  return impl as WebRTCImplementation;
}

/** True when this environment can run DMeet without extra setup. */
export function isWebRTCSupported(): boolean {
  try {
    resolveWebRTC();
    return true;
  } catch {
    return false;
  }
}
