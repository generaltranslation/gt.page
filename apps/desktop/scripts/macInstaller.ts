import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { libraryOfCelsus } from '../../page/scripts/installerArt.ts';
import { installerFont } from './installerFont.ts';

export async function macInstallerBackground(staging: string) {
  const font = await installerFont(staging);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="344">
    <rect width="660" height="344" fill="white"/>
    <g font-family="Katagami Text">
      <text x="60" y="76" font-size="32" fill="#070707" stroke="#070707" stroke-width=".35" letter-spacing="-.8">Install GT Page</text>
      <g fill="#3a3d44" font-size="16">
        <text x="61" y="112">Drag the GT Page icon into Applications,</text>
        <text x="61" y="135">then open it from there.</text>
      </g>
    </g>
    <path d="M185 220h60m-8-8 8 8-8 8" stroke="#3a3d44" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <g transform="translate(440 0)">${await libraryOfCelsus('right')}</g>
  </svg>`;

  // The DMG builder combines these into a single Retina-aware TIFF.
  for (const scale of [1, 2]) {
    const image = new Resvg(svg, {
      font: { fontFiles: [font], loadSystemFonts: false },
      fitTo: { mode: 'zoom', value: scale },
    });
    const name = scale === 1 ? 'background.png' : 'background@2x.png';
    await writeFile(join(staging, name), image.render().asPng());
  }
  return join(staging, 'background.png');
}
