#!/usr/bin/env node
/**
 * i18n key parity for the Flutter app (Engineering Standards §8 `lint`): every message key in
 * the English template ARB must exist in the Arabic ARB and vice versa, and placeholders must
 * match. A missing key would silently fall back to English inside an Arabic, RTL screen.
 *
 * Usage: node scripts/check-arb-parity.mjs [l10n dir]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Message keys: everything except metadata (`@key`, `@@locale`). */
const messageKeys = (arb) => Object.keys(arb).filter((key) => !key.startsWith('@'));

/** `{name}` placeholders used in a message, sorted. */
const placeholders = (message) =>
  [...new Set([...String(message).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

/**
 * Compares two parsed ARB files.
 * @param {Record<string, unknown>} template the English template
 * @param {Record<string, unknown>} other a translation
 * @param {string} otherName label used in messages
 * @returns {string[]} problems; empty when the files are in parity
 */
export function compareArb(template, other, otherName) {
  const problems = [];
  const templateKeys = new Set(messageKeys(template));
  const otherKeys = new Set(messageKeys(other));

  for (const key of templateKeys) {
    if (!otherKeys.has(key)) problems.push(`${otherName}: missing key "${key}"`);
  }
  for (const key of otherKeys) {
    if (!templateKeys.has(key))
      problems.push(`${otherName}: extra key "${key}" not in the template`);
  }
  for (const key of templateKeys) {
    if (!otherKeys.has(key)) continue;
    const expected = placeholders(template[key]).join(',');
    const actual = placeholders(other[key]).join(',');
    if (expected !== actual) {
      problems.push(`${otherName}: "${key}" placeholders {${actual}} differ from {${expected}}`);
    }
  }
  return problems;
}

function main() {
  const dir = process.argv[2] ?? 'apps/mobile/lib/l10n';
  const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const problems = compareArb(read('app_en.arb'), read('app_ar.arb'), 'app_ar.arb');
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exit(1);
  }
  console.log('✓ Mobile ARB files are in parity (app_en.arb ↔ app_ar.arb)');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
