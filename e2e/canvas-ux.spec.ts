import { expect, type Page, test } from '@playwright/test';

interface ErrorCollectors {
  pageErrors: Error[];
  consoleErrors: string[];
}

function attachErrorCollectors(page: Page): ErrorCollectors {
  const pageErrors: Error[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err);
  });

  page.on('console', (msg) => {
    if (msg.type() !== 'error') {
      return;
    }
    const text = msg.text();
    const url = msg.location().url;
    // Preview server has no API backend, so the initial storage probe returns 404.
    if (url.includes('/api/storage/status') && text.includes('404')) {
      return;
    }
    consoleErrors.push(text);
  });

  return { pageErrors, consoleErrors };
}

test.describe('FossFLOW canvas UX regressions', () => {
  test('loads Microservices Platform starter template and wraps multi-selection in a zone', async ({
    page
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/');
    await expect(page.getByRole('application')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Diagrams', exact: true }).click();
    const diagramsPanel = page.getByRole('region', { name: 'Diagrams panel' });
    await expect(diagramsPanel).toBeVisible();

    await diagramsPanel
      .getByRole('button', { name: 'New diagram from Microservices Platform' })
      .click();

    await expect(page.getByRole('application', { name: /microservices platform/i })).toBeVisible();
    const canvas = page.getByTestId('isometric-canvas');
    await expect(canvas.getByText('API Gateway')).toBeVisible();
    expect(await canvas.locator('[data-node-id]').count()).toBeGreaterThanOrEqual(2);

    await page.getByRole('button', { name: 'Close panel' }).click();

    await page.keyboard.press('ControlOrMeta+a');

    const multiSelectBar = page.getByRole('toolbar', { name: 'Multi-selection actions' });
    await expect(multiSelectBar).toBeVisible();
    const wrapInZoneButton = multiSelectBar.getByRole('button', { name: 'Wrap in Zone' });
    await expect(wrapInZoneButton).toBeVisible();
    await expect(multiSelectBar.getByRole('button', { name: 'Align Iso X' })).toBeVisible();
    await expect(multiSelectBar.getByRole('button', { name: 'Align Iso Y' })).toBeVisible();

    await wrapInZoneButton.click();

    await expect(canvas.getByText('Group')).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('supports creating, switching, and deleting multi-view tabs', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/');
    await expect(page.getByRole('application')).toBeVisible({ timeout: 15_000 });

    const tablist = page.getByRole('tablist', { name: 'Diagram views' });
    await expect(tablist).toBeVisible();

    const tabs = tablist.getByRole('tab');
    await expect(tabs).toHaveCount(1);
    await expect(tablist.getByRole('button', { name: /^Delete view / })).toBeDisabled();

    await page.getByRole('button', { name: 'Add view' }).click();
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

    await tabs.first().click();
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'false');

    const secondTabName = (await tabs.nth(1).textContent())?.trim() ?? 'View 2';
    await tabs.nth(1).hover();
    await tablist.getByRole('button', { name: `Delete view ${secondTabName}` }).click();

    await expect(tabs).toHaveCount(1);
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    await expect(tablist.getByRole('button', { name: /^Delete view / })).toBeDisabled();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('adds a node from canvas context menu and renames it via inline label editor', async ({
    page
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/');
    await expect(page.getByRole('application')).toBeVisible({ timeout: 15_000 });

    // Start from a fresh empty diagram so empty-canvas right-click never hits starter elements.
    await page.getByRole('button', { name: 'Diagrams', exact: true }).click();
    const diagramsPanel = page.getByRole('region', { name: 'Diagrams panel' });
    await diagramsPanel.getByRole('button', { name: 'New', exact: true }).click();
    await page.getByRole('button', { name: 'Close panel' }).click();

    const dismissQuickStart = page.getByRole('button', { name: 'Dismiss quick-start' });
    if (await dismissQuickStart.isVisible()) {
      await dismissQuickStart.click();
    }

    const canvas = page.getByTestId('isometric-canvas');
    const canvasBox = await canvas.boundingBox();
    expect(canvasBox).not.toBeNull();
    const targetX = Math.round((canvasBox?.x ?? 0) + (canvasBox?.width ?? 1280) * 0.62);
    const targetY = Math.round((canvasBox?.y ?? 0) + (canvasBox?.height ?? 720) * 0.45);

    await page.mouse.click(targetX, targetY, { button: 'right' });

    const menu = page.getByRole('menu', { name: 'Canvas context menu' });
    await expect(menu).toBeVisible();
    const addNodeItem = menu.getByRole('menuitem', { name: 'Add Node Here' });
    await expect(addNodeItem).toBeVisible();
    await addNodeItem.click();

    const placedNode = canvas.locator('[data-node-id]').first();
    await expect(placedNode).toBeVisible();

    await placedNode.locator('image').first().dblclick();

    const inlineEditor = page.getByRole('textbox', { name: 'Edit node label' });
    await expect(inlineEditor).toBeVisible();
    await inlineEditor.fill('Payments API');
    await inlineEditor.press('Enter');

    await expect(inlineEditor).toBeHidden();
    await expect(canvas.getByText('Payments API')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('renders and clicks Copy SVG and Copy PNG actions in Import / Export drawer without errors', async ({
    context,
    page
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.goto('/');
    await expect(page.getByRole('application')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Import / Export', exact: true }).click();
    const ioPanel = page.getByRole('region', { name: 'Import / Export panel' });
    await expect(ioPanel).toBeVisible();

    const copySvgButton = ioPanel.getByRole('button', { name: /copy svg/i });
    const copyPngButton = ioPanel.getByRole('button', { name: /copy png/i });

    await expect(copySvgButton).toBeVisible();
    await expect(copyPngButton).toBeVisible();

    await copySvgButton.click();
    await copyPngButton.click();

    await expect(ioPanel.getByRole('button', { name: /(copy|copied) png/i })).toBeEnabled({
      timeout: 10_000
    });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('fills View 2 with a starter template while preserving Main and adjusts node label height with dotted stem', async ({
    page
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollectors(page);

    await page.goto('/');
    await expect(page.getByRole('application')).toBeVisible({ timeout: 15_000 });

    const canvas = page.getByTestId('isometric-canvas');
    await expect(canvas.getByText('App Server')).toBeVisible();

    const tablist = page.getByRole('tablist', { name: 'Diagram views' });
    const tabs = tablist.getByRole('tab');
    await expect(tabs).toHaveCount(1);

    await page.getByRole('button', { name: 'Add view' }).click();
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

    const quickStart = page.getByRole('region', { name: 'Quick-start templates' });
    await expect(quickStart).toBeVisible();
    await quickStart.getByRole('button', { name: /kubernetes cluster/i }).click();

    await expect(tabs).toHaveCount(2);
    await expect(canvas.getByText('Ingress Controller')).toBeVisible();

    // Switching back to Main confirms original nodes were preserved.
    await tabs.first().click();
    await expect(canvas.getByText('App Server')).toBeVisible();

    // Select a node and raise its label height via RightInspector slider.
    await canvas.locator('[data-node-id]').first().locator('image').first().click();
    const inspector = page.getByLabel('Selection inspector');
    await expect(inspector).toBeVisible();

    const labelHeightSlider = inspector.getByRole('slider', { name: 'Label height' });
    await labelHeightSlider.fill('120');
    await expect(inspector.getByText('120px')).toBeVisible();

    // Vertical SVG <line> elements have 0 bounding-box width in Chromium, so assert DOM attachment & span.
    const stem = canvas.locator('[data-label-stem="true"]').first();
    await expect(stem).toBeAttached();
    await expect(stem).toHaveAttribute('stroke-dasharray', '0 5.5');
    const y1 = Number(await stem.getAttribute('y1'));
    const y2 = Number(await stem.getAttribute('y2'));
    expect(y1).toBeGreaterThan(y2);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
