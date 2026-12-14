/**
 * Uploaded backgrounds, kept in this browser's IndexedDB (never sent anywhere). Images are re-encoded
 * (EXIF and location data dropped) and downscaled to 1920×1080 before they're stored.
 */

export interface StoredBackground {
  id: string;
  /** The image, as the effect gets it (bytes, so no blob: fetch is needed under the CSP). */
  data: ArrayBuffer;
  /** A small preview for the picker (an object URL). */
  thumbnailUrl: string;
  createdAt: number;
}

interface Row {
  id: string;
  image: Blob;
  thumbnail: Blob;
  createdAt: number;
}

const DB = 'dmeet-backgrounds';
const STORE = 'uploads';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Object URLs for thumbnails, made once per id and freed when the image is removed. */
const thumbnails = new Map<string, string>();

/** Every stored upload, oldest first. */
export async function listBackgrounds(): Promise<StoredBackground[]> {
  if (typeof indexedDB === 'undefined') return [];
  const rows = await run<Row[]>('readonly', (store) => store.getAll() as IDBRequest<Row[]>);
  rows.sort((a, b) => a.createdAt - b.createdAt);
  return Promise.all(
    rows.map(async (row) => {
      let thumbnailUrl = thumbnails.get(row.id);
      if (!thumbnailUrl) {
        thumbnailUrl = URL.createObjectURL(row.thumbnail);
        thumbnails.set(row.id, thumbnailUrl);
      }
      return { id: row.id, data: await row.image.arrayBuffer(), thumbnailUrl, createdAt: row.createdAt };
    }),
  );
}

/** Checks, re-encodes and stores a picked image. Rejects with 30404/30405 from @dmeet/effects. */
export async function addBackground(file: File): Promise<string> {
  const { readImageFile } = await import('@dmeet/effects');
  const { blob, thumbnail } = await readImageFile(file);
  const row: Row = { id: crypto.randomUUID(), image: blob, thumbnail, createdAt: Date.now() };
  await run('readwrite', (store) => store.put(row));
  return row.id;
}

export async function removeBackground(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
  const url = thumbnails.get(id);
  if (url) URL.revokeObjectURL(url);
  thumbnails.delete(id);
}
