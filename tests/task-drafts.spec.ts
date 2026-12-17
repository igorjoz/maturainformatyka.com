import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { trainingPath, trainings } from '../src/data/training';
import type { TaskPractice } from '../src/data/task-practice';

const [sql, , python] = trainings;
const nwd = trainingPath(python) + '#zadanie-1';
const task = '/zadania/' + python.tasks[0].taskId + '/';
const first = '#zadanie-1 ';
const code = first + '.cm-content';
const answer = '[name="wynik-1"]';
const saved = 'Zapisano na tym urządzeniu';
const accept = (page: Page) => page.once('dialog', dialog => dialog.accept());

for (const training of [python, sql]) {
  test(training.tool + ' preserves code across an immediate reload and downloads UTF-8', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(trainingPath(training) + '#zadanie-1');
    const source = training === python ? 'if True:\n    print("żółć")\n\nprint(7)' : "SELECT 'żółć';";
    const field = page.locator(code);
    await field.press('Control+a');
    await field.press('Backspace');
    await page.keyboard.insertText(source);
    await page.reload();
    await expect.poll(() => field.locator('.cm-line').allTextContents()).toEqual(source.split('\n'));
    await expect(page.locator(first + '[data-editor-output]')).toBeHidden();
    const download = page.waitForEvent('download');
    await page.locator(first + '[data-code-download]').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(training.tasks[0].taskId + (training === python ? '.py' : '.sql'));
    expect(readFileSync(await file.path(), 'utf8')).toBe(source);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await field.fill('');
    await expect(page.locator(first + '[data-draft-status]')).toHaveText(saved);
    await page.reload();
    await expect(field).toHaveText('');
    accept(page);
    await page.locator(first + '[data-code-restore]').click();
    await expect(field).toContainText(training === python ? 'with open' : 'SELECT');
    await expect(page.locator(first + '[data-draft-delete]')).toBeDisabled();
  });
}

test('training and catalog share answers, distinguish previous results and independently reset code', async ({ page }) => {
  await page.goto(nwd);
  await page.locator(code).fill('print(42)');
  await page.locator(answer).fill('00712,00');
  await page.locator(first + '.practice-submit').click();
  await expect(page.locator(first + '[data-draft-status]')).toHaveText(saved);
  await page.goto(task);
  await expect(page.locator(answer)).toHaveValue('00712,00');
  await expect(page.locator('[data-practice-status]')).toHaveAttribute('data-state', 'correct');
  await expect(page.locator('[data-practice-confetti] i')).toHaveCount(0);
  await expect(page.locator('.task-grading')).not.toHaveAttribute('open');
  await page.locator(answer).fill('999');
  await page.goto(nwd);
  await expect(page.locator(code)).toHaveText('print(42)');
  await expect(page.locator(answer)).toHaveValue('999');
  await expect(page.locator(first + '[data-practice-status]')).toContainText('Ostatnie sprawdzenie: 1 z 1');
  await expect(page.locator(answer)).not.toHaveAttribute('aria-invalid');
  accept(page);
  await page.locator(first + '.practice-reset').click();
  await page.reload();
  await expect(page.locator(code)).toHaveText('print(42)');
  await expect(page.locator(answer)).toHaveValue('');
  await page.locator(answer).fill('999');
  accept(page);
  await page.locator(first + '[data-draft-delete]').click();
  await expect(page.locator(first + '[data-draft-delete]')).toBeDisabled();
  await page.reload();
  await expect(page.locator(code)).toContainText('with open');
  await expect(page.locator(answer)).toHaveValue('');
});

test('restores text and radio selections with IndexedDB unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  const records = readdirSync('src/data/task-practice').map(name =>
    JSON.parse(readFileSync('src/data/task-practice/' + name, 'utf8')) as TaskPractice);
  for (const kind of ['text', 'single']) {
    const record = records.find(r => r.fields?.some(f => f.kind === kind))!;
    const field = record.fields!.find(f => f.kind === kind)!;
    await page.goto('/zadania/' + record.id + '/');
    const input = page.locator('[name="' + field.id + '"]').first();
    if (kind === 'text') await input.fill('Żółć 010');
    else await input.check();
    await page.reload();
    if (kind === 'text') await expect(input).toHaveValue('Żółć 010');
    else await expect(input).toBeChecked();
  }
});

test('newer changes in a second tab require a choice', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([page.goto(task), other.goto(task)]);
  await expect(other.locator('[data-draft-panel]')).toBeVisible();
  await page.locator(answer).fill('12');
  await expect(page.locator('[data-draft-status]')).toHaveText(saved);
  await other.locator(answer).fill('34');
  await expect(other.locator('[data-draft-conflict]')).toBeVisible();
  await other.locator('[data-draft-use]').click();
  await expect(other.locator(answer)).toHaveValue('12');
  await page.locator(answer).fill('56');
  await expect(page.locator('[data-draft-status]')).toHaveText(saved);
  await other.locator(answer).fill('78');
  await other.locator('[data-draft-keep]').click();
  await expect(other.locator('[data-draft-status]')).toHaveText(saved);
  await page.reload();
  await expect(page.locator(answer)).toHaveValue('78');
});

test('bulk removal preserves unrelated data and navigation keeps separate drafts', async ({ page }) => {
  await page.goto(nwd);
  await page.locator(code).fill('print(10)');
  await page.locator(first + '[data-training-mark=review]').check();
  await page.locator('.training-plan [data-training-go=zadanie-2]').click();
  await page.locator('#zadanie-2 .cm-content').fill('print(20)');
  await page.locator('#zadanie-2 [data-draft-notice] a').click();
  await expect(page.locator('[data-drafts-total]')).toContainText('2');
  accept(page);
  await page.locator('[data-drafts-clear]').click();
  await expect(page.locator('[data-drafts-total]')).toHaveText('Usunięto wszystkie szkice.');
  await page.goto(nwd);
  await expect(page.locator(code)).toContainText('with open');
  await expect(page.locator(first + '[data-training-mark=review]')).toBeChecked();
});

for (const quota of [false, true]) {
  test('download remains available when storage is ' + (quota ? 'full' : 'blocked'), async ({ page }) => {
    await page.addInitScript(full => {
      Object.defineProperty(window, 'indexedDB', { value: undefined });
      if (full) Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
      else Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    }, quota);
    await page.goto(nwd);
    await page.locator(code).press('Control+a');
    await page.locator(code).press('Backspace');
    await page.keyboard.insertText('print(123)');
    await expect(page.locator(first + '[data-draft-status]')).toContainText(quota ? 'Brak miejsca' : 'niedostępny');
    const download = page.waitForEvent('download');
    await page.locator(first + '[data-code-download]').click();
    expect(readFileSync(await (await download).path(), 'utf8')).toBe('print(123)');
  });
}

test('multiple choices survive a restart and changed grading invalidates feedback', async ({ page, browser, baseURL }) => {
  // The catalog currently only uses single choice. Exercise the multiple-choice renderer on a fixture.
  const path = '/zadania/informatyka-2025-maj-formula-2023-rozszerzona-4/';
  const fixture = (target: Page, changed = false) => target.route(path, async route => {
    const response = await route.fetch();
    let body = (await response.text()).replace('"kind":"single"', '"kind":"multiple"');
    if (changed) body = body.replace(/"gradingSha256":"[^"]+"/, '"gradingSha256":"changed"');
    await route.fulfill({ response, body });
  });
  await fixture(page);
  await page.goto(path);
  const choices = '[data-task-command] input[type=checkbox]';
  await page.locator(choices).first().check();
  await page.locator(choices).last().check();
  await page.locator('.practice-submit').click();
  await expect(page.locator('[data-draft-status]')).toHaveText(saved);
  const storageState = await page.context().storageState({ indexedDB: true });
  const context = await browser.newContext({ baseURL, storageState });
  try {
    const next = await context.newPage();
    await fixture(next, true);
    await next.goto(path);
    await expect(next.locator(choices + ':checked')).toHaveCount(2);
    await expect(next.locator('[data-practice-status]')).toContainText('Sprawdź odpowiedzi ponownie');
  } finally { await context.close(); }
});

test('damaged fallback is ignored and native textarea retains code after reload', async ({ page }) => {
  await page.addInitScript(id => {
    Object.defineProperty(window, 'indexedDB', { value: undefined });
    const key = 'matura:draft:v1:' + id;
    if (!localStorage.getItem(key)) localStorage.setItem(key, '{');
  }, python.tasks[0].taskId);
  await page.route(/\/training-code-editor[.-].*\.js/, route => route.abort());
  await page.goto(nwd);
  const field = page.locator(first + '[data-editor-code]');
  await field.fill('print(87)');
  await page.reload();
  await expect(field).toHaveValue('print(87)');
});

test('cancel keeps the draft, Astro back restores it and deletion beats a pending save', async ({ page }) => {
  await page.goto(task);
  await page.locator(answer).fill('77');
  await page.locator('.task-related a').first().click();
  await expect(page).not.toHaveURL(new RegExp(task + '$'));
  await page.goBack();
  await expect(page.locator(answer)).toHaveValue('77');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('.practice-reset').click();
  await expect(page.locator(answer)).toHaveValue('77');
  accept(page);
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>('[name="wynik-1"]')!;
    field.value = '88';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector<HTMLButtonElement>('[data-draft-delete]')!.click();
  });
  await expect(page.locator('[data-draft-status]')).toHaveText('Usunięto szkic');
  await page.reload();
  await expect(page.locator(answer)).toHaveValue('');
  await expect(page.locator('[data-draft-delete]')).toBeDisabled();
});
