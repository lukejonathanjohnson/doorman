import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from './types.ts';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = path.join(ROOT, 'data');
export const p = (...parts: string[]) => path.join(ROOT, ...parts);

export function loadConfig(): Config {
  // The real config is personal and gitignored; start it from the tracked example.
  if (!fs.existsSync(p('doorman.config.json'))) {
    fs.copyFileSync(p('doorman.config.example.json'), p('doorman.config.json'));
    console.error('Created doorman.config.json from the example. Edit it to add your venues.');
  }
  const config = JSON.parse(fs.readFileSync(p('doorman.config.json'), 'utf8')) as Config;
  config.city ??= { name: 'London', dice: 'london', timezone: 'Europe/London' };
  dateFormat = makeDateFormat(config.city.timezone);
  return config;
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

const makeDateFormat = (timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
// Replaced by loadConfig() with the configured city's timezone.
let dateFormat = makeDateFormat('Europe/London');

/** YYYY-MM-DD in the configured city for an instant. */
export function localDate(d: Date | string): string {
  return dateFormat.format(typeof d === 'string' ? new Date(d) : d);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO week label, e.g. "2026-W51". */
export function isoWeek(date: string): string {
  const d = new Date(date + 'T12:00:00Z');
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Comparison key for names: lower-case, no accents, no leading "the", alphanumerics only. */
export function norm(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}
