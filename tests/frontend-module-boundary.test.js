import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from '@jest/globals';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const coreDirectory = path.join(projectRoot, 'public', 'scripts', 'core');
const compositionRoot = path.join(projectRoot, 'public', 'script.js');
const sourceExtensions = ['.js', '.mjs', '.ts', '.mts'];

function isModuleSource(fileName) {
    return sourceExtensions.some(extension => fileName.endsWith(extension));
}

function listModuleFiles(directory) {
    if (!fs.existsSync(directory)) {
        return [];
    }

    return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return listModuleFiles(entryPath);
        }
        if (entry.isFile() && isModuleSource(entry.name)) {
            return [entryPath];
        }
        return [];
    });
}

function getModuleSpecifiers(sourceText, fileName) {
    const scriptKind = fileName.endsWith('.ts') || fileName.endsWith('.mts')
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JS;
    const sourceFile = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
    const specifiers = [];

    function visit(node) {
        let moduleSpecifier;

        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
            moduleSpecifier = node.moduleSpecifier;
        } else if (ts.isCallExpression(node)
            && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            moduleSpecifier = node.arguments[0];
        } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
            moduleSpecifier = node.argument.literal;
        }

        if (moduleSpecifier && ts.isStringLiteralLike(moduleSpecifier)) {
            specifiers.push({
                specifier: moduleSpecifier.text,
                line: sourceFile.getLineAndCharacterOfPosition(moduleSpecifier.getStart(sourceFile)).line + 1,
            });
        }

        node.forEachChild(visit);
    }

    visit(sourceFile);
    return specifiers;
}

function targetsCompositionRoot(fileName, specifier) {
    if (specifier.startsWith('/') && !specifier.startsWith('//')) {
        return new URL(specifier, 'https://sillytavern.invalid/').pathname === '/script.js';
    }

    if (specifier.startsWith('./') || specifier.startsWith('../')) {
        return fileURLToPath(new URL(specifier, pathToFileURL(fileName))) === compositionRoot;
    }

    return false;
}

function findCompositionRootImports(sourceText, fileName) {
    return getModuleSpecifiers(sourceText, fileName)
        .filter(({ specifier }) => targetsCompositionRoot(fileName, specifier));
}

describe('frontend module dependency boundary', () => {
    test('allows an extracted module to import a local leaf', () => {
        const modulePath = path.join(coreDirectory, 'example.js');
        const imports = findCompositionRootImports('import { helper } from \'./helper.js\';', modulePath);

        expect(imports).toEqual([]);
    });

    test('detects composition-root static imports', () => {
        const modulePath = path.join(coreDirectory, 'example.ts');
        const imports = findCompositionRootImports('import \'../../script.js\';', modulePath);

        expect(imports).toHaveLength(1);
        expect(imports[0].specifier).toBe('../../script.js');
    });

    test('detects composition-root re-exports', () => {
        const modulePath = path.join(coreDirectory, 'example.ts');
        const imports = findCompositionRootImports('export { value } from \'../../script.js\';', modulePath);

        expect(imports).toHaveLength(1);
        expect(imports[0].specifier).toBe('../../script.js');
    });

    test('detects composition-root dynamic imports', () => {
        const modulePath = path.join(coreDirectory, 'example.ts');
        const imports = findCompositionRootImports('import(\'../../script.js\');', modulePath);

        expect(imports).toHaveLength(1);
        expect(imports[0].specifier).toBe('../../script.js');
    });

    test('detects composition-root type imports', () => {
        const modulePath = path.join(coreDirectory, 'example.ts');
        const imports = findCompositionRootImports('type CompositionRoot = import(\'../../script.js\').CompositionRoot;', modulePath);

        expect(imports).toHaveLength(1);
        expect(imports[0].specifier).toBe('../../script.js');
    });

    test('detects root-relative composition-root imports', () => {
        const modulePath = path.join(coreDirectory, 'example.js');
        const imports = findCompositionRootImports('import \'/script.js?cache=1\';', modulePath);

        expect(imports).toHaveLength(1);
        expect(imports[0].specifier).toBe('/script.js?cache=1');
    });

    test('core modules do not import the composition root', () => {
        const violations = listModuleFiles(coreDirectory).flatMap(filePath => {
            const sourceText = fs.readFileSync(filePath, 'utf8');
            return findCompositionRootImports(sourceText, filePath).map(({ specifier, line }) => ({
                file: path.relative(projectRoot, filePath),
                line,
                specifier,
            }));
        });

        expect(violations).toEqual([]);
    });
});
