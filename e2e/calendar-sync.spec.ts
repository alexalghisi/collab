import { expect, test, type Browser, type Page, type Route } from '@playwright/test';

const SIGNALING = 'http://localhost:4000';
const SYNC = { name: 'Sync now', exact: true };
const CONNECT = { name: 'Connect', exact: true };
const DISCONNECT = { name: 'Disconnect Google Calendar' };
const IN_SYNC = /Always in sync/;

/** Stands in for Google's script: counts every window the app would have opened. */
const GOOGLE_STUB = `
  window.__googleWindows = 0;
  window.google = { accounts: {
    id: { initialize() {}, prompt() {} },
    oauth2: {
      initTokenClient: (config) => ({ requestAccessToken() {
        window.__googleWindows += 1;
        config.callback({ access_token: 'browser-token' });
      } }),
      initCodeClient: (config) => ({ requestCode() {
        window.__googleWindows += 1;
        config.callback({ code: 'one-time-code' });
      } }),
    },
  } };
`;

/** Stands in for Google's script with a real window that stays open until the test answers. */
const GOOGLE_WINDOW_STUB = `
  window.google = { accounts: {
    id: { initialize() {}, prompt() {} },
    oauth2: {
      initTokenClient: () => ({ requestAccessToken() {} }),
      initCodeClient: (config) => ({ requestCode() {
        window.__answerGoogle = config.callback;
        window.__googleWindow = window.open('about:blank', 'google', 'popup');
      } }),
    },
  } };
`;

interface Backend {
  status: { configured: boolean; connected: boolean };
  token: (grant: unknown) => { status: number; json: unknown };
  /** Counts the app's reads of Google Calendar. */
  pulls?: number;
}

function fulfillCors(route: Route, status: number, json: unknown) {
  return route.fulfill({
    status,
    json,
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
  });
}

/** A signed-in page with Google Calendar marked connected on this device. */
async function calendarPage(
  browser: Browser,
  backend: Backend,
  grant?: string,
  { connected = true, googleScript = GOOGLE_STUB } = {},
): Promise<Page> {
  const response = await fetch(`${SIGNALING}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: 'Cal',
      email: `cal-${Date.now()}@e2e.test`,
      password: 'e2e-password-1',
    }),
  });
  const { token, user } = (await response.json()) as { token: string; user: { uid: string } };
  const context = await browser.newContext();
  await context.addInitScript(
    ({ session, uid, sealed, alreadyConnected }) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('collab.auth.token', session);
      if (alreadyConnected) localStorage.setItem(`collab.googleCalendar.${uid}`, '1');
      if (sealed) localStorage.setItem(`collab.googleCalendar.${uid}.grant`, sealed);
    },
    { session: token, uid: user.uid, sealed: grant ?? '', alreadyConnected: connected },
  );
  const page = await context.newPage();
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: googleScript }),
  );
  await page.route('https://www.googleapis.com/calendar/v3/**', (route) => {
    if (route.request().method() === 'GET') {
      backend.pulls = (backend.pulls ?? 0) + 1;
    }
    return fulfillCors(route, 200, { items: [], nextSyncToken: 'next' });
  });
  await page.route(`${SIGNALING}/calendar/status`, (route) =>
    fulfillCors(route, 200, backend.status),
  );
  await page.route(`${SIGNALING}/calendar/token`, (route) => {
    const answer = backend.token(route.request().postDataJSON()?.grant);
    return fulfillCors(route, answer.status, answer.json);
  });
  await page.route(`${SIGNALING}/calendar/connect`, (route) =>
    fulfillCors(route, 200, {
      accessToken: 'access',
      expiresIn: 3600,
      grant: 'sealed-after-connect',
    }),
  );
  await page.goto('/');
  await page.getByLabel('Calendar', { exact: true }).first().click();
  await expect(page.getByText('Google Calendar', { exact: true })).toBeVisible();
  return page;
}

function googleWindows(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __googleWindows: number }).__googleWindows);
}

test('syncs on its own from the sealed grant after the server lost its accounts', async ({
  browser,
}) => {
  const backend: Backend = {
    status: { configured: true, connected: false },
    token: (grant) =>
      grant === 'sealed'
        ? { status: 200, json: { accessToken: 'access', expiresIn: 3600, grant: 'sealed' } }
        : { status: 404, json: { error: 'not_connected' } },
  };
  const page = await calendarPage(browser, backend, 'sealed');

  await expect.poll(() => backend.pulls ?? 0).toBeGreaterThan(0);
  await expect(page.getByText(IN_SYNC)).toBeVisible();
  await expect(page.getByRole('button', SYNC)).toHaveCount(0);
  await expect(page.getByRole('button', DISCONNECT)).toBeVisible();
  expect(await googleWindows(page)).toBe(0);
});

test('a brief server failure keeps the calendar connected and opens no Google window', async ({
  browser,
}) => {
  let asked = 0;
  const page = await calendarPage(
    browser,
    {
      status: { configured: true, connected: true },
      token: () => {
        asked += 1;
        return { status: 502, json: { error: 'Google Calendar did not answer.' } };
      },
    },
    'sealed',
  );

  await expect.poll(() => asked).toBeGreaterThan(0);
  await expect(page.getByRole('button', DISCONNECT)).toBeVisible();
  await expect(page.getByRole('button', CONNECT)).toHaveCount(0);
  await expect(page.getByRole('button', SYNC)).toHaveCount(0);
  expect(await googleWindows(page)).toBe(0);
});

test('a grant that is really gone asks for one Connect, then lasts', async ({ browser }) => {
  let revoked = true;
  const backend: Backend = {
    status: { configured: true, connected: false },
    token: (grant) =>
      revoked || grant !== 'sealed-after-connect'
        ? { status: 404, json: { error: 'not_connected' } }
        : { status: 200, json: { accessToken: 'access', expiresIn: 3600 } },
  };
  const page = await calendarPage(browser, backend);

  // The automatic sync finds no grant: nothing pops up, the button says what is needed.
  await expect(page.getByRole('button', CONNECT)).toBeVisible();
  expect(await googleWindows(page)).toBe(0);

  await page.getByRole('button', CONNECT).click();
  await expect(page.getByText(IN_SYNC)).toBeVisible();
  await expect(page.getByRole('button', SYNC)).toHaveCount(0);
  expect(await googleWindows(page)).toBe(1);

  revoked = false;
  backend.pulls = 0;
  await page.reload();
  await page.getByLabel('Calendar', { exact: true }).first().click();
  await expect.poll(() => backend.pulls ?? 0).toBeGreaterThan(0);
  await expect(page.getByText(IN_SYNC)).toBeVisible();
  expect(await googleWindows(page)).toBe(0);
});

test('without a server grant, the next click on the page renews Google access once', async ({
  browser,
}) => {
  const backend: Backend = {
    status: { configured: false, connected: false },
    token: () => ({ status: 404, json: { error: 'not_connected' } }),
  };
  // The click that opened the Calendar tab is the gesture that renews access.
  const page = await calendarPage(browser, backend);

  await expect.poll(() => backend.pulls ?? 0).toBeGreaterThan(0);
  await expect(page.getByText(IN_SYNC)).toBeVisible();
  await expect(page.getByRole('button', SYNC)).toHaveCount(0);
  expect(await googleWindows(page)).toBe(1);

  // The token is fresh now: more clicks open nothing.
  await page.getByText('Google Calendar', { exact: true }).click();
  await page.waitForTimeout(500);
  expect(await googleWindows(page)).toBe(1);
});

const NOT_CONNECTED: Backend = {
  status: { configured: true, connected: false },
  token: () => ({ status: 404, json: { error: 'not_connected' } }),
};
const CANCELLED = 'Google Calendar access was cancelled.';
const CANCEL_GRACE_MS = 8_000;

async function openGoogleWindow(browser: Browser): Promise<Page> {
  const page = await calendarPage(browser, NOT_CONNECTED, undefined, {
    connected: false,
    googleScript: GOOGLE_WINDOW_STUB,
  });
  await expect(page.getByRole('button', CONNECT)).toBeEnabled();
  await page.getByRole('button', CONNECT).click();
  await page.waitForFunction(() => '__googleWindow' in window);
  return page;
}

/** The person leaves the app for Google's window, then comes back to the app. */
async function leaveAndReturnFocus(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(CANCEL_GRACE_MS + 1_000);
}

test('Connect waits for Google while its window stays open behind the app', async ({ browser }) => {
  const page = await openGoogleWindow(browser);

  await leaveAndReturnFocus(page);
  await expect(page.getByText(CANCELLED)).toHaveCount(0);

  await page.evaluate(() =>
    (window as unknown as { __answerGoogle(r: { code: string }): void }).__answerGoogle({
      code: 'one-time-code',
    }),
  );

  await expect(page.getByText(IN_SYNC)).toBeVisible();
});

test('Connect reports a Google window that was really closed', async ({ browser }) => {
  const page = await openGoogleWindow(browser);

  await page.evaluate(() =>
    (window as unknown as { __googleWindow: Window }).__googleWindow.close(),
  );
  await leaveAndReturnFocus(page);

  await expect(page.getByText(CANCELLED)).toBeVisible();
});
