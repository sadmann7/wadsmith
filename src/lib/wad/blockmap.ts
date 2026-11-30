import type { Point } from "@/lib/map/types";

export const blockSize = 128;

interface BlockLine {
  start: Point;
  end: Point;
}

// Engines from Boom on read the block offsets as unsigned and build their own
// blockmap when the lump is empty, so a map whose blockmap won't fit in
// 65,535 words gets none.
export function buildBlockmap(lines: BlockLine[]): number[] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { start, end } of lines) {
    minX = Math.min(minX, start.x, end.x);
    minY = Math.min(minY, start.y, end.y);
    maxX = Math.max(maxX, start.x, end.x);
    maxY = Math.max(maxY, start.y, end.y);
  }
  const originX = minX - 8;
  const originY = minY - 8;
  const columns = Math.floor((maxX - originX) / blockSize) + 1;
  const rows = Math.floor((maxY - originY) / blockSize) + 1;

  const blocks: number[][] = Array.from({ length: columns * rows }, () => []);
  lines.forEach((line, index) => {
    const firstColumn = Math.floor(
      (Math.min(line.start.x, line.end.x) - originX) / blockSize,
    );
    const lastColumn = Math.floor(
      (Math.max(line.start.x, line.end.x) - originX) / blockSize,
    );
    const firstRow = Math.floor(
      (Math.min(line.start.y, line.end.y) - originY) / blockSize,
    );
    const lastRow = Math.floor(
      (Math.max(line.start.y, line.end.y) - originY) / blockSize,
    );
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const left = originX + column * blockSize;
        const bottom = originY + row * blockSize;
        if (
          lineTouchesBox(
            line,
            left,
            bottom,
            left + blockSize,
            bottom + blockSize,
          )
        ) {
          blocks[row * columns + column].push(index);
        }
      }
    }
  });

  const headerSize = 4 + blocks.length;
  const words: number[] = [originX, originY, columns, rows];
  const body: number[] = [];
  for (const block of blocks) {
    words.push(headerSize + body.length);
    body.push(0);
    for (const line of block) body.push(line);
    body.push(-1);
  }
  if (headerSize + body.length > blockmapWordLimit) return null;
  for (const word of body) words.push(word);
  return words;
}

export const blockmapWordLimit = 65535;

function lineTouchesBox(
  { start, end }: BlockLine,
  left: number,
  bottom: number,
  right: number,
  top: number,
) {
  if (
    Math.max(start.x, end.x) < left ||
    Math.min(start.x, end.x) > right ||
    Math.max(start.y, end.y) < bottom ||
    Math.min(start.y, end.y) > top
  ) {
    return false;
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const sides = [
    [left, bottom],
    [left, top],
    [right, bottom],
    [right, top],
  ].map(([x, y]) => Math.sign(dx * (y - start.y) - dy * (x - start.x)));
  return sides.some((side) => side >= 0) && sides.some((side) => side <= 0);
}
