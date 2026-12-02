import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/**
 * Runs public/sw.js against small stand-ins for the service-worker globals (self, caches, fetch), so the caching rules are tested
 * without a browser: what is saved on install, what is served from the cache, and what falls back when the network is gone.
 */
const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://ludomania.in';
const HTML = '<html><script src="/_next/static/chunks/app.js"></script><link href="/_next/static/css/site.css"><script>self.__next_f.push([1,"a /_next/static/x"])</script></html>';

function setup(network: Record<string, string> | 'offline') {
  const stores = new Map<string, Map<string, Response>>();
  const key = (r: RequestInfo | URL) => new URL(typeof r === 'string' ? r : r instanceof URL ? r.href : r.url, ORIGIN).pathname;
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      put: async (r: RequestInfo | URL, res: Response) => void m.set(key(r), res),
      match: async (r: RequestInfo | URL) => m.get(key(r))?.clone(),
      add: async (r: RequestInfo | URL) => { const res = await fetchStub(key(r)); if (!res.ok) throw new Error('bad'); m.set(key(r), res); },
      keys: async () => [...m.keys()],
    };
  };
  const fetchStub = vi.fn(async (r: RequestInfo | URL) => {
    if (network === 'offline') throw new TypeError('offline');
    const body = network[key(r)];
    return body === undefined ? new Response('', { status: 404 }) : new Response(body, { status: 200 });
  });
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { location: { origin: ORIGIN }, addEventListener: (t: string, h: (e: unknown) => void) => { handlers[t] = h; }, skipWaiting: async () => undefined, clients: { claim: async () => undefined } };
  const cachesStub = { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n), match: async () => undefined };
  new Function('self', 'caches', 'fetch', 'Response', 'URL', source)(self, cachesStub, fetchStub, Response, URL);
  const run = async (type: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[type]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p; }, respondWith: (p: Promise<Response>) => { work = p; } });
    return work as Promise<Response | undefined>;
  };
  return { stores, run, fetchStub, handlers };
}

const nav = (path: string) => ({ request: { method: 'GET', url: ORIGIN + path, mode: 'navigate' } });
const get = (path: string) => ({ request: { method: 'GET', url: ORIGIN + path, mode: 'no-cors' } });

describe('offline service worker', () => {
  it('on install saves the offline page and the files it uses', async () => {
    const { run, stores } = setup({ '/offline': HTML, '/_next/static/chunks/app.js': 'js', '/_next/static/css/site.css': 'css', '/_next/static/x': 'x' });
    await run('install', {});
    expect([...stores.get('ludomania-offline-v1')!.keys()].sort()).toEqual(['/_next/static/chunks/app.js', '/_next/static/css/site.css', '/_next/static/x', '/offline']);
  });

  it('serves the saved offline page when the network is gone, and the live one when it is there', async () => {
    const online = setup({ '/offline': HTML });
    await online.run('install', {});
    expect(await (await online.run('fetch', nav('/offline')))!.text()).toBe(HTML);

    const offline = setup({ '/offline': HTML });
    await offline.run('install', {});
    offline.fetchStub.mockImplementation(async () => { throw new TypeError('offline'); });
    expect(await (await offline.run('fetch', nav('/offline')))!.text()).toBe(HTML);
  });

  it('serves game files from the cache first', async () => {
    const { run, fetchStub } = setup({ '/_next/static/chunks/a.js': 'A' });
    await run('fetch', get('/_next/static/chunks/a.js'));
    fetchStub.mockClear();
    expect(await (await run('fetch', get('/_next/static/chunks/a.js')))!.text()).toBe('A');
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('leaves everything else to the network: the API, other pages, other sites, and anything but GET', async () => {
    const { handlers } = setup({});
    const respond = vi.fn();
    for (const request of [
      { method: 'GET', url: `${ORIGIN}/api/users/me`, mode: 'cors' },
      { method: 'GET', url: `${ORIGIN}/store`, mode: 'navigate' },
      { method: 'GET', url: 'https://cdn.example.com/_next/static/a.js', mode: 'no-cors' },
      { method: 'POST', url: `${ORIGIN}/_next/static/a.js`, mode: 'cors' },
    ]) handlers.fetch({ request, respondWith: respond });
    expect(respond).not.toHaveBeenCalled();
  });

  it('throws away caches from older versions when it activates', async () => {
    const { run, stores } = setup({});
    stores.set('ludomania-offline-v0', new Map());
    stores.set('someone-elses-cache', new Map());
    await run('activate', {});
    expect([...stores.keys()].sort()).toEqual(['someone-elses-cache']);
  });
});
