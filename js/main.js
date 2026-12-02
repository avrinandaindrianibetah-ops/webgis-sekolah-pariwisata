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
import { exportToExcel, exportToCSV, downloadMapPDF, printMapPDF } from './export.js';

// =========================================================================
// STATE APLIKASI TERPUSAT
// =========================================================================
const state = {
  activePage: 'home', // Default saat pertama kali dibuka: Beranda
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
  gisCollapsed: false,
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
  let heroSatelliteMap = null;

  function initHeroSatelliteMap() {
    const heroEl = document.getElementById('hero-satellite-map');
    if (!heroEl || typeof window.L === 'undefined' || heroSatelliteMap) return;
    try {
      heroSatelliteMap = window.L.map(heroEl, {
        center: [2.735, 125.415],
        zoom: 12,
        zoomControl: false,
        attributionControl: false,
        interactive: false,
        dragging: false,
        touchZoom: false,
        doubleClickZoom: false,
        scrollWheelZoom: false,
        boxZoom: false,
        keyboard: false,
      });

      window.L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        maxZoom: 18,
        maxNativeZoom: 18,
        keepBuffer: 2,
      }).addTo(heroSatelliteMap);

      requestAnimationFrame(() => heroSatelliteMap?.invalidateSize({ animate: false }));
      window.addEventListener('resize', () => {
        if (state.activePage === 'home' && heroSatelliteMap) {
          heroSatelliteMap.invalidateSize({ animate: false });
        }
      });
    } catch (err) {
      console.warn('[WebGIS Hero] Gagal memuat peta latar satelit Hero:', err);
    }
  }

  const mapCore = createMapCore({
    onBasemapChange: (key) => {
      if (key !== 'dark') state.previousLightBasemap = key;
    },
    onDetailRequest: (featureId) => {
      if (state.activePage !== 'map') navigateToPage('map');
      openObjectDetail(featureId);
    },
    onBufferRequest: (featureId) => {
      closeObjectDetail();
      navigateToPage('analysis');
      setGisPanelCollapsed(false);
      if (analysis) {
        analysis.setMode('buffer');
        analysis.runBuffer(featureId, state.bufferRadius);
      }
    },
    onGeolocationSuccess: () => {},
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

  // Mulai pada halaman default: Beranda + inisialisasi latar satelit Pulau Siau
  navigateToPage('home');
  initHeroSatelliteMap();

  await loadAllSpatialData();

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
        dashboard.init(state.allFeatures, state.darkMode);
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
    let siauCount = 0;
    let tagulandangCount = 0;
    let biaroCount = 0;

    features.forEach((f) => {
      const kec = normalizeKecamatan(f.properties?.KECAMATAN);
      kecCounts.set(kec, (kecCounts.get(kec) || 0) + 1);
      const lower = kec.toLowerCase();
      if (lower.startsWith('siau')) siauCount += 1;
      else if (lower.startsWith('tagulandang')) tagulandangCount += 1;
      else if (lower.startsWith('biaro')) biaroCount += 1;
    });

    const sortedKecs = Array.from(kecCounts.entries()).sort((a, b) => b[1] - a[1]);
    const densest = sortedKecs[0];

    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(text);
    };

    setEl('home-kpi-total', total);
    setEl('home-kpi-school', school);
    setEl('home-kpi-tourism', tourism);
    setEl('home-kpi-kec', kecCounts.size);
    setEl('home-school-pct', `${schoolPct}%`);
    setEl('home-tourism-pct', `${tourismPct}%`);
    setEl('home-island-siau', `${siauCount} objek`);
    setEl('home-island-tagulandang', `${tagulandangCount} objek`);
    setEl('home-island-biaro', `${biaroCount} objek`);

    if (densest) {
      setEl('home-densest-highlight', `Kec. ${densest[0]} (${densest[1]} objek)`);
    }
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
  }

  // =========================================================================
  // ROUTER 5 HALAMAN PENUH (BERANDA DEFAULT + SINGLE PERSISTENT MAP)
  // =========================================================================
  function navigateToPage(pageKey) {
    const allowed = ['home', 'map', 'dashboard', 'analysis', 'data'];
    const target = allowed.includes(pageKey) ? pageKey : 'home';
    state.activePage = target;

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

    const isMapPage = target === 'map' || target === 'analysis';
    pageHome?.classList.toggle('hidden', target !== 'home');
    mapWorkspace?.classList.toggle('hidden', !isMapPage);
    pageDashboard?.classList.toggle('hidden', target !== 'dashboard');
    pageData?.classList.toggle('hidden', target !== 'data');

    if (isMapPage) {
      mapWorkspace?.classList.toggle('mode-analysis', target === 'analysis');
      topBar?.classList.toggle('hidden', target !== 'map');
      locDrawer?.classList.toggle('hidden', target !== 'map');
      gisPanel?.classList.toggle('hidden', target !== 'analysis');

      updateFloatingOverlays();
      mapCore.collapseLayerControl();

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
    } else if (target === 'home') {
      requestAnimationFrame(() => heroSatelliteMap?.invalidateSize({ animate: false }));
    } else if (target === 'dashboard') {
      requestAnimationFrame(() => dashboard.resizeCharts());
    } else if (target === 'data') {
      renderMasterTable(state.filteredFeatures);
    }
  }

  function closeMobileNav() {
    document.getElementById('mobile-nav-drawer')?.classList.add('hidden');
    document.getElementById('mobile-nav-toggle')?.setAttribute('aria-expanded', 'false');
  }

  function bindTopNavbarAndRouting() {
    document.getElementById('brand-home-btn')?.addEventListener('click', () => navigateToPage('home'));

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
    const basemapWrap = document.getElementById('basemap-control');

    if (reopenBtn) {
      reopenBtn.classList.toggle('hidden', !(state.activePage === 'analysis' && state.gisCollapsed));
    }

    if (basemapWrap) {
      const drawerOpenDesktop = state.activePage === 'map' && state.locationDrawerOpen && !isMobileViewport();
      const gisOpenDesktop = state.activePage === 'analysis' && !state.gisCollapsed && !isMobileViewport();
      basemapWrap.classList.toggle('drawer-open-offset', drawerOpenDesktop);
      basemapWrap.classList.toggle('gis-open-offset', gisOpenDesktop);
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

    // Mobile Filter Popover Toggle
    const mobileFilterBtn = document.getElementById('mobile-filter-toggle-btn');
    const filtersGroup = document.getElementById('top-bar-filters-group');

    const closeMobileFiltersPopover = () => {
      filtersGroup?.classList.remove('mobile-filters-open');
      mobileFilterBtn?.setAttribute('aria-expanded', 'false');
    };

    mobileFilterBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !filtersGroup?.classList.contains('mobile-filters-open');
      filtersGroup?.classList.toggle('mobile-filters-open', willOpen);
      mobileFilterBtn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (!filtersGroup?.classList.contains('mobile-filters-open')) return;
      if (topBar && !topBar.contains(e.target)) closeMobileFiltersPopover();
    });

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

    const safePhotoUrl = sanitizeHttpUrl(p.FOTO_URL);
    const safeWebsiteUrl = sanitizeHttpUrl(p.WEBSITE);
    const keteranganText = String(p.KETERANGAN || '').trim();
    const rawKecNote =
      p._RAW_KECAMATAN && p._RAW_KECAMATAN.toLowerCase() !== String(p.KECAMATAN || '').toLowerCase()
        ? ` (data asal: ${p._RAW_KECAMATAN})`
        : '';

    if (idPill) idPill.textContent = `${p.ID || '-'}`;

    const heroMediaHTML = safePhotoUrl
      ? `<div class="detail-photo-frame"><img class="detail-hero-img" id="detail-hero-img" src="${escapeHTML(safePhotoUrl)}" alt="Foto lokasi ${escapeHTML(p.NAMA_OBJEK || '')}" loading="lazy"></div>`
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
      mapCore.focusFeature(featureId);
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

    select.innerHTML = html;
    if (state.subkategori !== 'Semua' && !availableSet.has(state.subkategori)) {
      state.subkategori = 'Semua';
    }
    select.value = state.subkategori;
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

    setElText('location-drawer-btn-label', `Daftar Lokasi (${count})`);
    setElText('drawer-summary-text', `Menampilkan ${count} objek • ${schoolCount} Sekolah • ${tourismCount} Wisata`);
    setElText('master-table-count', `${count} dari ${total} objek`);
    setElText('export-scope-filtered-label', `Data Sesuai Filter Aktif (${count})`);

    const hasActiveFilter =
      state.category !== 'Semua' ||
      state.subkategori !== 'Semua' ||
      state.kecamatan !== 'Semua' ||
      state.searchQuery.trim() !== '';

    document.getElementById('reset-filters-btn')?.classList.toggle('hidden', !hasActiveFilter);
    document.getElementById('master-reset-btn')?.classList.toggle('hidden', !hasActiveFilter);

    // Sinkronisasi kategori, kecamatan, dan pencarian lintas halaman
    document.querySelectorAll('.top-cat-btn[data-category]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-category') === state.category);
    });

    const masterCat = document.getElementById('master-category-filter');
    if (masterCat && masterCat.value !== state.category) masterCat.value = state.category;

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
        const isSekolah = kat === 'Sekolah';
        const iconName = isSekolah ? 'graduation-cap' : 'palmtree';
        const safeId = escapeHTML(p.ID || '');

        return `
          <div class="object-item" role="listitem" data-object-id="${safeId}">
            <span class="dot ${isSekolah ? 'dot-sekolah' : 'dot-pariwisata'} object-item-dot" aria-hidden="true"></span>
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
        mapCore.focusFeature(id);
        if (isMobileViewport()) setLocationDrawerOpen(false);
      });
    });

    listEl.querySelectorAll('[data-detail-trigger]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-detail-trigger');
        if (id) {
          mapCore.focusFeature(id);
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
      String(a.properties?.ID || '').localeCompare(String(b.properties?.ID || ''))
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
          mapCore.focusFeature(id);
          if (isMobileViewport()) setLocationDrawerOpen(false);
        }, 160);
      });
    });
  }

  function setCategoryFilter(category) {
    state.category = category || 'Semua';
    populateSubkategoriDropdown();
    applyFilters();
  }

  function setSubkategoriFilter(subkategori) {
    state.subkategori = subkategori || 'Semua';
    const el = document.getElementById('subkat-filter');
    if (el) el.value = state.subkategori;
    applyFilters();
  }

  function setKecamatanFilter(kecamatan, fitPolygon = true) {
    state.kecamatan = kecamatan || 'Semua';
    applyFilters();

    if (fitPolygon && state.kecamatan !== 'Semua' && (state.activePage === 'map' || state.activePage === 'analysis')) {
      const fitted = mapCore.fitToKecamatanPolygon(state.kecamatan);
      if (!fitted && state.filteredFeatures.length > 0) {
        mapCore.fitToGeoJSON({ type: 'FeatureCollection', features: state.filteredFeatures });
      }
    }
  }

  function resetAllFilters(reFit = true) {
    state.category = 'Semua';
    state.subkategori = 'Semua';
    state.kecamatan = 'Semua';
    state.searchQuery = '';

    populateSubkategoriDropdown();
    applyFilters();
    if (reFit && (state.activePage === 'map' || state.activePage === 'analysis')) {
      mapCore.fitDefaultBounds();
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

    document.getElementById('kecamatan-filter')?.addEventListener('change', (e) => {
      setKecamatanFilter(e.target.value, true);
    });

    document.getElementById('master-kecamatan-filter')?.addEventListener('change', (e) => {
      setKecamatanFilter(e.target.value, false);
    });

    document.getElementById('reset-filters-btn')?.addEventListener('click', () => {
      resetAllFilters(true);
      showToast('Semua filter telah direset.', 'info');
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
      if (state.activePage !== 'map' && state.activePage !== 'analysis') {
        navigateToPage('map');
        setLocationDrawerOpen(false);
        await new Promise((r) => setTimeout(r, 480));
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
