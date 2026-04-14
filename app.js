/* ============================================================
   MockForge — Professional Mockup Generator
   app.js — Core Application Logic
   ============================================================

   ARCHITECTURE OVERVIEW:
   ─────────────────────
   • Global `state` object holds all editor state
   • `drawCanvas()` is the single render function — always call this after any state change
   • Canvas layers (bottom→top): background → mockup → logo
   • All user interactions (drag, sliders, uploads) update state then call drawCanvas()

   EXTENDING:
   ─────────────────────
   • Add a new tool? → update state, add UI, call drawCanvas()
   • Add filters?    → apply ctx.filter before drawing layers
   • Backend save?   → POST canvas.toDataURL() to your API
   ============================================================ */

'use strict';

/* ── Global State ── */
const state = {
  background: {
    type: 'color',     // 'color' | 'image' | 'transparent'
    color: '#1e222e',
    image: null,       // HTMLImageElement
    fit: 'cover',      // 'cover' | 'contain' | 'center'
    blur: 0,
  },
  mockup: {
    image: null,       // HTMLImageElement
    naturalW: 0,
    naturalH: 0,
  },
  logo: {
    image: null,       // HTMLImageElement
    x: 0, y: 0,       // canvas coords of logo CENTER
    scale: 1,          // multiplier relative to auto-size
    rotation: 0,       // degrees
    opacity: 1,
  },
  canvas: {
    w: 800,
    h: 600,
  },
  drag: {
    active: false,
    startX: 0, startY: 0,
    origX: 0, origY: 0,
  },
};

/* ── DOM References ── */
const canvas     = document.getElementById('mainCanvas');
const ctx        = canvas.getContext('2d');
const emptyState = document.getElementById('canvasEmpty');

/* ══════════════════════════════════════════════════
   CANVAS CORE — Three-Layer Renderer
   ══════════════════════════════════════════════════ */

/**
 * Master render function. Call after ANY state change.
 * Layers: [1] background → [2] mockup → [3] logo
 */
function drawCanvas() {
  const { w, h } = state.canvas;
  canvas.width  = w;
  canvas.height = h;

  ctx.clearRect(0, 0, w, h);

  // Show/hide empty state overlay
  const hasContent = state.mockup.image || state.logo.image;
  emptyState.style.display = hasContent ? 'none' : 'flex';

  if (!hasContent) return;

  // ── Layer 1: Background ──
  drawBackground();

  // ── Layer 2: Mockup ──
  if (state.mockup.image) drawMockup();

  // ── Layer 3: Logo ──
  if (state.logo.image) drawLogo();
}

/* ── Layer 1: Background ── */
function drawBackground() {
  const { w, h } = state.canvas;
  const bg = state.background;

  if (bg.type === 'transparent') {
    // Leave canvas transparent (nothing to draw)
    return;
  }

  if (bg.type === 'color') {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (bg.type === 'image' && bg.image) {
    // Apply blur if set
    ctx.save();
    if (bg.blur > 0) ctx.filter = `blur(${bg.blur}px)`;

    const img = bg.image;
    const iW  = img.naturalWidth;
    const iH  = img.naturalHeight;

    if (bg.fit === 'cover') {
      const scale = Math.max(w / iW, h / iH);
      const dw = iW * scale, dh = iH * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } else if (bg.fit === 'contain') {
      const scale = Math.min(w / iW, h / iH);
      const dw = iW * scale, dh = iH * scale;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } else { // center
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, (w - iW) / 2, (h - iH) / 2, iW, iH);
    }

    ctx.filter = 'none';
    ctx.restore();
  }
}

/* ── Layer 2: Mockup ── */
function drawMockup() {
  const { w, h } = state.canvas;
  const img = state.mockup.image;
  if (!img) return;

  // Fit mockup to canvas maintaining aspect ratio
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth  * scale;
  const dh = img.naturalHeight * scale;
  const dx = (w - dw) / 2;
  const dy = (h - dh) / 2;

  ctx.drawImage(img, dx, dy, dw, dh);
}

/* ── Layer 3: Logo ── */
function drawLogo() {
  const logo = state.logo;
  if (!logo.image) return;

  const img   = logo.image;
  const baseW = getAutoLogoSize();
  const dw    = baseW * logo.scale;
  const dh    = (img.naturalHeight / img.naturalWidth) * dw;

  ctx.save();
  ctx.globalAlpha = logo.opacity;
  ctx.translate(logo.x, logo.y);
  ctx.rotate((logo.rotation * Math.PI) / 180);
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

/** Auto-size: logo starts at ~25% of canvas width */
function getAutoLogoSize() {
  return state.canvas.w * 0.25;
}

/* ══════════════════════════════════════════════════
   IMAGE LOADING
   ══════════════════════════════════════════════════ */

/**
 * Load an image from a File object or URL string.
 * Returns Promise<HTMLImageElement>
 */
function loadImage(source) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = typeof source === 'string' ? source : URL.createObjectURL(source);
  });
}

/* ══════════════════════════════════════════════════
   UPLOAD HANDLERS
   ══════════════════════════════════════════════════ */

/* ── Logo Upload ── */
document.getElementById('logoInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (!validateFile(file, ['image/png', 'image/jpeg', 'image/gif', 'image/webp'])) return;

  showToast('Loading logo…', 'info');
  try {
    const img = await loadImage(file);
    state.logo.image    = img;
    state.logo.scale    = 1;
    state.logo.rotation = 0;
    state.logo.opacity  = 1;

    // If mockup already loaded, center logo on mockup area; else canvas center
    placeLogo();

    // Show preview
    const preview = document.getElementById('logoPreview');
    preview.src = URL.createObjectURL(file);
    preview.classList.add('visible');
    document.getElementById('removeLogoBtn').classList.add('visible');

    // Sync slider values
    document.getElementById('scaleSlider').value    = 100;
    document.getElementById('rotateSlider').value   = 0;
    document.getElementById('opacitySlider').value  = 100;
    updateSliderDisplays();

    updateStepDot('step-logo', true);
    drawCanvas();
    showToast('Logo loaded ✓', 'success');
  } catch (err) {
    showToast('Failed to load logo', 'error');
  }
});

/* ── Mockup Upload ── */
document.getElementById('mockupInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (!validateFile(file, ['image/png', 'image/jpeg', 'image/webp'])) return;

  showToast('Loading mockup…', 'info');
  try {
    const img = await loadImage(file);
    setMockup(img);

    // Preview
    const preview = document.getElementById('mockupPreview');
    preview.src = URL.createObjectURL(file);
    preview.classList.add('visible');
    document.getElementById('removeMockupBtn').classList.add('visible');

    // Clear active sample selection
    document.querySelectorAll('.sample-item').forEach(s => s.classList.remove('active'));

    updateStepDot('step-mockup', true);
    showToast('Mockup loaded ✓', 'success');
  } catch (err) {
    showToast('Failed to load mockup', 'error');
  }
});

/* ── Background Image Upload ── */
document.getElementById('bgImageInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (!validateFile(file, ['image/png', 'image/jpeg', 'image/webp'])) return;

  try {
    const img = await loadImage(file);
    state.background.type  = 'image';
    state.background.image = img;
    drawCanvas();
    showToast('Background image applied ✓', 'success');
  } catch (err) {
    showToast('Failed to load background image', 'error');
  }
});

/* ── Set mockup helper ── */
function setMockup(img) {
  state.mockup.image    = img;
  state.mockup.naturalW = img.naturalWidth;
  state.mockup.naturalH = img.naturalHeight;

  // Resize canvas proportionally (max 800px wide)
  const MAX = 800;
  let w = img.naturalWidth, h = img.naturalHeight;
  if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; }
  state.canvas.w = w;
  state.canvas.h = h;

  // Re-center logo if already loaded
  if (state.logo.image) placeLogo();

  drawCanvas();
}

/* ── Place logo at canvas center ── */
function placeLogo() {
  state.logo.x = state.canvas.w / 2;
  state.logo.y = state.canvas.h / 2;
}

/* ── File validation ── */
function validateFile(file, allowedTypes) {
  if (!allowedTypes.includes(file.type)) {
    showToast('Unsupported file type', 'error');
    return false;
  }
  if (file.size > 20 * 1024 * 1024) {
    showToast('File too large (max 20 MB)', 'error');
    return false;
  }
  return true;
}

/* ══════════════════════════════════════════════════
   SAMPLE MOCKUPS (Emoji-based placeholders)
   ══════════════════════════════════════════════════ */

const SAMPLES = [
  { label: '👕', name: 'T-Shirt' },
  { label: '🧢', name: 'Cap' },
  { label: '👗', name: 'Apron' },
  { label: '🧥', name: 'Jacket' },
  { label: '👜', name: 'Bag' },
];

function initSampleGrid() {
  const grid = document.getElementById('sampleGrid');
  SAMPLES.forEach((s, i) => {
    const el = document.createElement('div');
    el.className = 'sample-item';
    el.title = s.name;
    el.textContent = s.label;
    el.dataset.index = i;
    el.addEventListener('click', () => loadSampleMockup(s, el));
    grid.appendChild(el);
  });
}

/**
 * Loads a sample by drawing an emoji mockup onto an offscreen canvas
 * (since we don't have real sample image URLs)
 */
async function loadSampleMockup(sample, el) {
  document.querySelectorAll('.sample-item').forEach(s => s.classList.remove('active'));
  el.classList.add('active');

  // Draw sample emoji onto an offscreen canvas → convert to image
  const oc = document.createElement('canvas');
  oc.width = 600; oc.height = 600;
  const octx = oc.getContext('2d');

  // Subtle gradient bg
  const grad = octx.createLinearGradient(0, 0, 600, 600);
  grad.addColorStop(0, '#1e222e');
  grad.addColorStop(1, '#161922');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, 600, 600);

  // Draw big emoji as mockup
  octx.font = '280px serif';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.fillText(sample.label, 300, 300);

  // Label
  octx.font = '500 22px DM Sans, sans-serif';
  octx.fillStyle = 'rgba(255,255,255,.35)';
  octx.fillText(sample.name + ' Mockup', 300, 540);

  const img = await loadImage(oc.toDataURL());
  setMockup(img);

  // Update preview thumbnail
  const preview = document.getElementById('mockupPreview');
  preview.src = oc.toDataURL();
  preview.classList.add('visible');
  document.getElementById('removeMockupBtn').classList.add('visible');

  updateStepDot('step-mockup', true);
  showToast(`${sample.name} mockup loaded ✓`, 'success');
}

/* ══════════════════════════════════════════════════
   BACKGROUND CONTROLS
   ══════════════════════════════════════════════════ */

/* Tab switching */
document.querySelectorAll('.bg-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.bg-tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.bg-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('bgPanel-' + btn.dataset.tab).classList.add('active');
  });
});

/* Transparent background */
document.getElementById('bgTransparentBtn').addEventListener('click', () => {
  state.background.type = 'transparent';
  drawCanvas();
  showToast('Background removed', 'success');
});

/* Color picker */
document.getElementById('bgColorPicker').addEventListener('input', (e) => {
  state.background.type  = 'color';
  state.background.color = e.target.value;
  drawCanvas();
});

/* Preset swatches */
const SWATCHES = ['#ffffff', '#000000', '#1e222e', '#6c63ff', '#ff6584', '#34d399', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6'];

function initSwatches() {
  const container = document.getElementById('colorSwatches');
  SWATCHES.forEach(color => {
    const sw = document.createElement('div');
    sw.className = 'swatch';
    sw.style.background = color;
    sw.title = color;
    sw.addEventListener('click', () => {
      document.querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
      sw.classList.add('active');
      state.background.type  = 'color';
      state.background.color = color;
      document.getElementById('bgColorPicker').value = color;
      drawCanvas();
    });
    container.appendChild(sw);
  });
}

/* Background fit options */
document.querySelectorAll('[data-fit]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-fit]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.background.fit = btn.dataset.fit;
    drawCanvas();
  });
});

/* Background blur */
document.getElementById('bgBlurSlider').addEventListener('input', (e) => {
  state.background.blur = parseInt(e.target.value);
  document.getElementById('bgBlurValue').textContent = e.target.value + 'px';
  drawCanvas();
});

/* ══════════════════════════════════════════════════
   LOGO ADJUSTMENT SLIDERS
   ══════════════════════════════════════════════════ */

document.getElementById('scaleSlider').addEventListener('input', (e) => {
  state.logo.scale = parseInt(e.target.value) / 100;
  document.getElementById('scaleValue').textContent = e.target.value + '%';
  drawCanvas();
});

document.getElementById('rotateSlider').addEventListener('input', (e) => {
  state.logo.rotation = parseInt(e.target.value);
  document.getElementById('rotateValue').textContent = e.target.value + '°';
  drawCanvas();
});

document.getElementById('opacitySlider').addEventListener('input', (e) => {
  state.logo.opacity = parseInt(e.target.value) / 100;
  document.getElementById('opacityValue').textContent = e.target.value + '%';
  drawCanvas();
});

function updateSliderDisplays() {
  document.getElementById('scaleValue').textContent  = Math.round(state.logo.scale * 100) + '%';
  document.getElementById('rotateValue').textContent = state.logo.rotation + '°';
  document.getElementById('opacityValue').textContent = Math.round(state.logo.opacity * 100) + '%';
}

/* ── Quick action buttons ── */
document.getElementById('btnFlipH').addEventListener('click', () => {
  // Flip horizontally by reflecting on a temp canvas
  const img = state.logo.image;
  if (!img) return;
  const oc = document.createElement('canvas');
  oc.width = img.naturalWidth; oc.height = img.naturalHeight;
  const oc2 = oc.getContext('2d');
  oc2.scale(-1, 1);
  oc2.drawImage(img, -img.naturalWidth, 0);
  const flipped = new Image();
  flipped.onload = () => { state.logo.image = flipped; drawCanvas(); };
  flipped.src = oc.toDataURL();
});

document.getElementById('btnCenter').addEventListener('click', () => {
  if (!state.logo.image) return;
  placeLogo();
  drawCanvas();
  showToast('Logo centered', 'info');
});

document.getElementById('btnResetLogo').addEventListener('click', () => {
  if (!state.logo.image) return;
  state.logo.scale    = 1;
  state.logo.rotation = 0;
  state.logo.opacity  = 1;
  placeLogo();
  document.getElementById('scaleSlider').value   = 100;
  document.getElementById('rotateSlider').value  = 0;
  document.getElementById('opacitySlider').value = 100;
  updateSliderDisplays();
  drawCanvas();
  showToast('Logo reset', 'info');
});

document.getElementById('btnRemoveLogo').addEventListener('click', () => {
  removeLogo();
});

/* ══════════════════════════════════════════════════
   DRAG & DROP — Mouse + Touch
   ══════════════════════════════════════════════════ */

/** Convert a mouse/touch event to canvas-relative coordinates */
function getCanvasPos(e) {
  const rect  = canvas.getBoundingClientRect();
  const scaleX = canvas.width  / rect.width;
  const scaleY = canvas.height / rect.height;
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (clientX - rect.left)  * scaleX,
    y: (clientY - rect.top)   * scaleY,
  };
}

/** Check if point (px, py) is within the rendered logo bounding box */
function isOverLogo(px, py) {
  if (!state.logo.image) return false;
  const baseW = getAutoLogoSize();
  const dw    = baseW * state.logo.scale;
  const dh    = (state.logo.image.naturalHeight / state.logo.image.naturalWidth) * dw;
  // Simple AABB test (ignoring rotation for simplicity; good enough for UX)
  const half  = Math.max(dw, dh) / 2;
  return Math.abs(px - state.logo.x) < half && Math.abs(py - state.logo.y) < half;
}

canvas.addEventListener('mousedown', startDrag);
canvas.addEventListener('touchstart', startDrag, { passive: false });

function startDrag(e) {
  e.preventDefault();
  const pos = getCanvasPos(e);
  if (!isOverLogo(pos.x, pos.y)) return;
  state.drag.active = true;
  state.drag.startX = pos.x;
  state.drag.startY = pos.y;
  state.drag.origX  = state.logo.x;
  state.drag.origY  = state.logo.y;
  canvas.classList.add('dragging');
}

window.addEventListener('mousemove', onDrag);
window.addEventListener('touchmove', onDrag, { passive: false });

function onDrag(e) {
  if (!state.drag.active) {
    // Hover feedback
    if (e.type === 'mousemove') {
      const pos = getCanvasPos(e);
      canvas.classList.toggle('hovering', isOverLogo(pos.x, pos.y));
    }
    return;
  }
  e.preventDefault();
  const pos = getCanvasPos(e);
  state.logo.x = state.drag.origX + (pos.x - state.drag.startX);
  state.logo.y = state.drag.origY + (pos.y - state.drag.startY);
  // Clamp to canvas
  state.logo.x = Math.max(0, Math.min(state.canvas.w, state.logo.x));
  state.logo.y = Math.max(0, Math.min(state.canvas.h, state.logo.y));
  drawCanvas();
}

window.addEventListener('mouseup', endDrag);
window.addEventListener('touchend', endDrag);

function endDrag() {
  state.drag.active = false;
  canvas.classList.remove('dragging');
}

/* ══════════════════════════════════════════════════
   REMOVE / CLEAR ACTIONS
   ══════════════════════════════════════════════════ */

document.getElementById('removeLogoBtn').addEventListener('click', removeLogo);
document.getElementById('removeMockupBtn').addEventListener('click', removeMockup);

function removeLogo() {
  state.logo.image = null;
  document.getElementById('logoPreview').classList.remove('visible');
  document.getElementById('removeLogoBtn').classList.remove('visible');
  document.getElementById('logoInput').value = '';
  updateStepDot('step-logo', false);
  drawCanvas();
}

function removeMockup() {
  state.mockup.image = null;
  document.getElementById('mockupPreview').classList.remove('visible');
  document.getElementById('removeMockupBtn').classList.remove('visible');
  document.getElementById('mockupInput').value = '';
  document.querySelectorAll('.sample-item').forEach(s => s.classList.remove('active'));
  updateStepDot('step-mockup', false);
  drawCanvas();
}

/* ══════════════════════════════════════════════════
   EXPORT / DOWNLOAD
   ══════════════════════════════════════════════════ */

document.getElementById('downloadBtn').addEventListener('click', exportImage);

function exportImage() {
  if (!state.mockup.image && !state.logo.image) {
    showToast('Nothing to export yet', 'error');
    return;
  }

  const btn = document.getElementById('downloadBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Generating…';

  // Render at 2× resolution for high quality
  const scale = 2;
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width  = state.canvas.w * scale;
  exportCanvas.height = state.canvas.h * scale;
  const ectx = exportCanvas.getContext('2d');
  ectx.scale(scale, scale);

  // Re-use current state to draw onto export canvas
  const origCtx  = ctx;
  // Swap context temporarily (simplified: just draw again)
  const saved = { w: state.canvas.w, h: state.canvas.h };

  // Draw at native scale into export canvas
  const oc  = exportCanvas;
  const oc2 = ectx;

  // Background
  if (state.background.type === 'color') {
    oc2.fillStyle = state.background.color;
    oc2.fillRect(0, 0, saved.w, saved.h);
  } else if (state.background.type === 'image' && state.background.image) {
    applyBackgroundExport(oc2, saved.w, saved.h);
  }
  // Mockup
  if (state.mockup.image) {
    const img = state.mockup.image;
    const s   = Math.min(saved.w / img.naturalWidth, saved.h / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    oc2.drawImage(img, (saved.w - dw) / 2, (saved.h - dh) / 2, dw, dh);
  }
  // Logo
  if (state.logo.image) {
    const logo  = state.logo;
    const baseW = getAutoLogoSize();
    const dw    = baseW * logo.scale;
    const dh    = (logo.image.naturalHeight / logo.image.naturalWidth) * dw;
    oc2.save();
    oc2.globalAlpha = logo.opacity;
    oc2.translate(logo.x, logo.y);
    oc2.rotate((logo.rotation * Math.PI) / 180);
    oc2.drawImage(logo.image, -dw / 2, -dh / 2, dw, dh);
    oc2.restore();
  }

  // Download
  const link = document.createElement('a');
  link.download = 'mockforge-export.png';
  link.href = oc.toDataURL('image/png');
  link.click();

  setTimeout(() => {
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-download"></i> Download PNG';
    showToast('Image downloaded ✓', 'success');
  }, 600);
}

function applyBackgroundExport(oc2, w, h) {
  const bg  = state.background;
  const img = bg.image;
  const iW  = img.naturalWidth, iH = img.naturalHeight;
  if (bg.blur > 0) oc2.filter = `blur(${bg.blur}px)`;
  if (bg.fit === 'cover') {
    const s = Math.max(w / iW, h / iH);
    oc2.drawImage(img, (w - iW * s) / 2, (h - iH * s) / 2, iW * s, iH * s);
  } else if (bg.fit === 'contain') {
    const s = Math.min(w / iW, h / iH);
    oc2.drawImage(img, (w - iW * s) / 2, (h - iH * s) / 2, iW * s, iH * s);
  } else {
    oc2.drawImage(img, (w - iW) / 2, (h - iH) / 2, iW, iH);
  }
  oc2.filter = 'none';
}

/* ══════════════════════════════════════════════════
   DRAG-TO-UPLOAD (desktop)
   ══════════════════════════════════════════════════ */

function setupDropZone(zoneId, inputId) {
  const zone  = document.getElementById(zoneId);
  const input = document.getElementById(inputId);

  zone.addEventListener('click', () => input.click());
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (!file) return;
    // Create a synthetic change event
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/* ══════════════════════════════════════════════════
   TOAST NOTIFICATIONS
   ══════════════════════════════════════════════════ */

const ICONS = { success: '✅', error: '❌', info: '💡' };

function showToast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast-msg ${type}`;
  toast.innerHTML = `<span>${ICONS[type]}</span> ${msg}`;
  container.appendChild(toast);
  setTimeout(() => { toast.style.opacity = '0'; toast.style.transition = 'opacity .3s'; setTimeout(() => toast.remove(), 300); }, 2800);
}

/* ══════════════════════════════════════════════════
   STEP DOTS
   ══════════════════════════════════════════════════ */

function updateStepDot(id, done) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('done', done);
}

/* ══════════════════════════════════════════════════
   KEYBOARD SHORTCUTS
   ══════════════════════════════════════════════════ */

document.addEventListener('keydown', (e) => {
  if (!state.logo.image) return;
  const step = e.shiftKey ? 10 : 2;
  switch (e.key) {
    case 'ArrowLeft':  state.logo.x -= step; break;
    case 'ArrowRight': state.logo.x += step; break;
    case 'ArrowUp':    state.logo.y -= step; break;
    case 'ArrowDown':  state.logo.y += step; break;
    case 'Delete': case 'Backspace': removeLogo(); return;
    default: return;
  }
  e.preventDefault();
  drawCanvas();
});

/* ══════════════════════════════════════════════════
   INIT
   ══════════════════════════════════════════════════ */

function init() {
  initSampleGrid();
  initSwatches();
  setupDropZone('logoDropZone', 'logoInput');
  setupDropZone('mockupDropZone', 'mockupInput');
  setupDropZone('bgImageDropZone', 'bgImageInput');
  drawCanvas(); // Draw empty state
}

document.addEventListener('DOMContentLoaded', init);
