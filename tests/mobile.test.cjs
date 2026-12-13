'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const test = require('node:test');
const { buildMobileSource, MOBILE_VERSION, outputPath } = require('../scripts/build-mobile.cjs');
const { inspect } = require('./chromium.cjs');

const source = fs.readFileSync(outputPath, 'utf8');
test('mobile is a current, standalone build with isolated identity and phone defaults', () => {
  assert.equal(source, buildMobileSource(), 'rebuild the mobile userscript after core or mobile changes');
  assert.match(source, /@name\s+SimpCity Thread Gallery Mobile/);
  assert.match(source, new RegExp(`@version\\s+${MOBILE_VERSION.replaceAll('.', '\\.')}`));
  assert.match(source, /const APP_ID = 'sc-thread-gallery-mobile'/);
  assert.doesNotMatch(source, /sc-thread-gallery-timeline-|scg-tl-|local\.simpcity\.gallery\.timeline/);
  assert.match(source, /perPage: 40,/);
  assert.match(source, /layoutMode: 'grid',/);
  assert.match(source, /downloadConcurrency: 1,/);
  assert.match(source, /zipPartSizeMb: 100,/);
  assert.doesNotMatch(source, /@require\s/);
  assert.doesNotThrow(() => new vm.Script(source));
});

function gestureHarness() {
  const state = { viewerZoom: 1, viewerPanX: 0, viewerPanY: 0 };
  let now = 0;
  const navigation = [];
  const classes = new Set();
  const image = {
    naturalWidth: 4000, isConnected: true, setPointerCapture() {},
    classList: { add: value => classes.add(value), remove: value => classes.delete(value), toggle: (value, on) => on ? classes.add(value) : classes.delete(value) },
  };
  const stage = { addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }) };
  const start = source.indexOf('  function viewerOriginalZoom(');
  const end = source.indexOf('  function toggleViewerInfo(', start);
  const sandbox = {
    state, APP_ID: 'test', document: { querySelector: () => image },
    getComputedStyle: () => ({ width: '400px' }),
    performance: { now: () => now },
    updateViewerTransform() {}, requestAnimationFrame: fn => fn(),
    navigateLightbox: delta => navigation.push(delta),
  };
  vm.runInNewContext(source.slice(start, end) + '\n' + fs.readFileSync(path.join(__dirname, '../mobile/viewer.js'), 'utf8') + '\nbindViewerImageInteractions(image, stage);', { ...sandbox, image, stage });
  const pointer = (type, id, x, y, at, overrides = {}) => {
    now = at;
    stage[`onpointer${type}`]({ pointerId: id, button: 0, clientX: x, clientY: y, pointerType: 'touch', target: image, ...overrides });
  };
  const tap = (at, x = 100, y = 100) => { pointer('down', 1, x, y, at); pointer('up', 1, x, y, at + 30); };
  return { state, image, stage, pointer, tap, navigation, time: value => { now = value; } };
}

test('mobile double tap reaches original size once, pans and fits again', () => {
  const h = gestureHarness();
  h.tap(0); h.tap(150);
  assert.equal(h.state.viewerZoom, 10);
  h.image.ondblclick({ preventDefault() {}, sourceCapabilities: { firesTouchEvents: true } });
  assert.equal(h.state.viewerZoom, 10, 'synthetic browser dblclick must not undo a double tap');
  h.pointer('down', 1, 100, 100, 800);
  h.pointer('move', 1, 150, 160, 820);
  h.pointer('up', 1, 150, 160, 850);
  assert.equal(h.state.viewerPanX, 50);
  assert.equal(h.state.viewerPanY, 60);
  h.tap(1100); h.tap(1250);
  assert.deepEqual(h.state, { viewerZoom: 1, viewerPanX: 0, viewerPanY: 0 });
  h.time(2000);
  h.image.ondblclick({ preventDefault() {} });
  assert.equal(h.state.viewerZoom, 10, 'mouse double-click remains supported');
});

test('mobile pinch anchors the image, clamps at fit and never turns into a swipe', () => {
  const h = gestureHarness();
  h.pointer('down', 1, 100, 200, 0);
  h.pointer('down', 2, 200, 200, 20);
  h.pointer('move', 2, 300, 200, 50);
  assert.equal(h.state.viewerZoom, 2);
  assert.equal(h.state.viewerPanX, 100);
  assert.equal(h.state.viewerPanY, 100);
  h.pointer('move', 2, 120, 200, 70);
  assert.deepEqual(h.state, { viewerZoom: 1, viewerPanX: 0, viewerPanY: 0 });
  h.pointer('up', 2, 120, 200, 90);
  h.pointer('move', 1, 300, 200, 110);
  h.pointer('up', 1, 300, 200, 150);
  assert.deepEqual(h.navigation, []);
  h.tap(300);
  assert.equal(h.state.viewerZoom, 1, 'a tap after a pinch is not a double tap');
});

test('mobile swipes navigate only at fit and canceled gestures do nothing', () => {
  const h = gestureHarness();
  h.pointer('down', 1, 250, 200, 0);
  h.pointer('move', 1, 100, 210, 50);
  h.pointer('up', 1, 100, 210, 80);
  assert.deepEqual(h.navigation, [1]);
  h.pointer('down', 1, 100, 200, 200);
  h.pointer('cancel', 1, 300, 200, 230);
  assert.deepEqual(h.navigation, [1]);
  h.tap(500); h.tap(650);
  h.pointer('down', 1, 250, 200, 800);
  h.pointer('move', 1, 100, 210, 850);
  h.pointer('up', 1, 100, 210, 880);
  assert.deepEqual(h.navigation, [1], 'zoomed gestures pan instead of switching images');
});

const browser = [
  process.env.MOBILE_TEST_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
].find(candidate => candidate && fs.existsSync(candidate));

test('mobile browser layouts and controls', { skip: !browser && 'Set MOBILE_TEST_BROWSER to a Chromium executable' }, async t => {
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/mobile.html'), 'utf8');
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/mobile.user.js') {
      response.writeHead(200, { 'Content-Type': 'application/javascript' }); response.end(source);
    } else if (url.pathname === '/image.png') {
      response.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      const color = ['#3f6e82', '#8a605b', '#67658b', '#4b786a'][Number(url.searchParams.get('id')) % 4];
      response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000"><rect width="4000" height="3000" fill="${color}"/><circle cx="2800" cy="900" r="420" fill="#ffffff33"/><path d="M0 3000L1800 900L4000 3000" fill="#0003"/></svg>`);
    } else if (url.pathname.startsWith('/threads/')) {
      response.writeHead(200, { 'Content-Type': 'text/html' }); response.end(fixture);
    } else { response.writeHead(404); response.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    for (const [width, height] of [[320, 740], [360, 780], [384, 832], [412, 915], [832, 384]]) {
      await t.test(`${width} × ${height}`, async () => {
        const url = `http://127.0.0.1:${server.address().port}/threads/mobile.1?test=1`;
        const screenshot = width === 384 ? path.join(__dirname, '../docs/mobile-preview.png') : undefined;
        if (screenshot) fs.mkdirSync(path.dirname(screenshot), { recursive: true });
        const report = await inspect(browser, url, width, height, 'window.mobileTestReport || null', screenshot);
        assert.equal(report.ok, true, JSON.stringify(report));
        t.diagnostic(`${report.checks} browser assertions passed`);
      });
    }
    await t.test('real touch input, menus, gestures and rotation', async () => {
      let assertions = 0;
      const check = (condition, message) => { assertions++; assert.ok(condition, message); };
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      await inspect(browser, `http://127.0.0.1:${server.address().port}/threads/mobile.1`, 384, 832,
        '({ok:true,errors:fixtureErrors})', path.join(__dirname, '../docs/mobile-viewer.png'), {
          mobile: true, touch: true,
          beforeInspect: async ({ command }) => {
            const evaluate = async expression => {
              const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
              if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
              return result.result.value;
            };
            const wait = async expression => {
              for (let count = 0; count < 100; count++) {
                if (await evaluate(expression)) return;
                await pause(35);
              }
              throw Error(`Touch fixture did not settle: ${expression}`);
            };
            const touch = (type, touchPoints) => command('Input.dispatchTouchEvent', { type, touchPoints });
            const tapPoint = async (x, y) => {
              await touch('touchStart', [{ x, y, id: 1 }]);
              await pause(35);
              await touch('touchEnd', []);
              await pause(45);
            };
            const tap = async selector => {
              const rect = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
              await tapPoint(rect.x, rect.y);
            };
            const imageRect = () => evaluate(`(()=>{const r=document.querySelector('.scg-viewer-image').getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})()`);
            await wait("!!document.getElementById('scg-mobile-launch')");
            await tap('#scg-mobile-launch');
            await wait("!!document.querySelector('.scg-card')");
            await tap('[data-action="overflow"]');
            const menu = await evaluate("(()=>{const r=document.querySelector('#scg-mobile-overflow-menu').getBoundingClientRect();return {top:r.top,bottom:r.bottom};})()");
            check(menu.top >= 0 && menu.bottom <= 832, 'More menu stays inside the phone viewport');
            await tap('[data-action="theme"]');
            check(await evaluate("document.getElementById('sc-thread-gallery-mobile').dataset.theme === 'light'"), 'More menu items respond to actual taps');
            await tap('[data-action="theme"]');
            await tap('[data-action="overflow"]');
            await tap('[data-action="select-menu"]');
            await tap('[data-action="select-visible"]');
            check(await evaluate("document.getElementById('sc-thread-gallery-mobile').classList.contains('has-selection')"), 'selection menu responds to actual taps');
            await tap('[data-action="select-menu"]');
            // If the selection action already closed its menu, the previous tap
            // reopened it. Dismiss explicitly before continuing.
            await evaluate("document.querySelectorAll('.scg-menu.open').forEach(n=>n.classList.remove('open'))");
            await tap('.scg-selection-region [data-action="clear-selection"]');
            await tap('[data-filter="image"]');
            await tap('.scg-card .scg-preview');
            await wait("document.querySelector('.scg-viewer-image')?.naturalWidth > 0");
            const center = await evaluate("(()=>{const r=document.querySelector('[data-viewer-stage]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()");
            const fit = await imageRect();
            await tap('[data-viewer-zoom-in]');
            check(await evaluate("document.querySelector('[data-viewer-zoom-value]').textContent === '125%'"), 'native tap activates a fresh viewer toolbar');
            await tap('[data-viewer-fit]'); await pause(180);
            await tapPoint(center.x, center.y); await tapPoint(center.x, center.y);
            check(Math.abs((await imageRect()).width - 4000) < .1, 'native touch double tap reaches original size without being undone');
            await pause(350);
            await tapPoint(center.x, center.y); await tapPoint(center.x, center.y);
            await pause(180);
            check(Math.abs((await imageRect()).width - fit.width) < .1, 'second native double tap fits the image');
            await touch('touchStart', [{ x: center.x - 40, y: center.y, id: 1 }, { x: center.x + 40, y: center.y, id: 2 }]);
            await touch('touchMove', [{ x: center.x - 100, y: center.y, id: 1 }, { x: center.x + 100, y: center.y, id: 2 }]);
            await touch('touchEnd', []); await pause(80);
            const pinched = await imageRect();
            check(pinched.width > fit.width * 2, 'native pinch zoom enlarges the image');
            await touch('touchStart', [{ x: center.x, y: center.y, id: 1 }]);
            await touch('touchMove', [{ x: center.x + 45, y: center.y + 35, id: 1 }]);
            await touch('touchEnd', []); await pause(60);
            const panned = await imageRect();
            check(Math.abs(panned.left - pinched.left - 45) < 2 && Math.abs(panned.top - pinched.top - 35) < 2, 'native drag pans the image');
            // Chromium's CDP pinch sequence suppresses subsequent synthesized
            // click events, also on a minimal page without this userscript.
            // Toolbar clicks are tested above; the viewer's pointer-based
            // double-tap gesture resets this injected pinch independently.
            await tapPoint(center.x, center.y); await tapPoint(center.x, center.y);
            await pause(180);
            check(Math.abs((await imageRect()).width - fit.width) < .1, 'double-tap resets pinch zoom and panning');
            const previous = await evaluate("document.querySelector('.scg-viewer-image').src");
            await touch('touchStart', [{ x: 280, y: center.y, id: 1 }]);
            await touch('touchMove', [{ x: 110, y: center.y, id: 1 }]);
            await touch('touchEnd', []);
            await pause(100);
            check(await evaluate(`document.querySelector('.scg-viewer-image')?.src !== ${JSON.stringify(previous)}`), 'native swipe advances to the next image');
            await command('Emulation.setDeviceMetricsOverride', { width: 832, height: 384, deviceScaleFactor: 1, mobile: true });
            await pause(150);
            const rotated = await evaluate("({height:document.getElementById('sc-thread-gallery-mobile').getBoundingClientRect().height,width:innerWidth})");
            check(Math.abs(rotated.height - 384) < 2 && rotated.width === 832, 'rotating an open viewer updates its viewport');
            await command('Emulation.setDeviceMetricsOverride', { width: 384, height: 832, deviceScaleFactor: 1, mobile: true });
            await pause(100);
            check((await evaluate('fixtureErrors')).length === 0, 'touch input produces no runtime errors');
          },
        });
      t.diagnostic(`${assertions} real-input assertions passed`);
    });
  } finally { await new Promise(resolve => server.close(resolve)); }
});
