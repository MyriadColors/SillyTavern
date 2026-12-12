import { test, expect } from '@playwright/test';
import { testSetup } from './frontent-test-utils.js';

test.describe('Task 2.4 characterization', () => {
    test.beforeEach(testSetup.awaitST);

    test('parses example messages with the existing speaker contract', async ({ page }) => {
        const messages = await page.evaluate(async () => {
            const { name1, name2 } = await import('./script.js');
            const { parseExampleIntoIndividual } = await import('./scripts/openai.js');

            return parseExampleIntoIndividual(`Example header\n${name1}: hello\n${name2}: welcome`, false);
        });

        expect(messages).toEqual([
            { role: 'system', content: 'hello', name: 'example_user' },
            { role: 'system', content: 'welcome', name: 'example_assistant' },
        ]);
    });

    test('converts character-book entries and assigns missing identifiers', async ({ page }) => {
        const converted = await page.evaluate(async () => {
            const { convertCharacterBook } = await import('./scripts/world-info.js');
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
            const result = convertCharacterBook(characterBook);
            return {
                assignedId: characterBook.entries[0].id,
                entry: result.entries[0],
            };
        });

        expect(converted.assignedId).toBe(0);
        expect(converted.entry).toMatchObject({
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

    test('keeps array slash-command wrapping and unwrapping behavior', async ({ page }) => {
        const output = await page.evaluate(async () => {
            const { executeSlashCommandsWithOptions } = await import('./scripts/slash-commands.js');
            return (await executeSlashCommandsWithOptions('/array-wrap hello || /array-unwrap {{pipe}}')).pipe;
        });

        expect(output).toBe('hello');
    });

    test('keeps message-sound settings and force behavior', async ({ page }) => {
        const playCount = await page.evaluate(async () => {
            const { playMessageSound, power_user } = await import('./scripts/power-user.js');
            const audio = document.getElementById('audio_message_sound');
            const originalPlay = audio.play;
            const originalSoundSetting = power_user.play_message_sound;
            const originalUnfocusedSetting = power_user.play_sound_unfocused;
            let count = 0;

            try {
                audio.play = () => {
                    count++;
                    return Promise.resolve();
                };
                power_user.play_message_sound = false;
                power_user.play_sound_unfocused = false;
                playMessageSound();
                power_user.play_message_sound = true;
                playMessageSound();
                power_user.play_message_sound = false;
                playMessageSound({ force: true });
                return count;
            } finally {
                audio.play = originalPlay;
                power_user.play_message_sound = originalSoundSetting;
                power_user.play_sound_unfocused = originalUnfocusedSetting;
            }
        });

        expect(playCount).toBe(2);
    });
});
