// Polite HTTP: an honest User-Agent, one request at a time per host with a gap
// between them, and an optional on-disk cache. Doorman is a once-a-week personal
// tool; keep it that way and do not raise the request rate.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA } from './util.ts';

const USER_AGENT = 'doorman/0.1 (personal weekly gig digest)';
const GAP_MS = 1200;
const lastHit = new Map<string, number>();
let chain: Promise<unknown> = Promise.resolve();

export interface GetOptions {
  /** Reuse a cached copy younger than this many hours. */
  cacheHours?: number;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

async function throttled(url: string, opts: GetOptions): Promise<string> {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) ?? 0) + GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(host, Date.now());
  const res = await fetch(url, {
    method: opts.method ?? 'GET',
    headers: { 'User-Agent': USER_AGENT, Accept: '*/*', ...opts.headers },
    body: opts.body,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

export async function get(url: string, opts: GetOptions = {}): Promise<string> {
  const key = crypto.createHash('sha1').update(url + (opts.body ?? '')).digest('hex');
  const file = path.join(DATA, 'cache', key);
  if (opts.cacheHours) {
    try {
      const age = Date.now() - fs.statSync(file).mtimeMs;
      if (age < opts.cacheHours * 3_600_000) return fs.readFileSync(file, 'utf8');
    } catch {
      // not cached
    }
  }
  // Serialise every request so the per-host gap holds even under Promise.all.
  const run = chain.then(() => throttled(url, opts));
  chain = run.catch(() => undefined);
  const text = await run;
  if (opts.cacheHours) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return text;
}
