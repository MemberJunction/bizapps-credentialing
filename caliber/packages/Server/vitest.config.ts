import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    // These packages import @mj-biz-apps/caliber-server and Credentialing's server packages, which load
    // @memberjunction/server, which validates its database settings when it is loaded. These unit tests open no
    // connection; the placeholders only satisfy that validation.
    env: {
      DB_DATABASE: 'unit-tests-open-no-connection',
      DB_USERNAME: 'unit-tests-open-no-connection',
      DB_PASSWORD: 'unit-tests-open-no-connection',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**'],
    },
  },
});
