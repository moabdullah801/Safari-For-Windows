const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { extractCrxFile, inspectCrxFile } = require('../extension-package');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipFile(entries) {
  const localRecords = [];
  const centralRecords = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const content = Buffer.from(entry.content);
    const checksum = crc32(content);
    const local = Buffer.alloc(30 + name.length + content.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(content.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    content.copy(local, 30 + name.length);
    localRecords.push(local);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(content.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(((entry.mode || 0) << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centralRecords.push(central);
    offset += local.length;
  }

  const centralDirectory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localRecords, centralDirectory, end]);
}

function crxFile(version, zip) {
  if (version === 2) {
    const header = Buffer.alloc(16);
    header.write('Cr24', 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(1, 8);
    header.writeUInt32LE(1, 12);
    return Buffer.concat([header, Buffer.from([1, 2]), zip]);
  }
  const header = Buffer.alloc(12);
  header.write('Cr24', 0);
  header.writeUInt32LE(3, 4);
  header.writeUInt32LE(1, 8);
  return Buffer.concat([header, Buffer.from([0]), zip]);
}

async function withTemporaryDirectory(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'safari-crx-test-'));
  try {
    await callback(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('inspects and extracts CRX2 and CRX3 extension packages', async () => {
  for (const version of [2, 3]) {
    await withTemporaryDirectory(async (directory) => {
      const packagePath = path.join(directory, 'extension.crx');
      const manifest = JSON.stringify({ name: 'Test extension', version: '1.0' });
      const zip = zipFile([{ name: 'manifest.json', content: manifest }]);
      const packageBytes = crxFile(version, zip);
      fs.writeFileSync(packagePath, packageBytes);

      const inspected = await inspectCrxFile(packagePath);
      assert.equal(inspected.zipOffset, packageBytes.length - zip.length);
      assert.equal(inspected.hash, crypto.createHash('sha256').update(packageBytes).digest('hex'));

      const stagingDirectory = path.join(directory, 'staging');
      fs.mkdirSync(stagingDirectory);
      const extractedDirectory = await extractCrxFile(packagePath, inspected.zipOffset, stagingDirectory);
      assert.equal(fs.readFileSync(path.join(extractedDirectory, 'manifest.json'), 'utf8'), manifest);
    });
  }
});

test('rejects CRX archives containing traversal paths or symlinks', async () => {
  for (const entry of [
    { name: '../escaped.txt', content: 'outside' },
    { name: 'link', content: '../../escaped.txt', mode: 0o120777 },
  ]) {
    await withTemporaryDirectory(async (directory) => {
      const packagePath = path.join(directory, 'unsafe.crx');
      fs.writeFileSync(packagePath, crxFile(3, zipFile([entry])));
      const inspected = await inspectCrxFile(packagePath);
      const stagingDirectory = path.join(directory, 'staging');
      fs.mkdirSync(stagingDirectory);
      await assert.rejects(extractCrxFile(packagePath, inspected.zipOffset, stagingDirectory));
      assert.equal(fs.existsSync(path.join(directory, 'escaped.txt')), false);
    });
  }
});
