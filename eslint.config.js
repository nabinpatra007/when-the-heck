import ts from 'typescript-eslint';
export default ts.config(
  { ignores: ['node_modules', 'dist', 'test-results', 'playwright-report'] },
  ...ts.configs.recommended,
  { rules: { '@typescript-eslint/no-explicit-any': 'error' } },
);
