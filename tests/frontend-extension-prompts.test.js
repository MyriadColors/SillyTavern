import { describe, expect, test } from '@jest/globals';
import {
    MAX_INJECTION_DEPTH,
    extension_prompt_roles,
    extension_prompt_types,
} from '../public/scripts/core/extension-prompts.js';

describe('extension prompt constants', () => {
    test('exports the established prompt positions', () => {
        expect(extension_prompt_types).toEqual({
            NONE: -1,
            IN_PROMPT: 0,
            IN_CHAT: 1,
            BEFORE_PROMPT: 2,
        });
    });

    test('exports the established prompt roles', () => {
        expect(extension_prompt_roles).toEqual({
            SYSTEM: 0,
            USER: 1,
            ASSISTANT: 2,
        });
    });

    test('keeps the established injection depth', () => {
        expect(MAX_INJECTION_DEPTH).toBe(10000);
    });

    test('keeps the prompt maps mutable', () => {
        expect(Object.isFrozen(extension_prompt_types)).toBe(false);
        expect(Object.isFrozen(extension_prompt_roles)).toBe(false);

        for (const key of Object.keys(extension_prompt_types)) {
            expect(Object.getOwnPropertyDescriptor(extension_prompt_types, key)?.writable).toBe(true);
        }
        for (const key of Object.keys(extension_prompt_roles)) {
            expect(Object.getOwnPropertyDescriptor(extension_prompt_roles, key)?.writable).toBe(true);
        }
    });
});
