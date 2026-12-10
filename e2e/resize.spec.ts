import { expect, test, type Locator, type Page } from '@playwright/test';

const SIGNALING = 'http://localhost:4000';

async function hostInCall(page: Page): Promise<void> {
  const response = await fetch(`${SIGNALING}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: 'Host',
      email: `resize-${Date.now()}@e2e.test`,
      password: 'e2e-password-1',
    }),
  });
  const { token } = (await response.json()) as { token: string };
  await page.addInitScript((value) => {
    localStorage.setItem('collab.auth.token', value);
  }, token);
  await page.goto('/');
  await page.getByText('New meeting').first().click();
  await page.waitForURL(/room=/);
}

async function drag(page: Page, handle: Locator, dx: number, dy: number): Promise<void> {
  const box = await handle.boundingBox();
  if (!box) {
    throw new Error('the resize handle is not on screen');
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

async function widthOf(locator: Locator): Promise<number> {
  return (await locator.boundingBox())?.width ?? 0;
}

async function heightOf(locator: Locator): Promise<number> {
  return (await locator.boundingBox())?.height ?? 0;
}

test('the side panel, the input and the output are resized by dragging their edges', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await hostInCall(page);

  const invite = page.getByPlaceholder('name@email.com or +40 721 123 456');
  const sideBefore = await widthOf(invite);
  await drag(page, page.getByLabel('Resize side panel'), -160, 0);
  await expect.poll(() => widthOf(invite)).toBeGreaterThan(sideBefore + 120);

  await page.getByRole('button', { name: 'Code', exact: true }).click();
  const stdin = page.getByLabel('Standard input');
  await expect(stdin).toBeVisible();
  const heightBefore = await heightOf(stdin);
  await drag(page, page.getByLabel('Resize input and output panel'), 0, -120);
  await expect.poll(() => heightOf(stdin)).toBeGreaterThan(heightBefore + 90);

  const inputBefore = await widthOf(stdin);
  await drag(page, page.getByLabel('Resize input and output', { exact: true }), 80, 0);
  await expect.poll(() => widthOf(stdin)).toBeGreaterThan(inputBefore + 60);

  const stored = await page.evaluate(() => [
    localStorage.getItem('collab.sidepanel.width'),
    localStorage.getItem('collab.code.console.height'),
    localStorage.getItem('collab.code.console.input'),
  ]);
  expect(stored.every((value) => Number(value) > 0)).toBe(true);
});

test('an old 1366x768 laptop gives the code the whole stage', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 657 });
  await hostInCall(page);
  await expect(page.getByPlaceholder('name@email.com or +40 721 123 456')).toBeVisible();

  await page.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(page.getByLabel('Standard input')).toBeVisible();
  await expect(page.getByPlaceholder('name@email.com or +40 721 123 456')).toBeHidden();
  const editor = page.locator('.monaco-editor').first();
  await expect.poll(async () => (await editor.boundingBox())?.height ?? 0).toBeGreaterThan(260);
  await expect.poll(async () => (await editor.boundingBox())?.width ?? 0).toBeGreaterThan(600);
});

test('a 1080p laptop at 125% keeps the editor as wide with Invite open', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 730 });
  await hostInCall(page);

  await page.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(page.getByLabel('Standard input')).toBeVisible();
  const editor = page.locator('.monaco-editor').first();
  await expect.poll(async () => (await editor.boundingBox())?.width ?? 0).toBeGreaterThan(700);
  const before = (await editor.boundingBox()) ?? { width: 0, height: 0 };
  expect(before.height).toBeGreaterThan(280);

  await page.getByLabel('Invite someone').click();
  await expect(page.getByTestId('side-panel-floating')).toBeVisible();
  await expect(page.getByPlaceholder('name@email.com or +40 721 123 456')).toBeVisible();
  const after = (await editor.boundingBox()) ?? { width: 0, height: 0 };
  expect(Math.abs(after.width - before.width)).toBeLessThan(4);
  expect(Math.abs(after.height - before.height)).toBeLessThan(4);

  await page.getByLabel('Close panel').click();
  await expect(page.getByTestId('side-panel-floating')).toBeHidden();
});
