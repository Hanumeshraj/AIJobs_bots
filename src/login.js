const { chromium } = require('playwright');
require('dotenv').config();
const logger = require('./logger');

async function loginNaukri() {
  const browser = await chromium.launch({
    headless: false,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized',
    ],
  });

  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
  });

  const page = await context.newPage();

  try {
    if (!process.env.NAUKRI_EMAIL || !process.env.NAUKRI_PASSWORD) {
      throw new Error('NAUKRI_EMAIL or NAUKRI_PASSWORD missing in .env');
    }

    logger.info('Opening Naukri.com...');
    await page.goto('https://www.naukri.com/nlogin/login', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    // Check if already logged in
    const currentURL = page.url();
    if (currentURL.includes('mnjuser/homepage')) {
      logger.info('✅ Already logged in, skipping login step...');
      return { browser, page };
    }

    // Wait for login form to appear
    logger.info('Entering credentials...');
    await page.waitForSelector('input[placeholder="Enter Email ID / Username"]', { timeout: 15000 });
    await page.fill('input[placeholder="Enter Email ID / Username"]', process.env.NAUKRI_EMAIL);
    await page.waitForTimeout(1000);

    await page.waitForSelector('input[placeholder="Enter Password"]', { timeout: 15000 });
    await page.fill('input[placeholder="Enter Password"]', process.env.NAUKRI_PASSWORD);
    await page.waitForTimeout(1000);

    // Click Login button
    logger.info('Clicking login button...');
    await page.locator('button', { hasText: 'Login' }).first().click();
    logger.info('Waiting for login response...');

    // Wait for homepage after login
    await Promise.race([
      page.waitForURL('**/mnjuser/homepage**', { timeout: 60000 }),
      page.waitForSelector('.error-msg', { timeout: 60000 }),
    ]);

    // Check if login failed
    const errorMsg = await page.$('.error-msg');
    if (errorMsg) {
      const msg = await errorMsg.textContent();
      throw new Error(`Naukri login error: ${msg}`);
    }

    await page.waitForTimeout(3000);
    logger.info('✅ Logged in successfully!');
    return { browser, page };

  } catch (error) {
    logger.error(`❌ Login failed: ${error.message}`);
    await browser.close();
    throw error;
  }
}

module.exports = { loginNaukri };