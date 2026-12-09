import { node } from '@mawid/config/eslint/node';

export default [
  { ignores: ['playwright-report/**', 'test-results/**'] },
  ...node({ tsconfigRootDir: import.meta.dirname }),
];
