import { installMode } from '../pwa';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_MODE =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

const env = (userAgent: string, extra: Partial<Parameters<typeof installMode>[0]> = {}) => ({
  platform: 'web',
  userAgent,
  maxTouchPoints: 5,
  standalone: false,
  hasPrompt: false,
  ...extra,
});

describe('installMode', () => {
  it('shows the Safari guide on iPhone', () => {
    expect(installMode(env(IPHONE_SAFARI))).toEqual({ kind: 'ios', safari: true });
  });
  it('tells iPhone Chrome users to open Safari', () => {
    expect(installMode(env(IPHONE_CHROME))).toEqual({ kind: 'ios', safari: false });
  });
  it('detects iPads that pretend to be Macs', () => {
    expect(installMode(env(IPAD_DESKTOP_MODE)).kind).toBe('ios');
    expect(installMode(env(IPAD_DESKTOP_MODE, { maxTouchPoints: 0 })).kind).toBe('none'); // a real Mac
  });
  it('uses the real install button on Android when the browser offers it', () => {
    expect(installMode(env(ANDROID_CHROME, { hasPrompt: true }))).toEqual({ kind: 'prompt' });
    expect(installMode(env(ANDROID_CHROME)).kind).toBe('none');
  });
  it('shows nothing once installed or in the native app', () => {
    expect(installMode(env(IPHONE_SAFARI, { standalone: true })).kind).toBe('none');
    expect(installMode(env(IPHONE_SAFARI, { platform: 'ios' })).kind).toBe('none');
  });
});
