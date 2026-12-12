// Spotify is the taste signal: which artists you actually listen to and follow.
// It has no concert data, and since the 2024–2026 API cutbacks it no longer gives
// genres or related artists either, so what we keep is artist names.
//
// Auth is Authorization Code with PKCE (no client secret). Spotify requires a
// loopback redirect of the form http://127.0.0.1:<port>/callback; "localhost" is
// rejected. The app owner needs Spotify Premium for a development-mode app.
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, readJson, writeJson } from './util.ts';
import type { Config, Taste, TasteArtist } from './types.ts';

const TOKEN_FILE = path.join(DATA, 'spotify-token.json');
const SCOPES = 'user-top-read user-follow-read';

interface Token {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

function clientId(config: Config): string {
  const id = process.env.SPOTIFY_CLIENT_ID || config.spotify.clientId;
  if (!id) {
    throw new Error(
      'No Spotify client ID. Create an app at https://developer.spotify.com/dashboard, ' +
        'then set spotify.clientId in doorman.config.json (see README).',
    );
  }
  return id;
}

const redirectUri = (config: Config) => `http://127.0.0.1:${config.spotify.redirectPort}/callback`;

async function tokenRequest(params: Record<string, string>): Promise<Token> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const body: any = await res.json();
  if (!res.ok) throw new Error(`Spotify token error: ${body.error_description ?? body.error}`);
  const prior = readJson<Token>(TOKEN_FILE);
  const token: Token = {
    access_token: body.access_token,
    refresh_token: body.refresh_token ?? params.refresh_token ?? prior?.refresh_token ?? '',
    expires_at: Date.now() + body.expires_in * 1000,
  };
  writeJson(TOKEN_FILE, token);
  return token;
}

export async function login(config: Config): Promise<void> {
  const id = clientId(config);
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(12).toString('base64url');
  const authUrl =
    'https://accounts.spotify.com/authorize?' +
    new URLSearchParams({
      client_id: id,
      response_type: 'code',
      redirect_uri: redirectUri(config),
      code_challenge_method: 'S256',
      code_challenge: challenge,
      scope: SCOPES,
      state,
    });

  const code = await new Promise<string>((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', redirectUri(config));
      if (url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(ok ? 'Doorman is connected to Spotify. You can close this tab.' : 'Login failed.');
      server.close();
      if (ok) resolve(url.searchParams.get('code')!);
      else reject(new Error(`Spotify login failed: ${url.searchParams.get('error') ?? 'bad state'}`));
    });
    server.on('error', reject);
    server.listen(config.spotify.redirectPort, '127.0.0.1', () => {
      console.log(`Open this URL in your browser to connect Spotify:\n\n${authUrl}\n`);
    });
  });

  await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(config),
    client_id: id,
    code_verifier: verifier,
  });
  console.log('Logged in. Token saved to data/spotify-token.json (gitignored).');
}

async function accessToken(config: Config): Promise<string> {
  const token = readJson<Token>(TOKEN_FILE);
  if (!token) throw new Error('Not logged in to Spotify. Run `doorman spotify login` first.');
  if (token.expires_at > Date.now() + 60_000) return token.access_token;
  const fresh = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: token.refresh_token,
    client_id: clientId(config),
  });
  return fresh.access_token;
}

async function api(token: string, url: string): Promise<any> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Spotify ${res.status} for ${url}: ${await res.text()}`);
  return res.json();
}

/** Pull top and followed artists into data/taste.json. */
export async function sync(config: Config, file: string): Promise<Taste> {
  const token = await accessToken(config);
  const artists = new Map<string, TasteArtist>();
  const add = (a: any, signal: string) => {
    if (!a?.id || !a?.name) return;
    const entry: TasteArtist = artists.get(a.id) ?? { name: a.name, id: a.id, signals: [] };
    if (!entry.signals.includes(signal)) entry.signals.push(signal);
    artists.set(a.id, entry);
  };

  for (const range of ['short_term', 'medium_term', 'long_term']) {
    const res = await api(token, `https://api.spotify.com/v1/me/top/artists?limit=50&time_range=${range}`);
    for (const a of res.items ?? []) add(a, `top:${range}`);
  }
  let next: string | null = 'https://api.spotify.com/v1/me/following?type=artist&limit=50';
  while (next) {
    const res: any = await api(token, next);
    for (const a of res.artists?.items ?? []) add(a, 'followed');
    next = res.artists?.next ?? null;
  }

  const taste: Taste = {
    syncedAt: new Date().toISOString(),
    artists: [...artists.values()].sort((a, b) => b.signals.length - a.signals.length),
  };
  writeJson(file, taste);
  return taste;
}
