/**
 * js/main.js
 * Entry Point & 5-Page Router WebGIS Sitaro:
 * - Beranda (Default Landing Page)
 * - Peta Interaktif (Full-Bleed Map + Floating Top Filter Bar + Collapsible Location Drawer)
 * - Statistik (Executive Analytics Dashboard)
 * - Analisis GIS (Single Persistent Map + Segmented Tematik/Buffer/Terdekat Panel)
 * - Data & Laporan (Report Studio + Master Data Table + Metadata)
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';
import {
  createMapCore,
  escapeHTML,
  sanitizeHttpUrl,
  estimateRouteMeta,
  buildGoogleMapsRouteUrl,
} from './map-core.js';
import { createDashboard } from './dashboard.js';
import { createGisAnalysis } from './gis-analysis.js';
import { createGlobe3D } from './globe-3d.js';
import { buildHoverCardHTML, getLocationImageInfo, getCategoryVisual, getLegendIconItems } from './category-visuals.js';
import { exportToExcel, exportToCSV, exportToGeoJSON, downloadMapPDF, printMapPDF } from './export.js';

// =========================================================================
// STATE APLIKASI TERPUSAT
// =========================================================================
const state = {
  activePage: 'home', // Default saat pertama kali dibuka: Beranda
  viewMode: '2d', // '2d' (Leaflet 2D) atau '3d' (MapLibre 3D Spherical Globe)
  hasOpenedGlobeOnce: false,
  hasFittedMapOnce: false,
  allFeatures: [],
  filteredFeatures: [],
  kecamatanGeoJSON: null,
  kabupatenGeoJSON: null,
  category: 'Semua',
  subkategori: 'Semua',
  kecamatan: 'Semua',
  searchQuery: '',
  selectedDetailId: null,
  clusteringEnabled: true,
  darkMode: false, // Light Mode + Street OSM default awal
  previousLightBasemap: 'osm',
  locationDrawerOpen: false, // Default TERTUTUP saat membuka Peta Interaktif agar peta 100% luas
  gisCollapsed: true, // Default TERTUTUP saat membuka Analisis GIS agar peta 100% luas (klik tombol kiri atas untuk buka)
  choroplethEnabled: false,
  choroplethMetric: 'Semua',
  bufferRadius: 1,
};

const SCHOOL_SUBKAT_ORDER = ['TK', 'SD', 'SMP', 'SMA', 'SMK', 'Perguruan Tinggi'];

// =========================================================================
// UTILITAS UMUM
// =========================================================================
function debounce(fn, delayMs = 250) {
  let timerId = null;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delayMs);
  };
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  // Pastikan maksimal 1 toast aktif di pojok kanan bawah (anti menumpuk)
  container.innerHTML = '';

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3600);
}

let activeStatusType = null;

function setMapStatus(message, statusType = null) {
  const bar = document.getElementById('map-status-bar');
  const textEl = document.getElementById('map-status-text');
  if (!bar) return;
  activeStatusType = message ? statusType : null;
  if (!message) {
    bar.classList.add('hidden');
    if (textEl) textEl.textContent = '';
  } else {
    if (textEl) textEl.textContent = message;
    bar.classList.remove('hidden');
  }
}

function hideLoader() {
  document.getElementById('map-loader')?.classList.add('hidden');
}

function isMobileViewport() {
  return window.matchMedia('(max-width: 768px)').matches;
}

// =========================================================================
// FETCH, VALIDASI KETAT & NORMALISASI GEOJSON
// =========================================================================
async function fetchGeoJSONWithFallback(paths) {
  let lastError = null;
  for (const path of paths) {
    try {
      const response = await fetch(path, { cache: 'no-cache' });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} saat memuat ${path}`);
        continue;
      }
      return await response.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Gagal memuat berkas GeoJSON.');
}

function areCoordsValidWGS84(coords) {
  if (!Array.isArray(coords) || coords.length === 0) return false;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    const [lng, lat] = coords;
    if (Number.isNaN(lng) || Number.isNaN(lat) || !Number.isFinite(lng) || !Number.isFinite(lat)) {
      return false;
    }
    return lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
  }
  return coords.every((child) => areCoordsValidWGS84(child));
}

function areCoordsInSitaro(coords) {
  if (!Array.isArray(coords) || coords.length === 0) return false;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    const [lng, lat] = coords;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
    const { LAT_MIN, LAT_MAX, LNG_MIN, LNG_MAX } = CONFIG.VALID_BOUNDS;
    return lat >= LAT_MIN && lat <= LAT_MAX && lng >= LNG_MIN && lng <= LNG_MAX;
  }
  return coords.every((child) => areCoordsInSitaro(child));
}

function validateGeoJSON(data, expectedGeomType = [], label = 'GeoJSON') {
  const allowedTypes = Array.isArray(expectedGeomType)
    ? expectedGeomType
    : expectedGeomType
      ? [expectedGeomType]
      : [];

  if (!data || typeof data !== 'object' || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    console.warn(`[WebGIS Validasi] ${label}: struktur bukan FeatureCollection GeoJSON.`);
    return {
      valid: false,
      error: `Format ${label} tidak valid (bukan FeatureCollection GeoJSON).`,
      cleaned: null,
      droppedCount: 0,
    };
  }

  const validFeatures = [];
  let droppedCount = 0;
  let outOfSitaroCount = 0;

  data.features.forEach((feat) => {
    const geom = feat?.geometry;
    if (!geom || !geom.type || !geom.coordinates) {
      droppedCount += 1;
      return;
    }
    if (allowedTypes.length && !allowedTypes.includes(geom.type)) {
      droppedCount += 1;
      return;
    }
    if (!areCoordsValidWGS84(geom.coordinates)) {
      droppedCount += 1;
      return;
    }
    if (!areCoordsInSitaro(geom.coordinates)) {
      outOfSitaroCount += 1;
      droppedCount += 1;
      return;
    }
    const safeProps = feat.properties && typeof feat.properties === 'object' ? feat.properties : {};
    validFeatures.push({ ...feat, properties: safeProps });
  });

  console.info(
    `[WebGIS Validasi] ${label}: ${validFeatures.length}/${data.features.length} fitur valid` +
      ` (dilewati: ${droppedCount}, di luar rentang Sitaro: ${outOfSitaroCount}).`
  );

  if (validFeatures.length === 0) {
    return {
      valid: false,
      error: `Data ${label} tidak memiliki fitur koordinat valid di wilayah Kepulauan Sitaro.`,
      cleaned: null,
      droppedCount,
    };
  }

  return {
    valid: true,
    error: null,
    cleaned: { type: 'FeatureCollection', features: validFeatures },
    droppedCount,
  };
}

function normalizeLoadedFeatures(features) {
  return (features || []).map((feat) => {
    const p = feat.properties || {};
    const rawKec = String(p.KECAMATAN || '').trim();
    return {
      ...feat,
      properties: {
        ...p,
        _RAW_KECAMATAN: rawKec,
        KECAMATAN: normalizeKecamatan(rawKec),
        KATEGORI: normalizeKategori(p.KATEGORI),
        SUB_KAT: String(p.SUB_KAT || 'Lainnya').trim() || 'Lainnya',
      },
    };
  });
}

// =========================================================================
// INISIALISASI APLIKASI
// =========================================================================
document.addEventListener('DOMContentLoaded', async () => {
  if (window.lucide) window.lucide.createIcons();

  let analysis = null;
  let dashboard = null;
  let globe3D = null;
  const heroSatelliteMaps = new Map();
  let heroSceneTimer = null;
  let activeHeroSceneKey = 'siau';
  let heroSpotlightByIsland = { siau: [], tagulandang: [], biaro: [] };
  let heroSpotlightIdx = 0;
  let homeFeaturedFilter = 'Semua';
  let hasAnimatedHomeHeroOnce = false;
  const scrollRevealObservers = new Map();
  const heroExitTimers = new Map();
  const pageHistory = [];
  const PAGE_LABELS = {
    home: 'Beranda',
    map: 'Peta Interaktif',
    dashboard: 'Statistik',
    analysis: 'Analisis GIS',
    data: 'Data & Laporan',
  };

  const HERO_ISLAND_SCENES = [
    {
      key: 'siau',
      elId: 'hero-scene-siau',
      center: [2.745, 125.388],
      zoom: 13,
      title: 'Pulau Siau • Gunung Karangetang',
      desc: 'Gugus Utara • 6 Kecamatan • 58 Objek',
      coordTag: '2.75° LU, 125.40° BT',
    },
    {
      key: 'tagulandang',
      elId: 'hero-scene-tagulandang',
      center: [2.352, 125.402],
      zoom: 13,
      title: 'Pulau Tagulandang & Selat Ruang',
      desc: 'Gugus Tengah • 3 Kecamatan • 31 Objek',
      coordTag: '2.35° LU, 125.42° BT',
    },
    {
      key: 'biaro',
      elId: 'hero-scene-biaro',
      center: [2.108, 125.358],
      zoom: 13,
      title: 'Pulau Biaro & Pesisir Selatan',
      desc: 'Gugus Selatan • 1 Kecamatan • 11 Objek',
      coordTag: '2.11° LU, 125.37° BT',
    },
  ];
  let closeAllActiveFilterPanels = () => {};
  let globeLegendMinimized = window.matchMedia('(max-width: 768px)').matches;

  function renderGlobeLegend() {
    const el = document.getElementById('globe-legend');
    if (!el) return;
    el.classList.toggle('legend-minimized', globeLegendMinimized);

    const iconsHtml = getLegendIconItems()
      .map(
        (item) => `
          <div class="legend-icon-item">
            <span class="legend-pin-swatch" style="background-color:${item.color};">
              <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${item.iconSvg}</svg>
            </span>
            <span>${escapeHTML(item.title)}</span>
          </div>
        `
      )
      .join('');

    el.innerHTML = `
      <div class="legend-header-row">
        <h4>Legenda 3D</h4>
        <button type="button" class="legend-toggle-btn" id="globe-legend-toggle-btn" title="${globeLegendMinimized ? 'Perluas Legenda' : 'Lipat Legenda'}" aria-label="${globeLegendMinimized ? 'Perluas Legenda' : 'Lipat Legenda'}">
          ${globeLegendMinimized ? '+' : '&minus;'}
        </button>
      </div>
      <div class="legend-content">
        <div class="legend-icon-grid">${iconsHtml}</div>
        <div class="legend-boundary-group">
          <div class="legend-item">
            <span class="legend-swatch" style="background-color:#2563EB;"></span>
            <span>Relief 3D Kecamatan</span>
          </div>
          <div class="legend-item">
            <span class="legend-line" style="background-color:#F59E0B;"></span>
            <span>Batas Kabupaten</span>
          </div>
        </div>
      </div>
    `;

    el.querySelector('#globe-legend-toggle-btn')?.addEventListener('click', () => {
      globeLegendMinimized = !globeLegendMinimized;
      renderGlobeLegend();
    });
  }

  // =========================================================================
  // RICH FLOATING HOVER POP-UP CARD CONTROLLER (2D LEAFLET & 3D GLOBE)
  // =========================================================================
  let hoverHideTimer = null;

  function hideMapHoverCard(immediate = false) {
    const card = document.getElementById('map-hover-card');
    if (!card) return;
    clearTimeout(hoverHideTimer);
    if (immediate) {
      card.classList.add('hidden');
      card.classList.remove('visible');
      return;
    }
    hoverHideTimer = setTimeout(() => {
      card.classList.remove('visible');
      card.classList.add('hidden');
    }, 120);
  }

  function showMapHoverCard(feature, point) {
    const card = document.getElementById('map-hover-card');
    const stage = document.getElementById('map-canvas-stage');
    if (!card || !stage || !feature) return;
    if (isMobileViewport()) return;

    clearTimeout(hoverHideTimer);

    // Hitung estimasi jarak jika pengguna mengaktifkan GPS / titik asal
    let routeMeta = null;
    const activeOrigin = mapCore?.getActiveOrigin?.();
    const coords = feature.geometry?.coordinates;
    if (activeOrigin && Array.isArray(coords) && typeof window.turf !== 'undefined') {
      const distKm = window.turf.distance(
        window.turf.point([activeOrigin.lng, activeOrigin.lat]),
        window.turf.point([coords[0], coords[1]]),
        { units: 'kilometers' }
      );
      routeMeta = estimateRouteMeta(distKm);
    }

    card.innerHTML = buildHoverCardHTML(feature, routeMeta);

    const imgEl = card.querySelector('.hover-card-img');
    if (imgEl) {
      imgEl.addEventListener('error', () => {
        const fb = imgEl.getAttribute('data-fallback-src');
        if (fb && imgEl.src !== fb) {
          imgEl.src = fb;
        } else {
          imgEl.style.display = 'none';
        }
      });
    }

    card.classList.remove('hidden');

    // Posisi cerdas di dalam batas kanvas peta agar tidak pernah terpotong tepi layar
    const stageW = stage.clientWidth || window.innerWidth;
    const stageH = stage.clientHeight || window.innerHeight;
    const cardW = 296;
    const cardH = card.offsetHeight || 292;
    const pad = 14;
    const gap = 16;

    const px = Number(point?.x) || stageW / 2;
    const py = Number(point?.y) || stageH / 2;

    let left = px + gap;
    if (left + cardW + pad > stageW) {
      left = px - cardW - gap;
    }
    left = Math.max(pad, Math.min(stageW - cardW - pad, left));

    let top = py - cardH * 0.55;
    if (top < pad) top = Math.min(stageH - cardH - pad, py + 22);
    if (top + cardH + pad > stageH) top = Math.max(pad, stageH - cardH - pad);

    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
    requestAnimationFrame(() => card.classList.add('visible'));
  }

  function invalidateHeroSatelliteMaps() {
    // Pure hardware-accelerated <img> scenes require zero Leaflet resize invalidation
  }

  function setActiveHeroScene(sceneKey, restartCycle = false) {
    const scene = HERO_ISLAND_SCENES.find((s) => s.key === sceneKey) || HERO_ISLAND_SCENES[0];
    if (!scene) return;
    const prevKey = activeHeroSceneKey;
    activeHeroSceneKey = scene.key;

    // Sinkronkan atmosfer pencahayaan laut & parallax grid sesuai gugus pulau aktif
    document.getElementById('hero-banner')?.setAttribute('data-active-scene', scene.key);

    // 1. Transisi sinematik bervariasi antar 3 pulau HD (Siau: Drone Push-In, Tagulandang: Orbital Reveal, Biaro: Diagonal Glide)
    document.querySelectorAll('.hero-scene-layer[data-scene]').forEach((layer) => {
      const key = layer.dataset.scene;
      const isAct = key === scene.key;
      const wasAct = layer.classList.contains('is-active');
      const img = layer.querySelector('.hero-scene-img');

      if (heroExitTimers.has(key)) {
        clearTimeout(heroExitTimers.get(key));
        heroExitTimers.delete(key);
      }

      if (isAct) {
        layer.classList.remove('is-exiting');
        layer.classList.add('is-active');
        if (img && !prefersReducedMotion()) {
          img.style.animation = 'none';
          void img.offsetWidth;
          img.style.animation = '';
        }
      } else if (wasAct && prevKey !== scene.key && !prefersReducedMotion()) {
        // Biarkan pulau yang keluar melarut mulus sesuai koreografi masing-masing (nol snap kaku)
        layer.classList.remove('is-active');
        layer.classList.add('is-exiting');
        const t = setTimeout(() => {
          layer.classList.remove('is-exiting');
          heroExitTimers.delete(key);
        }, 1900);
        heroExitTimers.set(key, t);
      } else {
        layer.classList.remove('is-active', 'is-exiting');
      }
    });

    // 2. Sinkronkan Scene Switcher Tabs + reset progress bar 7.0 detik
    document.querySelectorAll('.scene-tab[data-scene-target]').forEach((tab) => {
      const isAct = tab.dataset.sceneTarget === scene.key;
      tab.classList.toggle('is-active', isAct);
      tab.setAttribute('aria-selected', isAct ? 'true' : 'false');
      const bar = tab.querySelector('.scene-tab-line i');
      if (bar) {
        bar.style.animation = 'none';
        if (isAct && !prefersReducedMotion()) {
          void bar.offsetWidth;
          bar.style.animation = '';
        }
      }
    });

    // 3. Sinkronkan caption udara minimalis di tepi bawah Hero
    const capWrap = document.getElementById('hero-aerial-caption');
    const titleEl = document.getElementById('hero-aerial-title');
    const coordsEl = document.getElementById('hero-aerial-coords');
    if (capWrap && titleEl && coordsEl) {
      capWrap.classList.add('is-fading');
      setTimeout(() => {
        titleEl.textContent = scene.title;
        coordsEl.textContent = scene.coordTag;
        capWrap.classList.remove('is-fading');
      }, 190);
    }

    if (restartCycle) startHeroSceneCycle();
  }

  function startHeroSceneCycle() {
    if (heroSceneTimer) {
      clearInterval(heroSceneTimer);
      heroSceneTimer = null;
    }
    if (prefersReducedMotion()) return;
    heroSceneTimer = setInterval(() => {
      if (state.activePage !== 'home') return;
      const curIdx = HERO_ISLAND_SCENES.findIndex((s) => s.key === activeHeroSceneKey);
      const nextIdx = (curIdx + 1) % HERO_ISLAND_SCENES.length;
      if (nextIdx === 0) heroSpotlightIdx += 1;
      setActiveHeroScene(HERO_ISLAND_SCENES[nextIdx].key, false);
    }, 7000);
  }

  function initHeroSatelliteMap() {
    setActiveHeroScene('siau', true);
  }

  const mapCore = createMapCore({
    onBasemapChange: (key) => {
      if (key !== 'dark') state.previousLightBasemap = key;
      globe3D?.setBasemap(key);
    },
    onDetailRequest: (featureId) => {
      if (state.activePage !== 'map') navigateToPage('map');
      openObjectDetail(featureId);
    },
    onBufferRequest: (featureId) => {
      closeObjectDetail();
      if (state.viewMode === '3d') setViewMode('2d');
      navigateToPage('analysis');
      setGisPanelCollapsed(false);
      if (analysis) {
        analysis.setMode('buffer');
        analysis.runBuffer(featureId, state.bufferRadius);
      }
    },
    onGeolocationSuccess: () => {},
    onShareRequest: () => copyShareablePermalink(),
    onMeasureChange: (active) => {
      if (active && analysis) {
        if (analysis.isBufferPickActive()) analysis.setBufferPickMode(false);
        if (analysis.isNearestPickActive()) analysis.setPickMode(false);
      }
    },
    onMarkerHover: (feature, pt) => showMapHoverCard(feature, pt),
    onMarkerLeave: () => hideMapHoverCard(false),
    onToast: showToast,
  });

  globe3D = createGlobe3D({
    containerId: 'globe-map',
    onMarkerHover: (feature, pt) => showMapHoverCard(feature, pt),
    onMarkerLeave: () => hideMapHoverCard(false),
    onMarkerClick: (feature) => {
      const id = feature?.properties?.ID;
      if (id) openObjectDetail(id);
    },
    onCameraHUD: (cam) => mapCore.updateHUDFromExternal(cam),
    onToast: showToast,
  });

  dashboard = createDashboard({
    onCategoryNavigate: (cat) => {
      setCategoryFilter(cat);
      navigateToPage('map');
      showToast(`Peta difilter ke kategori: ${cat}`, 'info');
    },
    onKecamatanNavigate: (kecName) => {
      navigateToPage('map');
      setTimeout(() => setKecamatanFilter(kecName, true), 120);
      showToast(`Menampilkan wilayah Kec. ${kecName} di peta.`, 'info');
    },
  });

  analysis = createGisAnalysis(mapCore, {
    onFocusFeature: (featureId) => {
      if (!mapCore.markerIndex.has(String(featureId))) resetAllFilters(false);
      mapCore.focusFeature(featureId);
      if (isMobileViewport()) setMobileGisDrawerOpen(false);
    },
    onKecamatanClick: (kecName) => {
      if (analysis && analysis.isPickModeActive()) return;
      setKecamatanFilter(kecName, true);
    },
    onToast: showToast,
    onStatusChange: setMapStatus,
  });

  if (window.lucide) window.lucide.createIcons();

  // Bind seluruh event UI lintas 5 halaman
  bindTopNavbarAndRouting();
  bindHomeShortcuts();
  bindThemeToggle();
  bindInfoModal();
  bindMapTopBarAndDrawers();
  bindDetailDrawer();
  bindExploreAndMasterFilters();
  bindAnalysisControls();
  bindExportControls();

  // Default Light Mode + Street OSM saat pertama dibuka (tanpa crash ReferenceError)
  const savedTheme = localStorage.getItem('sitaro_theme_v2');
  if (savedTheme === 'dark') {
    applyTheme(true, false);
  } else {
    state.darkMode = false;
    document.documentElement.setAttribute('data-theme', 'light');
    syncThemeToggleUI(false);
    mapCore.setBasemap('osm');
  }

  // Tangkap query awal sebelum normalisasi rute agar tautan berbagi lokasi (id/lat/lng) tetap dapat diproses
  const initialUrlSearch = window.location.search;

  // Mulai pada halaman default: Beranda + inisialisasi latar satelit Pulau Siau
  navigateToPage('home', { skipHistory: true });
  try {
    if (!initialUrlSearch) {
      window.history.replaceState({ sitaroPage: 'home' }, '', window.location.pathname);
    }
  } catch {
    // Abaikan pada origin file://
  }
  initHeroSatelliteMap();

  await loadAllSpatialData();
  applyUrlPermalinkState(initialUrlSearch);

  // =========================================================================
  // PEMUATAN DATA SPASIAL & SINKRONISASI BERANDA
  // =========================================================================
  async function loadAllSpatialData() {
    const [objRes, kecRes, kabRes] = await Promise.allSettled([
      fetchGeoJSONWithFallback(CONFIG.DATA_PATHS.OBJEK),
      fetchGeoJSONWithFallback(CONFIG.DATA_PATHS.KECAMATAN),
      fetchGeoJSONWithFallback(CONFIG.DATA_PATHS.KABUPATEN),
    ]);

    if (kabRes.status === 'fulfilled') {
      const check = validateGeoJSON(kabRes.value, ['Polygon', 'MultiPolygon'], 'Batas Kabupaten');
      if (check.valid) {
        state.kabupatenGeoJSON = check.cleaned;
        mapCore.renderKabupaten(state.kabupatenGeoJSON, state.darkMode);
      } else {
        showToast(check.error, 'warning');
      }
    } else {
      showToast('Gagal memuat batas kabupaten. Pastikan membuka lewat HTTP server lokal.', 'warning');
    }

    if (kecRes.status === 'fulfilled') {
      const check = validateGeoJSON(kecRes.value, ['Polygon', 'MultiPolygon'], 'Batas Kecamatan');
      if (check.valid) {
        state.kecamatanGeoJSON = check.cleaned;
        mapCore.renderKecamatanBase(state.kecamatanGeoJSON, state.darkMode, (kecName) => {
          if (analysis && analysis.isPickModeActive()) return;
          setKecamatanFilter(kecName, true);
        });
      } else {
        showToast(check.error, 'warning');
      }
    } else {
      showToast('Gagal memuat batas kecamatan.', 'warning');
    }

    if (objRes.status === 'fulfilled') {
      const check = validateGeoJSON(objRes.value, 'Point', 'Sekolah & Pariwisata');
      if (check.valid) {
        state.allFeatures = normalizeLoadedFeatures(check.cleaned.features);
        if (check.droppedCount > 0) {
          showToast(`${check.droppedCount} fitur diabaikan karena koordinat tidak valid.`, 'warning');
        }

        updateHomeMetrics(state.allFeatures);
        populateSubkategoriDropdown();
        populateKecamatanDropdowns(state.allFeatures);
        dashboard.init(state.allFeatures, state.darkMode, state.kecamatanGeoJSON);
        if (state.activePage === 'dashboard') {
          triggerPageScrollReveal('page-dashboard');
          dashboard.onPageShow();
        }
        analysis.setData(state.allFeatures, state.kecamatanGeoJSON);

        applyFilters();
        if ((state.activePage === 'map' || state.activePage === 'analysis') && !state.hasFittedMapOnce) {
          mapCore.invalidateSize();
          if (mapCore.fitDefaultBounds({ padding: [45, 45], maxZoom: 10, animate: false })) {
            state.hasFittedMapOnce = true;
          }
        } else {
          // Daftarkan bounds fitur ke defaultBounds tanpa mengganggu tampilan saat tersembunyi
          mapCore.fitToGeoJSON({ type: 'FeatureCollection', features: state.allFeatures });
        }
      } else {
        showToast(check.error, 'error');
        renderEmptyObjectList(check.error, false);
      }
    } else {
      const msg = 'Gagal memuat data Sekolah & Pariwisata. Jalankan proyek melalui local HTTP server.';
      showToast(msg, 'error');
      renderEmptyObjectList(msg, false);
    }

    hideLoader();
  }

  function updateHomeMetrics(features) {
    const total = features.length;
    const school = features.filter((f) => normalizeKategori(f.properties?.KATEGORI) === 'Sekolah').length;
    const tourism = total - school;
    const schoolPct = total ? ((school / total) * 100).toFixed(0) : '0';
    const tourismPct = total ? ((tourism / total) * 100).toFixed(0) : '0';

    const kecCounts = new Map();
    let siauSek = 0;
    let siauWis = 0;
    let tagSek = 0;
    let tagWis = 0;
    let biaroSek = 0;
    let biaroWis = 0;

    features.forEach((f) => {
      const kec = normalizeKecamatan(f.properties?.KECAMATAN);
      const isSchool = normalizeKategori(f.properties?.KATEGORI) === 'Sekolah';
      kecCounts.set(kec, (kecCounts.get(kec) || 0) + 1);
      const lower = kec.toLowerCase();
      if (lower.startsWith('siau')) {
        if (isSchool) siauSek += 1;
        else siauWis += 1;
      } else if (lower.startsWith('tagulandang')) {
        if (isSchool) tagSek += 1;
        else tagWis += 1;
      } else if (lower.startsWith('biaro')) {
        if (isSchool) biaroSek += 1;
        else biaroWis += 1;
      }
    });

    const siauCount = siauSek + siauWis;
    const tagulandangCount = tagSek + tagWis;
    const biaroCount = biaroSek + biaroWis;

    const sortedKecs = Array.from(kecCounts.entries()).sort((a, b) => b[1] - a[1]);
    const densest = sortedKecs[0];

    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(text);
    };
    const setBar = (id, pct) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
    };

    setEl('home-kpi-total', total);
    setEl('home-kpi-school', school);
    setEl('home-kpi-tourism', tourism);
    setEl('home-kpi-kec', kecCounts.size);
    setEl('home-school-pct', `${schoolPct}%`);
    setEl('home-tourism-pct', `${tourismPct}%`);
    setBar('home-bar-school', total ? (school / total) * 100 : 0);
    setBar('home-bar-tourism', total ? (tourism / total) * 100 : 0);

    setEl('home-island-siau', `${siauCount} objek`);
    setEl('home-island-tagulandang', `${tagulandangCount} objek`);
    setEl('home-island-biaro', `${biaroCount} objek`);
    setEl('hero-pill-siau', siauCount);
    setEl('hero-pill-tagulandang', tagulandangCount);
    setEl('hero-pill-biaro', biaroCount);

    setEl('home-island-split-siau', `${siauSek}S / ${siauWis}W`);
    setEl('home-island-split-tag', `${tagSek}S / ${tagWis}W`);
    setEl('home-island-split-biaro', `${biaroSek}S / ${biaroWis}W`);

    if (siauCount > 0) {
      setBar('home-island-bar-siau-sek', (siauSek / siauCount) * 100);
      setBar('home-island-bar-siau-wis', (siauWis / siauCount) * 100);
    }
    if (tagulandangCount > 0) {
      setBar('home-island-bar-tag-sek', (tagSek / tagulandangCount) * 100);
      setBar('home-island-bar-tag-wis', (tagWis / tagulandangCount) * 100);
    }
    if (biaroCount > 0) {
      setBar('home-island-bar-biaro-sek', (biaroSek / biaroCount) * 100);
      setBar('home-island-bar-biaro-wis', (biaroWis / biaroCount) * 100);
    }

    if (densest) {
      setEl('home-densest-highlight', `Kec. ${densest[0]} (${densest[1]} objek)`);
    }

    // Simpan target angka KPI Beranda agar animasi count-up selalu sinkron dengan GeoJSON aktual
    const targets = [
      ['home-kpi-total', total],
      ['home-kpi-school', school],
      ['home-kpi-tourism', tourism],
      ['home-kpi-kec', kecCounts.size],
    ];
    targets.forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el) el.dataset.countTarget = String(val);
    });

    // Render Radar Vektor Kepulauan Sitaro + Sorotan Lokasi Beranda dari data GeoJSON aktual
    renderHeroArchipelagoRadar(state.kabupatenGeoJSON, features);
    renderHomeFeaturedLocations(homeFeaturedFilter);

    if (state.activePage === 'home') {
      animateHomeKpiCounters();
    }
  }

  function renderHeroArchipelagoRadar(kabGeoJSON, features) {
    const polyGroup = document.getElementById('hero-svg-polygons');
    const ptGroup = document.getElementById('hero-svg-points');
    const gridGroup = document.getElementById('hero-svg-grid');
    if (!polyGroup || !ptGroup) return;

    const svgNS = 'http://www.w3.org/2000/svg';
    const minLng = 125.10;
    const maxLng = 125.66;
    const minLat = 2.02;
    const maxLat = 2.86;
    const padX = 28;
    const padY = 18;
    const w = 380 - padX * 2;
    const h = 280 - padY * 2;

    const proj = (lng, lat) => {
      const x = padX + ((lng - minLng) / (maxLng - minLng)) * w;
      const y = padY + (1 - (lat - minLat) / (maxLat - minLat)) * h;
      return [x, y];
    };

    if (gridGroup && !gridGroup.childElementCount) {
      for (let gx = 48; gx <= 340; gx += 48) {
        const l = document.createElementNS(svgNS, 'line');
        l.setAttribute('x1', String(gx));
        l.setAttribute('y1', '0');
        l.setAttribute('x2', String(gx));
        l.setAttribute('y2', '280');
        l.setAttribute('class', 'svg-grid-line');
        gridGroup.appendChild(l);
      }
      for (let gy = 48; gy <= 240; gy += 48) {
        const l = document.createElementNS(svgNS, 'line');
        l.setAttribute('x1', '0');
        l.setAttribute('y1', String(gy));
        l.setAttribute('x2', '380');
        l.setAttribute('y2', String(gy));
        l.setAttribute('class', 'svg-grid-line');
        gridGroup.appendChild(l);
      }
    }

    polyGroup.innerHTML = '';
    if (kabGeoJSON?.features?.length) {
      const addRing = (ring) => {
        if (!Array.isArray(ring) || ring.length < 3) return;
        const step = ring.length > 180 ? Math.ceil(ring.length / 180) : 1;
        const pts = [];
        for (let i = 0; i < ring.length; i += step) {
          const [x, y] = proj(ring[i][0], ring[i][1]);
          pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        const poly = document.createElementNS(svgNS, 'polygon');
        poly.setAttribute('points', pts.join(' '));
        poly.setAttribute('class', 'svg-poly');
        polyGroup.appendChild(poly);
      };

      kabGeoJSON.features.forEach((f) => {
        const geom = f?.geometry;
        if (!geom) return;
        if (geom.type === 'Polygon') addRing(geom.coordinates[0]);
        else if (geom.type === 'MultiPolygon') geom.coordinates.forEach((p) => addRing(p[0]));
      });
    }

    ptGroup.innerHTML = '';
    if (Array.isArray(features) && features.length) {
      features.forEach((f) => {
        const coords = f?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return;
        const [x, y] = proj(coords[0], coords[1]);
        const isSchool = normalizeKategori(f.properties?.KATEGORI) === 'Sekolah';
        const c = document.createElementNS(svgNS, 'circle');
        c.setAttribute('cx', x.toFixed(1));
        c.setAttribute('cy', y.toFixed(1));
        c.setAttribute('r', isSchool ? '2.5' : '2.8');
        c.setAttribute('class', isSchool ? 'svg-pt-sek' : 'svg-pt-wis');
        ptGroup.appendChild(c);
      });
    }

    // Garis penunjuk kartografis tipis + kunci posisi label tepat di samping setiap pulau (nol meleset di semua ukuran layar)
    const leaderGroup = document.getElementById('hero-svg-leaders');
    const islandAnchors = [
      { key: 'siau', cls: '.tag-siau', from: [232, 66], to: [252, 66] },
      { key: 'tagulandang', cls: '.tag-tagulandang', from: [242, 168], to: [262, 168] },
      { key: 'biaro', cls: '.tag-biaro', from: [208, 236], to: [228, 236] },
    ];

    if (leaderGroup) {
      leaderGroup.innerHTML = '';
      islandAnchors.forEach(({ from, to }) => {
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', String(from[0]));
        line.setAttribute('y1', String(from[1]));
        line.setAttribute('x2', String(to[0]));
        line.setAttribute('y2', String(to[1]));
        line.setAttribute('class', 'svg-leader-line');
        leaderGroup.appendChild(line);

        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(from[0]));
        dot.setAttribute('cy', String(from[1]));
        dot.setAttribute('r', '2.2');
        dot.setAttribute('class', 'svg-leader-dot');
        leaderGroup.appendChild(dot);
      });
    }

    const syncArchipelagoTagPositions = () => {
      const svgEl = document.getElementById('hero-sitaro-svg');
      const stageEl = svgEl?.closest('.archipelago-map-stage');
      if (!svgEl || !stageEl) return;
      const stageRect = stageEl.getBoundingClientRect();
      if (!stageRect.width || !stageRect.height) return;
      const ctm = svgEl.getScreenCTM?.();
      if (!ctm) return;

      islandAnchors.forEach(({ cls, to }) => {
        const tagEl = stageEl.querySelector(cls);
        if (!tagEl) return;
        const pt = svgEl.createSVGPoint();
        pt.x = to[0];
        pt.y = to[1];
        const screenPt = pt.matrixTransform(ctm);
        const tagW = tagEl.offsetWidth || 88;
        const rawLeft = screenPt.x - stageRect.left;
        const clampedLeft = Math.max(8, Math.min(rawLeft, stageRect.width - tagW - 8));
        const relTop = Math.max(18, Math.min(screenPt.y - stageRect.top, stageRect.height - 18));
        tagEl.style.left = `${Math.round(clampedLeft)}px`;
        tagEl.style.top = `${Math.round(relTop)}px`;
        tagEl.style.right = 'auto';
        tagEl.style.bottom = 'auto';
      });
    };

    requestAnimationFrame(syncArchipelagoTagPositions);
    if (!window._sitaroArchTagResizeBound) {
      window._sitaroArchTagResizeBound = true;
      window.addEventListener('resize', () => requestAnimationFrame(syncArchipelagoTagPositions));
      const stageEl = document.querySelector('.archipelago-map-stage');
      if (stageEl && typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => requestAnimationFrame(syncArchipelagoTagPositions)).observe(stageEl);
      }
    }
  }

  function applyHeroSpotlightFeature(feature, durationMs = 6400) {
    if (!feature) return;
    const btn = document.getElementById('hero-spotlight-btn');
    const catEl = document.getElementById('hero-spotlight-cat');
    const coordsEl = document.getElementById('hero-spotlight-coords');
    const nameEl = document.getElementById('hero-spotlight-name');
    const subEl = document.getElementById('hero-spotlight-sub');
    const progEl = document.getElementById('hero-spotlight-progress');
    if (!btn || !nameEl) return;

    const props = feature.properties || {};
    const [lng, lat] = feature.geometry?.coordinates || [125.38, 2.65];
    const isSchool = normalizeKategori(props.KATEGORI) === 'Sekolah';
    const subkat = props.SUB_KAT || (isSchool ? 'Sekolah' : 'Pariwisata');
    const kec = normalizeKecamatan(props.KECAMATAN);
    const coordStr = `${Number(lat).toFixed(5)}° LU, ${Number(lng).toFixed(5)}° BT`;

    btn.classList.add('is-switching');
    setTimeout(() => {
      btn.dataset.featureId = props.ID || '';
      if (catEl) {
        catEl.textContent = subkat;
        catEl.classList.toggle('is-school', isSchool);
      }
      if (coordsEl) coordsEl.textContent = coordStr;
      nameEl.textContent = props.NAMA_OBJEK || 'Objek Pemetaan';
      if (subEl) subEl.textContent = `Kec. ${kec} • ${isSchool ? 'Fasilitas Pendidikan' : 'Destinasi Pariwisata'}`;

      if (progEl && !prefersReducedMotion()) {
        progEl.style.transition = 'none';
        progEl.style.transform = 'scaleX(0)';
        void progEl.offsetWidth;
        progEl.style.transition = `transform ${(durationMs / 1000).toFixed(1)}s linear`;
        progEl.style.transform = 'scaleX(1)';
      }
      btn.classList.remove('is-switching');
    }, 170);
  }

  function renderHomeFeaturedLocations(filterCat = 'Semua') {
    const grid = document.getElementById('home-featured-grid');
    if (!grid || !state.allFeatures.length) return;
    homeFeaturedFilter = filterCat;

    const pool =
      filterCat === 'Semua'
        ? state.allFeatures
        : state.allFeatures.filter((f) => normalizeKategori(f.properties?.KATEGORI) === filterCat);

    // Pilih tepat 3 kartu ringkas lintas 3 gugus pulau (1 Siau, 1 Tagulandang, 1 Biaro) agar Beranda lega & tidak penuh
    const selected = [];
    const pickDiverse = (list, limit) => {
      const buckets = { siau: [], tag: [], biaro: [] };
      list.forEach((f) => {
        const k = normalizeKecamatan(f.properties?.KECAMATAN).toLowerCase();
        if (k.startsWith('siau')) buckets.siau.push(f);
        else if (k.startsWith('tagulandang')) buckets.tag.push(f);
        else buckets.biaro.push(f);
      });
      const order = ['siau', 'tag', 'biaro'];
      let round = 0;
      while (selected.length < limit && round < 20) {
        let addedAny = false;
        for (const key of order) {
          const item = buckets[key][round];
          if (item && selected.length < limit && !selected.includes(item)) {
            selected.push(item);
            addedAny = true;
          }
        }
        if (!addedAny) break;
        round += 1;
      }
    };

    if (filterCat === 'Semua') {
      const siauHighlight =
        pool.find((f) => /Puncak Laine/i.test(f.properties?.NAMA_OBJEK || '')) ||
        pool.find((f) => normalizeKecamatan(f.properties?.KECAMATAN).toLowerCase().startsWith('siau'));
      const tagHighlight =
        pool.find((f) => /SMP Negeri 1 Tagulandang|SMK N 1 Tagulandang/i.test(f.properties?.NAMA_OBJEK || '')) ||
        pool.find((f) => normalizeKecamatan(f.properties?.KECAMATAN).toLowerCase().startsWith('tagulandang'));
      const biaroHighlight =
        pool.find((f) => /Wira Beach/i.test(f.properties?.NAMA_OBJEK || '')) ||
        pool.find((f) => normalizeKecamatan(f.properties?.KECAMATAN).toLowerCase().startsWith('biaro'));
      [siauHighlight, tagHighlight, biaroHighlight].forEach((f) => {
        if (f && !selected.includes(f)) selected.push(f);
      });
      if (selected.length < 3) pickDiverse(pool, 3);
    } else {
      pickDiverse(pool, 3);
    }

    grid.innerHTML = selected
      .map((feature, idx) => {
        const p = feature.properties || {};
        const [lng, lat] = feature.geometry?.coordinates || [0, 0];
        const subKat = p.SUB_KAT || p.KATEGORI || '';
        const vis = getCategoryVisual(p.KATEGORI, subKat);
        const imgInfo = getLocationImageInfo(feature);
        const kec = normalizeKecamatan(p.KECAMATAN);
        const nama = p.NAMA_OBJEK || 'Objek Pemetaan';
        const addr = p.ALAMAT || `${p.DESA_KEL ? p.DESA_KEL + ', ' : ''}Kec. ${kec}, Kab. Kep. Sitaro`;
        return `
          <button type="button" class="featured-loc-card" data-featured-id="${escapeHTML(p.ID || '')}" style="--card-stagger: ${idx * 55}ms">
            <div class="featured-loc-media">
              <img class="featured-loc-img" src="${escapeHTML(imgInfo.url)}" alt="${escapeHTML(nama)}" loading="lazy" decoding="async" />
              <div class="featured-loc-scrim" aria-hidden="true"></div>
              ${imgInfo.isSatellite ? '<div class="featured-loc-reticle" aria-hidden="true"></div>' : ''}
              <div class="featured-loc-badges">
                <span class="featured-cat-pill" style="--pill-bg: ${escapeHTML(vis.color || '#1D5BB3')}">${escapeHTML(vis.label || subKat || p.KATEGORI)}</span>
                <span class="featured-id-pill">${escapeHTML(p.ID || '')}</span>
              </div>
              <span class="featured-sat-tag">${imgInfo.isSatellite ? 'Citra Satelit • Z16' : 'Pratinjau Lokasi'}</span>
            </div>
            <div class="featured-loc-body">
              <span class="featured-loc-kec">Kec. ${escapeHTML(kec)}</span>
              <div class="featured-loc-title">${escapeHTML(nama)}</div>
              <div class="featured-loc-addr">${escapeHTML(addr)}</div>
              <div class="featured-loc-footer">
                <span class="featured-loc-coords">${Number(lat).toFixed(4)}° LU, ${Number(lng).toFixed(4)}° BT</span>
                <span class="featured-loc-cta">Lihat di Peta <span aria-hidden="true">&rarr;</span></span>
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll('.featured-loc-card[data-featured-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.featuredId;
        if (!id) return;
        navigateToPage('map');
        setTimeout(() => openObjectDetail(id), 140);
      });
    });
  }

  function jumpHomeToIsland(islandKey, openMode = 'map') {
    const safeKey = ['siau', 'tagulandang', 'biaro'].includes(islandKey) ? islandKey : 'all';
    if (state.kecamatan !== 'Semua') {
      state.kecamatan = 'Semua';
      clearUrlFilterParams();
      applyFilters();
    }
    navigateToPage('map');
    document.querySelectorAll('.island-jump-btn[data-island]').forEach((b) => {
      b.classList.toggle('active', b.dataset.island === safeKey);
    });
    if (openMode === '3d') {
      setViewMode('3d');
      setTimeout(() => globe3D?.flyToIsland(safeKey), 420);
    } else {
      if (state.viewMode === '3d') setViewMode('2d');
      setTimeout(() => mapCore.fitToIslandCluster(safeKey), 240);
    }
  }

  // =========================================================================
  // ANIMASI BERANDA & SCROLL-REVEAL HALAMAN (BERANDA + STATISTIK)
  // =========================================================================

  function prefersReducedMotion() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function animateCountValue(el, targetVal, duration = 880) {
    if (!el) return;
    const target = Number(targetVal);
    if (!Number.isFinite(target)) return;
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function' || target <= 0) {
      el.textContent = String(target);
      return;
    }
    const startTime = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      el.textContent = String(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(step);
      else el.textContent = String(target);
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  function animateHomeKpiCounters() {
    ['home-kpi-total', 'home-kpi-school', 'home-kpi-tourism', 'home-kpi-kec'].forEach((id, idx) => {
      const el = document.getElementById(id);
      if (!el) return;
      const target = Number(el.dataset.countTarget || el.textContent || 0);
      if (target > 0) animateCountValue(el, target, 820 + idx * 75);
    });
  }

  function triggerPageScrollReveal(pageId) {
    const pageEl = document.getElementById(pageId);
    if (!pageEl) return;

    document.documentElement.classList.add('motion-enabled');

    // Replay animasi masuk Hero Beranda secara halus (hindari reset ganda saat initial boot)
    if (pageId === 'page-home') {
      if (!hasAnimatedHomeHeroOnce || !pageEl.classList.contains('home-anim-ready')) {
        hasAnimatedHomeHeroOnce = true;
        pageEl.classList.remove('home-anim-ready');
        void pageEl.offsetWidth;
        requestAnimationFrame(() => pageEl.classList.add('home-anim-ready'));
      }
    }

    const oldObs = scrollRevealObservers.get(pageId);
    if (oldObs) {
      oldObs.disconnect();
      scrollRevealObservers.delete(pageId);
    }

    const groups =
      pageId === 'page-home'
        ? [
            { sel: '.home-stat-col', stagger: 75 },
            { sel: '.home-section-head', stagger: 0 },
            { sel: '.feature-card', stagger: 85 },
            { sel: '#home-featured-grid', stagger: 0 },
            { sel: '.home-info-grid .surface-card', stagger: 100 },
            { sel: '.island-row', stagger: 75 },
            { sel: '.home-footer', stagger: 0 },
          ]
        : [
            { sel: '.page-header', stagger: 0 },
            { sel: '.exec-kpi-card', stagger: 70 },
            { sel: '.dash-row-main .surface-card', stagger: 90, isChart: true },
            { sel: '.insight-card', stagger: 75 },
            { sel: '.dash-row-split .surface-card', stagger: 95, isChart: true },
            { sel: '#kecamatan-compare-card', stagger: 0 },
            { sel: '#page-dashboard > .page-container > .surface-card:last-child', stagger: 0 },
          ];

    const targets = [];
    groups.forEach(({ sel, stagger, isChart }) => {
      pageEl.querySelectorAll(sel).forEach((el, idx) => {
        el.classList.add('reveal-on-scroll');
        if (isChart) el.classList.add('reveal-chart-card');
        el.classList.remove('is-visible');
        el.style.setProperty('--reveal-delay', `${Math.min(idx * stagger, 320)}ms`);
        targets.push(el);
      });
    });

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('is-visible'));
      if (pageId === 'page-home') animateHomeKpiCounters();
      return;
    }

    let homeCountersTriggered = false;
    const markVisible = (el) => {
      if (el.classList.contains('is-visible')) return;
      el.classList.add('is-visible');
      if (pageId === 'page-home' && !homeCountersTriggered && el.classList.contains('home-stat-col')) {
        homeCountersTriggered = true;
        animateHomeKpiCounters();
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          markVisible(entry.target);
          observer.unobserve(entry.target);
        });
      },
      {
        root: pageEl,
        threshold: 0.01,
        rootMargin: '0px 0px 48px 0px',
      }
    );

    targets.forEach((el) => observer.observe(el));

    // Jaminan anti-hilang: pindai elemen yang sudah masuk viewport segera & saat scroll ringan
    const sweepVisibleInViewport = () => {
      const rootRect = pageEl.getBoundingClientRect();
      if (!rootRect.height) return;
      targets.forEach((el) => {
        if (el.classList.contains('is-visible')) return;
        const r = el.getBoundingClientRect();
        if (r.top <= rootRect.bottom + 48 && r.bottom >= rootRect.top - 24) {
          markVisible(el);
          observer.unobserve(el);
        }
      });
    };

    requestAnimationFrame(sweepVisibleInViewport);
    setTimeout(sweepVisibleInViewport, 280);
    pageEl.addEventListener('scroll', sweepVisibleInViewport, { passive: true });
    scrollRevealObservers.set(pageId, {
      disconnect: () => {
        observer.disconnect();
        pageEl.removeEventListener('scroll', sweepVisibleInViewport);
      },
    });
  }

  function bindHomeShortcuts() {
    document.getElementById('home-shortcut-school')?.addEventListener('click', () => {
      setCategoryFilter('Sekolah');
      navigateToPage('map');
      showToast('Menampilkan 62 Fasilitas Sekolah di Kepulauan Sitaro.', 'info');
    });

    document.getElementById('home-shortcut-tourism')?.addEventListener('click', () => {
      setCategoryFilter('Pariwisata');
      navigateToPage('map');
      showToast('Menampilkan 38 Destinasi Pariwisata di Kepulauan Sitaro.', 'info');
    });

    // Tombol Scroll Cue di bagian bawah Hero
    document.getElementById('hero-scroll-cue')?.addEventListener('click', () => {
      const pageHome = document.getElementById('page-home');
      const target = document.getElementById('home-main-content');
      if (pageHome && target) {
        pageHome.scrollTo({ top: target.offsetTop - 24, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
    });

    // Footer shortcut langsung ke Mode 3D Globe
    document.getElementById('footer-open-globe-btn')?.addEventListener('click', () => {
      navigateToPage('map');
      setViewMode('3d');
    });

    // Klik kartu Spotlight di Hero Radar Deck -> langsung buka detail lokasi di peta
    document.getElementById('hero-spotlight-btn')?.addEventListener('click', (e) => {
      const id = e.currentTarget?.dataset?.featureId;
      if (!id) {
        navigateToPage('map');
        return;
      }
      navigateToPage('map');
      setTimeout(() => openObjectDetail(id), 140);
    });

    // Seluruh tombol lompat cepat gugus pulau di Beranda (Peta Siluet & 3 Gugus Pulau) + hover highlight sinkron
    document.querySelectorAll('[data-home-island]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const islandKey = btn.dataset.homeIsland || 'all';
        const mode = btn.dataset.openMode || 'map';
        jumpHomeToIsland(islandKey, mode);
      });
      if (btn.classList.contains('island-row-interactive')) {
        btn.addEventListener('mouseenter', () => {
          const key = btn.dataset.homeIsland;
          document.querySelectorAll('.arch-island-tag[data-home-island]').forEach((t) => {
            t.classList.toggle('is-highlighted', t.dataset.homeIsland === key);
          });
        });
        btn.addEventListener('mouseleave', () => {
          document.querySelectorAll('.arch-island-tag.is-highlighted').forEach((t) => {
            t.classList.remove('is-highlighted');
          });
        });
      }
    });

    // Tombol Scene Switcher 3 Pulau Minimalis di Hero (01 Pulau Siau / 02 Tagulandang / 03 Pulau Biaro)
    document.querySelectorAll('.scene-tab[data-scene-target]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const targetScene = tab.dataset.sceneTarget;
        if (targetScene) setActiveHeroScene(targetScene, true);
      });
    });

    // Filter tabs Sorotan Lokasi Kepulauan Sitaro (Semua / Sekolah / Pariwisata)
    document.querySelectorAll('.featured-tab[data-featured-filter]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const nextFilter = tab.dataset.featuredFilter || 'Semua';
        document.querySelectorAll('.featured-tab[data-featured-filter]').forEach((t) => {
          const isAct = t === tab;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });
        renderHomeFeaturedLocations(nextFilter);
      });
    });

    // Reading Progress Indicator di bagian atas Beranda
    const pageHome = document.getElementById('page-home');
    const progressEl = document.getElementById('home-scroll-progress');
    if (pageHome && progressEl) {
      let ticking = false;
      pageHome.addEventListener(
        'scroll',
        () => {
          if (ticking) return;
          ticking = true;
          requestAnimationFrame(() => {
            const maxScroll = Math.max(1, pageHome.scrollHeight - pageHome.clientHeight);
            const ratio = Math.min(1, Math.max(0, pageHome.scrollTop / maxScroll));
            progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
            ticking = false;
          });
        },
        { passive: true }
      );
    }

    // Desktop Fine-Pointer Pro Micro-Interactions: 3D Parallax Radar Deck + Spotlight Glow pada Feature Cards
    const supportsHover =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !prefersReducedMotion();

    if (supportsHover) {
      const radarDeck = document.getElementById('hero-radar-deck');
      if (radarDeck) {
        let rafId = null;
        radarDeck.addEventListener('mousemove', (e) => {
          if (rafId) return;
          rafId = requestAnimationFrame(() => {
            const r = radarDeck.getBoundingClientRect();
            const nx = (e.clientX - r.left) / r.width - 0.5;
            const ny = (e.clientY - r.top) / r.height - 0.5;
            radarDeck.style.transform = `rotateY(${(nx * 7).toFixed(2)}deg) rotateX(${(-ny * 6).toFixed(2)}deg)`;
            rafId = null;
          });
        });
        radarDeck.addEventListener('mouseleave', () => {
          radarDeck.style.transform = '';
        });
      }

      document.querySelectorAll('#page-home .feature-card').forEach((card) => {
        card.addEventListener('mousemove', (e) => {
          const r = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`);
          card.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`);
        });
      });
    }
  }

  // =========================================================================
  // ROUTER 5 HALAMAN PENUH + RIWAYAT NAVIGASI TOMBOL KEMBALI
  // =========================================================================
  function updateBackButtonUI() {
    const backBtn = document.getElementById('nav-back-btn');
    if (!backBtn) return;
    const isSubPage = state.activePage !== 'home';
    backBtn.classList.toggle('hidden', !isSubPage);
    if (isSubPage) {
      const prevKey = pageHistory.length > 0 ? pageHistory[pageHistory.length - 1] : 'home';
      const prevLabel = PAGE_LABELS[prevKey] || 'Beranda';
      backBtn.title = `Kembali ke ${prevLabel}`;
      backBtn.setAttribute('aria-label', `Kembali ke ${prevLabel}`);
    }
  }

  function handleSmartBack() {
    const detailDrawer = document.getElementById('object-detail-drawer');
    if (state.activePage === 'map' && detailDrawer?.classList.contains('open')) {
      closeObjectDetail();
      return;
    }
    const prev = pageHistory.length > 0 ? pageHistory.pop() : 'home';
    navigateToPage(prev || 'home', { fromBack: true });
  }

  function navigateToPage(pageKey, options = {}) {
    const allowed = ['home', 'map', 'dashboard', 'analysis', 'data'];
    const target = allowed.includes(pageKey) ? pageKey : 'home';
    const prevPage = state.activePage;

    if (!options.fromBack && !options.skipHistory && prevPage && prevPage !== target) {
      pageHistory.push(prevPage);
      if (pageHistory.length > 30) pageHistory.shift();
      try {
        // Selalu gunakan URL bersih tanpa query sisa (?page=map) agar reload/buka ulang di HP & Laptop selalu mulai di Beranda
        window.history.pushState({ sitaroPage: target }, '', window.location.pathname);
      } catch {
        // Abaikan pada origin file:// yang membatasi pushState
      }
    } else if (!options.skipHistory && target === 'home' && window.location.search) {
      try {
        window.history.replaceState({ sitaroPage: 'home' }, '', window.location.pathname);
      } catch {
        // Abaikan pada origin file://
      }
    }

    state.activePage = target;
    updateBackButtonUI();
    closeAllActiveFilterPanels();

    // Sinkronisasi pill navigasi desktop & mobile
    document.querySelectorAll('.nav-pill[data-page]').forEach((btn) => {
      const active = btn.getAttribute('data-page') === target;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    document.querySelectorAll('.mobile-nav-item[data-page]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-page') === target);
    });

    closeMobileNav();

    const pageHome = document.getElementById('page-home');
    const mapWorkspace = document.getElementById('map-workspace');
    const pageDashboard = document.getElementById('page-dashboard');
    const pageData = document.getElementById('page-data');
    const topBar = document.getElementById('map-top-bar');
    const locDrawer = document.getElementById('location-drawer');
    const gisPanel = document.getElementById('gis-panel');

    // Tutup popup Leaflet & hover card lama saat berpindah halaman agar tidak pernah tertinggal/berlapis di halaman lain
    mapCore.closePopup();
    hideMapHoverCard(true);

    if (target === 'analysis' && state.viewMode === '3d') {
      setViewMode('2d');
    }

    const isMapPage = target === 'map' || target === 'analysis';
    if (target !== 'home') hasAnimatedHomeHeroOnce = false;
    pageHome?.classList.toggle('hidden', target !== 'home');
    mapWorkspace?.classList.toggle('hidden', !isMapPage);
    pageDashboard?.classList.toggle('hidden', target !== 'dashboard');
    pageData?.classList.toggle('hidden', target !== 'data');

    // Halus page-entering micro-transition saat pindah halaman
    const activeSection =
      target === 'home' ? pageHome : isMapPage ? mapWorkspace : target === 'dashboard' ? pageDashboard : pageData;
    if (activeSection && !prefersReducedMotion()) {
      activeSection.classList.remove('page-entering');
      void activeSection.offsetWidth;
      activeSection.classList.add('page-entering');
    }

    if (isMapPage) {
      mapWorkspace?.classList.toggle('mode-analysis', target === 'analysis');
      topBar?.classList.toggle('hidden', target !== 'map');
      locDrawer?.classList.toggle('hidden', target !== 'map');
      gisPanel?.classList.toggle('hidden', target !== 'analysis');

      updateFloatingOverlays();
      mapCore.collapseLayerControl();

      if (state.viewMode === '3d') {
        requestAnimationFrame(() => globe3D?.resize());
      } else {
        requestAnimationFrame(() => {
          mapCore.invalidateSize();
          requestAnimationFrame(() => {
            mapCore.invalidateSize();
            const hasData = Boolean(state.kabupatenGeoJSON || state.kecamatanGeoJSON || state.allFeatures.length > 0);
            if (!state.hasFittedMapOnce && hasData) {
              if (mapCore.fitDefaultBounds({ padding: [45, 45], maxZoom: 10, animate: false })) {
                state.hasFittedMapOnce = true;
              }
            }
          });
          setTimeout(() => mapCore.invalidateSize(), 180);
        });
      }
    } else if (target === 'home') {
      hideMapHoverCard(true);
      if (mapCore.isMeasureActive()) mapCore.setMeasureActive(false);
      if (pageHome) pageHome.scrollTop = 0;
      requestAnimationFrame(() => {
        invalidateHeroSatelliteMaps();
        triggerPageScrollReveal('page-home');
      });
    } else if (target === 'dashboard') {
      hideMapHoverCard(true);
      if (mapCore.isMeasureActive()) mapCore.setMeasureActive(false);
      if (pageDashboard) pageDashboard.scrollTop = 0;
      requestAnimationFrame(() => {
        triggerPageScrollReveal('page-dashboard');
        dashboard.onPageShow();
      });
    } else if (target === 'data') {
      hideMapHoverCard(true);
      if (mapCore.isMeasureActive()) mapCore.setMeasureActive(false);
      renderMasterTable(state.filteredFeatures);
    }
  }

  function setViewMode(mode = '2d') {
    const nextMode = mode === '3d' ? '3d' : '2d';
    if (nextMode === '3d' && state.activePage !== 'map') {
      navigateToPage('map');
    }

    hideMapHoverCard(true);
    const mapEl = document.getElementById('map');
    const globeControls = document.getElementById('globe-controls-bar');
    const globeRightToolbar = document.getElementById('globe-right-toolbar');
    const globeLegendEl = document.getElementById('globe-legend');
    const clusterBlock = document.getElementById('cluster-filter-block');
    const clusterBtn = document.getElementById('cluster-toggle-btn');

    if (nextMode === '3d') {
      if (mapCore.isMeasureActive()) mapCore.setMeasureActive(false);

      // Saat pertama masuk 3D Globe dari mode Terang OSM, gunakan citra Satellite agar bola Bumi tampil realistis
      if (!state.hasOpenedGlobeOnce) {
        state.hasOpenedGlobeOnce = true;
        if (!state.darkMode && mapCore.getCurrentBasemap() === 'osm') {
          mapCore.setBasemap('satellite');
        }
      }

      globe3D.setBasemap(mapCore.getCurrentBasemap());
      globe3D.setTheme(state.darkMode);
      globe3D.setData(state.filteredFeatures, state.kecamatanGeoJSON, state.kabupatenGeoJSON);

      const ok = globe3D.setActive(true);
      if (!ok) return;

      state.viewMode = '3d';
      mapEl?.classList.add('hidden');
      globeControls?.classList.remove('hidden');
      globeRightToolbar?.classList.remove('hidden');
      globeLegendEl?.classList.remove('hidden');
      renderGlobeLegend();
      if (window.lucide) window.lucide.createIcons();
      clusterBlock?.classList.add('hidden');
      clusterBtn?.classList.add('hidden');
    } else {
      state.viewMode = '2d';
      globe3D.setActive(false);
      mapEl?.classList.remove('hidden');
      globeControls?.classList.add('hidden');
      globeRightToolbar?.classList.add('hidden');
      globeLegendEl?.classList.add('hidden');
      clusterBlock?.classList.remove('hidden');
      clusterBtn?.classList.remove('hidden');
      requestAnimationFrame(() => mapCore.invalidateSize());
    }

    document.querySelectorAll('.view-mode-btn[data-view-mode]').forEach((btn) => {
      const isMatch = btn.dataset.viewMode === state.viewMode;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-pressed', String(isMatch));
    });
  }

  function closeMobileNav() {
    document.getElementById('mobile-nav-drawer')?.classList.add('hidden');
    document.getElementById('mobile-nav-toggle')?.setAttribute('aria-expanded', 'false');
  }

  function bindTopNavbarAndRouting() {
    document.getElementById('brand-home-btn')?.addEventListener('click', () => navigateToPage('home'));
    document.getElementById('nav-back-btn')?.addEventListener('click', () => handleSmartBack());
    window.addEventListener('popstate', (ev) => {
      const targetPage = ev.state?.sitaroPage;
      if (targetPage && targetPage !== state.activePage) {
        if (pageHistory.length > 0) pageHistory.pop();
        navigateToPage(targetPage, { fromBack: true });
      } else if (state.activePage !== 'home') {
        handleSmartBack();
      }
    });
    updateBackButtonUI();

    document.getElementById('hero-open-globe-btn')?.addEventListener('click', () => {
      navigateToPage('map');
      setTimeout(() => setViewMode('3d'), 80);
    });

    document.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => navigateToPage(btn.getAttribute('data-page')));
    });

    const mobileToggle = document.getElementById('mobile-nav-toggle');
    const mobileDrawer = document.getElementById('mobile-nav-drawer');
    mobileToggle?.addEventListener('click', () => {
      const willOpen = mobileDrawer?.classList.contains('hidden');
      mobileDrawer?.classList.toggle('hidden', !willOpen);
      mobileToggle.setAttribute('aria-expanded', String(Boolean(willOpen)));
    });

    document.getElementById('dash-open-map-btn')?.addEventListener('click', () => navigateToPage('map'));
    document.getElementById('dash-export-excel-btn')?.addEventListener('click', () => {
      exportToExcel(state.allFeatures, { scope: 'all', isActivelyFiltered: false }, showToast);
    });

    window.addEventListener('beforeprint', () => mapCore.invalidateSize());
    window.addEventListener('afterprint', () => setTimeout(() => mapCore.invalidateSize(), 180));
  }

  // =========================================================================
  // FLOATING TOP BAR, LOCATION DRAWER, GIS PANEL & BASEMAP POPOVER
  // =========================================================================
  function updateFloatingOverlays() {
    const reopenBtn = document.getElementById('floating-reopen-btn');
    const bottomLeftDock = document.getElementById('map-bottom-left-dock');
    const topLeftDock = document.getElementById('map-top-left-dock');
    const showReopen = state.activePage === 'analysis' && state.gisCollapsed;

    if (reopenBtn) {
      reopenBtn.classList.toggle('hidden', !showReopen);
    }

    const drawerOpenDesktop = state.activePage === 'map' && state.locationDrawerOpen && !isMobileViewport();
    const gisOpenDesktop = state.activePage === 'analysis' && !state.gisCollapsed && !isMobileViewport();

    if (bottomLeftDock) {
      bottomLeftDock.classList.toggle('drawer-open-offset', drawerOpenDesktop);
      bottomLeftDock.classList.toggle('gis-open-offset', gisOpenDesktop);
    }

    if (topLeftDock) {
      topLeftDock.classList.toggle('drawer-open-offset', drawerOpenDesktop);
      topLeftDock.classList.toggle('gis-open-offset', gisOpenDesktop);
      topLeftDock.classList.toggle('reopen-open-offset', showReopen && !isMobileViewport());
    }
  }

  function setLocationDrawerOpen(open) {
    state.locationDrawerOpen = Boolean(open);
    const drawer = document.getElementById('location-drawer');
    const toggleBtn = document.getElementById('location-drawer-toggle-btn');

    drawer?.classList.toggle('drawer-collapsed', !state.locationDrawerOpen);
    toggleBtn?.setAttribute('aria-expanded', String(state.locationDrawerOpen));
    updateFloatingOverlays();
  }

  function setGisPanelCollapsed(collapsed) {
    state.gisCollapsed = Boolean(collapsed);
    const panel = document.getElementById('gis-panel');
    panel?.classList.toggle('panel-collapsed', state.gisCollapsed);
    updateFloatingOverlays();
    setTimeout(() => mapCore.invalidateSize(), 240);
  }

  function setMobileGisDrawerOpen(open) {
    const panel = document.getElementById('gis-panel');
    if (!panel) return;
    panel.classList.toggle('mobile-open', open);
    panel.querySelector('.mobile-drawer-handle')?.setAttribute('aria-expanded', String(open));
  }

  function bindMapTopBarAndDrawers() {
    const topBar = document.getElementById('map-top-bar');

    // Tombol tutup (x) pada pill status analisis di peta
    document.getElementById('map-status-close-btn')?.addEventListener('click', () => {
      if (activeStatusType === 'buffer') {
        analysis.clearBuffer();
        showToast('Analisis buffer dibersihkan dari peta.', 'info');
      } else if (activeStatusType === 'nearest') {
        analysis.clearNearest();
        showToast('Analisis jarak terdekat dibersihkan dari peta.', 'info');
      } else if (activeStatusType === 'choropleth') {
        const choroToggle = document.getElementById('choropleth-toggle');
        if (choroToggle) choroToggle.checked = false;
        state.choroplethEnabled = false;
        analysis.setChoropleth(false, state.choroplethMetric, state.darkMode);
        showToast('Peta tematik kecamatan dinonaktifkan.', 'info');
      } else {
        setMapStatus('');
      }
    });

    // Location Drawer Toggle
    document.getElementById('location-drawer-toggle-btn')?.addEventListener('click', () => {
      closeMobileFiltersPopover();
      setLocationDrawerOpen(!state.locationDrawerOpen);
    });

    document.getElementById('location-drawer-close-btn')?.addEventListener('click', () => {
      closeObjectDetail();
      setLocationDrawerOpen(false);
    });

    // Backdrop terpadu untuk Bottom Sheet Filter di HP + manajemen agar hanya 1 panel filter terbuka sekaligus
    const filterSheetBackdrop = document.getElementById('filter-sheet-backdrop');
    const registeredFilterClosers = [];

    const syncFilterBackdrop = () => {
      if (!filterSheetBackdrop) return;
      const anyOpen = Boolean(document.querySelector('.filter-tray-panel.is-open, .card-filter-popover.is-open'));
      filterSheetBackdrop.classList.toggle('hidden', !anyOpen);
    };

    const closeAllFilterPanels = (exceptFn = null) => {
      registeredFilterClosers.forEach((fn) => {
        if (fn !== exceptFn) fn();
      });
      syncFilterBackdrop();
    };

    filterSheetBackdrop?.addEventListener('click', () => closeAllFilterPanels());

    // Reusable Click + Pull/Drag Collapsible Filter Tray (Berlaku di Peta Interaktif & Data Master pada HP & PC/Laptop)
    function bindCollapsibleFilterTray({
      shellEl,
      toggleBtn,
      pullHandle,
      trayEl,
      grabberEl,
      doneBtn,
    }) {
      if (!trayEl) return () => {};
      let suppressNextClick = false;

      const setTrayOpen = (open) => {
        const next = Boolean(open);
        if (next) closeAllFilterPanels(closeSelf);
        trayEl.classList.toggle('is-open', next);
        trayEl.classList.toggle('mobile-filters-open', next);
        trayEl.setAttribute('aria-hidden', String(!next));
        toggleBtn?.setAttribute('aria-expanded', String(next));
        toggleBtn?.classList.toggle('is-open', next);
        pullHandle?.classList.toggle('is-open', next);
        shellEl?.classList.toggle('filter-host-elevated', next);
        shellEl?.closest('.surface-card')?.classList.toggle('filter-host-elevated', next);
        syncFilterBackdrop();
      };

      const closeSelf = () => setTrayOpen(false);
      registeredFilterClosers.push(closeSelf);

      const isOpen = () => trayEl.classList.contains('is-open');

      const attachPullDrag = (el, mode) => {
        if (!el) return;
        let startY = null;
        let dragged = false;

        el.addEventListener('pointerdown', (e) => {
          if (e.button !== undefined && e.button !== 0) return;
          startY = e.clientY;
          dragged = false;
        });

        window.addEventListener('pointermove', (e) => {
          if (startY === null) return;
          const dy = e.clientY - startY;
          if (Math.abs(dy) >= 18) {
            dragged = true;
            if (mode === 'open-or-toggle' && dy >= 18 && !isOpen()) {
              setTrayOpen(true);
              startY = null;
            } else if ((mode === 'close-only' || isOpen()) && ((isMobileViewport() && dy >= 22) || (!isMobileViewport() && dy <= -18))) {
              setTrayOpen(false);
              startY = null;
            }
          }
        });

        window.addEventListener('pointerup', () => {
          if (dragged) {
            suppressNextClick = true;
            setTimeout(() => {
              suppressNextClick = false;
            }, 60);
          }
          startY = null;
          dragged = false;
        });
      };

      const handleToggleClick = (e) => {
        e.stopPropagation();
        if (suppressNextClick) return;
        setTrayOpen(!isOpen());
      };

      toggleBtn?.addEventListener('click', handleToggleClick);
      pullHandle?.addEventListener('click', handleToggleClick);
      grabberEl?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (suppressNextClick) return;
        setTrayOpen(false);
      });
      doneBtn?.addEventListener('click', () => setTrayOpen(false));

      attachPullDrag(toggleBtn, 'open-or-toggle');
      attachPullDrag(pullHandle, 'open-or-toggle');
      attachPullDrag(grabberEl, 'close-only');

      document.addEventListener('click', (e) => {
        if (!isOpen()) return;
        if (shellEl && !shellEl.contains(e.target)) setTrayOpen(false);
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen()) setTrayOpen(false);
      });

      return closeSelf;
    }

    // Reusable Click-to-Reveal Card Filter Popover (Statistik & Export Studio — HP & PC/Laptop)
    function bindCardFilterPopover({ wrapId, btnId, popoverId, autoCloseOnClickSel = null }) {
      const wrap = document.getElementById(wrapId);
      const btn = document.getElementById(btnId);
      const pop = document.getElementById(popoverId);
      if (!wrap || !btn || !pop) return;

      const setOpen = (open) => {
        const next = Boolean(open);
        if (next) closeAllFilterPanels(closeSelf);
        pop.classList.toggle('is-open', next);
        pop.setAttribute('aria-hidden', String(!next));
        btn.classList.toggle('is-open', next);
        btn.setAttribute('aria-expanded', String(next));
        wrap.classList.toggle('filter-host-elevated', next);
        wrap.closest('.surface-card')?.classList.toggle('filter-host-elevated', next);
        syncFilterBackdrop();
      };

      const closeSelf = () => setOpen(false);
      registeredFilterClosers.push(closeSelf);

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(!pop.classList.contains('is-open'));
      });

      pop.addEventListener('click', (e) => {
        e.stopPropagation();
        if (autoCloseOnClickSel && e.target.closest(autoCloseOnClickSel)) {
          setTimeout(() => setOpen(false), 90);
        }
      });

      document.addEventListener('click', (e) => {
        if (!pop.classList.contains('is-open')) return;
        if (!wrap.contains(e.target)) setOpen(false);
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && pop.classList.contains('is-open')) setOpen(false);
      });
    }

    const closeMapFilterTray = bindCollapsibleFilterTray({
      shellEl: topBar,
      toggleBtn: document.getElementById('mobile-filter-toggle-btn'),
      pullHandle: null,
      trayEl: document.getElementById('top-bar-filters-group'),
      grabberEl: null,
      doneBtn: document.getElementById('map-filter-done-btn'),
    });

    bindCollapsibleFilterTray({
      shellEl: document.getElementById('master-filter-shell'),
      toggleBtn: document.getElementById('master-filter-toggle-btn'),
      pullHandle: null,
      trayEl: document.getElementById('master-filters-tray'),
      grabberEl: null,
      doneBtn: document.getElementById('master-filter-done-btn'),
    });

    bindCardFilterPopover({
      wrapId: 'chart-mode-filter-wrap',
      btnId: 'chart-mode-filter-btn',
      popoverId: 'chart-mode-filter-popover',
      autoCloseOnClickSel: '[data-chart-mode]',
    });

    bindCardFilterPopover({
      wrapId: 'compare-filter-wrap',
      btnId: 'compare-filter-btn',
      popoverId: 'compare-filter-popover',
    });

    bindCardFilterPopover({
      wrapId: 'rank-sort-filter-wrap',
      btnId: 'rank-sort-filter-btn',
      popoverId: 'rank-sort-filter-popover',
      autoCloseOnClickSel: '[data-rank-sort]',
    });

    bindCardFilterPopover({
      wrapId: 'export-scope-filter-wrap',
      btnId: 'export-scope-filter-btn',
      popoverId: 'export-scope-filter-popover',
      autoCloseOnClickSel: 'input[name="export-scope"]',
    });

    const closeMobileFiltersPopover = closeAllFilterPanels;
    closeAllActiveFilterPanels = closeAllFilterPanels;

    // GIS Panel Collapse / Reopen / Mobile Drawer
    document.getElementById('gis-collapse-btn')?.addEventListener('click', () => setGisPanelCollapsed(true));
    document.getElementById('floating-reopen-btn')?.addEventListener('click', () => setGisPanelCollapsed(false));

    document.querySelectorAll('[data-drawer-toggle="gis-panel"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const panel = document.getElementById('gis-panel');
        setMobileGisDrawerOpen(!panel?.classList.contains('mobile-open'));
      });
    });

    // Floating Basemap Switcher Popover (sibling dari #map, hentikan propagasi native agar click-outside tidak mengganggu)
    const basemapWrap = document.getElementById('basemap-control');
    const trigger = document.getElementById('basemap-trigger-btn');
    const popover = document.getElementById('basemap-popover');

    const closePopover = () => {
      popover?.classList.add('hidden');
      trigger?.setAttribute('aria-expanded', 'false');
    };

    trigger?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = popover?.classList.contains('hidden');
      popover?.classList.toggle('hidden', !willOpen);
      trigger.setAttribute('aria-expanded', String(Boolean(willOpen)));
    });

    popover?.querySelectorAll('[data-basemap]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const key = btn.dataset.basemap;
        if (key) {
          mapCore.setBasemap(key);
          closePopover();
        }
      });
    });

    popover?.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    document.addEventListener('click', (e) => {
      if (!popover || popover.classList.contains('hidden')) return;
      if (basemapWrap && !basemapWrap.contains(e.target)) closePopover();
    });

    window.addEventListener('resize', () => {
      updateFloatingOverlays();
    });

    // Switcher Proyeksi 2D Peta | 3D Globe & Kontrol Kamera 3D
    document.querySelectorAll('.view-mode-btn[data-view-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setViewMode(btn.dataset.viewMode || '2d');
      });
    });

    document.getElementById('globe-earth-btn')?.addEventListener('click', () => globe3D.flyToEarthGlobe());
    document.getElementById('globe-orbit-btn')?.addEventListener('click', () => globe3D.toggleOrbit());
    document.getElementById('globe-tilt-btn')?.addEventListener('click', () => globe3D.toggleTilt());
    document.getElementById('globe-relief-btn')?.addEventListener('click', () => globe3D.toggleRelief());

    document.getElementById('globe-reset-view-btn')?.addEventListener('click', () => {
      document.querySelectorAll('.island-jump-btn[data-island]').forEach((b) => {
        b.classList.toggle('active', b.dataset.island === 'all');
      });
      globe3D.flyToIsland('all');
      showToast('Tampilan 3D dikembalikan ke seluruh wilayah Sitaro.', 'info');
    });

    document.getElementById('globe-share-btn')?.addEventListener('click', () => copyShareablePermalink());

    document.getElementById('globe-fullscreen-btn')?.addEventListener('click', () => {
      const target = document.getElementById('map-workspace') || document.documentElement;
      if (!document.fullscreenElement) target.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });

    document.addEventListener('fullscreenchange', () => {
      const btn = document.getElementById('globe-fullscreen-btn');
      if (!btn) return;
      const isFs = Boolean(document.fullscreenElement);
      btn.classList.toggle('active', isFs);
      btn.innerHTML = isFs
        ? '<i data-lucide="minimize-2" class="icon-sm"></i>'
        : '<i data-lucide="maximize-2" class="icon-sm"></i>';
      if (window.lucide) window.lucide.createIcons();
    });

    // Quick-Jump 3 Gugus Pulau Kepulauan Sitaro (Sinkron 2D & 3D Globe)
    document.querySelectorAll('.island-jump-btn[data-island]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const islandKey = btn.dataset.island || 'all';
        document.querySelectorAll('.island-jump-btn[data-island]').forEach((b) => {
          b.classList.toggle('active', b.dataset.island === islandKey);
        });

        // Bila sedang terfilter kecamatan di pulau lain (atau klik "Semua"), otomatis lepas filter kecamatan agar objek di pulau tujuan langsung tampil
        if (state.kecamatan !== 'Semua') {
          const kecLower = state.kecamatan.toLowerCase();
          const belongsToTarget =
            (islandKey === 'siau' && kecLower.startsWith('siau')) ||
            (islandKey === 'tagulandang' && kecLower.startsWith('tagulandang')) ||
            (islandKey === 'biaro' && kecLower.startsWith('biaro'));
          if (islandKey === 'all' || !belongsToTarget) {
            state.kecamatan = 'Semua';
            clearUrlFilterParams();
            applyFilters();
          }
        }

        if (state.viewMode === '3d') {
          globe3D.flyToIsland(islandKey);
        } else {
          mapCore.fitToIslandCluster(islandKey);
        }
      });
    });

    // Alat Ukur Jarak & Luas (Turf.js)
    document.querySelectorAll('.measure-mode-btn[data-measure-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mapCore.setMeasureMode(btn.dataset.measureMode || 'distance');
      });
    });
    document.getElementById('measure-undo-btn')?.addEventListener('click', () => mapCore.undoMeasurePoint());
    document.getElementById('measure-clear-btn')?.addEventListener('click', () => mapCore.clearMeasure());
    document.getElementById('measure-close-btn')?.addEventListener('click', () => mapCore.setMeasureActive(false));
  }

  // =========================================================================
  // SHAREABLE URL PERMALINK (BAGIKAN KONDISI PETA & FILTER)
  // =========================================================================
  function buildShareableUrl() {
    const url = new URL(window.location.href);
    const params = new URLSearchParams();
    params.set('page', state.activePage);

    if (state.category !== 'Semua') params.set('cat', state.category);
    if (state.subkategori !== 'Semua') params.set('subkat', state.subkategori);
    if (state.kecamatan !== 'Semua') params.set('kec', state.kecamatan);
    if (state.searchQuery.trim()) params.set('q', state.searchQuery.trim());

    const activeBasemap = mapCore.getCurrentBasemap();
    if (activeBasemap && activeBasemap !== 'osm') params.set('basemap', activeBasemap);
    if (state.selectedDetailId) params.set('id', state.selectedDetailId);

    if (state.activePage === 'map' || state.activePage === 'analysis') {
      if (state.viewMode === '3d') params.set('view', '3d');
      const cam = state.viewMode === '3d' ? globe3D.getCameraState() : null;
      const center = cam ? { lat: cam.lat, lng: cam.lng } : mapCore.map.getCenter();
      const zoom = cam ? cam.zoom : mapCore.map.getZoom();
      if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
        params.set('lat', center.lat.toFixed(5));
        params.set('lng', center.lng.toFixed(5));
        params.set('z', String(Math.round(zoom)));
      }
    }

    url.search = params.toString();
    return url.toString();
  }

  function clearUrlFilterParams() {
    if (!window.location.search || !window.history || typeof window.history.replaceState !== 'function') return;
    try {
      const url = new URL(window.location.href);
      ['cat', 'subkat', 'kec', 'q', 'id', 'lat', 'lng', 'z'].forEach((k) => url.searchParams.delete(k));
      const nextSearch = url.searchParams.toString();
      const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
      window.history.replaceState(null, '', nextUrl);
    } catch (_err) {
      // Abaikan bila dijalankan via protokol file://
    }
  }

  async function copyShareablePermalink() {
    try {
      const shareUrl = buildShareableUrl();
      await copyTextToClipboard(shareUrl);
      showToast('Tautan kondisi peta berhasil disalin ke clipboard!', 'success');
    } catch (_err) {
      showToast('Gagal menyalin tautan peta ke clipboard.', 'warning');
    }
  }

  function applyUrlPermalinkState(rawSearch = window.location.search) {
    const params = new URLSearchParams(rawSearch || '');
    if (!params.toString()) return;

    const cleanUrl = () => {
      try {
        window.history.replaceState({ sitaroPage: state.activePage }, '', window.location.pathname);
      } catch {
        // Abaikan pada origin file://
      }
    };

    // Jika halaman di-reload biasa (mis. refresh di HP/laptop dengan URL sisa ?page=map), selalu kembali bersih ke Beranda
    const navEntry = performance.getEntriesByType?.('navigation')?.[0];
    const isReload = navEntry?.type === 'reload';
    const pId = params.get('id');
    if (isReload && !pId) {
      navigateToPage('home', { skipHistory: true });
      cleanUrl();
      return;
    }

    const pPage = params.get('page');
    const pCat = params.get('cat');
    const pSubkat = params.get('subkat');
    const pKec = params.get('kec');
    const pQuery = params.get('q');
    const pBasemap = params.get('basemap');
    const pView = params.get('view');
    const pLat = parseFloat(params.get('lat') || '');
    const pLng = parseFloat(params.get('lng') || '');
    const pZoom = parseInt(params.get('z') || '', 10);

    // Bedakan tautan berbagi peta eksplisit (memiliki id/koordinat/filter/3d) vs URL sisa kosong (?page=map) atau tracking (?fbclid, ?utm_*)
    const hasExplicitMapPayload = Boolean(
      pId ||
      (Number.isFinite(pLat) && Number.isFinite(pLng)) ||
      pView === '3d' ||
      pCat ||
      pSubkat ||
      pKec ||
      pQuery
    );

    if (!hasExplicitMapPayload) {
      if (pPage && ['dashboard', 'analysis', 'data'].includes(pPage)) {
        navigateToPage(pPage, { skipHistory: true });
      } else {
        navigateToPage('home', { skipHistory: true });
      }
      cleanUrl();
      return;
    }

    if (pCat && ['Semua', 'Sekolah', 'Pariwisata'].includes(pCat)) {
      state.category = pCat;
      populateSubkategoriDropdown();
    }
    if (pSubkat) state.subkategori = pSubkat;
    if (pKec) state.kecamatan = normalizeKecamatan(pKec);
    if (pQuery) state.searchQuery = pQuery;

    if (pCat || pSubkat || pKec || pQuery) {
      applyFilters();
    }

    if (pBasemap && CONFIG.BASEMAPS[pBasemap]) {
      mapCore.setBasemap(pBasemap);
    }

    const targetPage = pPage && ['home', 'map', 'dashboard', 'analysis', 'data'].includes(pPage)
      ? pPage
      : 'map';

    navigateToPage(targetPage, { skipHistory: true });
    cleanUrl();

    const is3DPermalink = params.get('view') === '3d' && (targetPage === 'map' || !targetPage);
    if (is3DPermalink) {
      setTimeout(() => {
        setViewMode('3d');
        if (Number.isFinite(pLat) && Number.isFinite(pLng) && Number.isFinite(pZoom)) {
          setTimeout(() => globe3D.setCamera(pLat, pLng, pZoom), 750);
        }
      }, 120);
    }

    if (pId) {
      setTimeout(() => {
        if (mapCore.focusFeature(pId)) {
          openObjectDetail(pId);
          state.hasFittedMapOnce = true;
        }
      }, 240);
    } else if (Number.isFinite(pLat) && Number.isFinite(pLng) && Number.isFinite(pZoom)) {
      setTimeout(() => {
        mapCore.map.setView([pLat, pLng], Math.min(20, Math.max(8, pZoom)), { animate: false });
        state.hasFittedMapOnce = true;
      }, 220);
    } else if (pKec && targetPage === 'map') {
      setTimeout(() => {
        mapCore.fitToKecamatanPolygon(state.kecamatan);
        state.hasFittedMapOnce = true;
      }, 220);
    }
  }

  // =========================================================================
  // DARK MODE / LIGHT MODE (TOMBOL IKON SAJA — TANPA TEKS & TANPA TOAST)
  // =========================================================================
  function syncThemeToggleUI(isDark) {
    const toggleBtn = document.getElementById('theme-toggle');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(isDark));
      const hint = isDark
        ? 'Mode Gelap aktif — klik untuk beralih ke Mode Terang'
        : 'Mode Terang aktif — klik untuk beralih ke Mode Gelap';
      toggleBtn.setAttribute('aria-label', hint);
      toggleBtn.setAttribute('title', hint);
    }
  }

  function applyTheme(isDark, persist = true) {
    state.darkMode = Boolean(isDark);
    document.documentElement.setAttribute('data-theme', state.darkMode ? 'dark' : 'light');
    syncThemeToggleUI(state.darkMode);

    if (persist) {
      localStorage.setItem('sitaro_theme_v2', state.darkMode ? 'dark' : 'light');
    }

    if (state.darkMode) {
      mapCore.setBasemap('dark');
    } else if (
      mapCore.getCurrentBasemap() === 'dark' ||
      Boolean(document.querySelector('.leaflet-layer.basemap-dark-layer')) ||
      mapCore.hasDarkBasemapActive()
    ) {
      mapCore.setBasemap('osm');
    }

    if (state.kabupatenGeoJSON) {
      mapCore.renderKabupaten(state.kabupatenGeoJSON, state.darkMode);
    }
    globe3D?.setTheme(state.darkMode);
    globe3D?.setBasemap(mapCore.getCurrentBasemap());
    analysis.refreshTheme(state.darkMode);
    dashboard.updateTheme(state.darkMode);
  }

  function bindThemeToggle() {
    const toggleBtn = document.getElementById('theme-toggle');
    toggleBtn?.addEventListener('click', () => {
      applyTheme(!state.darkMode, true);
    });
  }

  // =========================================================================
  // PANEL DETAIL OBJEK + FOTO FALLBACK
  // =========================================================================
  function getFallbackIconName(kategori, subKat) {
    const s = String(subKat || '').toLowerCase();
    if (kategori === 'Sekolah') {
      if (s.includes('perguruan') || s.includes('sma') || s.includes('smk')) return 'graduation-cap';
      if (s.includes('tk')) return 'blocks';
      return 'school';
    }
    if (s.includes('alam')) return 'waves';
    if (s.includes('budaya') || s.includes('sejarah')) return 'landmark';
    if (s.includes('kuliner')) return 'utensils';
    if (s.includes('religi')) return 'sparkles';
    return 'palmtree';
  }

  function buildHeroFallbackHTML(kategori, subKat) {
    return `
      <div class="detail-photo-placeholder">
        <span class="detail-placeholder-code mono-text">${escapeHTML(String(kategori || '').toUpperCase())} / ${escapeHTML(String(subKat || '-').toUpperCase())}</span>
        <span class="detail-placeholder-caption">Foto dokumentasi lokasi belum tersedia</span>
      </div>
    `;
  }

  function openObjectDetail(featureId) {
    const feature = state.allFeatures.find((f) => String(f.properties?.ID) === String(featureId));
    if (!feature) return;

    state.selectedDetailId = String(featureId);
    const drawer = document.getElementById('object-detail-drawer');
    const idPill = document.getElementById('detail-id-pill');
    const bodyEl = document.getElementById('detail-drawer-body');
    if (!drawer || !bodyEl) return;

    const p = feature.properties || {};
    const kategori = normalizeKategori(p.KATEGORI);
    const isSekolah = kategori === 'Sekolah';
    const subKat = String(p.SUB_KAT || '-');
    const coords = feature.geometry?.coordinates || [0, 0];
    const lng = Number(p.Longitude ?? coords[0]);
    const lat = Number(p.Latitude ?? coords[1]);
    const coordCopyText = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    const activeOrigin = mapCore.getActiveOrigin();
    const routeUrl = buildGoogleMapsRouteUrl(lat, lng, activeOrigin);

    let detailRouteBoxHTML = '';
    if (activeOrigin && typeof window.turf !== 'undefined' && Number.isFinite(lat) && Number.isFinite(lng)) {
      const distKm = window.turf.distance(
        window.turf.point([activeOrigin.lng, activeOrigin.lat]),
        window.turf.point([lng, lat]),
        { units: 'kilometers' }
      );
      const routeMeta = estimateRouteMeta(distKm);
      const crossNote = routeMeta.isCrossIsland
        ? `<div class="cross-island-pill">${escapeHTML(routeMeta.notice)}</div>`
        : '';
      detailRouteBoxHTML = `
        <div class="detail-route-box tabular">
          <div class="detail-route-row">
            <span>Dari <strong>${escapeHTML(activeOrigin.label || 'Lokasi Anda')}</strong></span>
            <strong>${escapeHTML(routeMeta.distanceText)}</strong>
          </div>
          <div class="detail-route-eta">
            Estimasi darat: <strong>${escapeHTML(routeMeta.durationText)}</strong> (~${CONFIG.ROUTING.ISLAND_SPEED_KMH} km/jam)
          </div>
          ${crossNote}
        </div>
      `;
    }

    const imgInfo = getLocationImageInfo(feature);
    const safeWebsiteUrl = sanitizeHttpUrl(p.WEBSITE);
    const keteranganText = String(p.KETERANGAN || '').trim();
    const rawKecNote =
      p._RAW_KECAMATAN && p._RAW_KECAMATAN.toLowerCase() !== String(p.KECAMATAN || '').toLowerCase()
        ? ` (data asal: ${p._RAW_KECAMATAN})`
        : '';

    if (idPill) idPill.textContent = `${p.ID || '-'}`;

    const heroMediaHTML = imgInfo.url
      ? `<div class="detail-photo-frame">
           <img class="detail-hero-img" id="detail-hero-img" src="${escapeHTML(imgInfo.url)}" alt="Citra lokasi ${escapeHTML(p.NAMA_OBJEK || '')}" loading="lazy" referrerpolicy="no-referrer" data-fallback-src="${escapeHTML(imgInfo.fallbackUrl || '')}">
           ${imgInfo.isSatellite ? '<div class="hover-card-reticle" aria-hidden="true"><span></span></div>' : ''}
           <span class="detail-photo-caption mono-text">${escapeHTML(imgInfo.caption)}</span>
         </div>`
      : buildHeroFallbackHTML(kategori, subKat);

    const websiteHTML = safeWebsiteUrl
      ? `<a href="${escapeHTML(safeWebsiteUrl)}" target="_blank" rel="noopener noreferrer" class="detail-ext-link">${escapeHTML(safeWebsiteUrl)} &nearr;</a>`
      : '<span class="detail-empty-value">Belum tersedia</span>';

    const keteranganHTML = keteranganText
      ? escapeHTML(keteranganText)
      : '<span class="detail-empty-value">Belum tersedia</span>';

    bodyEl.innerHTML = `
      <div class="detail-header-block">
        <div class="detail-kicker-row">
          <span class="detail-cat-label ${isSekolah ? 'cat-sekolah' : 'cat-pariwisata'}">
            <span class="dot ${isSekolah ? 'dot-sekolah' : 'dot-pariwisata'}"></span>
            ${escapeHTML(kategori)}
          </span>
          <span class="detail-subkat-label">${escapeHTML(subKat)}</span>
        </div>
        <h2 class="detail-title">${escapeHTML(p.NAMA_OBJEK || 'Tanpa Nama')}</h2>
        <p class="detail-subtitle">
          <span>${escapeHTML(p.DESA_KEL || '-')}, Kec. ${escapeHTML(p.KECAMATAN || '-')}</span>
        </p>
      </div>

      <div class="detail-media-wrap" id="detail-hero-container">
        ${heroMediaHTML}
      </div>

      <div class="detail-actions-row">
        <a href="${routeUrl}" target="_blank" rel="noopener noreferrer" class="detail-act-btn act-primary">
          <i data-lucide="navigation" class="icon-xs"></i>
          <span>Rute</span>
        </a>
        <button type="button" class="detail-act-btn" id="detail-action-buffer" title="Analisis Buffer">
          <i data-lucide="radar" class="icon-xs"></i>
          <span>Buffer</span>
        </button>
        <button type="button" class="detail-act-btn" id="detail-action-copy" title="Salin Koordinat">
          <i data-lucide="copy" class="icon-xs"></i>
          <span>Salin</span>
        </button>
        <button type="button" class="detail-act-btn" id="detail-action-focus" title="Fokus ke Peta">
          <i data-lucide="crosshair" class="icon-xs"></i>
          <span>Fokus</span>
        </button>
      </div>

      <div class="detail-body-pad">
        ${detailRouteBoxHTML}

        <div class="detail-attr-card">
          <h3 class="detail-section-title">Atribut Geospasial</h3>
          <dl class="detail-attr-list">
            <div class="detail-attr-row"><dt>ID Objek</dt><dd class="mono-text tabular">${escapeHTML(p.ID || '-')}</dd></div>
            <div class="detail-attr-row"><dt>Kategori</dt><dd>${escapeHTML(kategori)}</dd></div>
            <div class="detail-attr-row"><dt>Subkategori</dt><dd>${escapeHTML(subKat)}</dd></div>
            <div class="detail-attr-row"><dt>Alamat</dt><dd>${escapeHTML(p.ALAMAT || '-')}</dd></div>
            <div class="detail-attr-row"><dt>Desa / Kel.</dt><dd>${escapeHTML(p.DESA_KEL || '-')}</dd></div>
            <div class="detail-attr-row"><dt>Kecamatan</dt><dd>${escapeHTML(p.KECAMATAN || '-')}${escapeHTML(rawKecNote)}</dd></div>
            <div class="detail-attr-row"><dt>Koordinat</dt><dd class="mono-text tabular">${escapeHTML(coordCopyText)}</dd></div>
            <div class="detail-attr-row"><dt>Sumber</dt><dd>${escapeHTML(p.Sumber || '-')} (${escapeHTML(p.TAHUN || '-')})</dd></div>
            <div class="detail-attr-row"><dt>Kabupaten</dt><dd>${escapeHTML(p.KABUPATEN || 'Kepulauan Siau Tagulandang Biaro')}</dd></div>
            <div class="detail-attr-row"><dt>Keterangan</dt><dd>${keteranganHTML}</dd></div>
            <div class="detail-attr-row"><dt>Website</dt><dd>${websiteHTML}</dd></div>
          </dl>
        </div>
      </div>
    `;

    const heroImg = document.getElementById('detail-hero-img');
    if (heroImg) {
      heroImg.addEventListener('error', () => {
        const fallbackSrc = heroImg.getAttribute('data-fallback-src');
        if (fallbackSrc && heroImg.getAttribute('data-tried-fallback') !== '1') {
          heroImg.setAttribute('data-tried-fallback', '1');
          heroImg.src = fallbackSrc;
          return;
        }
        const container = document.getElementById('detail-hero-container');
        if (!container) return;
        container.innerHTML = buildHeroFallbackHTML(kategori, subKat);
      });
    }

    document.getElementById('detail-action-buffer')?.addEventListener('click', () => {
      closeObjectDetail();
      navigateToPage('analysis');
      setGisPanelCollapsed(false);
      if (analysis) {
        analysis.setMode('buffer');
        analysis.runBuffer(featureId, state.bufferRadius);
      }
      if (isMobileViewport()) setMobileGisDrawerOpen(false);
    });

    document.getElementById('detail-action-copy')?.addEventListener('click', async () => {
      try {
        await copyTextToClipboard(coordCopyText);
        showToast(`Koordinat disalin: ${coordCopyText}`, 'success');
      } catch (_err) {
        showToast('Gagal menyalin koordinat.', 'warning');
      }
    });

    document.getElementById('detail-action-focus')?.addEventListener('click', () => {
      if (!mapCore.markerIndex.has(String(featureId))) resetAllFilters(false);
      if (state.viewMode === '3d') {
        globe3D.focusFeature(featureId);
      } else {
        mapCore.focusFeature(featureId);
      }
      if (isMobileViewport()) setLocationDrawerOpen(false);
    });

    if (window.lucide) window.lucide.createIcons();

    setLocationDrawerOpen(true);
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    bodyEl.scrollTop = 0;
  }

  function closeObjectDetail() {
    const drawer = document.getElementById('object-detail-drawer');
    if (!drawer) return;
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    state.selectedDetailId = null;
  }

  function bindDetailDrawer() {
    document.getElementById('detail-close-btn')?.addEventListener('click', closeObjectDetail);
  }

  // =========================================================================
  // MODAL INFO SUMBER DATA
  // =========================================================================
  function bindInfoModal() {
    const modal = document.getElementById('info-modal');
    const openModal = () => {
      modal?.classList.remove('hidden');
      if (window.lucide) window.lucide.createIcons();
    };
    const closeModal = () => modal?.classList.add('hidden');

    document.getElementById('info-modal-btn')?.addEventListener('click', openModal);
    document.getElementById('info-modal-close')?.addEventListener('click', closeModal);
    document.getElementById('info-modal-ok')?.addEventListener('click', closeModal);

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (modal && !modal.classList.contains('hidden')) closeModal();
      else if (state.selectedDetailId) closeObjectDetail();
    });
  }

  // =========================================================================
  // FILTER TERPADU (TOP FILTER BAR + TABEL DATA MASTER)
  // =========================================================================
  function sortSubkats(subkatList, isSchool) {
    return [...subkatList].sort((a, b) => {
      if (isSchool) {
        const ia = SCHOOL_SUBKAT_ORDER.indexOf(a);
        const ib = SCHOOL_SUBKAT_ORDER.indexOf(b);
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      }
      return a.localeCompare(b);
    });
  }

  function populateSubkategoriDropdown() {
    const select = document.getElementById('subkat-filter');
    if (!select) return;

    const schoolCounts = new Map();
    const tourismCounts = new Map();

    state.allFeatures.forEach((f) => {
      const kat = normalizeKategori(f.properties?.KATEGORI);
      const sub = String(f.properties?.SUB_KAT || 'Lainnya').trim();
      if (kat === 'Sekolah') schoolCounts.set(sub, (schoolCounts.get(sub) || 0) + 1);
      else tourismCounts.set(sub, (tourismCounts.get(sub) || 0) + 1);
    });

    const availableSet = new Set();
    let html = '';

    if (state.category === 'Sekolah') {
      const keys = sortSubkats(Array.from(schoolCounts.keys()), true);
      keys.forEach((k) => availableSet.add(k));
      html = `<option value="Semua">Semua Subkategori</option>` +
        keys.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)} (${schoolCounts.get(k)})</option>`).join('');
    } else if (state.category === 'Pariwisata') {
      const keys = sortSubkats(Array.from(tourismCounts.keys()), false);
      keys.forEach((k) => availableSet.add(k));
      html = `<option value="Semua">Semua Subkategori</option>` +
        keys.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)} (${tourismCounts.get(k)})</option>`).join('');
    } else {
      const sKeys = sortSubkats(Array.from(schoolCounts.keys()), true);
      const tKeys = sortSubkats(Array.from(tourismCounts.keys()), false);
      sKeys.forEach((k) => availableSet.add(k));
      tKeys.forEach((k) => availableSet.add(k));
      html = `<option value="Semua">Semua Subkategori</option>` +
        `<optgroup label="Sekolah">${sKeys.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)} (${schoolCounts.get(k)})</option>`).join('')}</optgroup>` +
        `<optgroup label="Pariwisata">${tKeys.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)} (${tourismCounts.get(k)})</option>`).join('')}</optgroup>`;
    }

    const selects = ['subkat-filter', 'master-subkat-filter']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    if (state.subkategori !== 'Semua' && !availableSet.has(state.subkategori)) {
      state.subkategori = 'Semua';
    }
    selects.forEach((el) => {
      el.innerHTML = html;
      el.value = state.subkategori;
    });
  }

  function populateKecamatanDropdowns(features) {
    const counts = new Map();
    features.forEach((f) => {
      const kec = normalizeKecamatan(f.properties?.KECAMATAN);
      counts.set(kec, (counts.get(kec) || 0) + 1);
    });

    const sortedKecs = Array.from(counts.keys()).sort((a, b) => a.localeCompare(b));
    const optionsHTML =
      `<option value="Semua">Semua Kecamatan</option>` +
      sortedKecs
        .map((kec) => `<option value="${escapeHTML(kec)}">${escapeHTML(kec)} (${counts.get(kec)})</option>`)
        .join('');

    ['kecamatan-filter', 'master-kecamatan-filter'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = optionsHTML;
    });
  }

  function applyFilters() {
    const query = state.searchQuery.trim().toLowerCase();

    state.filteredFeatures = state.allFeatures.filter((feat) => {
      const p = feat.properties || {};
      const kat = normalizeKategori(p.KATEGORI);
      const subkat = String(p.SUB_KAT || 'Lainnya').trim();
      const kec = normalizeKecamatan(p.KECAMATAN);

      if (state.category !== 'Semua' && kat !== state.category) return false;
      if (state.subkategori !== 'Semua' && subkat !== state.subkategori) return false;
      if (state.kecamatan !== 'Semua' && kec !== state.kecamatan) return false;

      if (query) {
        const haystack = `${p.ID || ''} ${p.NAMA_OBJEK || ''} ${p.DESA_KEL || ''} ${subkat} ${kec} ${p.ALAMAT || ''}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    mapCore.renderMarkers(state.filteredFeatures, state.clusteringEnabled);
    globe3D?.setData(state.filteredFeatures, state.kecamatanGeoJSON, state.kabupatenGeoJSON);
    renderObjectList(state.filteredFeatures);
    renderMasterTable(state.filteredFeatures);
    updateFilterIndicators();
  }

  const debouncedApplyFilters = debounce(applyFilters, 250);

  function updateFilterIndicators() {
    const count = state.filteredFeatures.length;
    const total = state.allFeatures.length;
    const schoolCount = state.filteredFeatures.filter(
      (f) => normalizeKategori(f.properties?.KATEGORI) === 'Sekolah'
    ).length;
    const tourismCount = count - schoolCount;

    const setElText = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    const hasActiveFilter =
      state.category !== 'Semua' ||
      state.subkategori !== 'Semua' ||
      state.kecamatan !== 'Semua' ||
      state.searchQuery.trim() !== '';

    setElText('location-drawer-btn-label', hasActiveFilter && total > 0 ? `(${count}/${total})` : `(${count})`);
    setElText(
      'drawer-summary-text',
      hasActiveFilter && total > 0
        ? `Menampilkan ${count} dari ${total} objek • ${schoolCount} Sekolah • ${tourismCount} Wisata`
        : `Menampilkan ${count} objek • ${schoolCount} Sekolah • ${tourismCount} Wisata`
    );
    setElText('master-table-count', `${count} dari ${total} objek`);
    setElText('export-scope-filtered-label', `Data Sesuai Filter Aktif (${count})`);

    const drawerFilterBar = document.getElementById('drawer-active-filter-bar');
    const drawerFilterText = document.getElementById('drawer-active-filter-text');
    const drawerResetBtn = document.getElementById('drawer-reset-all-btn');
    if (drawerFilterBar) {
      drawerFilterBar.classList.toggle('hidden', !hasActiveFilter);
      if (hasActiveFilter) {
        const activeParts = [];
        if (state.category !== 'Semua') activeParts.push(state.category);
        if (state.subkategori !== 'Semua') activeParts.push(state.subkategori);
        if (state.kecamatan !== 'Semua') activeParts.push(`Kec. ${state.kecamatan}`);
        if (state.searchQuery.trim()) activeParts.push(`"${state.searchQuery.trim()}"`);
        if (drawerFilterText) drawerFilterText.textContent = `Filter aktif: ${activeParts.join(' • ')}`;
        if (drawerResetBtn) drawerResetBtn.textContent = `Tampilkan Semua (${total})`;
      }
    }

    document.getElementById('reset-filters-btn')?.classList.toggle('hidden', !hasActiveFilter);
    document.getElementById('master-reset-btn')?.classList.toggle('hidden', !hasActiveFilter);

    // Badge jumlah filter dropdown aktif pada tombol Filter (Peta Interaktif & Data Master)
    const activeSelectFilterCount =
      (state.category !== 'Semua' ? 1 : 0) +
      (state.subkategori !== 'Semua' ? 1 : 0) +
      (state.kecamatan !== 'Semua' ? 1 : 0);

    [
      ['mobile-filter-toggle-btn', 'map-filter-badge'],
      ['master-filter-toggle-btn', 'master-filter-badge'],
    ].forEach(([btnId, badgeId]) => {
      const btn = document.getElementById(btnId);
      const badge = document.getElementById(badgeId);
      btn?.classList.toggle('has-active-filters', activeSelectFilterCount > 0);
      if (badge) {
        badge.textContent = String(activeSelectFilterCount);
        badge.classList.toggle('hidden', activeSelectFilterCount === 0);
      }
    });

    // Sinkronisasi kategori, subkategori, kecamatan, dan pencarian lintas halaman
    document.querySelectorAll('.top-cat-btn[data-category]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-category') === state.category);
    });

    const masterCat = document.getElementById('master-category-filter');
    if (masterCat && masterCat.value !== state.category) masterCat.value = state.category;

    const subMap = document.getElementById('subkat-filter');
    const subMaster = document.getElementById('master-subkat-filter');
    if (subMap && subMap.value !== state.subkategori) subMap.value = state.subkategori;
    if (subMaster && subMaster.value !== state.subkategori) subMaster.value = state.subkategori;

    const kecMap = document.getElementById('kecamatan-filter');
    const kecMaster = document.getElementById('master-kecamatan-filter');
    if (kecMap && kecMap.value !== state.kecamatan) kecMap.value = state.kecamatan;
    if (kecMaster && kecMaster.value !== state.kecamatan) kecMaster.value = state.kecamatan;

    const sMap = document.getElementById('search-input');
    const sMaster = document.getElementById('master-search-input');
    if (sMap && sMap.value !== state.searchQuery) sMap.value = state.searchQuery;
    if (sMaster && sMaster.value !== state.searchQuery) sMaster.value = state.searchQuery;

    document.getElementById('search-clear-btn')?.classList.toggle('hidden', !state.searchQuery);
  }

  function renderObjectList(features) {
    const listEl = document.getElementById('object-list');
    if (!listEl) return;

    if (!features.length) {
      renderEmptyObjectList('Tidak ditemukan lokasi yang cocok dengan pencarian atau filter aktif.', true);
      return;
    }

    const sorted = [...features].sort((a, b) =>
      (a.properties?.NAMA_OBJEK || '').localeCompare(b.properties?.NAMA_OBJEK || '')
    );

    listEl.innerHTML = sorted
      .map((feat) => {
        const p = feat.properties || {};
        const kat = normalizeKategori(p.KATEGORI);
        const vis = getCategoryVisual(kat, p.SUB_KAT);
        const safeId = escapeHTML(p.ID || '');

        return `
          <div class="object-item" role="listitem" data-object-id="${safeId}">
            <span class="object-item-icon-badge" style="background-color:${vis.color};" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${vis.iconSvg}</svg>
            </span>
            <button type="button" class="object-item-body" data-fly-id="${safeId}">
              <div class="object-item-name">${escapeHTML(p.NAMA_OBJEK || 'Tanpa Nama')}</div>
              <div class="object-item-meta">
                <span class="mono-text object-item-id">${safeId}</span>
                <span class="subkat-tag">${escapeHTML(p.SUB_KAT || kat)}</span>
                <span>${escapeHTML(normalizeKecamatan(p.KECAMATAN))}</span>
              </div>
            </button>
            <div class="object-item-actions">
              <button type="button" class="item-info-btn" data-detail-trigger="${safeId}" title="Lihat Detail Lokasi" aria-label="Lihat Detail ${escapeHTML(p.NAMA_OBJEK || '')}">
                <i data-lucide="info" class="icon-xs"></i>
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    if (window.lucide) window.lucide.createIcons();

    listEl.querySelectorAll('[data-fly-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-fly-id');
        if (!id) return;
        if (state.viewMode === '3d') globe3D.focusFeature(id);
        else mapCore.focusFeature(id);
        if (isMobileViewport()) setLocationDrawerOpen(false);
      });
    });

    listEl.querySelectorAll('[data-detail-trigger]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-detail-trigger');
        if (id) {
          if (state.viewMode === '3d') globe3D.focusFeature(id);
          else mapCore.focusFeature(id);
          openObjectDetail(id);
        }
      });
    });
  }

  function renderEmptyObjectList(msg, showResetAction = false) {
    const listEl = document.getElementById('object-list');
    if (!listEl) return;

    const resetHtml = showResetAction
      ? `<button type="button" class="btn btn-outline" id="empty-reset-btn">
           <i data-lucide="rotate-ccw" class="icon-xs"></i>
           <span>Reset Semua Filter</span>
         </button>`
      : '';

    listEl.innerHTML = `
      <div class="empty-state empty-state-rich">
        <i data-lucide="search-x" class="icon-md" style="color:var(--text-muted)"></i>
        <p>${escapeHTML(msg)}</p>
        ${resetHtml}
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    document.getElementById('empty-reset-btn')?.addEventListener('click', () => resetAllFilters(true));
  }

  // Halaman 4: Tabel Data Master Lengkap
  function renderMasterTable(features) {
    const tbody = document.getElementById('master-table-tbody');
    if (!tbody) return;

    if (!features.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-cell">Tidak ada objek yang sesuai dengan kriteria filter saat ini.</td></tr>';
      return;
    }

    const activeOrigin = mapCore.getActiveOrigin();
    const sorted = [...features].sort((a, b) =>
      String(a.properties?.ID || '').localeCompare(String(b.properties?.ID || ''), 'id', { numeric: true })
    );

    tbody.innerHTML = sorted
      .map((feat, idx) => {
        const p = feat.properties || {};
        const kat = normalizeKategori(p.KATEGORI);
        const isSekolah = kat === 'Sekolah';
        const coords = feat.geometry?.coordinates || [0, 0];
        const lat = Number(p.Latitude ?? coords[1]);
        const lng = Number(p.Longitude ?? coords[0]);
        const routeUrl = buildGoogleMapsRouteUrl(lat, lng, activeOrigin);
        const safeId = escapeHTML(p.ID || '');

        return `
          <tr>
            <td class="tabular">${idx + 1}</td>
            <td class="mono-text tabular"><strong>${safeId}</strong></td>
            <td class="master-name-cell">${escapeHTML(p.NAMA_OBJEK || '-')}</td>
            <td>
              <span class="cat-badge-pill ${isSekolah ? 'sekolah' : 'pariwisata'}">
                <span class="dot ${isSekolah ? 'dot-sekolah' : 'dot-pariwisata'}"></span>
                ${escapeHTML(kat)}
              </span>
            </td>
            <td>${escapeHTML(p.SUB_KAT || '-')}</td>
            <td>${escapeHTML(p.DESA_KEL || '-')}</td>
            <td>${escapeHTML(normalizeKecamatan(p.KECAMATAN))}</td>
            <td class="mono-text tabular">${lat.toFixed(5)}, ${lng.toFixed(5)}</td>
            <td class="action-col">
              <div class="table-actions-inline">
                <button type="button" class="table-text-link" data-master-fly="${safeId}">Peta</button>
                <span class="action-sep" aria-hidden="true">/</span>
                <a href="${routeUrl}" target="_blank" rel="noopener noreferrer" class="table-text-link route-link">Rute &nearr;</a>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    if (window.lucide) window.lucide.createIcons();

    tbody.querySelectorAll('[data-master-fly]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-master-fly');
        if (!id) return;
        navigateToPage('map');
        setTimeout(() => {
          if (state.viewMode === '3d') globe3D.focusFeature(id);
          else mapCore.focusFeature(id);
          if (isMobileViewport()) setLocationDrawerOpen(false);
        }, 160);
      });
    });
  }

  function setCategoryFilter(category) {
    state.category = category || 'Semua';
    clearUrlFilterParams();
    populateSubkategoriDropdown();
    applyFilters();
  }

  function setSubkategoriFilter(subkategori) {
    state.subkategori = subkategori || 'Semua';
    clearUrlFilterParams();
    ['subkat-filter', 'master-subkat-filter'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = state.subkategori;
    });
    applyFilters();
  }

  function setKecamatanFilter(kecamatan, fitPolygon = true) {
    state.kecamatan = kecamatan || 'Semua';
    clearUrlFilterParams();
    applyFilters();

    if (fitPolygon && state.kecamatan !== 'Semua' && (state.activePage === 'map' || state.activePage === 'analysis')) {
      if (state.viewMode === '3d') {
        const lower = state.kecamatan.toLowerCase();
        if (lower.startsWith('siau')) globe3D.flyToIsland('siau');
        else if (lower.startsWith('tagulandang')) globe3D.flyToIsland('tagulandang');
        else if (lower.startsWith('biaro')) globe3D.flyToIsland('biaro');
      } else {
        const fitted = mapCore.fitToKecamatanPolygon(state.kecamatan);
        if (!fitted && state.filteredFeatures.length > 0) {
          mapCore.fitToGeoJSON({ type: 'FeatureCollection', features: state.filteredFeatures });
        }
      }
    }
  }

  function resetAllFilters(reFit = true) {
    state.category = 'Semua';
    state.subkategori = 'Semua';
    state.kecamatan = 'Semua';
    state.searchQuery = '';

    clearUrlFilterParams();
    populateSubkategoriDropdown();
    applyFilters();

    document.querySelectorAll('.island-jump-btn[data-island]').forEach((b) => {
      b.classList.toggle('active', b.dataset.island === 'all');
    });

    if (reFit && (state.activePage === 'map' || state.activePage === 'analysis')) {
      if (state.viewMode === '3d') {
        globe3D.flyToIsland('all');
      } else {
        mapCore.fitDefaultBounds();
      }
    }
  }

  function bindExploreAndMasterFilters() {
    // Search Bar (Debounce 250ms — otomatis membuka Daftar Lokasi saat mengetik!)
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear-btn');

    searchInput?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      searchClear?.classList.toggle('hidden', !state.searchQuery);
      if (state.searchQuery.trim() && state.activePage === 'map' && !state.locationDrawerOpen) {
        setLocationDrawerOpen(true);
      }
      debouncedApplyFilters();
    });

    searchClear?.addEventListener('click', () => {
      state.searchQuery = '';
      if (searchInput) searchInput.value = '';
      searchClear.classList.add('hidden');
      applyFilters();
      searchInput?.focus();
    });

    document.getElementById('master-search-input')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      debouncedApplyFilters();
    });

    document.querySelectorAll('.top-cat-btn[data-category]').forEach((btn) => {
      btn.addEventListener('click', () => setCategoryFilter(btn.getAttribute('data-category')));
    });

    document.getElementById('master-category-filter')?.addEventListener('change', (e) => {
      setCategoryFilter(e.target.value);
    });

    document.getElementById('subkat-filter')?.addEventListener('change', (e) => {
      setSubkategoriFilter(e.target.value);
    });

    document.getElementById('master-subkat-filter')?.addEventListener('change', (e) => {
      setSubkategoriFilter(e.target.value);
    });

    document.getElementById('kecamatan-filter')?.addEventListener('change', (e) => {
      setKecamatanFilter(e.target.value, true);
    });

    document.getElementById('master-kecamatan-filter')?.addEventListener('change', (e) => {
      setKecamatanFilter(e.target.value, false);
    });

    document.getElementById('reset-filters-btn')?.addEventListener('click', () => {
      resetAllFilters(true);
      showToast('Semua 100 objek kembali ditampilkan.', 'info');
    });

    document.getElementById('drawer-reset-all-btn')?.addEventListener('click', () => {
      resetAllFilters(true);
      showToast('Semua 100 objek kembali ditampilkan.', 'info');
    });

    document.getElementById('master-reset-btn')?.addEventListener('click', () => {
      resetAllFilters(false);
      showToast('Filter tabel data direset.', 'info');
    });

    const clusterBtn = document.getElementById('cluster-toggle-btn');
    clusterBtn?.addEventListener('click', () => {
      state.clusteringEnabled = !state.clusteringEnabled;
      clusterBtn.classList.toggle('active', state.clusteringEnabled);
      clusterBtn.setAttribute('aria-pressed', String(state.clusteringEnabled));
      mapCore.setClustering(state.clusteringEnabled);
      showToast(
        state.clusteringEnabled ? 'Marker Clustering diaktifkan.' : 'Marker Clustering dinonaktifkan.',
        'info'
      );
    });
  }

  // =========================================================================
  // BINDING HALAMAN 3 (ANALISIS GIS) & HALAMAN 4 (EXPORT STUDIO)
  // =========================================================================
  function bindAnalysisControls() {
    document.querySelectorAll('[data-gis-mode]').forEach((btn) => {
      btn.addEventListener('click', () => analysis.setMode(btn.getAttribute('data-gis-mode')));
    });

    const choroToggle = document.getElementById('choropleth-toggle');
    const choroMetricBtns = document.querySelectorAll('[data-choropleth-metric]');

    choroToggle?.addEventListener('change', (e) => {
      state.choroplethEnabled = e.target.checked;
      analysis.setChoropleth(state.choroplethEnabled, state.choroplethMetric, state.darkMode);
    });

    choroMetricBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const metric = btn.getAttribute('data-choropleth-metric');
        state.choroplethMetric = metric;
        choroMetricBtns.forEach((b) => b.classList.toggle('active', b === btn));
        if (!state.choroplethEnabled && choroToggle) {
          choroToggle.checked = true;
          state.choroplethEnabled = true;
        }
        analysis.setChoropleth(true, state.choroplethMetric, state.darkMode);
      });
    });

    const radiusBtns = document.querySelectorAll('.radius-btn[data-radius]');
    const bufferSelect = document.getElementById('buffer-object-select');

    radiusBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bufferRadius = Number(btn.getAttribute('data-radius')) || 1;
        radiusBtns.forEach((b) => b.classList.toggle('active', b === btn));
        if (analysis.hasActiveBuffer()) analysis.rerunActiveBuffer(state.bufferRadius);
      });
    });

    document.getElementById('buffer-pick-map-btn')?.addEventListener('click', () => {
      const nextActive = !analysis.isBufferPickActive();
      analysis.setBufferPickMode(nextActive, state.bufferRadius);
      if (nextActive && isMobileViewport()) {
        setMobileGisDrawerOpen(false);
        showToast('Klik lokasi mana saja di peta untuk titik pusat buffer.', 'info');
      }
    });

    document.getElementById('cancel-buffer-pick-btn')?.addEventListener('click', () => {
      analysis.setBufferPickMode(false);
    });

    document.getElementById('run-buffer-btn')?.addEventListener('click', () => {
      const result = analysis.runBuffer(bufferSelect?.value, state.bufferRadius);
      if (isMobileViewport() && result) setMobileGisDrawerOpen(false);
    });

    document.getElementById('clear-buffer-btn')?.addEventListener('click', () => {
      analysis.clearBuffer();
      showToast('Layer buffer telah dihapus.', 'info');
    });

    document.getElementById('nearest-from-gps-btn')?.addEventListener('click', async () => {
      const existing = mapCore.getUserLocation();
      if (existing) {
        analysis.runNearestAnalysis(existing.lat, existing.lng, 'Lokasi Saya');
        if (isMobileViewport()) setMobileGisDrawerOpen(false);
        return;
      }
      try {
        const loc = await mapCore.locateUser();
        analysis.runNearestAnalysis(loc.lat, loc.lng, 'Lokasi Saya');
        if (isMobileViewport()) setMobileGisDrawerOpen(false);
      } catch (_err) {
        // Error sudah ditampilkan via toast
      }
    });

    document.getElementById('nearest-pick-map-btn')?.addEventListener('click', () => {
      const nextActive = !analysis.isNearestPickActive();
      analysis.setPickMode(nextActive);
      if (nextActive && isMobileViewport()) {
        setMobileGisDrawerOpen(false);
        showToast('Klik lokasi mana saja di peta untuk menghitung jarak terdekat.', 'info');
      }
    });

    document.getElementById('cancel-pick-btn')?.addEventListener('click', () => analysis.setPickMode(false));

    document.getElementById('clear-nearest-btn')?.addEventListener('click', () => {
      analysis.clearNearest();
      showToast('Analisis jarak terdekat dibersihkan.', 'info');
    });
  }

  function bindExportControls() {
    const getExportScope = () => {
      const checked = document.querySelector('input[name="export-scope"]:checked');
      return checked ? checked.value : 'filtered';
    };

    const getExportPayload = () => {
      const scope = getExportScope();
      const features = scope === 'all' ? state.allFeatures : state.filteredFeatures;
      const isActivelyFiltered =
        state.category !== 'Semua' ||
        state.subkategori !== 'Semua' ||
        state.kecamatan !== 'Semua' ||
        state.searchQuery.trim() !== '';

      return {
        features,
        context: {
          scope,
          isActivelyFiltered,
          category: scope === 'all' ? 'Semua' : state.category,
          subkategori: scope === 'all' ? 'Semua' : state.subkategori,
          kecamatan: scope === 'all' ? 'Semua' : state.kecamatan,
          count: features.length,
        },
      };
    };

    const ensureMapVisibleForExport = async () => {
      if (state.viewMode === '3d') {
        setViewMode('2d');
        await new Promise((r) => setTimeout(r, 320));
      }
      if (state.activePage !== 'map' && state.activePage !== 'analysis') {
        navigateToPage('map');
        setLocationDrawerOpen(false);
        await new Promise((r) => setTimeout(r, 480));
        mapCore.invalidateSize();
        await new Promise((r) => setTimeout(r, 200));
      } else {
        setLocationDrawerOpen(false);
        mapCore.invalidateSize();
        await new Promise((r) => setTimeout(r, 200));
      }
    };

    document.getElementById('export-xlsx-btn')?.addEventListener('click', () => {
      const { features, context } = getExportPayload();
      exportToExcel(features, context, showToast);
    });

    document.getElementById('export-csv-btn')?.addEventListener('click', () => {
      const { features, context } = getExportPayload();
      exportToCSV(features, context, showToast);
    });

    document.getElementById('export-geojson-btn')?.addEventListener('click', () => {
      const { features, context } = getExportPayload();
      exportToGeoJSON(features, context, showToast);
    });

    document.getElementById('export-pdf-btn')?.addEventListener('click', () => {
      const { features, context } = getExportPayload();
      downloadMapPDF(mapCore, features, context, showToast, ensureMapVisibleForExport);
    });

    document.getElementById('print-map-btn')?.addEventListener('click', () => {
      const { context } = getExportPayload();
      printMapPDF(mapCore, context, showToast, ensureMapVisibleForExport);
    });
  }
});
