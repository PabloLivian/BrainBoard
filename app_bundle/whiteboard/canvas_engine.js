// Motor de Lienzo Infinito 2D de Brain Board
class CanvasEngine {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');

    // Estado de la camara
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.minZoom = 0.01;
    this.maxZoom = 5.0;

    // Coleccion de elementos en el tablero
    this.items = [];
    this.selectedItemIds = new Set();

    // Historial para Deshacer/Rehacer
    this.undoStack = [];
    this.redoStack = [];

    // Herramienta activa: 'select', 'hand', 'sticky_note', 'shape', 'text', 'pen', 'connector', 'frame'
    this.activeTool = 'select';
    this.selectedShapeType = 'rectangle';
    this.selectedTemplateType = 'apuntes';
    this.activeColor = '#fff9b0'; // Amarillo por defecto

    // Estados de interaccion
    this.isPanning = false;
    this.panStart = { x: 0, y: 0 };
    this.isDraggingItem = false;
    this.isMiddleDragDuplicate = false;
    this.isAltDragDuplicate = false;
    this.dragStart = { x: 0, y: 0 };
    // Lo que se mueve en un arrastre se decide al empezar: un marco no recoge lo que pisa por el camino
    this.dragMoveItemIds = null;
    // Marcos recién creados que aún no se han colocado: su primer arrastre no se lleva lo que tienen encima
    this.freshFrameIds = new Set();
    this.isResizing = false;
    this.activeResizeHandle = null;
    this.resizeTargetItem = null;
    this.resizeInitialBounds = null;
    this.resizeFitChildren = null;
    this.resizeStartWorld = null;
    this.isSelectingMarquee = false;
    this.isMarqueeDeselect = false;
    this.marqueeBox = null;
    this.currentDrawing = null;
    this.activeConnector = null;
    this.isConnectingFromPort = false;
    this.connectorStartItem = null;
    this.connectorStartPort = null;
    this.hoveredSnapPort = null;
    this.hoveredConnectorPort = null;

    // Herramienta Dev: Selector de Coordenadas de Área para IA ('dev_coords')
    this.isSelectingDevCoords = false;
    this.devCoordsBox = null;
    this.onDevCoordsSelected = null;

    // Smart Guides magnéticas (Alineación inteligente)
    this.smartGuidesEnabled = true;
    this.activeGuides = [];

    // Minimap bounds
    this.minimapBounds = null;

    // Modo Oscuro / Claro
    this.isDarkMode = false;

    // Callbacks
    this.onSelectionChange = null;
    this.onZoomChange = null;
    this.onCameraChange = null;
    this.onBoardModified = null;
    this.onCommentClick = null;
    this.onCommentCreated = null;
    this.onEditingFinish = null;
    this.onFrameHeaderClick = null;
    this.potentialFrameHeaderClick = null;
    // Marcos compartidos entre tableros: la app dice cuáles lo son ({ count, tooltip } o null) y qué hacer al pulsar el icono
    this.getSharedFrameInfo = null;
    this.onSharedBadgeClick = null;

    // ID del elemento que se esta editando in-situ (para no duplicar texto)
    this.editingItemId = null;
    this.isSpacePressed = false;

    // Coordenadas del puntero del ratón en el mundo
    this.lastPointerWorld = null;
    this.lastPointerScreen = null;

    // Seguimiento de Fecha de Colocación, Hover 2s y Mapa Visual de Frescura
    this.freshnessMapMode = false;
    this.freshnessFilterTier = 'all'; // 'all' | 'recent' | 'current' | 'aging' | 'obsolete'
    // Hasta cuántos días cuenta cada color (lo que pase de "aging" es antiguo). Se cambia desde el engranaje del mapa
    this.freshnessThresholds = { ...CanvasEngine.DEFAULT_FRESHNESS_THRESHOLDS };
    this.hoverDateTimer = null;
    this.hoverDateTargetId = null;
    this.onItemHoverDate = null;

    this.initCanvasSize();
    this.bindEvents();
    this.render();
  }

  clearHoverDateTooltip() {
    if (this.hoverDateTimer) {
      clearTimeout(this.hoverDateTimer);
      this.hoverDateTimer = null;
    }
    if (this.hoverDateTargetId !== null) {
      this.hoverDateTargetId = null;
      if (this.onItemHoverDate) {
        this.onItemHoverDate(null, 0, 0, null);
      }
    }
  }

  scheduleHoverDateTooltip(item, screenX, screenY) {
    if (!item || !item.id) {
      this.clearHoverDateTooltip();
      return;
    }
    this.hoverDateLastScreen = { x: screenX, y: screenY };
    if (this.hoverDateTargetId === item.id) {
      return;
    }
    if (this.hoverDateTimer) {
      clearTimeout(this.hoverDateTimer);
      this.hoverDateTimer = null;
    }
    if (this.onItemHoverDate) {
      this.onItemHoverDate(null, 0, 0, null);
    }
    this.hoverDateTargetId = item.id;
    this.hoverDateTimer = setTimeout(() => {
      this.hoverDateTimer = null;
      if (this.hoverDateTargetId === item.id && !this.isDraggingItem && !this.isPanning && !this.isSelectingMarquee) {
        const currentItem = this.items.find(i => i.id === item.id) || item;
        const info = this.getItemFreshnessInfo(currentItem);
        const pos = this.hoverDateLastScreen || { x: screenX, y: screenY };
        if (this.onItemHoverDate) {
          this.onItemHoverDate(currentItem, pos.x, pos.y, info);
        }
      }
    }, 2000);
  }

  getItemCreatedAtMs(it) {
    if (!it) return null;
    if (it.createdAt) {
      const parsed = Date.parse(it.createdAt);
      if (!isNaN(parsed)) return parsed;
    }
    if (it.updatedAt) {
      const parsed = Date.parse(it.updatedAt);
      if (!isNaN(parsed)) return parsed;
    }
    const idStr = String(it.id || '');
    const m = idStr.match(/(?:^|_)(\d{13})(?:_|$)/);
    if (m) {
      const ms = Number(m[1]);
      if (ms > 1577836800000 && ms <= Date.now() + 86400000) return ms;
    }
    return null;
  }

  static DEFAULT_FRESHNESS_THRESHOLDS = { recent: 7, current: 30, aging: 180 };

  // Texto corto para un número de días: 12h, 2d, 3sem, 6m, 1a
  static formatFreshnessDays(days) {
    if (days < 1) return `${Math.round(days * 24)}h`;
    if (days >= 365 && days % 365 === 0) return `${days / 365}a`;
    if (days >= 60 && days % 30 === 0) return `${days / 30}m`;
    if (days >= 14 && days % 7 === 0) return `${days / 7}sem`;
    return `${Math.round(days * 10) / 10}d`;
  }

  // Fecha de la última revisión del contenido (edición o "Marcar como revisado")
  getItemReviewedAtMs(it) {
    if (!it || !it.reviewedAt) return null;
    const parsed = Date.parse(it.reviewedAt);
    return isNaN(parsed) ? null : parsed;
  }

  formatRelativeAge(ms, nowMs = Date.now()) {
    const diffMs = Math.max(0, nowMs - ms);
    const ageDays = diffMs / 86400000;
    const ageHours = diffMs / 3600000;
    const ageMinutes = diffMs / 60000;
    if (ageMinutes < 2) return 'Justo ahora';
    if (ageMinutes < 60) return `Hace ${Math.floor(ageMinutes)} min`;
    if (ageHours < 24) {
      const h = Math.floor(ageHours);
      return `Hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
    }
    if (ageDays < 2) return 'Ayer';
    if (ageDays < 30) return `Hace ${Math.floor(ageDays)} días`;
    if (ageDays < 365) {
      const months = Math.max(1, Math.floor(ageDays / 30.4));
      return `Hace ${months} ${months === 1 ? 'mes' : 'meses'}`;
    }
    const years = (ageDays / 365.25).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `Hace ${years} ${years === '1' ? 'año' : 'años'}`;
  }

  formatDateParts(ms) {
    const d = new Date(ms);
    const monthsShort = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const formattedDate = `${d.getDate()} ${monthsShort[d.getMonth()]} ${d.getFullYear()}`;
    return { formattedDate, formattedDateTime: `${formattedDate}, ${hh}:${mm}` };
  }

  getItemFreshnessInfo(it) {
    const createdMs = this.getItemCreatedAtMs(it);
    const nowMs = Date.now();
    const validMs = createdMs || nowMs;

    // La frescura cuenta desde la última revisión si es posterior a la colocación
    const reviewedMs = this.getItemReviewedAtMs(it);
    const isReviewed = Boolean(reviewedMs && reviewedMs > validMs);
    const freshnessMs = isReviewed ? reviewedMs : validMs;
    const ageDays = Math.max(0, nowMs - freshnessMs) / 86400000;

    const relativeText = createdMs ? this.formatRelativeAge(validMs, nowMs) : 'Fecha registrada';
    const { formattedDate, formattedDateTime } = this.formatDateParts(validMs);

    // Límites configurables desde el engranaje del Mapa de Frescura (en días)
    const th = this.freshnessThresholds;
    let tier = 'recent';
    let tierLabel = 'Reciente';
    let color = '#10b981'; // Esmeralda
    if (ageDays <= th.recent) {
      tier = 'recent';
      tierLabel = `Reciente (≤${CanvasEngine.formatFreshnessDays(th.recent)})`;
      color = '#10b981';
    } else if (ageDays <= th.current) {
      tier = 'current';
      tierLabel = `Actual (≤${CanvasEngine.formatFreshnessDays(th.current)})`;
      color = '#3b82f6';
    } else if (ageDays <= th.aging) {
      tier = 'aging';
      tierLabel = `Intermedio (≤${CanvasEngine.formatFreshnessDays(th.aging)})`;
      color = '#f59e0b';
    } else {
      tier = 'obsolete';
      tierLabel = `Antiguo (>${CanvasEngine.formatFreshnessDays(th.aging)})`;
      color = '#ef4444';
    }

    return {
      createdMs: validMs,
      createdAtIso: new Date(validMs).toISOString(),
      ageDays,
      tier,
      tierLabel,
      color,
      relativeText,
      formattedDate,
      formattedDateTime,
      isReviewed,
      freshnessMs,
      reviewedMs: isReviewed ? reviewedMs : null,
      reviewRelativeText: isReviewed ? this.formatRelativeAge(reviewedMs, nowMs) : '',
      reviewedFormattedDateTime: isReviewed ? this.formatDateParts(reviewedMs).formattedDateTime : ''
    };
  }

  matchesFreshnessFilter(it) {
    if (!this.freshnessMapMode || !this.freshnessFilterTier || this.freshnessFilterTier === 'all') {
      return true;
    }
    const info = this.getItemFreshnessInfo(it);
    return info.tier === this.freshnessFilterTier;
  }

  // Filtro por estrellas: null (sin filtro), { min: 1..5 } o 'unrated'. Se ven enteras las tarjetas que
  // cumplen, lo que tienen unido (imagen, texto) y los marcos; el resto se atenúa como en el Mapa de Frescura.
  setRatingFilter(filter) {
    this.ratingFilter = filter || null;
    this.render();
  }

  cardMatchesRatingFilter(it) {
    const f = this.ratingFilter;
    if (!f || !this.isLinkCard(it)) return false;
    const r = Number(it.rating) || 0;
    if (f === 'unrated') return r === 0;
    return r >= (f.min || 1);
  }

  // Ids que se ven enteros con el filtro de estrellas (null si no hay filtro)
  getRatingFilterVisibleIds() {
    if (!this.ratingFilter) return null;
    const ids = new Set();
    this.items.forEach(it => {
      if (it.type === 'frame') ids.add(it.id);
      if (!this.cardMatchesRatingFilter(it)) return;
      ids.add(it.id);
      if (this.isInGroup(it)) this.getGroupMembers(it).forEach(m => ids.add(m.id));
    });
    return ids;
  }

  setFreshnessMapMode(enabled, filterTier = 'all') {
    this.freshnessMapMode = Boolean(enabled);
    this.freshnessFilterTier = filterTier || 'all';
    this.render();
  }

  initCanvasSize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  // Conversion de coordenadas
  screenToWorld(sx, sy) {
    return {
      x: (sx - this.width / 2) / this.camera.zoom - this.camera.x,
      y: (sy - this.height / 2) / this.camera.zoom - this.camera.y
    };
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx + this.camera.x) * this.camera.zoom + this.width / 2,
      y: (wy + this.camera.y) * this.camera.zoom + this.height / 2
    };
  }

  // Elementos listos para guardar, sin la imagen cargada (no se puede guardar en IndexedDB). Imágenes y
  // tarjetas van siempre copiadas: el dibujo (que va por fotogramas) puede ponerles la imagen mientras se
  // guarda, y si la copia compartiera el objeto el guardado fallaría
  getCleanItems() {
    return this.items.map(it => {
      if (it.imgElement || it.type === 'image' || it.type === 'embed' || it.type === 'preview') {
        const copy = { ...it };
        delete copy.imgElement;
        return copy;
      }
      return it;
    });
  }

  // Paso de deshacer en texto. Las imágenes pegadas (data:, de cientos de KB) se guardan una sola vez aparte
  // y en cada paso solo va una referencia: antes cada paso copiaba el tablero entero (17 MB en AI).
  serializeForHistory() {
    if (!this.historyBlobs) { this.historyBlobs = new Map(); this.historyBlobsByRef = new Map(); }
    return JSON.stringify(this.getCleanItems(), (key, value) => {
      if (typeof value === 'string' && value.length > 4096 && value.startsWith('data:')) {
        let ref = this.historyBlobs.get(value);
        if (!ref) {
          ref = '@@bb-history-blob:' + (this.historyBlobs.size + 1);
          this.historyBlobs.set(value, ref);
          this.historyBlobsByRef.set(ref, value);
        }
        return ref;
      }
      return value;
    });
  }

  // Vuelve a un paso del historial. Los elementos con la misma imagen conservan la ya cargada
  // (si no, deshacer en un tablero con cientos de imágenes las recargaba todas).
  restoreFromHistory(json) {
    const loaded = new Map();
    this.items.forEach(it => {
      if (it.imgElement && typeof it.imgElement.getAttribute === 'function') loaded.set(it.id, it.imgElement);
    });
    const byRef = this.historyBlobsByRef;
    const items = JSON.parse(json, (key, value) => (
      byRef && typeof value === 'string' && value.startsWith('@@bb-history-blob:') && byRef.has(value) ? byRef.get(value) : value
    ));
    items.forEach(it => {
      if (it.imgElement && typeof it.imgElement.getAttribute !== 'function') delete it.imgElement;
      const img = loaded.get(it.id);
      if (img && it.src && img.getAttribute('data-src') === it.src) it.imgElement = img;
    });
    return items;
  }

  saveSnapshot(precomputed = null) {
    const snapshot = precomputed || this.serializeForHistory();
    // Evitar registrar snapshots duplicados consecutivos
    if (this.undoStack.length > 0 && this.undoStack[this.undoStack.length - 1] === snapshot) {
      return;
    }
    this.undoStack.push(snapshot);
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  clearHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.historyBlobs = null;
    this.historyBlobsByRef = null;
  }

  undo() {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(this.serializeForHistory());
    const prev = this.undoStack.pop();
    try {
      this.items = this.restoreFromHistory(prev);
    } catch (e) {
      console.error('Error al restaurar historial en undo:', e);
    }
    this.selectedItemIds.clear();
    this.render();
    if (this.onBoardModified) this.onBoardModified();
  }

  redo() {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(this.serializeForHistory());
    const next = this.redoStack.pop();
    try {
      this.items = this.restoreFromHistory(next);
    } catch (e) {
      console.error('Error al restaurar historial en redo:', e);
    }
    this.selectedItemIds.clear();
    this.render();
    if (this.onBoardModified) this.onBoardModified();
  }

  zoomAt(sx, sy, deltaFactor) {
    const oldZoom = this.camera.zoom;
    let newZoom = oldZoom * deltaFactor;
    newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, newZoom));

    // Ajustar camara para que el punto bajo el cursor no se mueva
    const worldBefore = this.screenToWorld(sx, sy);
    this.camera.zoom = newZoom;
    const worldAfter = this.screenToWorld(sx, sy);

    this.camera.x += (worldAfter.x - worldBefore.x);
    this.camera.y += (worldAfter.y - worldBefore.y);

    if (this.onZoomChange) this.onZoomChange(this.camera.zoom);
    if (this.onCameraChange) this.onCameraChange();
    this.render();
  }

  fitView() {
    if (this.items.length === 0) {
      this.camera = { x: 0, y: 0, zoom: 1 };
      this.render();
      if (this.onZoomChange) this.onZoomChange(1);
      if (this.onCameraChange) this.onCameraChange();
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.items.forEach(it => {
      if (it.type === 'connector') {
        if (it.start && typeof it.start.x === 'number' && typeof it.start.y === 'number') {
          minX = Math.min(minX, it.start.x);
          maxX = Math.max(maxX, it.start.x);
          minY = Math.min(minY, it.start.y);
          maxY = Math.max(maxY, it.start.y);
        }
        if (it.end && typeof it.end.x === 'number' && typeof it.end.y === 'number') {
          minX = Math.min(minX, it.end.x);
          maxX = Math.max(maxX, it.end.x);
          minY = Math.min(minY, it.end.y);
          maxY = Math.max(maxY, it.end.y);
        }
        return;
      }
      const x = it.x;
      const y = it.y;
      const w = it.width || 50;
      const h = it.height || 50;
      if (typeof x === 'number' && !isNaN(x) && typeof y === 'number' && !isNaN(y)) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + (typeof w === 'number' && !isNaN(w) ? w : 50));
        maxY = Math.max(maxY, y + (typeof h === 'number' && !isNaN(h) ? h : 50));
      }
    });

    if (!isFinite(minX) || !isFinite(maxX) || !isFinite(minY) || !isFinite(maxY)) {
      this.camera = { x: 0, y: 0, zoom: 0.1 };
      this.render();
      if (this.onZoomChange) this.onZoomChange(this.camera.zoom);
      if (this.onCameraChange) this.onCameraChange();
      return;
    }

    const padding = 150;
    const boxW = Math.max(200, maxX - minX + padding * 2);
    const boxH = Math.max(200, maxY - minY + padding * 2);
    const zoomX = this.width / boxW;
    const zoomY = this.height / boxH;
    this.camera.zoom = Math.min(1.5, Math.max(0.015, Math.min(zoomX, zoomY)));

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    this.camera.x = -centerX;
    this.camera.y = -centerY;

    this.render();
    if (this.onZoomChange) this.onZoomChange(this.camera.zoom);
    if (this.onCameraChange) this.onCameraChange();
  }

  // Encuadrar un rectángulo del mundo dejando margen alrededor (sin pasar de maxZoom)
  zoomToBounds(minX, minY, maxX, maxY, { padding = 80, maxZoom = 1 } = {}) {
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const zoomX = (this.width - padding * 2) / w;
    const zoomY = (this.height - padding * 2) / h;
    this.camera.zoom = Math.max(0.02, Math.min(maxZoom, zoomX, zoomY));
    this.camera.x = -(minX + w / 2);
    this.camera.y = -(minY + h / 2);
    this.render();
    if (this.onZoomChange) this.onZoomChange(this.camera.zoom);
    if (this.onCameraChange) this.onCameraChange();
  }

  focusOnItem(it, maxZoom = 1) {
    if (!it) return;
    const x = it.x || 0;
    const y = it.y || 0;
    this.zoomToBounds(x, y, x + (it.width || 100), y + (it.height || 100), { padding: 120, maxZoom });
  }

  zoomToItem(it, targetZoom = 1.0) {
    if (!it) return;
    const cx = (it.x || 0) + (it.width || 100) / 2;
    const cy = (it.y || 0) + (it.height || 100) / 2;
    this.camera.zoom = targetZoom;
    this.camera.x = -cx;
    this.camera.y = -cy;
    this.render();
    if (this.onZoomChange) this.onZoomChange(this.camera.zoom);
    if (this.onCameraChange) this.onCameraChange();
  }

  getDefaultZIndex(it) {
    if (!it) return 20;
    if (typeof it.zIndex === 'number') return it.zIndex;
    switch (it.type) {
      case 'frame': return 0;
      case 'connector': return 10;
      case 'shape': return 20;
      case 'code': return 22;
      case 'embed':
      case 'preview':
      case 'folder': return 24;
      case 'image': return 26;
      case 'sticky_note': return 30;
      case 'text': return 40;
      case 'pen': return 42;
      case 'comment': return 100;
      default: return 20;
    }
  }

  getSortedItemsForRender(reverse = false) {
    const mapped = this.items.map((it, idx) => ({
      it,
      idx,
      z: this.getDefaultZIndex(it)
    }));
    mapped.sort((a, b) => {
      if (a.z !== b.z) return reverse ? (b.z - a.z) : (a.z - b.z);
      return reverse ? (b.idx - a.idx) : (a.idx - b.idx);
    });
    return mapped.map(m => m.it);
  }

  normalizeZIndices() {
    const sorted = this.getSortedItemsForRender(false);
    sorted.forEach((it, idx) => {
      it.zIndex = (idx + 1) * 10;
    });
  }

  // Capa siguiente a la más alta del tablero: lo que se crea o se pega queda delante de todo
  getTopZIndex() {
    return this.items.reduce((max, it) => Math.max(max, this.getDefaultZIndex(it)), 0) + 1;
  }

  // Capa anterior a la más baja del tablero: un marco nuevo queda detrás de todo
  getBottomZIndex() {
    return this.items.reduce((min, it) => Math.min(min, this.getDefaultZIndex(it)), 0) - 1;
  }

  // Marco más pequeño que contiene a otro elemento (para anidar marcos y para el índice de secciones)
  getContainingFrame(item) {
    let best = null;
    this.items.forEach(f => {
      if (f.type !== 'frame' || f.id === item.id) return;
      const fArea = (f.width || 0) * (f.height || 0);
      if (item.type === 'frame' && fArea <= (item.width || 0) * (item.height || 0)) return;
      if (!this.isItemInsideFrame(item, f)) return;
      if (!best || fArea < best.width * best.height) best = f;
    });
    return best;
  }

  // Al soltar un marco (nuevo o no) dentro de otro marco: va justo encima del contenedor, por debajo de lo demás
  // que ya hay dentro, y lo suyo (lo que se ha movido con él) queda por encima de él. Sin esto, un marco de
  // plantilla (que nace al fondo) se quedaba detrás del contenedor y solo se veía su contenido.
  placeFrameInContainer(frame, movedIds = null) {
    this.freshFrameIds.delete(frame.id);
    const container = this.getContainingFrame(frame);
    if (!container) return;
    const z = (it) => this.getDefaultZIndex(it);
    const containerZ = z(container);
    const own = this.items.filter(it => it.id !== frame.id && it.id !== container.id &&
      (it.parentId === frame.id || (movedIds && movedIds.has(it.id) && this.isItemInsideFrame(it, frame))));
    const ownIds = new Set(own.map(it => it.id));
    if (z(frame) <= containerZ) {
      // Por debajo de todo lo demás que hay en el marco contenedor
      const insideZ = this.items
        .filter(it => it.id !== frame.id && it.id !== container.id && !ownIds.has(it.id) && z(it) > containerZ &&
          (it.parentId === container.id || this.isItemInsideFrame(it, container)))
        .map(z);
      const nextZ = insideZ.length ? Math.min(...insideZ) : containerZ + 2;
      frame.zIndex = containerZ + (nextZ - containerZ) / 2;
    }
    // Su contenido, por encima del marco (en el mismo orden que tenía)
    const below = own.filter(it => z(it) <= z(frame)).sort((a, b) => z(a) - z(b));
    if (!below.length) return;
    let top = this.getTopZIndex();
    below.forEach(it => { it.zIndex = top++; });
  }

  // Rectángulo que ocupa un elemento (trazos y flechas por sus puntos)
  getItemRect(it) {
    const pts = it.type === 'pen' ? (it.points || []) : (it.type === 'connector' && it.start && it.end ? [it.start, it.end] : null);
    if (pts && pts.length) {
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    return { x: it.x || 0, y: it.y || 0, w: it.width || 100, h: it.height || 100 };
  }

  itemsOverlap(a, b) {
    const r1 = this.getItemRect(a), r2 = this.getItemRect(b);
    return r1.x <= r2.x + r2.w && r2.x <= r1.x + r1.w && r1.y <= r2.y + r2.h && r2.y <= r1.y + r1.h;
  }

  // Traer adelante / enviar atrás: salta el primer elemento que se cruza con él por delante (o por detrás).
  // Con cientos de elementos, subir un puesto en el orden global no se notaba (p. ej. seguía detrás de su marco).
  bringForward(itemIds = null) {
    this.stepZOrder(itemIds, 1);
  }

  sendBackward(itemIds = null) {
    this.stepZOrder(itemIds, -1);
  }

  stepZOrder(itemIds, dir) {
    const ids = itemIds ? new Set(itemIds) : this.selectedItemIds;
    if (ids.size === 0) return;
    const before = this.serializeForHistory();
    this.normalizeZIndices();
    const sorted = this.getSortedItemsForRender(false);
    const order = dir > 0 ? sorted.map((_, i) => sorted.length - 1 - i) : sorted.map((_, i) => i);
    let changed = false;
    order.forEach(i => {
      const current = sorted[i];
      if (!ids.has(current.id)) return;
      const others = dir > 0 ? sorted.slice(i + 1) : sorted.slice(0, i).reverse();
      const blocker = others.find(o => !ids.has(o.id) && this.itemsOverlap(current, o));
      if (blocker) {
        current.zIndex = blocker.zIndex + 5 * dir;
        changed = true;
      }
    });
    if (changed) {
      this.normalizeZIndices();
      this.saveSnapshot(before);
      if (this.onBoardModified) this.onBoardModified();
      this.render();
    }
  }

  bringToFront(itemIds = null) {
    const ids = itemIds ? new Set(itemIds) : this.selectedItemIds;
    if (ids.size === 0) return;
    const before = this.serializeForHistory();
    this.normalizeZIndices();
    const sorted = this.getSortedItemsForRender(false);
    let maxZ = sorted.length > 0 ? sorted[sorted.length - 1].zIndex : 10;
    let changed = false;
    sorted.forEach(it => {
      if (ids.has(it.id)) {
        maxZ += 10;
        it.zIndex = maxZ;
        changed = true;
      }
    });
    if (changed) {
      this.normalizeZIndices();
      this.saveSnapshot(before);
      if (this.onBoardModified) this.onBoardModified();
      this.render();
    }
  }

  sendToBack(itemIds = null) {
    const ids = itemIds ? new Set(itemIds) : this.selectedItemIds;
    if (ids.size === 0) return;
    const before = this.serializeForHistory();
    this.normalizeZIndices();
    const sorted = this.getSortedItemsForRender(false);
    let minZ = sorted.length > 0 ? sorted[0].zIndex : 10;
    let changed = false;
    const selected = sorted.filter(it => ids.has(it.id));
    selected.reverse().forEach(it => {
      minZ -= 10;
      it.zIndex = minZ;
      changed = true;
    });
    if (changed) {
      this.normalizeZIndices();
      this.saveSnapshot(before);
      if (this.onBoardModified) this.onBoardModified();
      this.render();
    }
  }

  getItemAt(wx, wy, excludeFrames = false) {
    const sorted = this.getSortedItemsForRender(true);
    for (const it of sorted) {
      if (excludeFrames && it.type === 'frame') continue;
      if (this.isPointInsideItem(wx, wy, it)) {
        return it;
      }
    }
    return null;
  }

  // Marco bajo el puntero. Si hay uno seleccionado ahí, gana aunque esté por detrás (un marco nuevo va al fondo)
  getFrameAt(wx, wy) {
    const selectedFrame = this.getSortedItemsForRender(true)
      .find(it => it.type === 'frame' && this.selectedItemIds.has(it.id) && this.isPointInsideItem(wx, wy, it));
    return selectedFrame || this.getItemAt(wx, wy, false);
  }

  // Comprueba si un punto cae sobre la pestaña/etiqueta superior del marco
  isPointOnFrameHeader(frame, wx, wy) {
    if (!frame || frame.type !== 'frame') return false;
    const tabHeight = 28;
    const label = this.getFrameLabel(frame);
    const tabWidth = Math.max(80, (label ? label.length * 9 : 0) + 26) + (this.getSharedInfo(frame) ? CanvasEngine.SHARED_BADGE_W : 0);
    return wx >= frame.x && wx <= frame.x + tabWidth && wy >= frame.y - tabHeight && wy <= frame.y + 4;
  }

  // Comprueba si un punto (wx, wy) cae sobre la pestaña del título o el borde perimetral del frame
  isPointOnFrameHeaderOrBorder(frame, wx, wy) {
    if (!frame) return false;
    if (this.isPointOnFrameHeader(frame, wx, wy)) return true;
    const margin = 8;
    const isInsideOuter = wx >= frame.x - margin && wx <= frame.x + frame.width + margin &&
                          wy >= frame.y - margin && wy <= frame.y + frame.height + margin;
    const isInsideInner = wx >= frame.x + margin && wx <= frame.x + frame.width - margin &&
                          wy >= frame.y + margin && wy <= frame.y + frame.height - margin;
    return isInsideOuter && !isInsideInner;
  }

  // Comprueba si las coordenadas (wx, wy) se encuentran sobre alguno de los elementos actualmente seleccionados
  isPointerOverSelection(wx, wy) {
    if (this.selectedItemIds.size === 0) return false;

    // 1. Elemento regular seleccionado (notas, formas, textos, embeds, imágenes, conectores)
    const hitItem = this.getItemAt(wx, wy, true);
    if (hitItem) {
      if (this.selectedItemIds.has(hitItem.id)) return true;
      if (hitItem.parentId && this.selectedItemIds.has(hitItem.parentId)) return true;
    }

    // 2. Marco contenedor seleccionado
    const hitFrame = this.getItemAt(wx, wy, false);
    if (hitFrame && hitFrame.type === 'frame' && this.selectedItemIds.has(hitFrame.id)) {
      return true;
    }

    return false;
  }

  // Comprueba si un elemento intersecta o está contenido dentro del recuadro de selección Marquee
  itemIntersectsBox(it, minX, minY, maxX, maxY) {
    if (!it) return false;

    // Los marcos (frames) solo se seleccionan por recuadro si el recuadro los encierra por completo
    if (it.type === 'frame') {
      const itW = it.width || 0;
      const itH = it.height || 0;
      return it.x >= minX && it.x + itW <= maxX && it.y >= minY && it.y + itH <= maxY;
    }

    // Comentarios (pin circular con radio de 16px)
    if (it.type === 'comment') {
      return it.x + 16 >= minX && it.x - 16 <= maxX && it.y + 16 >= minY && it.y - 16 <= maxY;
    }

    // Conectores (línea o curva entre start y end)
    if (it.type === 'connector') {
      if (!it.start || !it.end || typeof it.start.x !== 'number' || typeof it.end.x !== 'number') return false;
      const cStart = it.start;
      const cEnd = it.end;
      if (cStart.x >= minX && cStart.x <= maxX && cStart.y >= minY && cStart.y <= maxY) return true;
      if (cEnd.x >= minX && cEnd.x <= maxX && cEnd.y >= minY && cEnd.y <= maxY) return true;
      const cMinX = Math.min(cStart.x, cEnd.x);
      const cMaxX = Math.max(cStart.x, cEnd.x);
      const cMinY = Math.min(cStart.y, cEnd.y);
      const cMaxY = Math.max(cStart.y, cEnd.y);
      return cMinX <= maxX && cMaxX >= minX && cMinY <= maxY && cMaxY >= minY;
    }

    // Trazos a mano alzada (pen)
    if (it.type === 'pen') {
      if (!it.points || !it.points.length) return false;
      let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
      for (const pt of it.points) {
        if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) return true;
        if (pt.x < pMinX) pMinX = pt.x;
        if (pt.x > pMaxX) pMaxX = pt.x;
        if (pt.y < pMinY) pMinY = pt.y;
        if (pt.y > pMaxY) pMaxY = pt.y;
      }
      return pMinX <= maxX && pMaxX >= minX && pMinY <= maxY && pMaxY >= minY;
    }

    // Para todos los demás elementos (notas adhesivas, formas, textos, embeds, previews, imágenes, etc.):
    // Intersección de cajas AABB estándar (Axis-Aligned Bounding Box)
    const itW = it.width || 0;
    const itH = it.height || 0;
    const itRight = it.x + itW;
    const itBottom = it.y + itH;

    return it.x <= maxX && itRight >= minX && it.y <= maxY && itBottom >= minY;
  }

  distToSegment(p, v, w) {
    const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
    if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y);
    let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (v.x + t * (w.x - v.x)), p.y - (v.y + t * (w.y - v.y)));
  }

  // Obtener los 8 puntos de anclaje de redimensionamiento
  getResizeHandles(it) {
    if (!it || it.type === 'pen' || it.type === 'connector') return [];
    const x = it.x;
    const y = it.y;
    const w = it.width || 50;
    const h = it.height || 50;
    const mx = x + w / 2;
    const my = y + h / 2;

    return [
      { name: 'nw', x: x, y: y, cursor: 'nwse-resize' },
      { name: 'n',  x: mx, y: y, cursor: 'ns-resize' },
      { name: 'ne', x: x + w, y: y, cursor: 'nesw-resize' },
      { name: 'e',  x: x + w, y: my, cursor: 'ew-resize' },
      { name: 'se', x: x + w, y: y + h, cursor: 'nwse-resize' },
      { name: 's',  x: mx, y: y + h, cursor: 'ns-resize' },
      { name: 'sw', x: x, y: y + h, cursor: 'nesw-resize' },
      { name: 'w',  x: x, y: my, cursor: 'ew-resize' }
    ];
  }

  // Obtener los 4 puertos de conexión en los puntos medios de los lados
  getConnectorPorts(it) {
    if (!it || it.type === 'pen' || it.type === 'connector') return [];
    const x = it.x;
    const y = it.y;
    const w = it.width || 50;
    const h = it.height || 50;

    return [
      { name: 'top',    x: x + w / 2, y: y,         position: { x: 0.5, y: 0.0 } },
      { name: 'right',  x: x + w,     y: y + h / 2, position: { x: 1.0, y: 0.5 } },
      { name: 'bottom', x: x + w / 2, y: y + h,     position: { x: 0.5, y: 1.0 } },
      { name: 'left',   x: x,         y: y + h / 2, position: { x: 0.0, y: 0.5 } }
    ];
  }

  // Detectar si el clic ocurre en alguno de los 4 puertos circulares de conexión
  getConnectorPortAt(wx, wy) {
    if (this.selectedItemIds.size !== 1) return null;
    const hitRadiusWorld = Math.max(9, 14 / this.camera.zoom);

    for (const it of this.items) {
      if (this.selectedItemIds.has(it.id)) {
        const ports = this.getConnectorPorts(it);
        for (const p of ports) {
          const dist = Math.hypot(wx - p.x, wy - p.y);
          if (dist <= hitRadiusWorld) {
            return { item: it, port: p };
          }
        }
      }
    }
    return null;
  }

  // Encontrar el puerto objetivo magnético más cercano en otra caja durante el arrastre de una flecha
  findTargetSnapPort(wx, wy, excludeItemId) {
    const tolerance = Math.max(16, 24 / this.camera.zoom);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.id === excludeItemId || it.type === 'pen' || it.type === 'connector' || it.type === 'frame') continue;
      const w = it.width || 50;
      const h = it.height || 50;
      if (wx >= it.x - tolerance && wx <= it.x + w + tolerance &&
          wy >= it.y - tolerance && wy <= it.y + h + tolerance) {
        const ports = this.getConnectorPorts(it);
        let closest = null;
        let minDist = Infinity;
        ports.forEach(p => {
          const d = Math.hypot(wx - p.x, wy - p.y);
          if (d < minDist) {
            minDist = d;
            closest = p;
          }
        });
        if (closest) {
          return { item: it, port: closest };
        }
      }
    }
    return null;
  }

  isPointInsideItem(wx, wy, it) {
    if (!it) return false;
    if (it.type === 'comment') {
      return Math.hypot(it.x - wx, it.y - wy) <= 20;
    }
    if (it.type === 'pen' && it.points) {
      const radius = (it.strokeWidth || 4) + 6;
      for (const pt of it.points) {
        if (Math.hypot(pt.x - wx, pt.y - wy) < radius) return true;
      }
      return false;
    }
    if (it.type === 'connector') {
      if (!it.start || !it.end || typeof it.start.x !== 'number' || typeof it.end.x !== 'number') return false;
      return this.distToSegment({ x: wx, y: wy }, it.start, it.end) < 10;
    }
    if (it.type === 'frame') {
      if (this.isPointOnFrameHeader(it, wx, wy)) return true;
      const w = it.width || 200;
      const h = it.height || 200;
      return wx >= it.x && wx <= it.x + w && wy >= it.y && wy <= it.y + h;
    }
    const w = it.width || 100;
    const h = it.height || 40;
    return wx >= it.x && wx <= it.x + w && wy >= it.y && wy <= it.y + h;
  }

  // Detectar controladores de redimensionamiento: 4 esquinas prioritarias y 4 ejes/bordes
  getResizeHandleAt(wx, wy) {
    if (this.selectedItemIds.size !== 1) return null;
    const cornerHitRadius = Math.max(8, 12 / this.camera.zoom);
    const edgeHitRadius = Math.max(6, 9 / this.camera.zoom);

    for (const it of this.items) {
      if (this.selectedItemIds.has(it.id)) {
        if (it.type === 'pen' || it.type === 'connector') continue;
        const x = it.x;
        const y = it.y;
        const w = it.width || 50;
        const h = it.height || 50;

        // 1. Prioridad: Comprobar las 4 esquinas primero para agrandar / empequeñecer
        const corners = [
          { name: 'nw', x: x, y: y, cursor: 'nwse-resize' },
          { name: 'ne', x: x + w, y: y, cursor: 'nesw-resize' },
          { name: 'se', x: x + w, y: y + h, cursor: 'nwse-resize' },
          { name: 'sw', x: x, y: y + h, cursor: 'nesw-resize' }
        ];
        for (const c of corners) {
          if (Math.hypot(wx - c.x, wy - c.y) <= cornerHitRadius) {
            return { item: it, handle: c.name, cursor: c.cursor };
          }
        }

        // 2. Comprobar los 4 ejes / bordes del recuadro para agrandar y empequeñecer tirando de ellos
        // Borde superior (Norte)
        if (Math.abs(wy - y) <= edgeHitRadius && wx >= x - edgeHitRadius && wx <= x + w + edgeHitRadius) {
          return { item: it, handle: 'n', cursor: 'ns-resize' };
        }
        // Borde inferior (Sur)
        if (Math.abs(wy - (y + h)) <= edgeHitRadius && wx >= x - edgeHitRadius && wx <= x + w + edgeHitRadius) {
          return { item: it, handle: 's', cursor: 'ns-resize' };
        }
        // Borde izquierdo (Oeste)
        if (Math.abs(wx - x) <= edgeHitRadius && wy >= y - edgeHitRadius && wy <= y + h + edgeHitRadius) {
          return { item: it, handle: 'w', cursor: 'ew-resize' };
        }
        // Borde derecho (Este)
        if (Math.abs(wx - (x + w)) <= edgeHitRadius && wy >= y - edgeHitRadius && wy <= y + h + edgeHitRadius) {
          return { item: it, handle: 'e', cursor: 'ew-resize' };
        }
      }
    }
    return null;
  }

  // Actualizar automáticamente los extremos de las flechas/conectores unidos a un elemento que se mueve o redimensiona
  updateConnectedLinesForItem(movedItem) {
    if (!movedItem) return;
    this.items.forEach(it => {
      if (it.type === 'connector') {
        if (it.start?.item === movedItem.id) {
          const posX = it.start.position?.x ?? 0.5;
          const posY = it.start.position?.y ?? 0.5;
          it.start.x = movedItem.x + (movedItem.width || 0) * posX;
          it.start.y = movedItem.y + (movedItem.height || 0) * posY;
        }
        if (it.end?.item === movedItem.id) {
          const posX = it.end.position?.x ?? 0.5;
          const posY = it.end.position?.y ?? 0.5;
          it.end.x = movedItem.x + (movedItem.width || 0) * posX;
          it.end.y = movedItem.y + (movedItem.height || 0) * posY;
        }
      }
    });
  }

  // Cabeceras que se ajustan al ancho del marco al redimensionarlo: las marcadas por la plantilla Apuntes
  // y, en marcos de Apuntes anteriores, la banda con fondo que ocupa casi todo el ancho en la parte de arriba
  getFrameFitChildren(frame) {
    return this.items
      .filter(c => {
        if (c.type !== 'text' || c.parentId !== frame.id) return false;
        if (c.fitToFrameWidth) return true;
        const hasFill = Boolean(c.fillColor && c.fillColor !== 'transparent');
        const top = c.y - frame.y;
        return hasFill && c.isBold === true && top >= 0 && top <= 40 && c.x >= frame.x &&
          (c.width || 0) >= frame.width * 0.85 && c.x + (c.width || 0) <= frame.x + frame.width;
      })
      .map(c => ({
        item: c,
        left: c.x - frame.x,
        top: c.y - frame.y,
        right: frame.x + frame.width - (c.x + (c.width || 0))
      }));
  }

  // Títulos que trae cada plantilla en la etiqueta del marco: con ellos, la etiqueta enseña la cabecera
  static GENERIC_FRAME_TITLES = new Set(['plantilla', 'recurso + apunte', 'referencias', 'comparativa', 'recursos', '']);
  static SHARED_BADGE_W = 40; // icono de marco compartido al final de la etiqueta

  // =========================================================
  // CONTENEDOR DE RECURSOS (plantilla Recursos, frame.isResourceBoard)
  // Botón «Ordenar» encima del marco: recoloca los recursos en filas por fecha o por estrellas.
  // =========================================================
  static RESOURCE_SORT_LABELS = {
    newest: 'Más reciente',
    oldest: 'Menos reciente',
    most_stars: 'Más estrellas',
    least_stars: 'Menos estrellas'
  };

  // ── Marcos compartidos entre tableros: icono al final de la etiqueta ──
  getSharedInfo(frame) {
    if (!frame || frame.type !== 'frame' || !frame.sharedId || typeof this.getSharedFrameInfo !== 'function') return null;
    try { return this.getSharedFrameInfo(frame) || null; } catch (e) { return null; }
  }

  // Ancho de la etiqueta sin el icono (el mismo cálculo que drawFrame)
  getFrameTabTextWidth(frame) {
    const label = this.getFrameLabel(frame);
    if (!label) return 0;
    this.ctx.save();
    this.ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const w = Math.max(70, this.ctx.measureText(label).width + 24);
    this.ctx.restore();
    return w;
  }

  getSharedBadgeRect(frame) {
    const base = this.getFrameTabTextWidth(frame);
    return { x: frame.x + base, y: frame.y - 26, w: CanvasEngine.SHARED_BADGE_W, h: 26 };
  }

  getSharedBadgeAt(wx, wy) {
    // Se mira en cada movimiento del ratón: sin marcos compartidos no se ordena nada
    const frames = this.items.filter(it => it.type === 'frame' && it.sharedId);
    if (!frames.length) return null;
    frames.sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));
    return frames.find(f => {
      if (!this.getSharedInfo(f)) return false;
      const r = this.getSharedBadgeRect(f);
      return wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
    }) || null;
  }

  drawSharedBadge(frame, info, tabColor, textColor) {
    const r = this.getSharedBadgeRect(frame);
    const ctx = this.ctx;
    const hovered = this.hoveredSharedBadgeId === frame.id;
    const accent = this.isDarkMode ? '#93c5fd' : '#bfdbfe';
    ctx.save();
    if (hovered) {
      ctx.fillStyle = this.isDarkMode ? 'rgba(147, 197, 253, 0.16)' : 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      this.roundRect(ctx, r.x + 2, r.y + 3, r.w - 5, r.h - 6, 4);
      ctx.fill();
    }
    // Dos rectángulos enlazados: el mismo marco en varios tableros
    const ix = r.x + 7, iy = r.y + 7;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.roundRect(ctx, ix, iy, 9, 8, 2);
    ctx.stroke();
    ctx.beginPath();
    this.roundRect(ctx, ix + 5, iy + 4, 9, 8, 2);
    ctx.fillStyle = tabColor;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(info.count || ''), ix + 19, r.y + r.h / 2 + 0.5);
    ctx.restore();
  }

  // El botón va dentro de la banda del título, a la derecha (sin título, encima del marco a la derecha)
  getResourceSortPillRect(frame) {
    const label = this.getResourceSortPillLabel(frame);
    this.ctx.save();
    this.ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const w = Math.ceil(this.ctx.measureText(label).width) + 54;
    this.ctx.restore();
    const h = 30;
    const titleItem = this.getFrameTitleItem(frame);
    if (titleItem && this.isItemInsideFrame(titleItem, frame)) {
      return { x: titleItem.x + titleItem.width - w - 12, y: titleItem.y + ((titleItem.height || 0) - h) / 2, w, h };
    }
    return { x: frame.x + frame.width - w, y: frame.y - h - 6, w, h };
  }

  getResourceSortPillLabel(frame) {
    const mode = CanvasEngine.RESOURCE_SORT_LABELS[frame.sortMode];
    return mode ? `Orden: ${mode}` : 'Ordenar';
  }

  getResourceSortPillAt(wx, wy) {
    const frames = this.getSortedItemsForRender(true).filter(it => it.type === 'frame' && it.isResourceBoard);
    return frames.find(f => {
      const r = this.getResourceSortPillRect(f);
      return wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
    }) || null;
  }

  // Recursos del contenedor agrupados en piezas: lo unido (grupos) va en una sola pieza, una tarjeta se lleva la
  // imagen suelta que tenga justo a su lado y a su altura, y cada pieza, el pie de texto que tiene justo debajo
  getResourceFrameUnits(frame) {
    const titleIds = new Set(this.getFrameFitChildren(frame).map(f => f.item.id));
    const titleItem = this.getFrameTitleItem(frame);
    if (titleItem) titleIds.add(titleItem.id);
    const movable = (it) => !['frame', 'connector', 'comment'].includes(it.type);
    const members = this.items.filter(it => it.id !== frame.id && !titleIds.has(it.id) && movable(it) &&
      (it.type === 'pen' ? false : typeof it.x === 'number') && this.getContainingFrame(it)?.id === frame.id);

    const units = new Map();
    const unitKeyOf = new Map();
    const addTo = (key, it) => {
      if (unitKeyOf.has(it.id)) return;
      if (!units.has(key)) units.set(key, []);
      units.get(key).push(it);
      unitKeyOf.set(it.id, key);
    };
    // 1. Grupos: todos sus elementos, aunque alguno esté fuera del marco
    members.filter(m => this.isInGroup(m)).forEach(m => {
      this.getGroupMembers(m).filter(movable).forEach(g => addTo('g:' + m.linkGroup, g));
    });
    // 2. Imagen suelta pegada a una tarjeta (a su altura, a menos de 60 px de un lado)
    const cards = members.filter(m => this.isLinkCard(m));
    cards.filter(c => !unitKeyOf.has(c.id)).forEach(c => addTo('i:' + c.id, c));
    members.filter(m => m.type === 'image' && !unitKeyOf.has(m.id)).forEach(img => {
      const cy = img.y + (img.height || 0) / 2;
      const card = cards.find(c => {
        if (cy < c.y || cy > c.y + (c.height || 0)) return false;
        const gapRight = img.x - (c.x + (c.width || 0));
        const gapLeft = c.x - (img.x + (img.width || 0));
        return (gapRight >= -10 && gapRight <= 60) || (gapLeft >= -10 && gapLeft <= 60);
      });
      addTo(card ? unitKeyOf.get(card.id) : 'i:' + img.id, img);
    });
    // 3. El resto, cada uno en su pieza (los textos, después: pueden ser el pie de otra)
    members.filter(m => m.type !== 'text' && !unitKeyOf.has(m.id)).forEach(m => addTo('i:' + m.id, m));
    const placed = members.filter(m => unitKeyOf.has(m.id));
    members.filter(m => m.type === 'text' && !unitKeyOf.has(m.id)).forEach(t => {
      const above = placed.find(c => c.type !== 'text' && Math.abs(t.x - c.x) <= 24 &&
        t.y >= c.y + (c.height || 0) - 4 && t.y - (c.y + (c.height || 0)) <= 40);
      addTo(above ? unitKeyOf.get(above.id) : 'i:' + t.id, t);
    });

    return Array.from(units.values()).map(list => {
      const rects = list.map(i => this.getItemRect(i));
      const x = Math.min(...rects.map(r => r.x));
      const y = Math.min(...rects.map(r => r.y));
      const bounds = { x, y, w: Math.max(...rects.map(r => r.x + r.w)) - x, h: Math.max(...rects.map(r => r.y + r.h)) - y };
      // Lo que manda al ordenar: la tarjeta con más estrellas, si no la primera tarjeta, si no el primero
      const linkCards = list.filter(i => this.isLinkCard(i));
      const main = linkCards.slice().sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))[0] || list[0];
      return { main, items: list, bounds };
    });
  }

  // Ordena y recoloca los recursos de izquierda a derecha y en filas, bajo el título. Sin estrellas van al final.
  sortResourceFrame(frame, mode) {
    if (!frame || !CanvasEngine.RESOURCE_SORT_LABELS[mode]) return 0;
    this.saveSnapshot();
    const units = this.getResourceFrameUnits(frame);
    const time = (u) => Date.parse(u.main.createdAt || '') || 0;
    const stars = (u) => Number(u.main.rating) || 0;
    units.sort((a, b) => {
      if (mode === 'newest') return time(b) - time(a);
      if (mode === 'oldest') return time(a) - time(b);
      const sa = stars(a), sb = stars(b);
      if (!sa !== !sb) return sa ? -1 : 1;
      if (sa !== sb) return mode === 'most_stars' ? sb - sa : sa - sb;
      return time(b) - time(a);
    });

    const pad = 30;
    const gap = 24;
    const titleItem = this.getFrameTitleItem(frame) || this.getFrameFitChildren(frame)[0]?.item;
    const startY = titleItem ? titleItem.y + (titleItem.height || 0) + 28 : frame.y + 40;
    const maxX = frame.x + frame.width - pad;
    let x = frame.x + pad;
    let y = startY;
    let rowH = 0;
    units.forEach(u => {
      if (x > frame.x + pad && x + u.bounds.w > maxX) {
        x = frame.x + pad;
        y += rowH + gap;
        rowH = 0;
      }
      const dx = x - u.bounds.x;
      const dy = y - u.bounds.y;
      u.items.forEach(it => {
        if (it.type === 'pen') {
          (it.points || []).forEach(pt => { pt.x += dx; pt.y += dy; });
          return;
        }
        it.x += dx;
        it.y += dy;
        this.updateConnectedLinesForItem(it);
      });
      x += u.bounds.w + gap;
      rowH = Math.max(rowH, u.bounds.h);
    });
    // Si no caben, el marco crece hacia abajo
    if (units.length) {
      const needed = Math.ceil(y + rowH + pad - frame.y);
      if (needed > frame.height) frame.height = needed;
    }
    frame.sortMode = mode;
    frame.updatedAt = new Date().toISOString();
    this.render();
    if (this.onBoardModified) this.onBoardModified();
    return units.length;
  }

  drawResourceSortPill(frame) {
    const r = this.getResourceSortPillRect(frame);
    const dark = this.isDarkMode;
    const hovered = this.hoveredSortPillId === frame.id;
    this.ctx.save();
    this.ctx.fillStyle = hovered ? (dark ? '#323844' : '#e2e8f0') : (dark ? '#262A34' : '#ffffff');
    this.ctx.strokeStyle = dark ? '#3a404c' : '#cbd5e1';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.roundRect(this.ctx, r.x, r.y, r.w, r.h, 6);
    this.ctx.fill();
    this.ctx.stroke();
    const accent = dark ? '#93c5fd' : '#2563eb';
    // Icono ⇅
    const ix = r.x + 16;
    const iy = r.y + r.h / 2;
    this.ctx.strokeStyle = accent;
    this.ctx.lineWidth = 1.5;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.beginPath();
    this.ctx.moveTo(ix - 3, iy + 5); this.ctx.lineTo(ix - 3, iy - 5); this.ctx.moveTo(ix - 6, iy - 2); this.ctx.lineTo(ix - 3, iy - 5); this.ctx.lineTo(ix, iy - 2);
    this.ctx.moveTo(ix + 3, iy - 5); this.ctx.lineTo(ix + 3, iy + 5); this.ctx.moveTo(ix, iy + 2); this.ctx.lineTo(ix + 3, iy + 5); this.ctx.lineTo(ix + 6, iy + 2);
    this.ctx.stroke();
    this.ctx.fillStyle = dark ? '#e2e8f0' : '#1e293b';
    this.ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(this.getResourceSortPillLabel(frame), r.x + 29, iy + 0.5);
    // Flecha del desplegable
    this.ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    this.ctx.beginPath();
    this.ctx.moveTo(r.x + r.w - 18, iy - 2.5);
    this.ctx.lineTo(r.x + r.w - 10, iy - 2.5);
    this.ctx.lineTo(r.x + r.w - 14, iy + 2.5);
    this.ctx.closePath();
    this.ctx.fill();
    this.ctx.restore();
  }

  // Texto que hace de título del marco: el título de índice de su plantilla (Apuntes) o, si la etiqueta
  // conserva el nombre genérico de la plantilla, la banda de cabecera de arriba. Se calcula una vez por dibujado.
  getFrameTitleItem(frame) {
    if (!frame || frame.type !== 'frame') return null;
    if (!this.frameTitleCache || this.frameTitleCache.count !== this.items.length) {
      const byParent = new Map();
      this.items.forEach(c => {
        if (c.type !== 'text' || !c.parentId || !String(c.text || '').trim()) return;
        if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
        byParent.get(c.parentId).push(c);
      });
      this.frameTitleCache = { count: this.items.length, byParent, result: new Map() };
    }
    const cache = this.frameTitleCache;
    if (cache.result.has(frame.id)) return cache.result.get(frame.id);
    const children = (cache.byParent.get(frame.id) || []).filter(c => this.isItemInsideFrame(c, frame));
    let found = children.filter(c => c.isIndexTitle).sort((a, b) => a.y - b.y)[0] || null;
    if (!found && CanvasEngine.GENERIC_FRAME_TITLES.has(String(frame.title || '').trim().toLowerCase())) {
      found = this.getFrameFitChildren(frame).map(f => f.item).filter(c => String(c.text || '').trim()).sort((a, b) => a.y - b.y)[0] || null;
    }
    cache.result.set(frame.id, found);
    return found;
  }

  // Lo que pone la etiqueta del marco
  getFrameLabel(frame) {
    const titleItem = this.getFrameTitleItem(frame);
    if (!titleItem) return String(frame?.title || '');
    const text = String(titleItem.text).replace(/\s+/g, ' ').trim();
    return text.length > 60 ? text.slice(0, 59) + '…' : text;
  }

  isItemInsideFrame(child, frame) {
    if (child.type === 'connector') {
      return (
        child.start && child.end &&
        child.start.x >= frame.x && child.start.x <= frame.x + frame.width &&
        child.start.y >= frame.y && child.start.y <= frame.y + frame.height
      );
    }
    // Un marco nunca está dentro de otro igual o más pequeño. Sin esto, un contenedor grande cuyo centro cae
    // debajo de un marco pequeño metido en él contaba como «hijo» del pequeño, y arrastrar el pequeño se lo llevaba
    if (child.type === 'frame' && child !== frame &&
      (child.width || 0) * (child.height || 0) >= (frame.width || 0) * (frame.height || 0)) return false;
    const cx = (child.x || 0) + (child.width || 0) / 2;
    const cy = (child.y || 0) + (child.height || 0) / 2;
    return (
      cx >= frame.x && cx <= frame.x + frame.width &&
      cy >= frame.y && cy <= frame.y + frame.height
    );
  }

  openExternalUrl(url) {
    if (!url) return;
    let targetUrl = (typeof url === 'string') ? url.trim() : '';
    if (!targetUrl) return;
    if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl;
    try {
      if (window.brainBoard && typeof window.brainBoard.openExternal === 'function') {
        window.brainBoard.openExternal(targetUrl);
        return;
      }
      if (window.miro && typeof window.miro.openExternal === 'function') {
        window.miro.openExternal(targetUrl);
        return;
      }
      const req = window.require || (typeof require !== 'undefined' ? require : null);
      if (req) {
        const { shell } = req('electron');
        if (shell && shell.openExternal) {
          shell.openExternal(targetUrl);
          return;
        }
      }
    } catch (e) {}
    window.open(targetUrl, '_blank');
  }

  setDarkMode(isDark) {
    this.isDarkMode = Boolean(isDark);
    this.render();
  }

  isDarkColor(color) {
    if (!color || typeof color !== 'string') return true;
    const c = color.trim().toLowerCase();
    if (c === '#1a1a1a' || c === '#151518' || c === '#2d2d2d' || c === '#000000' || c === '#333333' || c === '#0f172a' || c === 'black') return true;
    if (c.startsWith('#')) {
      const hex = c.replace('#', '');
      let r = 0, g = 0, b = 0;
      if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16) || 0;
        g = parseInt(hex[1] + hex[1], 16) || 0;
        b = parseInt(hex[2] + hex[2], 16) || 0;
      } else if (hex.length === 6) {
        r = parseInt(hex.substring(0, 2), 16) || 0;
        g = parseInt(hex.substring(2, 4), 16) || 0;
        b = parseInt(hex.substring(4, 6), 16) || 0;
      }
      const lum = (0.299 * r + 0.587 * g + 0.114 * b);
      return lum < 95;
    }
    return false;
  }

  // =========================================================
  // COLORES QUE SE VEN (una sola regla para el lienzo, el editor y la barra)
  // - Un color elegido en la paleta (fillColorFixed / textColorFixed) se pinta tal cual en los dos temas.
  // - Lo no elegido (plantillas, Miro, Cerebro) se adapta al tema como siempre.
  // - Un texto no elegido que se leería mal sobre su fondo real pasa a claro u oscuro.
  // =========================================================
  static DARK_BANNERS = new Set(['#2d2d2d', '#1a1a1a', '#40414c']);

  parseColorRgb(color) {
    if (!color || typeof color !== 'string') return null;
    const c = color.trim().toLowerCase();
    if (c === 'transparent' || c === 'none') return null;
    if (c === 'white') return [255, 255, 255];
    if (c === 'black') return [0, 0, 0];
    const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    if (!c.startsWith('#')) return null;
    let hex = c.slice(1);
    if (hex.length === 3) hex = hex.split('').map(h => h + h).join('');
    if (hex.length < 6) return null;
    return [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16) || 0);
  }

  relativeLuminance(color) {
    const rgb = this.parseColorRgb(color);
    if (!rgb) return null;
    const [r, g, b] = rgb.map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  contrastRatio(a, b) {
    const la = this.relativeLuminance(a);
    const lb = this.relativeLuminance(b);
    if (la === null || lb === null) return 21;
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Si el texto apenas se distingue de su fondo, el claro u oscuro que mejor se lea.
  // Umbral bajo a propósito: solo corrige lo que no se lee (negro sobre negro, blanco sobre blanco),
  // no los colores con intención (un naranja sobre blanco se queda naranja)
  ensureReadable(textColor, bgColor) {
    if (!bgColor || this.contrastRatio(textColor, bgColor) >= 1.6) return textColor;
    const light = '#f1f5f9';
    const dark = '#0f172a';
    return this.contrastRatio(light, bgColor) >= this.contrastRatio(dark, bgColor) ? light : dark;
  }

  getCanvasBackground() {
    return this.isDarkMode ? '#0f1316' : '#f8f9fa';
  }

  // Relleno que se ve (null si no tiene)
  getDisplayFill(it) {
    if (!it) return null;
    const dark = this.isDarkMode;
    if (it.type === 'sticky_note') return it.color || '#fff9b0';
    if (it.type === 'frame') {
      const fill = it.fillColor || '#bbcbd2';
      if (fill === 'transparent') return null;
      if (it.fillColorFixed || !dark) return fill;
      return (this.isLightColor(fill) || fill.toLowerCase() === '#bbcbd2') ? '#23262D' : fill;
    }
    if (it.type === 'shape') {
      const fill = it.fillColor || '#ffffff';
      if (fill === 'transparent') return null;
      if (it.fillColorFixed || !dark) return fill;
      return this.isLightColor(fill) ? '#23262d' : fill;
    }
    if (it.type === 'text') {
      const fill = it.fillColor;
      if (!fill || fill === 'transparent') return null;
      if (it.fillColorFixed || !dark) return fill;
      if (CanvasEngine.DARK_BANNERS.has(fill.toLowerCase())) return '#eef2f5';
      return this.isLightColor(fill) ? '#23262d' : fill;
    }
    return null;
  }

  // Fondo sobre el que se lee un elemento: su relleno o, si no tiene, el de su marco o el del lienzo
  getReadingBackground(it) {
    const own = this.getDisplayFill(it);
    if (own) return own;
    const parent = it.parentId ? this.getItemById(it.parentId) : null;
    const frame = parent?.type === 'frame' ? parent : null;
    return (frame && this.getDisplayFill(frame)) || this.getCanvasBackground();
  }

  // Búsqueda por id con un índice que se rehace en cada dibujado
  getItemById(id) {
    if (!this.itemIdIndex || this.itemIdIndex.count !== this.items.length) {
      this.itemIdIndex = { count: this.items.length, map: new Map(this.items.map(i => [i.id, i])) };
    }
    return this.itemIdIndex.map.get(id) || null;
  }

  // Color del texto que se ve en textos, formas y notas adhesivas
  getDisplayTextColor(it) {
    const dark = this.isDarkMode;
    const hasUrl = Boolean(this.extractUrlFromItem(it));
    const fixed = it.textColorFixed && (it.textColor || it.color);
    if (it.type === 'sticky_note') {
      if (it.textColorFixed && it.textColor) return it.textColor;
      return this.ensureReadable(hasUrl ? '#1d4ed8' : (it.textColor || '#1a1a1a'), this.getDisplayFill(it));
    }
    if (it.type === 'shape') {
      if (fixed) return it.textColor || it.color;
      const fill = this.getDisplayFill(it);
      let textColor = it.textColor;
      if (!textColor) {
        const strokeColor = it.strokeColor || '#1a1a1a';
        const rgb = this.parseColorRgb(fill);
        const fillIsDark = rgb ? (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) < 140 : false;
        textColor = (dark || fillIsDark) ? '#ffffff' : strokeColor;
      } else if (dark && this.isDarkColor(textColor)) {
        textColor = '#f1f5f9';
      }
      return this.ensureReadable(textColor, this.getReadingBackground(it));
    }
    // Texto
    if (fixed) return it.textColor || it.color;
    const hasFill = Boolean(it.fillColor && it.fillColor !== 'transparent');
    const banner = hasFill && CanvasEngine.DARK_BANNERS.has(String(it.fillColor).toLowerCase());
    let textColor = it.textColor || it.color || '#1a1a1a';
    if (dark) {
      if (hasUrl) textColor = (banner && !it.fillColorFixed) ? '#1d4ed8' : '#60a5fa';
      else if (banner && !it.fillColorFixed) textColor = '#0f172a';
      else if (this.isDarkColor(textColor)) textColor = '#f1f5f9';
    } else if (hasUrl) {
      textColor = banner ? '#60a5fa' : '#1d4ed8';
    } else if (banner) {
      textColor = it.textColor || it.color || '#ffffff';
    }
    return this.ensureReadable(textColor, this.getReadingBackground(it));
  }

  // Trazo de la pluma que se ve
  getDisplayPenColor(it) {
    const color = it.color || '#1a1a1a';
    if (it.textColorFixed || !this.isDarkMode) return color;
    return this.isDarkColor(color) ? '#F1F5F9' : color;
  }

  isLightColor(color) {
    if (!color || typeof color !== 'string') return false;
    const c = color.trim().toLowerCase();
    if (c === '#ffffff' || c === '#bbcbd2' || c === '#f8f9fa' || c === '#f1f5f9' || c === '#eef2f5' || c === '#d9ddff' || c === '#a4c0dd' || c === '#aebfbe' || c === '#fefae0' || c === 'white') return true;
    if (c.startsWith('#')) {
      const hex = c.replace('#', '');
      let r = 0, g = 0, b = 0;
      if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16) || 0;
        g = parseInt(hex[1] + hex[1], 16) || 0;
        b = parseInt(hex[2] + hex[2], 16) || 0;
      } else if (hex.length === 6) {
        r = parseInt(hex.substring(0, 2), 16) || 0;
        g = parseInt(hex.substring(2, 4), 16) || 0;
        b = parseInt(hex.substring(4, 6), 16) || 0;
      }
      const lum = (0.299 * r + 0.587 * g + 0.114 * b);
      return lum > 175;
    }
    return false;
  }

  // =========================================================
  // 1. SMART GUIDES MAGNÉTICAS (ALINEACIÓN INTELIGENTE)
  // =========================================================
  calculateSmartGuides(movingItem, tentativeDx, tentativeDy) {
    if (!this.smartGuidesEnabled || movingItem.type === 'pen' || movingItem.type === 'connector') {
      return { dx: tentativeDx, dy: tentativeDy, guides: [] };
    }

    const curX = movingItem.x + tentativeDx;
    const curY = movingItem.y + tentativeDy;
    const curW = movingItem.width || 100;
    const curH = movingItem.height || 100;
    const curMidX = curX + curW / 2;
    const curMidY = curY + curH / 2;

    const snapDist = Math.max(5, 7 / this.camera.zoom);
    let bestSnapX = null;
    let bestDistX = Infinity;
    let guideX = null;

    let bestSnapY = null;
    let bestDistY = Infinity;
    let guideY = null;

    // Comparar contra otros elementos cercanos
    for (const other of this.items) {
      if (this.selectedItemIds.has(other.id) || other.type === 'pen' || other.type === 'connector' || other.type === 'frame') continue;
      const ox = other.x;
      const oy = other.y;
      const ow = other.width || 100;
      const oh = other.height || 100;
      const oMidX = ox + ow / 2;
      const oMidY = oy + oh / 2;

      // Alineación vertical (eje X)
      const xChecks = [
        { cur: curX, target: ox, offset: 0 },
        { cur: curX, target: ox + ow, offset: 0 },
        { cur: curMidX, target: oMidX, offset: curW / 2 },
        { cur: curX + curW, target: ox, offset: curW },
        { cur: curX + curW, target: ox + ow, offset: curW }
      ];

      for (const chk of xChecks) {
        const d = Math.abs(chk.cur - chk.target);
        if (d < snapDist && d < bestDistX) {
          bestDistX = d;
          bestSnapX = chk.target - chk.offset - movingItem.x;
          guideX = {
            type: 'v',
            x: chk.target,
            y1: Math.min(curY, oy) - 20,
            y2: Math.max(curY + curH, oy + oh) + 20
          };
        }
      }

      // Alineación horizontal (eje Y)
      const yChecks = [
        { cur: curY, target: oy, offset: 0 },
        { cur: curY, target: oy + oh, offset: 0 },
        { cur: curMidY, target: oMidY, offset: curH / 2 },
        { cur: curY + curH, target: oy, offset: curH },
        { cur: curY + curH, target: oy + oh, offset: curH }
      ];

      for (const chk of yChecks) {
        const d = Math.abs(chk.cur - chk.target);
        if (d < snapDist && d < bestDistY) {
          bestDistY = d;
          bestSnapY = chk.target - chk.offset - movingItem.y;
          guideY = {
            type: 'h',
            y: chk.target,
            x1: Math.min(curX, ox) - 20,
            x2: Math.max(curX + curW, ox + ow) + 20
          };
        }
      }
    }

    const finalDx = bestSnapX !== null ? bestSnapX : tentativeDx;
    const finalDy = bestSnapY !== null ? bestSnapY : tentativeDy;
    const guides = [];
    if (guideX) guides.push(guideX);
    if (guideY) guides.push(guideY);

    return { dx: finalDx, dy: finalDy, guides };
  }

  // =========================================================
  // 2. MINI-MAPA INTERACTIVO (RADAR DE NAVEGACIÓN)
  // =========================================================
  renderMinimap(miniCanvas) {
    if (!miniCanvas) return;
    const mctx = miniCanvas.getContext('2d');
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;

    mctx.clearRect(0, 0, mw, mh);
    mctx.fillStyle = this.isDarkMode ? '#181b20' : '#f8f9fa';
    mctx.fillRect(0, 0, mw, mh);

    if (this.items.length === 0) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.items.forEach(it => {
      const x = it.x || 0;
      const y = it.y || 0;
      const w = it.width || 40;
      const h = it.height || 40;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w);
      maxY = Math.max(maxY, y + h);
    });

    const pad = 350;
    minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    const totalW = Math.max(500, maxX - minX);
    const totalH = Math.max(500, maxY - minY);

    const scale = Math.min(mw / totalW, mh / totalH);
    const offsetX = (mw - totalW * scale) / 2;
    const offsetY = (mh - totalH * scale) / 2;

    this.minimapBounds = { minX, minY, totalW, totalH, scale, offsetX, offsetY };

    // Dibujar elementos en miniatura
    this.items.forEach(it => {
      const ix = offsetX + ((it.x || 0) - minX) * scale;
      const iy = offsetY + ((it.y || 0) - minY) * scale;
      const iw = Math.max(1.5, (it.width || 20) * scale);
      const ih = Math.max(1.5, (it.height || 20) * scale);

      if (it.type === 'frame') {
        mctx.fillStyle = this.isDarkMode ? '#23262d' : (it.fillColor || '#cbd5e1');
        mctx.fillRect(ix, iy, iw, ih);
        mctx.strokeStyle = this.isDarkMode ? '#333842' : '#94a3b8';
        mctx.lineWidth = 0.5;
        mctx.strokeRect(ix, iy, iw, ih);
      } else if (it.type === 'code') {
        mctx.fillStyle = '#334155';
        mctx.fillRect(ix, iy, iw, ih);
      } else if (it.type === 'embed' || it.type === 'image') {
        mctx.fillStyle = '#60a5fa';
        mctx.fillRect(ix, iy, iw, ih);
      } else if (it.type === 'comment') {
        mctx.fillStyle = it.resolved ? '#10b981' : '#f59e0b';
        mctx.beginPath();
        mctx.arc(ix, iy, 2.5, 0, Math.PI * 2);
        mctx.fill();
      } else {
        mctx.fillStyle = it.fillColor && it.fillColor !== 'transparent' ? it.fillColor : (it.color || '#94a3b8');
        mctx.fillRect(ix, iy, iw, ih);
      }
    });

    // Rectángulo del visor actual de la cámara
    const viewTopLeft = this.screenToWorld(0, 0);
    const viewBottomRight = this.screenToWorld(this.width, this.height);

    const vx = offsetX + (viewTopLeft.x - minX) * scale;
    const vy = offsetY + (viewTopLeft.y - minY) * scale;
    const vw = Math.max(8, (viewBottomRight.x - viewTopLeft.x) * scale);
    const vh = Math.max(8, (viewBottomRight.y - viewTopLeft.y) * scale);

    mctx.fillStyle = 'rgba(66, 98, 255, 0.12)';
    mctx.strokeStyle = '#4262ff';
    mctx.lineWidth = 1.5;
    mctx.fillRect(vx, vy, vw, vh);
    mctx.strokeRect(vx, vy, vw, vh);
  }

  panFromMinimap(miniX, miniY) {
    if (!this.minimapBounds) return;
    const { minX, minY, scale, offsetX, offsetY } = this.minimapBounds;
    const targetWx = minX + (miniX - offsetX) / scale;
    const targetWy = minY + (miniY - offsetY) / scale;

    this.camera.x = -targetWx;
    this.camera.y = -targetWy;
    this.render();
    if (this.onCameraChange) this.onCameraChange();
  }

  resolveImageSrc(src) {
    if (!src) return src;
    if (typeof window !== 'undefined' && typeof window.resolveImageSrc === 'function') {
      return window.resolveImageSrc(src);
    }
    return src;
  }

  // =========================================================
  // 3. EXPORTACIÓN EN ALTA RESOLUCIÓN (PNG / JPEG)
  // =========================================================
  async preloadImages(items) {
    const promises = [];
    items.forEach(it => {
      const src = it.src || (it.imgElement && it.imgElement.src);
      if ((it.type === 'image' || it.type === 'embed' || it.type === 'preview') && src) {
        if (!it.imgElement || typeof it.imgElement.getAttribute !== 'function' || !it.imgElement.complete || it.imgElement.naturalWidth === 0) {
          promises.push(new Promise((resolve) => {
            if (!it.imgElement || typeof it.imgElement.getAttribute !== 'function') {
              it.imgElement = new Image();
              it.imgElement.setAttribute('data-src', src);
              it.imgElement.src = this.resolveImageSrc(src);
            }
            if (it.imgElement.complete && it.imgElement.naturalWidth > 0) {
              resolve();
            } else {
              const timer = setTimeout(resolve, 1500);
              it.imgElement.onload = () => { clearTimeout(timer); resolve(); };
              it.imgElement.onerror = () => { clearTimeout(timer); resolve(); };
            }
          }));
        }
      }
    });
    if (promises.length > 0) {
      await Promise.all(promises);
    }
  }

  async exportBoardImage({
    bounds = null,
    selectionOnly = false,
    scale = 2,
    backgroundColor = null,
    format = 'image/png',
    quality = 0.95
  } = {}) {
    let targets = [];
    if (selectionOnly) {
      targets = this.items.filter(it => this.selectedItemIds.has(it.id));
      if (targets.length === 0) {
        return { error: 'No hay elementos seleccionados para exportar' };
      }
    } else {
      targets = this.items;
      if (targets.length === 0) {
        return { error: 'El tablero no contiene elementos para exportar' };
      }
    }

    // Pre-cargar imágenes pendientes
    try {
      await this.preloadImages(targets);
    } catch (e) {
      console.warn('Error al precargar imágenes:', e);
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    if (bounds) {
      minX = bounds.x;
      minY = bounds.y;
      maxX = bounds.x + bounds.width;
      maxY = bounds.y + bounds.height;
    } else {
      targets.forEach(it => {
        if (it.type === 'connector') {
          if (it.start && typeof it.start.x === 'number' && typeof it.start.y === 'number') {
            minX = Math.min(minX, it.start.x); maxX = Math.max(maxX, it.start.x);
            minY = Math.min(minY, it.start.y); maxY = Math.max(maxY, it.start.y);
          }
          if (it.end && typeof it.end.x === 'number' && typeof it.end.y === 'number') {
            minX = Math.min(minX, it.end.x); maxX = Math.max(maxX, it.end.x);
            minY = Math.min(minY, it.end.y); maxY = Math.max(maxY, it.end.y);
          }
          return;
        }
        if (it.type === 'pen' && it.points && it.points.length > 0) {
          for (const pt of it.points) {
            minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
            minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
          }
          return;
        }
        if (it.type === 'frame') {
          const fx = it.x || 0;
          const fy = it.y || 0;
          const fw = it.width || 200;
          const fh = it.height || 200;
          minX = Math.min(minX, fx);
          maxX = Math.max(maxX, fx + fw);
          minY = Math.min(minY, fy - 32); // pestaña de cabecera
          maxY = Math.max(maxY, fy + fh);
          return;
        }
        const x = it.x;
        const y = it.y;
        const w = it.width || 50;
        const h = it.height || 50;
        if (typeof x === 'number' && !isNaN(x) && typeof y === 'number' && !isNaN(y)) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x + w);
          maxY = Math.max(maxY, y + h);
        }
      });
      const pad = 50;
      minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    }

    if (!isFinite(minX) || !isFinite(maxX) || !isFinite(minY) || !isFinite(maxY)) {
      return { error: 'No se pudieron calcular las dimensiones del área a exportar' };
    }

    const worldW = Math.max(100, Math.round(maxX - minX));
    const worldH = Math.max(100, Math.round(maxY - minY));

    // Límite de seguridad para evitar superar el máximo del canvas en GPU (8192px)
    const maxDimension = 8192;
    let safeScale = scale;
    if (worldW * safeScale > maxDimension || worldH * safeScale > maxDimension) {
      safeScale = Math.min(maxDimension / worldW, maxDimension / worldH);
    }
    safeScale = Math.max(0.1, safeScale);

    const canvasW = Math.round(worldW * safeScale);
    const canvasH = Math.round(worldH * safeScale);

    const offCanvas = document.createElement('canvas');
    offCanvas.width = canvasW;
    offCanvas.height = canvasH;
    const offCtx = offCanvas.getContext('2d');

    // Fondo según opción seleccionada
    const isJpeg = (format === 'image/jpeg');
    if (isJpeg) {
      if (backgroundColor && backgroundColor !== 'transparent' && backgroundColor !== 'board') {
        offCtx.fillStyle = backgroundColor;
      } else {
        offCtx.fillStyle = this.isDarkMode ? '#0f1316' : '#ffffff';
      }
      offCtx.fillRect(0, 0, canvasW, canvasH);
    } else if (backgroundColor === 'transparent') {
      // Transparente para PNG: no rellenar fondo
    } else if (backgroundColor && backgroundColor !== 'board') {
      offCtx.fillStyle = backgroundColor;
      offCtx.fillRect(0, 0, canvasW, canvasH);
    } else {
      // Fondo nativo del tablero
      offCtx.fillStyle = this.isDarkMode ? '#0f1316' : '#f8f9fa';
      offCtx.fillRect(0, 0, canvasW, canvasH);
    }

    // Configurar matriz de transformación
    offCtx.setTransform(safeScale, 0, 0, safeScale, -minX * safeScale, -minY * safeScale);

    const origCtx = this.ctx;
    const origZoom = this.camera.zoom;
    this.ctx = offCtx;
    this.camera.zoom = 1;
    this.isExporting = true; // imágenes a resolución completa, sin las versiones reducidas de la vista

    const targetSet = new Set(targets.map(t => t.id));
    const isTarget = (it) => targetSet.has(it.id);

    try {
      this.items.filter(it => it.type === 'frame' && isTarget(it)).forEach(it => {
        try { this.drawFrame(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'connector' && isTarget(it)).forEach(it => {
        try { this.drawConnector(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'shape' && isTarget(it)).forEach(it => {
        try { this.drawShape(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'code' && isTarget(it)).forEach(it => {
        try { this.drawCodeBlock(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => (it.type === 'embed' || it.type === 'preview') && isTarget(it)).forEach(it => {
        try { this.drawEmbed(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'image' && isTarget(it)).forEach(it => {
        try { this.drawImage(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'sticky_note' && isTarget(it)).forEach(it => {
        try { this.drawStickyNote(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'spoiler' && isTarget(it)).forEach(it => {
        try { this.drawSpoiler(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'text' && it.fillColor && it.fillColor !== 'transparent' && isTarget(it)).forEach(it => {
        try { this.drawText(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'text' && (!it.fillColor || it.fillColor === 'transparent') && isTarget(it)).forEach(it => {
        try { this.drawText(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'pen' && isTarget(it)).forEach(it => {
        try { this.drawPen(it); } catch (e) { console.error(e); }
      });
      this.items.filter(it => it.type === 'comment' && isTarget(it)).forEach(it => {
        try { this.drawComment(it); } catch (e) { console.error(e); }
      });
    } finally {
      this.ctx = origCtx;
      this.camera.zoom = origZoom;
      this.isExporting = false;
    }

    try {
      const mime = isJpeg ? 'image/jpeg' : 'image/png';
      const dataUrl = offCanvas.toDataURL(mime, quality);
      return {
        success: true,
        dataUrl,
        width: canvasW,
        height: canvasH,
        scale: safeScale,
        format: isJpeg ? 'jpeg' : 'png'
      };
    } catch (err) {
      console.error('Error al generar DataURL del canvas:', err);
      return { error: 'Error de lienzo al generar la imagen: ' + (err?.message || String(err)) };
    }
  }

  async exportHiRes({ bounds = null, scale = 2, filename = 'tablero_4k.png' } = {}) {
    const res = await this.exportBoardImage({ bounds, scale, filename, format: 'image/png' });
    if (res.error) {
      console.error(res.error);
      return false;
    }
    if (window.brainBoard && typeof window.brainBoard.exportImage === 'function') {
      await window.brainBoard.exportImage({
        defaultFilename: filename,
        dataUrl: res.dataUrl
      });
    } else {
      const a = document.createElement('a');
      a.href = res.dataUrl;
      a.download = filename;
      a.click();
    }
    return true;
  }

  bindEvents() {
    // Si una fuente termina de cargar, los cortes de línea medidos con la provisional ya no valen
    try {
      document.fonts?.addEventListener?.('loadingdone', () => {
        this.wrapCache?.clear();
        this.render();
      });
    } catch (e) { }

    window.addEventListener('resize', () => {
      this.initCanvasSize();
      this.render();
      if (this.onCameraChange) this.onCameraChange();
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.clearHoverDateTooltip();
      // Zoom con rueda centrado en el cursor, proporcional al giro: una muesca de ratón (100) sigue siendo
      // un 12 %, y los touchpads o ruedas de precisión (muchos eventos pequeños) ya no van a saltos
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1; // líneas / páginas → píxeles
      const delta = Math.max(-300, Math.min(300, e.deltaY * unit));
      if (!delta) return;
      const factor = Math.pow(1.12, -delta / 100);
      this.zoomAt(e.clientX, e.clientY, factor);
    }, { passive: false });

    this.canvas.addEventListener('pointerleave', () => {
      this.clearHoverDateTooltip();
      this.setRatingHover(null, 0);
      this.setHoveredGroup(null);
    });

    // Soporte para desplazar (pan) manteniendo la barra espaciadora pulsada
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        this.isSpacePressed = true;
        if (!this.isPanning) this.canvas.style.cursor = 'grab';
      }
      if (e.key === 'Control' || e.key === 'Meta') {
        if (this.isDraggingItem && this.activeGuides.length > 0) {
          this.activeGuides = [];
          this.render();
        }
      }
      if ((e.key === 'Control' || e.key === 'Meta') && !e.shiftKey && this.activeTool === 'select' && !this.isDraggingItem && !this.isPanning && !this.isSelectingMarquee) {
        if (this.hoveredConnectorPort) {
          this.hoveredConnectorPort = null;
          this.render();
        }
      }
    });
    // Al cambiar de ventana (Alt+Tab) con la barra espaciadora pulsada, su keyup no llega: sin esto,
    // cada clic seguía moviendo el lienzo en vez de seleccionar
    window.addEventListener('blur', () => {
      if (!this.isSpacePressed) return;
      this.isSpacePressed = false;
      if (!this.isPanning) this.canvas.style.cursor = this.activeTool === 'hand' ? 'grab' : 'default';
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.isSpacePressed = false;
        if (!this.isPanning) this.canvas.style.cursor = this.activeTool === 'hand' ? 'grab' : 'default';
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('auxclick', (e) => e.preventDefault());
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onPointerUp(e));
  }

  onPointerDown(e) {
    this.clearHoverDateTooltip();
    if (this.onEditingFinish) {
      this.onEditingFinish();
    }

    const world = this.screenToWorld(e.clientX, e.clientY);
    this.lastPointerWorld = world;
    this.lastPointerScreen = { x: e.clientX, y: e.clientY };

    // =========================================================
    // CLIC CENTRAL (Rueda del ratón, e.button === 1):
    // Siempre hace Pan (desplazarse por el lienzo), nunca duplica elementos.
    // =========================================================
    if (e.button === 1) {
      e.preventDefault();
      this.isPanning = true;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    // Clic derecho, herramienta mano o barra espaciadora = Pan
    if (e.button === 2 || this.activeTool === 'hand' || this.isSpacePressed) {
      this.isPanning = true;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    // Herramienta Dev: Selección cuadrada de coordenadas para la IA
    if (this.activeTool === 'dev_coords') {
      this.isSelectingDevCoords = true;
      this.devCoordsBox = { startX: world.x, startY: world.y, currentX: world.x, currentY: world.y };
      this.canvas.style.cursor = 'crosshair';
      this.render();
      return;
    }

    if (this.activeTool === 'select') {
      const isCtrl = (e.ctrlKey || e.metaKey) && !e.shiftKey;

      if (isCtrl) {
        // Modo Deselección (Estilo Autodesk Maya: Ctrl + Clic deselecciona, Ctrl + Área deselecciona elementos en recuadro)
        const clickedItem = this.getItemAt(world.x, world.y, true);
        let targetItem = clickedItem;
        if (!targetItem) {
          const frameUnder = this.getItemAt(world.x, world.y, false);
          if (frameUnder && frameUnder.type === 'frame') {
            const isFrameSelected = this.selectedItemIds.has(frameUnder.id);
            const onHeaderOrBorder = this.isPointOnFrameHeaderOrBorder(frameUnder, world.x, world.y);
            if (isFrameSelected || onHeaderOrBorder) {
              targetItem = frameUnder;
            }
          }
        }

        // Si se hizo clic sobre un elemento o marco seleccionado, deseleccionarlo de inmediato
        if (targetItem && this.selectedItemIds.has(targetItem.id)) {
          this.selectedItemIds.delete(targetItem.id);
          if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
        }

        // Iniciar recuadro de deselección por área (Marquee Deselect)
        this.isSelectingMarquee = true;
        this.isMarqueeDeselect = true;
        this.marqueeBox = { startX: world.x, startY: world.y, currentX: world.x, currentY: world.y };
        this.marqueeInitialSelection = new Set(this.selectedItemIds);
        this.dragStartScreen = { x: e.clientX, y: e.clientY };
        this.potentialFrameClick = null;
        this.render();
        return;
      }

      // 0. Icono de marco compartido: menú con los tableros donde está
      const sharedFrame = this.getSharedBadgeAt(world.x, world.y);
      if (sharedFrame) {
        this.selectedItemIds.clear();
        this.selectedItemIds.add(sharedFrame.id);
        if (this.onSelectionChange) this.onSelectionChange([sharedFrame.id]);
        this.render();
        if (this.onSharedBadgeClick) {
          const r = this.getSharedBadgeRect(sharedFrame);
          const s = this.worldToScreen(r.x, r.y + r.h);
          const rect = this.canvas.getBoundingClientRect();
          this.onSharedBadgeClick(sharedFrame, rect.left + s.x, rect.top + s.y);
        }
        return;
      }

      // 0. Botón «Ordenar» de un contenedor de recursos: abre el menú de orden
      const sortFrame = this.getResourceSortPillAt(world.x, world.y);
      if (sortFrame) {
        this.selectedItemIds.clear();
        this.selectedItemIds.add(sortFrame.id);
        if (this.onSelectionChange) this.onSelectionChange([sortFrame.id]);
        this.render();
        if (this.onResourceSortClick) {
          const r = this.getResourceSortPillRect(sortFrame);
          const s = this.worldToScreen(r.x + r.w, r.y + r.h);
          const rect = this.canvas.getBoundingClientRect();
          this.onResourceSortClick(sortFrame, rect.left + s.x, rect.top + s.y);
        }
        return;
      }

      // 0. Barra "Ver contenido" de una tarjeta de carpeta: despliega o recoge su contenido
      const folderToggle = this.getFolderToggleAt(world.x, world.y);
      if (folderToggle) {
        this.toggleFolderExpanded(folderToggle);
        this.selectedItemIds.clear();
        this.selectedItemIds.add(folderToggle.id);
        if (this.onSelectionChange) this.onSelectionChange([folderToggle.id]);
        return;
      }

      // 1. Comprobar primero si se ha pulsado en un controlador circular de conexión (Connector Port)
      const portHit = this.getConnectorPortAt(world.x, world.y);
      if (portHit) {
        this.saveSnapshot();
        this.isConnectingFromPort = true;
        this.connectorStartItem = portHit.item;
        this.connectorStartPort = portHit.port;
        const nowIso = new Date().toISOString();
        this.activeConnector = {
          id: Date.now().toString(),
          type: 'connector',
          createdAt: nowIso,
          updatedAt: nowIso,
          start: {
            x: portHit.port.x,
            y: portHit.port.y,
            item: portHit.item.id,
            snapTo: portHit.port.name,
            position: portHit.port.position
          },
          end: {
            x: world.x,
            y: world.y
          },
          color: '#333333',
          strokeWidth: 2
        };
        this.items.push(this.activeConnector);
        this.render();
        return;
      }

      // 2. Comprobar si se ha pulsado en un controlador de redimensionamiento (esquinas o ejes)
      const handleHit = this.getResizeHandleAt(world.x, world.y);
      if (handleHit) {
        this.saveSnapshot();
        this.isResizing = true;
        this.activeResizeHandle = handleHit.handle;
        this.resizeTargetItem = handleHit.item;
        this.resizeInitialBounds = {
          x: handleHit.item.x,
          y: handleHit.item.y,
          width: handleHit.item.width || 100,
          height: handleHit.item.height || 100,
          aspectRatio: (handleHit.item.width || 100) / (handleHit.item.height || 100)
        };
        this.resizeStartWorld = { x: world.x, y: world.y };
        this.resizeFitChildren = handleHit.item.type === 'frame' ? this.getFrameFitChildren(handleHit.item) : null;
        return;
      }

      // Soporte Alt + Clic izquierdo: Duplicar elemento(s) al instante y permitir arrastre
      if (e.altKey && !e.ctrlKey) {
        let target = this.getItemAt(world.x, world.y, true);
        if (!target) {
          target = this.getItemAt(world.x, world.y, false);
        }
        if (target) {
          if (!this.selectedItemIds.has(target.id)) {
            this.selectedItemIds.clear();
            this.selectedItemIds.add(target.id);
          }
        }
        if (this.selectedItemIds.size > 0) {
          const itemsToDuplicateIds = new Set(this.selectedItemIds);
          // Una tarjeta de enlace se duplica con sus imágenes unidas
          this.items.forEach(it => {
            if (this.selectedItemIds.has(it.id)) this.getGroupMembers(it).forEach(g => itemsToDuplicateIds.add(g.id));
          });
          this.items.forEach(it => {
            if (this.selectedItemIds.has(it.id) && it.type === 'frame') {
              const frame = it;
              this.items.forEach(child => {
                if (child.id !== frame.id && (child.parentId === frame.id || this.isItemInsideFrame(child, frame))) {
                  itemsToDuplicateIds.add(child.id);
                }
              });
            }
          });

          const idMap = new Map();
          const newItems = [];
          const nowIso = new Date().toISOString();
          this.items.forEach(it => {
            if (itemsToDuplicateIds.has(it.id)) {
              const copy = JSON.parse(JSON.stringify(it));
              copy.id = it.type + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
              delete copy.sharedId; delete copy.sharedRev; // la copia de un marco compartido es un marco normal
              copy.createdAt = nowIso;
              copy.updatedAt = nowIso;
              if (typeof it.zIndex === 'number') copy.zIndex = it.zIndex + 1;
              idMap.set(it.id, copy.id);
              newItems.push(copy);
            }
          });

          const dupStamp = Date.now().toString(36);
          newItems.forEach(copy => {
            if (copy.parentId && idMap.has(copy.parentId)) {
              copy.parentId = idMap.get(copy.parentId);
            }
            // Las copias de un grupo forman un grupo nuevo
            if (copy.linkGroup) copy.linkGroup = 'dup_' + copy.linkGroup + '_' + dupStamp;
            if (copy.type === 'connector') {
              if (copy.start?.item && idMap.has(copy.start.item)) copy.start.item = idMap.get(copy.start.item);
              if (copy.end?.item && idMap.has(copy.end.item)) copy.end.item = idMap.get(copy.end.item);
            }
          });

          this.saveSnapshot();
          this.items.push(...newItems);
          this.selectedItemIds.clear();
          newItems.forEach(copy => this.selectedItemIds.add(copy.id));

          if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));

          this.isDraggingItem = true;
          this.isAltDragDuplicate = true;
          this.dragStart = { x: world.x, y: world.y };
          this.dragStartScreen = { x: e.clientX, y: e.clientY };
          this.hasMovedItem = false;
          this.canvas.style.cursor = 'move';
          this.render();
          return;
        }
      }

      // 1. Buscar elementos regulares interactivos (excluyendo frames contenedores)
      const clickedItem = this.getItemAt(world.x, world.y, true);

      if (clickedItem) {
        // Si el elemento es un comentario, abrir popover de comentario
        if (clickedItem.type === 'comment') {
          if (this.onCommentClick) {
            this.onCommentClick(clickedItem, e.clientX, e.clientY);
          }
          this.selectedItemIds.clear();
          this.selectedItemIds.add(clickedItem.id);
          this.render();
          return;
        }

        // Texto desplegable: el botón copia el texto; un clic en la cabecera (sin arrastrar) lo abre o lo cierra al soltar
        this.potentialSpoilerToggle = null;
        if (clickedItem.type === 'spoiler' && !e.shiftKey) {
          if (this.isPointOnSpoilerCopy(clickedItem, world.x, world.y)) {
            this.copySpoilerText(clickedItem);
            this.selectedItemIds.clear();
            this.selectedItemIds.add(clickedItem.id);
            if (this.onSelectionChange) this.onSelectionChange([clickedItem.id]);
            return;
          }
          if (this.isPointOnSpoilerHeader(clickedItem, world.x, world.y)) this.potentialSpoilerToggle = clickedItem;
        }

        // Estrellas de puntuación de una tarjeta de enlace
        const ratingStar = e.shiftKey ? 0 : this.getEmbedRatingStarAt(clickedItem, world.x, world.y);
        if (ratingStar) {
          this.setEmbedRating(clickedItem, ratingStar);
          this.selectedItemIds.clear();
          this.selectedItemIds.add(clickedItem.id);
          if (this.onSelectionChange) this.onSelectionChange([clickedItem.id]);
          return;
        }

        // Si el elemento es una carta de enlace (embed/preview) y se pulsa el botón ↗ de abrir exterior
        if ((clickedItem.type === 'embed' || clickedItem.type === 'preview') && clickedItem.url) {
          const btnX = clickedItem.x + clickedItem.width - 36;
          const btnY = clickedItem.y + 12;
          const dBtn = Math.hypot(world.x - (btnX + 12), world.y - (btnY + 12));
          if (dBtn <= 16) {
            this.openExternalUrl(clickedItem.url);
            return;
          }
        }

        // Si se pulsa con Ctrl / Cmd (sin Shift) sobre cualquier elemento que posea URL, abrir enlace directamente
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
          const itemUrl = this.extractUrlFromItem(clickedItem);
          if (itemUrl) {
            this.openExternalUrl(itemUrl);
            return;
          }
        }

        if (!e.shiftKey) {
          if (!this.selectedItemIds.has(clickedItem.id)) {
            this.selectedItemIds.clear();
            this.selectedItemIds.add(clickedItem.id);
          }
        } else if (e.ctrlKey || e.metaKey) {
          // Estilo Maya: Ctrl + Shift añade directamente a la selección
          this.selectedItemIds.add(clickedItem.id);
        } else {
          if (this.selectedItemIds.has(clickedItem.id)) {
            this.selectedItemIds.delete(clickedItem.id);
          } else {
            this.selectedItemIds.add(clickedItem.id);
          }
        }
        this.isDraggingItem = true;
        this.dragStart = { x: world.x, y: world.y };
        this.dragStartScreen = { x: e.clientX, y: e.clientY };
        this.hasMovedItem = false;
        if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
        this.render();
        return;
      }

      // 2. Si no se pulsó ningún elemento regular, comprobar si hay un frame (marco contenedor)
      const frameUnder = this.getFrameAt(world.x, world.y);
      if (frameUnder && frameUnder.type === 'frame') {
        const isFrameSelected = this.selectedItemIds.has(frameUnder.id);
        const onHeader = this.isPointOnFrameHeader(frameUnder, world.x, world.y);
        const onHeaderOrBorder = this.isPointOnFrameHeaderOrBorder(frameUnder, world.x, world.y);

        if (onHeader) {
          this.potentialFrameHeaderClick = frameUnder;
        } else {
          this.potentialFrameHeaderClick = null;
        }

        if (isFrameSelected || onHeaderOrBorder) {
          // El usuario clickeó deliberadamente la cabecera, borde o un marco ya seleccionado
          if (!e.shiftKey) {
            if (!isFrameSelected) {
              this.selectedItemIds.clear();
              this.selectedItemIds.add(frameUnder.id);
            }
          } else if (e.ctrlKey || e.metaKey) {
            // Estilo Maya: Ctrl + Shift añade directamente a la selección
            this.selectedItemIds.add(frameUnder.id);
          } else {
            if (isFrameSelected) {
              this.selectedItemIds.delete(frameUnder.id);
            } else {
              this.selectedItemIds.add(frameUnder.id);
            }
          }
          this.isDraggingItem = true;
          this.dragStart = { x: world.x, y: world.y };
          this.dragStartScreen = { x: e.clientX, y: e.clientY };
          this.hasMovedItem = false;
          if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
          this.render();
          return;
        }

        // Clic en el área vacía interior de un marco NO seleccionado:
        // Inicia selección por recuadro (Marquee) para seleccionar lo que haya dentro.
        // Si no se arrastra (clic simple < 4px), se seleccionará el marco al soltar el puntero.
        this.potentialFrameClick = frameUnder;
      } else {
        this.potentialFrameClick = null;
      }

      // 3. Iniciar selección por recuadro (Marquee)
      this.isSelectingMarquee = true;
      this.marqueeBox = { startX: world.x, startY: world.y, currentX: world.x, currentY: world.y };
      this.marqueeInitialSelection = e.shiftKey ? new Set(this.selectedItemIds) : new Set();
      if (!e.shiftKey) {
        this.selectedItemIds.clear();
        if (this.onSelectionChange) this.onSelectionChange([]);
      }
      this.render();
      return;
    }

    // Herramientas que crean un elemento: un clic lo crea con el tamaño de siempre y arrastrar,
    // con el tamaño del recuadro (se crea al soltar, en finishCreationDrag)
    if (CanvasEngine.DRAG_CREATE_TOOLS.has(this.activeTool)) {
      this.creationDrag = { tool: this.activeTool, x0: world.x, y0: world.y, x1: world.x, y1: world.y, sx: e.clientX, sy: e.clientY, moved: false };
      // Lo que estuviera seleccionado deja de estarlo (y su barra de propiedades no tapa el recuadro)
      if (this.selectedItemIds.size) {
        this.selectedItemIds.clear();
        if (this.onSelectionChange) this.onSelectionChange([]);
      }
      this.render();
      return;
    }

    if (this.activeTool === 'pen') {
      this.saveSnapshot();
      const nowIso = new Date().toISOString();
      this.currentDrawing = {
        id: 'pen_' + Date.now(),
        type: 'pen',
        createdAt: nowIso,
        updatedAt: nowIso,
        points: [{ x: world.x, y: world.y }],
        color: this.penColor || '#1a1a1a',
        // Un color elegido en el panel de la pluma se respeta en los dos temas
        ...(this.penColorChosen ? { textColorFixed: true } : {}),
        strokeWidth: this.penWidth || 3,
        zIndex: this.getTopZIndex()
      };
      this.items.push(this.currentDrawing);
      this.render();
      return;
    }

    if (this.activeTool === 'connector') {
      this.saveSnapshot();
      const nowIso = new Date().toISOString();
      this.activeConnector = {
        id: 'conn_' + Date.now(),
        type: 'connector',
        createdAt: nowIso,
        updatedAt: nowIso,
        start: { x: world.x, y: world.y },
        end: { x: world.x, y: world.y },
        color: '#1a1a1a',
        strokeWidth: 2
      };
      this.items.push(this.activeConnector);
      this.render();
      return;
    }

    if (this.activeTool === 'comment') {
      this.saveSnapshot();
      const nowIso = new Date().toISOString();
      const newComment = {
        id: 'comment_' + Date.now(),
        type: 'comment',
        createdAt: nowIso,
        updatedAt: nowIso,
        x: world.x,
        y: world.y,
        text: '',
        author: 'Usuario',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        resolved: false,
        zIndex: this.getTopZIndex()
      };
      this.items.push(newComment);
      this.selectedItemIds.clear();
      this.selectedItemIds.add(newComment.id);
      this.activeTool = 'select';
      if (this.onCommentCreated) {
        this.onCommentCreated(newComment, e.clientX, e.clientY);
      }
      if (this.onBoardModified) this.onBoardModified();
      this.render();
      return;
    }

  }

  static DRAG_CREATE_TOOLS = new Set(['sticky_note', 'shape', 'text', 'frame', 'template']);

  // Rectángulo del recuadro de creación (null si fue un clic sin arrastrar)
  getCreationRect() {
    const d = this.creationDrag;
    if (!d || !d.moved) return null;
    return { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
  }

  finishCreationDrag() {
    const d = this.creationDrag;
    const rect = this.getCreationRect();
    this.creationDrag = null;
    this.createFromTool(d.tool, rect, { x: d.x0, y: d.y0 });
  }

  // Crea el elemento de la herramienta: en el recuadro o, con un clic, con su tamaño de siempre
  createFromTool(tool, rect, point) {
    this.saveSnapshot();
    const nowIso = new Date().toISOString();
    const box = (defW, defH, minW, minH, anchor = 'center') => {
      if (rect) return { x: rect.x, y: rect.y, w: Math.max(minW, rect.w), h: Math.max(minH, rect.h) };
      if (anchor === 'topleft') return { x: point.x, y: point.y - defH / 2, w: defW, h: defH };
      return { x: point.x - defW / 2, y: point.y - defH / 2, w: defW, h: defH };
    };
    let created = [];
    let editItem = null;

    if (tool === 'sticky_note') {
      const b = box(180, 180, 60, 60);
      const note = {
        id: 'note_' + Date.now(), type: 'sticky_note', createdAt: nowIso, updatedAt: nowIso,
        x: b.x, y: b.y, width: b.w, height: b.h, text: '', color: this.activeColor, zIndex: this.getTopZIndex()
      };
      this.items.push(note);
      created = [note];
      editItem = note;
    } else if (tool === 'shape') {
      const b = box(160, 100, 20, 20);
      const shape = {
        id: 'shape_' + Date.now(), type: 'shape', createdAt: nowIso, updatedAt: nowIso, shape: this.selectedShapeType,
        x: b.x, y: b.y, width: b.w, height: b.h, text: '', fillColor: '#ffffff', strokeColor: '#1a1a1a', strokeWidth: 2,
        zIndex: this.getTopZIndex()
      };
      this.items.push(shape);
      created = [shape];
    } else if (tool === 'text') {
      const b = box(240, 40, 60, 30, 'topleft');
      const text = {
        id: 'text_' + Date.now(), type: 'text', createdAt: nowIso, updatedAt: nowIso,
        x: b.x, y: b.y, width: b.w, height: b.h, text: '', fontSize: 22, color: '#1a1a1a', zIndex: this.getTopZIndex()
      };
      this.items.push(text);
      created = [text];
      editItem = text;
    } else if (tool === 'frame') {
      const b = box(400, 300, 80, 60);
      const frame = {
        id: 'frame_' + Date.now(), type: 'frame', createdAt: nowIso, updatedAt: nowIso,
        x: b.x, y: b.y, width: b.w, height: b.h, title: 'Marco 1', zIndex: this.getBottomZIndex()
      };
      this.items.unshift(frame); // Los marcos van al fondo
      this.freshFrameIds.add(frame.id);
      created = [frame];
    } else if (tool === 'template') {
      const templateType = this.selectedTemplateType || 'apuntes';
      const cx = rect ? rect.x + rect.w / 2 : point.x;
      const cy = rect ? rect.y + rect.h / 2 : point.y;
      const ids = this.insertTemplateAt(cx, cy, templateType, rect ? { w: rect.w, h: rect.h } : null);
      created = this.items.filter(it => ids.includes(it.id));
    }

    this.activeTool = 'select';
    this.selectedItemIds.clear();
    created.forEach(it => this.selectedItemIds.add(it.id));
    if (this.onToolReset) this.onToolReset();
    if (this.onSelectionChange) this.onSelectionChange(created.map(it => it.id));
    if (this.onBoardModified) this.onBoardModified();
    this.render();
    // Texto y nota: se abren para escribir directamente
    if (editItem && this.onItemCreatedForEditing) this.onItemCreatedForEditing(editItem);
  }

  // Lleva una plantilla ya creada (a su tamaño de siempre) al tamaño del recuadro. Los márgenes se quedan
  // como en la plantilla normal: el título conserva su separación del borde y su alto y solo se alarga;
  // el contenido de debajo se estira en el hueco que queda, con los mismos márgenes
  fitTemplateToSize(createdItems, templateType, centerX, centerY, size) {
    const frame = createdItems.find(it => it.type === 'frame');
    if (frame) {
      const W = Math.round(Math.max(size.w, 260));
      const H = Math.round(Math.max(size.h, 180));
      const fw = frame.width, fh = frame.height;
      const ox = frame.x, oy = frame.y;
      const nx = Math.round(centerX - W / 2), ny = Math.round(centerY - H / 2);
      const children = createdItems.filter(it => it !== frame);
      const isTitle = (it) => it.type === 'text' && (it.fitToFrameWidth || it.isIndexTitle || it.height <= 70) && it.y - oy < 100;
      const titles = children.filter(isTitle);
      const content = children.filter(it => !isTitle(it));

      titles.forEach(it => {
        const left = it.x - ox;
        const right = ox + fw - (it.x + it.width);
        it.x = nx + left;
        it.y = ny + (it.y - oy);
        it.width = Math.max(60, W - left - right);
      });

      if (content.length) {
        // Hueco del contenido en la plantilla original (márgenes simétricos a izquierda y derecha)
        const left = Math.min(...content.map(it => it.x - ox));
        const top = Math.min(...content.map(it => it.y - oy));
        const bottom = fh - Math.max(...content.map(it => it.y - oy + it.height));
        const srcW = Math.max(1, fw - 2 * left), srcH = Math.max(1, fh - top - bottom);
        const dstW = Math.max(40, W - 2 * left), dstH = Math.max(40, H - top - bottom);
        const sx = dstW / srcW, sy = dstH / srcH;
        content.forEach(it => {
          it.x = Math.round(nx + left + (it.x - ox - left) * sx);
          it.y = Math.round(ny + top + (it.y - oy - top) * sy);
          it.width = Math.round(it.width * sx);
          it.height = Math.round(it.height * sy);
        });
      }
      frame.x = nx; frame.y = ny; frame.width = W; frame.height = H;
      return;
    }
    // Sin marco (Título para índice, Texto desplegable): el ancho es el del recuadro
    createdItems.forEach(it => {
      const w = Math.round(Math.max(size.w, 160));
      it.x = Math.round(centerX - w / 2);
      it.width = w;
      if (it.type === 'spoiler') it.height = this.computeSpoilerHeight(it);
      if (it.type === 'text') it.height = Math.max(it.height, Math.round(Math.min(size.h, 200)));
      it.y = Math.round(centerY - it.height / 2);
    });
  }

  insertTemplateAt(targetCenterX, targetCenterY, templateType = 'apuntes', size = null) {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const currentMaxZ = this.items.reduce((max, it) => Math.max(max, typeof it.zIndex === 'number' ? it.zIndex : 10), 10);
    const createdItems = [];

    if (templateType === 'apuntes') {
      const frameW = 744;
      const frameH = 454;
      const frameX = Math.round(targetCenterX - frameW / 2);
      const frameY = Math.round(targetCenterY - frameH / 2);
      const frameId = 'frame_' + now + '_' + Math.random().toString(36).substr(2, 5);

      const frame = {
        id: frameId,
        type: 'frame',
        createdAt: nowIso,
        updatedAt: nowIso,
        x: frameX,
        y: frameY,
        width: frameW,
        height: frameH,
        title: 'Plantilla',
        zIndex: currentMaxZ + 1
      };

      const title = {
        id: 'text_' + now + '_' + Math.random().toString(36).substr(2, 5),
        type: 'text',
        createdAt: nowIso,
        updatedAt: nowIso,
        parentId: frameId,
        x: Math.round(frameX + 23),
        y: Math.round(frameY + 17),
        width: 694,
        height: 64,
        text: 'TITULO DEL APUNTE',
        fontSize: 48,
        color: '#eff3f7',
        textColor: '#eff3f7',
        fillColor: '#1a1a1a',
        isBold: true,
        isIndexTitle: true,
        fitToFrameWidth: true,
        zIndex: currentMaxZ + 2
      };

      const notes = {
        id: 'text_' + (now + 1) + '_' + Math.random().toString(36).substr(2, 5),
        type: 'text',
        createdAt: nowIso,
        updatedAt: nowIso,
        parentId: frameId,
        x: Math.round(frameX + 23),
        y: Math.round(frameY + 126),
        width: 365,
        height: 215,
        text: 'Texto de apuntes',
        fontSize: 24,
        color: this.isDarkMode ? '#eff3f7' : '#1a1a1a',
        textColor: this.isDarkMode ? '#eff3f7' : '#1a1a1a',
        isBold: false,
        zIndex: currentMaxZ + 3
      };

      createdItems.push(frame, title, notes);
    } else if (templateType === 'workflow') {
      // Ficha de un workflow (como las del tablero AI): título para índice que sigue al ancho del marco
      // y debajo la utilidad, los modelos y las claves para rellenar. Marco casi negro fijo (el que eligió el
      // usuario), así que la cabecera clara y el texto claro también van fijos: se ve igual en los dos temas
      const frameW = 1329;
      const frameH = 672;
      const frameX = Math.round(targetCenterX - frameW / 2);
      const frameY = Math.round(targetCenterY - frameH / 2);
      const frameId = 'frame_' + now + '_' + Math.random().toString(36).substr(2, 5);
      const bodyColor = '#eff3f7';
      createdItems.push({
        id: frameId,
        type: 'frame',
        createdAt: nowIso,
        updatedAt: nowIso,
        x: frameX,
        y: frameY,
        width: frameW,
        height: frameH,
        title: 'Workflow',
        fillColor: '#101114',
        fillColorFixed: true,
        zIndex: currentMaxZ + 1
      }, {
        id: 'text_' + now + '_' + Math.random().toString(36).substr(2, 5),
        type: 'text',
        createdAt: nowIso,
        updatedAt: nowIso,
        parentId: frameId,
        x: frameX + 23,
        y: frameY + 17,
        width: frameW - 50,
        height: 54,
        text: 'Workflow Name',
        fontSize: 38,
        color: '#0f172a',
        textColor: '#0f172a',
        textColorFixed: true,
        fillColor: '#eef2f5',
        fillColorFixed: true,
        isBold: true,
        isIndexTitle: true,
        fitToFrameWidth: true,
        zIndex: currentMaxZ + 2
      }, {
        id: 'text_' + (now + 1) + '_' + Math.random().toString(36).substr(2, 5),
        type: 'text',
        createdAt: nowIso,
        updatedAt: nowIso,
        parentId: frameId,
        x: frameX + 47,
        y: frameY + 97,
        width: 1014,
        height: 549,
        text: 'UTILIDAD\n\n\n\n\nMODELOS\nModelo: \nLora: \nText encoder: \nControlnet de cámara: \nControlnet de ViTPose: \nVAE: \nClip Vision: \n\nCLAVES',
        fontSize: 24,
        textAlign: 'left',
        color: bodyColor,
        textColor: bodyColor,
        isBold: false,
        zIndex: currentMaxZ + 3
      });
    } else if (templateType === 'recursos') {
      // Contenedor de recursos: título que sigue al ancho del marco y botón «Ordenar» (fecha o estrellas)
      const frameW = 1100;
      const frameH = 620;
      const frameX = Math.round(targetCenterX - frameW / 2);
      const frameY = Math.round(targetCenterY - frameH / 2);
      const frameId = 'frame_' + now + '_' + Math.random().toString(36).substr(2, 5);
      createdItems.push({
        id: frameId,
        type: 'frame',
        createdAt: nowIso,
        updatedAt: nowIso,
        x: frameX,
        y: frameY,
        width: frameW,
        height: frameH,
        title: 'Recursos',
        isResourceBoard: true,
        zIndex: currentMaxZ + 1
      }, {
        id: 'text_' + now + '_' + Math.random().toString(36).substr(2, 5),
        type: 'text',
        createdAt: nowIso,
        updatedAt: nowIso,
        parentId: frameId,
        x: frameX + 23,
        y: frameY + 17,
        width: frameW - 50,
        height: 64,
        text: 'RECURSOS',
        fontSize: 40,
        color: '#eff3f7',
        textColor: '#eff3f7',
        fillColor: '#1a1a1a',
        isBold: true,
        isIndexTitle: true,
        fitToFrameWidth: true,
        zIndex: currentMaxZ + 2
      });
    } else if (templateType === 'desplegable') {
      // Texto desplegable (spoiler): se crea abierto para escribir el texto; un clic en la cabecera lo cierra
      const w = 440;
      const spoiler = {
        id: 'spoiler_' + now + '_' + Math.random().toString(36).substr(2, 5),
        type: 'spoiler',
        createdAt: nowIso,
        updatedAt: nowIso,
        x: Math.round(targetCenterX - w / 2),
        y: 0,
        width: w,
        height: CanvasEngine.SPOILER_HEADER_H,
        title: 'Pulsa para ver el texto',
        text: '',
        expanded: true,
        zIndex: currentMaxZ + 1
      };
      spoiler.height = this.computeSpoilerHeight(spoiler);
      spoiler.y = Math.round(targetCenterY - spoiler.height / 2);
      createdItems.push(spoiler);
    } else if (templateType === 'titulo_indice') {
      // Título suelto que aparece en el índice de secciones
      const w = 640;
      const h = 64;
      createdItems.push({
        id: 'text_' + now + '_' + Math.random().toString(36).substr(2, 5),
        type: 'text',
        createdAt: nowIso,
        updatedAt: nowIso,
        x: Math.round(targetCenterX - w / 2),
        y: Math.round(targetCenterY - h / 2),
        width: w,
        height: h,
        text: 'TÍTULO DE SECCIÓN',
        fontSize: 40,
        color: '#eff3f7',
        textColor: '#eff3f7',
        fillColor: '#1a1a1a',
        isBold: true,
        isIndexTitle: true,
        zIndex: currentMaxZ + 1
      });
    } else {
      createdItems.push(...this.buildCuratedTemplate(templateType, targetCenterX, targetCenterY, now, currentMaxZ));
    }

    // Hecha con arrastre: al tamaño del recuadro
    if (size) this.fitTemplateToSize(createdItems, templateType, targetCenterX, targetCenterY, size);

    // El marco de la plantilla va al fondo y su primer arrastre solo lleva sus propias piezas
    const bottomZ = this.getBottomZIndex();
    createdItems.forEach(it => {
      if (it.type !== 'frame') return;
      it.zIndex = bottomZ;
      this.freshFrameIds.add(it.id);
    });

    // Insertar elementos creados en el motor
    this.items.push(...createdItems);
    this.selectedItemIds.clear();
    createdItems.forEach(it => this.selectedItemIds.add(it.id));
    return createdItems.map(it => it.id);
  }

  // Plantillas con el estilo curado de BoardInstructorAI.md (marco oscuro, cabecera y bloques de texto)
  buildCuratedTemplate(templateType, centerX, centerY, now, baseZ) {
    const nowIso = new Date(now).toISOString();
    const uid = (prefix, n) => `${prefix}_${now + n}_${Math.random().toString(36).substr(2, 5)}`;
    const items = [];
    let z = baseZ;

    // Solo queda Recurso + apunte (la Galería de referencias se quitó; sus huecos siguen funcionando en los tableros)
    const spec = { w: 820, h: 420, title: 'Recurso + apunte', header: 'NOMBRE DEL RECURSO' };
    const fx = Math.round(centerX - spec.w / 2);
    const fy = Math.round(centerY - spec.h / 2);
    const frameId = uid('frame', 0);

    items.push({
      id: frameId, type: 'frame', createdAt: nowIso, updatedAt: nowIso,
      x: fx, y: fy, width: spec.w, height: spec.h,
      title: spec.title, fillColor: '#0f141d', zIndex: ++z
    });
    items.push({
      id: uid('text', 1), type: 'text', parentId: frameId, createdAt: nowIso, updatedAt: nowIso,
      x: fx + 30, y: fy + 24, width: spec.w - 60, height: 54,
      text: spec.header, fontSize: 22, isBold: true,
      color: '#f1f5f9', textColor: '#f1f5f9', fillColor: '#161b26', zIndex: ++z
    });

    // Recurso + apunte: tarjeta de enlace a la izquierda y nota técnica a la derecha
    items.push({
      id: uid('embed', 2), type: 'embed', parentId: frameId, createdAt: nowIso, updatedAt: nowIso,
      x: fx + 30, y: fy + 104, width: 330, height: 260,
      url: '', domain: 'ENLACE', title: 'Pega aquí el enlace', src: '',
      description: 'Selecciona la tarjeta y pulsa el botón de enlace (🔗) de la barra para añadir la URL',
      zIndex: ++z
    });
    items.push({
      id: uid('text', 3), type: 'text', parentId: frameId, createdAt: nowIso, updatedAt: nowIso,
      x: fx + 390, y: fy + 104, width: 395, height: 260,
      text: '• Qué es:\n\n• Workflow:\n\n• Integración en el pipeline:',
      fontSize: 16, textAlign: 'left',
      color: '#e2e8f0', textColor: '#e2e8f0', fillColor: '#161b26', zIndex: ++z
    });
    return items;
  }

  onPointerMove(e) {
    // Botón del ratón soltado fuera de la ventana: el gesto que estaba en marcha se termina al volver
    // (si no, el lienzo o el elemento seguían pegados al ratón sin ningún botón pulsado)
    if (e.buttons === 0 && e.pointerType === 'mouse' && (this.isPanning || this.isDraggingItem || this.isResizing ||
      this.isSelectingMarquee || this.creationDrag || this.currentDrawing || (this.isConnectingFromPort && this.activeConnector))) {
      this.onPointerUp(e);
      return;
    }
    if (this.isPanning) {
      const dx = e.clientX - this.panStart.x;
      const dy = e.clientY - this.panStart.y;
      this.camera.x += dx / this.camera.zoom;
      this.camera.y += dy / this.camera.zoom;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.render();
      if (this.onCameraChange) this.onCameraChange();
      return;
    }

    const world = this.screenToWorld(e.clientX, e.clientY);
    this.lastPointerWorld = world;
    this.lastPointerScreen = { x: e.clientX, y: e.clientY };

    // Recuadro de creación de una herramienta (texto, nota, forma, marco, plantilla)
    if (this.creationDrag) {
      const d = this.creationDrag;
      d.x1 = world.x;
      d.y1 = world.y;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) >= 6) d.moved = true;
      this.render();
      return;
    }

    // 0. Arrastre de conector/flecha desde un puerto circular (Connector Drag)
    if (this.isConnectingFromPort && this.activeConnector) {
      this.canvas.style.cursor = 'crosshair';
      const snapTarget = this.findTargetSnapPort(world.x, world.y, this.connectorStartItem?.id);
      if (snapTarget) {
        this.activeConnector.end.x = snapTarget.port.x;
        this.activeConnector.end.y = snapTarget.port.y;
        this.hoveredSnapPort = snapTarget;
      } else {
        this.activeConnector.end.x = world.x;
        this.activeConnector.end.y = world.y;
        this.hoveredSnapPort = null;
      }
      this.render();
      return;
    }

    // 1. Redimensionamiento interactivo de elementos (esquinas o ejes)
    if (this.isResizing && this.resizeTargetItem) {
      const it = this.resizeTargetItem;
      const init = this.resizeInitialBounds;
      const dx = world.x - this.resizeStartWorld.x;
      const dy = world.y - this.resizeStartWorld.y;
      const handle = this.activeResizeHandle;
      const keepRatio = e.shiftKey || it.type === 'image';
      const minW = 24;
      const minH = 20;

      let newX = init.x;
      let newY = init.y;
      let newW = init.width;
      let newH = init.height;

      if (handle === 'se') {
        newW = Math.max(minW, init.width + dx);
        newH = keepRatio ? Math.max(minH, newW / init.aspectRatio) : Math.max(minH, init.height + dy);
      } else if (handle === 'sw') {
        newW = Math.max(minW, init.width - dx);
        newX = init.x + (init.width - newW);
        newH = keepRatio ? Math.max(minH, newW / init.aspectRatio) : Math.max(minH, init.height + dy);
      } else if (handle === 'ne') {
        newW = Math.max(minW, init.width + dx);
        newH = keepRatio ? Math.max(minH, newW / init.aspectRatio) : Math.max(minH, init.height - dy);
        newY = init.y + (init.height - newH);
      } else if (handle === 'nw') {
        newW = Math.max(minW, init.width - dx);
        newX = init.x + (init.width - newW);
        newH = keepRatio ? Math.max(minH, newW / init.aspectRatio) : Math.max(minH, init.height - dy);
        newY = init.y + (init.height - newH);
      } else if (handle === 'e') {
        newW = Math.max(minW, init.width + dx);
      } else if (handle === 'w') {
        newW = Math.max(minW, init.width - dx);
        newX = init.x + (init.width - newW);
      } else if (handle === 's') {
        newH = Math.max(minH, init.height + dy);
      } else if (handle === 'n') {
        newH = Math.max(minH, init.height - dy);
        newY = init.y + (init.height - newH);
      }

      it.x = newX;
      it.y = newY;
      it.width = Math.round(newW);
      it.height = Math.round(newH);

      // La cabecera de la plantilla Apuntes sigue al marco: mismo margen a cada lado y pegada arriba
      (this.resizeFitChildren || []).forEach(fit => {
        fit.item.x = it.x + fit.left;
        fit.item.y = it.y + fit.top;
        fit.item.width = Math.max(40, it.width - fit.left - fit.right);
        this.updateConnectedLinesForItem(fit.item);
      });

      // Actualizar extremos de flechas vinculadas al elemento redimensionado
      this.updateConnectedLinesForItem(it);

      this.render();
      if (this.onCameraChange) this.onCameraChange();
      return;
    }

    // 2. Arrastre de elementos (con soporte de arrastrar marcos y sus hijos)
    if (this.isDraggingItem) {
      if (!this.hasMovedItem) {
        const screenDist = Math.hypot(e.clientX - (this.dragStartScreen?.x ?? e.clientX), e.clientY - (this.dragStartScreen?.y ?? e.clientY));
        if (screenDist < 4) {
          return;
        }
        if (!this.isMiddleDragDuplicate && !this.isAltDragDuplicate) {
          this.saveSnapshot();
        }
        this.hasMovedItem = true;
      }
      const dx = world.x - this.dragStart.x;
      const dy = world.y - this.dragStart.y;

      let moveDx = dx;
      let moveDy = dy;

      // Smart Guides magnéticas si se arrastra un único elemento (desactivadas si se pulsa Ctrl)
      if (this.selectedItemIds.size === 1 && !e.ctrlKey) {
        const singleId = Array.from(this.selectedItemIds)[0];
        const singleItem = this.items.find(i => i.id === singleId);
        if (singleItem && singleItem.type !== 'pen' && singleItem.type !== 'connector') {
          const snap = this.calculateSmartGuides(singleItem, dx, dy);
          moveDx = snap.dx;
          moveDy = snap.dy;
          this.activeGuides = snap.guides;
        } else {
          this.activeGuides = [];
        }
      } else {
        this.activeGuides = [];
      }

      if (!this.dragMoveItemIds) this.dragMoveItemIds = this.collectDragMoveItemIds();
      const moveItemIds = this.dragMoveItemIds;

      this.items.forEach(it => {
        if (moveItemIds.has(it.id)) {
          if (it.type === 'pen') {
            it.points.forEach(p => { p.x += moveDx; p.y += moveDy; });
          } else if (it.type === 'connector') {
            it.start.x += moveDx; it.start.y += moveDy;
            it.end.x += moveDx; it.end.y += moveDy;
          } else {
            it.x += moveDx;
            it.y += moveDy;
            // Actualizar flechas conectadas
            this.updateConnectedLinesForItem(it);
          }
        }
      });
      this.dragStart = { x: this.dragStart.x + moveDx, y: this.dragStart.y + moveDy };
      this.render();
      if (this.onCameraChange) this.onCameraChange();
      return;
    }

    // 3. Hover sobre puertos de conexión y handles de redimensionamiento cuando se usa la herramienta select
    if (!this.isDraggingItem && !this.isPanning && !this.isSelectingMarquee && !this.isConnectingFromPort && this.activeTool === 'select') {
      const isCtrl = (e.ctrlKey || e.metaKey) && !e.shiftKey;
      if (isCtrl) {
        if (this.hoveredConnectorPort) {
          this.hoveredConnectorPort = null;
          this.render();
        }
        const itemUnder = this.getItemAt(world.x, world.y, true) || this.getItemAt(world.x, world.y, false);
        if (itemUnder && this.selectedItemIds.has(itemUnder.id)) {
          this.canvas.style.cursor = 'pointer';
        } else {
          this.canvas.style.cursor = 'crosshair';
        }
        return;
      }

      const portHit = this.getConnectorPortAt(world.x, world.y);
      if (portHit) {
        this.canvas.style.cursor = 'crosshair';
        this.hoveredConnectorPort = portHit;
        this.render();
        return;
      }
      if (this.hoveredConnectorPort) {
        this.hoveredConnectorPort = null;
        this.render();
      }

      const sharedBadgeFrame = this.getSharedBadgeAt(world.x, world.y);
      if ((sharedBadgeFrame?.id || null) !== (this.hoveredSharedBadgeId || null)) {
        this.hoveredSharedBadgeId = sharedBadgeFrame?.id || null;
        this.canvas.title = sharedBadgeFrame ? (this.getSharedInfo(sharedBadgeFrame)?.tooltip || '') : '';
        this.render();
      }
      const sortPillFrame = sharedBadgeFrame || this.getResourceSortPillAt(world.x, world.y);
      if (!sharedBadgeFrame && (sortPillFrame?.id || null) !== (this.hoveredSortPillId || null)) {
        this.hoveredSortPillId = sortPillFrame?.id || null;
        this.render();
      }
      const handleHit = sortPillFrame ? null : this.getResizeHandleAt(world.x, world.y);
      if (sortPillFrame) {
        this.canvas.style.cursor = 'pointer';
        this.clearHoverDateTooltip();
      } else if (handleHit) {
        this.canvas.style.cursor = handleHit.cursor;
        this.clearHoverDateTooltip();
        this.setRatingHover(null, 0);
        this.setHoveredGroup(null);
      } else {
        const itemUnder = this.getItemAt(world.x, world.y, true);
        const isLinkCard = itemUnder && (itemUnder.type === 'embed' || itemUnder.type === 'preview');
        const ratingStar = isLinkCard ? this.getEmbedRatingStarAt(itemUnder, world.x, world.y) : 0;
        this.setRatingHover(isLinkCard ? itemUnder.id : null, ratingStar);
        const onSpoilerCopy = this.isPointOnSpoilerCopy(itemUnder, world.x, world.y);
        const spoilerCopyId = onSpoilerCopy ? itemUnder.id : null;
        if (spoilerCopyId !== (this.hoveredSpoilerCopyId || null)) {
          this.hoveredSpoilerCopyId = spoilerCopyId;
          this.render();
        }
        // Grupo bajo el ratón: solo entonces se ven sus cadenitas
        const groupUnder = [itemUnder, itemUnder ? null : this.getFrameAt(world.x, world.y)].find(it => it && this.isInGroup(it));
        this.setHoveredGroup(groupUnder ? groupUnder.linkGroup : null);
        if (itemUnder) {
          this.canvas.style.cursor = (ratingStar || onSpoilerCopy) ? 'pointer' : 'move';
          this.scheduleHoverDateTooltip(itemUnder, e.clientX, e.clientY);
        } else {
          const frameUnder = this.getFrameAt(world.x, world.y);
          if (frameUnder && frameUnder.type === 'frame' && (this.selectedItemIds.has(frameUnder.id) || this.isPointOnFrameHeaderOrBorder(frameUnder, world.x, world.y))) {
            this.canvas.style.cursor = 'move';
            this.scheduleHoverDateTooltip(frameUnder, e.clientX, e.clientY);
          } else {
            this.canvas.style.cursor = 'default';
            this.clearHoverDateTooltip();
          }
        }
      }
    } else {
      this.clearHoverDateTooltip();
    }

    if (this.activeTool === 'dev_coords') {
      this.canvas.style.cursor = 'crosshair';
    }

    if (this.isSelectingDevCoords && this.devCoordsBox) {
      this.devCoordsBox.currentX = world.x;
      this.devCoordsBox.currentY = world.y;
      this.render();
      return;
    }

    if (this.isSelectingMarquee && this.marqueeBox) {
      this.marqueeBox.currentX = world.x;
      this.marqueeBox.currentY = world.y;

      const dist = Math.hypot(world.x - this.marqueeBox.startX, world.y - this.marqueeBox.startY);
      if (dist > 4) {
        this.potentialFrameClick = null;
      }

      const minX = Math.min(this.marqueeBox.startX, this.marqueeBox.currentX);
      const maxX = Math.max(this.marqueeBox.startX, this.marqueeBox.currentX);
      const minY = Math.min(this.marqueeBox.startY, this.marqueeBox.currentY);
      const maxY = Math.max(this.marqueeBox.startY, this.marqueeBox.currentY);

      const newSelection = new Set(this.marqueeInitialSelection || []);
      this.items.forEach(it => {
        if (this.itemIntersectsBox(it, minX, minY, maxX, maxY)) {
          if (this.isMarqueeDeselect) {
            newSelection.delete(it.id);
          } else {
            newSelection.add(it.id);
          }
        }
      });
      this.selectedItemIds = newSelection;
      if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
      this.render();
      return;
    }

    if (this.currentDrawing) {
      this.currentDrawing.points.push({ x: world.x, y: world.y });
      this.render();
      return;
    }

    if (this.activeConnector) {
      this.activeConnector.end = { x: world.x, y: world.y };
      this.render();
      return;
    }
  }

  // =========================================================
  // GRUPOS (it.linkGroup): se puede unir cualquier cosa con cualquier cosa. Lo unido se mueve, se copia,
  // se duplica y se ordena junto. La unión de la v1.0.7 (image.attachedTo = id de la tarjeta) se convierte sola.
  // =========================================================
  isLinkCard(it) {
    return Boolean(it) && (it.type === 'embed' || it.type === 'preview');
  }

  canJoinGroup(it) {
    return Boolean(it) && it.type !== 'connector' && it.type !== 'comment';
  }

  newGroupId() {
    return 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  // Imagen unida a una tarjeta con la v1.0.7 → grupo
  migrateLegacyAttachments() {
    this.items.forEach(it => {
      if (!it.attachedTo) return;
      const card = this.items.find(c => c.id === it.attachedTo);
      if (card) {
        const group = card.linkGroup || it.linkGroup || this.newGroupId();
        card.linkGroup = group;
        it.linkGroup = group;
      }
      delete it.attachedTo;
    });
    this.groupCountCache = null;
  }

  // Cuántos elementos hay en cada grupo (se recalcula en cada dibujado)
  getGroupCounts() {
    if (!this.groupCountCache || this.groupCountCache.count !== this.items.length) {
      const counts = new Map();
      this.items.forEach(it => { if (it.linkGroup) counts.set(it.linkGroup, (counts.get(it.linkGroup) || 0) + 1); });
      this.groupCountCache = { count: this.items.length, counts };
    }
    return this.groupCountCache.counts;
  }

  isInGroup(it) {
    return Boolean(it?.linkGroup) && (this.getGroupCounts().get(it.linkGroup) || 0) >= 2;
  }

  // Todo lo que está unido a un elemento (él incluido)
  getGroupMembers(it) {
    if (!it || !it.linkGroup) return it ? [it] : [];
    const members = this.items.filter(m => m.linkGroup === it.linkGroup);
    return members.length >= 2 ? members : [it];
  }

  // Imágenes del grupo de una tarjeta (para colocar a continuación la siguiente que se pegue)
  getAttachedImages(card) {
    return this.getGroupMembers(card).filter(m => m.id !== card?.id && m.type === 'image');
  }

  // Une los elementos; si alguno ya estaba en un grupo, los grupos se juntan en uno
  joinItems(items) {
    const list = items.filter(it => this.canJoinGroup(it));
    if (list.length < 2) return false;
    const groups = new Set(list.map(it => it.linkGroup).filter(Boolean));
    const target = list.find(it => it.linkGroup)?.linkGroup || this.newGroupId();
    this.items.forEach(it => { if (it.linkGroup && groups.has(it.linkGroup)) it.linkGroup = target; });
    const nowIso = new Date().toISOString();
    list.forEach(it => { it.linkGroup = target; it.updatedAt = nowIso; });
    this.groupCountCache = null;
    return true;
  }

  // Saca los elementos de su grupo; un grupo que se queda con uno solo desaparece
  leaveGroup(items) {
    const touched = new Set();
    items.forEach(it => {
      if (!it.linkGroup) return;
      touched.add(it.linkGroup);
      delete it.linkGroup;
    });
    touched.forEach(g => {
      const rest = this.items.filter(it => it.linkGroup === g);
      if (rest.length === 1) delete rest[0].linkGroup;
    });
    this.groupCountCache = null;
  }

  // Une una imagen recién pegada (aún fuera del tablero) a una tarjeta
  attachImageToCard(image, card) {
    if (!image || !card) return false;
    if (card.parentId) image.parentId = card.parentId;
    const group = card.linkGroup || this.newGroupId();
    card.linkGroup = group;
    image.linkGroup = group;
    image.updatedAt = new Date().toISOString();
    this.groupCountCache = null;
    return true;
  }

  // Marca de unión: una anilla de cadena justo fuera de la esquina superior izquierda (no tapa el texto)
  drawGroupBadge(it) {
    const r = 10;
    const rect = this.getItemRect(it);
    const cx = rect.x - 8;
    const cy = rect.y - 8;
    const dark = this.isDarkMode;
    this.ctx.save();
    this.ctx.fillStyle = dark ? 'rgba(30, 34, 43, 0.95)' : 'rgba(255, 255, 255, 0.97)';
    this.ctx.strokeStyle = dark ? '#3a404c' : '#cbd5e1';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.stroke();
    this.ctx.strokeStyle = dark ? '#93c5fd' : '#2563eb';
    this.ctx.lineWidth = 1.5;
    this.ctx.lineCap = 'round';
    this.ctx.translate(cx, cy);
    this.ctx.rotate(-Math.PI / 4);
    this.ctx.beginPath();
    this.roundRect(this.ctx, -6, -2.4, 6.5, 4.8, 2.4);
    this.ctx.stroke();
    this.ctx.beginPath();
    this.roundRect(this.ctx, -0.5, -2.4, 6.5, 4.8, 2.4);
    this.ctx.stroke();
    this.ctx.restore();
  }

  // Contorno discontinuo alrededor de todo el grupo cuando hay algo suyo seleccionado
  drawGroupOutline(members) {
    const rects = members.map(m => this.getItemRect(m));
    const pad = 10;
    const x = Math.min(...rects.map(r => r.x)) - pad;
    const y = Math.min(...rects.map(r => r.y)) - pad;
    const w = Math.max(...rects.map(r => r.x + r.w)) + pad - x;
    const h = Math.max(...rects.map(r => r.y + r.h)) + pad - y;
    this.ctx.save();
    this.ctx.strokeStyle = this.isDarkMode ? 'rgba(147, 197, 253, 0.75)' : 'rgba(37, 99, 235, 0.65)';
    this.ctx.lineWidth = 1.5 / this.camera.zoom;
    this.ctx.setLineDash([6 / this.camera.zoom, 5 / this.camera.zoom]);
    this.ctx.beginPath();
    this.roundRect(this.ctx, x, y, w, h, 12);
    this.ctx.stroke();
    this.ctx.restore();
  }

  // Elementos que mueve un arrastre: lo seleccionado y lo que hay dentro de cada marco seleccionado al empezar.
  // Un marco recién creado solo lleva sus propias piezas (las de su plantilla), no lo que tenga encima.
  // Al duplicar con Alt ya van seleccionadas las copias del contenido, y los originales quedan debajo.
  collectDragMoveItemIds() {
    const moveItemIds = new Set(this.selectedItemIds);
    if (this.isAltDragDuplicate || this.isMiddleDragDuplicate) return moveItemIds;
    // Lo unido va junto, se arrastre lo que se arrastre (y un marco unido se lleva su contenido)
    this.items.forEach(it => {
      if (moveItemIds.has(it.id)) this.getGroupMembers(it).forEach(g => moveItemIds.add(g.id));
    });
    this.items.forEach(frame => {
      if (!moveItemIds.has(frame.id) || frame.type !== 'frame') return;
      const isFresh = this.freshFrameIds.has(frame.id);
      this.items.forEach(child => {
        if (child.id === frame.id) return;
        if (child.parentId === frame.id || (!isFresh && this.isItemInsideFrame(child, frame))) {
          moveItemIds.add(child.id);
        }
      });
    });
    return moveItemIds;
  }

  onPointerUp(e) {
    if (this.creationDrag) {
      this.finishCreationDrag();
      return;
    }
    if (this.isConnectingFromPort && this.activeConnector) {
      if (this.hoveredSnapPort) {
        this.activeConnector.end = {
          x: this.hoveredSnapPort.port.x,
          y: this.hoveredSnapPort.port.y,
          item: this.hoveredSnapPort.item.id,
          snapTo: this.hoveredSnapPort.port.name,
          position: this.hoveredSnapPort.port.position
        };
      }
      this.isConnectingFromPort = false;
      this.activeConnector = null;
      this.hoveredSnapPort = null;
      this.connectorStartItem = null;
      this.connectorStartPort = null;
      if (this.onBoardModified) this.onBoardModified();
      this.render();
      return;
    }

    if (this.isMiddleDragDuplicate || this.isAltDragDuplicate) {
      if (!this.hasMovedItem) {
        // Clic rápido sin arrastrar: desplazar +25, +25 para que no quede solapado exactamente encima
        this.items.forEach(it => {
          if (this.selectedItemIds.has(it.id)) {
            if (it.type === 'connector') {
              it.start.x += 25; it.start.y += 25;
              it.end.x += 25; it.end.y += 25;
            } else if (it.type === 'pen') {
              it.points.forEach(p => { p.x += 25; p.y += 25; });
            } else {
              it.x += 25;
              it.y += 25;
            }
          }
        });
      }
      this.isMiddleDragDuplicate = false;
      this.isAltDragDuplicate = false;
      this.isDraggingItem = false;
      this.dragMoveItemIds = null;
      this.hasMovedItem = false;
      this.dragStartScreen = null;
      this.activeGuides = [];
      this.canvas.style.cursor = this.activeTool === 'hand' ? 'grab' : 'default';
      if (this.onBoardModified) this.onBoardModified();
      this.render();
      return;
    }

    if (this.isPanning) {
      this.isPanning = false;
      this.canvas.style.cursor = this.activeTool === 'hand' ? 'grab' : 'default';
    }
    if (this.isResizing) {
      this.isResizing = false;
      this.activeResizeHandle = null;
      this.resizeTargetItem = null;
      this.resizeFitChildren = null;
      if (this.onBoardModified) this.onBoardModified();
    }
    const wasMoved = this.hasMovedItem;
    if (this.hasMovedItem) {
      this.hasMovedItem = false;
      // Marcos soltados: un marco nuevo ya está colocado (desde ahora arrastra lo que tenga encima) y uno que cae
      // dentro de otro marco se pone delante de ese contenedor
      const movedIds = new Set(this.dragMoveItemIds || []);
      movedIds.forEach(id => {
        const frame = this.items.find(it => it.id === id);
        if (!frame) { this.freshFrameIds.delete(id); return; }
        if (frame.type === 'frame') this.placeFrameInContainer(frame, movedIds);
      });
      // Lo que se ha sacado de su marco deja de ser hijo suyo (si no, al mover luego el marco se lo llevaba
      // aunque estuviera fuera); si se ha soltado dentro de otro marco, pasa a ser de ese
      const byId = new Map(this.items.map(it => [it.id, it]));
      (this.dragMoveItemIds || []).forEach(id => {
        const it = byId.get(id);
        if (!it || it.type === 'connector' || it.type === 'pen') return;
        if (!it.parentId && it.type === 'frame') return; // los marcos dentro de marcos van por posición
        const parent = it.parentId ? byId.get(it.parentId) : null;
        if (parent && parent.type === 'frame' && this.isItemInsideFrame(it, parent)) return;
        const newParent = this.getContainingFrame(it);
        if (newParent) it.parentId = newParent.id;
        else delete it.parentId;
      });
      if (this.onBoardModified) this.onBoardModified();
    }
    this.isDraggingItem = false;
    this.dragMoveItemIds = null;
    this.dragStartScreen = null;
    this.activeGuides = [];

    if (this.potentialSpoilerToggle) {
      const spoiler = this.potentialSpoilerToggle;
      this.potentialSpoilerToggle = null;
      if (!wasMoved && this.items.includes(spoiler)) this.toggleSpoilerExpanded(spoiler);
    }

    this.potentialFrameHeaderClick = null;

    if (this.isSelectingDevCoords && this.devCoordsBox) {
      const minX = Math.round(Math.min(this.devCoordsBox.startX, this.devCoordsBox.currentX));
      const maxX = Math.round(Math.max(this.devCoordsBox.startX, this.devCoordsBox.currentX));
      const minY = Math.round(Math.min(this.devCoordsBox.startY, this.devCoordsBox.currentY));
      const maxY = Math.round(Math.max(this.devCoordsBox.startY, this.devCoordsBox.currentY));
      let width = maxX - minX;
      let height = maxY - minY;

      // Si fue solo un clic sin arrastrar, asignar tamaño por defecto 400x300 centrado en el clic
      if (width < 6 && height < 6) {
        width = 400;
        height = 300;
      }

      const coordsResult = {
        x: width === 400 && maxX - minX < 6 ? Math.round(minX - width / 2) : minX,
        y: height === 300 && maxY - minY < 6 ? Math.round(minY - height / 2) : minY,
        width,
        height
      };

      this.isSelectingDevCoords = false;
      this.devCoordsBox = null;
      this.activeTool = 'select';
      this.canvas.style.cursor = 'default';

      if (typeof this.onDevCoordsSelected === 'function') {
        this.onDevCoordsSelected(coordsResult);
      }
      this.render();
      return;
    }

    if (this.isSelectingMarquee) {
      if (this.potentialFrameClick) {
        // Clic simple en el interior de un frame sin arrastrar (< 4px de movimiento)
        if (!e.shiftKey) {
          this.selectedItemIds.clear();
          this.selectedItemIds.add(this.potentialFrameClick.id);
        } else if (e.ctrlKey || e.metaKey) {
          this.selectedItemIds.add(this.potentialFrameClick.id);
        } else {
          if (this.selectedItemIds.has(this.potentialFrameClick.id)) {
            this.selectedItemIds.delete(this.potentialFrameClick.id);
          } else {
            this.selectedItemIds.add(this.potentialFrameClick.id);
          }
        }
        this.potentialFrameClick = null;
      }
      this.isSelectingMarquee = false;
      this.isMarqueeDeselect = false;
      this.marqueeBox = null;
      if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
    }

    if (this.currentDrawing) {
      this.currentDrawing = null;
      if (this.onBoardModified) this.onBoardModified();
    }
    if (this.activeConnector) {
      this.activeConnector = null;
      this.activeTool = 'select';
      if (this.onBoardModified) this.onBoardModified();
    }
    this.render();
  }

  // Renderizado del lienzo
  // Pide un redibujado: se agrupan todas las peticiones de un mismo fotograma en uno solo (el ratón manda
  // eventos a 125-1000 Hz y la pantalla pinta a 60-144 Hz). Las cachés se invalidan al momento, como antes.
  render() {
    this.frameTitleCache = null;
    this.itemIdIndex = null;
    this.groupCountCache = null;
    if (this.renderQueued) return;
    this.renderQueued = true;
    this.renderRafId = requestAnimationFrame(() => {
      this.renderQueued = false;
      this.renderNow();
    });
  }

  // Dibuja ya, sin esperar al fotograma (para capturas y exportaciones)
  renderNow() {
    if (this.renderQueued) {
      cancelAnimationFrame(this.renderRafId);
      this.renderQueued = false;
    }
    const dpr = window.devicePixelRatio || 1;
    this.frameTitleCache = null;
    this.itemIdIndex = null;
    this.groupCountCache = null;
    if (this.items.some(it => it.attachedTo)) this.migrateLegacyAttachments();
    // 1. Limpieza absoluta a nivel de pixel fisico (elimina cualquier rastro o estela)
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Fondo solido limpio del lienzo
    this.ctx.fillStyle = this.isDarkMode ? '#0f1316' : '#f8f9fa';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 2. Escala de resolucion de pantalla (HiDPI)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 3. Cuadricula infinita
    this.drawDotGrid();

    // 4. Transformacion de camara protegida
    this.ctx.save();
    try {
      this.ctx.translate(this.width / 2, this.height / 2);
      this.ctx.scale(this.camera.zoom, this.camera.zoom);
      this.ctx.translate(this.camera.x, this.camera.y);

      // Culling / optimizacion visual: no procesar elementos muy lejos de la pantalla
      const vpMinX = -this.width / 2 / this.camera.zoom - this.camera.x - 300;
      const vpMaxX = this.width / 2 / this.camera.zoom - this.camera.x + 300;
      const vpMinY = -this.height / 2 / this.camera.zoom - this.camera.y - 300;
      const vpMaxY = this.height / 2 / this.camera.zoom - this.camera.y + 300;

      const isVisible = (it) => {
        if (it.type === 'connector') return true;
        // Los trazos de pluma no tienen x/y: su posición son sus puntos
        if (it.type === 'pen') {
          const r = this.getItemRect(it);
          return (r.x + r.w >= vpMinX && r.x <= vpMaxX && r.y + r.h >= vpMinY && r.y <= vpMaxY);
        }
        const ix = it.x || 0;
        const iy = it.y || 0;
        const iw = it.width || 100;
        const ih = it.height || 100;
        return (ix + iw >= vpMinX && ix <= vpMaxX && iy + ih >= vpMinY && iy <= vpMaxY);
      };

      // Renderizado dinámico respetando la jerarquía de capas (zIndex)
      const sortedItems = this.getSortedItemsForRender(false);
      const ratingVisibleIds = this.getRatingFilterVisibleIds();
      sortedItems.forEach(it => {
        if (!isVisible(it)) return;
        const matchesFilter = this.matchesFreshnessFilter(it);
        this.ctx.save();
        if (this.freshnessMapMode && !matchesFilter) {
          this.ctx.globalAlpha = 0.16;
        }
        if (ratingVisibleIds && !ratingVisibleIds.has(it.id)) {
          this.ctx.globalAlpha *= 0.14;
        }
        try {
          switch (it.type) {
            case 'frame': this.drawFrame(it); break;
            case 'connector': this.drawConnector(it); break;
            case 'shape': this.drawShape(it); break;
            case 'code': this.drawCodeBlock(it); break;
            case 'embed':
            case 'preview': this.drawEmbed(it); break;
            case 'image': this.drawImage(it); break;
            case 'sticky_note': this.drawStickyNote(it); break;
            case 'text': this.drawText(it); break;
            case 'pen': this.drawPen(it); break;
            case 'comment': this.drawComment(it); break;
            case 'folder': this.drawFolder(it); break;
            case 'spoiler': this.drawSpoiler(it); break;
          }
          if (this.freshnessMapMode && matchesFilter && it.type !== 'connector' && it.type !== 'pen') {
            this.drawFreshnessOverlay(it);
          }
        } catch (e) {
          console.error('Error al dibujar elemento:', it.id, e);
        } finally {
          this.ctx.restore();
        }
      });

      // Botón «Ordenar» de los contenedores de recursos, por encima de su título
      sortedItems.forEach(it => {
        if (it.type !== 'frame' || !it.isResourceBoard || !isVisible(it)) return;
        try { this.drawResourceSortPill(it); } catch (e) { console.error(e); }
      });

      // Grupos: contorno del que tiene algo seleccionado y marca de cadena en cada elemento unido
      const outlinedGroups = new Set();
      this.items.forEach(it => {
        if (!this.selectedItemIds.has(it.id) || !this.isInGroup(it) || outlinedGroups.has(it.linkGroup)) return;
        outlinedGroups.add(it.linkGroup);
        try { this.drawGroupOutline(this.getGroupMembers(it)); } catch (e) { console.error(e); }
      });
      // Recuadro de creación mientras se arrastra con una herramienta
      const creationRect = this.getCreationRect();
      if (creationRect) {
        this.ctx.save();
        this.ctx.strokeStyle = this.isDarkMode ? '#93c5fd' : '#2563eb';
        this.ctx.fillStyle = this.isDarkMode ? 'rgba(147, 197, 253, 0.08)' : 'rgba(37, 99, 235, 0.06)';
        this.ctx.lineWidth = 1.5 / this.camera.zoom;
        this.ctx.setLineDash([6 / this.camera.zoom, 4 / this.camera.zoom]);
        this.ctx.fillRect(creationRect.x, creationRect.y, creationRect.w, creationRect.h);
        this.ctx.strokeRect(creationRect.x, creationRect.y, creationRect.w, creationRect.h);
        this.ctx.restore();
      }

      // Las cadenitas solo se ven con el ratón encima de algo del grupo (si no, cargan mucho la vista)
      if (this.hoveredGroupId) {
        sortedItems.forEach(it => {
          if (it.linkGroup !== this.hoveredGroupId || !isVisible(it) || !this.isInGroup(it)) return;
          try { this.drawGroupBadge(it); } catch (e) { console.error(e); }
        });
      }

      // 8. Smart Guides magnéticas
      this.drawSmartGuides();

      // 9. Seleccion y recuadro marquee
      this.drawSelectionOutline();
      this.drawMarquee();
      this.drawDevCoordsMarquee();
    } finally {
      this.ctx.restore();
    }
  }

  drawDotGrid() {
    const zoom = this.camera.zoom;
    if (!zoom || isNaN(zoom) || zoom <= 0) return;

    // Cuadrícula infinita adaptativa multinivel (estilo Miro):
    // Mantiene la cuadrícula de puntos visible de forma nítida y elegante a cualquier escala,
    // garantizando que tanto de cerca como alejado (vista general) se vea siempre con el espaciado cómodo base.
    const p = Math.floor(-Math.log2(zoom));
    const worldMajor = 32 * Math.pow(2, p + 1);
    const screenMajor = worldMajor * zoom; // Rango acotado: [32px, 64px]
    const screenMinor = screenMajor / 2;   // Rango acotado: [16px, 32px]

    // Transición suave (fade) de puntos secundarios para evitar saltos bruscos durante el zoom
    const minorAlpha = Math.max(0, Math.min(1, (screenMinor - 18) / 10));

    const originX = this.width / 2 + this.camera.x * zoom;
    const originY = this.height / 2 + this.camera.y * zoom;

    // Colores fieles según tema (claro / oscuro)
    const baseRgb = this.isDarkMode ? [35, 40, 50] : [208, 208, 214]; // #232832 / #d0d0d6
    const majorColor = `rgb(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]})`;
    const dotRadius = 1.35; // Radio nítido y consistente en píxeles de pantalla

    let offsetMajorX = originX % screenMajor;
    if (offsetMajorX < 0) offsetMajorX += screenMajor;
    let offsetMajorY = originY % screenMajor;
    if (offsetMajorY < 0) offsetMajorY += screenMajor;

    let offsetMinorX = originX % screenMinor;
    if (offsetMinorX < 0) offsetMinorX += screenMinor;
    let offsetMinorY = originY % screenMinor;
    if (offsetMinorY < 0) offsetMinorY += screenMinor;

    if (minorAlpha < 0.05) {
      // Zoom alejado en este tramo: dibujamos la cuadrícula principal
      this.ctx.fillStyle = majorColor;
      this.ctx.beginPath();
      for (let x = offsetMajorX; x < this.width; x += screenMajor) {
        for (let y = offsetMajorY; y < this.height; y += screenMajor) {
          this.ctx.moveTo(x + dotRadius, y);
          this.ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        }
      }
      this.ctx.fill();
    } else if (minorAlpha >= 0.95) {
      // Tramo donde todos los puntos menores están al 100%
      this.ctx.fillStyle = majorColor;
      this.ctx.beginPath();
      for (let x = offsetMinorX; x < this.width; x += screenMinor) {
        for (let y = offsetMinorY; y < this.height; y += screenMinor) {
          this.ctx.moveTo(x + dotRadius, y);
          this.ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        }
      }
      this.ctx.fill();
    } else {
      // Transición progresiva: puntos mayores al 100% y puntos menores con opacidad proporcional
      const majorColPhase = Math.abs(offsetMajorX - offsetMinorX) < 0.01 ? 0 : 1;
      const majorRowPhase = Math.abs(offsetMajorY - offsetMinorY) < 0.01 ? 0 : 1;

      const pathMajor = new Path2D();
      const pathMinor = new Path2D();

      for (let x = offsetMinorX, col = 0; x < this.width; x += screenMinor, col++) {
        const isMajorCol = (col % 2 === majorColPhase);
        for (let y = offsetMinorY, row = 0; y < this.height; y += screenMinor, row++) {
          const isMajorRow = (row % 2 === majorRowPhase);
          const targetPath = (isMajorCol && isMajorRow) ? pathMajor : pathMinor;
          targetPath.moveTo(x + dotRadius, y);
          targetPath.arc(x, y, dotRadius, 0, Math.PI * 2);
        }
      }

      this.ctx.fillStyle = majorColor;
      this.ctx.fill(pathMajor);

      this.ctx.fillStyle = `rgba(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]}, ${minorAlpha.toFixed(3)})`;
      this.ctx.fill(pathMinor);
    }
  }

  extractUrlFromItem(it) {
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

  // Sombra suave a escala del zoom. El desenfoque del canvas no sigue al zoom (antes 8 / zoom: al alejarse
  // se hacía enorme y era lo más caro de dibujar); alejado del todo no se nota y se omite.
  setSoftShadow(color, blur, offsetY) {
    const z = this.camera.zoom;
    if (z < 0.3) {
      this.ctx.shadowColor = 'transparent';
      this.ctx.shadowBlur = 0;
      return;
    }
    const s = Math.min(1, z);
    this.ctx.shadowColor = color;
    this.ctx.shadowBlur = blur * s;
    this.ctx.shadowOffsetY = offsetY * s;
  }

  drawStickyNote(it) {
    const isSelected = this.selectedItemIds.has(it.id);
    this.ctx.save();

    // Sombra suave
    this.setSoftShadow('rgba(0, 0, 0, 0.1)', isSelected ? 12 : 6, isSelected ? 6 : 3);
    this.ctx.shadowOffsetX = 0;

    // Cuerpo de la nota
    this.ctx.fillStyle = it.color || '#fff9b0';
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, 6);
    this.ctx.fill();

    this.ctx.shadowColor = 'transparent';

    // Doblez de esquina inferior derecha
    const fold = 16;
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
    this.ctx.beginPath();
    this.ctx.moveTo(it.x + it.width - fold, it.y + it.height);
    this.ctx.lineTo(it.x + it.width, it.y + it.height - fold);
    this.ctx.lineTo(it.x + it.width - fold, it.y + it.height - fold);
    this.ctx.closePath();
    this.ctx.fill();

    // Texto
    if (it.text && this.editingItemId !== it.id) {
      const fontSize = it.fontSize || 15;
      const fontFamily = it.fontFamily || 'OpenSans, -apple-system, sans-serif';
      const isBold = it.isBold ? '700 ' : '400 ';
      this.ctx.fillStyle = this.getDisplayTextColor(it);
      const align = it.textAlign || 'center';
      this.ctx.textAlign = align;
      this.ctx.textBaseline = 'middle';
      const padX = 14;
      let textX = it.x + it.width / 2;
      if (align === 'left') textX = it.x + padX;
      else if (align === 'right') textX = it.x + it.width - padX;
      this.wrapText(this.ctx, it.text, textX, it.y + it.height / 2, it.width - 24, fontSize + 5, 'center');
    }

    this.ctx.restore();
  }

  drawShape(it) {
    this.ctx.save();
    const fillColor = this.getDisplayFill(it) || 'transparent';
    let strokeColor = it.strokeColor || '#1a1a1a';

    if (this.isDarkMode && this.isDarkColor(strokeColor)) {
      strokeColor = '#333842';
    }

    this.ctx.fillStyle = fillColor;
    this.ctx.strokeStyle = strokeColor;
    this.ctx.lineWidth = it.strokeWidth || 2;

    this.ctx.beginPath();
    if (it.shape === 'circle') {
      this.ctx.ellipse(it.x + it.width / 2, it.y + it.height / 2, it.width / 2, it.height / 2, 0, 0, Math.PI * 2);
    } else if (it.shape === 'rounded') {
      this.roundRect(this.ctx, it.x, it.y, it.width, it.height, 12);
    } else if (it.shape === 'diamond') {
      this.ctx.moveTo(it.x + it.width / 2, it.y);
      this.ctx.lineTo(it.x + it.width, it.y + it.height / 2);
      this.ctx.lineTo(it.x + it.width / 2, it.y + it.height);
      this.ctx.lineTo(it.x, it.y + it.height / 2);
      this.ctx.closePath();
    } else if (it.shape === 'triangle') {
      this.ctx.moveTo(it.x + it.width / 2, it.y);
      this.ctx.lineTo(it.x + it.width, it.y + it.height);
      this.ctx.lineTo(it.x, it.y + it.height);
      this.ctx.closePath();
    } else {
      // Rectangulo normal
      this.ctx.rect(it.x, it.y, it.width, it.height);
    }
    this.ctx.fill();
    this.ctx.stroke();

    if (it.text && this.editingItemId !== it.id) {
      const isHeader = (it.height >= 50 && it.text && it.text.length <= 10);
      const fontSize = it.fontSize || (isHeader ? 22 : 14);
      const fontFamily = it.fontFamily || 'OpenSans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const isBold = it.isBold !== undefined ? it.isBold : true;
      const fontStyle = it.isItalic ? 'italic ' : '';

      const align = it.textAlign || 'center';
      this.ctx.fillStyle = this.getDisplayTextColor(it);
      this.ctx.font = `${fontStyle}${isBold ? '700 ' : '400 '}${fontSize}px ${fontFamily}`;
      this.ctx.textAlign = align;
      this.ctx.textBaseline = 'middle';
      const padX = 14;
      let textX = it.x + it.width / 2;
      if (align === 'left') textX = it.x + padX;
      else if (align === 'right') textX = it.x + it.width - padX;
      this.wrapText(this.ctx, it.text, textX, it.y + it.height / 2, it.width - 16, fontSize + 6, 'center');
    }

    this.ctx.restore();
  }

  // Los títulos con banda (de índice o que siguen el ancho del marco) llevan el texto en el centro de la banda,
  // también en vertical, aunque se agranden; el resto de textos empieza arriba
  isTextVerticallyCentered(it) {
    if (!it || it.type !== 'text') return false;
    if (it.textAlignVertical) return it.textAlignVertical === 'middle';
    const hasFill = Boolean(it.fillColor && it.fillColor !== 'transparent');
    return hasFill && Boolean(it.isIndexTitle || it.fitToFrameWidth);
  }

  drawText(it) {
    this.ctx.save();
    const hasFill = Boolean(it.fillColor && it.fillColor !== 'transparent');

    // En modo oscuro las bandas oscuras no elegidas a mano se ven plateadas y los fondos claros, grises (getDisplayFill)
    const textFillColor = this.getDisplayFill(it);

    // Si tiene relleno, dibujar la caja / banner / tarjeta
    if (hasFill && textFillColor) {
      this.ctx.fillStyle = textFillColor;
      const radius = Math.min(8, it.height / 4);
      this.ctx.beginPath();
      this.roundRect(this.ctx, it.x, it.y, it.width, it.height, radius);
      this.ctx.fill();

      if (this.isDarkMode) {
        if (textFillColor === '#23262d') {
          this.ctx.strokeStyle = '#333842';
          this.ctx.lineWidth = 1;
          this.ctx.stroke();
        }
      } else if (it.fillColor === '#bbcbd2') {
        this.ctx.strokeStyle = '#94a3b8';
        this.ctx.lineWidth = 1;
        this.ctx.stroke();
      }
    }

    // Si esta siendo editado in-situ, no pintar el texto en el canvas para evitar doble texto
    if (this.editingItemId === it.id) {
      this.ctx.restore();
      return;
    }

    const fontSize = it.fontSize || 15;
    const fontFamily = it.fontFamily || 'OpenSans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const isBold = it.isBold !== undefined ? it.isBold : (hasFill || fontSize >= 24);
    const fontStyle = it.isItalic ? 'italic ' : '';
    this.ctx.font = `${fontStyle}${isBold ? '700 ' : '400 '}${fontSize}px ${fontFamily}`;

    this.ctx.fillStyle = this.getDisplayTextColor(it);

    const align = it.textAlign || (hasFill && (!it.text || !it.text.includes('\n')) ? 'center' : 'left');
    this.ctx.textAlign = align;

    const padX = hasFill ? 14 : 0;
    const padY = hasFill ? 10 : 0;
    const maxWidth = Math.max(20, (it.width || 400) - padX * 2);
    const lineHeight = Math.round(fontSize * 1.35);

    if (this.isTextVerticallyCentered(it)) {
      this.ctx.textBaseline = 'middle';
      const textY = it.y + (it.height || 40) / 2;
      let textX = it.x + padX;
      if (align === 'center') {
        textX = it.x + (it.width || 400) / 2;
      } else if (align === 'right') {
        textX = it.x + (it.width || 400) - padX;
      }
      this.wrapText(this.ctx, it.text || '', textX, textY, maxWidth, lineHeight, 'center');
    } else {
      this.ctx.textBaseline = 'top';
      const textY = it.y + padY;
      let textX = it.x + padX;
      if (align === 'center') {
        textX = it.x + (it.width || 400) / 2;
      } else if (align === 'right') {
        textX = it.x + (it.width || 400) - padX;
      }
      this.wrapText(this.ctx, it.text || '', textX, textY, maxWidth, lineHeight, 'top');
    }

    this.ctx.restore();
  }

  drawCodeBlock(it) {
    this.ctx.save();
    const r = 8;
    const headerH = 30;

    // Caja oscura del bloque de código
    this.ctx.fillStyle = '#1e1e24';
    this.ctx.strokeStyle = '#32323a';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.fill();
    this.ctx.stroke();

    // Barra de cabecera estilo macOS
    this.ctx.fillStyle = '#26262d';
    this.ctx.beginPath();
    this.ctx.moveTo(it.x + r, it.y);
    this.ctx.lineTo(it.x + it.width - r, it.y);
    this.ctx.quadraticCurveTo(it.x + it.width, it.y, it.x + it.width, it.y + r);
    this.ctx.lineTo(it.x + it.width, it.y + headerH);
    this.ctx.lineTo(it.x, it.y + headerH);
    this.ctx.lineTo(it.x, it.y + r);
    this.ctx.quadraticCurveTo(it.x, it.y, it.x + r, it.y);
    this.ctx.closePath();
    this.ctx.fill();

    // Línea divisoria cabecera
    this.ctx.strokeStyle = '#32323a';
    this.ctx.beginPath();
    this.ctx.moveTo(it.x, it.y + headerH);
    this.ctx.lineTo(it.x + it.width, it.y + headerH);
    this.ctx.stroke();

    // Puntos de ventana estilo macOS (rojo, amarillo, verde)
    const dotY = it.y + 15;
    const colors = ['#ef4444', '#f59e0b', '#10b981'];
    colors.forEach((col, idx) => {
      this.ctx.fillStyle = col;
      this.ctx.beginPath();
      this.ctx.arc(it.x + 16 + idx * 14, dotY, 4, 0, Math.PI * 2);
      this.ctx.fill();
    });

    // Píldora de lenguaje a la derecha
    const lang = (it.language || it.title || 'Code').toUpperCase();
    this.ctx.font = '600 10.5px monospace';
    const textW = this.ctx.measureText(lang).width;
    const langBadgeW = Math.max(50, textW + 16);
    const langBadgeX = it.x + it.width - langBadgeW - 12;

    this.ctx.fillStyle = '#3a3a44';
    this.ctx.beginPath();
    this.roundRect(this.ctx, langBadgeX, it.y + 7, langBadgeW, 16, 4);
    this.ctx.fill();

    this.ctx.fillStyle = '#9ca3af';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(lang, langBadgeX + langBadgeW / 2, it.y + 15);

    // Si está siendo editado in-situ, no pintar el contenido en canvas para evitar solapamiento
    if (this.editingItemId === it.id) {
      this.ctx.restore();
      return;
    }

    // Columna de numeración de líneas (Gutter)
    const gutterW = 38;
    this.ctx.fillStyle = '#18181c';
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y + headerH, gutterW, it.height - headerH, 0);
    this.ctx.fill();

    this.ctx.strokeStyle = '#2b2b34';
    this.ctx.beginPath();
    this.ctx.moveTo(it.x + gutterW, it.y + headerH);
    this.ctx.lineTo(it.x + gutterW, it.y + it.height);
    this.ctx.stroke();

    // Obtener texto del código o fallback informativo estructurado
    let codeText = it.text;
    if (!codeText || codeText.trim() === '') {
      codeText = it.defaultCode || '// Haz doble clic para editar código\nfunction ejecutar() {\n  return "DEV / AI";\n}';
    }

    const lines = String(codeText).split('\n');
    const startY = it.y + headerH + 12;
    const lineHeight = 19;
    const maxVisibleLines = Math.floor((it.height - headerH - 16) / lineHeight);

    for (let i = 0; i < Math.min(lines.length, maxVisibleLines); i++) {
      const line = lines[i];
      const curY = startY + i * lineHeight;

      // 1. Número de línea
      this.ctx.fillStyle = '#5c6370';
      this.ctx.font = '11.5px monospace';
      this.ctx.textAlign = 'right';
      this.ctx.textBaseline = 'top';
      this.ctx.fillText(String(i + 1), it.x + gutterW - 8, curY);

      // 2. Línea de código con resaltado sintáctico de tokens
      this.drawCodeLine(line, it.x + gutterW + 10, curY, it.width - gutterW - 16);
    }

    this.ctx.restore();
  }

  drawCodeLine(line, startX, lineY, maxWidth) {
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'top';

    if (!line) return;

    // Resaltado de comentarios completos
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      this.ctx.fillStyle = '#6a737d';
      this.ctx.font = 'italic 12.5px "Fira Code", Consolas, monospace';
      this.ctx.fillText(line, startX, lineY);
      return;
    }

    // Tokenizar por palabras clave, strings, números y símbolos
    const tokenRegex = /(\b(?:const|let|var|function|return|if|else|for|while|import|from|export|def|class|SELECT|FROM|WHERE|JOIN|ORDER|BY|GROUP|TABLE|INSERT|UPDATE|DELETE|async|await)\b)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+\b)|([{}()[\],;=<>+\-*\/%&|!:]+)|(\b[a-zA-Z_$][a-zA-Z0-9_$]*\b)|(\s+)/g;
    let match;
    let curX = startX;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (curX > startX + maxWidth) break;
      const [full, keyword, str, num, punct, ident, space] = match;

      if (keyword) {
        this.ctx.fillStyle = '#c678dd'; // Púrpura / magenta
      } else if (str) {
        this.ctx.fillStyle = '#98c379'; // Verde
      } else if (num) {
        this.ctx.fillStyle = '#d19a66'; // Naranja
      } else if (punct) {
        this.ctx.fillStyle = '#56b6c2'; // Cian
      } else if (ident) {
        this.ctx.fillStyle = '#abb2bf'; // Gris claro
      } else {
        this.ctx.fillStyle = '#abb2bf';
      }

      this.ctx.font = '12.5px "Fira Code", Consolas, monospace';
      this.ctx.fillText(full, curX, lineY);
      curX += this.ctx.measureText(full).width;
    }
  }

  // =========================================================
  // TARJETAS DE CARPETA / ARCHIVO LOCAL (type: 'folder')
  // El contenido se lee del disco al dibujar (en segundo plano, con caché); en el tablero solo se guarda la ruta.
  // =========================================================
  static FOLDER_HEADER_H = 92;
  static FOLDER_TOGGLE_H = 30;
  static FOLDER_ROW_H = 26;
  static FOLDER_MAX_ROWS = 18;

  // Ruta real de una tarjeta de carpeta: %DESKTOP% es el Escritorio de cada equipo (lo usa el tablero Ejemplo;
  // board_app lo pide a Electron porque OneDrive puede moverlo) y %VARIABLE% cualquier variable de entorno
  resolveLocalPath(p) {
    const s = String(p || '');
    if (!s.includes('%')) return s;
    const env = typeof process !== 'undefined' && process.env ? process.env : {};
    return s.replace(/%([A-Za-z_][A-Za-z0-9_]*)%/g, (m, name) => {
      if (name.toUpperCase() === 'DESKTOP') return (this.knownFolders && this.knownFolders.desktop) || m;
      return env[name] ?? env[name.toUpperCase()] ?? m;
    });
  }

  getFolderListing(it) {
    if (!this.folderListingCache) this.folderListingCache = new Map();
    const key = this.resolveLocalPath(it.path);
    // Todavía sin saber dónde está el Escritorio: esperar en vez de marcar la tarjeta como no encontrada
    if (/%DESKTOP%/i.test(key)) return { loading: true, entries: [] };
    let entry = this.folderListingCache.get(key);
    const stale = !entry || (!entry.loading && Date.now() - entry.readAt > 10000);
    if (stale && key && typeof window.require === 'function') {
      entry = { ...(entry || {}), loading: true };
      this.folderListingCache.set(key, entry);
      const fs = window.require('fs');
      const path = window.require('path');
      // Lectura asíncrona: una unidad de red lenta no bloquea el lienzo
      fs.promises.stat(key).then(async (st) => {
        if (!st.isDirectory()) return { isFile: true, size: st.size, entries: [] };
        const dirents = await fs.promises.readdir(key, { withFileTypes: true });
        const entries = dirents
          .filter(d => !d.name.startsWith('.') && !/^(desktop\.ini|thumbs\.db)$/i.test(d.name))
          .map(d => ({ name: d.name, isDir: d.isDirectory(), path: path.join(key, d.name) }))
          .sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }));
        return { isFile: false, entries };
      }).then(result => {
        this.folderListingCache.set(key, { ...result, loading: false, missing: false, readAt: Date.now() });
        this.render();
      }).catch(() => {
        this.folderListingCache.set(key, { entries: [], loading: false, missing: true, readAt: Date.now() });
        this.render();
      });
    }
    return entry || { loading: true, entries: [] };
  }

  refreshFolderListing(it) {
    if (this.folderListingCache) this.folderListingCache.delete(this.resolveLocalPath(it.path));
    this.getFolderListing(it);
  }

  // Alto de la tarjeta según esté recogida o desplegada (hasta FOLDER_MAX_ROWS filas + "y N más")
  computeFolderCardHeight(it, listing = null) {
    const C = CanvasEngine;
    const base = C.FOLDER_HEADER_H + (it.isFile ? 0 : C.FOLDER_TOGGLE_H);
    if (it.isFile || !it.expanded) return base;
    const entries = (listing || this.getFolderListing(it)).entries || [];
    const rows = Math.min(entries.length, C.FOLDER_MAX_ROWS) + (entries.length > C.FOLDER_MAX_ROWS ? 1 : 0);
    return base + Math.max(1, rows) * C.FOLDER_ROW_H + 10;
  }

  toggleFolderExpanded(it) {
    this.saveSnapshot();
    it.expanded = !it.expanded;
    if (it.expanded) this.refreshFolderListing(it);
    it.height = this.computeFolderCardHeight(it);
    this.render();
    if (this.onBoardModified) this.onBoardModified();
  }

  getFolderToggleAt(wx, wy) {
    const C = CanvasEngine;
    const cards = this.getSortedItemsForRender(true).filter(it => it.type === 'folder' && !it.isFile);
    return cards.find(it => wx >= it.x && wx <= it.x + it.width &&
      wy >= it.y + C.FOLDER_HEADER_H && wy <= it.y + C.FOLDER_HEADER_H + C.FOLDER_TOGGLE_H) || null;
  }

  // Elemento de la lista desplegada bajo un punto del mundo (para abrirlo con doble clic)
  getFolderEntryAt(it, wx, wy) {
    const C = CanvasEngine;
    if (!it || it.type !== 'folder' || !it.expanded) return null;
    const listY = it.y + C.FOLDER_HEADER_H + C.FOLDER_TOGGLE_H;
    if (wx < it.x || wx > it.x + it.width || wy < listY) return null;
    const idx = Math.floor((wy - listY - 4) / C.FOLDER_ROW_H);
    const entries = this.getFolderListing(it).entries || [];
    if (idx < 0 || idx >= Math.min(entries.length, C.FOLDER_MAX_ROWS)) return null;
    return entries[idx];
  }

  fitTextToWidth(text, maxWidth, fromStart = false) {
    if (this.ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && this.ctx.measureText((fromStart ? '…' : '') + t + (fromStart ? '' : '…')).width > maxWidth) {
      t = fromStart ? t.slice(1) : t.slice(0, -1);
    }
    return fromStart ? '…' + t : t + '…';
  }

  getFileEmoji(name, isDir) {
    if (isDir) return '📁';
    const ext = String(name).split('.').pop().toLowerCase();
    if (/^(png|jpe?g|gif|webp|bmp|tiff?|exr|hdr|psd|tga|svg)$/.test(ext)) return '🖼️';
    if (/^(mp4|mov|avi|mkv|webm)$/.test(ext)) return '🎬';
    if (/^(mp3|wav|flac|ogg|m4a)$/.test(ext)) return '🎧';
    if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return '📦';
    if (/^(blend|hip|hiplc|hipnc|ztl|zpr|obj|fbx|abc|usd|usda|usdc|glb|gltf|ma|mb|c4d|stl|3mf)$/.test(ext)) return '🧊';
    if (/^(pdf|docx?|txt|md|rtf|odt|xlsx?|csv|pptx?)$/.test(ext)) return '📄';
    if (/^(exe|msi|bat|cmd|ps1|lnk)$/.test(ext)) return '⚙️';
    return '📄';
  }

  drawFolder(it) {
    const C = CanvasEngine;
    const dark = this.isDarkMode;
    const r = 10;
    const listing = this.getFolderListing(it);
    const isFile = Boolean(it.isFile || listing.isFile);
    const entries = listing.entries || [];

    this.ctx.save();
    // Tarjeta con el mismo estilo que las de enlaces
    this.ctx.save();
    this.setSoftShadow('rgba(0, 0, 0, 0.08)', 8, 3);
    this.ctx.fillStyle = dark ? '#1E222B' : '#ffffff';
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.fill();
    this.ctx.restore();
    this.ctx.strokeStyle = listing.missing ? '#ef4444' : (dark ? '#333842' : '#e2e8f0');
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.stroke();

    // Recortar el contenido a la tarjeta (si se encoge a mano no se sale nada)
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.clip();

    // Icono grande
    const realPath = this.resolveLocalPath(it.path);
    const name = it.title || realPath.split(/[\\/]/).filter(Boolean).pop() || realPath || 'Carpeta';
    this.ctx.textBaseline = 'middle';
    this.ctx.textAlign = 'center';
    this.ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
    this.ctx.font = '30px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    this.ctx.fillText(isFile ? this.getFileEmoji(name, false) : '📁', it.x + 34, it.y + 38);

    // Nombre, ruta y resumen del contenido
    const textX = it.x + 62;
    const textW = Math.max(40, it.width - 74);
    this.ctx.textAlign = 'left';
    this.ctx.fillStyle = dark ? '#f1f5f9' : '#0f172a';
    this.ctx.font = '700 15px OpenSans, -apple-system, "Segoe UI", sans-serif';
    this.ctx.fillText(this.fitTextToWidth(name, textW), textX, it.y + 24);
    this.ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    this.ctx.font = '400 11.5px Consolas, Monaco, monospace';
    this.ctx.fillText(this.fitTextToWidth(realPath, textW, true), textX, it.y + 46);

    let summary = '';
    if (listing.missing) summary = isFile ? 'Archivo no encontrado' : 'Carpeta no encontrada en este equipo';
    else if (listing.loading && entries.length === 0 && !listing.readAt) summary = 'Leyendo…';
    else if (isFile) summary = 'Archivo · doble clic para abrirlo';
    else {
      const dirs = entries.filter(e => e.isDir).length;
      const files = entries.length - dirs;
      summary = entries.length === 0 ? 'Carpeta vacía' : `${dirs} ${dirs === 1 ? 'carpeta' : 'carpetas'} · ${files} ${files === 1 ? 'archivo' : 'archivos'}`;
    }
    this.ctx.fillStyle = listing.missing ? '#ef4444' : (dark ? '#64748b' : '#94a3b8');
    this.ctx.font = '600 11.5px OpenSans, -apple-system, "Segoe UI", sans-serif';
    this.ctx.fillText(summary, textX, it.y + 68);

    if (!isFile) {
      // Barra para desplegar / recoger
      const barY = it.y + C.FOLDER_HEADER_H;
      this.ctx.fillStyle = dark ? '#262A34' : '#f8fafc';
      this.ctx.fillRect(it.x, barY, it.width, C.FOLDER_TOGGLE_H);
      this.ctx.strokeStyle = dark ? '#2D323B' : '#e2e8f0';
      this.ctx.beginPath();
      this.ctx.moveTo(it.x, barY);
      this.ctx.lineTo(it.x + it.width, barY);
      this.ctx.stroke();
      this.ctx.fillStyle = dark ? '#93c5fd' : '#2563eb';
      this.ctx.font = '600 12px OpenSans, -apple-system, "Segoe UI", sans-serif';
      const label = `${it.expanded ? '▾ Ocultar contenido' : '▸ Ver contenido'}${entries.length ? ` (${entries.length})` : ''}`;
      this.ctx.fillText(label, it.x + 14, barY + C.FOLDER_TOGGLE_H / 2);

      // Lista del contenido
      if (it.expanded) {
        const listY = barY + C.FOLDER_TOGGLE_H + 4;
        const shown = entries.slice(0, C.FOLDER_MAX_ROWS);
        shown.forEach((e, i) => {
          const rowY = listY + i * C.FOLDER_ROW_H;
          if (i % 2 === 1) {
            this.ctx.fillStyle = dark ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.025)';
            this.ctx.fillRect(it.x + 6, rowY, it.width - 12, C.FOLDER_ROW_H);
          }
          // Color opaco del tema: los emojis monocromos lo usan y así no heredan la transparencia de la fila
          this.ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
          this.ctx.font = '14px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
          this.ctx.fillText(this.getFileEmoji(e.name, e.isDir), it.x + 16, rowY + C.FOLDER_ROW_H / 2);
          this.ctx.fillStyle = dark ? (e.isDir ? '#e2e8f0' : '#cbd5e1') : (e.isDir ? '#0f172a' : '#334155');
          this.ctx.font = `${e.isDir ? 600 : 400} 12.5px OpenSans, -apple-system, "Segoe UI", sans-serif`;
          this.ctx.fillText(this.fitTextToWidth(e.name, it.width - 54), it.x + 40, rowY + C.FOLDER_ROW_H / 2);
        });
        if (entries.length > C.FOLDER_MAX_ROWS) {
          const rowY = listY + shown.length * C.FOLDER_ROW_H;
          this.ctx.fillStyle = dark ? '#64748b' : '#94a3b8';
          this.ctx.font = 'italic 400 12px OpenSans, -apple-system, "Segoe UI", sans-serif';
          this.ctx.fillText(this.fitTextToWidth(`… y ${entries.length - C.FOLDER_MAX_ROWS} más (doble clic arriba para abrir la carpeta)`, it.width - 28), it.x + 14, rowY + C.FOLDER_ROW_H / 2);
        } else if (entries.length === 0 && !listing.missing) {
          this.ctx.fillStyle = dark ? '#64748b' : '#94a3b8';
          this.ctx.font = 'italic 400 12px OpenSans, -apple-system, "Segoe UI", sans-serif';
          this.ctx.fillText(listing.loading ? 'Leyendo…' : 'Carpeta vacía', it.x + 14, listY + C.FOLDER_ROW_H / 2);
        }

        // Si el número de elementos cambió en disco, ajustar el alto de la tarjeta
        if (!listing.loading && !listing.missing) {
          const wanted = this.computeFolderCardHeight(it, listing);
          if (Math.abs(wanted - it.height) > 1 && !this.isResizing) {
            it.height = wanted;
            if (this.onBoardModified) setTimeout(() => this.onBoardModified(), 0);
          }
        }
      }
    }
    this.ctx.restore();
  }

  // =========================================================
  // TEXTO DESPLEGABLE (type: 'spoiler')
  // Cabecera con título que abre y cierra el texto (title = cabecera, text = contenido) y botón para copiarlo.
  // =========================================================
  static SPOILER_HEADER_H = 46;
  static SPOILER_BODY_FONT = 15;
  static SPOILER_BODY_PAD = 16;
  static SPOILER_COPY_SIZE = 30;

  getSpoilerBodyFont() {
    return `400 ${CanvasEngine.SPOILER_BODY_FONT}px OpenSans, -apple-system, "Segoe UI", sans-serif`;
  }

  getSpoilerLineHeight() {
    return Math.round(CanvasEngine.SPOILER_BODY_FONT * 1.45);
  }

  // Líneas que ocupa un texto con el ajuste de wrapText
  countWrappedLines(text, font, maxWidth) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = font;
    let count = 0;
    String(text || '').split('\n').forEach(para => {
      if (!para.trim()) { count++; return; }
      const words = para.split(' ');
      let current = words[0] || '';
      for (let i = 1; i < words.length; i++) {
        if (ctx.measureText(current + ' ' + words[i]).width < maxWidth) current += ' ' + words[i];
        else { count++; current = words[i]; }
      }
      count++;
    });
    ctx.restore();
    return Math.max(1, count);
  }

  // Alto según esté cerrado (solo la cabecera) o abierto (cabecera + texto completo)
  computeSpoilerHeight(it) {
    const C = CanvasEngine;
    if (!it.expanded) return C.SPOILER_HEADER_H;
    const lines = this.countWrappedLines(it.text, this.getSpoilerBodyFont(), Math.max(40, (it.width || 420) - C.SPOILER_BODY_PAD * 2));
    return C.SPOILER_HEADER_H + C.SPOILER_BODY_PAD * 2 + lines * this.getSpoilerLineHeight();
  }

  getSpoilerCopyRect(it) {
    const C = CanvasEngine;
    const s = C.SPOILER_COPY_SIZE;
    return { x: it.x + it.width - s - 8, y: it.y + (C.SPOILER_HEADER_H - s) / 2, w: s, h: s };
  }

  isPointOnSpoilerCopy(it, wx, wy) {
    if (!it || it.type !== 'spoiler') return false;
    const r = this.getSpoilerCopyRect(it);
    return wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
  }

  isPointOnSpoilerHeader(it, wx, wy) {
    if (!it || it.type !== 'spoiler') return false;
    return wx >= it.x && wx <= it.x + it.width && wy >= it.y && wy <= it.y + CanvasEngine.SPOILER_HEADER_H;
  }

  toggleSpoilerExpanded(it) {
    this.saveSnapshot();
    it.expanded = !it.expanded;
    it.height = this.computeSpoilerHeight(it);
    this.render();
    if (this.onBoardModified) this.onBoardModified();
  }

  copySpoilerText(it) {
    if (this.onCopyText) this.onCopyText(String(it.text || ''), it);
    this.spoilerCopiedId = it.id;
    this.render();
    clearTimeout(this.spoilerCopiedTimer);
    this.spoilerCopiedTimer = setTimeout(() => {
      this.spoilerCopiedId = null;
      this.render();
    }, 1400);
  }

  drawSpoiler(it) {
    const C = CanvasEngine;
    const dark = this.isDarkMode;
    const r = 10;
    const H = C.SPOILER_HEADER_H;
    const editingTitle = this.editingItemId === it.id && this.editingSpoilerPart === 'title';
    const editingBody = this.editingItemId === it.id && this.editingSpoilerPart !== 'title';

    // El alto sigue al texto (al escribir, al cambiar el ancho o al abrir y cerrar)
    const wanted = this.computeSpoilerHeight(it);
    if (Math.abs(wanted - (it.height || 0)) > 1 && !this.isResizing && !editingBody) {
      it.height = wanted;
      if (this.onBoardModified) setTimeout(() => this.onBoardModified(), 0);
    }

    this.ctx.save();
    // Tarjeta con el mismo estilo que las de carpeta y enlaces
    this.ctx.save();
    this.setSoftShadow('rgba(0, 0, 0, 0.08)', 8, 3);
    this.ctx.fillStyle = dark ? '#1E222B' : '#ffffff';
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.fill();
    this.ctx.restore();
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.clip();

    // Cabecera (algo más marcada cuando está abierto, para separarla del texto)
    if (it.expanded) {
      this.ctx.fillStyle = dark ? '#262A34' : '#f8fafc';
      this.ctx.fillRect(it.x, it.y, it.width, H);
      this.ctx.strokeStyle = dark ? '#2D323B' : '#e2e8f0';
      this.ctx.lineWidth = 1;
      this.ctx.beginPath();
      this.ctx.moveTo(it.x, it.y + H);
      this.ctx.lineTo(it.x + it.width, it.y + H);
      this.ctx.stroke();
    }

    // Flecha: ▸ cerrado, ▾ abierto
    const accent = dark ? '#93c5fd' : '#2563eb';
    const ax = it.x + 20;
    const ay = it.y + H / 2;
    this.ctx.fillStyle = accent;
    this.ctx.beginPath();
    if (it.expanded) {
      this.ctx.moveTo(ax - 5.5, ay - 3);
      this.ctx.lineTo(ax + 5.5, ay - 3);
      this.ctx.lineTo(ax, ay + 4);
    } else {
      this.ctx.moveTo(ax - 3, ay - 5.5);
      this.ctx.lineTo(ax + 4, ay);
      this.ctx.lineTo(ax - 3, ay + 5.5);
    }
    this.ctx.closePath();
    this.ctx.fill();

    // Título
    const copyRect = this.getSpoilerCopyRect(it);
    if (!editingTitle) {
      this.ctx.textBaseline = 'middle';
      this.ctx.textAlign = 'left';
      this.ctx.fillStyle = dark ? '#f1f5f9' : '#0f172a';
      this.ctx.font = '700 15px OpenSans, -apple-system, "Segoe UI", sans-serif';
      const title = String(it.title || '').trim() || 'Texto desplegable';
      this.ctx.fillText(this.fitTextToWidth(title, Math.max(20, copyRect.x - (it.x + 38) - 8)), it.x + 36, ay + 1);
    }

    // Botón de copiar (marca verde un momento tras copiar)
    const copied = this.spoilerCopiedId === it.id;
    const hovered = this.hoveredSpoilerCopyId === it.id;
    this.ctx.fillStyle = copied ? (dark ? 'rgba(16, 185, 129, 0.18)' : '#ecfdf5')
      : hovered ? (dark ? '#323844' : '#e2e8f0') : (dark ? '#2A2F3A' : '#f1f5f9');
    this.ctx.beginPath();
    this.roundRect(this.ctx, copyRect.x, copyRect.y, copyRect.w, copyRect.h, 7);
    this.ctx.fill();
    const cx = copyRect.x + copyRect.w / 2;
    const cy = copyRect.y + copyRect.h / 2;
    this.ctx.lineWidth = 1.6;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    if (copied) {
      this.ctx.strokeStyle = '#10b981';
      this.ctx.beginPath();
      this.ctx.moveTo(cx - 5, cy);
      this.ctx.lineTo(cx - 1.5, cy + 3.5);
      this.ctx.lineTo(cx + 5.5, cy - 4);
      this.ctx.stroke();
    } else {
      this.ctx.strokeStyle = hovered ? accent : (dark ? '#cbd5e1' : '#475569');
      this.ctx.beginPath();
      this.roundRect(this.ctx, cx - 3, cy - 3, 9, 9, 2);
      this.ctx.stroke();
      this.ctx.beginPath();
      this.ctx.moveTo(cx - 6, cy + 3);
      this.ctx.lineTo(cx - 6, cy - 4);
      this.ctx.quadraticCurveTo(cx - 6, cy - 6, cx - 4, cy - 6);
      this.ctx.lineTo(cx + 3, cy - 6);
      this.ctx.stroke();
    }

    // Texto completo
    if (it.expanded && !editingBody) {
      this.ctx.textBaseline = 'top';
      this.ctx.textAlign = 'left';
      this.ctx.font = this.getSpoilerBodyFont();
      const empty = !String(it.text || '').trim();
      this.ctx.fillStyle = empty ? (dark ? '#64748b' : '#94a3b8') : (dark ? '#e2e8f0' : '#1e293b');
      this.wrapText(this.ctx, empty ? 'Doble clic para escribir el texto' : it.text,
        it.x + C.SPOILER_BODY_PAD, it.y + H + C.SPOILER_BODY_PAD,
        Math.max(40, it.width - C.SPOILER_BODY_PAD * 2), this.getSpoilerLineHeight(), 'top');
    }
    this.ctx.restore();

    // Borde por encima de todo
    this.ctx.save();
    this.ctx.strokeStyle = dark ? '#333842' : '#e2e8f0';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.stroke();
    this.ctx.restore();
  }

  drawEmbed(it) {
    if (!it.src && it.url && (it.height || 0) > 150) {
      const ytId = this.extractYouTubeVideoId(it.url);
      if (ytId) {
        it.src = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
      }
    }
    this.ctx.save();
    const r = 10;
    const isCompact = !it.src || it.height <= 145;
    const thumbH = isCompact ? 0 : Math.max(60, Math.round(it.height * 0.52));

    // 1. Sombra suave de la tarjeta widget
    this.ctx.save();
    this.setSoftShadow('rgba(0, 0, 0, 0.08)', 8, 3);
    this.ctx.fillStyle = this.isDarkMode ? '#1E222B' : '#ffffff';
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.fill();
    this.ctx.restore();

    // Borde exterior sutil
    this.ctx.strokeStyle = this.isDarkMode ? '#333842' : '#e2e8f0';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.roundRect(this.ctx, it.x, it.y, it.width, it.height, r);
    this.ctx.stroke();

    if (!isCompact && thumbH > 0) {
      // 2. Sección superior: Miniatura recortada en esquinas superiores
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.moveTo(it.x + r, it.y);
      this.ctx.lineTo(it.x + it.width - r, it.y);
      this.ctx.quadraticCurveTo(it.x + it.width, it.y, it.x + it.width, it.y + r);
      this.ctx.lineTo(it.x + it.width, it.y + thumbH);
      this.ctx.lineTo(it.x, it.y + thumbH);
      this.ctx.lineTo(it.x, it.y + r);
      this.ctx.quadraticCurveTo(it.x, it.y, it.x + r, it.y);
      this.ctx.closePath();
      this.ctx.clip();

      if (it.src) {
        if (!it.imgElement || typeof it.imgElement.getAttribute !== 'function' || it.imgElement.getAttribute('data-src') !== it.src) {
          it.imgElement = new Image();
          it.imgElement.setAttribute('data-src', it.src);
          it.imgElement.onload = () => this.render();
          it.imgElement.onerror = () => { it.imgFailed = true; };
          it.imgElement.src = this.resolveImageSrc(it.src);
        }
        if (it.imgElement && it.imgElement.complete && it.imgElement.naturalWidth > 0) {
          const img = it.imgElement;
          const imgRatio = img.naturalWidth / img.naturalHeight;
          const targetRatio = it.width / thumbH;
          let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
          if (imgRatio > targetRatio) {
            sh = img.naturalHeight;
            sw = sh * targetRatio;
            sx = (img.naturalWidth - sw) / 2;
          } else {
            sw = img.naturalWidth;
            sh = sw / targetRatio;
            sy = (img.naturalHeight - sh) / 2;
          }
          const source = this.getScaledImage(img, sw, sh, it.width, thumbH);
          if (source) {
            const f = source === img ? 1 : source.width / img.naturalWidth;
            this.ctx.drawImage(source, sx * f, sy * f, sw * f, sh * f, it.x, it.y, it.width, thumbH);
          } else {
            this.drawImagePlaceholder(it.x, it.y, it.width, thumbH);
          }
        } else {
          this.ctx.fillStyle = '#0f172a';
          this.ctx.fillRect(it.x, it.y, it.width, thumbH);
        }
      } else {
        const grad = this.ctx.createLinearGradient(it.x, it.y, it.x + it.width, it.y + thumbH);
        grad.addColorStop(0, '#1e293b');
        grad.addColorStop(1, '#0f172a');
        this.ctx.fillStyle = grad;
        this.ctx.fillRect(it.x, it.y, it.width, thumbH);
      }
      this.ctx.restore();

      // Línea divisoria bajo la miniatura
      this.ctx.strokeStyle = this.isDarkMode ? '#2D323B' : '#f1f5f9';
      this.ctx.lineWidth = 1;
      this.ctx.beginPath();
      this.ctx.moveTo(it.x, it.y + thumbH);
      this.ctx.lineTo(it.x + it.width, it.y + thumbH);
      this.ctx.stroke();
    }

    // 3. Insignia flotante / Favicon de la plataforma
    const badgeX = it.x + 12;
    const badgeY = it.y + 12;
    const badgeSize = isCompact ? 24 : 26;
    this.ctx.save();
    this.setSoftShadow('rgba(0, 0, 0, 0.08)', 4, 1);
    this.ctx.fillStyle = this.isDarkMode ? '#262A34' : '#ffffff';
    this.ctx.beginPath();
    this.roundRect(this.ctx, badgeX, badgeY, badgeSize, badgeSize, 5);
    this.ctx.fill();
    this.ctx.strokeStyle = this.isDarkMode ? '#3A404F' : '#e2e8f0';
    this.ctx.lineWidth = 1;
    this.ctx.stroke();
    this.ctx.restore();

    // Icono dentro de la insignia flotante
    const domain = (it.domain || this.extractDomain(it.url)).toUpperCase();
    if (domain.includes('YOUTUBE')) {
      this.ctx.fillStyle = '#ff0000';
      this.ctx.beginPath();
      this.roundRect(this.ctx, badgeX + 4, badgeY + 6, 16, 12, 3);
      this.ctx.fill();
      this.ctx.fillStyle = '#ffffff';
      this.ctx.beginPath();
      this.ctx.moveTo(badgeX + 9, badgeY + 9);
      this.ctx.lineTo(badgeX + 16, badgeY + 12);
      this.ctx.lineTo(badgeX + 9, badgeY + 15);
      this.ctx.closePath();
      this.ctx.fill();
    } else if (domain.includes('GITHUB')) {
      this.ctx.fillStyle = this.isDarkMode ? '#F1F5F9' : '#181717';
      this.ctx.font = '700 12px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('⚡', badgeX + badgeSize / 2, badgeY + badgeSize / 2);
    } else if (domain === 'X.COM' || domain.includes('TWITTER') || domain.endsWith('.X.COM')) {
      this.ctx.fillStyle = this.isDarkMode ? '#F1F5F9' : '#0f172a';
      this.ctx.font = '700 13px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('𝕏', badgeX + badgeSize / 2, badgeY + badgeSize / 2);
    } else {
      this.ctx.fillStyle = '#3b82f6';
      this.ctx.font = '13px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('🌐', badgeX + badgeSize / 2, badgeY + badgeSize / 2);
    }

    // Para tarjetas compactas, mostrar el dominio al lado del badge en la cabecera (sin pisar las estrellas)
    const ratingLayout = this.isEmbedRatingVisible(it) ? this.getEmbedRatingLayout(it) : null;
    if (isCompact) {
      this.ctx.fillStyle = this.isDarkMode ? '#94A3B8' : '#64748b';
      this.ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'middle';
      const domainX = badgeX + badgeSize + 8;
      const domainText = it.domain ? it.domain.toLowerCase() : this.extractDomain(it.url).toLowerCase();
      const domainMaxW = (ratingLayout ? ratingLayout.x - 8 : it.x + it.width - 40) - domainX;
      if (domainMaxW > 12) this.ctx.fillText(this.fitTextToWidth(domainText, domainMaxW), domainX, badgeY + badgeSize / 2);
    }

    // 4. Botón de enlace exterior ↗ en la esquina superior derecha
    const btnX = it.x + it.width - 32;
    const btnY = it.y + 10;
    const btnSize = 22;
    this.ctx.save();
    this.ctx.fillStyle = this.isDarkMode ? '#262A34' : 'rgba(255, 255, 255, 0.95)';
    this.setSoftShadow('rgba(0, 0, 0, 0.08)', 3, 0);
    this.ctx.beginPath();
    this.ctx.arc(btnX + btnSize / 2, btnY + btnSize / 2, btnSize / 2, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.strokeStyle = this.isDarkMode ? '#3A404F' : '#e2e8f0';
    this.ctx.lineWidth = 1;
    this.ctx.stroke();
    this.ctx.fillStyle = this.isDarkMode ? '#E2E8F0' : '#475569';
    this.ctx.font = '700 11px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('↗', btnX + btnSize / 2, btnY + btnSize / 2);
    this.ctx.restore();

    // 5. Sección de textos (Dominio, Título y Descripción)
    const contentStartY = isCompact ? it.y + 46 : it.y + thumbH + 12;
    let curTextY = contentStartY;

    if (!isCompact) {
      this.ctx.fillStyle = this.isDarkMode ? '#94A3B8' : '#64748b';
      this.ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'top';
      this.ctx.fillText(it.domain ? it.domain.toLowerCase() : domain.toLowerCase(), it.x + 14, curTextY);
      curTextY += 16;
    }

    let title = it.title || this.extractTitle(it.url) || domain;
    if (title.toLowerCase().includes('antes de ir a youtube') || title.toLowerCase().includes('before you continue to youtube')) {
      title = this.extractTitle(it.url) || 'YouTube';
    }
    this.ctx.fillStyle = this.isDarkMode ? '#F1F5F9' : '#0f172a';
    this.ctx.font = '700 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'top';
    const linesUsed = this.wrapText(this.ctx, title, it.x + 14, curTextY, it.width - 28, 16, 'top', 2);
    curTextY += (linesUsed || 1) * 16 + 4;

    if (it.description && curTextY < it.y + it.height - 20) {
      this.ctx.fillStyle = this.isDarkMode ? '#94A3B8' : '#64748b';
      this.ctx.font = '400 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'top';
      const availableH = (it.y + it.height - 18) - curTextY;
      const maxDescLines = Math.max(1, Math.floor(availableH / 14));
      this.wrapText(this.ctx, it.description, it.x + 14, curTextY, it.width - 28, 14, 'top', maxDescLines);
    } else if (isCompact && !it.description && it.url) {
      this.ctx.fillStyle = this.isDarkMode ? '#60A5FA' : '#94a3b8';
      this.ctx.font = '400 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'top';
      const cleanUrl = it.url.replace(/^https?:\/\//i, '');
      const maxTextW = it.width - 28;
      let displayUrl = cleanUrl;
      while (this.ctx.measureText(displayUrl).width > maxTextW && displayUrl.length > 10) {
        displayUrl = displayUrl.slice(0, -4) + '...';
      }
      this.ctx.fillText(displayUrl, it.x + 14, it.y + it.height - 18);
    }

    // 6. Puntuación de 1 a 5 estrellas, superpuesta a la tarjeta
    if (ratingLayout) this.drawEmbedRating(it, ratingLayout);

    // 7. Enlace comprobado y roto («Comprobar enlaces» del Mapa de Frescura)
    if (it.linkStatus === 'broken' && (!it.linkCheckedUrl || it.linkCheckedUrl === it.url)) this.drawBrokenLinkBadge(it);

    this.ctx.restore();
  }

  drawBrokenLinkBadge(it) {
    const label = 'Enlace roto';
    this.ctx.save();
    this.ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const w = this.ctx.measureText(label).width + 22;
    const h = 20;
    const x = it.x + 10;
    const y = it.y + it.height - h - 10;
    this.ctx.fillStyle = this.isDarkMode ? 'rgba(127, 29, 29, 0.95)' : '#fee2e2';
    this.ctx.strokeStyle = this.isDarkMode ? '#f87171' : '#ef4444';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.roundRect(this.ctx, x, y, w, h, 10);
    this.ctx.fill();
    this.ctx.stroke();
    this.ctx.fillStyle = this.isDarkMode ? '#fecaca' : '#b91c1c';
    this.ctx.beginPath();
    this.ctx.arc(x + 9, y + h / 2, 3, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(label, x + 16, y + h / 2 + 0.5);
    this.ctx.restore();
  }

  // Estrellas de puntuación de las tarjetas de enlace: siempre visibles si hay nota; si no, al pasar el ratón o seleccionar
  static RATING_STAR = 13;
  static RATING_GAP = 3;
  static RATING_PAD = 7;

  isEmbedRatingVisible(it) {
    return (it.rating || 0) > 0 || this.hoveredRatingCardId === it.id ||
      (this.selectedItemIds.size === 1 && this.selectedItemIds.has(it.id));
  }

  // Cápsula a la izquierda del botón ↗ (null si la tarjeta es demasiado estrecha)
  getEmbedRatingLayout(it) {
    const C = CanvasEngine;
    const w = 5 * C.RATING_STAR + 4 * C.RATING_GAP + 2 * C.RATING_PAD;
    const h = 22;
    const x = it.x + it.width - 32 - 6 - w;
    const y = it.y + 10;
    if (x < it.x + 44 || (it.height || 0) < 40) return null;
    return { x, y, w, h };
  }

  // Estrella (1-5) bajo un punto del mundo, o 0
  getEmbedRatingStarAt(it, wx, wy) {
    if (!it || (it.type !== 'embed' && it.type !== 'preview')) return 0;
    const C = CanvasEngine;
    const L = this.getEmbedRatingLayout(it);
    if (!L || wy < L.y || wy > L.y + L.h || wx < L.x || wx > L.x + L.w) return 0;
    const idx = Math.floor((wx - L.x - C.RATING_PAD + C.RATING_GAP / 2) / (C.RATING_STAR + C.RATING_GAP));
    return Math.min(5, Math.max(1, idx + 1));
  }

  // Pulsar la estrella que ya estaba marcada quita la puntuación
  setEmbedRating(it, value) {
    this.saveSnapshot();
    if ((it.rating || 0) === value) delete it.rating;
    else it.rating = value;
    it.updatedAt = new Date().toISOString();
    this.render();
    if (this.onBoardModified) this.onBoardModified();
  }

  // Estado de hover de las estrellas; solo repinta si cambia
  setHoveredGroup(groupId) {
    if ((this.hoveredGroupId || null) === groupId) return;
    this.hoveredGroupId = groupId;
    this.render();
  }

  setRatingHover(cardId, star) {
    if (this.hoveredRatingCardId === cardId && (this.hoveredRatingStar || 0) === star) return;
    this.hoveredRatingCardId = cardId;
    this.hoveredRatingStar = star;
    this.render();
  }

  drawEmbedRating(it, L) {
    const C = CanvasEngine;
    const dark = this.isDarkMode;
    const hoverStar = this.hoveredRatingCardId === it.id ? (this.hoveredRatingStar || 0) : 0;
    const shown = hoverStar || it.rating || 0;
    this.ctx.save();
    this.setSoftShadow('rgba(0, 0, 0, 0.08)', 3, 0);
    this.ctx.fillStyle = dark ? '#262A34' : 'rgba(255, 255, 255, 0.95)';
    this.ctx.beginPath();
    this.roundRect(this.ctx, L.x, L.y, L.w, L.h, L.h / 2);
    this.ctx.fill();
    this.ctx.shadowColor = 'transparent';
    this.ctx.strokeStyle = dark ? '#3A404F' : '#e2e8f0';
    this.ctx.lineWidth = 1;
    this.ctx.stroke();

    const outerR = C.RATING_STAR / 2;
    for (let i = 0; i < 5; i++) {
      const cx = L.x + C.RATING_PAD + i * (C.RATING_STAR + C.RATING_GAP) + outerR;
      const cy = L.y + L.h / 2;
      this.ctx.beginPath();
      for (let p = 0; p < 10; p++) {
        const r = p % 2 === 0 ? outerR : outerR * 0.45;
        const a = -Math.PI / 2 + p * Math.PI / 5;
        if (p === 0) this.ctx.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
        else this.ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
      }
      this.ctx.closePath();
      if (i < shown) {
        // Azul; un poco más claro mientras se elige con el ratón
        this.ctx.fillStyle = hoverStar ? (dark ? '#93c5fd' : '#60a5fa') : (dark ? '#60a5fa' : '#2563eb');
        this.ctx.fill();
      } else {
        this.ctx.strokeStyle = dark ? '#64748b' : '#cbd5e1';
        this.ctx.lineWidth = 1.2;
        this.ctx.lineJoin = 'round';
        this.ctx.stroke();
      }
    }
    this.ctx.restore();
  }

  drawPen(it) {
    if (!it.points || it.points.length < 2) return;
    this.ctx.save();
    this.ctx.strokeStyle = this.getDisplayPenColor(it);
    this.ctx.lineWidth = it.strokeWidth || 3;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    this.ctx.beginPath();
    this.ctx.moveTo(it.points[0].x, it.points[0].y);
    for (let i = 1; i < it.points.length; i++) {
      this.ctx.lineTo(it.points[i].x, it.points[i].y);
    }
    this.ctx.stroke();
    this.ctx.restore();
  }

  drawConnector(it) {
    if (!it.start || !it.end) return;

    // Alinear dinámicamente con los elementos conectados si existen
    if (it.start?.item) {
      const startItem = this.items.find(x => x.id === it.start.item);
      if (startItem) {
        const posX = it.start.position?.x ?? 0.5;
        const posY = it.start.position?.y ?? 0.5;
        it.start.x = startItem.x + (startItem.width || 0) * posX;
        it.start.y = startItem.y + (startItem.height || 0) * posY;
      }
    }
    if (it.end?.item) {
      const endItem = this.items.find(x => x.id === it.end.item);
      if (endItem) {
        const posX = it.end.position?.x ?? 0.5;
        const posY = it.end.position?.y ?? 0.5;
        it.end.x = endItem.x + (endItem.width || 0) * posX;
        it.end.y = endItem.y + (endItem.height || 0) * posY;
      }
    }

    if (typeof it.start.x !== 'number' || typeof it.start.y !== 'number') return;
    if (typeof it.end.x !== 'number' || typeof it.end.y !== 'number') return;
    if (isNaN(it.start.x) || isNaN(it.start.y) || isNaN(it.end.x) || isNaN(it.end.y)) return;

    this.ctx.save();
    let connectorColor = it.color || '#333333';
    if (this.isDarkMode && this.isDarkColor(connectorColor)) {
      connectorColor = '#94A3B8';
    }
    this.ctx.strokeStyle = connectorColor;
    this.ctx.lineWidth = it.strokeWidth || 2;
    this.ctx.beginPath();
    this.ctx.moveTo(it.start.x, it.start.y);
    this.ctx.lineTo(it.end.x, it.end.y);
    this.ctx.stroke();

    // Flecha en el final
    const angle = Math.atan2(it.end.y - it.start.y, it.end.x - it.start.x);
    const arrowLen = 12;
    this.ctx.fillStyle = connectorColor;
    this.ctx.beginPath();
    this.ctx.moveTo(it.end.x, it.end.y);
    this.ctx.lineTo(it.end.x - arrowLen * Math.cos(angle - Math.PI / 6), it.end.y - arrowLen * Math.sin(angle - Math.PI / 6));
    this.ctx.lineTo(it.end.x - arrowLen * Math.cos(angle + Math.PI / 6), it.end.y - arrowLen * Math.sin(angle + Math.PI / 6));
    this.ctx.closePath();
    this.ctx.fill();

    this.ctx.restore();
  }

  drawFrame(it) {
    this.ctx.save();

    const fillColor = this.getDisplayFill(it) || 'transparent';
    let borderColor = '#94a3b8';
    let tabColor = '#475569';
    let tabTextColor = '#ffffff';

    if (this.isDarkMode) {
      borderColor = '#333842';
      tabColor = '#2D323E';
      tabTextColor = '#E2E8F0';
    }

    // Relleno sólido/suave del marco
    this.ctx.fillStyle = fillColor;
    this.ctx.fillRect(it.x, it.y, it.width, it.height);

    // Borde limpio y elegante
    this.ctx.strokeStyle = borderColor;
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(it.x, it.y, it.width, it.height);

    // Contenedor de recursos vacío: cómo llenarlo (el botón «Ordenar» se dibuja al final, por encima de todo)
    if (it.isResourceBoard) {
      const titleItem = this.getFrameTitleItem(it);
      const hasContent = this.items.some(c => c.id !== it.id && c.id !== titleItem?.id && c.type !== 'frame' &&
        c.type !== 'connector' && c.type !== 'pen' && typeof c.x === 'number' && this.isItemInsideFrame(c, it));
      if (!hasContent) {
        const top = titleItem ? titleItem.y + (titleItem.height || 0) : it.y;
        this.ctx.save();
        this.ctx.fillStyle = this.isDarkMode ? '#64748b' : '#64748b';
        this.ctx.font = '500 17px OpenSans, -apple-system, "Segoe UI", sans-serif';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText('Pega o arrastra aquí enlaces, vídeos e imágenes', it.x + it.width / 2, (top + it.y + it.height) / 2 - 12);
        this.ctx.font = '400 14px OpenSans, -apple-system, "Segoe UI", sans-serif';
        this.ctx.fillText('Luego ordénalos con el botón «Ordenar» de arriba a la derecha', it.x + it.width / 2, (top + it.y + it.height) / 2 + 14);
        this.ctx.restore();
      }
    }

    // Etiqueta del marco arriba si tiene título o ligero contorno sutil si está vacía
    const tabHeight = 26;
    const label = this.getFrameLabel(it);
    const sharedInfo = this.getSharedInfo(it);
    if (label || sharedInfo) {
      const titleFont = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      this.ctx.font = titleFont;
      const tabWidth = this.getFrameTabTextWidth(it) + (sharedInfo ? CanvasEngine.SHARED_BADGE_W : 0);
      this.ctx.font = titleFont;

      this.ctx.fillStyle = tabColor;
      this.ctx.beginPath();
      this.roundRect(this.ctx, it.x, it.y - tabHeight, tabWidth, tabHeight, 4);
      this.ctx.fill();

      if (this.isDarkMode) {
        this.ctx.strokeStyle = borderColor;
        this.ctx.lineWidth = 1;
        this.ctx.stroke();
      }

      this.ctx.fillStyle = tabTextColor;
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'middle';
      if (label) this.ctx.fillText(label, it.x + 12, it.y - tabHeight / 2);
      if (sharedInfo) this.drawSharedBadge(it, sharedInfo, tabColor, tabTextColor);
    } else {
      // Si en la etiqueta no hay nada, habrá un ligero contorno casi inapreciable
      const tabWidth = 80;
      this.ctx.save();
      this.ctx.strokeStyle = this.isDarkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.14)';
      this.ctx.lineWidth = 1;
      this.ctx.beginPath();
      this.roundRect(this.ctx, it.x, it.y - tabHeight, tabWidth, tabHeight, 4);
      this.ctx.stroke();
      this.ctx.restore();
    }
    this.ctx.restore();
  }

  // Versión reducida de una imagen para el tamaño con que se ve ahora en pantalla. Dibujar el original
  // (miles de píxeles) para verlo pequeño obliga a reducirlo, y a veces a descodificarlo, en cada fotograma:
  // con cientos de imágenes eso da tirones al moverse. Las versiones se preparan aparte (createImageBitmap)
  // a la mitad, la cuarta parte… del original. Mientras no está lista se usa otra ya hecha o, si no hay
  // ninguna, null (quien llama pinta un hueco). srcW/srcH: la parte del original que se dibuja.
  getScaledImage(img, srcW, srcH, destW, destH) {
    const nw = img.naturalWidth, nh = img.naturalHeight;
    if (this.isExporting || !nw || !nh || typeof createImageBitmap !== 'function') return img;
    if (!this.imageLevelCache) this.imageLevelCache = new WeakMap();
    let levels = this.imageLevelCache.get(img);
    if (!levels) { levels = new Map(); this.imageLevelCache.set(img, levels); }
    const dpr = window.devicePixelRatio || 1;
    const ratio = Math.max((destW * this.camera.zoom * dpr) / srcW, (destH * this.camera.zoom * dpr) / srcH);

    // Se ve a más de la mitad del original: el original, pero solo cuando ya está descodificado aparte
    // (img.decode); si no, dibujarlo lo descodificaría en el hilo principal y la vista se congelaría
    if (!(ratio < 0.5)) {
      if (img.__fullDecoded) return img;
      if (!img.__decodeRequested) {
        img.__decodeRequested = true;
        const done = () => { img.__fullDecoded = true; this.render(); };
        (img.decode ? img.decode() : Promise.resolve()).then(done, done);
      }
      return this.pickReadyImageLevel(levels, 0);
    }

    const level = Math.min(10, Math.floor(Math.log2(1 / ratio)));
    const ready = levels.get(level);
    if (ready && ready !== 'pending') return ready;
    if (!ready) {
      levels.set(level, 'pending');
      this.queueImageLevel(img, levels, level);
    }
    return this.pickReadyImageLevel(levels, level);
  }

  // La versión ya preparada más parecida a la que se quiere (mejor de más calidad que de menos)
  pickReadyImageLevel(levels, level) {
    let best = null, bestScore = Infinity;
    levels.forEach((v, k) => {
      if (v === 'pending') return;
      const score = k < level ? (level - k) : (k - level) + 0.5;
      if (score < bestScore) { best = v; bestScore = score; }
    });
    return best;
  }

  // Cola de versiones reducidas: pocas a la vez y primero las últimas pedidas (lo que está en pantalla)
  queueImageLevel(img, levels, level) {
    if (!this.imageLevelQueue) { this.imageLevelQueue = []; this.imageLevelRunning = 0; }
    this.imageLevelQueue.push({ img, levels, level });
    this.pumpImageLevelQueue();
  }

  pumpImageLevelQueue() {
    while (this.imageLevelRunning < 3 && this.imageLevelQueue.length) {
      const job = this.imageLevelQueue.pop();
      this.imageLevelRunning++;
      this.buildImageLevel(job.img, job.level).then(bmp => {
        job.levels.set(job.level, bmp);
        // Como mucho tres versiones por imagen: se suelta la más alejada de la que se acaba de hacer
        const doneLevels = [...job.levels.entries()].filter(([, v]) => v !== 'pending' && v !== job.img);
        if (doneLevels.length > 3) {
          const [farK, farV] = doneLevels.sort((a, b) => Math.abs(b[0] - job.level) - Math.abs(a[0] - job.level))[0];
          job.levels.delete(farK);
          try { farV.close(); } catch (e) { }
        }
        this.render();
      }).catch(() => {
        job.levels.set(job.level, job.img);
      }).finally(() => {
        this.imageLevelRunning--;
        this.pumpImageLevelQueue();
      });
    }
  }

  // Lee el archivo y lo descodifica ya reducido. Con un Blob, el navegador lo hace fuera del hilo principal;
  // a partir de la imagen ya cargada lo haría en él (era lo que congelaba el zoom con muchas imágenes).
  async buildImageLevel(img, level) {
    const w = Math.max(1, Math.round(img.naturalWidth / 2 ** level));
    const h = Math.max(1, Math.round(img.naturalHeight / 2 ** level));
    const opts = { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' };
    try {
      const blob = await this.readImageBlob(img.currentSrc || img.src);
      if (blob) return await createImageBitmap(blob, opts);
    } catch (e) { }
    return createImageBitmap(img, opts);
  }

  async readImageBlob(url) {
    if (!url) return null;
    if (url.startsWith('file:')) {
      const req = window.require;
      if (typeof req !== 'function') return null;
      const filePath = req('url').fileURLToPath(url);
      const buf = await req('fs').promises.readFile(filePath);
      return new Blob([buf]);
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.blob();
  }

  // Hueco discreto mientras se prepara la versión reducida de una imagen
  drawImagePlaceholder(x, y, w, h) {
    this.ctx.fillStyle = this.isDarkMode ? '#1a1f27' : '#e9ecf1';
    this.ctx.fillRect(x, y, w, h);
  }

  drawImage(it) {
    if (!it.src) return;
    if (!it.imgElement || typeof it.imgElement.getAttribute !== 'function' || it.imgElement.getAttribute('data-src') !== it.src) {
      it.imgElement = new Image();
      it.imgElement.setAttribute('data-src', it.src);
      it.imgElement.onload = () => this.render();
      it.imgElement.onerror = () => console.warn('No se pudo cargar la imagen local:', it.src);
      it.imgElement.src = this.resolveImageSrc(it.src);
      return;
    }
    if (it.imgElement && it.imgElement.complete && it.imgElement.naturalWidth > 0) {
      const img = it.imgElement;
      const source = this.getScaledImage(img, img.naturalWidth, img.naturalHeight, it.width, it.height);
      if (source) this.ctx.drawImage(source, it.x, it.y, it.width, it.height);
      else this.drawImagePlaceholder(it.x, it.y, it.width, it.height);
      if (it.url) {
        this.ctx.save();
        const badgeSize = Math.max(16, Math.min(24, 20 / this.camera.zoom));
        const pad = 6 / this.camera.zoom;
        const bx = it.x + it.width - badgeSize - pad;
        const by = it.y + pad;
        if (this.isDarkMode) {
          this.ctx.fillStyle = 'rgba(24, 27, 32, 0.9)';
          this.ctx.strokeStyle = '#3b82f6';
          this.ctx.lineWidth = 1.5 / this.camera.zoom;
          this.ctx.beginPath();
          this.roundRect(this.ctx, bx, by, badgeSize, badgeSize, 4 / this.camera.zoom);
          this.ctx.fill();
          this.ctx.stroke();

          this.ctx.fillStyle = '#60a5fa';
          this.ctx.font = `bold ${Math.round(badgeSize * 0.6)}px sans-serif`;
          this.ctx.textAlign = 'center';
          this.ctx.textBaseline = 'middle';
          this.ctx.fillText('↗', bx + badgeSize / 2, by + badgeSize / 2);
        } else {
          this.ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
          this.ctx.strokeStyle = '#93c5fd';
          this.ctx.lineWidth = 1.5 / this.camera.zoom;
          this.ctx.beginPath();
          this.roundRect(this.ctx, bx, by, badgeSize, badgeSize, 4 / this.camera.zoom);
          this.ctx.fill();
          this.ctx.stroke();

          this.ctx.fillStyle = '#2563eb';
          this.ctx.font = `bold ${Math.round(badgeSize * 0.6)}px sans-serif`;
          this.ctx.textAlign = 'center';
          this.ctx.textBaseline = 'middle';
          this.ctx.fillText('↗', bx + badgeSize / 2, by + badgeSize / 2);
        }
        this.ctx.restore();
      }
    }
  }

  drawComment(it) {
    this.ctx.save();
    const x = it.x;
    const y = it.y;
    const r = 16;
    const isResolved = it.resolved;
    const isSelected = this.selectedItemIds.has(it.id);
    const bg = isResolved ? '#10b981' : '#f59e0b'; // Verde o Naranja

    this.setSoftShadow('rgba(0, 0, 0, 0.25)', 6, 2);

    // Pin circular con cola estilo burbuja de conversación
    this.ctx.fillStyle = bg;
    this.ctx.beginPath();
    this.ctx.arc(x, y, r, 0, Math.PI * 2);
    this.ctx.fill();

    // Pequeño pico inferior de la burbuja
    this.ctx.beginPath();
    this.ctx.moveTo(x - 5, y + 13);
    this.ctx.lineTo(x - 13, y + 22);
    this.ctx.lineTo(x + 3, y + 15);
    this.ctx.closePath();
    this.ctx.fill();

    // Borde blanco nítido (o azul si está seleccionado)
    this.ctx.shadowColor = 'transparent';
    this.ctx.strokeStyle = isSelected ? '#4262ff' : '#ffffff';
    this.ctx.lineWidth = isSelected ? 2.5 : 2;
    this.ctx.beginPath();
    this.ctx.arc(x, y, r, 0, Math.PI * 2);
    this.ctx.stroke();

    // Icono interior
    this.ctx.fillStyle = '#ffffff';
    if (isResolved) {
      this.ctx.font = 'bold 13px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('✓', x, y);
    } else {
      this.ctx.font = 'bold 12px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('💬', x, y);
    }

    this.ctx.restore();
  }

  drawSmartGuides() {
    if (!this.activeGuides || this.activeGuides.length === 0) return;
    this.ctx.save();
    this.ctx.strokeStyle = '#ff007a'; // Magenta guía
    this.ctx.lineWidth = 1.2 / this.camera.zoom;
    this.ctx.setLineDash([5 / this.camera.zoom, 4 / this.camera.zoom]);

    this.activeGuides.forEach(g => {
      this.ctx.beginPath();
      if (g.type === 'v') {
        this.ctx.moveTo(g.x, g.y1);
        this.ctx.lineTo(g.x, g.y2);
      } else if (g.type === 'h') {
        this.ctx.moveTo(g.x1, g.y);
        this.ctx.lineTo(g.x2, g.y);
      }
      this.ctx.stroke();
    });

    this.ctx.restore();
  }

  drawSelectionOutline() {
    if (this.selectedItemIds.size === 0) return;

    this.items.filter(it => this.selectedItemIds.has(it.id)).forEach(it => {
      if (it.type === 'pen' || it.type === 'connector' || it.type === 'comment') return;
      this.ctx.save();
      const z = this.camera.zoom;

      // Rectángulo delimitador exterior con color azul
      this.ctx.strokeStyle = '#4262ff';
      this.ctx.lineWidth = 1.5 / z;
      const pad = 3 / z;
      this.ctx.strokeRect(it.x - pad, it.y - pad, it.width + pad * 2, it.height + pad * 2);

      // Renderizado de los controladores (solo si hay un único elemento seleccionado)
      if (this.selectedItemIds.size === 1) {
        const x = it.x;
        const y = it.y;
        const w = it.width;
        const h = it.height;
        const cornerRadius = 5 / z;
        const pillHalfW = 6 / z;
        const pillHalfH = 2.5 / z;

        // 1. Controladores de las 4 esquinas para agrandar y empequeñecer (círculos blancos con borde azul)
        const corners = [
          { x: x, y: y },
          { x: x + w, y: y },
          { x: x + w, y: y + h },
          { x: x, y: y + h }
        ];
        this.ctx.fillStyle = '#ffffff';
        this.ctx.strokeStyle = '#4262ff';
        this.ctx.lineWidth = 1.5 / z;
        corners.forEach(c => {
          this.ctx.beginPath();
          this.ctx.arc(c.x, c.y, cornerRadius, 0, Math.PI * 2);
          this.ctx.fill();
          this.ctx.stroke();
        });

        // 2. Pastillas en los ejes de los 4 lados para redimensionar tirando de los bordes
        // Ejes Norte y Sur (pastillas horizontales)
        this.ctx.beginPath();
        this.roundRect(this.ctx, x + w / 2 - pillHalfW, y - pillHalfH, pillHalfW * 2, pillHalfH * 2, 2 / z);
        this.roundRect(this.ctx, x + w / 2 - pillHalfW, y + h - pillHalfH, pillHalfW * 2, pillHalfH * 2, 2 / z);
        this.ctx.fill();
        this.ctx.stroke();

        // Ejes Este y Oeste (pastillas verticales)
        this.ctx.beginPath();
        this.roundRect(this.ctx, x - pillHalfH, y + h / 2 - pillHalfW, pillHalfH * 2, pillHalfW * 2, 2 / z);
        this.roundRect(this.ctx, x + w - pillHalfH, y + h / 2 - pillHalfW, pillHalfH * 2, pillHalfW * 2, 2 / z);
        this.ctx.fill();
        this.ctx.stroke();

        // 3. Controladores circulares de conexión en el medio de los 4 lados para tirar flechas (Connector Ports)
        const ports = this.getConnectorPorts(it);
        const portRadius = 5.5 / z;
        ports.forEach(p => {
          const isHovered = this.hoveredConnectorPort && this.hoveredConnectorPort.port.name === p.name;
          const r = isHovered ? 7.5 / z : portRadius;

          // Halo brillante en hover
          if (isHovered) {
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, r + 3.5 / z, 0, Math.PI * 2);
            this.ctx.fillStyle = 'rgba(66, 98, 255, 0.25)';
            this.ctx.fill();
          }

          // Círculo azul exterior
          this.ctx.beginPath();
          this.ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          this.ctx.fillStyle = '#4262ff';
          this.ctx.fill();
          this.ctx.strokeStyle = '#ffffff';
          this.ctx.lineWidth = 1.5 / z;
          this.ctx.stroke();

          // Punto blanco central
          this.ctx.beginPath();
          this.ctx.arc(p.x, p.y, 2.2 / z, 0, Math.PI * 2);
          this.ctx.fillStyle = '#ffffff';
          this.ctx.fill();
        });
      }

      // 4. Realce visual en el puerto objetivo cuando se está arrastrando una flecha
      if (this.isConnectingFromPort && this.hoveredSnapPort) {
        const sp = this.hoveredSnapPort.port;
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sp.x, sp.y, 10 / z, 0, Math.PI * 2);
        this.ctx.fillStyle = 'rgba(66, 98, 255, 0.35)';
        this.ctx.fill();
        this.ctx.beginPath();
        this.ctx.arc(sp.x, sp.y, 6.5 / z, 0, Math.PI * 2);
        this.ctx.fillStyle = '#4262ff';
        this.ctx.fill();
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.lineWidth = 2 / z;
        this.ctx.stroke();
        this.ctx.restore();
      }
      this.ctx.restore();
    });
  }

  drawMarquee() {
    if (!this.isSelectingMarquee || !this.marqueeBox) return;
    const minX = Math.min(this.marqueeBox.startX, this.marqueeBox.currentX);
    const maxX = Math.max(this.marqueeBox.startX, this.marqueeBox.currentX);
    const minY = Math.min(this.marqueeBox.startY, this.marqueeBox.currentY);
    const maxY = Math.max(this.marqueeBox.startY, this.marqueeBox.currentY);
    if (maxX - minX < 2 && maxY - minY < 2) return;

    this.ctx.save();
    if (this.isMarqueeDeselect) {
      this.ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
      this.ctx.strokeStyle = '#ef4444';
      this.ctx.lineWidth = 1.5 / this.camera.zoom;
      this.ctx.setLineDash([5 / this.camera.zoom, 4 / this.camera.zoom]);
    } else {
      this.ctx.fillStyle = 'rgba(66, 98, 255, 0.08)';
      this.ctx.strokeStyle = '#4262ff';
      this.ctx.lineWidth = 1 / this.camera.zoom;
    }
    this.ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    this.ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
    this.ctx.restore();
  }

  drawDevCoordsMarquee() {
    if (!this.isSelectingDevCoords || !this.devCoordsBox) return;
    const minX = Math.min(this.devCoordsBox.startX, this.devCoordsBox.currentX);
    const maxX = Math.max(this.devCoordsBox.startX, this.devCoordsBox.currentX);
    const minY = Math.min(this.devCoordsBox.startY, this.devCoordsBox.currentY);
    const maxY = Math.max(this.devCoordsBox.startY, this.devCoordsBox.currentY);
    const w = Math.round(maxX - minX);
    const h = Math.round(maxY - minY);
    if (w < 2 && h < 2) return;

    this.ctx.save();
    const z = this.camera.zoom;

    // Relleno cian/azul translúcido
    this.ctx.fillStyle = 'rgba(2, 132, 199, 0.14)';
    this.ctx.fillRect(minX, minY, w, h);

    // Borde brillante con guiones tipo selección
    this.ctx.strokeStyle = '#0284c7';
    this.ctx.lineWidth = Math.max(1.5, 2 / z);
    this.ctx.setLineDash([6 / z, 4 / z]);
    this.ctx.strokeRect(minX, minY, w, h);

    // Esquinas resaltadas
    this.ctx.setLineDash([]);
    this.ctx.fillStyle = '#38bdf8';
    const cSize = Math.max(4, 5 / z);
    this.ctx.fillRect(minX - cSize / 2, minY - cSize / 2, cSize, cSize);
    this.ctx.fillRect(maxX - cSize / 2, minY - cSize / 2, cSize, cSize);
    this.ctx.fillRect(minX - cSize / 2, maxY - cSize / 2, cSize, cSize);
    this.ctx.fillRect(maxX - cSize / 2, maxY - cSize / 2, cSize, cSize);

    // Etiqueta flotante con coordenadas y dimensiones en tiempo real
    const fontSize = Math.max(11, Math.min(18, Math.round(12 / Math.sqrt(z))));
    this.ctx.font = `600 ${fontSize}px "Fira Code", monospace`;
    const labelText = `X: ${Math.round(minX)}  Y: ${Math.round(minY)}  [${w} × ${h}px]`;
    const padX = 8 / z;
    const padY = 5 / z;
    const textW = this.ctx.measureText(labelText).width;
    const badgeW = textW + padX * 2;
    const badgeH = fontSize + padY * 2;
    const badgeX = minX;
    const badgeY = minY - badgeH - (4 / z);

    this.ctx.fillStyle = this.isDarkMode ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)';
    this.ctx.strokeStyle = '#0284c7';
    this.ctx.lineWidth = 1.2 / z;
    this.ctx.beginPath();
    this.roundRect(this.ctx, badgeX, badgeY, badgeW, badgeH, 4 / z);
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.fillStyle = this.isDarkMode ? '#38bdf8' : '#0369a1';
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(labelText, badgeX + padX, badgeY + badgeH / 2);

    this.ctx.restore();
  }

  roundRect(ctx, x, y, width, height, radius) {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }

  // Altura que necesita un texto o nota para mostrar todo su contenido (mismo ajuste de líneas que drawText)
  measureTextItemHeight(it) {
    if (!it) return 0;
    const ctx = this.ctx;
    ctx.save();
    const hasFill = Boolean(it.fillColor && it.fillColor !== 'transparent') || it.type === 'sticky_note';
    const fontSize = it.fontSize || 15;
    const fontFamily = it.fontFamily || 'OpenSans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const isBold = it.isBold !== undefined ? it.isBold : (hasFill || fontSize >= 24);
    ctx.font = `${it.isItalic ? 'italic ' : ''}${isBold ? '700 ' : '400 '}${fontSize}px ${fontFamily}`;
    const padX = hasFill ? 14 : 0;
    const padY = hasFill ? 10 : 0;
    const maxWidth = Math.max(20, (it.width || 400) - padX * 2);
    let lineCount = 0;
    String(it.text || '').split('\n').forEach(para => {
      if (!para.trim()) {
        lineCount++;
        return;
      }
      const words = para.split(' ');
      let current = words[0] || '';
      for (let i = 1; i < words.length; i++) {
        if (ctx.measureText(current + ' ' + words[i]).width < maxWidth) {
          current += ' ' + words[i];
        } else {
          lineCount++;
          current = words[i];
        }
      }
      lineCount++;
    });
    ctx.restore();
    return Math.ceil(lineCount * Math.round(fontSize * 1.35) + padY * 2 + 8);
  }

  wrapText(ctx, text, x, y, maxWidth, lineHeight, align = 'center', maxLines = 0) {
    if (!text) return 0;
    const renderLines = this.getWrappedLines(ctx, text, maxWidth, maxLines);

    let startY = y;
    if (align === 'center' || align === 'middle') {
      startY = y - ((renderLines.length - 1) * lineHeight) / 2;
    }

    // Letra de menos de 4 px en pantalla (vista alejada): nadie la lee y dibujar sus letras es lo más caro
    // del fotograma. Cada línea se pinta como una barrita del mismo color y largo.
    const fontPx = this.getContextFontPx(ctx);
    const screenPx = fontPx * Math.abs(ctx.getTransform().a);
    if (!this.isExporting && screenPx < 4) {
      this.drawGreekedLines(ctx, renderLines, x, startY, lineHeight, fontPx);
      return renderLines.length;
    }

    renderLines.forEach((line, idx) => {
      ctx.fillText(line, x, startY + idx * lineHeight);
    });

    return renderLines.length;
  }

  getContextFontPx(ctx) {
    const font = ctx.font;
    if (this.lastFontString === font) return this.lastFontPx;
    const m = /(\d+(?:\.\d+)?)px/.exec(font);
    this.lastFontString = font;
    this.lastFontPx = m ? parseFloat(m[1]) : 16;
    return this.lastFontPx;
  }

  drawGreekedLines(ctx, lines, x, startY, lineHeight, fontPx) {
    if (!lines.widths) lines.widths = lines.map(l => (l ? ctx.measureText(l).width : 0));
    const barH = Math.max(fontPx * 0.42, 0.5);
    // Desplazamiento vertical de la barra según la línea base con que se iba a escribir
    const base = ctx.textBaseline;
    const dy = base === 'top' || base === 'hanging' ? fontPx * 0.32 : base === 'middle' ? -barH / 2 : -fontPx * 0.5;
    const align = ctx.textAlign;
    ctx.save();
    ctx.globalAlpha *= 0.55;
    lines.forEach((line, idx) => {
      const w = lines.widths[idx];
      if (!w) return;
      const left = align === 'center' ? x - w / 2 : (align === 'right' || align === 'end') ? x - w : x;
      ctx.fillRect(left, startY + idx * lineHeight + dy, w, barH);
    });
    ctx.restore();
  }

  // Cortes de línea de un texto con la fuente actual del contexto. Medir palabra a palabra es caro y se
  // repetía en cada fotograma para cada texto visible: se guarda por fuente, ancho y texto.
  getWrappedLines(ctx, text, maxWidth, maxLines = 0) {
    if (!this.wrapCache) this.wrapCache = new Map();
    const key = `${ctx.font}|${Math.round(maxWidth * 100)}|${maxLines}|${text}`;
    const cached = this.wrapCache.get(key);
    if (cached) return cached;
    const lines = this.computeWrappedLines(ctx, text, maxWidth, maxLines);
    if (this.wrapCache.size > 5000) this.wrapCache.clear();
    this.wrapCache.set(key, lines);
    return lines;
  }

  computeWrappedLines(ctx, text, maxWidth, maxLines) {
    const paragraphs = String(text).split('\n');
    const lines = [];

    for (const para of paragraphs) {
      if (!para.trim()) {
        lines.push('');
        continue;
      }
      const words = para.split(' ');
      let currentLine = words[0] || '';
      for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const width = ctx.measureText(currentLine + ' ' + word).width;
        if (width < maxWidth) {
          currentLine += ' ' + word;
        } else {
          lines.push(currentLine);
          currentLine = word;
        }
      }
      lines.push(currentLine);
    }

    let renderLines = lines;
    if (maxLines > 0 && lines.length > maxLines) {
      renderLines = lines.slice(0, maxLines);
      let lastLine = renderLines[maxLines - 1];
      while (ctx.measureText(lastLine + '...').width > maxWidth && lastLine.length > 3) {
        lastLine = lastLine.slice(0, -1);
      }
      renderLines[maxLines - 1] = lastLine + '...';
    }
    return renderLines;
  }

  drawFreshnessOverlay(it) {
    if (!it || typeof it.x !== 'number' || typeof it.y !== 'number') return;
    const info = this.getItemFreshnessInfo(it);
    const x = it.x;
    const y = it.y;
    const w = it.width || 100;
    const h = it.height || 40;

    this.ctx.save();
    // Contorno coloreado según antigüedad
    const lineWidth = Math.max(2, 2.5 / Math.max(0.25, Math.min(2, this.camera.zoom)));
    this.ctx.strokeStyle = info.color;
    this.ctx.lineWidth = lineWidth;
    // Trazo nuevo: sin beginPath se volvían a pintar los puntos de la cuadrícula y los contornos anteriores
    this.ctx.beginPath();
    this.roundRect(this.ctx, x - 2, y - 2, w + 4, h + 4, 8);
    this.ctx.stroke();

    // Si el zoom permite leer etiquetas o el objeto es suficientemente grande, dibujar píldora de fecha arriba a la derecha
    if (this.camera.zoom >= 0.18) {
      const badgeScale = Math.max(0.65, Math.min(1.4, 1 / Math.sqrt(this.camera.zoom)));
      const fontSize = Math.round(11 * badgeScale);
      this.ctx.font = `600 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const labelText = info.isReviewed
        ? `Revisado ${info.reviewRelativeText.toLowerCase()} · ${info.formattedDate}`
        : `${info.relativeText} · ${info.formattedDate}`;
      const textWidth = this.ctx.measureText(labelText).width;
      const padX = 8 * badgeScale;
      const dotR = 3.5 * badgeScale;
      const badgeW = textWidth + padX * 2 + dotR * 2 + 5 * badgeScale;
      const badgeH = 20 * badgeScale;
      const bx = x + w - badgeW;
      const by = y - badgeH - 4 * badgeScale;

      this.ctx.fillStyle = this.isDarkMode ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)';
      this.ctx.strokeStyle = info.color;
      this.ctx.lineWidth = Math.max(1, 1.2 * badgeScale);
      this.ctx.beginPath();
      this.roundRect(this.ctx, bx, by, badgeW, badgeH, 6 * badgeScale);
      this.ctx.fill();
      this.ctx.stroke();

      // Punto de color de frescura
      this.ctx.beginPath();
      this.ctx.fillStyle = info.color;
      this.ctx.arc(bx + padX + dotR, by + badgeH / 2, dotR, 0, Math.PI * 2);
      this.ctx.fill();

      // Texto de fecha
      this.ctx.fillStyle = this.isDarkMode ? '#f1f5f9' : '#1e293b';
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(labelText, bx + padX + dotR * 2 + 5 * badgeScale, by + badgeH / 2 + 0.5);
    }
    this.ctx.restore();
  }

  // Eliminar seleccionados
  deleteSelected() {
    if (this.selectedItemIds.size === 0) return;
    this.saveSnapshot();
    this.items = this.items.filter(it => !this.selectedItemIds.has(it.id));
    this.selectedItemIds.clear();
    if (this.onSelectionChange) this.onSelectionChange([]);
    if (this.onBoardModified) this.onBoardModified();
    this.render();
  }

  // Duplicar seleccionados
  duplicateSelected() {
    if (this.selectedItemIds.size === 0) return;
    this.saveSnapshot();
    const newItems = [];
    const nowIso = new Date().toISOString();
    // Las copias van delante de todo, conservando su orden relativo
    let topZ = this.getTopZIndex();
    this.getSortedItemsForRender(false).forEach(it => {
      if (this.selectedItemIds.has(it.id)) {
        const copy = JSON.parse(JSON.stringify(it));
        copy.id = it.type + '_' + Date.now() + Math.random().toString(36).substr(2, 4);
        delete copy.sharedId; delete copy.sharedRev; // la copia de un marco compartido es un marco normal
        copy.createdAt = nowIso;
        copy.updatedAt = nowIso;
        copy.x += 30;
        copy.y += 30;
        copy.zIndex = topZ++;
        newItems.push(copy);
      }
    });
    this.items.push(...newItems);
    this.selectedItemIds.clear();
    newItems.forEach(copy => this.selectedItemIds.add(copy.id));
    if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
    if (this.onBoardModified) this.onBoardModified();
    this.render();
  }

  extractYouTubeVideoId(url) {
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

  extractDomain(url) {
    if (!url) return 'ENLACE';
    try {
      return new URL(url).hostname.replace(/^www\./, '').toUpperCase();
    } catch (e) {
      return 'ENLACE';
    }
  }

  extractTitle(url) {
    if (!url) return '';
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '').toUpperCase();
      if (host.includes('YOUTUBE')) {
        const m = u.pathname.match(/@([^\/\?]+)/) || u.pathname.match(/\/(?:c|user|channel)\/([^\/\?]+)/);
        if (m) return m[1].startsWith('@') ? m[1] : '@' + m[1];
        const v = u.searchParams.get('v');
        if (v) return 'Video: ' + v;
        return 'YouTube';
      }
      if (host.includes('GITHUB')) {
        const parts = u.pathname.split('/').filter(Boolean);
        return parts.length > 0 ? parts.join('/') : 'GitHub';
      }
      const pathClean = decodeURIComponent(u.pathname.replace(/^\/|\/$/g, ''));
      if (pathClean) {
        const parts = pathClean.split('/');
        let name = parts[parts.length - 1].replace(/[-_]/g, ' ');
        return name.charAt(0).toUpperCase() + name.slice(1);
      }
      const parts = host.split('.');
      return parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    } catch (e) {
      return url;
    }
  }

  // Mover elementos seleccionados (simple o múltiple) con soporte para marcos, hijos, trazos y conectores
  moveSelected(dx, dy, saveHistory = true) {
    if (this.selectedItemIds.size === 0 || (dx === 0 && dy === 0)) return;
    if (saveHistory) {
      this.saveSnapshot();
    }
    const moveItemIds = new Set(this.selectedItemIds);
    this.items.forEach(it => {
      if (this.selectedItemIds.has(it.id) && it.type === 'frame') {
        const frame = it;
        this.items.forEach(child => {
          if (child.id !== frame.id && (child.parentId === frame.id || this.isItemInsideFrame(child, frame))) {
            moveItemIds.add(child.id);
          }
        });
      }
    });

    this.items.forEach(it => {
      if (moveItemIds.has(it.id)) {
        if (it.type === 'pen') {
          it.points.forEach(p => { p.x += dx; p.y += dy; });
        } else if (it.type === 'connector') {
          it.start.x += dx; it.start.y += dy;
          it.end.x += dx; it.end.y += dy;
        } else {
          it.x += dx;
          it.y += dy;
          this.updateConnectedLinesForItem(it);
        }
      }
    });

    this.render();
    if (this.onCameraChange) this.onCameraChange();
    if (this.onBoardModified) this.onBoardModified();
  }

  selectAll() {
    this.selectedItemIds.clear();
    this.items.forEach(it => this.selectedItemIds.add(it.id));
    if (this.onSelectionChange) this.onSelectionChange(Array.from(this.selectedItemIds));
    this.render();
  }
}
