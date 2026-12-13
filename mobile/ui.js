  function initializeMobileUi() {
    app.tabIndex = -1;
    const sheets = document.createElement('div');
    sheets.className = 'scg-mobile-sheets';
    sheets.hidden = true;
    sheets.innerHTML = `
      <button class="scg-mobile-scrim" data-mobile-dismiss aria-label="Close panel"></button>
      <section class="scg-mobile-sheet" role="dialog" aria-modal="true" tabindex="-1" aria-labelledby="scg-mobile-sheet-title">
        <header><div><small>Mobile gallery</small><h2 id="scg-mobile-sheet-title"></h2></div><button data-mobile-dismiss aria-label="Close panel">${icon('close')}</button></header>
        <div class="scg-mobile-sheet-body" data-mobile-panel="sources" hidden><p>Choose which thread pages to index. Images load when you browse them.</p></div>
        <div class="scg-mobile-sheet-body" data-mobile-panel="filters" hidden></div>
      </section>`;
    app.appendChild(sheets);
    const sourcePanel = sheets.querySelector('[data-mobile-panel="sources"]');
    sourcePanel.append(app.querySelector('.scg-scan-actions'), app.querySelector('.scg-scan-warning'));
    const filterPanel = sheets.querySelector('[data-mobile-panel="filters"]');
    const viewbar = app.querySelector('.scg-viewbar');
    const refinebar = app.querySelector('.scg-refinebar');
    const pager = app.querySelector('.scg-view-pagination');
    const activity = app.querySelector('.scg-activitybar');
    activity.insertBefore(pager, app.querySelector('.scg-selection-region'));
    app.querySelector('.scg-activity-state>div').append(app.querySelector('.scg-view-summary'));
    app.querySelector('.scg-refine-wrap').hidden = true;
    filterPanel.append(viewbar, refinebar);
    const columnsLabel = document.createElement('label');
    columnsLabel.className = 'scg-mobile-columns';
    columnsLabel.innerHTML = 'Grid columns <select data-mobile-columns aria-label="Grid columns"><option value="2">Two columns</option><option value="1">One column</option></select>';
    viewbar.appendChild(columnsLabel);
    const columns = columnsLabel.querySelector('select');
    columns.value = String(state.mobileColumns);
    app.dataset.mobileColumns = columns.value;
    columns.onchange = () => {
      commitState({ mobileColumns: columns.value === '1' ? 1 : 2 }, { persist: true, shellOnly: true });
    };
    app.querySelector('[data-setting-filters-collapsed]')?.closest('label')?.setAttribute('hidden', '');

    const nav = document.createElement('nav');
    nav.className = 'scg-mobile-nav';
    nav.setAttribute('aria-label', 'Gallery navigation');
    nav.innerHTML = `
      <button data-mobile-open="sources" aria-haspopup="dialog" aria-expanded="false">${icon('scan')}<span>Sources</span></button>
      <button data-mobile-open="filters" aria-haspopup="dialog" aria-expanded="false">${icon('sliders')}<span>Filters</span></button>
      <button data-mobile-settings>${icon('settings')}<span>Settings</span></button>`;
    nav.insertBefore(app.querySelector('.scg-select-wrap'), nav.querySelector('[data-mobile-settings]'));
    app.appendChild(nav);
    const sheet = sheets.querySelector('.scg-mobile-sheet');
    const title = sheets.querySelector('h2');
    const background = [app.querySelector('.scg-plate'), app.querySelector('.scg-stage'), nav];
    let returnFocus = null;
    const closeSheet = (restoreFocus = true) => {
      if (sheets.hidden) return;
      sheets.hidden = true;
      background.forEach(node => { node.inert = false; });
      nav.querySelectorAll('[data-mobile-open]').forEach(button => button.setAttribute('aria-expanded', 'false'));
      if (restoreFocus) returnFocus?.focus?.({ preventScroll: true });
    };
    const openSheet = name => {
      closeDisclosures();
      closeSheet(false);
      returnFocus = document.activeElement;
      title.textContent = name === 'sources' ? 'Thread pages' : 'Filters & layout';
      sheets.querySelectorAll('[data-mobile-panel]').forEach(panel => { panel.hidden = panel.dataset.mobilePanel !== name; });
      sheets.hidden = false;
      background.forEach(node => { node.inert = true; });
      nav.querySelector(`[data-mobile-open="${name}"]`).setAttribute('aria-expanded', 'true');
      sheet.focus({ preventScroll: true });
    };
    nav.querySelectorAll('[data-mobile-open]').forEach(button => { button.onclick = () => openSheet(button.dataset.mobileOpen); });
    nav.querySelector('[data-mobile-settings]').onclick = () => {
      closeSheet(false);
      app.querySelector('[data-action="settings"]').click();
    };
    sheets.querySelectorAll('[data-mobile-dismiss]').forEach(button => { button.onclick = () => closeSheet(); });
    sheet.addEventListener('keydown', event => {
      if (app.querySelector('.scg-confirm-panel.open')) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSheet(); }
      else if (event.key === 'Tab') { containFocus(sheet, event); event.stopPropagation(); }
    });
    // Close after choosing a source, while a running thread scan always remains
    // cancellable through Sources. Existing scanner handlers own the requests.
    sourcePanel.addEventListener('click', event => {
      if (event.target.closest('button') && !app.querySelector('.scg-confirm-panel.open')) closeSheet();
    });

    let viewport = null;
    let originalViewport = null;
    let addedViewport = false;
    let wasOpen = false;
    const resizeViewport = () => {
      if (!app.classList.contains('open')) return;
      const visual = window.visualViewport;
      if (visual && Math.abs(visual.scale - 1) < .05) {
        app.style.setProperty('--scg-mobile-height', `${visual.height}px`);
        app.style.setProperty('--scg-mobile-top', `${visual.offsetTop}px`);
      } else {
        app.style.removeProperty('--scg-mobile-height');
        app.style.removeProperty('--scg-mobile-top');
      }
    };
    const syncOpenState = () => {
      const open = app.classList.contains('open');
      if (open === wasOpen) return;
      wasOpen = open;
      if (open) {
        viewport = document.querySelector('meta[name="viewport"]');
        addedViewport = !viewport;
        if (!viewport) { viewport = document.createElement('meta'); viewport.name = 'viewport'; document.head.appendChild(viewport); }
        originalViewport = viewport.getAttribute('content');
        viewport.setAttribute('content', 'width=device-width,initial-scale=1,viewport-fit=cover');
        resizeViewport();
      } else {
        closeSheet(false);
        if (addedViewport) viewport?.remove();
        else if (viewport && originalViewport === null) viewport.removeAttribute('content');
        else if (viewport) viewport.setAttribute('content', originalViewport);
      }
    };
    new MutationObserver(syncOpenState).observe(app, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', resizeViewport, { passive: true });
    window.visualViewport?.addEventListener('resize', resizeViewport, { passive: true });
    window.visualViewport?.addEventListener('scroll', resizeViewport, { passive: true });
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        app.style.setProperty('--scg-mobile-dock-height', `${activity.getBoundingClientRect().height}px`);
      }).observe(activity);
    }
    // Details get an explicit touch dismissal alongside the Info toolbar key.
    const lightbox = app.querySelector('.scg-lightbox');
    new MutationObserver(() => {
      const details = lightbox.querySelector('.scg-viewer-details');
      if (!details || details.querySelector('[data-mobile-close-details]')) return;
      const close = document.createElement('button');
      close.setAttribute('data-mobile-close-details', '');
      close.setAttribute('aria-label', 'Close media details');
      close.innerHTML = icon('close');
      close.onclick = () => toggleViewerInfo(false);
      details.querySelector('.scg-viewer-details-head').appendChild(close);
      const help = lightbox.querySelector('.scg-viewer-shortcuts');
      if (help) help.textContent = 'Swipe to browse · Double-tap for original size / fit · Pinch to zoom · Drag to pan';
    }).observe(lightbox, { childList: true, subtree: true });
  }
