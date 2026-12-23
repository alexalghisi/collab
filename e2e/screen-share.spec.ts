import { expect, test, type Browser, type Page } from '@playwright/test';

const SIGNALING = 'http://localhost:4000';

async function signedIn(
  browser: Browser,
  name: string,
  viewport = { width: 1440, height: 900 },
): Promise<Page> {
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
  const context = await browser.newContext({ viewport });
  await context.addInitScript((value) => {
    localStorage.setItem('collab.auth.token', value);
    // Headless Chromium has no screen picker; a canvas stands in for the shared screen.
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const paint = canvas.getContext('2d');
      window.setInterval(() => {
        if (paint) {
          paint.fillStyle = `hsl(${Date.now() % 360} 80% 50%)`;
          paint.fillRect(0, 0, 1920, 1080);
        }
      }, 100);
      return canvas.captureStream(10);
    };
  }, token);
  return context.newPage();
}

interface Box {
  width: number;
  height: number;
}

/** The largest video on the page, which is the shared screen once it is being presented. */
async function largestVideo(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('video')].map((video) => {
      const { width, height } = video.getBoundingClientRect();
      return { width, height };
    });
    return boxes.sort((a, b) => b.width - a.width)[0] ?? { width: 0, height: 0 };
  });
}

test('a shared screen is large by default and expands over the whole call', async ({ browser }) => {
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
  await expect(guest.getByLabel('Expand Host')).toBeVisible();

  await host.getByRole('button', { name: 'Share screen', exact: true }).click();
  await expect(guest.getByText('Sharing')).toBeVisible();

  // With nothing else on the stage the presented screen dominates the room.
  await expect.poll(async () => (await largestVideo(guest)).width).toBeGreaterThan(900);

  // Beside the editor it stays well above the old 180px thumbnail.
  await host.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(guest.locator('.monaco-editor').first()).toBeVisible();
  await expect.poll(async () => (await largestVideo(guest)).width).toBeGreaterThan(400);
  const viewport = guest.viewportSize() ?? { width: 0, height: 0 };
  expect((await largestVideo(guest)).height).toBeLessThanOrEqual(viewport.height * 0.35);

  await guest.getByLabel('Expand Host').click();
  await expect(guest.getByLabel('Exit expanded view')).toBeVisible();
  await expect.poll(async () => (await largestVideo(guest)).width).toBe(viewport.width);
  expect((await largestVideo(guest)).height).toBeGreaterThan(viewport.height * 0.85);

  // The expanded stream is the only player for that peer, so its audio cannot double up.
  await expect(guest.locator('video')).toHaveCount(2);
  await expect
    .poll(() =>
      guest.evaluate(() => [...document.querySelectorAll('video')].some((v) => !v.paused)),
    )
    .toBe(true);

  // The editor is only covered, not torn down.
  await expect(guest.locator('.monaco-editor')).toHaveCount(1);

  await guest.keyboard.press('Escape');
  await expect(guest.getByLabel('Exit expanded view')).toBeHidden();
  await expect.poll(async () => (await largestVideo(guest)).width).toBeLessThan(viewport.width);

  // When the presenter stops, an expanded view has nothing left to show and closes itself.
  await guest.getByLabel('Expand Host').click();
  await expect(guest.getByLabel('Exit expanded view')).toBeVisible();
  await host.getByRole('button', { name: 'Stop share', exact: true }).click();
  await expect(guest.getByLabel('Exit expanded view')).toBeHidden();
});

test('on a phone the floating shared screen expands from its button', async ({ browser }) => {
  const host = await signedIn(browser, 'Host');
  await host.goto('/');
  await host.getByText('New meeting').first().click();
  await host.waitForURL(/room=/);
  const roomId = new URL(host.url()).searchParams.get('room') ?? '';

  const phone = { width: 390, height: 844 };
  const guest = await signedIn(browser, 'Guest', phone);
  await guest.goto('/');
  await guest.getByPlaceholder('Meeting ID from an invite').fill(roomId);
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(guest.getByLabel('Expand Host')).toBeVisible();

  await host.getByRole('button', { name: 'Share screen', exact: true }).click();
  await host.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(guest.locator('.monaco-editor').first()).toBeVisible();
  await expect.poll(async () => (await largestVideo(guest)).width).toBeGreaterThan(200);

  await guest.getByLabel('Expand Host').click();
  await expect(guest.getByLabel('Exit expanded view')).toBeVisible();
  await expect.poll(async () => (await largestVideo(guest)).width).toBe(phone.width);
});

test('a viewer draws over the shared screen and the presenter sees it live', async ({
  browser,
}) => {
  const host = await signedIn(browser, 'Host');
  await host.goto('/');
  await host.getByText('New meeting').first().click();
  await host.waitForURL(/room=/);
  const roomId = new URL(host.url()).searchParams.get('room') ?? '';

  const guest = await signedIn(browser, 'Guest');
  await guest.goto('/');
  await guest.getByPlaceholder('Meeting ID from an invite').fill(roomId);
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(guest.getByLabel('Expand Host')).toBeVisible();

  await host.getByRole('button', { name: 'Share screen', exact: true }).click();
  await expect(guest.getByText('Sharing')).toBeVisible();
  await expect.poll(async () => (await largestVideo(guest)).width).toBeGreaterThan(900);

  await guest.getByRole('button', { name: 'Draw on screen' }).click();
  // Pen size cycles thin → medium → thick.
  await guest.getByRole('button', { name: 'Pen size' }).click();
  await guest.getByRole('button', { name: 'Pen size' }).click();
  const canvas = guest.locator('[data-testid^="screen-ink-"]').first();
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('no ink layer');
  }
  await guest.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
  await guest.mouse.down();
  for (let step = 1; step <= 10; step++) {
    await guest.mouse.move(box.x + box.width * (0.3 + step * 0.03), box.y + box.height * 0.5);
  }
  await guest.mouse.up();

  const guestMarks = guest.locator('[data-testid^="screen-ink-"] path[data-ink]');
  const hostMarks = host.locator('[data-testid^="screen-ink-"] path[data-ink]');
  await expect(guestMarks).toHaveCount(1);
  await expect(hostMarks).toHaveCount(1);
  await expect(hostMarks.first()).toHaveAttribute('stroke-width', '12');

  // The presenter can mark up their own screen too, and the viewer sees that.
  await host.getByRole('button', { name: 'Draw on screen' }).click();
  const own = host.locator('[data-testid^="screen-ink-"]').first();
  const ownBox = await own.boundingBox();
  if (!ownBox) {
    throw new Error('no ink layer on the presenter tile');
  }
  await host.mouse.move(ownBox.x + ownBox.width * 0.5, ownBox.y + ownBox.height * 0.2);
  await host.mouse.down();
  await host.mouse.move(ownBox.x + ownBox.width * 0.6, ownBox.y + ownBox.height * 0.3);
  await host.mouse.up();
  await expect(guestMarks).toHaveCount(2);

  // The eraser rubs out one line, on both sides, and leaves the other.
  await guest.getByRole('button', { name: 'Eraser' }).click();
  await guest.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
  await guest.mouse.down();
  await guest.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.55, { steps: 8 });
  await guest.mouse.up();
  await expect(guestMarks).toHaveCount(1);
  await expect(hostMarks).toHaveCount(1);

  await guest.getByRole('button', { name: 'Clear drawings' }).click();
  await expect(guestMarks).toHaveCount(0);
  await expect(hostMarks).toHaveCount(0);

  await host.getByRole('button', { name: 'Stop share', exact: true }).click();
  await expect(guest.locator('[data-testid^="screen-ink-"]')).toHaveCount(0);
});

test('a viewer pastes text and a picture onto the shared screen and moves them', async ({
  browser,
}) => {
  const host = await signedIn(browser, 'Host');
  await host.goto('/');
  await host.getByText('New meeting').first().click();
  await host.waitForURL(/room=/);
  const roomId = new URL(host.url()).searchParams.get('room') ?? '';
  const guest = await signedIn(browser, 'Guest');
  await guest.goto('/');
  await guest.getByPlaceholder('Meeting ID from an invite').fill(roomId);
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(guest.getByLabel('Expand Host')).toBeVisible();
  await host.getByRole('button', { name: 'Share screen', exact: true }).click();
  await expect.poll(async () => (await largestVideo(guest)).width).toBeGreaterThan(900);

  const layer = guest.locator('[data-testid^="screen-ink-"]').first();
  const box = await layer.boundingBox();
  if (!box) {
    throw new Error('no ink layer');
  }
  const at = (x: number, y: number): [number, number] => [
    box.x + box.width * x,
    box.y + box.height * y,
  ];
  const paste = (kind: 'text' | 'image') =>
    guest.evaluate(async (what) => {
      const data = new DataTransfer();
      if (what === 'text') {
        data.setData('text/plain', 'if (n == 0) return 0;\nreturn 1;');
      } else {
        const canvas = document.createElement('canvas');
        canvas.width = 2400;
        canvas.height = 1200;
        const paint = canvas.getContext('2d');
        for (let i = 0; paint && i < 4000; i++) {
          paint.fillStyle = `hsl(${(i * 37) % 360} 80% 50%)`;
          paint.fillRect((i * 71) % 2400, (i * 53) % 1200, 60, 40);
        }
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
        data.items.add(new File([blob as Blob], 'shot.png', { type: 'image/png' }));
      }
      (document.activeElement ?? document.body).dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    }, kind);

  // Pasting needs no button first: the pointer over the shared screen is enough.
  await guest.mouse.move(...at(0.2, 0.6));
  await paste('text');
  const hostText = host.getByLabel('Text on screen');
  await expect(hostText).toHaveText('if (n == 0) return 0;\nreturn 1;');

  await guest.mouse.move(...at(0.55, 0.2));
  await paste('image');
  const hostPicture = host.getByLabel('Picture on screen');
  await expect(hostPicture.locator('img')).toBeVisible();

  // Dragging and resizing on one side shows on the other.
  const noteBefore = await hostPicture.boundingBox();
  const picture = await guest.getByLabel('Picture on screen').boundingBox();
  if (!noteBefore || !picture) {
    throw new Error('no picture');
  }
  await guest.mouse.move(picture.x + 40, picture.y + 40);
  await guest.mouse.down();
  await guest.mouse.move(picture.x - 60, picture.y + 90, { steps: 5 });
  await guest.mouse.up();
  await expect
    .poll(async () => (await hostPicture.boundingBox())?.x ?? Infinity)
    .toBeLessThan(noteBefore.x - 1);
  const grip = await guest.getByLabel('Picture on screen').getByLabel('Resize').boundingBox();
  if (!grip) {
    throw new Error('no resize grip');
  }
  await guest.mouse.move(grip.x + 9, grip.y + 9);
  await guest.mouse.down();
  await guest.mouse.move(grip.x - 120, grip.y - 40, { steps: 5 });
  await guest.mouse.up();
  await expect
    .poll(async () => (await hostPicture.boundingBox())?.width ?? Infinity)
    .toBeLessThan(noteBefore.width - 1);
  await expect(hostPicture).toHaveCount(1);

  // Typing straight onto the screen: two clicks, two texts, nothing lost in between.
  await guest.getByRole('button', { name: 'Text', exact: true }).click();
  await guest.mouse.click(...at(0.1, 0.25));
  await guest.keyboard.type('primul');
  await guest.mouse.click(...at(0.1, 0.4));
  await guest.keyboard.type('al doilea');
  await guest.keyboard.press('Enter');
  await expect(hostText).toHaveCount(3);
  await expect(host.getByText('primul', { exact: true })).toBeVisible();
  await expect(host.getByText('al doilea', { exact: true })).toBeVisible();

  // The eraser takes a whole note; the pen still draws where a note is not.
  await guest.getByRole('button', { name: 'Eraser' }).click();
  await guest.getByText('primul', { exact: true }).click();
  await expect(hostText).toHaveCount(2);

  await guest.screenshot({ path: 'test-results/screen-notes.png' });
  await guest.getByRole('button', { name: 'Clear drawings' }).click();
  await expect(hostText).toHaveCount(0);
  await expect(hostPicture).toHaveCount(0);
});
