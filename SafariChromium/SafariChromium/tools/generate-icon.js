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

const scanlines = Buffer.alloc(size * (size * 4 + 1));
for (let y = 0; y < size; y++) {
  const row = y * (size * 4 + 1);
  pixels.copy(scanlines, row + 1, y * size * 4, (y + 1) * size * 4);
}
const header = Buffer.alloc(13);
header.writeUInt32BE(size, 0);
header.writeUInt32BE(size, 4);
header[8] = 8;
header[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', header),
  pngChunk('IDAT', zlib.deflateSync(scanlines)),
  pngChunk('IEND', Buffer.alloc(0)),
]);

const directory = Buffer.alloc(22);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(1, 4);
directory[6] = 0;
directory[7] = 0;
directory.writeUInt16LE(1, 10);
directory.writeUInt16LE(32, 12);
directory.writeUInt32LE(png.length, 14);
directory.writeUInt32LE(directory.length, 18);

const output = path.join(__dirname, '..', 'assets', 'wumbu.ico');
fs.writeFileSync(output, Buffer.concat([directory, png]));
console.log(`Generated ${output}`);