import { describe, expect, test } from '@jest/globals';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    findMissingRequiredFiles,
    getMigrationCoverage,
    getTypeScriptRootFiles,
} from '../scripts/check-ts-migration-coverage.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

describe('TypeScript migration coverage', () => {
    test('counts TypeScript roots but excludes JavaScript roots', () => {
        const files = [
            path.join(projectRoot, 'src', 'typed.ts'),
            path.join(projectRoot, 'src', 'types.d.ts'),
            path.join(projectRoot, 'src', 'unchecked.js'),
        ];

        expect(getTypeScriptRootFiles(files, projectRoot)).toEqual([
            'src/typed.ts',
            'src/types.d.ts',
        ]);
    });

    test('reports required migrated files missing from a project', () => {
        expect(findMissingRequiredFiles(['backup.ts'], ['backup.ts', 'src/migrated.ts'])).toEqual([
            'src/migrated.ts',
        ]);
    });

    test('keeps the server pilot and all six migrated frontend leaves in their strict projects', () => {
        const coverage = getMigrationCoverage(projectRoot);

        expect(coverage.server.missingRequiredFiles).toEqual([]);
        expect(coverage.web.missingRequiredFiles).toEqual([]);
        expect(coverage.server.checkedSourceFileCount).toBe(1);
        expect(coverage.server.declarationRootCount).toBe(7);
        expect(coverage.web.checkedSourceFileCount).toBe(6);
        expect(coverage.web.declarationRootCount).toBe(1);
        expect(coverage.server.typeScriptRootFiles).toContain('backup.ts');
        expect(coverage.web.typeScriptRootFiles).toEqual(expect.arrayContaining([
            'public/scripts/core/message-sound.ts',
            'public/scripts/core/collapse-newlines.ts',
            'public/scripts/core/extension-prompts.ts',
            'public/scripts/core/array-slash-command-values.ts',
            'public/scripts/core/openai-example-parser.ts',
            'public/scripts/core/world-info-character-book.ts',
        ]));
    });
});
