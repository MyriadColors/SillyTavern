import { test, expect } from '@playwright/test';
import { testSetup } from './frontent-test-utils.js';

test.describe('Accessibility roles', () => {
    test.beforeEach(testSetup.awaitST);

    test('applies roles to dynamically added buttons and list items', async ({ page }) => {
        await page.evaluate(() => {
            const button = document.createElement('div');
            button.id = 'a11y-test-button';
            button.className = 'menu_button';
            document.body.append(button);

            const list = document.createElement('div');
            list.id = 'a11y-test-list';
            list.className = 'list-group';
            const item = document.createElement('div');
            item.id = 'a11y-test-list-item';
            item.className = 'list-group-item';
            list.append(item);
            document.body.append(list);
        });

        await expect(page.locator('#a11y-test-button')).toHaveAttribute('role', 'button');
        await expect(page.locator('#a11y-test-list')).toHaveAttribute('role', 'list');
        await expect(page.locator('#a11y-test-list-item')).toHaveAttribute('role', 'listitem');
    });
});
