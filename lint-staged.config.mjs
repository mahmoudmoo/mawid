/**
 * Runs on staged files before every commit. ESLint runs from each workspace
 * root so it picks up that workspace's flat config.
 * @type {import('lint-staged').Configuration}
 */
const workspaces = ['apps/api', 'apps/web', 'packages/shared'];

const quote = (files) => files.map((f) => `"${f}"`).join(' ');
/** Prettier ignores the Flutter app (dart format owns it); leaving its files out also keeps the
 * command under the Windows command-line limit when a commit touches many Dart/asset files. */
const isMobile = (file) => file.replaceAll('\\', '/').includes('/apps/mobile/');

const config = {
  '*': (files) => {
    const rest = files.filter((f) => !isMobile(f));
    return rest.length > 0 ? `prettier --write --ignore-unknown ${quote(rest)}` : [];
  },
};

for (const ws of workspaces) {
  config[`${ws}/**/*.{ts,tsx}`] = (files) =>
    `pnpm --dir ${ws} exec eslint --max-warnings=0 --fix ${quote(files)}`;
}

// Flutter: same formatter CI checks (`pnpm mobile:format`). Formats the app's source folders rather
// than listing every staged file, which overflows the Windows command-line limit on large commits.
config['apps/mobile/**/*.dart'] = () => 'dart format apps/mobile/lib apps/mobile/test';

export default config;
