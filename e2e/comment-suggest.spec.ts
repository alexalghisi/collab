import { expect, test } from '@playwright/test';

const SIGNALING = 'http://localhost:4000';

test('a comment the student starts is finished from the problem and accepted with Tab', async ({
  page,
}) => {
  const response = await fetch(`${SIGNALING}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: 'Host',
      email: `comment-${Date.now()}@e2e.test`,
      password: 'e2e-password-1',
    }),
  });
  const { token } = (await response.json()) as { token: string };
  await page.addInitScript((value) => localStorage.setItem('collab.auth.token', value), token);

  // The model stands in for the AI provider; the request is what the real server receives.
  const asked: Record<string, unknown>[] = [];
  await page.route('**/code/comment', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    asked.push(body);
    await route.fulfill({ json: { suggestion: 'n si cele n numere ale tabloului' } });
  });

  await page.goto('/');
  await page.getByText('New meeting').first().click();
  await page.waitForURL(/room=/);
  await page.getByRole('button', { name: 'Problems', exact: true }).click();
  await page.getByRole('button', { name: 'Suma cifrelor (OLI 5)' }).click();
  await expect(page.getByText('Exemplul 1')).toBeVisible();

  await page.locator('.monaco-editor .view-lines').first().click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\n// citim ', { delay: 20 });

  await expect(page.locator('.monaco-editor [class*="ghost-text"]').first()).toContainText(
    'n si cele n numere',
  );
  expect(asked.at(-1)).toMatchObject({ problem: { title: 'Suma cifrelor (OLI 5)' } });
  expect(String(asked.at(-1)?.before)).toMatch(/\/\/ citim $/);

  await page.keyboard.press('Tab');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              monaco: { editor: { getModels(): { getValue(): string }[] } };
            }
          ).monaco.editor
            .getModels()[0]
            ?.getValue() ?? '',
      ),
    )
    .toContain('// citim n si cele n numere ale tabloului');
});
