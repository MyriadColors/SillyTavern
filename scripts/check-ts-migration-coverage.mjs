import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const defaultProjectRoot = fileURLToPath(new URL('../', import.meta.url));
const projectDefinitions = [
    {
        name: 'server',
        configFile: 'tsconfig.server.json',
        requiredFiles: ['backup.ts'],
    },
    {
        name: 'web',
        configFile: 'tsconfig.web.json',
        requiredFiles: [
            'public/scripts/core/message-sound.ts',
            'public/scripts/core/collapse-newlines.ts',
            'public/scripts/core/extension-prompts.ts',
            'public/scripts/core/array-slash-command-values.ts',
            'public/scripts/core/openai-example-parser.ts',
            'public/scripts/core/world-info-character-book.ts',
        ],
    },
];
const typeScriptExtensions = ['.ts', '.tsx', '.mts', '.cts'];

function isTypeScriptFile(fileName) {
    const extension = path.extname(fileName);
    return typeScriptExtensions.includes(extension);
}

function toProjectPath(fileName, projectRoot) {
    const absolutePath = path.isAbsolute(fileName) ? fileName : path.resolve(projectRoot, fileName);
    return path.relative(projectRoot, absolutePath).split(path.sep).join('/');
}

export function getTypeScriptRootFiles(fileNames, projectRoot = defaultProjectRoot) {
    return fileNames
        .filter(isTypeScriptFile)
        .map(fileName => toProjectPath(fileName, projectRoot))
        .sort();
}

export function findMissingRequiredFiles(typeScriptRootFiles, requiredFiles) {
    const configuredFiles = new Set(typeScriptRootFiles);
    return requiredFiles.filter(fileName => !configuredFiles.has(fileName));
}

function readProjectConfig(configPath, projectRoot) {
    const configDiagnostics = [];
    const configHost = {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic(diagnostic) {
            configDiagnostics.push(diagnostic);
        },
    };
    const parsedConfig = ts.getParsedCommandLineOfConfigFile(configPath, {}, configHost);
    const diagnostics = [...configDiagnostics, ...(parsedConfig?.errors ?? [])];

    if (diagnostics.length > 0 || !parsedConfig) {
        const formatHost = {
            getCanonicalFileName: fileName => fileName,
            getCurrentDirectory: () => projectRoot,
            getNewLine: () => ts.sys.newLine,
        };
        const details = diagnostics.length > 0
            ? ts.formatDiagnostics(diagnostics, formatHost)
            : 'TypeScript did not return a parsed project configuration.';
        throw new Error(`Failed to parse ${path.relative(projectRoot, configPath)}:\n${details}`);
    }

    return parsedConfig.fileNames;
}

export function getMigrationCoverage(projectRoot = defaultProjectRoot) {
    return Object.fromEntries(projectDefinitions.map(({ name, configFile, requiredFiles }) => {
        const configPath = path.join(projectRoot, configFile);
        const fileNames = readProjectConfig(configPath, projectRoot);
        const typeScriptRootFiles = getTypeScriptRootFiles(fileNames, projectRoot);
        const declarationRootCount = typeScriptRootFiles.filter(fileName => (
            fileName.endsWith('.d.ts') || fileName.endsWith('.d.mts') || fileName.endsWith('.d.cts')
        )).length;

        return [name, {
            configFile,
            typeScriptRootFiles,
            checkedSourceFileCount: typeScriptRootFiles.length - declarationRootCount,
            declarationRootCount,
            missingRequiredFiles: findMissingRequiredFiles(typeScriptRootFiles, requiredFiles),
        }];
    }));
}

function runCoverageCheck() {
    try {
        const coverage = getMigrationCoverage();
        let hasMissingFiles = false;

        for (const [name, project] of Object.entries(coverage)) {
            console.log(`${name}: ${project.checkedSourceFileCount} TypeScript source files checked (${project.declarationRootCount} declaration roots included) in ${project.configFile}`);

            if (project.missingRequiredFiles.length > 0) {
                hasMissingFiles = true;
                for (const fileName of project.missingRequiredFiles) {
                    console.error(`Missing required ${name} TypeScript root: ${fileName}`);
                }
            }
        }

        if (hasMissingFiles) {
            process.exitCode = 1;
        }
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    runCoverageCheck();
}
