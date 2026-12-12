/* global globalThis */
import { afterEach, describe, expect, test } from '@jest/globals';
import { CUSTOM_PROVIDER_API_VERSION } from '../public/scripts/custom-providers.js';
import * as extensionFixture from './fixtures/custom-provider-extension/index.js';

const originalSillyTavern = Object.getOwnPropertyDescriptor(globalThis, 'SillyTavern');

afterEach(() => {
    extensionFixture.onDisable();
    if (originalSillyTavern) {
        Object.defineProperty(globalThis, 'SillyTavern', originalSillyTavern);
    } else {
        delete globalThis.SillyTavern;
    }
});

describe('versioned extension API', () => {
    test('publishes Custom provider API version 1', () => {
        expect(CUSTOM_PROVIDER_API_VERSION).toBe(1);
    });

    test('fixture checks the API version and cleans up its registrations', () => {
        let apiVersion = 2;
        const registrations = [];
        const updates = [];
        let unregisterCalls = 0;
        const customProviders = {
            get apiVersion() {
                return apiVersion;
            },
            register(providerId, definition) {
                registrations.push({ providerId, definition });
                return {
                    update(nextDefinition) {
                        updates.push({ providerId, definition: nextDefinition });
                    },
                    unregister() {
                        unregisterCalls++;
                    },
                };
            },
        };

        Object.defineProperty(globalThis, 'SillyTavern', {
            configurable: true,
            value: { getContext: () => ({ customProviders }) },
            writable: true,
        });

        expect(() => extensionFixture.onActivate()).toThrow('requires Custom provider API version 1');
        expect(registrations).toHaveLength(0);

        apiVersion = 1;
        extensionFixture.onActivate();
        expect(registrations.map(item => item.providerId)).toEqual(['a', 'b']);

        extensionFixture.configure('https://fixture-a.test/v1', 'https://fixture-b.test/v1');
        expect(updates).toHaveLength(2);
        expect(updates.map(item => item.definition.defaults.custom_url)).toEqual([
            'https://fixture-a.test/v1',
            'https://fixture-b.test/v1',
        ]);

        extensionFixture.onDisable();
        extensionFixture.onDisable();
        expect(unregisterCalls).toBe(2);
    });
});
