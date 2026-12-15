/**
 * js/globe-3d.js
 * Mesin Peta Globe 3D & Animasi Kamera 3 Dimensi berbasis MapLibre GL JS v5 (100% gratis, bebas API key):
 * - Proyeksi Spherical 3D Globe (projection: 'globe') dengan atmosfer langit realistis
 * - Animasi 3D fly-in orbital dari tampilan Bumi ke Kepulauan Sitaro + mode Orbit / 3D Tilt
 * - Ekstrusi Relief 3D (fill-extrusion) 10 poligon kecamatan berdasarkan jumlah objek
 * - Marker pin SVG per kategori/subkategori + Hover Pop-Up Card bergambar satelit lokasi
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';
import { buildCategoryPinHTML } from './category-visuals.js';

const RASTER_LAYER_IDS = ['bm-osm', 'bm-googleStreets', 'bm-satellite', 'bm-terrain', 'bm-dark'];

const ISLAND_3D_VIEWS = {
  all: { center: [125.38, 2.48], zoom: 9.4, pitch: 50, bearing: -16 },
  siau: { center: [125.41, 2.74], zoom: 11.7, pitch: 56, bearing: -22 },
  tagulandang: { center: [125.42, 2.35], zoom: 12.1, pitch: 56, bearing: 18 },
  biaro: { center: [125.375, 2.105], zoom: 12.8, pitch: 56, bearing: -14 },
  earth: { center: [125.38, 2.48], zoom: 2.25, pitch: 14, bearing: 0 },
};

function buildGlobeStyle(initialBasemapKey, isDark) {
  const activeKey = CONFIG.BASEMAPS[initialBasemapKey] ? initialBasemapKey : 'satellite';
  const visFor = (k) => (k === activeKey ? 'visible' : 'none');

  return {
    version: 8,
    projection: { type: 'globe' },
    sky: isDark
      ? {
          'sky-color': '#040914',
          'sky-horizon-blend': 0.45,
          'horizon-color': '#0E2448',
          'horizon-fog-blend': 0.55,
          'fog-color': '#09162B',
          'fog-ground-blend': 0.4,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 5, 0.7, 7, 0],
        }
      : {
          'sky-color': '#081833',
          'sky-horizon-blend': 0.5,
          'horizon-color': '#3B7DD8',
          'horizon-fog-blend': 0.5,
          'fog-color': '#CBD5E1',
          'fog-ground-blend': 0.35,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.95, 5, 0.75, 7, 0],
        },
    sources: {
      'src-osm': {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 18,
        attribution: '&copy; OpenStreetMap contributors',
      },
      'src-googleStreets': {
        type: 'raster',
        tiles: [
          'https://mt0.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
          'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
          'https://mt2.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
          'https://mt3.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
        ],
        tileSize: 256,
        maxzoom: 20,
        attribution: '&copy; Google Maps',
      },
      'src-satellite': {
        type: 'raster',
        tiles: [
          'https://mt0.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
          'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
          'https://mt2.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
          'https://mt3.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
        ],
        tileSize: 256,
        maxzoom: 20,
        attribution: '&copy; Google Maps',
      },
      'src-terrain': {
        type: 'raster',
        tiles: [
          'https://mt0.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
          'https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
          'https://mt2.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
          'https://mt3.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
        ],
        tileSize: 256,
        maxzoom: 16,
        attribution: '&copy; Google Maps',
      },
      'src-dark': {
        type: 'raster',
        tiles: [
          'https://mt0.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
          'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
          'https://mt2.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
          'https://mt3.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
        ],
        tileSize: 256,
        maxzoom: 20,
        attribution: '&copy; Google Maps',
      },
    },
    layers: [
      { id: 'bm-osm', type: 'raster', source: 'src-osm', layout: { visibility: visFor('osm') } },
      { id: 'bm-googleStreets', type: 'raster', source: 'src-googleStreets', layout: { visibility: visFor('googleStreets') } },
      { id: 'bm-satellite', type: 'raster', source: 'src-satellite', layout: { visibility: visFor('satellite') } },
      { id: 'bm-terrain', type: 'raster', source: 'src-terrain', layout: { visibility: visFor('terrain') } },
      { id: 'bm-dark', type: 'raster', source: 'src-dark', layout: { visibility: visFor('dark') } },
    ],
  };
}

export function createGlobe3D(options = {}) {
  const {
    containerId = 'globe-map',
    onMarkerHover = () => {},
    onMarkerLeave = () => {},
    onMarkerClick = () => {},
    onCameraHUD = () => {},
    onToast = () => {},
  } = options;

  let globeMap = null;
  let styleReady = false;
  let hasPlayedIntro = false;
  let active = false;
  let currentBasemap = 'satellite';
  let currentIsDark = false;
  let reliefEnabled = true;
  let orbitEnabled = false;
  let orbitFrameId = null;
  let orbitTransitionTimer = null;
  let orbitWheelTimer = null;
  let isCameraTransitioning = false;
  let isUserInteracting = false;

  let cachedFeatures = [];
  let cachedKecGeoJSON = null;
  let cachedKabGeoJSON = null;
  const domMarkers = new Map();

  function getContainer() {
    return document.getElementById(containerId);
  }

  function applyDarkRasterClass() {
    const el = getContainer();
    if (!el) return;
    el.classList.toggle('globe-dark-raster', currentBasemap === 'dark');
  }

  function buildEnrichedKecamatanGeoJSON() {
    if (!cachedKecGeoJSON || !Array.isArray(cachedKecGeoJSON.features)) return null;
    const countMap = new Map();
    cachedFeatures.forEach((f) => {
      const kec = normalizeKecamatan(f.properties?.KECAMATAN);
      countMap.set(kec, (countMap.get(kec) || 0) + 1);
    });

    return {
      type: 'FeatureCollection',
      features: cachedKecGeoJSON.features.map((poly) => {
        const kecName = normalizeKecamatan(poly.properties?.NAMOBJ || poly.properties?.KECAMATAN);
        const count = countMap.get(kecName) || 0;
        return {
          ...poly,
          properties: {
            ...(poly.properties || {}),
            _kecName: kecName,
            _objCount: count,
            _extrudeHeight: Math.max(140, count * 165),
          },
        };
      }),
    };
  }

  function syncVectorLayers() {
    if (!globeMap || !styleReady) return;

    const kecData = buildEnrichedKecamatanGeoJSON();
    if (kecData) {
      if (globeMap.getSource('sitaro-kecamatan')) {
        globeMap.getSource('sitaro-kecamatan').setData(kecData);
      } else {
        globeMap.addSource('sitaro-kecamatan', { type: 'geojson', data: kecData });
        globeMap.addLayer({
          id: 'sitaro-kec-extrusion',
          type: 'fill-extrusion',
          source: 'sitaro-kecamatan',
          layout: { visibility: reliefEnabled ? 'visible' : 'none' },
          paint: {
            'fill-extrusion-color': [
              'interpolate',
              ['linear'],
              ['get', '_objCount'],
              0, '#1E3A5F',
              5, '#1D5BB3',
              10, '#2563EB',
              15, '#D97706',
            ],
            'fill-extrusion-height': ['get', '_extrudeHeight'],
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': 0.34,
          },
        });
        globeMap.addLayer({
          id: 'sitaro-kec-outline',
          type: 'line',
          source: 'sitaro-kecamatan',
          paint: {
            'line-color': '#F8FAFC',
            'line-width': 1.4,
            'line-opacity': 0.72,
            'line-dasharray': [3, 2],
          },
        });
      }
    }

    if (cachedKabGeoJSON) {
      if (globeMap.getSource('sitaro-kabupaten')) {
        globeMap.getSource('sitaro-kabupaten').setData(cachedKabGeoJSON);
      } else {
        globeMap.addSource('sitaro-kabupaten', { type: 'geojson', data: cachedKabGeoJSON });
        globeMap.addLayer({
          id: 'sitaro-kab-outline',
          type: 'line',
          source: 'sitaro-kabupaten',
          paint: {
            'line-color': '#F59E0B',
            'line-width': 2.2,
            'line-opacity': 0.85,
          },
        });
      }
    }
  }

  function clearDomMarkers() {
    domMarkers.forEach(({ marker }) => marker.remove());
    domMarkers.clear();
  }

  function renderDomMarkers() {
    if (!globeMap) return;
    clearDomMarkers();

    const stageEl = document.querySelector('.map-canvas-stage');

    cachedFeatures.forEach((feature) => {
      const coords = feature?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

      const p = feature.properties || {};
      const id = String(p.ID || `${lat},${lng}`);
      const kategori = normalizeKategori(p.KATEGORI);
      const subKat = String(p.SUB_KAT || '');

      const wrapper = document.createElement('button');
      wrapper.type = 'button';
      wrapper.className = 'globe-pin-btn';
      wrapper.setAttribute('aria-label', p.NAMA_OBJEK || 'Lokasi Sitaro');
      wrapper.innerHTML = buildCategoryPinHTML(kategori, subKat);

      wrapper.addEventListener('mouseenter', () => {
        const rect = wrapper.getBoundingClientRect();
        const stageRect = stageEl ? stageEl.getBoundingClientRect() : { left: 0, top: 0 };
        onMarkerHover(feature, {
          x: rect.left - stageRect.left + rect.width / 2,
          y: rect.top - stageRect.top,
        });
      });

      wrapper.addEventListener('mouseleave', () => {
        onMarkerLeave();
      });

      wrapper.addEventListener('click', (e) => {
        e.stopPropagation();
        onMarkerLeave();
        runWithOrbitPreserved(() => {
          globeMap.flyTo({
            center: [lng, lat],
            zoom: Math.max(globeMap.getZoom(), 16.2),
            pitch: 60,
            bearing: globeMap.getBearing() + 18,
            duration: 1250,
            essential: true,
          });
        }, 1400);
        onMarkerClick(feature);
      });

      const marker = new window.maplibregl.Marker({
        element: wrapper,
        anchor: 'bottom',
      })
        .setLngLat([lng, lat])
        .addTo(globeMap);

      domMarkers.set(id, { marker, feature, lng, lat });
    });
  }

  function syncControlsUI() {
    const orbitBtn = document.getElementById('globe-orbit-btn');
    const tiltBtn = document.getElementById('globe-tilt-btn');
    const reliefBtn = document.getElementById('globe-relief-btn');

    orbitBtn?.classList.toggle('active', orbitEnabled);
    orbitBtn?.setAttribute('aria-pressed', String(orbitEnabled));
    reliefBtn?.classList.toggle('active', reliefEnabled);
    reliefBtn?.setAttribute('aria-pressed', String(reliefEnabled));
    if (tiltBtn && globeMap) {
      const isTilted = globeMap.getPitch() >= 25;
      tiltBtn.classList.toggle('active', isTilted);
      tiltBtn.setAttribute('aria-pressed', String(isTilted));
    }
  }

  function pauseOrbitLoopOnly() {
    if (orbitFrameId) {
      cancelAnimationFrame(orbitFrameId);
      orbitFrameId = null;
    }
  }

  function ensureOrbitLoopRunning() {
    if (!orbitEnabled || !globeMap || !active || isCameraTransitioning || isUserInteracting) return;
    if (!orbitFrameId) {
      orbitFrameId = requestAnimationFrame(stepOrbit);
    }
  }

  function runWithOrbitPreserved(fn, fallbackMs = 1600) {
    if (orbitTransitionTimer) {
      clearTimeout(orbitTransitionTimer);
      orbitTransitionTimer = null;
    }
    if (orbitEnabled) {
      isCameraTransitioning = true;
      pauseOrbitLoopOnly();
    }
    fn();
    if (orbitEnabled) {
      orbitTransitionTimer = setTimeout(() => {
        isCameraTransitioning = false;
        orbitTransitionTimer = null;
        ensureOrbitLoopRunning();
      }, fallbackMs);
    }
  }

  function stopOrbit() {
    orbitEnabled = false;
    isCameraTransitioning = false;
    if (orbitTransitionTimer) {
      clearTimeout(orbitTransitionTimer);
      orbitTransitionTimer = null;
    }
    if (orbitWheelTimer) {
      clearTimeout(orbitWheelTimer);
      orbitWheelTimer = null;
    }
    pauseOrbitLoopOnly();
    syncControlsUI();
  }

  function stepOrbit() {
    orbitFrameId = null;
    if (!orbitEnabled || !globeMap || !active || isCameraTransitioning || isUserInteracting) return;
    const z = globeMap.getZoom();
    if (z < 5) {
      // Rotasi bola bumi perlahan di tampilan orbital Globe
      const c = globeMap.getCenter();
      globeMap.setCenter([c.lng + 0.14, c.lat]);
    } else {
      // Orbit kamera 3D mengelilingi kepulauan Sitaro
      globeMap.rotateTo((globeMap.getBearing() + 0.15) % 360, { duration: 0 });
    }
    orbitFrameId = requestAnimationFrame(stepOrbit);
  }

  function toggleOrbit(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !orbitEnabled;
    if (next) {
      if (!globeMap) return;
      orbitEnabled = true;
      isCameraTransitioning = false;
      isUserInteracting = false;
      syncControlsUI();
      ensureOrbitLoopRunning();
    } else {
      stopOrbit();
    }
  }

  function toggleTilt() {
    if (!globeMap) return;
    const isTilted = globeMap.getPitch() >= 25;
    runWithOrbitPreserved(() => {
      globeMap.easeTo({
        pitch: isTilted ? 0 : 58,
        bearing: isTilted ? 0 : globeMap.getBearing(),
        duration: 850,
      });
    }, 950);
    setTimeout(syncControlsUI, 900);
  }

  function toggleRelief(forceState) {
    reliefEnabled = typeof forceState === 'boolean' ? forceState : !reliefEnabled;
    if (globeMap && styleReady && globeMap.getLayer('sitaro-kec-extrusion')) {
      globeMap.setLayoutProperty('sitaro-kec-extrusion', 'visibility', reliefEnabled ? 'visible' : 'none');
    }
    syncControlsUI();
  }

  function emitCameraHUD(hoverLngLat = null) {
    if (!globeMap || !active) return;
    const center = globeMap.getCenter();
    const pt = hoverLngLat || center;
    onCameraHUD({
      lat: pt.lat,
      lng: pt.lng,
      centerLat: center.lat,
      zoom: globeMap.getZoom(),
    });
  }

  function ensureInitialized() {
    if (globeMap) return true;
    const el = getContainer();
    if (!el || typeof window.maplibregl === 'undefined') {
      onToast('Pustaka 3D Globe (MapLibre GL JS) belum termuat. Periksa koneksi internet.', 'warning');
      return false;
    }

    try {
      globeMap = new window.maplibregl.Map({
        container: containerId,
        style: buildGlobeStyle(currentBasemap, currentIsDark),
        center: ISLAND_3D_VIEWS.earth.center,
        zoom: ISLAND_3D_VIEWS.earth.zoom,
        pitch: ISLAND_3D_VIEWS.earth.pitch,
        bearing: ISLAND_3D_VIEWS.earth.bearing,
        maxPitch: 72,
        maxZoom: 19,
        antialias: true,
        attributionControl: true,
      });

      globeMap.addControl(
        new window.maplibregl.NavigationControl({ visualizePitch: true }),
        'top-right'
      );

      globeMap.on('style.load', () => {
        styleReady = true;
        if (typeof globeMap.setProjection === 'function') {
          globeMap.setProjection({ type: 'globe' });
        }
        applyDarkRasterClass();
        syncVectorLayers();
        renderDomMarkers();
        syncControlsUI();
      });

      globeMap.on('load', () => {
        if (!hasPlayedIntro && active) {
          hasPlayedIntro = true;
          setTimeout(() => {
            if (!active || !globeMap) return;
            globeMap.flyTo({
              ...ISLAND_3D_VIEWS.all,
              speed: 0.92,
              curve: 1.45,
              essential: true,
            });
          }, 420);
        }
      });

      // Jeda sementara saat user menyeret/zoom manual, lalu otomatis lanjutkan Orbit begitu selesai (Orbit tetap aktif sampai tombol Orbit dimatikan)
      ['mousedown', 'touchstart'].forEach((ev) => {
        globeMap.on(ev, () => {
          onMarkerLeave();
        });
      });

      ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart'].forEach((ev) => {
        globeMap.on(ev, () => {
          if (isCameraTransitioning) return;
          isUserInteracting = true;
          pauseOrbitLoopOnly();
          onMarkerLeave();
        });
      });

      ['dragend', 'rotateend', 'pitchend', 'zoomend'].forEach((ev) => {
        globeMap.on(ev, () => {
          isUserInteracting = false;
          ensureOrbitLoopRunning();
        });
      });

      globeMap.on('wheel', () => {
        onMarkerLeave();
        if (!orbitEnabled) return;
        isUserInteracting = true;
        pauseOrbitLoopOnly();
        if (orbitWheelTimer) clearTimeout(orbitWheelTimer);
        orbitWheelTimer = setTimeout(() => {
          isUserInteracting = false;
          orbitWheelTimer = null;
          ensureOrbitLoopRunning();
        }, 280);
      });

      globeMap.on('mousemove', (e) => {
        if (e?.lngLat) emitCameraHUD(e.lngLat);
      });

      globeMap.on('moveend', () => {
        emitCameraHUD(null);
        syncControlsUI();
        if (isCameraTransitioning) {
          isCameraTransitioning = false;
          if (orbitTransitionTimer) {
            clearTimeout(orbitTransitionTimer);
            orbitTransitionTimer = null;
          }
          ensureOrbitLoopRunning();
        }
      });

      ['zoomend', 'pitchend'].forEach((ev) => {
        globeMap.on(ev, () => {
          emitCameraHUD(null);
          syncControlsUI();
        });
      });

      return true;
    } catch (err) {
      console.error('[WebGIS 3D Globe] Gagal menginisialisasi WebGL Globe:', err);
      onToast('WebGL 3D Globe tidak didukung pada perangkat/browser ini.', 'warning');
      return false;
    }
  }

  function setActive(nextActive) {
    active = Boolean(nextActive);
    const el = getContainer();
    if (!el) return false;

    if (active) {
      el.classList.remove('hidden');
      const ok = ensureInitialized();
      if (!ok) {
        el.classList.add('hidden');
        active = false;
        return false;
      }
      requestAnimationFrame(() => {
        globeMap?.resize();
        emitCameraHUD(null);
        syncControlsUI();
        ensureOrbitLoopRunning();
      });
    } else {
      pauseOrbitLoopOnly();
      onMarkerLeave();
      el.classList.add('hidden');
    }
    return true;
  }

  function setData(features, kecGeoJSON = cachedKecGeoJSON, kabGeoJSON = cachedKabGeoJSON) {
    cachedFeatures = features || [];
    if (kecGeoJSON !== undefined) cachedKecGeoJSON = kecGeoJSON;
    if (kabGeoJSON !== undefined) cachedKabGeoJSON = kabGeoJSON;

    if (globeMap && styleReady) {
      syncVectorLayers();
      renderDomMarkers();
    }
  }

  function setBasemap(key) {
    const validKey = CONFIG.BASEMAPS[key] ? key : 'satellite';
    currentBasemap = validKey;
    applyDarkRasterClass();

    if (!globeMap || !styleReady) return;
    const activeLayerId = `bm-${validKey}`;
    RASTER_LAYER_IDS.forEach((lid) => {
      if (globeMap.getLayer(lid)) {
        globeMap.setLayoutProperty(lid, 'visibility', lid === activeLayerId ? 'visible' : 'none');
      }
    });
  }

  function setTheme(isDark) {
    currentIsDark = Boolean(isDark);
    if (!globeMap || !styleReady || typeof globeMap.setSky !== 'function') return;
    globeMap.setSky(
      currentIsDark
        ? {
            'sky-color': '#040914',
            'sky-horizon-blend': 0.45,
            'horizon-color': '#0E2448',
            'horizon-fog-blend': 0.55,
            'fog-color': '#09162B',
            'fog-ground-blend': 0.4,
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 5, 0.7, 7, 0],
          }
        : {
            'sky-color': '#081833',
            'sky-horizon-blend': 0.5,
            'horizon-color': '#3B7DD8',
            'horizon-fog-blend': 0.5,
            'fog-color': '#CBD5E1',
            'fog-ground-blend': 0.35,
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.95, 5, 0.75, 7, 0],
          }
    );
  }

  function flyToIsland(islandKey = 'all') {
    if (!globeMap) return;
    const view = ISLAND_3D_VIEWS[islandKey] || ISLAND_3D_VIEWS.all;
    runWithOrbitPreserved(() => {
      globeMap.flyTo({
        ...view,
        speed: 1.05,
        curve: 1.35,
        essential: true,
      });
    }, 1800);
  }

  function flyToEarthGlobe() {
    if (!globeMap) return;
    runWithOrbitPreserved(() => {
      globeMap.flyTo({
        ...ISLAND_3D_VIEWS.earth,
        speed: 1.0,
        curve: 1.4,
        essential: true,
      });
    }, 1900);
  }

  function focusFeature(featureId) {
    if (!globeMap) return false;
    const entry = domMarkers.get(String(featureId));
    if (!entry) return false;
    runWithOrbitPreserved(() => {
      globeMap.flyTo({
        center: [entry.lng, entry.lat],
        zoom: 16.4,
        pitch: 60,
        bearing: -18,
        duration: 1300,
        essential: true,
      });
    }, 1450);
    return true;
  }

  function setCamera(lat, lng, zoom) {
    if (!globeMap || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    runWithOrbitPreserved(() => {
      globeMap.jumpTo({
        center: [lng, lat],
        zoom: Number.isFinite(zoom) ? Math.min(19, Math.max(2, zoom)) : globeMap.getZoom(),
      });
    }, 600);
  }

  function getCameraState() {
    if (!globeMap) return null;
    const c = globeMap.getCenter();
    return { lat: c.lat, lng: c.lng, zoom: globeMap.getZoom(), pitch: globeMap.getPitch(), bearing: globeMap.getBearing() };
  }

  function resize() {
    if (globeMap && active) globeMap.resize();
  }

  return {
    setActive,
    isActive: () => active,
    setData,
    setBasemap,
    setTheme,
    flyToIsland,
    flyToEarthGlobe,
    toggleOrbit,
    toggleTilt,
    toggleRelief,
    focusFeature,
    setCamera,
    getCameraState,
    resize,
  };
}
