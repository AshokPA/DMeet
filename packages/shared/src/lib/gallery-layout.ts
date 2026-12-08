/**
 * Picks the number of columns that makes tiles as large as possible while
 * keeping their aspect ratio and fitting everything in the container.
 */
export function galleryLayout(count: number, width: number, height: number, gap: number, aspect: number) {
  let best = { columns: 1, tileWidth: 0 };
  if (count === 0 || width <= 0 || height <= 0) return best;
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const byWidth = (width - gap * (columns - 1)) / columns;
    const byHeight = ((height - gap * (rows - 1)) / rows) * aspect;
    const tileWidth = Math.floor(Math.min(byWidth, byHeight));
    if (tileWidth > best.tileWidth) best = { columns, tileWidth };
  }
  return best;
}
