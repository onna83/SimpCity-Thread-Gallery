'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { inspect } = require('./chromium.cjs');

// Use a real browser for inline styles, background thumbnails, native node
// identity, DOM mutations, and responsive layout. No npm dependencies required.
const browser = [
  process.env.FORUM_TEST_BROWSER,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(candidate => candidate && fs.existsSync(candidate));

for (const [width, height] of [[1440, 1100], [390, 844]]) {
  test(`forum controls and layout in Chromium at ${width}px`, { skip: !browser && 'Set FORUM_TEST_BROWSER to a Chromium executable' }, async t => {
    const url = pathToFileURL(path.join(__dirname, 'fixtures', 'forum.html'));
    url.search = 'test=1';
    const report = await inspect(browser,url.href,width,height,"document.getElementById('forum-test-results')?.textContent");
    assert.ok(report, 'Browser did not finish the fixture checks');
    const parsed = JSON.parse(report);
    assert.equal(parsed.ok, true, JSON.stringify(parsed));
    t.diagnostic(`${parsed.results.length} browser assertions passed`);
  });
}
