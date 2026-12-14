import type { ToWorker } from '../protocol';
import type { FramePipeline } from './insertable';

type Post = (msg: ToWorker, transfer: Transferable[]) => void;

/**
 * The fallback for browsers without insertable streams (Firefox, Safari): the camera plays in a hidden
 * video element; on each tick of the worker's clock (not throttled in a hidden tab, unlike the page's
 * timers) the page sends one bitmap, and the worker draws the result on a canvas the page captures.
 */
export class CanvasPipeline implements FramePipeline {
  private readonly video: HTMLVideoElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly offscreen: OffscreenCanvas;
  readonly output: MediaStreamTrack;
  private grabbing = false;
  private stopped = false;

  constructor(
    input: MediaStreamTrack,
    private readonly fps = 30,
  ) {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 720;
    this.offscreen = this.canvas.transferControlToOffscreen();
    const track = this.canvas.captureStream(fps).getVideoTracks()[0];
    if (!track) throw new Error('canvas capture gave no track');
    this.output = track;
    this.play(input);
  }

  start() {
    return { fields: { canvas: this.offscreen, fps: this.fps }, transfer: [this.offscreen] as Transferable[] };
  }

  setInput(track: MediaStreamTrack): void {
    this.play(track);
  }

  tick(session: number, post: Post): void {
    const video = this.video;
    if (this.grabbing || this.stopped || video.readyState < 2 || video.videoWidth < 4) return;
    this.grabbing = true;
    createImageBitmap(video)
      .then((bitmap) => (this.stopped ? bitmap.close() : post({ type: 'frame', session, bitmap }, [bitmap])))
      .catch(() => undefined) // a frame missed; the worker asks again
      .finally(() => (this.grabbing = false));
  }

  stop(): void {
    this.stopped = true;
    this.output.stop();
    this.video.srcObject = null;
  }

  private play(track: MediaStreamTrack): void {
    this.video.srcObject = new MediaStream([track]);
    void this.video.play().catch(() => undefined); // muted: allowed without a gesture
  }
}
