/**
 * js/globe-3d.js
 * Mesin Peta Globe 3D & Animasi Kamera 3 Dimensi berbasis MapLibre GL JS v5 (100% gratis, bebas API key):
 * - Proyeksi Spherical 3D Globe (projection: 'globe') dengan atmosfer langit realistis
 * - Animasi 3D fly-in orbital dari tampilan Bumi ke Kepulauan Sitaro + mode Orbit / 3D Tilt
 * - Ekstrusi Relief 3D (fill-extrusion) 10 poligon kecamatan berdasarkan jumlah objek
 * - Marker pin SVG per kategori/subkategori + Hover Pop-Up Card bergambar satelit lokasi
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';
import { getCategoryVisual } from './category-visuals.js';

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
  let isOrbitStepping = false;
  let lastOrbitTs = 0;
  let pinSpritesReady = false;
  let hoveredPinId = null;

  let cachedFeatures = [];
  let cachedKecGeoJSON = null;
  let cachedKabGeoJSON = null;
  const featureIndex = new Map();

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

  // Rasterize crisp 2x Retina SVG category teardrop pins into native MapLibre WebGL textures
  // sehingga 100% pin terkunci di GPU WebGL (nol lag, nol getar, nol tembus belakang bumi saat Orbit!)
  function loadSvgAsImage(svgMarkup) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
    });
  }

  function buildPinSpriteSvg(color, borderColor, iconSvg) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="72" viewBox="0 0 30 36">
      <defs>
        <filter id="s" x="-25%" y="-15%" width="150%" height="150%">
          <feDropShadow dx="0" dy="1.4" stdDeviation="1.3" flood-color="#050D1D" flood-opacity="0.45"/>
        </filter>
      </defs>
      <path d="M15 2C8.37 2 3 7.37 3 14c0 8.55 10.65 18.7 11.42 19.42a.85.85 0 0 0 1.16 0C16.35 32.7 27 22.55 27 14 27 7.37 21.63 2 15 2Z"
        fill="${color}" stroke="#FFFFFF" stroke-width="2" filter="url(#s)"/>
      <circle cx="15" cy="13.6" r="8.6" fill="${borderColor}" fill-opacity="0.22"/>
      <g transform="translate(8.4 7.1) scale(0.55)" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        ${iconSvg}
      </g>
    </svg>`;
  }

  async function ensurePinSpritesRegistered() {
    if (!globeMap || !styleReady) return;
    const samples = [
      ['Sekolah', 'SMA'],
      ['Sekolah', 'SMP'],
      ['Sekolah', 'SD'],
      ['Sekolah', 'TK'],
      ['Pariwisata', 'Wisata Alam'],
      ['Pariwisata', 'Wisata Budaya'],
      ['Pariwisata', 'Wisata Kuliner'],
      ['Pariwisata', 'Wisata Religi'],
      ['Pariwisata', 'Wisata Buatan'],
    ];

    const tasks = samples.map(async ([kat, sub]) => {
      const vis = getCategoryVisual(kat, sub);
      const imageId = `pin-${vis.key}`;
      if (globeMap.hasImage(imageId)) return;
      try {
        const svg = buildPinSpriteSvg(vis.color, vis.borderColor, vis.iconSvg);
        const img = await loadSvgAsImage(svg);
        if (globeMap && !globeMap.hasImage(imageId)) {
          globeMap.addImage(imageId, img, { pixelRatio: 2 });
        }
      } catch (err) {
        console.warn('[WebGIS 3D] Gagal mendaftarkan sprite pin:', imageId, err);
      }
    });

    await Promise.all(tasks);
    pinSpritesReady = true;
  }

  function buildPointsGeoJSON() {
    featureIndex.clear();
    const out = [];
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
      const vis = getCategoryVisual(kategori, subKat);

      featureIndex.set(id, { feature, lng, lat });
      out.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lng, lat] },
        properties: {
          _featureId: id,
          _pinImage: `pin-${vis.key}`,
          _name: p.NAMA_OBJEK || 'Lokasi Sitaro',
        },
      });
    });
    return { type: 'FeatureCollection', features: out };
  }

  async function renderWebGLMarkers() {
    if (!globeMap || !styleReady) return;
    if (!pinSpritesReady) {
      await ensurePinSpritesRegistered();
    }
    if (!globeMap || !styleReady) return;

    const geojson = buildPointsGeoJSON();
    if (globeMap.getSource('sitaro-points')) {
      globeMap.getSource('sitaro-points').setData(geojson);
    } else {
      globeMap.addSource('sitaro-points', { type: 'geojson', data: geojson });
    }

    if (!globeMap.getLayer('sitaro-pins-layer')) {
      globeMap.addLayer({
        id: 'sitaro-pins-layer',
        type: 'symbol',
        source: 'sitaro-points',
        layout: {
          'icon-image': ['get', '_pinImage'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 2, 0.52, 8, 0.84, 11.5, 0.96, 16, 1.08],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
        },
      });
    }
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
    lastOrbitTs = 0;
  }

  function ensureOrbitLoopRunning() {
    if (!orbitEnabled || !globeMap || !active || isCameraTransitioning || isUserInteracting) return;
    if (!orbitFrameId) {
      lastOrbitTs = 0;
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

  function stepOrbit(ts) {
    orbitFrameId = null;
    if (!orbitEnabled || !globeMap || !active || isCameraTransitioning || isUserInteracting) return;

    const dt = lastOrbitTs ? Math.min(2.5, (ts - lastOrbitTs) / 16.67) : 1;
    lastOrbitTs = ts;

    isOrbitStepping = true;
    try {
      const z = globeMap.getZoom();
      if (z < 5) {
        // Rotasi bola bumi halus di tampilan orbital Globe (pin terkunci GPU & tertutup horizon otomatis)
        const c = globeMap.getCenter();
        globeMap.setCenter([c.lng + 0.12 * dt, c.lat]);
      } else {
        // Orbit kamera 3D sinkron mengelilingi titik pusat kepulauan — ZERO event-storm, pin 100% diam di lokasi!
        const nextBearing = (globeMap.getBearing() + 0.14 * dt) % 360;
        globeMap.setBearing(nextBearing);
      }
    } finally {
      isOrbitStepping = false;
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
        pinSpritesReady = false;
        if (typeof globeMap.setProjection === 'function') {
          globeMap.setProjection({ type: 'globe' });
        }
        applyDarkRasterClass();
        syncVectorLayers();
        renderWebGLMarkers();
        syncControlsUI();
      });

      // Interaksi hover & klik langsung pada WebGL GPU layer 'sitaro-pins-layer'
      globeMap.on('mousemove', 'sitaro-pins-layer', (e) => {
        const hit = e.features?.[0];
        const fid = hit?.properties?._featureId;
        if (!fid) return;
        const entry = featureIndex.get(String(fid));
        if (!entry) return;
        globeMap.getCanvas().style.cursor = 'pointer';
        if (hoveredPinId !== fid || e.point) {
          hoveredPinId = fid;
          const pt = globeMap.project([entry.lng, entry.lat]);
          onMarkerHover(entry.feature, { x: pt.x, y: pt.y - 34 });
        }
      });

      globeMap.on('mouseleave', 'sitaro-pins-layer', () => {
        hoveredPinId = null;
        if (globeMap) globeMap.getCanvas().style.cursor = '';
        onMarkerLeave();
      });

      globeMap.on('click', 'sitaro-pins-layer', (e) => {
        const hit = e.features?.[0];
        const fid = hit?.properties?._featureId;
        if (!fid) return;
        const entry = featureIndex.get(String(fid));
        if (!entry) return;
        hoveredPinId = null;
        onMarkerLeave();
        runWithOrbitPreserved(() => {
          globeMap.flyTo({
            center: [entry.lng, entry.lat],
            zoom: Math.max(globeMap.getZoom(), 16.2),
            pitch: 60,
            bearing: globeMap.getBearing() + 18,
            duration: 1250,
            essential: true,
          });
        }, 1400);
        onMarkerClick(entry.feature);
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
          if (isOrbitStepping || isCameraTransitioning) return;
          isUserInteracting = true;
          pauseOrbitLoopOnly();
          onMarkerLeave();
        });
      });

      ['dragend', 'rotateend', 'pitchend', 'zoomend'].forEach((ev) => {
        globeMap.on(ev, () => {
          if (isOrbitStepping) return;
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
        if (isOrbitStepping) return;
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
      renderWebGLMarkers();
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
    const entry = featureIndex.get(String(featureId));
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
