import { copyFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { libraryOfCelsus } from '../../page/scripts/installerArt.ts';
import { installerFont } from './installerFont.ts';

export async function windowsSidebar(staging: string) {
  // The wizard loads this face privately and discards it on exit.
  await installerFont(staging);
  await copyFile(
    new URL('../../page/public/fonts/Katagami-OFL.txt', import.meta.url),
    join(staging, 'Katagami-OFL.txt')
  );
  const image = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314">
      <rect width="164" height="314" fill="white"/>
      ${await libraryOfCelsus('left')}
    </svg>`,
    { font: { loadSystemFonts: false } }
  ).render();

  // NSIS uses a 164 × 314 bitmap. Write opaque pixels as bottom-up BGR.
  // At this width each 24-bit row is already aligned to four bytes.
  const { width, height, pixels } = image;
  const bitmap = Buffer.alloc(54 + width * height * 3);
  bitmap.write('BM');
  bitmap.writeUInt32LE(bitmap.length, 2);
  bitmap.writeUInt32LE(54, 10);
  bitmap.writeUInt32LE(40, 14);
  bitmap.writeUInt32LE(width, 18);
  bitmap.writeUInt32LE(height, 22);
  bitmap.writeUInt16LE(1, 26);
  bitmap.writeUInt16LE(24, 28);
  let offset = 54;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      bitmap.writeUIntBE(pixels.readUIntLE((y * width + x) * 4, 3), offset, 3);
      offset += 3;
    }
  }
  const path = join(staging, 'sidebar.bmp');
  await writeFile(path, bitmap);
  return path;
}
