// Headless browser UI test using Playwright
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://127.0.0.1:4000';
const SCREENSHOTS = path.join(__dirname, 'screenshots');

if (!fs.existsSync(SCREENSHOTS)) fs.mkdirSync(SCREENSHOTS);

let pass = 0;
let fail = 0;

async function test(name, fn) {
  process.stdout.write(`▶ ${name}... `);
  try {
    await fn();
    console.log('✓ PASS');
    pass++;
  } catch (err) {
    console.log('✗ FAIL');
    console.log('  ' + (err.message || err));
    fail++;
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.error('[browser error]', msg.text());
    }
  });
  page.on('pageerror', (err) => console.error('[page error]', err.message));

  try {
    await test('Home page loads', async () => {
      await page.goto(BASE);
      await page.waitForSelector('text=统一管理你的视频下载', { timeout: 10000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '01-home-light.png'), fullPage: true });
    });

    await test('URL input and detection', async () => {
      await page.fill('input[placeholder*="粘贴视频链接"]', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await page.click('button:has-text("解析视频")');
      // Wait for modal to appear
      await page.waitForSelector('text=视频预览', { timeout: 15000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '02-video-preview.png'), fullPage: true });
    });

    await test('Quality and format selection', async () => {
      // The modal should be open
      const qualitySelect = page.locator('select').first();
      await qualitySelect.waitFor({ timeout: 5000 });
      // The first option in the select is "1080p"
      const options = await qualitySelect.locator('option').allTextContents();
      if (options.length < 2) throw new Error('Too few quality options');
    });

    await test('Add to queue', async () => {
      await page.click('button:has-text("加入下载队列")');
      // Should navigate to /downloads
      await page.waitForURL(/\/downloads/, { timeout: 10000 });
      await page.waitForSelector('text=下载任务', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '03-downloads.png'), fullPage: true });
    });

    await test('Download task visible', async () => {
      // Wait for task card to appear
      await page.waitForSelector('h3', { timeout: 5000 });
      const titles = await page.locator('h3').allTextContents();
      if (titles.length === 0) throw new Error('No task visible');
      console.log(' (titles:', titles.slice(0, 3).join(', '), ')');
    });

    await test('Wait for progress and verify', async () => {
      // Wait for either downloading or completed
      await page.waitForFunction(() => {
        const badges = document.querySelectorAll('span');
        for (const b of badges) {
          if (b.textContent.includes('下载中') || b.textContent.includes('已完成')) return true;
        }
        return false;
      }, { timeout: 30000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '04-progress.png'), fullPage: true });
    });

    await test('Dashboard page', async () => {
      await page.click('a:has-text("Dashboard")');
      await page.waitForURL(/\/dashboard/);
      await page.waitForSelector('text=成功率', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '05-dashboard.png'), fullPage: true });
    });

    await test('History page', async () => {
      await page.click('a:has-text("下载历史")');
      await page.waitForURL(/\/history/);
      await page.waitForSelector('text=搜索', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '06-history.png'), fullPage: true });
    });

    await test('Settings page', async () => {
      await page.click('a:has-text("设置")');
      await page.waitForURL(/\/settings/);
      await page.waitForSelector('text=下载设置', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '07-settings.png'), fullPage: true });
    });

    await test('Dark mode toggle', async () => {
      // The sidebar has the theme toggle button with "模式" text
      const themeBtn = page.locator('aside button').last();
      // Cycle through all themes; at least one should be dark
      let foundDark = false;
      for (let i = 0; i < 3; i++) {
        const beforeClass = await page.evaluate(() => document.documentElement.className);
        await themeBtn.click();
        await page.waitForTimeout(400);
        const afterClass = await page.evaluate(() => document.documentElement.className);
        if (afterClass.includes('dark')) {
          foundDark = true;
          break;
        }
        if (beforeClass === afterClass) {
          // No change, try again
        }
      }
      if (!foundDark) throw new Error('Could not reach dark mode');
      await page.screenshot({ path: path.join(SCREENSHOTS, '08-settings-dark.png'), fullPage: true });
    });

    await test('Mobile responsive', async () => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(BASE);
      await page.waitForSelector('text=统一管理你的视频下载', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '09-mobile-home.png'), fullPage: true });
    });

    await test('Mobile downloads page', async () => {
      await page.goto(BASE + '/downloads');
      await page.waitForSelector('text=下载任务', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '10-mobile-downloads.png'), fullPage: true });
    });

    await test('Mobile dashboard', async () => {
      await page.goto(BASE + '/dashboard');
      await page.waitForSelector('text=成功率', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '11-mobile-dashboard.png'), fullPage: true });
    });

    await test('Mobile settings', async () => {
      await page.goto(BASE + '/settings');
      await page.waitForSelector('text=下载设置', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '12-mobile-settings.png'), fullPage: true });
    });

    await test('Desktop: history page in dark mode', async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(BASE + '/history');
      await page.waitForSelector('text=搜索', { timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOTS, '13-history-dark.png'), fullPage: true });
    });

    await test('Light mode back', async () => {
      await page.goto(BASE);
      await page.click('aside button');
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SCREENSHOTS, '14-home-after-theme.png'), fullPage: true });
    });

    console.log('\n================================');
    console.log(`Passed: ${pass}`);
    console.log(`Failed: ${fail}`);
    console.log('Screenshots saved to: ' + SCREENSHOTS);
    console.log('================================\n');
  } finally {
    await browser.close();
  }

  process.exit(fail > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});