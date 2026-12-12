import { compileWebTypeScriptModules } from '../src/web-typescript.js';

export default async function setupWebTypeScript() {
    await compileWebTypeScriptModules();
}
