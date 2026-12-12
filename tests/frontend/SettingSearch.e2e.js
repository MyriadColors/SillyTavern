import { test, expect } from '@playwright/test';
import { testSetup } from './frontent-test-utils.js';

test.describe('Settings search', () => {
    test.beforeEach(testSetup.awaitST);

    test('highlights matching setting text but not headers', async ({ page }) => {
        await page.evaluate(() => {
            const settings = document.getElementById('user-settings-block-content');
            const matchingSetting = document.createElement('div');
            matchingSetting.id = 'setting-search-match';
            matchingSetting.textContent = 'CaseSensitivePhrase';
            const header = document.createElement('h4');
            header.id = 'setting-search-header';
            header.textContent = 'CaseSensitivePhrase';
            settings.replaceChildren(matchingSetting, header);

            const search = document.getElementById('settingsSearch');
            search.value = 'sensitivephrase';
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });

        await expect(page.locator('#setting-search-match')).toHaveClass('highlighted');
        await expect(page.locator('#setting-search-header')).not.toHaveClass('highlighted');
    });

    test('clears previous highlights when the query changes or becomes empty', async ({ page }) => {
        await page.evaluate(() => {
            const settings = document.getElementById('user-settings-block-content');
            const matchingSetting = document.createElement('div');
            matchingSetting.id = 'setting-search-match';
            matchingSetting.textContent = 'SearchTarget';
            settings.replaceChildren(matchingSetting);

            const search = document.getElementById('settingsSearch');
            search.value = 'target';
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });

        await expect(page.locator('#setting-search-match')).toHaveClass('highlighted');

        await page.evaluate(() => {
            const search = document.getElementById('settingsSearch');
            search.value = 'no match';
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await expect(page.locator('#setting-search-match')).not.toHaveClass('highlighted');

        await page.evaluate(() => {
            const search = document.getElementById('settingsSearch');
            search.value = 'target';
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await expect(page.locator('#setting-search-match')).toHaveClass('highlighted');

        await page.evaluate(() => {
            const search = document.getElementById('settingsSearch');
            search.value = '   ';
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await expect(page.locator('#setting-search-match')).not.toHaveClass('highlighted');
    });
});
