// Controlador principal de la Pizarra Brain Board
document.addEventListener('DOMContentLoaded', () => {
  const canvasElement = document.getElementById('viewport-canvas');
  const engine = new CanvasEngine(canvasElement);
  window.engine = engine;

  // Escritorio real del usuario (OneDrive puede moverlo) para las tarjetas de carpeta con %DESKTOP%
  engine.knownFolders = {};
  (async () => {
    let desktop = null;
    try {
      desktop = await window.require('electron').ipcRenderer.invoke('get-desktop-path');
    } catch (e) {}
    if (!desktop) {
      try { desktop = window.require('path').join(window.require('os').homedir(), 'Desktop'); } catch (e) {}
    }
    if (desktop) {
      engine.knownFolders.desktop = desktop;
      engine.render();
    }
  })();

  // Elementos UI
  const boardTitleInput = document.getElementById('board-title');
  const saveStatusText = document.getElementById('save-status-text');

  // Ajuste responsivo automático del ancho del título según la longitud del texto
  function fitBoardTitleWidth() {
    if (!boardTitleInput) return;
    const text = boardTitleInput.value || boardTitleInput.placeholder || 'DEV / AI';
    let span = document.getElementById('board-title-measure-span');
    if (!span) {
      span = document.createElement('span');
      span.id = 'board-title-measure-span';
      span.style.cssText = 'position:absolute;visibility:hidden;height:0;overflow:hidden;white-space:pre;pointer-events:none;top:-9999px;left:-9999px;';
      document.body.appendChild(span);
    }
    const comp = window.getComputedStyle(boardTitleInput);
    span.style.fontSize = comp.fontSize || '14px';
    span.style.fontFamily = comp.fontFamily || '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    span.style.fontWeight = comp.fontWeight || '600';
    span.style.letterSpacing = comp.letterSpacing || 'normal';
    span.textContent = text;
    const measuredWidth = Math.ceil(span.getBoundingClientRect().width);
    // Margen amplio para evitar cualquier truncado o puntos suspensivos y dejar holgura al cursor
    const optimalWidth = Math.max(75, Math.min(420, measuredWidth + 36));
    boardTitleInput.style.width = `${optimalWidth}px`;
  }
  window.fitBoardTitleWidth = fitBoardTitleWidth;

  const propertiesBar = document.getElementById('properties-bar');
  const zoomLevelText = document.getElementById('zoom-level');
  const inlineEditor = document.getElementById('inline-text-editor');
  const assetsDrawer = document.getElementById('assets-drawer');
  const assetsContainer = document.getElementById('assets-container');
  const fileInput = document.getElementById('file-input');

  // Elementos de la barra flotante de herramientas
  const fontFamilySelect = document.getElementById('prop-font-family');
  const fontSizeInput = document.getElementById('prop-font-size');
  const btnFontSizeDec = document.getElementById('btn-font-size-dec');
  const btnFontSizeInc = document.getElementById('btn-font-size-inc');
  const btnBold = document.getElementById('btn-prop-bold');
  const btnItalic = document.getElementById('btn-prop-italic');
  const btnAlignLeft = document.getElementById('btn-align-left');
  const btnAlignCenter = document.getElementById('btn-align-center');
  const btnAlignRight = document.getElementById('btn-align-right');
  const btnTextColorTrigger = document.getElementById('btn-text-color-trigger');
  const textColorIndicator = document.getElementById('text-color-indicator');
  const textColorPopover = document.getElementById('text-color-popover');
  const btnFillColorTrigger = document.getElementById('btn-fill-color-trigger');
  const fillColorIndicator = document.getElementById('fill-color-indicator');
  const fillColorPopover = document.getElementById('fill-color-popover');
  const groupFillColor = document.getElementById('group-fill-color');
  const btnPropUrl = document.getElementById('btn-prop-url');
  const floatingItemUrlBadge = document.getElementById('floating-item-url-badge');
  const btnOpenFloatingUrl = document.getElementById('btn-open-floating-url');
  const floatingUrlDisplayText = document.getElementById('floating-url-display-text');
  const modalEditUrl = document.getElementById('modal-edit-url');
  const urlModalTitle = document.getElementById('url-modal-title');
  const inputItemUrl = document.getElementById('input-item-url');
  const btnRemoveUrl = document.getElementById('btn-remove-url');
  const btnCancelUrl = document.getElementById('btn-cancel-url');
  const btnSaveUrl = document.getElementById('btn-save-url');
  const btnCloseUrlModal = document.getElementById('btn-close-url-modal');
  let itemPendingUrlEdit = null;

  // Modal de propiedades del componente (Inspector JSON)
  const btnPropInspect = document.getElementById('btn-prop-inspect');
  const modalItemProperties = document.getElementById('modal-item-properties');
  const propModalBadge = document.getElementById('prop-modal-badge');
  const propModalId = document.getElementById('prop-modal-id');
  const statItemType = document.getElementById('stat-item-type');
  const statItemPos = document.getElementById('stat-item-pos');
  const statItemSize = document.getElementById('stat-item-size');
  const propItemJsonTextarea = document.getElementById('prop-item-json-textarea');
  const propModalErrorMsg = document.getElementById('prop-modal-error-msg');
  const btnCopyItemJson = document.getElementById('btn-copy-item-json');
  const btnCopyItemJsonLabel = document.getElementById('btn-copy-item-json-label');
  const iconCopyItemJson = document.getElementById('icon-copy-item-json');
  const btnClosePropertiesModal = document.getElementById('btn-close-properties-modal');
  const btnCloseProperties = document.getElementById('btn-close-properties');
  const btnApplyItemJson = document.getElementById('btn-apply-item-json');
  let itemPendingProperties = null;

  let activeEditingItem = null;

  // Evitar que el clic en la barra flotante desfoque el editor de texto
  propertiesBar?.addEventListener('mousedown', (e) => {
    if (e.target.tagName !== 'SELECT' && e.target.tagName !== 'INPUT') {
      e.preventDefault();
    }
  });

  // =========================================================================
  // GESTIÓN DE COLORES FAVORITOS Y SELECTOR DE COLOR ESTILO PHOTOSHOP
  // =========================================================================

  const DEFAULT_FAVORITE_COLORS = [
    '#1a1a1a', '#ffffff', '#475569', '#dc2626',
    '#d97706', '#16a34a', '#2563eb', '#9333ea',
    '#fff9b0', '#d5f692', '#cbf3f9', '#ffcce1',
    '#ffd6a5', '#e1d4f9', '#2d2d2d', '#bbcbd2'
  ];

  function getFavoriteColors() {
    try {
      const raw = localStorage.getItem('brainboard_favorite_colors');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Error al leer colores favoritos:', err);
    }
    return [...DEFAULT_FAVORITE_COLORS];
  }

  function saveFavoriteColors(colors) {
    try {
      localStorage.setItem('brainboard_favorite_colors', JSON.stringify(colors));
    } catch (err) {
      console.warn('Error al guardar colores favoritos:', err);
    }
  }

  function addFavoriteColor(hex) {
    if (!hex) return;
    const normalized = hex.trim().toLowerCase();
    const current = getFavoriteColors();
    const existingIndex = current.findIndex(c => c.toLowerCase() === normalized);
    if (existingIndex !== -1) {
      current.splice(existingIndex, 1);
    }
    current.push(normalized);
    saveFavoriteColors(current);
    renderColorPopovers();
  }

  function removeFavoriteColor(hex) {
    if (!hex) return;
    const normalized = hex.trim().toLowerCase();
    let current = getFavoriteColors();
    current = current.filter(c => c.toLowerCase() !== normalized);
    saveFavoriteColors(current);
    renderColorPopovers();
  }

  function applyColorToSelection(type, colorHex) {
    // Color de la pluma (desde el panel de la pluma): no toca la selección
    if (type === 'pen') {
      window.setPenColor?.(colorHex);
      return;
    }
    if (type === 'text') {
      if (textColorIndicator) textColorIndicator.style.backgroundColor = colorHex;
      if (engine.selectedItemIds.size > 0) {
        engine.saveSnapshot();
        // Un color elegido se respeta tal cual en los dos temas
        engine.items.forEach(it => {
          if (engine.selectedItemIds.has(it.id)) {
            it.textColor = colorHex;
            it.color = colorHex;
            it.textColorFixed = true;
          }
        });
        if (activeEditingItem) {
          activeEditingItem.textColor = colorHex;
          activeEditingItem.color = colorHex;
          activeEditingItem.textColorFixed = true;
          inlineEditor.style.color = colorHex;
          inlineEditor.style.caretColor = colorHex;
        }
        engine.render();
        autoSaveBoard();
      }
    } else if (type === 'fill') {
      // colorHex null = "Sin color": formas, textos y marcos quedan sin relleno (las notas adhesivas siempre llevan color)
      setFillColorIndicator(colorHex || 'transparent');
      if (engine.selectedItemIds.size > 0) {
        engine.saveSnapshot();
        engine.items.forEach(it => {
          if (engine.selectedItemIds.has(it.id)) {
            if (it.type === 'sticky_note') {
              if (colorHex) it.color = colorHex;
            } else if (it.type === 'shape' || it.type === 'text' || it.type === 'frame') {
              it.fillColor = colorHex || 'transparent';
              it.fillColorFixed = true;
            }
          }
        });
        engine.render();
        autoSaveBoard();
      }
    }
  }

  function setFillColorIndicator(color) {
    if (!fillColorIndicator) return;
    const isNone = !color || color === 'transparent';
    fillColorIndicator.classList.toggle('is-none', isNone);
    fillColorIndicator.style.backgroundColor = isNone ? 'transparent' : color;
  }

  function renderColorPopovers() {
    const favorites = getFavoriteColors();

    function populatePopover(popover, targetMode) {
      if (!popover) return;
      popover.innerHTML = '';

      // Encabezado informativo: "Click derecho para Eliminar"
      const header = document.createElement('div');
      header.className = 'color-palette-header';
      header.textContent = 'Click derecho para Eliminar';
      popover.appendChild(header);

      // Grid de colores favoritos
      const grid = document.createElement('div');
      grid.className = 'color-palette-grid';

      // Relleno: primera muestra "Sin color" para quitarlo
      if (targetMode === 'fill') {
        const none = document.createElement('div');
        none.className = 'color-swatch color-swatch-none';
        none.title = 'Sin color (quitar el relleno)';
        none.addEventListener('click', (e) => {
          e.stopPropagation();
          applyColorToSelection('fill', null);
          popover.classList.remove('visible');
        });
        none.addEventListener('contextmenu', (e) => e.preventDefault());
        grid.appendChild(none);
      }

      favorites.forEach(col => {
        const swatch = document.createElement('div');
        swatch.className = 'color-swatch';
        swatch.style.backgroundColor = col;
        swatch.title = `${col} (Click derecho para eliminar)`;

        // Clic izquierdo: seleccionar y aplicar color
        swatch.addEventListener('click', (e) => {
          e.stopPropagation();
          applyColorToSelection(targetMode, col);
          popover.classList.remove('visible');
        });

        // Clic derecho: eliminar color de favoritos
        swatch.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          removeFavoriteColor(col);
        });

        grid.appendChild(swatch);
      });

      // Botón "+" para abrir el selector de color avanzado estilo Photoshop
      const addBtn = document.createElement('div');
      addBtn.className = 'color-swatch-add';
      addBtn.textContent = '+';
      addBtn.title = 'Añadir color a favoritos';
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.remove('visible');
        const currentColor = targetMode === 'text'
          ? (textColorIndicator?.style.backgroundColor || '#1a1a1a')
          : (fillColorIndicator?.style.backgroundColor || '#fff9b0');
        openPhotoshopColorPicker(targetMode, currentColor);
      });
      grid.appendChild(addBtn);

      popover.appendChild(grid);
    }

    populatePopover(textColorPopover, 'text');
    populatePopover(fillColorPopover, 'fill');
    window.renderPenOptions?.();
  }

  // --- Funciones de Conversión de Color HSV / RGB / HEX ---
  function parseColorToRgb(str) {
    if (!str) return [255, 255, 255];
    str = String(str).trim();
    if (str.startsWith('rgb')) {
      const match = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
      if (match) {
        return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
      }
    }
    let hex = str.replace('#', '');
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    if (hex.length === 6) {
      const num = parseInt(hex, 16);
      if (!isNaN(num)) {
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      }
    }
    return [255, 255, 255];
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(x => {
      const hex = Math.max(0, Math.min(255, Math.round(x))).toString(16);
      return hex.length === 1 ? '0' + hex : hex;
    }).join('');
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    const s = max === 0 ? 0 : d / max;
    const v = max;

    if (max !== min) {
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h *= 60;
    }
    return [h, s, v];
  }

  function hsvToRgb(h, s, v) {
    const c = v * s;
    const hp = ((h % 360) + 360) % 360 / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    let r = 0, g = 0, b = 0;
    if (hp >= 0 && hp < 1) { r = c; g = x; b = 0; }
    else if (hp >= 1 && hp < 2) { r = x; g = c; b = 0; }
    else if (hp >= 2 && hp < 3) { r = 0; g = c; b = x; }
    else if (hp >= 3 && hp < 4) { r = 0; g = x; b = c; }
    else if (hp >= 4 && hp < 5) { r = x; g = 0; b = c; }
    else if (hp >= 5 && hp < 6) { r = c; g = 0; b = x; }
    const m = v - c;
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255)
    ];
  }

  // --- Controlador del Selector de Color estilo Photoshop (Modo Saturación) ---
  const psColorPickerModal = document.getElementById('ps-color-picker-modal');
  const psPickerBtnClose = document.getElementById('ps-picker-btn-close');
  const psPicker2DContainer = document.getElementById('ps-picker-2d-container');
  const psPickerCanvas2D = document.getElementById('ps-picker-canvas-2d');
  const psPickerCursor2D = document.getElementById('ps-picker-cursor-2d');
  const psPickerSliderWrapper = document.getElementById('ps-picker-slider-wrapper');
  const psPickerCanvasSat = document.getElementById('ps-picker-canvas-sat');
  const psPickerArrowLeft = document.getElementById('ps-picker-slider-arrow-left');
  const psPickerArrowRight = document.getElementById('ps-picker-slider-arrow-right');
  const psPickerPreviewNew = document.getElementById('ps-picker-preview-new');
  const psPickerPreviewCurrent = document.getElementById('ps-picker-preview-current');
  const psPickerHexInput = document.getElementById('ps-picker-hex-input');
  const psPickerBtnApply = document.getElementById('ps-picker-btn-apply');
  const psPickerBtnCancel = document.getElementById('ps-picker-btn-cancel');
  const psPickerBtnEyedropper = document.getElementById('ps-picker-btn-eyedropper');

  const pickerState = {
    h: 0,
    s: 1,
    v: 1,
    initialHex: '#FFFFFF',
    currentHex: '#FFFFFF',
    mode: 'text'
  };

  function draw2DCanvas(canvas, s) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(256, 256);
    const data = new Uint32Array(imgData.data.buffer);

    const baseR = new Float32Array(256);
    const baseG = new Float32Array(256);
    const baseB = new Float32Array(256);

    for (let x = 0; x < 256; x++) {
      const h = (x / 256) * 360;
      const [r, g, b] = hsvToRgb(h, s, 1.0);
      baseR[x] = r;
      baseG[x] = g;
      baseB[x] = b;
    }

    for (let y = 0; y < 256; y++) {
      const v = (255 - y) / 255;
      const rowOffset = y * 256;
      for (let x = 0; x < 256; x++) {
        const r = (baseR[x] * v) | 0;
        const g = (baseG[x] * v) | 0;
        const b = (baseB[x] * v) | 0;
        data[rowOffset + x] = (255 << 24) | (b << 16) | (g << 8) | r;
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  function drawSatSlider(canvas, h, v) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    const [rTop, gTop, bTop] = hsvToRgb(h, 1.0, v);
    const [rBot, gBot, bBot] = hsvToRgb(h, 0.0, v);
    grad.addColorStop(0, `rgb(${rTop},${gTop},${bTop})`);
    grad.addColorStop(1, `rgb(${rBot},${gBot},${bBot})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 22, 256);
  }

  function updatePickerUI(update2D = true, updateSat = true, updateHex = true) {
    const [r, g, b] = hsvToRgb(pickerState.h, pickerState.s, pickerState.v);
    const hex = rgbToHex(r, g, b).toUpperCase();
    pickerState.currentHex = hex;

    // Actualizar posición de cursor 2D
    const curX = Math.round((pickerState.h / 360) * 256);
    const curY = Math.round((1.0 - pickerState.v) * 256);
    if (psPickerCursor2D) {
      psPickerCursor2D.style.left = `${Math.max(0, Math.min(256, curX))}px`;
      psPickerCursor2D.style.top = `${Math.max(0, Math.min(256, curY))}px`;
    }

    // Actualizar punteros de la barra de saturación
    const arrowY = Math.round((1.0 - pickerState.s) * 256);
    if (psPickerArrowLeft) psPickerArrowLeft.style.top = `${Math.max(0, Math.min(256, arrowY))}px`;
    if (psPickerArrowRight) psPickerArrowRight.style.top = `${Math.max(0, Math.min(256, arrowY))}px`;

    // Muestra de color nuevo
    if (psPickerPreviewNew) psPickerPreviewNew.style.backgroundColor = hex;

    // Campo de texto hexadecimal
    if (updateHex && psPickerHexInput && document.activeElement !== psPickerHexInput) {
      psPickerHexInput.value = hex.replace('#', '');
    }

    // Redibujar lienzos según corresponda
    if (update2D && psPickerCanvas2D) {
      draw2DCanvas(psPickerCanvas2D, pickerState.s);
    }
    if (updateSat && psPickerCanvasSat) {
      drawSatSlider(psPickerCanvasSat, pickerState.h, pickerState.v);
    }
  }

  // Interacción de arrastre en el lienzo 2D
  if (psPicker2DContainer) {
    psPicker2DContainer.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { psPicker2DContainer.setPointerCapture(e.pointerId); } catch (_) {}
      function handlePointer(ev) {
        const rect = psPicker2DContainer.getBoundingClientRect();
        const x = Math.max(0, Math.min(255, ev.clientX - rect.left));
        const y = Math.max(0, Math.min(255, ev.clientY - rect.top));
        pickerState.h = (x / 256) * 360;
        pickerState.v = 1.0 - (y / 256);
        updatePickerUI(false, true, true);
      }
      handlePointer(e);

      const onPointerMove = (ev) => handlePointer(ev);
      const onPointerUp = (ev) => {
        try { psPicker2DContainer.releasePointerCapture(ev.pointerId); } catch (_) {}
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    });
  }

  // Interacción de arrastre en el deslizador de Saturación
  if (psPickerSliderWrapper) {
    psPickerSliderWrapper.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { psPickerSliderWrapper.setPointerCapture(e.pointerId); } catch (_) {}
      function handlePointer(ev) {
        const rect = psPickerSliderWrapper.getBoundingClientRect();
        const y = Math.max(0, Math.min(255, ev.clientY - rect.top));
        pickerState.s = Math.max(0, Math.min(1, 1.0 - (y / 256)));
        updatePickerUI(true, false, true);
      }
      handlePointer(e);

      const onPointerMove = (ev) => handlePointer(ev);
      const onPointerUp = (ev) => {
        try { psPickerSliderWrapper.releasePointerCapture(ev.pointerId); } catch (_) {}
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    });
  }

  // Entrada de texto Hexadecimal
  psPickerHexInput?.addEventListener('input', () => {
    let val = psPickerHexInput.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
    psPickerHexInput.value = val.toUpperCase();
    if (val.length === 6) {
      const [r, g, b] = parseColorToRgb('#' + val);
      const [h, s, v] = rgbToHsv(r, g, b);
      pickerState.h = h;
      pickerState.s = s;
      pickerState.v = v;
      updatePickerUI(true, true, false);
    }
  });

  // Clic en color "Actual" para restaurar color original
  psPickerPreviewCurrent?.addEventListener('click', () => {
    const [r, g, b] = parseColorToRgb(pickerState.initialHex);
    const [h, s, v] = rgbToHsv(r, g, b);
    pickerState.h = h;
    pickerState.s = s;
    pickerState.v = v;
    updatePickerUI(true, true, true);
  });

  function closePhotoshopColorPicker() {
    if (psColorPickerModal) psColorPickerModal.style.display = 'none';
  }

  function openPhotoshopColorPicker(mode, initialColor) {
    pickerState.mode = mode;
    const [r, g, b] = parseColorToRgb(initialColor);
    const [h, s, v] = rgbToHsv(r, g, b);
    pickerState.h = h;
    pickerState.s = s;
    pickerState.v = v;
    const initialHex = rgbToHex(r, g, b).toUpperCase();
    pickerState.initialHex = initialHex;
    pickerState.currentHex = initialHex;

    if (psPickerPreviewCurrent) {
      psPickerPreviewCurrent.style.backgroundColor = initialHex;
      psPickerPreviewCurrent.title = `Color anterior: ${initialHex} (Click para restaurar)`;
    }

    // Resetear posición de la ventana centrada si fue movida
    const win = document.querySelector('.ps-picker-window');
    if (win) {
      win.style.position = '';
      win.style.left = '';
      win.style.top = '';
      win.style.margin = '';
    }

    updatePickerUI(true, true, true);
    if (psColorPickerModal) psColorPickerModal.style.display = 'flex';
  }

  // Botón "Añadir a favoritos"
  psPickerBtnApply?.addEventListener('click', () => {
    const hex = pickerState.currentHex;
    addFavoriteColor(hex);
    applyColorToSelection(pickerState.mode, hex);
    closePhotoshopColorPicker();
  });

  // Función para activar el Cuentagotas (Soporte multipantalla completo)
  async function activateEyedropper() {
    try {
      if (psPickerBtnEyedropper) psPickerBtnEyedropper.classList.add('active');

      // Ocultar completamente la ventana del selector para que el tablero se vea 100% limpio y no bloquee clics
      if (psColorPickerModal) psColorPickerModal.style.display = 'none';

      // Esperar un frame para asegurar que el renderizador oculte el modal antes de la foto de pantalla
      await new Promise(r => setTimeout(r, 60));

      let pickedHex = null;

      // 1. Usar el capturador multipantalla nativo de Electron si está disponible
      const bridgeApi = window.brainBoard || window.miro;
      if (bridgeApi && typeof bridgeApi.pickScreenColor === 'function') {
        pickedHex = await bridgeApi.pickScreenColor();
      } else if (window.EyeDropper) {
        // Fallback a la API de Chromium si no estuviera disponible el puente
        const eyeDropper = new window.EyeDropper();
        const result = await eyeDropper.open();
        if (result && result.sRGBHex) {
          pickedHex = result.sRGBHex;
        }
      } else {
        alert('La herramienta Cuentagotas no está disponible en este entorno.');
        return;
      }

      if (pickedHex) {
        pickedHex = pickedHex.toUpperCase();
        pickerState.currentHex = pickedHex;
        const [r, g, b] = parseColorToRgb(pickedHex);
        const [h, s, v] = rgbToHsv(r, g, b);
        pickerState.h = h;
        pickerState.s = s;
        pickerState.v = v;
        updatePickerUI(true, true, true);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.warn('Error al usar el cuentagotas:', err);
      }
    } finally {
      if (psColorPickerModal) {
        psColorPickerModal.style.display = 'flex';
        psColorPickerModal.style.visibility = '';
      }
      if (psPickerBtnEyedropper) psPickerBtnEyedropper.classList.remove('active');
    }
  }

  // Listener para el botón Cuentagotas
  psPickerBtnEyedropper?.addEventListener('click', (e) => {
    e.stopPropagation();
    activateEyedropper();
  });

  // Botón "Cancelar" y botón de cerrar "✕"
  psPickerBtnCancel?.addEventListener('click', closePhotoshopColorPicker);
  psPickerBtnClose?.addEventListener('click', closePhotoshopColorPicker);

  // Cerrar al hacer clic en el backdrop fuera de la ventana
  psColorPickerModal?.addEventListener('click', (e) => {
    if (e.target === psColorPickerModal) {
      closePhotoshopColorPicker();
    }
  });

  // Cerrar con Escape o activar cuentagotas con 'I' cuando el modal está abierto
  window.addEventListener('keydown', (e) => {
    if (psColorPickerModal && psColorPickerModal.style.display !== 'none') {
      if (e.key === 'Escape') {
        closePhotoshopColorPicker();
      } else if ((e.key === 'i' || e.key === 'I') && document.activeElement !== psPickerHexInput) {
        e.preventDefault();
        activateEyedropper();
      }
    }
  });

  // Soporte para arrastrar la ventana modal del selector desde su barra de título
  const psPickerTitlebar = document.querySelector('.ps-picker-titlebar');
  const psPickerWindow = document.querySelector('.ps-picker-window');
  let isDraggingModal = false;
  let modalDragOffsetX = 0, modalDragOffsetY = 0;

  if (psPickerTitlebar && psPickerWindow) {
    psPickerTitlebar.style.cursor = 'move';
    psPickerTitlebar.addEventListener('mousedown', (e) => {
      if (e.target.id === 'ps-picker-btn-close') return;
      isDraggingModal = true;
      const rect = psPickerWindow.getBoundingClientRect();
      modalDragOffsetX = e.clientX - rect.left;
      modalDragOffsetY = e.clientY - rect.top;

      psPickerWindow.style.position = 'fixed';
      psPickerWindow.style.left = `${rect.left}px`;
      psPickerWindow.style.top = `${rect.top}px`;
      psPickerWindow.style.margin = '0';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDraggingModal) return;
      let newX = e.clientX - modalDragOffsetX;
      let newY = e.clientY - modalDragOffsetY;
      newX = Math.max(10, Math.min(window.innerWidth - psPickerWindow.offsetWidth - 10, newX));
      newY = Math.max(10, Math.min(window.innerHeight - psPickerWindow.offsetHeight - 10, newY));
      psPickerWindow.style.left = `${newX}px`;
      psPickerWindow.style.top = `${newY}px`;
    });

    window.addEventListener('mouseup', () => {
      isDraggingModal = false;
    });
  }

  // Inicializar popovers de color
  renderColorPopovers();

  // Toggles de popovers
  btnTextColorTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    textColorPopover?.classList.toggle('visible');
    fillColorPopover?.classList.remove('visible');
  });

  btnFillColorTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    fillColorPopover?.classList.toggle('visible');
    textColorPopover?.classList.remove('visible');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.color-dropdown-group')) {
      textColorPopover?.classList.remove('visible');
      fillColorPopover?.classList.remove('visible');
    }
  });

  // Acciones tipográficas en la barra de propiedades
  function updateFontSize(newSize) {
    newSize = Math.max(8, Math.min(140, parseInt(newSize) || 14));
    if (fontSizeInput) fontSizeInput.value = newSize;
    if (engine.selectedItemIds.size > 0) {
      engine.saveSnapshot();
      engine.items.forEach(it => {
        if (engine.selectedItemIds.has(it.id)) {
          it.fontSize = newSize;
        }
      });
      if (activeEditingItem) {
        activeEditingItem.fontSize = newSize;
        inlineEditor.style.fontSize = `${newSize * engine.camera.zoom}px`;
      }
      engine.render();
      autoSaveBoard();
    }
  }

  btnFontSizeDec?.addEventListener('click', () => {
    updateFontSize((parseInt(fontSizeInput?.value) || 14) - 2);
  });
  btnFontSizeInc?.addEventListener('click', () => {
    updateFontSize((parseInt(fontSizeInput?.value) || 14) + 2);
  });
  fontSizeInput?.addEventListener('change', () => {
    updateFontSize(fontSizeInput.value);
  });

  fontFamilySelect?.addEventListener('change', () => {
    const font = fontFamilySelect.value;
    if (engine.selectedItemIds.size > 0) {
      engine.saveSnapshot();
      engine.items.forEach(it => {
        if (engine.selectedItemIds.has(it.id)) {
          it.fontFamily = font;
        }
      });
      if (activeEditingItem) {
        activeEditingItem.fontFamily = font;
        inlineEditor.style.fontFamily = font;
      }
      engine.render();
      autoSaveBoard();
    }
  });

  btnBold?.addEventListener('click', () => {
    const wasBold = btnBold.classList.contains('active');
    const isBold = !wasBold;
    btnBold.classList.toggle('active', isBold);
    if (engine.selectedItemIds.size > 0) {
      engine.saveSnapshot();
      engine.items.forEach(it => {
        if (engine.selectedItemIds.has(it.id)) {
          it.isBold = isBold;
        }
      });
      if (activeEditingItem) {
        activeEditingItem.isBold = isBold;
        inlineEditor.style.fontWeight = isBold ? '700' : '400';
      }
      engine.render();
      autoSaveBoard();
    }
  });

  btnItalic?.addEventListener('click', () => {
    const wasItalic = btnItalic.classList.contains('active');
    const isItalic = !wasItalic;
    btnItalic.classList.toggle('active', isItalic);
    if (engine.selectedItemIds.size > 0) {
      engine.saveSnapshot();
      engine.items.forEach(it => {
        if (engine.selectedItemIds.has(it.id)) {
          it.isItalic = isItalic;
        }
      });
      if (activeEditingItem) {
        activeEditingItem.isItalic = isItalic;
        inlineEditor.style.fontStyle = isItalic ? 'italic' : 'normal';
      }
      engine.render();
      autoSaveBoard();
    }
  });

  function setAlignment(align) {
    btnAlignLeft?.classList.toggle('active', align === 'left');
    btnAlignCenter?.classList.toggle('active', align === 'center');
    btnAlignRight?.classList.toggle('active', align === 'right');
    if (engine.selectedItemIds.size > 0) {
      engine.saveSnapshot();
      engine.items.forEach(it => {
        if (engine.selectedItemIds.has(it.id)) {
          it.textAlign = align;
        }
      });
      if (activeEditingItem) {
        activeEditingItem.textAlign = align;
        inlineEditor.style.textAlign = align;
      }
      engine.render();
      autoSaveBoard();
    }
  }

  btnAlignLeft?.addEventListener('click', () => setAlignment('left'));
  btnAlignCenter?.addEventListener('click', () => setAlignment('center'));
  btnAlignRight?.addEventListener('click', () => setAlignment('right'));

  // Posicionar la barra flotante encima del elemento seleccionado
  function updatePropertiesBarPosition() {
    if (engine.selectedItemIds.size === 0) {
      propertiesBar?.classList.remove('visible');
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    engine.items.forEach(it => {
      if (engine.selectedItemIds.has(it.id)) {
        let bx = it.x, by = it.y, bw = it.width || 100, bh = it.height || 40;
        if (it.type === 'connector' && it.start && it.end) {
          bx = Math.min(it.start.x, it.end.x);
          by = Math.min(it.start.y, it.end.y);
          bw = Math.max(Math.abs(it.end.x - it.start.x), 20);
          bh = Math.max(Math.abs(it.end.y - it.start.y), 20);
        }
        minX = Math.min(minX, bx);
        minY = Math.min(minY, by);
        maxX = Math.max(maxX, bx + bw);
        maxY = Math.max(maxY, by + bh);
      }
    });

    if (!isFinite(minX)) return;

    const screenTopLeft = engine.worldToScreen(minX, minY);
    const screenBottomRight = engine.worldToScreen(maxX, maxY);

    const barW = propertiesBar.offsetWidth || 440;
    const barH = propertiesBar.offsetHeight || 42;

    const centerX = (screenTopLeft.x + screenBottomRight.x) / 2;
    let left = centerX - barW / 2;
    let top = screenTopLeft.y - barH - 12;

    // Si se desborda por arriba de la pantalla, ponerla debajo del elemento
    if (top < 65) {
      top = screenBottomRight.y + 12;
    }

    // Mantener dentro de los bordes laterales
    const pad = 16;
    left = Math.max(pad, Math.min(window.innerWidth - barW - pad, left));

    propertiesBar.style.left = `${left}px`;
    propertiesBar.style.top = `${top}px`;
    propertiesBar.style.bottom = 'auto';
    propertiesBar.style.transform = 'none';
    propertiesBar.classList.add('visible');

    // El menú de alinear se abre hacia arriba si la barra queda abajo del todo
    const alignPopover = document.getElementById('align-objects-popover');
    if (alignPopover) alignPopover.classList.toggle('open-up', top + barH + 190 > window.innerHeight);
  }

  // Sincronizar controles de la barra de propiedades con el elemento actual
  function syncPropertiesBarWithSelection() {
    const selectedItems = engine.items.filter(it => engine.selectedItemIds.has(it.id));
    if (selectedItems.length === 0) {
      propertiesBar?.classList.remove('visible');
      textColorPopover?.classList.remove('visible');
      fillColorPopover?.classList.remove('visible');
      return;
    }

    const first = selectedItems[0];

    // Familia tipográfica
    if (fontFamilySelect) {
      fontFamilySelect.value = first.fontFamily || (first.type === 'code' ? 'monospace' : 'OpenSans');
    }

    // Tamaño de fuente
    if (fontSizeInput) {
      const defaultSize = first.type === 'shape' ? (first.height >= 50 && first.text?.length <= 10 ? 22 : 14) : 15;
      fontSizeInput.value = first.fontSize || defaultSize;
    }

    // Negrita
    if (btnBold) {
      const isBold = first.isBold !== undefined ? Boolean(first.isBold) : Boolean(first.fillColor || (first.fontSize || 15) >= 24);
      btnBold.classList.toggle('active', isBold);
    }

    // Cursiva
    if (btnItalic) {
      btnItalic.classList.toggle('active', Boolean(first.isItalic));
    }

    // Alineación
    const align = first.textAlign || (first.type === 'shape' || first.type === 'sticky_note' || (first.fillColor && first.fillColor !== 'transparent' && (!first.text || !first.text.includes('\n'))) ? 'center' : 'left');
    btnAlignLeft?.classList.toggle('active', align === 'left');
    btnAlignCenter?.classList.toggle('active', align === 'center');
    btnAlignRight?.classList.toggle('active', align === 'right');

    // Indicadores de color
    if (textColorIndicator) {
      let tColor = first.textColor;
      if (!tColor) {
        if (first.type === 'sticky_note') tColor = '#1a1a1a';
        else if (first.fillColor === '#2d2d2d' || first.fillColor === '#40414c' || first.fillColor === '#1a1a1a') tColor = '#ffffff';
        else tColor = first.color || '#1a1a1a';
      }
      textColorIndicator.style.backgroundColor = tColor;
    }
    if (fillColorIndicator) {
      // Un texto sin fondo también cuenta como "sin color"
      const fill = first.type === 'sticky_note' ? (first.color || '#fff9b0')
        : first.type === 'text' ? (first.fillColor || 'transparent')
        : (first.fillColor || (first.type === 'frame' ? '#bbcbd2' : '#ffffff'));
      setFillColorIndicator(fill);
    }

    if (groupFillColor) {
      groupFillColor.style.display = (first.type === 'image' || first.type === 'pen' || first.type === 'connector') ? 'none' : 'flex';
    }

    // Control de opción Añadir / Editar URL
    const isImage = (first.type === 'image');
    const canHaveUrl = (first.type === 'text' || first.type === 'sticky_note' || first.type === 'image' || first.type === 'shape' || first.type === 'embed');

    if (btnPropUrl) {
      btnPropUrl.style.display = canHaveUrl ? 'inline-flex' : 'none';
      const itemUrl = extractUrlFromItem(first);
      const hasUrl = Boolean(itemUrl);
      btnPropUrl.classList.toggle('active', hasUrl);
      btnPropUrl.title = hasUrl ? `Editar URL (${itemUrl})` : 'Añadir URL';
    }

    // Adaptar la barra flotante si el elemento seleccionado es una imagen
    const fontFamGroup = propertiesBar?.querySelector('.font-family-group');
    const fontSizeGroup = propertiesBar?.querySelector('.font-size-group');
    const textStyleGroup = propertiesBar?.querySelector('.text-style-group');
    const alignGroup = propertiesBar?.querySelector('.align-group');
    const textColorGroup = propertiesBar?.querySelector('.color-dropdown-group');

    // Imágenes, tarjetas de carpeta y textos desplegables no tienen controles de formato de texto
    // Un trazo de pluma solo conserva el color (el del texto se aplica a la línea)
    const isPen = first.type === 'pen';
    const noTextControls = isImage || isPen || first.type === 'folder' || first.type === 'spoiler';
    if (fontFamGroup) fontFamGroup.style.display = noTextControls ? 'none' : 'flex';
    if (fontSizeGroup) fontSizeGroup.style.display = noTextControls ? 'none' : 'flex';
    if (textStyleGroup) textStyleGroup.style.display = noTextControls ? 'none' : 'flex';
    if (alignGroup) alignGroup.style.display = noTextControls ? 'none' : 'flex';
    if (textColorGroup) textColorGroup.style.display = (noTextControls && !isPen) ? 'none' : 'flex';
    if (groupFillColor && (first.type === 'folder' || first.type === 'spoiler')) groupFillColor.style.display = 'none';

    // "Marcar como revisado": con el Mapa de Frescura activo o si hay algo antiguo (>6 meses) seleccionado
    const markReviewedBtn = document.getElementById('btn-prop-mark-reviewed');
    if (markReviewedBtn) {
      const reviewable = getReviewTargetsFromSelection();
      const hasStale = reviewable.some(it => engine.getItemFreshnessInfo(it).tier === 'obsolete');
      markReviewedBtn.style.display = reviewable.length > 0 && (engine.freshnessMapMode || hasStale) ? 'inline-flex' : 'none';
    }

    // Alinear y distribuir solo tiene sentido con varios elementos
    const alignObjectsGroup = document.getElementById('group-align-objects');
    if (alignObjectsGroup) {
      const canAlign = getAlignTargetsFromSelection().length >= 2;
      alignObjectsGroup.style.display = canAlign ? 'flex' : 'none';
      if (!canAlign) document.getElementById('align-objects-popover')?.classList.remove('visible');
    }

    syncImageLinkButtons();
    syncShareFrameButton();
    hideOrphanPropertiesDividers();
    updatePropertiesBarPosition();
  }

  // =========================================================
  // GRUPOS: «Unir» y «Separar» cualquier selección, y «Añadir imagen» a una tarjeta de enlace
  // =========================================================
  const btnPropAddImage = document.getElementById('btn-prop-add-image');
  const btnPropLinkImage = document.getElementById('btn-prop-link-image');
  const attachImageInput = document.getElementById('attach-image-input');

  // Qué permite la selección: 'link' (unir), 'unlink' (separar) o null
  function getGroupAction() {
    const selected = engine.items.filter(it => engine.selectedItemIds.has(it.id) && engine.canJoinGroup(it));
    if (selected.length >= 2) {
      const first = selected[0];
      const allTogether = engine.isInGroup(first) && selected.every(it => it.linkGroup === first.linkGroup);
      return { selected, action: allTogether ? 'unlink' : 'link' };
    }
    if (selected.length === 1 && engine.isInGroup(selected[0])) return { selected, action: 'unlink' };
    return { selected, action: null };
  }

  function syncImageLinkButtons() {
    // Se buscan aquí (no con las constantes de arriba): la barra puede sincronizarse antes de que se definan
    const addBtn = document.getElementById('btn-prop-add-image');
    const linkBtn = document.getElementById('btn-prop-link-image');
    const linkLabel = document.getElementById('btn-prop-link-image-label');
    const { action } = getGroupAction();
    if (addBtn) addBtn.style.display = getSelectedLinkCard() ? 'inline-flex' : 'none';
    const captionBtn = document.getElementById('btn-prop-ai-caption');
    if (captionBtn) captionBtn.style.display = getSelectedLinkCard() ? 'inline-flex' : 'none';
    if (linkBtn) {
      linkBtn.style.display = action ? 'inline-flex' : 'none';
      if (linkLabel) linkLabel.textContent = action === 'unlink' ? 'Separar' : 'Unir';
      linkBtn.title = action === 'unlink'
        ? 'Separar del grupo: dejan de moverse juntos'
        : 'Unir lo seleccionado: se mueven, se copian y se ordenan juntos';
    }
  }

  btnPropLinkImage?.addEventListener('click', () => {
    const { selected, action } = getGroupAction();
    if (!action) return;
    engine.saveSnapshot();
    if (action === 'link') {
      engine.joinItems(selected);
      showDevToast(`${selected.length} elementos unidos`);
    } else {
      engine.leaveGroup(selected);
      showDevToast(selected.length > 1 ? 'Grupo separado' : 'Separado del grupo');
    }
    engine.render();
    syncPropertiesBarWithSelection();
    autoSaveBoardImmediately();
  });

  // =========================================================
  // RESUMEN CON IA DE UNA TARJETA DE ENLACE: 4-14 palabras debajo de la tarjeta, unidas a ella
  // =========================================================
  // El pie que ya tiene la tarjeta (en su grupo y justo debajo), para cambiarlo en vez de poner otro
  function findCardCaption(card) {
    return engine.getGroupMembers(card).find(t => t.type === 'text' && t.id !== card.id &&
      Math.abs(t.x - card.x) <= 24 && t.y >= card.y + card.height - 4 && t.y - (card.y + card.height) <= 40) || null;
  }

  function cleanAiCaption(raw) {
    let text = String(raw || '')
      .replace(/<brainboard_action>[\s\S]*?<\/brainboard_action>/gi, '')
      .replace(/```[\s\S]*?```/g, '')
      .split('\n').map(l => l.trim()).filter(Boolean)[0] || '';
    // Quita viñetas, negritas, comillas y un «Resumen:» delante, en el orden en que vengan
    const QUOTES = /^["'«“*_`\s-]+|["'»”*_`\s]+$/g;
    text = text.replace(QUOTES, '').replace(/^(resumen|summary|descripci[oó]n|texto)\s*:\s*/i, '').replace(QUOTES, '').replace(/[.。]+$/, '').trim();
    const words = text.split(/\s+/).filter(Boolean);
    return words.slice(0, 14).join(' ');
  }

  async function createAiCaptionForCard(card) {
    const btn = document.getElementById('btn-prop-ai-caption');
    if (btn?.classList.contains('is-loading')) return;
    btn?.classList.add('is-loading');
    showDevToast(`Pidiendo el resumen a ${getProviderDisplayName(brainAiSettings.provider)}…`);
    try {
      let live = '';
      try {
        const info = await fetchLiveUrlContextForAi(card.url);
        if (info) live = JSON.stringify(info).slice(0, 1500);
      } catch (e) {}
      const prompt = [
        'Escribe un resumen de entre 4 y 14 palabras, en español de España, que diga para qué sirve este recurso o de qué trata.',
        'Responde SOLO con el resumen: una línea, sin comillas, sin punto final, sin emojis y sin ninguna acción <brainboard_action>.',
        '',
        `Título: ${card.title || ''}`,
        `Descripción: ${card.description || ''}`,
        `Enlace: ${card.url || ''}`,
        live ? `Información del enlace: ${live}` : ''
      ].join('\n');
      const caption = cleanAiCaption(await callConfiguredAiProvider(prompt));
      if (caption.split(/\s+/).length < 2) throw new Error('La IA no ha devuelto un resumen');
      if (!engine.items.includes(card)) return;

      engine.saveSnapshot();
      const nowIso = new Date().toISOString();
      let text = findCardCaption(card);
      if (text) {
        text.text = caption;
        text.updatedAt = nowIso;
        text.reviewedAt = nowIso;
      } else {
        text = {
          id: 'text_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'text',
          createdAt: nowIso,
          updatedAt: nowIso,
          x: card.x,
          y: card.y + card.height + 14,
          width: Math.max(card.width + 20, 200),
          height: 34,
          text: caption,
          fontSize: 20,
          color: '#1a1a1a',
          textColor: '#1a1a1a',
          fillColor: null,
          textAlign: 'left',
          zIndex: engine.getTopZIndex()
        };
        if (card.parentId) text.parentId = card.parentId;
        engine.items.push(text);
      }
      engine.joinItems([card, text]);
      // Si no cabe en una línea, la caja crece
      text.height = Math.max(34, engine.measureTextItemHeight(text));
      engine.render();
      syncPropertiesBarWithSelection();
      autoSaveBoardImmediately();
      showDevToast('Resumen añadido y unido a la tarjeta');
    } catch (err) {
      showDevToast(`No se pudo crear el resumen: ${err.message || err}`);
    } finally {
      btn?.classList.remove('is-loading');
    }
  }

  document.getElementById('btn-prop-ai-caption')?.addEventListener('click', () => {
    const card = getSelectedLinkCard();
    if (card) createAiCaptionForCard(card);
  });

  btnPropAddImage?.addEventListener('click', () => {
    if (!getSelectedLinkCard()) return;
    attachImageInput?.click();
  });

  attachImageInput?.addEventListener('change', () => {
    const file = attachImageInput.files?.[0];
    const card = getSelectedLinkCard();
    attachImageInput.value = '';
    if (!file || !card) return;
    const reader = new FileReader();
    reader.onload = (evt) => pasteExternalImage(evt.target.result, null, null, null, { card });
    reader.readAsDataURL(file);
  });

  // Un separador solo se ve entre dos grupos visibles (sin texto, p. ej., quedaban «| | |» sueltos)
  function hideOrphanPropertiesDividers() {
    if (!propertiesBar) return;
    const isShown = (el) => el.style.display !== 'none' && getComputedStyle(el).display !== 'none';
    let seenVisible = false;
    let pending = null;
    Array.from(propertiesBar.children).forEach(el => {
      if (el.classList.contains('divider')) {
        el.style.display = 'none';
        if (seenVisible && !pending) pending = el;
        return;
      }
      if (!isShown(el)) return;
      if (pending) pending.style.display = '';
      pending = null;
      seenVisible = true;
    });
  }

  // =========================================================
  // MARCAR COMO REVISADO (renueva la frescura sin tocar el contenido)
  // =========================================================
  const btnMarkReviewed = document.getElementById('btn-prop-mark-reviewed');

  function isReviewableItem(it) {
    return Boolean(it) && it.type !== 'connector' && it.type !== 'pen' && it.type !== 'comment';
  }

  // Los marcos seleccionados cuentan con todo su contenido: revisar una sección la revisa entera
  function getReviewTargetsFromSelection() {
    const targets = new Map();
    engine.items.forEach(it => {
      if (!engine.selectedItemIds.has(it.id)) return;
      if (isReviewableItem(it)) targets.set(it.id, it);
      if (it.type === 'frame') {
        engine.items.forEach(child => {
          if (child.id !== it.id && isReviewableItem(child) && (child.parentId === it.id || engine.isItemInsideFrame(child, it))) {
            targets.set(child.id, child);
          }
        });
      }
    });
    return Array.from(targets.values());
  }

  function markSelectedAsReviewed() {
    const targets = getReviewTargetsFromSelection();
    if (targets.length === 0) return;
    engine.saveSnapshot();
    const nowIso = new Date().toISOString();
    targets.forEach(it => {
      it.reviewedAt = nowIso;
      it.updatedAt = nowIso;
    });
    engine.render();
    if (engine.freshnessMapMode) updateFreshnessMapCounters();
    syncPropertiesBarWithSelection();
    autoSaveBoardImmediately();
    showDevToast(targets.length === 1 ? '✓ Marcado como revisado' : `✓ ${targets.length} elementos marcados como revisados`);
  }

  btnMarkReviewed?.addEventListener('click', (e) => {
    e.stopPropagation();
    markSelectedAsReviewed();
  });

  // =========================================================
  // ALINEAR Y DISTRIBUIR VARIOS ELEMENTOS
  // =========================================================
  const groupAlignObjects = document.getElementById('group-align-objects');
  const btnPropAlignObjects = document.getElementById('btn-prop-align-objects');
  const alignObjectsPopover = document.getElementById('align-objects-popover');

  // Elementos que se mueven como una unidad: si un marco está seleccionado, sus hijos viajan con él
  function getAlignTargetsFromSelection() {
    const selected = engine.items.filter(it => engine.selectedItemIds.has(it.id) && it.type !== 'connector');
    const selectedFrames = selected.filter(it => it.type === 'frame');
    return selected.filter(it => !selectedFrames.some(f => f.id !== it.id && (it.parentId === f.id || engine.isItemInsideFrame(it, f))));
  }

  function moveItemWithChildren(it, dx, dy, movedIds) {
    if (dx === 0 && dy === 0) return;
    const toMove = [it];
    if (it.type === 'frame') {
      engine.items.forEach(child => {
        if (child.id !== it.id && (child.parentId === it.id || engine.isItemInsideFrame(child, it))) toMove.push(child);
      });
    }
    toMove.forEach(m => {
      if (movedIds.has(m.id)) return;
      movedIds.add(m.id);
      if (m.type === 'pen' && Array.isArray(m.points)) {
        m.points.forEach(p => { p.x += dx; p.y += dy; });
      } else if (m.type === 'connector') {
        if (m.start) { m.start.x += dx; m.start.y += dy; }
        if (m.end) { m.end.x += dx; m.end.y += dy; }
      } else {
        m.x += dx;
        m.y += dy;
      }
    });
  }

  function alignSelectedItems(mode) {
    const targets = getAlignTargetsFromSelection();
    const isDistribute = mode === 'horizontal' || mode === 'vertical';
    if (targets.length < (isDistribute ? 3 : 2)) {
      showDevToast(isDistribute ? 'Selecciona 3 o más elementos para distribuir' : 'Selecciona 2 o más elementos para alinear');
      return;
    }
    const all = computeItemsBounds(targets);
    if (!all) return;

    // Se calculan todos los desplazamientos antes de mover nada (los marcos arrastran a sus hijos)
    const moves = [];
    if (isDistribute) {
      const horizontal = mode === 'horizontal';
      const sorted = targets
        .map(it => ({ it, b: computeItemBounds(it) }))
        .sort((a, b) => horizontal ? a.b.minX - b.b.minX : a.b.minY - b.b.minY);
      const totalSize = sorted.reduce((sum, s) => sum + (horizontal ? s.b.width : s.b.height), 0);
      const span = horizontal ? all.width : all.height;
      const gap = (span - totalSize) / (sorted.length - 1);
      let cursor = horizontal ? all.minX : all.minY;
      sorted.forEach(s => {
        const delta = Math.round(cursor - (horizontal ? s.b.minX : s.b.minY));
        moves.push({ it: s.it, dx: horizontal ? delta : 0, dy: horizontal ? 0 : delta });
        cursor += (horizontal ? s.b.width : s.b.height) + gap;
      });
    } else {
      targets.forEach(it => {
        const b = computeItemBounds(it);
        let dx = 0, dy = 0;
        if (mode === 'left') dx = all.minX - b.minX;
        else if (mode === 'center-h') dx = all.centerX - b.centerX;
        else if (mode === 'right') dx = all.maxX - b.maxX;
        else if (mode === 'top') dy = all.minY - b.minY;
        else if (mode === 'middle-v') dy = all.centerY - b.centerY;
        else if (mode === 'bottom') dy = all.maxY - b.maxY;
        moves.push({ it, dx: Math.round(dx), dy: Math.round(dy) });
      });
    }

    if (!moves.some(m => m.dx !== 0 || m.dy !== 0)) return;
    engine.saveSnapshot();
    const movedIds = new Set();
    moves.forEach(m => moveItemWithChildren(m.it, m.dx, m.dy, movedIds));
    engine.items.forEach(it => {
      if (movedIds.has(it.id) && it.type !== 'connector' && it.type !== 'pen') engine.updateConnectedLinesForItem(it);
    });
    engine.render();
    updatePropertiesBarPosition();
    updateMinimap();
    autoSaveBoard();
  }

  btnPropAlignObjects?.addEventListener('click', (e) => {
    e.stopPropagation();
    textColorPopover?.classList.remove('visible');
    fillColorPopover?.classList.remove('visible');
    alignObjectsPopover?.classList.toggle('visible');
  });

  alignObjectsPopover?.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      alignSelectedItems(btn.dataset.align || btn.dataset.distribute);
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#group-align-objects')) alignObjectsPopover?.classList.remove('visible');
  });

  // Herramientas de la barra lateral
  const toolButtons = document.querySelectorAll('.tool-btn');
  const shapeToolBtn = document.getElementById('btn-tool-shape');
  const shapeFlyoutMenu = document.getElementById('shape-flyout-menu');
  const shapeToolIcon = document.getElementById('shape-tool-icon');
  const shapeFlyoutItems = shapeFlyoutMenu ? shapeFlyoutMenu.querySelectorAll('.flyout-item') : [];

  const templateToolBtn = document.getElementById('btn-tool-template');
  const templateFlyoutMenu = document.getElementById('template-flyout-menu');
  const templateFlyoutItems = templateFlyoutMenu ? templateFlyoutMenu.querySelectorAll('.flyout-item') : [];

  const shapeSvgs = {
    rectangle: '<rect x="3" y="5" width="18" height="14" rx="2"/>',
    circle: '<circle cx="12" cy="12" r="9"/>',
    diamond: '<path d="M12 2l10 10-10 10L2 12z"/>',
    triangle: '<polygon points="12 3 22 21 2 21"/>',
    rounded: '<rect x="3" y="5" width="18" height="14" rx="6"/>'
  };

  const shapeTitles = {
    rectangle: 'Forma: Rectángulo (S)',
    circle: 'Forma: Círculo',
    diamond: 'Forma: Rombo',
    triangle: 'Forma: Triángulo',
    rounded: 'Forma: Redondeado'
  };

  function setShapeType(shape) {
    if (!shapeSvgs[shape]) shape = 'rectangle';
    engine.selectedShapeType = shape;
    if (shapeToolBtn) {
      shapeToolBtn.dataset.shape = shape;
      shapeToolBtn.title = `${shapeTitles[shape] || 'Forma'} - Clic derecho para cambiar`;
    }
    if (shapeToolIcon) {
      shapeToolIcon.innerHTML = shapeSvgs[shape];
    }
    shapeFlyoutItems.forEach(item => {
      item.classList.toggle('active', item.dataset.shape === shape);
    });
  }

  // =========================================================
  // PLUMA: grosor y color (de los colores favoritos), recordados entre sesiones
  // =========================================================
  const penOptionsMenu = document.getElementById('pen-options-menu');
  const penWidthRow = document.getElementById('pen-width-row');
  const penColorGrid = document.getElementById('pen-color-grid');
  const PEN_SETTINGS_KEY = 'brainboard_pen_settings_v1';

  try {
    const saved = JSON.parse(localStorage.getItem(PEN_SETTINGS_KEY) || 'null');
    if (saved?.color) {
      engine.penColor = saved.color;
      engine.penColorChosen = true;
    }
    if (saved?.width) engine.penWidth = Number(saved.width) || 3;
  } catch (err) {}
  if (!engine.penColor) engine.penColor = '#1a1a1a';
  if (!engine.penWidth) engine.penWidth = 4;

  function savePenSettings() {
    try {
      // El color solo se guarda si se eligió (el de serie se adapta al tema)
      localStorage.setItem(PEN_SETTINGS_KEY, JSON.stringify({ color: engine.penColorChosen ? engine.penColor : null, width: engine.penWidth }));
    } catch (err) {}
  }

  function renderPenOptions() {
    penWidthRow?.querySelectorAll('.pen-width-btn').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.width) === engine.penWidth);
    });
    if (!penColorGrid) return;
    penColorGrid.innerHTML = '';
    const current = String(engine.penColor || '').toLowerCase();
    getFavoriteColors().forEach(col => {
      const swatch = document.createElement('div');
      swatch.className = 'color-swatch' + (col.toLowerCase() === current ? ' active' : '');
      swatch.style.backgroundColor = col;
      swatch.title = col;
      swatch.addEventListener('click', (e) => {
        e.stopPropagation();
        setPenColor(col);
      });
      penColorGrid.appendChild(swatch);
    });
    // "+": selector de color avanzado; el color elegido se guarda también en favoritos
    const addBtn = document.createElement('div');
    addBtn.className = 'color-swatch-add';
    addBtn.textContent = '+';
    addBtn.title = 'Otro color (se añade a favoritos)';
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPhotoshopColorPicker('pen', engine.penColor || '#1a1a1a');
    });
    penColorGrid.appendChild(addBtn);
  }
  window.renderPenOptions = renderPenOptions;

  function setPenColor(color) {
    if (!color) return;
    engine.penColor = color;
    engine.penColorChosen = true;
    savePenSettings();
    renderPenOptions();
  }
  window.setPenColor = setPenColor;

  penWidthRow?.addEventListener('click', (e) => {
    const btn = e.target.closest('.pen-width-btn');
    if (!btn) return;
    e.stopPropagation();
    engine.penWidth = Number(btn.dataset.width) || 3;
    savePenSettings();
    renderPenOptions();
  });

  function setPenOptionsVisible(visible) {
    if (!penOptionsMenu) return;
    if (visible) renderPenOptions();
    penOptionsMenu.style.display = visible ? 'flex' : 'none';
  }

  // Al empezar a dibujar se cierra el panel (se vuelve a abrir con un clic en la pluma)
  canvasElement.addEventListener('pointerdown', () => setPenOptionsVisible(false));

  function setActiveTool(toolName, shapeType = null, templateType = null) {
    engine.activeTool = toolName;
    if (shapeType) {
      setShapeType(shapeType);
    }
    if (templateType) {
      engine.selectedTemplateType = templateType;
    }
    toolButtons.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === toolName);
    });
    // Texto: cursor de texto; las que crean arrastrando un recuadro, cruz
    const CREATE_TOOLS = ['pen', 'sticky_note', 'shape', 'frame', 'template', 'connector'];
    canvasElement.style.cursor = toolName === 'hand' ? 'grab' : toolName === 'text' ? 'text' : (CREATE_TOOLS.includes(toolName) ? 'crosshair' : 'default');
    if (shapeFlyoutMenu && toolName !== 'shape') {
      shapeFlyoutMenu.style.display = 'none';
    }
    if (templateFlyoutMenu && toolName !== 'template') {
      templateFlyoutMenu.style.display = 'none';
    }
    setPenOptionsVisible(toolName === 'pen');
  }

  toolButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      const isAlreadyActive = engine.activeTool === tool;
      const shape = btn.dataset.shape || (tool === 'shape' ? engine.selectedShapeType : null);
      const template = tool === 'template' ? (engine.selectedTemplateType || 'apuntes') : null;

      if (tool === 'template' && isAlreadyActive && templateFlyoutMenu) {
        const isVisible = templateFlyoutMenu.style.display !== 'none';
        templateFlyoutMenu.style.display = isVisible ? 'none' : 'flex';
        if (shapeFlyoutMenu) shapeFlyoutMenu.style.display = 'none';
        return;
      }
      if (tool === 'shape' && isAlreadyActive && shapeFlyoutMenu) {
        const isVisible = shapeFlyoutMenu.style.display !== 'none';
        shapeFlyoutMenu.style.display = isVisible ? 'none' : 'flex';
        if (templateFlyoutMenu) templateFlyoutMenu.style.display = 'none';
        return;
      }
      if (tool === 'pen' && isAlreadyActive && penOptionsMenu) {
        setPenOptionsVisible(penOptionsMenu.style.display === 'none');
        return;
      }

      setActiveTool(tool, shape, template);
      if (shapeFlyoutMenu) shapeFlyoutMenu.style.display = 'none';
      if (templateFlyoutMenu) templateFlyoutMenu.style.display = 'none';
    });
  });

  // Clic derecho en el botón de formas: despliega menú estilo Photoshop
  shapeToolBtn?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (shapeFlyoutMenu) {
      const isVisible = shapeFlyoutMenu.style.display !== 'none';
      shapeFlyoutMenu.style.display = isVisible ? 'none' : 'flex';
      if (templateFlyoutMenu) templateFlyoutMenu.style.display = 'none';
    }
  });

  // Clic en opciones del menú desplegable de formas
  shapeFlyoutItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const shape = item.dataset.shape;
      setShapeType(shape);
      setActiveTool('shape', shape);
      if (shapeFlyoutMenu) shapeFlyoutMenu.style.display = 'none';
    });
  });

  // Clic derecho en el botón de plantillas: despliega menú con plantillas disponibles
  templateToolBtn?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (templateFlyoutMenu) {
      const isVisible = templateFlyoutMenu.style.display !== 'none';
      templateFlyoutMenu.style.display = isVisible ? 'none' : 'flex';
      if (shapeFlyoutMenu) shapeFlyoutMenu.style.display = 'none';
    }
  });

  // Clic en opciones del menú desplegable de plantillas
  templateFlyoutItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const tpl = item.dataset.template || 'apuntes';
      engine.selectedTemplateType = tpl;
      templateFlyoutItems.forEach(i => i.classList.toggle('active', i === item));
      if (templateFlyoutMenu) templateFlyoutMenu.style.display = 'none';
      // La plantilla queda lista: clic en el tablero para crearla, o arrastra para darle tamaño
      setActiveTool('template', null, tpl);
      const name = item.querySelector('.flyout-item-name')?.textContent || 'la plantilla';
      showDevToast(`${name}: haz clic en el tablero o arrastra para darle tamaño`);
    });
  });

  // Herramientas que crean algo: al terminar vuelve el puntero, y un texto o una nota se abren para escribir
  const justCreatedItemIds = new Set();
  engine.onToolReset = () => setActiveTool('select');
  engine.onItemCreatedForEditing = (item) => {
    justCreatedItemIds.add(item.id);
    openInlineEditor(item);
  };

  function insertTemplate(templateType = 'apuntes', customPos = null) {
    if (!engine) return;
    engine.saveSnapshot();
    const pos = customPos || getPasteTargetPosition();
    const createdIds = engine.insertTemplateAt(pos.x, pos.y, templateType);
    setActiveTool('select');
    if (engine.onSelectionChange) engine.onSelectionChange(createdIds);
    if (engine.onBoardModified) engine.onBoardModified();
    engine.render();
    autoSaveBoardImmediately();
    const templateNames = { apuntes: 'Apuntes', recurso_apunte: 'Recurso + apunte', workflow: 'Workflow', titulo_indice: 'Título para índice', desplegable: 'Texto desplegable', recursos: 'Recursos' };
    showDevToast(`Plantilla «${templateNames[templateType] || 'Apuntes'}» insertada`);
  }
  window.insertTemplate = insertTemplate;

  // Callbacks del motor
  engine.onSelectionChange = (selectedIds) => {
    if (activeEditingItem && !selectedIds.includes(activeEditingItem.id)) {
      closeInlineEditor();
    }
    if (selectedIds.length > 0) {
      syncPropertiesBarWithSelection();
    } else {
      propertiesBar?.classList.remove('visible');
      textColorPopover?.classList.remove('visible');
      fillColorPopover?.classList.remove('visible');
      closeInlineEditor();
    }
    updateFloatingUrlBadge();
  };

  engine.onCameraChange = () => {
    if (propertiesBar?.classList.contains('visible')) {
      updatePropertiesBarPosition();
    }
    if (inlineEditor.style.display !== 'none') {
      updateInlineEditorPosition();
    }
    if (floatingItemUrlBadge && floatingItemUrlBadge.style.display !== 'none') {
      updateFloatingUrlBadge();
    }
    updateMinimap();
  };

  engine.onZoomChange = (zoom) => {
    zoomLevelText.innerText = Math.round(zoom * 100) + '%';
  };

  engine.onBoardModified = () => {
    autoSaveBoard();
    updateMinimap();
    window.refreshFramesIndexIfOpen?.();
  };

  // =========================================================
  // CLIC DERECHO SOBRE UNA IMAGEN: «Copiar imagen» al portapapeles de Windows
  // (arrastrar con el botón derecho sigue moviendo el lienzo; solo un clic sin arrastrar abre el menú)
  // =========================================================
  let canvasContextMenu = null;
  let rightClickStart = null;

  function closeCanvasContextMenu() {
    canvasContextMenu?.remove();
    canvasContextMenu = null;
  }

  // La imagen tal como se ve, en PNG (sirve igual si viene de un archivo o pegada como data URL)
  function getImageItemPngDataUrl(item) {
    return new Promise((resolve, reject) => {
      const draw = (img) => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      if (item.imgElement?.complete && item.imgElement.naturalWidth) return draw(item.imgElement);
      const img = new Image();
      img.onload = () => draw(img);
      img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
      img.src = resolveImageSrc(item.src);
    });
  }

  async function copyImageItemToClipboard(item) {
    try {
      const png = await getImageItemPngDataUrl(item);
      let done = false;
      try {
        const electron = window.require('electron');
        electron.clipboard.writeImage(electron.nativeImage.createFromDataURL(png));
        done = true;
      } catch (e) {}
      if (!done && navigator.clipboard?.write) {
        const blob = await (await fetch(png)).blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        done = true;
      }
      // Lo último copiado ya no es del tablero: Ctrl+V pegará esta imagen
      window.__brainboardLastCopySource = 'external';
      try { localStorage.setItem('brainboard_last_copy_source', 'external'); } catch (e) {}
      showDevToast(done ? 'Imagen copiada: pégala donde quieras' : 'No se pudo copiar la imagen');
    } catch (err) {
      showDevToast('No se pudo copiar la imagen');
    }
  }

  function openCanvasContextMenu(item, screenX, screenY) {
    closeCanvasContextMenu();
    const menu = document.createElement('div');
    menu.className = 'canvas-context-menu';
    menu.innerHTML = `<button type="button" class="canvas-context-item" data-action="copy-image">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        <span>Copiar imagen</span>
      </button>`;
    document.body.appendChild(menu);
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, screenX))}px`;
    menu.style.top = `${Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, screenY))}px`;
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    menu.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="copy-image"]')) return;
      closeCanvasContextMenu();
      copyImageItemToClipboard(item);
    });
    canvasContextMenu = menu;
  }

  canvasElement.addEventListener('pointerdown', (e) => {
    rightClickStart = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
  });
  window.addEventListener('pointerup', (e) => {
    if (e.button !== 2 || !rightClickStart) return;
    const moved = Math.hypot(e.clientX - rightClickStart.x, e.clientY - rightClickStart.y) > 5;
    rightClickStart = null;
    if (moved) return;
    const world = engine.screenToWorld(e.clientX, e.clientY);
    const item = engine.getItemAt(world.x, world.y, true);
    if (item?.type !== 'image') return;
    engine.selectedItemIds.clear();
    engine.selectedItemIds.add(item.id);
    if (engine.onSelectionChange) engine.onSelectionChange([item.id]);
    engine.render();
    // Después del pointerdown de cierre de menús
    setTimeout(() => openCanvasContextMenu(item, e.clientX, e.clientY), 0);
  });
  document.addEventListener('pointerdown', () => closeCanvasContextMenu());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCanvasContextMenu(); });
  canvasElement.addEventListener('wheel', () => closeCanvasContextMenu(), { passive: true });

  // Menú «Ordenar» de un contenedor de recursos (plantilla Recursos)
  let resourceSortMenu = null;
  function closeResourceSortMenu() {
    resourceSortMenu?.remove();
    resourceSortMenu = null;
  }
  engine.onResourceSortClick = (frame, screenX, screenY) => {
    closeResourceSortMenu();
    // Después del pointerdown que lo abre (si no, el cierre por clic fuera lo quitaría al momento)
    setTimeout(() => openResourceSortMenu(frame, screenX, screenY), 0);
  };
  function openResourceSortMenu(frame, screenX, screenY) {
    closeResourceSortMenu();
    const menu = document.createElement('div');
    menu.className = 'resource-sort-menu';
    const options = [
      ['newest', 'Más reciente', 'Lo último que añadiste, primero'],
      ['oldest', 'Menos reciente', 'Lo más antiguo, primero'],
      ['most_stars', 'Más estrellas', 'De 5 a 1 estrella; sin puntuar al final'],
      ['least_stars', 'Menos estrellas', 'De 1 a 5 estrellas; sin puntuar al final']
    ];
    menu.innerHTML = '<div class="resource-sort-menu-title">ORDENAR RECURSOS</div>' + options.map(([mode, label, desc]) =>
      `<button type="button" class="resource-sort-option${frame.sortMode === mode ? ' active' : ''}" data-mode="${mode}">
        <span class="resource-sort-option-name">${label}</span>
        <span class="resource-sort-option-desc">${desc}</span>
      </button>`).join('');
    document.body.appendChild(menu);
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, screenX - w))}px`;
    menu.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, screenY + 6))}px`;
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    menu.addEventListener('click', (e) => {
      const btn = e.target.closest('.resource-sort-option');
      if (!btn) return;
      const count = engine.sortResourceFrame(frame, btn.dataset.mode);
      closeResourceSortMenu();
      autoSaveBoardImmediately();
      const label = options.find(o => o[0] === btn.dataset.mode)?.[1] || '';
      showDevToast(count ? `Recursos ordenados: ${label.toLowerCase()}` : 'Este contenedor aún no tiene recursos');
    });
    resourceSortMenu = menu;
  }
  document.addEventListener('pointerdown', () => closeResourceSortMenu());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeResourceSortMenu(); });
  canvasElement.addEventListener('wheel', () => closeResourceSortMenu(), { passive: true });

  // Botón de copiar de un texto desplegable
  engine.onCopyText = (text) => {
    if (!text.trim()) {
      showDevToast('Este desplegable aún no tiene texto');
      return;
    }
    writeSystemClipboardText(text);
    showDevToast('Texto copiado');
  };

  // Controles de zoom
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
    engine.zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1.25);
  });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    engine.zoomAt(window.innerWidth / 2, window.innerHeight / 2, 0.8);
  });
  document.getElementById('btn-zoom-fit')?.addEventListener('click', () => {
    engine.fitView();
  });

  // Botones de capas y orden
  document.getElementById('btn-prop-bring-forward')?.addEventListener('click', (e) => {
    if (e.shiftKey) {
      engine.bringToFront();
    } else {
      engine.bringForward();
    }
    autoSaveBoardImmediately();
  });
  document.getElementById('btn-prop-send-backward')?.addEventListener('click', (e) => {
    if (e.shiftKey) {
      engine.sendToBack();
    } else {
      engine.sendBackward();
    }
    autoSaveBoardImmediately();
  });

  // Botones de propiedades
  document.getElementById('btn-prop-duplicate')?.addEventListener('click', () => {
    duplicateSelectedItems();
  });
  document.getElementById('btn-prop-delete')?.addEventListener('click', () => {
    engine.deleteSelected();
  });

  // =========================================================
  // GESTIÓN DE ENLACES Y BOTÓN FLOTANTE AL LADO DEL ELEMENTO
  // =========================================================

  // Extractor universal de URL desde cualquier elemento (propiedad directa, texto multilínea, dominios, etc.)
  function extractUrlFromItem(it) {
    if (!it) return null;
    if (it.url === '') return null; // Eliminado explícitamente por el usuario
    if (it.url && typeof it.url === 'string' && it.url.trim()) {
      let u = it.url.trim();
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      return u;
    }
    const rawText = typeof it.text === 'string' ? it.text : (typeof it.title === 'string' ? it.title : '');
    if (!rawText) return null;

    const httpMatch = rawText.match(/https?:\/\/[^\s<>"'\)\]]+/i);
    if (httpMatch) return httpMatch[0].replace(/[.,;:)]+$/, '');

    const wwwMatch = rawText.match(/(?:^|\s)(www\.[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+(?:\/[^\s<>"'\)\]]*)?)/i);
    if (wwwMatch) return 'https://' + wwwMatch[1].replace(/[.,;:)]+$/, '');

    const domainOnly = rawText.trim().match(/^([a-zA-Z0-9-]+\.(?:com|org|io|dev|app|net|co|ai|tools|es|xyz|me|tv|gl|sh|build|info)(?:\/[^\s]*)?)$/i);
    if (domainOnly) return 'https://' + domainOnly[1].replace(/[.,;:)]+$/, '');

    const enlaceMatch = rawText.match(/(?:enlace|link|web|url)\s*:\s*([a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+(?:\/[^\s<>"'\)\]]*)?)/i);
    if (enlaceMatch) {
      let clean = enlaceMatch[1].replace(/[.,;:)]+$/, '');
      if (!/^https?:\/\//i.test(clean)) clean = 'https://' + clean;
      return clean;
    }
    return null;
  }
  window.extractUrlFromItem = extractUrlFromItem;

  // Helper para abrir enlaces externos en el navegador predeterminado del sistema
  function openExternalUrl(rawUrl) {
    if (!rawUrl) return;
    let url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try {
      if (window.brainBoard && typeof window.brainBoard.openExternal === 'function') {
        window.brainBoard.openExternal(url);
        return;
      }
      if (window.miro && typeof window.miro.openExternal === 'function') {
        window.miro.openExternal(url);
        return;
      }
      const req = window.require || (typeof require !== 'undefined' ? require : null);
      if (req) {
        const { shell } = req('electron');
        if (shell && shell.openExternal) {
          shell.openExternal(url);
          return;
        }
      }
    } catch (e) {}
    window.open(url, '_blank');
  }

  // Actualizar visibilidad y posición del botoncito flotante al lado del elemento seleccionado
  function updateFloatingUrlBadge() {
    if (!floatingItemUrlBadge) return;
    if (engine.selectedItemIds.size !== 1) {
      floatingItemUrlBadge.style.display = 'none';
      return;
    }

    const selId = Array.from(engine.selectedItemIds)[0];
    const item = engine.items.find(i => i.id === selId);
    if (!item) {
      floatingItemUrlBadge.style.display = 'none';
      return;
    }

    const isLocalCard = item.type === 'folder' && Boolean(item.path);
    const itemUrl = isLocalCard ? null : extractUrlFromItem(item);
    if (!itemUrl && !isLocalCard) {
      floatingItemUrlBadge.style.display = 'none';
      return;
    }

    let displayText = 'Ir al enlace';
    if (isLocalCard) {
      displayText = item.isFile ? 'Abrir archivo ↗' : 'Abrir carpeta ↗';
    } else {
      try {
        const u = new URL(/^https?:\/\//i.test(itemUrl) ? itemUrl : 'https://' + itemUrl);
        displayText = u.hostname.replace(/^www\./, '') + ' ↗';
      } catch (e) {
        displayText = 'Abrir enlace ↗';
      }
    }

    if (floatingUrlDisplayText) floatingUrlDisplayText.textContent = displayText;
    if (btnOpenFloatingUrl) btnOpenFloatingUrl.title = isLocalCard ? `Abrir ${item.path}` : `Abrir ${itemUrl} en el navegador`;

    floatingItemUrlBadge.style.display = 'flex';

    // Coordenadas en pantalla calculadas con la cámara del motor
    const topLeft = engine.worldToScreen(item.x, item.y);
    const itemW = (item.width || 100) * engine.camera.zoom;
    const itemH = (item.height || 40) * engine.camera.zoom;
    const badgeW = floatingItemUrlBadge.offsetWidth || 130;
    const badgeH = floatingItemUrlBadge.offsetHeight || 32;

    // Posicionar el botoncito al lado derecho del elemento seleccionado
    let left = topLeft.x + itemW + 8;
    let top = topLeft.y;

    // Si se sale de la pantalla por la derecha, posicionar a la izquierda o arriba
    if (left + badgeW > window.innerWidth - 12) {
      left = topLeft.x - badgeW - 8;
      if (left < 12) {
        left = topLeft.x;
        top = topLeft.y - badgeH - 8;
      }
    }
    if (top < 65) top = 65;
    if (top + badgeH > window.innerHeight - 12) top = window.innerHeight - badgeH - 12;

    floatingItemUrlBadge.style.left = `${left}px`;
    floatingItemUrlBadge.style.top = `${top}px`;
  }
  window.updateFloatingUrlBadge = updateFloatingUrlBadge;

  // Clic en el botón flotante: abre el enlace o, en una tarjeta de carpeta, la carpeta o el archivo
  function openSelectedItemLink(e) {
    e.stopPropagation();
    e.preventDefault();
    if (engine.selectedItemIds.size !== 1) return;
    const selId = Array.from(engine.selectedItemIds)[0];
    const item = engine.items.find(i => i.id === selId);
    if (item?.type === 'folder') {
      openLocalPath(item.path);
      return;
    }
    const itemUrl = extractUrlFromItem(item);
    if (itemUrl) {
      openExternalUrl(itemUrl);
    }
  }

  btnOpenFloatingUrl?.addEventListener('click', openSelectedItemLink);
  floatingItemUrlBadge?.addEventListener('click', openSelectedItemLink);

  // Modal para añadir / editar URL
  function openUrlModal(item) {
    if (!item) {
      item = activeEditingItem || engine.items.find(i => engine.selectedItemIds.has(i.id));
      if (!item) return;
    }
    if (activeEditingItem) {
      closeInlineEditor();
    }
    itemPendingUrlEdit = item;
    const currentUrl = (item.url && typeof item.url === 'string') ? item.url.trim() : (extractUrlFromItem(item) || '');
    if (inputItemUrl) {
      inputItemUrl.value = currentUrl;
    }
    if (urlModalTitle) {
      urlModalTitle.textContent = currentUrl ? 'Editar URL' : 'Añadir URL';
    }
    if (btnRemoveUrl) {
      btnRemoveUrl.style.display = currentUrl ? 'inline-block' : 'none';
    }
    if (modalEditUrl) {
      modalEditUrl.style.display = 'flex';
      setTimeout(() => {
        if (inputItemUrl) {
          inputItemUrl.focus();
          inputItemUrl.select();
        }
      }, 50);
    }
  }

  function closeUrlModal() {
    itemPendingUrlEdit = null;
    if (modalEditUrl) modalEditUrl.style.display = 'none';
  }

  function saveUrlFromModal() {
    if (!itemPendingUrlEdit) return;
    let urlVal = inputItemUrl ? inputItemUrl.value.trim() : '';
    if (urlVal && !/^https?:\/\//i.test(urlVal)) {
      urlVal = 'https://' + urlVal;
    }
    engine.saveSnapshot();
    const prevUrl = itemPendingUrlEdit.url || '';
    if (urlVal) {
      itemPendingUrlEdit.url = urlVal;
    } else {
      itemPendingUrlEdit.url = '';
    }
    const targetItem = itemPendingUrlEdit;
    if (urlVal !== prevUrl) {
      const nowIso = new Date().toISOString();
      targetItem.updatedAt = nowIso;
      targetItem.reviewedAt = nowIso;
      if (urlVal) {
        // Una tarjeta de enlace se rellena sola con el título, la descripción y la miniatura de la página
        if (targetItem.type === 'embed') enrichEmbedFromUrl(targetItem, urlVal, { resizeOnImage: false });
        warnIfUrlAlreadySaved(urlVal, targetItem.id);
      }
    }
    closeUrlModal();
    if (targetItem && !engine.selectedItemIds.has(targetItem.id)) {
      engine.selectedItemIds.clear();
      engine.selectedItemIds.add(targetItem.id);
    }
    engine.render();
    updateFloatingUrlBadge();
    syncPropertiesBarWithSelection();
    if (window.autoSaveBoardImmediately) {
      autoSaveBoardImmediately();
    } else {
      autoSaveBoard();
    }
  }

  function removeUrlFromModal() {
    if (!itemPendingUrlEdit) return;
    engine.saveSnapshot();
    itemPendingUrlEdit.url = '';
    itemPendingUrlEdit.updatedAt = new Date().toISOString();
    const targetItem = itemPendingUrlEdit;
    closeUrlModal();
    if (targetItem && !engine.selectedItemIds.has(targetItem.id)) {
      engine.selectedItemIds.clear();
      engine.selectedItemIds.add(targetItem.id);
    }
    engine.render();
    updateFloatingUrlBadge();
    syncPropertiesBarWithSelection();
    if (window.autoSaveBoardImmediately) {
      autoSaveBoardImmediately();
    } else {
      autoSaveBoard();
    }
  }

  btnPropUrl?.addEventListener('click', (e) => {
    e.stopPropagation();
    const it = activeEditingItem || engine.items.find(i => engine.selectedItemIds.has(i.id));
    if (it) openUrlModal(it);
  });

  btnSaveUrl?.addEventListener('click', saveUrlFromModal);
  btnRemoveUrl?.addEventListener('click', removeUrlFromModal);
  btnCancelUrl?.addEventListener('click', closeUrlModal);
  btnCloseUrlModal?.addEventListener('click', closeUrlModal);
  modalEditUrl?.addEventListener('click', (e) => {
    if (e.target === modalEditUrl) closeUrlModal();
  });
  inputItemUrl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveUrlFromModal();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeUrlModal();
    }
  });

  // =========================================================
  // MODAL DE PROPIEDADES DEL COMPONENTE (INSPECTOR JSON)
  // =========================================================

  function getCleanItemForInspector(it) {
    if (!it) return {};
    const copy = { ...it };
    if ('imgElement' in copy) delete copy.imgElement;
    return copy;
  }

  function openPropertiesModal(item) {
    if (!item) {
      item = activeEditingItem || engine.items.find(i => engine.selectedItemIds.has(i.id));
      if (!item) return;
    }
    if (activeEditingItem) {
      closeInlineEditor();
    }
    itemPendingProperties = item;

    // Actualizar badges y estadísticas rápidas
    const typeStr = (item.type || 'COMPONENTE').toUpperCase();
    if (propModalBadge) propModalBadge.textContent = typeStr;
    if (propModalId) propModalId.textContent = `#${item.id || ''}`;
    if (statItemType) statItemType.textContent = item.type || '-';
    if (statItemPos) statItemPos.textContent = `X: ${Math.round(item.x || 0)}, Y: ${Math.round(item.y || 0)}`;
    if (statItemSize) statItemSize.textContent = `${Math.round(item.width || 0)} × ${Math.round(item.height || 0)} px`;
    const statItemCreatedDate = document.getElementById('stat-item-created-date');
    if (statItemCreatedDate && typeof engine.getItemFreshnessInfo === 'function') {
      const fInfo = engine.getItemFreshnessInfo(item);
      statItemCreatedDate.textContent = `${fInfo.formattedDateTime} (${fInfo.relativeText})` +
        (fInfo.isReviewed ? ` · revisado ${fInfo.reviewRelativeText.toLowerCase()}` : '');
      statItemCreatedDate.style.color = fInfo.color;
    }

    // Ocultar mensaje de error
    if (propModalErrorMsg) {
      propModalErrorMsg.textContent = '';
      propModalErrorMsg.style.display = 'none';
    }

    // Resetear botón de copiar
    resetCopyJsonBtn();

    // Formatear JSON limpio
    const cleanItem = getCleanItemForInspector(item);
    if (propItemJsonTextarea) {
      propItemJsonTextarea.value = JSON.stringify(cleanItem, null, 2);
    }

    if (modalItemProperties) {
      modalItemProperties.style.display = 'flex';
      setTimeout(() => {
        if (propItemJsonTextarea) {
          propItemJsonTextarea.focus();
        }
      }, 50);
    }
  }

  function closePropertiesModal() {
    itemPendingProperties = null;
    if (modalItemProperties) modalItemProperties.style.display = 'none';
    if (propModalErrorMsg) {
      propModalErrorMsg.textContent = '';
      propModalErrorMsg.style.display = 'none';
    }
    resetCopyJsonBtn();
  }

  let copyTimeout = null;
  function resetCopyJsonBtn() {
    if (copyTimeout) clearTimeout(copyTimeout);
    if (btnCopyItemJsonLabel) btnCopyItemJsonLabel.textContent = 'Copiar JSON';
    if (iconCopyItemJson) {
      iconCopyItemJson.innerHTML = `
        <rect x="9" y="9" width="13" height="13" rx="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      `;
    }
  }

  function copyPropertiesJson() {
    if (!propItemJsonTextarea) return;
    const text = propItemJsonTextarea.value;
    navigator.clipboard.writeText(text).then(() => {
      if (btnCopyItemJsonLabel) btnCopyItemJsonLabel.textContent = '¡Copiado! ✓';
      if (iconCopyItemJson) {
        iconCopyItemJson.innerHTML = '<polyline points="20 6 9 17 4 12"/>';
      }
      if (copyTimeout) clearTimeout(copyTimeout);
      copyTimeout = setTimeout(resetCopyJsonBtn, 2000);
    }).catch(err => {
      console.error('Error al copiar JSON:', err);
    });
  }

  function applyPropertiesJson() {
    if (!itemPendingProperties || !propItemJsonTextarea) return;
    let parsed;
    try {
      parsed = JSON.parse(propItemJsonTextarea.value);
    } catch (e) {
      if (propModalErrorMsg) {
        propModalErrorMsg.textContent = `Error JSON: ${e.message}`;
        propModalErrorMsg.style.display = 'inline';
      }
      return;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      if (propModalErrorMsg) {
        propModalErrorMsg.textContent = 'El JSON debe ser un objeto válido {...}';
        propModalErrorMsg.style.display = 'inline';
      }
      return;
    }

    // Guardar snapshot de historial para deshacer con Ctrl+Z
    engine.saveSnapshot();

    // Actualizar propiedades del objeto manteniendo id consistente
    const targetItem = itemPendingProperties;
    const origId = targetItem.id;
    const hadImgElement = targetItem.imgElement;
    const prevUpdatedAt = targetItem.updatedAt;

    // Eliminar propiedades viejas que no estén en el nuevo objeto excepto id e imgElement
    for (const key of Object.keys(targetItem)) {
      if (!(key in parsed) && key !== 'id' && key !== 'imgElement') {
        delete targetItem[key];
      }
    }
    Object.assign(targetItem, parsed);
    targetItem.id = origId; // Preservar id para no desvincular selección o conectores
    // Salvo que se haya escrito a mano otra fecha, guardar el momento de esta modificación
    if (parsed.updatedAt === undefined || parsed.updatedAt === prevUpdatedAt) {
      targetItem.updatedAt = new Date().toISOString();
    }
    if (hadImgElement && targetItem.type === 'image') {
      targetItem.imgElement = hadImgElement;
    }

    closePropertiesModal();

    // Re-seleccionar y re-renderizar
    if (targetItem && !engine.selectedItemIds.has(targetItem.id)) {
      engine.selectedItemIds.clear();
      engine.selectedItemIds.add(targetItem.id);
    }

    engine.render();
    updateFloatingUrlBadge();
    syncPropertiesBarWithSelection();
    updateMinimap();

    if (window.autoSaveBoardImmediately) {
      autoSaveBoardImmediately();
    } else {
      autoSaveBoard();
    }
  }

  btnPropInspect?.addEventListener('click', (e) => {
    e.stopPropagation();
    const it = activeEditingItem || engine.items.find(i => engine.selectedItemIds.has(i.id));
    if (it) openPropertiesModal(it);
  });

  btnCopyItemJson?.addEventListener('click', copyPropertiesJson);
  btnApplyItemJson?.addEventListener('click', applyPropertiesJson);
  btnCloseProperties?.addEventListener('click', closePropertiesModal);
  btnClosePropertiesModal?.addEventListener('click', closePropertiesModal);

  modalItemProperties?.addEventListener('click', (e) => {
    if (e.target === modalItemProperties) closePropertiesModal();
  });

  propItemJsonTextarea?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePropertiesModal();
    } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      applyPropertiesJson();
    }
  });

  // Deshacer / Rehacer
  document.getElementById('btn-undo')?.addEventListener('click', () => engine.undo());
  document.getElementById('btn-redo')?.addEventListener('click', () => engine.redo());

  // Guardar tablero en archivo JSON
  function saveBoardToFile() {
    const cleanItems = engine.getCleanItems ? engine.getCleanItems() : engine.items;
    const boardData = {
      name: boardTitleInput.value || 'Tablero',
      updatedAt: new Date().toISOString(),
      items: cleanItems
    };
    const jsonStr = JSON.stringify(boardData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (boardTitleInput.value || 'tablero').replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
    a.click();
    URL.revokeObjectURL(url);
    if (typeof autoSaveBoardImmediately === 'function') {
      autoSaveBoardImmediately();
    }
  }

  // Exportar como imagen PNG en Alta Resolución
  document.getElementById('btn-export-png')?.addEventListener('click', () => {
    openExportModal();
  });
  document.getElementById('btn-export-hires-trigger')?.addEventListener('click', () => {
    openExportModal();
  });

  function getCleanImageFilename(src) {
    if (!src || typeof src !== 'string') return null;
    if (src.startsWith('data:') || src.startsWith('http:') || src.startsWith('https:')) return null;
    let filename = src;
    if (src.includes('extracted_board/')) filename = src.split('extracted_board/').pop();
    else if (src.includes('extracted_board\\')) filename = src.split('extracted_board\\').pop();
    filename = filename.replace(/\\/g, '/').split('/').pop();
    filename = filename.split('?')[0].split('#')[0];
    return filename && /\.(png|jpg|jpeg|gif|webp|svg|bmp)$/i.test(filename) ? filename : null;
  }

  // Exportar tablero en formato .RTB (paquete autónomo con imágenes)
  async function exportBoardToRTB(targetBoardId, customDestinationPath = null, silent = false) {
    const boardId = targetBoardId || currentActiveBoardId;
    if (!boardId) return null;

    let dataToExport = null;
    const b = Array.isArray(workspaceBoards) ? workspaceBoards.find(x => x.id === boardId) : null;
    const title = b?.title || boardId;

    if (currentActiveBoardId === boardId && engine.items && engine.items.length > 0) {
      if (typeof autoSaveBoardImmediately === 'function') {
        autoSaveBoardImmediately(boardId);
      }
      const cleanItems = engine.getCleanItems ? engine.getCleanItems() : engine.items;
      dataToExport = {
        id: boardId,
        title: boardTitleInput ? boardTitleInput.value : title,
        name: boardTitleInput ? boardTitleInput.value : title,
        category: b?.category || 'General',
        icon: b?.icon || '📋',
        thumbnail: b?.thumbnail || null,
        updatedAt: new Date().toISOString(),
        items: cleanItems
      };
    } else {
      const saved = await idbLoadBoard(boardId);
      if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
        dataToExport = {
          id: boardId,
          title: saved.name || saved.title || title,
          name: saved.name || saved.title || title,
          category: b?.category || saved.category || 'General',
          icon: b?.icon || saved.icon || '📋',
          thumbnail: b?.thumbnail || saved.thumbnail || null,
          updatedAt: saved.updatedAt || new Date().toISOString(),
          items: saved.items
        };
      } else {
        const seedData = await fetchBoardSeedData(boardId);
        if (seedData) {
          dataToExport = seedData;
        }
      }
    }

    if (!dataToExport || !Array.isArray(dataToExport.items)) {
      if (!silent) alert(`El tablero "${title}" no tiene datos disponibles para exportar.`);
      return null;
    }

    dataToExport.thumbnail = b?.thumbnail || dataToExport.thumbnail || null;
    dataToExport.icon = b?.icon || dataToExport.icon || '📋';
    dataToExport.category = b?.category || dataToExport.category || 'General';

    // Un tablero exportado es independiente: sus marcos compartidos van como marcos normales
    const items = dataToExport.items = stripSharedTags(dataToExport.items);
    const mediaSet = new Set();

    items.forEach(it => {
      const candidates = [it.src, it.url, it.preview];
      candidates.forEach(src => {
        const cleanName = getCleanImageFilename(src);
        if (cleanName) mediaSet.add(cleanName);
      });
    });

    if (dataToExport.thumbnail) {
      const cleanThumb = getCleanImageFilename(dataToExport.thumbnail);
      if (cleanThumb) mediaSet.add(cleanThumb);
    }

    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const os = window.require('os');
        const { execFileSync } = window.require('child_process');
        const electron = window.require('electron');

        let destinationRtb = customDestinationPath;
        if (!destinationRtb) {
          const safeTitle = (dataToExport.title || title || 'tablero').replace(/[/\\?%*:|"<>]/g, '_');
          const defaultFilename = safeTitle + '.rtb';

          if (electron && electron.ipcRenderer) {
            try {
              const res = await electron.ipcRenderer.invoke('show-save-dialog', {
                title: 'Exportar tablero a archivo RTB (con imágenes)',
                defaultPath: defaultFilename,
                filters: [
                  { name: 'Archivo de Tablero Miro / BrainBoard (*.rtb)', extensions: ['rtb'] },
                  { name: 'Todos los archivos', extensions: ['*'] }
                ]
              });
              if (res.canceled || !res.filePath) {
                return null;
              }
              destinationRtb = res.filePath;
            } catch (eDiag) {
              console.warn('show-save-dialog no disponible:', eDiag);
            }
          }

          if (!destinationRtb) {
            const downloadsFolder = path.join(os.homedir(), 'Downloads');
            destinationRtb = path.join(fs.existsSync(downloadsFolder) ? downloadsFolder : os.homedir(), defaultFilename);
          }
        }

        const stagingDir = path.join(os.tmpdir(), 'bb_export_' + Date.now());
        fs.mkdirSync(stagingDir, { recursive: true });

        const sourceDirs = [getUserImagesDir(), getBundledAssetsDir()];

        const copiedMedia = [];
        const resourcesMeta = [];

        mediaSet.forEach(filename => {
          let foundSrc = null;
          for (const sDir of sourceDirs) {
            const cand = path.join(sDir, filename);
            if (fs.existsSync(cand)) {
              foundSrc = cand;
              break;
            }
          }
          if (foundSrc) {
            const dst = path.join(stagingDir, filename);
            try {
              fs.copyFileSync(foundSrc, dst);
              copiedMedia.push(filename);
              resourcesMeta.push({
                id: path.parse(filename).name,
                fileName: filename,
                type: 'image'
              });
            } catch (eCopy) {
              console.warn('Error al copiar archivo a staging:', filename, eCopy);
            }
          }
        });

        const exportItems = items.map(it => {
          const clone = Object.assign({}, it);
          if (clone.src) {
            const cName = getCleanImageFilename(clone.src);
            if (cName) clone.src = '../extracted_board/' + cName;
          }
          return clone;
        });

        const finalBoardData = Object.assign({}, dataToExport, { items: exportItems });

        // Procesar y empaquetar miniatura si existe
        if (dataToExport.thumbnail) {
          const rawThumb = dataToExport.thumbnail;
          if (typeof rawThumb === 'string' && rawThumb.startsWith('data:image/')) {
            const extMatch = rawThumb.match(/^data:image\/([a-zA-Z0-9+]+);base64,/);
            let ext = 'png';
            if (extMatch && extMatch[1]) {
              ext = extMatch[1].replace('jpeg', 'jpg');
            }
            const thumbFileName = `thumb_${boardId}.${ext}`;
            const base64Data = rawThumb.replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, '');
            try {
              fs.writeFileSync(path.join(stagingDir, thumbFileName), Buffer.from(base64Data, 'base64'));
              copiedMedia.push(thumbFileName);
              resourcesMeta.push({
                id: path.parse(thumbFileName).name,
                fileName: thumbFileName,
                type: 'image'
              });
              finalBoardData.thumbnail = `../extracted_board/${thumbFileName}`;
            } catch (eThumb) {
              console.warn('Error al guardar miniatura base64 en RTB:', eThumb);
            }
          } else {
            const cleanThumb = getCleanImageFilename(rawThumb);
            if (cleanThumb) {
              finalBoardData.thumbnail = `../extracted_board/${cleanThumb}`;
              let foundSrc = null;
              for (const sDir of sourceDirs) {
                const cand = path.join(sDir, cleanThumb);
                if (fs.existsSync(cand)) {
                  foundSrc = cand;
                  break;
                }
              }
              if (foundSrc && !fs.existsSync(path.join(stagingDir, cleanThumb))) {
                try {
                  fs.copyFileSync(foundSrc, path.join(stagingDir, cleanThumb));
                  copiedMedia.push(cleanThumb);
                  resourcesMeta.push({
                    id: path.parse(cleanThumb).name,
                    fileName: cleanThumb,
                    type: 'image'
                  });
                } catch (eThumbCopy) {
                  console.warn('Error al copiar miniatura física en RTB:', eThumbCopy);
                }
              }
            } else if (typeof rawThumb === 'string' && fs.existsSync(rawThumb)) {
              const ext = path.extname(rawThumb) || '.png';
              const thumbFileName = `thumb_${boardId}${ext}`;
              try {
                fs.copyFileSync(rawThumb, path.join(stagingDir, thumbFileName));
                copiedMedia.push(thumbFileName);
                resourcesMeta.push({
                  id: path.parse(thumbFileName).name,
                  fileName: thumbFileName,
                  type: 'image'
                });
                finalBoardData.thumbnail = `../extracted_board/${thumbFileName}`;
              } catch (eAbs) {
                console.warn('Error al copiar miniatura absoluta en RTB:', eAbs);
              }
            }
          }
        }

        fs.writeFileSync(path.join(stagingDir, 'canvas.json'), JSON.stringify(finalBoardData, null, 2), 'utf8');
        fs.writeFileSync(path.join(stagingDir, 'board.json'), JSON.stringify(finalBoardData, null, 2), 'utf8');
        fs.writeFileSync(path.join(stagingDir, 'resources.json'), JSON.stringify({ resources: resourcesMeta }, null, 2), 'utf8');

        if (fs.existsSync(destinationRtb)) {
          fs.unlinkSync(destinationRtb);
        }

        const filesToPack = fs.readdirSync(stagingDir);
        if (filesToPack.length > 150) {
          execFileSync('tar', ['-cf', destinationRtb, '-C', stagingDir, '.']);
        } else {
          execFileSync('tar', ['-cf', destinationRtb, '-C', stagingDir, ...filesToPack]);
        }

        fs.rmSync(stagingDir, { recursive: true, force: true });

        const stats = fs.statSync(destinationRtb);
        const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
        if (!silent) {
          alert(`¡Tablero "${dataToExport.title || title}" exportado con éxito!\n\nArchivo: ${destinationRtb}\nTamaño: ${sizeMb} MB\nImágenes empaquetadas: ${copiedMedia.length}`);
        }
        return {
          success: true,
          path: destinationRtb,
          title: dataToExport.title || title,
          imagesCount: copiedMedia.length,
          sizeMb: sizeMb
        };
      } catch (err) {
        console.error('Error al exportar RTB:', err);
        if (!silent) alert('Error al exportar archivo .RTB: ' + err.message);
        return { success: false, error: err.message };
      }
    } else {
      saveBoardToFile();
      return null;
    }
  }
  window.exportBoardToRTB = exportBoardToRTB;

  // Diálogo nativo o input file para importar tableros
  async function triggerImportBoard() {
    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const electron = window.require('electron');
        if (electron && electron.ipcRenderer) {
          const res = await electron.ipcRenderer.invoke('show-open-dialog', {
            title: 'Importar tablero (.rtb / .json)',
            filters: [
              { name: 'Tableros de Miro / BrainBoard (*.rtb, *.brainboard, *.json)', extensions: ['rtb', 'brainboard', 'json'] },
              { name: 'Archivos RTB (*.rtb, *.brainboard)', extensions: ['rtb', 'brainboard'] },
              { name: 'Archivos JSON (*.json)', extensions: ['json'] },
              { name: 'Todos los archivos', extensions: ['*'] }
            ],
            properties: ['openFile']
          });
          if (res && !res.canceled && res.filePaths && res.filePaths.length > 0) {
            await handleImportFile(res.filePaths[0]);
            return;
          } else if (res && res.canceled) {
            return;
          }
        }
      } catch (e) {
        console.warn('show-open-dialog fallback:', e);
      }
    }
    fileInput?.click();
  }
  window.triggerImportBoard = triggerImportBoard;

  // Lógica de importación para .RTB (desempaquetado y restauración de imágenes) y .JSON
  // Modal con varias opciones (mismo estilo que el de confirmar). Devuelve el valor elegido o null
  function openChoiceModal({ title, messageHtml, choices }) {
    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop choice-modal';
      backdrop.style.display = 'flex';
      backdrop.innerHTML = `
        <div class="modal-dialog" style="width: 440px;">
          <div class="modal-header">
            <div class="modal-title-row"><h3>${escapeHtmlText(title)}</h3></div>
            <button class="btn-mini-close" data-choice="" title="Cerrar">✕</button>
          </div>
          <div class="modal-body"><div class="modal-desc" style="font-size: 13.5px; line-height: 1.5;">${messageHtml}</div></div>
          <div class="modal-footer">
            ${choices.map(c => `<button class="btn ${c.primary ? 'btn-primary' : ''}" data-choice="${escapeHtmlText(c.value)}">${escapeHtmlText(c.label)}</button>`).join('')}
          </div>
        </div>`;
      const finish = (value) => {
        window.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        resolve(value || null);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); finish(null); }
      };
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) return finish(null);
        const btn = e.target.closest('[data-choice]');
        if (btn) finish(btn.getAttribute('data-choice'));
      });
      window.addEventListener('keydown', onKey, true);
      document.body.appendChild(backdrop);
      backdrop.querySelector('.btn-primary')?.focus();
    });
  }
  window.openChoiceModal = openChoiceModal;

  // Dónde va un tablero importado. Si ya hay uno con el mismo id, se pregunta: reemplazarlo (su versión
  // actual queda 30 días en la papelera) o importarlo como copia. Antes se sustituía sin avisar.
  // Devuelve { boardId, asCopy, replacedTitle } o null si se cancela.
  async function resolveImportTarget(importedData, boardName) {
    const proposedId = importedData.id;
    const newId = () => 'board_' + Date.now();
    if (!proposedId) return { boardId: newId() };
    const existing = workspaceBoards.find(b => b.id === proposedId);
    const inTrash = boardsTrash.some(t => t.id === proposedId);
    if (!existing) return { boardId: inTrash ? newId() : proposedId };

    const sameName = (existing.title || '') === boardName;
    const choice = await openChoiceModal({
      title: 'Ya tienes este tablero',
      messageHtml: `El archivo es el tablero <strong>«${escapeHtmlText(boardName)}»</strong>, que ya existe${sameName ? '' : ` como <strong>«${escapeHtmlText(existing.title)}»</strong>`}.<br><br>
        <strong>Reemplazar</strong>: el tablero pasa a ser el del archivo y la versión que tienes ahora queda 30 días en la papelera.<br>
        <strong>Importar como copia</strong>: se añade como un tablero nuevo y el tuyo no se toca.`,
      choices: [
        { label: 'Cancelar', value: 'cancel' },
        { label: 'Importar como copia', value: 'copy' },
        { label: 'Reemplazar', value: 'replace', primary: true }
      ]
    });
    if (!choice || choice === 'cancel') return null;
    if (choice === 'copy') return { boardId: newId(), asCopy: true };

    // Reemplazar: la versión actual (la del lienzo si está abierto) va a la papelera
    clearTimeout(saveTimeout);
    let current = null;
    if (currentActiveBoardId === proposedId) {
      current = { id: proposedId, name: existing.title, items: engine.getCleanItems(), seedVersion: engine.currentSeedVersion, userModified: true };
    } else {
      current = await idbLoadBoard(proposedId);
    }
    await saveBoardVersionToTrash(proposedId, current, 'antes de importar');
    return { boardId: proposedId, replacedTitle: existing.title };
  }

  // Tras reemplazar el tablero abierto: el lienzo pasa a mostrar lo importado (si no, el autoguardado lo pisaría)
  function showImportedBoardOnCanvas(boardId, data) {
    if (currentActiveBoardId !== boardId) return;
    clearTimeout(saveTimeout);
    engine.items = Array.isArray(data.items) ? data.items : [];
    engine.selectedItemIds.clear();
    engine.clearHistory();
    engine.currentSeedVersion = Math.max(data.seedVersion || 0, 3);
    if (boardTitleInput) {
      boardTitleInput.value = data.name || data.title || boardTitleInput.value;
      fitBoardTitleWidth();
    }
    engine.fitView();
    updateMinimap();
  }

  async function handleImportFile(input) {
    if (!input) return;
    const isPath = typeof input === 'string';
    const filePath = isPath ? input : (input.path || input.name);
    const fileName = isPath ? (typeof window.require === 'function' ? window.require('path').basename(input) : input.split(/[/\\]/).pop()) : input.name;
    const isRtb = fileName.toLowerCase().endsWith('.rtb') || fileName.toLowerCase().endsWith('.brainboard');

    if (isRtb) {
      if (typeof window !== 'undefined' && typeof window.require === 'function') {
        try {
          const fs = window.require('fs');
          const path = window.require('path');
          const os = window.require('os');
          const { execFileSync } = window.require('child_process');

          let actualRtbPath = isPath ? input : input.path;
          let tempRtbCreated = false;

          if (!actualRtbPath) {
            const buffer = await input.arrayBuffer();
            actualRtbPath = path.join(os.tmpdir(), 'imported_' + Date.now() + '.rtb');
            fs.writeFileSync(actualRtbPath, Buffer.from(buffer));
            tempRtbCreated = true;
          }

          const stagingDir = path.join(os.tmpdir(), 'bb_import_' + Date.now());
          fs.mkdirSync(stagingDir, { recursive: true });

          execFileSync('tar', ['-xf', actualRtbPath, '-C', stagingDir]);

          if (tempRtbCreated) {
            try { fs.unlinkSync(actualRtbPath); } catch (e) {}
          }

          let boardData = null;
          const candidateJsons = ['canvas.json', 'board.json'];
          for (const cj of candidateJsons) {
            const p = path.join(stagingDir, cj);
            if (fs.existsSync(p)) {
              try {
                boardData = JSON.parse(fs.readFileSync(p, 'utf8'));
                break;
              } catch (eJson) {
                console.warn('Fallo al parsear ' + cj + ':', eJson);
              }
            }
          }

          if (!boardData) {
            const allFiles = fs.readdirSync(stagingDir);
            for (const f of allFiles) {
              if (f.endsWith('.json') && f !== 'resources.json') {
                try {
                  const parsed = JSON.parse(fs.readFileSync(path.join(stagingDir, f), 'utf8'));
                  if (parsed && (parsed.items || parsed.widgets)) {
                    boardData = parsed;
                    break;
                  }
                } catch (e) {}
              }
            }
          }

          if (!boardData) {
            fs.rmSync(stagingDir, { recursive: true, force: true });
            alert('El archivo .RTB no contiene una estructura de tablero legible.\n\nNota: Si este archivo proviene de una exportación cifrada de Miro, se requiere su JSON correspondiente para interpretar los elementos.');
            return;
          }

          const targetDirs = [getUserImagesDir()];

          targetDirs.forEach(td => {
            try { if (!fs.existsSync(td)) fs.mkdirSync(td, { recursive: true }); } catch (e) {}
          });

          const stagingFiles = fs.readdirSync(stagingDir);
          const mediaExts = /\.(png|jpg|jpeg|gif|webp|svg|bmp)$/i;
          const mediaFiles = stagingFiles.filter(f => mediaExts.test(f));
          let copiedImagesCount = 0;

          mediaFiles.forEach(mf => {
            const srcPath = path.join(stagingDir, mf);
            targetDirs.forEach(td => {
              try {
                const dstPath = path.join(td, mf);
                fs.copyFileSync(srcPath, dstPath);
              } catch (e) {}
            });
            copiedImagesCount++;
          });

          fs.rmSync(stagingDir, { recursive: true, force: true });

          const baseName = fileName.replace(/\.[^/.]+$/, "");
          let boardName = boardData.name || boardData.title || baseName;
          const target = await resolveImportTarget(boardData, boardName);
          if (!target) return;
          const boardId = target.boardId;
          if (target.asCopy) boardName = `${boardName} (importado)`;
          boardData.id = boardId;

          boardData.userModified = true;
          boardData.title = boardName;
          boardData.name = boardName;

          saveBoardToDisk(boardId, boardData);

          if (Array.isArray(workspaceBoards)) {
            let existing = workspaceBoards.find(b => b.id === boardId);
            const now = Date.now();
            if (!existing) {
              existing = {
                id: boardId,
                title: boardName,
                icon: boardData.icon || '📋',
                thumbnail: boardData.thumbnail || null,
                category: boardData.category || 'General',
                lastOpenedAt: now,
                lastOpened: formatLastOpened(now),
                active: true
              };
              workspaceBoards.push(existing);
            } else {
              existing.title = boardName;
              if (boardData.thumbnail) existing.thumbnail = boardData.thumbnail;
              if (boardData.icon) existing.icon = boardData.icon;
              if (boardData.category) existing.category = boardData.category;
              existing.lastOpenedAt = now;
              existing.lastOpened = formatLastOpened(now);
              existing.active = true;
            }
            saveWorkspaceBoards();
          }

          if (Array.isArray(boardData.items)) boardData.items = stripSharedTags(boardData.items);
          showImportedBoardOnCanvas(boardId, boardData);
          await idbSaveBoard(boardId, boardData);
          writeLocalBoardCopy(boardId, boardData);

          await openBoardTab(boardId);
          if (typeof renderDrawerBoards === 'function') renderDrawerBoards();
          if (typeof renderDrawerCategories === 'function') renderDrawerCategories();
          if (typeof renderHomeScreen === 'function') renderHomeScreen();

          showActionToast(`«${boardName}» importado con ${copiedImagesCount} imágenes${target.replacedTitle ? '. La versión anterior queda 30 días en la papelera' : ''}.`, []);
          return;
        } catch (err) {
          console.error('Error al importar archivo RTB:', err);
          alert('Error al importar archivo .RTB: ' + err.message);
          return;
        }
      } else {
        alert('La importación de archivos .RTB requiere el entorno Electron.');
        return;
      }
    }

    // Archivo JSON
    let jsonData = null;
    let fallbackName = fileName.replace(/\.[^/.]+$/, "");
    if (isPath && typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        jsonData = JSON.parse(fs.readFileSync(input, 'utf8'));
      } catch (err) {
        alert('Error al leer el archivo JSON: ' + err.message);
        return;
      }
    } else {
      try {
        const text = await input.text();
        jsonData = JSON.parse(text);
      } catch (err) {
        alert('Error al leer el archivo JSON: ' + err.message);
        return;
      }
    }

    // Una copia completa (automática o manual) se restaura en lugar de importarse como un tablero
    if (jsonData && jsonData.type === 'brainboard_full_backup') {
      confirmRestoreBackupPayload(jsonData, fileName);
      return;
    }

    if (jsonData && (jsonData.items || jsonData.widgets)) {
      let boardName = jsonData.name || jsonData.title || fallbackName;
      const target = await resolveImportTarget(jsonData, boardName);
      if (!target) return;
      const boardId = target.boardId;
      if (target.asCopy) boardName = `${boardName} (importado)`;
      jsonData.id = boardId;

      if (Array.isArray(workspaceBoards)) {
        let existing = workspaceBoards.find(b => b.id === boardId);
        const now = Date.now();
        if (!existing) {
          existing = {
            id: boardId,
            title: boardName,
            icon: jsonData.icon || '📋',
            thumbnail: jsonData.thumbnail || null,
            category: jsonData.category || 'General',
            lastOpenedAt: now,
            lastOpened: formatLastOpened(now),
            active: true
          };
          workspaceBoards.push(existing);
        } else {
          existing.title = boardName;
          if (jsonData.thumbnail) existing.thumbnail = jsonData.thumbnail;
          if (jsonData.icon) existing.icon = jsonData.icon;
          if (jsonData.category) existing.category = jsonData.category;
          existing.lastOpenedAt = now;
          existing.lastOpened = formatLastOpened(now);
          existing.active = true;
        }
        saveWorkspaceBoards();
      }

      jsonData.userModified = true;
      jsonData.title = boardName;
      jsonData.name = boardName;

      saveBoardToDisk(boardId, jsonData);
      if (Array.isArray(jsonData.items)) jsonData.items = stripSharedTags(jsonData.items);
      showImportedBoardOnCanvas(boardId, jsonData);
      await idbSaveBoard(boardId, jsonData);
      writeLocalBoardCopy(boardId, jsonData);

      await openBoardTab(boardId);
      if (typeof renderDrawerBoards === 'function') renderDrawerBoards();
      if (typeof renderDrawerCategories === 'function') renderDrawerCategories();
      if (typeof renderHomeScreen === 'function') renderHomeScreen();
      showActionToast(`«${boardName}» importado${target.replacedTitle ? '. La versión anterior queda 30 días en la papelera' : ''}.`, []);
    } else {
      alert('El archivo no tiene el formato de tablero esperado.');
    }
  }
  window.handleImportFile = handleImportFile;

  // Guardar tablero en archivo JSON
  document.getElementById('btn-save')?.addEventListener('click', saveBoardToFile);

  // Abrir / Importar archivo
  document.getElementById('btn-drawer-import')?.addEventListener('click', () => {
    triggerImportBoard();
  });
  document.getElementById('btn-open')?.addEventListener('click', () => {
    triggerImportBoard();
  });

  // Exportar copia de seguridad de todos los tableros en formato .RTB (con imágenes)
  async function exportAllBoardsBackup() {
    if (typeof autoSaveBoardImmediately === 'function') {
      autoSaveBoardImmediately();
    }

    const boardsToExport = Array.isArray(workspaceBoards) ? workspaceBoards : [];
    if (boardsToExport.length === 0) {
      alert('No hay tableros para exportar.');
      return;
    }

    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const os = window.require('os');
        const electron = window.require('electron');

        let targetFolder = null;
        if (electron && electron.ipcRenderer) {
          try {
            const res = await electron.ipcRenderer.invoke('show-open-dialog', {
              title: 'Seleccionar carpeta para guardar la copia de seguridad de todos los tableros (.rtb)',
              properties: ['openDirectory', 'createDirectory']
            });
            if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
              return; // Cancelado por el usuario
            }
            targetFolder = res.filePaths[0];
          } catch (eDiag) {
            console.warn('show-open-dialog fallback:', eDiag);
          }
        }

        if (!targetFolder) {
          const downloadsFolder = path.join(os.homedir(), 'Downloads');
          targetFolder = fs.existsSync(downloadsFolder) ? downloadsFolder : os.homedir();
        }

        // Crear subcarpeta con fecha y hora para agrupar limpiamente la copia de seguridad
        const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const backupSubdir = path.join(targetFolder, `BrainBoard_Backup_RTB_${dateStr}`);
        fs.mkdirSync(backupSubdir, { recursive: true });

        let savedCount = 0;
        let totalImages = 0;
        const usedFilenames = new Set();

        for (const b of boardsToExport) {
          let safeTitle = (b.title || b.id || 'tablero').replace(/[/\\?%*:|"<>]/g, '_').trim();
          if (!safeTitle) safeTitle = 'tablero';
          let finalFileName = `${safeTitle}.rtb`;
          let counter = 1;
          while (usedFilenames.has(finalFileName.toLowerCase())) {
            finalFileName = `${safeTitle}_${counter}.rtb`;
            counter++;
          }
          usedFilenames.add(finalFileName.toLowerCase());

          const destRtbPath = path.join(backupSubdir, finalFileName);
          const result = await exportBoardToRTB(b.id, destRtbPath, true);
          if (result && result.success) {
            savedCount++;
            totalImages += (result.imagesCount || 0);
          }
        }

        alert(`¡Copia de seguridad en formato .RTB completada con éxito!\n\nSe han exportado ${savedCount} tableros con un total de ${totalImages} imágenes incluidas en la carpeta:\n\n${backupSubdir}`);
        return;
      } catch (err) {
        console.error('Error en exportAllBoardsBackup:', err);
        alert('Error al generar la copia de seguridad RTB: ' + err.message);
        return;
      }
    }

    alert('La copia de seguridad en formato .RTB requiere el entorno de escritorio Electron.');
  }

  document.getElementById('btn-drawer-backup')?.addEventListener('click', () => {
    boardControllerDrawer?.classList.remove('open');
    exportAllBoardsBackup();
  });

  // Definición integral de reglas y recursos para tarjetas de enlace (Web Bookmarks)
  const embedSanitizeRules = [
    { match: (u, t) => u.includes('scrollxui') || t.includes('scrollx'), src: '../extracted_board/3458764517509523994.png', title: 'ScrollX UI - Interactive React Components...', description: 'ScrollX UI is an open-source library with customizable, animated, interactive React components to help developers build first, visually appealing UIs.' },
    { match: (u, t) => u.includes('reactbits') || t.includes('react bits'), src: '../extracted_board/3458764517509519997.png', title: 'React Bits', description: 'An open source collection of high quality, animated, interactive & fully customizable React components for building stunning, memorable u...' },
    { match: (u, t) => u.includes('untitledui'), src: '../extracted_board/3458764517477372552.jpg', title: 'Untitled UI - Figma UI Kit and React Compon...', description: "Is billed as the 'world's largest Figma UI kit and React component library'. Kickstart any project with everything you need to design and develop stun..." },
    { match: (u, t) => u.includes('system-prompts') || u.includes('nanobananaproprompts'), src: '../extracted_board/3458764517478043354.png', title: 'GitHub - x1xhlol/system-prompts-and-models-of-ai-tools', description: 'Full, Approved Code, Clever Code, Quality Code, Redundancy, Clutter, Curves, Tables AI, Jamovi, Miro, Unleashed, Unleash, Manuals, Hidden AI, Directives...' },
    { match: (u, t) => u.includes('swapy') || t.includes('swapy'), src: '../extracted_board/3458764517480665009.png', title: 'Swapy, a simple JavaScript tool for converting...', description: 'A simple JavaScript tool for converting any layout you have to drag-to-swap layout.' },
    { match: (u, t) => u.includes('npmtrends') || t.includes('npm trends') || t.includes('npmtrends'), src: '../extracted_board/3458764517492930057.png', title: 'npm trends: Compare NPM package downloads', description: 'Which NPM package should you use? Compare packages: download stats, bundle sizes, github stars and more. Spot trends, pick the winner.' },
    { match: (u, t) => u.includes('unavatar') || t.includes('unavatar'), src: '../extracted_board/3458764517492598138.png', title: 'unavatar', description: 'The universal avatar service that offers everything you need to easily retrieve user avatars' },
    { match: (u, t) => u.includes('allsvgicons') || t.includes('allsvgicons'), src: '../extracted_board/3458764517480685287.png', title: 'All SVG Icons - Free and Open Source SVG Vec...', description: 'Browse and download 250,000+ free SVG icons for your projects. Use as Web Fonts and customize, Copy Raw SVG code or download as PNG, SVG...' },
    { match: (u, t) => u.includes('profile-readme-generator'), src: '../extracted_board/3458764517509492692.png', title: 'Profile Readme Generator', description: 'Beautify your github profile with this amazing tool, creating the readme your profile deserves! Feel free to visit the profile readme generator you will find...' },
    { match: (u, t) => u.includes('gitdocify'), src: '', title: 'GitDocify', description: 'Instant, Professional, Code Documentation. Document your code in seconds with AI.' },
    { match: (u, t) => u.includes('daisyui'), src: '', title: 'daisyUI — Tailwind CSS Components', description: 'The most popular, free and open-source Tailwind CSS component library.' },
    { match: (u, t) => u.includes('animejs') || t.includes('anime.js'), src: '../extracted_board/3458764517509516195.png', title: 'Anime.js | JavaScript Animation Engine', description: 'A fast and versatile JavaScript animation library' },
    { match: (u, t) => u.includes('stitch.withgoogle.com'), src: '../extracted_board/3458764517494401517.png', title: 'Stitch - Design with AI', description: 'Stitch generates UIs for mobile and web applications, mixing design intention fast and easy.' },
    { match: (u, t) => u.includes('hologram-particles'), src: '../extracted_board/3458764517967499097.png', title: 'GitHub - cortiz2894/hologram-particles', description: 'A webgl/three.js hologram particle effect built with Three.js/WebGL, Noise Shaders, and WebGL. This repository is a free open-source resource for...' },
    { match: (u, t) => u.includes('websitevice') || t.includes('websitevice'), src: '../extracted_board/3458764517478105021.jpg' },
    { match: (u, t) => u.includes('developer-portfolios'), src: '../extracted_board/3458764517991228105.png' },
    { match: (u, t) => u.includes('awwwards') || t.includes('awwwards'), src: '../extracted_board/3458764517873211164.jpg' },
    { match: (u, t) => u.includes('stevenolver') || t.includes('stevenolver'), src: '../extracted_board/3458764517873211164.jpg' },
    { match: (u, t) => u.includes('tradingview.com/lightweight-charts') || t.includes('lightweight charts'), src: '../extracted_board/3458764517478079397.jpg' },
    { match: (u, t) => u.includes('pexels.com') || t.includes('pexels'), src: '../extracted_board/3458764517966736743.jpg' },
    { match: (u, t) => u.includes('tweakcn.com') || t.includes('tweakcn'), src: '../extracted_board/3458764517540044281.png' },
    { match: (u, t) => u.includes('tailframes.com') || t.includes('tailframes'), src: '../extracted_board/3458764517480618703.jpg' },
    { match: (u, t) => u.includes('100vibecoding'), src: '../extracted_board/3458764517478108959.png' },
    { match: (u, t) => u.includes('midudev/jscamp'), src: '../extracted_board/3458764517485645384.jpg' },
    { match: (u, t) => u.includes('shotdeck.com') || t.includes('shotdeck'), src: '../extracted_board/3458764517966720474.jpg' },
    { match: (u, t) => u.includes('michaeltanzillo'), src: '../extracted_board/3458764517991339081.png' },
    { match: (u, t) => u.includes('hashgraphvc'), src: '../extracted_board/3458764517991203410.png' },
    { match: (u, t) => u.includes('devdocs.io') || t.includes('devdocs'), src: '../extracted_board/3458764517478090111.png' },
    { match: (u, t) => u.includes('database.build') || t.includes('database'), src: '../extracted_board/3458764517477378523.png' },
    { match: (u, t) => u.includes('codecademy.com'), src: '../extracted_board/3458764516866751278.png' },
    { match: (u, t) => u.includes('top-100-comfyui'), src: '../extracted_board/3458764517940451934.png' },
    { match: (u, t) => u.includes('flux-lora-portrait-trainer'), src: '../extracted_board/3458764518239369352.png' },
    { match: (u, t) => u.includes('learngitbranching'), src: '../extracted_board/3458764517478046803.png' },
    { match: (u, t) => u.includes('openmodeldb'), src: '../extracted_board/3458764517503661529.png' }
  ];

  // Convertidor inteligente de elementos importados a Brain Board
  function convertMiroToBrainBoard(data) {
    if (!data || !Array.isArray(data.items)) return [];

    // Si ya viene pre-convertido (todos tienen coordenadas absolutas x/y o start/end sin relativeTo)
    const isAlreadyConverted = data.items.length > 0 && data.items.every(it => !it.relativeTo && (it.type === 'connector' || it.type === 'curve' || (typeof it.x === 'number' && typeof it.y === 'number')));
    if (isAlreadyConverted) return data.items;

    const cleanText = (html) => {
      if (!html) return '';
      return String(html)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<p[^>]*>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
        .replace(/&#x([a-f0-9]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .trim();
    };

    const colorMap = {
      light_yellow: '#fff9b0', yellow: '#ffec3d',
      light_green: '#d5f692', green: '#73d13d',
      light_blue: '#cbf3f9', blue: '#40a9ff',
      light_pink: '#ffcce1', pink: '#ff85c0',
      violet: '#e1d4f9', gray: '#e5e5e5',
      black: '#1a1a1a', white: '#ffffff',
      transparent: 'transparent'
    };
    const mapColor = (col) => colorMap[col] || col || '#ffffff';

    const itemsById = new Map();
    data.items.forEach(it => itemsById.set(it.id, it));

    function getWorldBounds(it) {
      const w = it.width || 100;
      const h = it.height || 40;
      if (it.relativeTo === 'parent_top_left' && it.parentId) {
        const parent = itemsById.get(it.parentId);
        if (parent) {
          const pBounds = getWorldBounds(parent);
          const cx = pBounds.x + it.x;
          const cy = pBounds.y + it.y;
          if (it.origin === 'center') {
            return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
          } else {
            return { x: cx, y: cy, width: w, height: h };
          }
        }
      }
      if (it.origin === 'center') {
        return { x: (it.x || 0) - w / 2, y: (it.y || 0) - h / 2, width: w, height: h };
      } else {
        return { x: it.x || 0, y: it.y || 0, width: w, height: h };
      }
    }

    const resMap = window.__resourcesMap || {};
    const resEntries = Object.values(resMap);

    return data.items.map(it => {
      const b = getWorldBounds(it);

      if (it.type === 'sticky_note') {
        return {
          id: it.id || 'note_' + Math.random(),
          type: 'sticky_note',
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          text: cleanText(it.content),
          color: mapColor(it.style?.fillColor)
        };
      }
      if (it.type === 'shape') {
        let shapeType = 'rectangle';
        if (it.shape === 'round_rectangle') shapeType = 'rounded';
        else if (it.shape === 'circle') shapeType = 'circle';
        else if (it.shape === 'rhombus') shapeType = 'diamond';
        else if (it.shape === 'triangle') shapeType = 'triangle';

        return {
          id: it.id || 'shape_' + Math.random(),
          type: 'shape',
          shape: shapeType,
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          text: cleanText(it.content),
          fillColor: mapColor(it.style?.fillColor),
          strokeColor: mapColor(it.style?.borderColor || it.style?.color || '#1a1a1a'),
          strokeWidth: it.style?.borderWidth || 1
        };
      }
      if (it.type === 'text' || it.type === 'table_text') {
        const hasFill = Boolean((it.style?.fillColor && it.style.fillColor !== 'transparent') || (it.fillColor && it.fillColor !== 'transparent'));
        return {
          id: it.id || 'text_' + Math.random(),
          type: 'text',
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          text: it.text !== undefined ? it.text : cleanText(it.content),
          fontSize: it.fontSize || Math.round(it.style?.fontSize || 16),
          fillColor: hasFill ? mapColor(it.style?.fillColor || it.fillColor) : null,
          color: mapColor(it.style?.color || it.color || (hasFill ? '#ffffff' : '#1a1a1a')),
          textAlign: it.style?.textAlign || it.textAlign || (hasFill ? 'center' : 'left')
        };
      }
      if (it.type === 'code') {
        return {
          id: it.id || 'code_' + Math.random(),
          type: 'code',
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          title: it.title || 'Code',
          text: cleanText(it.content)
        };
      }
      if (it.type === 'frame') {
        return {
          id: it.id || 'frame_' + Math.random(),
          type: 'frame',
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          title: it.title || '',
          fillColor: mapColor(it.style?.fillColor || it.fillColor || '#bbcbd2')
        };
      }
      if (it.type === 'image') {
        let src = it.url || it.src;
        let localSrc = null;
        const resId = it.resourceId || (typeof src === 'string' && src.match(/\/resources\/(\d+)\//)?.[1]);
        if (resId && resMap[resId]) {
          localSrc = resMap[resId].localPath;
        } else if (resEntries.length > 0) {
          // Relación de aspecto
          const r = b.width / b.height;
          const match = resEntries.find(re => re.ratio && Math.abs(re.ratio - r) < 0.04);
          if (match) localSrc = match.localPath;
        }
        return {
          id: it.id || 'img_' + Math.random(),
          type: 'image',
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          src: localSrc || src || ''
        };
      }
      if (it.type === 'embed' || it.type === 'preview') {
        const uStr = it.url || it.previewUrl || '';
        let domain = it.domain || '';
        let title = it.title || '';
        try {
          if (uStr) {
            const u = new URL(uStr);
            if (!domain) domain = u.hostname.replace(/^www\./, '').toUpperCase();
            if (!title) {
              if (domain.includes('YOUTUBE')) {
                const match = u.pathname.match(/@([^\/\?]+)/);
                title = match ? `@${match[1]}` : 'YouTube';
              } else if (domain.includes('GITHUB')) {
                const parts = u.pathname.split('/').filter(Boolean);
                title = parts.length > 0 ? parts.join('/') : 'GitHub';
              } else {
                const pathClean = decodeURIComponent(u.pathname.replace(/^\/|\/$/g, ''));
                if (pathClean) {
                  const parts = pathClean.split('/');
                  const t = parts[parts.length - 1].replace(/[-_]/g, ' ');
                  title = t.charAt(0).toUpperCase() + t.slice(1);
                } else {
                  const parts = domain.split('.');
                  title = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
                }
              }
            }
          }
        } catch (e) {}

        let src = it.src || '';
        const uLower = uStr.toLowerCase();
        const tLower = (title || '').toLowerCase();

        let description = it.description || '';

        // Resolucion determinista y fidedigna contra recursos extraidos (.RTB)
        let matched = false;
        for (const rule of embedSanitizeRules) {
          if (rule.match(uLower, tLower)) {
            src = rule.src;
            if (rule.title) title = rule.title;
            if (rule.description) description = rule.description;
            matched = true;
            break;
          }
        }

        if (!matched && !src && it.previewUrl) {
          const m = resEntries.find(re => it.previewUrl.includes(re.name) || (re.filename && it.previewUrl.includes(re.filename)));
          if (m) src = m.localPath;
        } else if (!matched && !src && uStr.includes('youtube.com')) {
          const yt = resEntries.find(re => re.filename && (re.filename.includes('=s900') || re.filename.includes('default.jpg') || (re.name && re.name.includes('default.jpg'))));
          if (yt) src = yt.localPath;
        }

        if (!matched && src && (src.includes('3458764518028914135.png') || src.includes('3458764517918099491.png'))) {
          src = '';
        }

        return {
          id: it.id || 'embed_' + Math.random(),
          type: 'embed',
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          title: title || domain || 'Enlace',
          domain: domain || 'ENLACE',
          url: uStr,
          src: src || '',
          description
        };
      }
      if (it.type === 'connector' || it.type === 'curve') {
        let startPoint = { x: b.x, y: b.y };
        let endPoint = { x: b.x + b.width, y: b.y + b.height };

        if (it.start?.item && itemsById.has(it.start.item)) {
          const s = getWorldBounds(itemsById.get(it.start.item));
          const pos = it.start.position || { x: 0.5, y: 0.5 };
          startPoint = { x: s.x + s.width * pos.x, y: s.y + s.height * pos.y };
        } else if (it.start?.point) {
          startPoint = it.start.point;
        }

        if (it.end?.item && itemsById.has(it.end.item)) {
          const e = getWorldBounds(itemsById.get(it.end.item));
          const pos = it.end.position || { x: 0.5, y: 0.5 };
          endPoint = { x: e.x + e.width * pos.x, y: e.y + e.height * pos.y };
        } else if (it.end?.point) {
          endPoint = it.end.point;
        }

        return {
          id: it.id || 'conn_' + Math.random(),
          type: 'connector',
          start: startPoint,
          end: endPoint,
          color: mapColor(it.style?.strokeColor || '#1a1a1a'),
          strokeWidth: it.style?.strokeWidth || 2
        };
      }
      return it;
    });
  }

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    await handleImportFile(file);
    fileInput.value = '';
  });

  // Galeria de recursos de extracted_board
  const btnToggleAssets = document.getElementById('btn-toggle-assets');
  const btnCloseDrawer = document.getElementById('btn-close-drawer');

  btnToggleAssets?.addEventListener('click', () => {
    assetsDrawer.classList.toggle('visible');
    if (assetsDrawer.classList.contains('visible') && assetsContainer.children.length === 0) {
      loadAssetsThumbnails();
    }
  });

  btnCloseDrawer?.addEventListener('click', () => {
    assetsDrawer.classList.remove('visible');
  });

  async function loadAssetsThumbnails() {
    try {
      const res = await fetch('whiteboard/assets_index.json');
      if (!res.ok) return;
      const list = await res.json();
      assetsContainer.innerHTML = '';

      list.forEach(item => {
        const thumb = document.createElement('div');
        thumb.className = 'asset-thumb';
        const img = document.createElement('img');
        img.src = resolveImageSrc('../extracted_board/' + item.Name);
        const lbl = document.createElement('span');
        lbl.innerText = item.Name;

        thumb.appendChild(img);
        thumb.appendChild(lbl);

        thumb.addEventListener('click', () => {
          // Agregar imagen al centro de la vista
          engine.saveSnapshot();
          const center = engine.screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
          const newImgItem = {
            id: 'img_' + Date.now(),
            type: 'image',
            src: '../extracted_board/' + item.Name,
            x: center.x - 150,
            y: center.y - 100,
            width: 300,
            height: 200,
            zIndex: engine.getTopZIndex()
          };
          engine.items.push(newImgItem);
          engine.selectedItemIds.clear();
          engine.selectedItemIds.add(newImgItem.id);
          engine.render();
          assetsDrawer.classList.remove('visible');
        });

        assetsContainer.appendChild(thumb);
      });
    } catch (e) {
      console.warn('No se pudo cargar la galeria de assets:', e);
    }
  }

  // =========================================================
  // NOTIFICACIONES TOAST (Sistema global para operaciones)
  // =========================================================
  let devToastTimer = null;
  function showDevToast(msg) {
    let toast = document.getElementById('dev-toast-notification');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'dev-toast-notification';
      toast.className = 'dev-toast-notification';
      document.body.appendChild(toast);
    }
    toast.innerText = msg;
    toast.classList.add('visible');
    clearTimeout(devToastTimer);
    devToastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, 2400);
  }

  // Aviso con botones (p. ej. "Ya lo tenías guardado · Ver"). actions: [{ label, onClick }]
  let actionToastTimer = null;
  function showActionToast(message, actions = [], duration = 8000) {
    let toast = document.getElementById('action-toast-notification');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'action-toast-notification';
      toast.className = 'action-toast-notification';
      document.body.appendChild(toast);
    }
    toast.innerHTML = '';
    const text = document.createElement('span');
    text.className = 'action-toast-text';
    text.textContent = message;
    toast.appendChild(text);
    const hide = () => {
      toast.classList.remove('visible');
      clearTimeout(actionToastTimer);
    };
    actions.forEach(action => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'action-toast-btn';
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        hide();
        action.onClick?.();
      });
      toast.appendChild(btn);
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'action-toast-close';
    closeBtn.title = 'Cerrar';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', hide);
    toast.appendChild(closeBtn);
    toast.classList.add('visible');
    clearTimeout(actionToastTimer);
    actionToastTimer = setTimeout(hide, duration);
  }

  // =========================================================
  // ENLACES REPETIDOS: avisar si una URL ya estaba guardada en algún tablero
  // =========================================================
  const TRACKING_URL_PARAMS = /^(utm_\w+|fbclid|gclid|igshid|si|feature|ref|ref_src|s)$/i;

  // Forma comparable de una URL: sin protocolo, www, barra final, ancla ni parámetros de seguimiento
  function normalizeUrlForCompare(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    let str = rawUrl.trim();
    if (!str) return '';
    if (!/^https?:\/\//i.test(str)) str = 'https://' + str;
    try {
      const u = new URL(str);
      let host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
      if (host === 'twitter.com') host = 'x.com';
      const ytId = extractYouTubeVideoId(str);
      if (ytId) return `youtube.com/watch?v=${ytId}`;
      const params = Array.from(u.searchParams.entries())
        .filter(([key]) => !TRACKING_URL_PARAMS.test(key))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, val]) => `${key}=${val}`)
        .join('&');
      const path = u.pathname.replace(/\/+$/, '');
      return `${host}${path}${params ? '?' + params : ''}`;
    } catch (e) {
      return str.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[\/#?]+$/, '');
    }
  }

  async function findSavedUrlOccurrences(rawUrl, excludeItemIds = []) {
    const target = normalizeUrlForCompare(rawUrl);
    if (!target) return [];
    const exclude = new Set(excludeItemIds.map(String));
    const allBoards = await loadAllBoardsForBrainIndex();
    const found = [];
    const seenIds = new Set(); // la misma tarjeta en un marco compartido está en varios tableros: cuenta una vez
    allBoards.forEach(b => {
      b.items.forEach(it => {
        if (!it || exclude.has(String(it.id)) || typeof it.url !== 'string' || !it.url) return;
        if (normalizeUrlForCompare(it.url) === target) {
          if (seenIds.has(String(it.id))) return;
          seenIds.add(String(it.id));
          found.push({ boardId: b.id, boardTitle: b.title, itemId: it.id, createdMs: engine.getItemCreatedAtMs(it) || 0 });
        }
      });
    });
    return found.sort((a, b) => a.createdMs - b.createdMs);
  }

  function describeUrlOccurrence(occ) {
    const when = occ.createdMs ? ` el ${engine.formatDateParts(occ.createdMs).formattedDate}` : '';
    return `«${occ.boardTitle}»${when}`;
  }

  async function warnIfUrlAlreadySaved(rawUrl, newItemId = null) {
    try {
      const found = await findSavedUrlOccurrences(rawUrl, newItemId ? [newItemId] : []);
      if (found.length === 0) return;
      const first = found[0];
      const extra = found.length > 1 ? ` (y ${found.length - 1} ${found.length - 1 === 1 ? 'vez más' : 'veces más'})` : '';
      showActionToast(`Este enlace ya lo tenías en ${describeUrlOccurrence(first)}${extra}`, [
        { label: 'Ver', onClick: () => jumpToBoardAndItemFromAi(first.boardId, first.itemId) }
      ]);
    } catch (e) {
      console.warn('No se pudo comprobar si el enlace estaba repetido:', e);
    }
  }

  // Listener para actualizaciones automáticas de Brain Board
  const updateApplyingOverlay = document.getElementById('update-applying-overlay');
  const updateApplyingText = document.getElementById('update-applying-text');

  try {
    if (typeof window !== 'undefined' && window.require) {
      const electronModule = window.require('electron');
      if (electronModule && electronModule.ipcRenderer) {
        electronModule.ipcRenderer.on('updater-message', (_event, data) => {
          if (!data) return;
          if (data.status === 'applying') {
            if (updateApplyingOverlay) {
              if (updateApplyingText && data.text) {
                updateApplyingText.textContent = data.text;
              }
              updateApplyingOverlay.style.display = 'flex';
            }
          } else if (data.text) {
            showDevToast(data.text);
          }
        });
      }
    }
  } catch (_e) {}

  // =========================================================
  // SISTEMA PROFESIONAL DE COPIAR Y PEGAR (TIPO MIRO)
  // Soporte entre tableros, grupos, conectores, marcos y multimedia
  // =========================================================

  let pasteCascadeCount = 0;
  let lastPasteTargetWorld = null;
  let currentMouseScreen = null;
  let isPasting = false;

  window.addEventListener('pointermove', (e) => {
    currentMouseScreen = { x: e.clientX, y: e.clientY };
  }, { passive: true });

  function computeItemBounds(it) {
    if (!it) return { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100, centerX: 50, centerY: 50 };

    if (it.type === 'connector') {
      const xs = [];
      const ys = [];
      if (it.start && Number.isFinite(it.start.x) && Number.isFinite(it.start.y)) {
        xs.push(it.start.x);
        ys.push(it.start.y);
      }
      if (it.end && Number.isFinite(it.end.x) && Number.isFinite(it.end.y)) {
        xs.push(it.end.x);
        ys.push(it.end.y);
      }
      if (Array.isArray(it.controlPoints)) {
        it.controlPoints.forEach(p => {
          if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
            xs.push(p.x);
            ys.push(p.y);
          }
        });
      }
      if (xs.length === 0) return { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100, centerX: 50, centerY: 50 };
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      return { minX, minY, maxX, maxY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2 };
    }

    if (it.type === 'pen' && Array.isArray(it.points) && it.points.length > 0) {
      const xs = it.points.map(p => p.x).filter(Number.isFinite);
      const ys = it.points.map(p => p.y).filter(Number.isFinite);
      if (xs.length > 0) {
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        return { minX, minY, maxX, maxY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2 };
      }
    }

    const x = Number.isFinite(it.x) ? it.x : 0;
    const y = Number.isFinite(it.y) ? it.y : 0;
    const w = Number.isFinite(it.width) ? it.width : (it.type === 'text' ? 120 : 100);
    const h = Number.isFinite(it.height) ? it.height : (it.type === 'text' ? 40 : 100);
    return {
      minX: x,
      minY: y,
      maxX: x + w,
      maxY: y + h,
      width: w,
      height: h,
      centerX: x + w / 2,
      centerY: y + h / 2
    };
  }

  function computeItemsBounds(items) {
    if (!items || items.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    items.forEach(it => {
      const b = computeItemBounds(it);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    });
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2
    };
  }

  function getItemsToCopy() {
    if (!engine || !engine.selectedItemIds || engine.selectedItemIds.size === 0) return [];

    const itemsMap = new Map();
    // 1. Añadir todos los elementos explícitamente seleccionados
    engine.items.forEach(it => {
      if (engine.selectedItemIds.has(it.id)) {
        itemsMap.set(it.id, it);
        // Lo unido se copia junto
        engine.getGroupMembers(it).forEach(g => itemsMap.set(g.id, g));
      }
    });

    // 2. Si hay marcos (frames) seleccionados, incluir automáticamente todos sus elementos internos
    const selectedFrames = Array.from(itemsMap.values()).filter(it => it.type === 'frame');
    if (selectedFrames.length > 0) {
      engine.items.forEach(child => {
        if (!itemsMap.has(child.id)) {
          for (const frame of selectedFrames) {
            if (child.id !== frame.id && (child.parentId === frame.id || (engine.isItemInsideFrame && engine.isItemInsideFrame(child, frame)))) {
              itemsMap.set(child.id, child);
              break;
            }
          }
        }
      });
    }

    // 3. Incluir conectores que enlacen elementos del grupo copiado
    engine.items.forEach(it => {
      if (it.type === 'connector' && !itemsMap.has(it.id)) {
        if (it.start?.item && it.end?.item && itemsMap.has(it.start.item) && itemsMap.has(it.end.item)) {
          itemsMap.set(it.id, it);
        }
      }
    });

    return Array.from(itemsMap.values());
  }

  function getSystemClipboardText() {
    let clipText = '';
    try {
      if (window.brainBoard?.clipboard?.readText) {
        clipText = window.brainBoard.clipboard.readText() || '';
      } else if (window.miro?.clipboard?.readText) {
        clipText = window.miro.clipboard.readText() || '';
      } else {
        const electron = typeof window.require === 'function' ? window.require('electron') : null;
        if (electron?.clipboard?.readText) {
          clipText = electron.clipboard.readText() || '';
        }
      }
    } catch (e) {}
    return (clipText || '').trim();
  }

  // Cada vía se prueba por separado: en Electron recientes la del preload falla y antes cortaba las demás,
  // así que lo copiado en el tablero no llegaba al portapapeles y Ctrl+V pegaba lo copiado fuera
  function writeSystemClipboardText(text) {
    if (!text) return;
    const attempts = [
      () => window.brainBoard?.clipboard?.writeText && (window.brainBoard.clipboard.writeText(text), true),
      () => window.miro?.clipboard?.writeText && (window.miro.clipboard.writeText(text), true),
      () => {
        const electron = typeof window.require === 'function' ? window.require('electron') : null;
        return Boolean(electron?.clipboard?.writeText && (electron.clipboard.writeText(text), true));
      }
    ];
    for (const attempt of attempts) {
      try {
        if (attempt()) return;
      } catch (e) {}
    }
    try {
      window.require('electron').ipcRenderer.invoke('brainboard-clipboard-write-text', text).catch(() => {});
      return;
    } catch (e) {}
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  let lastClipTextOnBlur = null;
  window.addEventListener('blur', () => {
    try {
      lastClipTextOnBlur = getSystemClipboardText();
    } catch (e) {}
  });

  window.addEventListener('focus', () => {
    try {
      const currentText = getSystemClipboardText();
      // Si el portapapeles cambió mientras la ventana de BrainBoard estuvo en segundo plano
      if (lastClipTextOnBlur !== null && currentText !== lastClipTextOnBlur) {
        if (!currentText.includes('"source":"brainboard"')) {
          // El usuario copió deliberadamente un texto/enlace en otra aplicación (Chrome, Notepad, etc.)
          window.__brainboardLastCopySource = 'external';
          try {
            localStorage.setItem('brainboard_last_copy_source', 'external');
          } catch (e) {}
        }
      }
    } catch (e) {}
  });

  function copySelectedToClipboard() {
    const itemsToCopy = getItemsToCopy();
    if (!itemsToCopy || itemsToCopy.length === 0) {
      showDevToast('Selecciona algún elemento para copiar');
      return false;
    }

    // Registrar el texto externo que ya existía en el portapapeles justo antes de copiar en el tablero
    const prevExtText = getSystemClipboardText();
    window.__brainboardExternalTextBeforeBoardCopy = prevExtText;
    try {
      localStorage.setItem('brainboard_ext_text_before_copy', prevExtText);
    } catch (e) {}

    // Limpiar propiedades no serializables como imgElement
    const cleanItems = itemsToCopy.map(it => {
      const copy = { ...it };
      delete copy.imgElement;
      delete copy._previewImg;
      delete copy._canvas;
      return copy;
    });

    const bounds = computeItemsBounds(cleanItems);
    const now = Date.now();
    const payload = {
      source: 'brainboard',
      version: 1,
      boardId: currentActiveBoardId,
      timestamp: now,
      bounds: bounds,
      items: JSON.parse(JSON.stringify(cleanItems))
    };

    // 1. Guardar en memoria de ventana
    window.__brainboardClipboard = payload;
    window.__brainboardLastCopySource = 'board';
    window.__brainboardLastBoardCopyTime = now;

    // 2. Guardar en localStorage para disponibilidad entre cualquier tablero
    try {
      localStorage.setItem('brainboard_clipboard', JSON.stringify(payload));
      localStorage.setItem('brainboard_last_copy_source', 'board');
      localStorage.setItem('brainboard_last_board_copy_time', String(now));
    } catch (err) {
      console.warn('No se pudo guardar en localStorage:', err);
    }

    // 3. Escribir en el portapapeles nativo de Electron del sistema
    try {
      const jsonStr = JSON.stringify(payload);
      writeSystemClipboardText(jsonStr);
    } catch (err) {}

    pasteCascadeCount = 0;
    lastPasteTargetWorld = null;

    const count = cleanItems.length;
    showDevToast(`Copiado${count > 1 ? 's ' + count + ' elementos' : ' 1 elemento'}`);
    return true;
  }

  function getStoredClipboardPayload() {
    // 1. Comprobar memoria de ventana activa
    if (window.__brainboardClipboard && window.__brainboardClipboard.source === 'brainboard' && Array.isArray(window.__brainboardClipboard.items) && window.__brainboardClipboard.items.length > 0) {
      return window.__brainboardClipboard;
    }

    // 2. Comprobar portapapeles del sistema operativo mediante API nativa de Electron
    try {
      const clipText = getSystemClipboardText();
      if (clipText && clipText.startsWith('{') && clipText.includes('"source":"brainboard"')) {
        const parsed = JSON.parse(clipText);
        if (parsed && parsed.source === 'brainboard' && Array.isArray(parsed.items) && parsed.items.length > 0) {
          window.__brainboardClipboard = parsed;
          return parsed;
        }
      }
    } catch (e) {}

    // 3. Comprobar localStorage como almacenamiento persistente compartido entre pestañas y tableros
    try {
      const raw = localStorage.getItem('brainboard_clipboard');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.source === 'brainboard' && Array.isArray(parsed.items) && parsed.items.length > 0) {
          window.__brainboardClipboard = parsed;
          return parsed;
        }
      }
    } catch (e) {}

    return null;
  }

  function getPasteTargetPosition() {
    // 1. Si el cursor del ratón está dentro del lienzo y no sobre paneles, barras de herramientas o pestañas
    if (currentMouseScreen &&
        currentMouseScreen.x > 75 && currentMouseScreen.x < (window.innerWidth - 30) &&
        currentMouseScreen.y > 90 && currentMouseScreen.y < (window.innerHeight - 30)) {
      const drawer = document.getElementById('board-controller-drawer');
      const drawerRect = drawer?.getBoundingClientRect();
      const isOverDrawer = drawer && drawer.classList.contains('open') && drawerRect &&
        currentMouseScreen.x >= drawerRect.left && currentMouseScreen.x <= drawerRect.right &&
        currentMouseScreen.y >= drawerRect.top && currentMouseScreen.y <= drawerRect.bottom;

      if (!isOverDrawer && engine && typeof engine.screenToWorld === 'function') {
        return engine.screenToWorld(currentMouseScreen.x, currentMouseScreen.y);
      }
    }

    // 2. Si el ratón está sobre pestañas, menús superiores o fuera, pegar en el CENTRO del viewport actual del tablero
    if (engine && typeof engine.screenToWorld === 'function') {
      return engine.screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
    }
    return { x: 0, y: 0 };
  }

  function pasteClipboardItems(payload, options = {}) {
    const p = payload || getStoredClipboardPayload();
    if (!p || !Array.isArray(p.items) || p.items.length === 0) {
      showDevToast('El portapapeles está vacío');
      return false;
    }

    // Determinar posición objetivo (cursor del ratón en el tablero actual o centro de la pantalla)
    let targetX, targetY;
    if (options.targetX !== undefined && options.targetY !== undefined) {
      targetX = options.targetX;
      targetY = options.targetY;
    } else {
      const mousePos = getPasteTargetPosition();
      // Cascada de +30px si se pega varias veces seguidas en la misma posición (comportamiento Miro/Figma)
      if (lastPasteTargetWorld && Math.hypot(mousePos.x - lastPasteTargetWorld.x, mousePos.y - lastPasteTargetWorld.y) < 15) {
        pasteCascadeCount++;
      } else {
        pasteCascadeCount = 0;
      }
      lastPasteTargetWorld = { ...mousePos };

      const offset = pasteCascadeCount * 30;
      targetX = mousePos.x + offset;
      targetY = mousePos.y + offset;
    }

    const bounds = p.bounds || computeItemsBounds(p.items);
    const sourceCenterX = bounds ? bounds.centerX : 0;
    const sourceCenterY = bounds ? bounds.centerY : 0;

    const dx = targetX - sourceCenterX;
    const dy = targetY - sourceCenterY;

    // Calcular zIndex para colocar los elementos pegados al frente de los elementos existentes
    const currentMaxZ = engine.getTopZIndex();
    const minPastedZ = p.items.reduce((min, it) => Math.min(min, typeof it.zIndex === 'number' ? it.zIndex : 10), Infinity);
    const zBaseOffset = Number.isFinite(minPastedZ) ? (currentMaxZ + 5 - minPastedZ) : 10;

    const idMap = new Map();
    const newClones = [];
    const nowIso = new Date().toISOString();

    // Paso 1: Clonar y generar nuevos IDs únicos para cada elemento
    p.items.forEach(it => {
      const clone = JSON.parse(JSON.stringify(it));
      if (clone.imgElement) delete clone.imgElement;
      delete clone.sharedId; delete clone.sharedRev; // lo pegado es una copia normal, no el marco compartido
      const newId = (it.type || 'item') + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      idMap.set(it.id, newId);
      clone.id = newId;
      clone.createdAt = nowIso;
      clone.updatedAt = nowIso;

      if (typeof clone.zIndex === 'number') {
        clone.zIndex += zBaseOffset;
      } else {
        clone.zIndex = currentMaxZ + 5;
      }

      newClones.push(clone);
    });

    // Paso 2: Trasladar coordenadas y remapear referencias entre elementos y conectores
    const pasteGroupStamp = Date.now().toString(36);
    newClones.forEach(clone => {
      if (clone.type === 'connector') {
        if (clone.start && Number.isFinite(clone.start.x)) clone.start.x += dx;
        if (clone.start && Number.isFinite(clone.start.y)) clone.start.y += dy;
        if (clone.end && Number.isFinite(clone.end.x)) clone.end.x += dx;
        if (clone.end && Number.isFinite(clone.end.y)) clone.end.y += dy;
        if (Array.isArray(clone.controlPoints)) {
          clone.controlPoints.forEach(pt => {
            if (pt && Number.isFinite(pt.x)) pt.x += dx;
            if (pt && Number.isFinite(pt.y)) pt.y += dy;
          });
        }

        // Remapear extremos si los elementos enlazados también fueron copiados
        if (clone.start && clone.start.item) {
          if (idMap.has(clone.start.item)) {
            clone.start.item = idMap.get(clone.start.item);
          } else {
            clone.start.item = null;
          }
        }
        if (clone.end && clone.end.item) {
          if (idMap.has(clone.end.item)) {
            clone.end.item = idMap.get(clone.end.item);
          } else {
            clone.end.item = null;
          }
        }
      } else if (clone.type === 'pen' && Array.isArray(clone.points)) {
        clone.points.forEach(pt => {
          if (pt && Number.isFinite(pt.x)) pt.x += dx;
          if (pt && Number.isFinite(pt.y)) pt.y += dy;
        });
        if (Number.isFinite(clone.x)) clone.x += dx;
        if (Number.isFinite(clone.y)) clone.y += dy;
      } else {
        if (Number.isFinite(clone.x)) clone.x += dx;
        if (Number.isFinite(clone.y)) clone.y += dy;

        // Si pertenece a un marco clonado remapearlo, de lo contrario desvincular
        if (clone.parentId && idMap.has(clone.parentId)) {
          clone.parentId = idMap.get(clone.parentId);
        } else {
          delete clone.parentId;
        }
      }
      // Las copias de un grupo forman un grupo nuevo
      delete clone.attachedTo;
      if (clone.linkGroup) clone.linkGroup = 'paste_' + clone.linkGroup + '_' + pasteGroupStamp;
    });

    // Paso 3: Guardar snapshot para Deshacer (Ctrl+Z) y añadir elementos al lienzo
    engine.saveSnapshot();
    engine.items.push(...newClones);

    // Paso 4: Seleccionar automáticamente los nuevos elementos pegados
    engine.selectedItemIds.clear();
    newClones.forEach(c => engine.selectedItemIds.add(c.id));
    if (engine.onSelectionChange) engine.onSelectionChange(Array.from(engine.selectedItemIds));

    // Paso 5: Renderizar y auto-guardar
    engine.render();
    autoSaveBoardImmediately();

    const count = newClones.length;
    showDevToast(`Pegado${count > 1 ? 's ' + count + ' elementos' : ' 1 elemento'}`);
    return true;
  }

  function duplicateSelectedItems() {
    const itemsToCopy = getItemsToCopy();
    if (itemsToCopy.length === 0) return;

    const bounds = computeItemsBounds(itemsToCopy);
    const payload = {
      source: 'brainboard',
      version: 1,
      bounds: bounds,
      items: JSON.parse(JSON.stringify(itemsToCopy))
    };

    pasteClipboardItems(payload, {
      targetX: bounds.centerX + 30,
      targetY: bounds.centerY + 30,
      isDuplicate: true
    });
  }

  function extractYouTubeVideoId(url) {
    if (!url) return '';
    try {
      const u = new URL(url);
      const host = u.hostname.toLowerCase();
      if (host.includes('youtube.com')) {
        const v = u.searchParams.get('v');
        if (v) return v;
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'v') return parts[1] || '';
      } else if (host.includes('youtu.be')) {
        return u.pathname.replace(/^\//, '').split('?')[0] || '';
      }
    } catch (e) {}
    return '';
  }

  // Hueco de imagen de la plantilla "Galería de referencias": el seleccionado o el que está bajo el punto de pegado
  function findImagePlaceholderTarget(worldPos) {
    if (engine.selectedItemIds.size === 1) {
      const sel = engine.items.find(it => engine.selectedItemIds.has(it.id));
      if (sel?.isImagePlaceholder) return sel;
    }
    if (!worldPos) return null;
    const candidates = engine.items.filter(it => it.isImagePlaceholder &&
      worldPos.x >= it.x && worldPos.x <= it.x + it.width &&
      worldPos.y >= it.y && worldPos.y <= it.y + it.height);
    return candidates[candidates.length - 1] || null;
  }

  // Única tarjeta de enlace seleccionada (para unirle una imagen)
  function getSelectedLinkCard() {
    if (engine.selectedItemIds.size !== 1) return null;
    const sel = engine.items.find(it => engine.selectedItemIds.has(it.id));
    return engine.isLinkCard(sel) ? sel : null;
  }

  // Coloca una imagen a la derecha de la tarjeta (con su alto, sin deformar) y la une a ella.
  // Si la tarjeta ya tiene imágenes, va a continuación de la última.
  function attachNewImageBesideCard(imgItem, card, w, h) {
    const height = Math.max(60, card.height || 135);
    imgItem.height = height;
    imgItem.width = Math.round(height * ((w || 400) / (h || 300)));
    const right = engine.getAttachedImages(card).reduce((max, im) => Math.max(max, im.x + (im.width || 0)), card.x + (card.width || 0));
    imgItem.x = Math.round(right + 16);
    imgItem.y = Math.round(card.y);
    engine.attachImageToCard(imgItem, card);
  }

  function pasteExternalImage(dataUrl, imgWidth = null, imgHeight = null, targetWorldPos = null, options = {}) {
    const target = targetWorldPos || getPasteTargetPosition();
    const placeholder = findImagePlaceholderTarget(target);
    // Pegar con una tarjeta de enlace seleccionada: la imagen se une a ella (o a la tarjeta indicada)
    const card = options.card || (options.fromPaste && !placeholder ? getSelectedLinkCard() : null);
    const handleAddImage = (w, h) => {
      let finalW = w || 400;
      let finalH = h || 300;
      const maxDim = 800;
      if (finalW > maxDim || finalH > maxDim) {
        const ratio = Math.min(maxDim / finalW, maxDim / finalH);
        finalW = Math.round(finalW * ratio);
        finalH = Math.round(finalH * ratio);
      }

      engine.saveSnapshot();
      const nowIso = new Date().toISOString();
      const imgItem = {
        id: 'pasted_img_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        type: 'image',
        createdAt: nowIso,
        updatedAt: nowIso,
        src: saveDataUrlAsImageFile(dataUrl) || dataUrl,
        x: target.x - finalW / 2,
        y: target.y - finalH / 2,
        width: finalW,
        height: finalH,
        zIndex: engine.getTopZIndex()
      };

      // La imagen ocupa el hueco (encajada sin deformar) y el hueco desaparece
      if (placeholder && engine.items.includes(placeholder)) {
        const fit = Math.min(placeholder.width / (w || 400), placeholder.height / (h || 300));
        imgItem.width = Math.round((w || 400) * fit);
        imgItem.height = Math.round((h || 300) * fit);
        imgItem.x = Math.round(placeholder.x + (placeholder.width - imgItem.width) / 2);
        imgItem.y = Math.round(placeholder.y + (placeholder.height - imgItem.height) / 2);
        if (placeholder.parentId) imgItem.parentId = placeholder.parentId;
        if (typeof placeholder.zIndex === 'number') imgItem.zIndex = placeholder.zIndex;
        engine.items = engine.items.filter(it => it.id !== placeholder.id);
      }

      const attached = Boolean(card && engine.items.includes(card) && !placeholder);
      if (attached) attachNewImageBesideCard(imgItem, card, w, h);

      engine.items.push(imgItem);
      engine.selectedItemIds.clear();
      engine.selectedItemIds.add(attached ? card.id : imgItem.id);
      if (engine.onSelectionChange) engine.onSelectionChange([attached ? card.id : imgItem.id]);
      engine.render();
      autoSaveBoard();
      showDevToast(attached ? 'Imagen unida al enlace' : 'Imagen pegada');
    };

    if (imgWidth && imgHeight && imgWidth > 0 && imgHeight > 0) {
      handleAddImage(imgWidth, imgHeight);
    } else {
      const img = new Image();
      img.onload = () => handleAddImage(img.naturalWidth, img.naturalHeight);
      img.onerror = () => handleAddImage(400, 300);
      img.src = dataUrl;
    }
  }

  function pasteExternalUrl(text, targetWorldPos = null) {
    const target = targetWorldPos || getPasteTargetPosition();
    let cleanUrl = text.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = 'https://' + cleanUrl;
    }
    const domain = engine.extractDomain(cleanUrl);
    let title = '';

    // Intentar leer título desde bookmark o HTML del portapapeles si coincide
    try {
      if (window.brainBoard?.clipboard?.readBookmark) {
        const bm = window.brainBoard.clipboard.readBookmark();
        if (bm && bm.title && bm.url && bm.url.toLowerCase() === cleanUrl.toLowerCase()) {
          title = bm.title;
        }
      }
      if (!title && window.brainBoard?.clipboard?.readHTML) {
        const html = window.brainBoard.clipboard.readHTML() || '';
        const matchTitle = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (matchTitle && matchTitle[1]) title = matchTitle[1].trim();
      }
    } catch (e) {}

    if (!title || title.toLowerCase().includes('antes de ir a youtube') || title.toLowerCase().includes('before you continue to youtube')) {
      title = engine.extractTitle(cleanUrl) || domain;
    }

    // Miniatura de YouTube si aplica
    let previewSrc = '';
    const ytId = extractYouTubeVideoId(cleanUrl);
    if (ytId) {
      previewSrc = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
    } else {
      // Buscar coincidencia en recursos existentes
      const resMap = window.__resourcesMap || {};
      const resEntries = Object.values(resMap);
      const host = domain.split('.')[0].toLowerCase();
      if (host.length > 2) {
        const dm = resEntries.find(re => (re.name && re.name.toLowerCase().includes(host)) || (re.filename && re.filename.toLowerCase().includes(host)));
        if (dm) previewSrc = dm.localPath;
      }
    }

    const hasThumbnail = Boolean(previewSrc);
    const cardWidth = hasThumbnail ? 320 : 280;
    const cardHeight = hasThumbnail ? 260 : 130;

    engine.saveSnapshot();
    const nowIso = new Date().toISOString();
    const newEmbed = {
      id: 'embed_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type: 'embed',
      createdAt: nowIso,
      updatedAt: nowIso,
      x: target.x - cardWidth / 2,
      y: target.y - cardHeight / 2,
      width: cardWidth,
      height: cardHeight,
      title: title,
      domain: domain,
      url: cleanUrl,
      src: previewSrc,
      description: '',
      zIndex: engine.getTopZIndex()
    };

    engine.items.push(newEmbed);
    engine.selectedItemIds.clear();
    engine.selectedItemIds.add(newEmbed.id);
    if (engine.onSelectionChange) engine.onSelectionChange([newEmbed.id]);
    engine.render();
    autoSaveBoard();
    showDevToast('Enlace web pegado');

    enrichEmbedFromUrl(newEmbed, cleanUrl, { resizeOnImage: true });
    warnIfUrlAlreadySaved(cleanUrl, newEmbed.id);
  }

  // Carga asíncrona de metadatos web (Open Graph: og:image, título real, descripción) en una tarjeta de enlace
  function enrichEmbedFromUrl(embed, url, { resizeOnImage = true } = {}) {
    if (!embed || !url) return;
    const domain = engine.extractDomain(url);
    embed.domain = domain;
    if (!embed.title || /^pega aquí/i.test(embed.title)) {
      embed.title = engine.extractTitle(url) || domain;
    }
    const ytId = extractYouTubeVideoId(url);
    if (ytId && !embed.src) {
      embed.src = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
    }
    engine.render();

    const fetchApi = window.brainBoard?.fetchUrlMetadata || window.miro?.fetchUrlMetadata;
    if (!fetchApi) return;
    fetchApi(url).then(meta => {
      if (!meta) return;
      let modified = false;

      if (meta.title && meta.title.length > 2 && meta.title !== domain) {
        embed.title = meta.title;
        modified = true;
      }

      if (meta.description && (!embed.description || /^pega aquí|^selecciona la tarjeta/i.test(embed.description))) {
        embed.description = meta.description;
        modified = true;
      }

      if (meta.image) {
        embed.src = meta.image;
        if (resizeOnImage) {
          embed.width = 320;
          embed.height = 260;
        }
        modified = true;
      }

      if (modified) {
        engine.render();
        autoSaveBoard();
      }
    }).catch(err => {
      console.warn('No se pudieron obtener metadatos de la URL:', err);
    });
  }

  // =========================================================
  // TARJETAS DE CARPETA / ARCHIVO DEL EQUIPO
  // =========================================================

  // Ruta local a partir de un texto pegado: "C:\...", \\servidor\..., file:///... (con o sin comillas de "Copiar como ruta de acceso")
  function parseLocalPath(text) {
    if (!text || typeof window.require !== 'function') return null;
    let s = String(text).trim();
    if (!s || s.includes('\n')) return null;
    s = s.replace(/^["']+|["']+$/g, '').trim();
    if (/^file:\/\//i.test(s)) {
      try {
        s = decodeURIComponent(s.replace(/^file:\/\/\/?/i, '')).replace(/\//g, '\\');
      } catch (e) {
        return null;
      }
    }
    if (!/^[a-zA-Z]:[\\/]/.test(s) && !/^\\\\[^\\]+\\[^\\]+/.test(s)) return null;
    return s.replace(/[\\/]+$/, '') || s;
  }

  // Lo que el portapapeles tiene además de texto: ruta copiada con Ctrl+C en el Explorador e imagen.
  // Se lee directamente si la ventana tiene `clipboard` (Electron 31 del instalador) y si no, desde el proceso principal.
  async function readClipboardExtras() {
    let extras = { filePath: null, hasImage: false };
    try {
      const electron = window.require('electron');
      if (electron.clipboard?.readBuffer) {
        const buf = electron.clipboard.readBuffer('FileNameW');
        if (buf && buf.length) extras.filePath = buf.toString('ucs2').replace(/\0+$/g, '').split('\0')[0].trim() || null;
        const img = electron.clipboard.readImage();
        extras.hasImage = Boolean(img && !img.isEmpty());
      } else {
        extras = { ...extras, ...(await electron.ipcRenderer.invoke('brainboard-clipboard-info')) };
      }
    } catch (e) {}
    // Electron no siempre ve las imágenes copiadas desde el navegador (en la 45 readImage() sale vacía);
    // la API del navegador sí: basta con mirar los tipos, sin leer la imagen
    if (!extras.hasImage && navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read();
        extras.hasImage = items.some(item => item.types.some(t => t.startsWith('image/')));
      } catch (e) {}
    }
    return extras;
  }

  function getLocalPathInfo(localPath) {
    try {
      const st = window.require('fs').statSync(localPath);
      return { isDir: st.isDirectory() };
    } catch (e) {
      return null;
    }
  }

  function createLocalPathCard(localPath, isDir, targetWorldPos = null, { select = true } = {}) {
    const target = targetWorldPos || getPasteTargetPosition();
    const path = window.require('path');
    const nowIso = new Date().toISOString();
    const card = {
      id: 'folder_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type: 'folder',
      createdAt: nowIso,
      updatedAt: nowIso,
      path: localPath,
      title: path.basename(localPath) || localPath,
      isFile: !isDir,
      expanded: false,
      width: 340,
      height: 0,
      // Encima de todo lo que ya hay (al desplegarse no debe quedar tapada)
      zIndex: engine.items.reduce((max, it) => Math.max(max, engine.getDefaultZIndex(it)), 0) + 1
    };
    card.height = engine.computeFolderCardHeight(card);
    card.x = Math.round(target.x - card.width / 2);
    card.y = Math.round(target.y - card.height / 2);
    engine.items.push(card);
    if (select) {
      engine.selectedItemIds.clear();
      engine.selectedItemIds.add(card.id);
      if (engine.onSelectionChange) engine.onSelectionChange([card.id]);
    }
    return card;
  }

  function pasteLocalPathCard(localPath, isDir, targetWorldPos = null) {
    engine.saveSnapshot();
    createLocalPathCard(localPath, isDir, targetWorldPos);
    engine.render();
    updateMinimap();
    autoSaveBoard();
    showDevToast(isDir ? 'Carpeta añadida al tablero' : 'Archivo añadido al tablero');
  }

  // Abrir una carpeta (en el Explorador) o un archivo (con su programa) del equipo
  // Lo abre el proceso principal: shell.openPath llamado desde la ventana no llega a responder
  async function openLocalPath(localPath) {
    localPath = engine.resolveLocalPath(localPath);
    if (!localPath) return;
    // Si no existe, Windows abre su propio aviso modal y la llamada no vuelve hasta cerrarlo: avisar aquí
    if (!getLocalPathInfo(localPath)) {
      showDevToast('No se encuentra en este equipo: ' + localPath);
      return;
    }
    try {
      const err = await window.require('electron').ipcRenderer.invoke('brainboard-open-path', localPath);
      if (err) showDevToast(`No se pudo abrir: ${err}`);
    } catch (e) {
      showDevToast('No se pudo abrir esa ruta');
    }
  }

  function pasteExternalText(text, targetWorldPos = null) {
    const target = targetWorldPos || getPasteTargetPosition();
    engine.saveSnapshot();
    const isShort = text.length < 120;
    const w = isShort ? 200 : 320;
    const h = isShort ? 200 : 160;
    const nowIso = new Date().toISOString();
    const newItem = {
      id: 'text_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type: isShort ? 'sticky_note' : 'text',
      createdAt: nowIso,
      updatedAt: nowIso,
      x: target.x - w / 2,
      y: target.y - h / 2,
      width: w,
      height: h,
      text: text,
      color: '#fff9b1',
      zIndex: engine.getTopZIndex()
    };
    engine.items.push(newItem);
    engine.selectedItemIds.clear();
    engine.selectedItemIds.add(newItem.id);
    if (engine.onSelectionChange) engine.onSelectionChange([newItem.id]);
    engine.render();
    autoSaveBoard();
    showDevToast('Texto pegado');
  }

  async function executePasteAction(pasteEvent = null, targetWorldPos = null) {
    if (isPasting) return;
    isPasting = true;
    setTimeout(() => { isPasting = false; }, 150);

    // Obtener texto del portapapeles del sistema (Electron directo, bridge, pasteEvent o navigator)
    let clipText = getSystemClipboardText();

    if (!clipText && pasteEvent?.clipboardData) {
      try {
        clipText = (pasteEvent.clipboardData.getData('text') || '').trim();
      } catch (e) {}
    }

    if (!clipText && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        clipText = (await navigator.clipboard.readText() || '').trim();
      } catch (e) {}
    }

    const trimmedText = (clipText || '').trim();

    // Prioridad 1: ELEMENTOS DE BRAIN BOARD
    // 1.a) Si el texto del portapapeles contiene el paquete JSON serializado de Brain Board
    if (trimmedText.startsWith('{') && trimmedText.includes('"source":"brainboard"')) {
      try {
        const parsed = JSON.parse(trimmedText);
        if (parsed && parsed.source === 'brainboard' && Array.isArray(parsed.items) && parsed.items.length > 0) {
          pasteClipboardItems(parsed, targetWorldPos ? { targetX: targetWorldPos.x, targetY: targetWorldPos.y } : {});
          return;
        }
      } catch (err) {}
    }

    // 1.c) Ruta de una carpeta o archivo del equipo (texto pegado o Ctrl+C sobre la carpeta en el Explorador)
    const clipExtras = await readClipboardExtras();
    const localPathCandidate = parseLocalPath(trimmedText) || (trimmedText ? null : clipExtras.filePath);
    if (localPathCandidate) {
      // Si no existe ahora (disco externo desconectado, otro equipo...) la tarjeta se crea igual y avisa en rojo;
      // sin extensión se trata como carpeta
      const info = getLocalPathInfo(localPathCandidate) || { isDir: !/\.[a-z0-9]{1,6}$/i.test(localPathCandidate) };
      pasteLocalPathCard(localPathCandidate, info.isDir, targetWorldPos);
      return;
    }

    // 1.b) Si hay datos de Brain Board en memoria o localStorage y lo último copiado fue de la pizarra
    const storedPayload = getStoredClipboardPayload();
    const lastSource = window.__brainboardLastCopySource || localStorage.getItem('brainboard_last_copy_source') || '';
    const extTextBeforeCopy = window.__brainboardExternalTextBeforeBoardCopy ?? localStorage.getItem('brainboard_ext_text_before_copy') ?? null;

    // Solo se considera que hay texto externo fresco si:
    // - Hay texto en el portapapeles y NO es de BrainBoard
    // - Y es DISTINTO del texto externo previo que ya residía en el portapapeles antes del Ctrl+C en BrainBoard
    // - O bien la última copia no provino de BrainBoard
    let hasFreshExternalText = false;
    if (trimmedText.length > 0 && !trimmedText.includes('"source":"brainboard"')) {
      if (lastSource !== 'board' || !storedPayload || !Array.isArray(storedPayload.items) || storedPayload.items.length === 0) {
        hasFreshExternalText = true;
      } else if (extTextBeforeCopy !== null && trimmedText !== extTextBeforeCopy) {
        hasFreshExternalText = true;
      }
    }

    const hasFreshPasteEventImage = Boolean(pasteEvent?.clipboardData?.items && Array.from(pasteEvent.clipboardData.items).some(it => it.kind === 'file' && it.type && it.type.startsWith('image/')));

    // Una imagen copiada fuera (navegador, Photoshop, recortes...) no trae texto: hay que mirarla aparte,
    // si no se pegaría lo último que se copió dentro del tablero
    const hasSystemClipboardImage = clipExtras.hasImage;

    if (storedPayload && Array.isArray(storedPayload.items) && storedPayload.items.length > 0 && !hasFreshExternalText && !hasFreshPasteEventImage && !hasSystemClipboardImage) {
      pasteClipboardItems(storedPayload, targetWorldPos ? { targetX: targetWorldPos.x, targetY: targetWorldPos.y } : {});
      return;
    }

    // Prioridad 2: IMAGEN DEL SISTEMA OPERATIVO O APLICACIÓN EXTERNA
    // 2.a) Mediante items del evento 'paste' nativo de HTML5
    if (pasteEvent?.clipboardData?.items) {
      for (const it of pasteEvent.clipboardData.items) {
        if (it.kind === 'file' && it.type && it.type.startsWith('image/')) {
          const file = it.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (evt) => {
              pasteExternalImage(evt.target.result, null, null, targetWorldPos, { fromPaste: true });
            };
            reader.readAsDataURL(file);
            return;
          }
        }
      }
    }

    // 2.b) Mediante archivos del evento 'paste' nativo de HTML5
    if (pasteEvent?.clipboardData?.files && pasteEvent.clipboardData.files.length > 0) {
      for (const file of pasteEvent.clipboardData.files) {
        if (file.type && file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            pasteExternalImage(evt.target.result, null, null, targetWorldPos, { fromPaste: true });
          };
          reader.readAsDataURL(file);
          return;
        }
      }
    }

    // 2.c) Mediante API de portapapeles de Electron (directa o bridge)
    let clipImg = null;
    try {
      const electron = typeof window.require === 'function' ? window.require('electron') : null;
      if (electron?.clipboard?.readImage) {
        const img = electron.clipboard.readImage();
        if (img && !img.isEmpty()) {
          const size = img.getSize();
          clipImg = { dataUrl: img.toDataURL(), width: size.width, height: size.height };
        }
      } else if (window.brainBoard?.clipboard?.readImage) {
        clipImg = window.brainBoard.clipboard.readImage();
      } else if (window.miro?.clipboard?.readImage) {
        clipImg = window.miro.clipboard.readImage();
      }
    } catch (e) {}

    if (clipImg && clipImg.dataUrl) {
      pasteExternalImage(clipImg.dataUrl, clipImg.width, clipImg.height, targetWorldPos, { fromPaste: true });
      return;
    }

    // 2.d) Mediante navigator.clipboard.read() (fallback web estándar)
    if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
      try {
        const clipItems = await navigator.clipboard.read();
        for (const item of clipItems) {
          const imgType = item.types.find(t => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            if (blob) {
              const reader = new FileReader();
              reader.onload = (evt) => {
                pasteExternalImage(evt.target.result, null, null, targetWorldPos, { fromPaste: true });
              };
              reader.readAsDataURL(blob);
              return;
            }
          }
        }
      } catch (e) {}
    }

    // Prioridad 3: TEXTO O ENLACE EXTERNO DEL PORTAPAPELES
    if (trimmedText.length > 0) {
      const isUrl = /^https?:\/\/[^\s]+/i.test(trimmedText) || /^www\.[a-z0-9\-]+(\.[a-z0-9\-]+)+[^\s]*/i.test(trimmedText);
      if (isUrl) {
        if (/\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(trimmedText) || trimmedText.includes('gstatic.com/images?')) {
          pasteExternalImage(trimmedText, null, null, targetWorldPos, { fromPaste: true });
          return;
        }
        pasteExternalUrl(trimmedText, targetWorldPos);
        return;
      }

      pasteExternalText(trimmedText, targetWorldPos);
      return;
    }

    // Fallback: Si no había texto externo ni imagen externa, usar lo almacenado en BrainBoard
    if (storedPayload && Array.isArray(storedPayload.items) && storedPayload.items.length > 0) {
      pasteClipboardItems(storedPayload, targetWorldPos ? { targetX: targetWorldPos.x, targetY: targetWorldPos.y } : {});
      return;
    }

    showDevToast('El portapapeles está vacío');
  }

  // Listener para el evento 'paste' nativo del navegador / Electron
  window.addEventListener('paste', (e) => {
    // Si se está editando dentro de un input, textarea o editor in-situ, permitir pegar nativo de texto
    if (document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement === inlineEditor) {
      return;
    }

    e.preventDefault();
    executePasteAction(e);
  });

  // Soporte para arrastrar y soltar (Drag and Drop) imágenes o enlaces directamente en el lienzo
  canvasElement.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  });

  canvasElement.addEventListener('drop', (e) => {
    e.preventDefault();
    const dropWorld = engine.screenToWorld(e.clientX, e.clientY);

    // 1. Archivos arrastrados desde el explorador de archivos o escritorio
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      // Carpetas (y archivos que no son imágenes): tarjetas con su ruta, una debajo de otra
      const localDrops = [];
      for (const file of e.dataTransfer.files) {
        if (file.type && file.type.startsWith('image/')) continue;
        let filePath = '';
        try {
          const { webUtils } = window.require('electron');
          filePath = (webUtils && webUtils.getPathForFile) ? webUtils.getPathForFile(file) : '';
        } catch (err) {}
        filePath = filePath || file.path || '';
        const info = filePath ? getLocalPathInfo(filePath) : null;
        if (info) localDrops.push({ filePath, isDir: info.isDir });
      }
      if (localDrops.length > 0) {
        engine.saveSnapshot();
        let offsetY = 0;
        const created = localDrops.map(d => {
          const card = createLocalPathCard(d.filePath, d.isDir, { x: dropWorld.x, y: dropWorld.y + offsetY }, { select: false });
          offsetY += card.height + 16;
          return card;
        });
        engine.selectedItemIds.clear();
        created.forEach(c => engine.selectedItemIds.add(c.id));
        if (engine.onSelectionChange) engine.onSelectionChange(created.map(c => c.id));
        engine.render();
        updateMinimap();
        autoSaveBoard();
        showDevToast(created.length === 1 ? (created[0].isFile ? 'Archivo añadido al tablero' : 'Carpeta añadida al tablero') : `${created.length} elementos añadidos al tablero`);
        return;
      }
      for (const file of e.dataTransfer.files) {
        if (file.type && file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            pasteExternalImage(evt.target.result, null, null, dropWorld);
          };
          reader.readAsDataURL(file);
          return;
        }
      }
    }

    // 2. Enlaces o textos arrastrados desde el navegador
    const textData = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '';
    if (textData && textData.trim()) {
      const trimmed = textData.trim();
      const isUrl = /^https?:\/\/[^\s]+/i.test(trimmed) || /^www\.[a-z0-9\-]+(\.[a-z0-9\-]+)+[^\s]*/i.test(trimmed);
      if (isUrl) {
        if (/\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(trimmed) || trimmed.includes('gstatic.com/images?')) {
          pasteExternalImage(trimmed, null, null, dropWorld);
        } else {
          pasteExternalUrl(trimmed, dropWorld);
        }
      } else {
        pasteExternalText(trimmed, dropWorld);
      }
    }
  });

  // Doble clic para editar texto in-situ o abrir enlaces
  canvasElement.addEventListener('dblclick', (e) => {
    const world = engine.screenToWorld(e.clientX, e.clientY);
    // Doble clic en el botón «Ordenar»: no editar el título que tiene debajo
    if (engine.getResourceSortPillAt(world.x, world.y)) return;
    let clicked = null;
    if (engine.selectedItemIds.size === 1) {
      const selId = Array.from(engine.selectedItemIds)[0];
      const selItem = engine.items.find(i => i.id === selId);
      if (selItem && engine.isPointInsideItem(world.x, world.y, selItem)) {
        clicked = selItem;
      }
    }
    if (!clicked) {
      clicked = engine.getItemAt(world.x, world.y, true);
    }
    if (!clicked) {
      clicked = engine.getItemAt(world.x, world.y, false);
    }
    if (clicked) {
      // Doble clic sobre las estrellas de puntuación: no abrir el enlace
      if (engine.getEmbedRatingStarAt(clicked, world.x, world.y)) return;
      if ((clicked.type === 'embed' || clicked.type === 'image') && clicked.url) {
        openExternalUrl(clicked.url);
        return;
      }
      // Tarjeta de carpeta: doble clic en un elemento de la lista lo abre; en la cabecera, abre la carpeta
      if (clicked.type === 'folder') {
        if (engine.getFolderToggleAt(world.x, world.y)) return;
        const entry = engine.getFolderEntryAt(clicked, world.x, world.y);
        openLocalPath(entry ? entry.path : clicked.path);
        return;
      }
      // Texto desplegable: doble clic en la cabecera edita el título; en el texto (o con él cerrado), el texto
      if (clicked.type === 'spoiler') {
        if (engine.isPointOnSpoilerCopy(clicked, world.x, world.y)) return;
        const onHeader = engine.isPointOnSpoilerHeader(clicked, world.x, world.y);
        openInlineEditor(clicked, onHeader ? 'title' : 'text');
        return;
      }
      if (clicked.type === 'frame') {
        if (engine.isPointOnFrameHeader(clicked, world.x, world.y)) {
          // La etiqueta enseña el título del contenedor: editarla es editar ese título
          openInlineEditor(engine.getFrameTitleItem(clicked) || clicked);
          return;
        } else {
          clicked = null;
        }
      } else if (clicked.type === 'sticky_note' || clicked.type === 'shape' || clicked.type === 'text' || clicked.type === 'code') {
        openInlineEditor(clicked);
        return;
      }
    }
  });


  engine.onEditingFinish = () => {
    if (activeEditingItem) closeInlineEditor();
  };

  // Estado previo a la edición: el paso de deshacer se guarda ANTES de escribir
  let inlineEditSession = null;
  // En un texto desplegable se edita su título ('title') o su texto ('text')
  let activeEditingPart = null;

  function getInlineEditValue(item) {
    if (item.type === 'spoiler') return (activeEditingPart === 'title' ? item.title : item.text) || '';
    return item.text || item.title || '';
  }

  function setInlineEditValue(item, val) {
    if (item.type === 'frame' || (item.type === 'spoiler' && activeEditingPart === 'title')) {
      item.title = val;
    } else {
      item.text = val;
    }
  }

  function openInlineEditor(item, spoilerPart = 'text') {
    if (!item) return;
    if (activeEditingItem && activeEditingItem !== item) closeInlineEditor();

    activeEditingPart = item.type === 'spoiler' ? spoilerPart : null;
    engine.editingSpoilerPart = activeEditingPart;

    const undoTopBefore = engine.undoStack[engine.undoStack.length - 1];
    const redoBackup = engine.redoStack.slice();
    engine.saveSnapshot();
    const undoTopAfter = engine.undoStack[engine.undoStack.length - 1];
    inlineEditSession = {
      originalValue: getInlineEditValue(item),
      pushedSnapshot: undoTopAfter !== undoTopBefore ? undoTopAfter : null,
      redoBackup
    };

    // Para escribir el texto de un desplegable cerrado, se abre
    if (item.type === 'spoiler' && activeEditingPart === 'text' && !item.expanded) {
      item.expanded = true;
      item.height = engine.computeSpoilerHeight(item);
    }

    activeEditingItem = item;
    engine.editingItemId = item.id;

    if (!engine.selectedItemIds.has(item.id)) {
      engine.selectedItemIds.clear();
      engine.selectedItemIds.add(item.id);
    }
    syncPropertiesBarWithSelection();

    const zoom = engine.camera.zoom;
    const fontSize = item.fontSize || (item.type === 'shape' ? 14 : (item.type === 'code' ? 12.5 : 16));
    const fontFamily = item.fontFamily || (item.type === 'code' ? '"Fira Code", Consolas, monospace' : 'OpenSans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
    const isBold = item.isBold !== undefined ? item.isBold : (Boolean(item.fillColor) || fontSize >= 24);
    const isItalic = Boolean(item.isItalic);
    const align = item.textAlign || (item.type === 'sticky_note' || item.type === 'shape' ? 'center' : ((item.fillColor && item.fillColor !== 'transparent' && (!item.text || !item.text.includes('\n'))) ? 'center' : 'left'));

    // El mismo color con el que lo pinta el lienzo (respeta lo elegido y se adapta al tema y al fondo)
    let textColor;
    if (item.type === 'code') {
      textColor = item.textColor || '#abb2bf';
    } else if (item.type === 'frame') {
      textColor = '#ffffff';
    } else {
      textColor = engine.getDisplayTextColor(item);
    }

    inlineEditor.style.fontFamily = fontFamily;
    inlineEditor.style.fontSize = `${fontSize * zoom}px`;
    inlineEditor.style.fontWeight = isBold ? '700' : '400';
    inlineEditor.style.fontStyle = isItalic ? 'italic' : 'normal';
    inlineEditor.style.textAlign = align;
    inlineEditor.style.color = textColor;
    inlineEditor.style.caretColor = textColor;
    inlineEditor.style.lineHeight = '1.35';

    if (item.type === 'spoiler') {
      const isTitle = activeEditingPart === 'title';
      inlineEditor.style.fontFamily = 'OpenSans, -apple-system, "Segoe UI", sans-serif';
      inlineEditor.style.fontWeight = isTitle ? '700' : '400';
      inlineEditor.style.fontStyle = 'normal';
      inlineEditor.style.textAlign = 'left';
      const spoilerColor = isTitle ? (engine.isDarkMode ? '#f1f5f9' : '#0f172a') : (engine.isDarkMode ? '#e2e8f0' : '#1e293b');
      inlineEditor.style.color = spoilerColor;
      inlineEditor.style.caretColor = spoilerColor;
      inlineEditor.style.lineHeight = isTitle ? '1.35' : '1.45';
    }

    inlineEditor.value = getInlineEditValue(item);
    // Un texto o nota vacíos enseñan una guía que desaparece al escribir
    inlineEditor.placeholder = (item.type === 'text' || item.type === 'sticky_note') && !inlineEditor.value ? 'Escribe algo…' : '';

    // 1. Mostrar primero para que las dimensiones y estilos sean calculables
    inlineEditor.style.display = 'block';

    // 2. Posicionar exactamente encima del elemento
    updateInlineEditorPosition();

    // Ocultar texto en el canvas para evitar doble renderizado
    engine.render();

    // Enfocar y colocar el cursor al final del texto (sin seleccionar todo en azul)
    inlineEditor.focus();
    const len = inlineEditor.value.length;
    inlineEditor.setSelectionRange(len, len);
  }

  function updateInlineEditorPosition() {
    if (!activeEditingItem) return;
    const screen = engine.worldToScreen(activeEditingItem.x, activeEditingItem.y);
    const zoom = engine.camera.zoom;

    if (activeEditingItem.type === 'frame') {
      const tabHeight = 26 * zoom;
      const tabWidth = Math.max(80 * zoom, (activeEditingItem.title ? activeEditingItem.title.length * 9.5 + 24 : 80) * zoom);
      inlineEditor.style.left = `${screen.x}px`;
      inlineEditor.style.top = `${screen.y - tabHeight}px`;
      inlineEditor.style.width = `${tabWidth}px`;
      inlineEditor.style.height = `${tabHeight}px`;
      inlineEditor.style.padding = `${3 * zoom}px ${8 * zoom}px`;
      inlineEditor.style.fontSize = `${13 * zoom}px`;
      inlineEditor.style.fontWeight = '600';
      inlineEditor.style.borderRadius = `${4 * zoom}px`;
      inlineEditor.style.backgroundColor = engine.isDarkMode ? '#2D323E' : '#475569';
      inlineEditor.style.color = '#ffffff';
      inlineEditor.style.caretColor = '#ffffff';
      inlineEditor.style.lineHeight = `${20 * zoom}px`;
      return;
    }

    // Texto desplegable: el título en su cabecera (entre la flecha y el botón de copiar) o el texto debajo
    if (activeEditingItem.type === 'spoiler') {
      const it = activeEditingItem;
      const headerH = CanvasEngine.SPOILER_HEADER_H;
      const pad = CanvasEngine.SPOILER_BODY_PAD;
      inlineEditor.style.backgroundColor = 'transparent';
      inlineEditor.style.borderRadius = '3px';
      inlineEditor.style.padding = '0px';
      if (activeEditingPart === 'title') {
        const copyRect = engine.getSpoilerCopyRect(it);
        inlineEditor.style.left = `${screen.x + 36 * zoom}px`;
        inlineEditor.style.top = `${screen.y + (headerH - 22) / 2 * zoom}px`;
        inlineEditor.style.width = `${Math.max(60, (copyRect.x - it.x - 44) * zoom)}px`;
        inlineEditor.style.height = `${22 * zoom}px`;
        inlineEditor.style.fontSize = `${15 * zoom}px`;
        inlineEditor.style.lineHeight = `${22 * zoom}px`;
        inlineEditor.style.whiteSpace = 'nowrap';
      } else {
        inlineEditor.style.left = `${screen.x + pad * zoom}px`;
        inlineEditor.style.top = `${screen.y + (headerH + pad) * zoom}px`;
        inlineEditor.style.width = `${Math.max(60, (it.width - pad * 2) * zoom)}px`;
        inlineEditor.style.fontSize = `${CanvasEngine.SPOILER_BODY_FONT * zoom}px`;
        inlineEditor.style.lineHeight = '1.45';
        inlineEditor.style.whiteSpace = '';
        inlineEditor.style.height = 'auto';
        inlineEditor.style.height = `${Math.max(engine.getSpoilerLineHeight() * zoom, inlineEditor.scrollHeight)}px`;
      }
      return;
    }
    inlineEditor.style.whiteSpace = '';

    const screenW = Math.max(80, (activeEditingItem.width || 150) * zoom);
    const screenH = Math.max(30, (activeEditingItem.height || 40) * zoom);
    const fontSize = activeEditingItem.fontSize || (activeEditingItem.type === 'shape' ? 14 : (activeEditingItem.type === 'code' ? 12.5 : 16));

    inlineEditor.style.left = `${screen.x}px`;
    inlineEditor.style.top = `${screen.y}px`;
    inlineEditor.style.width = `${screenW}px`;
    inlineEditor.style.fontSize = `${fontSize * zoom}px`;
    inlineEditor.style.lineHeight = '1.35';

    if (activeEditingItem.type === 'sticky_note') {
      inlineEditor.style.padding = `${16 * zoom}px ${12 * zoom}px`;
      inlineEditor.style.backgroundColor = activeEditingItem.color || '#fff9b0';
      inlineEditor.style.borderRadius = `${6 * zoom}px`;
    } else if (activeEditingItem.type === 'code') {
      inlineEditor.style.padding = `${34 * zoom}px 14px 12px ${44 * zoom}px`;
      inlineEditor.style.backgroundColor = '#1e1e24';
      inlineEditor.style.borderRadius = `${8 * zoom}px`;
    } else if (activeEditingItem.fillColor && activeEditingItem.fillColor !== 'transparent') {
      inlineEditor.style.padding = `${10 * zoom}px ${14 * zoom}px`;
      inlineEditor.style.backgroundColor = engine.getDisplayFill(activeEditingItem) || 'transparent';
      inlineEditor.style.borderRadius = `${Math.min(8, (activeEditingItem.height || 40) / 4) * zoom}px`;
    } else {
      inlineEditor.style.padding = '0px';
      inlineEditor.style.backgroundColor = 'transparent';
      inlineEditor.style.borderRadius = '3px';
    }

    // Títulos centrados en vertical: el editor deja el mismo hueco arriba que el lienzo
    if (engine.isTextVerticallyCentered(activeEditingItem)) {
      const padX = activeEditingItem.fillColor && activeEditingItem.fillColor !== 'transparent' ? 14 * zoom : 0;
      inlineEditor.style.padding = `0px ${padX}px`;
      inlineEditor.style.height = '0px'; // con 'auto' un textarea mide dos filas aunque tenga una
      const contentH = inlineEditor.scrollHeight;
      const padTop = Math.max(0, (screenH - contentH) / 2);
      inlineEditor.style.padding = `${padTop}px ${padX}px 0px`;
    }

    // Auto-ajustar altura al contenido para que nunca se oculte texto
    inlineEditor.style.height = '0px';
    const scrollH = inlineEditor.scrollHeight;
    inlineEditor.style.height = `${Math.max(screenH, scrollH)}px`;
  }

  window.openInlineEditor = openInlineEditor;
  window.closeInlineEditor = closeInlineEditor;

  function closeInlineEditor() {
    if (!activeEditingItem) return;
    const val = inlineEditor.value;
    setInlineEditValue(activeEditingItem, val);

    const session = inlineEditSession;
    inlineEditSession = null;

    // Un texto recién creado que se cierra sin escribir nada no se queda en el tablero (ni en el deshacer)
    const wasJustCreated = justCreatedItemIds.delete(activeEditingItem.id);
    if (wasJustCreated && activeEditingItem.type === 'text' && !val.trim()) {
      const emptyId = activeEditingItem.id;
      if (session?.pushedSnapshot && engine.undoStack[engine.undoStack.length - 1] === session.pushedSnapshot) engine.undoStack.pop();
      engine.undoStack.pop();
      if (session) engine.redoStack = session.redoBackup;
      engine.items = engine.items.filter(it => it.id !== emptyId);
      engine.selectedItemIds.delete(emptyId);
      inlineEditor.style.display = 'none';
      inlineEditor.style.backgroundColor = 'transparent';
      inlineEditor.placeholder = '';
      activeEditingItem = null;
      activeEditingPart = null;
      engine.editingItemId = null;
      engine.editingSpoilerPart = null;
      if (engine.onSelectionChange) engine.onSelectionChange(Array.from(engine.selectedItemIds));
      engine.render();
      autoSaveBoardImmediately();
      return;
    }
    inlineEditor.placeholder = '';

    if (session && val !== session.originalValue) {
      // Editar el contenido cuenta como revisión: deja de salir como obsoleto
      const nowIso = new Date().toISOString();
      activeEditingItem.updatedAt = nowIso;
      activeEditingItem.reviewedAt = nowIso;
    } else if (session?.pushedSnapshot && engine.undoStack[engine.undoStack.length - 1] === session.pushedSnapshot) {
      // Sin cambios: retirar el paso de deshacer vacío y recuperar lo que se podía rehacer
      engine.undoStack.pop();
      engine.redoStack = session.redoBackup;
    }

    inlineEditor.style.display = 'none';
    inlineEditor.style.backgroundColor = 'transparent';
    inlineEditor.style.whiteSpace = '';
    if (activeEditingItem.type === 'spoiler') activeEditingItem.height = engine.computeSpoilerHeight(activeEditingItem);
    activeEditingItem = null;
    activeEditingPart = null;
    engine.editingItemId = null;
    engine.editingSpoilerPart = null;
    engine.render();
    autoSaveBoardImmediately();
  }

  inlineEditor.addEventListener('input', () => {
    if (!activeEditingItem) return;
    const val = inlineEditor.value;
    setInlineEditValue(activeEditingItem, val);

    // Texto desplegable: la tarjeta crece con el texto
    if (activeEditingItem.type === 'spoiler') {
      activeEditingItem.height = engine.computeSpoilerHeight(activeEditingItem);
      updateInlineEditorPosition();
      engine.render();
      autoSaveBoard();
      return;
    }

    // Auto-expandir altura si el texto crece
    const zoom = engine.camera.zoom;
    const minH = (activeEditingItem.height || 40) * zoom;
    inlineEditor.style.height = 'auto';
    const newScrollH = inlineEditor.scrollHeight;
    inlineEditor.style.height = `${Math.max(minH, newScrollH)}px`;
    if (newScrollH > minH) {
      activeEditingItem.height = newScrollH / zoom;
    }
    autoSaveBoard();
  });

  inlineEditor.addEventListener('blur', (e) => {
    // Si el nuevo elemento enfocado es parte de la barra de propiedades, un popover o el modal de color, no cerrar
    if (e.relatedTarget && (propertiesBar?.contains(e.relatedTarget) || textColorPopover?.contains(e.relatedTarget) || fillColorPopover?.contains(e.relatedTarget) || psColorPickerModal?.contains(e.relatedTarget))) {
      return;
    }
    closeInlineEditor();
  });

  inlineEditor.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.88;
    engine.zoomAt(e.clientX, e.clientY, factor);
  }, { passive: false });

  inlineEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeInlineEditor();
    } else if (e.key === 'Enter' && activeEditingPart === 'title') {
      // El título de un desplegable es de una sola línea
      e.preventDefault();
      closeInlineEditor();
    }
  });

  // Manejo de desplazamiento con flechas del teclado y agrupación de snapshots para Undo
  let isArrowMoving = false;
  let arrowMoveTimeout = null;

  function handleArrowKeyMove(dx, dy) {
    if (engine.selectedItemIds.size === 0) return;

    // Si es el inicio de la ráfaga de movimiento, registramos un único snapshot en el historial
    if (!isArrowMoving) {
      engine.saveSnapshot();
      isArrowMoving = true;
    }

    // Mover los elementos seleccionados (sin crear snapshots intermedios)
    engine.moveSelected(dx, dy, false);
    updatePropertiesBarPosition();

    // Debounce para finalizar la ráfaga y consolidar el guardado
    clearTimeout(arrowMoveTimeout);
    arrowMoveTimeout = setTimeout(() => {
      isArrowMoving = false;
      autoSaveBoard();
    }, 400);
  }

  // Al soltar las teclas de flecha, consolidar el guardado si se estaba moviendo
  window.addEventListener('keyup', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (isArrowMoving) {
        clearTimeout(arrowMoveTimeout);
        arrowMoveTimeout = setTimeout(() => {
          isArrowMoving = false;
          autoSaveBoard();
        }, 200);
      }
    }
  });

  // Atajos de teclado globales
  window.addEventListener('keydown', (e) => {
    // Ctrl+Shift+F: buscar en todos los tableros (también desde la pantalla de inicio)
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF')) {
      e.preventDefault();
      openGlobalSearch(boardSearchBar?.style.display === 'flex' ? (boardSearchInput?.value || '') : '');
      return;
    }

    // Si se pulsa Ctrl+F o Cmd+F abrir siempre el buscador
    if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
      e.preventDefault();
      openSearchBar();
      return;
    }

    if (e.key === 'Escape') {
      closeSearchBar();
      if (commentPopover) commentPopover.style.display = 'none';
      if (exportHiresModal) exportHiresModal.style.display = 'none';
      if (shapeFlyoutMenu) shapeFlyoutMenu.style.display = 'none';
      if (templateFlyoutMenu) templateFlyoutMenu.style.display = 'none';
      if (modalItemProperties && modalItemProperties.style.display !== 'none') {
        closePropertiesModal();
      }
      return;
    }

    if (document.activeElement === inlineEditor || document.activeElement === boardTitleInput ||
        document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.isContentEditable || activeEditingItem) return;

    // Movimiento con flechas del teclado (soporta un elemento o selección múltiple)
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (engine.selectedItemIds.size > 0) {
        e.preventDefault();

        let step = 5; // Paso base en unidades del canvas
        if (e.shiftKey) {
          step = 50; // Movimiento rápido con Shift (10x)
        } else if (e.altKey || e.ctrlKey || e.metaKey) {
          step = 1; // Micro-ajuste milimétrico de precisión con Alt/Ctrl
        }

        let dx = 0, dy = 0;
        if (e.key === 'ArrowUp') dy = -step;
        else if (e.key === 'ArrowDown') dy = step;
        else if (e.key === 'ArrowLeft') dx = -step;
        else if (e.key === 'ArrowRight') dx = step;

        handleArrowKeyMove(dx, dy);
        return;
      }
    }

    // Enter para editar el texto del elemento seleccionado
    if (e.key === 'Enter' && engine.selectedItemIds.size === 1 && !activeEditingItem) {
      const selectedItem = engine.items.find(it => engine.selectedItemIds.has(it.id));
      if (selectedItem && (selectedItem.type === 'text' || selectedItem.type === 'sticky_note' || selectedItem.type === 'shape' || selectedItem.type === 'code' || selectedItem.type === 'frame')) {
        e.preventDefault();
        openInlineEditor(selectedItem);
        return;
      }
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      engine.deleteSelected();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C' || e.code === 'KeyC')) {
      e.preventDefault();
      copySelectedToClipboard();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'x' || e.key === 'X' || e.code === 'KeyX')) {
      e.preventDefault();
      if (copySelectedToClipboard()) {
        engine.deleteSelected();
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V' || e.code === 'KeyV')) {
      e.preventDefault();
      executePasteAction();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A' || e.code === 'KeyA')) {
      e.preventDefault();
      engine.selectAll();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ')) {
      e.preventDefault();
      if (e.shiftKey) engine.redo();
      else engine.undo();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y' || e.code === 'KeyY')) {
      e.preventDefault();
      engine.redo();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D' || e.code === 'KeyD')) {
      e.preventDefault();
      duplicateSelectedItems();
    } else if (e.key === ']' || e.code === 'BracketRight') {
      e.preventDefault();
      if (e.shiftKey) {
        engine.bringToFront();
      } else {
        engine.bringForward();
      }
      autoSaveBoardImmediately();
    } else if (e.key === '[' || e.code === 'BracketLeft') {
      e.preventDefault();
      if (e.shiftKey) {
        engine.sendToBack();
      } else {
        engine.sendBackward();
      }
      autoSaveBoardImmediately();
    } else if (e.key === 'v' || e.key === 'V') {
      setActiveTool('select');
    } else if (e.key === 'h' || e.key === 'H') {
      setActiveTool('hand');
    } else if (e.key === 'n' || e.key === 'N') {
      setActiveTool('sticky_note');
    } else if (e.key === 's' || e.key === 'S') {
      setActiveTool('shape', engine.selectedShapeType || 'rectangle');
    } else if (e.key === 't' || e.key === 'T') {
      setActiveTool('text');
    } else if (e.key === 'p' || e.key === 'P') {
      setActiveTool('pen');
    } else if (e.key === 'l' || e.key === 'L') {
      setActiveTool('connector');
    } else if (e.key === 'f' || e.key === 'F') {
      setActiveTool('frame');
    } else if (e.key === 'c' || e.key === 'C') {
      setActiveTool('comment');
    }
  });

  // =========================================================
  // =========================================================
  // SISTEMA DE ALMACENAMIENTO MULTI-TABLERO (IndexedDB + LocalStorage)
  // =========================================================
  const IDB_NAME = 'BrainBoardStorage_v1';
  const IDB_STORE = 'boards';
  let currentActiveBoardId = localStorage.getItem('brainboard_active_board_id') || localStorage.getItem('miro_active_board_id') || 'dev_ai';

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function idbSaveBoard(boardId, data) {
    try {
      const db = await openDatabase();
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      // Sin las imágenes cargadas (no se pueden guardar): se quitan aquí, justo al escribir, porque el
      // dibujo puede ponérselas a los elementos mientras se esperaba a la base de datos
      const safeData = Array.isArray(data?.items)
        ? { ...data, items: data.items.map(it => (it && it.imgElement ? (({ imgElement, ...rest }) => rest)(it) : it)) }
        : data;
      store.put({ id: `board_${boardId}`, data: safeData, updatedAt: Date.now() });
      // (La clave antigua 'current_board' de AI solo se lee si falta la nueva: ya no se duplica cada guardado)
      return new Promise((resolve) => {
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false); // p. ej. sin espacio: sin esto el guardado se quedaba esperando
      });
    } catch (e) {
      console.warn('IndexedDB no disponible:', e);
      return false;
    }
  }

  async function idbLoadBoard(boardId) {
    try {
      const db = await openDatabase();
      return new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(`board_${boardId}`);
        req.onsuccess = () => {
          if (req.result?.data) {
            resolve(req.result.data);
          } else if (boardId === 'dev_ai') {
            // Compatibilidad con clave histórica
            const reqLegacy = store.get('current_board');
            reqLegacy.onsuccess = () => resolve(reqLegacy.result?.data || null);
            reqLegacy.onerror = () => resolve(null);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbDeleteBoard(boardId) {
    try {
      const db = await openDatabase();
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(`board_${boardId}`);
      // Sus versiones se van con él
      store.delete(IDBKeyRange.bound(versionKey('version', boardId, ''), versionKey('version', boardId, '\uffff')));
      store.delete(IDBKeyRange.bound(versionKey('vmeta', boardId, ''), versionKey('vmeta', boardId, '\uffff')));
      if (typeof boardId === 'string' && boardId.startsWith('board_')) {
        store.delete(boardId);
      }
      return new Promise((resolve) => {
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }


  // =========================================================
  // MARCOS COMPARTIDOS ENTRE TABLEROS
  // =========================================================
  // Un marco con su contenido que vive en varios tableros a la vez. Cada tablero guarda su copia completa (con
  // los mismos ids), así la búsqueda, las copias, los exportes, el Cerebro y el historial lo ven como un marco
  // normal. El registro 'shared_<sid>' de IndexedDB guarda la última versión del contenido (coordenadas relativas
  // a la esquina del marco), su número de revisión y en qué tableros está. Al guardar un tablero, si su contenido
  // compartido ha cambiado, sube la revisión y poco después se reescribe en los demás tableros (el abierto, en
  // vivo y con paso de deshacer). La posición del marco y su capa son de cada tablero; el resto (tamaño, título,
  // colores y contenido) es común.
  const SHARED_KEY_PREFIX = 'shared_';
  const SHARED_PROPAGATE_DELAY_MS = 1500;
  // Campos del marco que son de cada tablero
  const SHARED_FRAME_LOCAL_KEYS = new Set(['id', 'type', 'x', 'y', 'zIndex', 'parentId', 'linkGroup', 'attachedTo', 'sharedId', 'sharedRev', 'imgElement', 'imgFailed', 'updatedAt']);
  const SHARED_ITEM_SKIP_KEYS = new Set(['imgElement', 'imgFailed']);
  const sharedMasters = new Map(); // sid -> registro
  let sharedMastersLoading = null;
  const sharedPropagateTimers = new Map();
  let sharedPropagationChain = Promise.resolve();
  let sharedWriteChain = Promise.resolve();
  // Revisión que tiene el tablero abierto de cada compartido (no va en los elementos: deshacer la cambiaría)
  const sharedOpenSeenRev = new Map();

  function ensureSharedMastersLoaded() {
    if (sharedMastersLoading) return sharedMastersLoading;
    sharedMastersLoading = (async () => {
      try {
        const db = await openDatabase();
        const records = await new Promise((resolve) => {
          const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE)
            .getAll(IDBKeyRange.bound(SHARED_KEY_PREFIX, SHARED_KEY_PREFIX + '￿'));
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve([]);
        });
        records.forEach(r => { if (r && r.sid && Array.isArray(r.items) && Array.isArray(r.boards)) sharedMasters.set(r.sid, r); });
      } catch (e) {
        console.warn('No se pudieron leer los marcos compartidos:', e);
      }
    })();
    return sharedMastersLoading;
  }

  // Escrituras del registro en orden (la última gana). Sin tableros, el registro se borra.
  function persistSharedMaster(sid) {
    const master = sharedMasters.get(sid);
    const snapshot = master && master.boards.length ? JSON.parse(JSON.stringify(master)) : null;
    if (master && !master.boards.length) sharedMasters.delete(sid);
    sharedWriteChain = sharedWriteChain.then(async () => {
      try {
        const db = await openDatabase();
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        if (snapshot) store.put(snapshot);
        else store.delete(SHARED_KEY_PREFIX + sid);
        await new Promise((resolve) => { tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve; });
      } catch (e) {
        console.warn('No se pudo guardar el marco compartido:', e);
      }
    });
    return sharedWriteChain;
  }

  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(v => (v === undefined ? 'null' : stableStringify(v))).join(',') + ']';
    return '{' + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
  }

  const roundShared = (v) => Math.round(v * 1000) / 1000;

  // Copia de un elemento desplazada (dx, dy). Con round, las coordenadas quedan redondeadas (las relativas al
  // marco): así el mismo contenido da exactamente lo mismo en todos los tableros.
  function sharedShiftedCopy(it, dx, dy, round = false) {
    const c = JSON.parse(JSON.stringify(it, (k, v) => (SHARED_ITEM_SKIP_KEYS.has(k) ? undefined : v)));
    const mv = (o, key, d) => { if (o && Number.isFinite(o[key])) o[key] = round ? roundShared(o[key] + d) : o[key] + d; };
    if (c.type === 'connector') {
      mv(c.start, 'x', dx); mv(c.start, 'y', dy);
      mv(c.end, 'x', dx); mv(c.end, 'y', dy);
      (c.controlPoints || []).forEach(p => { mv(p, 'x', dx); mv(p, 'y', dy); });
    } else if (c.type === 'pen' && Array.isArray(c.points)) {
      c.points.forEach(p => { mv(p, 'x', dx); mv(p, 'y', dy); });
    }
    mv(c, 'x', dx); mv(c, 'y', dy);
    return c;
  }

  function shiftItemInPlace(it, dx, dy) {
    if (it.type === 'connector') {
      ['start', 'end'].forEach(k => { if (it[k] && Number.isFinite(it[k].x)) { it[k].x += dx; it[k].y += dy; } });
      (it.controlPoints || []).forEach(p => { if (p) { p.x += dx; p.y += dy; } });
    } else if (it.type === 'pen' && Array.isArray(it.points)) {
      it.points.forEach(p => { if (p) { p.x += dx; p.y += dy; } });
    }
    if (Number.isFinite(it.x)) it.x += dx;
    if (Number.isFinite(it.y)) it.y += dy;
  }

  function isSharedMemberOf(it, frame) {
    if (!it || it === frame || it.id === frame.id) return false;
    if (it.type === 'connector') return Boolean(it.start && it.end) && engine.isItemInsideFrame(it, frame);
    if (typeof it.x !== 'number' || typeof it.y !== 'number') return false;
    return it.parentId === frame.id || engine.isItemInsideFrame(it, frame);
  }

  // Lo que va dentro de un marco compartido: lo mismo que se lleva al arrastrarlo. Un marco compartido distinto
  // que esté dentro (y su contenido) no cuenta: es de su propio compartido.
  function getSharedFrameMembers(items, frame) {
    const members = items.filter(it => isSharedMemberOf(it, frame));
    const inner = members.filter(m => m.type === 'frame' && m.sharedId && m.sharedId !== frame.sharedId && sharedMasters.has(m.sharedId));
    if (!inner.length) return members;
    return members.filter(m => !inner.includes(m) && !inner.some(f => isSharedMemberOf(m, f)));
  }

  function buildSharedSnapshot(items, frame) {
    const members = getSharedFrameMembers(items, frame);
    const ordered = members.slice().sort((a, b) => ((a.zIndex || 0) - (b.zIndex || 0)) || (String(a.id) < String(b.id) ? -1 : 1));
    const rank = new Map(ordered.map((m, i) => [m.id, i]));
    const rel = members.map(m => {
      const c = sharedShiftedCopy(m, -frame.x, -frame.y, true);
      delete c.zIndex;
      c._r = rank.get(m.id);
      return c;
    }).sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
    const frameProps = {};
    Object.keys(frame).forEach(k => { if (!SHARED_FRAME_LOCAL_KEYS.has(k) && frame[k] !== undefined) frameProps[k] = frame[k]; });
    const frameCopy = JSON.parse(JSON.stringify(frameProps));
    return { frame: frameCopy, items: rel, hash: hashText(stableStringify({ f: frameCopy, i: rel })) };
  }

  // Pone en un tablero la versión del registro: quita el contenido que tenía el marco y pone el del registro en
  // la posición del marco de este tablero, con sus capas por encima del marco. Devuelve la nueva lista.
  function applySharedMaster(items, frame, master) {
    const oldMembers = getSharedFrameMembers(items, frame);
    const oldIds = new Set(oldMembers.map(m => m.id));
    const oldById = new Map(oldMembers.map(m => [m.id, m]));
    Object.keys(frame).forEach(k => { if (!SHARED_FRAME_LOCAL_KEYS.has(k) && !(k in master.frame)) delete frame[k]; });
    Object.assign(frame, JSON.parse(JSON.stringify(master.frame)));
    frame.sharedRev = master.rev;

    const newIds = new Set(master.items.map(m => m.id));
    // Si algo del registro estaba suelto en este tablero (sacado del marco aquí), gana el registro: nunca dos con el mismo id
    const rest = items.filter(it => !oldIds.has(it.id) && (it === frame || !newIds.has(it.id)));
    // Capas: el contenido nuevo reutiliza, en el mismo orden, las capas que ocupaba el anterior; lo que sobra va encima de todo
    const oldZ = oldMembers.map(m => m.zIndex).filter(z => typeof z === 'number').sort((a, b) => a - b);
    let topZ = typeof frame.zIndex === 'number' ? frame.zIndex : 0;
    rest.forEach(it => { if (typeof it.zIndex === 'number' && it.zIndex > topZ) topZ = it.zIndex; });
    oldZ.forEach(z => { if (z > topZ) topZ = z; });
    const sorted = master.items.slice().sort((a, b) => a._r - b._r);
    const newMembers = sorted.map((m, i) => {
      const c = sharedShiftedCopy(m, frame.x, frame.y);
      delete c._r;
      c.zIndex = i < oldZ.length ? oldZ[i] : ++topZ;
      const old = oldById.get(m.id);
      if (old && old.imgElement && old.src === c.src && typeof old.imgElement.getAttribute === 'function') c.imgElement = old.imgElement;
      return c;
    });
    // Lo suelto de este tablero que el marco tapa ahora (porque ha crecido) se aparta hacia abajo: no entra en el compartido
    const bottom = frame.y + (frame.height || 0);
    rest.forEach(it => {
      if (it === frame || it.type === 'connector') return;
      if (typeof it.x !== 'number' || typeof it.y !== 'number' || !engine.isItemInsideFrame(it, frame)) return;
      shiftItemInPlace(it, 0, bottom + 40 - it.y);
    });
    return rest.concat(newMembers);
  }

  // Antes de guardar un tablero: sube al registro lo que haya cambiado en sus marcos compartidos (y apunta en
  // qué tableros están). Un tablero que vuelve a tener un compartido viejo (deshacer después de borrarlo) se pone
  // al día en vez de pisar lo nuevo. Devuelve { items, pulled }.
  function sharedSyncBeforeSave(boardId, items) {
    if (!sharedMasters.size || !Array.isArray(items) || !boardId) return { items, pulled: false };
    const present = new Set();
    let pulled = false;
    const dirty = new Set();
    const frames = items.filter(it => it && it.type === 'frame' && it.sharedId);
    for (const frame of frames) {
      const master = sharedMasters.get(frame.sharedId);
      if (!master) continue; // compartido en otro ordenador (tablero de equipo) o sin registro: un marco normal
      const sid = master.sid;
      if (present.has(sid)) { delete frame.sharedId; delete frame.sharedRev; continue; } // dos copias en un tablero: la segunda, normal
      present.add(sid);
      const listed = master.boards.includes(boardId);
      if (!listed) { master.boards.push(boardId); dirty.add(sid); }
      if (!listed && (frame.sharedRev || 0) < master.rev) {
        items = applySharedMaster(items, frame, master);
        pulled = true;
      } else {
        const snap = buildSharedSnapshot(items, frame);
        if (snap.hash !== master.hash) {
          master.rev += 1;
          master.hash = snap.hash;
          master.frame = snap.frame;
          master.items = snap.items;
          master.updatedAt = Date.now();
          master.lastBoardId = boardId;
          dirty.add(sid);
          scheduleSharedPropagation(sid, boardId);
        }
        frame.sharedRev = master.rev;
      }
      if (boardId === currentActiveBoardId) sharedOpenSeenRev.set(sid, master.rev);
    }
    // Tableros que ya no lo tienen (lo han borrado o han dejado de compartirlo)
    sharedMasters.forEach(master => {
      if (master.boards.includes(boardId) && !present.has(master.sid)) {
        master.boards = master.boards.filter(b => b !== boardId);
        dirty.add(master.sid);
      }
    });
    dirty.forEach(sid => persistSharedMaster(sid));
    return { items, pulled };
  }

  function scheduleSharedPropagation(sid, sourceBoardId) {
    clearTimeout(sharedPropagateTimers.get(sid)?.timer);
    const timer = setTimeout(() => {
      sharedPropagateTimers.delete(sid);
      runSharedPropagation(sid, sourceBoardId);
    }, SHARED_PROPAGATE_DELAY_MS);
    sharedPropagateTimers.set(sid, { timer, sourceBoardId });
  }

  function runSharedPropagation(sid, sourceBoardId) {
    sharedPropagationChain = sharedPropagationChain
      .then(() => propagateSharedFrame(sid, sourceBoardId))
      .catch(e => console.warn('Marco compartido: no se pudo poner al día otro tablero:', e));
    return sharedPropagationChain;
  }

  // Lo pendiente, ya (al cerrar la app)
  async function flushSharedPropagation() {
    [...sharedPropagateTimers.entries()].forEach(([sid, p]) => {
      clearTimeout(p.timer);
      sharedPropagateTimers.delete(sid);
      runSharedPropagation(sid, p.sourceBoardId);
    });
    await sharedPropagationChain;
    await sharedWriteChain;
  }
  window.flushSharedPropagation = flushSharedPropagation;

  async function loadStoredBoardRecord(boardId) {
    let saved = await idbLoadBoard(boardId);
    if (!saved) {
      try {
        const ls = localStorage.getItem(`brainboard_board_${boardId}`);
        if (ls) saved = JSON.parse(ls);
      } catch (e) { }
    }
    return saved;
  }

  async function propagateSharedFrame(sid, sourceBoardId) {
    const master = sharedMasters.get(sid);
    if (!master) return;
    for (const boardId of master.boards.slice()) {
      if (boardId === sourceBoardId) continue; // el que lo ha cambiado ya lo tiene (y puede estar deshaciendo)
      if (!workspaceBoards.some(b => b.id === boardId)) continue; // en la papelera: se pone al día al abrirlo
      if (boardId === currentActiveBoardId) { applySharedLive(sid); continue; }
      const saved = await loadStoredBoardRecord(boardId);
      if (!saved || !Array.isArray(saved.items)) continue;
      const frame = saved.items.find(it => it && it.type === 'frame' && it.sharedId === sid);
      if (!frame) {
        master.boards = master.boards.filter(b => b !== boardId);
        persistSharedMaster(sid);
        continue;
      }
      if ((frame.sharedRev || 0) >= master.rev) continue;
      if (boardId === currentActiveBoardId) { applySharedLive(sid); continue; } // se ha abierto mientras se leía
      // Nada se pierde: el historial del tablero guarda antes su versión (como mucho una cada 10 minutos)
      await maybeSaveAutoVersion(boardId, saved.items).catch(() => { });
      if (boardId === currentActiveBoardId) { applySharedLive(sid); continue; }
      const items = applySharedMaster(saved.items, frame, master);
      await saveStoredBoardItems(boardId, items);
    }
  }

  // El tablero abierto recibe un cambio hecho en otro (p. ej. el Cerebro en un tablero cerrado). Se deshace con Ctrl+Z.
  function applySharedLive(sid) {
    const master = sharedMasters.get(sid);
    if (!master || isLoadingBoard) return;
    const frame = engine.items.find(it => it && it.type === 'frame' && it.sharedId === sid);
    if (!frame) return;
    if ((sharedOpenSeenRev.get(sid) || 0) >= master.rev) return;
    if (isUserChangingBoard()) { setTimeout(() => applySharedLive(sid), 1000); return; }
    const snap = buildSharedSnapshot(engine.items, frame);
    sharedOpenSeenRev.set(sid, master.rev);
    if (snap.hash === master.hash) { frame.sharedRev = master.rev; return; }
    engine.saveSnapshot();
    engine.items = applySharedMaster(engine.items, frame, master);
    const alive = new Set(engine.items.map(it => it.id));
    [...engine.selectedItemIds].forEach(id => { if (!alive.has(id)) engine.selectedItemIds.delete(id); });
    engine.render();
    updateMinimap();
    autoSaveBoard();
    const from = workspaceBoards.find(b => b.id === master.lastBoardId)?.title;
    showDevToast(`Marco compartido «${engine.getFrameLabel(frame) || 'sin título'}» actualizado${from ? ` desde «${from}»` : ''}`);
  }

  // Al abrir un tablero: sus marcos compartidos que se quedaron atrás se ponen al día. Devuelve si cambió algo.
  function sharedRefreshOpenBoard() {
    sharedOpenSeenRev.clear();
    if (!sharedMasters.size) return false;
    let changed = false;
    engine.items.filter(it => it && it.type === 'frame' && it.sharedId).forEach(frame => {
      const master = sharedMasters.get(frame.sharedId);
      if (!master) return;
      if ((frame.sharedRev || 0) < master.rev) {
        const snap = buildSharedSnapshot(engine.items, frame);
        if (snap.hash !== master.hash) engine.items = applySharedMaster(engine.items, frame, master);
        frame.sharedRev = master.rev;
        changed = true;
      }
      sharedOpenSeenRev.set(master.sid, master.rev);
    });
    return changed;
  }

  // Copias sin enlazar (exportar un tablero, abrir una versión como copia, importar)
  function stripSharedTags(items) {
    if (!Array.isArray(items)) return items;
    return items.map(it => {
      if (!it || (it.sharedId === undefined && it.sharedRev === undefined)) return it;
      const { sharedId, sharedRev, ...rest } = it;
      return rest;
    });
  }

  // Tableros (activos) en los que está un compartido, sin el indicado (por defecto, el abierto)
  function getSharedOtherBoards(sid, exceptBoardId = currentActiveBoardId) {
    const master = sid ? sharedMasters.get(sid) : null;
    if (!master) return [];
    return master.boards
      .filter(b => b !== exceptBoardId)
      .map(b => workspaceBoards.find(w => w.id === b))
      .filter(Boolean);
  }

  engine.getSharedFrameInfo = (frame) => {
    const others = getSharedOtherBoards(frame.sharedId);
    if (!others.length) return null;
    return {
      count: others.length + 1,
      tooltip: `Marco compartido con ${others.map(b => `«${b.title}»`).join(', ')}: lo que cambies dentro se cambia también allí`
    };
  };

  function isActiveSharedFrame(frame) {
    return Boolean(frame && frame.type === 'frame' && frame.sharedId && getSharedOtherBoards(frame.sharedId).length);
  }

  // ¿Está este marco dentro de un marco compartido, o tiene alguno dentro?
  function getSharedNestingProblem(frame) {
    const isOtherShared = (f) => f !== frame && f.type === 'frame' && f.sharedId && f.sharedId !== frame.sharedId && sharedMasters.has(f.sharedId);
    const outer = engine.items.find(f => isOtherShared(f) && isSharedMemberOf(frame, f));
    if (outer) return `está dentro de «${engine.getFrameLabel(outer) || 'otro marco'}», que ya es compartido`;
    const inner = engine.items.find(f => isOtherShared(f) && isSharedMemberOf(f, frame));
    if (inner) return `tiene dentro «${engine.getFrameLabel(inner) || 'otro marco'}», que ya es compartido`;
    return null;
  }

  // Dónde va el marco en el tablero destino: a la derecha de todo, arriba (como computeNextSmartPlacement)
  function computeSharedFramePlacement(items) {
    let maxRight = -Infinity, minTop = Infinity;
    items.forEach(it => {
      if (!it || it.type === 'connector' || typeof it.x !== 'number' || typeof it.y !== 'number') return;
      maxRight = Math.max(maxRight, it.x + (it.width || 0));
      minTop = Math.min(minTop, it.y);
    });
    if (!Number.isFinite(maxRight)) return { x: 0, y: 0 };
    return { x: Math.round(maxRight + 120), y: Math.round(minTop + 30) }; // +30: la etiqueta del marco va encima
  }

  async function shareFrameToBoards(frameId, targetIds) {
    await ensureSharedMastersLoaded();
    const boardId = currentActiveBoardId;
    const frame = engine.items.find(it => it.id === frameId && it.type === 'frame');
    if (!frame || !boardId || !targetIds.length) return 0;
    const problem = getSharedNestingProblem(frame);
    if (problem) { showDevToast(`No se puede compartir: este marco ${problem}`); return 0; }
    if (activeEditingItem) closeInlineEditor();

    let master = frame.sharedId ? sharedMasters.get(frame.sharedId) : null;
    if (!master) {
      const sid = 'sh' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      frame.sharedId = sid;
      const snap = buildSharedSnapshot(engine.items, frame);
      master = {
        id: SHARED_KEY_PREFIX + sid, sid, rev: 1, hash: snap.hash, frame: snap.frame, items: snap.items,
        boards: [boardId], createdAt: Date.now(), updatedAt: Date.now(), lastBoardId: boardId
      };
      frame.sharedRev = 1;
      sharedMasters.set(sid, master);
      sharedOpenSeenRev.set(sid, 1);
      persistSharedMaster(sid);
    }
    // El tablero abierto, guardado ya (así el registro tiene lo último)
    await autoSaveBoardImmediately(boardId);
    const sid = master.sid;
    const memberIds = new Set([frame.id, ...master.items.map(m => m.id)]);
    const done = [];
    for (const targetId of targetIds) {
      if (targetId === boardId || master.boards.includes(targetId)) continue;
      const data = await loadSingleBoardForBrain(targetId);
      const items = Array.isArray(data.items) ? data.items.slice() : [];
      if (items.some(it => it && memberIds.has(it.id))) {
        showDevToast(`«${data.title}» ya tiene elementos de este marco: no se ha compartido allí`);
        continue;
      }
      const pos = computeSharedFramePlacement(items);
      let topZ = 0;
      items.forEach(it => { if (typeof it?.zIndex === 'number' && it.zIndex > topZ) topZ = it.zIndex; });
      const newFrame = { id: frame.id, type: 'frame', x: pos.x, y: pos.y, zIndex: topZ + 1, sharedId: sid, sharedRev: 0 };
      const placed = applySharedMaster(items.concat([newFrame]), newFrame, master);
      master.boards.push(targetId);
      await saveStoredBoardItems(targetId, placed);
      done.push({ id: targetId, title: data.title });
    }
    persistSharedMaster(sid);
    engine.render();
    if (done.length) {
      const first = done[0];
      showActionToast(`Marco compartido con ${done.map(d => `«${d.title}»`).join(', ')}. Lo que cambies dentro se cambia en todos.`, [
        { label: 'Ver', onClick: () => jumpToBoardAndItemFromAi(first.id, frame.id) }
      ]);
    }
    return done.length;
  }
  window.shareFrameToBoards = shareFrameToBoards;

  // «Dejar de compartir en este tablero»: aquí se queda una copia normal (con ids nuevos), los demás no cambian
  function unshareFrameHere(frameId) {
    const frame = engine.items.find(it => it.id === frameId && it.type === 'frame');
    if (!frame || !frame.sharedId) return;
    engine.saveSnapshot();
    const members = getSharedFrameMembers(engine.items, frame);
    const idMap = new Map();
    const stamp = Date.now().toString(36);
    [frame, ...members].forEach((it, i) => idMap.set(it.id, `${it.type || 'item'}_${stamp}_${i}_${Math.random().toString(36).slice(2, 6)}`));
    engine.items.forEach(it => {
      if (idMap.has(it.id)) it.id = idMap.get(it.id);
      if (it.parentId && idMap.has(it.parentId)) it.parentId = idMap.get(it.parentId);
      if (it.type === 'connector') {
        if (it.start?.item && idMap.has(it.start.item)) it.start.item = idMap.get(it.start.item);
        if (it.end?.item && idMap.has(it.end.item)) it.end.item = idMap.get(it.end.item);
      }
    });
    delete frame.sharedId;
    delete frame.sharedRev;
    engine.selectedItemIds.clear();
    engine.selectedItemIds.add(frame.id);
    if (engine.onSelectionChange) engine.onSelectionChange([frame.id]);
    engine.render();
    autoSaveBoardImmediately();
    showActionToast('Este marco ya no está compartido aquí: queda una copia normal. Los demás tableros lo conservan.', [
      { label: 'Deshacer', onClick: () => { engine.undo(); } }
    ]);
  }
  window.unshareFrameHere = unshareFrameHere;

  // Un tablero borrado para siempre sale de los compartidos
  function sharedForgetBoard(boardId) {
    sharedMasters.forEach(master => {
      if (!master.boards.includes(boardId)) return;
      master.boards = master.boards.filter(b => b !== boardId);
      persistSharedMaster(master.sid);
    });
  }

  // Al restaurar una copia completa: sus registros; si no los trae (copias antiguas), se rehacen desde los tableros
  async function sharedRestoreFromBackup(payload) {
    await ensureSharedMastersLoaded();
    (Array.isArray(payload.sharedFrames) ? payload.sharedFrames : []).forEach(m => {
      if (!m || !m.sid || !Array.isArray(m.items) || !Array.isArray(m.boards)) return;
      sharedMasters.set(m.sid, JSON.parse(JSON.stringify(m)));
      persistSharedMaster(m.sid);
    });
    // Tableros con marcos compartidos sin registro: el registro sale de la copia con la revisión más alta
    const best = new Map();
    (payload.boards || []).forEach(({ id, data }) => {
      (data?.items || []).forEach(it => {
        if (!it || it.type !== 'frame' || !it.sharedId) return;
        const cur = best.get(it.sharedId) || { boards: [] };
        cur.boards.push(id);
        if (!cur.frame || (it.sharedRev || 0) > (cur.frame.sharedRev || 0)) { cur.frame = it; cur.items = data.items; }
        best.set(it.sharedId, cur);
      });
    });
    best.forEach((info, sid) => {
      const known = sharedMasters.get(sid);
      if (known) {
        info.boards.forEach(b => { if (!known.boards.includes(b)) known.boards.push(b); });
        persistSharedMaster(sid);
        return;
      }
      const snap = buildSharedSnapshot(info.items, info.frame);
      sharedMasters.set(sid, {
        id: SHARED_KEY_PREFIX + sid, sid, rev: info.frame.sharedRev || 1, hash: snap.hash, frame: snap.frame, items: snap.items,
        boards: info.boards, createdAt: Date.now(), updatedAt: Date.now(), lastBoardId: info.boards[0]
      });
      persistSharedMaster(sid);
    });
  }

  // Elementos de un tablero que están en un marco compartido activo (para marcarlos en la búsqueda)
  function getSharedItemIdsOf(boardId, items) {
    const ids = new Set();
    if (!sharedMasters.size || !Array.isArray(items)) return ids;
    items.forEach(f => {
      if (!f || f.type !== 'frame' || !f.sharedId || !getSharedOtherBoards(f.sharedId, boardId).length) return;
      ids.add(f.id);
      getSharedFrameMembers(items, f).forEach(m => ids.add(m.id));
    });
    return ids;
  }

  // ── Interfaz: botón de la barra de propiedades, modal para elegir tableros y menú del icono ──
  function getSelectedSingleFrame() {
    if (engine.selectedItemIds.size !== 1) return null;
    const it = engine.items.find(i => engine.selectedItemIds.has(i.id));
    return it && it.type === 'frame' ? it : null;
  }

  function syncShareFrameButton() {
    const btn = document.getElementById('btn-prop-share-frame');
    if (!btn) return;
    const frame = getSelectedSingleFrame();
    btn.style.display = frame ? 'inline-flex' : 'none';
    const shared = Boolean(frame && isActiveSharedFrame(frame));
    btn.classList.toggle('is-shared', shared);
    btn.title = shared ? 'Marco compartido: ir a los otros tableros, compartir en más o dejar de compartir aquí' : 'Compartir en otro tablero…';
  }

  async function openShareFrameModal(frameId) {
    await ensureSharedMastersLoaded();
    const frame = engine.items.find(it => it.id === frameId && it.type === 'frame');
    if (!frame) return;
    const problem = getSharedNestingProblem(frame);
    if (problem) { showDevToast(`No se puede compartir: este marco ${problem}`); return; }
    const master = frame.sharedId ? sharedMasters.get(frame.sharedId) : null;
    const already = new Set(master ? master.boards : []);
    const label = engine.getFrameLabel(frame) || 'Marco sin título';
    const candidates = workspaceBoards.filter(b => b.id !== currentActiveBoardId);
    document.getElementById('share-frame-modal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'share-frame-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.style.display = 'flex';
    const rows = candidates.map(b => {
      const isIn = already.has(b.id);
      return `<label class="claude-export-row share-frame-row${isIn ? ' is-in' : ''}">
        <input type="checkbox" data-board="${escapeHtmlText(b.id)}" ${isIn ? 'checked disabled' : ''} />
        <span class="share-frame-row-icon">${escapeHtmlText(b.icon || '📋')}</span>
        <span class="claude-export-row-label">${escapeHtmlText(b.title || b.id)}</span>
        <span class="claude-export-row-count">${isIn ? 'Ya está' : escapeHtmlText(b.category || '')}</span>
      </label>`;
    }).join('');
    backdrop.innerHTML = `
      <div class="modal-dialog version-history-dialog">
        <div class="modal-header">
          <div class="modal-title-row"><h3>Compartir en otro tablero</h3></div>
          <button class="btn-mini-close" data-sf="close" title="Cerrar">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc version-history-intro">El marco <strong>«${escapeHtmlText(label)}»</strong> estará también en los tableros que elijas. Lo que cambies dentro de él en cualquiera de ellos (textos, imágenes, enlaces, lo que metas o quites) se cambia en todos. Su sitio en cada tablero es independiente.</p>
          <div class="claude-export-toolbar">
            <input type="text" class="home-modal-input claude-export-filter" placeholder="Buscar tablero…" />
          </div>
          <div class="version-history-list claude-export-list">${rows || '<div class="version-history-empty">No tienes otros tableros.</div>'}</div>
          <p class="new-board-hint">Aparecerá a la derecha de todo lo que tenga cada tablero. Para quitarlo de uno, bórralo allí: los demás lo conservan.</p>
        </div>
        <div class="modal-footer">
          <button class="btn" data-sf="close">Cancelar</button>
          <button class="btn btn-primary" data-sf="share">Compartir</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const close = () => { window.removeEventListener('keydown', onKey, true); backdrop.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
    const filter = backdrop.querySelector('.claude-export-filter');
    filter.focus();
    filter.addEventListener('input', () => {
      const q = normalizeSearchText(filter.value);
      backdrop.querySelectorAll('.share-frame-row').forEach(r => {
        r.style.display = !q || normalizeSearchText(r.textContent).includes(q) ? '' : 'none';
      });
    });
    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop) return close();
      const btn = e.target.closest('[data-sf]');
      if (!btn) return;
      if (btn.getAttribute('data-sf') === 'close') return close();
      const chosen = [...backdrop.querySelectorAll('.share-frame-row input:checked:not(:disabled)')].map(c => c.getAttribute('data-board'));
      if (!chosen.length) { showDevToast('Elige al menos un tablero'); return; }
      btn.disabled = true;
      btn.textContent = 'Compartiendo…';
      try {
        await shareFrameToBoards(frameId, chosen);
      } catch (err) {
        console.warn('No se pudo compartir el marco:', err);
        showDevToast(`No se pudo compartir el marco: ${err.message || err}`);
      }
      close();
      syncShareFrameButton();
    });
  }
  window.openShareFrameModal = openShareFrameModal;

  let sharedFrameMenu = null;
  function closeSharedFrameMenu() {
    sharedFrameMenu?.remove();
    sharedFrameMenu = null;
  }
  function openSharedFrameMenu(frame, screenX, screenY) {
    closeSharedFrameMenu();
    const others = getSharedOtherBoards(frame.sharedId);
    const menu = document.createElement('div');
    menu.className = 'resource-sort-menu shared-frame-menu';
    menu.innerHTML = '<div class="resource-sort-menu-title">MARCO COMPARTIDO</div>' +
      others.map(b => `<button type="button" class="resource-sort-option" data-go="${escapeHtmlText(b.id)}">
        <span class="resource-sort-option-name">Ir a «${escapeHtmlText(b.title)}»</span>
        <span class="resource-sort-option-desc">Abre ese tablero en este marco</span>
      </button>`).join('') +
      `<button type="button" class="resource-sort-option" data-act="share">
        <span class="resource-sort-option-name">Compartir en otro tablero…</span>
        <span class="resource-sort-option-desc">Añadirlo a más tableros</span>
      </button>
      <button type="button" class="resource-sort-option" data-act="unshare">
        <span class="resource-sort-option-name">Dejar de compartir en este tablero</span>
        <span class="resource-sort-option-desc">Aquí queda una copia normal; los demás lo conservan</span>
      </button>`;
    document.body.appendChild(menu);
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, screenX))}px`;
    menu.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, screenY + 6))}px`;
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    menu.addEventListener('click', (e) => {
      const btn = e.target.closest('.resource-sort-option');
      if (!btn) return;
      closeSharedFrameMenu();
      if (btn.dataset.go) jumpToBoardAndItemFromAi(btn.dataset.go, frame.id);
      else if (btn.dataset.act === 'share') openShareFrameModal(frame.id);
      else if (btn.dataset.act === 'unshare') unshareFrameHere(frame.id);
    });
    sharedFrameMenu = menu;
  }
  window.openSharedFrameMenu = openSharedFrameMenu;
  engine.onSharedBadgeClick = (frame, screenX, screenY) => {
    // Después del pointerdown que lo abre (si no, el cierre por clic fuera lo quitaría al momento)
    setTimeout(() => openSharedFrameMenu(frame, screenX, screenY), 0);
  };
  document.addEventListener('pointerdown', () => closeSharedFrameMenu());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSharedFrameMenu(); });
  canvasElement.addEventListener('wheel', () => closeSharedFrameMenu(), { passive: true });
  document.getElementById('btn-prop-share-frame')?.addEventListener('click', () => {
    const frame = getSelectedSingleFrame();
    if (!frame) return;
    if (isActiveSharedFrame(frame)) {
      const r = document.getElementById('btn-prop-share-frame').getBoundingClientRect();
      setTimeout(() => openSharedFrameMenu(frame, r.left, r.bottom), 0);
    } else {
      openShareFrameModal(frame.id);
    }
  });
  ensureSharedMastersLoaded();
  // Para comprobarlo desde fuera (pruebas en la copia aislada por CDP)
  window.brainSharedFrames = {
    masters: sharedMasters, flush: flushSharedPropagation, saveStoredBoardItems, loadStoredBoardRecord,
    deleteBoard, restoreBoardFromTrash, collectFullBackupPayload, applyBackupPayload, buildGlobalSearchIndex, findSavedUrlOccurrences
  };

  let saveTimeout = null;

  // ── Historial de versiones por tablero ──
  // Fotos del contenido guardadas en IndexedDB: automáticas (como mucho una cada 10 minutos de edición y solo
  // si ha cambiado algo), manuales, y antes de limpiar o de restaurar. Se guardan las 30 últimas por tablero.
  // Cada versión son dos registros: 'vmeta_<tablero>_<fecha>' (pequeño, para la lista) y 'version_…' (el contenido).
  const VERSION_KEEP = 30;
  const VERSION_AUTO_INTERVAL_MS = 10 * 60 * 1000;
  const lastAutoVersionAt = new Map();
  const VERSION_REASON_LABELS = { auto: 'Automática', manual: 'Guardada a mano', before_clear: 'Antes de limpiar el tablero', before_restore: 'Antes de restaurar otra versión' };

  function versionKey(kind, boardId, stamp) {
    return `${kind}_${boardId}_${stamp}`;
  }

  function hashText(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  async function idbListVersionMetas(boardId) {
    try {
      const db = await openDatabase();
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll(IDBKeyRange.bound(versionKey('vmeta', boardId, ''), versionKey('vmeta', boardId, '\uffff')));
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.createdAt - a.createdAt));
        req.onerror = () => resolve([]);
      });
    } catch (e) {
      return [];
    }
  }

  async function idbLoadVersion(boardId, stamp) {
    try {
      const db = await openDatabase();
      return await new Promise((resolve) => {
        const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(versionKey('version', boardId, stamp));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  // Guarda una versión. Sin force, no repite una idéntica a la última.
  async function saveBoardVersion(boardId, items, reason = 'auto', force = false) {
    if (!boardId || !Array.isArray(items) || items.length === 0) return null;
    try {
      const json = JSON.stringify(items, (k, v) => (k === 'imgElement' ? undefined : v));
      const signature = `${items.length}:${json.length}:${hashText(json)}`;
      const metas = await idbListVersionMetas(boardId);
      if (!force && metas[0] && metas[0].signature === signature) return null;
      const createdAt = Date.now();
      const stamp = String(createdAt).padStart(15, '0');
      const meta = workspaceBoards.find(b => b.id === boardId) || {};
      const db = await openDatabase();
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({ id: versionKey('version', boardId, stamp), boardId, createdAt, items: JSON.parse(json) });
      store.put({ id: versionKey('vmeta', boardId, stamp), boardId, stamp, createdAt, reason, signature, itemCount: items.length, title: meta.title || boardId });
      // Las más antiguas fuera
      metas.slice(VERSION_KEEP - 1).forEach(old => {
        store.delete(versionKey('version', boardId, old.stamp));
        store.delete(versionKey('vmeta', boardId, old.stamp));
      });
      await new Promise((resolve) => { tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve; });
      return stamp;
    } catch (e) {
      console.warn('No se pudo guardar la versión del tablero:', e);
      return null;
    }
  }

  // Versión automática al guardar: como mucho una cada 10 minutos por tablero (sin esperar: no frena el guardado)
  async function maybeSaveAutoVersion(boardId, items) {
    const now = Date.now();
    if (!lastAutoVersionAt.has(boardId)) {
      const metas = await idbListVersionMetas(boardId);
      lastAutoVersionAt.set(boardId, metas[0]?.createdAt || 0);
    }
    if (now - lastAutoVersionAt.get(boardId) < VERSION_AUTO_INTERVAL_MS) return;
    lastAutoVersionAt.set(boardId, now);
    await saveBoardVersion(boardId, items, 'auto');
  }
  // Cambio de tablero en curso: mientras se carga, el lienzo no tiene el contenido de ningún tablero y no
  // se guarda nada (antes, pulsar otra pestaña durante la carga dejaba un tablero vacío y otro pisado).
  // Cada cambio lleva un número; si llega otro más nuevo, el anterior se abandona sin tocar nada.
  let isLoadingBoard = false;
  let boardSwitchToken = 0;

  // Carpeta de imágenes del usuario: <appData>/BrainBoard/extracted_board (misma base que userData en main.js)
  function getUserImagesDir() {
    const path = window.require('path');
    const os = window.require('os');
    const appData = process.env.APPDATA || (process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : path.join(os.homedir(), '.config'));
    return path.join(appData, 'BrainBoard', 'extracted_board');
  }

  // Imágenes incluidas en la propia app (tablero Ejemplo): app_bundle/assets
  function getBundledAssetsDir() {
    return window.require('path').join(__dirname, 'assets');
  }

  // ── Imágenes pegadas como archivos ──
  // Antes cada imagen pegada iba dentro del tablero como data: (AI llegó a 17 MB): cada guardado, cada copia
  // y cada paso de deshacer la arrastraba entera. Ahora se escribe una vez en la carpeta de imágenes con un
  // nombre sacado de su contenido (pegar la misma imagen dos veces no la duplica) y el tablero guarda el nombre.
  const PASTED_IMAGE_PREFIX = 'pasted_';
  const IMAGE_MIME_EXT = { png: 'png', jpeg: 'jpg', jpg: 'jpg', pjpeg: 'jpg', webp: 'webp', gif: 'gif', bmp: 'bmp', 'svg+xml': 'svg', avif: 'avif', 'x-icon': 'ico' };

  function saveDataUrlAsImageFile(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/') || typeof window.require !== 'function') return null;
    try {
      const m = /^data:image\/([a-zA-Z0-9.+-]+)((?:;[^,;]*)*),/.exec(dataUrl);
      if (!m) return null;
      const ext = IMAGE_MIME_EXT[m[1].toLowerCase()] || 'png';
      const { Buffer } = window.require('buffer');
      const payload = dataUrl.slice(m[0].length);
      const buf = /;base64/i.test(m[2] || '') ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8');
      if (!buf.length) return null;
      const fs = window.require('fs');
      const path = window.require('path');
      const hash = window.require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 24);
      const name = `${PASTED_IMAGE_PREFIX}${hash}.${ext}`;
      const dir = getUserImagesDir();
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
      return name;
    } catch (e) {
      console.warn('No se pudo guardar la imagen como archivo (se queda dentro del tablero):', e);
      return null;
    }
  }

  // Pasa a archivo las imágenes data: que un tablero ya tenía dentro. Devuelve cuántas ha pasado.
  function migrateInlineImagesToFiles(items) {
    if (!Array.isArray(items)) return 0;
    let moved = 0;
    items.forEach(it => {
      if (!it || (it.type !== 'image' && it.type !== 'embed' && it.type !== 'preview')) return;
      if (typeof it.src !== 'string' || !it.src.startsWith('data:image/') || it.src.length < 4096) return;
      const name = saveDataUrlAsImageFile(it.src);
      if (!name) return;
      it.src = name;
      delete it.imgElement; // se carga de nuevo desde el archivo
      moved++;
    });
    return moved;
  }

  // Nombres de las imágenes pegadas que usan unos elementos (para meterlas en las copias)
  function collectPastedImageNames(items, into = new Set()) {
    (items || []).forEach(it => {
      if (typeof it?.src !== 'string') return;
      const name = it.src.replace(/\\/g, '/').split('/').pop();
      if (name && name.startsWith(PASTED_IMAGE_PREFIX)) into.add(name);
    });
    return into;
  }

  function resolveImageSrc(src) {
    if (!src) return src;
    if (src.startsWith('data:') || src.startsWith('http:') || src.startsWith('https:')) {
      return src;
    }
    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const filename = src.replace(/\\/g, '/').split('/').pop();

        const candidates = [
          path.join(getUserImagesDir(), filename),
          path.join(getBundledAssetsDir(), filename)
        ];

        for (const cand of candidates) {
          if (fs.existsSync(cand)) {
            return 'file:///' + cand.replace(/\\/g, '/');
          }
        }
        return 'file:///' + candidates[0].replace(/\\/g, '/');
      } catch (e) {}
    }
    return src;
  }
  window.resolveImageSrc = resolveImageSrc;

  window.autoSaveBoardImmediately = autoSaveBoardImmediately;

  function saveBoardToDisk(targetBoardId, data) {
    if (typeof window === 'undefined' || typeof window.require !== 'function') return false;
    // En la app instalada estas carpetas están dentro del paquete (solo lectura): no hay nada que escribir,
    // y preparar el JSON con sangrías de un tablero grande bloqueaba la ventana en cada guardado
    if (/[\\/]app\.asar([\\/]|$)/.test(__dirname)) return false;
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      const fileBase = targetBoardId === 'dev_ai' ? 'DEV_AI' : targetBoardId;
      let jsonContent = null;

      const candidatePaths = [
        path.resolve(process.cwd(), `boards/${fileBase}.json`),
        path.resolve(process.cwd(), `app_bundle/boards/${fileBase}.json`),
        path.resolve(__dirname, `../boards/${fileBase}.json`),
        path.resolve(__dirname, `boards/${fileBase}.json`)
      ];

      let saved = false;
      for (const p of candidatePaths) {
        try {
          const dir = path.dirname(p);
          if (fs.existsSync(dir)) {
            if (jsonContent === null) jsonContent = JSON.stringify(data, null, 2);
            fs.writeFileSync(p, jsonContent, 'utf8');
            saved = true;
          }
        } catch (errWrite) {}
      }
      return saved;
    } catch (e) {
      console.warn('No se pudo guardar copia física en disco:', e);
      return false;
    }
  }

  // Tamaño aproximado de un tablero en JSON sin generarlo (las imágenes pegadas como data: son casi todo)
  const LOCAL_COPY_MAX_CHARS = 1500000;
  function estimateBoardDataSize(items) {
    let size = 0;
    for (const it of items || []) {
      size += 300;
      for (const key in it) {
        const v = it[key];
        if (typeof v === 'string') size += v.length;
      }
      if (size > LOCAL_COPY_MAX_CHARS) return size;
    }
    return size;
  }

  // Limpieza única de las copias grandes que quedaron en LocalStorage de versiones anteriores (cada guardado
  // las reescribía enteras). Solo se quita la copia de un tablero que está bien guardado en IndexedDB.
  async function cleanupOversizedLocalCopies() {
    try {
      const keys = Object.keys(localStorage).filter(k => /^(brainboard|miro)_board_/.test(k) || /^(brainboard|miro)_local_current_board_v3$/.test(k));
      for (const key of keys) {
        const value = localStorage.getItem(key);
        if (!value || value.length <= LOCAL_COPY_MAX_CHARS) continue;
        const boardId = /_local_current_board_v3$/.test(key) ? 'dev_ai' : key.replace(/^(brainboard|miro)_board_/, '');
        const stored = await idbLoadBoard(boardId);
        if (stored && Array.isArray(stored.items) && stored.items.length > 0) localStorage.removeItem(key);
      }
    } catch (e) {
      console.warn('No se pudieron limpiar las copias antiguas de LocalStorage:', e);
    }
  }

  // Copia de reserva en LocalStorage con la misma regla que el guardado: solo tableros pequeños
  function writeLocalBoardCopy(boardId, data) {
    try {
      const key = `brainboard_board_${boardId}`;
      const json = estimateBoardDataSize(data.items) <= LOCAL_COPY_MAX_CHARS ? JSON.stringify(data) : null;
      if (json && json.length <= LOCAL_COPY_MAX_CHARS) localStorage.setItem(key, json);
      else localStorage.removeItem(key);
    } catch (e) { }
  }

  async function autoSaveBoardImmediately(targetBoardId = currentActiveBoardId) {
    if (!targetBoardId) return;
    if (isLoadingBoard) return;
    clearTimeout(saveTimeout);
    // Marcos compartidos: lo que ha cambiado sube al registro (y un compartido atrasado se pone al día)
    const sharedResult = sharedSyncBeforeSave(targetBoardId, engine.items);
    if (sharedResult.pulled) { engine.items = sharedResult.items; engine.render(); updateMinimap(); }
    const cleanItems = engine.getCleanItems ? engine.getCleanItems() : engine.items;

    // Protección estricta: nunca sobreescribir DEV / AI con 0 items si el motor está vacío
    if (targetBoardId === 'dev_ai' && (!cleanItems || cleanItems.length === 0)) {
      return;
    }

    if (saveStatusText) saveStatusText.innerText = 'Guardando...';
    const boardMeta = workspaceBoards.find(b => b.id === targetBoardId);
    if (boardMeta) {
      boardMeta.lastOpenedAt = Date.now();
      boardMeta.lastOpened = formatLastOpened(boardMeta.lastOpenedAt);
      saveWorkspaceBoards();
    }
    const currentVer = Math.max(engine.currentSeedVersion || 0, boardMeta?.seedVersion || 0, 3);
    engine.currentSeedVersion = currentVer;

    const data = {
      id: targetBoardId,
      name: (boardTitleInput && currentActiveBoardId === targetBoardId ? boardTitleInput.value : boardMeta?.title) || (targetBoardId === 'dev_ai' ? 'DEV / AI' : 'Tablero'),
      category: boardMeta?.category || 'General',
      icon: boardMeta?.icon || '📋',
      thumbnail: boardMeta?.thumbnail || null,
      updatedAt: new Date().toISOString(),
      seedVersion: currentVer,
      userModified: true,
      items: cleanItems
    };

    // 1. Guardado en IndexedDB indexado por ID de tablero
    const savedOk = await idbSaveBoard(targetBoardId, data);
    if (savedOk) maybeSaveAutoVersion(targetBoardId, cleanItems).catch(() => {});
    if (savedOk && typeof teamAfterLocalSave === 'function') teamAfterLocalSave(targetBoardId, cleanItems);
    if (savedOk && typeof claudeExportAfterSave === 'function') claudeExportAfterSave(targetBoardId);

    // 2. Copia de reserva en LocalStorage, solo para tableros pequeños. Escribir ahí es síncrono: un tablero
    // con imágenes pegadas (AI, ~17 MB) congelaba la ventana ~0,4 s en cada guardado. A los grandes se les
    // quita la copia vieja para que nunca se cargue en lugar de la buena (la de IndexedDB).
    try {
      if (currentActiveBoardId === targetBoardId) {
        localStorage.setItem('brainboard_active_board_id', targetBoardId);
      }
      const lsKeys = [`brainboard_board_${targetBoardId}`].concat(targetBoardId === 'dev_ai' ? ['brainboard_local_current_board_v3'] : []);
      const json = estimateBoardDataSize(cleanItems) <= LOCAL_COPY_MAX_CHARS ? JSON.stringify(data) : null;
      lsKeys.forEach(key => {
        if (json && json.length <= LOCAL_COPY_MAX_CHARS) localStorage.setItem(key, json);
        else localStorage.removeItem(key);
      });
    } catch (err) {
      console.warn('LocalStorage saturado, guardado seguro en IndexedDB');
    }

    // 3. Guardado físico directo en disco JSON (boards/ y app_bundle/boards/)
    saveBoardToDisk(targetBoardId, data);

    if (saveStatusText) saveStatusText.innerText = 'Guardado';
  }

  function autoSaveBoard() {
    clearTimeout(saveTimeout);
    const boardToSave = currentActiveBoardId;
    if (saveStatusText) saveStatusText.innerText = 'Guardando...';
    saveTimeout = setTimeout(() => {
      if (currentActiveBoardId === boardToSave) {
        autoSaveBoardImmediately(boardToSave);
      }
    }, 400);
  }

  // ── Avisos de actualización con el estilo de Brain Board (los pide main.js) ──
  function openUpdatePromptModal(data) {
    return new Promise((resolve) => {
      document.getElementById('update-prompt-modal')?.remove();
      const isReady = data.kind === 'downloaded';
      const notes = Array.isArray(data.notes) ? data.notes.slice(0, 8) : [];
      let current = '';
      try { current = String(activeAppVersion || ''); } catch (e) { }
      const backdrop = document.createElement('div');
      backdrop.id = 'update-prompt-modal';
      backdrop.className = 'modal-backdrop';
      backdrop.style.display = 'flex';
      backdrop.innerHTML = `
        <div class="modal-dialog update-prompt-dialog" role="dialog" aria-modal="true">
          <div class="update-prompt-header">
            <div class="update-prompt-icon">${isReady
              ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
              : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 21h14"/></svg>'}</div>
            <div class="update-prompt-titles">
              <h3>${isReady ? 'Actualización lista' : 'Nueva versión de Brain Board'}</h3>
              <div class="update-prompt-version"><span class="update-prompt-badge">v${escapeHtmlText(data.version || '')}</span>${current && !isReady ? `<span>Tienes la v${escapeHtmlText(current)}</span>` : ''}</div>
            </div>
            <button class="btn-mini-close" data-up="later" title="Más tarde">✕</button>
          </div>
          <div class="update-prompt-body">
            ${isReady
              ? `<p>La versión ${escapeHtmlText(data.version || '')} ya está descargada. Reinicia para usarla: tus tableros se guardan antes. Si lo dejas para más tarde, se instalará cuando cierres Brain Board.</p>`
              : (notes.length
                ? `<div class="update-prompt-subtitle">Novedades</div><ul class="update-prompt-notes">${notes.map(n => `<li>${escapeHtmlText(n)}</li>`).join('')}</ul>`
                : '<p>Incluye mejoras y correcciones. Al terminar verás todas las novedades.</p>')}
            ${isReady ? '' : '<p class="update-prompt-hint">Se descarga en segundo plano mientras sigues trabajando; luego te pediremos reiniciar.</p>'}
          </div>
          <div class="modal-footer">
            <button class="btn" data-up="later">${isReady ? 'Al cerrar Brain Board' : 'Más tarde'}</button>
            <button class="btn btn-primary" data-up="accept">${isReady ? 'Reiniciar ahora' : 'Actualizar ahora'}</button>
          </div>
        </div>`;
      const finish = (accept) => {
        window.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        resolve(accept);
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(false); } };
      backdrop.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-up]');
        if (btn) finish(btn.getAttribute('data-up') === 'accept');
      });
      window.addEventListener('keydown', onKey, true);
      document.body.appendChild(backdrop);
      backdrop.querySelector('[data-up="accept"]')?.focus();
    });
  }
  window.openUpdatePromptModal = openUpdatePromptModal;

  try {
    const { ipcRenderer } = window.require('electron');
    ipcRenderer.on('brainboard-update-prompt', async (_e, data) => {
      if (!data || !data.id) return;
      ipcRenderer.send('brainboard-update-shown', data.id);
      const accept = await openUpdatePromptModal(data);
      if (accept && data.kind === 'downloaded') {
        // Antes de reiniciar para instalar, todo guardado
        try {
          if (activeEditingItem) closeInlineEditor();
          clearTimeout(saveTimeout);
          await autoSaveBoardImmediately();
          if (typeof teamFlushPendingWrite === 'function') await teamFlushPendingWrite();
        } catch (err) { }
      }
      ipcRenderer.send('brainboard-update-answer', data.id, accept);
    });
  } catch (e) { }

  // Antes de cerrar la app, el proceso principal espera a que el tablero termine de guardarse
  try {
    const { ipcRenderer } = window.require('electron');
    ipcRenderer.on('brainboard-flush-before-close', async () => {
      try {
        if (activeEditingItem) closeInlineEditor();
        clearTimeout(saveTimeout);
        await autoSaveBoardImmediately();
        await flushSharedPropagation();
        if (typeof teamFlushPendingWrite === 'function') await teamFlushPendingWrite();
      } catch (e) {
        console.warn('Guardado antes de cerrar:', e);
      }
      ipcRenderer.send('brainboard-flush-done');
    });
  } catch (e) { }

  // Guardado inmediato en cierre de ventana, recarga o pérdida de visibilidad
  window.addEventListener('beforeunload', () => {
    if (activeEditingItem) closeInlineEditor();
    autoSaveBoardImmediately();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (activeEditingItem) closeInlineEditor();
      autoSaveBoardImmediately();
    }
  });

  boardTitleInput?.addEventListener('input', () => {
    fitBoardTitleWidth();
    if (Array.isArray(workspaceBoards)) {
      const currentMeta = workspaceBoards.find(b => b.id === currentActiveBoardId);
      if (currentMeta && boardTitleInput.value.trim()) {
        currentMeta.title = boardTitleInput.value.trim();
        if (typeof saveWorkspaceBoards === 'function') saveWorkspaceBoards();
        if (typeof renderDrawerBoards === 'function') renderDrawerBoards();
        if (typeof renderTabs === 'function') renderTabs();
      }
    }
    autoSaveBoard();
  });
  boardTitleInput?.addEventListener('change', fitBoardTitleWidth);
  boardTitleInput?.addEventListener('keyup', fitBoardTitleWidth);

  // Cargar mapa de recursos locales extraídos del .RTB
  fetch('whiteboard/resources_map.json')
    .then(r => r.json())
    .then(m => { window.__resourcesMap = m; })
    .catch(() => {});

  // Cargar mapa de fechas históricas de colocación para hidratar sin destruir ediciones en IndexedDB
  window.__historicalDatesMap = {};
  fetch('whiteboard/historical_dates_map.json')
    .then(r => r.json())
    .then(m => {
      if (m && typeof m === 'object') {
        window.__historicalDatesMap = m;
        if (engine && Array.isArray(engine.items)) {
          hydrateBoardItemsDates(engine.items);
        }
      }
    })
    .catch(() => {});

  function hydrateBoardItemsDates(items, seedItems = null, fallbackIso = null) {
    if (!Array.isArray(items)) return;
    const histMap = window.__historicalDatesMap || {};
    const seedDateById = new Map();
    if (Array.isArray(seedItems)) {
      seedItems.forEach(s => {
        if (s && s.id && s.createdAt) {
          seedDateById.set(String(s.id), s.createdAt);
        }
      });
    }
    const defaultIso = fallbackIso || '2025-11-15T12:00:00.000Z';
    items.forEach(it => {
      if (!it) return;
      if (!it.createdAt || isNaN(Date.parse(it.createdAt))) {
        const idStr = String(it.id || '');
        if (seedDateById.has(idStr)) {
          it.createdAt = seedDateById.get(idStr);
        } else if (histMap[idStr]) {
          it.createdAt = histMap[idStr];
        } else {
          const m = idStr.match(/(?:^|_)(\d{13})(?:_|$)/);
          if (m) {
            const ms = Number(m[1]);
            const nowMs = Date.now();
            it.createdAt = new Date((ms > 1577836800000 && ms <= nowMs + 86400000) ? ms : nowMs).toISOString();
          } else {
            it.createdAt = defaultIso;
          }
        }
      }
      if (!it.updatedAt || isNaN(Date.parse(it.updatedAt))) {
        it.updatedAt = it.createdAt;
      }
    });
  }

  const boardSpecialUrlMappings = {
    // Redes sociales y creadores
    '3458764670964036717': 'https://x.com/nekodificador',
    '3458764668683132168': 'https://x.com/VoxelPlot',
    '3458764668366932735': 'https://x.com/andrewpprice',
    '3458764668969485785': 'https://www.linkedin.com/search/results/all/?keywords=Eduardo%20Morales%20Garrido',
    '3458764668684851529': 'https://x.com/RoryFlynn_AI',

    // Enlaces web y recursos
    '3458764668350677074': 'https://github.com/comfyanonymous/ComfyUI/releases',
    '3458764632639506697': 'https://manual.cs50.io/',
    '3458764652752799382': 'https://github.com/midudev/jscamp',
    '3458764674306115025': 'https://jesse-zhou.com',
    '3458764652566924378': 'https://www.hubdev.tools/',
    '3458764652440930529': 'https://uiverse.io/',

    // Midu extensiones & herramientas de desarrollo
    '3458764652439437543': 'https://www.youtube.com/@midudev',
    '3458764652439437608': 'https://marketplace.visualstudio.com/items?itemName=usernamehw.errorlens',
    '3458764652390426898': 'https://sentry.io',
    '3458764652390361242': 'https://www.instagram.com/p/DQrk1P7DNd-/',
    '3458764652390020307': 'https://github.com/lsd-rs/lsd',
    '3458764652390020439': 'https://www.instagram.com/p/DRNSY-RCOOa/',
    '3458764653754061966': 'https://www.instagram.com/p/DNBCEDVCOH-/',
    '3458764652478125820': 'https://www.instagram.com/p/DRSHAagjR3h/',
    '3458764668253576084': 'https://lusion.co/',
    '3458764668249396715': 'https://iabhinav.me/',
    '3458764652442749848': 'https://owasp.org/www-project-noir/',
    '3458764652440930855': 'https://uiverse.io/',
    '3458764653754157548': 'https://animejs.com/',
    '3458764653754157393': 'https://gitdocify.com/',
    '3458764653754062522': 'https://www.scrollxui.dev/',
    '3458764653754062243': 'https://reactbits.dev/',
    '3458764653046809836': 'https://npmtrends.com/',
    '3458764652477713452': 'https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools',
    '3458764653271488347': 'https://www.jscamp.dev/introduccion-a-react/creando-una-spa-desde-cero',
    '3458764671134930808': 'https://www.actionvfx.com/',
    '3458764669572761006': 'https://beeble.ai/research/switchlight-3-0-is-here',
    '3458764669437352207': 'https://blog.comfy.org/',
    '3458764668971739305': 'https://www.youtube.com/@comfyorg',
    '3458764668366932355': 'https://www.youtube.com/@stefan_ai_3d/videos',
    '3458764686777301812': 'https://fal.ai/models/fal-ai/flux-lora-portrait-trainer',
    '3458764674447556381': 'https://www.youtube.com/watch?v=yQSG_4ukq9Q',
    '3458764672258288078': 'https://www.linkedin.com/posts/sunny-minj-063971b3_3dart-cgenvironment-cinema4d-ugcPost-7460719399759396864-4-Lf/',
    '3458764674306324026': 'https://www.michaeltanzillo.com/',
    '3458764673825954950': 'https://vect-standard.com/',
    '3458764674302674309': 'https://hashgraphvc.com/',
    '3458764650252653869': 'https://algorithm-visualizer.org/',
    '3458764642300129004': 'https://algorithm-visualizer.org/',
    '3458764652443642742': 'https://deepwiki.ai',
    '3458764653754062839': 'https://www.instagram.com/p/DSMJBdukbs0/',
    '3458764652566630992': 'https://devdocs.io/',
    '3458764652478124967': 'https://www.instagram.com/p/DSFkSXEjqXz/',
    '3458764652442109846': 'https://quickref.me/',
    '3458764653754062327': 'https://profile-readme-generator.com/es',
    '3458764653686781345': 'https://allsvgicons.com/',
    '3458764653031466029': 'https://unavatar.io/'
  };

  // Corrección y saneamiento proactivo de recursos de enlaces y fechas de colocación
  // ¿Existe en este ordenador la imagen a la que apunta un src de archivo?
  function userImageExists(src) {
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      const name = String(src).replace(/\\/g, '/').split('/').pop();
      return fs.existsSync(path.join(getUserImagesDir(), name)) || fs.existsSync(path.join(getBundledAssetsDir(), name));
    } catch (e) {
      return false;
    }
  }

  function sanitizeEmbedResources(items, seedItems = null) {
    if (!Array.isArray(items)) return;
    hydrateBoardItemsDates(items, seedItems);
    // Arreglos de la importación de Miro: solo completan lo que falta, nunca pisan lo que ya tiene la tarjeta
    // (antes se aplicaban en cada apertura y también por el título: una tarjeta con «database» o «pexels»
    // en el título perdía su miniatura, su título y su descripción, aunque el usuario los hubiera cambiado)
    const isPlaceholderSrc = (src) => !!src && (src.includes('3458764518028914135.png') || src.includes('3458764517918099491.png'));
    items.forEach(it => {
      if (it.type === 'embed' || it.type === 'preview') {
        const u = (it.url || '').toLowerCase();
        let matched = false;
        for (const rule of embedSanitizeRules) {
          if (u && rule.match(u, '')) {
            if ((!it.src || isPlaceholderSrc(it.src)) && rule.src && userImageExists(rule.src)) it.src = rule.src;
            if (rule.title && !it.title) it.title = rule.title;
            if (rule.description && !it.description) it.description = rule.description;
            matched = true;
            break;
          }
        }
        if (isPlaceholderSrc(it.src)) {
          it.src = '';
        }
      } else if (it.type === 'text' || it.type === 'sticky_note') {
        if (!it.url) {
          if (boardSpecialUrlMappings[it.id]) {
            it.url = boardSpecialUrlMappings[it.id];
          } else {
            const ext = extractUrlFromItem(it);
            if (ext) it.url = ext;
          }
        }
      }
    });
  }

  async function fetchBoardSeedData(boardId) {
    if (!boardId) return null;
    const fileBase = boardId === 'dev_ai' ? 'DEV_AI' : boardId;
    const urls = [
      `boards/${fileBase}.json`,
      `../boards/${fileBase}.json`,
      `./boards/${fileBase}.json`,
      `app_bundle/boards/${fileBase}.json`,
      `boards/${boardId}.json`,
      `../boards/${boardId}.json`
    ];
    for (const u of urls) {
      try {
        const res = await fetch(u);
        if (res.ok) {
          return await res.json();
        }
      } catch (e) {}
    }

    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const candidatePaths = [
          path.resolve(__dirname, `boards/${fileBase}.json`),
          path.resolve(__dirname, `../boards/${fileBase}.json`),
          path.resolve(__dirname, `../../boards/${fileBase}.json`),
          path.resolve(process.cwd(), `boards/${fileBase}.json`),
          path.resolve(process.cwd(), `app_bundle/boards/${fileBase}.json`),
          path.resolve(__dirname, `boards/${boardId}.json`),
          path.resolve(__dirname, `../boards/${boardId}.json`),
          path.resolve(process.cwd(), `boards/${boardId}.json`)
        ];
        for (const p of candidatePaths) {
          if (fs.existsSync(p)) {
            return JSON.parse(fs.readFileSync(p, 'utf8'));
          }
        }
      } catch (e) {}
    }
    return null;
  }
  window.fetchBoardSeedData = fetchBoardSeedData;

  // Tableros guía que se renuevan con la app aunque estén guardados (el guardado marca userModified aunque
  // solo se abran). Al renovarlos, la versión anterior va a la papelera durante 30 días por si se había editado.
  const GUIDE_BOARD_RESET_VERSION = { ejemplo: 20, espacio: 10, space: 10 };

  function isGuideBoardOutdated(boardId, seedVer, savedVer) {
    const resetAt = GUIDE_BOARD_RESET_VERSION[boardId];
    return Boolean(resetAt && seedVer >= resetAt && savedVer < resetAt);
  }

  // Guarda una versión de un tablero como tablero aparte en la papelera (30 días)
  async function saveBoardVersionToTrash(boardId, saved, suffix = 'versión anterior') {
    if (!saved || !Array.isArray(saved.items) || saved.items.length === 0) return null;
    const meta = workspaceBoards.find(b => b.id === boardId) || {};
    const copyId = 'board_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const title = `${meta.title || saved.name || boardId} (${suffix})`;
    const payload = { ...saved, id: copyId, name: title, seedVersion: 0, updatedAt: new Date().toISOString() };
    await idbSaveBoard(copyId, payload);
    boardsTrash.unshift({
      id: copyId, title, icon: meta.icon || saved.icon || '📋', category: meta.category || saved.category || 'General',
      thumbnail: null, deletedAt: Date.now()
    });
    saveTrash();
    updateTrashCountBadge();
    return copyId;
  }

  async function moveOutdatedGuideBoardToTrash(boardId, saved) {
    const meta = workspaceBoards.find(b => b.id === boardId) || {};
    const copyId = await saveBoardVersionToTrash(boardId, saved, 'versión anterior');
    if (copyId) showActionToast(`«${meta.title || boardId}» se ha renovado. La versión anterior queda 30 días en la papelera.`, []);
  }

  async function loadSeedBoard(targetBoardId, isStale = () => false) {
    const board = await fetchBoardSeedData(targetBoardId);
    if (isStale()) return false;
    if (board) {
      const items = (board.items && Array.isArray(board.items)) ? board.items : convertMiroToBrainBoard(board);
      // Fechas de la plantilla relativas al momento en que se carga: ageDays (para enseñar el Mapa de Frescura)
      // o "ahora" si no trae fecha (si no, hydrateBoardItemsDates les pondría una fecha antigua fija)
      const nowMs = Date.now();
      items.forEach(it => {
        if (typeof it.ageDays === 'number') {
          it.createdAt = new Date(nowMs - it.ageDays * 86400000).toISOString();
          it.updatedAt = it.createdAt;
          delete it.ageDays;
        } else if (!it.createdAt) {
          it.createdAt = new Date(nowMs).toISOString();
          it.updatedAt = it.createdAt;
        }
      });
      sanitizeEmbedResources(items);
      migrateInlineImagesToFiles(items);
      engine.items = items;
      engine.selectedItemIds.clear();
      engine.clearHistory();
      const meta = workspaceBoards?.find(b => b.id === targetBoardId);
      const bTitle = board.name || meta?.title || (targetBoardId === 'dev_ai' ? 'DEV / AI' : targetBoardId);
      if (boardTitleInput) {
        boardTitleInput.value = bTitle;
        fitBoardTitleWidth();
      }
      updateBoardThumbnailMini(targetBoardId);
      engine.fitView();
      updateMinimap();
      engine.currentSeedVersion = Math.max(board.seedVersion || 0, 3);
      isLoadingBoard = false; // ya es el contenido de este tablero: se puede guardar
      await autoSaveBoardImmediately(targetBoardId);
      return true;
    }
    return false;
  }
  window.loadSeedBoard = loadSeedBoard;
  window.loadSeedDevAiBoard = () => loadSeedBoard('dev_ai');

  // Carga inicial resiliente
  async function loadInitialBoard() {
    const token = ++boardSwitchToken;
    isLoadingBoard = true;
    try {
      await loadInitialBoardContent(() => token !== boardSwitchToken);
    } finally {
      if (token === boardSwitchToken) isLoadingBoard = false;
    }
  }

  async function loadInitialBoardContent(isStale) {
    currentActiveBoardId = localStorage.getItem('brainboard_active_board_id') || localStorage.getItem('miro_active_board_id') || 'ejemplo';
    workspaceBoards.forEach(b => b.active = (b.id === currentActiveBoardId));
    renderDrawerBoards();
    if (typeof renderTabs === 'function') renderTabs();

    let savedData = await idbLoadBoard(currentActiveBoardId);
    if (isStale()) return;

    if (!savedData) {
      try {
        const ls = localStorage.getItem(`brainboard_board_${currentActiveBoardId}`) || localStorage.getItem(`miro_board_${currentActiveBoardId}`) || (currentActiveBoardId === 'dev_ai' ? (localStorage.getItem('brainboard_local_current_board_v3') || localStorage.getItem('miro_local_current_board_v3')) : null);
        if (ls) savedData = JSON.parse(ls);
      } catch (e) {}
    }

    // Comprobar si el archivo de semilla en disco tiene una versión más nueva que la caché guardada
    let isOutdatedCache = false;
    let seedData = null;
    try {
      seedData = await fetchBoardSeedData(currentActiveBoardId);
      if (seedData && typeof seedData.seedVersion === 'number') {
        const savedVer = typeof savedData?.seedVersion === 'number' ? savedData.seedVersion : 0;
        // El trabajo del usuario es sagrado: solo considerar desactualizada una plantilla si el usuario NO la ha editado
        if (!savedData?.userModified && seedData.seedVersion > savedVer) {
          isOutdatedCache = true;
        } else if (isGuideBoardOutdated(currentActiveBoardId, seedData.seedVersion, savedVer)) {
          isOutdatedCache = true;
          await moveOutdatedGuideBoardToTrash(currentActiveBoardId, savedData);
        }
      }
    } catch(e) {}
    if (isStale()) return;

    await ensureSharedMastersLoaded();
    if (isStale()) return;
    const hasValidSavedItems = !isOutdatedCache && savedData && Array.isArray(savedData.items) && savedData.items.length > 0;

    if (hasValidSavedItems) {
      sanitizeEmbedResources(savedData.items, seedData?.items);
      const movedImages = migrateInlineImagesToFiles(savedData.items);
      const loadedBoardId = currentActiveBoardId;
      if (movedImages) setTimeout(() => { if (currentActiveBoardId === loadedBoardId) autoSaveBoard(); }, 0);
      engine.items = savedData.items;
      engine.items.forEach(it => {
        if (it.imgElement && typeof it.imgElement.getAttribute !== 'function') {
          delete it.imgElement;
        }
      });
      if (sharedRefreshOpenBoard()) setTimeout(() => { if (currentActiveBoardId === loadedBoardId) autoSaveBoard(); }, 0);
      engine.clearHistory();
      const activeMeta = workspaceBoards.find(b => b.id === currentActiveBoardId);
      boardTitleInput.value = savedData.name || activeMeta?.title || (currentActiveBoardId === 'dev_ai' ? 'DEV / AI' : 'Tablero');
      fitBoardTitleWidth();
      updateBoardThumbnailMini(currentActiveBoardId);
      engine.fitView();
      engine.currentSeedVersion = Math.max(savedData.seedVersion || 0, seedData?.seedVersion || 0, 3);
      if (saveStatusText) saveStatusText.innerText = 'Guardado';
      return;
    }

    const seeded = await loadSeedBoard(currentActiveBoardId, isStale);
    if (isStale()) return;
    if (!seeded) {
      engine.items = [];
      engine.clearHistory();
      engine.fitView();
    }
    updateBoardThumbnailMini(currentActiveBoardId);
  }

  // =========================================================
  // CONTROLADOR DE TABLEROS Y MENÚS DE BRAIN BOARD
  // =========================================================
  const btnToggleBoardDrawer = document.getElementById('btn-toggle-board-drawer');
  const boardControllerDrawer = document.getElementById('board-controller-drawer');
  const btnCloseBoardDrawer = document.getElementById('btn-close-board-drawer');
  const btnDrawerSearch = document.getElementById('btn-drawer-search');
  const drawerSearchContainer = document.getElementById('drawer-search-container');
  const inputDrawerSearch = document.getElementById('input-drawer-search');
  const btnDrawerNewBoard = document.getElementById('btn-drawer-new-board');
  const drawerBoardsList = document.getElementById('drawer-boards-list');
  const drawerCategoriesList = document.getElementById('drawer-categories-list');
  const btnDrawerToggleCategories = document.getElementById('btn-drawer-toggle-categories');
  const btnDrawerAddCategory = document.getElementById('btn-drawer-add-category');
  const btnDrawerNavHome = document.getElementById('btn-drawer-nav-home');
  const btnHomeToggleCategories = document.getElementById('btn-home-toggle-categories');
  let currentDrawerCategoryFilter = null;
  const btnBoardOptionsTrigger = document.getElementById('btn-board-options-trigger');
  const boardOptionsMenu = document.getElementById('board-options-menu');
  const menuOptRename = document.getElementById('menu-opt-rename');
  const menuOptThumbnail = document.getElementById('menu-opt-thumbnail');
  const menuOptExportRtb = document.getElementById('menu-opt-export-rtb');
  const menuOptExportHires = document.getElementById('menu-opt-export-hires');
  const menuOptClear = document.getElementById('menu-opt-clear');
  const btnResetZoom = document.getElementById('btn-reset-zoom');

  // Miniatura dinámica del tablero activo
  const BRAIN_LOGO_SVG = `<svg viewBox="0 0 620.95 522.11" fill="#3b82f6" style="width:100%;height:100%;max-width:28px;max-height:24px;"><path d="M0,228.49c-.21-23.92,7.34-45.33,20.15-65.04,8.65-13.29,16.23-26.99,22.23-41.79,11.47-28.31,32.76-45.92,62.5-53.19,7.12-1.74,14.19-3.66,21.34-5.28,14.28-3.24,24.88-12.37,35.26-21.83,17.38-15.85,38.13-23.18,61.31-24.57,16.22-.97,31.84,2.5,47.3,6.64,12.5,3.35,23.5,1.01,34.07-6.19,13.09-8.92,27.34-15.26,43.35-16.79,24.32-2.32,45.79,4.52,64.3,20.38,6.71,5.75,12.83,12.21,18.05,19.33,10.48,14.29,25.02,20.15,42.03,21.82,19.61,1.92,38.28,6.64,54.92,18.06,14.86,10.2,24.8,23.9,31.05,40.53,2.23,5.92,4.25,11.95,5.11,18.26,2.53,18.52,11.42,33.78,23.49,47.67,11.63,13.38,22.08,27.69,27.72,44.75,11.98,36.21,8.66,70.41-15.16,101.16-8.03,10.36-18.34,18.5-31.27,22.32-8.15,2.4-12.49,7.19-13.51,15.83-1.93,16.42-7.08,31.77-16.44,45.62-13.77,20.38-32.82,33.25-56.24,39.85-17.27,4.87-34.83,7.47-52.84,5.21-.82-.1-1.67-.11-2.5-.08-2.13,.08-4.63-.44-5.93,1.75-1.38,2.34,.68,4.1,1.83,5.8,3.93,5.79,8.12,11.4,11.99,17.22,7.14,10.75,7.08,19.48,.03,28-6.72,8.12-18.48,10.49-29.21,5.83-5.31-2.31-9.46-5.89-12.89-10.67-22.62-31.53-45.36-62.97-68.16-94.37-6.05-8.34-15.57-11.12-25.69-8.48-16.1,4.2-31.88,9.64-48.56,11.51-48.25,5.43-88.82-24.67-99.36-66.25-3.24-12.77-6.45-15.08-19.61-14.14-26.06,1.87-50.88-2.7-73.69-15.6C20.8,301.28,1.39,270.31,0,228.49Zm576.46,40.19c.65-16.58-6.11-30.97-16.01-44.24-8.36-11.2-18.05-21.37-25.32-33.42-8.7-14.44-12.1-30.61-15.43-46.75-3.92-19-15.03-30.64-33.81-35.17-9.73-2.34-19.66-3.56-29.53-5.11-16.03-2.51-31.05-7.26-43.53-18.39-7.64-6.81-13.97-14.75-20.45-22.54-8.14-9.78-18.18-15.86-30.81-17.78-16.65-2.53-34.94,6.1-41.12,19.45-2.76,5.97-2.67,11.42,1.53,16.82,9.08,11.67,9.59,24.53,4.2,37.76-1.46,3.58-1.21,6.33,.87,9.29,8.14,11.58,16.33,23.12,24.32,34.81,2.35,3.44,5.18,4.68,9.26,4.43,9.7-.58,18.61,1.38,27.03,6.89,14.05,9.19,22.62,27.99,19.49,44.63-3.78,20.07-18.01,32.83-35.34,36.53-15.83,3.38-29.24-2.37-40.3-13.59-3.18-3.22-5.97-3.88-10.11-2.48-17.21,5.78-34.49,11.36-51.78,16.92-3.57,1.15-5.53,3.17-6.02,7.02-3.05,24.07-25.74,40.74-48.89,37.5-7.83-1.1-13.35,2.2-16.73,9-7.09,14.24-6.51,28.51,1.67,41.97,9.45,15.56,29.13,23.34,47.84,19.96,16.78-3.03,32.74-9,49.13-13.41,13.02-3.5,19.85-11.19,21.83-24.6,2.28-15.44,14.4-27.49,28.74-30.34,15.9-3.17,30.84,2.97,39.52,17.06,2.81,4.56,5.43,5.33,10.1,3.47,18.38-7.32,37.55-9.94,57.26-9.45,10.82,.26,21.64,.08,32.46,.75,6.01,.37,6.64-.79,4.5-6.23-5.3-13.48-10.75-26.91-15.87-40.46-1.46-3.86-3.51-5.63-7.72-6.43-25.88-4.94-38.15-30.32-26.08-53.42,8.53-16.34,29.93-23.3,46.07-15.16,18.79,9.48,25.95,31.93,16.99,47.33-5.97,10.26-6.66,18.77-1.05,28.5,.08,.14,.11,.31,.17,.47,4.28,10.48,8,21.24,15.36,30.15,15.26,18.47,37.27,18.76,49.98-2.19,5.38-8.86,7.95-18.63,7.59-29.55ZM45.39,225.98c.63,22.26,9.38,40.34,28.32,52.61,22.02,14.26,46.26,17.78,71.4,11.35,17.09-4.37,29.28-14.99,31.9-33.69,.81-5.78,1.57-11.55,3.18-17.17,1.11-3.86,.36-7.16-2.33-10.17-4.32-4.84-8.61-9.72-12.76-14.7-2.73-3.27-5.63-4.23-10.04-3.27-16.43,3.58-31.65-3.18-39.36-18.48-7.4-14.66-5.88-26.68,5.77-40.72,6.43-7.74,15.66-12.21,26.14-11.38,25.57,2.02,39.92,22.62,33.37,47.53-.72,2.73-.39,4.77,1.4,6.86,4.98,5.81,9.91,11.66,15.36,17.06,2.57,2.54,5.07,3.23,8.52,2.18,18.69-5.66,34.5-.85,47.36,13.63,2.6,2.92,5.13,3.74,8.76,2.53,17.85-5.95,35.73-11.8,53.6-17.67,2.64-.87,4.06-2.55,4.46-5.39,1.07-7.53,3.6-14.56,7.95-20.82,2.44-3.5,2.16-6.58-.04-10.13-5.96-9.65-13.19-18.43-19.13-28.06-3.85-6.25-8.53-8.29-15.89-8.28-14.87,.02-25.62-7.64-31.57-21.24-5.41-12.35-4.27-24.32,3.61-35.5,5.05-7.16,4.19-10.83-3.73-14.42-15.12-6.87-31.01-8.87-47.32-5.97-11.48,2.04-21.18,7.79-29.18,16.27-11.23,11.9-24.57,20.32-40.34,24.84-12.49,3.57-25.02,7-37.43,10.82-11.16,3.43-19.79,10.5-23.16,21.7-5.67,18.83-15.47,35.26-26.56,51.19-7.99,11.47-12.49,24.23-12.24,38.49Zm402.24,126.08v.07c-13.15,0-26.31-.3-39.44,.11-7.56,.24-15.46,1.82-19.9,8.57-5.86,8.9-13.37,15-23.26,18.66-5.42,2-6.57,6.04-3.16,10.7,3.34,4.56,7.28,8.62,12.28,11.53,10.68,6.2,22.44,9.25,34.36,11.64,21.09,4.24,42.2,5.73,63.19-.75,16.21-5.01,28.26-14.48,33.91-31.04,4.87-14.28-1.7-30.11-20.54-29.56-12.47,.36-24.97,.07-37.45,.07Z"/></svg>`;

  const boardThumbnailMini = document.getElementById('board-thumbnail-mini');
  function updateBoardThumbnailMini(boardId) {
    if (!boardThumbnailMini) return;
    const targetId = boardId || currentActiveBoardId;
    const b = workspaceBoards.find(x => x.id === targetId) || { id: targetId };

    const isWelcome = b.id === 'ejemplo' || b.id === 'bienvenida' || (b.title && (b.title.toLowerCase().includes('bienvenida') || b.title.toLowerCase() === 'ejemplo'));

    if (b.thumbnail) {
      boardThumbnailMini.className = 'board-thumbnail-mini';
      boardThumbnailMini.innerHTML = `<img src="${resolveImageSrc(b.thumbnail)}" class="board-thumbnail-mini-img" alt="${b.title || ''}" />`;
    } else if (isWelcome) {
      boardThumbnailMini.className = 'board-thumbnail-mini';
      boardThumbnailMini.innerHTML = `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:rgba(59,130,246,0.12);padding:2px;">${BRAIN_LOGO_SVG}</div>`;
    } else if (b.icon === 'code' || b.id === 'dev_ai') {
      boardThumbnailMini.className = 'board-thumbnail-mini thumb-code';
      boardThumbnailMini.innerHTML = `<span class="thumb-code-brackets">&lt;/&gt;</span>`;
    } else {
      boardThumbnailMini.className = 'board-thumbnail-mini thumb-emoji';
      boardThumbnailMini.innerHTML = `<span style="font-size: 15px; line-height: 1;">${escapeHtmlText(b.icon || '📋')}</span>`;
    }
  }
  window.updateBoardThumbnailMini = updateBoardThumbnailMini;

  function loadCategories() {
    try {
      const stored = localStorage.getItem('brainboard_categories');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return ['General'];
  }

  function saveCategories() {
    try {
      localStorage.setItem('brainboard_categories', JSON.stringify(workspaceCategories));
    } catch (e) {}
  }

  let workspaceCategories = loadCategories();
  window.workspaceCategories = workspaceCategories;

  const DEFAULT_BOARD_THUMBNAILS = {};
  window.DEFAULT_BOARD_THUMBNAILS = DEFAULT_BOARD_THUMBNAILS;

  function formatLastOpened(val) {
    if (!val) return 'Hoy';
    let date = null;
    if (typeof val === 'number') {
      date = new Date(val);
    } else if (val instanceof Date) {
      date = val;
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      // Si ya tiene el formato completo con hora "Hoy, 15:30", "Ayer, 21:14", etc.
      if (trimmed.includes(':') && (trimmed.toLowerCase().startsWith('hoy') || trimmed.toLowerCase().startsWith('ayer') || /^\d{1,2}\s+[a-zA-Z]{3}/i.test(trimmed))) {
        return trimmed;
      }
      // Parsear legacy string tipo "14 mar" o "14 mar 2026"
      const matchMonth = trimmed.match(/^(\d{1,2})\s+([a-zA-Z]{3,})/i);
      if (matchMonth) {
        const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
        const mIdx = months.indexOf(matchMonth[2].toLowerCase().slice(0, 3));
        if (mIdx !== -1) {
          const d = parseInt(matchMonth[1], 10);
          const currentYear = new Date().getFullYear();
          date = new Date(currentYear, mIdx, d, 12, 0);
        }
      }
      if (!date) {
        const parsed = Date.parse(trimmed);
        if (!isNaN(parsed)) {
          date = new Date(parsed);
        } else {
          const now = new Date();
          const hh = String(now.getHours()).padStart(2, '0');
          const mm = String(now.getMinutes()).padStart(2, '0');
          if (trimmed.toLowerCase() === 'hoy') return `Hoy, ${hh}:${mm}`;
          if (trimmed.toLowerCase() === 'ayer') return `Ayer, ${hh}:${mm}`;
          return trimmed;
        }
      }
    } else {
      return 'Hoy';
    }

    if (!date || isNaN(date.getTime())) return 'Hoy';

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const targetDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const diffDays = Math.round((todayStart - targetDayStart) / (24 * 60 * 60 * 1000));

    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const timeStr = `${hh}:${mm}`;

    if (diffDays <= 0) {
      return `Hoy, ${timeStr}`;
    } else if (diffDays === 1) {
      return `Ayer, ${timeStr}`;
    } else {
      const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
      const day = date.getDate();
      const month = months[date.getMonth()];
      if (date.getFullYear() === now.getFullYear()) {
        return `${day} ${month}, ${timeStr}`;
      } else {
        return `${day} ${month} ${date.getFullYear()}, ${timeStr}`;
      }
    }
  }
  window.formatLastOpened = formatLastOpened;

  function loadWorkspaceBoards() {
    let boards = null;
    try {
      const stored = localStorage.getItem('brainboard_workspace_boards') || localStorage.getItem('miro_workspace_boards');
      if (stored) {
        boards = JSON.parse(stored);
      }
    } catch (e) {}

    const now = Date.now();
    const defaultBoards = [
      { id: 'ejemplo', title: 'Ejemplo', icon: '✨', thumbnail: null, category: 'General', lastOpenedAt: now, lastOpened: formatLastOpened(now), active: true }
    ];

    if (!Array.isArray(boards) || boards.length === 0) {
      return defaultBoards;
    }

    let nodeFs = null;
    let nodePath = null;
    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        nodeFs = window.require('fs');
        nodePath = window.require('path');
      } catch (e) {}
    }

    // Normalizar y migrar datos asegurando categoría y fecha de apertura con timestamp
    boards.forEach((b, idx) => {
      if (!b.category) {
        b.category = 'General';
      }

      // Migrar y asegurar timestamp numérico lastOpenedAt
      if (typeof b.lastOpenedAt !== 'number' || isNaN(b.lastOpenedAt) || b.lastOpenedAt <= 0) {
        let timestamp = 0;

        // 1. Intentar obtener timestamp de b.updatedAt
        if (b.updatedAt) {
          const t = new Date(b.updatedAt).getTime();
          if (!isNaN(t) && t > 0) timestamp = t;
        }

        // 2. Si no tiene updatedAt, leer del archivo JSON en disco si estamos en Electron
        if (!timestamp && nodeFs && nodePath) {
          try {
            const fileBase = b.id === 'dev_ai' ? 'DEV_AI' : b.id;
            const candidates = [
              nodePath.resolve(process.cwd(), `boards/${fileBase}.json`),
              nodePath.resolve(process.cwd(), `app_bundle/boards/${fileBase}.json`),
              nodePath.resolve(__dirname, `../boards/${fileBase}.json`),
              nodePath.resolve(__dirname, `boards/${fileBase}.json`)
            ];
            for (const cand of candidates) {
              if (nodeFs.existsSync(cand)) {
                const fData = JSON.parse(nodeFs.readFileSync(cand, 'utf8'));
                if (fData.updatedAt) {
                  const pt = new Date(fData.updatedAt).getTime();
                  if (!isNaN(pt) && pt > 0) {
                    timestamp = pt;
                    break;
                  }
                }
              }
            }
          } catch (e) {}
        }

        // 3. Si b.lastOpened contenía una fecha parseable
        if (!timestamp && b.lastOpened) {
          const matchMonth = String(b.lastOpened).trim().match(/^(\d{1,2})\s+([a-zA-Z]{3,})/i);
          if (matchMonth) {
            const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
            const mIdx = months.indexOf(matchMonth[2].toLowerCase().slice(0, 3));
            if (mIdx !== -1) {
              const d = parseInt(matchMonth[1], 10);
              const currentYear = new Date().getFullYear();
              timestamp = new Date(currentYear, mIdx, d, 12, 0).getTime();
            }
          }
        }

        // 4. Fallback escalonado para mantener orden estable
        if (!timestamp) {
          timestamp = now - (idx * 60000);
        }

        b.lastOpenedAt = timestamp;
      }

      b.lastOpened = formatLastOpened(b.lastOpenedAt);
    });

    // Asegurar que el tablero 'ejemplo' esté disponible
    if (!boards.find(b => b.id === 'ejemplo')) {
      boards.unshift({ id: 'ejemplo', title: 'Ejemplo', icon: '✨', thumbnail: null, category: 'General', lastOpenedAt: now, lastOpened: formatLastOpened(now), active: false });
    }

    try {
      localStorage.setItem('brainboard_workspace_boards', JSON.stringify(boards));
    } catch (e) {}

    return boards;
  }

  function saveWorkspaceBoards() {
    try {
      localStorage.setItem('brainboard_workspace_boards', JSON.stringify(workspaceBoards));
    } catch (e) {}
  }

  const workspaceBoards = loadWorkspaceBoards();
  window.workspaceBoards = workspaceBoards;

  // --- Sistema de Pestañas de Brain Board ---
  const tabsList = document.getElementById('tabs-list');
  const btnTabNew = document.getElementById('btn-tab-new');

  function loadOpenTabs() {
    try {
      const data = localStorage.getItem('brainboard_open_tabs') || localStorage.getItem('miro_open_tabs');
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {}
    return ['ejemplo'];
  }

  let openTabs = loadOpenTabs();
  window.openTabs = openTabs;

  function saveOpenTabs() {
    try {
      localStorage.setItem('brainboard_open_tabs', JSON.stringify(openTabs));
    } catch (e) {}
  }
  window.saveOpenTabs = saveOpenTabs;

  function renderTabs() {
    if (!tabsList) return;
    tabsList.innerHTML = '';

    if (!Array.isArray(openTabs) || openTabs.length === 0) {
      openTabs = [currentActiveBoardId || 'ejemplo'];
      saveOpenTabs();
    }

    if (currentActiveBoardId && !openTabs.includes(currentActiveBoardId)) {
      openTabs.push(currentActiveBoardId);
      saveOpenTabs();
    }

    openTabs.forEach(boardId => {
      const bMeta = workspaceBoards.find(b => b.id === boardId);
      const title = bMeta?.title || (boardId === 'ejemplo' ? 'Ejemplo' : 'Tablero');
      const icon = bMeta?.icon || (boardId === 'ejemplo' ? '✨' : '📋');
      const isActive = (boardId === currentActiveBoardId);

      const tabEl = document.createElement('div');
      tabEl.className = 'tab-item' + (isActive ? ' active' : '');
      tabEl.setAttribute('data-board-id', boardId);
      tabEl.title = title;

      tabEl.innerHTML = `
        <span class="tab-icon">${escapeHtmlText(icon)}</span>
        <span class="tab-title">${escapeHtmlText(title)}</span>
        ${openTabs.length > 1 ? '<button class="tab-close-btn" title="Cerrar pestaña">✕</button>' : ''}
      `;

      tabEl.addEventListener('click', (e) => {
        if (e.target.closest('.tab-close-btn')) return;
        if (currentActiveBoardId !== boardId) {
          switchBoard(boardId);
        }
      });

      const closeBtn = tabEl.querySelector('.tab-close-btn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          closeBoardTab(boardId);
        });
      }

      tabsList.appendChild(tabEl);
    });
  }
  window.renderTabs = renderTabs;

  async function openBoardTab(boardId) {
    if (!openTabs.includes(boardId)) {
      openTabs.push(boardId);
      saveOpenTabs();
    }
    return await switchBoard(boardId);
  }
  window.openBoardTab = openBoardTab;

  async function closeBoardTab(boardId) {
    if (openTabs.length <= 1) return;
    const idx = openTabs.indexOf(boardId);
    if (idx === -1) return;

    openTabs.splice(idx, 1);
    saveOpenTabs();

    if (currentActiveBoardId === boardId) {
      const nextId = openTabs[Math.max(0, idx - 1)] || openTabs[0];
      await switchBoard(nextId);
    } else {
      renderTabs();
    }
  }
  window.closeBoardTab = closeBoardTab;

  btnTabNew?.addEventListener('click', (e) => {
    e.stopPropagation();
    showHomeScreen();
  });

  window.switchBoard = switchBoard;

  async function switchBoard(targetBoardId) {
    if (!targetBoardId) return;

    // Si ya estamos en el tablero activo y tiene contenido, no reiniciar
    if (targetBoardId === currentActiveBoardId && engine.items.length > 0) {
      engine.fitView();
      updateMinimap();
      return;
    }

    const token = ++boardSwitchToken;
    const isStale = () => token !== boardSwitchToken;
    if (engine.ratingFilter && typeof applyRatingFilter === 'function') applyRatingFilter(null);

    // Cancelar cualquier temporizador pendiente de autoguardado antes de cambiar
    clearTimeout(saveTimeout);
    closeFramesIndex();

    // 1. Guardar de forma inmediata el tablero anterior antes de salir de él
    // (si otro cambio aún lo estaba cargando, el lienzo no tiene su contenido: no se guarda)
    if (activeEditingItem) closeInlineEditor();
    const prevBoardId = currentActiveBoardId;
    if (prevBoardId && prevBoardId !== targetBoardId && !isLoadingBoard) {
      await autoSaveBoardImmediately(prevBoardId);
      if (isStale()) return;
    }

    isLoadingBoard = true;
    try {
      await loadBoardIntoCanvas(targetBoardId, isStale);
    } finally {
      if (!isStale()) isLoadingBoard = false;
    }
    if (!isStale()) teamSyncActivate(targetBoardId);
  }

  async function loadBoardIntoCanvas(targetBoardId, isStale) {
    // 2. LIMPIEZA INMEDIATA: Vaciar elementos, selección, conectores e historial
    // para evitar cualquier contaminación visual o de estado cruzada
    engine.items = [];
    engine.selectedItemIds.clear();
    engine.clearHistory();
    engine.camera = { x: 0, y: 0, zoom: 1 };
    engine.activeConnector = null;
    engine.isConnectingFromPort = false;
    engine.hoveredSnapPort = null;
    engine.hoveredConnectorPort = null;
    engine.lastPointerWorld = null;
    pasteCascadeCount = 0;
    lastPasteTargetWorld = null;
    engine.render();

    // 3. Establecer el nuevo tablero activo
    hideHomeScreen();
    currentActiveBoardId = targetBoardId;
    localStorage.setItem('brainboard_active_board_id', currentActiveBoardId);
    workspaceBoards.forEach(b => b.active = (b.id === targetBoardId));
    const activeMeta = workspaceBoards.find(b => b.id === targetBoardId);
    if (activeMeta) {
      activeMeta.lastOpenedAt = Date.now();
      activeMeta.lastOpened = formatLastOpened(activeMeta.lastOpenedAt);
      saveWorkspaceBoards();
    }
    if (boardTitleInput) {
      boardTitleInput.value = activeMeta?.title || (targetBoardId === 'dev_ai' ? 'DEV / AI' : targetBoardId);
      fitBoardTitleWidth();
    }
    updateBoardThumbnailMini(targetBoardId);

    if (!openTabs.includes(targetBoardId)) {
      openTabs.push(targetBoardId);
      saveOpenTabs();
    }
    renderTabs();
    renderDrawerBoards();

    // 4. Cargar el estado guardado del tablero objetivo desde IndexedDB
    sharedOpenSeenRev.clear();
    await ensureSharedMastersLoaded();
    let saved = await idbLoadBoard(targetBoardId);
    if (isStale()) return;
    if (!saved) {
      try {
        const ls = localStorage.getItem(`brainboard_board_${targetBoardId}`) || localStorage.getItem(`miro_board_${targetBoardId}`) || (targetBoardId === 'dev_ai' ? (localStorage.getItem('brainboard_local_current_board_v3') || localStorage.getItem('miro_local_current_board_v3')) : null);
        if (ls) saved = JSON.parse(ls);
      } catch (e) {}
    }

    // Comprobar si el archivo de semilla en disco tiene una versión más nueva que la caché guardada
    let isOutdatedCache = false;
    let seedData = null;
    try {
      seedData = await fetchBoardSeedData(targetBoardId);
      if (seedData && typeof seedData.seedVersion === 'number') {
        const savedVer = typeof saved?.seedVersion === 'number' ? saved.seedVersion : 0;
        // El trabajo del usuario es sagrado: solo considerar desactualizada una plantilla si el usuario NO la ha editado
        if (!saved?.userModified && seedData.seedVersion > savedVer) {
          isOutdatedCache = true;
        } else if (isGuideBoardOutdated(targetBoardId, seedData.seedVersion, savedVer)) {
          isOutdatedCache = true;
          await moveOutdatedGuideBoardToTrash(targetBoardId, saved);
        }
      }
    } catch(e) {}
    if (isStale()) return;

    const hasValidSavedItems = !isOutdatedCache && saved && Array.isArray(saved.items) && saved.items.length > 0;

    if (hasValidSavedItems) {
      sanitizeEmbedResources(saved.items, seedData?.items);
      const movedImages = migrateInlineImagesToFiles(saved.items);
      if (movedImages) setTimeout(() => { if (currentActiveBoardId === targetBoardId) autoSaveBoard(); }, 0);
      engine.items = saved.items;
      engine.items.forEach(it => {
        if (it.imgElement && typeof it.imgElement.getAttribute !== 'function') {
          delete it.imgElement;
        }
      });
      // Marcos compartidos cambiados en otro tablero desde la última vez
      if (sharedRefreshOpenBoard()) setTimeout(() => { if (currentActiveBoardId === targetBoardId) autoSaveBoard(); }, 0);
      engine.selectedItemIds.clear();
      engine.clearHistory();
      if (boardTitleInput) {
        boardTitleInput.value = saved.name || activeMeta?.title || (targetBoardId === 'dev_ai' ? 'DEV / AI' : targetBoardId);
        fitBoardTitleWidth();
      }
      engine.fitView();
      updateMinimap();
      engine.currentSeedVersion = Math.max(saved.seedVersion || 0, seedData?.seedVersion || 0, 3);
      if (saveStatusText) saveStatusText.innerText = 'Guardado';
      return;
    }

    // 5. Si no tiene datos guardados todavía (o tenían 0 items), sembrar con archivo de tablero correspondiente
    const seeded = await loadSeedBoard(targetBoardId, isStale);
    if (seeded || isStale()) return;

    // 6. Para cualquier otro tablero nuevo sin contenido previo, iniciar completamente limpio
    engine.items = [];
    engine.selectedItemIds.clear();
    engine.clearHistory();
    engine.fitView();
    updateMinimap();
    isLoadingBoard = false; // ya es el contenido de este tablero: se puede guardar
    await autoSaveBoardImmediately(targetBoardId);
  }

  // Crear nuevo tablero en la sección de TABLEROS
  async function createNewBoard(customName) {
    clearTimeout(saveTimeout);
    // 1. Guardar de forma inmediata el tablero actual antes de salir de él
    if (activeEditingItem) closeInlineEditor();
    if (currentActiveBoardId) {
      await autoSaveBoardImmediately(currentActiveBoardId);
    }

    // 2. Generar nombre de tablero limpio y único
    let name = customName;
    if (!name || typeof name !== 'string' || !name.trim()) {
      const baseName = 'Tablero Nuevo';
      let candidate = baseName;
      let counter = 1;
      while (workspaceBoards && workspaceBoards.some(b => b.title.trim().toLowerCase() === candidate.toLowerCase())) {
        counter++;
        candidate = `${baseName} ${counter}`;
      }
      name = candidate;
    } else {
      name = name.trim();
    }

    // 3. Crear identificador único para el tablero
    const newBoardId = 'board_' + Date.now();
    const targetCat = (typeof currentCategoryFilter !== 'undefined' && currentCategoryFilter !== 'all' && currentCategoryFilter !== TRASH_VIEW) ? currentCategoryFilter : 'Random';
    const now = Date.now();
    const newBoard = { id: newBoardId, title: name, icon: '📋', category: targetCat, lastOpenedAt: now, lastOpened: formatLastOpened(now), active: true };

    // 4. LIMPIEZA ABSOLUTA DEL LIENZO: vaciar items, selección, historial y controles
    engine.items = [];
    engine.selectedItemIds.clear();
    engine.clearHistory();
    engine.camera = { x: 0, y: 0, zoom: 1 };
    engine.activeConnector = null;
    engine.isConnectingFromPort = false;
    engine.hoveredSnapPort = null;
    engine.hoveredConnectorPort = null;
    engine.render();

    // 5. Marcar inactivos los demás y añadir a la lista del espacio de trabajo
    if (Array.isArray(workspaceBoards)) {
      workspaceBoards.forEach(b => b.active = false);
      workspaceBoards.push(newBoard);
      saveWorkspaceBoards();
    }

    if (!openTabs.includes(newBoardId)) {
      openTabs.push(newBoardId);
      saveOpenTabs();
    }

    // 6. Establecer como activo
    currentActiveBoardId = newBoardId;
    localStorage.setItem('brainboard_active_board_id', currentActiveBoardId);

    // 7. Actualizar campo de título en la barra superior
    if (boardTitleInput) {
      boardTitleInput.value = name;
      fitBoardTitleWidth();
    }

    // 8. Renderizar de inmediato en la sección de TABLEROS del panel y en pestañas
    renderDrawerBoards();
    renderTabs();
    if (typeof renderHomeScreen === 'function') renderHomeScreen();

    // 9. Guardar inmediatamente el estado inicial en IndexedDB y LocalStorage
    await autoSaveBoardImmediately(newBoardId);

    // 10. Ajustar vista y actualizar minimapa
    engine.fitView();
    updateMinimap();

    // 11. Mantener el panel abierto y hacer scroll suave al nuevo tablero creado
    setTimeout(() => {
      const activeEl = drawerBoardsList?.querySelector('.drawer-board-item.active');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 40);

    return newBoard;
  }
  window.createNewBoard = createNewBoard;

  // Modal de confirmación (mover a la papelera, borrar definitivamente, restaurar copia...)
  let pendingConfirmAction = null;
  const deleteBoardModal = document.getElementById('delete-board-modal');
  const deleteBoardModalMsg = document.getElementById('delete-board-modal-msg');
  const deleteBoardModalTitle = document.getElementById('delete-board-modal-title');
  const btnCloseDeleteModal = document.getElementById('btn-close-delete-modal');
  const btnCancelDeleteBoard = document.getElementById('btn-cancel-delete-board');
  const btnConfirmDeleteBoard = document.getElementById('btn-confirm-delete-board');

  function openConfirmModal({ title, messageHtml, confirmLabel, onConfirm }) {
    pendingConfirmAction = onConfirm;
    if (deleteBoardModalTitle) deleteBoardModalTitle.textContent = title;
    if (deleteBoardModalMsg) deleteBoardModalMsg.innerHTML = messageHtml;
    if (btnConfirmDeleteBoard) btnConfirmDeleteBoard.textContent = confirmLabel;
    if (deleteBoardModal) deleteBoardModal.style.display = 'flex';
  }

  function openDeleteBoardModal(boardId) {
    if (boardId === 'dev_ai') return;
    const b = workspaceBoards.find(it => it.id === boardId);
    if (!b) return;
    openConfirmModal({
      title: '¿Mover a la papelera?',
      messageHtml: `El tablero <strong>"${escapeHtmlText(b.title)}"</strong> se moverá a la papelera.<br><br>Podrás restaurarlo durante ${TRASH_RETENTION_DAYS} días desde <strong>Inicio → Papelera</strong>; después se borrará definitivamente.`,
      confirmLabel: 'Mover a la papelera',
      onConfirm: () => deleteBoard(boardId)
    });
  }

  function closeDeleteBoardModal() {
    pendingConfirmAction = null;
    if (deleteBoardModal) {
      deleteBoardModal.style.display = 'none';
    }
  }

  async function executeDeleteBoard() {
    const action = pendingConfirmAction;
    if (!action) return;
    closeDeleteBoardModal();
    await action();
  }

  btnCloseDeleteModal?.addEventListener('click', closeDeleteBoardModal);
  btnCancelDeleteBoard?.addEventListener('click', closeDeleteBoardModal);
  btnConfirmDeleteBoard?.addEventListener('click', executeDeleteBoard);
  deleteBoardModal?.addEventListener('click', (e) => {
    if (e.target === deleteBoardModal) closeDeleteBoardModal();
  });

  window.addEventListener('keydown', (e) => {
    if (deleteBoardModal && deleteBoardModal.style.display === 'flex') {
      if (e.key === 'Escape') {
        closeDeleteBoardModal();
      } else if (e.key === 'Enter') {
        executeDeleteBoard();
      }
    }
  });

  // Eliminar = mover a la papelera: el contenido sigue en IndexedDB durante TRASH_RETENTION_DAYS días
  async function deleteBoard(boardId) {
    if (boardId === 'dev_ai') return;
    const idx = workspaceBoards.findIndex(b => b.id === boardId);
    if (idx === -1) return;

    const wasActive = currentActiveBoardId === boardId;
    if (wasActive) {
      if (activeEditingItem) closeInlineEditor();
      clearTimeout(saveTimeout);
      if (engine.items.length > 0) await autoSaveBoardImmediately(boardId);
    }

    // Asegurar que el contenido queda en IndexedDB antes de quitar la copia de localStorage
    let stored = await idbLoadBoard(boardId);
    if (!stored) {
      try {
        const ls = localStorage.getItem(`brainboard_board_${boardId}`) || localStorage.getItem(`miro_board_${boardId}`);
        if (ls) {
          stored = JSON.parse(ls);
          await idbSaveBoard(boardId, stored);
        }
      } catch (e) {}
    }

    const [meta] = workspaceBoards.splice(idx, 1);
    saveWorkspaceBoards();
    boardsTrash = boardsTrash.filter(t => t.id !== boardId);
    boardsTrash.unshift({ ...meta, active: false, deletedAt: Date.now() });
    saveTrash();
    try {
      localStorage.removeItem(`brainboard_board_${boardId}`);
      localStorage.removeItem(`miro_board_${boardId}`);
    } catch (e) {}

    if (openTabs.includes(boardId)) {
      const oIdx = openTabs.indexOf(boardId);
      openTabs.splice(oIdx, 1);
      if (openTabs.length === 0 && workspaceBoards.length > 0) openTabs = [workspaceBoards[0].id];
      saveOpenTabs();
    }

    if (wasActive) {
      // Sin tablero activo para que nada vuelva a guardar el tablero eliminado
      currentActiveBoardId = null;
      engine.items = [];
      engine.selectedItemIds.clear();
      engine.clearHistory();
      const fallbackId = openTabs[0] || (workspaceBoards[0] ? workspaceBoards[0].id : null);
      const homeVisible = document.getElementById('home-screen')?.style.display !== 'none';
      if (fallbackId) {
        try { localStorage.setItem('brainboard_active_board_id', fallbackId); } catch (e) {}
        if (!homeVisible) await switchBoard(fallbackId);
      }
    }

    renderTabs();
    renderDrawerBoards(inputDrawerSearch ? inputDrawerSearch.value : '');
    if (typeof renderHomeScreen === 'function') renderHomeScreen();

    showActionToast(`«${meta.title}» se ha movido a la papelera`, [
      { label: 'Deshacer', onClick: () => restoreBoardFromTrash(boardId) }
    ]);
  }

  // =========================================================
  // PAPELERA DE TABLEROS
  // =========================================================
  const TRASH_KEY = 'brainboard_trash_v1';
  const TRASH_RETENTION_DAYS = 30;
  const TRASH_VIEW = '__trash__';

  function loadTrash() {
    try {
      const parsed = JSON.parse(localStorage.getItem(TRASH_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveTrash() {
    try {
      localStorage.setItem(TRASH_KEY, JSON.stringify(boardsTrash));
    } catch (e) {}
    updateTrashCountBadge();
  }

  let boardsTrash = loadTrash();

  function updateTrashCountBadge() {
    const badge = document.getElementById('home-trash-count');
    if (!badge) return;
    badge.textContent = String(boardsTrash.length);
    badge.style.display = boardsTrash.length > 0 ? 'inline-flex' : 'none';
  }

  function getTrashDaysLeft(entry) {
    const expiresAt = (entry.deletedAt || 0) + TRASH_RETENTION_DAYS * 86400000;
    return Math.max(0, Math.ceil((expiresAt - Date.now()) / 86400000));
  }

  async function restoreBoardFromTrash(boardId) {
    const entry = boardsTrash.find(t => t.id === boardId);
    if (!entry) return;
    boardsTrash = boardsTrash.filter(t => t.id !== boardId);
    saveTrash();
    if (!workspaceBoards.some(b => b.id === boardId)) {
      const { deletedAt, ...meta } = entry;
      const now = Date.now();
      workspaceBoards.push({ ...meta, active: false, lastOpenedAt: now, lastOpened: formatLastOpened(now) });
      saveWorkspaceBoards();
    }
    if (entry.category && !workspaceCategories.includes(entry.category)) {
      workspaceCategories.push(entry.category);
      saveCategories();
    }
    renderDrawerBoards(inputDrawerSearch ? inputDrawerSearch.value : '');
    if (typeof renderHomeScreen === 'function') renderHomeScreen();
    showDevToast(`✓ «${entry.title}» restaurado`);
  }

  async function deleteBoardDataForever(boardId) {
    // Nunca borrar datos de un tablero que vuelve a estar en uso (p. ej. Ejemplo se recrea al arrancar)
    if (workspaceBoards.some(b => b.id === boardId)) return;
    try {
      localStorage.removeItem(`brainboard_board_${boardId}`);
      localStorage.removeItem(`miro_board_${boardId}`);
      await idbDeleteBoard(boardId);
      sharedForgetBoard(boardId);
    } catch (e) {}
  }

  function confirmDeleteBoardForever(boardId) {
    const entry = boardsTrash.find(t => t.id === boardId);
    if (!entry) return;
    openConfirmModal({
      title: '¿Borrar definitivamente?',
      messageHtml: `El tablero <strong>"${escapeHtmlText(entry.title)}"</strong> y todo su contenido se borrarán para siempre.<br><br>Esta acción no se puede deshacer.`,
      confirmLabel: 'Borrar definitivamente',
      onConfirm: async () => {
        boardsTrash = boardsTrash.filter(t => t.id !== boardId);
        saveTrash();
        await deleteBoardDataForever(boardId);
        if (typeof renderHomeScreen === 'function') renderHomeScreen();
        showDevToast(`«${entry.title}» borrado definitivamente`);
      }
    });
  }

  async function purgeExpiredTrash() {
    // Un tablero que ha vuelto al espacio de trabajo sale de la papelera sin perder sus datos
    const resurrected = boardsTrash.filter(t => workspaceBoards.some(b => b.id === t.id));
    const expired = boardsTrash.filter(t => !resurrected.includes(t) && getTrashDaysLeft(t) <= 0);
    if (resurrected.length === 0 && expired.length === 0) return;
    boardsTrash = boardsTrash.filter(t => !resurrected.includes(t) && !expired.includes(t));
    saveTrash();
    for (const t of expired) {
      await deleteBoardDataForever(t.id);
    }
  }

  // =========================================================
  // COPIAS DE SEGURIDAD AUTOMÁTICAS (Documentos\BrainBoard\Copias automáticas)
  // =========================================================
  const AUTO_BACKUP_LAST_KEY = 'brainboard_last_auto_backup_at';
  const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const AUTO_BACKUP_KEEP = 10;
  const AUTO_BACKUP_PREFIX = 'BrainBoard_copia_';
  let autoBackupDirCache = null;
  let isAutoBackupRunning = false;

  async function getAutoBackupDir() {
    if (autoBackupDirCache) return autoBackupDirCache;
    const path = window.require('path');
    let documentsDir = null;
    try {
      documentsDir = await window.require('electron').ipcRenderer.invoke('get-documents-path');
    } catch (e) {}
    if (!documentsDir) documentsDir = path.join(window.require('os').homedir(), 'Documents');
    autoBackupDirCache = path.join(documentsDir, 'BrainBoard', 'Copias automáticas');
    return autoBackupDirCache;
  }

  // Todos los tableros (también los de la papelera) con sus metadatos; el abierto se toma del lienzo
  async function collectFullBackupPayload() {
    const ids = Array.from(new Set([...workspaceBoards.map(b => b.id), ...boardsTrash.map(t => t.id)]));
    const boards = [];
    for (const id of ids) {
      let data = await idbLoadBoard(id);
      if (!data) {
        try {
          const ls = localStorage.getItem(`brainboard_board_${id}`);
          if (ls) data = JSON.parse(ls);
        } catch (e) {}
      }
      if (id === currentActiveBoardId && engine.items.length > 0) {
        data = { ...(data || { id }), items: engine.getCleanItems() };
      }
      if (data) boards.push({ id, data });
    }
    // Las imágenes pegadas viven como archivos: van dentro de la copia (antes iban dentro del tablero)
    const pastedImages = {};
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      const names = new Set();
      boards.forEach(b => collectPastedImageNames(b.data?.items, names));
      for (const name of names) {
        try {
          pastedImages[name] = (await fs.promises.readFile(path.join(getUserImagesDir(), name))).toString('base64');
        } catch (e) { }
      }
    } catch (e) { }
    await ensureSharedMastersLoaded();
    return {
      type: 'brainboard_full_backup',
      formatVersion: 1,
      createdAt: new Date().toISOString(),
      appVersion: activeAppVersion,
      workspaceBoards: workspaceBoards.map(({ active, ...b }) => b),
      categories: workspaceCategories.slice(),
      trash: boardsTrash.slice(),
      pastedImages,
      sharedFrames: [...sharedMasters.values()].map(m => JSON.parse(JSON.stringify(m))),
      boards
    };
  }

  async function listAutoBackups() {
    const fs = window.require('fs');
    const path = window.require('path');
    const dir = await getAutoBackupDir();
    let names = [];
    try {
      names = await fs.promises.readdir(dir);
    } catch (e) {
      return [];
    }
    const files = [];
    for (const name of names) {
      if (!name.startsWith(AUTO_BACKUP_PREFIX) || !name.endsWith('.json')) continue;
      try {
        const st = await fs.promises.stat(path.join(dir, name));
        files.push({ name, path: path.join(dir, name), mtimeMs: st.mtimeMs, size: st.size });
      } catch (e) {}
    }
    return files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  }

  async function runAutoBackup({ force = false, reason = '' } = {}) {
    if (isAutoBackupRunning || typeof window.require !== 'function') return null;
    const last = Number(localStorage.getItem(AUTO_BACKUP_LAST_KEY) || 0);
    if (!force && Date.now() - last < AUTO_BACKUP_INTERVAL_MS) return null;
    isAutoBackupRunning = true;
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      const dir = await getAutoBackupDir();
      await fs.promises.mkdir(dir, { recursive: true });
      const payload = await collectFullBackupPayload();
      if (payload.boards.length === 0) return null;
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
      const filePath = path.join(dir, `${AUTO_BACKUP_PREFIX}${stamp}${reason ? '_' + reason : ''}.json`);
      await fs.promises.writeFile(filePath, JSON.stringify(payload), 'utf8');
      localStorage.setItem(AUTO_BACKUP_LAST_KEY, String(Date.now()));

      const all = await listAutoBackups();
      for (const old of all.slice(AUTO_BACKUP_KEEP)) {
        try { await fs.promises.unlink(old.path); } catch (e) {}
      }
      updateAutoBackupStatusUi();
      return filePath;
    } catch (e) {
      console.warn('No se pudo crear la copia automática:', e);
      return null;
    } finally {
      isAutoBackupRunning = false;
    }
  }

  async function updateAutoBackupStatusUi() {
    const last = Number(localStorage.getItem(AUTO_BACKUP_LAST_KEY) || 0);
    const lastText = last ? formatLastOpened(last) : 'Todavía ninguna';
    const sub = document.getElementById('home-auto-backup-sub');
    if (sub) sub.textContent = last ? formatLastOpened(last) : '';
    const lastEl = document.getElementById('auto-backup-last');
    if (lastEl) lastEl.textContent = lastText;
    if (typeof window.require !== 'function') return;
    const countEl = document.getElementById('auto-backup-count');
    const pathEl = document.getElementById('auto-backup-path');
    try {
      const dir = await getAutoBackupDir();
      if (pathEl) {
        pathEl.textContent = dir;
        pathEl.title = dir;
      }
      if (countEl) countEl.textContent = `${(await listAutoBackups()).length} de ${AUTO_BACKUP_KEEP}`;
    } catch (e) {}
  }

  function openAutoBackupModal() {
    const modal = document.getElementById('auto-backup-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    updateAutoBackupStatusUi();
  }

  function closeAutoBackupModal() {
    const modal = document.getElementById('auto-backup-modal');
    if (modal) modal.style.display = 'none';
  }

  // Restaurar una copia completa: reemplaza los tableros que contiene (antes se guarda el estado actual)
  function confirmRestoreBackupPayload(payload, label = '') {
    if (!payload || payload.type !== 'brainboard_full_backup' || !Array.isArray(payload.boards)) {
      showDevToast('Ese archivo no es una copia de Brain Board');
      return;
    }
    const when = payload.createdAt ? formatLastOpened(Date.parse(payload.createdAt)) : (label || 'fecha desconocida');
    const titles = payload.boards.map(b => {
      const meta = (payload.workspaceBoards || []).find(m => m.id === b.id) || (payload.trash || []).find(t => t.id === b.id);
      return meta?.title || b.data?.name || b.id;
    });
    openConfirmModal({
      title: '¿Restaurar esta copia?',
      messageHtml: `Copia del <strong>${escapeHtmlText(when)}</strong> con <strong>${payload.boards.length}</strong> tableros (${escapeHtmlText(titles.slice(0, 6).join(', '))}${titles.length > 6 ? '…' : ''}).<br><br>Esos tableros volverán a como estaban en la copia. Antes se guarda una copia del estado actual, por si quieres volver atrás. Los tableros que no estén en la copia no se tocan.`,
      confirmLabel: 'Restaurar copia',
      onConfirm: () => applyBackupPayload(payload)
    });
  }

  async function applyBackupPayload(payload) {
    // Primero la copia del estado actual, como promete el aviso. Si hay otra copia en marcha se espera a que
    // acabe; si aun así no se puede hacer, no se restaura nada (antes seguía adelante sin ella)
    let safetyCopy = await runAutoBackup({ force: true, reason: 'antes-de-restaurar' });
    for (let i = 0; !safetyCopy && isAutoBackupRunning && i < 150; i++) {
      await new Promise(r => setTimeout(r, 200));
      if (!isAutoBackupRunning) safetyCopy = await runAutoBackup({ force: true, reason: 'antes-de-restaurar' });
    }
    const hasCurrentBoards = workspaceBoards.length > 0;
    if (!safetyCopy && hasCurrentBoards) {
      showActionToast('No se ha podido guardar la copia del estado actual, así que no se ha restaurado nada. Inténtalo otra vez.', []);
      return;
    }

    if (payload.pastedImages && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const { Buffer } = window.require('buffer');
        const dir = getUserImagesDir();
        fs.mkdirSync(dir, { recursive: true });
        for (const [name, b64] of Object.entries(payload.pastedImages)) {
          if (!/^pasted_[a-f0-9]+\.[a-z0-9]+$/i.test(name)) continue; // solo nombres propios, sin rutas
          const file = path.join(dir, name);
          if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.from(b64, 'base64'));
        }
      } catch (e) {
        console.warn('No se pudieron recuperar las imágenes pegadas de la copia:', e);
      }
    }

    await sharedRestoreFromBackup(payload);
    for (const { id, data } of payload.boards) {
      if (!id || !data) continue;
      const record = { ...data, id, userModified: true };
      await idbSaveBoard(id, record);
      try {
        // Copia de reserva solo para tableros pequeños (como en el guardado normal); la de un tablero grande
        // se quita para que nunca se cargue una versión anterior a la restaurada
        const json = estimateBoardDataSize(record.items) <= LOCAL_COPY_MAX_CHARS ? JSON.stringify(record) : null;
        if (json && json.length <= LOCAL_COPY_MAX_CHARS) localStorage.setItem(`brainboard_board_${id}`, json);
        else localStorage.removeItem(`brainboard_board_${id}`);
      } catch (e) {}
    }

    const restoredIds = new Set(payload.boards.map(b => b.id));
    (payload.workspaceBoards || []).forEach(m => {
      if (!m || !m.id || !restoredIds.has(m.id)) return;
      const { active, ...clean } = m;
      const existing = workspaceBoards.find(b => b.id === m.id);
      if (existing) {
        Object.assign(existing, { title: clean.title, category: clean.category, icon: clean.icon, thumbnail: clean.thumbnail });
      } else {
        workspaceBoards.push({ ...clean, active: false });
      }
    });
    (payload.categories || []).forEach(cat => {
      if (cat && !workspaceCategories.includes(cat)) workspaceCategories.push(cat);
    });
    saveCategories();
    saveWorkspaceBoards();
    // Lo que en la copia estaba en la papelera vuelve a la papelera; lo que vuelve al inicio sale de ella
    boardsTrash = boardsTrash.filter(t => !workspaceBoards.some(b => b.id === t.id));
    (payload.trash || []).forEach(t => {
      if (t && restoredIds.has(t.id) && !workspaceBoards.some(b => b.id === t.id) && !boardsTrash.some(x => x.id === t.id)) {
        boardsTrash.push(t);
      }
    });
    saveTrash();

    // El tablero abierto en el lienzo pasa a mostrar lo restaurado (si no, el autoguardado lo pisaría)
    if (currentActiveBoardId && restoredIds.has(currentActiveBoardId)) {
      const restored = payload.boards.find(b => b.id === currentActiveBoardId).data;
      engine.items = Array.isArray(restored.items) ? restored.items : [];
      sharedRefreshOpenBoard();
      engine.selectedItemIds.clear();
      engine.clearHistory();
      engine.currentSeedVersion = Math.max(restored.seedVersion || 0, 3);
      if (boardTitleInput) {
        boardTitleInput.value = workspaceBoards.find(b => b.id === currentActiveBoardId)?.title || restored.name || '';
        fitBoardTitleWidth();
      }
      engine.render();
      updateMinimap();
    }

    renderTabs();
    renderDrawerBoards(inputDrawerSearch ? inputDrawerSearch.value : '');
    if (typeof renderHomeScreen === 'function') renderHomeScreen();
    closeAutoBackupModal();
    showDevToast(`✓ Copia restaurada: ${payload.boards.length} tableros`);
  }

  async function pickAndRestoreBackupFile() {
    try {
      const electron = window.require('electron');
      const dir = await getAutoBackupDir();
      const res = await electron.ipcRenderer.invoke('show-open-dialog', {
        title: 'Elegir una copia de Brain Board para restaurar',
        defaultPath: dir,
        properties: ['openFile'],
        filters: [{ name: 'Copias de Brain Board', extensions: ['json'] }]
      });
      if (res.canceled || !res.filePaths || res.filePaths.length === 0) return;
      const raw = await window.require('fs').promises.readFile(res.filePaths[0], 'utf8');
      confirmRestoreBackupPayload(JSON.parse(raw), window.require('path').basename(res.filePaths[0]));
    } catch (e) {
      console.warn('No se pudo leer la copia:', e);
      showDevToast('No se pudo leer esa copia');
    }
  }

  document.getElementById('btn-home-auto-backups')?.addEventListener('click', openAutoBackupModal);
  document.getElementById('btn-close-auto-backup-modal')?.addEventListener('click', closeAutoBackupModal);
  document.getElementById('auto-backup-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'auto-backup-modal') closeAutoBackupModal();
  });
  document.getElementById('btn-auto-backup-now')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const filePath = await runAutoBackup({ force: true });
    btn.disabled = false;
    showDevToast(filePath ? '✓ Copia guardada' : 'No se pudo guardar la copia');
  });
  document.getElementById('btn-auto-backup-open-folder')?.addEventListener('click', async () => {
    try {
      const dir = await getAutoBackupDir();
      await window.require('fs').promises.mkdir(dir, { recursive: true });
      await window.require('electron').shell.openPath(dir);
    } catch (e) {
      showDevToast('No se pudo abrir la carpeta de copias');
    }
  });
  document.getElementById('btn-auto-backup-restore')?.addEventListener('click', pickAndRestoreBackupFile);
  document.getElementById('btn-home-trash')?.addEventListener('click', () => {
    currentCategoryFilter = TRASH_VIEW;
    renderHomeScreen();
  });

  updateTrashCountBadge();

  function renderDrawerBoards(filter = '') {
    if (!drawerBoardsList) return;
    drawerBoardsList.innerHTML = '';
    const filterTokens = getSearchTokens(filter);
    let filtered = workspaceBoards.filter(b => filterTokens.length === 0 || matchesSearchTokens(normalizeSearchText(b.title), filterTokens));
    if (currentDrawerCategoryFilter) {
      filtered = filtered.filter(b => (b.category || 'Random') === currentDrawerCategoryFilter);
    }
    filtered.sort((a, b) => {
      const timeA = typeof a.lastOpenedAt === 'number' ? a.lastOpenedAt : (a.updatedAt ? new Date(a.updatedAt).getTime() : 0);
      const timeB = typeof b.lastOpenedAt === 'number' ? b.lastOpenedAt : (b.updatedAt ? new Date(b.updatedAt).getTime() : 0);
      return timeB - timeA;
    });
    filtered.forEach(board => {
      const item = document.createElement('div');
      item.className = 'drawer-board-item' + (board.active ? ' active' : '');
      const canDelete = board.id !== 'dev_ai';
      let thumbHtml = '';
      const thumbSrc = resolveImageSrc(board.thumbnail || DEFAULT_BOARD_THUMBNAILS[board.id]);
      if (thumbSrc) {
        thumbHtml = `<div class="drawer-board-thumb"><img src="${escapeHtmlText(thumbSrc)}" class="drawer-board-thumb-img" alt="${escapeHtmlText(board.title)}" data-fallback="${escapeHtmlText(board.icon || '📋')}" onerror="this.style.display='none'; this.parentElement.innerText=this.dataset.fallback;" /></div>`;
      } else if (board.icon === 'code' || board.id === 'dev_ai') {
        thumbHtml = `<div class="drawer-board-thumb thumb-code"><span class="thumb-code-brackets" style="font-size: 11px;">&lt;/&gt;</span></div>`;
      } else {
        thumbHtml = `<div class="drawer-board-icon">${escapeHtmlText(board.icon || '📋')}</div>`;
      }

      item.innerHTML = `
        ${thumbHtml}
        <span class="drawer-board-title" title="${escapeHtmlText(board.title)}">${escapeHtmlText(board.title)}</span>
        ${canDelete ? `
          <button class="drawer-board-delete-btn" title="Eliminar tablero" data-id="${board.id}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        ` : ''}
      `;
      item.addEventListener('click', (e) => {
        if (e.target.closest('.drawer-board-delete-btn')) return;
        boardControllerDrawer?.classList.remove('open');
        openBoardTab(board.id);
      });
      const delBtn = item.querySelector('.drawer-board-delete-btn');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openDeleteBoardModal(board.id);
        });
      }
      drawerBoardsList.appendChild(item);
    });
  }

  function renderDrawerCategories() {
    if (!drawerCategoriesList) return;
    drawerCategoriesList.innerHTML = '';

    // Carpeta "Todos" para ver todos los tableros
    const totalCount = workspaceBoards.length;
    const isAllActive = !currentDrawerCategoryFilter || currentDrawerCategoryFilter === 'all';
    const allItem = document.createElement('div');
    allItem.className = 'drawer-category-item' + (isAllActive ? ' active' : '');
    allItem.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      <span class="drawer-category-name" style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600;">Todos</span>
      <span class="drawer-category-count" style="font-size: 11px; opacity: 0.65;">${totalCount}</span>
    `;

    allItem.addEventListener('click', (e) => {
      e.stopPropagation();
      currentDrawerCategoryFilter = null;
      renderDrawerCategories();
      renderDrawerBoards(inputDrawerSearch ? inputDrawerSearch.value : '');
    });

    drawerCategoriesList.appendChild(allItem);

    workspaceCategories.forEach(cat => {
      const count = workspaceBoards.filter(b => (b.category || 'Random') === cat).length;
      const item = document.createElement('div');
      item.className = 'drawer-category-item' + (currentDrawerCategoryFilter === cat ? ' active' : '');
      item.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
        <span class="drawer-category-name" style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${cat}</span>
        <span class="drawer-category-count" style="font-size: 11px; opacity: 0.65;">${count}</span>
      `;

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentDrawerCategoryFilter === cat) {
          currentDrawerCategoryFilter = null;
        } else {
          currentDrawerCategoryFilter = cat;
        }
        renderDrawerCategories();
        renderDrawerBoards(inputDrawerSearch ? inputDrawerSearch.value : '');
      });

      drawerCategoriesList.appendChild(item);
    });
  }

  renderDrawerBoards();
  renderDrawerCategories();

  // Estado colapsado / expandido de categorías
  try {
    if (localStorage.getItem('brainboard_home_cat_collapsed') === 'true') {
      document.getElementById('home-screen')?.classList.add('home-categories-collapsed');
    }
    if (localStorage.getItem('brainboard_drawer_cat_collapsed') === 'true') {
      boardControllerDrawer?.classList.add('drawer-categories-collapsed');
    }
  } catch (err) {}

  // Abrir / cerrar cajón lateral de tableros
  btnToggleBoardDrawer?.addEventListener('click', (e) => {
    e.stopPropagation();
    boardControllerDrawer?.classList.toggle('open');
    boardOptionsMenu?.classList.remove('visible');
  });

  btnCloseBoardDrawer?.addEventListener('click', () => {
    boardControllerDrawer?.classList.remove('open');
  });

  // Buscador de tableros dentro del drawer
  btnDrawerSearch?.addEventListener('click', () => {
    if (!drawerSearchContainer) return;
    const isHidden = drawerSearchContainer.style.display === 'none';
    drawerSearchContainer.style.display = isHidden ? 'block' : 'none';
    if (isHidden) inputDrawerSearch?.focus();
  });

  inputDrawerSearch?.addEventListener('input', (e) => {
    renderDrawerBoards(e.target.value);
  });

  btnHomeToggleCategories?.addEventListener('click', (e) => {
    e.stopPropagation();
    const hs = document.getElementById('home-screen');
    const isNowCollapsed = hs?.classList.toggle('home-categories-collapsed');
    try {
      localStorage.setItem('brainboard_home_cat_collapsed', isNowCollapsed ? 'true' : 'false');
    } catch (err) {}
  });

  btnDrawerToggleCategories?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isNowCollapsed = boardControllerDrawer?.classList.toggle('drawer-categories-collapsed');
    try {
      localStorage.setItem('brainboard_drawer_cat_collapsed', isNowCollapsed ? 'true' : 'false');
    } catch (err) {}
  });

  btnDrawerNavHome?.addEventListener('click', () => {
    boardControllerDrawer?.classList.remove('open');
    showHomeScreen();
  });

  btnDrawerAddCategory?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (newCategoryModal) {
      if (inputNewCatName) inputNewCatName.value = '';
      newCategoryModal.style.display = 'flex';
      setTimeout(() => inputNewCatName?.focus(), 50);
    }
  });

  // Crear nuevo tablero desde el cajón (+)
  btnDrawerNewBoard?.addEventListener('click', (e) => {
    e.stopPropagation();
    openNewBoardModal();
  });

  document.getElementById('btn-section-new-board')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openNewBoardModal();
  });

  // Clic en el logo de Brain Board lleva a la pantalla de Inicio
  document.querySelector('.brainboard-logo-brand')?.addEventListener('click', () => {
    boardControllerDrawer?.classList.remove('open');
    showHomeScreen();
  });

  // Opciones de tablero [⋮]
  btnBoardOptionsTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    boardOptionsMenu?.classList.toggle('visible');
  });

  // Opciones del dropdown [⋮]
  menuOptRename?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    boardTitleInput.focus();
    boardTitleInput.select();
    fitBoardTitleWidth();
  });
  menuOptThumbnail?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    openChangeThumbnailModal(currentActiveBoardId);
  });
  menuOptExportRtb?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    exportBoardToRTB(currentActiveBoardId);
  });
  menuOptExportHires?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    openExportModal();
  });
  btnResetZoom?.addEventListener('click', () => {
    engine.fitView();
  });

  // =========================================================
  // GESTIÓN DE TEMA (MODO OSCURO / CLARO)
  // =========================================================
  const btnToggleTheme = document.getElementById('btn-toggle-theme');
  const btnHomeToggleTheme = document.getElementById('btn-home-toggle-theme');

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    if (isDark) {
      document.body.classList.add('dark-theme');
    } else {
      document.body.classList.remove('dark-theme');
    }
    engine.setDarkMode(isDark);
    try {
      localStorage.setItem('brainboard_theme', isDark ? 'dark' : 'light');
    } catch (e) {}
    try {
      updateMinimap();
    } catch (e) {}
  }
  window.applyTheme = applyTheme;

  function toggleTheme() {
    const isCurrentDark = document.body.classList.contains('dark-theme');
    applyTheme(isCurrentDark ? 'light' : 'dark');
  }
  window.toggleTheme = toggleTheme;

  btnToggleTheme?.addEventListener('click', toggleTheme);
  btnHomeToggleTheme?.addEventListener('click', toggleTheme);
  menuOptClear?.addEventListener('click', async () => {
    boardOptionsMenu?.classList.remove('visible');
    if (confirm('¿Limpiar todo el contenido del tablero actual?\n\nAntes se guarda una versión: podrás recuperarlo desde «Historial de versiones».')) {
      await saveBoardVersion(currentActiveBoardId, engine.getCleanItems(), 'before_clear', true);
      engine.saveSnapshot();
      engine.items = [];
      engine.selectedItemIds.clear();
      engine.fitView();
      autoSaveBoardImmediately();
    }
  });

  // ── Ventana del historial de versiones ──
  const menuOptVersions = document.getElementById('menu-opt-versions');
  menuOptVersions?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    openVersionHistoryModal();
  });

  async function openVersionHistoryModal() {
    const boardId = currentActiveBoardId;
    if (!boardId) return;
    document.getElementById('version-history-modal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'version-history-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.style.display = 'flex';
    const title = workspaceBoards.find(b => b.id === boardId)?.title || boardId;
    backdrop.innerHTML = `
      <div class="modal-dialog version-history-dialog">
        <div class="modal-header">
          <div class="modal-title-row"><h3>Historial de versiones</h3></div>
          <button class="btn-mini-close" data-vh="close" title="Cerrar">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc version-history-intro">Versiones de <strong>«${escapeHtmlText(title)}»</strong>. Se guardan solas mientras trabajas (como mucho una cada 10 minutos) y antes de limpiar o restaurar; quedan las 30 últimas.</p>
          <div class="version-history-list"><div class="version-history-empty">Cargando…</div></div>
        </div>
        <div class="modal-footer">
          <button class="btn" data-vh="save">Guardar versión ahora</button>
          <button class="btn btn-primary" data-vh="close">Cerrar</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const listEl = backdrop.querySelector('.version-history-list');
    const close = () => { window.removeEventListener('keydown', onKey, true); backdrop.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);

    const renderList = async () => {
      const metas = await idbListVersionMetas(boardId);
      const current = engine.items.length;
      if (!metas.length) {
        listEl.innerHTML = '<div class="version-history-empty">Todavía no hay versiones de este tablero. Se irán guardando solas mientras trabajas.</div>';
        return;
      }
      listEl.innerHTML = metas.map(m => {
        const d = new Date(m.createdAt);
        const when = d.toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const diff = m.itemCount - current;
        const diffText = diff === 0 ? 'mismo nº de elementos que ahora' : diff > 0 ? `${diff} elemento${diff === 1 ? '' : 's'} más que ahora` : `${-diff} elemento${diff === -1 ? '' : 's'} menos que ahora`;
        return `<div class="version-row" data-stamp="${escapeHtmlText(m.stamp)}">
          <div class="version-row-main">
            <div class="version-row-when">${escapeHtmlText(when)} <span class="version-row-ago">· ${escapeHtmlText(formatLastOpened(m.createdAt))}</span></div>
            <div class="version-row-meta">${escapeHtmlText(VERSION_REASON_LABELS[m.reason] || m.reason)} · ${m.itemCount} elementos · ${escapeHtmlText(diffText)}</div>
          </div>
          <div class="version-row-actions">
            <button class="btn btn-small" data-vh="copy" title="Abre esta versión como un tablero nuevo, sin tocar el actual">Abrir como copia</button>
            <button class="btn btn-small btn-primary" data-vh="restore" title="El tablero vuelve a esta versión (se puede deshacer con Ctrl+Z)">Restaurar</button>
          </div>
        </div>`;
      }).join('');
    };

    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop) return close();
      const btn = e.target.closest('[data-vh]');
      if (!btn) return;
      const action = btn.getAttribute('data-vh');
      if (action === 'close') return close();
      if (action === 'save') {
        const stamp = await saveBoardVersion(boardId, engine.getCleanItems(), 'manual', true);
        showDevToast(stamp ? 'Versión guardada' : 'No se ha podido guardar la versión');
        return renderList();
      }
      const stamp = btn.closest('.version-row')?.getAttribute('data-stamp');
      const version = stamp ? await idbLoadVersion(boardId, stamp) : null;
      if (!version || !Array.isArray(version.items)) { showDevToast('No se encuentra esa versión'); return; }
      const when = new Date(version.createdAt).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      if (action === 'restore') {
        if (currentActiveBoardId !== boardId) return close();
        await saveBoardVersion(boardId, engine.getCleanItems(), 'before_restore', true);
        engine.saveSnapshot();
        engine.items = version.items.map(it => { const c = { ...it }; delete c.imgElement; return c; });
        engine.selectedItemIds.clear();
        engine.render();
        updateMinimap();
        autoSaveBoardImmediately(boardId);
        close();
        showActionToast(`Tablero restaurado a la versión del ${when}. Ctrl+Z lo deshace.`, []);
      } else if (action === 'copy') {
        const meta = workspaceBoards.find(b => b.id === boardId) || {};
        const newId = 'board_' + Date.now();
        const newTitle = `${meta.title || boardId} (versión del ${when})`;
        const now = Date.now();
        workspaceBoards.push({ id: newId, title: newTitle, icon: meta.icon || '📋', category: meta.category || 'General', thumbnail: null, lastOpenedAt: now, lastOpened: formatLastOpened(now), active: false });
        saveWorkspaceBoards();
        await idbSaveBoard(newId, { id: newId, name: newTitle, category: meta.category || 'General', icon: meta.icon || '📋', updatedAt: new Date().toISOString(), seedVersion: 3, userModified: true, items: stripSharedTags(version.items) });
        close();
        await openBoardTab(newId);
        if (typeof renderDrawerBoards === 'function') renderDrawerBoards();
        if (typeof renderHomeScreen === 'function') renderHomeScreen();
        showActionToast(`Abierta como «${newTitle}»`, []);
      }
    });
    renderList();
  }
  window.openVersionHistoryModal = openVersionHistoryModal;


  // =========================================================
  // TABLEROS DE EQUIPO (carpeta compartida de Google Drive u OneDrive)
  // =========================================================
  // Solo los tableros creados con «Trabajar en equipo»: el resto sigue siendo solo local. Un tablero de
  // equipo se guarda en el ordenador como todos y, además, en una carpeta que Google Drive para escritorio u
  // OneDrive sincroniza con los compañeros (sin cuentas ni servidores propios; sirve cualquier carpeta sincronizada):
  //   <carpeta>/equipo.json          qué tablero es (id y nombre)
  //   <carpeta>/miembros/<id>.json   el tablero según cada persona; cada una escribe SOLO el suyo, así dos
  //                                  ordenadores nunca escriben el mismo archivo
  //   <carpeta>/imagenes/            las imágenes que usa el tablero
  // Cada elemento lleva la hora de su último cambio (_t). Al juntar los archivos gana, elemento a elemento, el
  // cambio más reciente; lo borrado se apunta (tombstones) para que no reaparezca.
  const TEAM_POLL_MS = 4000;
  const TEAM_FILE = 'equipo.json';
  const TEAM_MEMBER_KEY = 'brainboard_team_member_v1';
  var teamSync = null; // var: un guardado al arrancar puede consultarlo antes de llegar aquí

  function getTeamMember() {
    let me = null;
    try { me = JSON.parse(localStorage.getItem(TEAM_MEMBER_KEY) || 'null'); } catch (e) { }
    if (!me || !me.id) {
      me = { id: 'm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: '' };
      localStorage.setItem(TEAM_MEMBER_KEY, JSON.stringify(me));
    }
    return me;
  }

  function setTeamMemberName(name) {
    const me = getTeamMember();
    me.name = String(name || '').trim().slice(0, 40);
    localStorage.setItem(TEAM_MEMBER_KEY, JSON.stringify(me));
  }

  function defaultTeamMemberName() {
    const me = getTeamMember();
    if (me.name) return me.name;
    try { return window.require('os').userInfo().username || ''; } catch (e) { return ''; }
  }

  function getBoardTeam(boardId) {
    return workspaceBoards.find(b => b.id === boardId)?.team || null;
  }

  function teamStateKey(boardId) {
    return `brainboard_team_state_${boardId}`;
  }

  function loadTeamState(boardId) {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(teamStateKey(boardId)) || 'null'); } catch (e) { }
    return st && st.stamps ? st : { stamps: {}, tomb: {}, known: [] };
  }

  function saveTeamState(boardId, st) {
    try { localStorage.setItem(teamStateKey(boardId), JSON.stringify(st)); } catch (e) { }
  }

  function teamItemHash(it) {
    return hashText(JSON.stringify(it, (k, v) => (k === 'imgElement' || k === '_t' ? undefined : v)));
  }

  // Carpeta «Mi unidad» de Google Drive para escritorio, si está instalado
  function findGoogleDriveFolder() {
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      const os = window.require('os');
      const names = ['Mi unidad', 'My Drive'];
      const candidates = [];
      for (let c = 68; c <= 90; c++) names.forEach(n => candidates.push(String.fromCharCode(c) + ':\\' + n));
      const home = os.homedir();
      names.forEach(n => {
        candidates.push(path.join(home, 'Google Drive', n));
        candidates.push(path.join(home, n));
      });
      candidates.push(path.join(home, 'Google Drive'));
      return candidates.find(c => { try { return fs.existsSync(c); } catch (e) { return false; } }) || null;
    } catch (e) {
      return null;
    }
  }

  // Carpeta de OneDrive, si está instalado (Windows la guarda en estas variables; la de empresa va aparte)
  function findOneDriveFolder() {
    try {
      const fs = window.require('fs');
      const env = (typeof process !== 'undefined' && process.env) || {};
      const candidates = [env.OneDriveConsumer, env.OneDrive, env.OneDriveCommercial].filter(Boolean);
      return candidates.find(c => { try { return fs.existsSync(c); } catch (e) { return false; } }) || null;
    } catch (e) {
      return null;
    }
  }

  // Servicio que sincroniza una carpeta: 'drive', 'onedrive' o null (otra carpeta)
  function getTeamCloudService(folder) {
    if (!folder) return null;
    const path = window.require('path');
    const norm = (p) => path.resolve(p).toLowerCase().replace(/[\\/]+$/, '') + path.sep;
    const f = norm(folder);
    const drive = findGoogleDriveFolder();
    if (drive && f.startsWith(norm(drive))) return 'drive';
    const env = (typeof process !== 'undefined' && process.env) || {};
    const oneDrives = [env.OneDriveConsumer, env.OneDrive, env.OneDriveCommercial].filter(Boolean);
    if (oneDrives.some(o => f.startsWith(norm(o))) || /[\\/]onedrive( - [^\\/]+)?[\\/]/i.test(f)) return 'onedrive';
    if (/[\\/](mi unidad|my drive)[\\/]/i.test(f)) return 'drive';
    return null;
  }

  // Nombre del servicio para los mensajes (si no se sabe, los dos)
  function teamCloudName(folder) {
    const s = getTeamCloudService(folder);
    return s === 'drive' ? 'Google Drive' : s === 'onedrive' ? 'OneDrive' : 'Google Drive u OneDrive';
  }

  function safeFolderName(name) {
    return String(name || 'Tablero').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Tablero';
  }

  function readTeamManifest(folder) {
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      const data = JSON.parse(fs.readFileSync(path.join(folder, TEAM_FILE), 'utf8'));
      return data && data.type === 'brainboard_team' && data.id ? data : null;
    } catch (e) {
      return null;
    }
  }

  // Nombre de archivo de una imagen local (no data: ni web)
  function localImageName(src) {
    if (typeof src !== 'string' || !src || src.startsWith('data:') || /^https?:/i.test(src)) return null;
    return src.replace(/\\/g, '/').split('/').pop() || null;
  }

  async function teamCopyImagesOut(team, items) {
    const fs = window.require('fs');
    const path = window.require('path');
    const dir = path.join(team.folder, 'imagenes');
    await fs.promises.mkdir(dir, { recursive: true });
    if (!teamSync.copiedOut) teamSync.copiedOut = new Set();
    for (const it of items) {
      const name = localImageName(it.src);
      if (!name || teamSync.copiedOut.has(name)) continue;
      const dst = path.join(dir, name);
      try {
        if (!fs.existsSync(dst)) {
          const from = [path.join(getUserImagesDir(), name), path.join(getBundledAssetsDir(), name)].find(f => fs.existsSync(f));
          if (!from) continue;
          await fs.promises.copyFile(from, dst);
        }
        teamSync.copiedOut.add(name);
      } catch (e) { }
    }
  }

  // Trae de la carpeta del equipo las imágenes que faltan en este ordenador. Devuelve los nombres traídos.
  function teamCopyImagesIn(team, items) {
    const fs = window.require('fs');
    const path = window.require('path');
    const brought = new Set();
    const missing = new Set();
    items.forEach(it => {
      const name = localImageName(it.src);
      if (!name) return;
      if (fs.existsSync(path.join(getUserImagesDir(), name)) || fs.existsSync(path.join(getBundledAssetsDir(), name))) return;
      const from = path.join(team.folder, 'imagenes', name);
      try {
        if (fs.existsSync(from)) {
          fs.mkdirSync(getUserImagesDir(), { recursive: true });
          fs.copyFileSync(from, path.join(getUserImagesDir(), name));
          brought.add(name);
        } else {
          missing.add(name); // aún no ha llegado (Drive la está bajando): se reintenta
        }
      } catch (e) {
        missing.add(name);
      }
    });
    if (teamSync) teamSync.missingImages = missing;
    return brought;
  }

  // Escribe el archivo propio con lo que hay ahora en el tablero
  async function teamWriteOwnFile(boardId, items) {
    const team = getBoardTeam(boardId);
    if (!team?.folder || !teamSync || teamSync.boardId !== boardId) return;
    const fs = window.require('fs');
    const path = window.require('path');
    const me = getTeamMember();
    const st = loadTeamState(boardId);
    const now = Date.now();
    const ids = new Set();
    items.forEach(it => {
      if (!it || !it.id) return;
      ids.add(it.id);
      const h = teamItemHash(it);
      const prev = st.stamps[it.id];
      if (!prev || prev[0] !== h) {
        // Un cambio propio siempre va después de la versión que se tenía (aunque los relojes no coincidan)
        st.stamps[it.id] = [h, Math.max(now, (prev ? prev[1] : 0) + 1, (st.tomb[it.id] || 0) + 1)];
      }
    });
    (st.known || []).forEach(id => {
      if (ids.has(id)) return;
      st.tomb[id] = Math.max(st.tomb[id] || 0, now, (st.stamps[id]?.[1] || 0) + 1);
      delete st.stamps[id];
    });
    st.known = [...ids];
    const out = items.filter(it => it && it.id).map(it => {
      const { imgElement, _t, ...clean } = it;
      return { ...clean, _t: st.stamps[it.id][1] };
    });
    const payload = {
      type: 'brainboard_team_member', formatVersion: 1, teamId: team.id, memberId: me.id,
      name: me.name || defaultTeamMemberName(), writtenAt: now, items: out, tombstones: st.tomb
    };
    try {
      await teamCopyImagesOut(team, out);
      const dir = path.join(team.folder, 'miembros');
      await fs.promises.mkdir(dir, { recursive: true });
      const file = path.join(dir, `${me.id}.json`);
      const tmp = file + '.tmp';
      await fs.promises.writeFile(tmp, JSON.stringify(payload), 'utf8');
      try { await fs.promises.rename(tmp, file); } catch (e) { await fs.promises.writeFile(file, JSON.stringify(payload), 'utf8'); try { await fs.promises.unlink(tmp); } catch (e2) { } }
      saveTeamState(boardId, st);
      teamSync.lastWriteAt = Date.now();
      setTeamStatus('ok');
    } catch (e) {
      console.warn('No se pudo escribir en la carpeta del equipo:', e);
      setTeamStatus('offline');
    }
  }

  // Después de cada guardado local de un tablero de equipo, su archivo en la carpeta (agrupando cambios seguidos)
  function teamAfterLocalSave(boardId, items) {
    if (!teamSync || teamSync.boardId !== boardId) return;
    teamSync.pending = { boardId, items };
    clearTimeout(teamSync.writeTimer);
    teamSync.writeTimer = setTimeout(() => teamFlushPendingWrite(), 700);
  }

  async function teamFlushPendingWrite() {
    if (!teamSync || !teamSync.pending) return;
    clearTimeout(teamSync.writeTimer);
    const { boardId, items } = teamSync.pending;
    teamSync.pending = null;
    await teamWriteOwnFile(boardId, items);
  }
  window.teamFlushPendingWrite = teamFlushPendingWrite;

  function isUserChangingBoard() {
    return Boolean(engine.isDraggingItem || engine.isResizing || engine.creationDrag || engine.currentDrawing ||
      engine.isConnectingFromPort || activeEditingItem || isLoadingBoard);
  }

  // Lee los archivos de los compañeros y junta sus cambios con el tablero abierto
  async function teamPullAndMerge(force = false) {
    const sync = teamSync;
    if (!sync || sync.boardId !== currentActiveBoardId) return 0;
    const fs = window.require('fs');
    const path = window.require('path');
    const team = sync.team;
    const me = getTeamMember();
    const dir = path.join(team.folder, 'miembros');
    let files = [];
    try { files = (await fs.promises.readdir(dir)).filter(f => f.endsWith('.json') && f !== `${me.id}.json`); } catch (e) { files = []; }
    const stats = await Promise.all(files.map(async f => { try { return [f, (await fs.promises.stat(path.join(dir, f))).mtimeMs]; } catch (e) { return [f, 0]; } }));
    const changed = stats.filter(([f, m]) => sync.mtimes.get(f) !== m);
    if (!force && !changed.length && !(sync.missingImages && sync.missingImages.size)) return 0;
    if (isUserChangingBoard()) return 0; // se reintenta en la siguiente vuelta
    const remotes = [];
    for (const [f, m] of stats) {
      try {
        const data = JSON.parse(await fs.promises.readFile(path.join(dir, f), 'utf8'));
        if (!data || data.type !== 'brainboard_team_member' || data.teamId !== team.id || !Array.isArray(data.items)) continue;
        remotes.push({ data, file: f, mtime: m });
        sync.members.set(data.memberId, { name: data.name || 'Compañero', writtenAt: data.writtenAt || m });
      } catch (e) {
        // A medio bajar por Drive: se lee en la siguiente vuelta
        stats.find(x => x[0] === f)[1] = -1;
      }
    }
    if (teamSync !== sync || sync.boardId !== currentActiveBoardId || isUserChangingBoard()) return 0;

    const st = loadTeamState(sync.boardId);
    const now = Date.now();
    const tomb = { ...st.tomb };
    // Borrados propios que aún no se han escrito
    const localIds = new Set(engine.items.map(it => it.id));
    (st.known || []).forEach(id => { if (!localIds.has(id)) tomb[id] = Math.max(tomb[id] || 0, now); });
    const winners = new Map();
    engine.items.forEach(it => {
      const stamp = st.stamps[it.id];
      const h = teamItemHash(it);
      const t = stamp && stamp[0] === h ? stamp[1] : Math.max(now, (stamp ? stamp[1] : 0) + 1); // cambio propio sin escribir
      winners.set(it.id, { item: it, t, member: me.id, remote: false, hash: h });
    });
    const changedBy = new Set();
    remotes.forEach(({ data }) => {
      Object.entries(data.tombstones || {}).forEach(([id, t]) => { if (t > (tomb[id] || 0)) tomb[id] = t; });
      data.items.forEach(r => {
        if (!r || !r.id) return;
        const t = Number(r._t) || 0;
        const w = winners.get(r.id);
        if (!w || t > w.t || (t === w.t && data.memberId > w.member)) {
          winners.set(r.id, { item: r, t, member: data.memberId, remote: true, name: data.name });
        }
      });
    });

    let changes = 0;
    const result = [];
    const adopted = [];
    engine.items.forEach(local => {
      const w = winners.get(local.id);
      if ((tomb[local.id] || 0) >= w.t) { changes++; changedBy.add(w.name || ''); return; }
      if (w.remote && teamItemHash(w.item) !== (winners.get(local.id).hash || teamItemHash(local))) {
        const { _t, ...clean } = w.item;
        if (local.imgElement && local.src === clean.src) clean.imgElement = local.imgElement;
        result.push(clean);
        adopted.push([clean, w.t]);
        changes++;
        changedBy.add(w.name || '');
      } else {
        result.push(local);
        if (w.remote) adopted.push([local, w.t]);
      }
    });
    winners.forEach((w, id) => {
      if (localIds.has(id) || !w.remote || (tomb[id] || 0) >= w.t) return;
      const { _t, ...clean } = w.item;
      result.push(clean);
      adopted.push([clean, w.t]);
      changes++;
      changedBy.add(w.name || '');
    });

    stats.forEach(([f, m]) => { if (m >= 0) sync.mtimes.set(f, m); });
    adopted.forEach(([it, t]) => { st.stamps[it.id] = [teamItemHash(it), t]; });
    st.tomb = tomb;
    st.known = result.map(it => it.id);
    saveTeamState(sync.boardId, st);

    const brought = teamCopyImagesIn(team, result);
    if (brought.size) result.forEach(it => { if (brought.has(localImageName(it.src))) delete it.imgElement; });
    if (!changes && !brought.size) return 0;

    if (changes) {
      engine.items = result;
      const alive = new Set(result.map(it => it.id));
      [...engine.selectedItemIds].forEach(id => { if (!alive.has(id)) engine.selectedItemIds.delete(id); });
      engine.clearHistory(); // deshacer después de un cambio ajeno revertiría el del compañero
      autoSaveBoard();
      const names = [...changedBy].filter(Boolean);
      if (!force && Date.now() - (sync.lastToastAt || 0) > 6000) {
        sync.lastToastAt = Date.now();
        showDevToast(names.length ? `Cambios de ${names.join(', ')}` : 'Cambios del equipo');
      }
    }
    engine.render();
    updateMinimap();
    return changes;
  }

  async function teamTick(first = false) {
    const sync = teamSync;
    if (!sync || sync.ticking) return;
    sync.ticking = true;
    try {
      const fs = window.require('fs');
      const path = window.require('path');
      if (!fs.existsSync(path.join(sync.team.folder, TEAM_FILE))) {
        setTeamStatus('offline');
        return;
      }
      await teamPullAndMerge(first);
      if (first && teamSync === sync && currentActiveBoardId === sync.boardId) {
        await teamWriteOwnFile(sync.boardId, engine.getCleanItems());
      }
      if (teamSync === sync) {
        sync.lastSyncAt = Date.now();
        setTeamStatus('ok');
      }
    } catch (e) {
      console.warn('Sincronización del equipo:', e);
      setTeamStatus('offline');
    } finally {
      sync.ticking = false;
    }
  }

  function teamSyncStop() {
    if (!teamSync) return;
    clearInterval(teamSync.timer);
    if (teamSync.pending) teamFlushPendingWrite().catch(() => { });
    teamSync = null;
    updateTeamPill();
  }

  // Al abrir un tablero: si es de equipo, empieza a sincronizarlo; si no, para la sincronización
  function teamSyncActivate(boardId) {
    const team = getBoardTeam(boardId);
    if (teamSync && teamSync.boardId === boardId && team) return;
    if (teamSync) {
      const prev = teamSync;
      clearInterval(prev.timer);
      if (prev.pending) {
        const { boardId: pb, items } = prev.pending;
        prev.pending = null;
        teamWriteOwnFileDetached(prev, pb, items);
      }
      teamSync = null;
    }
    if (!team || typeof window.require !== 'function') { updateTeamPill(); return; }
    teamSync = { boardId, team, mtimes: new Map(), members: new Map(), missingImages: new Set(), status: 'syncing' };
    updateTeamPill();
    teamTick(true);
    teamSync.timer = setInterval(() => teamTick(false), TEAM_POLL_MS);
  }
  window.teamSyncActivate = teamSyncActivate;

  // Escribe lo pendiente de un tablero de equipo que se acaba de dejar
  function teamWriteOwnFileDetached(prevSync, boardId, items) {
    const keep = teamSync;
    teamSync = prevSync;
    const done = teamWriteOwnFile(boardId, items);
    teamSync = keep;
    return done;
  }

  // ── Indicador del equipo (junto a «Guardado») ──
  function setTeamStatus(status) {
    if (!teamSync) return;
    teamSync.status = status;
    updateTeamPill();
  }

  function updateTeamPill() {
    const pill = document.getElementById('team-sync-pill');
    if (!pill) return;
    if (!teamSync) { pill.style.display = 'none'; return; }
    pill.style.display = 'inline-flex';
    const st = teamSync.status;
    pill.classList.toggle('is-offline', st === 'offline');
    pill.classList.toggle('is-syncing', st === 'syncing');
    const label = pill.querySelector('.team-sync-label');
    if (label) label.textContent = st === 'offline' ? 'Equipo · sin carpeta' : st === 'syncing' ? 'Equipo · sincronizando…' : 'Equipo';
    const others = [...teamSync.members.values()].map(m => m.name).filter(Boolean);
    const cloud = teamCloudName(teamSync.team.folder);
    pill.title = st === 'offline'
      ? `No se encuentra la carpeta del equipo (${teamSync.team.folder}). ¿Está abierto ${cloud}?`
      : `Tablero de equipo${others.length ? ' con ' + others.join(', ') : ''}. Se sincroniza por la carpeta de ${cloud}. Clic para ver más.`;
  }

  async function openTeamInfoModal() {
    if (!teamSync) return;
    const sync = teamSync;
    const meta = workspaceBoards.find(b => b.id === sync.boardId) || {};
    const me = getTeamMember();
    const members = [...sync.members.values()].sort((a, b) => b.writtenAt - a.writtenAt);
    const rows = [`<div class="version-row"><div class="version-row-main"><div class="version-row-when">${escapeHtmlText(me.name || defaultTeamMemberName() || 'Tú')} <span class="version-row-ago">· tú</span></div><div class="version-row-meta">${sync.lastWriteAt ? 'Último cambio enviado ' + escapeHtmlText(formatLastOpened(sync.lastWriteAt)) : 'Sin cambios enviados todavía'}</div></div></div>`]
      .concat(members.map(m => `<div class="version-row"><div class="version-row-main"><div class="version-row-when">${escapeHtmlText(m.name)}</div><div class="version-row-meta">Último cambio ${escapeHtmlText(formatLastOpened(m.writtenAt))}</div></div></div>`));
    const cloud = teamCloudName(sync.team.folder);
    const cloudApp = cloud === 'Google Drive' ? 'Google Drive para escritorio' : cloud;
    const choice = await openChoiceModal({
      title: `Equipo · ${meta.title || ''}`,
      messageHtml: `Este tablero se sincroniza por la carpeta <strong class="team-path">${escapeHtmlText(sync.team.folder)}</strong>. Los cambios llegan en unos segundos, cuando ${cloud} los sube y los baja.
        ${sync.status === 'offline' ? `<br><br><strong>Ahora no se encuentra la carpeta.</strong> Comprueba que ${cloudApp} esté abierto.` : ''}
        <div class="version-history-list team-members-list">${rows.join('')}</div>
        ${members.length ? '' : `<br>Todavía no se ha unido nadie. Comparte la carpeta en ${cloud} y tu compañero, en Brain Board: <strong>Nuevo tablero → Unirme a un tablero de equipo</strong>.`}`,
      choices: [
        { label: 'Abrir carpeta', value: 'open' },
        { label: 'Sincronizar ahora', value: 'sync' },
        { label: 'Cerrar', value: 'close', primary: true }
      ]
    });
    if (choice === 'open') {
      try { window.require('electron').ipcRenderer.invoke('brainboard-open-path', sync.team.folder); } catch (e) { }
    } else if (choice === 'sync') {
      await teamFlushPendingWrite();
      await teamTick(true);
      showDevToast('Tablero de equipo sincronizado');
    }
  }
  document.getElementById('team-sync-pill')?.addEventListener('click', openTeamInfoModal);

  // ── Crear un tablero: personal o de equipo, o unirse a uno ──
  async function pickFolder(title, defaultPath) {
    try {
      const res = await window.require('electron').ipcRenderer.invoke('show-open-dialog', {
        title, defaultPath: defaultPath || undefined, properties: ['openDirectory', 'createDirectory']
      });
      if (!res || res.canceled || !res.filePaths?.length) return null;
      return res.filePaths[0];
    } catch (e) {
      showDevToast('No se pudo abrir el selector de carpetas');
      return null;
    }
  }

  function nextBoardName() {
    const baseName = 'Tablero Nuevo';
    let candidate = baseName;
    let counter = 1;
    while (workspaceBoards.some(b => (b.title || '').trim().toLowerCase() === candidate.toLowerCase())) {
      counter++;
      candidate = `${baseName} ${counter}`;
    }
    return candidate;
  }

  async function createPersonalBoardFromHome(name) {
    const newBoard = await createNewBoard(name);
    if (!newBoard) return null;
    newBoard.category = (currentCategoryFilter !== 'all' && currentCategoryFilter !== TRASH_VIEW) ? currentCategoryFilter : 'Random';
    saveWorkspaceBoards();
    await openBoardFromHome(newBoard.id);
    return newBoard;
  }

  async function createTeamBoard(name, memberName) {
    const fs = window.require('fs');
    const path = window.require('path');
    const cloudRoot = findGoogleDriveFolder() || findOneDriveFolder();
    const parent = await pickFolder('Elige dónde crear la carpeta del tablero (dentro de Google Drive o de OneDrive)', cloudRoot);
    if (!parent) return null;
    const folder = path.join(parent, `${safeFolderName(name)} (Brain Board)`);
    if (fs.existsSync(path.join(folder, TEAM_FILE))) {
      showDevToast('Ahí ya hay un tablero de equipo: usa «Unirme a un tablero de equipo»');
      return null;
    }
    setTeamMemberName(memberName);
    const newBoard = await createNewBoard(name);
    if (!newBoard) return null;
    try {
      fs.mkdirSync(path.join(folder, 'miembros'), { recursive: true });
      fs.mkdirSync(path.join(folder, 'imagenes'), { recursive: true });
      fs.writeFileSync(path.join(folder, TEAM_FILE), JSON.stringify({
        type: 'brainboard_team', formatVersion: 1, id: newBoard.id, name, createdAt: new Date().toISOString(), createdBy: getTeamMember().name
      }, null, 2), 'utf8');
    } catch (e) {
      showDevToast(`No se pudo crear la carpeta del equipo: ${e.message}`);
      return newBoard;
    }
    newBoard.team = { id: newBoard.id, folder };
    newBoard.icon = '👥';
    newBoard.category = (currentCategoryFilter !== 'all' && currentCategoryFilter !== TRASH_VIEW) ? currentCategoryFilter : 'Random';
    saveWorkspaceBoards();
    await openBoardFromHome(newBoard.id);
    teamSyncActivate(newBoard.id);
    renderTabs();
    renderDrawerBoards();
    // Pasos para compartirla según dónde esté: Google Drive, OneDrive u otra carpeta
    const service = getTeamCloudService(folder);
    const folderName = `<strong>«${escapeHtmlText(path.basename(folder))}»</strong>`;
    const joinStep = '3. En su Brain Board: <strong>Nuevo tablero → Unirme a un tablero de equipo</strong> y elige esa carpeta.';
    const steps = service === 'onedrive'
      ? `1. En OneDrive, haz clic derecho en la carpeta ${folderName} → <strong>Compartir</strong> con tu compañero (permiso <strong>Puede editar</strong>).<br>
        2. Él, en onedrive.live.com → <strong>Compartido</strong>, abre la carpeta y pulsa <strong>Agregar acceso directo a Mis archivos</strong>.<br>
        ${joinStep}`
      : service === 'drive'
        ? `1. En Google Drive, comparte la carpeta ${folderName} con tu compañero (permiso de <strong>Editor</strong>).<br>
        2. Él, en drive.google.com → <strong>Compartido conmigo</strong>, hace clic derecho en la carpeta → <strong>Organizar → Añadir acceso directo</strong> a «Mi unidad».<br>
        ${joinStep}`
        : `1. Comparte la carpeta ${folderName} con tu compañero, con permiso para editar.<br>
        2. Él la añade a sus archivos para que se sincronice en su ordenador.<br>
        ${joinStep}`;
    const choice = await openChoiceModal({
      title: 'Tablero de equipo creado',
      messageHtml: `Se guarda también en <strong class="team-path">${escapeHtmlText(folder)}</strong>.${service ? '' : '<br><br><strong>Ojo:</strong> esa carpeta no parece estar dentro de Google Drive ni de OneDrive. Para compartirla tiene que estar en una carpeta que se sincronice (por ejemplo, «Mi unidad» de Google Drive o tu OneDrive).'}<br><br>
        Para editarlo con alguien:<br>
        ${steps}`,
      choices: [{ label: 'Abrir carpeta', value: 'open' }, { label: 'Entendido', value: 'ok', primary: true }]
    });
    if (choice === 'open') {
      try { window.require('electron').ipcRenderer.invoke('brainboard-open-path', folder); } catch (e) { }
    }
    return newBoard;
  }

  async function joinTeamBoard(memberName, folderArg = null) {
    const cloudRoot = findGoogleDriveFolder() || findOneDriveFolder();
    const folder = folderArg || await pickFolder('Elige la carpeta del tablero de equipo que te han compartido', cloudRoot);
    if (!folder) return null;
    const manifest = readTeamManifest(folder);
    if (!manifest) {
      showActionToast('Esa carpeta no es un tablero de equipo de Brain Board (no tiene equipo.json). Elige la carpeta que te compartieron.', []);
      return null;
    }
    setTeamMemberName(memberName);
    if (activeEditingItem) closeInlineEditor();
    if (currentActiveBoardId) await autoSaveBoardImmediately(currentActiveBoardId);
    let meta = workspaceBoards.find(b => b.team && b.team.id === manifest.id);
    if (meta) {
      meta.team.folder = folder;
    } else {
      const localId = workspaceBoards.some(b => b.id === manifest.id) || boardsTrash.some(t => t.id === manifest.id) ? 'board_' + Date.now() : manifest.id;
      const now = Date.now();
      meta = {
        id: localId, title: manifest.name || 'Tablero de equipo', icon: '👥',
        category: (currentCategoryFilter !== 'all' && currentCategoryFilter !== TRASH_VIEW) ? currentCategoryFilter : 'Random',
        lastOpenedAt: now, lastOpened: formatLastOpened(now), active: false, team: { id: manifest.id, folder }
      };
      workspaceBoards.push(meta);
      await idbSaveBoard(localId, { id: localId, name: meta.title, category: meta.category, icon: '👥', updatedAt: new Date().toISOString(), seedVersion: 3, userModified: true, items: [] });
    }
    saveWorkspaceBoards();
    await openBoardFromHome(meta.id);
    teamSyncActivate(meta.id);
    renderDrawerBoards();
    if (typeof renderHomeScreen === 'function') renderHomeScreen();
    showDevToast(`Te has unido a «${meta.title}»`);
    return meta;
  }
  window.joinTeamBoard = joinTeamBoard;

  function openNewBoardModal() {
    document.getElementById('new-board-modal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'new-board-modal';
    backdrop.className = 'modal-backdrop choice-modal';
    backdrop.style.display = 'flex';
    // Carpetas sincronizadas que hay en este ordenador, para explicar dónde se crea la del equipo
    const clouds = [['Google Drive', findGoogleDriveFolder()], ['OneDrive', findOneDriveFolder()]].filter(c => c[1]);
    const cloudHint = clouds.length
      ? `Elegirás una carpeta dentro de ${clouds.map(([n, p]) => `${n} (<strong>${escapeHtmlText(p)}</strong>)`).join(' o de ')} y la compartirás con tu compañero.`
      : 'No encuentro <strong>Google Drive para escritorio</strong> ni <strong>OneDrive</strong> en este ordenador. Instala uno de los dos para compartir la carpeta; mientras, puedes elegir cualquier carpeta.';
    backdrop.innerHTML = `
      <div class="modal-dialog new-board-dialog">
        <div class="modal-header">
          <div class="modal-title-row"><h3>Nuevo tablero</h3></div>
          <button class="btn-mini-close" data-nb="close" title="Cerrar">✕</button>
        </div>
        <div class="modal-body">
          <label class="new-board-label" for="new-board-name">Nombre</label>
          <input id="new-board-name" class="home-modal-input" type="text" maxlength="80" value="${escapeHtmlText(nextBoardName())}" />
          <div class="new-board-options">
            <label class="new-board-option is-selected">
              <input type="radio" name="new-board-kind" value="personal" checked />
              <span class="new-board-option-icon">📋</span>
              <span class="new-board-option-text"><strong>Tablero personal</strong><small>Se guarda solo en tu ordenador, como hasta ahora.</small></span>
            </label>
            <label class="new-board-option">
              <input type="radio" name="new-board-kind" value="team" />
              <span class="new-board-option-icon">👥</span>
              <span class="new-board-option-text"><strong>Trabajar en equipo</strong><small>También se guarda en una carpeta de Google Drive o de OneDrive para editarlo con otras personas, cada una desde su casa.</small></span>
            </label>
          </div>
          <div class="new-board-team-extra" style="display: none;">
            <label class="new-board-label" for="new-board-member">Tu nombre en el equipo</label>
            <input id="new-board-member" class="home-modal-input" type="text" maxlength="40" value="${escapeHtmlText(defaultTeamMemberName())}" />
            <p class="new-board-hint">${cloudHint}</p>
          </div>
          <button class="new-board-join" data-nb="join" type="button">¿Te han compartido un tablero? <strong>Unirme a un tablero de equipo</strong></button>
        </div>
        <div class="modal-footer">
          <button class="btn" data-nb="close">Cancelar</button>
          <button class="btn btn-primary" data-nb="create">Crear tablero</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const nameInput = backdrop.querySelector('#new-board-name');
    const memberInput = backdrop.querySelector('#new-board-member');
    const extra = backdrop.querySelector('.new-board-team-extra');
    const kind = () => backdrop.querySelector('input[name="new-board-kind"]:checked')?.value || 'personal';
    const close = () => { window.removeEventListener('keydown', onKey, true); backdrop.remove(); };
    const submit = async () => {
      const name = nameInput.value.trim() || nextBoardName();
      if (kind() === 'team') {
        const member = memberInput.value.trim();
        if (!member) { memberInput.focus(); showDevToast('Pon tu nombre para que tu compañero sepa quién cambia qué'); return; }
        close();
        await createTeamBoard(name, member);
      } else {
        close();
        await createPersonalBoardFromHome(name);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'Enter' && (e.target === nameInput || e.target === memberInput)) { e.preventDefault(); e.stopPropagation(); submit(); }
    };
    window.addEventListener('keydown', onKey, true);
    backdrop.querySelectorAll('input[name="new-board-kind"]').forEach(r => r.addEventListener('change', () => {
      backdrop.querySelectorAll('.new-board-option').forEach(o => o.classList.toggle('is-selected', o.querySelector('input').checked));
      extra.style.display = kind() === 'team' ? 'block' : 'none';
      backdrop.querySelector('[data-nb="create"]').textContent = kind() === 'team' ? 'Crear y elegir carpeta' : 'Crear tablero';
    }));
    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop) return close();
      const btn = e.target.closest('[data-nb]');
      if (!btn) return;
      const action = btn.getAttribute('data-nb');
      if (action === 'close') return close();
      if (action === 'create') return submit();
      if (action === 'join') {
        if (kind() !== 'team') {
          // Para unirse hace falta el nombre: se pide en la misma ventana
          backdrop.querySelector('input[value="team"]').checked = true;
          backdrop.querySelector('input[value="team"]').dispatchEvent(new Event('change'));
        }
        const member = memberInput.value.trim();
        if (!member) { memberInput.focus(); showDevToast('Pon tu nombre para unirte al equipo'); return; }
        close();
        await joinTeamBoard(member);
      }
    });
    setTimeout(() => { nameInput.focus(); nameInput.select(); }, 30);
  }
  window.openNewBoardModal = openNewBoardModal;


  // =========================================================
  // EXPORTAR PARA CLAUDE (JSON por secciones)
  // =========================================================
  // Un JSON legible por cualquier IA con las secciones que elijas de un tablero: enlaces (título, URL,
  // descripción, estrellas, frase unida), apuntes y fechas con su frescura. Si «Mantener al día» está activo,
  // se reescribe cada vez que se guarda el tablero. Va a Documentos\BrainBoard\Para Claude\<tablero>.json.
  const FRESHNESS_NAMES = { recent: 'reciente', current: 'actual', aging: 'intermedio', obsolete: 'antiguo' };
  var claudeExportTimer = null; // var: un guardado al arrancar puede llegar antes que esta línea

  async function getClaudeExportDir() {
    const path = window.require('path');
    let documentsDir = null;
    try { documentsDir = await window.require('electron').ipcRenderer.invoke('get-documents-path'); } catch (e) { }
    if (!documentsDir) documentsDir = path.join(window.require('os').homedir(), 'Documents');
    return path.join(documentsDir, 'BrainBoard', 'Para Claude');
  }

  // Lo que pertenece a una sección: el contenido de un marco, o lo que hay debajo de una cabecera dentro de su
  // ancho hasta la siguiente cabecera de esa columna
  function getSectionMembers(section, allSections) {
    const items = engine.items.filter(it => it && it.id !== section.id && typeof it.x === 'number' && it.type !== 'connector' && it.type !== 'frame');
    if (section.type === 'frame') return items.filter(it => it.parentId === section.id || engine.isItemInsideFrame(it, section));
    const x0 = section.x, x1 = section.x + (section.width || 0), top = section.y + (section.height || 0);
    const below = allSections.filter(o => o.id !== section.id && o.y > section.y + 10 && o.x < x1 && o.x + (o.width || 0) > x0).map(o => o.y);
    const bottom = below.length ? Math.min(...below) : Infinity;
    return items.filter(it => {
      const cx = it.x + (it.width || 0) / 2, cy = it.y + (it.height || 0) / 2;
      return cx >= x0 && cx <= x1 && cy > top && cy < bottom;
    });
  }

  function exportItemDates(it) {
    const out = {};
    const created = engine.getItemCreatedAtMs(it);
    const reviewed = engine.getItemReviewedAtMs ? engine.getItemReviewedAtMs(it) : 0;
    if (created) out.añadido = new Date(created).toISOString().slice(0, 10);
    if (reviewed) out.revisado = new Date(reviewed).toISOString().slice(0, 10);
    const tier = engine.getItemFreshnessInfo(it)?.tier;
    if (tier && FRESHNESS_NAMES[tier]) out.frescura = FRESHNESS_NAMES[tier];
    return out;
  }

  function cleanExportText(text) {
    return String(text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
  }

  // Título de un apunte: una sola línea corta en letra grande o en negrita (como «PROMPTER - TEXT TO TEXT»)
  function isExportTitleLike(it) {
    if (!it || (it.type !== 'text' && it.type !== 'sticky_note') || it.url) return false;
    const text = String(it.text || '').trim();
    if (!text || text.includes(String.fromCharCode(10)) || text.length > 100) return false;
    return (it.fontSize || 15) >= 28 || (it.isBold === true && (it.fontSize || 15) >= 18);
  }

  // Elementos de una sección de arriba abajo (y de izquierda a derecha en la misma altura), en formato para IA.
  // Un título con su descripción justo debajo va junto: { titulo, texto }
  const normalizeLabel = (t) => String(t || '').replace(/[\s·]+/g, ' ').trim().toLowerCase();

  function exportSectionItems(members, sectionLabel = '') {
    const frames = engine.items.filter(f => f.type === 'frame');
    const labelKey = normalizeLabel(sectionLabel);
    const ordered = members
      // Fuera las cabeceras: la que da nombre a la sección (y sus copias) y las sueltas
      .filter(it => !isSectionHeaderItem(it, frames) && !(labelKey && it.type === 'text' && normalizeLabel(it.text) === labelKey))
      .sort((a, b) => (Math.round(a.y / 24) - Math.round(b.y / 24)) || (a.x - b.x));
    const memberIds = new Set(ordered.map(m => m.id));
    const captionOf = new Map(); // texto unido a una tarjeta → va como «frase» de esa tarjeta
    ordered.forEach(it => {
      if (!engine.isLinkCard(it) || !it.linkGroup) return;
      const cap = engine.items.find(t => t.linkGroup === it.linkGroup && t.type === 'text' && !t.url && String(t.text || '').trim());
      if (cap) captionOf.set(it.id, cap);
    });
    const usedCaptions = new Set([...captionOf.values()].map(c => c.id));
    const pairedBodies = new Set();
    const out = [];
    let images = 0;
    ordered.forEach(it => {
      if (usedCaptions.has(it.id)) return;
      const url = engine.extractUrlFromItem(it);
      if (engine.isLinkCard(it) || (url && it.type !== 'image')) {
        const entry = { tipo: 'enlace', titulo: cleanExportText(it.title || it.text || it.domain || url), url: url || '' };
        if (it.description) entry.descripcion = cleanExportText(it.description);
        if (Number(it.rating) > 0) entry.estrellas = Number(it.rating);
        const cap = captionOf.get(it.id);
        if (cap) entry.frase = cleanExportText(cap.text);
        if (it.linkStatus === 'broken' && (!it.linkCheckedUrl || it.linkCheckedUrl === it.url)) entry.enlaceRoto = true;
        out.push(Object.assign(entry, exportItemDates(it)));
      } else if (it.type === 'image') {
        images++;
      } else if (it.type === 'spoiler') {
        out.push(Object.assign({ tipo: 'apunte', titulo: cleanExportText(it.title), texto: cleanExportText(it.text) }, exportItemDates(it)));
      } else if (it.type === 'folder') {
        out.push(Object.assign({ tipo: 'carpeta', ruta: String(it.path || '') }, exportItemDates(it)));
      } else if ((it.type === 'text' || it.type === 'sticky_note' || it.type === 'shape') && cleanExportText(it.text)) {
        // ¿Es el cuerpo de un título que va justo encima? Entonces ya va con él
        if (pairedBodies.has(it.id)) return;
        if (isExportTitleLike(it)) {
          const body = ordered.find(o => o !== it && !usedCaptions.has(o.id) && (o.type === 'text' || o.type === 'sticky_note') && !o.url &&
            !isExportTitleLike(o) && cleanExportText(o.text) && o.y >= it.y + (it.height || 0) - 12 && o.y <= it.y + (it.height || 0) + 70 &&
            o.x < it.x + Math.max(it.width || 0, 200) && o.x + (o.width || 0) > it.x);
          if (body) {
            pairedBodies.add(body.id);
            out.push(Object.assign({ tipo: 'apunte', titulo: cleanExportText(it.text), texto: cleanExportText(body.text) }, exportItemDates(body)));
            return;
          }
          out.push(Object.assign({ tipo: 'apunte', titulo: cleanExportText(it.text) }, exportItemDates(it)));
          return;
        }
        out.push(Object.assign({ tipo: 'apunte', texto: cleanExportText(it.text) }, exportItemDates(it)));
      }
    });
    return { items: out, images, count: memberIds.size };
  }

  // Secciones del tablero abierto que se pueden exportar (las del índice), sin repetidas
  function getExportableSections() {
    const seen = new Set();
    return getBoardSectionsTree().map(({ item, depth }) => ({ item, depth, label: getSectionLabel(item) || 'Sin título' }))
      .filter(s => {
        const key = `${s.label}|${Math.round(s.item.x)}|${Math.round(s.item.y)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function buildClaudeExport(boardId, config) {
    const meta = workspaceBoards.find(b => b.id === boardId) || {};
    const all = getExportableSections();
    const allItems = all.map(s => s.item);
    const chosen = config.all ? [] : all.filter(s => (config.sections || []).includes(s.item.id));
    const sections = chosen.map(s => {
      const members = getSectionMembers(s.item, allItems);
      const { items, images } = exportSectionItems(members, s.label);
      // El nombre con sus líneas separadas, como se ve en el tablero («WORKFLOWS · VIDEO»)
      const header = members.find(m => m.type === 'text' && normalizeLabel(m.text) === normalizeLabel(s.label));
      const pretty = header ? String(header.text).split(String.fromCharCode(10)).map(l => l.trim()).filter(Boolean).join(' · ') : s.label;
      const sec = { seccion: pretty, elementos: items };
      if (images) sec.imagenes = images;
      const sharedWith = s.item.type === 'frame' && s.item.sharedId ? getSharedOtherBoards(s.item.sharedId, boardId).map(b => b.title) : [];
      if (sharedWith.length) sec.compartidoCon = sharedWith;
      return sec;
    });
    if (config.all) {
      const { items, images } = exportSectionItems(engine.items.filter(it => typeof it.x === 'number' && it.type !== 'connector' && it.type !== 'frame'));
      sections.push(Object.assign({ seccion: 'Todo el tablero', elementos: items }, images ? { imagenes: images } : {}));
    }
    // Los límites de frescura que tenga configurados el usuario (engranaje del Mapa de Frescura)
    const th = engine.freshnessThresholds || { recent: 7, current: 30, aging: 180 };
    const days = (n) => `${Math.round(n * 10) / 10} día${n === 1 ? '' : 's'}`;
    return {
      type: 'brainboard_export',
      formatVersion: 1,
      tablero: meta.title || boardId,
      exportado: new Date().toISOString(),
      explicacion: `Exportado de Brain Board (pizarra de apuntes). Cada sección agrupa enlaces y apuntes del usuario. «estrellas» es su puntuación de 1 a 5; «frescura» indica si está al día: reciente (${days(th.recent)} o menos), actual (${days(th.current)} o menos), intermedio (${days(th.aging)} o menos) o antiguo (más de ${days(th.aging)} sin revisar). «enlaceRoto» marca enlaces que ya no funcionan.`,
      secciones: sections
    };
  }

  async function writeClaudeExport(boardId) {
    const meta = workspaceBoards.find(b => b.id === boardId);
    const config = meta?.claudeExport;
    if (!config || boardId !== currentActiveBoardId) return null;
    const fs = window.require('fs');
    const path = window.require('path');
    const dir = await getClaudeExportDir();
    await fs.promises.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${safeFolderName(meta.title || boardId)}.json`);
    const data = buildClaudeExport(boardId, config);
    await fs.promises.writeFile(file, JSON.stringify(data, null, 2), 'utf8');
    config.file = file;
    config.lastExportAt = Date.now();
    return { file, data };
  }

  // Tras cada guardado del tablero abierto, si tiene «Mantener al día»
  function claudeExportAfterSave(boardId) {
    const config = workspaceBoards.find(b => b.id === boardId)?.claudeExport;
    if (!config || !config.auto || boardId !== currentActiveBoardId) return;
    clearTimeout(claudeExportTimer);
    claudeExportTimer = setTimeout(() => {
      writeClaudeExport(boardId).catch(e => console.warn('Exportar para Claude:', e));
    }, 2500);
  }

  async function openClaudeExportModal() {
    const boardId = currentActiveBoardId;
    if (!boardId) return;
    const meta = workspaceBoards.find(b => b.id === boardId) || {};
    const config = meta.claudeExport || { sections: [], all: false, auto: true };
    const sections = getExportableSections();
    const allItems = sections.map(s => s.item);
    const dir = await getClaudeExportDir();
    document.getElementById('claude-export-modal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'claude-export-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.style.display = 'flex';
    const rows = sections.map((s, i) => {
      const n = getSectionMembers(s.item, allItems).length;
      const checked = (config.sections || []).includes(s.item.id) ? 'checked' : '';
      return `<label class="claude-export-row" style="padding-left: ${12 + s.depth * 18}px;">
        <input type="checkbox" data-idx="${i}" ${checked} />
        <span class="claude-export-row-label">${escapeHtmlText(s.label)}</span>
        <span class="claude-export-row-count">${n}</span>
      </label>`;
    }).join('');
    backdrop.innerHTML = `
      <div class="modal-dialog version-history-dialog">
        <div class="modal-header">
          <div class="modal-title-row"><h3>Exportar para Claude</h3></div>
          <button class="btn-mini-close" data-ce="close" title="Cerrar">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc version-history-intro">Crea un archivo JSON con las secciones que elijas de <strong>«${escapeHtmlText(meta.title || boardId)}»</strong>: enlaces con su descripción y estrellas, apuntes y fechas. Súbelo a un Project de Claude o deja que Claude lo lea desde tu ordenador.</p>
          <div class="claude-export-toolbar">
            <input type="text" class="home-modal-input claude-export-filter" placeholder="Filtrar secciones (p. ej. workflows)…" />
            <label class="claude-export-all"><input type="checkbox" data-ce-all ${config.all ? 'checked' : ''} /> Todo el tablero</label>
          </div>
          <div class="version-history-list claude-export-list">${rows || '<div class="version-history-empty">Este tablero no tiene secciones. Marca «Todo el tablero».</div>'}</div>
          <label class="claude-export-auto"><input type="checkbox" data-ce-auto ${config.auto !== false ? 'checked' : ''} /> Mantenerlo al día (se actualiza cada vez que guardas el tablero)</label>
          <p class="new-board-hint">Se guarda en <strong class="team-path">${escapeHtmlText(window.require('path').join(dir, safeFolderName(meta.title || boardId) + '.json'))}</strong></p>
        </div>
        <div class="modal-footer">
          ${meta.claudeExport ? '<button class="btn" data-ce="off">Dejar de exportar</button>' : ''}
          <button class="btn" data-ce="close">Cancelar</button>
          <button class="btn btn-primary" data-ce="export">Exportar</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const close = () => { window.removeEventListener('keydown', onKey, true); backdrop.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
    const filter = backdrop.querySelector('.claude-export-filter');
    filter.addEventListener('input', () => {
      const q = normalizeSearchText(filter.value);
      backdrop.querySelectorAll('.claude-export-row').forEach(r => {
        r.style.display = !q || normalizeSearchText(r.textContent).includes(q) ? '' : 'none';
      });
    });
    backdrop.addEventListener('click', async (e) => {
      if (e.target === backdrop) return close();
      const btn = e.target.closest('[data-ce]');
      if (!btn) return;
      const action = btn.getAttribute('data-ce');
      if (action === 'close') return close();
      if (action === 'off') {
        delete meta.claudeExport;
        saveWorkspaceBoards();
        close();
        showDevToast('Ya no se exporta este tablero (el archivo que había se queda)');
        return;
      }
      const chosen = [...backdrop.querySelectorAll('.claude-export-row input:checked')].map(c => sections[Number(c.getAttribute('data-idx'))].item.id);
      const all = backdrop.querySelector('[data-ce-all]').checked;
      if (!all && !chosen.length) { showDevToast('Elige al menos una sección o «Todo el tablero»'); return; }
      meta.claudeExport = { sections: chosen, all, auto: backdrop.querySelector('[data-ce-auto]').checked };
      saveWorkspaceBoards();
      try {
        const res = await writeClaudeExport(boardId);
        saveWorkspaceBoards();
        close();
        const total = res.data.secciones.reduce((n, sec) => n + sec.elementos.length, 0);
        const choice = await openChoiceModal({
          title: 'Exportado para Claude',
          messageHtml: `<strong>${res.data.secciones.length}</strong> ${res.data.secciones.length === 1 ? 'sección' : 'secciones'} con <strong>${total}</strong> enlaces y apuntes en <strong class="team-path">${escapeHtmlText(res.file)}</strong>.${meta.claudeExport.auto ? '<br><br>Se mantendrá al día cada vez que guardes el tablero.' : ''}<br><br>
            <strong>En un Project de claude.ai:</strong> súbelo a sus archivos y en las instrucciones pon, por ejemplo, «Consulta ${escapeHtmlText(window.require('path').basename(res.file))} para conocer mis workflows y recursos». Si el tablero cambia, vuelve a subirlo.<br>
            <strong>En Claude Code o en Claude para escritorio:</strong> dale acceso a la carpeta y lo leerá siempre al día.`,
          choices: [{ label: 'Abrir carpeta', value: 'open' }, { label: 'Entendido', value: 'ok', primary: true }]
        });
        if (choice === 'open') {
          try { window.require('electron').ipcRenderer.invoke('brainboard-open-path', window.require('path').dirname(res.file)); } catch (err) { }
        }
      } catch (err) {
        showDevToast(`No se pudo exportar: ${err.message || err}`);
      }
    });
  }
  window.openClaudeExportModal = openClaudeExportModal;
  window.buildClaudeExport = buildClaudeExport;
  document.getElementById('menu-opt-claude-export')?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    openClaudeExportModal();
  });

  // ── Filtro por estrellas ──
  const btnStarFilter = document.getElementById('btn-star-filter');
  const starFilterMenu = document.getElementById('star-filter-menu');

  function describeRatingFilter(f) {
    if (!f) return 'Todas';
    if (f === 'unrated') return 'Sin puntuar';
    return f.min === 5 ? 'Solo ★★★★★' : `${'★'.repeat(f.min)} o más`;
  }

  function applyRatingFilter(f) {
    engine.setRatingFilter(f);
    btnStarFilter?.classList.toggle('active', !!f);
    if (btnStarFilter) btnStarFilter.title = f ? `Filtro de estrellas: ${describeRatingFilter(f)} (clic para cambiarlo)` : 'Filtrar tarjetas por estrellas';
  }

  function renderStarFilterMenu() {
    if (!starFilterMenu) return;
    const cards = engine.items.filter(it => engine.isLinkCard(it));
    const countMin = (n) => cards.filter(c => (Number(c.rating) || 0) >= n).length;
    const unrated = cards.filter(c => !(Number(c.rating) > 0)).length;
    const cur = engine.ratingFilter;
    const isCur = (f) => (!f && !cur) || (f === 'unrated' && cur === 'unrated') || (f && f.min && cur && cur.min === f.min);
    const options = [
      { f: null, label: 'Todas las tarjetas', count: cards.length },
      ...[5, 4, 3, 2, 1].map(n => ({ f: { min: n }, label: n === 5 ? '★★★★★ solo 5' : `${'★'.repeat(n)} o más`, count: countMin(n) })),
      { f: 'unrated', label: 'Sin puntuar', count: unrated }
    ];
    starFilterMenu.innerHTML = `<div class="star-filter-title">Ver tarjetas con…</div>` + options.map((o, i) => `
      <div class="dropdown-item star-filter-option${isCur(o.f) ? ' is-current' : ''}" data-idx="${i}">
        <span class="star-filter-label">${escapeHtmlText(o.label)}</span>
        <span class="star-filter-count">${o.count}</span>
      </div>`).join('');
    starFilterMenu.querySelectorAll('.star-filter-option').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const o = options[Number(el.getAttribute('data-idx'))];
        applyRatingFilter(o.f);
        starFilterMenu.classList.remove('visible');
        if (o.f) showDevToast(`${o.count} tarjeta${o.count === 1 ? '' : 's'}: ${describeRatingFilter(o.f)}`);
      });
    });
  }

  btnStarFilter?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !starFilterMenu.classList.contains('visible');
    if (open) {
      renderStarFilterMenu();
      const parentRect = starFilterMenu.parentElement.getBoundingClientRect();
      const btnRect = btnStarFilter.getBoundingClientRect();
      starFilterMenu.style.right = `${Math.max(0, parentRect.right - btnRect.right)}px`;
    }
    starFilterMenu.classList.toggle('visible', open);
  });
  document.addEventListener('click', (e) => {
    if (starFilterMenu?.classList.contains('visible') && !starFilterMenu.contains(e.target)) starFilterMenu.classList.remove('visible');
  });
  window.applyRatingFilter = applyRatingFilter;

  // ── Enlaces repetidos en todos los tableros ──
  document.getElementById('menu-opt-duplicates')?.addEventListener('click', () => {
    boardOptionsMenu?.classList.remove('visible');
    openDuplicateLinksModal();
  });

  async function collectDuplicateLinks() {
    const boards = await loadAllBoardsForBrainIndex();
    const groups = new Map();
    boards.forEach(b => b.items.forEach(it => {
      if (!it || !engine.isLinkCard(it) || typeof it.url !== 'string' || !it.url) return;
      const key = normalizeUrlForCompare(it.url);
      if (!key) return;
      if (!groups.has(key)) groups.set(key, { key, url: it.url, occ: [] });
      // La misma tarjeta en un marco compartido está en varios tableros: no es un repetido
      if (groups.get(key).occ.some(o => o.itemId === it.id)) return;
      groups.get(key).occ.push({ boardId: b.id, boardTitle: b.title, itemId: it.id, title: it.title || '', createdMs: engine.getItemCreatedAtMs(it) || 0 });
    }));
    return [...groups.values()]
      .filter(g => g.occ.length > 1)
      .map(g => ({ ...g, occ: g.occ.sort((a, b) => a.createdMs - b.createdMs) }))
      .sort((a, b) => b.occ.length - a.occ.length || a.key.localeCompare(b.key));
  }

  async function openDuplicateLinksModal() {
    document.getElementById('duplicate-links-modal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'duplicate-links-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.style.display = 'flex';
    backdrop.innerHTML = `
      <div class="modal-dialog version-history-dialog">
        <div class="modal-header">
          <div class="modal-title-row"><h3>Enlaces repetidos</h3></div>
          <button class="btn-mini-close" data-dl="close" title="Cerrar">✕</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc version-history-intro">Tarjetas que apuntan a la misma página en todos tus tableros (sin contar www, parámetros de seguimiento ni la barra final).</p>
          <div class="version-history-list"><div class="version-history-empty">Buscando en todos los tableros…</div></div>
        </div>
        <div class="modal-footer"><button class="btn btn-primary" data-dl="close">Cerrar</button></div>
      </div>`;
    document.body.appendChild(backdrop);
    const close = () => { window.removeEventListener('keydown', onKey, true); backdrop.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
    const listEl = backdrop.querySelector('.version-history-list');
    const introEl = backdrop.querySelector('.version-history-intro');
    let groups = [];
    try {
      groups = await collectDuplicateLinks();
    } catch (e) {
      listEl.innerHTML = '<div class="version-history-empty">No se han podido leer los tableros.</div>';
      return;
    }
    if (!groups.length) {
      listEl.innerHTML = '<div class="version-history-empty">No tienes ningún enlace repetido.</div>';
    } else {
      const totalCards = groups.reduce((n, g) => n + g.occ.length, 0);
      introEl.insertAdjacentHTML('beforeend', ` <strong>${groups.length}</strong> enlace${groups.length === 1 ? '' : 's'} repetido${groups.length === 1 ? '' : 's'} en ${totalCards} tarjetas.`);
      listEl.innerHTML = groups.map((g, gi) => `
        <div class="dup-group">
          <div class="dup-group-url" title="${escapeHtmlText(g.url)}">${escapeHtmlText(g.key)} <span class="dup-group-count">×${g.occ.length}</span></div>
          ${g.occ.map((o, oi) => `
            <div class="version-row dup-row">
              <div class="version-row-main">
                <div class="version-row-when">«${escapeHtmlText(o.boardTitle)}»</div>
                <div class="version-row-meta">${escapeHtmlText(o.title || 'Sin título')}${o.createdMs ? ' · ' + escapeHtmlText(engine.formatDateParts(o.createdMs).formattedDate) : ''}</div>
              </div>
              <div class="version-row-actions"><button class="btn btn-small" data-dl="go" data-g="${gi}" data-o="${oi}">Ver</button></div>
            </div>`).join('')}
        </div>`).join('');
    }
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) return close();
      const btn = e.target.closest('[data-dl]');
      if (!btn) return;
      if (btn.getAttribute('data-dl') === 'close') return close();
      const o = groups[Number(btn.getAttribute('data-g'))]?.occ[Number(btn.getAttribute('data-o'))];
      if (!o) return;
      close();
      jumpToBoardAndItemFromAi(o.boardId, o.itemId);
    });
  }
  window.openDuplicateLinksModal = openDuplicateLinksModal;

  // ── Comprobar enlaces rotos (barra del Mapa de Frescura) ──
  // Pide cada página a su propia web (nada más sale del equipo). Roto: la web responde 404/410 o el dominio ya
  // no existe. Si la web bloquea la comprobación (401/403/429…) o tarda demasiado, no se marca como rota.
  const btnCheckLinks = document.getElementById('btn-check-links');

  async function checkLinkStatus(rawUrl) {
    let url = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const ytId = typeof extractYouTubeVideoId === 'function' ? extractYouTubeVideoId(url) : null;
    // YouTube responde 200 aunque el vídeo ya no exista: su oEmbed sí da 404
    const probe = ytId ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + ytId)}` : url;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(probe, { method: 'GET', redirect: 'follow', signal: ctrl.signal, cache: 'no-store', credentials: 'omit' });
      const status = res.status;
      try { ctrl.abort(); } catch (e) { } // solo hacía falta la respuesta, no la página entera
      if (status === 404 || status === 410) return 'broken';
      if (status >= 200 && status < 400) return 'ok';
      return 'unknown';
    } catch (e) {
      return e && e.name === 'AbortError' ? 'unknown' : 'broken';
    } finally {
      clearTimeout(timer);
    }
  }

  let isCheckingLinks = false;
  async function checkBoardLinks() {
    if (isCheckingLinks) return;
    if (navigator.onLine === false) {
      showDevToast('Sin conexión a internet: no se pueden comprobar los enlaces');
      return;
    }
    const boardId = currentActiveBoardId;
    const cards = engine.items.filter(it => engine.isLinkCard(it) && typeof it.url === 'string' && it.url.trim());
    if (!cards.length) {
      showDevToast('Este tablero no tiene tarjetas de enlace');
      return;
    }
    isCheckingLinks = true;
    const label = btnCheckLinks?.querySelector('span');
    btnCheckLinks?.classList.add('is-busy');
    let done = 0;
    const results = { ok: 0, broken: 0, unknown: 0 };
    const queue = cards.slice();
    const worker = async () => {
      while (queue.length) {
        const card = queue.shift();
        const status = await checkLinkStatus(card.url);
        results[status]++;
        if (currentActiveBoardId === boardId && engine.items.includes(card)) {
          if (status === 'unknown') {
            delete card.linkStatus;
          } else {
            card.linkStatus = status;
            card.linkCheckedUrl = card.url;
          }
          card.linkCheckedAt = new Date().toISOString();
        }
        done++;
        if (label) label.textContent = `Comprobando ${done}/${cards.length}…`;
        engine.render();
      }
    };
    try {
      await Promise.all([worker(), worker(), worker(), worker()]);
    } finally {
      isCheckingLinks = false;
      btnCheckLinks?.classList.remove('is-busy');
      if (label) label.textContent = 'Comprobar enlaces';
    }
    if (currentActiveBoardId !== boardId) return;
    autoSaveBoard();
    const unknownText = results.unknown ? ` ${results.unknown} no se han podido comprobar (la web no deja o no responde).` : '';
    if (results.broken) {
      const firstBroken = engine.items.find(it => it.linkStatus === 'broken');
      showActionToast(`${results.broken} enlace${results.broken === 1 ? '' : 's'} roto${results.broken === 1 ? '' : 's'} de ${cards.length}.${unknownText}`, firstBroken ? [
        { label: 'Ver', onClick: () => { engine.focusOnItem(firstBroken); engine.selectedItemIds.clear(); engine.selectedItemIds.add(firstBroken.id); engine.render(); } }
      ] : []);
    } else {
      showActionToast(`Los ${cards.length - results.unknown} enlaces comprobados funcionan.${unknownText}`, []);
    }
  }
  btnCheckLinks?.addEventListener('click', checkBoardLinks);
  window.checkBoardLinks = checkBoardLinks;

  // =========================================================
  // OPCIONES DE DESARROLLADOR (DEV TOOLS)
  // =========================================================
  const btnDevInspectCoords = document.getElementById('btn-dev-inspect-coords');
  const devOptInspectCoords = document.getElementById('dev-opt-inspect-coords');
  const btnDevOptionsTrigger = document.getElementById('btn-dev-options-trigger');
  const devOptionsMenu = document.getElementById('dev-options-menu');
  const devOptExportHires = document.getElementById('dev-opt-export-hires');
  const devOptSelectArrows = document.getElementById('dev-opt-select-arrows');
  const devOptSelectFrames = document.getElementById('dev-opt-select-frames');

  function activateDevCoordsInspector() {
    if (!engine) return;
    const isCurrentlyActive = engine.activeTool === 'dev_coords';
    if (isCurrentlyActive) {
      engine.activeTool = 'select';
      btnDevInspectCoords?.classList.remove('active');
      showDevToast('Selector de coordenadas desactivado');
    } else {
      engine.activeTool = 'dev_coords';
      btnDevInspectCoords?.classList.add('active');
      document.querySelectorAll('#left-toolbar .tool-btn').forEach(b => b.classList.remove('active'));
      showDevToast('Arrastra un recuadro en el tablero para copiar sus coordenadas');
    }
    devOptionsMenu?.classList.remove('visible');
    engine.render();
  }

  btnDevInspectCoords?.addEventListener('click', (e) => {
    e.stopPropagation();
    activateDevCoordsInspector();
  });

  devOptInspectCoords?.addEventListener('click', () => {
    activateDevCoordsInspector();
  });

  // Callback al terminar la selección del área con la herramienta Dev
  if (engine) {
    engine.onDevCoordsSelected = async (coords) => {
      btnDevInspectCoords?.classList.remove('active');
      const activeBoardName = workspaceBoards.find(b => b.id === currentActiveBoardId)?.title || currentActiveBoardId || 'tablero';
      
      const payloadObj = {
        boardId: currentActiveBoardId,
        boardTitle: activeBoardName,
        coords: {
          x: coords.x,
          y: coords.y,
          width: coords.width,
          height: coords.height
        },
        promptHint: `Coloca el contenido en las coordenadas x=${coords.x}, y=${coords.y}, ancho=${coords.width}, alto=${coords.height} del tablero "${activeBoardName}"`
      };

      const jsonStr = JSON.stringify(payloadObj, null, 2);
      const shortStr = `x:${coords.x}, y:${coords.y}, w:${coords.width}, h:${coords.height} (Tablero: ${activeBoardName})`;

      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(jsonStr);
        } else {
          const ta = document.createElement('textarea');
          ta.value = jsonStr;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        showDevToast(`✓ Coordenadas copiadas al portapapeles: [${shortStr}]`);
      } catch (err) {
        console.warn('Error al copiar al portapapeles:', err);
        showDevToast(`Coordenadas: ${shortStr}`);
      }

      // Si el panel de Brain está visible, autocompletar una sugerencia sutil
      if (brainAiInput && brainAiChatPanel && brainAiChatPanel.style.display !== 'none' && !brainAiInput.value.trim()) {
        brainAiInput.value = `Quiero que coloques en estas coordenadas [x:${coords.x}, y:${coords.y}, w:${coords.width}, h:${coords.height}] lo siguiente: `;
        brainAiInput.focus();
      }
    };
  }

  btnDevOptionsTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    boardOptionsMenu?.classList.remove('visible');
    devOptionsMenu?.classList.toggle('visible');
  });

  function selectItemsByFilter(filterFn, labelSingular, labelPlural) {
    if (!engine || !Array.isArray(engine.items)) return;
    engine.selectedItemIds.clear();
    const matching = engine.items.filter(filterFn);
    matching.forEach(it => engine.selectedItemIds.add(it.id));
    if (engine.onSelectionChange) {
      engine.onSelectionChange(Array.from(engine.selectedItemIds));
    }
    engine.render();

    const count = matching.length;
    const msg = count === 0
      ? `No se encontraron ${labelPlural} en este tablero`
      : (count === 1 ? `1 ${labelSingular} seleccionado` : `${count} ${labelPlural} seleccionados`);
    showDevToast(msg);
  }

  devOptExportHires?.addEventListener('click', () => {
    devOptionsMenu?.classList.remove('visible');
    openExportModal();
  });

  devOptSelectArrows?.addEventListener('click', () => {
    devOptionsMenu?.classList.remove('visible');
    selectItemsByFilter(
      it => it.type === 'connector' || it.type === 'arrow',
      'flecha',
      'flechas'
    );
  });

  devOptSelectFrames?.addEventListener('click', () => {
    devOptionsMenu?.classList.remove('visible');
    selectItemsByFilter(
      it => it.type === 'frame',
      'marco contenedor',
      'marcos contenedores'
    );
  });

  // =========================================================
  // DESARROLLADOR: CAMBIAR LA FECHA DE LO SELECCIONADO (colocación o revisión, con calendario)
  // Para reordenar en el Mapa de Frescura tableros importados con todo en la misma fecha. Se deshace con Ctrl+Z.
  // =========================================================
  const changeDatesModal = document.getElementById('change-dates-modal');
  const changeDatesGrid = document.getElementById('change-dates-grid');
  const changeDatesMonth = document.getElementById('change-dates-month');
  const changeDatesYear = document.getElementById('change-dates-year');
  const changeDatesPreview = document.getElementById('change-dates-preview');
  const changeDatesCount = document.getElementById('change-dates-count');
  const changeDatesIncludeFrames = document.getElementById('change-dates-include-frames');
  const CHANGE_DATES_MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const changeDatesState = { selected: null, viewYear: 0, viewMonth: 0 };

  // Lo seleccionado y, si se pide, lo que hay dentro de los marcos seleccionados
  function getChangeDatesTargets() {
    const selected = engine.items.filter(it => engine.selectedItemIds.has(it.id));
    const ids = new Set(selected.map(it => it.id));
    if (changeDatesIncludeFrames?.checked) {
      selected.filter(it => it.type === 'frame').forEach(frame => {
        engine.items.forEach(child => {
          if (child.id !== frame.id && (child.parentId === frame.id || engine.isItemInsideFrame(child, frame))) ids.add(child.id);
        });
      });
    }
    return engine.items.filter(it => ids.has(it.id));
  }

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const changeDatesMode = () => document.querySelector('input[name="change-dates-mode"]:checked')?.value || 'created';

  function renderChangeDatesModal() {
    const targets = getChangeDatesTargets();
    const hasFrames = engine.items.some(it => engine.selectedItemIds.has(it.id) && it.type === 'frame');
    const framesRow = document.getElementById('change-dates-frames-row');
    if (framesRow) framesRow.style.display = hasFrames ? '' : 'none';
    if (changeDatesCount) changeDatesCount.textContent = `${targets.length} ${targets.length === 1 ? 'elemento' : 'elementos'} ${hasFrames && changeDatesIncludeFrames?.checked ? '(con el contenido de los marcos)' : 'seleccionados'}`;

    const today = startOfDay(new Date());
    const { viewYear, viewMonth } = changeDatesState;
    if (changeDatesMonth) changeDatesMonth.value = String(viewMonth);
    if (changeDatesYear) changeDatesYear.value = String(viewYear);

    // Rejilla de lunes a domingo
    const first = new Date(viewYear, viewMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const sel = changeDatesState.selected;
    let html = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => `<span class="change-dates-dow">${d}</span>`).join('');
    for (let i = 0; i < offset; i++) html += '<span></span>';
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(viewYear, viewMonth, day);
      const isFuture = date > today;
      const isSel = sel && date.getTime() === sel.getTime();
      const isToday = date.getTime() === today.getTime();
      html += `<button type="button" class="change-dates-day${isSel ? ' selected' : ''}${isToday ? ' today' : ''}" data-day="${day}"${isFuture ? ' disabled' : ''}>${day}</button>`;
    }
    if (changeDatesGrid) changeDatesGrid.innerHTML = html;

    // Cómo saldrá en el Mapa de Frescura
    if (changeDatesPreview) {
      if (!sel) {
        changeDatesPreview.innerHTML = 'Elige un día';
      } else {
        const iso = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate(), 12).toISOString();
        const info = engine.getItemFreshnessInfo({ id: 'preview', createdAt: iso });
        const note = changeDatesMode() === 'created'
          ? 'Se quitan las revisiones que tuvieran.'
          : 'Solo cuenta en los elementos colocados antes de ese día.';
        changeDatesPreview.innerHTML = `<span class="change-dates-dot" style="background:${info.color}"></span>
          <span><b>${escapeHtmlText(info.formattedDate)}</b> · ${escapeHtmlText(info.relativeText)} · ${escapeHtmlText(info.tierLabel)}<br><small>${note}</small></span>`;
      }
    }
  }

  function setChangeDatesSelected(date) {
    changeDatesState.selected = startOfDay(date);
    changeDatesState.viewYear = date.getFullYear();
    changeDatesState.viewMonth = date.getMonth();
    renderChangeDatesModal();
  }

  function openChangeDatesModal() {
    if (!changeDatesModal) return;
    if (engine.selectedItemIds.size === 0) {
      showDevToast('Selecciona primero los elementos a los que cambiar la fecha');
      return;
    }
    // Selectores de mes y año (desde 2015 hasta hoy)
    const thisYear = new Date().getFullYear();
    if (changeDatesMonth && !changeDatesMonth.options.length) {
      changeDatesMonth.innerHTML = CHANGE_DATES_MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');
    }
    if (changeDatesYear) {
      let years = '';
      for (let y = thisYear; y >= 2015; y--) years += `<option value="${y}">${y}</option>`;
      changeDatesYear.innerHTML = years;
    }
    // Empieza en la fecha de colocación del primero seleccionado
    const firstSel = engine.items.find(it => engine.selectedItemIds.has(it.id));
    const ms = engine.getItemCreatedAtMs(firstSel) || Date.now();
    changeDatesModal.style.display = 'flex';
    setChangeDatesSelected(new Date(Math.min(ms, Date.now())));
  }

  function closeChangeDatesModal() {
    if (changeDatesModal) changeDatesModal.style.display = 'none';
  }

  function applyChangeDates() {
    const sel = changeDatesState.selected;
    const targets = getChangeDatesTargets();
    if (!sel || targets.length === 0) return;
    // Mediodía de ese día (así ningún huso horario lo pasa al día anterior o siguiente)
    const iso = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate(), 12).toISOString();
    const mode = changeDatesMode();
    engine.saveSnapshot();
    targets.forEach(it => {
      if (mode === 'created') {
        it.createdAt = iso;
        delete it.reviewedAt;
      } else {
        it.reviewedAt = iso;
      }
    });
    closeChangeDatesModal();
    engine.render();
    autoSaveBoardImmediately();
    const { formattedDate } = engine.formatDateParts(Date.parse(iso));
    showDevToast(`${mode === 'created' ? 'Colocados' : 'Revisados'} el ${formattedDate}: ${targets.length} ${targets.length === 1 ? 'elemento' : 'elementos'} (Ctrl+Z para deshacer)`);
  }

  document.getElementById('dev-opt-change-dates')?.addEventListener('click', () => {
    devOptionsMenu?.classList.remove('visible');
    openChangeDatesModal();
  });
  document.getElementById('btn-close-change-dates')?.addEventListener('click', closeChangeDatesModal);
  document.getElementById('btn-cancel-change-dates')?.addEventListener('click', closeChangeDatesModal);
  document.getElementById('btn-apply-change-dates')?.addEventListener('click', applyChangeDates);
  changeDatesModal?.addEventListener('click', (e) => { if (e.target === changeDatesModal) closeChangeDatesModal(); });
  changeDatesModal?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeChangeDatesModal();
    else if (e.key === 'Enter' && !e.target.closest('select')) applyChangeDates();
  });
  changeDatesGrid?.addEventListener('click', (e) => {
    const btn = e.target.closest('.change-dates-day');
    if (!btn || btn.disabled) return;
    setChangeDatesSelected(new Date(changeDatesState.viewYear, changeDatesState.viewMonth, Number(btn.dataset.day)));
  });
  document.getElementById('change-dates-quick')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-days]');
    if (!btn) return;
    setChangeDatesSelected(new Date(Date.now() - Number(btn.dataset.days) * 86400000));
  });
  const shiftChangeDatesMonth = (delta) => {
    const d = new Date(changeDatesState.viewYear, changeDatesState.viewMonth + delta, 1);
    changeDatesState.viewYear = d.getFullYear();
    changeDatesState.viewMonth = d.getMonth();
    renderChangeDatesModal();
  };
  document.getElementById('change-dates-prev')?.addEventListener('click', () => shiftChangeDatesMonth(-1));
  document.getElementById('change-dates-next')?.addEventListener('click', () => shiftChangeDatesMonth(1));
  changeDatesMonth?.addEventListener('change', () => { changeDatesState.viewMonth = Number(changeDatesMonth.value); renderChangeDatesModal(); });
  changeDatesYear?.addEventListener('change', () => { changeDatesState.viewYear = Number(changeDatesYear.value); renderChangeDatesModal(); });
  changeDatesIncludeFrames?.addEventListener('change', renderChangeDatesModal);
  document.querySelectorAll('input[name="change-dates-mode"]').forEach(r => r.addEventListener('change', renderChangeDatesModal));

  // Cierre de menús flotantes al hacer clic fuera
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#board-options-menu') && !e.target.closest('#btn-board-options-trigger')) {
      boardOptionsMenu?.classList.remove('visible');
    }
    if (!e.target.closest('#dev-options-menu') && !e.target.closest('#btn-dev-options-trigger')) {
      devOptionsMenu?.classList.remove('visible');
    }
    if (!e.target.closest('#board-controller-drawer') && !e.target.closest('#btn-toggle-board-drawer')) {
      boardControllerDrawer?.classList.remove('open');
    }
    if (!e.target.closest('#shape-tool-wrapper')) {
      if (shapeFlyoutMenu) shapeFlyoutMenu.style.display = 'none';
    }
    if (!e.target.closest('#template-tool-wrapper')) {
      if (templateFlyoutMenu) templateFlyoutMenu.style.display = 'none';
    }
  });

  // =========================================================
  // 1. MINI-MAPA INTERACTIVO (RADAR DE NAVEGACIÓN)
  // =========================================================
  const minimapContainer = document.getElementById('minimap-container');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const btnToggleMinimap = document.getElementById('btn-toggle-minimap');
  const btnShowMinimap = document.getElementById('btn-show-minimap');

  let isMinimapPanning = false;

  // El minimapa se repinta como mucho una vez por fotograma (al arrastrar el lienzo llegan muchos eventos)
  var minimapRafId = 0; // var: updateMinimap puede llamarse antes de llegar a esta línea al arrancar
  function updateMinimap() {
    if (!minimapCanvas || !minimapContainer) return;
    if (minimapContainer.style.display === 'none') return;
    if (minimapRafId) return;
    minimapRafId = requestAnimationFrame(() => {
      minimapRafId = 0;
      if (minimapContainer.style.display === 'none') return;
      engine.renderMinimap(minimapCanvas);
    });
  }

  if (minimapCanvas) {
    minimapCanvas.addEventListener('pointerdown', (e) => {
      isMinimapPanning = true;
      engine.panFromMinimap(e.offsetX, e.offsetY);
    });

    window.addEventListener('pointermove', (e) => {
      if (!isMinimapPanning) return;
      const rect = minimapCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      engine.panFromMinimap(mx, my);
    });

    window.addEventListener('pointerup', () => {
      isMinimapPanning = false;
    });
  }

  btnToggleMinimap?.addEventListener('click', () => {
    if (minimapContainer) minimapContainer.style.display = 'none';
    if (btnShowMinimap) btnShowMinimap.style.display = 'flex';
  });

  btnShowMinimap?.addEventListener('click', () => {
    if (minimapContainer) minimapContainer.style.display = 'flex';
    if (btnShowMinimap) btnShowMinimap.style.display = 'none';
    updateMinimap();
  });

  // =========================================================
  // 2. BUSCADOR GLOBAL EN EL TABLERO (Ctrl + F)
  // =========================================================
  const boardSearchBar = document.getElementById('board-search-bar');
  const boardSearchInput = document.getElementById('board-search-input');
  const boardSearchCount = document.getElementById('board-search-count');
  const btnSearchPrev = document.getElementById('btn-search-prev');
  const btnSearchNext = document.getElementById('btn-search-next');
  const btnSearchClose = document.getElementById('btn-search-close');
  const btnBoardSearchTrigger = document.getElementById('btn-board-search-trigger');

  let searchResults = [];
  let currentSearchIndex = -1;

  function openSearchBar() {
    if (!boardSearchBar) return;
    closeFramesIndex();
    boardSearchBar.style.display = 'flex';
    btnBoardSearchTrigger?.classList.add('active');
    if (boardSearchInput) {
      boardSearchInput.focus();
      boardSearchInput.select();
      if (boardSearchInput.value.trim()) {
        doSearch(boardSearchInput.value);
      }
    }
  }

  function closeSearchBar() {
    if (!boardSearchBar) return;
    boardSearchBar.style.display = 'none';
    btnBoardSearchTrigger?.classList.remove('active');
    searchResults = [];
    currentSearchIndex = -1;
    if (boardSearchCount) boardSearchCount.textContent = '0/0';
  }

  // Texto normalizado para buscar sin distinguir mayúsculas ni tildes ("animacion" encuentra "Animación")
  function normalizeSearchText(str) {
    return String(str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  function getSearchTokens(query) {
    return normalizeSearchText(query).split(/\s+/).filter(Boolean);
  }

  function getItemSearchText(it) {
    if (!it) return '';
    return [it.text, it.title, it.code, it.description, it.url, getRepoSearchText(it.url), it.domain, it.author, it.path]
      .filter(v => typeof v === 'string' && v)
      .join(' ');
  }

  // Todas las palabras de la búsqueda deben aparecer, en cualquier orden
  function matchesSearchTokens(normalizedText, tokens) {
    return tokens.length > 0 && tokens.every(t => normalizedText.includes(t));
  }

  // Nombre de un repositorio legible como palabras: "HKUDS/CLI-Anything" → "hkuds cli anything",
  // "cvg/LightGlue" → "cvg light glue lightglue" (así «light glue» o «cli» encuentran el repo)
  const REPO_HOSTS = /(^|\.)(github\.com|gitlab\.com|bitbucket\.org|huggingface\.co|codeberg\.org|sourceforge\.net)$/i;
  function getRepoSearchText(url) {
    if (typeof url !== 'string' || !url) return '';
    let parsed;
    try { parsed = new URL(url.trim()); } catch (_) { return ''; }
    if (!REPO_HOSTS.test(parsed.hostname)) return '';
    const parts = parsed.pathname.split('/').filter(Boolean).slice(0, 3).map(p => { try { return decodeURIComponent(p); } catch (_) { return p; } });
    if (parsed.hostname.endsWith('huggingface.co') && ['spaces', 'datasets'].includes(parts[0])) parts.shift();
    return parts.slice(0, 2).map(p => {
      const words = p.replace(/\.git$/i, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_.]+/g, ' ');
      return `${words} ${p}`;
    }).join(' ');
  }

  // Lo que identifica a un elemento: su título y, en enlaces a repositorios, el nombre del repo (normalizados)
  function getItemIdentityNorms(it) {
    return {
      titleNorm: normalizeSearchText(it && it.title),
      repoNorm: normalizeSearchText(getRepoSearchText(it && it.url))
    };
  }

  // 3 = palabra completa ("cli" en "cli-anything"), 2 = principio de palabra ("cli" en "clip"), 1 = dentro de una palabra, 0 = no está
  function getTokenMatchStrength(norm, token) {
    let best = 0;
    let idx = norm.indexOf(token);
    while (idx !== -1) {
      const startsWord = idx === 0 || !/[a-z0-9]/.test(norm[idx - 1]);
      const endsWord = idx + token.length >= norm.length || !/[a-z0-9]/.test(norm[idx + token.length]);
      const strength = startsWord ? (endsWord ? 3 : 2) : 1;
      if (strength > best) best = strength;
      if (best === 3) break;
      idx = norm.indexOf(token, idx + 1);
    }
    return best;
  }

  // Relevancia de un resultado: palabras completas antes que trozos, y más si están en el título o en el nombre del repo
  function getSearchRelevance(norm, identity, tokens) {
    let score = 0;
    tokens.forEach(t => {
      score += getTokenMatchStrength(norm, t) * 10;
      if (identity?.titleNorm) score += getTokenMatchStrength(identity.titleNorm, t) * 4;
      if (identity?.repoNorm) score += getTokenMatchStrength(identity.repoNorm, t) * 4;
    });
    return score;
  }

  function doSearch(query) {
    const tokens = getSearchTokens(query);
    searchResults = [];
    currentSearchIndex = -1;

    if (tokens.length === 0) {
      if (boardSearchCount) boardSearchCount.textContent = '0/0';
      return;
    }

    // Los más relevantes primero (palabra completa, título, nombre del repo); a igualdad, el orden del tablero
    const scored = [];
    engine.items.forEach((it, order) => {
      const norm = normalizeSearchText(getItemSearchText(it));
      if (matchesSearchTokens(norm, tokens)) {
        scored.push({ it, order, score: getSearchRelevance(norm, getItemIdentityNorms(it), tokens) });
      }
    });
    scored.sort((a, b) => (b.score - a.score) || (a.order - b.order));
    searchResults = scored.map(s => s.it);

    if (searchResults.length > 0) {
      gotoSearchResult(0);
    } else {
      if (boardSearchCount) boardSearchCount.textContent = '0/0';
    }
  }

  function gotoSearchResult(idx) {
    if (searchResults.length === 0) return;
    if (idx < 0) idx = searchResults.length - 1;
    if (idx >= searchResults.length) idx = 0;

    currentSearchIndex = idx;
    if (boardSearchCount) {
      boardSearchCount.textContent = `${idx + 1}/${searchResults.length}`;
    }

    const item = searchResults[idx];
    engine.selectedItemIds.clear();
    engine.selectedItemIds.add(item.id);

    // Centrar la cámara suavemente en el elemento
    engine.zoomToItem(item, Math.max(0.75, engine.camera.zoom));
    syncPropertiesBarWithSelection();
  }

  btnBoardSearchTrigger?.addEventListener('click', () => {
    if (boardSearchBar && boardSearchBar.style.display === 'flex') {
      closeSearchBar();
    } else {
      openSearchBar();
    }
  });

  boardSearchInput?.addEventListener('input', (e) => {
    doSearch(e.target.value);
  });

  boardSearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        gotoSearchResult(currentSearchIndex - 1);
      } else {
        gotoSearchResult(currentSearchIndex + 1);
      }
    } else if (e.key === 'Escape') {
      closeSearchBar();
    }
  });

  btnSearchPrev?.addEventListener('click', () => gotoSearchResult(currentSearchIndex - 1));
  btnSearchNext?.addEventListener('click', () => gotoSearchResult(currentSearchIndex + 1));
  btnSearchClose?.addEventListener('click', closeSearchBar);
  document.getElementById('btn-search-all-boards')?.addEventListener('click', () => {
    const q = boardSearchInput?.value || '';
    closeSearchBar();
    openGlobalSearch(q);
  });

  // =========================================================
  // BÚSQUEDA EN TODOS LOS TABLEROS (Ctrl + Shift + F)
  // =========================================================
  const globalSearchModal = document.getElementById('global-search-modal');
  const globalSearchInput = document.getElementById('global-search-input');
  const globalSearchResults = document.getElementById('global-search-results');
  const globalSearchCount = document.getElementById('global-search-count');
  const btnGlobalSearchClose = document.getElementById('btn-global-search-close');

  const GLOBAL_SEARCH_PER_BOARD = 8;
  const GLOBAL_SEARCH_TYPE_ICONS = {
    board: '📋', frame: '🗂️', text: '📝', sticky_note: '🟨', embed: '🔗', preview: '🔗',
    image: '🖼️', code: '💻', shape: '◻️', comment: '💬', folder: '📁'
  };

  let globalSearchIndexPromise = null;
  let globalSearchMatches = [];
  let globalSearchActiveIdx = -1;
  let globalSearchExpandedBoards = new Set();
  let globalSearchDebounce = null;

  function escapeHtmlText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Índice de todos los tableros (el abierto se lee del lienzo para incluir lo último sin guardar)
  async function buildGlobalSearchIndex() {
    const allBoards = await loadAllBoardsForBrainIndex();
    const entries = [];
    allBoards.forEach(b => {
      const meta = workspaceBoards.find(m => m.id === b.id) || {};
      entries.push({
        kind: 'board', boardId: b.id, boardTitle: b.title, boardIcon: meta.icon || '📋',
        itemId: null, type: 'board', heading: b.title, body: b.category || '', url: '', frameTitle: '',
        createdMs: 0, norm: normalizeSearchText(`${b.title} ${b.category || ''}`), headingNorm: normalizeSearchText(b.title)
      });
      const framesById = new Map();
      b.items.forEach(it => { if (it && it.type === 'frame') framesById.set(it.id, it); });
      const sharedIds = getSharedItemIdsOf(b.id, b.items);
      b.items.forEach(it => {
        if (!it || it.type === 'connector' || it.type === 'pen') return;
        const raw = getItemSearchText(it);
        if (!raw.trim()) return;
        const heading = String(it.title || '').trim();
        const body = [it.text, it.code, it.description].filter(v => typeof v === 'string' && v).join(' · ').replace(/\s+/g, ' ').trim();
        entries.push({
          kind: 'item', boardId: b.id, boardTitle: b.title, boardIcon: meta.icon || '📋',
          itemId: it.id, type: it.type, heading, body, url: it.url || '',
          frameTitle: (it.parentId && framesById.get(it.parentId)?.title) || '',
          createdMs: engine.getItemCreatedAtMs(it) || 0, shared: sharedIds.has(it.id),
          norm: normalizeSearchText(raw), headingNorm: normalizeSearchText(heading),
          identity: getItemIdentityNorms(it)
        });
      });
    });
    return entries;
  }

  // Resalta las palabras buscadas (las posiciones coinciden porque quitar tildes no cambia la longitud)
  function highlightSearchSnippet(text, tokens, maxLen = 150) {
    const source = String(text || '');
    if (!source) return '';
    const norm = normalizeSearchText(source);
    const sameLength = norm.length === source.length;
    let start = 0;
    if (sameLength) {
      const firstHit = tokens.map(t => norm.indexOf(t)).filter(i => i >= 0).sort((a, b) => a - b)[0];
      if (firstHit > 60) start = firstHit - 40;
    }
    const end = Math.min(source.length, start + maxLen);
    const slice = source.slice(start, end);
    const normSlice = norm.slice(start, end);
    const marks = new Array(slice.length).fill(false);
    if (sameLength) {
      tokens.forEach(t => {
        let idx = normSlice.indexOf(t);
        while (idx !== -1 && t.length > 0) {
          for (let i = idx; i < idx + t.length; i++) marks[i] = true;
          idx = normSlice.indexOf(t, idx + t.length);
        }
      });
    }
    let html = start > 0 ? '…' : '';
    let open = false;
    for (let i = 0; i < slice.length; i++) {
      if (marks[i] && !open) { html += '<mark>'; open = true; }
      if (!marks[i] && open) { html += '</mark>'; open = false; }
      html += escapeHtmlText(slice[i]);
    }
    if (open) html += '</mark>';
    if (end < source.length) html += '…';
    return html;
  }

  function renderGlobalSearchResults(query) {
    if (!globalSearchResults) return;
    const tokens = getSearchTokens(query);
    globalSearchMatches = [];
    globalSearchActiveIdx = -1;

    if (tokens.length === 0) {
      globalSearchResults.innerHTML = `<div class="global-search-empty">Escribe para buscar en el contenido de tus ${workspaceBoards.length} tableros.</div>`;
      if (globalSearchCount) globalSearchCount.textContent = '';
      return;
    }

    globalSearchIndexPromise.then(entries => {
      // Evitar pintar resultados de una búsqueda anterior si el usuario ya ha seguido escribiendo
      if ((globalSearchInput?.value || '') !== query) return;

      const groups = new Map();
      let total = 0;
      entries.forEach(entry => {
        if (!matchesSearchTokens(entry.norm, tokens)) return;
        total++;
        const score = getSearchRelevance(entry.norm, entry.identity || { titleNorm: entry.headingNorm }, tokens)
          + (entry.kind === 'board' ? 4 : 0) + (entry.type === 'frame' ? 2 : 0) + (matchesSearchTokens(entry.headingNorm, tokens) ? 2 : 0);
        if (!groups.has(entry.boardId)) groups.set(entry.boardId, { boardTitle: entry.boardTitle, boardIcon: entry.boardIcon, items: [] });
        groups.get(entry.boardId).items.push({ entry, score });
      });

      if (globalSearchCount) globalSearchCount.textContent = total === 0 ? '' : `${total} ${total === 1 ? 'resultado' : 'resultados'}`;
      if (total === 0) {
        globalSearchResults.innerHTML = `<div class="global-search-empty">No hay nada que contenga «${escapeHtmlText(query.trim())}» en tus tableros.</div>`;
        return;
      }

      const sortedGroups = Array.from(groups.entries()).sort((a, b) => b[1].items.length - a[1].items.length);
      let html = '';
      sortedGroups.forEach(([boardId, group]) => {
        group.items.sort((a, b) => (b.score - a.score) || (b.entry.createdMs - a.entry.createdMs));
        const expanded = globalSearchExpandedBoards.has(boardId);
        const visible = expanded ? group.items : group.items.slice(0, GLOBAL_SEARCH_PER_BOARD);
        html += `<div class="global-search-group">
          <div class="global-search-group-header">
            <span class="global-search-group-icon">${escapeHtmlText(group.boardIcon)}</span>
            <span class="global-search-group-title">${escapeHtmlText(group.boardTitle)}</span>
            <span class="global-search-group-count">${group.items.length}</span>
          </div>`;
        visible.forEach(({ entry }) => {
          const idx = globalSearchMatches.length;
          globalSearchMatches.push(entry);
          const icon = GLOBAL_SEARCH_TYPE_ICONS[entry.type] || '•';
          const titleText = entry.kind === 'board'
            ? `Abrir el tablero «${entry.boardTitle}»`
            : (entry.heading || entry.body || entry.url || 'Elemento');
          const snippetText = entry.kind === 'board' ? entry.body : (entry.heading ? (entry.body || entry.url) : (entry.body ? entry.url : ''));
          const metaParts = [];
          if (entry.frameTitle) metaParts.push(`🗂️ ${escapeHtmlText(entry.frameTitle)}`);
          if (entry.shared) metaParts.push('compartido');
          if (entry.createdMs) metaParts.push(engine.formatDateParts(entry.createdMs).formattedDate);
          html += `<button type="button" class="global-search-result" data-gs-idx="${idx}">
            <span class="global-search-result-icon">${icon}</span>
            <span class="global-search-result-main">
              <span class="global-search-result-title">${highlightSearchSnippet(titleText, tokens, 110)}</span>
              ${snippetText ? `<span class="global-search-result-snippet">${highlightSearchSnippet(snippetText, tokens, 170)}</span>` : ''}
            </span>
            ${metaParts.length ? `<span class="global-search-result-meta">${metaParts.join(' · ')}</span>` : ''}
          </button>`;
        });
        if (group.items.length > visible.length) {
          html += `<button type="button" class="global-search-more" data-gs-expand="${escapeHtmlText(boardId)}">Ver ${group.items.length - visible.length} más en «${escapeHtmlText(group.boardTitle)}»</button>`;
        }
        html += `</div>`;
      });
      globalSearchResults.innerHTML = html;
      setGlobalSearchActive(0);
    });
  }

  function setGlobalSearchActive(idx) {
    if (!globalSearchResults || globalSearchMatches.length === 0) return;
    const clamped = Math.max(0, Math.min(globalSearchMatches.length - 1, idx));
    globalSearchActiveIdx = clamped;
    globalSearchResults.querySelectorAll('.global-search-result').forEach(el => {
      el.classList.toggle('active', Number(el.dataset.gsIdx) === clamped);
    });
    globalSearchResults.querySelector(`.global-search-result[data-gs-idx="${clamped}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  async function openGlobalSearchResult(idx) {
    const entry = globalSearchMatches[idx];
    if (!entry) return;
    closeGlobalSearch();
    await jumpToBoardAndItemFromAi(entry.boardId, entry.itemId);
  }

  function openGlobalSearch(initialQuery = '') {
    if (!globalSearchModal) return;
    globalSearchExpandedBoards = new Set();
    // Asegurar que lo último editado en el lienzo entra en el índice
    globalSearchIndexPromise = buildGlobalSearchIndex().catch(err => {
      console.warn('No se pudo indexar los tableros para la búsqueda:', err);
      return [];
    });
    globalSearchModal.style.display = 'flex';
    if (globalSearchInput) {
      globalSearchInput.value = initialQuery;
      setTimeout(() => {
        globalSearchInput.focus();
        globalSearchInput.select();
      }, 30);
    }
    if (initialQuery.trim()) {
      if (globalSearchResults) globalSearchResults.innerHTML = '<div class="global-search-empty">Buscando en tus tableros…</div>';
    }
    renderGlobalSearchResults(initialQuery);
  }
  window.openGlobalSearch = openGlobalSearch;

  function closeGlobalSearch() {
    if (globalSearchModal) globalSearchModal.style.display = 'none';
    clearTimeout(globalSearchDebounce);
  }

  globalSearchInput?.addEventListener('input', () => {
    clearTimeout(globalSearchDebounce);
    globalSearchExpandedBoards = new Set();
    globalSearchDebounce = setTimeout(() => renderGlobalSearchResults(globalSearchInput.value), 120);
  });

  globalSearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setGlobalSearchActive(globalSearchActiveIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setGlobalSearchActive(globalSearchActiveIdx - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (globalSearchActiveIdx >= 0) openGlobalSearchResult(globalSearchActiveIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeGlobalSearch();
    }
  });

  globalSearchResults?.addEventListener('click', (e) => {
    const more = e.target.closest('[data-gs-expand]');
    if (more) {
      globalSearchExpandedBoards.add(more.dataset.gsExpand);
      renderGlobalSearchResults(globalSearchInput?.value || '');
      globalSearchInput?.focus();
      return;
    }
    const row = e.target.closest('.global-search-result');
    if (row) openGlobalSearchResult(Number(row.dataset.gsIdx));
  });

  globalSearchResults?.addEventListener('mousemove', (e) => {
    const row = e.target.closest('.global-search-result');
    if (row && Number(row.dataset.gsIdx) !== globalSearchActiveIdx) setGlobalSearchActive(Number(row.dataset.gsIdx));
  });

  btnGlobalSearchClose?.addEventListener('click', closeGlobalSearch);
  globalSearchModal?.addEventListener('click', (e) => {
    if (e.target === globalSearchModal) closeGlobalSearch();
  });

  // =========================================================
  // ÍNDICE DE SECCIONES (MARCOS) DEL TABLERO
  // =========================================================
  const btnFramesIndexTrigger = document.getElementById('btn-frames-index-trigger');
  const framesIndexPanel = document.getElementById('frames-index-panel');
  const framesIndexFilter = document.getElementById('frames-index-filter');
  const framesIndexList = document.getElementById('frames-index-list');
  const framesIndexCount = document.getElementById('frames-index-count');
  const btnFramesIndexClose = document.getElementById('btn-frames-index-close');

  // Cabeceras de sección sueltas (bandas de texto con fondo, como las de los tableros importados de Miro)
  function isSectionHeaderItem(it, frames) {
    if (!it || it.type !== 'text' || it.isIndexTitle) return false;
    const text = String(it.text || '').trim();
    const hasFill = Boolean(it.fillColor && it.fillColor !== 'transparent');
    if (!hasFill || text.length < 2 || text.length > 60 || text.includes('\n')) return false;
    if ((it.fontSize || 15) < 22 && it.isBold !== true) return false;
    // Las cabeceras dentro de un marco ya están representadas por el propio marco
    return !frames.some(f => it.parentId === f.id || engine.isItemInsideFrame(it, f));
  }

  const sortByReadingOrder = (list) =>
    list.sort((a, b) => (Math.round(a.y / 300) - Math.round(b.y / 300)) || (a.x - b.x));

  // Título que da nombre a un marco (el mismo que enseña su etiqueta): el de su plantilla, que sigue dentro del marco
  function getFrameIndexTitle(frame) {
    return engine.getFrameTitleItem(frame);
  }

  // Secciones del tablero en árbol: marcos, títulos para índice y cabeceras sueltas.
  // Un marco o un título dentro de otro marco es hijo suyo. Cada nivel va en orden de lectura
  // (por franjas de arriba abajo y de izquierda a derecha). Devuelve la lista plana con su profundidad.
  function getBoardSectionsTree() {
    const positioned = engine.items.filter(it => it && typeof it.x === 'number' && typeof it.y === 'number');
    const frames = positioned.filter(it => it.type === 'frame');
    const frameTitleIds = new Set(frames.map(f => getFrameIndexTitle(f)?.id).filter(Boolean));
    const indexTitles = positioned.filter(it => it.type === 'text' && it.isIndexTitle &&
      String(it.text || '').trim() && !frameTitleIds.has(it.id));
    const headers = positioned.filter(it => isSectionHeaderItem(it, frames));
    const sections = [...frames, ...indexTitles, ...headers];

    const children = new Map();
    const roots = [];
    sections.forEach(s => {
      const parent = s.type === 'frame' || s.isIndexTitle ? engine.getContainingFrame(s) : null;
      if (parent) {
        if (!children.has(parent.id)) children.set(parent.id, []);
        children.get(parent.id).push(s);
      } else {
        roots.push(s);
      }
    });

    const flat = [];
    const visit = (list, depth) => sortByReadingOrder(list).forEach(s => {
      flat.push({ item: s, depth });
      if (children.has(s.id)) visit(children.get(s.id), depth + 1);
    });
    visit(roots, 0);
    return flat;
  }

  // Nombre visible de una sección. Un marco usa su título de índice; si no tiene,
  // su título, y si tampoco (o es el genérico de la plantilla), la cabecera de texto más alta que tiene dentro
  function getSectionLabel(it) {
    if (it.type !== 'frame') return String(it.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const indexTitle = getFrameIndexTitle(it);
    if (indexTitle) return String(indexTitle.text).replace(/\s+/g, ' ').trim().slice(0, 80);
    const title = String(it.title || '').trim();
    if (title && title !== 'Plantilla') return title;
    const texts = engine.items.filter(c => c.type === 'text' && String(c.text || '').trim() &&
      (c.parentId === it.id || engine.isItemInsideFrame(c, it)));
    if (texts.length === 0) return title;
    const headerLike = texts.filter(c => (c.fillColor && c.fillColor !== 'transparent') || c.isBold || (c.fontSize || 15) >= 22);
    const top = (headerLike.length ? headerLike : texts).sort((a, b) => a.y - b.y)[0];
    return String(top.text).replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function renderFramesIndex() {
    if (!framesIndexList) return;
    const sections = getBoardSectionsTree();
    const sectionLabel = getSectionLabel;
    const tokens = getSearchTokens(framesIndexFilter?.value || '');
    // Al filtrar, las coincidencias salen sin sangría
    const visible = tokens.length
      ? sections.filter(s => matchesSearchTokens(normalizeSearchText(sectionLabel(s.item)), tokens)).map(s => ({ item: s.item, depth: 0 }))
      : sections;
    if (framesIndexCount) framesIndexCount.textContent = String(sections.length);

    if (sections.length === 0) {
      framesIndexList.innerHTML = '<div class="frames-index-empty">Este tablero no tiene secciones todavía. Crea un marco con la herramienta Marco (F).</div>';
      return;
    }
    if (visible.length === 0) {
      framesIndexList.innerHTML = '<div class="frames-index-empty">Ninguna sección coincide con el filtro.</div>';
      return;
    }

    framesIndexList.innerHTML = visible.map(({ item: s, depth }) => {
      const isFrame = s.type === 'frame';
      const childCount = isFrame
        ? engine.items.filter(c => c.id !== s.id && c.type !== 'connector' && (c.parentId === s.id || engine.isItemInsideFrame(c, s))).length
        : null;
      const isSelected = engine.selectedItemIds.has(s.id);
      const indent = Math.min(depth, 6) * 16;
      return `<button type="button" class="frames-index-item${isSelected ? ' active' : ''}${depth > 0 ? ' nested' : ''}" data-frame-id="${escapeHtmlText(s.id)}" title="Ir a la sección" style="padding-left: ${8 + indent}px">
        ${depth > 0 ? '<span class="frames-index-item-branch" aria-hidden="true"></span>' : ''}
        <span class="frames-index-item-title">${escapeHtmlText(sectionLabel(s) || 'Marco sin título')}</span>
        ${childCount !== null ? `<span class="frames-index-item-count">${childCount}</span>` : ''}
      </button>`;
    }).join('');
  }

  function openFramesIndex() {
    if (!framesIndexPanel) return;
    closeSearchBar();
    framesIndexPanel.style.display = 'flex';
    btnFramesIndexTrigger?.classList.add('active');
    if (framesIndexFilter) framesIndexFilter.value = '';
    renderFramesIndex();
    setTimeout(() => framesIndexFilter?.focus(), 30);
  }

  // Con el índice abierto, se actualiza al cambiar el tablero (un título nuevo, un marco metido en otro…)
  window.refreshFramesIndexIfOpen = () => {
    if (framesIndexPanel?.style.display === 'flex') renderFramesIndex();
  };

  function closeFramesIndex() {
    if (!framesIndexPanel) return;
    framesIndexPanel.style.display = 'none';
    btnFramesIndexTrigger?.classList.remove('active');
  }

  btnFramesIndexTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (framesIndexPanel?.style.display === 'flex') closeFramesIndex();
    else openFramesIndex();
  });
  btnFramesIndexClose?.addEventListener('click', closeFramesIndex);
  framesIndexFilter?.addEventListener('input', renderFramesIndex);
  framesIndexFilter?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeFramesIndex();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      framesIndexList?.querySelector('.frames-index-item')?.click();
    }
  });

  framesIndexList?.addEventListener('click', (e) => {
    const row = e.target.closest('.frames-index-item');
    if (!row) return;
    const section = engine.items.find(it => it.id === row.dataset.frameId);
    if (!section) return;
    engine.selectedItemIds.clear();
    engine.selectedItemIds.add(section.id);
    if (section.type === 'frame') {
      engine.zoomToBounds(section.x, section.y, section.x + (section.width || 400), section.y + (section.height || 300), { padding: 90, maxZoom: 1.2 });
    } else {
      // Una cabecera suelta: dejarla arriba con espacio debajo para ver el contenido de la sección
      const spanW = Math.max(section.width || 400, 900);
      engine.zoomToBounds(section.x, section.y, section.x + spanW, section.y + spanW * 0.55, { padding: 90, maxZoom: 1.2 });
    }
    if (engine.onSelectionChange) engine.onSelectionChange([section.id]);
    renderFramesIndex();
  });

  document.addEventListener('click', (e) => {
    if (framesIndexPanel?.style.display !== 'flex') return;
    // composedPath: la lista se redibuja al hacer clic y el botón pulsado ya no está en el documento
    const path = e.composedPath();
    const inside = path.includes(framesIndexPanel) || path.includes(btnFramesIndexTrigger) || path.includes(canvasElement);
    if (!inside) closeFramesIndex();
  });

  // =========================================================
  // 3. COMENTARIOS Y PINES FLOTANTES (Pin interactivo)
  // =========================================================
  const commentPopover = document.getElementById('comment-popover');
  const commentAvatarChar = document.getElementById('comment-avatar-char');
  const commentAuthorName = document.getElementById('comment-author-name');
  const commentTimestamp = document.getElementById('comment-timestamp');
  const commentTextInput = document.getElementById('comment-text-input');
  const btnCommentResolve = document.getElementById('btn-comment-resolve');
  const btnCommentDelete = document.getElementById('btn-comment-delete');
  const btnCommentClose = document.getElementById('btn-comment-close');
  const btnCommentSave = document.getElementById('btn-comment-save');

  let activeCommentItem = null;

  function openCommentPopover(comment, screenX, screenY) {
    if (!commentPopover) return;
    activeCommentItem = comment;

    if (commentAvatarChar) {
      commentAvatarChar.textContent = (comment.author ? comment.author.charAt(0) : 'U').toUpperCase();
    }
    if (commentAuthorName) {
      commentAuthorName.textContent = comment.author || 'Usuario';
    }
    if (commentTimestamp) {
      commentTimestamp.textContent = comment.time || 'Ahora';
    }
    if (commentTextInput) {
      commentTextInput.value = comment.text || '';
    }
    if (btnCommentResolve) {
      btnCommentResolve.textContent = comment.resolved ? '↩ Reabrir' : '✓ Resolver';
      btnCommentResolve.title = comment.resolved ? 'Marcar como pendiente' : 'Marcar como resuelto';
    }

    const popW = 280;
    const popH = 170;
    const posX = Math.min(window.innerWidth - popW - 15, Math.max(15, screenX + 16));
    const posY = Math.min(window.innerHeight - popH - 15, Math.max(15, screenY - 20));

    commentPopover.style.left = `${posX}px`;
    commentPopover.style.top = `${posY}px`;
    commentPopover.style.display = 'flex';

    if (commentTextInput) {
      setTimeout(() => commentTextInput.focus(), 50);
    }
  }

  engine.onCommentClick = (comment, screenX, screenY) => {
    openCommentPopover(comment, screenX, screenY);
  };

  engine.onCommentCreated = (comment, screenX, screenY) => {
    openCommentPopover(comment, screenX, screenY);
  };

  btnCommentSave?.addEventListener('click', () => {
    if (!activeCommentItem) return;
    engine.saveSnapshot();
    activeCommentItem.text = commentTextInput ? commentTextInput.value : '';
    commentPopover.style.display = 'none';
    engine.render();
    autoSaveBoard();
  });

  btnCommentResolve?.addEventListener('click', () => {
    if (!activeCommentItem) return;
    engine.saveSnapshot();
    activeCommentItem.resolved = !activeCommentItem.resolved;
    commentPopover.style.display = 'none';
    engine.render();
    autoSaveBoard();
  });

  btnCommentDelete?.addEventListener('click', () => {
    if (!activeCommentItem) return;
    engine.saveSnapshot();
    engine.items = engine.items.filter(it => it.id !== activeCommentItem.id);
    engine.selectedItemIds.clear();
    commentPopover.style.display = 'none';
    engine.render();
    autoSaveBoard();
  });

  btnCommentClose?.addEventListener('click', () => {
    if (commentPopover) commentPopover.style.display = 'none';
  });

  // =========================================================
  // 4. EXPORTACIÓN HI-RES VECTORIAL / 4K A PNG
  // =========================================================
  const exportHiresModal = document.getElementById('export-hires-modal');
  const btnCloseExportModal = document.getElementById('btn-close-export-modal');
  const btnCancelExport = document.getElementById('btn-cancel-export');
  const btnConfirmExport = document.getElementById('btn-confirm-export');

  function openExportModal() {
    if (!exportHiresModal) return;
    if (propertiesBar) propertiesBar.classList.remove('visible');
    if (commentPopover) commentPopover.style.display = 'none';
    exportHiresModal.style.display = 'flex';

    // Deshabilitar radio de selección si no hay nada seleccionado
    const radioSelection = document.querySelector('input[name="export-scope"][value="selection"]');
    const radioAll = document.querySelector('input[name="export-scope"][value="all"]');
    if (radioSelection && radioAll) {
      if (engine.selectedItemIds.size === 0) {
        radioSelection.disabled = true;
        radioAll.checked = true;
      } else {
        radioSelection.disabled = false;
        radioSelection.checked = true;
      }
    }
  }

  function closeExportModal() {
    if (exportHiresModal) exportHiresModal.style.display = 'none';
  }

  // Selección visual de tarjetas de calidad
  document.querySelectorAll('.quality-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.quality-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      const radio = card.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    });
  });

  // Manejo reactivo de formato (PNG vs JPEG) y transparencia
  document.querySelectorAll('input[name="export-format"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const isJpeg = (radio.value === 'jpeg');
      const transparentLabel = document.getElementById('export-bg-transparent-label');
      const transparentRadio = document.querySelector('input[name="export-bg"][value="transparent"]');
      const boardRadio = document.querySelector('input[name="export-bg"][value="board"]');
      if (transparentLabel && transparentRadio) {
        if (isJpeg) {
          transparentLabel.style.opacity = '0.4';
          transparentLabel.style.pointerEvents = 'none';
          if (transparentRadio.checked && boardRadio) boardRadio.checked = true;
        } else {
          transparentLabel.style.opacity = '1';
          transparentLabel.style.pointerEvents = 'auto';
        }
      }
      if (btnConfirmExport) {
        btnConfirmExport.textContent = `Exportar ${radio.value.toUpperCase()}`;
      }
    });
  });

  btnCloseExportModal?.addEventListener('click', closeExportModal);
  btnCancelExport?.addEventListener('click', closeExportModal);

  btnConfirmExport?.addEventListener('click', async () => {
    const scaleRadio = document.querySelector('input[name="export-scale"]:checked');
    const scale = parseInt(scaleRadio?.value || '2', 10);

    const scopeRadio = document.querySelector('input[name="export-scope"]:checked');
    const scope = scopeRadio?.value || 'all';

    const formatRadio = document.querySelector('input[name="export-format"]:checked');
    const formatType = formatRadio?.value || 'png';
    const isJpeg = (formatType === 'jpeg');
    const mimeFormat = isJpeg ? 'image/jpeg' : 'image/png';
    const ext = isJpeg ? 'jpg' : 'png';

    const bgRadio = document.querySelector('input[name="export-bg"]:checked');
    let bgChoice = bgRadio?.value || 'board';
    let bgColor = 'board';
    if (bgChoice === 'white') bgColor = '#ffffff';
    else if (bgChoice === 'dark') bgColor = '#1e1f22';
    else if (bgChoice === 'transparent') bgColor = 'transparent';

    const titleClean = (boardTitleInput.value || 'tablero').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${titleClean}_${scale}x.${ext}`;

    const originalBtnText = btnConfirmExport.textContent;
    btnConfirmExport.textContent = 'Generando imagen...';
    btnConfirmExport.disabled = true;

    try {
      const res = await engine.exportBoardImage({
        selectionOnly: (scope === 'selection'),
        scale,
        backgroundColor: bgColor,
        format: mimeFormat,
        quality: 0.95
      });

      if (!res || res.error) {
        showDevToast(res?.error || 'Error al exportar imagen');
        return;
      }

      if (window.brainBoard && typeof window.brainBoard.exportImage === 'function') {
        const filters = isJpeg
          ? [{ name: 'Imagen JPEG (*.jpg; *.jpeg)', extensions: ['jpg', 'jpeg'] }, { name: 'Imagen PNG (*.png)', extensions: ['png'] }]
          : [{ name: 'Imagen PNG (*.png)', extensions: ['png'] }, { name: 'Imagen JPEG (*.jpg; *.jpeg)', extensions: ['jpg', 'jpeg'] }];

        const saveRes = await window.brainBoard.exportImage({
          defaultFilename: filename,
          dataUrl: res.dataUrl,
          filters
        });

        if (saveRes.canceled) {
          showDevToast('Exportación cancelada');
          return;
        }
        if (saveRes.error) {
          showDevToast('Error al guardar: ' + saveRes.error);
          return;
        }
        const savedName = saveRes.filePath ? saveRes.filePath.split(/[\\\/]/).pop() : filename;
        showDevToast(`Imagen guardada: ${savedName} (${res.width}×${res.height}px)`);
      } else {
        const a = document.createElement('a');
        a.href = res.dataUrl;
        a.download = filename;
        a.click();
        showDevToast(`Descargando imagen: ${filename} (${res.width}×${res.height}px)`);
      }
    } catch (err) {
      console.error('Error en exportación:', err);
      showDevToast('Error al exportar: ' + (err?.message || String(err)));
    } finally {
      btnConfirmExport.textContent = originalBtnText;
      btnConfirmExport.disabled = false;
      closeExportModal();
    }
  });

  // =========================================================================
  // CONTROLADOR DE PANTALLA DE INICIO (HOME DASHBOARD) & VISTA GENERAL
  // =========================================================================

  const homeScreen = document.getElementById('home-screen');
  const homeBoardsTbody = document.getElementById('home-boards-tbody');
  const homeCategoriesList = document.getElementById('home-categories-list');
  const homeCountAll = document.getElementById('home-count-all');
  const homeNavAll = document.getElementById('home-nav-all');
  const homeViewTitle = document.getElementById('home-view-title');
  const homeViewSubtitle = document.getElementById('home-view-subtitle');
  const inputHomeSearch = document.getElementById('input-home-search');
  const btnHomeNewBoard = document.getElementById('btn-home-new-board');
  const btnHomeCreateBoardTop = document.getElementById('btn-home-create-board-top');
  const btnHomeAddCategory = document.getElementById('btn-home-add-category');
  const btnHomeImport = document.getElementById('btn-home-import');
  const btnHomeBackup = document.getElementById('btn-home-backup');
  const btnTabHome = document.getElementById('btn-tab-home');
  const btnBrandHome = document.getElementById('btn-brand-home');
  const homeRowOptionsMenu = document.getElementById('home-row-options-menu');

  // Modales de la Pantalla de Inicio
  const renameBoardModal = document.getElementById('rename-board-modal');
  const inputRenameBoardTitle = document.getElementById('input-rename-board-title');
  const btnCloseRenameModal = document.getElementById('btn-close-rename-modal');
  const btnCancelRename = document.getElementById('btn-cancel-rename');
  const btnConfirmRename = document.getElementById('btn-confirm-rename');

  const changeThumbnailModal = document.getElementById('change-thumbnail-modal');
  const thumbModalPreview = document.getElementById('thumb-modal-preview');
  const btnUploadThumbImage = document.getElementById('btn-upload-thumb-image');
  const inputThumbFile = document.getElementById('input-thumb-file');
  const btnResetThumb = document.getElementById('btn-reset-thumb');
  const thumbIconsGrid = document.getElementById('thumb-icons-grid');
  const btnCloseThumbModal = document.getElementById('btn-close-thumb-modal');
  const btnCancelThumb = document.getElementById('btn-cancel-thumb');
  const btnConfirmThumb = document.getElementById('btn-confirm-thumb');

  const moveCategoryModal = document.getElementById('move-category-modal');
  const moveCatOptionsList = document.getElementById('move-cat-options-list');
  const inputInlineNewCat = document.getElementById('input-inline-new-cat');
  const btnInlineAddCat = document.getElementById('btn-inline-add-cat');
  const btnCloseMoveCatModal = document.getElementById('btn-close-move-cat-modal');
  const btnCancelMoveCat = document.getElementById('btn-cancel-move-cat');
  const btnConfirmMoveCat = document.getElementById('btn-confirm-move-cat');

  const newCategoryModal = document.getElementById('new-category-modal');
  const inputNewCatName = document.getElementById('input-new-cat-name');
  const btnCloseNewCatModal = document.getElementById('btn-close-new-cat-modal');
  const btnCancelNewCat = document.getElementById('btn-cancel-new-cat');
  const btnConfirmNewCat = document.getElementById('btn-confirm-new-cat');

  // Opciones de menú contextual de fila
  const homeOptRename = document.getElementById('home-opt-rename');
  const homeOptThumbnail = document.getElementById('home-opt-thumbnail');
  const homeOptExportHires = document.getElementById('home-opt-export-hires');
  const homeOptExportRtb = document.getElementById('home-opt-export-rtb');
  const homeOptExportJson = document.getElementById('home-opt-export-json');
  const homeOptMoveCat = document.getElementById('home-opt-move-cat');
  const homeOptDelete = document.getElementById('home-opt-delete');

  const QUICK_THUMB_ICONS = ['⚡', '📊', '🗑️', 'Ⓜ️', '🪐', '🚀', '💃', '🎨', '💻', '🧠', '📁', '📐', '📝', '🎯', '💡', '💎'];

  let currentCategoryFilter = 'all';
  let homeSearchQuery = '';
  let activeRowActionBoardId = null;
  let activeRowActionButton = null;
  let boardPendingRename = null;
  let boardPendingThumbnailEdit = null;
  let tempSelectedThumbnail = null;
  let tempSelectedIcon = null;
  let boardPendingCategoryMove = null;
  let tempTargetCategory = null;

  // Exportar 4K reutilizando motor
  async function exportBoardHiResById(boardId, scale = 4) {
    const b = workspaceBoards.find(x => x.id === boardId);
    const titleClean = (b?.title || 'tablero').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${titleClean}_4K.png`;

    let items = null;
    if (currentActiveBoardId === boardId && engine.items && engine.items.length > 0) {
      items = engine.items;
    } else {
      const saved = await idbLoadBoard(boardId);
      if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
        items = saved.items;
      } else {
        const seedData = await fetchBoardSeedData(boardId);
        if (seedData) {
          items = (seedData.items && Array.isArray(seedData.items)) ? seedData.items : convertMiroToBrainBoard(seedData);
        }
      }
    }

    if (!items || items.length === 0) {
      alert(`El tablero "${b?.title || boardId}" no contiene elementos para exportar.`);
      return;
    }

    const prevItems = engine.items;
    const prevActive = currentActiveBoardId;
    try {
      engine.items = items;
      await engine.exportHiRes({ scale, filename });
    } catch (err) {
      console.error('Error al exportar 4K:', err);
    } finally {
      engine.items = prevItems;
      currentActiveBoardId = prevActive;
    }
  }

  // Exportar JSON reutilizando función
  async function exportBoardJsonById(boardId) {
    const b = workspaceBoards.find(x => x.id === boardId);
    const title = b?.title || 'Tablero';
    let dataToExport = null;

    if (currentActiveBoardId === boardId && engine.items && engine.items.length > 0) {
      const cleanItems = engine.getCleanItems ? engine.getCleanItems() : engine.items;
      dataToExport = {
        name: title,
        updatedAt: new Date().toISOString(),
        items: cleanItems
      };
    } else {
      const saved = await idbLoadBoard(boardId);
      if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
        dataToExport = {
          name: saved.name || title,
          updatedAt: saved.updatedAt || new Date().toISOString(),
          items: saved.items
        };
      } else {
        const seedData = await fetchBoardSeedData(boardId);
        if (seedData) {
          dataToExport = seedData;
        }
      }

      if (!dataToExport) {
        dataToExport = {
          name: title,
          updatedAt: new Date().toISOString(),
          items: []
        };
      }
    }

    const jsonStr = JSON.stringify(dataToExport, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = title.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function showHomeScreen() {
    clearTimeout(saveTimeout);
    if (currentActiveBoardId && engine.items && engine.items.length > 0) {
      autoSaveBoardImmediately(currentActiveBoardId);
      const activeB = workspaceBoards.find(it => it.id === currentActiveBoardId);
      if (activeB) {
        activeB.lastOpenedAt = Date.now();
        activeB.lastOpened = formatLastOpened(activeB.lastOpenedAt);
        saveWorkspaceBoards();
      }
    }
    closeHomeRowOptionsMenu();
    boardOptionsMenu?.classList.remove('visible');
    devOptionsMenu?.classList.remove('visible');
    boardControllerDrawer?.classList.remove('open');
    assetsDrawer?.classList.remove('visible');
    closeFramesIndex();
    closeSearchBar();
    engine.clearHoverDateTooltip();
    // Al volver al inicio se ve la lista de tableros, no la papelera
    if (currentCategoryFilter === TRASH_VIEW) currentCategoryFilter = 'all';
    if (homeScreen) homeScreen.style.display = 'flex';

    // Ocultar barras de herramientas exclusivas del lienzo/tableros
    const topBar = document.getElementById('top-bar');
    const leftToolbar = document.getElementById('left-toolbar');
    const zoomControls = document.getElementById('zoom-controls');
    const tabsBar = document.getElementById('tabs-bar');
    const minimapContainer = document.getElementById('minimap-container');
    const btnShowMinimap = document.getElementById('btn-show-minimap');
    const propertiesBar = document.getElementById('properties-bar');
    const floatingItemUrlBadge = document.getElementById('floating-item-url-badge');

    if (topBar) topBar.style.display = 'none';
    if (leftToolbar) leftToolbar.style.display = 'none';
    if (zoomControls) zoomControls.style.display = 'none';
    if (tabsBar) tabsBar.style.display = 'none';
    if (minimapContainer) minimapContainer.style.display = 'none';
    if (btnShowMinimap) btnShowMinimap.style.display = 'none';
    if (propertiesBar) propertiesBar.classList.remove('visible');
    if (floatingItemUrlBadge) floatingItemUrlBadge.style.display = 'none';

    renderHomeScreen();
  }
  window.showHomeScreen = showHomeScreen;

  function hideHomeScreen() {
    closeHomeRowOptionsMenu();
    if (homeScreen) homeScreen.style.display = 'none';

    // Mostrar barras de herramientas en la vista del tablero
    const topBar = document.getElementById('top-bar');
    const leftToolbar = document.getElementById('left-toolbar');
    const zoomControls = document.getElementById('zoom-controls');
    const tabsBar = document.getElementById('tabs-bar');
    if (topBar) topBar.style.display = 'flex';
    if (leftToolbar) leftToolbar.style.display = 'flex';
    if (zoomControls) zoomControls.style.display = 'flex';
    if (tabsBar) tabsBar.style.display = 'flex';

    setTimeout(() => {
      engine.initCanvasSize();
      engine.render();
    }, 50);
  }
  window.hideHomeScreen = hideHomeScreen;

  async function openBoardFromHome(boardId) {
    if (!boardId) return;
    const b = workspaceBoards.find(it => it.id === boardId);
    if (b) {
      b.lastOpenedAt = Date.now();
      b.lastOpened = formatLastOpened(b.lastOpenedAt);
      saveWorkspaceBoards();
    }
    hideHomeScreen();
    await openBoardTab(boardId);
  }

  function renderHomeScreen() {
    if (!homeBoardsTbody) return;
    homeBoardsTbody.innerHTML = '';

    if (homeCountAll) {
      homeCountAll.textContent = workspaceBoards.length;
    }

    renderHomeCategories();
    renderDrawerCategories();

    const isTrashView = currentCategoryFilter === TRASH_VIEW;
    const thOpened = document.querySelector('.home-boards-table thead th.th-opened');
    if (thOpened) thOpened.textContent = isTrashView ? 'Eliminado' : 'Abierto por última vez';
    document.getElementById('btn-home-trash')?.classList.toggle('active', isTrashView);
    updateTrashCountBadge();
    if (isTrashView) {
      const btnHomeSearchContentTrash = document.getElementById('btn-home-search-content');
      if (btnHomeSearchContentTrash) btnHomeSearchContentTrash.style.display = 'none';
      renderHomeTrashView();
      return;
    }

    let filtered = workspaceBoards.filter(b => {
      if (currentCategoryFilter !== 'all' && (b.category || 'Random') !== currentCategoryFilter) {
        return false;
      }

      if (homeSearchQuery) {
        const tokens = getSearchTokens(homeSearchQuery);
        if (!matchesSearchTokens(normalizeSearchText(`${b.title || ''} ${b.category || ''}`), tokens)) return false;
      }

      return true;
    });

    const btnHomeSearchContent = document.getElementById('btn-home-search-content');
    if (btnHomeSearchContent) {
      btnHomeSearchContent.style.display = homeSearchQuery ? 'flex' : 'none';
      const label = document.getElementById('home-search-content-label');
      if (label) label.textContent = `Buscar «${homeSearchQuery}» dentro de todos los tableros`;
    }

    // Ordenar de más reciente a menos reciente por fecha de última apertura
    filtered.sort((a, b) => {
      const timeA = typeof a.lastOpenedAt === 'number' ? a.lastOpenedAt : (a.updatedAt ? new Date(a.updatedAt).getTime() : 0);
      const timeB = typeof b.lastOpenedAt === 'number' ? b.lastOpenedAt : (b.updatedAt ? new Date(b.updatedAt).getTime() : 0);
      return timeB - timeA;
    });

    if (homeViewTitle) {
      if (currentCategoryFilter === 'all') {
        homeViewTitle.textContent = homeSearchQuery ? `Resultados de búsqueda` : 'Todos los tableros';
      } else {
        homeViewTitle.textContent = currentCategoryFilter;
      }
    }
    if (homeViewSubtitle) {
      homeViewSubtitle.textContent = `${filtered.length} ${filtered.length === 1 ? 'tablero' : 'tableros'}`;
    }

    if (filtered.length === 0) {
      const emptyRow = document.createElement('tr');
      emptyRow.innerHTML = `
        <td colspan="4" style="text-align: center; padding: 48px 16px; color: #94a3b8; font-size: 14px;">
          No se encontraron tableros en esta categoría.
        </td>
      `;
      homeBoardsTbody.appendChild(emptyRow);
      return;
    }

    filtered.forEach(board => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-board-id', board.id);

      let thumbHtml = '';
      const isWelcome = board.id === 'ejemplo' || board.id === 'bienvenida' || (board.title && (board.title.toLowerCase().includes('bienvenida') || board.title.toLowerCase() === 'ejemplo'));
      if (board.thumbnail) {
        thumbHtml = `<div class="board-table-thumb"><img src="${escapeHtmlText(resolveImageSrc(board.thumbnail))}" class="board-table-thumb-img" alt="${escapeHtmlText(board.title)}" /></div>`;
      } else if (isWelcome) {
        thumbHtml = `<div class="board-table-thumb" style="display:flex;align-items:center;justify-content:center;background:rgba(59,130,246,0.12);padding:4px;">${BRAIN_LOGO_SVG}</div>`;
      } else if (board.icon === 'code' || board.id === 'dev_ai') {
        thumbHtml = `<div class="board-table-thumb thumb-code"><span class="thumb-code-brackets">&lt;/&gt;</span></div>`;
      } else {
        thumbHtml = `<div class="board-table-thumb thumb-emoji">${escapeHtmlText(board.icon || '📋')}</div>`;
      }

      tr.innerHTML = `
        <td class="td-name">
          <div class="board-cell-name">
            ${thumbHtml}
            <div class="board-table-info">
              <span class="board-table-title">${escapeHtmlText(board.title)}</span>
            </div>
          </div>
        </td>
        <td class="td-space">
          <span class="board-table-space">${board.category || 'Random'}</span>
        </td>
        <td class="td-opened">
          <span class="board-table-opened">${formatLastOpened(board.lastOpenedAt || board.lastOpened)}</span>
        </td>
        <td class="td-actions">
          <button class="btn-board-row-options" data-board-id="${board.id}" title="Opciones">⋮</button>
        </td>
      `;

      tr.addEventListener('click', (e) => {
        if (e.target.closest('.btn-board-row-options')) return;
        openBoardFromHome(board.id);
      });

      const optBtn = tr.querySelector('.btn-board-row-options');
      if (optBtn) {
        optBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openHomeRowOptionsMenu(board.id, optBtn);
        });
      }

      homeBoardsTbody.appendChild(tr);
    });
  }

  function renderHomeTrashView() {
    const tokens = getSearchTokens(homeSearchQuery);
    const list = boardsTrash
      .filter(t => tokens.length === 0 || matchesSearchTokens(normalizeSearchText(`${t.title || ''} ${t.category || ''}`), tokens))
      .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));

    if (homeViewTitle) homeViewTitle.textContent = 'Papelera';
    if (homeViewSubtitle) {
      homeViewSubtitle.textContent = `${list.length} ${list.length === 1 ? 'tablero' : 'tableros'} · se borran definitivamente a los ${TRASH_RETENTION_DAYS} días`;
    }

    if (list.length === 0) {
      const emptyRow = document.createElement('tr');
      emptyRow.className = 'home-trash-empty-row';
      emptyRow.innerHTML = `
        <td colspan="4" style="text-align: center; padding: 48px 16px; color: #94a3b8; font-size: 14px;">
          ${boardsTrash.length === 0 ? 'La papelera está vacía.' : 'Ningún tablero de la papelera coincide con la búsqueda.'}
        </td>
      `;
      homeBoardsTbody.appendChild(emptyRow);
      return;
    }

    list.forEach(entry => {
      const tr = document.createElement('tr');
      tr.className = 'home-trash-row';
      const daysLeft = getTrashDaysLeft(entry);
      const thumbHtml = entry.thumbnail
        ? `<div class="board-table-thumb"><img src="${resolveImageSrc(entry.thumbnail)}" class="board-table-thumb-img" alt="" /></div>`
        : `<div class="board-table-thumb thumb-emoji">${escapeHtmlText(entry.icon || '📋')}</div>`;
      tr.innerHTML = `
        <td class="td-name">
          <div class="board-cell-name">
            ${thumbHtml}
            <div class="board-table-info">
              <span class="board-table-title">${escapeHtmlText(entry.title || entry.id)}</span>
            </div>
          </div>
        </td>
        <td class="td-space">
          <span class="board-table-space">${escapeHtmlText(entry.category || 'Random')}</span>
        </td>
        <td class="td-opened">
          <span class="board-table-opened">${formatLastOpened(entry.deletedAt)} · ${daysLeft === 1 ? 'queda 1 día' : `quedan ${daysLeft} días`}</span>
        </td>
        <td class="td-actions">
          <div class="trash-row-actions">
            <button type="button" class="btn-trash-restore" title="Devolver el tablero al inicio">Restaurar</button>
            <button type="button" class="btn-trash-delete" title="Borrar definitivamente">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      `;
      tr.querySelector('.btn-trash-restore')?.addEventListener('click', (e) => {
        e.stopPropagation();
        restoreBoardFromTrash(entry.id);
      });
      tr.querySelector('.btn-trash-delete')?.addEventListener('click', (e) => {
        e.stopPropagation();
        confirmDeleteBoardForever(entry.id);
      });
      homeBoardsTbody.appendChild(tr);
    });
  }

  function renderHomeCategories() {
    if (!homeCategoriesList) return;
    homeCategoriesList.innerHTML = '';

    if (homeNavAll) {
      homeNavAll.classList.toggle('active', currentCategoryFilter === 'all');
    }

    // Carpeta "Todos" para ver todos los tableros
    const totalCount = workspaceBoards.length;
    const isAllActive = currentCategoryFilter === 'all';
    const allItem = document.createElement('div');
    allItem.className = 'home-category-item' + (isAllActive ? ' active' : '');
    allItem.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      <span class="home-category-name" style="font-weight: 600;">Todos</span>
      <span class="home-nav-count">${totalCount}</span>
    `;
    allItem.addEventListener('click', () => {
      currentCategoryFilter = 'all';
      renderHomeScreen();
    });
    homeCategoriesList.appendChild(allItem);

    workspaceCategories.forEach(cat => {
      const count = workspaceBoards.filter(b => (b.category || 'Random') === cat).length;
      const item = document.createElement('div');
      item.className = 'home-category-item' + (currentCategoryFilter === cat ? ' active' : '');
      item.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
        <span class="home-category-name">${cat}</span>
        <span class="home-nav-count">${count}</span>
      `;

      item.addEventListener('click', () => {
        currentCategoryFilter = cat;
        renderHomeScreen();
      });

      homeCategoriesList.appendChild(item);
    });
  }

  function openHomeRowOptionsMenu(boardId, btnEl) {
    if (!homeRowOptionsMenu) return;

    if (activeRowActionBoardId === boardId && homeRowOptionsMenu.style.display === 'block') {
      closeHomeRowOptionsMenu();
      return;
    }

    if (activeRowActionButton) {
      activeRowActionButton.classList.remove('active');
    }

    activeRowActionBoardId = boardId;
    activeRowActionButton = btnEl;
    btnEl.classList.add('active');

    const rect = btnEl.getBoundingClientRect();
    const menuWidth = 220;
    const menuHeight = 240;

    let left = rect.right - menuWidth;
    let top = rect.bottom + 4;

    if (top + menuHeight > window.innerHeight) {
      top = rect.top - menuHeight - 4;
    }
    if (left < 10) left = 10;

    homeRowOptionsMenu.style.left = `${left}px`;
    homeRowOptionsMenu.style.top = `${top}px`;
    homeRowOptionsMenu.style.display = 'block';
  }

  function closeHomeRowOptionsMenu() {
    if (activeRowActionButton) {
      activeRowActionButton.classList.remove('active');
      activeRowActionButton = null;
    }
    activeRowActionBoardId = null;
    if (homeRowOptionsMenu) {
      homeRowOptionsMenu.style.display = 'none';
    }
  }

  window.addEventListener('click', (e) => {
    if (homeRowOptionsMenu && homeRowOptionsMenu.style.display === 'block') {
      if (!homeRowOptionsMenu.contains(e.target) && !e.target.closest('.btn-board-row-options')) {
        closeHomeRowOptionsMenu();
      }
    }
  });

  // --- Opciones de la Fila ---

  // 1. Cambiar nombre
  homeOptRename?.addEventListener('click', () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    if (!boardId) return;

    const b = workspaceBoards.find(x => x.id === boardId);
    if (!b) return;

    boardPendingRename = boardId;
    if (inputRenameBoardTitle) {
      inputRenameBoardTitle.value = b.title || '';
    }
    if (renameBoardModal) {
      renameBoardModal.style.display = 'flex';
      setTimeout(() => inputRenameBoardTitle?.focus(), 50);
    }
  });

  function closeRenameModal() {
    boardPendingRename = null;
    if (renameBoardModal) renameBoardModal.style.display = 'none';
  }
  btnCloseRenameModal?.addEventListener('click', closeRenameModal);
  btnCancelRename?.addEventListener('click', closeRenameModal);
  renameBoardModal?.addEventListener('click', (e) => {
    if (e.target === renameBoardModal) closeRenameModal();
  });

  async function executeRenameBoard() {
    if (!boardPendingRename) return;
    const newName = inputRenameBoardTitle?.value?.trim();
    if (!newName) return;

    const b = workspaceBoards.find(x => x.id === boardPendingRename);
    if (b) {
      b.title = newName;
      saveWorkspaceBoards();
    }

    try {
      const saved = await idbLoadBoard(boardPendingRename);
      if (saved) {
        saved.name = newName;
        await idbSaveBoard(boardPendingRename, saved);
      }
    } catch (e) {}

    if (currentActiveBoardId === boardPendingRename && boardTitleInput) {
      boardTitleInput.value = newName;
      fitBoardTitleWidth();
    }

    renderTabs();
    renderDrawerBoards();
    renderHomeScreen();
    closeRenameModal();
  }
  btnConfirmRename?.addEventListener('click', executeRenameBoard);
  inputRenameBoardTitle?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') executeRenameBoard();
    if (e.key === 'Escape') closeRenameModal();
  });

  function openChangeThumbnailModal(boardId) {
    if (!boardId) return;
    const b = workspaceBoards.find(x => x.id === boardId);
    if (!b) return;

    boardPendingThumbnailEdit = boardId;
    tempSelectedThumbnail = b.thumbnail || null;
    tempSelectedIcon = b.icon || '📋';

    updateThumbModalPreview();
    renderThumbModalIconsGrid();

    if (changeThumbnailModal) {
      changeThumbnailModal.style.display = 'flex';
    }
  }
  window.openChangeThumbnailModal = openChangeThumbnailModal;

  // 2. Cambiar miniatura desde menú de fila de Inicio
  homeOptThumbnail?.addEventListener('click', () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    openChangeThumbnailModal(boardId);
  });

  function updateThumbModalPreview() {
    if (!thumbModalPreview) return;
    if (tempSelectedThumbnail) {
      thumbModalPreview.innerHTML = `<img src="${resolveImageSrc(tempSelectedThumbnail)}" style="width:100%;height:100%;object-fit:cover;" />`;
    } else if (tempSelectedIcon === 'code') {
      thumbModalPreview.innerHTML = `<div class="thumb-code" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;"><span class="thumb-code-brackets">&lt;/&gt;</span></div>`;
    } else {
      thumbModalPreview.innerHTML = tempSelectedIcon || '📋';
    }
  }

  function renderThumbModalIconsGrid() {
    if (!thumbIconsGrid) return;
    thumbIconsGrid.innerHTML = '';
    QUICK_THUMB_ICONS.forEach(icon => {
      const btn = document.createElement('div');
      btn.className = 'thumb-icon-choice' + (!tempSelectedThumbnail && tempSelectedIcon === icon ? ' selected' : '');
      btn.textContent = icon;
      btn.addEventListener('click', () => {
        tempSelectedThumbnail = null;
        tempSelectedIcon = icon;
        updateThumbModalPreview();
        renderThumbModalIconsGrid();
      });
      thumbIconsGrid.appendChild(btn);
    });
  }

  btnUploadThumbImage?.addEventListener('click', () => {
    inputThumbFile?.click();
  });

  inputThumbFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      tempSelectedThumbnail = evt.target.result;
      updateThumbModalPreview();
      renderThumbModalIconsGrid();
    };
    reader.readAsDataURL(file);
  });

  btnResetThumb?.addEventListener('click', () => {
    tempSelectedThumbnail = null;
    const b = workspaceBoards.find(x => x.id === boardPendingThumbnailEdit);
    tempSelectedIcon = (b?.id === 'dev_ai') ? 'code' : '📋';
    updateThumbModalPreview();
    renderThumbModalIconsGrid();
  });

  function closeThumbModal() {
    boardPendingThumbnailEdit = null;
    tempSelectedThumbnail = null;
    tempSelectedIcon = null;
    if (changeThumbnailModal) changeThumbnailModal.style.display = 'none';
  }
  btnCloseThumbModal?.addEventListener('click', closeThumbModal);
  btnCancelThumb?.addEventListener('click', closeThumbModal);
  changeThumbnailModal?.addEventListener('click', (e) => {
    if (e.target === changeThumbnailModal) closeThumbModal();
  });

  btnConfirmThumb?.addEventListener('click', () => {
    if (!boardPendingThumbnailEdit) return;
    const targetBoardId = boardPendingThumbnailEdit;
    const b = workspaceBoards.find(x => x.id === targetBoardId);
    if (b) {
      b.thumbnail = tempSelectedThumbnail;
      b.icon = tempSelectedIcon || '📋';
      saveWorkspaceBoards();
    }
    renderTabs();
    renderDrawerBoards();
    renderHomeScreen();
    if (targetBoardId === currentActiveBoardId) {
      updateBoardThumbnailMini(currentActiveBoardId);
      autoSaveBoardImmediately(currentActiveBoardId);
    } else {
      idbLoadBoard(targetBoardId).then(saved => {
        if (saved) {
          saved.thumbnail = tempSelectedThumbnail;
          saved.icon = tempSelectedIcon || '📋';
          idbSaveBoard(targetBoardId, saved);
          saveBoardToDisk(targetBoardId, saved);
        }
      });
    }
    closeThumbModal();
  });

  // 3. Exportar 4K
  homeOptExportHires?.addEventListener('click', async () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    if (!boardId) return;
    await exportBoardHiResById(boardId, 4);
  });

  // Exportar RTB (con imágenes)
  homeOptExportRtb?.addEventListener('click', async () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    if (!boardId) return;
    await exportBoardToRTB(boardId);
  });

  // 4. Exportar JSON
  homeOptExportJson?.addEventListener('click', async () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    if (!boardId) return;
    await exportBoardJsonById(boardId);
  });

  // 5. Mover de categoría
  homeOptMoveCat?.addEventListener('click', () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    if (!boardId) return;

    const b = workspaceBoards.find(x => x.id === boardId);
    if (!b) return;

    boardPendingCategoryMove = boardId;
    tempTargetCategory = b.category || 'Random';
    renderMoveCategoryOptions();

    if (moveCategoryModal) moveCategoryModal.style.display = 'flex';
  });

  function renderMoveCategoryOptions() {
    if (!moveCatOptionsList) return;
    moveCatOptionsList.innerHTML = '';
    workspaceCategories.forEach(cat => {
      const item = document.createElement('div');
      item.className = 'move-cat-option-item' + (tempTargetCategory === cat ? ' selected' : '');
      item.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
        <span style="flex:1;">${cat}</span>
        ${tempTargetCategory === cat ? '<span class="move-cat-check" style="color:#2563eb;font-weight:700;">✓</span>' : ''}
      `;
      item.addEventListener('click', () => {
        tempTargetCategory = cat;
        renderMoveCategoryOptions();
      });
      moveCatOptionsList.appendChild(item);
    });
  }

  btnInlineAddCat?.addEventListener('click', () => {
    const name = inputInlineNewCat?.value?.trim();
    if (!name) return;
    if (!workspaceCategories.includes(name)) {
      workspaceCategories.push(name);
      saveCategories();
    }
    tempTargetCategory = name;
    if (inputInlineNewCat) inputInlineNewCat.value = '';
    renderMoveCategoryOptions();
  });

  function closeMoveCatModal() {
    boardPendingCategoryMove = null;
    tempTargetCategory = null;
    if (moveCategoryModal) moveCategoryModal.style.display = 'none';
  }
  btnCloseMoveCatModal?.addEventListener('click', closeMoveCatModal);
  btnCancelMoveCat?.addEventListener('click', closeMoveCatModal);
  moveCategoryModal?.addEventListener('click', (e) => {
    if (e.target === moveCategoryModal) closeMoveCatModal();
  });

  btnConfirmMoveCat?.addEventListener('click', () => {
    if (!boardPendingCategoryMove || !tempTargetCategory) return;
    const b = workspaceBoards.find(x => x.id === boardPendingCategoryMove);
    if (b) {
      b.category = tempTargetCategory;
      saveWorkspaceBoards();
    }
    renderHomeScreen();
    closeMoveCatModal();
  });


  // 6. Eliminar
  homeOptDelete?.addEventListener('click', () => {
    const boardId = activeRowActionBoardId;
    closeHomeRowOptionsMenu();
    if (!boardId) return;
    openDeleteBoardModal(boardId);
  });

  // Crear nueva categoría
  btnHomeAddCategory?.addEventListener('click', () => {
    if (newCategoryModal) {
      if (inputNewCatName) inputNewCatName.value = '';
      newCategoryModal.style.display = 'flex';
      setTimeout(() => inputNewCatName?.focus(), 50);
    }
  });

  function closeNewCatModal() {
    if (newCategoryModal) newCategoryModal.style.display = 'none';
  }
  btnCloseNewCatModal?.addEventListener('click', closeNewCatModal);
  btnCancelNewCat?.addEventListener('click', closeNewCatModal);
  newCategoryModal?.addEventListener('click', (e) => {
    if (e.target === newCategoryModal) closeNewCatModal();
  });

  function executeCreateCategory() {
    const name = inputNewCatName?.value?.trim();
    if (!name) return;
    if (!workspaceCategories.includes(name)) {
      workspaceCategories.push(name);
      saveCategories();
    }
    const hs = document.getElementById('home-screen');
    if (hs?.classList.contains('home-categories-collapsed')) {
      hs.classList.remove('home-categories-collapsed');
      try { localStorage.setItem('brainboard_home_cat_collapsed', 'false'); } catch (e) {}
    }
    if (boardControllerDrawer?.classList.contains('drawer-categories-collapsed')) {
      boardControllerDrawer.classList.remove('drawer-categories-collapsed');
      try { localStorage.setItem('brainboard_drawer_cat_collapsed', 'false'); } catch (e) {}
    }
    currentCategoryFilter = name;
    renderHomeScreen();
    renderDrawerCategories();
    renderDrawerBoards();
    closeNewCatModal();
  }
  btnConfirmNewCat?.addEventListener('click', executeCreateCategory);
  inputNewCatName?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') executeCreateCategory();
    if (e.key === 'Escape') closeNewCatModal();
  });

  // Eventos de barra lateral y cabecera en Inicio
  homeNavAll?.addEventListener('click', () => {
    currentCategoryFilter = 'all';
    renderHomeScreen();
  });

  inputHomeSearch?.addEventListener('input', (e) => {
    homeSearchQuery = e.target.value.trim();
    renderHomeScreen();
  });

  // Enter en el buscador de inicio busca el texto dentro del contenido de todos los tableros
  inputHomeSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && inputHomeSearch.value.trim()) {
      e.preventDefault();
      openGlobalSearch(inputHomeSearch.value.trim());
    }
  });

  document.getElementById('btn-home-search-content')?.addEventListener('click', () => {
    openGlobalSearch(homeSearchQuery || '');
  });

  // «Nuevo tablero»: ventana con nombre y tipo (personal o de equipo) y la opción de unirse a uno
  btnHomeNewBoard?.addEventListener('click', () => openNewBoardModal());
  btnHomeCreateBoardTop?.addEventListener('click', () => openNewBoardModal());

  btnHomeImport?.addEventListener('click', () => {
    triggerImportBoard();
  });

  btnHomeBackup?.addEventListener('click', () => {
    exportAllBoardsBackup();
  });

  // Modal de Novedades de la Versión (What's New)
  const whatsNewModal = document.getElementById('whats-new-modal');
  const btnCloseWhatsNew = document.getElementById('btn-close-whats-new');
  const btnConfirmWhatsNew = document.getElementById('btn-confirm-whats-new');
  const btnHomeWhatsNew = document.getElementById('btn-home-whats-new');
  const badgeVersion = document.getElementById('badge-version');

  function openWhatsNewModal() {
    if (whatsNewModal) whatsNewModal.style.display = 'flex';
  }

  let activeAppVersion = '1.0.4';

  async function syncAppVersion() {
    try {
      if (window.brainBoard && typeof window.brainBoard.getAppVersion === 'function') {
        const v = await window.brainBoard.getAppVersion();
        if (v) activeAppVersion = v;
      }
    } catch (e) {}
    if (badgeVersion) badgeVersion.textContent = `v${activeAppVersion}`;
    const badgeModal = document.getElementById('whats-new-version-badge');
    if (badgeModal) badgeModal.textContent = `Versión ${activeAppVersion}`;
    const btnHomeWnText = btnHomeWhatsNew?.querySelector('span');
    if (btnHomeWnText) btnHomeWnText.textContent = `Novedades v${activeAppVersion}`;
  }

  function closeWhatsNewModal() {
    if (whatsNewModal) whatsNewModal.style.display = 'none';
    try {
      localStorage.setItem('brainboard_seen_version', activeAppVersion);
    } catch (e) {}
  }

  btnCloseWhatsNew?.addEventListener('click', closeWhatsNewModal);
  btnConfirmWhatsNew?.addEventListener('click', closeWhatsNewModal);
  btnHomeWhatsNew?.addEventListener('click', openWhatsNewModal);
  badgeVersion?.addEventListener('click', openWhatsNewModal);

  whatsNewModal?.addEventListener('click', (e) => {
    if (e.target === whatsNewModal) closeWhatsNewModal();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && whatsNewModal?.style.display === 'flex') {
      closeWhatsNewModal();
    }
  });

  // Comprobar versión y mostrar automáticamente el modal de novedades tras actualizar
  syncAppVersion().then(() => {
    try {
      const seenVersion = localStorage.getItem('brainboard_seen_version');
      if (seenVersion !== activeAppVersion) {
        setTimeout(() => {
          openWhatsNewModal();
        }, 350);
      }
    } catch (e) {}
  });

  // Navegación hacia la pantalla de inicio
  btnTabHome?.addEventListener('click', () => {
    showHomeScreen();
  });

  btnBrandHome?.addEventListener('click', () => {
    showHomeScreen();
  });

  // "Vista general" en el drawer lateral también lleva a Inicio
  document.querySelector('.drawer-nav-row')?.addEventListener('click', () => {
    boardControllerDrawer?.classList.remove('open');
    showHomeScreen();
  });

  // =========================================================================
  // 1. TOOLTIP HOVER 2 SEGUNDOS & MAPA VISUAL DE FRESCURA / FECHAS
  // =========================================================================
  const hoverDateTooltip = document.getElementById('item-hover-date-tooltip');
  const hoverDateDot = document.getElementById('hover-date-dot');
  const hoverDateRelative = document.getElementById('hover-date-relative');
  const hoverDateTier = document.getElementById('hover-date-tier');
  const hoverDateExact = document.getElementById('hover-date-exact');

  const btnToggleFreshnessMap = document.getElementById('btn-toggle-freshness-map');
  const freshnessMapBar = document.getElementById('freshness-map-bar');
  const btnCloseFreshnessMap = document.getElementById('btn-close-freshness-map');

  engine.onItemHoverDate = (item, screenX, screenY, info) => {
    if (!hoverDateTooltip) return;
    if (!item || !info) {
      hoverDateTooltip.style.display = 'none';
      return;
    }
    if (hoverDateDot) hoverDateDot.style.background = info.color || '#10b981';
    if (hoverDateRelative) {
      hoverDateRelative.textContent = info.isReviewed
        ? `Revisado ${info.reviewRelativeText.toLowerCase()}`
        : (info.relativeText || 'Reciente');
    }
    if (hoverDateTier) {
      hoverDateTier.textContent = info.tierLabel || 'Actual';
      hoverDateTier.style.borderColor = info.color || '#10b981';
    }
    if (hoverDateExact) {
      hoverDateExact.textContent = `Colocado el ${info.formattedDateTime}`;
    }
    const hoverReviewedRow = document.getElementById('hover-date-reviewed-row');
    const hoverReviewed = document.getElementById('hover-date-reviewed');
    if (hoverReviewedRow) hoverReviewedRow.style.display = info.isReviewed ? 'flex' : 'none';
    if (hoverReviewed && info.isReviewed) hoverReviewed.textContent = `Revisado el ${info.reviewedFormattedDateTime}`;

    hoverDateTooltip.style.display = 'flex';
    const pad = 16;
    let left = screenX + 14;
    let top = screenY + 16;
    const rect = hoverDateTooltip.getBoundingClientRect();
    if (left + (rect.width || 200) > window.innerWidth - pad) {
      left = Math.max(pad, screenX - (rect.width || 200) - 12);
    }
    if (top + (rect.height || 64) > window.innerHeight - pad) {
      top = Math.max(pad, screenY - (rect.height || 64) - 12);
    }
    hoverDateTooltip.style.left = `${Math.round(left)}px`;
    hoverDateTooltip.style.top = `${Math.round(top)}px`;
  };

  function updateFreshnessMapCounters() {
    if (!engine || !Array.isArray(engine.items)) return;
    const counts = { all: 0, recent: 0, current: 0, aging: 0, obsolete: 0 };
    engine.items.forEach(it => {
      if (!it || it.type === 'connector' || it.type === 'pen') return;
      counts.all++;
      const info = engine.getItemFreshnessInfo(it);
      if (info && counts[info.tier] !== undefined) {
        counts[info.tier]++;
      }
    });
    const elAll = document.getElementById('freshness-count-all');
    const elRecent = document.getElementById('freshness-count-recent');
    const elCurrent = document.getElementById('freshness-count-current');
    const elAging = document.getElementById('freshness-count-aging');
    const elObsolete = document.getElementById('freshness-count-obsolete');
    if (elAll) elAll.textContent = String(counts.all);
    if (elRecent) elRecent.textContent = String(counts.recent);
    if (elCurrent) elCurrent.textContent = String(counts.current);
    if (elAging) elAging.textContent = String(counts.aging);
    if (elObsolete) elObsolete.textContent = String(counts.obsolete);
  }

  function toggleFreshnessMap(forceState = null) {
    const nextState = typeof forceState === 'boolean' ? forceState : !engine.freshnessMapMode;
    engine.setFreshnessMapMode(nextState, engine.freshnessFilterTier || 'all');
    if (btnToggleFreshnessMap) {
      btnToggleFreshnessMap.classList.toggle('active', nextState);
    }
    if (freshnessMapBar) {
      freshnessMapBar.style.display = nextState ? 'flex' : 'none';
    }
    if (nextState) {
      updateFreshnessMapCounters();
    }
    if (engine.selectedItemIds.size > 0) syncPropertiesBarWithSelection();
  }

  btnToggleFreshnessMap?.addEventListener('click', () => {
    toggleFreshnessMap();
  });

  btnCloseFreshnessMap?.addEventListener('click', () => {
    toggleFreshnessMap(false);
  });

  // ---------- Opciones del Mapa de Frescura: hasta cuántos días cuenta cada color ----------
  const FRESHNESS_THRESHOLDS_KEY = 'brainboard_freshness_thresholds_v1';
  const FRESHNESS_TIERS = ['recent', 'current', 'aging'];
  const freshnessSettingsModal = document.getElementById('freshness-settings-modal');
  const freshnessSettingsError = document.getElementById('freshness-settings-error');
  const fmtDays = (d) => CanvasEngine.formatFreshnessDays(d);

  function loadFreshnessThresholds() {
    try {
      const saved = JSON.parse(localStorage.getItem(FRESHNESS_THRESHOLDS_KEY) || 'null');
      if (saved && FRESHNESS_TIERS.every(k => Number(saved[k]) > 0) && saved.recent < saved.current && saved.current < saved.aging) {
        return { recent: Number(saved.recent), current: Number(saved.current), aging: Number(saved.aging) };
      }
    } catch (e) {}
    return { ...CanvasEngine.DEFAULT_FRESHNESS_THRESHOLDS };
  }

  // Etiquetas y ayudas de las píldoras de la barra según los límites actuales
  function updateFreshnessPillLabels() {
    const th = engine.freshnessThresholds;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    set('freshness-label-recent', `Recientes ≤${fmtDays(th.recent)}`);
    set('freshness-label-current', `Actuales ≤${fmtDays(th.current)}`);
    set('freshness-label-aging', `Intermedios ≤${fmtDays(th.aging)}`);
    set('freshness-label-obsolete', `Antiguos >${fmtDays(th.aging)}`);
    const pills = freshnessMapBar?.querySelectorAll('.freshness-pill') || [];
    pills.forEach(p => {
      const tier = p.getAttribute('data-tier');
      if (tier === 'recent') p.title = `Colocados o revisados hace ${fmtDays(th.recent)} o menos`;
      else if (tier === 'current') p.title = `Colocados o revisados hace más de ${fmtDays(th.recent)} y hasta ${fmtDays(th.current)}`;
      else if (tier === 'aging') p.title = `Colocados o revisados hace más de ${fmtDays(th.current)} y hasta ${fmtDays(th.aging)}`;
      else if (tier === 'obsolete') p.title = `Sin revisar desde hace más de ${fmtDays(th.aging)} (Revisar / Obsoletos)`;
    });
  }

  // Unidad más natural para mostrar un número de días en el formulario
  // (semanas, meses y años solo desde 2, para no mostrar "1 meses": 30 → "30 días", 180 → "6 meses")
  function splitDaysForForm(days) {
    if (days >= 730 && days % 365 === 0) return { value: days / 365, unit: '365' };
    if (days >= 60 && days % 30 === 0) return { value: days / 30, unit: '30' };
    if (days >= 14 && days % 7 === 0) return { value: days / 7, unit: '7' };
    if (days >= 1 && Number.isInteger(days)) return { value: days, unit: '1' };
    return { value: Math.round(days * 24 * 100) / 100, unit: '0.0416667' };
  }

  function formatDaysLong(days) {
    const { value, unit } = splitDaysForForm(days);
    const names = { '365': ['año', 'años'], '30': ['mes', 'meses'], '7': ['semana', 'semanas'], '1': ['día', 'días'], '0.0416667': ['hora', 'horas'] };
    return `${value} ${names[unit][value === 1 ? 0 : 1]}`;
  }

  function readFreshnessForm() {
    const result = {};
    for (const k of FRESHNESS_TIERS) {
      const value = parseFloat(document.getElementById(`freshness-th-${k}`)?.value);
      const unit = document.getElementById(`freshness-unit-${k}`)?.value;
      // Las horas se guardan exactas (1/24 de día)
      result[k] = unit === '0.0416667' ? value / 24 : value * Number(unit);
    }
    return result;
  }

  function fillFreshnessForm(th) {
    FRESHNESS_TIERS.forEach(k => {
      const { value, unit } = splitDaysForForm(th[k]);
      const input = document.getElementById(`freshness-th-${k}`);
      const select = document.getElementById(`freshness-unit-${k}`);
      if (input) input.value = value;
      if (select) select.value = unit;
    });
    refreshFreshnessFormSummary();
  }

  function validateFreshnessThresholds(th) {
    if (FRESHNESS_TIERS.some(k => !(th[k] > 0))) return 'Pon un número mayor que 0 en cada color.';
    if (!(th.recent < th.current)) return 'Los Recientes tienen que acabar antes que los Actuales.';
    if (!(th.current < th.aging)) return 'Los Actuales tienen que acabar antes que los Intermedios.';
    return '';
  }

  function refreshFreshnessFormSummary() {
    const th = readFreshnessForm();
    const summary = document.getElementById('freshness-obsolete-summary');
    if (summary) summary.textContent = th.aging > 0 ? `más de ${formatDaysLong(th.aging)}` : 'más del límite de Intermedios';
    const error = validateFreshnessThresholds(th);
    if (freshnessSettingsError) {
      freshnessSettingsError.textContent = error;
      freshnessSettingsError.style.display = error ? 'block' : 'none';
    }
    const saveBtn = document.getElementById('btn-save-freshness-settings');
    if (saveBtn) saveBtn.disabled = Boolean(error);
  }

  function openFreshnessSettings() {
    fillFreshnessForm(engine.freshnessThresholds);
    if (freshnessSettingsModal) freshnessSettingsModal.style.display = 'flex';
  }

  function closeFreshnessSettings() {
    if (freshnessSettingsModal) freshnessSettingsModal.style.display = 'none';
  }

  function applyFreshnessThresholds(th) {
    engine.freshnessThresholds = { ...th };
    try {
      localStorage.setItem(FRESHNESS_THRESHOLDS_KEY, JSON.stringify(engine.freshnessThresholds));
    } catch (e) {}
    updateFreshnessPillLabels();
    if (engine.freshnessMapMode) updateFreshnessMapCounters();
    if (engine.selectedItemIds.size > 0) syncPropertiesBarWithSelection();
    engine.render();
  }

  document.getElementById('btn-freshness-settings')?.addEventListener('click', openFreshnessSettings);
  document.getElementById('btn-close-freshness-settings')?.addEventListener('click', closeFreshnessSettings);
  document.getElementById('btn-cancel-freshness-settings')?.addEventListener('click', closeFreshnessSettings);
  freshnessSettingsModal?.addEventListener('click', (e) => {
    if (e.target === freshnessSettingsModal) closeFreshnessSettings();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && freshnessSettingsModal?.style.display === 'flex') closeFreshnessSettings();
  });
  freshnessSettingsModal?.querySelectorAll('input, select').forEach(el => {
    el.addEventListener('input', refreshFreshnessFormSummary);
    el.addEventListener('change', refreshFreshnessFormSummary);
  });
  document.getElementById('btn-reset-freshness-settings')?.addEventListener('click', () => {
    fillFreshnessForm(CanvasEngine.DEFAULT_FRESHNESS_THRESHOLDS);
  });
  document.getElementById('btn-save-freshness-settings')?.addEventListener('click', () => {
    const th = readFreshnessForm();
    if (validateFreshnessThresholds(th)) return;
    applyFreshnessThresholds(th);
    closeFreshnessSettings();
    showDevToast(`Mapa de Frescura: verde hasta ${formatDaysLong(th.recent)}, azul hasta ${formatDaysLong(th.current)}, ámbar hasta ${formatDaysLong(th.aging)}`);
  });

  engine.freshnessThresholds = loadFreshnessThresholds();
  updateFreshnessPillLabels();

  freshnessMapBar?.querySelectorAll('.freshness-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const tier = pill.getAttribute('data-tier') || 'all';
      freshnessMapBar.querySelectorAll('.freshness-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      engine.setFreshnessMapMode(true, tier);
      updateFreshnessMapCounters();
    });
  });

  // =========================================================================
  // 2. CEREBRO IA DE BRAIN BOARD (CLAUDE CLI / GEMINI CLI / API KEYS + COORDENADAS)
  // =========================================================================
  const brainAiDockTrigger = document.getElementById('brain-ai-dock-trigger');
  const brainAiDockProviderTag = document.getElementById('brain-ai-dock-provider-tag');
  const brainAiChatPanel = document.getElementById('brain-ai-chat-panel');
  const brainAiProviderBadge = document.getElementById('brain-ai-provider-badge');
  const brainAiProviderName = document.getElementById('brain-ai-provider-name');
  const brainAiSubtitle = document.getElementById('brain-ai-subtitle');
  const brainAiStatsPill = document.getElementById('brain-ai-stats-pill');
  const brainAiTargetBoardSelect = document.getElementById('brain-ai-target-board');
  const brainAiMessages = document.getElementById('brain-ai-messages');
  const brainAiInput = document.getElementById('brain-ai-input');
  const btnBrainAiSend = document.getElementById('btn-brain-ai-send');
  const btnBrainAiSettings = document.getElementById('btn-brain-ai-settings');
  const btnBrainAiExpand = document.getElementById('btn-brain-ai-expand');
  const btnBrainAiClear = document.getElementById('btn-brain-ai-clear');
  const btnBrainAiClose = document.getElementById('btn-brain-ai-close');

  const brainAiSettingsModal = document.getElementById('brain-ai-settings-modal');
  const btnCloseBrainAiSettings = document.getElementById('btn-close-brain-ai-settings');
  const btnCancelBrainAiSettings = document.getElementById('btn-cancel-brain-ai-settings');
  const btnSaveBrainAiSettings = document.getElementById('btn-save-brain-ai-settings');
  const brainAiProviderSelect = document.getElementById('brain-ai-provider-select');
  const brainAiCliConfigBox = document.getElementById('brain-ai-cli-config-box');
  const brainAiApikeyConfigBox = document.getElementById('brain-ai-apikey-config-box');
  const brainAiCliDetectedBadge = document.getElementById('brain-ai-cli-detected-badge');
  const btnBrainAiTestCli = document.getElementById('btn-brain-ai-test-cli');
  const brainAiCliPathInput = document.getElementById('brain-ai-cli-path-input');
  const brainAiApikeyInput = document.getElementById('brain-ai-apikey-input');
  const brainAiApikeyLabel = document.getElementById('brain-ai-apikey-label');
  const brainAiApikeyStatus = document.getElementById('brain-ai-apikey-status');
  const btnBrainAiTestApikey = document.getElementById('btn-brain-ai-test-apikey');
  const brainAiGeminiFreeBanner = document.getElementById('brain-ai-gemini-free-banner');
  const btnBrainAiGetGeminiKey = document.getElementById('btn-brain-ai-get-gemini-key');
  const brainAiAutodetectStatus = document.getElementById('brain-ai-autodetect-status');
  const btnBrainAiAutodetect = document.getElementById('btn-brain-ai-autodetect');
  const brainAiModelSelect = document.getElementById('brain-ai-model-select');
  const brainAiEffortSelect = document.getElementById('brain-ai-effort-select');
  const brainAiInlineModel = document.getElementById('brain-ai-inline-model');
  const brainAiInlineEffort = document.getElementById('brain-ai-inline-effort');

  const BRAIN_AI_SETTINGS_KEY = 'brainboard_ai_settings_v1';
  const BRAIN_AI_HISTORY_KEY = 'brainboard_ai_chat_history_v1';

  // Catálogo de Modelos y Effort por proveedor (el primero es el de por defecto: Claude 5.5 Sonnet y Gemini 2.5 Flash; effort medium)
  const PROVIDER_MODEL_CATALOG = {
    claude_cli: [
      { value: 'sonnet', label: 'Claude 5.5 Sonnet' },
      { value: 'haiku', label: 'Claude 5.5 Haiku' },
      { value: 'opus', label: 'Claude 5.5 Opus' }
    ],
    claude_api: [
      { value: 'claude-sonnet-5-5', label: 'Claude 5.5 Sonnet' },
      { value: 'claude-haiku-5-5', label: 'Claude 5.5 Haiku' },
      { value: 'claude-opus-5-5', label: 'Claude 5.5 Opus' }
    ],
    gemini_cli: [
      { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' }
    ],
    gemini_api: [
      { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' }
    ],
    openai_api: [
      { value: 'gpt-4o-mini', label: 'GPT-4o Mini' },
      { value: 'gpt-4o', label: 'GPT-4o' },
      { value: 'o3-mini', label: 'o3-mini' }
    ],
    ollama: [
      { value: 'qwen2.5:7b', label: 'Qwen 2.5 7B' },
      { value: 'llama3.1:8b', label: 'Llama 3.1 8B' }
    ]
  };

  const PROVIDER_EFFORT_CATALOG = {
    claude: [
      { value: 'medium', label: 'Medium' },
      { value: 'low', label: 'Low' },
      { value: 'high', label: 'High' },
      { value: 'max', label: 'Max' }
    ],
    gemini: [
      { value: 'medium', label: 'Medium' },
      { value: 'low', label: 'Low' },
      { value: 'high', label: 'High' }
    ],
    other: [
      { value: 'medium', label: 'Medium' },
      { value: 'low', label: 'Low' },
      { value: 'high', label: 'High' }
    ]
  };

  function getCatalogForProvider(provider) {
    const models = PROVIDER_MODEL_CATALOG[provider] || PROVIDER_MODEL_CATALOG.gemini_api;
    const isClaude = provider === 'claude_cli' || provider === 'claude_api';
    const isGemini = provider === 'gemini_cli' || provider === 'gemini_api';
    const efforts = isClaude
      ? PROVIDER_EFFORT_CATALOG.claude
      : (isGemini ? PROVIDER_EFFORT_CATALOG.gemini : PROVIDER_EFFORT_CATALOG.other);
    return { models, efforts };
  }

  function getRecommendedModelForProvider(provider) {
    const { models } = getCatalogForProvider(provider);
    return models[0]?.value || 'gemini-2.5-flash';
  }

  function getRecommendedEffortForProvider() {
    return 'medium';
  }

  function detectDefaultClaudeCliPath() {
    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const os = window.require('os');
        const home = os.homedir();
        const candidates = [
          path.join(home, '.local', 'bin', 'claude.exe'),
          path.join(process.env.APPDATA || '', 'npm', 'claude.cmd'),
          path.join(home, '.local', 'bin', 'claude')
        ];
        for (const c of candidates) {
          if (c && fs.existsSync(c)) return c;
        }
      } catch (e) {}
    }
    return '';
  }

  function detectDefaultGeminiCliPath() {
    if (typeof window !== 'undefined' && typeof window.require === 'function') {
      try {
        const fs = window.require('fs');
        const path = window.require('path');
        const os = window.require('os');
        const home = os.homedir();
        const candidates = [
          path.join(process.env.APPDATA || '', 'npm', 'gemini.cmd'),
          path.join(home, '.local', 'bin', 'gemini.exe'),
          path.join(home, '.local', 'bin', 'gemini')
        ];
        for (const c of candidates) {
          if (c && fs.existsSync(c)) return c;
        }
      } catch (e) {}
    }
    return '';
  }

  // Autodetección inteligente: 1º Claude CLI local, 2º Gemini CLI local, 3º Gemini 2.5 Flash Gratis por defecto
  function autoDetectBestAiProvider() {
    const claudePath = detectDefaultClaudeCliPath();
    if (claudePath) {
      return {
        provider: 'claude_cli',
        cliPath: claudePath,
        model: 'sonnet',
        effort: 'medium',
        detectedSummary: `✓ Claude CLI autodetectado (${claudePath})`
      };
    }
    const geminiPath = detectDefaultGeminiCliPath();
    if (geminiPath) {
      return {
        provider: 'gemini_cli',
        cliPath: geminiPath,
        model: 'gemini-2.5-flash',
        effort: 'medium',
        detectedSummary: `✓ Gemini CLI autodetectado (${geminiPath})`
      };
    }
    return {
      provider: 'gemini_api',
      cliPath: '',
      model: 'gemini-2.5-flash',
      effort: 'medium',
      detectedSummary: '✨ Sin CLI local → Gemini 2.5 Flash (Gratis) activado por defecto'
    };
  }

  function loadBrainAiSettings() {
    const autoDetected = autoDetectBestAiProvider();
    const defaults = {
      provider: autoDetected.provider,
      cliPath: autoDetected.cliPath,
      apiKey: '',
      model: autoDetected.model,
      effort: autoDetected.effort
    };
    try {
      const raw = localStorage.getItem(BRAIN_AI_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // Si estaba en claude_cli por defecto pero en este PC no existe claude, cambiar automáticamente a Gemini 2.5 Flash Gratis
        if (parsed.provider === 'claude_cli' && !parsed.cliPath && !detectDefaultClaudeCliPath()) {
          parsed.provider = 'gemini_api';
          parsed.model = 'gemini-2.5-flash';
        } else if (!parsed.cliPath && parsed.provider === 'claude_cli' && autoDetected.cliPath) {
          parsed.cliPath = autoDetected.cliPath;
        }
        const merged = { ...defaults, ...parsed };
        const { models, efforts } = getCatalogForProvider(merged.provider);
        if (!models.some(m => m.value === merged.model)) {
          merged.model = models[0].value;
        }
        if (!efforts.some(ef => ef.value === merged.effort)) {
          merged.effort = efforts[0].value;
        }
        return merged;
      }
    } catch (e) {}
    return defaults;
  }

  let brainAiSettings = loadBrainAiSettings();
  let isBrainAiGenerating = false;

  function saveBrainAiSettingsToStorage() {
    try {
      localStorage.setItem(BRAIN_AI_SETTINGS_KEY, JSON.stringify(brainAiSettings));
    } catch (e) {}
  }

  function populateModelAndEffortSelects(provider, targetModelSelect, targetEffortSelect, selectedModel, selectedEffort) {
    const { models, efforts } = getCatalogForProvider(provider);
    if (targetModelSelect) {
      targetModelSelect.innerHTML = '';
      models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.value;
        opt.textContent = m.label;
        targetModelSelect.appendChild(opt);
      });
      targetModelSelect.value = models.some(m => m.value === selectedModel) ? selectedModel : models[0].value;
    }
    if (targetEffortSelect) {
      targetEffortSelect.innerHTML = '';
      efforts.forEach(ef => {
        const opt = document.createElement('option');
        opt.value = ef.value;
        opt.textContent = ef.label;
        targetEffortSelect.appendChild(opt);
      });
      targetEffortSelect.value = efforts.some(ef => ef.value === selectedEffort) ? selectedEffort : efforts[0].value;
    }
  }

  function syncInlineModelAndEffortBar() {
    populateModelAndEffortSelects(
      brainAiSettings.provider,
      brainAiInlineModel,
      brainAiInlineEffort,
      brainAiSettings.model,
      brainAiSettings.effort
    );
  }

  brainAiInlineModel?.addEventListener('change', () => {
    brainAiSettings.model = brainAiInlineModel.value;
    try { localStorage.setItem(BRAIN_AI_SETTINGS_KEY, JSON.stringify(brainAiSettings)); } catch (e) {}
    syncBrainAiHeaderBadges();
  });

  brainAiInlineEffort?.addEventListener('change', () => {
    brainAiSettings.effort = brainAiInlineEffort.value;
    try { localStorage.setItem(BRAIN_AI_SETTINGS_KEY, JSON.stringify(brainAiSettings)); } catch (e) {}
    syncBrainAiHeaderBadges();
  });

  function getProviderDisplayName(provider) {
    switch (provider) {
      case 'claude_cli': return 'Claude CLI';
      case 'gemini_cli': return 'Gemini CLI';
      case 'claude_api': return 'Claude API';
      case 'gemini_api': return 'Gemini 2.5';
      case 'openai_api': return 'OpenAI API';
      case 'ollama': return 'Ollama Local';
      default: return 'Claude CLI';
    }
  }

  function getModelShortDisplayName(provider, model) {
    if (provider === 'claude_cli') {
      if (model === 'haiku') return 'Claude 5.5 Haiku';
      if (model === 'sonnet') return 'Claude 5.5 Sonnet';
      if (model === 'opus') return 'Claude 5.5 Opus';
    }
    const { models } = getCatalogForProvider(provider);
    const found = models.find(m => m.value === model);
    if (found) return found.label.replace('★ ', '').replace(/\s*\(.*?\)/, '');
    return (model || 'auto').replace('claude-', '').replace('gemini-', '');
  }

  function syncBrainAiHeaderBadges() {
    const label = getProviderDisplayName(brainAiSettings.provider);
    const shortModel = getModelShortDisplayName(brainAiSettings.provider, brainAiSettings.model);
    const eff = brainAiSettings.effort || 'medium';
    if (brainAiProviderName) brainAiProviderName.textContent = `${label} · ${shortModel} (${eff})`;
    if (brainAiDockProviderTag) brainAiDockProviderTag.textContent = label.replace(' CLI', '').replace(' API', '');
    syncInlineModelAndEffortBar();
  }

  function populateBrainAiTargetBoards() {
    if (!brainAiTargetBoardSelect) return;
    const prevVal = brainAiTargetBoardSelect.value || 'auto';
    brainAiTargetBoardSelect.innerHTML = `<option value="auto">Automático (según tu mensaje o tablero activo)</option>`;
    if (Array.isArray(workspaceBoards)) {
      workspaceBoards.forEach(b => {
        const opt = document.createElement('option');
        opt.value = b.id;
        opt.textContent = `${b.title || b.id} (${b.category || 'General'})`;
        brainAiTargetBoardSelect.appendChild(opt);
      });
    }
    if (prevVal && Array.from(brainAiTargetBoardSelect.options).some(o => o.value === prevVal)) {
      brainAiTargetBoardSelect.value = prevVal;
    }
  }

  // Cargar datos completos de TODOS los tableros para el índice del Cerebro
  async function loadAllBoardsForBrainIndex() {
    const allBoardsData = [];
    const boardsList = Array.isArray(workspaceBoards) ? workspaceBoards : [];
    for (const meta of boardsList) {
      allBoardsData.push(await loadSingleBoardForBrain(meta.id));
    }
    return allBoardsData;
  }

  // Un tablero con sus elementos: el abierto se lee del lienzo; el resto de IndexedDB, localStorage o su semilla
  async function loadSingleBoardForBrain(bId) {
    const meta = workspaceBoards.find(b => b.id === bId) || { id: bId };
    let items = [];
    if (bId === currentActiveBoardId && engine && Array.isArray(engine.items) && engine.items.length > 0) {
      items = engine.getCleanItems ? engine.getCleanItems() : engine.items;
    } else {
      let saved = await idbLoadBoard(bId);
      if (!saved) {
        try {
          const ls = localStorage.getItem(`brainboard_board_${bId}`);
          if (ls) saved = JSON.parse(ls);
        } catch (e) {}
      }
      if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
        items = saved.items;
      } else {
        const seed = await fetchBoardSeedData(bId);
        if (seed && Array.isArray(seed.items)) {
          items = seed.items;
        }
      }
    }
    hydrateBoardItemsDates(items);
    return {
      id: bId,
      title: meta.title || bId,
      category: meta.category || 'General',
      updatedAt: meta.updatedAt || null,
      items
    };
  }

  // Guardar los elementos de un tablero que NO está abierto en el lienzo, conservando sus metadatos.
  // La seedVersion nunca baja: si bajara, Ejemplo/Espacio se reiniciarían a la plantilla al abrirlos.
  async function saveStoredBoardItems(boardId, items) {
    await ensureSharedMastersLoaded();
    items = sharedSyncBeforeSave(boardId, items).items;
    const meta = workspaceBoards.find(b => b.id === boardId) || {};
    let saved = await idbLoadBoard(boardId);
    if (!saved) {
      try {
        const ls = localStorage.getItem(`brainboard_board_${boardId}`);
        if (ls) saved = JSON.parse(ls);
      } catch (e) {}
    }
    const seed = await fetchBoardSeedData(boardId);
    const seedVersion = Math.max(
      typeof saved?.seedVersion === 'number' ? saved.seedVersion : 0,
      typeof seed?.seedVersion === 'number' ? seed.seedVersion : 0,
      4
    );
    const payload = {
      ...(saved || {}),
      id: boardId,
      name: meta.title || saved?.name || boardId,
      category: meta.category || saved?.category || 'General',
      icon: meta.icon || saved?.icon || '📋',
      thumbnail: meta.thumbnail || saved?.thumbnail || null,
      updatedAt: new Date().toISOString(),
      seedVersion,
      userModified: true,
      items
    };
    await idbSaveBoard(boardId, payload);
    writeLocalBoardCopy(boardId, payload); // solo tableros pequeños, como el guardado normal
    saveBoardToDisk(boardId, payload);
    return payload;
  }

  let currentBrainNoteSummaryMode = 'medio';

  // Calcular coordenadas libres de colisión en un tablero o dentro de un marco (siguiendo BoardInstructorAI.md)
  function computeNextSmartPlacement(boardData, preferredFrameTitle = null, summaryMode = 'medio') {
    const items = Array.isArray(boardData?.items) ? boardData.items : [];
    const frames = items.filter(it => it && it.type === 'frame');

    const modeNorm = String(summaryMode || 'medio').toLowerCase();
    const isDesarrollado = modeNorm.includes('desarrollado');
    const isBreve = modeNorm.includes('breve');

    const cardHeight = isDesarrollado ? 360 : (isBreve ? 195 : 260);
    const frameBaseW = isDesarrollado ? 860 : (isBreve ? 800 : 820);
    const frameBaseH = isDesarrollado ? 510 : (isBreve ? 350 : 420);
    const noteCardW = isDesarrollado ? 435 : (isBreve ? 375 : 395);

    // Buscar si existe un marco apropiado o el último marco activo
    let targetFrame = null;
    if (preferredFrameTitle) {
      const q = preferredFrameTitle.toLowerCase();
      targetFrame = frames.find(f => (f.title || '').toLowerCase().includes(q));
    }

    if (targetFrame) {
      const children = items.filter(it => it.id !== targetFrame.id && (it.parentId === targetFrame.id || (
        typeof it.x === 'number' && typeof it.y === 'number' &&
        it.x >= targetFrame.x && it.x <= targetFrame.x + (targetFrame.width || 600) &&
        it.y >= targetFrame.y && it.y <= targetFrame.y + (targetFrame.height || 400)
      )));

      let maxChildBottom = targetFrame.y + 45;
      children.forEach(c => {
        const b = (c.y || 0) + (c.height || 100);
        if (b > maxChildBottom) maxChildBottom = b;
      });

      const newY = Math.round(maxChildBottom + 28);
      const embedX = Math.round(targetFrame.x + 35);
      const noteX = Math.round(targetFrame.x + 385);
      const neededHeight = (newY + cardHeight) - targetFrame.y + 35;

      return {
        mode: 'inside_existing_frame',
        frameId: targetFrame.id,
        frameTitle: targetFrame.title || 'Marco',
        expandFrameHeightTo: Math.max(targetFrame.height || 450, neededHeight),
        embedRect: { x: embedX, y: newY, width: 320, height: cardHeight },
        noteRect: { x: noteX, y: newY, width: Math.max(380, noteCardW), height: cardHeight }
      };
    }

    // Si no hay marco específico, calcular posición limpia a la derecha o debajo de los marcos existentes para un nuevo marco o par de tarjetas
    let maxRight = 0;
    let minTop = 0;
    let hasBounds = false;
    items.forEach(it => {
      if (typeof it.x === 'number' && typeof it.y === 'number') {
        const r = it.x + (it.width || 200);
        if (!hasBounds || r > maxRight) maxRight = r;
        if (!hasBounds || it.y < minTop) minTop = it.y;
        hasBounds = true;
      }
    });

    const newFrameX = hasBounds ? Math.round(maxRight + 120) : 100;
    const newFrameY = hasBounds ? Math.round(minTop) : 100;
    const newFrameW = frameBaseW;
    const newFrameH = frameBaseH;

    return {
      mode: 'new_curated_frame',
      newFrameRect: { x: newFrameX, y: newFrameY, width: newFrameW, height: newFrameH },
      headerRect: { x: newFrameX + 30, y: newFrameY + 24, width: newFrameW - 60, height: 54 },
      embedRect: { x: newFrameX + 30, y: newFrameY + 104, width: 330, height: cardHeight },
      noteRect: { x: newFrameX + 390, y: newFrameY + 104, width: noteCardW, height: cardHeight }
    };
  }

  // Calcular coordenadas limpias para "Añadir recurso" (Tarjeta compacta 310x135 + mini descripción debajo)
  function computeNextResourcePlacement(boardData, preferredFrameTitle = null, manualCoords = null) {
    const cardW = 310;
    const cardH = 135;
    const captionGap = 14;
    const captionH = 34;

    if (manualCoords && typeof manualCoords.x === 'number' && typeof manualCoords.y === 'number') {
      const rx = Math.round(manualCoords.x);
      const ry = Math.round(manualCoords.y);
      return {
        mode: 'standalone_resource',
        frameId: null,
        embedRect: { x: rx, y: ry, width: cardW, height: cardH },
        captionRect: { x: rx, y: ry + cardH + captionGap, width: cardW + 20, height: captionH }
      };
    }

    const items = Array.isArray(boardData?.items) ? boardData.items : [];
    const frames = items.filter(it => it && it.type === 'frame');

    let targetFrame = null;
    if (preferredFrameTitle) {
      const q = String(preferredFrameTitle).toLowerCase().trim();
      if (q) {
        targetFrame = frames.find(f => (f.title || '').toLowerCase().includes(q));
      }
    }

    if (targetFrame) {
      const children = items.filter(it => it.id !== targetFrame.id && (it.parentId === targetFrame.id || (
        typeof it.x === 'number' && typeof it.y === 'number' &&
        it.x >= targetFrame.x && it.x <= targetFrame.x + (targetFrame.width || 600) &&
        it.y >= targetFrame.y && it.y <= targetFrame.y + (targetFrame.height || 400)
      )));

      let maxChildBottom = targetFrame.y + 45;
      children.forEach(c => {
        const b = (c.y || 0) + (c.height || 100);
        if (b > maxChildBottom) maxChildBottom = b;
      });

      const newX = Math.round(targetFrame.x + 35);
      const newY = Math.round(maxChildBottom + 28);
      const neededHeight = (newY + cardH + captionGap + captionH) - targetFrame.y + 35;

      return {
        mode: 'inside_existing_frame',
        frameId: targetFrame.id,
        expandFrameHeightTo: Math.max(targetFrame.height || 450, neededHeight),
        embedRect: { x: newX, y: newY, width: cardW, height: cardH },
        captionRect: { x: newX, y: newY + cardH + captionGap, width: cardW + 20, height: captionH }
      };
    }

    // Buscar posición limpia a la derecha del contenido actual (o apilado en columna si ya hay un recurso compacto reciente en el borde derecho)
    let maxRight = 0;
    let minTop = 0;
    let hasBounds = false;
    items.forEach(it => {
      if (typeof it.x === 'number' && typeof it.y === 'number') {
        const r = it.x + (it.width || 200);
        if (!hasBounds || r > maxRight) maxRight = r;
        if (!hasBounds || it.y < minTop) minTop = it.y;
        hasBounds = true;
      }
    });

    const compactRightResources = items.filter(it =>
      it && it.type === 'embed' && !it.parentId &&
      typeof it.x === 'number' && typeof it.y === 'number' &&
      (it.width || 310) <= 350 &&
      Math.abs((it.x + (it.width || 310)) - maxRight) <= 60
    );

    if (compactRightResources.length > 0 && compactRightResources.length < 4) {
      const lowestRes = compactRightResources.reduce((a, b) => (b.y > a.y ? b : a), compactRightResources[0]);
      const colX = Math.round(lowestRes.x);
      const colY = Math.round(lowestRes.y + (lowestRes.height || cardH) + captionGap + captionH + 38);
      return {
        mode: 'standalone_resource',
        frameId: null,
        embedRect: { x: colX, y: colY, width: cardW, height: cardH },
        captionRect: { x: colX, y: colY + cardH + captionGap, width: cardW + 20, height: captionH }
      };
    }

    const rx = hasBounds ? Math.round(maxRight + 100) : 100;
    const ry = hasBounds ? Math.round(minTop) : 100;

    return {
      mode: 'standalone_resource',
      frameId: null,
      embedRect: { x: rx, y: ry, width: cardW, height: cardH },
      captionRect: { x: rx, y: ry + cardH + captionGap, width: cardW + 20, height: captionH }
    };
  }

  // Extraer texto legible de un elemento del tablero
  function getItemReadableSummary(it, framesById) {
    if (!it) return '';
    const parts = [];
    if (it.title) parts.push(String(it.title).trim());
    if (it.text) parts.push(String(it.text).replace(/\s+/g, ' ').trim());
    if (it.description) parts.push(String(it.description).replace(/\s+/g, ' ').trim());
    if (it.url) parts.push(`URL: ${it.url}`);
    if (it.rating) parts.push(`Puntuación del usuario: ${it.rating}/5`);
    if (it.type === 'folder' && it.path) parts.push(`${it.isFile ? 'Archivo' : 'Carpeta'} del equipo: ${engine.resolveLocalPath(it.path)}`);
    if (it.parentId && framesById && framesById.has(it.parentId)) {
      parts.push(`[En marco: "${framesById.get(it.parentId).title || it.parentId}"]`);
    }
    return parts.filter(Boolean).join(' — ');
  }

  // Obtener información en vivo de una URL (GitHub API, Tweet/X, YouTube o metadatos web) cuando el usuario pega un enlace en el chat
  async function fetchLiveUrlContextForAi(urlStr) {
    if (!urlStr) return null;
    try {
      const u = new URL(urlStr);
      const host = u.hostname.toLowerCase();

      // 1. Si es un repositorio de GitHub, consultar API pública de GitHub + extracto del README
      if (host.includes('github.com')) {
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          const owner = parts[0];
          const repo = parts[1].replace(/\.git$/i, '');
          const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`);
          if (repoRes.ok) {
            const repoData = await repoRes.json();
            let readmeSnippet = '';
            try {
              const readmeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
                headers: { Accept: 'application/vnd.github.v3.raw' }
              });
              if (readmeRes.ok) {
                const rawReadme = await readmeRes.text();
                readmeSnippet = rawReadme.replace(/<!--[\s\S]*?-->/g, '').trim().slice(0, 1800);
              }
            } catch (eR) {}
            return {
              url: urlStr,
              type: 'github_repo',
              title: `${repoData.full_name || (owner + '/' + repo)}`,
              description: repoData.description || '',
              topics: Array.isArray(repoData.topics) ? repoData.topics.join(', ') : '',
              stars: repoData.stargazers_count,
              language: repoData.language || '',
              readmeSnippet
            };
          }
        }
      }

      // 2. Si es un Tweet / Post de X (x.com o twitter.com)
      if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) {
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length >= 3 && parts[1] === 'status') {
          try {
            const fxRes = await fetch(`https://api.fxtwitter.com/${parts[0]}/status/${parts[2]}`);
            if (fxRes.ok) {
              const fxData = await fxRes.json();
              if (fxData && fxData.tweet) {
                const author = fxData.tweet.author?.screen_name || parts[0];
                const authorName = fxData.tweet.author?.name || author;
                const tweetText = fxData.tweet.text || '';
                return {
                  url: urlStr,
                  type: 'tweet_x',
                  title: `@${author} (${authorName})`,
                  description: tweetText.slice(0, 500)
                };
              }
            }
          } catch (eFx) {}
        }
        try {
          const oembedRes = await fetch(`https://publish.twitter.com/oembed?url=${encodeURIComponent(urlStr)}&omit_script=true`);
          if (oembedRes.ok) {
            const oembedData = await oembedRes.json();
            const plainTweet = String(oembedData.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            return {
              url: urlStr,
              type: 'tweet_x',
              title: oembedData.author_name ? `@${oembedData.author_name}` : engine.extractTitle(urlStr),
              description: plainTweet.slice(0, 500)
            };
          }
        } catch (eTw) {}
      }

      // 3. Si es YouTube
      if (host.includes('youtube.com') || host.includes('youtu.be')) {
        try {
          const ytRes = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(urlStr)}`);
          if (ytRes.ok) {
            const ytData = await ytRes.json();
            if (ytData && ytData.title) {
              return {
                url: urlStr,
                type: 'youtube_video',
                title: ytData.title,
                description: ytData.author_name ? `Canal: ${ytData.author_name}` : ''
              };
            }
          }
        } catch (eYt) {}
      }

      // 4. Fallback general usando fetchUrlMetadata de Electron si existe
      const fetchApi = window.brainBoard?.fetchUrlMetadata || window.miro?.fetchUrlMetadata;
      if (fetchApi) {
        const meta = await fetchApi(urlStr);
        if (meta) {
          return {
            url: urlStr,
            type: 'web_page',
            title: meta.title || engine.extractTitle(urlStr),
            description: meta.description || '',
            image: meta.image || ''
          };
        }
      }
    } catch (e) {}
    return {
      url: urlStr,
      type: 'url',
      title: engine.extractTitle(urlStr) || urlStr,
      description: ''
    };
  }

  // Construir el contexto estructurado completo del "Cerebro" para enviar a Claude / Gemini
  async function buildBrainCompleteContext(userQuery, preferredBoardId = 'auto') {
    const allBoards = await loadAllBoardsForBrainIndex();
    const allIndexedItems = [];
    const boardsCatalogLines = [];

    allBoards.forEach(b => {
      const framesById = new Map();
      const framesList = [];
      b.items.forEach(it => {
        if (it && it.type === 'frame') {
          framesById.set(it.id, it);
          framesList.push(`"${it.title || 'Sin título'}" (id:${it.id}, x:${Math.round(it.x || 0)}, y:${Math.round(it.y || 0)}, w:${Math.round(it.width || 0)}, h:${Math.round(it.height || 0)})`);
        }
      });

      const placement = computeNextSmartPlacement(b);
      boardsCatalogLines.push(
        `- TABLERO id="${b.id}" | Nombre="${b.title}" | Categoría="${b.category}" | Elementos=${b.items.length}` +
        (framesList.length > 0 ? `\n  Marcos: ${framesList.slice(0, 12).join(' ; ')}` : '') +
        `\n  Coordenadas recomendadas para nueva inserción: ${JSON.stringify(placement)}`
      );

      b.items.forEach(it => {
        if (!it || it.type === 'connector' || it.type === 'pen') return;
        const summary = getItemReadableSummary(it, framesById);
        if (!summary && it.type !== 'image') return;
        const fInfo = engine.getItemFreshnessInfo(it);
        allIndexedItems.push({
          id: it.id,
          boardId: b.id,
          boardTitle: b.title,
          category: b.category,
          type: it.type,
          title: it.title || '',
          text: it.text || '',
          url: it.url || '',
          parentId: it.parentId || null,
          frameTitle: (it.parentId && framesById.get(it.parentId)?.title) || '',
          x: Math.round(it.x || 0),
          y: Math.round(it.y || 0),
          width: Math.round(it.width || 0),
          height: Math.round(it.height || 0),
          createdAt: fInfo.createdAtIso,
          createdMs: fInfo.createdMs,
          formattedDate: fInfo.formattedDateTime,
          relativeText: fInfo.relativeText,
          tier: fInfo.tier,
          tierLabel: fInfo.tierLabel,
          freshnessMs: fInfo.freshnessMs,
          reviewedText: fInfo.isReviewed ? `revisado ${fInfo.reviewRelativeText.toLowerCase()}` : '',
          summary
        });
      });
    });

    if (brainAiStatsPill) {
      brainAiStatsPill.textContent = `${allBoards.length} tableros · ${allIndexedItems.length} nodos con fecha`;
    }

    // 1. Últimos elementos colocados en todo el Cerebro (ordenados por fecha descendente)
    const sortedByNewest = [...allIndexedItems].sort((a, b) => b.createdMs - a.createdMs);
    const latestItemsLines = sortedByNewest.slice(0, 45).map(it =>
      `• [${it.formattedDate} | ${it.relativeText}] Tablero "${it.boardTitle}" (boardId:${it.boardId}, itemId:${it.id}, tipo:${it.type}, pos:${it.x},${it.y}): ${it.summary.slice(0, 260)}`
    );

    // 2. Últimos enlaces / repositorios (URLs y embeds) ordenados por fecha descendente
    const allLinksAndRepos = sortedByNewest.filter(it => Boolean(it.url) || it.type === 'embed' || it.type === 'preview' || /https?:\/\/|github\.com/i.test(it.summary));
    const latestReposLines = allLinksAndRepos.slice(0, 45).map(it =>
      `• [${it.formattedDate} | ${it.relativeText}] Tablero "${it.boardTitle}" (boardId:${it.boardId}, itemId:${it.id}): ${it.summary.slice(0, 280)}`
    );

    // 3. Búsqueda semántica/léxica por palabras clave de la consulta del usuario
    const stopWords = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'en', 'con', 'por', 'para', 'que', 'qué', 'cuales', 'cuáles', 'son', 'mis', 'mi', 'me', 'he', 'has', 'como', 'cómo', 'este', 'esta', 'estos', 'estas', 'sobre', 'tablero', 'cerebro', 'cosas', 'puesto', 'pegado', 'hazme', 'dime', 'quiero']);
    const queryTokens = String(userQuery || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_./:-]+/gu, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 2 && !stopWords.has(w));

    const scoredMatches = [];
    if (queryTokens.length > 0) {
      allIndexedItems.forEach(it => {
        const hay = `${it.boardTitle} ${it.category} ${it.frameTitle} ${it.summary}`.toLowerCase();
        let score = 0;
        queryTokens.forEach(tok => {
          if (hay.includes(tok)) score += (it.url ? 3 : 2);
        });
        if (score > 0) {
          scoredMatches.push({ it, score });
        }
      });
      scoredMatches.sort((a, b) => (b.score !== a.score) ? (b.score - a.score) : (b.it.createdMs - a.it.createdMs));
    }

    const matchedLines = scoredMatches.slice(0, 45).map(({ it }) =>
      `• [${it.formattedDate} | ${it.relativeText}] Tablero "${it.boardTitle}" (boardId:${it.boardId}, itemId:${it.id}, marco:"${it.frameTitle}", pos:${it.x},${it.y}): ${it.summary.slice(0, 300)}`
    );

    // Texto completo de los apuntes más relevantes, para que la IA pueda proponer una versión actualizada entera
    const fullTextLines = scoredMatches
      .filter(({ it }) => (it.type === 'text' || it.type === 'sticky_note') && String(it.text || '').length > 40)
      .slice(0, 5)
      .map(({ it }) => `• Tablero "${it.boardTitle}" (boardId:${it.boardId}, itemId:${it.id}, marco:"${it.frameTitle}"):\n${String(it.text).slice(0, 2500)}`);

    // 4. Elementos sin revisar desde hace más tiempo (los que el usuario ya revisó o editó no cuentan como obsoletos)
    const sortedByOldest = [...allIndexedItems].sort((a, b) => a.freshnessMs - b.freshnessMs);
    const oldestLines = sortedByOldest.slice(0, 25).map(it =>
      `• [${it.formattedDate} | ${it.relativeText}${it.reviewedText ? `, ${it.reviewedText}` : ''} - ${it.tierLabel}] Tablero "${it.boardTitle}" (boardId:${it.boardId}, itemId:${it.id}): ${it.summary.slice(0, 240)}`
    );

    // 5. Detectar ventana temporal solicitada para Briefing (Últimas 24 horas, Últimos 3 días, Últimos 7 días)
    const nowMs = Date.now();
    const qLower = String(userQuery || '').toLowerCase();
    let requestedWindowLabel = '';
    let requestedWindowMs = 0;
    if (/24\s*horas|24h|últimas\s*24|ultimas\s*24|hoy/i.test(qLower)) {
      requestedWindowLabel = 'Últimas 24 horas';
      requestedWindowMs = 24 * 60 * 60 * 1000;
    } else if (/3\s*días|3\s*dias|últimos\s*3|ultimos\s*3|72\s*horas/i.test(qLower)) {
      requestedWindowLabel = 'Últimos 3 días';
      requestedWindowMs = 3 * 24 * 60 * 60 * 1000;
    } else if (/7\s*días|7\s*dias|últimos\s*7|ultimos\s*7|última\s*semana|ultima\s*semana/i.test(qLower)) {
      requestedWindowLabel = 'Últimos 7 días';
      requestedWindowMs = 7 * 24 * 60 * 60 * 1000;
    }

    let timeWindowFilteredLines = [];
    if (requestedWindowMs > 0) {
      const filteredInWindow = sortedByNewest.filter(it => (nowMs - it.createdMs) <= requestedWindowMs);
      timeWindowFilteredLines = filteredInWindow.slice(0, 60).map(it =>
        `• [${it.formattedDate} | ${it.relativeText}] Tablero "${it.boardTitle}" (boardId:${it.boardId}, itemId:${it.id}, tipo:${it.type}, marco:"${it.frameTitle}"): ${it.summary.slice(0, 280)}`
      );
    }

    // 6. Detectar si el usuario ha pegado alguna URL en su mensaje y extraer su información en vivo
    const urlsInPrompt = String(userQuery || '').match(/https?:\/\/[^\s<>")]+/gi) || [];
    const liveUrlsInfo = [];
    for (const u of urlsInPrompt.slice(0, 3)) {
      const info = await fetchLiveUrlContextForAi(u);
      if (info) liveUrlsInfo.push(info);
    }

    return {
      allBoards,
      allIndexedItems,
      boardsCatalogLines,
      latestItemsLines,
      latestReposLines,
      matchedLines,
      fullTextLines,
      oldestLines,
      requestedWindowLabel,
      timeWindowFilteredLines,
      liveUrlsInfo,
      activeBoardId: currentActiveBoardId,
      preferredBoardId
    };
  }

  // Construir el System + Context Prompt completo con las reglas de BoardInstructorAI.md y protocolo de acciones
  function buildFullPromptForAi(userMessage, ctx, chatHistory = []) {
    const recentHistoryText = chatHistory.slice(-6).map(m => `${m.role === 'user' ? 'USUARIO' : 'CEREBRO IA'}: ${m.text}`).join('\n\n');
    const targetBoardHint = ctx.preferredBoardId && ctx.preferredBoardId !== 'auto'
      ? `El usuario ha seleccionado explícitamente el tablero destino id="${ctx.preferredBoardId}" en el selector.`
      : `Tablero actualmente abierto en pantalla: id="${ctx.activeBoardId || 'dev_ai'}".`;

    const liveUrlSection = ctx.liveUrlsInfo.length > 0
      ? `\n=== METADATOS EN VIVO DE LA URL / REPOSITORIO PEGADO POR EL USUARIO ===\n${JSON.stringify(ctx.liveUrlsInfo, null, 2)}\n`
      : '';

    const attachedSection = ctx.attachedSelection
      ? `\n=== ELEMENTOS QUE EL USUARIO HA SELECCIONADO EN EL TABLERO «${ctx.attachedSelection.boardTitle}» (son el tema principal de su mensaje) ===\n${ctx.attachedSelection.contextText}\n`
      : '';

    const fullTextSection = ctx.fullTextLines && ctx.fullTextLines.length > 0
      ? `\n=== TEXTO COMPLETO DE LOS APUNTES MÁS RELEVANTES (por si hay que actualizarlos) ===\n${ctx.fullTextLines.join('\n\n')}\n`
      : '';

    const timeWindowSection = ctx.requestedWindowLabel
      ? `\n=== ELEMENTOS COLOCADOS EN EL PERIODO SOLICITADO (${ctx.requestedWindowLabel.toUpperCase()}) ===\n` +
        (ctx.timeWindowFilteredLines.length > 0
          ? `Se han encontrado ${ctx.timeWindowFilteredLines.length} elementos colocados en "${ctx.requestedWindowLabel}":\n${ctx.timeWindowFilteredLines.join('\n')}\n`
          : `No se registraron elementos nuevos estrictamente dentro del rango "${ctx.requestedWindowLabel}". Infórmalo con claridad al usuario y muéstrale como referencia cuáles fueron los últimos elementos colocados anteriormente según la lista general.\n`)
      : '';

    return `Eres "Brain", el Segundo Cerebro de IA integrado nativamente en la aplicación de escritorio Brain Board del usuario.
Tu misión es actuar como su Segundo Cerebro técnico y visual:
1. Conoces todos sus tableros, marcos contenedores, notas, textos, enlaces y repositorios, incluyendo la FECHA EXACTA DE COLOCACIÓN (\`createdAt\`) y las COORDENADAS ESPACIALES (\`x, y, width, height\`) de cada elemento.
2. **BRIEFING POR PERIODO TEMPORAL (Últimos 7 días / Últimos 3 días / Últimas 24 horas)**:
   - Cuando el usuario pida un **Briefing** (ya sea de los **Últimos 7 días**, **Últimos 3 días**, **Últimas 24 horas** o general):
   - Prioriza siempre la sección \`=== ELEMENTOS COLOCADOS EN EL PERIODO SOLICITADO ===\` si está presente.
   - Agrupa y ordena con claridad por fecha de colocación y por tablero.
   - Explica para qué sirve cada repositorio/herramienta/apunte y cómo se conectan en un workflow práctico (por ejemplo: generación de escenas 3D, blockout, iluminación, render, IA, código, etc.).
   - Para que el usuario pueda saltar con un clic desde el chat a cualquier elemento o tablero que menciones, añade referencias interactivas con este formato exacto: \`[[cite:boardId|itemId|Texto del botón]]\` (ejemplo: \`[[cite:dev_ai|3458764668350677074|Ver en DEV / AI]]\`).
3. **HACER APUNTE CON MODO DE RESUMEN (Desarrollado / Medio / Breve resumen) E INSERCIÓN INTELIGENTE**:
   - Cuando el usuario te pida **hacer un apunte** (botón **✍️ Apunte**), anotar una idea/workflow o explicar un tema en un tablero, adapta la extensión y profundidad tanto de tu respuesta en el chat como del campo \`"noteText"\` del bloque \`<brainboard_action>\` según el **Modo de resumen** elegido (por defecto actual: \`${currentBrainNoteSummaryMode}\`):
     * **Modo \`Desarrollado\` (\`"summaryMode": "desarrollado"\`)**: Redacta un apunte técnico extenso, profundo y muy completo (entre 6 y 9 viñetas detalladas en \`"noteText"\`). Incluye: (1) Qué es y arquitectura/fundamento técnico, (2) Workflow paso a paso detallado de principio a fin, (3) Integración práctica en el pipeline con otras herramientas del tablero, y (4) Casos de uso, parámetros clave y ventajas.
     * **Modo \`Medio\` (\`"summaryMode": "medio"\`)**: Redacta un resumen equilibrado y estructurado (entre 3 y 4 viñetas claras en \`"noteText"\`). Incluye: Propósito principal, Flujo de trabajo esencial e Integración práctica.
     * **Modo \`Breve resumen\` (\`"summaryMode": "breve"\`)**: Redacta una síntesis ejecutiva ultra concisa y directa al grano (máximo 2 a 3 viñetas cortas de una línea en \`"noteText"\`, con la idea esencial y aplicación inmediata sin rodeos).
   - Para un apunte usa \`"action": "insert_knowledge"\` en el bloque \`<brainboard_action>\`.
4. **AÑADIR RECURSO CON MINI DESCRIPCIÓN DEBAJO (Botón 🔗 Añadir recurso — \`"action": "insert_resource"\`)**:
   - Cuando el usuario pulse **🔗 Añadir recurso** o pida **añadir un recurso** (ya sea una página web, un tweet / post de X, un repositorio de GitHub, un vídeo, un plugin o cualquier enlace/herramienta):
   - **NO crees un bloque de apunte extenso ni un marco grande.** En su lugar, utiliza \`"action": "insert_resource"\` en \`<brainboard_action>\` para que Brain Board coloque el recurso con su formato visual limpio de dos piezas:
     1. **Tarjeta compacta del recurso (\`type: "embed"\`)**: Muestra el dominio (\`github.com\`, \`x.com\`, \`youtube.com\`, web), el título limpio (\`"embedTitle"\`, ej. \`"scenario-labs/blender-plugin"\`) y dentro de la tarjeta una descripción concisa de 1 a 2 líneas (\`"embedDescription"\`, máx. 160 caracteres, ej. \`"Plugin de Blender 5.0+ para generar imágenes, vídeo, 3D y materiales PBR con Scenario, con servidor MCP local para agentes."\` ).
     2. **Mini descripción inferior (\`"resourceCaption"\`, colocada justo debajo de la tarjeta)**: Una frase muy corta y directa de **3 a 8 palabras** (sin punto final ni adornos) que identifique qué es ese recurso de un vistazo (ejemplos: \`"Repositorio IA integrada en Blender"\`, \`"Tweet sobre workflow de retopología"\`, \`"Web de materiales PBR gratuitos"\`, \`"Vídeo tutorial de iluminación 3D"\`).
5. **ACTUALIZAR UN APUNTE QUE YA EXISTE (\`"action": "update_item"\`)**:
   - Úsalo cuando el usuario pida actualizar, corregir, completar o rehacer un apunte, nota o texto que YA está en sus tableros (por ejemplo tras "Revisar apuntes obsoletos" o sobre elementos que ha seleccionado). No crees un apunte nuevo en ese caso.
   - \`"itemId"\` y \`"boardId"\` tienen que ser los de un elemento que aparezca en el contexto (elementos seleccionados, coincidencias o texto completo). Nunca te los inventes.
   - \`"newText"\` es el texto COMPLETO nuevo del apunte (no solo los cambios), con el mismo estilo de viñetas del original. Para tarjetas de enlace usa \`"newTitle"\` y \`"newDescription"\`; para marcos, \`"newTitle"\`.
   - \`"reason"\` explica en una frase qué has cambiado y por qué. En el chat resume también los cambios.
   - El usuario verá antes y después y decidirá si lo aplica. Solo una acción por respuesta.
6. Todas las acciones se muestran primero como propuesta: el usuario elige el tablero y pulsa Insertar o Aplicar. No digas que ya está colocado; di que lo has preparado.

FORMATO EXACTO DEL BLOQUE DE ACCIÓN PARA "AÑADIR RECURSO" (\`"action": "insert_resource"\`):
<brainboard_action>
{
  "action": "insert_resource",
  "boardId": "ID_DEL_TABLERO_DESTINO",
  "frameTitle": "",
  "url": "https://...",
  "embedTitle": "autor/repositorio o Título limpio del recurso",
  "embedDescription": "Descripción concisa de 1-2 líneas dentro de la tarjeta explicando qué hace o aporta el recurso.",
  "resourceCaption": "Mini descripción de 3 a 8 palabras debajo de la tarjeta (ej: Repositorio IA integrada en Blender)"
}
</brainboard_action>

FORMATO EXACTO DEL BLOQUE DE ACCIÓN PARA "APUNTE" (\`"action": "insert_knowledge"\`):
<brainboard_action>
{
  "action": "insert_knowledge",
  "summaryMode": "desarrollado | medio | breve",
  "boardId": "ID_DEL_TABLERO_DESTINO",
  "createNewBoardIfMissing": false,
  "newBoardTitle": "",
  "frameTitle": "Título descriptivo del Marco o Sección",
  "url": "https://... (o vacío si es solo apunte de texto)",
  "embedTitle": "Título corto del recurso o apunte",
  "embedDescription": "Descripción concisa",
  "noteTitle": "TÍTULO DEL APUNTE / WORKFLOW",
  "noteText": "• Puntos del apunte adaptados al Modo de resumen (Desarrollado, Medio o Breve)..."
}
</brainboard_action>

FORMATO EXACTO DEL BLOQUE DE ACCIÓN PARA "ACTUALIZAR APUNTE" (\`"action": "update_item"\`):
<brainboard_action>
{
  "action": "update_item",
  "boardId": "ID_DEL_TABLERO_DEL_ELEMENTO",
  "itemId": "ID_EXACTO_DEL_ELEMENTO",
  "newText": "• Texto completo actualizado del apunte...",
  "reason": "Qué se ha cambiado y por qué, en una frase"
}
</brainboard_action>

=== ESTADO ACTUAL DEL ESPACIO DE TRABAJO ===
Fecha y hora actual: ${new Date().toISOString()}
Modo de resumen activo por defecto para apuntes: ${currentBrainNoteSummaryMode}
${targetBoardHint}

=== CATÁLOGO DE TABLEROS Y COORDENADAS RECOMENDADAS ===
${ctx.boardsCatalogLines.join('\n')}
${attachedSection}${liveUrlSection}${timeWindowSection}${fullTextSection}
=== ÚLTIMOS ELEMENTOS COLOCADOS EN EL CEREBRO (ORDENADOS POR FECHA MÁS RECIENTE) ===
${ctx.latestItemsLines.join('\n') || '(Sin elementos)'}

=== ENLACES Y REPOSITORIOS REGISTRADOS EN EL CEREBRO ===
${ctx.latestReposLines.join('\n') || '(Sin enlaces)'}

=== COINCIDENCIAS RELEVANTES EN LOS APUNTES PARA ESTA CONSULTA ===
${ctx.matchedLines.join('\n') || '(Usa los listados anteriores)'}

=== ELEMENTOS MÁS ANTIGUOS / CANDIDATOS A REVISIÓN POR OBSOLESCENCIA ===
${ctx.oldestLines.join('\n') || '(Sin elementos antiguos)'}

${recentHistoryText ? `=== HISTORIAL RECIENTE DE LA CONVERSACIÓN ===\n${recentHistoryText}\n` : ''}
=== MENSAJE DEL USUARIO ===
${userMessage}

Responde en español, con formato Markdown claro, directo, estructurado y útil.`;
  }

  // Ejecutar acción de inserción espacial devuelta por la IA en el tablero destino (Apunte o Añadir Recurso)
  // Tablero destino de una acción del Cerebro (sin crear nada): por id, por título exacto o por parte del título
  function resolveBrainActionTargetBoard(actionObj) {
    const requested = actionObj.boardId || (brainAiTargetBoardSelect?.value !== 'auto' ? brainAiTargetBoardSelect?.value : currentActiveBoardId) || 'dev_ai';
    const needle = String(requested).toLowerCase();
    const boardMeta = workspaceBoards.find(b => b.id.toLowerCase() === needle) ||
                      workspaceBoards.find(b => (b.title || '').toLowerCase() === needle) ||
                      (needle ? workspaceBoards.find(b => (b.title || '').toLowerCase().includes(needle)) : null);
    if (boardMeta) return { boardMeta, willCreate: false };
    if (actionObj.createNewBoardIfMissing && actionObj.newBoardTitle) {
      return { boardMeta: null, willCreate: true, newTitle: actionObj.newBoardTitle };
    }
    return { boardMeta: workspaceBoards.find(b => b.id === (currentActiveBoardId || 'dev_ai')) || workspaceBoards[0], willCreate: false };
  }

  function isBrainResourceAction(actionObj, userPromptText = '') {
    return String(actionObj.action || '').toLowerCase() === 'insert_resource' ||
      String(actionObj.summaryMode || '').toLowerCase() === 'recurso' ||
      Boolean(actionObj.resourceCaption && !actionObj.noteText) ||
      /añade este recurso|añadir recurso|guardar recurso/i.test(String(userPromptText || ''));
  }

  async function executeBrainAiAction(actionObj, userPromptText = '') {
    if (!actionObj || typeof actionObj !== 'object') return null;

    const resolved = resolveBrainActionTargetBoard(actionObj);
    let boardMeta = resolved.boardMeta;
    if (resolved.willCreate) {
      boardMeta = await createNewBoard(resolved.newTitle);
    }
    if (!boardMeta) return null;
    const targetBoardId = boardMeta.id;

    // Cargar datos actuales del tablero destino
    const targetBoardData = await loadSingleBoardForBrain(targetBoardId);
    // En el tablero abierto, el paso de deshacer se guarda antes de tocar nada (también la altura del marco)
    const isActiveTarget = targetBoardId === currentActiveBoardId;
    if (isActiveTarget) engine.saveSnapshot();

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const currentMaxZ = targetBoardData.items.reduce((max, it) => Math.max(max, typeof it.zIndex === 'number' ? it.zIndex : 10), 10);

    const isResourceAction = isBrainResourceAction(actionObj, userPromptText);

    const createdItems = [];
    let primaryItemId = null;
    let placement = null;
    // Altura original del marco ampliado, para poder deshacer la inserción
    let expandedFrame = null;

    if (isResourceAction) {
      placement = computeNextResourcePlacement(targetBoardData, actionObj.frameTitle, actionObj.coords);

      if (placement.mode === 'inside_existing_frame' && placement.frameId) {
        const frameInBoard = targetBoardData.items.find(it => it.id === placement.frameId);
        if (frameInBoard && placement.expandFrameHeightTo > (frameInBoard.height || 0)) {
          expandedFrame = { id: frameInBoard.id, prevHeight: frameInBoard.height };
          frameInBoard.height = placement.expandFrameHeightTo;
          frameInBoard.updatedAt = nowIso;
        }
      }

      const cleanUrl = String(actionObj.url || '').trim();
      const embedId = `embed_${now}_${Math.random().toString(36).substr(2, 4)}`;
      primaryItemId = embedId;

      createdItems.push({
        id: embedId,
        type: 'embed',
        parentId: placement.frameId || null,
        createdAt: nowIso,
        updatedAt: nowIso,
        x: placement.embedRect.x,
        y: placement.embedRect.y,
        width: placement.embedRect.width,
        height: placement.embedRect.height,
        title: actionObj.embedTitle || (cleanUrl ? engine.extractTitle(cleanUrl) : 'Recurso'),
        domain: cleanUrl ? engine.extractDomain(cleanUrl) : 'RECURSO',
        url: cleanUrl,
        src: '',
        description: actionObj.embedDescription || actionObj.noteText || '',
        zIndex: currentMaxZ + 2
      });

      const rawCaption = actionObj.resourceCaption || actionObj.noteTitle || actionObj.embedTitle || 'Recurso';
      const cleanCaption = String(rawCaption)
        .replace(/^[•\-*]\s*/, '')
        .split('\n')[0]
        .trim();

      const captionId = `text_${now + 1}_${Math.random().toString(36).substr(2, 4)}`;
      createdItems.push({
        id: captionId,
        type: 'text',
        parentId: placement.frameId || null,
        createdAt: nowIso,
        updatedAt: nowIso,
        x: placement.captionRect.x,
        y: placement.captionRect.y,
        width: placement.captionRect.width,
        height: placement.captionRect.height,
        text: cleanCaption,
        fontSize: 20,
        isBold: false,
        fillColor: null,
        color: '#1a1a1a',
        textAlign: 'left',
        zIndex: currentMaxZ + 3
      });
    } else {
      const effectiveSummaryMode = String(actionObj.summaryMode || currentBrainNoteSummaryMode || 'medio').toLowerCase();
      placement = computeNextSmartPlacement(targetBoardData, actionObj.frameTitle, effectiveSummaryMode);

      // Ajustar dinámicamente la altura si el texto del apunte es muy extenso (especialmente en modo Desarrollado)
      if (actionObj.noteText) {
        const rawNoteStr = String(actionObj.noteText);
        const estimatedLines = rawNoteStr.split('\n').reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / 44)), 0) + 3;
        const estimatedNoteH = Math.max(placement.noteRect.height, Math.min(620, estimatedLines * 24 + 44));
        if (estimatedNoteH > placement.noteRect.height) {
          const extraH = estimatedNoteH - placement.noteRect.height;
          placement.noteRect.height = estimatedNoteH;
          if (placement.newFrameRect) {
            placement.newFrameRect.height += extraH;
          }
          if (placement.expandFrameHeightTo) {
            placement.expandFrameHeightTo += extraH;
          }
        }
      }

      // Si el usuario especificó coordenadas manuales explícitas (ej: copiadas con la herramienta Dev Inspector)
      if (actionObj.coords && typeof actionObj.coords.x === 'number' && typeof actionObj.coords.y === 'number') {
        const customW = Math.max(300, actionObj.coords.width || 720);
        const customH = Math.max(200, actionObj.coords.height || 420);
        placement = {
          mode: 'new_frame',
          newFrameRect: {
            x: actionObj.coords.x,
            y: actionObj.coords.y,
            width: customW,
            height: customH
          },
          headerRect: {
            x: actionObj.coords.x + 28,
            y: actionObj.coords.y + 24,
            width: customW - 56,
            height: 38
          },
          embedRect: {
            x: actionObj.coords.x + 28,
            y: actionObj.coords.y + 78,
            width: actionObj.url ? Math.min(340, Math.round(customW * 0.46)) : customW - 56,
            height: Math.max(160, customH - 106)
          },
          noteRect: {
            x: actionObj.coords.x + (actionObj.url ? Math.min(340, Math.round(customW * 0.46)) + 52 : 28),
            y: actionObj.coords.y + 78,
            width: actionObj.url ? (customW - Math.min(340, Math.round(customW * 0.46)) - 80) : customW - 56,
            height: Math.max(160, customH - 106)
          }
        };
      }

      if (placement.mode === 'inside_existing_frame') {
        const frameInBoard = targetBoardData.items.find(it => it.id === placement.frameId);
        if (frameInBoard && placement.expandFrameHeightTo > (frameInBoard.height || 0)) {
          expandedFrame = { id: frameInBoard.id, prevHeight: frameInBoard.height };
          frameInBoard.height = placement.expandFrameHeightTo;
          frameInBoard.updatedAt = nowIso;
        }

        if (actionObj.url) {
          const cleanUrl = actionObj.url.trim();
          const embedId = `embed_${now}_${Math.random().toString(36).substr(2, 4)}`;
          primaryItemId = embedId;
          createdItems.push({
            id: embedId,
            type: 'embed',
            parentId: placement.frameId,
            createdAt: nowIso,
            updatedAt: nowIso,
            x: placement.embedRect.x,
            y: placement.embedRect.y,
            width: placement.embedRect.width,
            height: placement.embedRect.height,
            title: actionObj.embedTitle || engine.extractTitle(cleanUrl),
            domain: engine.extractDomain(cleanUrl),
            url: cleanUrl,
            src: '',
            description: actionObj.embedDescription || '',
            zIndex: currentMaxZ + 2
          });
        }

        if (actionObj.noteText || actionObj.noteTitle) {
          const noteId = `text_${now + 1}_${Math.random().toString(36).substr(2, 4)}`;
          if (!primaryItemId) primaryItemId = noteId;
          const fullNoteText = actionObj.noteTitle
            ? `${actionObj.noteTitle.toUpperCase()}\n\n${actionObj.noteText || ''}`
            : (actionObj.noteText || '');
          createdItems.push({
            id: noteId,
            type: 'text',
            parentId: placement.frameId,
            createdAt: nowIso,
            updatedAt: nowIso,
            x: actionObj.url ? placement.noteRect.x : placement.embedRect.x,
            y: placement.noteRect.y,
            width: actionObj.url ? placement.noteRect.width : 680,
            height: placement.noteRect.height,
            text: fullNoteText.trim(),
            fontSize: 16,
            color: '#f1f5f9',
            textColor: '#f1f5f9',
            fillColor: '#161b26',
            zIndex: currentMaxZ + 3
          });
        }
      } else {
        // Crear un nuevo marco curado siguiendo BoardInstructorAI.md
        const frameId = `frame_${now}_${Math.random().toString(36).substr(2, 4)}`;
        primaryItemId = frameId;
        const frameItem = {
          id: frameId,
          type: 'frame',
          createdAt: nowIso,
          updatedAt: nowIso,
          x: placement.newFrameRect.x,
          y: placement.newFrameRect.y,
          width: placement.newFrameRect.width,
          height: placement.newFrameRect.height,
          title: actionObj.frameTitle || actionObj.embedTitle || 'Apunte Cerebro IA',
          fillColor: '#0f141d',
          zIndex: currentMaxZ + 1
        };
        createdItems.push(frameItem);

        const headerId = `text_${now + 1}_${Math.random().toString(36).substr(2, 4)}`;
        createdItems.push({
          id: headerId,
          type: 'text',
          parentId: frameId,
          createdAt: nowIso,
          updatedAt: nowIso,
          x: placement.headerRect.x,
          y: placement.headerRect.y,
          width: placement.headerRect.width,
          height: placement.headerRect.height,
          text: (actionObj.noteTitle || actionObj.embedTitle || actionObj.frameTitle || 'NUEVO RECURSO REGISTRADO').toUpperCase(),
          fontSize: 22,
          isBold: true,
          color: '#f1f5f9',
          textColor: '#f1f5f9',
          fillColor: '#161b26',
          zIndex: currentMaxZ + 2
        });

        if (actionObj.url) {
          const cleanUrl = actionObj.url.trim();
          const embedId = `embed_${now + 2}_${Math.random().toString(36).substr(2, 4)}`;
          primaryItemId = embedId;
          createdItems.push({
            id: embedId,
            type: 'embed',
            parentId: frameId,
            createdAt: nowIso,
            updatedAt: nowIso,
            x: placement.embedRect.x,
            y: placement.embedRect.y,
            width: placement.embedRect.width,
            height: placement.embedRect.height,
            title: actionObj.embedTitle || engine.extractTitle(cleanUrl),
            domain: engine.extractDomain(cleanUrl),
            url: cleanUrl,
            src: '',
            description: actionObj.embedDescription || '',
            zIndex: currentMaxZ + 3
          });
        }

        if (actionObj.noteText) {
          const noteId = `text_${now + 3}_${Math.random().toString(36).substr(2, 4)}`;
          createdItems.push({
            id: noteId,
            type: 'text',
            parentId: frameId,
            createdAt: nowIso,
            updatedAt: nowIso,
            x: actionObj.url ? placement.noteRect.x : placement.embedRect.x,
            y: placement.noteRect.y,
            width: actionObj.url ? placement.noteRect.width : (placement.newFrameRect.width - 60),
            height: placement.noteRect.height,
            text: String(actionObj.noteText).trim(),
            fontSize: 16,
            color: '#e2e8f0',
            textColor: '#e2e8f0',
            fillColor: '#161b26',
            zIndex: currentMaxZ + 4
          });
        }
      }
    }

    if (createdItems.length === 0) return null;

    // Si el tablero destino es el que está abierto actualmente en el lienzo
    if (isActiveTarget) {
      engine.items.push(...createdItems);
      engine.selectedItemIds.clear();
      createdItems.forEach(it => engine.selectedItemIds.add(it.id));
      engine.render();
      updateMinimap();
      await autoSaveBoardImmediately(targetBoardId);
    } else {
      // Guardar directamente en el tablero destino (IndexedDB + LocalStorage + Disco JSON)
      targetBoardData.items.push(...createdItems);
      await saveStoredBoardItems(targetBoardId, targetBoardData.items);
    }

    return {
      kind: isResourceAction ? 'resource' : 'knowledge',
      boardId: targetBoardId,
      boardTitle: boardMeta.title || targetBoardId,
      primaryItemId,
      createdIds: createdItems.map(it => it.id),
      expandedFrame,
      createdCount: createdItems.length,
      coords: placement.embedRect || placement.newFrameRect
    };
  }

  // Aplicar cambios a los elementos de un tablero, esté abierto en el lienzo o guardado.
  // mutate(items) devuelve un resultado (o null si no hay nada que cambiar).
  async function mutateBoardItemsForBrain(boardId, mutate) {
    if (boardId === currentActiveBoardId) {
      engine.saveSnapshot();
      const result = mutate(engine.items);
      engine.render();
      updateMinimap();
      if (engine.selectedItemIds.size > 0) syncPropertiesBarWithSelection();
      await autoSaveBoardImmediately(boardId);
      return result;
    }
    const data = await loadSingleBoardForBrain(boardId);
    const result = mutate(data.items);
    if (result !== null) await saveStoredBoardItems(boardId, data.items);
    return result;
  }

  // Deshacer una inserción del Cerebro: quita lo creado y devuelve el marco a su altura
  async function undoBrainInsertion(result) {
    const ids = new Set(result.createdIds || []);
    return mutateBoardItemsForBrain(result.boardId, (items) => {
      const before = items.length;
      for (let i = items.length - 1; i >= 0; i--) {
        if (ids.has(items[i].id)) items.splice(i, 1);
      }
      if (result.expandedFrame) {
        const frame = items.find(it => it.id === result.expandedFrame.id);
        if (frame) frame.height = result.expandedFrame.prevHeight;
      }
      if (result.boardId === currentActiveBoardId) {
        engine.selectedItemIds.clear();
        if (engine.onSelectionChange) engine.onSelectionChange([]);
      }
      return before - items.length;
    });
  }

  // ---------- Actualizar un apunte existente (acción "update_item") ----------

  // Buscar el elemento a actualizar: primero en el tablero indicado y, si no, en todos
  async function findBoardItemForBrain(boardId, itemId) {
    if (!itemId) return null;
    const lookIn = async (bId) => {
      const data = await loadSingleBoardForBrain(bId);
      const item = data.items.find(it => String(it.id) === String(itemId));
      return item ? { boardId: bId, boardTitle: data.title, item } : null;
    };
    const hinted = boardId ? resolveBrainActionTargetBoard({ boardId }).boardMeta : null;
    if (hinted && workspaceBoards.some(b => b.id === hinted.id)) {
      const found = await lookIn(hinted.id);
      if (found) return found;
    }
    for (const b of workspaceBoards) {
      if (hinted && b.id === hinted.id) continue;
      const found = await lookIn(b.id);
      if (found) return found;
    }
    return null;
  }

  // Campos que cambia la propuesta, según el tipo de elemento
  function getBrainUpdateChanges(actionObj, item) {
    const changes = {};
    const newText = actionObj.newText ?? actionObj.text ?? actionObj.noteText;
    if (item.type === 'frame') {
      const t = actionObj.newTitle ?? newText;
      if (typeof t === 'string') changes.title = t.trim();
    } else if (item.type === 'embed' || item.type === 'preview') {
      if (typeof actionObj.newTitle === 'string') changes.title = actionObj.newTitle.trim();
      const d = actionObj.newDescription ?? newText;
      if (typeof d === 'string') changes.description = d.trim();
    } else if (typeof newText === 'string') {
      changes.text = newText.trim();
    }
    return changes;
  }

  function describeItemContent(item, changes = null) {
    const fields = changes ? Object.keys(changes) : ['title', 'text', 'description'];
    return fields.map(f => (changes ? changes[f] : item[f])).filter(v => typeof v === 'string' && v.trim()).join('\n\n');
  }

  async function applyBrainItemUpdate(target, changes) {
    return mutateBoardItemsForBrain(target.boardId, (items) => {
      const it = items.find(i => String(i.id) === String(target.itemId));
      if (!it) return null;
      const prev = {};
      ['text', 'title', 'description', 'height', 'updatedAt', 'reviewedAt'].forEach(k => { prev[k] = it[k]; });
      Object.assign(it, changes);
      const nowIso = new Date().toISOString();
      it.updatedAt = nowIso;
      it.reviewedAt = nowIso;

      // Que el texto nuevo quepa: crece la nota y, si hace falta, su marco
      let frameChange = null;
      if (changes.text !== undefined && (it.type === 'text' || it.type === 'sticky_note')) {
        const needed = engine.measureTextItemHeight(it);
        if (needed > (it.height || 0)) it.height = needed;
        const frame = it.parentId ? items.find(f => f.id === it.parentId && f.type === 'frame') : null;
        if (frame && it.y + it.height + 30 > frame.y + frame.height) {
          frameChange = { id: frame.id, prevHeight: frame.height };
          frame.height = Math.round(it.y + it.height + 30 - frame.y);
        }
      }
      return { prev, frameChange };
    });
  }

  async function undoBrainItemUpdate(target, applied) {
    return mutateBoardItemsForBrain(target.boardId, (items) => {
      const it = items.find(i => String(i.id) === String(target.itemId));
      if (!it) return null;
      Object.entries(applied.prev).forEach(([k, v]) => {
        if (v === undefined) delete it[k];
        else it[k] = v;
      });
      if (applied.frameChange) {
        const frame = items.find(f => f.id === applied.frameChange.id);
        if (frame) frame.height = applied.frameChange.prevHeight;
      }
      return true;
    });
  }

  // ---------- Propuestas del Cerebro: vista previa antes de tocar el tablero ----------
  const brainAiPendingActions = new Map();
  let brainAiPendingSeq = 0;

  function registerBrainActionProposal(actionObj, userText) {
    const id = `proposal_${Date.now()}_${++brainAiPendingSeq}`;
    const isUpdate = String(actionObj.action || '').toLowerCase() === 'update_item';
    brainAiPendingActions.set(id, {
      actionObj,
      userText,
      kind: isUpdate ? 'update' : (isBrainResourceAction(actionObj, userText) ? 'resource' : 'knowledge'),
      status: 'pending'
    });
    return id;
  }

  function renderBrainProposalMessage(card, html) {
    card.innerHTML = `<div class="brain-ai-proposal-done">${html}</div>`;
  }

  // Las tarjetas se completan después de añadir el mensaje: bajar el chat para que se vean enteras
  function scrollBrainChatToEnd(card) {
    const isLastMessage = brainAiMessages && card && brainAiMessages.lastElementChild?.contains(card);
    if (isLastMessage) brainAiMessages.scrollTop = brainAiMessages.scrollHeight;
  }

  async function renderBrainActionProposal(card, proposalId) {
    const pending = brainAiPendingActions.get(proposalId);
    if (!pending) return;
    if (pending.kind === 'update') {
      await renderBrainUpdateProposal(card, proposalId);
      return;
    }
    const { actionObj, kind } = pending;
    const resolved = resolveBrainActionTargetBoard(actionObj);
    const summaryMode = String(actionObj.summaryMode || currentBrainNoteSummaryMode || 'medio').toLowerCase();
    const modeLabel = summaryMode.includes('desarrollado') ? 'desarrollado' : (summaryMode.includes('breve') ? 'breve' : 'medio');

    let optionsHtml = workspaceBoards.map(b =>
      `<option value="${escapeHtmlText(b.id)}"${!resolved.willCreate && resolved.boardMeta?.id === b.id ? ' selected' : ''}>${escapeHtmlText(b.title || b.id)}</option>`
    ).join('');
    if (resolved.willCreate) {
      optionsHtml = `<option value="__new__" selected>Nuevo tablero: ${escapeHtmlText(resolved.newTitle)}</option>` + optionsHtml;
    }

    const title = kind === 'resource'
      ? (actionObj.embedTitle || actionObj.url || 'Recurso')
      : (actionObj.noteTitle || actionObj.frameTitle || actionObj.embedTitle || 'Apunte');
    const kindLabel = kind === 'resource' ? '🔗 Recurso' : `✍️ Apunte · ${modeLabel}`;

    card.innerHTML = `
      <div class="brain-ai-proposal-head">
        <span class="brain-ai-proposal-kind">${kindLabel}</span>
        <span class="brain-ai-proposal-title">${escapeHtmlText(title)}</span>
      </div>
      <label class="brain-ai-proposal-row">
        <span>Tablero</span>
        <select class="brain-ai-proposal-board">${optionsHtml}</select>
      </label>
      <div class="brain-ai-proposal-where">Calculando dónde colocarlo…</div>
      <div class="brain-ai-proposal-dup" style="display: none;"></div>
      <div class="brain-ai-proposal-actions">
        <button type="button" class="brain-ai-proposal-btn primary" data-proposal-insert>Insertar</button>
        <button type="button" class="brain-ai-proposal-btn" data-proposal-discard>Descartar</button>
      </div>
    `;

    scrollBrainChatToEnd(card);
    const select = card.querySelector('.brain-ai-proposal-board');
    const where = card.querySelector('.brain-ai-proposal-where');
    const refreshWhere = async () => {
      const boardChoice = select.value;
      if (boardChoice === '__new__') {
        where.textContent = `Se creará el tablero «${resolved.newTitle}» con un marco nuevo`;
        return;
      }
      const data = await loadSingleBoardForBrain(boardChoice);
      if (select.value !== boardChoice) return;
      if (kind === 'resource') {
        const placement = computeNextResourcePlacement(data, actionObj.frameTitle, actionObj.coords);
        const frame = placement.frameId ? data.items.find(it => it.id === placement.frameId) : null;
        where.textContent = frame ? `Dentro del marco «${frame.title || 'sin título'}»` : 'Tarjeta compacta junto al contenido del tablero';
      } else {
        const placement = computeNextSmartPlacement(data, actionObj.frameTitle, summaryMode);
        where.textContent = placement.mode === 'inside_existing_frame'
          ? `Dentro del marco «${placement.frameTitle}»`
          : `En un marco nuevo «${actionObj.frameTitle || actionObj.embedTitle || 'Apunte Cerebro IA'}»`;
      }
    };
    select.addEventListener('change', refreshWhere);
    refreshWhere();

    if (actionObj.url) {
      findSavedUrlOccurrences(actionObj.url).then(found => {
        if (found.length === 0 || !card.isConnected) return;
        const dup = card.querySelector('.brain-ai-proposal-dup');
        if (!dup) return;
        dup.innerHTML = `⚠️ Ya tienes este enlace en ${escapeHtmlText(describeUrlOccurrence(found[0]))}${found.length > 1 ? ` y ${found.length - 1} sitio(s) más` : ''} `;
        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'brain-ai-proposal-link';
        viewBtn.textContent = 'Ver';
        viewBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          jumpToBoardAndItemFromAi(found[0].boardId, found[0].itemId);
        });
        dup.appendChild(viewBtn);
        dup.style.display = 'block';
        scrollBrainChatToEnd(card);
      }).catch(() => {});
    }

    card.querySelector('[data-proposal-insert]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (pending.status !== 'pending') return;
      pending.status = 'applying';
      card.querySelectorAll('button, select').forEach(el => { el.disabled = true; });
      const actionToRun = { ...actionObj };
      if (select.value !== '__new__') {
        actionToRun.boardId = select.value;
        actionToRun.createNewBoardIfMissing = false;
      }
      try {
        const result = await executeBrainAiAction(actionToRun, pending.userText);
        if (!result) throw new Error('No se pudo colocar');
        pending.status = 'applied';
        pending.result = result;
        renderBrainActionResult(card, proposalId);
      } catch (err) {
        pending.status = 'pending';
        card.querySelectorAll('button, select').forEach(el => { el.disabled = false; });
        showDevToast(`No se pudo insertar: ${err.message || err}`);
      }
    });

    card.querySelector('[data-proposal-discard]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      pending.status = 'discarded';
      renderBrainProposalMessage(card, 'Propuesta descartada. No se ha tocado ningún tablero.');
    });
  }

  function renderBrainActionResult(card, proposalId) {
    const pending = brainAiPendingActions.get(proposalId);
    const r = pending?.result;
    if (!r) return;
    const isUpdate = pending.kind === 'update';
    const coordsText = r.coords ? `X:${Math.round(r.coords.x || 0)}, Y:${Math.round(r.coords.y || 0)}` : '';
    card.innerHTML = `
      <div class="brain-ai-action-card-header">
        <span>✓ ${isUpdate ? 'Apunte actualizado' : 'Colocado'} en "${escapeHtmlText(r.boardTitle)}"</span>
        <span>${coordsText}</span>
      </div>
      <div class="brain-ai-proposal-actions">
        <button type="button" class="brain-ai-jump-btn" data-board="${escapeHtmlText(r.boardId)}" data-item="${escapeHtmlText(r.primaryItemId || '')}">Abrir y hacer zoom →</button>
        <button type="button" class="brain-ai-proposal-btn" data-proposal-undo>Deshacer</button>
      </div>
    `;
    card.querySelector('[data-proposal-undo]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (pending.status !== 'applied') return;
      pending.status = 'undoing';
      card.querySelectorAll('button').forEach(el => { el.disabled = true; });
      try {
        if (isUpdate) await undoBrainItemUpdate(pending.target, pending.applied);
        else await undoBrainInsertion(r);
        pending.status = 'undone';
        renderBrainProposalMessage(card, isUpdate
          ? `↩ Deshecho: el apunte de «${escapeHtmlText(r.boardTitle)}» vuelve a estar como antes.`
          : `↩ Deshecho: se ha quitado de «${escapeHtmlText(r.boardTitle)}».`);
      } catch (err) {
        pending.status = 'applied';
        card.querySelectorAll('button').forEach(el => { el.disabled = false; });
        showDevToast(`No se pudo deshacer: ${err.message || err}`);
      }
    });
  }

  async function renderBrainUpdateProposal(card, proposalId) {
    const pending = brainAiPendingActions.get(proposalId);
    const { actionObj } = pending;
    card.innerHTML = '<div class="brain-ai-proposal-where">Buscando el apunte…</div>';
    const found = await findBoardItemForBrain(actionObj.boardId, actionObj.itemId);
    if (!found) {
      pending.status = 'discarded';
      renderBrainProposalMessage(card, '⚠️ No encuentro el apunte que quiere actualizar (puede que se haya borrado o que el id no sea correcto).');
      return;
    }
    const changes = getBrainUpdateChanges(actionObj, found.item);
    if (Object.keys(changes).length === 0) {
      pending.status = 'discarded';
      renderBrainProposalMessage(card, '⚠️ La propuesta no trae texto nuevo para el apunte.');
      return;
    }
    pending.target = { boardId: found.boardId, itemId: found.item.id };
    const before = describeItemContent(found.item, Object.fromEntries(Object.keys(changes).map(k => [k, found.item[k]])));
    const after = describeItemContent(found.item, changes);

    card.innerHTML = `
      <div class="brain-ai-proposal-head">
        <span class="brain-ai-proposal-kind">✏️ Actualizar apunte</span>
        <span class="brain-ai-proposal-title">en «${escapeHtmlText(found.boardTitle)}»</span>
      </div>
      ${actionObj.reason ? `<div class="brain-ai-proposal-reason">${escapeHtmlText(actionObj.reason)}</div>` : ''}
      <div class="brain-ai-proposal-diff">
        <div class="brain-ai-diff-label">Ahora</div>
        <div class="brain-ai-diff-before">${escapeHtmlText(before || '(vacío)')}</div>
        <div class="brain-ai-diff-label">Propuesta</div>
        <div class="brain-ai-diff-after">${escapeHtmlText(after)}</div>
      </div>
      <div class="brain-ai-proposal-actions">
        <button type="button" class="brain-ai-proposal-btn primary" data-proposal-apply>Aplicar cambio</button>
        <button type="button" class="brain-ai-proposal-btn" data-board="${escapeHtmlText(found.boardId)}" data-item="${escapeHtmlText(found.item.id)}">Ver apunte</button>
        <button type="button" class="brain-ai-proposal-btn" data-proposal-discard>Descartar</button>
      </div>
    `;
    scrollBrainChatToEnd(card);

    card.querySelector('[data-proposal-apply]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (pending.status !== 'pending') return;
      pending.status = 'applying';
      card.querySelectorAll('button').forEach(el => { el.disabled = true; });
      try {
        const applied = await applyBrainItemUpdate(pending.target, changes);
        if (!applied) throw new Error('el apunte ya no existe');
        pending.status = 'applied';
        pending.applied = applied;
        pending.result = { boardId: found.boardId, boardTitle: found.boardTitle, primaryItemId: found.item.id, coords: { x: found.item.x, y: found.item.y } };
        renderBrainActionResult(card, proposalId);
      } catch (err) {
        pending.status = 'pending';
        card.querySelectorAll('button').forEach(el => { el.disabled = false; });
        showDevToast(`No se pudo actualizar: ${err.message || err}`);
      }
    });

    card.querySelector('[data-proposal-discard]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      pending.status = 'discarded';
      renderBrainProposalMessage(card, 'Propuesta descartada. El apunte no se ha tocado.');
    });
  }

  // Fallback gratuito instantáneo sin configuración (0 MB adicionales en el instalador)
  async function callFreeIntegratedGeminiFallback(fullPrompt) {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini',
        messages: [{ role: 'user', content: fullPrompt }],
        private: true
      })
    });
    if (!res.ok) {
      throw new Error('Introduce tu API Key gratuita de Google Gemini 2.5 Flash en Configurar Brain (⚙️).');
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    if (!content.trim()) {
      throw new Error('Introduce tu API Key gratuita de Google Gemini 2.5 Flash en Configurar Brain (⚙️).');
    }
    return content.trim();
  }

  // Invocar al proveedor de IA configurado (Claude CLI, Gemini CLI, Gemini 2.5 Flash Gratis, API Keys u Ollama)
  // Mensaje legible para un fallo del CLI local (sesión caducada, sin permiso, etc.)
  function describeAiCliError(raw, code, isClaude) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!text) return `El CLI finalizó con código ${code}`;
    if (/failed to authenticate|not logged in|please (run )?.*login|invalid api key|oauth token|auth login/i.test(text)) {
      return isClaude
        ? `Claude Code no tiene la sesión iniciada o ha caducado. Abre un terminal y ejecuta «claude auth login». (${text.slice(0, 160)})`
        : `Gemini CLI no tiene la sesión iniciada. Abre un terminal, ejecuta «gemini» e inicia sesión. (${text.slice(0, 160)})`;
    }
    return text.slice(0, 400);
  }

  async function callConfiguredAiProvider(fullPrompt) {
    const provider = brainAiSettings.provider || 'claude_cli';
    const selectedModel = (brainAiSettings.model || '').trim();
    const selectedEffort = (brainAiSettings.effort || 'medium').trim();

    // 1. CLAUDE CODE CLI LOCAL O GEMINI CLI LOCAL
    if (provider === 'claude_cli' || provider === 'gemini_cli') {
      if (typeof window !== 'undefined' && typeof window.require === 'function') {
        const { spawn } = window.require('child_process');
        const isClaude = provider === 'claude_cli';
        const defaultCmd = isClaude
          ? (detectDefaultClaudeCliPath() || 'claude')
          : (detectDefaultGeminiCliPath() || 'gemini');
        const cmd = (brainAiSettings.cliPath && brainAiSettings.cliPath.trim()) || defaultCmd;
        const args = isClaude
          ? [
              '-p',
              '--model', selectedModel || 'sonnet',
              '--effort', selectedEffort || 'medium',
              '--tools', ''
            ]
          : [
              '-p', '',
              '-m', selectedModel || 'gemini-2.5-flash'
            ];

        try {
          return await new Promise((resolve, reject) => {
            let stdout = '';
            let stderr = '';
            let finished = false;

            const child = spawn(cmd, args, {
              cwd: process.cwd(),
              env: { ...process.env, FORCE_COLOR: '0' },
              windowsHide: true,
              shell: cmd.endsWith('.cmd') || cmd.endsWith('.bat') || (!cmd.includes('\\') && !cmd.includes('/'))
            });

            const timeoutId = setTimeout(() => {
              if (!finished) {
                finished = true;
                try { child.kill(); } catch (e) {}
                reject(new Error('Tiempo de espera agotado esperando al CLI local (90s).'));
              }
            }, 90000);

            child.stdout.on('data', (chunk) => {
              stdout += chunk.toString('utf8');
            });
            child.stderr.on('data', (chunk) => {
              stderr += chunk.toString('utf8');
            });
            child.on('error', (err) => {
              if (finished) return;
              finished = true;
              clearTimeout(timeoutId);
              reject(err);
            });
            child.on('close', (code) => {
              if (finished) return;
              finished = true;
              clearTimeout(timeoutId);
              if (code === 0 && stdout.trim()) {
                resolve(stdout.trim());
              } else {
                // Con un código de error, lo que sale (también por stdout, como «Failed to authenticate…» de Claude Code)
                // es un aviso del CLI, no una respuesta: nunca debe acabar como texto en el tablero
                reject(new Error(describeAiCliError(stdout.trim() || stderr.trim(), code, isClaude)));
              }
            });

            try {
              child.stdin.write(fullPrompt, 'utf8');
              child.stdin.end();
            } catch (eWrite) {
              clearTimeout(timeoutId);
              reject(eWrite);
            }
          });
        } catch (cliErr) {
          // Si el usuario no tiene el ejecutable instalado en este PC, hacer fallback transparente a IA gratuita en la nube
          const errMsg = String(cliErr?.message || cliErr || '');
          if (errMsg.includes('ENOENT') || errMsg.includes('no se reconoce') || errMsg.includes('not recognized') || errMsg.includes('código 1')) {
            if ((brainAiSettings.apiKey || '').trim()) {
              brainAiSettings.provider = 'gemini_api';
              brainAiSettings.model = 'gemini-2.5-flash';
              syncBrainAiHeaderBadges();
            } else {
              return await callFreeIntegratedGeminiFallback(fullPrompt);
            }
          } else {
            throw cliErr;
          }
        }
      }
    }

    // 2. ANTHROPIC CLAUDE API KEY
    if (provider === 'claude_api') {
      const apiKey = (brainAiSettings.apiKey || '').trim();
      if (!apiKey) throw new Error('Introduce tu API Key de Anthropic Claude en Configurar Brain (⚙️).');
      const model = selectedModel || 'claude-sonnet-5-5';
      // Los modelos 5.5 piensan siempre: el esfuerzo (medium por defecto) es lo que regula cuánto,
      // y el pensamiento también cuenta en max_tokens. Sonnet y Opus 5.5 pasan a otro modelo si rechazan.
      const hasServerFallback = /sonnet-5-5|opus-5-5/.test(model);
      const headers = {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      };
      if (hasServerFallback) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          max_tokens: 16000,
          output_config: { effort: selectedEffort || 'medium' },
          ...(hasServerFallback ? { fallbacks: 'default' } : {}),
          messages: [{ role: 'user', content: fullPrompt }]
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `Error HTTP ${res.status} en Claude API`);
      if (data?.stop_reason === 'refusal') {
        throw new Error('Claude ha rechazado esta petición por sus filtros de seguridad. Prueba a reformularla.');
      }
      // La respuesta empieza con bloques de pensamiento (vacíos): solo interesan los de texto
      return (data?.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    }

    // 3. GOOGLE GEMINI 2.5 FLASH (GRATIS / API KEY OFICIAL + MODO ZERO-CONFIG)
    if (provider === 'gemini_api') {
      const apiKey = (brainAiSettings.apiKey || '').trim();
      // Si el usuario recién descargó Brain Board y aún no ha pegado su API Key de AI Studio, usar modo gratuito integrado
      if (!apiKey) {
        return await callFreeIntegratedGeminiFallback(fullPrompt);
      }
      const model = selectedModel || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const generationConfig = {
        temperature: 0.35,
        maxOutputTokens: 4096
      };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: fullPrompt }] }],
          generationConfig
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `Error HTTP ${res.status} en Google Gemini API`);
      const parts = data?.candidates?.[0]?.content?.parts || [];
      return parts.filter(p => !p.thought).map(p => p.text || '').join('\n') || '';
    }

    // 4. OPENAI API KEY
    if (provider === 'openai_api') {
      const apiKey = (brainAiSettings.apiKey || '').trim();
      if (!apiKey) throw new Error('Introduce tu API Key de OpenAI en Configurar Brain (⚙️).');
      const model = selectedModel || 'gpt-4o';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: fullPrompt }]
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `Error HTTP ${res.status} en OpenAI API`);
      return data?.choices?.[0]?.message?.content || '';
    }

    // 5. OLLAMA LOCAL
    if (provider === 'ollama') {
      const endpoint = (brainAiSettings.apiKey || 'http://localhost:11434').replace(/\/$/, '');
      const model = selectedModel || 'llama3.1';
      const res = await fetch(`${endpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: fullPrompt, stream: false })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Error conectando a Ollama en ${endpoint}`);
      return data?.response || '';
    }

    throw new Error('Proveedor de IA no reconocido.');
  }

  // Navegar y hacer zoom a un tablero y elemento específico al pulsar una cita interactiva en el chat
  async function jumpToBoardAndItemFromAi(boardId, itemId = null) {
    if (!boardId) return;
    const homeVisible = document.getElementById('home-screen')?.style.display !== 'none';
    if (currentActiveBoardId !== boardId || homeVisible) {
      // Si el tablero ya es el activo, openBoardTab no sale de la pantalla de inicio por sí solo
      if (homeVisible && currentActiveBoardId === boardId) hideHomeScreen();
      await openBoardTab(boardId);
    }
    if (itemId && engine && Array.isArray(engine.items)) {
      const target = engine.items.find(it => String(it.id) === String(itemId));
      if (target) {
        engine.selectedItemIds.clear();
        engine.selectedItemIds.add(target.id);
        // hideHomeScreen redimensiona el lienzo tras 50 ms: encuadrar después para usar el tamaño real
        setTimeout(() => {
          engine.focusOnItem(target, 1);
          if (engine.onSelectionChange) engine.onSelectionChange([target.id]);
        }, homeVisible ? 80 : 0);
      }
    }
  }
  window.jumpToBoardAndItemFromAi = jumpToBoardAndItemFromAi;

  // Renderizar Markdown ligero + botones interactivos [[cite:boardId|itemId|Label]]
  function formatAiMarkdownToHtml(rawText) {
    if (!rawText) return '';
    // Extraer bloques <brainboard_action> para no mostrarlos crudos
    const cleanText = String(rawText).replace(/<brainboard_action>[\s\S]*?<\/brainboard_action>/gi, '').trim();

    // También las comillas: el texto de la IA (que puede venir influido por una web) va dentro de atributos
    // de las citas, y una comilla sin escapar permitía añadir atributos con código
    const escapeHtml = (s) => s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const lines = cleanText.split('\n');
    let html = '';
    let inList = false;

    const formatInline = (str) => {
      let out = escapeHtml(str);
      // Citas interactivas [[cite:boardId|itemId|Label]]
      out = out.replace(/\[\[cite:([^|\]]+)\|([^|\]]*)\|([^\]]+)\]\]/g, (_, bId, iId, label) => {
        const safeB = bId.trim().replace(/'/g, '');
        const safeI = iId.trim().replace(/'/g, '');
        return `<button class="brain-ai-inline-cite" data-board="${safeB}" data-item="${safeI}" title="Ir al elemento en el tablero">📍 ${label.trim()} ↗</button>`;
      });
      // Negrita y código inline
      out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
      return out;
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (inList) { html += '</ul>'; inList = false; }
        continue;
      }
      if (line.startsWith('### ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h4>${formatInline(line.slice(4))}</h4>`;
      } else if (line.startsWith('## ') || line.startsWith('# ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h3>${formatInline(line.replace(/^#+\s*/, ''))}</h3>`;
      } else if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${formatInline(line.slice(2))}</li>`;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<p>${formatInline(line)}</p>`;
      }
    }
    if (inList) html += '</ul>';
    return html;
  }

  let brainAiChatHistory = [];
  try {
    const savedHist = localStorage.getItem(BRAIN_AI_HISTORY_KEY);
    if (savedHist) brainAiChatHistory = JSON.parse(savedHist) || [];
  } catch (e) {}

  function saveBrainAiChatHistory() {
    try {
      localStorage.setItem(BRAIN_AI_HISTORY_KEY, JSON.stringify(brainAiChatHistory.slice(-30)));
    } catch (e) {}
  }

  function renderBrainAiWelcomeMessage() {
    if (!brainAiMessages) return;
    brainAiMessages.innerHTML = `
      <div class="brain-ai-msg assistant">
        <div class="brain-ai-bubble">
          <h4>🧠 Brain está activo</h4>
          <p>Cada elemento de tus tableros registra su <strong>fecha exacta de colocación</strong> (mantén el cursor <strong>2 segundos</strong> sobre cualquier objeto o activa el <strong>Mapa de Frescura 🕒</strong> en la barra superior).</p>
          <p>Puedo ayudarte a:</p>
          <ul>
            <li><strong>✍️ Apunte (Modo de resumen):</strong> despliega para elegir entre <strong>Desarrollado</strong>, <strong>Medio</strong> o <strong>Breve resumen</strong> y colocar tu nota o workflow en el tablero sin colisiones.</li>
            <li><strong>🔗 Añadir recurso:</strong> coloca cualquier página web, tweet, repositorio o vídeo como tarjeta compacta con una mini descripción justo debajo.</li>
            <li><strong>📋 Briefing (7 días / 3 días / 24 horas):</strong> despliega el periodo que quieras consultar para resumir tus últimos repositorios, enlaces y workflows por fecha.</li>
            <li><strong>🕒 Detectar obsoletos:</strong> revisar apuntes antiguos para actualizar o archivar.</li>
            <li><strong>✨ Preguntar sobre lo seleccionado:</strong> selecciona algo en el tablero y pulsa el botón ✨ de la barra para resumirlo, explicarlo o actualizar ese apunte.</li>
          </ul>
          <p>Antes de tocar un tablero te enseño una propuesta: eliges dónde va y pulsas <strong>Insertar</strong> (y luego puedes <strong>Deshacer</strong>).</p>
        </div>
      </div>
    `;
  }

  function appendBrainAiMessage(role, text, actionResult = null, options = {}) {
    if (!brainAiMessages) return;
    const wrap = document.createElement('div');
    wrap.className = `brain-ai-msg ${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'brain-ai-bubble';

    if (role === 'user') {
      bubble.textContent = text;
      if (options.attachmentLabel) {
        const tag = document.createElement('div');
        tag.className = 'brain-ai-user-attachment';
        tag.textContent = `📎 ${options.attachmentLabel}`;
        bubble.appendChild(tag);
      }
    } else {
      bubble.innerHTML = formatAiMarkdownToHtml(text);
      // Propuesta de colocar o actualizar algo: no se toca el tablero hasta que el usuario la acepta
      if (options.proposalId) {
        const proposalCard = document.createElement('div');
        proposalCard.className = 'brain-ai-action-card brain-ai-proposal-card';
        bubble.appendChild(proposalCard);
        renderBrainActionProposal(proposalCard, options.proposalId);
      }
      if (actionResult) {
        const card = document.createElement('div');
        card.className = 'brain-ai-action-card';
        card.innerHTML = `
          <div class="brain-ai-action-card-header">
            <span>✓ Colocado automáticamente en "${actionResult.boardTitle}"</span>
            <span>X:${actionResult.coords?.x || 0}, Y:${actionResult.coords?.y || 0}</span>
          </div>
          <button class="brain-ai-jump-btn" data-board="${actionResult.boardId}" data-item="${actionResult.primaryItemId || ''}">
            Abrir en "${actionResult.boardTitle}" y hacer zoom →
          </button>
        `;
        bubble.appendChild(card);
      }
    }

    wrap.appendChild(bubble);
    brainAiMessages.appendChild(wrap);
    brainAiMessages.scrollTop = brainAiMessages.scrollHeight;
  }

  // ---------- Preguntar al Cerebro sobre lo seleccionado en el tablero ----------
  const brainAiAttachmentEl = document.getElementById('brain-ai-attachment');
  let brainAiAttachedSelection = null;

  const BRAIN_ITEM_TYPE_LABELS = {
    frame: 'marco', text: 'texto', sticky_note: 'nota adhesiva', embed: 'enlace', preview: 'enlace',
    image: 'imagen', code: 'código', shape: 'forma', comment: 'comentario', folder: 'carpeta del equipo',
    spoiler: 'texto desplegable'
  };

  // Contenido de la selección (los marcos incluyen lo que tienen dentro) en orden de lectura
  function buildSelectionContextForBrain() {
    const targets = getReviewTargetsFromSelection()
      .sort((a, b) => ((a.y || 0) - (b.y || 0)) || ((a.x || 0) - (b.x || 0)));
    if (targets.length === 0) return null;
    const boardTitle = workspaceBoards.find(b => b.id === currentActiveBoardId)?.title || 'el tablero';
    const framesById = new Map(engine.items.filter(i => i.type === 'frame').map(f => [f.id, f]));
    const MAX_ITEMS = 80;
    const lines = targets.slice(0, MAX_ITEMS).map(it => {
      const parts = [];
      if (it.title) parts.push(`Título: ${it.title}`);
      if (it.text) parts.push(`Texto: ${String(it.text).slice(0, 1500)}`);
      if (it.code) parts.push(`Código: ${String(it.code).slice(0, 1500)}`);
      if (it.description) parts.push(`Descripción: ${it.description}`);
      if (it.url) parts.push(`URL: ${it.url}`);
      if (it.type === 'folder' && it.path) parts.push(`Ruta en el equipo: ${it.path}`);
      const frame = it.parentId ? framesById.get(it.parentId) : null;
      return `- [${BRAIN_ITEM_TYPE_LABELS[it.type] || it.type}] (boardId:${currentActiveBoardId}, itemId:${it.id}${frame ? `, en el marco "${frame.title || ''}"` : ''})\n  ${parts.join('\n  ') || '(sin texto)'}`;
    });
    if (targets.length > MAX_ITEMS) lines.push(`(… y ${targets.length - MAX_ITEMS} elementos más)`);
    const editable = targets.filter(it => ['text', 'sticky_note', 'embed', 'frame', 'shape', 'code'].includes(it.type));
    return {
      boardId: currentActiveBoardId,
      boardTitle,
      count: targets.length,
      label: `${targets.length === 1 ? '1 elemento' : `${targets.length} elementos`} de «${boardTitle}»`,
      contextText: lines.join('\n'),
      singleEditableId: targets.length === 1 && editable.length === 1 ? editable[0].id : null
    };
  }

  function renderBrainAiAttachment() {
    if (!brainAiAttachmentEl) return;
    const att = brainAiAttachedSelection;
    if (!att) {
      brainAiAttachmentEl.style.display = 'none';
      brainAiAttachmentEl.innerHTML = '';
      if (brainAiInput) brainAiInput.placeholder = 'Pregunta a Brain o escribe un apunte para colocarlo en un tablero...';
      return;
    }
    const modeLabels = { desarrollado: 'Desarrollado', medio: 'Medio', breve: 'Breve resumen' };
    const suggestions = [
      { label: 'Resumir', prompt: 'Resume en pocas viñetas lo que he seleccionado.' },
      { label: 'Explicar', prompt: 'Explícame qué es lo que he seleccionado, para qué me sirve y cómo encaja en mi workflow.' },
      { label: 'Hacer apunte', prompt: `Haz un apunte [Modo de resumen: ${modeLabels[currentBrainNoteSummaryMode] || 'Medio'}] en ${att.boardTitle} con lo que he seleccionado.` }
    ];
    if (att.singleEditableId) {
      suggestions.push({ label: 'Actualizar apunte', prompt: 'Revisa el apunte seleccionado: corrige lo que esté desactualizado o incompleto y propón la versión actualizada.' });
    }
    brainAiAttachmentEl.innerHTML = `
      <div class="brain-ai-attachment-chip">
        <span>📎 ${escapeHtmlText(att.label)}</span>
        <button type="button" class="brain-ai-attachment-remove" title="Quitar">✕</button>
      </div>
      <div class="brain-ai-attachment-suggestions">
        ${suggestions.map((s, i) => `<button type="button" class="brain-ai-attachment-suggest" data-suggest-idx="${i}">${escapeHtmlText(s.label)}</button>`).join('')}
      </div>
    `;
    brainAiAttachmentEl.querySelector('.brain-ai-attachment-remove')?.addEventListener('click', clearBrainAiAttachment);
    brainAiAttachmentEl.querySelectorAll('[data-suggest-idx]').forEach(btn => {
      btn.addEventListener('click', () => handleSendBrainAiMessage(suggestions[Number(btn.dataset.suggestIdx)].prompt));
    });
    brainAiAttachmentEl.style.display = 'flex';
    if (brainAiInput) brainAiInput.placeholder = 'Pregunta lo que quieras sobre lo seleccionado...';
  }

  function clearBrainAiAttachment() {
    brainAiAttachedSelection = null;
    renderBrainAiAttachment();
  }

  function attachSelectionToBrain() {
    if (activeEditingItem) closeInlineEditor();
    const ctx = buildSelectionContextForBrain();
    if (!ctx) {
      showDevToast('Selecciona algo en el tablero primero');
      return;
    }
    brainAiAttachedSelection = ctx;
    toggleBrainAiChatPanel(true);
    renderBrainAiAttachment();
    setTimeout(() => brainAiInput?.focus(), 80);
  }

  document.getElementById('btn-prop-ask-brain')?.addEventListener('click', (e) => {
    e.stopPropagation();
    attachSelectionToBrain();
  });

  // Delegación de clics para saltar a tableros/elementos desde el chat
  brainAiMessages?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-board]');
    if (!btn) return;
    const bId = btn.getAttribute('data-board');
    const iId = btn.getAttribute('data-item');
    if (bId) {
      jumpToBoardAndItemFromAi(bId, iId || null);
    }
  });

  async function handleSendBrainAiMessage(customPrompt = null) {
    if (isBrainAiGenerating) return;
    const text = (customPrompt !== null ? customPrompt : (brainAiInput?.value || '')).trim();
    if (!text) return;

    if (customPrompt === null && brainAiInput) {
      brainAiInput.value = '';
    }

    // Los elementos adjuntados viajan solo con esta pregunta
    const attachment = brainAiAttachedSelection;
    clearBrainAiAttachment();

    appendBrainAiMessage('user', text, null, { attachmentLabel: attachment?.label });
    brainAiChatHistory.push({ role: 'user', text: attachment ? `${text}\n[Con ${attachment.label}]` : text });
    saveBrainAiChatHistory();

    isBrainAiGenerating = true;
    if (btnBrainAiSend) btnBrainAiSend.disabled = true;

    const loadingWrap = document.createElement('div');
    loadingWrap.className = 'brain-ai-msg assistant';
    loadingWrap.innerHTML = `
      <div class="brain-ai-bubble">
        <span>🔄 Consultando a <strong>${getProviderDisplayName(brainAiSettings.provider)}</strong> (${getModelShortDisplayName(brainAiSettings.provider, brainAiSettings.model)} · effort ${brainAiSettings.effort || 'medium'})...</span>
      </div>
    `;
    brainAiMessages?.appendChild(loadingWrap);
    if (brainAiMessages) brainAiMessages.scrollTop = brainAiMessages.scrollHeight;

    try {
      const preferredBoard = brainAiTargetBoardSelect?.value || 'auto';
      const ctx = await buildBrainCompleteContext(text, preferredBoard);
      ctx.attachedSelection = attachment;
      const fullPrompt = buildFullPromptForAi(text, ctx, brainAiChatHistory);
      const aiResponse = await callConfiguredAiProvider(fullPrompt);

      loadingWrap.remove();

      // Si la IA devolvió un bloque <brainboard_action>, se muestra como propuesta (vista previa) en vez de aplicarlo ya
      let proposalId = null;
      const actionMatch = String(aiResponse).match(/<brainboard_action>([\s\S]*?)<\/brainboard_action>/i);
      if (actionMatch && actionMatch[1]) {
        try {
          const rawJson = actionMatch[1].trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
          proposalId = registerBrainActionProposal(JSON.parse(rawJson), text);
        } catch (eAct) {
          console.warn('No se pudo parsear brainboard_action:', eAct);
        }
      }

      appendBrainAiMessage('assistant', aiResponse, null, { proposalId });
      brainAiChatHistory.push({ role: 'assistant', text: aiResponse });
      saveBrainAiChatHistory();
    } catch (err) {
      loadingWrap.remove();
      appendBrainAiMessage(
        'assistant',
        `⚠️ **No se pudo completar la consulta con ${getProviderDisplayName(brainAiSettings.provider)}:** ${err.message || String(err)}\n\nPuedes pulsar el icono **⚙️ Configurar Brain** en la esquina superior derecha del chat para revisar la ruta de tu CLI local (\`claude\` / \`gemini\`) o configurar una API Key.`
      );
    } finally {
      isBrainAiGenerating = false;
      if (btnBrainAiSend) btnBrainAiSend.disabled = false;
    }
  }

  function toggleBrainAiChatPanel(forceOpen = null) {
    if (!brainAiChatPanel) return;
    const isCurrentlyOpen = brainAiChatPanel.style.display !== 'none';
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !isCurrentlyOpen;
    brainAiChatPanel.style.display = nextOpen ? 'flex' : 'none';
    brainAiDockTrigger?.classList.toggle('active', nextOpen);
    if (nextOpen) {
      populateBrainAiTargetBoards();
      syncBrainAiHeaderBadges();
      if (brainAiMessages && brainAiMessages.children.length === 0) {
        if (brainAiChatHistory.length > 0) {
          brainAiChatHistory.forEach(m => appendBrainAiMessage(m.role, m.text));
        } else {
          renderBrainAiWelcomeMessage();
        }
      }
      buildBrainCompleteContext('', 'auto').catch(() => {});
      setTimeout(() => brainAiInput?.focus(), 60);
    }
  }

  brainAiDockTrigger?.addEventListener('click', () => {
    toggleBrainAiChatPanel();
  });

  btnBrainAiClose?.addEventListener('click', () => {
    toggleBrainAiChatPanel(false);
  });

  btnBrainAiExpand?.addEventListener('click', () => {
    brainAiChatPanel?.classList.toggle('expanded');
  });

  btnBrainAiClear?.addEventListener('click', () => {
    brainAiChatHistory = [];
    saveBrainAiChatHistory();
    renderBrainAiWelcomeMessage();
  });

  btnBrainAiSend?.addEventListener('click', () => {
    handleSendBrainAiMessage();
  });

  brainAiInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendBrainAiMessage();
    }
  });

  // ── Dictado por voz (Whisper local) ──
  // Graba con el micrófono, pasa el audio a 16 kHz mono y lo transcribe en un worker con Whisper
  // (Transformers.js). El modelo se descarga una vez de Hugging Face; el audio no sale del ordenador.
  const btnBrainAiMic = document.getElementById('btn-brain-ai-mic');
  const MIC_IDLE_TITLE = 'Dictar con la voz (se transcribe en tu ordenador)';
  let whisperWorker = null;
  let whisperJobId = 0;
  const whisperJobs = new Map();
  let micState = 'idle'; // idle | recording | busy
  let micRecorder = null;
  let micStream = null;
  let micChunks = [];
  let lastMicProgressToast = 0;
  const whisperFileProgress = new Map();

  function setMicState(state, title) {
    micState = state;
    if (!btnBrainAiMic) return;
    btnBrainAiMic.classList.toggle('is-recording', state === 'recording');
    btnBrainAiMic.classList.toggle('is-busy', state === 'busy');
    btnBrainAiMic.title = title || (state === 'recording' ? 'Grabando… pulsa para terminar' : MIC_IDLE_TITLE);
  }

  function getWhisperWorker() {
    if (whisperWorker) return whisperWorker;
    whisperWorker = new Worker(new URL('whiteboard/whisper_worker.js', location.href), { type: 'module' });
    whisperWorker.onmessage = (e) => {
      const msg = e.data || {};
      const job = whisperJobs.get(msg.id);
      if (msg.type === 'progress') {
        const p = msg.progress || {};
        if (p.status === 'progress' && p.file && p.total) {
          whisperFileProgress.set(p.file, { loaded: p.loaded || 0, total: p.total });
          let loaded = 0, total = 0;
          whisperFileProgress.forEach(f => { loaded += f.loaded; total += f.total; });
          const pct = total ? Math.floor((loaded / total) * 100) : 0;
          const label = `Descargando el modelo de voz (solo la primera vez)… ${pct} %`;
          if (btnBrainAiMic) btnBrainAiMic.title = label;
          const now = Date.now();
          if (now - lastMicProgressToast > 1500) {
            lastMicProgressToast = now;
            showDevToast(label);
          }
        }
        return;
      }
      if (!job) return;
      whisperJobs.delete(msg.id);
      if (msg.type === 'result' || msg.type === 'ready') job.resolve(msg.text || '');
      else if (msg.type === 'error') job.reject(new Error(msg.error || 'Error desconocido'));
    };
    whisperWorker.onerror = (err) => {
      err?.preventDefault?.();
      const error = new Error(err?.message || 'No se pudo cargar el transcriptor');
      whisperJobs.forEach(job => job.reject(error));
      whisperJobs.clear();
      try { whisperWorker.terminate(); } catch (e) { }
      whisperWorker = null;
    };
    return whisperWorker;
  }

  function transcribeWithWhisper(audio) {
    const worker = getWhisperWorker();
    const id = ++whisperJobId;
    return new Promise((resolve, reject) => {
      whisperJobs.set(id, { resolve, reject });
      worker.postMessage({ id, audio }, audio ? [audio.buffer] : []);
    });
  }

  // Blob grabado → Float32Array mono a 16 kHz (lo que espera Whisper)
  async function decodeRecordingTo16kMono(blob) {
    const arrayBuffer = await blob.arrayBuffer();
    const ctx = new AudioContext({ sampleRate: 16000 });
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      const channels = decoded.numberOfChannels;
      const out = new Float32Array(decoded.length);
      for (let c = 0; c < channels; c++) {
        const data = decoded.getChannelData(c);
        for (let i = 0; i < data.length; i++) out[i] += data[i] / channels;
      }
      return out;
    } finally {
      ctx.close().catch(() => { });
    }
  }

  function insertDictatedText(text) {
    if (!brainAiInput || !text) return;
    const current = brainAiInput.value;
    const needsSpace = current && !/\s$/.test(current);
    brainAiInput.value = current + (needsSpace ? ' ' : '') + text;
    brainAiInput.dispatchEvent(new Event('input', { bubbles: true }));
    brainAiInput.focus();
    brainAiInput.setSelectionRange(brainAiInput.value.length, brainAiInput.value.length);
  }

  async function startMicRecording() {
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      const missing = err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError');
      showDevToast(denied ? 'Windows no deja usar el micrófono: revisa Configuración → Privacidad → Micrófono'
        : missing ? 'No se encuentra ningún micrófono' : `No se pudo abrir el micrófono: ${err?.message || err}`);
      return;
    }
    micChunks = [];
    micRecorder = new MediaRecorder(micStream);
    micRecorder.ondataavailable = (e) => { if (e.data && e.data.size) micChunks.push(e.data); };
    micRecorder.onstop = () => finishMicRecording();
    micRecorder.start();
    setMicState('recording');
    // Mientras se habla, el modelo se va preparando (y la primera vez, descargando)
    transcribeWithWhisper(null).catch(() => { });
  }

  async function finishMicRecording() {
    const blob = new Blob(micChunks, { type: micRecorder?.mimeType || 'audio/webm' });
    micStream?.getTracks().forEach(t => t.stop());
    micStream = null;
    micRecorder = null;
    micChunks = [];
    if (!blob.size) { setMicState('idle'); return; }
    setMicState('busy', 'Transcribiendo…');
    try {
      const audio = await decodeRecordingTo16kMono(blob);
      if (audio.length < 16000 * 0.3) { setMicState('idle'); return; } // menos de 0,3 s: nada que transcribir
      const text = await transcribeWithWhisper(audio);
      if (text) insertDictatedText(text);
      else showDevToast('No se ha entendido nada: prueba a hablar más cerca del micrófono');
    } catch (err) {
      console.error('[Brain] Error al transcribir:', err);
      showDevToast(`No se pudo transcribir: ${err.message || err}`);
    } finally {
      setMicState('idle');
    }
  }

  btnBrainAiMic?.addEventListener('click', () => {
    if (micState === 'recording') {
      try { micRecorder?.stop(); } catch (e) { setMicState('idle'); }
    } else if (micState === 'idle') {
      startMicRecording();
    }
  });

  // Desplegables de Apunte (Modo de resumen), Botón Añadir recurso y Briefing (7 días, 3 días, 24 horas) + Chips de acción rápida
  const btnBrainAiMakeNote = document.getElementById('btn-brain-ai-make-note');
  const brainAiNoteMenu = document.getElementById('brain-ai-note-menu');
  const btnBrainAiAddResource = document.getElementById('btn-brain-ai-add-resource');
  const btnBrainAiBriefing = document.getElementById('btn-brain-ai-briefing');
  const brainAiBriefingMenu = document.getElementById('brain-ai-briefing-menu');

  function closeAllBrainAiDropdowns() {
    if (brainAiNoteMenu) brainAiNoteMenu.style.display = 'none';
    if (brainAiBriefingMenu) brainAiBriefingMenu.style.display = 'none';
    btnBrainAiMakeNote?.classList.remove('menu-open');
    btnBrainAiBriefing?.classList.remove('menu-open');
  }

  function stripBrainAiActionPrefix(val) {
    return String(val || '')
      .replace(/^Haz un apunte(?:\s*\[Modo de resumen:[^\]]*\])?\s+en\s+.*?\s+con lo siguiente:\s*/i, '')
      .replace(/^Añade este recurso\s+en\s+.*?\s+con su mini descripción:\s*/i, '');
  }

  btnBrainAiMakeNote?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = brainAiNoteMenu && brainAiNoteMenu.style.display !== 'none';
    closeAllBrainAiDropdowns();
    if (!isOpen && brainAiNoteMenu) {
      brainAiNoteMenu.style.display = 'flex';
      btnBrainAiMakeNote.classList.add('menu-open');
    }
  });

  // Botón directo: Añadir recurso (Tarjeta compacta + mini descripción debajo)
  btnBrainAiAddResource?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllBrainAiDropdowns();
    if (brainAiInput) {
      const boardTitle = (brainAiTargetBoardSelect && brainAiTargetBoardSelect.value !== 'auto')
        ? (brainAiTargetBoardSelect.options[brainAiTargetBoardSelect.selectedIndex]?.text || '').replace(/\s*\(.*?\)\s*$/, '')
        : (workspaceBoards.find(b => b.id === currentActiveBoardId)?.title || 'el tablero');

      const cleanedTail = stripBrainAiActionPrefix(brainAiInput.value || '');
      brainAiInput.value = `Añade este recurso en ${boardTitle} con su mini descripción: ${cleanedTail}`;
      brainAiInput.focus();
      brainAiInput.setSelectionRange(brainAiInput.value.length, brainAiInput.value.length);
    }
  });

  btnBrainAiBriefing?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = brainAiBriefingMenu && brainAiBriefingMenu.style.display !== 'none';
    closeAllBrainAiDropdowns();
    if (!isOpen && brainAiBriefingMenu) {
      brainAiBriefingMenu.style.display = 'flex';
      btnBrainAiBriefing.classList.add('menu-open');
    }
  });

  // Selección de opción en "Modo de resumen" de Apunte
  document.querySelectorAll('#brain-ai-note-menu .brain-ai-dropdown-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const mode = item.getAttribute('data-note-mode') || 'medio';
      const modeLabel = item.getAttribute('data-mode-label') || 'Medio';
      currentBrainNoteSummaryMode = mode;

      document.querySelectorAll('#brain-ai-note-menu .brain-ai-dropdown-item').forEach(el => {
        el.classList.toggle('active', el === item);
      });

      closeAllBrainAiDropdowns();

      if (brainAiInput) {
        const boardTitle = (brainAiTargetBoardSelect && brainAiTargetBoardSelect.value !== 'auto')
          ? (brainAiTargetBoardSelect.options[brainAiTargetBoardSelect.selectedIndex]?.text || '').replace(/\s*\(.*?\)\s*$/, '')
          : (workspaceBoards.find(b => b.id === currentActiveBoardId)?.title || 'el tablero');

        const cleanedTail = stripBrainAiActionPrefix(brainAiInput.value || '');
        brainAiInput.value = `Haz un apunte [Modo de resumen: ${modeLabel}] en ${boardTitle} con lo siguiente: ${cleanedTail}`;
        brainAiInput.focus();
        brainAiInput.setSelectionRange(brainAiInput.value.length, brainAiInput.value.length);
      }
    });
  });

  // Selección de periodo en "Briefing" (Últimos 7 días, Últimos 3 días, Últimas 24 horas)
  document.querySelectorAll('#brain-ai-briefing-menu .brain-ai-dropdown-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const range = item.getAttribute('data-briefing-range') || '7d';
      const rangeLabel = item.getAttribute('data-range-label') || 'Últimos 7 días';
      closeAllBrainAiDropdowns();

      let promptForBriefing = '';
      if (range === '24h') {
        promptForBriefing = 'Hazme un briefing detallado de las últimas 24 horas con las cosas, enlaces, repositorios y apuntes que he colocado hoy en mi cerebro ordenados por fecha y hora, indicando a qué tablero pertenece cada uno y resumiendo sus workflows.';
      } else if (range === '3d') {
        promptForBriefing = 'Hazme un briefing detallado de los últimos 3 días con las cosas, enlaces, repositorios y apuntes que he colocado en mi cerebro ordenados por fecha, indicando a qué tablero pertenece cada uno y resumiendo sus workflows.';
      } else {
        promptForBriefing = `Hazme un briefing detallado de los ${rangeLabel.toLowerCase()} con las cosas, enlaces, repositorios y apuntes que he colocado en mi cerebro ordenados por fecha, indicando a qué tablero pertenece cada uno y resumiendo sus workflows.`;
      }
      handleSendBrainAiMessage(promptForBriefing);
    });
  });

  // Cerrar desplegables al hacer clic fuera
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.brain-ai-chip-dropdown')) {
      closeAllBrainAiDropdowns();
    }
  });

  // Chips de acción rápida directa (ej. Revisar apuntes obsoletos)
  document.querySelectorAll('#brain-ai-quick-actions > .brain-ai-chip[data-prompt]').forEach(chip => {
    chip.addEventListener('click', () => {
      closeAllBrainAiDropdowns();
      const promptText = chip.getAttribute('data-prompt');
      if (promptText) {
        handleSendBrainAiMessage(promptText);
      }
    });
  });

  // Modal de Configuración de Proveedor IA
  function syncSettingsModalVisibilityByProvider() {
    const prov = brainAiProviderSelect?.value || 'claude_cli';
    const isCli = (prov === 'claude_cli' || prov === 'gemini_cli');
    if (brainAiCliConfigBox) brainAiCliConfigBox.style.display = isCli ? 'block' : 'none';
    if (brainAiApikeyConfigBox) brainAiApikeyConfigBox.style.display = isCli ? 'none' : 'block';
    if (brainAiGeminiFreeBanner) {
      brainAiGeminiFreeBanner.style.display = (prov === 'gemini_api') ? 'flex' : 'none';
    }
    if (brainAiApikeyLabel) {
      if (prov === 'gemini_api') {
        brainAiApikeyLabel.textContent = 'Google AI Studio API Key (Gratis · o déjalo vacío para modo integrado)';
        if (brainAiApikeyInput) brainAiApikeyInput.placeholder = 'AIzaSy... (opcional si usas el modo gratuito integrado)';
      } else if (prov === 'ollama') {
        brainAiApikeyLabel.textContent = 'Endpoint de Ollama Local';
        if (brainAiApikeyInput) brainAiApikeyInput.placeholder = 'http://localhost:11434';
      } else if (prov === 'claude_api') {
        brainAiApikeyLabel.textContent = 'Anthropic Claude API Key';
        if (brainAiApikeyInput) brainAiApikeyInput.placeholder = 'sk-ant-api03-...';
      } else {
        brainAiApikeyLabel.textContent = 'OpenAI API Key';
        if (brainAiApikeyInput) brainAiApikeyInput.placeholder = 'sk-proj-...';
      }
    }
    if (brainAiApikeyStatus) {
      brainAiApikeyStatus.style.display = 'none';
      brainAiApikeyStatus.className = 'brain-ai-apikey-status';
    }

    populateModelAndEffortSelects(
      prov,
      brainAiModelSelect,
      brainAiEffortSelect,
      brainAiSettings.provider === prov ? brainAiSettings.model : null,
      brainAiSettings.provider === prov ? brainAiSettings.effort : null
    );

    if (isCli && brainAiCliDetectedBadge) {
      const detectedPath = prov === 'claude_cli' ? detectDefaultClaudeCliPath() : detectDefaultGeminiCliPath();
      if (detectedPath) {
        brainAiCliDetectedBadge.textContent = `✓ Detectado en tu PC: ${detectedPath}`;
        brainAiCliDetectedBadge.classList.remove('missing');
        if (brainAiCliPathInput && !brainAiCliPathInput.value) {
          brainAiCliPathInput.value = detectedPath;
        }
      } else {
        brainAiCliDetectedBadge.textContent = `⚠️ No se encontró "${prov === 'claude_cli' ? 'claude' : 'gemini'}" en este PC (se usará Gemini 2.5 Flash Gratis si falla)`;
        brainAiCliDetectedBadge.classList.add('missing');
      }
    }
  }

  function updateAutodetectStatusBanner() {
    if (!brainAiAutodetectStatus) return;
    const auto = autoDetectBestAiProvider();
    brainAiAutodetectStatus.textContent = auto.detectedSummary;
  }

  function openBrainAiSettingsModal() {
    if (!brainAiSettingsModal) return;
    if (brainAiProviderSelect) brainAiProviderSelect.value = brainAiSettings.provider || 'claude_cli';
    if (brainAiCliPathInput) brainAiCliPathInput.value = brainAiSettings.cliPath || '';
    if (brainAiApikeyInput) brainAiApikeyInput.value = brainAiSettings.apiKey || '';
    updateAutodetectStatusBanner();
    syncSettingsModalVisibilityByProvider();
    brainAiSettingsModal.style.display = 'flex';
  }

  function closeBrainAiSettingsModal() {
    if (brainAiSettingsModal) brainAiSettingsModal.style.display = 'none';
  }

  brainAiProviderSelect?.addEventListener('change', syncSettingsModalVisibilityByProvider);
  btnBrainAiSettings?.addEventListener('click', openBrainAiSettingsModal);
  brainAiProviderBadge?.addEventListener('click', openBrainAiSettingsModal);
  btnCloseBrainAiSettings?.addEventListener('click', closeBrainAiSettingsModal);
  btnCancelBrainAiSettings?.addEventListener('click', closeBrainAiSettingsModal);

  // Botón de Autodetección Inteligente de IA
  btnBrainAiAutodetect?.addEventListener('click', () => {
    const auto = autoDetectBestAiProvider();
    if (brainAiProviderSelect) brainAiProviderSelect.value = auto.provider;
    if (brainAiCliPathInput) brainAiCliPathInput.value = auto.cliPath || '';
    syncSettingsModalVisibilityByProvider();
    if (brainAiModelSelect) brainAiModelSelect.value = auto.model;
    if (brainAiEffortSelect) brainAiEffortSelect.value = auto.effort;
    if (brainAiAutodetectStatus) {
      brainAiAutodetectStatus.textContent = auto.detectedSummary;
    }
    showDevToast(auto.detectedSummary);
  });

  // Botón para conseguir API Key gratuita de Google Gemini 2.5 Flash en 1 clic
  btnBrainAiGetGeminiKey?.addEventListener('click', () => {
    const targetUrl = 'https://aistudio.google.com/app/apikey';
    try {
      if (typeof window !== 'undefined' && typeof window.require === 'function') {
        const { shell } = window.require('electron');
        if (shell && typeof shell.openExternal === 'function') {
          shell.openExternal(targetUrl);
          return;
        }
      }
    } catch (e) {}
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  });

  // Botón para probar la API Key (especialmente Gemini 2.5 Flash) o el modo gratuito integrado
  btnBrainAiTestApikey?.addEventListener('click', async () => {
    if (!brainAiApikeyStatus) return;
    const prov = brainAiProviderSelect?.value || 'gemini_api';
    const keyVal = (brainAiApikeyInput?.value || '').trim();
    const modelVal = brainAiModelSelect?.value || getRecommendedModelForProvider(prov);

    brainAiApikeyStatus.style.display = 'block';
    brainAiApikeyStatus.className = 'brain-ai-apikey-status';
    brainAiApikeyStatus.textContent = 'Probando conexión con IA...';

    try {
      if (prov === 'gemini_api') {
        if (!keyVal) {
          const testReply = await callFreeIntegratedGeminiFallback('Responde únicamente con la palabra: OK');
          brainAiApikeyStatus.className = 'brain-ai-apikey-status ok';
          brainAiApikeyStatus.textContent = `✓ Modo gratuito integrado listo (${testReply.slice(0, 24)}). Puedes pegar tu clave de AI Studio cuando quieras para mayor cuota.`;
          return;
        }
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelVal)}:generateContent?key=${encodeURIComponent(keyVal)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Responde solo OK' }] }],
            generationConfig: { maxOutputTokens: 16 }
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        brainAiApikeyStatus.className = 'brain-ai-apikey-status ok';
        brainAiApikeyStatus.textContent = `✓ Conectado a Google ${modelVal} correctamente.`;
      } else {
        brainAiApikeyStatus.className = 'brain-ai-apikey-status ok';
        brainAiApikeyStatus.textContent = keyVal
          ? `✓ Clave configurada para ${getProviderDisplayName(prov)} (${modelVal}).`
          : `⚠️ Introduce una clave válida para ${getProviderDisplayName(prov)}.`;
      }
    } catch (err) {
      brainAiApikeyStatus.className = 'brain-ai-apikey-status err';
      brainAiApikeyStatus.textContent = `⚠️ Error al verificar: ${err.message || err}`;
    }
  });

  btnBrainAiTestCli?.addEventListener('click', async () => {
    if (!brainAiCliDetectedBadge) return;
    brainAiCliDetectedBadge.textContent = 'Verificando ejecutable CLI...';
    const prov = brainAiProviderSelect?.value || 'claude_cli';
    const customCmd = brainAiCliPathInput?.value?.trim() || (prov === 'claude_cli' ? (detectDefaultClaudeCliPath() || 'claude') : (detectDefaultGeminiCliPath() || 'gemini'));
    try {
      const { execFileSync } = window.require('child_process');
      const out = execFileSync(customCmd, ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true }).trim();
      brainAiCliDetectedBadge.textContent = `✓ Conectado: ${out}`;
      brainAiCliDetectedBadge.classList.remove('missing');
    } catch (e) {
      brainAiCliDetectedBadge.textContent = `⚠️ No se pudo ejecutar "${customCmd}"`;
      brainAiCliDetectedBadge.classList.add('missing');
    }
  });

  btnSaveBrainAiSettings?.addEventListener('click', () => {
    const prov = brainAiProviderSelect?.value || 'claude_cli';
    brainAiSettings = {
      provider: prov,
      cliPath: brainAiCliPathInput?.value?.trim() || '',
      apiKey: brainAiApikeyInput?.value?.trim() || '',
      model: brainAiModelSelect?.value || getRecommendedModelForProvider(prov),
      effort: brainAiEffortSelect?.value || getRecommendedEffortForProvider(prov)
    };
    saveBrainAiSettingsToStorage();
    syncBrainAiHeaderBadges();
    closeBrainAiSettingsModal();
    showDevToast(`Brain conectado: ${getProviderDisplayName(brainAiSettings.provider)}`);
  });

  // Atajo global Ctrl+K para abrir/cerrar el Cerebro IA desde cualquier pantalla
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleBrainAiChatPanel();
    }
  });

  syncBrainAiHeaderBadges();

  // Renderizar la pantalla de inicio de inmediato
  showHomeScreen();

  // Cargar y aplicar tema guardado (Modo Oscuro por defecto)
  const savedTheme = localStorage.getItem('brainboard_theme') || 'dark';
  applyTheme(savedTheme);

  loadInitialBoard().then(() => {
    updateMinimap();
    fitBoardTitleWidth();
    teamSyncActivate(currentActiveBoardId);
  });

  // Papelera caducada y copia automática diaria (con retraso para no estorbar el arranque)
  purgeExpiredTrash().catch(() => {});
  updateAutoBackupStatusUi();
  setTimeout(() => runAutoBackup(), 20000);
  setInterval(() => runAutoBackup(), 60 * 60 * 1000);
  setTimeout(() => cleanupOversizedLocalCopies(), 30000);
});
