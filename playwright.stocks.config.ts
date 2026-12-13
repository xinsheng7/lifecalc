import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'./tests/e2e',testMatch:['stocks.spec.ts','stock-portfolio.spec.ts'],timeout:60000,use:{baseURL:process.env.STOCKS_TEST_URL??'http://127.0.0.1:3000',channel:'chrome'}});
