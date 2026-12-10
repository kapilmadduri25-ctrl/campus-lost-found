const fs = require('fs');

/**
 * Finds a Chromium-family browser to drive.
 *
 * The path differs on every machine: a Linux container, a GitHub runner, Windows, macOS.
 * Rather than hardcoding one, honour the environment and then look in the usual places,
 * and say clearly what to set when nothing is found.
 */
const CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.PUPPETEER_EXECUTABLE_PATH,
  '/usr/local/bin/chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

function findBrowser() {
  for (const candidate of CANDIDATES) {
    if (!candidate) continue;
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* an unreadable path is simply not a candidate */
    }
  }
  return null;
}

function browserPathOrExit() {
  const found = findBrowser();
  if (found) return found;
  console.error('[browser] no Chromium-based browser found.');
  console.error('[browser] set CHROME_PATH to the browser executable, for example:');
  console.error('  CHROME_PATH=/usr/bin/google-chrome npm run test:e2e');
  process.exit(1);
}

module.exports = { findBrowser, browserPathOrExit, CANDIDATES };
