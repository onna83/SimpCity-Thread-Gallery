  function bindViewerImageInteractions(image, stage) {
    image.draggable = false;
    const pointers = new Map();
    let gesture = null;
    let pinch = null;
    let usedMultiplePointers = false;
    let lastTap = null;
    let lastTouchAt = -Infinity;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const originalOrFit = () => setViewerZoom(state.viewerZoom > 1 ? 1 : viewerOriginalZoom(image));
    const startDrag = pointer => {
      gesture = { ...pointer, panX: state.viewerPanX, panY: state.viewerPanY, moved: false };
    };
    image.ondblclick = event => {
      event.preventDefault();
      // Touch has its own double-tap recognition. A browser-generated dblclick
      // after those taps must not immediately undo the zoom.
      if (event.sourceCapabilities?.firesTouchEvents || performance.now() - lastTouchAt < 600) return;
      originalOrFit();
    };
    stage.addEventListener('wheel', event => {
      if (!image.isConnected) return;
      event.preventDefault();
      setViewerZoom(state.viewerZoom + (event.deltaY < 0 ? .25 : -.25));
    }, { passive: false });
    stage.onpointerdown = event => {
      if (event.button !== 0 || pointers.size >= 2) return;
      const pointer = { x: event.clientX, y: event.clientY, type: event.pointerType, target: event.target, at: performance.now() };
      pointers.set(event.pointerId, pointer);
      event.target.setPointerCapture?.(event.pointerId);
      if (event.pointerType === 'touch') lastTouchAt = performance.now();
      if (pointers.size === 1) {
        usedMultiplePointers = false;
        startDrag(pointer);
      } else {
        const [a, b] = [...pointers.values()];
        const rect = stage.getBoundingClientRect();
        pinch = {
          distance: Math.max(1, distance(a, b)), midpoint: midpoint(a, b),
          zoom: state.viewerZoom, panX: state.viewerPanX, panY: state.viewerPanY,
          center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        };
        usedMultiplePointers = true;
        lastTap = null;
      }
      if (state.viewerZoom > 1) image.classList.add('dragging');
    };
    stage.onpointermove = event => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const center = midpoint(a, b);
        setViewerZoom(pinch.zoom * distance(a, b) / pinch.distance);
        const scale = state.viewerZoom / pinch.zoom;
        if (state.viewerZoom > 1) {
          state.viewerPanX = center.x - pinch.center.x - (pinch.midpoint.x - pinch.center.x - pinch.panX) * scale;
          state.viewerPanY = center.y - pinch.center.y - (pinch.midpoint.y - pinch.center.y - pinch.panY) * scale;
        }
        image.classList.toggle('dragging', state.viewerZoom > 1);
        updateViewerTransform();
      } else if (gesture) {
        if (distance(pointer, gesture) > 10) gesture.moved = true;
        if (state.viewerZoom <= 1) return;
        state.viewerPanX = gesture.panX + pointer.x - gesture.x;
        state.viewerPanY = gesture.panY + pointer.y - gesture.y;
        updateViewerTransform();
      }
    };
    const finish = (event, canceled = false) => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointers.delete(event.pointerId);
      if (pointer.type === 'touch') lastTouchAt = performance.now();
      pinch = null;
      image.classList.remove('dragging');
      if (pointers.size) {
        startDrag([...pointers.values()][0]);
        return;
      }
      if (!canceled && gesture && !usedMultiplePointers) {
        const dx = pointer.x - gesture.x;
        const dy = pointer.y - gesture.y;
        const duration = performance.now() - gesture.at;
        if (pointer.type === 'touch' && state.viewerZoom <= 1 && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          lastTap = null;
          navigateLightbox(dx > 0 ? -1 : 1);
        } else if (pointer.type === 'touch' && pointer.target === image && !gesture.moved && Math.hypot(dx, dy) <= 10 && duration < 300) {
          const now = performance.now();
          if (lastTap && now - lastTap.at < 320 && distance(pointer, lastTap) < 32) {
            originalOrFit();
            lastTap = null;
          } else lastTap = { x: pointer.x, y: pointer.y, at: now };
        } else lastTap = null;
      } else lastTap = null;
      gesture = null;
      usedMultiplePointers = false;
    };
    stage.onpointerup = event => finish(event);
    stage.onpointercancel = event => finish(event, true);
    stage.onlostpointercapture = event => {
      if (pointers.has(event.pointerId)) finish(event, true);
    };
  }
