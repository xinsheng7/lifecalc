import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
import base from './playwright.config';
export default defineConfig({...base,workers:1,fullyParallel:false,testMatch:'**/finance-workflows.spec.ts',use:{...base.use,baseURL:'http://127.0.0.1:3020'},webServer:{...base.webServer,command:'npm run dev -- --port 3020',url:'http://127.0.0.1:3020',reuseExistingServer:false,env:{LIFECALC_DB_PATH:resolve('tmp',`finance-workflows-e2e-${Date.now()}.db`)}}});
