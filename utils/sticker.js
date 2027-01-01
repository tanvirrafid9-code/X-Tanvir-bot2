/**
 * Sticker conversion helper
 * Converts image/video buffers into WhatsApp-ready animated/static .webp
 * stickers using ffmpeg, then embeds pack/author EXIF metadata with
 * node-webpmux.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const webp = require('node-webpmux');

// ----- Robust FFmpeg path detection (like in play.js) -----
let ffmpegPath = null;
const { spawnSync } = require('child_process');

function testFfmpeg(binaryPath) {
  if (!binaryPath) return false;
  try {
    const result = spawnSync(binaryPath, ['-version'], {
      stdio: 'ignore',
      timeout: 3000,
    });
    return result.status === 0;
  } catch {
    return false;
  }
}

function findFfmpegPath() {
  const candidates = [];

  // 1. @ffmpeg-installer/ffmpeg
  try {
    const pkg = require('@ffmpeg-installer/ffmpeg');
    if (pkg && pkg.path && fs.existsSync(pkg.path) && fs.statSync(pkg.path).isFile()) {
      candidates.push(pkg.path);
    }
  } catch {}

  // 2. ffmpeg-static
  try {
    const staticPath = require('ffmpeg-static');
    if (staticPath && fs.existsSync(staticPath) && fs.statSync(staticPath).isFile()) {
      candidates.push(staticPath);
    }
  } catch {}

  // 3. Environment variable and common system locations
  candidates.push(
    process.env.FFMPEG_PATH,
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/opt/homebrew/bin/ffmpeg',
    'ffmpeg' // system PATH
  );

  for (const p of candidates) {
    if (!p) continue;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile() && testFfmpeg(p)) {
        return p;
      }
    } catch {}
  }
  return null;
}

ffmpegPath = findFfmpegPath();
if (ffmpegPath) {
  console.log(`✅ [sticker] Using FFmpeg at: ${ffmpegPath}`);
} else {
  console.warn('⚠️ [sticker] No working ffmpeg found. Sticker conversion will likely fail.');
  // We'll still try, but exec will fail; we'll catch later.
}

// ----- Conversion functions -----
const execPromise = (cmd) =>
  new Promise((resolve, reject) => {
    exec(cmd, { maxBuffer: 1024 * 1024 * 50 }, (err) => (err ? reject(err) : resolve()));
  });

/**
 * Convert a raw media buffer (image or video) into a webp sticker buffer.
 * @param {Buffer} mediaBuffer - raw input media
 * @param {boolean} isAnimated - true for video/gif, false for still images
 * @returns {Promise<Buffer>} webp buffer (no EXIF yet)
 */
async function convertToWebp(mediaBuffer, isAnimated) {
  if (!ffmpegPath) {
    throw new Error('ffmpeg not found; cannot convert sticker.');
  }

  const tempDir = require('os').tmpdir();
  const timestamp = Date.now() + '_' + crypto.randomBytes(4).toString('hex');
  const tempInput = path.join(tempDir, `in_${timestamp}`);
  const tempOutput = path.join(tempDir, `out_${timestamp}.webp`);
  const tempFiles = [tempInput, tempOutput];

  try {
    fs.writeFileSync(tempInput, mediaBuffer);

    const baseFfmpegCmd = isAnimated
      ? `"${ffmpegPath}" -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`
      : `"${ffmpegPath}" -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`;

    await execPromise(baseFfmpegCmd);
    let webpBuffer = fs.readFileSync(tempOutput);

    // Fallback for large animated stickers
    if (isAnimated && webpBuffer.length > 1000 * 1024) {
      const tempOutput2 = path.join(tempDir, `out_fallback_${timestamp}.webp`);
      tempFiles.push(tempOutput2);

      const fileSizeKB = mediaBuffer.length / 1024;
      const isLargeFile = fileSizeKB > 5000;

      const fallbackCmd = isLargeFile
        ? `"${ffmpegPath}" -y -i "${tempInput}" -t 2 -vf "scale=512:512:force_original_aspect_ratio=decrease,fps=8,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 30 -compression_level 6 -b:v 100k -max_muxing_queue_size 1024 "${tempOutput2}"`
        : `"${ffmpegPath}" -y -i "${tempInput}" -t 3 -vf "scale=512:512:force_original_aspect_ratio=decrease,fps=12,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 45 -compression_level 6 -b:v 150k -max_muxing_queue_size 1024 "${tempOutput2}"`;

      await execPromise(fallbackCmd);

      if (fs.existsSync(tempOutput2)) {
        webpBuffer = fs.readFileSync(tempOutput2);
      }
    }

    return webpBuffer;
  } finally {
    // Cleanup all temporary files
    tempFiles.forEach((f) => {
      try { fs.unlinkSync(f); } catch (_) { /* ignore */ }
    });
  }
}

/**
 * Embed sticker-pack EXIF metadata into a webp buffer.
 * @param {Buffer} webpBuffer
 * @param {object} options - { pack, author, emojis: string[] }
 * @returns {Promise<Buffer>} final webp buffer with EXIF attached
 */
async function addExifMetadata(webpBuffer, options = {}) {
  const img = new webp.Image();
  await img.load(webpBuffer);

  // Global config fallback (same as before)
  const packname = () => global.config?.packname || global.config?.PACKNAME || 'Made by';
  const author = () => global.config?.author || global.config?.AUTHOR || '';

  const json = {
    'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
    'sticker-pack-name': options.pack || packname(),
    'sticker-pack-publisher': options.author || author(),
    emojis: options.emojis || ['🤖'],
  };

  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);

  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);

  img.exif = exif;
  return img.save(null);
}

/**
 * Convenience one-shot: buffer (image/video) -> final sticker buffer with EXIF.
 * @param {Buffer} mediaBuffer
 * @param {boolean} isAnimated
 * @param {object} options - { pack, author, emojis }
 */
async function bufferToSticker(mediaBuffer, isAnimated, options = {}) {
  const webpBuffer = await convertToWebp(mediaBuffer, isAnimated);
  return addExifMetadata(webpBuffer, options);
}

module.exports = {
  convertToWebp,
  addExifMetadata,
  bufferToSticker,
};
