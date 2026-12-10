import { SCREEN_SHARE_NOT_SUPPORTED } from '../error-ids.js';
import { fail, type DMeetError } from '../errors.js';
import { toMediaError } from './media-errors.js';
import type { WebRTCImplementation } from '../webrtc.js';

export interface AudioOptions {
  /** Microphone to use (from `dmeet.devices.list()`). Default: the system default. */
  deviceId?: string;
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
}

export interface VideoOptions {
  /** Camera to use (from `dmeet.devices.list()`). Takes priority over `facingMode`. */
  deviceId?: string;
  /** Mobile: 'user' = front camera, 'environment' = back camera. */
  facingMode?: 'user' | 'environment';
  /** Ideal capture size and rate. Default 1280×720 at 30 fps. */
  width?: number;
  height?: number;
  frameRate?: number;
}

export interface ScreenShareOptions {
  /** Also share the tab/system audio when the browser offers it. Default false. */
  audio?: boolean;
}

function audioConstraints(opts: AudioOptions): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    echoCancellation: opts.echoCancellation ?? true,
    noiseSuppression: opts.noiseSuppression ?? true,
    autoGainControl: opts.autoGainControl ?? true,
  };
  if (opts.deviceId) constraints.deviceId = { exact: opts.deviceId };
  return constraints;
}

function videoConstraints(opts: VideoOptions): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    width: { ideal: opts.width ?? 1280 },
    height: { ideal: opts.height ?? 720 },
    frameRate: { ideal: opts.frameRate ?? 30 },
  };
  if (opts.deviceId) constraints.deviceId = { exact: opts.deviceId };
  else if (opts.facingMode) constraints.facingMode = opts.facingMode;
  return constraints;
}

export async function captureMicrophone(impl: WebRTCImplementation, opts: AudioOptions = {}): Promise<MediaStreamTrack> {
  try {
    const stream = await impl.mediaDevices.getUserMedia({ audio: audioConstraints(opts), video: false });
    return stream.getAudioTracks()[0]!;
  } catch (err) {
    throw toMediaError(err, 'microphone');
  }
}

export async function captureCamera(impl: WebRTCImplementation, opts: VideoOptions = {}): Promise<MediaStreamTrack> {
  try {
    const stream = await impl.mediaDevices.getUserMedia({ audio: false, video: videoConstraints(opts) });
    return stream.getVideoTracks()[0]!;
  } catch (err) {
    throw toMediaError(err, 'camera');
  }
}

/**
 * Capture microphone and camera with one permission prompt. If the combined
 * request fails, each device is tried on its own so one missing device doesn't
 * block the other. Errors are returned, not thrown.
 */
export async function captureUserMedia(
  impl: WebRTCImplementation,
  audio: AudioOptions | null,
  video: VideoOptions | null,
): Promise<{ audio: MediaStreamTrack | null; video: MediaStreamTrack | null; errors: DMeetError[] }> {
  if (audio && video) {
    try {
      const stream = await impl.mediaDevices.getUserMedia({
        audio: audioConstraints(audio),
        video: videoConstraints(video),
      });
      return { audio: stream.getAudioTracks()[0] ?? null, video: stream.getVideoTracks()[0] ?? null, errors: [] };
    } catch {
      // fall through and find out which device failed
    }
  }
  const errors: DMeetError[] = [];
  let audioTrack: MediaStreamTrack | null = null;
  let videoTrack: MediaStreamTrack | null = null;
  if (audio) {
    try {
      audioTrack = await captureMicrophone(impl, audio);
    } catch (err) {
      errors.push(err as DMeetError);
    }
  }
  if (video) {
    try {
      videoTrack = await captureCamera(impl, video);
    } catch (err) {
      errors.push(err as DMeetError);
    }
  }
  return { audio: audioTrack, video: videoTrack, errors };
}

export async function captureScreen(impl: WebRTCImplementation, opts: ScreenShareOptions = {}): Promise<{ video: MediaStreamTrack; audio: MediaStreamTrack | null }> {
  const devices = impl.mediaDevices as MediaDevices & { getDisplayMedia?: MediaDevices['getDisplayMedia'] };
  if (!devices.getDisplayMedia) {
    throw fail(SCREEN_SHARE_NOT_SUPPORTED);
  }
  try {
    const stream = await devices.getDisplayMedia({ video: true, audio: opts.audio ?? false });
    return { video: stream.getVideoTracks()[0]!, audio: stream.getAudioTracks()[0] ?? null };
  } catch (err) {
    throw toMediaError(err, 'screen');
  }
}
