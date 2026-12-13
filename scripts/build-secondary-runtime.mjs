import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import ts from 'typescript';

const defaultProjectRoot = fileURLToPath(new URL('../', import.meta.url));
const outputRelativePath = path.join('build', 'secondary-runtime');
const runtimeFiles = ['server.js', 'package.json', 'bun.lock'];
const runtimeDirectories = ['src', 'public', path.join('default', 'content')];
const excludedRuntimePaths = [
    'public/chats',
    'public/characters',
    'public/User Avatars',
    'public/backgrounds',
    'public/groups',
    'public/group chats',
    'public/worlds',
    'public/user',
    'public/themes',
    'public/OpenAI Settings',
    'public/KoboldAI Settings',
    'public/NovelAI Settings',
    'public/TextGen Settings',
    'public/instruct',
    'public/context',
    'public/scripts/extensions/third-party',
    'public/QuickReplies',
    'public/movingUI',
    'public/assets',
    'public/error',
    'public/dist',
    'public/css/bg_load.css',
    'public/css/user.css',
    'public/settings.json',
    'public/stats.json',
    'default/scaffold',
];
const excludedEntryNames = new Set([
    '.env',
    '.git',
    'config.conf',
    'config.yaml',
    'node_modules',
    'secrets.json',
]);
const declarationSuffixes = ['.d.ts', '.d.mts', '.d.cts'];
const typeScriptExtensions = new Set(['.ts', '.tsx', '.mts', '.cts']);
const opaqueVendorPrefixes = [
    'public/lib/',
    'public/scripts/extensions/quick-reply/lib/',
    'public/scripts/extensions/tts/lib/',
];
const runtimeDynamicImportFiles = new Set([
    'public/scripts/extensions.js',
    'src/plugin-loader.js',
]);

function toPosixPath(value) {
    return value.split(path.sep).join('/');
}

function isDeclarationFile(fileName) {
    return declarationSuffixes.some(suffix => fileName.endsWith(suffix));
}

function isTypeScriptSource(fileName) {
    return typeScriptExtensions.has(path.extname(fileName)) && !isDeclarationFile(fileName);
}

function isExcludedPath(relativePath) {
    const normalizedPath = toPosixPath(relativePath);
    if (normalizedPath.split('/').some(segment => excludedEntryNames.has(segment))) {
        return true;
    }

    return excludedRuntimePaths.some(excludedPath => (
        normalizedPath === excludedPath || normalizedPath.startsWith(`${excludedPath}/`)
    ));
}

function ensureDirectory(directoryPath) {
    if (fs.existsSync(directoryPath)) {
        const stats = fs.lstatSync(directoryPath);
        if (!stats.isDirectory() || stats.isSymbolicLink()) {
            throw new Error(`Expected a real directory at ${directoryPath}`);
        }
        return;
    }

    fs.mkdirSync(directoryPath, { recursive: true });
}

function copyRuntimeFile(projectRoot, stagingRoot, relativePath) {
    const sourcePath = path.join(projectRoot, relativePath);
    const stats = fs.lstatSync(sourcePath);
    if (!stats.isFile() || stats.isSymbolicLink()) {
        throw new Error(`Expected a regular runtime file at ${relativePath}`);
    }

    const destinationPath = path.join(stagingRoot, relativePath);
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    fs.copyFileSync(sourcePath, destinationPath);
}

function copyRuntimeDirectory(projectRoot, stagingRoot, relativeDirectory, discoveredTypeScriptFiles) {
    if (isExcludedPath(relativeDirectory)) {
        return;
    }

    const sourceDirectory = path.join(projectRoot, relativeDirectory);
    if (!fs.existsSync(sourceDirectory)) {
        throw new Error(`Required runtime directory is missing: ${relativeDirectory}`);
    }
    const sourceStats = fs.lstatSync(sourceDirectory);
    if (!sourceStats.isDirectory() || sourceStats.isSymbolicLink()) {
        throw new Error(`Expected a real runtime directory at ${relativeDirectory}`);
    }

    const destinationDirectory = path.join(stagingRoot, relativeDirectory);
    fs.mkdirSync(destinationDirectory, { recursive: true });
    const entries = fs.readdirSync(sourceDirectory, { withFileTypes: true })
        .sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

    for (const entry of entries) {
        const relativePath = path.join(relativeDirectory, entry.name);
        if (isExcludedPath(relativePath)) {
            continue;
        }
        if (entry.isSymbolicLink()) {
            throw new Error(`Symbolic links are not included in the runtime copy: ${toPosixPath(relativePath)}`);
        }

        const sourcePath = path.join(projectRoot, relativePath);
        if (entry.isDirectory()) {
            copyRuntimeDirectory(projectRoot, stagingRoot, relativePath, discoveredTypeScriptFiles);
            continue;
        }
        if (!entry.isFile()) {
            continue;
        }
        if (entry.name === 'secrets.json' || entry.name === '.env' || entry.name === 'config.yaml' || entry.name === 'config.conf') {
            continue;
        }
        if (isDeclarationFile(entry.name)) {
            continue;
        }
        if (isTypeScriptSource(entry.name)) {
            discoveredTypeScriptFiles.add(toPosixPath(relativePath));
            continue;
        }

        fs.copyFileSync(sourcePath, path.join(stagingRoot, relativePath));
    }
}

function getConfiguredTypeScriptSources(projectRoot, configFile) {
    const diagnostics = [];
    const configPath = path.join(projectRoot, configFile);
    const host = {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic(diagnostic) {
            diagnostics.push(diagnostic);
        },
    };
    const parsedConfig = ts.getParsedCommandLineOfConfigFile(configPath, {}, host);
    const allDiagnostics = [...diagnostics, ...(parsedConfig?.errors ?? [])];

    if (!parsedConfig || allDiagnostics.length > 0) {
        const formatHost = {
            getCanonicalFileName: fileName => fileName,
            getCurrentDirectory: () => projectRoot,
            getNewLine: () => ts.sys.newLine,
        };
        const details = allDiagnostics.length > 0
            ? ts.formatDiagnostics(allDiagnostics, formatHost)
            : 'TypeScript did not return a parsed project configuration.';
        throw new Error(`Failed to parse ${configFile}:\n${details}`);
    }

    return parsedConfig.fileNames
        .filter(fileName => isTypeScriptSource(fileName))
        .map(fileName => toPosixPath(path.relative(projectRoot, fileName)))
        .sort();
}

function getOutputPath(relativeSourcePath, projectName) {
    const parsedPath = path.parse(relativeSourcePath);
    if (parsedPath.ext === '.cts') {
        throw new Error(`CommonJS TypeScript is not supported in the ESM runtime copy: ${relativeSourcePath}`);
    }
    const outputExtension = parsedPath.ext === '.mts' ? '.mjs' : '.js';

    if (projectName === 'web') {
        const publicRelativePath = path.relative('public', relativeSourcePath);
        const parsedPublicPath = path.parse(publicRelativePath);
        return path.join('public', 'dist', parsedPublicPath.dir, `${parsedPublicPath.name}${outputExtension}`);
    }

    return path.join(parsedPath.dir, `${parsedPath.name}${outputExtension}`);
}

function createEmitEntries(projectRoot, configuredSources, projectName) {
    return configuredSources.map(relativeSourcePath => {
        const outputPath = getOutputPath(relativeSourcePath, projectName);
        const outputWithoutExtension = outputPath.slice(0, outputPath.length - path.extname(outputPath).length);
        return {
            in: path.join(projectRoot, relativeSourcePath),
            out: toPosixPath(outputWithoutExtension),
        };
    });
}

async function emitTypeScript(projectRoot, stagingRoot, discoveredTypeScriptFiles) {
    const serverSources = getConfiguredTypeScriptSources(projectRoot, 'tsconfig.server.json');
    const webSources = getConfiguredTypeScriptSources(projectRoot, 'tsconfig.web.json');
    const configuredSources = new Set([...serverSources, ...webSources]);
    const discoveredSources = new Set(discoveredTypeScriptFiles);
    const unconfiguredSources = [...discoveredSources].filter(fileName => !configuredSources.has(fileName)).sort();
    const missingSources = [...configuredSources].filter(fileName => !discoveredSources.has(fileName)).sort();

    if (unconfiguredSources.length > 0 || missingSources.length > 0) {
        const details = [
            ...unconfiguredSources.map(fileName => `Runtime TypeScript source is not in a strict config: ${fileName}`),
            ...missingSources.map(fileName => `Configured TypeScript source is not in the curated runtime tree: ${fileName}`),
        ];
        throw new Error(details.join('\n'));
    }

    const serverEntries = createEmitEntries(projectRoot, serverSources, 'server');
    const webEntries = createEmitEntries(projectRoot, webSources, 'web');

    if (serverEntries.length > 0) {
        await esbuild.build({
            entryPoints: serverEntries,
            bundle: false,
            format: 'esm',
            logLevel: 'silent',
            outdir: stagingRoot,
            platform: 'node',
            target: 'node20',
        });
    }

    if (webEntries.length > 0) {
        await esbuild.build({
            entryPoints: webEntries,
            bundle: false,
            format: 'esm',
            logLevel: 'silent',
            outdir: stagingRoot,
            platform: 'browser',
            target: 'es2022',
        });
    }
}

function listRuntimeModules(directoryPath, relativeDirectory = '') {
    const entries = fs.readdirSync(path.join(directoryPath, relativeDirectory), { withFileTypes: true })
        .sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

    return entries.flatMap(entry => {
        const relativePath = path.join(relativeDirectory, entry.name);
        if (entry.isDirectory()) {
            return listRuntimeModules(directoryPath, relativePath);
        }
        if (entry.isFile() && ['.js', '.mjs', '.cjs'].includes(path.extname(entry.name))) {
            return [path.join(directoryPath, relativePath)];
        }
        return [];
    });
}

function stripUrlSuffix(specifier) {
    const queryIndex = specifier.indexOf('?');
    const hashIndex = specifier.indexOf('#');
    let suffixIndex = specifier.length;

    if (queryIndex !== -1 && queryIndex < suffixIndex) {
        suffixIndex = queryIndex;
    }
    if (hashIndex !== -1 && hashIndex < suffixIndex) {
        suffixIndex = hashIndex;
    }

    return specifier.slice(0, suffixIndex);
}

function isExternalSpecifier(specifier) {
    return specifier.startsWith('node:')
        || specifier.startsWith('data:')
        || specifier.startsWith('blob:')
        || specifier.startsWith('#')
        || specifier.startsWith('//')
        || specifier.includes('://')
        || (!specifier.startsWith('./') && !specifier.startsWith('../') && !specifier.startsWith('/'));
}

function resolveLocalSpecifier(importerPath, specifier, stagingRoot) {
    const normalizedSpecifier = stripUrlSuffix(specifier);
    let resolvedPath;

    if (normalizedSpecifier.startsWith('/')) {
        if (normalizedSpecifier.startsWith('//')) {
            return null;
        }
        resolvedPath = path.resolve(stagingRoot, 'public', normalizedSpecifier.slice(1));
    } else {
        resolvedPath = path.resolve(path.dirname(importerPath), normalizedSpecifier);
    }

    const relativeTarget = path.relative(stagingRoot, resolvedPath);
    if (relativeTarget === '' || relativeTarget === '..' || relativeTarget.startsWith(`..${path.sep}`) || path.isAbsolute(relativeTarget)) {
        return null;
    }

    return fs.existsSync(resolvedPath) ? resolvedPath : null;
}

function validateModuleImports(stagingRoot) {
    for (const filePath of listRuntimeModules(stagingRoot)) {
        const relativeImporter = toPosixPath(path.relative(stagingRoot, filePath));
        const isOpaqueVendorModule = opaqueVendorPrefixes.some(prefix => relativeImporter.startsWith(prefix));
        const sourceText = fs.readFileSync(filePath, 'utf8');
        const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

        function validateSpecifier(specifier) {
            if (isExternalSpecifier(specifier)) {
                return;
            }

            if (!resolveLocalSpecifier(filePath, specifier, stagingRoot)) {
                const relativeImporter = toPosixPath(path.relative(stagingRoot, filePath));
                throw new Error(`Unresolved local import in ${relativeImporter}: ${specifier}`);
            }
        }

        function visit(node) {
            if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
                && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
                validateSpecifier(node.moduleSpecifier.text);
            } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
                const argument = node.arguments[0];
                if (!argument || !ts.isStringLiteralLike(argument)) {
                    if (isOpaqueVendorModule || runtimeDynamicImportFiles.has(relativeImporter)) {
                        return;
                    }
                    const location = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
                    throw new Error(`Non-literal dynamic import in ${relativeImporter}:${location.line + 1}`);
                }
                validateSpecifier(argument.text);
            } else if (ts.isCallExpression(node)
                && ts.isIdentifier(node.expression)
                && node.expression.text === 'require'
                && node.arguments.length === 1
                && ts.isStringLiteralLike(node.arguments[0])) {
                validateSpecifier(node.arguments[0].text);
            }

            node.forEachChild(visit);
        }

        visit(sourceFile);
    }
}

function writeBuildMarker(stagingRoot) {
    fs.writeFileSync(path.join(stagingRoot, '.secondary-runtime-generated'), 'SillyTavern secondary runtime v1\n');
}

function hasBuildMarker(directoryPath) {
    const markerPath = path.join(directoryPath, '.secondary-runtime-generated');
    return fs.existsSync(markerPath)
        && fs.readFileSync(markerPath, 'utf8') === 'SillyTavern secondary runtime v1\n';
}

function getExistingOutputStats(outputRoot) {
    try {
        return fs.lstatSync(outputRoot);
    } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
            return null;
        }
        throw error;
    }
}

function replaceGeneratedOutput(stagingRoot, outputRoot, buildRoot) {
    const outputStats = getExistingOutputStats(outputRoot);
    if (!outputStats) {
        fs.renameSync(stagingRoot, outputRoot);
        return;
    }

    if (!outputStats.isDirectory() || outputStats.isSymbolicLink() || !hasBuildMarker(outputRoot)) {
        throw new Error(`Refusing to replace an output directory not created by this builder: ${outputRoot}`);
    }

    const previousOutput = path.join(buildRoot, `.secondary-runtime-previous-${randomUUID()}`);
    fs.renameSync(outputRoot, previousOutput);
    try {
        fs.renameSync(stagingRoot, outputRoot);
    } catch (error) {
        fs.renameSync(previousOutput, outputRoot);
        throw error;
    }

    try {
        fs.rmSync(previousOutput, { recursive: true, force: false });
    } catch (error) {
        console.warn(`New runtime output is ready, but prior generated output could not be removed: ${error instanceof Error ? error.message : String(error)}`);
    }
}

export async function buildSecondaryRuntime({ projectRoot = defaultProjectRoot } = {}) {
    projectRoot = path.resolve(projectRoot);
    const buildRoot = path.join(projectRoot, 'build');
    const outputRoot = path.join(projectRoot, outputRelativePath);
    ensureDirectory(buildRoot);

    const stagingRoot = fs.mkdtempSync(path.join(buildRoot, '.secondary-runtime-stage-'));
    try {
        for (const relativePath of runtimeFiles) {
            copyRuntimeFile(projectRoot, stagingRoot, relativePath);
        }

        const discoveredTypeScriptFiles = new Set();
        for (const relativeDirectory of runtimeDirectories) {
            copyRuntimeDirectory(projectRoot, stagingRoot, relativeDirectory, discoveredTypeScriptFiles);
        }
        if (fs.existsSync(path.join(projectRoot, 'backup.ts'))) {
            discoveredTypeScriptFiles.add('backup.ts');
        }

        await emitTypeScript(projectRoot, stagingRoot, discoveredTypeScriptFiles);
        validateModuleImports(stagingRoot);
        writeBuildMarker(stagingRoot);
        replaceGeneratedOutput(stagingRoot, outputRoot, buildRoot);
        return outputRoot;
    } catch (error) {
        if (fs.existsSync(stagingRoot)) {
            fs.rmSync(stagingRoot, { recursive: true, force: true });
        }
        throw error;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const outputPath = await buildSecondaryRuntime();
        console.log(`Built secondary runtime application copy at ${outputPath}`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
