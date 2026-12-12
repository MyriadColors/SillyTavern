import { describe, expect, test } from '@jest/globals';
import { wrapArrayValue, unwrapArrayValue } from '../public/scripts/core/array-slash-command-values.js';
import { parseExampleMessages } from '../public/scripts/core/openai-example-parser.js';
import { shouldPlayMessageSound } from '../public/scripts/core/message-sound.js';
import { convertCharacterBookData } from '../public/scripts/core/world-info-character-book.js';

describe('extracted frontend behavior', () => {
    test('parses user, character, and group example messages', () => {
        const dependencies = {
            userName: 'User',
            characterName: 'Bot',
            groupNames: ['Alice'],
            isGroupChat: true,
            appendNamesForGroup: true,
        };

        expect(parseExampleMessages('Example\nUser: hello\nBot: welcome\nAlice: greetings', dependencies)).toEqual([
            { role: 'system', content: 'User: hello', name: 'example_user' },
            { role: 'system', content: 'Alice: Bot: welcome\n greetings', name: 'example_assistant' },
        ]);
    });

    test('wraps values while preserving the stringify option', () => {
        expect(wrapArrayValue('', false)).toBe('[]');
        expect(wrapArrayValue('[1,2]', false)).toBe('[1,2]');
        expect(wrapArrayValue('1', false)).toBe('["1"]');
        expect(wrapArrayValue('1', true)).toBe('[1]');
        expect(wrapArrayValue('{"key":"value"}', false)).toBe('[{"key":"value"}]');
        expect(wrapArrayValue('plain text', false)).toBe('["plain text"]');
    });

    test('unwraps the first array value and passes through other input', () => {
        expect(unwrapArrayValue('["hello","world"]')).toBe('hello');
        expect(unwrapArrayValue('[null]')).toBe('');
        expect(unwrapArrayValue('[{"key":"value"}]')).toBe('{"key":"value"}');
        expect(unwrapArrayValue('[]')).toBe('');
        expect(unwrapArrayValue('plain text')).toBe('plain text');
    });

    test('converts character-book entries without losing original data', () => {
        const characterBook = {
            entries: [{
                keys: ['dragon'],
                secondary_keys: ['fire'],
                comment: 'Dragon lore',
                content: 'A dragon lives here.',
                enabled: true,
                insertion_order: 3,
                extensions: { depth: 9, role: 1, display_index: 5, probability: 60 },
            }],
        };
        const result = convertCharacterBookData(characterBook, {
            entryTemplate: { constant: false, selective: false },
            positions: { before: 1, after: 2 },
            andAnyLogic: 0,
            defaultDepth: 4,
            defaultWeight: 100,
            systemRole: 0,
        });

        expect(characterBook.entries[0].id).toBe(0);
        expect(result.originalData).toBe(characterBook);
        expect(result.entries[0]).toMatchObject({
            uid: 0,
            key: ['dragon'],
            keysecondary: ['fire'],
            comment: 'Dragon lore',
            content: 'A dragon lives here.',
            disable: false,
            order: 3,
            depth: 9,
            role: 1,
            displayIndex: 5,
            probability: 60,
        });
    });

    test('keeps message-sound gating and force override semantics', () => {
        expect(shouldPlayMessageSound({ soundEnabled: false, playWhenUnfocused: false, browserHasFocus: true })).toBe(false);
        expect(shouldPlayMessageSound({ soundEnabled: true, playWhenUnfocused: false, browserHasFocus: true })).toBe(true);
        expect(shouldPlayMessageSound({ soundEnabled: true, playWhenUnfocused: true, browserHasFocus: true })).toBe(false);
        expect(shouldPlayMessageSound({ soundEnabled: false, playWhenUnfocused: true, browserHasFocus: true, force: true })).toBe(true);
    });

    test('collapses repeated line feeds while preserving other characters', async () => {
        const { collapseNewlines } = await import('../public/scripts/core/collapse-newlines.js');
        expect(collapseNewlines('')).toBe('');
        expect(collapseNewlines('one\n\ntwo')).toBe('one\ntwo');
        expect(collapseNewlines('\n\n\n')).toBe('\n');
        expect(collapseNewlines('left\r\n\r\nright')).toBe('left\r\n\r\nright');
    });
});
