const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const yauzl = require('yauzl');

const MAX_CRX_FILE_SIZE = 256 * 1024 * 1024;
const MAX_EXTENSION_UNPACKED_SIZE = 512 * 1024 * 1024;
const MAX_EXTENSION_ARCHIVE_ENTRIES = 20000;

function getCrxZipOffset(filePath, fileSize) {
  const descriptor = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(16);
    if (fs.readSync(descriptor, header, 0, header.length, 0) < 12 || header.toString('ascii', 0, 4) !== 'Cr24') {
      throw new Error('The selected file is not a valid CRX package.');
    }

    const version = header.readUInt32LE(4);
    let zipOffset;
    if (version === 2) {
      if (fs.readSync(descriptor, header, 0, 16, 0) < 16) throw new Error('The CRX package header is incomplete.');
      const publicKeyLength = header.readUInt32LE(8);
      const signatureLength = header.readUInt32LE(12);
      if (!publicKeyLength || !signatureLength) throw new Error('The CRX package has no signature data.');
      zipOffset = 16 + publicKeyLength + signatureLength;
    } else if (version === 3) {
      const headerLength = header.readUInt32LE(8);
      if (!headerLength) throw new Error('The CRX package header is empty.');
      zipOffset = 12 + headerLength;
    } else {
      throw new Error(`CRX version ${version} is not supported. Use a CRX2 or CRX3 package.`);
    }

    if (!Number.isSafeInteger(zipOffset) || zipOffset + 4 > fileSize) {
      throw new Error('The CRX package header points outside the file.');
    }
    const zipSignature = Buffer.alloc(4);
    if (fs.readSync(descriptor, zipSignature, 0, zipSignature.length, zipOffset) !== zipSignature.length
      || zipSignature.readUInt32LE(0) !== 0x04034b50) {
      throw new Error('The CRX package does not contain a valid ZIP archive.');
    }
    return zipOffset;
  } finally {
    fs.closeSync(descriptor);
  }
}

async function inspectCrxFile(filePath) {
  const stats = fs.statSync(filePath);
  if (!stats.isFile()) throw new Error('Select a CRX file.');
  if (stats.size > MAX_CRX_FILE_SIZE) throw new Error('CRX files must be 256 MB or smaller.');
  const zipOffset = getCrxZipOffset(filePath, stats.size);
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return { zipOffset, hash: hash.digest('hex') };
}

function extractExtensionZip(zipPath, destination) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, {
      lazyEntries: true,
      decodeStrings: true,
      validateEntrySizes: true,
      strictFileNames: true,
    }, (openError, zipfile) => {
      if (openError) {
        reject(openError);
        return;
      }

      let failed = false;
      let entryCount = 0;
      let unpackedSize = 0;
      const paths = new Set();
      const fail = (error) => {
        if (failed) return;
        failed = true;
        zipfile.close();
        reject(error);
      };

      zipfile.on('error', fail);
      zipfile.on('close', () => {
        if (!failed) resolve();
      });
      zipfile.on('entry', (entry) => {
        (async () => {
          entryCount += 1;
          if (entryCount > MAX_EXTENSION_ARCHIVE_ENTRIES) throw new Error('The extension archive contains too many files.');

          const entryName = entry.fileName;
          if (!entryName || entryName.startsWith('/') || entryName.includes('\\') || entryName.includes(':')
            || entryName.includes('\0')) {
            throw new Error('The extension archive contains an invalid file path.');
          }
          const segments = entryName.split('/');
          if (segments.some((segment) => segment === '.' || segment === '..'
            || /[<>:"|?*]/.test(segment) || /[. ]$/.test(segment)
            || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment))) {
            throw new Error('The extension archive contains an unsafe file path.');
          }
          const normalizedName = segments.filter(Boolean).join('/');
          const pathKey = normalizedName.toLowerCase();
          if (paths.has(pathKey)) throw new Error('The extension archive contains duplicate file paths.');
          paths.add(pathKey);

          const target = path.resolve(destination, ...segments);
          const relativePath = path.relative(destination, target);
          if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
            throw new Error('The extension archive contains a path outside its installation folder.');
          }
          const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
          const fileType = mode & 0xf000;
          if (fileType === 0xa000 || (fileType !== 0 && fileType !== 0x8000 && fileType !== 0x4000)) {
            throw new Error('The extension archive contains a link or unsupported file type.');
          }

          const isDirectory = entryName.endsWith('/') || fileType === 0x4000;
          if (isDirectory) {
            await fs.promises.mkdir(target, { recursive: true, mode: 0o700 });
          } else {
            if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0) {
              throw new Error('The extension archive has an invalid file size.');
            }
            unpackedSize += entry.uncompressedSize;
            if (unpackedSize > MAX_EXTENSION_UNPACKED_SIZE) {
              throw new Error('The unpacked extension exceeds the 512 MB size limit.');
            }
            await fs.promises.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
            const readStream = await new Promise((streamResolve, streamReject) => {
              zipfile.openReadStream(entry, (error, stream) => {
                if (error) streamReject(error);
                else streamResolve(stream);
              });
            });
            await pipeline(readStream, fs.createWriteStream(target, { flags: 'wx', mode: 0o600 }));
          }
          zipfile.readEntry();
        })().catch(fail);
      });
      zipfile.readEntry();
    });
  });
}

async function extractCrxFile(filePath, zipOffset, stagingDirectory) {
  const zipPath = path.join(stagingDirectory, 'package.zip');
  await pipeline(
    fs.createReadStream(filePath, { start: zipOffset }),
    fs.createWriteStream(zipPath, { flags: 'wx', mode: 0o600 }),
  );
  const extractedDirectory = path.join(stagingDirectory, 'extension');
  await fs.promises.mkdir(extractedDirectory, { mode: 0o700 });
  await extractExtensionZip(zipPath, extractedDirectory);
  return extractedDirectory;
}

module.exports = { extractCrxFile, inspectCrxFile };
