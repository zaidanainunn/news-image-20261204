// THE WORLD TODAY — news-image-20261204 (Node 22, standard library only).
//
// The entry is one picture: the front page of 4 December 2026, drawn once and
// shipped as entry.png beside this file. This program only carries it to the
// grader's output directory, byte for byte, after checking the gate's limits
// itself so a bad picture is loud locally instead of silent on the server:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// No network, no clock, no randomness: two runs write identical bytes.

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1048576; // 1 MiB, the gate's file cap.
const MAX_SIDE = 1024; // 1024 by 1024 pixels at most.

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, 'entry.png');
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const target = join(outDir, 'entry.png');

const bytes = readFileSync(source);
const kind = pictureKind(bytes);
if (kind === null) {
  throw new Error('entry.png is neither a PNG nor a JPEG (checked by its first bytes)');
}
const size = pictureSize(bytes, kind);
if (size === null) {
  throw new Error(`entry.png is a ${kind} whose pixel size cannot be read from its header`);
}
if (bytes.length > MAX_BYTES) {
  throw new Error(`entry.png is ${bytes.length} bytes, over the ${MAX_BYTES} byte cap`);
}
if (size.width !== MAX_SIDE || size.height !== MAX_SIDE) {
  throw new Error(`entry.png is ${size.width}x${size.height}, expected ${MAX_SIDE}x${MAX_SIDE}`);
}

mkdirSync(outDir, { recursive: true });
copyFileSync(source, target);
const written = statSync(target).size;
if (written !== bytes.length) {
  throw new Error(`copied ${written} bytes but the source is ${bytes.length}`);
}
// Size alone does not prove the copy is intact: read the target back and
// compare every byte with the source before declaring success.
const copied = readFileSync(target);
if (!copied.equals(bytes)) {
  throw new Error(`copied ${target} but its bytes differ from the source`);
}
console.log(
  `entry.png (${kind}, ${size.width}x${size.height}, ${bytes.length} bytes, ` +
    `sha256 ${createHash('sha256').update(bytes).digest('hex')}) -> ${target}`,
);

/** 'png' or 'jpeg' from the file's first bytes, or null when it is neither. */
function pictureKind(b: Buffer): 'png' | 'jpeg' | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return 'jpeg';
  }
  return null;
}

/** Width and height in pixels from a PNG IHDR or a JPEG frame header. */
function pictureSize(b: Buffer, kind: 'png' | 'jpeg'): { width: number; height: number } | null {
  if (kind === 'png') {
    if (b.length < 24 || b.toString('ascii', 12, 16) !== 'IHDR') return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  // JPEG: walk the segments until the first frame header (SOF0..SOF15,
  // skipping DHT, JPG and DAC markers, which carry no frame size).
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at += 1;
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) };
    } else if (marker === 0xd9 || marker === 0xda) {
      return null;
    } else {
      // A truncated or corrupt segment header can claim a length under 2
      // (which would walk backwards forever) or past the end of the file.
      const len = b.readUInt16BE(at + 2);
      if (len < 2 || at + 2 + len > b.length) return null;
      at += 2 + len;
    }
  }
  return null;
}
