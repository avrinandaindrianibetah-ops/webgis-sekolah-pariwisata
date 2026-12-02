/**
 * js/map-core.js
 * Mesin peta Leaflet tunggal (Single Persistent Map) untuk Halaman 1 & Halaman 3:
 * - 5 Basemap 100% bebas API key & bebas watermark (OSM, Google Streets, Satellite Hybrid, Terrain, & Dark Kartografis terisolasi)
 * - ResizeObserver otomatis + invalidateSize agar tidak pernah muncul area kosong abu-abu
 * - Marker Clustering, popup anti-XSS, geolocation, fullscreen, reset view, & legenda dapat dilipat
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';

export function escapeHTML(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validasi URL ketat: hanya mengizinkan protokol http:// atau https://.
 */
export function sanitizeHttpUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch (_err) {
    return '';
  }
  return '';
}

export function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return '-';
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m`;
  return `${distanceKm.toFixed(2)} km`;
}

export function estimateRouteMeta(distanceKm) {
  const speed = CONFIG.ROUTING?.ISLAND_SPEED_KMH || 30;
  const threshold = CONFIG.ROUTING?.CROSS_ISLAND_THRESHOLD_KM || 15;
  const isCrossIsland = distanceKm > threshold;
  const totalMinutes = Math.max(1, Math.round((distanceKm / speed) * 60));

  let durationText;
  if (totalMinutes < 60) {
    durationText = `±${totalMinutes} mnt`;
  } else {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    durationText = mins > 0 ? `±${hours} jam ${mins} mnt` : `±${hours} jam`;
  }

  return {
    distanceText: formatDistance(distanceKm),
    durationText,
    isCrossIsland,
    notice: isCrossIsland ? 'Berada di luar pulau / memerlukan rute penyeberangan' : '',
  };
}

export function buildGoogleMapsRouteUrl(destLat, destLng, origin = null) {
  const dest = encodeURIComponent(`${destLat},${destLng}`);
  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    const orig = encodeURIComponent(`${origin.lat},${origin.lng}`);
    return `https://www.google.com/maps/dir/?api=1&origin=${orig}&destination=${dest}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

export function buildPopupHTML(feature, originPoint = null) {
  const p = feature.properties || {};
  const kategori = normalizeKategori(p.KATEGORI);
  const isSekolah = kategori === 'Sekolah';
  const coords = feature.geometry?.coordinates || [0, 0];
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);

  const id = escapeHTML(p.ID || '');
  const nama = escapeHTML(p.NAMA_OBJEK || 'Tanpa Nama');
  const subKat = escapeHTML(p.SUB_KAT || '-');
  const alamat = escapeHTML(p.ALAMAT || '-');
  const desa = escapeHTML(p.DESA_KEL || '-');
  const kecamatan = escapeHTML(normalizeKecamatan(p.KECAMATAN));
  const kabupaten = escapeHTML(p.KABUPATEN || 'Kepulauan Siau Tagulandang Biaro');
  const sumber = escapeHTML(p.Sumber || '-');
  const tahun = escapeHTML(p.TAHUN || '-');
  const coordText = Number.isFinite(lat) && Number.isFinite(lng)
    ? `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    : '-';

  const routeUrl = buildGoogleMapsRouteUrl(lat, lng, originPoint);

  let routeInfoRow = '';
  if (originPoint && typeof window.turf !== 'undefined' && Number.isFinite(lat) && Number.isFinite(lng)) {
    const distKm = window.turf.distance(
      window.turf.point([originPoint.lng, originPoint.lat]),
      window.turf.point([lng, lat]),
      { units: 'kilometers' }
    );
    const meta = estimateRouteMeta(distKm);
    const noticeHtml = meta.isCrossIsland
      ? `<div class="popup-cross-island">${escapeHTML(meta.notice)}</div>`
      : '';
    routeInfoRow = `
      <div class="popup-route-strip tabular">
        <div><strong>Jarak Lurus:</strong> ${escapeHTML(meta.distanceText)} &bull; <strong>Estimasi:</strong> ${escapeHTML(meta.durationText)}</div>
        ${noticeHtml}
      </div>
    `;
  }

  return `
    <div class="popup-card">
      <div class="popup-header ${isSekolah ? 'sekolah' : 'pariwisata'}">
        <div class="popup-badges">
          <span class="popup-badge"><span class="dot ${isSekolah ? 'dot-sekolah' : 'dot-pariwisata'}"></span> ${escapeHTML(kategori)}</span>
          <span class="popup-badge">${subKat}</span>
          <span class="popup-id-code mono-text">${id}</span>
        </div>
        <div class="popup-title">${nama}</div>
      </div>
      <div class="popup-body">
        <div class="popup-meta-row">
          <span class="popup-meta-label">Alamat</span>
          <span class="popup-meta-value">${alamat}</span>
        </div>
        <div class="popup-meta-row">
          <span class="popup-meta-label">Desa / Kel.</span>
          <span class="popup-meta-value">${desa}</span>
        </div>
        <div class="popup-meta-row">
          <span class="popup-meta-label">Kecamatan</span>
          <span class="popup-meta-value">${kecamatan}</span>
        </div>
        <div class="popup-meta-row">
          <span class="popup-meta-label">Kabupaten</span>
          <span class="popup-meta-value">${kabupaten}</span>
        </div>
        <div class="popup-meta-row">
          <span class="popup-meta-label">Koordinat</span>
          <span class="popup-meta-value mono-text tabular">${coordText}</span>
        </div>
        <div class="popup-meta-row">
          <span class="popup-meta-label">Sumber</span>
          <span class="popup-meta-value">${sumber} (${tahun})</span>
        </div>
        ${routeInfoRow}
      </div>
      <div class="popup-actions">
        <button type="button" class="popup-btn popup-btn-detail" data-detail-id="${id}">
          Lihat Detail
        </button>
        <button type="button" class="popup-btn popup-btn-buffer" data-buffer-id="${id}">
          Analisis Buffer
        </button>
        <a href="${routeUrl}" target="_blank" rel="noopener noreferrer" class="popup-btn popup-btn-route">
          Rute Maps &rarr;
        </a>
      </div>
    </div>
  `;
}

export function createMapCore(options = {}) {
  const {
    onBasemapChange = () => {},
    onBufferRequest = () => {},
    onDetailRequest = () => {},
    onGeolocationSuccess = () => {},
    onToast = () => {},
  } = options;

  const mapEl = document.getElementById('map');

  // 1. Inisialisasi Peta Leaflet (preferCanvas: true)
  const map = L.map('map', {
    center: CONFIG.MAP.CENTER,
    zoom: CONFIG.MAP.ZOOM,
    minZoom: CONFIG.MAP.MIN_ZOOM,
    maxZoom: CONFIG.MAP.MAX_ZOOM,
    zoomControl: false,
    preferCanvas: true,
    fadeAnimation: true,
    zoomAnimation: true,
  });

  L.control.zoom({ position: 'topright' }).addTo(map);

  // ResizeObserver agar kanvas peta selalu mengisi 100% viewport tanpa area abu-abu
  if (typeof window.ResizeObserver !== 'undefined' && mapEl) {
    let resizeFrame = null;
    const ro = new window.ResizeObserver(() => {
      if (resizeFrame) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        if (mapEl.offsetWidth > 0 && mapEl.offsetHeight > 0) {
          map.invalidateSize({ animate: false });
        }
      });
    });
    ro.observe(mapEl);
  }

  // 2. Multiple Basemap Layers (Single Source of Truth dari CONFIG.BASEMAPS)
  const buildTileLayer = (cfg) => {
    const opts = { ...cfg.options };
    if (Array.isArray(cfg.options?.subdomains)) {
      opts.subdomains = [...cfg.options.subdomains];
    }
    return L.tileLayer(cfg.url, opts);
  };

  const baseLayers = {};
  const basemapControlMap = {};
  Object.entries(CONFIG.BASEMAPS).forEach(([key, cfg]) => {
    const layer = buildTileLayer(cfg);
    layer.options.sitaroBasemapKey = key;
    baseLayers[key] = layer;
    basemapControlMap[cfg.label] = layer;
  });

  let currentBasemapKey = 'osm';
  let isSwitchingBasemap = false;
  baseLayers.osm.addTo(map);

  // 3. Layer Groups
  const kabupatenLayer = L.layerGroup().addTo(map);
  const kecamatanLayer = L.layerGroup().addTo(map);
  const objekHostLayer = L.layerGroup().addTo(map);
  const bufferLayer = L.layerGroup().addTo(map);
  const nearestLayer = L.layerGroup().addTo(map);
  const userLayer = L.layerGroup().addTo(map);

  const clusterGroup = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 48,
    spiderfyOnMaxZoom: true,
    disableClusteringAtZoom: 16,
    iconCreateFunction: (cluster) => {
      const children = cluster.getAllChildMarkers();
      let schoolCount = 0;
      let tourismCount = 0;
      children.forEach((m) => {
        if (m.options.sitaroCategory === 'Sekolah') schoolCount += 1;
        else tourismCount += 1;
      });

      let cls = 'sitaro-cluster-mixed';
      if (schoolCount > 0 && tourismCount === 0) cls = 'sitaro-cluster-sekolah';
      else if (tourismCount > 0 && schoolCount === 0) cls = 'sitaro-cluster-pariwisata';

      return L.divIcon({
        html: `<div class="sitaro-cluster-inner ${cls}">${cluster.getChildCount()}</div>`,
        className: 'sitaro-cluster',
        iconSize: [40, 40],
      });
    },
  });

  const plainLayerGroup = L.layerGroup();

  let clusteringEnabled = true;
  let currentFeatures = [];
  let defaultBounds = null;
  let userLocation = null;
  let referenceOrigin = null;
  let activeChoroplethLegend = null;
  let legendMinimized = window.matchMedia('(max-width: 768px)').matches;
  const markerIndex = new Map();
  const kecamatanBoundsIndex = new Map();

  // 4. Custom Right-Side Map Toolbar (Lokasi Saya, Reset View Sitaro, Fullscreen)
  // Ditempatkan di atas Layer Control agar tidak pernah terdorong saat Layer Control dibuka
  let locateBtnEl = null;
  let fullscreenBtnEl = null;

  const CustomToolbar = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const container = L.DomUtil.create('div', 'leaflet-bar leaflet-custom-toolbar');
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.disableScrollPropagation(container);

      locateBtnEl = L.DomUtil.create('button', 'map-tool-btn', container);
      locateBtnEl.type = 'button';
      locateBtnEl.id = 'map-locate-btn';
      locateBtnEl.title = 'Lokasi Saya (Geolocation)';
      locateBtnEl.setAttribute('aria-label', 'Lokasi Saya');
      locateBtnEl.innerHTML = '<i data-lucide="locate-fixed" class="icon-sm"></i>';
      locateBtnEl.addEventListener('click', () => locateUser());

      const fitBtn = L.DomUtil.create('button', 'map-tool-btn', container);
      fitBtn.type = 'button';
      fitBtn.id = 'map-reset-view-btn';
      fitBtn.title = 'Reset Tampilan Sitaro';
      fitBtn.setAttribute('aria-label', 'Reset Tampilan Sitaro');
      fitBtn.innerHTML = '<i data-lucide="scan" class="icon-sm"></i>';
      fitBtn.addEventListener('click', () => {
        fitDefaultBounds();
        onToast('Tampilan peta dikembalikan ke seluruh wilayah Sitaro.', 'info');
      });

      fullscreenBtnEl = L.DomUtil.create('button', 'map-tool-btn', container);
      fullscreenBtnEl.type = 'button';
      fullscreenBtnEl.id = 'map-fullscreen-btn';
      fullscreenBtnEl.title = 'Layar Penuh (Fullscreen)';
      fullscreenBtnEl.setAttribute('aria-label', 'Layar Penuh');
      fullscreenBtnEl.innerHTML = '<i data-lucide="maximize-2" class="icon-sm"></i>';
      fullscreenBtnEl.addEventListener('click', () => toggleFullscreen());

      return container;
    },
  });
  new CustomToolbar().addTo(map);

  // 5. Layer Control (collapsed: true agar sisi kanan peta tetap lega)
  const overlayControlMap = {
    'Objek Sekolah & Pariwisata': objekHostLayer,
    'Batas Kecamatan': kecamatanLayer,
    'Batas Kabupaten': kabupatenLayer,
    'Analisis Buffer': bufferLayer,
    'Analisis Jarak Terdekat': nearestLayer,
  };

  const layerControl = L.control.layers(basemapControlMap, overlayControlMap, {
    position: 'topright',
    collapsed: true,
  }).addTo(map);

  // Pastikan Layer Control otomatis menutup saat pengguna mengklik area peta
  map.on('click', () => {
    if (typeof layerControl.collapse === 'function') {
      layerControl.collapse();
    }
  });

  function clearResidualDarkLayerNodes(activeKey) {
    const mapContainer = map.getContainer();
    const tilePane = map.getPane('tilePane');
    mapContainer?.classList.remove('basemap-dark-layer');
    tilePane?.classList.remove('basemap-dark-layer');

    if (activeKey !== 'dark' && tilePane) {
      tilePane.querySelectorAll('.leaflet-layer.basemap-dark-layer').forEach((node) => {
        if (!baseLayers.dark || !map.hasLayer(baseLayers.dark) || node !== baseLayers.dark.getContainer()) {
          node.remove();
        }
      });
    }
  }

  function syncBasemapUI(activeKey) {
    currentBasemapKey = activeKey;
    const cfg = CONFIG.BASEMAPS[activeKey];
    const labelEl = document.getElementById('basemap-active-label');
    if (labelEl && cfg) {
      labelEl.textContent = cfg.shortLabel;
    }

    document.querySelectorAll('[data-basemap]').forEach((el) => {
      const isMatch = el.dataset.basemap === activeKey;
      el.classList.toggle('active', isMatch);
      el.setAttribute('aria-pressed', String(isMatch));
    });

    if (typeof layerControl._update === 'function') {
      layerControl._update();
    }

    onBasemapChange(activeKey);
  }

  map.on('baselayerchange', (e) => {
    if (isSwitchingBasemap) return;
    const foundKey = Object.keys(baseLayers).find((k) => baseLayers[k] === e.layer);
    if (!foundKey) return;

    isSwitchingBasemap = true;
    try {
      const extraTileLayers = [];
      map.eachLayer((layer) => {
        if (layer instanceof L.TileLayer && layer !== e.layer) {
          extraTileLayers.push(layer);
        }
      });
      extraTileLayers.forEach((layer) => {
        map.removeLayer(layer);
      });

      if (typeof e.layer.bringToBack === 'function') {
        e.layer.bringToBack();
      }
      const container = typeof e.layer.getContainer === 'function' ? e.layer.getContainer() : null;
      if (container) {
        container.classList.toggle('basemap-dark-layer', foundKey === 'dark');
      }
      clearResidualDarkLayerNodes(foundKey);
      syncBasemapUI(foundKey);
    } finally {
      isSwitchingBasemap = false;
    }
  });

  // 6. Collapsible Dynamic Legend Control (Bottom-Right)
  let legendEl = null;
  const legendControl = L.control({ position: 'bottomright' });
  legendControl.onAdd = () => {
    legendEl = L.DomUtil.create('div', 'legend');
    L.DomEvent.disableClickPropagation(legendEl);
    L.DomEvent.disableScrollPropagation(legendEl);
    renderLegendHTML(null);
    return legendEl;
  };
  legendControl.addTo(map);

  function renderLegendHTML(choroplethLegend) {
    activeChoroplethLegend = choroplethLegend || null;
    if (!legendEl) return;

    legendEl.classList.toggle('legend-minimized', legendMinimized);

    let choroplethSection = '';
    if (choroplethLegend && Array.isArray(choroplethLegend.ranges)) {
      const itemsHtml = choroplethLegend.ranges
        .map(
          (r) => `
            <div class="legend-item">
              <span class="legend-swatch" style="background-color: ${escapeHTML(r.color)};"></span>
              <span class="tabular">${escapeHTML(r.label)}</span>
            </div>
          `
        )
        .join('');

      choroplethSection = `
        <div class="legend-choropleth">
          <div class="legend-choropleth-title">${escapeHTML(choroplethLegend.title)}</div>
          ${itemsHtml}
        </div>
      `;
    }

    legendEl.innerHTML = `
      <div class="legend-header-row">
        <h4>Legenda Peta</h4>
        <button type="button" class="legend-toggle-btn" id="legend-toggle-btn" title="${legendMinimized ? 'Perluas Legenda' : 'Lipat Legenda'}" aria-label="${legendMinimized ? 'Perluas Legenda' : 'Lipat Legenda'}">
          ${legendMinimized ? '+' : '&minus;'}
        </button>
      </div>
      <div class="legend-content">
        <div class="legend-item">
          <span class="legend-dot" style="background-color: ${CONFIG.COLORS.SEKOLAH};"></span>
          <span>Fasilitas Sekolah</span>
        </div>
        <div class="legend-item">
          <span class="legend-dot" style="background-color: ${CONFIG.COLORS.PARIWISATA};"></span>
          <span>Objek Pariwisata</span>
        </div>
        <div class="legend-item">
          <span class="legend-line" style="border-top: 2px dashed #475569;"></span>
          <span>Batas Kecamatan</span>
        </div>
        <div class="legend-item">
          <span class="legend-line" style="background-color: #163A5F;"></span>
          <span>Batas Kabupaten</span>
        </div>
        ${choroplethSection}
      </div>
    `;

    legendEl.querySelector('#legend-toggle-btn')?.addEventListener('click', () => {
      legendMinimized = !legendMinimized;
      renderLegendHTML(activeChoroplethLegend);
    });
  }

  // 7. Delegasi Klik Tombol di Popup (Anti-XSS tanpa inline onclick)
  map.on('popupopen', (e) => {
    const popupNode = e.popup.getElement();
    if (!popupNode) return;
    popupNode.querySelector('[data-detail-id]')?.addEventListener('click', (ev) => {
      const featureId = ev.currentTarget.getAttribute('data-detail-id');
      if (featureId) onDetailRequest(featureId);
    });
    popupNode.querySelector('[data-buffer-id]')?.addEventListener('click', (ev) => {
      const featureId = ev.currentTarget.getAttribute('data-buffer-id');
      if (featureId) onBufferRequest(featureId);
    });
  });

  document.addEventListener('fullscreenchange', () => {
    if (!fullscreenBtnEl) return;
    const isFs = Boolean(document.fullscreenElement);
    fullscreenBtnEl.classList.toggle('active', isFs);
    fullscreenBtnEl.innerHTML = isFs
      ? '<i data-lucide="minimize-2" class="icon-sm"></i>'
      : '<i data-lucide="maximize-2" class="icon-sm"></i>';
    if (window.lucide) window.lucide.createIcons();
    setTimeout(() => map.invalidateSize({ animate: false }), 150);
  });

  // Hitung padding adaptif (Top Bar kini docked di atas stage, jadi top pad cukup lega 32px)
  function getAdaptiveFitOptions() {
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    if (isMobile) {
      return { paddingTopLeft: [20, 24], paddingBottomRight: [20, 76] };
    }

    const locDrawer = document.getElementById('location-drawer');
    const gisPanel = document.getElementById('gis-panel');
    const drawerOpen =
      locDrawer && !locDrawer.classList.contains('hidden') && !locDrawer.classList.contains('drawer-collapsed');
    const gisOpen =
      gisPanel && !gisPanel.classList.contains('hidden') && !gisPanel.classList.contains('panel-collapsed');

    let leftPad = 40;
    if (drawerOpen) leftPad = Math.min(locDrawer.offsetWidth + 36, Math.round(window.innerWidth * 0.42));
    else if (gisOpen) leftPad = Math.min(gisPanel.offsetWidth + 36, Math.round(window.innerWidth * 0.45));

    return {
      paddingTopLeft: [leftPad, 34],
      paddingBottomRight: [64, 52],
    };
  }

  function isMapCanvasVisible() {
    return Boolean(mapEl && mapEl.offsetWidth > 0 && mapEl.offsetHeight > 0);
  }

  // =========================================================================
  // METODE PUBLIK
  // =========================================================================

  function setBasemap(key) {
    const targetKey = baseLayers[key] ? key : 'osm';
    if (!baseLayers[key]) {
      console.warn(`[WebGIS Basemap] Key basemap tidak dikenal: "${key}", fallback ke "osm". Key valid:`, Object.keys(baseLayers));
    }

    const targetLayer = baseLayers[targetKey];
    isSwitchingBasemap = true;
    try {
      // 1. Pembersihan total SEMUA L.TileLayer aktif di peta (anti layer hantu)
      const staleTileLayers = [];
      map.eachLayer((layer) => {
        if (layer instanceof L.TileLayer) {
          staleTileLayers.push(layer);
        }
      });
      staleTileLayers.forEach((layer) => {
        map.removeLayer(layer);
      });
      Object.values(baseLayers).forEach((layer) => {
        if (map.hasLayer(layer)) {
          map.removeLayer(layer);
        }
      });

      // 2. Bersihkan total sisa node/class basemap-dark-layer pada #map dan tilePane
      clearResidualDarkLayerNodes(targetKey);

      // 3. Pasang layer basemap tujuan secara bersih & kirim ke paling belakang agar tidak menutupi poligon/marker
      targetLayer.addTo(map);
      if (typeof targetLayer.bringToBack === 'function') {
        targetLayer.bringToBack();
      }

      // 4. Isolasi ketat class basemap-dark-layer HANYA pada layer 'dark'
      const targetContainer = typeof targetLayer.getContainer === 'function' ? targetLayer.getContainer() : null;
      if (targetContainer) {
        targetContainer.classList.toggle('basemap-dark-layer', targetKey === 'dark');
      }
      if (targetKey !== 'dark') {
        clearResidualDarkLayerNodes(targetKey);
      }

      // 5. Sinkronisasi terpusat state, tombol kiri bawah, seluruh kartu popover, & radio Layer Control
      syncBasemapUI(targetKey);
    } finally {
      isSwitchingBasemap = false;
    }

    return true;
  }

  function hasDarkBasemapActive() {
    const tilePane = map.getPane('tilePane');
    return (
      currentBasemapKey === 'dark' ||
      Boolean(baseLayers.dark && map.hasLayer(baseLayers.dark)) ||
      Boolean(tilePane?.querySelector('.leaflet-layer.basemap-dark-layer'))
    );
  }

  function getCurrentBasemap() {
    return currentBasemapKey;
  }

  function extendDefaultBounds(bounds) {
    if (!bounds || !bounds.isValid()) return;
    if (!defaultBounds || !defaultBounds.isValid()) {
      defaultBounds = L.latLngBounds(bounds.getSouthWest(), bounds.getNorthEast());
    } else {
      defaultBounds.extend(bounds);
    }
  }

  function renderKabupaten(geojson, isDark = false) {
    kabupatenLayer.clearLayers();
    if (!geojson) return;
    const stroke = isDark ? CONFIG.COLORS.KABUPATEN_STROKE_DARK : CONFIG.COLORS.KABUPATEN_STROKE;
    const layer = L.geoJSON(geojson, {
      interactive: false,
      style: {
        color: stroke,
        weight: 2.4,
        fillColor: '#94A3B8',
        fillOpacity: isDark ? 0.04 : 0.05,
      },
    }).addTo(kabupatenLayer);

    extendDefaultBounds(layer.getBounds());
  }

  function indexKecamatanBounds(geojson) {
    kecamatanBoundsIndex.clear();
    if (!geojson || !Array.isArray(geojson.features)) return;
    geojson.features.forEach((feat) => {
      const name = normalizeKecamatan(feat.properties?.NAMOBJ || feat.properties?.KECAMATAN);
      const b = L.geoJSON(feat).getBounds();
      if (b.isValid()) kecamatanBoundsIndex.set(name, b);
    });
  }

  function renderKecamatanBase(geojson, isDark = false, onKecClick = null) {
    kecamatanLayer.clearLayers();
    if (!geojson) return;
    indexKecamatanBounds(geojson);
    const stroke = isDark ? CONFIG.COLORS.KECAMATAN_STROKE_DARK : CONFIG.COLORS.KECAMATAN_STROKE;

    const kecLayer = L.geoJSON(geojson, {
      style: {
        color: stroke,
        weight: 1.4,
        dashArray: '5, 5',
        fillColor: '#CBD5E1',
        fillOpacity: isDark ? 0.03 : 0.04,
      },
      onEachFeature: (feature, layer) => {
        const namaKec = normalizeKecamatan(feature.properties?.NAMOBJ || feature.properties?.KECAMATAN || 'Wilayah Kecamatan');
        layer.bindTooltip(`<strong>Kec. ${escapeHTML(namaKec)}</strong>`, {
          sticky: true,
          className: 'sitaro-tooltip',
        });
        layer.on('mouseover', () => {
          layer.setStyle({ weight: 2.2, fillOpacity: isDark ? 0.12 : 0.14 });
        });
        layer.on('mouseout', () => {
          layer.setStyle({ weight: 1.4, fillOpacity: isDark ? 0.03 : 0.04 });
        });
        if (typeof onKecClick === 'function') {
          layer.on('click', () => onKecClick(namaKec, layer));
        }
      },
    }).addTo(kecamatanLayer);

    extendDefaultBounds(kecLayer.getBounds());
  }

  function fitToKecamatanPolygon(kecName) {
    const norm = normalizeKecamatan(kecName);
    const bounds = kecamatanBoundsIndex.get(norm);
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, getAdaptiveFitOptions());
      return true;
    }
    return false;
  }

  function createPointMarker(feature) {
    const coords = feature.geometry.coordinates;
    const latlng = [coords[1], coords[0]];
    const kategori = normalizeKategori(feature.properties?.KATEGORI);
    const isSekolah = kategori === 'Sekolah';

    const icon = L.divIcon({
      className: 'custom-pin-wrapper',
      html: `<div class="custom-pin ${isSekolah ? 'pin-sekolah' : 'pin-pariwisata'}"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10],
    });

    const marker = L.marker(latlng, {
      icon,
      sitaroCategory: kategori,
      sitaroId: feature.properties?.ID || '',
    });

    marker.bindPopup(() => buildPopupHTML(feature, getActiveOrigin()), {
      maxWidth: 320,
      minWidth: 274,
      autoPan: true,
      autoPanPaddingTopLeft: L.point(24, 48),
      autoPanPaddingBottomRight: L.point(24, 36),
    });
    marker.bindTooltip(escapeHTML(feature.properties?.NAMA_OBJEK || ''), {
      direction: 'top',
      offset: [0, -10],
      className: 'sitaro-tooltip',
    });

    return marker;
  }

  function setReferenceOrigin(origin) {
    referenceOrigin = origin || null;
  }

  function getActiveOrigin() {
    return referenceOrigin || userLocation || null;
  }

  function getChoroplethLegend() {
    return activeChoroplethLegend;
  }

  function bringAnalysisLayersToFront() {
    bufferLayer.eachLayer((layer) => {
      if (typeof layer.bringToFront === 'function') layer.bringToFront();
    });
    nearestLayer.eachLayer((layer) => {
      if (typeof layer.bringToFront === 'function') layer.bringToFront();
    });
  }

  function renderMarkers(features, useClustering = clusteringEnabled) {
    currentFeatures = features || [];
    clusteringEnabled = useClustering;

    clusterGroup.clearLayers();
    plainLayerGroup.clearLayers();
    objekHostLayer.clearLayers();
    markerIndex.clear();

    const markers = [];
    currentFeatures.forEach((feature) => {
      if (!feature?.geometry?.coordinates) return;
      const marker = createPointMarker(feature);
      const id = String(feature.properties?.ID || '');
      if (id) markerIndex.set(id, { marker, feature });
      markers.push(marker);
    });

    if (clusteringEnabled) {
      clusterGroup.addLayers(markers);
      objekHostLayer.addLayer(clusterGroup);
    } else {
      markers.forEach((m) => plainLayerGroup.addLayer(m));
      objekHostLayer.addLayer(plainLayerGroup);
    }
  }

  function setClustering(enabled) {
    if (clusteringEnabled === enabled) return;
    clusteringEnabled = enabled;
    renderMarkers(currentFeatures, clusteringEnabled);
  }

  function focusFeature(featureId) {
    const entry = markerIndex.get(String(featureId));
    if (!entry) return false;

    const { marker } = entry;
    const latlng = marker.getLatLng();

    if (!map.hasLayer(objekHostLayer)) {
      objekHostLayer.addTo(map);
    }

    const openTarget = () => {
      if (clusteringEnabled && clusterGroup.hasLayer(marker)) {
        clusterGroup.zoomToShowLayer(marker, () => marker.openPopup());
      } else {
        marker.openPopup();
      }
    };

    const targetZoom = Math.max(map.getZoom(), 17);
    const alreadyClose = map.getZoom() >= 17 && map.getBounds().contains(latlng);

    if (alreadyClose) {
      map.panTo(latlng, { animate: true, duration: 0.45 });
      setTimeout(openTarget, 280);
    } else {
      map.once('moveend', openTarget);
      map.flyTo(latlng, targetZoom, { duration: 0.9 });
    }
    return true;
  }

  function fitToGeoJSON(geojson, fitOptions = null) {
    if (!geojson) return;
    const bounds = L.geoJSON(geojson).getBounds();
    if (bounds.isValid()) {
      extendDefaultBounds(bounds);
      if (isMapCanvasVisible()) {
        map.fitBounds(bounds, fitOptions || getAdaptiveFitOptions());
      }
    }
  }

  function fitBoundsAdaptive(bounds) {
    if (bounds && bounds.isValid() && isMapCanvasVisible()) {
      map.fitBounds(bounds, getAdaptiveFitOptions());
    }
  }

  function fitDefaultBounds(fitOptions = null) {
    if (!isMapCanvasVisible()) return false;
    const opts = { padding: [45, 45], maxZoom: 10, ...(fitOptions || {}) };
    if (defaultBounds && defaultBounds.isValid()) {
      map.fitBounds(defaultBounds, opts);
    } else {
      map.setView([2.441, 125.324], 10);
    }
    return true;
  }

  function collapseLayerControl() {
    if (typeof layerControl.collapse === 'function') {
      layerControl.collapse();
    }
  }

  function locateUser() {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        const err = new Error('Browser tidak mendukung fitur Geolocation.');
        onToast(err.message, 'error');
        reject(err);
        return;
      }

      if (locateBtnEl) locateBtnEl.classList.add('active');
      onToast('Mencari posisi GPS Anda...', 'info');

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (locateBtnEl) locateBtnEl.classList.remove('active');
          const { latitude: lat, longitude: lng, accuracy } = pos.coords;
          userLocation = { lat, lng, accuracy, label: 'Lokasi Saya' };

          userLayer.clearLayers();
          if (!map.hasLayer(userLayer)) userLayer.addTo(map);

          const userIcon = L.divIcon({
            className: 'custom-pin-wrapper',
            html: '<div class="user-location-pin"></div>',
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          });

          L.circle([lat, lng], {
            radius: Math.min(accuracy || 80, 500),
            color: '#10B981',
            weight: 1.5,
            fillColor: '#10B981',
            fillOpacity: 0.14,
          }).addTo(userLayer);

          L.marker([lat, lng], { icon: userIcon })
            .bindPopup(
              `<div class="popup-card"><div class="popup-body"><strong>Lokasi Anda Saat Ini</strong><br>Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}<br>Akurasi: &plusmn;${Math.round(accuracy)} m</div></div>`,
              {
                autoPan: true,
                autoPanPaddingTopLeft: L.point(24, 48),
                autoPanPaddingBottomRight: L.point(24, 36),
              }
            )
            .addTo(userLayer)
            .openPopup();

          map.flyTo([lat, lng], 16, { duration: 0.9 });
          onToast('Lokasi Anda berhasil ditemukan.', 'success');
          onGeolocationSuccess(userLocation);
          resolve(userLocation);
        },
        (err) => {
          if (locateBtnEl) locateBtnEl.classList.remove('active');
          let msg = 'Gagal mendapatkan lokasi Anda.';
          if (err.code === 1) msg = 'Izin akses lokasi ditolak oleh pengguna.';
          else if (err.code === 2) msg = 'Sinyal lokasi tidak tersedia saat ini.';
          else if (err.code === 3) msg = 'Permintaan lokasi melebihi batas waktu.';
          onToast(msg, 'warning');
          reject(new Error(msg));
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }

  function getUserLocation() {
    return userLocation;
  }

  function toggleFullscreen() {
    const target = document.getElementById('map-workspace') || document.documentElement;
    if (!document.fullscreenElement) {
      if (target.requestFullscreen) {
        target.requestFullscreen().catch(() => {
          onToast('Mode layar penuh tidak diizinkan oleh browser.', 'warning');
        });
      } else {
        onToast('Browser tidak mendukung API Fullscreen.', 'warning');
      }
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }

  function invalidateSize() {
    map.invalidateSize({ animate: false });
  }

  return {
    map,
    baseLayers,
    basemaps: baseLayers,
    layers: {
      kabupatenLayer,
      kecamatanLayer,
      objekHostLayer,
      bufferLayer,
      nearestLayer,
      userLayer,
    },
    markerIndex,
    setBasemap,
    syncBasemapUI,
    getCurrentBasemap,
    hasDarkBasemapActive,
    renderKabupaten,
    renderKecamatanBase,
    fitToKecamatanPolygon,
    renderMarkers,
    setClustering,
    focusFeature,
    fitToGeoJSON,
    fitBoundsAdaptive,
    fitDefaultBounds,
    collapseLayerControl,
    locateUser,
    getUserLocation,
    setReferenceOrigin,
    getActiveOrigin,
    getChoroplethLegend,
    bringAnalysisLayersToFront,
    toggleFullscreen,
    updateLegendChoropleth: renderLegendHTML,
    invalidateSize,
  };
}
