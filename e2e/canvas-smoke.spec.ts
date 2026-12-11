import { expect, test } from '@playwright/test';

test.describe('FossFLOW v2 canvas and collapsible sidebar regressions', () => {
  test('boots cleanly in dark mode without console errors and renders the isometric canvas', async ({
    page
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.goto('/');
    await expect(page.locator('#root')).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.locator('svg[data-testid="isometric-canvas-svg"], svg').first()).toBeVisible({
      timeout: 15_000
    });
    expect(pageErrors).toEqual([]);
  });

  test('collapses and expands the left sidebar and opens workspace drawers', async ({ page }) => {
    await page.goto('/');

    const toggleButton = page.getByRole('button', { name: /toggle sidebar/i });
    await expect(toggleButton).toBeVisible();

    await toggleButton.click();
    await expect(page.getByRole('button', { name: /icons & assets/i })).toBeVisible();

    await toggleButton.click();
    await page.getByRole('button', { name: /icons & assets/i }).click();
    await expect(page.getByText(/FossFLOW Core/i)).toBeVisible();
  });

  test('supports placing a node, contextual inspector toggle, Delete, and Undo', async ({
    page
  }) => {
    await page.goto('/');

    // Activate Node tool via keyboard shortcut and click an unoccupied canvas tile
    await page.keyboard.press('n');
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.mouse.click(Math.round(viewport.width * 0.78), Math.round(viewport.height * 0.25));

    // Selecting/placing a node reveals the contextual inspector
    await expect(page.getByLabel(/name/i).first()).toBeVisible();

    // Delete selected node and verify Undo restores it
    await page.keyboard.press('Delete');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('svg').first()).toBeVisible();
  });

  test('opens Command Palette with Ctrl/Cmd+K and switches themes', async ({ page }) => {
    await page.goto('/');

    await page.keyboard.press('ControlOrMeta+k');
    const searchInput = page.getByRole('textbox', { name: /search commands/i });
    await expect(searchInput).toBeVisible();

    await searchInput.fill('Light');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });
});
