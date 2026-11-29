import { expect, test, type Browser, type Page } from '@playwright/test';

const SIGNALING = 'http://localhost:4000';

async function signedIn(browser: Browser, name: string): Promise<Page> {
  const response = await fetch(`${SIGNALING}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: name,
      email: `${name.toLowerCase()}-${Date.now()}@e2e.test`,
      password: 'e2e-password-1',
    }),
  });
  const { token } = (await response.json()) as { token: string };
  const context = await browser.newContext();
  await context.addInitScript((value) => {
    localStorage.setItem('collab.auth.token', value);
  }, token);
  return context.newPage();
}

async function startCall(browser: Browser): Promise<{ host: Page; guest: Page }> {
  const host = await signedIn(browser, 'Host');
  await host.goto('/');
  await host.getByText('New meeting').first().click();
  await host.waitForURL(/room=/);
  const roomId = new URL(host.url()).searchParams.get('room') ?? '';
  const guest = await signedIn(browser, 'Guest');
  await guest.goto('/');
  await guest.getByPlaceholder('Meeting ID from an invite').fill(roomId);
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(guest.getByText(roomId).first()).toBeVisible();
  await expect(host.getByText('2 participants')).toBeVisible();
  return { host, guest };
}

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

test('opening the whiteboard or the code editor switches the view for everyone', async ({
  browser,
}) => {
  const { host, guest } = await startCall(browser);

  await host.getByRole('button', { name: 'Whiteboard', exact: true }).click();
  await expect(guest.getByLabel('Drawing area')).toBeVisible();

  await guest.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
  await expect(host.getByLabel('Drawing area')).toHaveCount(0);

  await host.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(guest.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0);
});

test('text, pasted text and shapes on the whiteboard are shared, moved and removed live', async ({
  browser,
}) => {
  const { host, guest } = await startCall(browser);
  await host.getByRole('button', { name: 'Whiteboard', exact: true }).click();
  await expect(guest.getByLabel('Drawing area')).toBeVisible();

  await host.getByRole('button', { name: 'Text (T)' }).click();
  const area = await host.getByLabel('Drawing area').boundingBox();
  if (!area) {
    throw new Error('the whiteboard has no drawing area');
  }
  await host.mouse.click(area.x + area.width * 0.2, area.y + area.height * 0.2);
  await host.getByLabel('Text text').fill('Recursion: f(n) = f(n - 1) + f(n - 2)');
  await host.mouse.click(area.x + area.width * 0.8, area.y + area.height * 0.9);
  await expect(guest.getByText('Recursion: f(n) = f(n - 1) + f(n - 2)')).toBeVisible();

  await paste(guest, 'Pasted from the guest');
  await expect(host.getByText('Pasted from the guest')).toBeVisible();

  await host.getByRole('button', { name: 'Rectangle (R)' }).click();
  await host.mouse.move(area.x + area.width * 0.5, area.y + area.height * 0.5);
  await host.mouse.down();
  await host.mouse.move(area.x + area.width * 0.7, area.y + area.height * 0.75, { steps: 6 });
  await host.mouse.up();
  await expect(guest.getByLabel('Rectangle', { exact: true })).toBeVisible();

  const before = await guest.getByLabel('Rectangle', { exact: true }).boundingBox();
  const shape = await host.getByLabel('Rectangle', { exact: true }).boundingBox();
  if (!before || !shape) {
    throw new Error('the rectangle is not on the board');
  }
  await host.mouse.move(shape.x + shape.width / 2, shape.y + 2);
  await host.mouse.down();
  await host.mouse.move(shape.x + shape.width / 2 - 200, shape.y - 100, { steps: 8 });
  await host.mouse.up();
  await expect
    .poll(async () => (await guest.getByLabel('Rectangle', { exact: true }).boundingBox())?.x ?? 0)
    .toBeLessThan(before.x - 100);

  await host.keyboard.press('Delete');
  await expect(guest.getByLabel('Rectangle', { exact: true })).toHaveCount(0);
  await expect(host.getByLabel('Rectangle', { exact: true })).toHaveCount(0);
});

test('a file pasted on the whiteboard is previewed for everyone and can be removed', async ({
  browser,
}) => {
  const { host, guest } = await startCall(browser);
  await host.getByRole('button', { name: 'Whiteboard', exact: true }).click();
  await expect(guest.getByLabel('Drawing area')).toBeVisible();

  await host.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['base case: n <= 1'], 'notes.txt', { type: 'text/plain' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  });

  await expect(host.getByText('base case: n <= 1')).toBeVisible();
  await expect(guest.getByText('base case: n <= 1')).toBeVisible();

  await host.getByLabel('Remove notes.txt').click();
  await expect(guest.getByText('base case: n <= 1')).toHaveCount(0);
});
