// The desktop host decides whether this copy can register a shortcut.
// The renderer can accept or skip the offer, never supply a target path.
export type AppImageSetup = {
  offer(): Promise<string | undefined>;
  add(): Promise<boolean>;
  skip(): void;
};

declare global {
  interface Window {
    gtPageAppImage?: AppImageSetup;
  }
}
