import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    passWithNoTests: true,
    // The barrel imports @mj-biz-apps/credentialing-server, whose generated resolvers import
    // @memberjunction/server, which validates its database settings when it is loaded
    // (mj/packages/MJServer/src/config.ts, LoadConfig). These unit tests open no connection; the
    // placeholders only satisfy that validation. Real values come from .env in `mj test run`.
    env: {
      DB_DATABASE: 'unit-tests-open-no-connection',
      DB_USERNAME: 'unit-tests-open-no-connection',
      DB_PASSWORD: 'unit-tests-open-no-connection',
    },
  },
});
