import { node } from '@mawid/config/eslint/node';

export default [
  // Output of `prisma generate`.
  { ignores: ['src/generated/**'] },
  ...node({ tsconfigRootDir: import.meta.dirname }),
];
