require('dotenv').config();
const logger = require('./logger');
const config = require('../config/jobConfig');
const fs = require('fs');
const path = require('path');

// ─── Daily Log ───────────────────────────────────────────────
function getDailyCount() {
  const filePath = path.resolve(__dirname, '../applied-log.json');
  const today = new Date().toISOString().split('T')[0];

  if (!fs.existsSync(filePath)) {
    const fresh = { date: today, count: 0, jobs: [] };
    fs.writeFileSync(filePath, JSON.stringify(fresh, null, 2));
    return fresh;
  }

  const data = JSON.parse(fs.readFileSync(filePath));

  if (data.date !== today) {
    const fresh = { date: today, count: 0, jobs: [] };
    fs.writeFileSync(filePath, JSON.stringify(fresh, null, 2));
    return fresh;
  }

  return data;
}

function saveDailyCount(data) {
  const filePath = path.resolve(__dirname, '../applied-log.json');
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

// ─── Check if job posted today or yesterday ──────────────────
function isRecentJob(dateText) {
  if (!dateText) return true; // if no date found, allow it

  const text = dateText.toLowerCase().trim();

  // Allow: today, just now, few hours ago, 1 day ago, yesterday
  if (
    text.includes('just now') ||
    text.includes('today') ||
    text.includes('few hours') ||
    text.includes('hour ago') ||
    text.includes('hours ago') ||
    text.includes('1 day ago') ||
    text.includes('yesterday')
  ) {
    return true;
  }

  // Block: 2 days ago, 3 days ago, etc.
  const daysMatch = text.match(/(\d+)\s*day/);
  if (daysMatch) {
    const days = parseInt(daysMatch[1]);
    return days <= 1;
  }

  return false;
}

// ─── Answer Questions ─────────────────────────────────────────
async function answerQuestions(jobPage) {
  const a = config.answers;

  const fieldMappings = [
    { keywords: ['total experience', 'total year', 'years of experience', 'total exp'], value: a.totalExperience },
    { keywords: ['relevant experience', 'relevant exp'],                                value: a.relevantExperience },
    { keywords: ['azure'],                                                              value: a.azure },
    { keywords: ['sql'],                                                                value: a.sql },
    { keywords: ['databricks', 'data bricks'],                                         value: a.databricks },
    { keywords: ['power bi', 'powerbi'],                                               value: a.powerbi },
    { keywords: ['data analyst', 'data analysis'],                                     value: a.dataAnalyst },
    { keywords: ['current ctc', 'current salary'],                                     value: a.currentCTC },
    { keywords: ['expected ctc', 'expected salary'],                                   value: a.expectedCTC },
    { keywords: ['notice period', 'notice'],                                           value: a.noticePeriod },
    { keywords: ['current location', 'present location'],                              value: a.currentLocation },
    { keywords: ['preferred location', 'preferred city'],                              value: a.preferredLocation },
  ];

  const inputs = await jobPage.$$('input[type="text"], input[type="number"], textarea');
  for (const input of inputs) {
    try {
      let hint = '';
      try { hint = (await input.getAttribute('placeholder') || '').toLowerCase(); } catch (_) {}

      if (!hint) {
        try {
          const id = await input.getAttribute('id');
          if (id) {
            hint = (await jobPage.$eval(`label[for="${id}"]`, el => el.innerText)).toLowerCase();
          }
        } catch (_) {}
      }

      if (!hint) continue;

      for (const mapping of fieldMappings) {
        if (mapping.keywords.some(kw => hint.includes(kw))) {
          await input.fill('');
          await input.fill(mapping.value);
          logger.info(`📝 Answered: "${hint}" → ${mapping.value}`);
          break;
        }
      }
    } catch (_) {}
  }

  // Handle dropdowns
  const selects = await jobPage.$$('select');
  for (const select of selects) {
    try {
      const id   = await select.getAttribute('id')   || '';
      const name = await select.getAttribute('name') || '';
      const hint = (id + ' ' + name).toLowerCase();

      if (hint.includes('experience') || hint.includes('exp')) {
        await select.selectOption({ label: a.totalExperience })
          .catch(() => select.selectOption({ value: a.totalExperience }))
          .catch(() => {});
        logger.info(`📝 Selected experience dropdown → ${a.totalExperience}`);
      }

      if (hint.includes('notice')) {
        await select.selectOption({ label: a.noticePeriod })
          .catch(() => select.selectOption({ value: a.noticePeriod }))
          .catch(() => {});
        logger.info(`📝 Selected notice period dropdown → ${a.noticePeriod}`);
      }
    } catch (_) {}
  }
}

// ─── Take Summary Screenshot ──────────────────────────────────
async function takeSummaryScreenshot(page, appliedCount, log) {
  const screenshotDir = path.resolve(__dirname, '../screenshots');
  if (!fs.existsSync(screenshotDir)) fs.mkdirSync(screenshotDir);

  const date = new Date().toISOString().split('T')[0];
  const screenshotPath = path.join(screenshotDir, `summary-${date}.png`);

  // Build summary HTML page
  const html = `
    <html>
    <body style="font-family:Arial;padding:30px;background:#f4f4f4;">
      <h2 style="color:#2c3e50;">📊 Naukri Job Bot - Daily Summary</h2>
      <p style="color:#555;">📅 Date: ${new Date().toLocaleDateString()}</p>
      <table border="1" cellpadding="10" cellspacing="0" style="border-collapse:collapse;width:100%;background:white;">
        <tr style="background:#2c3e50;color:white;">
          <th>#</th><th>Job Title</th><th>Company</th><th>Status</th><th>Time</th>
        </tr>
        ${log.jobs.map((j, i) => `
          <tr style="background:${j.status === 'applied' ? '#eaffea' : '#fff3f3'}">
            <td>${i + 1}</td>
            <td>${j.title}</td>
            <td>${j.company}</td>
            <td>${j.status === 'applied' ? '✅ Applied' : '⏭️ ' + j.status}</td>
            <td>${new Date(j.appliedAt).toLocaleTimeString()}</td>
          </tr>
        `).join('')}
      </table>
      <br/>
      <h3>✅ Total Applied: ${appliedCount} / ${config.maxApplyPerDay}</h3>
      <h3>🚫 Skipped (Blocked Company): ${log.jobs.filter(j => j.status === 'blocked').length}</h3>
      <h3>🌐 Skipped (Company Portal): ${log.jobs.filter(j => j.status === 'portal').length}</h3>
      <h3>⏭️ Skipped (No Button): ${log.jobs.filter(j => j.status === 'no-button').length}</h3>
      <h3>📉 Skipped (Exp Mismatch): ${log.jobs.filter(j => j.status === 'exp-mismatch').length}</h3>
      <h3>📆 Skipped (Old Posting): ${log.jobs.filter(j => j.status === 'old-post').length}</h3>
    </body>
    </html>
  `;

  // Open summary in browser and screenshot it
  await page.setContent(html);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  logger.info(`📸 Summary screenshot saved: ${screenshotPath}`);
}

// ─── Main Apply Function ──────────────────────────────────────
async function applyJobs(page) {
  const log = getDailyCount();
  let appliedCount = log.count;

  const jobTitles      = config.jobTitles;
  const locations      = config.locations;
  const maxApply       = config.maxApplyPerDay;
  const minExp         = config.minExperience;
  const maxExp         = config.maxExperience;
  const blockedCompanies = config.blockedCompanies.map(c => c.toLowerCase());

  logger.info(`📊 Already applied today: ${appliedCount}/${maxApply}`);

  try {
    for (const jobTitle of jobTitles) {
      for (const location of locations) {

        if (appliedCount >= maxApply) {
          logger.info(`🛑 Max limit reached: ${maxApply} jobs`);
          await takeSummaryScreenshot(page, appliedCount, log);
          return appliedCount;
        }

        const searchURL = `https://www.naukri.com/${jobTitle.toLowerCase().replace(/ /g, '-')}-jobs-in-${location.toLowerCase().replace(/ /g, '-')}?experience=${minExp}`;
        logger.info(`🔍 Searching: ${jobTitle} | ${location} | Exp: ${minExp}-${maxExp} yrs`);

        await page.goto(searchURL, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(3000);

        // Try multiple selectors for job cards
        let jobs = await page.$$('article.jobTuple');
        if (jobs.length === 0) jobs = await page.$$('.job-tuple');
        if (jobs.length === 0) jobs = await page.$$('[class*="jobTuple"]');
        if (jobs.length === 0) jobs = await page.$$('[class*="job-card"]');
        if (jobs.length === 0) jobs = await page.$$('.cust-job-tuple');

        logger.info(`📋 Found ${jobs.length} jobs for ${jobTitle} in ${location}`);

        for (const job of jobs) {
          if (appliedCount >= maxApply) break;

          try {
            // Get job title
            let title = 'Unknown';
            try {
              title = await job.$eval(
                'a.title, .title, [class*="title"]',
                el => el.innerText.trim()
              );
            } catch (_) {}

            // Get company name
            let company = '';
            try {
              company = await job.$eval(
                '.companyName, [class*="company"], .comp-name',
                el => el.innerText.trim()
              );
            } catch (_) {}

            // ❌ Skip blocked companies
            if (blockedCompanies.some(blocked => company.toLowerCase().includes(blocked))) {
              logger.info(`🚫 Skipped blocked company: ${company} | ${title}`);
              log.jobs.push({ title, company, status: 'blocked', appliedAt: new Date().toISOString() });
              saveDailyCount(log);
              continue;
            }

            // ❌ Skip old job postings — only today and yesterday
            let datePosted = '';
            try {
              datePosted = await job.$eval(
                '.job-post-day, [class*="date"], .freshness, span[class*="posted"]',
                el => el.innerText.trim()
              );
            } catch (_) {}

            if (!isRecentJob(datePosted)) {
              logger.info(`📆 Skipped (old posting: ${datePosted}): ${title}`);
              log.jobs.push({ title, company, status: 'old-post', appliedAt: new Date().toISOString() });
              saveDailyCount(log);
              continue;
            }

            // Filter by experience
            let expText = '';
            try {
              expText = await job.$eval(
                '.exp, [class*="experience"], .expwdth',
                el => el.innerText.trim()
              );
            } catch (_) {}

            if (expText) {
              const expNumbers = expText.match(/\d+/g);
              if (expNumbers) {
                const jobMinExp = parseInt(expNumbers[0]);
                const jobMaxExp = parseInt(expNumbers[1]) || jobMinExp;
                if (jobMaxExp < minExp || jobMinExp > maxExp) {
                  logger.info(`⏭️ Skipped (exp mismatch ${expText}): ${title}`);
                  log.jobs.push({ title, company, status: 'exp-mismatch', appliedAt: new Date().toISOString() });
                  saveDailyCount(log);
                  continue;
                }
              }
            }

            // Get job link
            const jobLink = await job.$('a.title, a[class*="title"], a');
            if (!jobLink) continue;

            const href = await jobLink.getAttribute('href');
            if (!href) continue;

            const jobURL = href.startsWith('http')
              ? href
              : `https://www.naukri.com${href}`;

            // Open job in new tab
            const jobPage = await page.context().newPage();
            await jobPage.goto(jobURL, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await jobPage.waitForTimeout(2000);

            // ❌ Skip if redirected to external company portal
            const finalURL = jobPage.url();
            if (!finalURL.includes('naukri.com')) {
              logger.info(`⏭️ Skipped (company portal redirect): ${title} @ ${company}`);
              log.jobs.push({ title, company, status: 'portal', appliedAt: new Date().toISOString() });
              saveDailyCount(log);
              await jobPage.close();
              continue;
            }

            // ❌ Skip if apply button links to external site
            const externalApplyBtn = await jobPage.$(
              'a:has-text("Apply on company site"), a:has-text("Apply on employer site"), a[class*="external"], button:has-text("Apply on company")'
            );
            if (externalApplyBtn) {
              logger.info(`⏭️ Skipped (external apply): ${title} @ ${company}`);
              log.jobs.push({ title, company, status: 'portal', appliedAt: new Date().toISOString() });
              saveDailyCount(log);
              await jobPage.close();
              continue;
            }

            // Answer questions before applying
            await answerQuestions(jobPage);

            // Click Apply button
            const applyBtn = await jobPage.$(
              'button:has-text("Apply"), .apply-button, [class*="apply-btn"]'
            );

            if (applyBtn) {
              await applyBtn.click();
              await jobPage.waitForTimeout(2000);

              // Answer questions in popup
              await answerQuestions(jobPage);

              // Submit popup if exists
              const submitBtn = await jobPage.$(
                'button:has-text("Submit"), button:has-text("Apply Now"), button:has-text("Confirm")'
              );
              if (submitBtn) {
                await submitBtn.click();
                await jobPage.waitForTimeout(2000);
              }

              appliedCount++;
              log.count = appliedCount;
              log.jobs.push({
                title,
                company,
                url: jobURL,
                status: 'applied',
                appliedAt: new Date().toISOString(),
              });
              saveDailyCount(log);
              logger.info(`✅ Applied ${appliedCount}/${maxApply}: ${title} @ ${company}`);

            } else {
              logger.info(`⏭️ Skipped: ${title} @ ${company} - No apply button`);
              log.jobs.push({ title, company, status: 'no-button', appliedAt: new Date().toISOString() });
              saveDailyCount(log);
            }

            await jobPage.close();
            await page.waitForTimeout(1000);

          } catch (err) {
            logger.error(`❌ Error on job: ${err.message}`);
          }
        }
      }
    }

    // ─── Take Summary Screenshot ──────────────────────────────
    await takeSummaryScreenshot(page, appliedCount, log);

    // ─── Daily Summary ────────────────────────────────────────
    logger.info(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    logger.info(`📊 DAILY SUMMARY - ${new Date().toLocaleDateString()}`);
    logger.info(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    logger.info(`✅ Total Applied        : ${appliedCount}`);
    logger.info(`🎯 Remaining Limit      : ${maxApply - appliedCount}`);
    logger.info(`🚫 Skipped (Company)    : ${log.jobs.filter(j => j.status === 'blocked').length}`);
    logger.info(`🌐 Skipped (Portal)     : ${log.jobs.filter(j => j.status === 'portal').length}`);
    logger.info(`⏭️  Skipped (No Button)  : ${log.jobs.filter(j => j.status === 'no-button').length}`);
    logger.info(`📉 Skipped (Exp)        : ${log.jobs.filter(j => j.status === 'exp-mismatch').length}`);
    logger.info(`📆 Skipped (Old Post)   : ${log.jobs.filter(j => j.status === 'old-post').length}`);
    logger.info(`📸 Screenshot           : screenshots/summary-${new Date().toISOString().split('T')[0]}.png`);
    logger.info(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

    return appliedCount;

  } catch (error) {
    logger.error(`❌ Job search failed: ${error.message}`);
  }
}

module.exports = { applyJobs };