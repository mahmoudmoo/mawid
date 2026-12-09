import { readFileSync } from 'node:fs';

import type { Language } from '../env';

interface Messages {
  [key: string]: string | Messages;
}

const cache = new Map<Language, Messages>();

function load(lang: Language): Messages {
  const cached = cache.get(lang);
  if (cached) return cached;
  const file = new URL(`../../../web/messages/${lang}.json`, import.meta.url);
  // Fixed relative path inside the repo; only `lang` (a closed union) varies.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as Messages;
  cache.set(lang, parsed);
  return parsed;
}

/**
 * Looks a string up in the dashboard's own message catalogue (`apps/web/messages/<lang>.json`),
 * so specs assert on the shipped copy instead of duplicating it. Dot-separated path, e.g. `home.title`.
 */
export function message(lang: Language, path: string): string {
  let node: string | Messages | undefined = load(lang);
  for (const key of path.split('.')) {
    // Keys come from spec source code, never from input.
    // eslint-disable-next-line security/detect-object-injection
    node = typeof node === 'object' ? node[key] : undefined;
  }
  if (typeof node !== 'string') {
    throw new Error(`Missing message "${path}" in ${lang}.json`);
  }
  return node;
}
