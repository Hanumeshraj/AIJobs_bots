require('dotenv').config();
const cron = require('node-cron');
const logger = require('./logger');
const { loginNaukri } = require('./login');
const { applyJobs } = require('./applyjobs');

async function runBot() {
  let browser;
  try {
    logger.info('🤖 Starting Naukri Job Bot...');
    const result = await loginNaukri();
    browser = result.browser;
    const page = result.page;
    await applyJobs(page);
  } catch (error) {
    logger.error(`❌ Bot failed: ${error.message}`);
  } finally {
    if (browser) {
      await browser.close();
      logger.info('🛑 Browser closed.');
    }
  }
}

// ─── Run once immediately on start ───────────────────────────
logger.info('⏰ Bot started — running now and scheduling 10 AM daily...');
runBot();

// ─── Schedule every day at 10:00 AM ──────────────────────────
cron.schedule('0 10 * * *', () => {
  logger.info('⏰ Scheduled run triggered at 10:00 AM');
  runBot();
});

logger.info('✅ Scheduler active — bot will auto-run every day at 10:00 AM');
logger.info('💡 Keep this terminal open to maintain the schedule');