import type { Page } from '@playwright/test';
import { expect, test } from './support/test-fixtures';

/*
 * Phone-width smoke test: none of the main screens should force the page to scroll horizontally. Tables are
 * allowed to scroll inside their own container (the page itself must not).
 */
const PHONE_VIEWPORT = { width: 375, height: 667 };

const SCREENS: { name: string; path: string }[] = [
  { name: 'home', path: '/home' },
  { name: 'workout select', path: '/workouts/select' },
  { name: 'workout list', path: '/workouts' },
  { name: 'new workout', path: '/workouts/new' },
  { name: 'workout history', path: '/workouts/history' },
  { name: 'workout journal', path: '/workouts/journal' },
  { name: 'exercise list', path: '/exercises' },
  { name: 'new exercise', path: '/exercises/new' },
  { name: 'log a past workout', path: '/workouts/log-past-start' },
  { name: 'user settings', path: '/user/user-settings' },
  { name: 'change password', path: '/user/change-password' },
];

async function pageOverflowsHorizontally(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

test.describe('responsive layout at phone width', () => {
  test.use({ viewport: PHONE_VIEWPORT });

  for (const screen of SCREENS) {
    test(`${screen.name} does not scroll horizontally`, async ({ page }) => {
      await page.goto(screen.path);
      await page.waitForLoadState('networkidle');

      expect(await pageOverflowsHorizontally(page)).toBe(false);
    });
  }

  test.describe('logged out', () => {
    test.use({ authenticateAs: null });

    test('login form does not scroll horizontally', async ({ page }) => {
      await page.goto('/login');
      await page.waitForLoadState('networkidle');

      expect(await pageOverflowsHorizontally(page)).toBe(false);
    });
  });
});
