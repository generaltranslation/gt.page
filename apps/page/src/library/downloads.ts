// The packager and the web server must agree on the exact files to publish.
export const downloadFiles = {
  macos: 'GT-Page-macOS.dmg',
  windows: 'GT-Page-Windows.exe',
  'linux-x64': 'GT-Page-Linux-x64.AppImage',
  'linux-arm64': 'GT-Page-Linux-arm64.AppImage',
  'linux-x64-deb': 'GT-Page-Linux-x64.deb',
  'linux-arm64-deb': 'GT-Page-Linux-arm64.deb',
} as const;

export type Download = keyof typeof downloadFiles;

export function downloadPlatform(target: Download) {
  return target === 'macos' || target === 'windows' ? target : 'linux';
}

export function installerFormat(target: Download) {
  if (target === 'macos' || target === 'windows') return target;
  return target.endsWith('-deb') ? 'deb' : 'appImage';
}

export function downloadHref(target?: Download) {
  return target ? '/download?platform=' + target : '/downloads';
}

export function detectDownload({
  userAgent,
  platform = '',
  maxTouchPoints = 0,
  architecture,
  bitness,
}: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  architecture?: string;
  bitness?: string;
}): Download | undefined {
  // Android reports Linux, and iPadOS can present itself as a desktop Mac.
  const device = userAgent + ' ' + platform;
  if (/Android|iPhone|iPad|iPod|Mobile|CrOS|Chrome OS/i.test(device)) return;
  if (/Windows|Win32|Win64/i.test(device)) return 'windows';
  if (/Macintosh|MacIntel|Mac OS X|macOS/i.test(device))
    return maxTouchPoints > 0 ? undefined : 'macos';
  if (!/Linux/i.test(device) || bitness === '32') return;
  if (/\b(?:i[3-6]86|armv\d\w*|ppc\w*|riscv\w*|s390\w*)\b/i.test(device))
    return;
  const arm = architecture === 'arm' || /aarch64|arm64/i.test(device);
  if (/\b(?:Ubuntu|Debian)\b/i.test(userAgent))
    return arm ? 'linux-arm64-deb' : 'linux-x64-deb';
  return arm ? 'linux-arm64' : 'linux-x64';
}

type Browser = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  userAgentData?: {
    platform: string;
    mobile: boolean;
    getHighEntropyValues?: (hints: string[]) => Promise<{
      architecture?: string;
      bitness?: string;
    }>;
  };
};

export function detectBrowser(
  { userAgent, platform, maxTouchPoints, userAgentData }: Browser,
  cpu?: { architecture?: string; bitness?: string }
) {
  if (userAgentData?.mobile) return;
  return detectDownload({
    ...cpu,
    userAgent,
    maxTouchPoints,
    platform: userAgentData?.platform || platform,
  });
}

// Some Chromium builds report x86_64 in every Linux user agent. Ask only
// for the CPU details needed to distinguish those packages, when supported.
export async function browserDownload(browser: Browser) {
  const { userAgentData } = browser;
  const target = detectBrowser(browser);
  if (!target?.startsWith('linux') || !userAgentData?.getHighEntropyValues)
    return target;
  try {
    const { architecture, bitness } = await userAgentData.getHighEntropyValues([
      'architecture',
      'bitness',
    ]);
    return detectBrowser(browser, { architecture, bitness });
  } catch {
    return target;
  }
}
