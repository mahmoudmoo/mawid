/**
 * Conventional Commits, enforced by the Husky commit-msg hook.
 * Scopes are the areas from Engineering Standards §4: `repo` covers root tooling and shared config,
 * `db` the Prisma schema and migrations, `ai` the assistant, `booking` the booking domain,
 * `deploy` the Vercel/Neon deployment. Dependabot's `deps` scope is allowed too.
 * @type {import('@commitlint/types').UserConfig}
 */
const config = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'api',
        'web',
        'mobile',
        'db',
        'ai',
        'auth',
        'booking',
        'ci',
        'deploy',
        'docs',
        'repo',
        'deps',
      ],
    ],
  },
};

export default config;
