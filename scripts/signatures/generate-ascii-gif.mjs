import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import sharp from "sharp";

// Animated companion to generate-ascii.mjs. Keep the V4 seed, glyph placement,
// masks and typography identical; only the wave phase changes between frames.
// Requires sharp (project dependency) and ImageMagick's magick executable.
// Run with: node scripts/signatures/generate-ascii-gif.mjs
const run = promisify(execFile);
const artworkWidth = 190;
const artworkHeight = 208;
const density = 1.0;
const intensity = 0.7;
const scale = 10;
const wave = 1.4;
const characters = "#%+@:*.=/";
const spacingX = 8.5;
const spacingY = 10;
const seed = 41;
const frames = 36;
const width = artworkWidth * 2;
const height = artworkHeight * 2;
// GIF delays are hundredths of a second: twelve sets of 8+8+9 = 300 cs.
const delays = Array.from({ length: frames }, (_, index) =>
  index % 3 === 2 ? 90 : 80
);

function random(column, row) {
  let value = (Math.imul(column + 1, 374761393) +
    Math.imul(row + 1, 668265263) + seed) | 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

const glyphs = [];
for (let row = 0; row < Math.ceil(artworkHeight / spacingY); row++) {
  for (let column = 0; column < Math.ceil(artworkWidth / spacingX); column++) {
    if (random(column, row) >= density) continue;

    const x = column * spacingX;
    const y = row * spacingY + 8;
    const verticalEdge = Math.min(1, y / 22, (artworkHeight - y) / 22);
    const leftContour = 16 + 12 * Math.sin(row * 0.39 + wave * Math.sin(row * 0.19));
    const contourFade = Math.max(0, Math.min(1, (x - leftContour) / 39));
    const mask = verticalEdge * contourFade;
    const glyph = characters[Math.floor(random(column + 17, row + 31) * characters.length)];
    glyphs.push({ column, row, x, y, mask, glyph });
  }
}

function renderFrame(index) {
  // sin(x)^4 repeats every PI. Frame 36 would duplicate frame 0, so omit it.
  const phase = Math.PI * index / frames;
  const texts = glyphs.map(({ column, row, x, y, mask, glyph }) => {
    const opacity = Math.max(
      0,
      Math.min(
        0.8,
        intensity *
          ((column * scale * 0.85) / artworkWidth) *
          (
            0.12 +
            0.88 *
              Math.pow(
                Math.sin(
                  column * 0.24 +
                  row * 0.16 +
                  wave * Math.sin(row * 0.19) -
                  phase
                ),
                4
              )
          )
      )
    );
    const alpha = opacity * mask;
    if (alpha < 0.008) return "";
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="#bebec0" fill-opacity="${alpha.toFixed(4)}">${glyph}</text>`;
  });
  // GIF transparency is binary. Composite onto the V4 card colour to preserve
  // its smooth anti-aliased glyphs and fades without a flickering alpha mask.
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${artworkWidth}" height="${artworkHeight}" viewBox="0 0 ${artworkWidth} ${artworkHeight}"><rect width="100%" height="100%" fill="#202022"/><g font-family="DejaVu Sans Mono, Consolas, monospace" font-size="${scale}" font-weight="400">${texts.join("")}</g></svg>`);
}

const rawFrames = [];
for (let index = 0; index < frames; index++) {
  const raw = await sharp(renderFrame(index), { density: 192 })
    .resize(width, height)
    .removeAlpha()
    .raw()
    .toBuffer();
  rawFrames.push(raw);
}

const output = fileURLToPath(new URL("../../public/signatures/assets/ascii-texture-wave.gif", import.meta.url));
const still = fileURLToPath(new URL("../../public/signatures/assets/ascii-texture-wave-first-frame.png", import.meta.url));
const intermediate = `${output}.intermediate.gif`;
const optimized = `${output}.optimized.gif`;
await mkdir(fileURLToPath(new URL("../../public/signatures/assets/", import.meta.url)), { recursive: true });
try {
  await sharp(Buffer.concat(rawFrames), {
    raw: { width, height: height * frames, channels: 3, pageHeight: height },
  })
    .gif({
      loop: 0,
      delay: delays,
      dither: 0,
      effort: 10,
      interFrameMaxError: 0,
      interPaletteMaxError: 0,
    })
    .toFile(intermediate);
  // Quantize the composited sequence consistently, then store only changed
  // rectangles. No error diffusion: the glyph edges must not shimmer.
  await run("magick", [
    intermediate, "-coalesce", "+dither", "-colors", "24",
    "-layers", "Optimize", optimized,
  ]);
  // ImageMagick shifts the dominant #202022 background to #212123 when
  // quantizing. Reserve the global palette's first entry for the exact card
  // colour *after* optimization, so no later encoder can shift it again.
  const gif = await readFile(optimized);
  if (gif.toString("ascii", 0, 6) !== "GIF89a" || !(gif[10] & 0x80)) {
    throw new Error("Expected an animated GIF with a global colour table");
  }
  const background = Buffer.from([32, 32, 34]);
  const paletteBackground = gif.subarray(13, 16);
  const decodedBackground = await sharp(optimized).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  if (!paletteBackground.equals(decodedBackground)) {
    throw new Error("Background is not the first global palette entry");
  }
  background.copy(gif, 13);
  gif[11] = 0; // logical-screen background index also points at #202022
  await writeFile(optimized, gif);
  await rename(optimized, output);
  await sharp(output, { page: 0 }).png({ palette: true, effort: 10 }).toFile(still);
  // Decode the completed animation (not its optimized frame rectangles).
  const { data: pixels, info } = await sharp(output, { animated: true })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.pages !== frames || info.pageHeight !== height || info.width !== width) {
    throw new Error("Unexpected GIF dimensions or frame count");
  }
  for (let frame = 0; frame < frames; frame++) {
    for (let y = 0; y < height; y++) {
      const offset = (frame * height + y) * width * 3;
      if (!pixels.subarray(offset, offset + 3).equals(background)) {
        throw new Error(`Incorrect background at frame ${frame}, y=${y}`);
      }
    }
  }
  const firstPixel = await sharp(still).removeAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  if (!firstPixel.equals(background)) throw new Error("Incorrect still background");
} finally {
  await Promise.all([
    rm(intermediate, { force: true }),
    rm(optimized, { force: true }),
  ]);
}
console.log(`Generated ${output} (${width} × ${height}, ${frames} frames, ${delays.reduce((sum, delay) => sum + delay, 0)} ms, ${(await stat(output)).size} bytes)`);
