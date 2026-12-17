import { expect, test, type Page } from '@playwright/test';

const container = 'https://www.googletagmanager.com/gtm.js?id=GTM-M75GZ5DM';
const consentKey = 'matura:analytics-consent:v1';

test.use({ reducedMotion: 'reduce' });

function events(page: Page) {
  return page.evaluate(() => {
    const dataLayer = (window as Window & { dataLayer?: Record<string, unknown>[] }).dataLayer;
    return (dataLayer ?? []).filter(entry => typeof entry.event === 'string');
  });
}

test.beforeEach(async ({ context }) => {
  await context.route('https://calendar.google.com/**', route => route.fulfill({ body: '' }));
});

test('analytics fires once per page or click, sends campaign attribution and omits unrelated URL data', async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url() === container) requests.push(request.url());
  });
  await page.route(container, route => route.fulfill({
    contentType: 'application/javascript',
    body: "document.cookie = '_ga=stub; Path=/'; document.cookie = '_ga_TEST123=stub; Path=/';",
  }));
  await page.goto('/?utm_source=newsletter&utm_medium=email&private=hidden#start');
  await expect(page.getByRole('heading', { name: 'Analityka strony' })).toBeVisible();
  expect(await events(page)).toEqual([]);
  expect(requests).toEqual([]);

  await page.getByRole('button', { name: 'Zezwól na analitykę' }).click();
  await expect.poll(() => events(page)).toEqual([expect.objectContaining({
    event: 'matura_page_view',
    page_location: `${baseURL}/?utm_source=newsletter&utm_medium=email`,
    page_referrer: '',
  })]);
  await expect.poll(() => page.context().cookies()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: '_ga', value: 'stub' }),
    expect.objectContaining({ name: '_ga_TEST123', value: 'stub' }),
  ]));

  await page.locator('.header-contact').click();
  await expect(page).toHaveURL(/#rezerwacja$/);
  await page.locator('.booking-calendar-alternatives a[target="_blank"]').click();
  // Prevent the test browser from launching external email and phone handlers.
  await page.evaluate(() => document.addEventListener('click', event => {
    if ((event.target as Element).closest('a[href^="mailto:"], a[href^="tel:"]')) event.preventDefault();
  }));
  await page.locator('.booking-calendar-alternatives a[href^="mailto:"]').click();
  await page.locator('.booking-calendar-alternatives a[href^="tel:"]').click();
  await page.locator('.desktop-nav a[href="/arkusze/"]').click();
  await expect(page).toHaveURL(/\/arkusze\/$/);
  await page.locator('#archive-formula').selectOption('all');
  await expect(page).toHaveURL(/formula=all/);
  const download = page.waitForEvent('download');
  await page.locator('.file-bundle:visible').first().click();
  await download;
  await page.locator('.desktop-nav a[href="/wiedza/"]').click();
  await expect(page).toHaveURL(/\/wiedza\/$/);
  await expect.poll(async () => (await events(page)).at(-1)?.page_location).toBe(`${baseURL}/wiedza/`);
  await page.goBack();
  await expect(page).toHaveURL(/\/arkusze\/\?formula=all$/);
  await expect.poll(async () => (await events(page)).at(-1)?.page_location).toBe(`${baseURL}/arkusze/`);
  await page.goForward();
  await expect(page).toHaveURL(/\/wiedza\/$/);

  await expect.poll(() => events(page)).toEqual([
    expect.objectContaining({ event: 'matura_page_view' }),
    expect.objectContaining({ event: 'matura_booking_click', booking_destination: 'section' }),
    expect.objectContaining({ event: 'matura_booking_click', booking_destination: 'google_calendar' }),
    expect.objectContaining({ event: 'matura_contact_click', contact_method: 'email' }),
    expect.objectContaining({ event: 'matura_contact_click', contact_method: 'phone' }),
    expect.objectContaining({ event: 'matura_page_view', page_location: `${baseURL}/arkusze/`, page_referrer: `${baseURL}/` }),
    expect.objectContaining({ event: 'matura_file_download', file_extension: 'zip', file_path: expect.stringMatching(/^\/[^?#]+\.zip$/) }),
    expect.objectContaining({ event: 'matura_page_view', page_location: `${baseURL}/wiedza/` }),
    expect.objectContaining({ event: 'matura_page_view', page_location: `${baseURL}/arkusze/` }),
    expect.objectContaining({ event: 'matura_page_view', page_location: `${baseURL}/wiedza/` }),
  ]);
  expect(JSON.stringify(await events(page))).not.toMatch(/private=|mailto:|tel:|calendar\.google\.com|#rezerwacja/);
  expect(requests).toEqual([container]);

  await page.getByRole('button', { name: 'Ustawienia prywatności' }).click();
  await expect(page.getByRole('heading', { name: 'Analityka strony' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Ustawienia prywatności' })).toBeFocused();
  await page.getByRole('button', { name: 'Ustawienia prywatności' }).click();
  const reload = page.waitForEvent('domcontentloaded');
  await page.getByRole('button', { name: 'Odrzuć analitykę' }).click();
  await reload;
  await expect(page.getByRole('button', { name: 'Ustawienia prywatności' })).toBeVisible();
  expect(await events(page)).toEqual([]);
  expect((await page.context().cookies()).filter(cookie => cookie.name.startsWith('_ga'))).toEqual([]);
  expect(requests).toEqual([container]);
});

test('mobile visitors can refuse or proceed to booking without analytics, and an expired choice is presented again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: string[] = [];
  await page.context().route('https://www.googletagmanager.com/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/#rezerwacja');
  await expect(page.getByRole('button', { name: 'Odrzuć analitykę' })).toBeVisible();
  await expect(page.locator('#rezerwacja iframe')).toBeVisible();
  await page.getByRole('button', { name: 'Odrzuć analitykę' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#analytics-consent')).toBeHidden();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Ustawienia prywatności' })).toBeVisible();
  await expect(page.locator('#analytics-consent')).toBeHidden();
  await page.locator('.footer').getByRole('link', { name: 'Polityka prywatności' }).click();
  await expect(page.getByRole('heading', { name: 'Polityka prywatności', exact: true })).toBeVisible();

  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ choice: 'granted', expires: Date.now() - 1000 }));
  }, consentKey);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Odrzuć analitykę' })).toBeVisible();
  expect(requests).toEqual([]);
  expect(await events(page)).toEqual([]);
});

test('training sends only consented actions and never sends the learner’s answer', async ({ page }) => {
  await page.route(container, route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.goto('/zadania/treningi/sql-rekordy-bez-pary/');
  await page.getByRole('link', { name: 'Rozpocznij pierwsze zadanie' }).click();
  await page.locator('#zadanie-1 [name="kobiety"]').fill('Wpis testowy');
  await page.getByRole('button', { name: 'Sprawdź', exact: true }).click();
  expect(await events(page)).toEqual([]);

  await page.getByRole('button', { name: 'Zezwól na analitykę' }).click();
  await page.getByRole('button', { name: 'Sprawdź', exact: true }).click();
  await page.locator('#zadanie-1').getByRole('checkbox', { name: 'Mam sprawdzone' }).check();
  await page.getByRole('link', { name: 'Przejdź do zadania samodzielnego' }).click();
  const done = page.locator('#zadanie-2').getByRole('checkbox', { name: 'Mam sprawdzone' });
  await done.check();
  await done.uncheck();
  await done.check();

  const trainingEvents = (await events(page)).filter(event => event.event === 'matura_training');
  expect(trainingEvents).toEqual([
    expect.objectContaining({ training_action: 'start', training_id: 'sql-rekordy-bez-pary', training_task: 1 }),
    expect.objectContaining({ training_action: 'check', training_id: 'sql-rekordy-bez-pary', training_task: 1 }),
    expect.objectContaining({ training_action: 'complete', training_id: 'sql-rekordy-bez-pary', training_task: 2 }),
  ]);
  expect(JSON.stringify(trainingEvents)).not.toContain('Wpis testowy');
  expect(JSON.stringify(trainingEvents)).not.toContain('#zadanie');
});

test('restoring code and answers never sends their contents or counts as a check', async ({ page }) => {
  await page.route(container, route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.goto('/zadania/treningi/sql-rekordy-bez-pary/#zadanie-1');
  await page.getByRole('button', { name: 'Zezwól na analitykę' }).click();
  await page.locator('#zadanie-1 .cm-content').fill('SELECT 123456789');
  await page.locator('#zadanie-1 [name=kobiety]').fill('prywatna odpowiedź');
  await page.locator('#zadanie-1 .practice-submit').click();
  await expect(page.locator('#zadanie-1 [data-draft-status]')).toHaveText('Zapisano na tym urządzeniu');
  expect(JSON.stringify(await events(page))).not.toMatch(/123456789|prywatna odpowiedź/);
  await page.reload();
  await expect(page.locator('#zadanie-1 .cm-content')).toContainText('SELECT 123456789');
  await expect(page.locator('#zadanie-1 [name=kobiety]')).toHaveValue('prywatna odpowiedź');
  expect(JSON.stringify(await events(page))).not.toMatch(/123456789|prywatna odpowiedź|matura_training/);
});

test('automatic credit completes a training without sharing results, help, declarations or backup data', async ({ page }) => {
  await page.route(container, route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.goto('/zadania/treningi/sql-rekordy-bez-pary/#zadanie-2');
  await page.getByRole('button', { name: 'Zezwól na analitykę' }).click();
  await page.locator('#zadanie-2 [data-training-mark=done]').check();
  await page.locator('.training-plan [data-training-go=zadanie-1]').click();
  await page.locator('[data-hint=hint1] > summary').click();
  await page.locator('[name=kobiety]').fill('689');
  await page.locator('[name=mezczyzni]').fill('651');
  await page.locator('#zadanie-1 .practice-submit').click();
  await page.locator('#zadanie-1 [data-training-mark=independent]').check();
  await page.locator('#zadanie-1 [data-training-mark=review]').check();
  const measured = (await events(page)).filter(e => e.event === 'matura_training');
  expect(measured.map(e => e.training_action)).toEqual(['start', 'check', 'complete']);
  expect(JSON.stringify(measured)).not.toMatch(/689|651|hint1|independent|review|attempts|correct/);
  await page.goto('/polityka-prywatnosci/#postep');
  const before = await events(page);
  const download = page.waitForEvent('download');
  await page.locator('[data-progress-export]').click();
  await page.locator('[data-progress-import]').setInputFiles(await (await download).path());
  await page.locator('[data-progress-confirm]').click();
  await expect(page.locator('[data-progress-message]')).toContainText('Przywrócono');
  expect(await events(page)).toEqual(before);
});
