import { test, expect } from '@playwright/test';
import { testSetup } from './frontent-test-utils.js';

test.describe('World Info prompt insertion', () => {
    test.beforeEach(testSetup.awaitST);

    test('returns only enabled matching entries from the prompt helper', async ({ page }) => {
        const suffix = `${Date.now()}_${crypto.randomUUID()}`;
        const worldName = `ST_PROMPT_INSERTION_${suffix}`;
        const trigger = `prompt-insertion-trigger-${suffix}`;
        const enabledContent = `enabled-matching-content-${suffix}`;
        const disabledContent = `disabled-matching-content-${suffix}`;
        const nonMatchingContent = `enabled-non-matching-content-${suffix}`;

        const result = await page.evaluate(async ({ worldName, trigger, enabledContent, disabledContent, nonMatchingContent }) => {
            const {
                createNewWorldInfo,
                createWorldInfoEntry,
                deleteWorldInfo,
                getWorldInfoPrompt,
                loadWorldInfo,
                saveWorldInfo,
                selected_world_info,
                updateWorldInfoSettings,
                world_names,
            } = await import('./scripts/world-info.js');
            const previousSelection = [...selected_world_info];

            try {
                const created = await createNewWorldInfo(worldName, { interactive: false });
                if (!created) {
                    throw new Error(`Failed to create world info '${worldName}'`);
                }

                const world = await loadWorldInfo(worldName);
                if (!world) {
                    throw new Error(`Failed to load world info '${worldName}'`);
                }

                const enabledEntry = createWorldInfoEntry(worldName, world);
                enabledEntry.key = [trigger];
                enabledEntry.content = enabledContent;
                enabledEntry.ignoreBudget = true;

                const disabledEntry = createWorldInfoEntry(worldName, world);
                disabledEntry.key = [trigger];
                disabledEntry.content = disabledContent;
                disabledEntry.disable = true;
                disabledEntry.ignoreBudget = true;

                const nonMatchingEntry = createWorldInfoEntry(worldName, world);
                nonMatchingEntry.key = [`non-matching-trigger-${worldName}`];
                nonMatchingEntry.content = nonMatchingContent;
                nonMatchingEntry.ignoreBudget = true;

                await saveWorldInfo(worldName, world, true);
                updateWorldInfoSettings({}, [worldName]);

                const prompt = await getWorldInfoPrompt(
                    [trigger],
                    4096,
                    true,
                    {
                        trigger: 'normal',
                        personaDescription: '',
                        characterDescription: '',
                        characterPersonality: '',
                        characterDepthPrompt: '',
                        scenario: '',
                        creatorNotes: '',
                    },
                );

                return { worldInfoString: prompt.worldInfoString };
            } finally {
                try {
                    updateWorldInfoSettings({}, previousSelection);
                } finally {
                    if (world_names.includes(worldName)) {
                        await deleteWorldInfo(worldName);
                    }
                }
            }
        }, { worldName, trigger, enabledContent, disabledContent, nonMatchingContent });

        expect(result.worldInfoString).toContain(enabledContent);
        expect(result.worldInfoString).not.toContain(disabledContent);
        expect(result.worldInfoString).not.toContain(nonMatchingContent);
    });
});
