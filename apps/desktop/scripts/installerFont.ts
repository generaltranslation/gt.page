import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import decompress from 'woff2-encoder/decompress';

export async function installerFont(staging: string) {
  // Both Resvg and the Windows wizard need the editor’s font as TrueType.
  const font = join(staging, 'KatagamiText.ttf');
  const woff = new URL(
    '../../page/public/fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2',
    import.meta.url
  );
  await writeFile(font, await decompress(await readFile(woff)));
  return font;
}
