import { readFile, writeFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';

// One Bayer cell per point, as on the Connections page. The same path renders
// at both resolutions so the dots retain their size on Retina displays.
const bayer = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
  14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23,
  61, 29, 53, 21,
];

export async function libraryOfCelsus(side: 'left' | 'right') {
  // NSIS reserves the left edge of the wizard. Keep the building facing
  // the same way, with the fade toward the text on either platform.
  const left = side === 'left';
  const width = left ? 164 : 220;
  const height = left ? 314 : 344;
  const photoWidth = left ? 324 : 354;
  // Hamdigumus, CC0. https://commons.wikimedia.org/wiki/File:Efes_Celsus_K%C3%BCt%C3%BCphanesi.jpg
  const photo = await readFile(
    new URL('./celsus.jpg', import.meta.url),
    'base64'
  );
  const { pixels } = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}">
      <image x="${left ? -106 : -76}" y="-14" width="${photoWidth}" height="${photoWidth * 1.5}" xlink:href="data:image/jpeg;base64,${photo}"/>
    </svg>`,
    { font: { loadSystemFonts: false } }
  ).render();

  let dots = '';
  for (let x = 0; x < width; x++) {
    const inset = left ? width - 1 - x : x;
    const t = Math.min(1, (inset + 0.5) / (left ? 54 : 80));
    const fade = t * t * (3 - 2 * t);
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      const red = pixels[i]!;
      const green = pixels[i + 1]!;
      const blue = pixels[i + 2]!;
      // Bring out the shaded marble while leaving the sky paper white.
      const light = red * 0.2 + green * 0.48 + blue * 0.32;
      const sky = Math.max(0, blue - red - 5);
      const ink = Math.min(1, (98 - light - sky * 1.5) / 87);
      if (ink * fade * 64 > bayer[(y % 8) * 8 + (x % 8)]! + 0.5)
        dots += `M${x} ${y}h1v1h-1z`;
    }
  }
  return `<path fill="#404040" d="${dots}"/>`;
}

// A transparent image lets the guide follow the editor's light and dark themes.
export async function buildInstallerArt() {
  const image = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="344">${await libraryOfCelsus('right')}</svg>`,
    { font: { loadSystemFonts: false } }
  );
  await writeFile(
    new URL('../public/celsus.png', import.meta.url),
    image.render().asPng()
  );
}
