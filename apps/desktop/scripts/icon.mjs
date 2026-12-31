import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { Resvg } from '@resvg/resvg-js';

const mark = await readFile('dist/renderer/gt-logo.svg', 'utf8');
const icon =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">' +
  '<rect x="60" y="60" width="904" height="904" fill="#ffffff" rx="204"/>' +
  mark.replace('<svg ', '<svg x="186" y="186" width="652" height="652" ') +
  '</svg>';

export function png(size) {
  return new Resvg(icon, { fitTo: { mode: 'width', value: size } })
    .render()
    .asPng();
}

export async function packageIcon(platform = process.platform) {
  if (platform === 'darwin') {
    await mkdir('dist/GT.iconset', { recursive: true });
    for (const n of [16, 32, 128, 256, 512]) {
      const stem = 'dist/GT.iconset/icon_' + n + 'x' + n;
      await writeFile(stem + '.png', png(n));
      await writeFile(stem + '@2x.png', png(n * 2));
    }
    execFileSync('iconutil', ['-c', 'icns', 'dist/GT.iconset']);
    return 'dist/GT.icns';
  }
  if (platform === 'win32') {
    // ICO directory with one 256x256, 32-bit PNG resource.
    const data = png(256);
    const header = Buffer.alloc(22);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(1, 4);
    header.writeUInt16LE(1, 10);
    header.writeUInt16LE(32, 12);
    header.writeUInt32LE(data.length, 14);
    header.writeUInt32LE(header.length, 18);
    await writeFile('dist/GT.ico', Buffer.concat([header, data]));
    return 'dist/GT.ico';
  }
}
