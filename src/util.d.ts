import type { ChalkInstance } from 'chalk';

export const color: ChalkInstance;
export function setConfigFilePath(configFilePath: string): void;
export function getConfig(): Record<string, unknown>;
export function getConfigValue<T>(key: string, defaultValue: T, typeConverter?: null): T | string;
export function getConfigValue(key: string, defaultValue: boolean, typeConverter: 'boolean'): boolean;
export function getConfigValue(key: string, defaultValue: number | null, typeConverter: 'number'): number | null;
export interface VersionInfo {
    agent: string;
    pkgVersion: string;
    gitRevision: string | null;
    gitBranch: string | null;
    commitDate: string | null;
    isLatest: boolean;
}
export function getVersion(): Promise<VersionInfo>;
export function tryParse(str: string, fallback?: unknown): unknown;
export function keyToEnv(key: string): string;
