import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { trainingPath, trainings, trainingIndexPath } from '../src/data/training';
import { emptyProgress, recordAction, done, migrate } from '../src/scripts/training-progress';
import { decode, encode } from '../src/scripts/progress-backup';

const [sql, , python] = trainings;
const id = python.tasks[0].taskId;
const catalog = '/zadania/' + id + '/';
const first = trainingPath(python) + '#zadanie-1';
const privacy = '/polityka-prywatnosci/#postep';
const review = '[data-training-mark=review]';
const manual = '[data-training-mark=done]';
const summary = '[data-progress-summary]';
const confirm = '[data-progress-confirm]';
const guide = '/matura-2027/';
const registry = { skills: ['nwd'], checks: [], paths: [], trainings: { [python.slug]: [id] } };
const correct = { count: 1, total: 1, correct: true };
const selectFile = (page: Page, contents: string) => page.locator('[data-progress-import]').setInputFiles({
  name: 'postep.json', mimeType: 'application/json', buffer: Buffer.from(contents),
});
async function download(page: Page) {
  const wait = page.waitForEvent('download');
  await page.locator('[data-progress-export]').click();
  const file = await wait;
  expect(file.suggestedFilename()).toMatch(/^matura-postep-\d{4}-\d{2}-\d{2}\.json$/);
  return readFileSync(await file.path(), 'utf8');
}

test('model and backup preserve independent facts and reject invalid references and extra data', () => {
  const state = emptyProgress();
  const act = (a: Parameters<typeof recordAction>[3]) => recordAction(state, id, 'catalog', a);
  act({ type: 'help', value: 'hint1' });
  const a = act({ type: 'check', result: correct })!;
  act({ type: 'done', checked: true });
  act({ type: 'independent', checked: true });
  act({ type: 'help', value: 'grading' });
  const b = act({ type: 'check', result: { correct: false, count: 0, total: 1 } })!;
  expect(done(state.tasks[id])).toBe(true);
  expect(a).toMatchObject({ independent: true, help: ['hint1'], compared: true, gradingAfter: true });
  expect(b).toMatchObject({ independent: false, help: [], compared: false });
  const raw = encode({ state, attempts: [a,b] });
  const parse = (s: string) => decode(s, registry, { [id]: 1 });
  expect(parse(raw).state.tasks).toEqual(state.tasks);
  for (const patch of [
    { version: 3 }, { tasks: [] }, { attempts: [a,a] }, { attempts: [{ ...a, source: 'other' }] },
    { attempts: [{ ...a, result: { ...correct, count: 0 } }] }, { attempts: [{ ...a, code: 'private' }] },
    { trainings: { [python.slug]: 'other' } }, { guide2027: { skills: { unknown: 'done' }, checks: {}, path: '' } },
  ]) expect(() => parse(JSON.stringify({ ...JSON.parse(raw), ...patch }))).toThrow();
});

test('training and catalog share checks, help, declarations and persistent completion', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(first);
  await page.locator('[data-hint=hint1] > summary').click();
  await page.locator('[data-hint=hint2] > summary').click();
  await page.locator('#zadanie-1 ' + review).check();
  await expect(page.locator('#zadanie-1 [data-progress-help]')).toContainText('podpowiedź 2');
  await page.goto(catalog);
  const check = page.locator('.practice-submit');
  const input = page.locator('[name=wynik-1]');
  await expect(page.locator(review)).toBeChecked();
  await check.click();
  await input.fill('abc');
  await check.click();
  await input.fill('712');
  await check.click();
  await expect(page.locator(summary)).toContainText('Liczba prób: 1');
  await page.locator('[data-show-answer]').click();
  await page.locator(manual).check();
  await page.locator('[data-training-mark=independent]').check();
  await page.reload();
  await expect(page.locator('[data-training-mark=independent]')).toBeChecked();
  await expect(page.locator(summary)).toContainText('Liczba prób: 1');
  await input.fill('999');
  await check.click();
  await check.click();
  await expect(page.locator(summary)).toContainText('Liczba prób: 3');
  await expect(page.locator(summary)).toContainText('niezgodna z kluczem');
  await expect(page.locator(summary)).toContainText('Zaliczone');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.goto(trainingPath(python) + '#zadanie-2');
  await page.locator('#zadanie-2 ' + manual).check();
  await expect(page.locator('[data-training-count]')).toContainText('2 z 2');
  await page.goto(trainingIndexPath);
  const card = page.locator('[data-training-card="' + python.slug + '"]');
  await expect(card.locator('[data-training-card-link]')).toHaveText('Ukończono');
  await expect(card.locator('[data-training-reviews]')).toContainText('Do powtórki: 1');
  await expect(card.locator('[data-review-task]').first()).toHaveAttribute('href', first);
  await page.goto(guide);
  await page.locator('[data-skill-select=nwd]').selectOption('done');
  await expect(page.locator('[data-review-total]')).toHaveText('Zadania do powtórki: 1');
  await expect(page.locator('[data-review-task="' + id + '"]:visible')).toHaveCount(2);
  await page.goto(privacy);
  const raw = await download(page);
  expect(raw).not.toContain('wynik-1');
  const data = JSON.parse(raw);
  expect(data.tasks.filter((t: { id: string }) => t.id === id)).toHaveLength(1);
  expect(data.attempts[0]).toMatchObject({ help: ['hint1','hint2'], compared: true, independent: true, gradingAfter: true });
  expect(data.guide2027.skills.nwd).toBe('done');
});

test('legacy guide and training migrate once even when first visiting the catalog', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(slug => {
    localStorage.setItem('matura:2027:study:v1', JSON.stringify({
      version: 1, path: 'podstawy', checks: { deklaracja: true }, skills: { nwd: 'done' },
    }));
    localStorage.setItem('matura:training:v1:sql-rekordy-bez-pary', '{');
    localStorage.setItem('matura:training:v1:' + slug, JSON.stringify({
      step: 'zadanie-2', tasks: { 'zadanie-1': { done: true, review: true }, 'zadanie-2': { done: false, review: false } },
    }));
  }, python.slug);
  await page.goto(catalog);
  await expect(page.locator(manual)).toBeChecked();
  await expect(page.locator(review)).toBeChecked();
  await expect(page.locator(summary)).toContainText('Liczba prób: 0');
  await page.goto(trainingPath(python));
  await expect(page.locator('#zadanie-2')).toBeVisible();
  await page.goto(guide);
  await expect(page.locator('[data-skill-select=nwd]')).toHaveValue('done');
  await expect(page.locator('[data-study-check=deklaracja]')).toBeChecked();
  await expect(page.locator('[data-path-choice=podstawy]')).toHaveAttribute('aria-pressed', 'true');
  await page.goto(privacy);
  await page.locator('[data-progress-clear]').click();
  await page.locator(confirm).click();
  await expect(page.locator('[data-progress-message]')).toContainText('Usunięto');
  await page.goto(catalog);
  await expect(page.locator(review)).not.toBeChecked();
  await expect(page.locator(summary)).not.toContainText('Zaliczone');
});

test('backup restores into another profile, rejects bad files and protects against stale previews', async ({ page, browser, baseURL }) => {
  await page.goto('/zadania/' + sql.tasks[1].taskId + '/');
  await page.locator(manual).check();
  await page.locator('[data-manual-attempt]').click();
  await expect(page.locator(summary)).toContainText('Liczba prób: 2');
  await page.goto(privacy);
  const backup = await download(page);
  const fresh = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const other = await fresh.newPage();
    await other.goto(privacy);
    await selectFile(other, '{');
    await expect(other.locator('[data-progress-message]')).toContainText('bez zmian');
    await selectFile(other, backup);
    await other.locator('[data-progress-cancel]').click();
    await expect(other.locator('[data-progress-totals]')).toContainText('Próby: 0');
    await selectFile(other, backup);
    await expect(other.locator(confirm)).toBeVisible();
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const tab = await fresh.newPage();
    await tab.goto(catalog);
    await tab.locator(review).check();
    await expect(other.locator('[data-progress-totals]')).toContainText('zadania: 1');
    await other.locator(confirm).click();
    await expect(other.locator('[data-progress-message]')).toContainText('innej karcie');
    await other.locator(confirm).click();
    await expect(other.locator('[data-progress-message]')).toContainText('Przywrócono');
    await expect(tab.locator(review)).not.toBeChecked();
    await other.reload();
    expect(JSON.parse(await download(other)).attempts).toEqual(JSON.parse(backup).attempts);
  } finally { await fresh.close(); }
});

test('local fallback transfers to IndexedDB and a failed replacement keeps the old progress', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('database')) Object.defineProperty(window, 'indexedDB', { value: undefined });
  });
  await page.goto(catalog);
  await page.locator(review).check();
  await page.goto(privacy);
  await expect(page.locator('[data-progress-totals]')).toContainText('zadania: 1');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full','QuotaExceededError'); }; });
  await page.locator('[data-progress-clear]').click();
  await page.locator(confirm).click();
  await expect(page.locator('[data-progress-message]')).toContainText('Zachowano');
  await page.reload();
  await page.evaluate(() => sessionStorage.setItem('database','yes'));
  await page.goto(catalog);
  await expect(page.locator(review)).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('matura:progress:v2'))).toBeNull();
});

test('without either storage engine, checking and review work through the current page', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined });
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await page.goto(first);
  await expect(page.locator('[data-training-storage]')).toContainText('Zapis jest niedostępny');
  await page.locator('#zadanie-1 ' + review).check();
  await page.locator('#zadanie-1 [name=wynik-1]').fill('712');
  await page.locator('#zadanie-1 .practice-submit').click();
  await expect(page.locator('[data-training-count]')).toContainText('1 z 2');
  await page.locator('.training-plan [data-training-go=podsumowanie]').click();
  await expect(page.locator('[data-training-summary=zadanie-1]')).toHaveText('Sprawdzone · Do powtórki');
});

test('a separate fallback never silently replaces existing database history', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('offline')) Object.defineProperty(window, 'indexedDB', { value: undefined });
  });
  await page.goto(catalog);
  await page.locator(manual).check();
  await expect(page.locator(summary)).toContainText('Liczba prób: 1');
  await page.evaluate(() => sessionStorage.setItem('offline','yes'));
  await page.reload();
  await page.locator(review).check();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('matura:progress:v2'))).toContain('"review":true');
  await page.evaluate(() => sessionStorage.removeItem('offline'));
  await page.goto(privacy);
  await expect(page.locator('[data-progress-alternative]')).toBeVisible();
  expect(JSON.parse(await download(page)).attempts).toHaveLength(1);
  const event = page.waitForEvent('download');
  await page.locator('[data-progress-recover]').click();
  const backup = JSON.parse(readFileSync(await (await event).path(), 'utf8'));
  expect(backup.tasks[0].review).toBe(true);
  page.once('dialog', d => d.accept());
  await page.locator('[data-progress-discard]').click();
  await expect(page.locator('[data-progress-alternative]')).toBeHidden();
  await page.goto(catalog);
  await expect(page.locator(manual)).toBeChecked();
  await expect(page.locator(review)).not.toBeChecked();
});

test('partial v1 records preserve known values without deleting the original or synthesizing attempts', () => {
  const values: Record<string, string> = {
    'matura:2027:study:v1': JSON.stringify({ version: 1, skills: { nwd: 'review', stale: 'other' } }),
    ['matura:training:v1:' + python.slug]: JSON.stringify({ tasks: { 'zadanie-1': { review: true } } }),
  };
  const state = emptyProgress();
  const storage = { getItem: (key: string) => values[key] ?? null } as Storage;
  expect(migrate(state, storage, registry).size).toBe(0);
  expect(state.guide2027.skills).toEqual({ nwd: 'review' });
  expect(state.tasks[id]).toMatchObject({ review: true, manual: false, last: null });
  expect(state.attemptCount).toBe(0);
});

test('closing a page flushes a review while the fallback write is waiting for a lock', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await page.goto(catalog);
  await expect(page.locator(review)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator.locks, 'request', { value: () => new Promise(() => {}) });
  });
  await page.locator(review).check();
  await page.reload();
  await expect(page.locator(review)).toBeChecked();
});
