const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const size = 256;
const pixels = Buffer.alloc(size * size * 4);

function insidePolygon(x, y, points) {
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const currentPoint = points[index];
    const previousPoint = points[previous];
    const crosses = (currentPoint.y > y) !== (previousPoint.y > y)
      && x < ((previousPoint.x - currentPoint.x) * (y - currentPoint.y))
        / (previousPoint.y - currentPoint.y) + currentPoint.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function setPixel(x, y, color) {
  const offset = (y * size + x) * 4;
  pixels[offset] = color[0];
  pixels[offset + 1] = color[1];
  pixels[offset + 2] = color[2];
  pixels[offset + 3] = 255;
}

const background = [
  { x: 44, y: 64 }, { x: 78, y: 64 }, { x: 106, y: 146 }, { x: 132, y: 84 },
  { x: 160, y: 84 }, { x: 188, y: 146 }, { x: 216, y: 64 }, { x: 250, y: 64 },
  { x: 202, y: 196 }, { x: 172, y: 196 }, { x: 146, y: 128 }, { x: 120, y: 196 },
  { x: 90, y: 196 },
];

for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const dx = Math.abs(x - 128) - 74;
    const dy = Math.abs(y - 128) - 74;
    const roundedSquareDistance = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
    if (roundedSquareDistance <= 36) {
      const shade = Math.round(30 + (y / size) * 30);
      setPixel(x, y, [shade, shade + 12, 72 + Math.round((y / size) * 20)]);
      if (insidePolygon(x, y, background)) setPixel(x, y, [115, 224, 219]);
    }
  }
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function resizePixels(targetSize) {
  const resized = Buffer.alloc(targetSize * targetSize * 4);
  const scale = size / targetSize;
  for (let y = 0; y < targetSize; y++) {
    const sourceY = (y + 0.5) * scale - 0.5;
    const y0 = Math.max(0, Math.floor(sourceY));
    const y1 = Math.min(size - 1, y0 + 1);
    const verticalBlend = Math.max(0, sourceY - y0);
    for (let x = 0; x < targetSize; x++) {
      const sourceX = (x + 0.5) * scale - 0.5;
      const x0 = Math.max(0, Math.floor(sourceX));
      const x1 = Math.min(size - 1, x0 + 1);
      const horizontalBlend = Math.max(0, sourceX - x0);
      const outputOffset = (y * targetSize + x) * 4;
      for (let channel = 0; channel < 4; channel++) {
        const topLeft = pixels[(y0 * size + x0) * 4 + channel];
        const topRight = pixels[(y0 * size + x1) * 4 + channel];
        const bottomLeft = pixels[(y1 * size + x0) * 4 + channel];
        const bottomRight = pixels[(y1 * size + x1) * 4 + channel];
        const top = topLeft + (topRight - topLeft) * horizontalBlend;
        const bottom = bottomLeft + (bottomRight - bottomLeft) * horizontalBlend;
        resized[outputOffset + channel] = Math.round(top + (bottom - top) * verticalBlend);
      }
    }
  }
  return resized;
}

function encodePng(imageSize) {
  const imagePixels = resizePixels(imageSize);
  const scanlines = Buffer.alloc(imageSize * (imageSize * 4 + 1));
  for (let y = 0; y < imageSize; y++) {
    const row = y * (imageSize * 4 + 1);
    imagePixels.copy(scanlines, row + 1, y * imageSize * 4, (y + 1) * imageSize * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(imageSize, 0);
  header.writeUInt32BE(imageSize, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(scanlines)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const iconSizes = [16, 24, 32, 48, 64, 128, 256];
const pngImages = iconSizes.map(encodePng);
const directoryHeader = Buffer.alloc(6);
directoryHeader.writeUInt16LE(1, 2);
directoryHeader.writeUInt16LE(iconSizes.length, 4);
const entries = Buffer.alloc(iconSizes.length * 16);
let imageOffset = directoryHeader.length + entries.length;
iconSizes.forEach((iconSize, index) => {
  const entryOffset = index * 16;
  entries[entryOffset] = iconSize === 256 ? 0 : iconSize;
  entries[entryOffset + 1] = iconSize === 256 ? 0 : iconSize;
  entries.writeUInt16LE(1, entryOffset + 4);
  entries.writeUInt16LE(32, entryOffset + 6);
  entries.writeUInt32LE(pngImages[index].length, entryOffset + 8);
  entries.writeUInt32LE(imageOffset, entryOffset + 12);
  imageOffset += pngImages[index].length;
});

const output = path.join(__dirname, '..', 'assets', 'wumbu.ico');
fs.writeFileSync(output, Buffer.concat([directoryHeader, entries, ...pngImages]));
console.log(`Generated ${output} with ${iconSizes.length} Windows icon sizes`);