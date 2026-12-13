import { afterEach, describe, expect, test } from '@jest/globals';
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const fixturePath = path.join(projectRoot, 'tests/fixtures/runtime-emit/representative.ts');
const buildDirectories = [];

afterEach(() => {
    for (const directory of buildDirectories.splice(0)) {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

describe('secondary ESM runtime emit proof', () => {
    test('emits separate ESM modules that Node can import and execute', async () => {
        const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'sillytavern-runtime-emit-'));
        buildDirectories.push(outputDirectory);
        fs.writeFileSync(path.join(outputDirectory, 'package.json'), JSON.stringify({ type: 'module' }));

        await esbuild.build({
            entryPoints: [
                { in: fixturePath, out: 'tests/fixtures/runtime-emit/representative' },
                { in: path.join(projectRoot, 'src/arena-models.js'), out: 'src/arena-models' },
                { in: path.join(projectRoot, 'public/scripts/core/collapse-newlines.js'), out: 'public/scripts/core/collapse-newlines' },
                { in: path.join(projectRoot, 'public/scripts/core/collapse-newlines.ts'), out: 'public/dist/scripts/core/collapse-newlines' },
            ],
            bundle: false,
            format: 'esm',
            outdir: outputDirectory,
            platform: 'node',
            target: 'node20',
        });

        const emittedFixturePath = path.join(outputDirectory, 'tests/fixtures/runtime-emit/representative.js');
        const emittedSource = fs.readFileSync(emittedFixturePath, 'utf8');
        expect(emittedSource).toContain('../../../src/arena-models.js');
        expect(emittedSource).toContain('../../../public/scripts/core/collapse-newlines.js');

        const emittedModule = await import(pathToFileURL(emittedFixturePath));
        expect(emittedModule.getRuntimeEmitResult()).toEqual({
            backend: true,
            frontend: 'one\ntwo',
        });
    });
});
