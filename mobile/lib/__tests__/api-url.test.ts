/// <reference types="jest" />
import { resolveApiUrl } from '../api-url';

describe('resolveApiUrl', () => {
  it('prefers EXPO_PUBLIC_API_URL', () => {
    expect(resolveApiUrl({ envUrl: 'https://api.example.com/', hostUri: '192.168.0.12:8081' })).toBe(
      'https://api.example.com',
    );
  });
  it('uses the Expo dev server host on a phone', () => {
    expect(resolveApiUrl({ hostUri: '192.168.0.12:8081' })).toBe('http://192.168.0.12:8000');
    expect(resolveApiUrl({ hostUri: '172.20.10.3:8081/--/' })).toBe('http://172.20.10.3:8000');
  });
  it('ignores tunnel hosts', () => {
    expect(resolveApiUrl({ hostUri: 'abc-diego-8081.exp.direct' })).toBe('http://localhost:8000');
  });
  it('falls back to the web page host, then localhost', () => {
    expect(resolveApiUrl({ webHostname: 'localhost' })).toBe('http://localhost:8000');
    expect(resolveApiUrl({ envUrl: '  ' })).toBe('http://localhost:8000');
  });
});
