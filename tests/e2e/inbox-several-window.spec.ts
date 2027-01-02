/**
 * Several Inboxes in the window. What can regress: on a phone, a delete whose Undo is under the sheet, or a sheet that
 * stays up and asks for a new Inbox; focus on the page itself once what had it is gone; the keys that switch Inboxes acting while the person types, or with one Inbox.
 */
import { expect, test, type Page } from './inbox-test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { computer, press, read, stopComputers, type Computer } from './linked-computers';

test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

let here: Computer;
const inboxes = async () => (await read<{ inboxes: { id: string; name: string }[] }>(here, '/api/inbox/inboxes')).inboxes;

test.beforeAll(async () => {
  here = await computer('Laptop', { project: 'harbor', subject: 'Rollback order', body: 'Ready.' }, ({ dataDir }) => {
    const config = join(dataDir, 'config.json');
    writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), inboxMultipleInboxes: true }));
  });
});
test.afterAll(stopComputers);
test.beforeEach(async () => {
  for (const { id } of (await inboxes()).slice(1)) await press(here, `/api/inbox/inboxes/${id}`, { deleted: true });
});

test('a phone: Delete closes the sheet, never turned into New Inbox, and Undo can be pressed', async ({ browser }) => {
  for (const names of [['Home'], ['Home', 'Garden']]) {
    for (const name of names) await press(here, '/api/inbox/inboxes', { name, colour: 'green' });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(here.url);
    await page.locator('.ib-ibx-title').tap();
    await page.locator('[data-ibx-edit-open]').tap();
    await page.getByLabel('Name of Home').tap();
    await page.evaluate(() => {
      new MutationObserver(() => document.querySelector('[data-ibx-sheet] [data-ibx-new]') && document.documentElement.setAttribute('data-asked-new', '')).observe(document.body, { childList: true, subtree: true });
    });
    await page.locator('[data-ibx-sheet]').getByRole('button', { name: 'Delete' }).tap();
    await expect(page.locator('[data-ibx-sheet]')).toHaveCount(0);
    expect(await page.locator('html').getAttribute('data-asked-new')).toBeNull();
    await page.locator('.ib-tell').getByRole('button', { name: /^Undo/ }).tap();
    await expect.poll(async () => (await inboxes()).map((one) => one.name)).toContain('Home');
    await context.close();
    for (const { id } of (await inboxes()).slice(1)) await press(here, `/api/inbox/inboxes/${id}`, { deleted: true });
  }
});

test('by keyboard, focus is never left on the page: editing, a delete, its Undo, a switch, the last row moved', async ({ page }) => {
  await press(here, '/api/inbox/inboxes', { name: 'Home', colour: 'green' });
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto(here.url);
  const name = page.locator('.ib-ibx-head');
  const heading = page.locator('.ib-main h1');
  const pressOn = async (at: ReturnType<Page['locator']>) => {
    await at.focus();
    await page.keyboard.press('Enter');
  };

  const row = page.locator('[data-thread-id]').filter({ hasText: 'Rollback order' });
  await row.focus();
  await page.keyboard.press('Shift+F10');
  await pressOn(page.locator('[data-move-inbox-item]'));
  await pressOn(page.locator('[data-move-inbox]').filter({ hasText: 'Home' }));
  await expect(row).toHaveCount(0);
  await expect(name).toBeFocused();

  await pressOn(name);
  await pressOn(page.locator('[data-ibx]').filter({ hasText: 'Home' }));
  await expect(name).toHaveText('Home');
  await expect(name).toBeFocused();

  await pressOn(name);
  await pressOn(page.locator('[data-ibx-edit-open]'));
  await expect(page.getByLabel('Name of Inbox')).toBeFocused();
  const remove = page.locator('[data-ibx-card]').getByRole('button', { name: 'Delete' });
  // The swap focuses its first field once more on the next frame.
  await expect(async () => {
    await page.getByLabel('Name of Home').focus();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(remove).toBeVisible({ timeout: 500 });
  }).toPass();
  await pressOn(remove);
  await expect(name).toHaveCount(0);
  await expect(heading).toBeFocused();

  await pressOn(page.locator('.ib-tell').getByRole('button', { name: /^Undo/ }));
  await expect(name).toBeFocused();
});

test('the key above Tab steps through the Inboxes and back, G then a number goes to one; never while typing, nor with one Inbox', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto(here.url);
  const name = page.locator('.ib-ibx-head');
  const row = page.locator('.ib-main [data-thread-id]').filter({ hasText: 'Rollback order' });
  const open = page.locator('section.ib-pane h2.ib-subject');
  await row.click();
  await expect(open).toBeVisible();
  await page.keyboard.press('Backquote');
  await page.keyboard.press('Shift+Slash');
  const map = page.locator('[data-dialog="shortcut-map"]');
  await expect(map).toBeVisible();
  await expect(map).not.toContainText('Inbox by its number');
  await page.keyboard.press('Escape');
  await expect(open).toBeVisible();

  for (const [one, colour] of [['Home', 'green'], ['Garden', 'blue']]) await press(here, '/api/inbox/inboxes', { name: one, colour });
  await page.reload();
  await expect(name).toHaveText('Inbox');
  const order = (await inboxes()).map((one) => one.name);
  const step = async (keys: string[], to: number) => {
    for (const key of keys) await page.keyboard.press(key);
    await expect(name).toHaveText(order[to]!);
    await expect(open).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(false);
  };
  await step(['Backquote'], 1);
  await step(['Backquote'], 2);
  await step(['Backquote'], 0);
  await expect(row).toBeFocused();
  await step(['Shift+Backquote'], 2);
  await step(['g', '2'], 1);
  await step(['g', '9'], 1);
  await step(['g', '1'], 0);

  await row.click();
  await expect(open).toBeVisible();
  await page.keyboard.press('r');
  const box = page.locator('.ib-rbox textarea').first();
  await expect(box).toBeFocused();
  await page.keyboard.type('g2 `~');
  await expect(box).toHaveValue('g2 `~');
  await expect(name).toHaveText(order[0]!);
});
