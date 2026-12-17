// Headless Chrome with a camera and microphone for the browser tests.
// The camera plays a video file. Chrome's built-in fake camera breaks when several browsers run at once
// (2x2 pixel video, "No camera was found"): 14 of 58 opens failed in four browsers, against 0 of 60 with a file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const WIDTH = 1280;
const HEIGHT = 720;
// Ten frames a second: without a GPU, four browsers sending 720p at 30 keep an 8-core laptop at 100%, and then
// every message (DMeet's or not) can be seconds late.
const FPS = 10;
const FRAMES = 2 * FPS; // Chrome plays the file in a loop
// Not in Git: drawn by Chrome on the first run. Change the name when the picture changes.
const CAMERA_FILE = fileURLToPath(new URL('../../../node_modules/.cache/dmeet-e2e/camera-v1.y4m', import.meta.url));

/**
 * Runs in the page: one frame as base64 I420 (all Y, then U and V at half size). A checkerboard, for the sharp
 * edges the blur checks need, with a white block moving across it. `at` is 0 to 1 through the loop.
 */
function drawFrame(width, height, at) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  for (let x = 0; x < width; x += 40) {
    for (let y = 0; y < height; y += 40) {
      ctx.fillStyle = `hsl(${(x + y) / 8} 45% ${((x + y) / 40) % 2 ? 35 : 65}%)`;
      ctx.fillRect(x, y, 40, 40);
    }
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(width / 2 - 120 + 200 * Math.sin(at * 2 * Math.PI), height / 2 - 120, 240, 240);

  const rgb = ctx.getImageData(0, 0, width, height).data;
  const pixels = width * height;
  const out = new Uint8Array(pixels * 1.5);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = rgb.subarray((y * width + x) * 4);
      out[y * width + x] = 16 + 0.257 * r + 0.504 * g + 0.098 * b;
      if (x % 2 || y % 2) continue;
      const uv = pixels + (y / 2) * (width / 2) + x / 2;
      out[uv] = 128 - 0.148 * r - 0.291 * g + 0.439 * b;
      out[uv + pixels / 4] = 128 + 0.439 * r - 0.368 * g - 0.071 * b;
    }
  }
  let binary = '';
  for (let i = 0; i < out.length; i += 0x8000) binary += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The video file the camera plays, made if it isn't there yet. */
async function makeCameraFile() {
  if (fs.existsSync(CAMERA_FILE)) return CAMERA_FILE;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
  try {
    const page = await browser.newPage();
    const frames = [];
    for (let i = 0; i < FRAMES; i++) frames.push(Buffer.from(await page.evaluate(drawFrame, WIDTH, HEIGHT, i / FRAMES), 'base64'));
    fs.mkdirSync(path.dirname(CAMERA_FILE), { recursive: true });
    // Written under another name first, so a run started at the same time never reads half a file.
    const part = `${CAMERA_FILE}.${process.pid}`;
    fs.writeFileSync(part, Buffer.concat([Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F${FPS}:1 Ip A1:1 C420\n`), ...frames.flatMap((f) => [Buffer.from('FRAME\n'), f])]));
    fs.renameSync(part, CAMERA_FILE);
  } finally {
    await browser.close();
  }
  return CAMERA_FILE;
}

let camera;
/** Made once, even when several browsers start together. */
const cameraFile = () => (camera ??= makeCameraFile());

/** A browser that grants camera and microphone by itself. `args` adds Chrome switches. */
export async function launchChrome(args = []) {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${await cameraFile()}`,
      '--autoplay-policy=no-user-gesture-required',
      ...args,
    ],
  });
}
