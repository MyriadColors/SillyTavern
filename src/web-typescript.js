import esbuild from 'esbuild';
import path from 'node:path';
import { serverDirectory } from './server-directory.js';

const publicDirectory = path.join(serverDirectory, 'public');
const typeScriptEntries = [
    path.join(publicDirectory, 'scripts/core/message-sound.ts'),
    path.join(publicDirectory, 'scripts/core/collapse-newlines.ts'),
    path.join(publicDirectory, 'scripts/core/extension-prompts.ts'),
    path.join(publicDirectory, 'scripts/core/array-slash-command-values.ts'),
    path.join(publicDirectory, 'scripts/core/openai-example-parser.ts'),
    path.join(publicDirectory, 'scripts/core/world-info-character-book.ts'),
];

export async function compileWebTypeScriptModules() {
    await esbuild.build({
        entryPoints: typeScriptEntries,
        bundle: false,
        format: 'esm',
        outbase: publicDirectory,
        outdir: path.join(publicDirectory, 'dist'),
        platform: 'browser',
    });
}
