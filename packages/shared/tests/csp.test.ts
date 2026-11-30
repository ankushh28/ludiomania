import { describe, expect, it } from 'vitest';
import { buildCsp } from '../src/csp';

const base = { nonce: 'abc123', apiUrl: 'https://api.example.com/v1' };
const dir = (csp: string, name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('buildCsp', () => {
  it('only runs scripts with the nonce, and never allows eval or inline script in production', () => {
    const script = dir(buildCsp(base), 'script-src');
    expect(script).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(script).not.toContain('unsafe-inline');
    expect(script).not.toContain('unsafe-eval');
  });

  it('allows eval only in dev', () => {
    expect(dir(buildCsp({ ...base, dev: true }), 'script-src')).toContain("'unsafe-eval'");
    expect(buildCsp({ ...base, dev: true })).not.toContain('upgrade-insecure-requests');
    expect(buildCsp(base)).toContain('upgrade-insecure-requests');
  });

  it('lets the page talk to its API over http and websocket, and nothing else', () => {
    const connect = dir(buildCsp(base), 'connect-src');
    expect(connect).toContain('https://api.example.com');
    expect(connect).toContain('wss://api.example.com');
    expect(connect).not.toContain('/v1');
    expect(dir(buildCsp({ ...base, apiUrl: 'http://localhost:4000' }), 'connect-src')).toContain('ws://localhost:4000');
  });

  it('blocks plugins, framing, base-tag and cross-site form posts, and limits frames to the sign-in providers', () => {
    const csp = buildCsp(base);
    expect(dir(csp, 'object-src')).toBe("object-src 'none'");
    expect(dir(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(dir(csp, 'base-uri')).toBe("base-uri 'self'");
    expect(dir(csp, 'form-action')).toBe("form-action 'self'");
    expect(dir(csp, 'frame-src')).toBe('frame-src https://accounts.google.com https://appleid.apple.com');
    expect(dir(csp, 'default-src')).toBe("default-src 'self'");
  });

  it('survives a bad api url', () => {
    expect(dir(buildCsp({ ...base, apiUrl: 'not a url' }), 'connect-src')).toContain("'self'");
  });
});
