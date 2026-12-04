import { expect, test, type Page } from '@playwright/test';

/** Fail the test on any uncaught error in the page (a broken build, a hydration crash). */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('the landing page loads and links to play', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?lang=en');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page).toHaveTitle(/Guti Arena/);
  await expect(page.locator('a[href$="/play"]:visible').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a guide page loads', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/how-to-play/sholo-guti');
  await expect(page.locator('h1')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a solo game starts and takes a move', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/play?lang=en');
  await page.getByRole('button', { name: 'Start game' }).first().click();

  // The AI seats before ours move first; then it is our turn. Exact text: the screen-reader
  // announcement of the last move ends with the same words.
  const ourTurn = page.getByText('Your turn: pick a piece', { exact: true });
  await expect(ourTurn).toBeVisible({ timeout: 20_000 });

  // Pick one of our pieces that can move, by keyboard (every point is a focusable button).
  const points = page.locator('[data-point]');
  const target = page.locator('[data-point][aria-label*="you can move here"]');
  let moved = false;
  for (const point of await points.all()) {
    await point.focus();
    await page.keyboard.press('Enter');
    if ((await target.count()) > 0) {
      await target.first().focus();
      await page.keyboard.press('Enter');
      moved = true;
      break;
    }
  }
  expect(moved).toBe(true);
  // The move is played: it is no longer our turn to pick.
  await expect(ourTurn).toBeHidden({ timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('the live rooms page connects', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/rooms?lang=en');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('a[href="/r/new"]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a room link for a closed room says so', async ({ page }) => {
  const errors = watchErrors(page);
  // A valid code no room uses: the room server answers, so the Worker and its Durable Object run.
  await page.goto('/r/BCDFG?lang=en');
  await expect(page.getByText(/room not found/i)).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});
