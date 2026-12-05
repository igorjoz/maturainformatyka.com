import { expect, test } from '@playwright/test';
import { trainingIndexPath, trainingPath, trainings } from '../src/data/training';
test.beforeEach(async ({page})=>{await page.route('https://calendar.google.com/**',route=>route.fulfill({body:''}));});
for (const width of [360,390,768,900,1023,1024,1280,1440,1920]) test(`compact navigation and homepage at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.goto('/');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect(page.locator('.desktop-nav')).toBeVisible({visible:width>=1024});
 await expect(page.locator('.mobile-menu')).toBeVisible({visible:width<1024});
 await expect(page.locator('.projects.home-disclosure')).toHaveAttribute('open','');
 await expect(page.locator('.home-overview .home-disclosure[open]')).toHaveCount(0);
 if(width>=1024) await expect(page.locator('.desktop-nav a')).toHaveText(['Korepetycje','Matura 2027','Wiedza','Zadania','Arkusze']);
 else {await page.locator('.mobile-menu summary').click();await expect(page.locator('.mobile-booking')).toHaveText('Umów bezpłatną rozmowę');await page.keyboard.press('Escape');await expect(page.locator('.mobile-menu')).not.toHaveAttribute('open');}
 if(width===1440){const facts=await page.locator('.hero-facts').boundingBox();expect(facts!.y+facts!.height).toBeLessThan(900);}
});
test('details reveal presentations, fragments open their ancestors and keyboard can collapse',async({page})=>{
 await page.goto('/');const summary=page.getByText('Zobacz szczegółowy zakres',{exact:true});await summary.focus();await page.keyboard.press('Enter');await expect(page.locator('#zakres')).toBeVisible();await summary.focus();await page.keyboard.press('Enter');await expect(page.locator('#zakres')).toBeHidden();
 await page.goto('/#przyklad-trudniejszy');await expect(page.locator('#przyklad-trudniejszy')).toBeVisible();await expect(page.locator('#przyklad').locator('xpath=ancestor::details')).toHaveAttribute('open','');
});
test('mobile and disclosure navigation works without JS',async({browser})=>{
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});const page=await context.newPage();await page.goto('/');await page.locator('.mobile-menu summary').click();await expect(page.locator('.mobile-booking')).toBeVisible();await page.locator('.mobile-menu summary').click();await page.getByText('Zobacz szczegółowy zakres',{exact:true}).click();await expect(page.locator('#zakres')).toBeVisible();await context.close();
});

test('200 percent equivalent reflow keeps navigation and booking usable',async({page})=>{await page.setViewportSize({width:720,height:450});await page.goto('/');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.locator('.mobile-menu summary').click();await expect(page.locator('.mobile-booking')).toBeVisible();});

for (const width of [390, 1440]) {
  test(`top-level pages keep breadcrumb metadata without a navigation row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const pages = [
      { path: '/zadania/', label: 'Zadania' },
      { path: '/wiedza/', label: 'Wiedza' },
      { path: '/arkusze/', label: 'Arkusze' },
      { path: '/polityka-prywatnosci/' },
    ];

    for (const { path, label } of pages) {
      await page.goto(path);
      await expect(page.getByRole('navigation', { name: 'Ścieżka nawigacji' })).toHaveCount(0);
      await expect(page.locator('.site-header .brand')).toHaveAttribute('href', '/');
      await expect(page.locator('main h1')).toBeInViewport();

      const schemas = await page.locator('script[type="application/ld+json"]').evaluateAll(scripts =>
        scripts.flatMap(script => JSON.parse(script.textContent ?? 'null')),
      );
      const breadcrumbs = schemas.find(schema => schema?.['@type'] === 'BreadcrumbList');
      expect(breadcrumbs?.itemListElement.map((item: { item: string }) => new URL(item.item).pathname)).toEqual(['/', path]);

      if (label) {
        const mobile = width < 1024;
        if (mobile) await page.locator('.mobile-menu summary').click();
        const link = page.locator(mobile ? '.mobile-menu nav' : '.desktop-nav').getByRole('link', { name: label, exact: true });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('aria-current', 'page');
      }
    }

    await page.locator('.site-header .brand').click();
    await expect(page).toHaveURL('/');
  });
}

test('detail pages keep links to their parent sections', async ({ page }) => {
  const [training] = trainings;
  const breadcrumbs = page.getByRole('navigation', { name: 'Ścieżka nawigacji' });

  await page.goto(`/zadania/tematy/${training.topicId}/`);
  await breadcrumbs.getByRole('link', { name: 'Zadania', exact: true }).click();
  await expect(page).toHaveURL('/zadania/');
  await page.getByRole('link', { name: 'Ścieżki treningowe', exact: true }).press('Enter');
  await expect(page).toHaveURL(trainingIndexPath);
  await page.getByRole('link', { name: `Rozpocznij trening: ${training.title}` }).click();
  await expect(page).toHaveURL(trainingPath(training));
  await breadcrumbs.getByRole('link', { name: 'Treningi', exact: true }).click();
  await expect(page).toHaveURL(trainingIndexPath);

  await page.goto('/wiedza/');
  await page.getByRole('link', { name: 'Otwórz przewodnik' }).click();
  await expect(page).toHaveURL('/matura-2027/');
  await breadcrumbs.getByRole('link', { name: 'Wiedza', exact: true }).click();
  await expect(page).toHaveURL('/wiedza/');
});
