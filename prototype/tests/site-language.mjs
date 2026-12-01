import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.goto('http://127.0.0.1:4321/site/about/');
 for(const [language,heading,nav] of [['en','About this little archive','Photos'],['ja','この小さなアーカイブについて','写真'],['zh-CN','关于这个小小的档案','照片']]) {
  await page.locator('[data-language]').selectOption(language);
  assert.equal(await page.locator('#about-content h1').textContent(),heading);
  assert.equal(await page.locator('nav a').first().textContent(),nav);
  assert.equal(await page.locator('html').getAttribute('lang'),language);
 }
 await page.locator('[data-language]').selectOption('en');
 await page.reload();
 assert.equal(await page.locator('[data-language]').inputValue(),'en');
 await page.locator('nav a[href="/site/letters/"]').click();
 await page.waitForFunction(()=>window.__site?.inspect().ready==='true');
 assert.equal(await page.locator('[data-menu-open]').textContent(),'Contents');
 assert.equal(await page.evaluate(()=>window.__site.inspect().reader.language),'en');
 console.log('Language selection, translation, persistence and reading language passed.');
} finally { await browser.close(); }
