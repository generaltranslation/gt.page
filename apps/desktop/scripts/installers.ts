import { mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Arch, Platform, build, type CliOptions } from 'electron-builder';
import { downloadFiles } from '../../page/src/library/downloads.ts';
import { appId } from '../../page/src/library/platform.ts';

export const linuxExecutable = 'gt-page';

// Native builds remain the default. The staged app is pure JS, so a Mac can
// also package the Windows and Linux downloads without a second checkout.
export function installerTarget(args: string[]) {
  if (args.length !== 1) return;
  switch (args[0]) {
    case '--target=windows':
      return { platform: 'win32', arch: 'x64' } as const;
    case '--target=linux-x64':
      return { platform: 'linux', arch: 'x64' } as const;
    case '--target=linux-arm64':
      return { platform: 'linux', arch: 'arm64' } as const;
  }
}

function installerPlan(platform: NodeJS.Platform, arch: NodeJS.Architecture) {
  if (platform === 'win32' && arch === 'x64') {
    const artifactName = downloadFiles.windows;
    return {
      files: [artifactName],
      targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
      config: {
        win: { icon: 'dist/GT.ico' },
        nsis: { artifactName },
      },
    };
  }
  if (platform === 'linux' && (arch === 'x64' || arch === 'arm64')) {
    const image = downloadFiles[`linux-${arch}`];
    const deb = downloadFiles[`linux-${arch}-deb`];
    return {
      files: [image, deb],
      targets: Platform.LINUX.createTarget(['AppImage', 'deb'], Arch[arch]),
      config: {
        linux: {
          executableName: linuxExecutable,
          category: 'Office',
          icon: 'dist/icon.png',
        },
        // The static runtime works without a separately installed libfuse2.
        toolsets: { appimage: '1.0.3' as const },
        appImage: { artifactName: image },
        deb: {
          artifactName: deb,
          packageCategory: 'editors',
          synopsis: 'GT Page word processor',
        },
      },
    };
  }
}

export async function buildInstallers(
  folder: string,
  platform: NodeJS.Platform,
  arch: NodeJS.Architecture,
  output = 'dist/downloads',
  buildPackages: (options: CliOptions) => Promise<string[]> = build
) {
  const plan = installerPlan(platform, arch);
  if (!plan) return;

  // Keep the previous downloads available until both installers finish.
  // Only the named artifacts are served, never builder metadata or blockmaps.
  await mkdir(output, { recursive: true });
  const staging = await mkdtemp(join(output, '.installers-'));
  try {
    await buildPackages({
      prepackaged: folder,
      publish: 'never',
      targets: plan.targets,
      config: {
        appId,
        directories: { output: staging },
        publish: null,
        ...plan.config,
      },
    });
    for (const file of plan.files) {
      const artifact = await stat(join(staging, file));
      if (!artifact.isFile() || !artifact.size)
        throw new Error('Missing installer content for ' + file);
    }
    for (const file of plan.files) {
      await rename(join(staging, file), join(output, file));
      console.log(join(output, file));
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
