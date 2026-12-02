import { Platform } from 'react-native';

import { APP_NAME } from './brand';

/**
 * Web only: what lets people "install" the web version on their phone.
 * - manifest.json + icons (public/): Android Chrome's "Install app".
 * - apple-* tags: iPhone Safari's "Add to Home Screen" uses this icon and title,
 *   and opens the app full screen without Safari's address bar.
 * Added once at startup; the native app ignores all of this.
 */
export function setupWebApp(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const head = document.head;
  const add = (tag: 'link' | 'meta', attrs: Record<string, string>) => {
    const key = attrs.rel ?? attrs.name;
    if (head.querySelector(`${tag}[${attrs.rel ? 'rel' : 'name'}="${key}"]`)) return;
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    head.appendChild(el);
  };
  add('link', { rel: 'manifest', href: '/manifest.json' });
  add('link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' });
  add('meta', { name: 'theme-color', content: '#17784F' });
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' });
  add('meta', { name: 'apple-mobile-web-app-title', content: APP_NAME });
}

export type InstallMode =
  | { kind: 'none' } // native app, already installed, or a browser that can't install
  | { kind: 'ios'; safari: boolean } // iPhone/iPad: show the Share → Add to Home Screen guide
  | { kind: 'prompt' }; // Android/desktop Chrome: a real "Install" button

/** Pure, so it's unit-tested: which install help fits this browser. */
export function installMode(env: {
  platform: string;
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasPrompt: boolean;
}): InstallMode {
  if (env.platform !== 'web' || env.standalone) return { kind: 'none' };
  const ua = env.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
  if (ios) return { kind: 'ios', safari: !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) };
  if (env.hasPrompt) return { kind: 'prompt' };
  return { kind: 'none' };
}

/** "Plus tard" hides the invitation for a week. */
export const SNOOZE_MS = 7 * 24 * 3600 * 1000;
const SNOOZE_KEY = 'install.snoozedAt';

export function isSnoozed(now = Date.now()): boolean {
  try {
    const at = Number(globalThis.localStorage?.getItem(SNOOZE_KEY) ?? 0);
    return now - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

export function snooze(now = Date.now()): void {
  try {
    globalThis.localStorage?.setItem(SNOOZE_KEY, String(now));
  } catch {
    // private mode: it will just show again
  }
}
