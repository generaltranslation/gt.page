/// <reference types="vite/client" />
export const appId = 'com.generaltranslation.page';
export const appScheme = 'gtpage';
export const appOrigin = appScheme + '://app';
export const companionOrigin = 'http://127.0.0.1:9465';
// The browser tab posts here to bring the desktop window forward.
export const returnPath = '/return';

// A loopback web server and the companion page are both regular browsers.
// Only the bundled editor on the app's own protocol gets desktop connections.
export const isDesktop =
  typeof import.meta.env !== 'undefined' &&
  import.meta.env.GT_PAGE_DESKTOP === 'true' &&
  typeof location !== 'undefined' &&
  location.origin === appOrigin;
