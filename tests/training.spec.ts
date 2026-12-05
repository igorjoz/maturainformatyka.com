import { expect, test, type Locator, type Page } from '@playwright/test';
import { trainingIndexPath, trainingPath, trainings } from '../src/data/training';
import sqlAnswers from '../src/data/task-practice/informatyka-2026-maj-formula-2023-rozszerzona-8-2.json' with { type: 'json' };
import pythonFirst from '../src/data/task-practice/informatyka-2022-marzec-pokazowa-formula-2023-rozszerzona-3-4.json' with { type: 'json' };
import pythonSecond from '../src/data/task-practice/informatyka-2025-maj-formula-2023-rozszerzona-3-1.json' with { type: 'json' };

const [sql, spreadsheet, python] = trainings;
const step = (page: Page, number: number) => page.locator(`#zadanie-${number}`);
const openStep = (page: Page, number: number) => page.locator(`.training-plan [data-training-go="zadanie-${number}"]`).click();
const codeField = (exercise: Locator) => exercise.locator('[data-editor-surface]').getByRole('textbox');

async function runCode(exercise: Locator, code: string) {
  await codeField(exercise).fill(code);
  await exercise.getByRole('button', { name: 'Uruchom', exact: true }).click();
}

test('training is discoverable from the catalog, topic, task and study guide', async ({ request }) => {
  const links = [
    ['/zadania/', trainingIndexPath],
    ...trainings.flatMap(training => [
      [`/zadania/tematy/${training.topicId}/`, trainingPath(training)],
      ...training.tasks.map(task => [`/zadania/${task.taskId}/`, trainingPath(training)]),
    ]),
    ...trainings.map(training => ['/matura-2027/', trainingPath(training)]),
  ];
  for (const [source, target] of links) {
    const response = await request.get(source);
    expect(response.ok(), source).toBe(true);
    expect(await response.text(), source).toContain(`href="${target}"`);
  }
  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const target of [trainingIndexPath, ...trainings.map(trainingPath)]) {
    expect(sitemap).toContain(`<loc>https://maturainformatyka.com${target}</loc>`);
  }
});

test('guided navigation, keyboard, history, completion and review work on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(trainingIndexPath);
  await expect(page.getByRole('list', { name: 'Dostępne treningi' }).getByRole('listitem')).toHaveCount(3);
  await page.getByRole('link', { name: 'Rozpocznij trening: Rekordy bez pary' }).click();
  const start = page.getByRole('link', { name: 'Rozpocznij pierwsze zadanie' });
  await expect(step(page, 1)).toBeHidden();
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#zadanie-1$/);
  await expect(step(page, 1).getByRole('heading', { name: 'Klienci bez zakupów' })).toBeFocused();
  await expect(page.locator('.training-plan [aria-current="step"]')).toHaveText('Zadanie z podpowiedziami');
  await expect(step(page, 1).getByText('Podpowiedź 2', { exact: true })).toBeHidden();
  await step(page, 1).getByText('Podpowiedź 1', { exact: true }).click();
  await step(page, 1).getByText('Podpowiedź 2', { exact: true }).click();
  await expect(step(page, 1).getByText('Połącz po IdKlienta', { exact: false })).toBeVisible();

  await step(page, 1).getByRole('checkbox', { name: 'Do powtórki' }).check();
  await step(page, 1).getByRole('checkbox', { name: 'Mam sprawdzone' }).check();
  await page.getByRole('link', { name: 'Przejdź do zadania samodzielnego' }).click();
  await expect(page).toHaveURL(/#zadanie-2$/);
  await expect(step(page, 1)).toBeHidden();
  await page.goBack();
  await expect(step(page, 1)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goForward();
  await expect(step(page, 2)).toBeVisible();

  await page.goto(trainingIndexPath);
  const resume = page.getByRole('link', { name: 'Wznów · Rekordy bez pary' });
  await expect(resume).toHaveAttribute('href', trainingPath(sql) + '#zadanie-2');
  await resume.click();
  await step(page, 2).getByRole('checkbox', { name: 'Mam sprawdzone' }).check();
  await page.getByRole('link', { name: 'Przejdź do podsumowania' }).click();
  await expect(page.locator('[data-training-count]')).toHaveText('Sprawdzone zadania: 2 z 2');
  await expect(page.locator('.training-summary li').first()).toContainText('Sprawdzone · Do powtórki');
  await page.reload();
  await expect(page.locator('.training-summary li').last()).toContainText('Sprawdzone');
  await page.getByRole('link', { name: 'Wróć do listy treningów' }).click();
  await expect(page.getByRole('link', { name: 'Ukończono · Rekordy bez pary' })).toHaveAttribute('href', trainingPath(sql) + '#podsumowanie');
});

test('embedded spreadsheet forms retain independent inputs and answer panels', async ({ page }) => {
  const runtimeRequests: string[] = [];
  page.on('request', request => { if (/\.wasm(?:\?|$)|training-(python|sql)\.worker/.test(request.url())) runtimeRequests.push(request.url()); });
  await page.goto(trainingPath(spreadsheet) + '#zadanie-2');
  await expect(step(page, 2)).toBeVisible();
  await expect(page.locator('[data-practice-form][data-practice-ready="true"]')).toHaveCount(2);
  const allIds = await page.locator('[data-training] [id]').evaluateAll(elements => elements.map(element => element.id));
  expect(new Set(allIds).size).toBe(allIds.length);

  const first = step(page, 1);
  const second = step(page, 2);
  await second.locator('[name="maj-maliny"]').fill('123');
  await second.getByRole('button', { name: 'Pokaż odpowiedź', exact: true }).click();
  await expect(second.locator('.task-grading')).toHaveAttribute('open');
  await openStep(page, 1);
  await expect(first.locator('.task-grading')).not.toHaveAttribute('open');
  await first.locator('[name="miesiac1"]').fill('456');
  await first.getByRole('button', { name: 'Sprawdź', exact: true }).click();
  await expect(first.locator('[data-practice-status]')).toHaveAttribute('data-state', 'format');
  await openStep(page, 2);
  await expect(second.locator('[name="maj-maliny"]')).toHaveValue('123');
  await expect(second.locator('[data-practice-status]')).not.toHaveAttribute('data-state');
  expect(runtimeRequests).toEqual([]);
});

test('Python highlights code, indents blocks and lets keyboard users leave the editor', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(trainingPath(python) + '#zadanie-1');
  const first = step(page, 1);
  const field = codeField(first);
  const lines = field.locator('.cm-line');
  const source = ['if True:', '    if True:', '        print(42)'];
  await expect(field).toHaveAccessibleName('Kod programu');
  await field.press('Control+a');
  await field.press('Backspace');
  await expect.poll(() => lines.allTextContents()).toEqual(['']);
  await page.keyboard.insertText(source[0]);
  await field.press('Enter');
  await page.keyboard.insertText(source[1].trim());
  await field.press('Enter');
  await page.keyboard.insertText(source[2].trim());
  await expect.poll(() => lines.allTextContents()).toEqual(source);
  const keyword = lines.first().locator('span').filter({ hasText: /^if$/ });
  await expect(keyword).toBeVisible();
  const textColor = await lines.first().evaluate(line => getComputedStyle(line).color);
  await expect(keyword).not.toHaveCSS('color', textColor);

  await field.press('Control+a');
  await field.press('Tab');
  await expect.poll(() => lines.allTextContents()).toEqual(source.map(line => '    ' + line));
  await field.press('Shift+Tab');
  await expect.poll(() => lines.allTextContents()).toEqual(source);
  await field.press('Escape');
  await page.keyboard.press('Tab');
  const run = first.getByRole('button', { name: 'Uruchom', exact: true });
  await expect(run).toBeFocused();
  await run.press('Enter');
  await expect(first.locator('[data-editor-output]')).toHaveText('42', { timeout: 45_000 });

  await openStep(page, 2);
  await codeField(step(page, 2)).fill('print(7)');
  await openStep(page, 1);
  await expect.poll(() => lines.allTextContents()).toEqual(source);
});

test.describe('training editor on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('indent buttons change selected lines and keep the layout within the viewport', async ({ page }) => {
    await page.goto(trainingPath(python) + '#zadanie-1');
    const first = step(page, 1);
    const field = codeField(first);
    const lines = field.locator('.cm-line');
    const source = ['if True:', '    print("wiersz".lower()' + '.strip()'.repeat(12) + ')'];
    await field.press('Control+a');
    await field.press('Backspace');
    await page.keyboard.insertText(source.join('\n'));
    await expect.poll(() => lines.allTextContents()).toEqual(source);
    await field.press('Control+a');
    await first.getByRole('button', { name: 'Zwiększ wcięcie' }).tap();
    await expect.poll(() => lines.allTextContents()).toEqual(source.map(line => '    ' + line));
    await first.getByRole('button', { name: 'Zmniejsz wcięcie' }).tap();
    await expect.poll(() => lines.allTextContents()).toEqual(source);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test('SQL runs against the original data and example schema', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (/\.wasm(?:\?|$)|training-sql\.worker/.test(request.url())) requests.push(request.url()); });
  await page.goto(trainingPath(sql) + '#zadanie-1');
  const first = step(page, 1);
  const field = codeField(first);
  await expect(field).toHaveAccessibleName('Zapytanie SQL');
  await expect(field.locator('span').filter({ hasText: /^SELECT$/ })).toBeVisible();
  expect(requests).toEqual([]);
  const table = first.getByRole('table', { name: 'Wynik zapytania SQL' });
  await expect(first.getByText('W zapytaniu startowym SQLite używa')).toContainText('SELECT TOP 5');
  await first.getByRole('button', { name: 'Uruchom', exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(5, { timeout: 15_000 });
  const ids = await table.locator('tbody td:first-child').allTextContents();
  expect(ids.map(Number)).toEqual(ids.map(Number).sort((a, b) => a - b));

  await field.fill('SELECT 1 WHERE TRUE;');
  await expect(field.locator('span').filter({ hasText: /^WHERE$/ })).toBeVisible();
  await runCode(first, `
    SELECT k.Plec, count(*) AS liczba
    FROM Klienci k LEFT JOIN Transakcje t ON k.IdKlienta = t.IdKlienta
    WHERE t.IdTransakcji IS NULL GROUP BY k.Plec ORDER BY k.Plec;`);
  await expect(table.locator('tbody tr')).toHaveCount(2, { timeout: 15_000 });
  await expect(table.locator('tbody tr').nth(0).locator('td')).toHaveText(['K', sqlAnswers.variants[0].kobiety[0]]);
  await expect(table.locator('tbody tr').nth(1).locator('td')).toHaveText(['M', sqlAnswers.variants[0].mezczyzni[0]]);
  await first.locator('[name="kobiety"]').fill(sqlAnswers.variants[0].kobiety[0]);
  await first.locator('[name="mezczyzni"]').fill(sqlAnswers.variants[0].mezczyzni[0]);
  await first.getByRole('button', { name: 'Sprawdź', exact: true }).click();
  await expect(first.locator('[data-practice-status]')).toHaveAttribute('data-state', 'correct');

  await openStep(page, 2);
  const second = step(page, 2);
  await runCode(second, 'SELECT f.IdFotoradaru FROM Fotoradar f WHERE NOT EXISTS (SELECT 1 FROM Rejestr r WHERE r.IdFotoradaru = f.IdFotoradaru) ORDER BY 1;');
  await expect(second.locator('[data-editor-output] tbody td')).toHaveText(['2', '4']);
  await expect(second.getByRole('button', { name: 'Sprawdź', exact: true })).toHaveCount(0);
});

test('Python output fills its panel and long output scrolls within it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(trainingPath(python) + '#zadanie-1');
  const first = step(page, 1);
  const panel = first.locator('[data-editor-output]');
  const output = panel.locator('pre');

  await runCode(first, 'print(42)');
  await expect(output).toHaveText('42', { timeout: 45_000 });
  await expect(output).toHaveCSS('margin-top', '0px');
  await expect(output).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  await page.setViewportSize({ width: 390, height: 844 });
  await runCode(first, 'print("x" * 800)\nfor i in range(40):\n    print(i)\nraise ValueError("próba")');
  await expect(output).toContainText('ValueError: próba');
  await expect(output).toHaveCSS('margin-top', '0px');
  expect(await panel.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Python reads both original task files, stops a loop, and can retry', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(trainingPath(python) + '#zadanie-1');
  const first = step(page, 1);
  const firstOutput = first.locator('[data-editor-output]');
  const solution = `
from math import gcd
with open("liczby.txt") as f:
    print(sum(gcd(*map(int, line.split()[:2])) == 1 for line in f if line.strip()))
`;
  await runCode(first, solution);
  await expect(firstOutput).toHaveText(pythonFirst.variants[0]['wynik-1'][0], { timeout: 45_000 });
  await runCode(first, 'open("liczby.txt", "w").write("1 1")\nprint("zmieniono plik")');
  await expect(firstOutput).toHaveText('zmieniono plik');
  await runCode(first, solution);
  await expect(firstOutput).toHaveText(pythonFirst.variants[0]['wynik-1'][0]);
  await runCode(first, 'while True:\n    pass');
  await expect(first.locator('[data-editor-status]')).toHaveText('Trwa wykonywanie…', { timeout: 45_000 });
  await first.getByRole('button', { name: 'Przerwij' }).click();
  await expect(first.locator('[data-editor-status]')).toContainText('Przerwano');
  await runCode(first, 'print(42)');
  await expect(firstOutput).toHaveText('42', { timeout: 45_000 });

  await openStep(page, 2);
  const second = step(page, 2);
  await runCode(second, `
from math import gcd
with open("dron.txt") as f:
    print(sum(gcd(*map(int, line.split())) > 1 for line in f if line.strip()))
`);
  await expect(second.locator('[data-editor-output]')).toHaveText(pythonSecond.variants[0].pary[0], { timeout: 45_000 });
});

test('a failed editor download leaves the native input and SQL runtime usable', async ({ page }) => {
  const editorBundle = /\/training-code-editor(?:[.-][^/]+)?\.(?:js|ts)(?:\?|$)/;
  const editorRequested = page.waitForRequest(editorBundle);
  await page.route(editorBundle, route => route.abort());
  await page.goto(trainingPath(sql) + '#zadanie-2');
  await editorRequested;
  const exercise = step(page, 2);
  const field = exercise.getByRole('textbox', { name: 'Zapytanie SQL' });
  await expect(field).toHaveAttribute('data-editor-code', '');
  await field.fill('SELECT 42 AS wynik;');
  await exercise.getByRole('button', { name: 'Uruchom', exact: true }).click();
  await expect(exercise.getByRole('table', { name: 'Wynik zapytania SQL' }).locator('td')).toHaveText('42');
});

test('a failed runtime offers local work and keeps the original resources', async ({ page }) => {
  await page.route('**/pyodide.mjs', route => route.abort());
  await page.goto(trainingPath(python) + '#zadanie-1');
  const exercise = step(page, 1);
  await runCode(exercise, 'print(1)');
  await expect(exercise.locator('[data-editor-status]')).toContainText('we własnym programie');
  const materials = exercise.locator('[data-task-materials]');
  if (await materials.getAttribute('open') === null) await materials.locator('summary').click();
  await expect(materials.getByRole('link', { name: /^liczby\.txt/ })).toBeVisible();
  await expect(exercise.getByRole('button', { name: 'Sprawdź', exact: true })).toBeVisible();
});

test('without browser storage, training still navigates and keeps changes in the current page', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Storage blocked', 'SecurityError'); },
  }));
  await page.goto(trainingPath(spreadsheet));
  await expect(page.locator('[data-training-storage]')).toBeVisible();
  await openStep(page, 1);
  await step(page, 1).getByRole('checkbox', { name: 'Mam sprawdzone' }).check();
  await openStep(page, 2);
  await openStep(page, 1);
  await expect(step(page, 1).getByRole('checkbox', { name: 'Mam sprawdzone' })).toBeChecked();
});

test('without scripts, both tasks, downloads and native marking criteria are readable', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto(trainingPath(sql) + '#zadanie-2');
    const example = page.locator('#przyklad');
    const snippet = example.locator('.training-example > pre').first();
    const keyword = snippet.locator('span').filter({ hasText: /^SELECT$/ });
    await expect(keyword).toBeVisible();
    const plainColor = await snippet.evaluate(el => getComputedStyle(el).color);
    await expect(keyword).not.toHaveCSS('color', plainColor);
    await expect(snippet).toHaveAttribute('tabindex', '0');
    const dialects = example.getByRole('complementary', { name: 'SQLite i Microsoft Access' });
    await expect(dialects.locator('pre[aria-labelledby="training-sqlite-example"]')).toContainText('LIMIT 5');
    await expect(dialects.locator('pre[aria-labelledby="training-access-example"]')).toContainText('SELECT TOP 5');
    await expect(step(page, 1)).toBeVisible();
    await expect(step(page, 2)).toBeVisible();
    await step(page, 1).locator('[data-task-materials] summary').click();
    await expect(step(page, 1).getByRole('link', { name: /^klienci\.txt/ })).toBeVisible();
    await step(page, 2).locator('.task-grading summary').click();
    await expect(step(page, 2).locator('[data-task-grading]')).toBeVisible();
  } finally { await context.close(); }
});
