import { expect, test } from '@playwright/test';

test.describe('FossFLOW canvas smoke and interaction regressions', () => {
  test('boots cleanly without uncaught page errors and renders the canvas', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.goto('/');
    await expect(page.locator('#root')).toBeVisible();

    // Ensure primary canvas container mounts and stays interactive
    await expect(page.locator('svg').first()).toBeVisible({ timeout: 15_000 });
    expect(pageErrors).toEqual([]);
  });

  test('left-click dragging empty canvas pans smoothly without opening context menu', async ({
    page
  }) => {
    await page.goto('/');
    await expect(page.locator('svg').first()).toBeVisible({ timeout: 15_000 });

    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    const startX = Math.round(viewport.width * 0.5);
    const startY = Math.round(viewport.height * 0.5);

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 120, startY + 60, { steps: 6 });
    await page.mouse.up();

    // Regression guard: empty-area pan must not leave a stale context menu open
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
});
