/**
 * Where the app finds the API, in this order:
 *
 * 1. EXPO_PUBLIC_API_URL, if set (a hosted backend, or a manual override).
 * 2. In Expo Go: the same computer Expo is serving the app from, on port 8000.
 *    Expo Go already knows that address (hostUri, e.g. "192.168.0.12:8081"),
 *    so the IP never has to be typed in by hand, on any Wi-Fi or hotspot.
 * 3. On the web: the host of the page (usually localhost).
 * 4. Otherwise http://localhost:8000.
 */
export const API_PORT = 8000;

const IPV4 = /^(\d{1,3})(\.\d{1,3}){3}$/;

export function resolveApiUrl({
  envUrl,
  hostUri,
  webHostname,
}: {
  envUrl?: string | null;
  hostUri?: string | null;
  webHostname?: string | null;
}): string {
  const clean = (u: string) => u.trim().replace(/\/$/, '');
  if (envUrl && envUrl.trim()) return clean(envUrl);

  const host = hostUri?.split('/')[0].split(':')[0];
  // Only a LAN IP or localhost points at the laptop. A tunnel host (*.exp.direct)
  // only forwards Expo itself, not the API, so we can't use it.
  if (host && (IPV4.test(host) || host === 'localhost')) return `http://${host}:${API_PORT}`;

  if (webHostname) return `http://${webHostname}:${API_PORT}`;
  return `http://localhost:${API_PORT}`;
}
