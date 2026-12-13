// ==UserScript==
// @name         SimpCity Forum Redesign
// @namespace    local.simpcity.forum.redesign
// @version      1.1.1
// @description  Bigger thumbnail-first thread cards, readable lists, and local browsing controls for SimpCity forums.
// @license      MIT
// @match        https://simpcity.cr/forums/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const ID = 'sc-forum-redesign';
  const KEY = 'sc-forum-redesign-settings-v1';
  if (document.getElementById(ID)) return;
  // Limit the enhancement to actual thread listings, not the forum index,
  // subforum lists, search forms, or permission/error pages.
  const firstRow = document.querySelector('.structItem--thread');
  if (!firstRow) return;
  const listing = firstRow.closest('.structItemContainer');
  if (!listing) return;

  function readSettings() {
    try {
      const raw = typeof GM_getValue === 'function' ? GM_getValue(KEY, null) : localStorage.getItem(KEY);
      const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }

  const saved = readSettings();
  const ACCENTS = Object.freeze(['blue', 'indigo', 'amber', 'green', 'rose', 'neutral']);
  const settings = {
    enabled: saved.enabled !== false,
    layout: saved.layout === 'list' ? 'list' : 'cards',
    theme: saved.theme === 'light' ? 'light' : 'dark',
    size: [160, 220, 280].includes(Number(saved.size)) ? Number(saved.size) : 220,
    blur: saved.blur === true,
    accent: ACCENTS.includes(saved.accent) ? saved.accent : 'blue',
  };
  // Search, unread status and sorting apply to this page only. Do not persist
  // them: arriving on another page must not silently conceal its threads.
  const view = { query: '', unread: false, sort: 'forum' };
  const rows = new Map();
  const groups = new Map();
  let nextOrder = 0;
  let refreshTimer = 0;

  function persist() {
    try {
      const encoded = JSON.stringify(settings);
      if (typeof GM_setValue === 'function') GM_setValue(KEY, encoded);
      else localStorage.setItem(KEY, encoded);
    } catch { /* Preferences are optional when storage is restricted. */ }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // The same stroke language as the Timeline gallery. Keep the forum script
  // self-contained so neither installation depends on the other being enabled.
  const ICONS = Object.freeze({
    gallery: '<rect x="3.25" y="6.75" width="14" height="12.5" rx="2.5"/><path d="M7.25 6.75V5.5a2.25 2.25 0 0 1 2.25-2.25h8A2.25 2.25 0 0 1 19.75 5.5v8.25a2.25 2.25 0 0 1-1.5 2.12"/><circle cx="7.9" cy="11" r="1.15"/><path d="m3.6 17.9 3.9-3.6a1.4 1.4 0 0 1 1.9 0l2 1.9 2.2-2a1.4 1.4 0 0 1 1.9 0l1.75 1.6"/>',
    grid: '<rect x="3.25" y="3.25" width="7" height="7" rx="1.6"/><rect x="13.75" y="3.25" width="7" height="7" rx="1.6"/><rect x="3.25" y="13.75" width="7" height="7" rx="1.6"/><rect x="13.75" y="13.75" width="7" height="7" rx="1.6"/>',
    list: '<rect x="3.25" y="4.25" width="5.5" height="5.5" rx="1.4"/><rect x="3.25" y="14.25" width="5.5" height="5.5" rx="1.4"/><path d="M12.5 5.5h8M12.5 8.5h5M12.5 15.5h8M12.5 18.5h5"/>',
    search: '<circle cx="10.75" cy="10.75" r="6.75"/><path d="m15.75 15.75 4.5 4.5"/>',
    image: '<rect x="3" y="4.25" width="18" height="15.5" rx="2.5"/><circle cx="8.4" cy="9.4" r="1.5"/><path d="m3.4 17.6 4.4-4.1a1.5 1.5 0 0 1 2.05 0l2.15 2 2.4-2.2a1.5 1.5 0 0 1 2.05 0l4.15 3.8"/>',
    palette: '<path d="M12 3.25a8.75 8.75 0 0 0 0 17.5h1.15a1.9 1.9 0 0 0 1.35-3.25l-.3-.3a1.35 1.35 0 0 1 .95-2.3h1.6a4.5 4.5 0 0 0 4.5-4.5c0-3.95-4.15-7.15-9.25-7.15Z"/><circle cx="7.9" cy="10.4" r="1.05"/><circle cx="10.4" cy="7.1" r="1.05"/><circle cx="14" cy="7.1" r="1.05"/><circle cx="16.6" cy="10.4" r="1.05"/>',
    filter: '<path d="M4 5.25h16l-6.15 7v5.35l-3.7 1.65V12.25Z"/>',
    reset: '<path d="M20.25 12a8.25 8.25 0 1 1-2.42-5.83"/><path d="M20.25 4.5V10h-5.5"/>',
    close: '<path d="m6.75 6.75 10.5 10.5M17.25 6.75 6.75 17.25"/>',
  });
  const icon = name => `<i class="scfg-icon-well" aria-hidden="true"><svg class="scfg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false">${ICONS[name] || ICONS.gallery}</svg></i>`;
  function buttonLabel(button, name, label) {
    button.innerHTML = `${icon(name)}<span></span>`;
    button.querySelector('span').textContent = label;
    button.setAttribute('aria-label', label);
  }

  function countValue(raw) {
    const cleaned = String(raw || '').replace(/,/g, '').trim();
    const match = cleaned.match(/([\d.]+)\s*([kmb])?/i);
    return match ? Number(match[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[String(match[2]).toLowerCase()] || 1) : 0;
  }

  function threadInfo(row, order) {
    const title = row.querySelector('.structItem-title');
    const titleLink = title?.querySelector('a[href*="/threads/"]') || title?.querySelector('a:not(.labelLink)');
    const latest = row.querySelector('time.structItem-latestDate, .structItem-latestDate time, .structItem-cell--latest time');
    const unix = Number(latest?.getAttribute('data-timestamp') || latest?.getAttribute('data-time') || 0);
    const date = Date.parse(latest?.getAttribute('datetime') || '');
    return {
      order,
      title: (titleLink?.textContent || title?.textContent || '').trim(),
      search: `${title?.textContent || ''} ${row.querySelector('.structItem-minor')?.textContent || ''}`.toLocaleLowerCase(),
      replies: countValue(row.querySelector('.structItem-cell--meta dd')?.textContent),
      latest: unix > 0 ? unix * 1000 : (Number.isFinite(date) ? date : 0),
    };
  }

  const style = element('style');
  style.id = `${ID}-style`;
  style.textContent = `
    /* Values mirror Timeline's Darkroom / Daylight palette and accent modes. */
    #${ID}, .scfg-active { --sf-bg:#08090b; --sf-canvas:#0a0b0e; --sf-panel:#101216; --sf-raised:#15181d; --sf-hover:#1c2027; --sf-well:#050506; --sf-line:#252a32; --sf-line-strong:#333a45; --sf-text:#eef1f5; --sf-text-soft:#c6ccd4; --sf-muted:#98a1ad; --sf-accent:#4fb3ff; --sf-ink:#04121e; --sf-hi:#fff; --sf-lo:#000; --sf-tint:9%; --sf-shadow:0 18px 48px #00000094; --sf-shadow-sm:0 6px 18px #0000006b; --sf-font:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif; --sf-accent-soft:color-mix(in srgb,var(--sf-accent) 15%,var(--sf-hover)); --sf-accent-line:color-mix(in srgb,var(--sf-accent) 42%,var(--sf-panel)); --sf-focus:color-mix(in srgb,var(--sf-accent) 62%,var(--sf-text)); }
    #${ID}[data-theme="light"], .scfg-active.scfg-light { --sf-bg:#e9ecf0; --sf-canvas:#eef1f5; --sf-panel:#fff; --sf-raised:#f5f7fa; --sf-hover:#e6eaf0; --sf-well:#dde2e9; --sf-line:#d0d6de; --sf-line-strong:#b0b9c5; --sf-text:#0f1319; --sf-text-soft:#333c48; --sf-muted:#4f5a68; --sf-accent:#0a5fc4; --sf-ink:#fff; --sf-lo:#2c3c52; --sf-tint:7%; --sf-shadow:0 16px 40px #2c3c5226; --sf-shadow-sm:0 5px 14px #2c3c5220; }
    #${ID}[data-accent="indigo"], .scfg-active[data-scfg-accent="indigo"] { --sf-accent:#8f9dff; --sf-ink:#080b1c; }
    #${ID}[data-accent="amber"], .scfg-active[data-scfg-accent="amber"] { --sf-accent:#d8b158; --sf-ink:#1a1405; }
    #${ID}[data-accent="green"], .scfg-active[data-scfg-accent="green"] { --sf-accent:#4ad4a0; --sf-ink:#04140e; }
    #${ID}[data-accent="rose"], .scfg-active[data-scfg-accent="rose"] { --sf-accent:#ff86a6; --sf-ink:#2e0f18; }
    #${ID}[data-accent="neutral"], .scfg-active[data-scfg-accent="neutral"] { --sf-accent:#9aa6b4; --sf-ink:#0f1319; }
    #${ID}[data-theme="light"][data-accent="indigo"], .scfg-active.scfg-light[data-scfg-accent="indigo"] { --sf-accent:#4048b8; --sf-ink:#fff; }
    #${ID}[data-theme="light"][data-accent="amber"], .scfg-active.scfg-light[data-scfg-accent="amber"] { --sf-accent:#8a5a08; --sf-ink:#fff; }
    #${ID}[data-theme="light"][data-accent="green"], .scfg-active.scfg-light[data-scfg-accent="green"] { --sf-accent:#0d6b4b; --sf-ink:#fff; }
    #${ID}[data-theme="light"][data-accent="rose"], .scfg-active.scfg-light[data-scfg-accent="rose"] { --sf-accent:#af1f3d; --sf-ink:#fff; }
    #${ID}[data-theme="light"][data-accent="neutral"], .scfg-active.scfg-light[data-scfg-accent="neutral"] { --sf-accent:#4f5a68; --sf-ink:#fff; }
    #${ID} { box-sizing:border-box; position:relative; isolation:isolate; margin:18px 0 20px; padding:0; border:1px solid color-mix(in srgb,var(--sf-hi) 16%,var(--sf-line)); border-radius:16px; background:linear-gradient(135deg,color-mix(in srgb,var(--sf-panel) 86%,transparent),color-mix(in srgb,var(--sf-raised) 82%,transparent)); color:var(--sf-text); font:400 13px/1.45 var(--sf-font); box-shadow:var(--sf-shadow-sm),inset 0 1px 0 color-mix(in srgb,var(--sf-hi) 13%,transparent); backdrop-filter:blur(26px) saturate(160%); -webkit-backdrop-filter:blur(26px) saturate(160%); }
    #${ID}::before { content:''; position:absolute; z-index:-1; inset:1px; border-radius:inherit; pointer-events:none; background:linear-gradient(112deg,color-mix(in srgb,var(--sf-hi) 9%,transparent),transparent 34%,color-mix(in srgb,var(--sf-accent) 5%,transparent)); }
    #${ID} *, #${ID} *::before, #${ID} *::after { box-sizing:border-box; }
    #${ID} .scfg-top { display:grid; grid-template-columns:auto minmax(180px,1fr) auto; align-items:center; gap:16px; padding:12px; }
    #${ID} .scfg-brand { display:flex; align-items:center; gap:10px; min-width:0; }
    #${ID} .scfg-brand-mark { display:grid; place-items:center; width:36px; height:36px; flex:none; border:1px solid var(--sf-accent-line); border-radius:12px; background:var(--sf-accent-soft); color:var(--sf-accent); }
    #${ID} .scfg-brand-mark .scfg-icon { width:19px; height:19px; }
    #${ID} .scfg-eyebrow { color:var(--sf-muted); font-size:10px; font-weight:600; letter-spacing:.08em; text-transform:uppercase; margin-top:3px; }
    #${ID} h2 { margin:0; color:var(--sf-text); font:650 13px/1.2 var(--sf-font); letter-spacing:-.01em; }
    #${ID} .scfg-tools { display:flex; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 12px; border-top:1px solid var(--sf-line); }
    #${ID} label { display:flex; align-items:center; gap:8px; min-width:0; color:var(--sf-muted); font-size:11px; }
    #${ID} button, #${ID} select, #${ID} input { min-height:36px; margin:0; border:1px solid var(--sf-line); border-radius:11px; background:var(--sf-raised); color:var(--sf-text); font:inherit; box-shadow:none; }
    #${ID} button { display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:8px 11px; color:var(--sf-text-soft); font-size:12px; font-weight:550; cursor:pointer; white-space:nowrap; }
    #${ID} .scfg-icon-well { display:inline-grid; place-items:center; width:17px; height:17px; flex:none; font-style:normal; }
    #${ID} .scfg-icon { display:block; width:17px; height:17px; flex:none; fill:none; stroke:currentColor; stroke-linecap:round; stroke-linejoin:round; }
    #${ID} button .scfg-icon { color:var(--sf-muted); }
    #${ID} select { appearance:none; -webkit-appearance:none; min-height:34px; padding:6px 30px 6px 10px; width:auto; cursor:pointer; font-size:12px; background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238e97a3' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9.5 6 6 6-6'/%3E%3C/svg%3E"); background-repeat:no-repeat; background-position:right 9px center; background-size:14px; }
    #${ID} select option { background:var(--sf-panel); color:var(--sf-text); }
    #${ID} :is(button,select):hover { background-color:var(--sf-hover); border-color:var(--sf-line-strong); }
    #${ID} button[aria-pressed="true"] { background:var(--sf-accent-soft); border-color:var(--sf-accent-line); color:var(--sf-accent); }
    #${ID} button[aria-pressed="true"] .scfg-icon { color:var(--sf-accent); }
    #${ID} :is(button,select,input):focus-visible { outline:2px solid var(--sf-focus); outline-offset:2px; box-shadow:0 0 0 5px color-mix(in srgb,var(--sf-focus) 26%,transparent); }
    #${ID} .scfg-search { display:block; min-width:0; position:relative; }
    #${ID} .scfg-search > .scfg-icon-well { position:absolute; left:11px; top:50%; transform:translateY(-50%); color:var(--sf-muted); pointer-events:none; }
    #${ID} .scfg-search input { width:100%; height:38px; padding:0 36px; background:color-mix(in srgb,var(--sf-raised) 50%,transparent); font-size:13px; }
    #${ID} .scfg-search input::placeholder { color:var(--sf-muted); opacity:1; }
    #${ID} .scfg-search input:focus { background:var(--sf-panel); border-color:var(--sf-accent); }
    #${ID} .scfg-search input::-webkit-search-cancel-button { appearance:none; }
    #${ID} .scfg-search button { position:absolute; right:3px; top:3px; min-height:32px; width:30px; padding:0; background:transparent; border:0; }
    #${ID} .scfg-header-actions { display:flex; align-items:center; gap:4px; }
    #${ID} .scfg-header-actions button { min-width:36px; border-color:transparent; background:transparent; padding:8px; }
    #${ID} .scfg-header-actions button:hover { background:var(--sf-hover); }
    #${ID} .scfg-header-actions button[aria-pressed="true"] { background:var(--sf-accent-soft); border-color:var(--sf-accent-line); }
    #${ID} .scfg-segment { display:flex; gap:3px; padding:3px; border:1px solid var(--sf-line); border-radius:13px; background:color-mix(in srgb,var(--sf-raised) 50%,transparent); }
    #${ID} .scfg-segment button { min-height:30px; border-color:transparent; border-radius:8px; padding:5px 10px; background:transparent; }
    #${ID} .scfg-segment button[aria-pressed="true"] { background:var(--sf-accent-soft); color:var(--sf-accent); }
    #${ID} .scfg-foot { display:flex; justify-content:space-between; flex-wrap:wrap; gap:5px 16px; border-top:1px solid var(--sf-line); padding:8px 12px; font-size:11px; color:var(--sf-muted); font-variant-numeric:tabular-nums; }
    #${ID} .scfg-status { color:var(--sf-text-soft); }
    #${ID} [hidden] { display:none !important; }
    #${ID}[data-enabled="false"] .scfg-tools { display:none; }
    #${ID}[data-enabled="false"] .scfg-search, #${ID}[data-enabled="false"] .scfg-header-actions [data-action="blur"], #${ID}[data-enabled="false"] .scfg-header-actions [data-action="theme"] { display:none; }
    #${ID}[data-enabled="false"] .scfg-top { grid-template-columns:1fr auto; }
    .scfg-active body { background:var(--sf-bg); }
    .scfg-active .p-body { color:var(--sf-text); background:radial-gradient(150% 120% at 0% 0%,color-mix(in srgb,var(--sf-accent) var(--sf-tint),transparent),transparent 58%),var(--sf-bg); font-family:var(--sf-font); }
    .scfg-active .p-body-inner { max-width:1560px; padding:24px 32px 48px; font-family:var(--sf-font); }
    .scfg-active .p-body-main, .scfg-active .p-body-content { min-width:0; }
    .scfg-active .p-title-value { color:var(--sf-text); font-size:34px; font-weight:650; letter-spacing:-.04em; }
    .scfg-active .p-description, .scfg-active .p-breadcrumbs a { color:var(--sf-muted); }
    .scfg-active .p-body :is(.pageNav-page,.pageNav-jump,.pageNavSimple-el,.button) { border:1px solid var(--sf-line); border-radius:8px; background:var(--sf-raised); color:var(--sf-text-soft); box-shadow:none; font:550 12px/1.45 var(--sf-font); }
    .scfg-active .p-body :is(.pageNav-page,.pageNav-jump,.pageNavSimple-el,.button):hover { background:var(--sf-hover); border-color:var(--sf-line-strong); color:var(--sf-text); }
    .scfg-active .p-body .pageNav-page a { color:inherit; }
    .scfg-active .p-body .button { background:var(--sf-raised) !important; border-color:var(--sf-line) !important; color:var(--sf-text-soft) !important; }
    .scfg-active .p-body .button:hover { background:var(--sf-hover) !important; border-color:var(--sf-line-strong) !important; color:var(--sf-text) !important; }
    .scfg-active .p-body .button.button--primary { background:var(--sf-accent-soft) !important; border-color:var(--sf-accent-line) !important; color:var(--sf-accent) !important; }
    .scfg-active .p-body .button .button-text { color:inherit !important; }
    .scfg-active .p-body :is(.pageNav-page--current,.pageNavSimple-el--current,.button--primary) { border-color:var(--sf-accent-line); background:var(--sf-accent-soft); color:var(--sf-accent); }
    .scfg-active .p-header-logo img { max-height:64px; width:auto; }
    .scfg-active .scfg-listing { display:block; border:0; background:transparent; }
    .scfg-active .scfg-block > .block-container, .scfg-active .scfg-block .block-body { background:transparent; border:0; box-shadow:none; }
    .scfg-active .scfg-block .block-filterBar { background:var(--sf-panel); color:var(--sf-muted); border:1px solid var(--sf-line); border-radius:10px; margin-bottom:16px; }
    .scfg-active .scfg-listing :is(.stickySeparatortop,.stickySeparatorbottom) { background:transparent; color:var(--sf-muted); height:auto; padding:12px 0; margin:0 0 10px; font:700 11px/1.5 system-ui,sans-serif; letter-spacing:.12em; }
    .scfg-active .scfg-group { display:grid; gap:16px; margin:0 0 24px; border:0; }
    .scfg-active.scfg-cards .scfg-group { grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr)); }
    .scfg-active .scfg-row { display:grid; grid-template-columns:var(--sf-thumb,220px) minmax(0,1fr) 180px 180px; align-items:start; gap:12px 20px; overflow:hidden; position:relative; padding:16px; min-width:0; border:1px solid var(--sf-line); border-radius:16px; background:var(--sf-panel); color:var(--sf-text); box-shadow:0 3px 12px color-mix(in srgb,var(--sf-lo) 32%,transparent); }
    .scfg-active .scfg-row:hover { border-color:var(--sf-line-strong); }
    .scfg-active .scfg-row:focus-within { border-color:var(--sf-accent-line); }
    .scfg-active .scfg-row.is-unread { border-left:3px solid var(--sf-accent); }
    .scfg-active .scfg-row [class*="structItem-cell"] { display:block; width:auto; min-width:0; padding:0; border:0; background:transparent; }
    .scfg-active .scfg-row .structItem-cell--icon { width:auto !important; height:var(--sf-thumb,220px) !important; align-self:stretch; position:relative; overflow:hidden; border-radius:11px; background:var(--sf-well); }
    .scfg-active .scfg-row .structItem-iconContainer { width:100%; height:100%; padding:0; position:relative; }
    .scfg-active .scfg-row .structItem-iconContainer > :is(a,span):not(.structItem-secondaryIcon) { display:block; width:100%; height:100%; }
    .scfg-active .scfg-row .structItem-iconContainer .avatar:not(.structItem-secondaryIcon) { width:100% !important; height:100% !important; border-radius:0 !important; background-size:cover; background-position:center; font-size:48px; }
    .scfg-active .scfg-row .structItem-cell--icon img:not(.structItem-secondaryIcon) { display:block; width:100% !important; height:100% !important; max-width:none; max-height:none; object-fit:cover; border-radius:0; }
    .scfg-active .scfg-row .structItem-secondaryIcon { position:absolute; right:8px; bottom:8px; width:28px !important; height:28px !important; border:2px solid var(--sf-panel); border-radius:50% !important; }
    .scfg-active .scfg-row .structItem-title { display:flex; flex-wrap:wrap; align-items:flex-start; gap:6px 4px; font-size:18px; line-height:1.45; font-weight:650; letter-spacing:-.01em; overflow-wrap:anywhere; margin:0; }
    .scfg-active .scfg-row .structItem-title > a:not(.labelLink) { display:block; flex:0 0 100%; min-width:0; }
    .scfg-active .scfg-row .structItem-title .labelLink { display:inline-flex; }
    .scfg-active .scfg-row .structItem-title .label-append { display:none; }
    .scfg-active .scfg-row .structItem-title a:not(.labelLink) { color:var(--sf-text) !important; }
    .scfg-active .scfg-row .structItem-title a:not(.labelLink):hover { color:var(--sf-accent) !important; text-decoration:underline; }
    .scfg-active .scfg-row :is(.structItem-minor,.structItem-parts,.structItem-latestDate,.structItem-latestUser,.structItem-cell--meta) { color:var(--sf-muted); font-size:11px; line-height:1.6; font-variant-numeric:tabular-nums; }
    .scfg-active .scfg-row .structItem-minor a, .scfg-active .scfg-row .structItem-latestDate a { color:inherit; }
    .scfg-active .scfg-row .structItem-parts > li, .scfg-active .scfg-row .structItem-minor time { color:var(--sf-muted); }
    .scfg-active .scfg-row .structItem-cell--meta dl { display:flex; justify-content:space-between; gap:12px; margin:0; line-height:1.8; }
    .scfg-active .scfg-row .structItem-cell--meta dt { color:var(--sf-muted); font-size:11px; }
    .scfg-active .scfg-row .structItem-cell--meta dd { margin:0; color:var(--sf-text); font-size:13px; font-weight:650; }
    .scfg-active .scfg-row .structItem-cell--meta :is(dt,dd) { float:none; }
    .scfg-active .scfg-row .structItem-cell--meta dl::before, .scfg-active .scfg-row .structItem-cell--meta dl::after { display:none; }
    .scfg-active .scfg-row .structItem-cell--latest { text-align:right; }
    .scfg-active .scfg-row .structItem-cell--iconEnd { display:none; }
    .scfg-active .scfg-row .structItem-pageJump { margin-top:6px; }
    .scfg-active .scfg-row .structItem-pageJump a { background:var(--sf-raised); color:var(--sf-muted); border:1px solid var(--sf-line); border-radius:5px; padding:1px 5px; }
    .scfg-active .scfg-row .label { font-size:10px; font-weight:600; vertical-align:middle; border-radius:5px; padding:3px 5px; }
    .scfg-active .scfg-row .structItem-statuses { color:var(--sf-muted); }
    /* Flatten only the layout box, keeping native links and handlers intact:
       tags/title occupy the left; provenance, counts and activity the right. */
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--main { display:contents; }
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--icon { grid-column:1; grid-row:1/4; }
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-title { grid-column:2; grid-row:1/4; align-self:start; }
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--main > .structItem-minor { grid-column:3; grid-row:1; text-align:right; }
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--meta { grid-column:3; grid-row:2; }
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--latest { grid-column:4; grid-row:1/4; }
    .scfg-active .scfg-group:not(.scfg-sticky) .scfg-row .structItem-statuses { grid-column:2; grid-row:4; justify-self:start; margin:0; }
    .scfg-active .scfg-row .structItem-pageJump { display:block; float:none; }
    .scfg-active.scfg-cards .scfg-row { grid-template-columns:minmax(0,1fr) minmax(108px,.72fr); grid-template-rows:auto auto auto auto; align-content:start; align-items:start; gap:0 12px; padding:0; }
    .scfg-active.scfg-cards .scfg-row .structItem-cell--icon { width:100%; height:var(--sf-thumb,220px); border-radius:0; }
    .scfg-active.scfg-cards .scfg-row .structItem-cell--main { padding:14px 14px 12px; }
    .scfg-active.scfg-cards .scfg-row .structItem-cell--meta { margin:auto 14px 0; padding:10px 0; border-top:1px solid var(--sf-line); }
    .scfg-active.scfg-cards .scfg-row .structItem-cell--meta dl { display:inline-flex; margin-right:20px; gap:7px; }
    .scfg-active.scfg-cards .scfg-row .structItem-cell--latest { padding:0 14px 12px; text-align:left; display:flex; flex-wrap:wrap; gap:0 8px; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--icon { grid-column:1/-1; grid-row:1; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-title { grid-column:1; grid-row:2/5; margin:14px 0 14px 14px; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--main > .structItem-minor { grid-column:2; grid-row:2; margin:14px 14px 0 0; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--meta { grid-column:2; grid-row:3; margin:8px 14px 0 0; padding:8px 0; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--meta dl { display:flex; margin:0; gap:6px; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--latest { grid-column:2; grid-row:4; display:block; text-align:right; padding:0 14px 14px 0; }
    .scfg-active.scfg-cards .scfg-group:not(.scfg-sticky) .scfg-row .structItem-statuses { grid-column:1; grid-row:5; margin:0 0 12px 14px; }
    .scfg-active .scfg-sticky { grid-template-columns:1fr !important; }
    .scfg-active .scfg-sticky .scfg-row { grid-template-columns:64px minmax(0,1fr) !important; grid-template-rows:auto !important; padding:14px 18px !important; gap:16px !important; }
    .scfg-active .scfg-sticky .scfg-row .structItem-cell--icon { height:64px !important; border-radius:8px; }
    .scfg-active .scfg-sticky .scfg-row .structItem-cell--main { padding:0 !important; }
    .scfg-active .scfg-sticky .scfg-row .structItem-title { font-size:16px; margin:0; }
    .scfg-active .scfg-sticky .scfg-row :is(.structItem-cell--meta,.structItem-cell--latest) { display:none; }
    .scfg-active .scfg-row.scfg-no-preview .structItem-cell--icon::before { content:'NO PREVIEW'; position:absolute; inset:0; display:grid; place-items:center; color:var(--sf-muted); font-size:10px; letter-spacing:.16em; pointer-events:none; }
    .scfg-active.scfg-blur .scfg-row .structItem-iconContainer { filter:blur(18px); transform:scale(1.12); }
    .scfg-active .scfg-row[hidden], .scfg-active .scfg-group[hidden] { display:none !important; }
    .scfg-active .scfg-empty { margin:24px 0; padding:40px 24px; border:1px dashed var(--sf-line); border-radius:14px; text-align:center; color:var(--sf-muted); }
    .scfg-active .scfg-empty[hidden], .scfg-empty { display:none; }
    .scfg-active .scfg-empty:not([hidden]) { display:block; }
    .scfg-active .scfg-row a:focus-visible { outline:2px solid var(--sf-focus); outline-offset:2px; border-radius:5px; }
    @media(max-width:1000px) { #${ID} .scfg-header-actions button > span { display:none; } }
    @media(max-width:1150px) { .scfg-active.scfg-list .scfg-row { grid-template-columns:160px minmax(0,1fr) 160px; gap:12px 16px; } .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--latest { grid-column:3; grid-row:3; } }
    @media(max-width:700px) { .scfg-active .p-body-inner { padding:16px 12px 32px; } .scfg-active .p-title-value { font-size:28px; } #${ID} .scfg-top { grid-template-columns:minmax(0,1fr) auto; gap:10px; padding:10px; } #${ID} .scfg-search { grid-column:1/-1; grid-row:2; } #${ID} .scfg-tools { gap:8px; padding:10px; } #${ID} .scfg-foot { padding:8px 10px; } .scfg-active.scfg-cards .scfg-group { grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr)); } .scfg-active.scfg-list .scfg-row { grid-template-columns:100px minmax(0,1fr); padding:12px; gap:12px; } .scfg-active.scfg-list .scfg-row .structItem-cell--icon { height:130px !important; grid-row:1/4; } .scfg-active.scfg-list .scfg-row .structItem-cell--meta { grid-column:2; } .scfg-active.scfg-list .scfg-row .structItem-cell--meta dl { display:inline-flex; gap:6px; margin-right:12px; } .scfg-active.scfg-list .scfg-row .structItem-cell--latest { grid-column:2; } }
    @media(max-width:700px) { .scfg-active .scfg-sticky .scfg-row .structItem-cell--icon { height:64px !important; grid-row:auto; } }
    @media(max-width:700px) {
      .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--icon { grid-column:1; grid-row:1/5; }
      .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-title { grid-column:2; grid-row:1; }
      .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--main > .structItem-minor { grid-column:2; grid-row:2; }
      .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--meta { grid-column:2; grid-row:3; }
      .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-cell--latest { grid-column:2; grid-row:4; text-align:right; }
      .scfg-active.scfg-list .scfg-group:not(.scfg-sticky) .scfg-row .structItem-statuses { grid-column:2; grid-row:5; }
    }
    @media(pointer:coarse) { #${ID} :is(button,select,input), #${ID} .scfg-segment button { min-height:44px; } #${ID} .scfg-search input { height:44px; } #${ID} .scfg-search button { min-height:38px; } }
    @media(prefers-reduced-motion:no-preference) { .scfg-active .scfg-row { transition:transform .18s cubic-bezier(.2,.7,.3,1),border-color .18s,box-shadow .18s; } .scfg-active .scfg-row:hover { transform:translateY(-2px); box-shadow:0 7px 20px color-mix(in srgb,var(--sf-lo) 40%,transparent); } }
  `;
  document.head.append(style);

  const toolbar = element('section');
  toolbar.id = ID;
  toolbar.setAttribute('aria-label', 'Forum display controls');
  toolbar.innerHTML = `
    <div class="scfg-top">
      <div class="scfg-brand"><div class="scfg-brand-mark">${icon('gallery')}</div><div><h2>Forum gallery</h2><div class="scfg-eyebrow">Thread Gallery / Forums</div></div></div>
      <label class="scfg-search">${icon('search')}<input type="search" data-search placeholder="Search titles, prefixes or authors on this page…" aria-label="Search threads on this page"><button type="button" data-action="clear" aria-label="Clear search" title="Clear search" hidden>${icon('close')}</button></label>
      <div class="scfg-header-actions"><button type="button" data-action="blur"></button><button type="button" data-action="theme"></button><button type="button" data-action="enabled"></button></div>
    </div>
    <div class="scfg-tools">
      <div class="scfg-segment" role="group" aria-label="Thread layout"><button type="button" data-layout="cards">${icon('grid')}<span>Cards</span></button><button type="button" data-layout="list">${icon('list')}<span>List</span></button></div>
      <label>Preview<select data-size aria-label="Thumbnail size"><option value="160">Small</option><option value="220">Large</option><option value="280">Extra large</option></select></label>
      <label>Sort<select data-sort aria-label="Sort threads on this page"><option value="forum">Forum order</option><option value="latest">Latest activity</option><option value="replies">Most replies</option><option value="title">Title A–Z</option></select></label>
      <button type="button" data-action="unread">${icon('filter')}<span>Unread only</span></button>
      <label>Accent<select data-accent aria-label="Accent color">${ACCENTS.map(accent => `<option value="${accent}">${accent.charAt(0).toUpperCase() + accent.slice(1)}</option>`).join('')}</select></label>
    </div><div class="scfg-foot"><span class="scfg-status" role="status" aria-live="polite"></span><span>Search & sorting: this page · Use forum Filters for all pages</span></div>`;
  const blockBody = listing.closest('.block-body');
  const block = listing.closest('.block');
  block?.classList.add('scfg-block');
  if (block && !block.contains(toolbar) && block !== document.body) block.before(toolbar);
  else (blockBody || listing).before(toolbar);
  const empty = element('div', 'scfg-empty', 'No threads match. Clear your search or turn off “Unread only”.');
  empty.hidden = true;
  listing.after(empty);
  listing.classList.add('scfg-listing');

  function discoverRows() {
    for (const [row] of rows) if (!listing.contains(row)) rows.delete(row);
    for (const [group] of groups) if (!listing.contains(group) && group !== listing) groups.delete(group);
    listing.querySelectorAll('.structItem--thread').forEach(row => {
      if (!rows.has(row)) rows.set(row, threadInfo(row, nextOrder++));
      else rows.set(row, threadInfo(row, rows.get(row).order));
      row.classList.add('scfg-row');
      const parent = row.parentElement;
      if (!groups.has(parent)) groups.set(parent, new Set());
      parent.classList.add('scfg-group');
      parent.classList.toggle('scfg-sticky', parent.classList.contains('structItemContainer-group--sticky'));
      const icon = row.querySelector('.structItem-cell--icon .structItem-iconContainer');
      const hasPreview = icon?.querySelector('img, picture, [style*="background-image"]');
      row.classList.toggle('scfg-no-preview', !hasPreview);
    });
  }

  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  function compareRows(left, right) {
    if (!settings.enabled || view.sort === 'forum') return left[1].order - right[1].order;
    if (view.sort === 'title') return collator.compare(left[1].title, right[1].title) || left[1].order - right[1].order;
    const field = view.sort === 'replies' ? 'replies' : 'latest';
    return right[1][field] - left[1][field] || left[1].order - right[1].order;
  }

  function refresh() {
    // Disconnect while moving native nodes, so our own reorder cannot schedule
    // an endless observer loop. Links and XenForo event handlers stay attached.
    observer.disconnect();
    discoverRows();
    let visible = 0;
    const query = view.query.trim().toLocaleLowerCase();
    for (const [row, info] of rows) {
      const shown = !settings.enabled || ((!query || info.search.includes(query)) && (!view.unread || row.classList.contains('is-unread')));
      row.hidden = !shown;
      if (shown) visible++;
    }
    for (const [group] of groups) {
      const entries = [...group.children].filter(row => rows.has(row)).map(row => [row, rows.get(row)]);
      // Reinsert only in the existing thread slots. Section headings, inline
      // moderation controls and other non-thread content retain their positions.
      const ordered = entries.slice().sort(compareRows);
      if (entries.some(([row], index) => row !== ordered[index][0])) {
        const slots = entries.map(([row]) => {
          const slot = document.createComment('thread');
          row.replaceWith(slot);
          return slot;
        });
        slots.forEach((slot, index) => slot.replaceWith(ordered[index][0]));
      }
      // Never hide a container that also holds subforum or navigation content.
      const onlyThreads = [...group.children].every(child => child.matches('.structItem--thread'));
      group.hidden = settings.enabled && onlyThreads && entries.length > 0 && entries.every(([row]) => row.hidden);
    }
    const root = document.documentElement;
    root.classList.toggle('scfg-active', settings.enabled);
    root.classList.toggle('scfg-cards', settings.layout === 'cards');
    root.classList.toggle('scfg-list', settings.layout === 'list');
    root.classList.toggle('scfg-light', settings.theme === 'light');
    root.classList.toggle('scfg-blur', settings.blur);
    root.dataset.scfgAccent = settings.accent;
    listing.style.setProperty('--sf-thumb', `${settings.size}px`);
    toolbar.dataset.theme = settings.theme;
    toolbar.dataset.accent = settings.accent;
    toolbar.dataset.enabled = String(settings.enabled);
    const button = action => toolbar.querySelector(`[data-action="${action}"]`);
    buttonLabel(button('enabled'), 'reset', settings.enabled ? 'Original view' : 'Enable redesign');
    button('unread').setAttribute('aria-pressed', String(view.unread));
    buttonLabel(button('blur'), 'image', settings.blur ? 'Show previews' : 'Blur previews');
    button('blur').setAttribute('aria-pressed', String(settings.blur));
    const themeName = settings.theme === 'dark' ? 'Darkroom' : 'Daylight';
    const nextThemeName = settings.theme === 'dark' ? 'Daylight' : 'Darkroom';
    buttonLabel(button('theme'), 'palette', themeName);
    button('theme').setAttribute('aria-label', `Theme: ${themeName}. Switch to ${nextThemeName}`);
    ['enabled', 'blur', 'theme'].forEach(action => { button(action).title = button(action).getAttribute('aria-label'); });
    toolbar.querySelectorAll('[data-layout]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.layout === settings.layout)));
    toolbar.querySelector('[data-size]').value = String(settings.size);
    toolbar.querySelector('[data-sort]').value = view.sort;
    toolbar.querySelector('[data-accent]').value = settings.accent;
    button('clear').hidden = !view.query;
    empty.hidden = !settings.enabled || visible > 0;
    toolbar.querySelector('.scfg-status').textContent = `${visible} of ${rows.size} threads on this page${view.unread && settings.enabled ? ' · Unread only' : ''}`;
    observer.observe(listing, { childList:true, subtree:true, attributes:true, attributeFilter:['class', 'src', 'data-src', 'datetime', 'data-time', 'data-timestamp'], characterData:true });
  }

  const observer = new MutationObserver(() => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 100);
  });
  toolbar.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !toolbar.contains(button)) return;
    if (button.dataset.layout) settings.layout = button.dataset.layout;
    switch (button.dataset.action) {
      case 'enabled': settings.enabled = !settings.enabled; break;
      case 'unread': view.unread = !view.unread; break;
      case 'blur': settings.blur = !settings.blur; break;
      case 'theme': settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; break;
      case 'clear': view.query = ''; toolbar.querySelector('[data-search]').value = ''; toolbar.querySelector('[data-search]').focus(); break;
    }
    persist();
    refresh();
  });
  toolbar.addEventListener('input', event => {
    if (!event.target.matches('[data-search]')) return;
    view.query = event.target.value;
    refresh();
  });
  toolbar.addEventListener('change', event => {
    if (event.target.matches('[data-size]')) settings.size = Number(event.target.value);
    else if (event.target.matches('[data-accent]') && ACCENTS.includes(event.target.value)) settings.accent = event.target.value;
    else if (event.target.matches('[data-sort]')) view.sort = event.target.value;
    else return;
    persist();
    refresh();
  });
  refresh();
})();
