import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  // tsconfig deja el JSX sin transformar (lo hace Next); para importar un .tsx en un test hay que
  // transformarlo acá.
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    globals: true,
    environment: 'node',
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
});
