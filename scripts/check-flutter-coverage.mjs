#!/usr/bin/env node
/**
 * Coverage gate for the Flutter app (Engineering Standards §7): at least 80 % of lines in
 * `apps/mobile/lib/**`, excluding generated code (`*.g.dart`, `*.freezed.dart`, gen-l10n output)
 * and `main.dart` (bootstrap only, exercised by the integration tests).
 *
 * `flutter test --coverage` has no threshold option, so `pnpm mobile:test` runs this after it.
 * Usage: node scripts/check-flutter-coverage.mjs [lcov path] [min %]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXCLUDED = [
  /\.g\.dart$/,
  /\.freezed\.dart$/,
  /(^|\/)lib\/l10n\/gen\//,
  /(^|\/)lib\/main\.dart$/,
];

/**
 * Parses lcov text into per-file line totals, dropping excluded files.
 * @param {string} lcov
 * @returns {{ file: string, found: number, hit: number }[]}
 */
export function parseLcov(lcov) {
  const files = [];
  let current = null;
  for (const raw of lcov.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('SF:')) {
      current = { file: line.slice(3).replaceAll('\\', '/'), found: 0, hit: 0 };
    } else if (line.startsWith('DA:') && current) {
      const [, count] = line.slice(3).split(',');
      current.found += 1;
      if (Number(count) > 0) current.hit += 1;
    } else if (line === 'end_of_record' && current) {
      files.push(current);
      current = null;
    }
  }
  return files.filter((f) => !EXCLUDED.some((pattern) => pattern.test(f.file)));
}

/**
 * @param {{ found: number, hit: number }[]} files
 * @returns {number} covered lines in percent (100 when there is nothing to cover)
 */
export function linePercent(files) {
  const found = files.reduce((sum, f) => sum + f.found, 0);
  const hit = files.reduce((sum, f) => sum + f.hit, 0);
  return found === 0 ? 100 : (hit / found) * 100;
}

function main() {
  const [lcovPath = 'apps/mobile/coverage/lcov.info', min = '80'] = process.argv.slice(2);
  const files = parseLcov(readFileSync(lcovPath, 'utf8'));
  const percent = linePercent(files);
  const weakest = [...files]
    .map((f) => ({ ...f, percent: linePercent([f]) }))
    .filter((f) => f.percent < 100)
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 5);

  for (const f of weakest) {
    console.log(`  ${f.percent.toFixed(1).padStart(5)} %  ${f.file}`);
  }
  const summary = `Flutter line coverage: ${percent.toFixed(2)} % over ${files.length} files (min ${min} %)`;
  if (percent < Number(min)) {
    console.error(`✗ ${summary}`);
    process.exit(1);
  }
  console.log(`✓ ${summary}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
