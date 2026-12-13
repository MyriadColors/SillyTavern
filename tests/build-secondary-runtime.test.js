import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSecondaryRuntime } from '../scripts/build-secondary-runtime.mjs';

const temporaryDirectories = [];
let projectRoot;
let outputDirectory;

function writeProjectFile(relativePath, content) {
    const filePath = path.join(projectRoot, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
}

function listFiles(directory, relativeDirectory = '') {
    return fs.readdirSync(path.join(directory, relativeDirectory), { withFileTypes: true }).flatMap(entry => {
        const relativePath = path.join(relativeDirectory, entry.name);
        if (entry.isDirectory()) {
            return listFiles(directory, relativePath);
        }
        return [relativePath.split(path.sep).join('/')];
    }).sort();
}

function readTree(directory) {
    return listFiles(directory).map(relativePath => [relativePath, fs.readFileSync(path.join(directory, relativePath))]);
}

beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sillytavern-secondary-runtime-source-'));
    temporaryDirectories.push(projectRoot);
    outputDirectory = path.join(projectRoot, 'build', 'secondary-runtime');

    writeProjectFile('server.js', 'import \'./src/server-leaf.js\';\n');
    writeProjectFile('package.json', JSON.stringify({ type: 'module', name: 'runtime-fixture' }));
    writeProjectFile('bun.lock', 'fixture lock content\n');
    writeProjectFile('backup.ts', 'export const backupFixture = true;\n');
    writeProjectFile('tsconfig.server.json', JSON.stringify({
        compilerOptions: { strict: true },
        include: ['backup.ts'],
    }));
    writeProjectFile('tsconfig.web.json', JSON.stringify({
        compilerOptions: { strict: true },
        include: ['public/scripts/core/collapse-newlines.ts'],
    }));
    writeProjectFile('src/server-leaf.js', 'export const serverLeaf = true;\n');
    writeProjectFile('src/plugin-loader.js', 'export function loadPlugin(url) { return import(url); }\n');
    writeProjectFile('public/index.html', '<!doctype html><title>Runtime fixture</title>\n');
    writeProjectFile('public/lib/vendor.mjs', 'export function loadModule(name) { return import(name); }\n');
    writeProjectFile('public/scripts/extensions.js', 'export function loadExtension(name) { return import(\'/scripts/extensions/\' + name + \'/manifest.js\'); }\n');
    writeProjectFile('default/content/themes/default/palette.json', '{"name":"fixture"}\n');
    writeProjectFile('public/scripts/core/collapse-newlines.js', 'export { collapseNewlines } from \'../../dist/scripts/core/collapse-newlines.js\';\n');
    writeProjectFile('public/scripts/core/collapse-newlines.ts', [
        'export function collapseNewlines(value: string): string {',
        '    return value.replaceAll(\'\\n\\n\', \'\\n\');',
        '}',
        '',
    ].join('\n'));
    writeProjectFile('public/user/local-settings.txt', 'user state must stay external\n');
    writeProjectFile('public/scripts/extensions/third-party/example.js', 'export const externalExtension = true;\n');
    writeProjectFile('data/local-state.txt', 'user data must stay external\n');
    writeProjectFile('config.yaml', 'dataRoot: ./data\n');
});

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

describe('secondary runtime application copy', () => {
    test('copies curated runtime files and emits TypeScript as Node-compatible ESM', async () => {
        await buildSecondaryRuntime({ projectRoot });

        expect(fs.existsSync(path.join(outputDirectory, 'server.js'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'src/server-leaf.js'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'src/plugin-loader.js'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'backup.js'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'public/index.html'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'public/scripts/extensions.js'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'public/lib/vendor.mjs'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'default/content/themes/default/palette.json'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'public/scripts/core/collapse-newlines.js'))).toBe(true);
        expect(fs.existsSync(path.join(outputDirectory, 'public/dist/scripts/core/collapse-newlines.js'))).toBe(true);
        expect(fs.readFileSync(path.join(outputDirectory, 'package.json'), 'utf8')).toBe(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
        expect(fs.readFileSync(path.join(outputDirectory, 'bun.lock'), 'utf8')).toBe('fixture lock content\n');
        expect(fs.existsSync(path.join(outputDirectory, 'config.yaml'))).toBe(false);
        expect(fs.existsSync(path.join(outputDirectory, 'data'))).toBe(false);
        expect(fs.existsSync(path.join(outputDirectory, 'public/user'))).toBe(false);
        expect(fs.existsSync(path.join(outputDirectory, 'public/scripts/extensions/third-party'))).toBe(false);

        const emittedModule = await import(pathToFileURL(path.join(outputDirectory, 'public/dist/scripts/core/collapse-newlines.js')));
        expect(emittedModule.collapseNewlines('a\n\nb')).toBe('a\nb');
    });

    test('rebuilds deterministically and removes stale files from the previous output', async () => {
        await buildSecondaryRuntime({ projectRoot });
        const firstBuild = readTree(outputDirectory);
        writeProjectFile('build/secondary-runtime/stale-file.txt', 'must not survive a rebuild\n');

        await buildSecondaryRuntime({ projectRoot });
        const secondBuild = readTree(outputDirectory);

        expect(secondBuild.map(([fileName]) => fileName)).toEqual(firstBuild.map(([fileName]) => fileName));
        expect(secondBuild.map(([fileName, content]) => [fileName, content.toString()])).toEqual(
            firstBuild.map(([fileName, content]) => [fileName, content.toString()]),
        );
    });

    test('preserves the previous output if a staged build fails', async () => {
        await buildSecondaryRuntime({ projectRoot });
        const existingOutput = fs.readFileSync(path.join(outputDirectory, 'backup.js'), 'utf8');
        writeProjectFile('public/scripts/core/collapse-newlines.ts', 'export function broken( {\n');

        await expect(buildSecondaryRuntime({ projectRoot })).rejects.toThrow();

        expect(fs.readFileSync(path.join(outputDirectory, 'backup.js'), 'utf8')).toBe(existingOutput);
    });

    test('fails closed when a local import does not resolve in the curated output', async () => {
        writeProjectFile('src/unresolved.js', 'export { missing } from \'./missing.js\';\n');

        await expect(buildSecondaryRuntime({ projectRoot })).rejects.toThrow('Unresolved local import');
    });

    test('fails closed when a dynamic import cannot be resolved statically', async () => {
        writeProjectFile('src/dynamic.js', 'export function loadModule(name) { return import(name); }\n');

        await expect(buildSecondaryRuntime({ projectRoot })).rejects.toThrow('Non-literal dynamic import');
    });

    test('refuses to replace an output directory not owned by the builder', async () => {
        fs.mkdirSync(outputDirectory, { recursive: true });
        writeProjectFile('build/secondary-runtime/local-file.txt', 'keep user-created output intact\n');

        await expect(buildSecondaryRuntime({ projectRoot })).rejects.toThrow('Refusing to replace an output directory');

        expect(fs.readFileSync(path.join(outputDirectory, 'local-file.txt'), 'utf8')).toBe('keep user-created output intact\n');
    });
});
