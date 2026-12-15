import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Static companion to the portfolio's grayscale, monospace ASCII canvas.
// Run with: node scripts/signatures/generate-ascii.mjs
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

    // Keep the requested wave opacity formula intact before the soft-edge mask.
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
                  wave * Math.sin(row * 0.19)
                ),
                4
              )
          )
      )
    );

    const x = column * spacingX;
    const y = row * spacingY + 8;
    // Fade the top and bottom, and stagger the outer contour so the art does
    // not read as a rectangular grid when placed against the card background.
    const verticalEdge = Math.min(1, y / 22, (artworkHeight - y) / 22);
    const leftContour = 16 + 12 * Math.sin(row * 0.39 + wave * Math.sin(row * 0.19));
    const contourFade = Math.max(0, Math.min(1, (x - leftContour) / 39));
    const alpha = opacity * verticalEdge * contourFade;
    if (alpha < 0.008) continue;

    const glyph = characters[Math.floor(random(column + 17, row + 31) * characters.length)];
    glyphs.push(
      `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="#bebec0" fill-opacity="${alpha.toFixed(4)}">${glyph}</text>`
    );
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${artworkWidth}" height="${artworkHeight}" viewBox="0 0 ${artworkWidth} ${artworkHeight}"><g font-family="DejaVu Sans Mono, Consolas, monospace" font-size="${scale}" font-weight="400">${glyphs.join("")}</g></svg>`;
const output = fileURLToPath(new URL("../../public/signatures/assets/ascii-texture.png", import.meta.url));
await mkdir(fileURLToPath(new URL("../../public/signatures/assets/", import.meta.url)), { recursive: true });
await sharp(Buffer.from(svg), { density: 192 })
  .resize(artworkWidth * 2, artworkHeight * 2)
  .png({ palette: true, effort: 10 })
  .toFile(output);
console.log(`Generated ${output} (${artworkWidth * 2} × ${artworkHeight * 2})`);
