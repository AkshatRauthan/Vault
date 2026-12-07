import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { TelemetryReporter } from './src/core/telemetry-reporter.ts';

const backendCoreDir = resolve(__dirname, '../backend/core');
const testsSrcDir = resolve(__dirname, './src');

export default defineConfig({
  resolve: {
    alias: {
      '@core': backendCoreDir,
      '@vault-tests': testsSrcDir,
    },
  },
  test: {
    globals: true,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: [
      'default',
      ['junit', { outputFile: './reports/junit-latest.xml' }],
      new TelemetryReporter(),
    ],
    projects: [
      {
        extends: true,
        test: {
          name: 'engine',
          include: ['tests/engine/**/*.spec.ts'],
          pool: 'forks',
        },
      },
      {
        extends: true,
        test: {
          name: 'api',
          include: ['tests/api/**/*.spec.ts'],
          pool: 'forks',
          poolOptions: { forks: { singleFork: true } },
          sequence: { concurrent: false },
        },
      },
      {
        extends: true,
        test: {
          name: 'telemetry',
          include: ['tests/telemetry/**/*.spec.ts'],
          pool: 'forks',
          poolOptions: { forks: { singleFork: true } },
          testTimeout: 90_000,
        },
      },
    ],
  },
});
