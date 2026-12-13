'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// CDP's local pipe gives exact viewport dimensions, including on Windows with
// display scaling. Headless --window-size alone can clamp a phone to 500px.
async function inspect(browser, url, width, height, expression, screenshot, options = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-forum-test-'));
  const child = spawn(browser, [
    '--headless', '--no-sandbox', '--disable-gpu', '--in-process-gpu',
    '--disable-software-rasterizer', '--no-first-run', '--disable-extensions',
    '--disable-background-networking', '--no-default-browser-check',
    '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide:true, stdio:['ignore','ignore','pipe','pipe','pipe'] });
  let sequence = 0;
  let buffer = '';
  const pending = new Map();
  const failure = error => { for (const task of pending.values()) task.reject(error); pending.clear(); };
  child.on('error', failure);
  child.on('exit', code => failure(Error(`Chromium exited (${code})`)));
  child.stdio[4].on('data', chunk => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const raw = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      if (!raw) continue;
      const message = JSON.parse(raw);
      const task = pending.get(message.id);
      if (!task) continue;
      pending.delete(message.id);
      if (message.error) task.reject(Error(message.error.message));
      else task.resolve(message.result);
    }
  });
  const command = (method, params = {}, sessionId) => new Promise((resolve,reject) => {
    const id = ++sequence;
    pending.set(id, {resolve,reject});
    child.stdio[3].write(`${JSON.stringify({id,method,params,sessionId})}\0`);
  });
  const timeout = setTimeout(() => { failure(Error('Chromium inspection timed out')); child.kill(); }, 20000);
  try {
    const { targetId } = await command('Target.createTarget', {url:'about:blank'});
    const { sessionId } = await command('Target.attachToTarget', {targetId,flatten:true});
    await command('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:options.mobile ?? width < 700}, sessionId);
    if (options.touch) await command('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:2}, sessionId);
    await command('Page.enable', {}, sessionId);
    await command('Page.navigate', {url}, sessionId);
    if (options.beforeInspect) await options.beforeInspect({ command: (method, params = {}) => command(method, params, sessionId) });
    let value;
    const deadline = Date.now() + 15000;
    do {
      await new Promise(resolve => setTimeout(resolve, 100));
      const result = await command('Runtime.evaluate', {expression,returnByValue:true}, sessionId);
      if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
      value = result.result.value;
    } while (!value && Date.now() < deadline);
    if (!value) throw Error('Page did not return an inspection result');
    if (screenshot) {
      const { data } = await command('Page.captureScreenshot', {format:'png',captureBeyondViewport:false}, sessionId);
      fs.writeFileSync(screenshot, Buffer.from(data,'base64'));
    }
    return value;
  } finally {
    clearTimeout(timeout);
    const exited = new Promise(resolve => child.once('exit', resolve));
    command('Browser.close').catch(() => {});
    const killTimer = setTimeout(() => child.kill(), 1500);
    await exited;
    clearTimeout(killTimer);
    const relativeProfile = path.relative(path.resolve(os.tmpdir()), path.resolve(profile));
    if (relativeProfile && !relativeProfile.startsWith('..') && !path.isAbsolute(relativeProfile) && path.basename(profile).startsWith('sc-forum-test-')) {
      try { fs.rmSync(profile, {recursive:true,force:true,maxRetries:3,retryDelay:100}); } catch {}
    }
  }
}

module.exports = { inspect };
