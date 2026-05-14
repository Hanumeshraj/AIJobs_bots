const cron = require('node-cron');
const { loginNaukri } = require('./login');
const { applyJobs } = require('./applyjobs');
const logger = require('./logger');

// Run every day at 9:00 AM
cron.schedule('0 9 * * *', async () => {
  logger.info('🤖 Bot Started...');

  try {
    // Login to Naukri
    const { browser, page } = await loginNaukri();

    // Apply jobs
    await applyJobs(page);

    // Close browser
    await browser.close();
    logger.info('✅ Bot Finished for Today!');

  } catch (error) {
    logger.error(`❌ Bot Error: ${error.message}`);
  }
});

logger.info('⏰ Scheduler running... Bot will apply jobs at 9 AM daily');