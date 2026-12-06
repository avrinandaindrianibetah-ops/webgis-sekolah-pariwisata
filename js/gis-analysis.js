/**
 * js/gis-analysis.js
 * Halaman 3 — Ruang Kerja Analisis Spasial GIS berbasis Turf.js v7:
 * 1. Mode Tematik (Choropleth Kecamatan via turf.pointsWithinPolygon + preview skala warna)
 * 2. Mode Buffer (Radius 1, 3, 5 km — Dropdown, Popup/Detail, atau Klik Titik Bebas di Peta)
 * 3. Mode Terdekat (Top 3 Sekolah & Top 3 Pariwisata + estimasi darat pulau & deteksi lintas pulau)
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';
import {
  escapeHTML,
  formatDistance,
  estimateRouteMeta,
  buildGoogleMapsRouteUrl,
} from './map-core.js';

export function createGisAnalysis(mapCore, options = {}) {
  const {
    onFocusFeature = () => {},
    onKecamatanClick = () => {},
    onToast = () => {},
    onStatusChange = () => {},
  } = options;

  let allFeatures = [];
  let kecamatanGeoJSON = null;
  let kecamatanStatsMap = new Map();
  let choroplethEnabled = false;
  let choroplethMetric = 'Semua';
  let currentDarkMode = false;
  let currentMode = 'tematik';

  let bufferPickActive = false;
  let bufferClickHandler = null;
  let nearestPickActive = false;
  let nearestClickHandler = null;

  let activeBufferCenter = null;
  let activeBufferRadius = 1;

  function restoreBaselineStatus() {
    if (choroplethEnabled) {
      const titleMap = {
        Semua: 'Total Objek per Kecamatan',
        Sekolah: 'Persebaran Fasilitas Sekolah',
        Pariwisata: 'Persebaran Destinasi Pariwisata',
        Kepadatan: 'Kepadatan Spasial (Objek / km²)',
      };
      onStatusChange(`Peta Tematik Aktif: ${titleMap[choroplethMetric] || titleMap.Semua}`, 'choropleth');
    } else {
      onStatusChange('', null);
    }
  }

  function setMode(mode) {
    const validModes = ['tematik', 'buffer', 'terdekat'];
    const next = validModes.includes(mode) ? mode : 'tematik';
    currentMode = next;

    document.querySelectorAll('[data-gis-mode]').forEach((btn) => {
      const active = btn.getAttribute('data-gis-mode') === next;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    document.querySelectorAll('.gis-mode-pane').forEach((pane) => {
      pane.classList.toggle('active', pane.id === `gis-pane-${next}`);
    });

    const mobileModeBadge = document.getElementById('mobile-gis-mode-badge');
    if (mobileModeBadge) {
      const labels = { tematik: 'Tematik', buffer: 'Buffer', terdekat: 'Terdekat' };
      mobileModeBadge.textContent = labels[next] || 'Tematik';
    }
  }

  function setData(features, kecGeoJSON) {
    allFeatures = features || [];
    kecamatanGeoJSON = kecGeoJSON || null;
    computeKecamatanSpatialStats();
    populateBufferDropdown();
    renderChoroplethRampPreview(choroplethMetric);
  }

  function computeKecamatanSpatialStats() {
    kecamatanStatsMap.clear();
    if (!kecamatanGeoJSON || !Array.isArray(kecamatanGeoJSON.features)) return;

    const assignedIds = new Set();
    const hasTurf = typeof window.turf !== 'undefined';
    const pointsFC = hasTurf ? window.turf.featureCollection(allFeatures) : null;

    kecamatanGeoJSON.features.forEach((polyFeature) => {
      const kecName = normalizeKecamatan(polyFeature.properties?.NAMOBJ || polyFeature.properties?.KECAMATAN);
      if (!kecamatanStatsMap.has(kecName)) {
        kecamatanStatsMap.set(kecName, { name: kecName, total: 0, sekolah: 0, pariwisata: 0, areaKm2: 0, density: 0 });
      }
      const stat = kecamatanStatsMap.get(kecName);

      // Hitung luas wilayah akurat (km²) via Turf.js atau fallback atribut LUASWH
      let polyAreaKm2 = 0;
      if (hasTurf) {
        try {
          polyAreaKm2 = window.turf.area(polyFeature) / 1_000_000;
        } catch (_err) {
          polyAreaKm2 = 0;
        }
      }
      if (!Number.isFinite(polyAreaKm2) || polyAreaKm2 <= 0) {
        polyAreaKm2 = Number(polyFeature.properties?.LUASWH) || 0;
      }
      stat.areaKm2 += polyAreaKm2;

      if (hasTurf && pointsFC) {
        try {
          const within = window.turf.pointsWithinPolygon(pointsFC, polyFeature);
          within.features.forEach((pt) => {
            const id = String(pt.properties?.ID || `${pt.geometry.coordinates.join(',')}`);
            if (assignedIds.has(id)) return;
            assignedIds.add(id);
            const kat = normalizeKategori(pt.properties?.KATEGORI);
            stat.total += 1;
            if (kat === 'Sekolah') stat.sekolah += 1;
            else stat.pariwisata += 1;
          });
        } catch (err) {
          console.warn(`Turf pointsWithinPolygon gagal pada ${kecName}:`, err);
        }
      }
    });

    allFeatures.forEach((pt) => {
      const id = String(pt.properties?.ID || `${pt.geometry.coordinates.join(',')}`);
      if (assignedIds.has(id)) return;
      const kecName = normalizeKecamatan(pt.properties?.KECAMATAN);
      const stat = kecamatanStatsMap.get(kecName);
      if (stat) {
        assignedIds.add(id);
        const kat = normalizeKategori(pt.properties?.KATEGORI);
        stat.total += 1;
        if (kat === 'Sekolah') stat.sekolah += 1;
        else stat.pariwisata += 1;
      }
    });

    kecamatanStatsMap.forEach((stat) => {
      stat.density = stat.areaKm2 > 0 ? stat.total / stat.areaKm2 : 0;
    });
  }

  function populateBufferDropdown() {
    const select = document.getElementById('buffer-object-select');
    if (!select) return;

    const sekolahItems = allFeatures
      .filter((f) => normalizeKategori(f.properties?.KATEGORI) === 'Sekolah')
      .sort((a, b) => (a.properties?.NAMA_OBJEK || '').localeCompare(b.properties?.NAMA_OBJEK || ''));

    const wisataItems = allFeatures
      .filter((f) => normalizeKategori(f.properties?.KATEGORI) === 'Pariwisata')
      .sort((a, b) => (a.properties?.NAMA_OBJEK || '').localeCompare(b.properties?.NAMA_OBJEK || ''));

    const buildOpts = (list) =>
      list
        .map((f) => {
          const id = escapeHTML(f.properties?.ID || '');
          const name = escapeHTML(f.properties?.NAMA_OBJEK || 'Tanpa Nama');
          const kec = escapeHTML(normalizeKecamatan(f.properties?.KECAMATAN));
          return `<option value="${id}">${name} (${kec})</option>`;
        })
        .join('');

    select.innerHTML = `
      <option value="">-- Pilih objek Sekolah / Pariwisata --</option>
      <optgroup label="Sekolah (${sekolahItems.length})">${buildOpts(sekolahItems)}</optgroup>
      <optgroup label="Pariwisata (${wisataItems.length})">${buildOpts(wisataItems)}</optgroup>
    `;
  }

  // =========================================================================
  // 1. PETA TEMATIK KECAMATAN (CHOROPLETH)
  // =========================================================================

  function getMetricCount(stat, metric) {
    if (!stat) return 0;
    if (metric === 'Kepadatan') return stat.density || 0;
    if (metric === 'Sekolah') return stat.sekolah;
    if (metric === 'Pariwisata') return stat.pariwisata;
    return stat.total;
  }

  function buildChoroplethBreaks(metric) {
    const counts = Array.from(kecamatanStatsMap.values()).map((s) => getMetricCount(s, metric));
    const scale = CONFIG.CHOROPLETH_SCALES[metric] || CONFIG.CHOROPLETH_SCALES.Semua;

    if (metric === 'Kepadatan') {
      const maxVal = Math.max(0.5, ...counts);
      const step = maxVal / 5;
      const thresholds = [0, step, step * 2, step * 3, step * 4];
      const ranges = thresholds.map((low, idx) => {
        const nextLow = thresholds[idx + 1];
        const label = idx === thresholds.length - 1
          ? `≥ ${low.toFixed(2)} /km²`
          : `${low.toFixed(2)} – ${nextLow.toFixed(2)} /km²`;
        const shortLabel = idx === thresholds.length - 1
          ? `≥${low.toFixed(1)}`
          : `${low.toFixed(1)}–${nextLow.toFixed(1)}`;
        return { low, color: scale[idx], label, shortLabel };
      });
      return { thresholds, scale, ranges };
    }

    const maxVal = Math.max(1, ...counts);
    const step = Math.max(1, Math.ceil(maxVal / 5));
    const thresholds = [0, step, step * 2, step * 3, step * 4];

    const ranges = thresholds.map((low, idx) => {
      const nextLow = thresholds[idx + 1];
      const upper = nextLow ? nextLow - 1 : maxVal;
      let label;
      let shortLabel;
      if (idx === thresholds.length - 1) {
        label = `≥ ${low} objek`;
        shortLabel = `≥${low}`;
      } else if (low >= upper) {
        label = `${low} objek`;
        shortLabel = `${low}`;
      } else {
        label = `${low} – ${upper} objek`;
        shortLabel = `${low}–${upper}`;
      }
      return { low, color: scale[idx], label, shortLabel };
    });

    return { thresholds, scale, ranges };
  }

  function renderChoroplethRampPreview(metric) {
    const previewEl = document.getElementById('choro-ramp-preview');
    if (!previewEl) return;
    const { ranges } = buildChoroplethBreaks(metric);
    previewEl.innerHTML = ranges
      .map(
        (r) => `
          <div class="choro-ramp-step tabular">
            <span class="choro-ramp-bar" style="background-color: ${escapeHTML(r.color)};"></span>
            <span>${escapeHTML(r.shortLabel)}</span>
          </div>
        `
      )
      .join('');
  }

  function getColorForValue(val, thresholds, scale) {
    for (let i = thresholds.length - 1; i >= 0; i -= 1) {
      if (val >= thresholds[i]) return scale[i];
    }
    return scale[0];
  }

  function setChoropleth(enabled, metric = choroplethMetric, isDark = currentDarkMode) {
    choroplethEnabled = enabled;
    choroplethMetric = metric;
    currentDarkMode = isDark;

    renderChoroplethRampPreview(metric);
    const statusText = document.getElementById('choropleth-status-text');

    if (!enabled) {
      mapCore.renderKecamatanBase(kecamatanGeoJSON, isDark, (kecName) => onKecamatanClick(kecName));
      mapCore.updateLegendChoropleth(null);
      mapCore.bringAnalysisLayersToFront();
      if (statusText) {
        statusText.textContent = 'Aktifkan sakelar di atas untuk mewarnai 10 poligon kecamatan berdasarkan kepadatan fasilitas secara dinamis.';
      }
      restoreBaselineStatus();
      return;
    }

    if (!kecamatanGeoJSON) {
      onToast('Data batas kecamatan belum tersedia untuk peta tematik.', 'warning');
      return;
    }

    const { thresholds, scale, ranges } = buildChoroplethBreaks(metric);
    const totalAll = allFeatures.length || 1;
    const borderStroke = isDark ? '#E2E8F0' : '#0B1F4B';

    mapCore.layers.kecamatanLayer.clearLayers();
    if (!mapCore.map.hasLayer(mapCore.layers.kecamatanLayer)) {
      mapCore.layers.kecamatanLayer.addTo(mapCore.map);
    }

    const choroGeoLayer = L.geoJSON(kecamatanGeoJSON, {
      style: (feature) => {
        const kecName = normalizeKecamatan(feature.properties?.NAMOBJ || feature.properties?.KECAMATAN);
        const stat = kecamatanStatsMap.get(kecName);
        const val = getMetricCount(stat, metric);
        return {
          fillColor: getColorForValue(val, thresholds, scale),
          fillOpacity: 0.68,
          color: borderStroke,
          weight: 1.6,
          dashArray: '',
        };
      },
      onEachFeature: (feature, layer) => {
        const kecName = normalizeKecamatan(feature.properties?.NAMOBJ || feature.properties?.KECAMATAN);
        const stat = kecamatanStatsMap.get(kecName) || { total: 0, sekolah: 0, pariwisata: 0, areaKm2: 0, density: 0 };
        const pct = ((stat.total / totalAll) * 100).toFixed(1);
        const areaText = stat.areaKm2 > 0 ? `${stat.areaKm2.toFixed(2)} km²` : '-';
        const densText = stat.areaKm2 > 0 ? `${stat.density.toFixed(2)} objek/km²` : '-';

        const tooltipHTML = `
          <div class="tabular">
            <strong>Kec. ${escapeHTML(kecName)}</strong><br>
            Total Fasilitas: <strong>${stat.total}</strong> (${pct}%)<br>
            Sekolah: <strong>${stat.sekolah}</strong> &bull; Pariwisata: <strong>${stat.pariwisata}</strong><br>
            Luas: <strong>${areaText}</strong> &bull; Kepadatan: <strong>${densText}</strong>
          </div>
        `;
        layer.bindTooltip(tooltipHTML, { sticky: true, className: 'sitaro-tooltip' });

        layer.on('mouseover', () => {
          layer.setStyle({ weight: 3, fillOpacity: 0.84 });
          layer.bringToFront();
          mapCore.bringAnalysisLayersToFront();
        });
        layer.on('mouseout', () => {
          choroGeoLayer.resetStyle(layer);
        });
        layer.on('click', () => {
          onKecamatanClick(kecName);
        });
      },
    }).addTo(mapCore.layers.kecamatanLayer);

    mapCore.bringAnalysisLayersToFront();

    const titleMap = {
      Semua: 'Total Objek per Kecamatan',
      Sekolah: 'Persebaran Fasilitas Sekolah',
      Pariwisata: 'Persebaran Destinasi Pariwisata',
      Kepadatan: 'Kepadatan Spasial (Objek / km²)',
    };

    mapCore.updateLegendChoropleth({
      title: titleMap[metric] || titleMap.Semua,
      ranges,
    });

    if (statusText) {
      statusText.textContent = `Peta tematik aktif (${titleMap[metric]}). Arahkan kursor ke poligon kecamatan pada peta untuk rincian jumlah.`;
    }
    restoreBaselineStatus();
  }

  function refreshTheme(isDark) {
    currentDarkMode = isDark;
    if (choroplethEnabled) {
      setChoropleth(true, choroplethMetric, isDark);
    } else {
      mapCore.renderKecamatanBase(kecamatanGeoJSON, isDark, (kecName) => onKecamatanClick(kecName));
      mapCore.bringAnalysisLayersToFront();
    }
  }

  // =========================================================================
  // 2. ANALISIS BUFFER (RADIUS 1, 3, 5 KM)
  // =========================================================================

  function setBufferPickMode(active, radiusKm = activeBufferRadius) {
    if (active && nearestPickActive) setPickMode(false);

    bufferPickActive = active;
    activeBufferRadius = Number(radiusKm) || activeBufferRadius;

    const mapEl = document.getElementById('map');
    const bannerEl = document.getElementById('buffer-pick-banner');
    const pickBtn = document.getElementById('buffer-pick-map-btn');

    if (mapEl) mapEl.classList.toggle('picking-point', active || nearestPickActive);
    if (bannerEl) bannerEl.classList.toggle('hidden', !active);
    if (pickBtn) pickBtn.classList.toggle('active', active);

    if (bufferClickHandler) {
      mapCore.map.off('click', bufferClickHandler);
      bufferClickHandler = null;
    }

    if (active) {
      onStatusChange(`Mode Pusat Buffer (${activeBufferRadius} km): Klik lokasi mana saja di peta`, 'buffer');
      bufferClickHandler = (e) => {
        setBufferPickMode(false);
        const selectEl = document.getElementById('buffer-object-select');
        if (selectEl) selectEl.value = '';
        runBufferFromCoords(e.latlng.lat, e.latlng.lng, activeBufferRadius, 'Titik Bebas Peta');
      };
      mapCore.map.once('click', bufferClickHandler);
    } else {
      restoreBaselineStatus();
    }
  }

  function executeBuffer({ lat, lng, radiusKm, centerLabel, excludeFeatureId = null }) {
    if (typeof window.turf === 'undefined') {
      onToast('Library Turf.js gagal dimuat.', 'error');
      return null;
    }

    const rKm = Number(radiusKm) || 1;
    activeBufferRadius = rKm;

    const centerPt = window.turf.point([lng, lat]);
    const buffered = window.turf.buffer(centerPt, rKm, { units: 'kilometers' });

    mapCore.layers.bufferLayer.clearLayers();
    if (!mapCore.map.hasLayer(mapCore.layers.bufferLayer)) {
      mapCore.layers.bufferLayer.addTo(mapCore.map);
    }

    const bufferPolyLayer = L.geoJSON(buffered, {
      interactive: false,
      style: {
        color: CONFIG.COLORS.BUFFER_STROKE,
        weight: 2.3,
        dashArray: '6, 5',
        fillColor: CONFIG.COLORS.BUFFER_FILL,
        fillOpacity: 0.16,
      },
    }).addTo(mapCore.layers.bufferLayer);

    L.circleMarker([lat, lng], {
      radius: 10,
      color: '#1E5AA8',
      weight: 3,
      fillColor: '#FFFFFF',
      fillOpacity: 0.6,
      interactive: false,
    }).addTo(mapCore.layers.bufferLayer);

    if (!excludeFeatureId) {
      const pinIcon = L.divIcon({
        className: 'custom-pin-wrapper',
        html: '<div class="buffer-origin-pin">+</div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      L.marker([lat, lng], { icon: pinIcon })
        .bindPopup(
          `<div class="popup-card"><div class="popup-body"><strong>${escapeHTML(centerLabel)}</strong><br>Radius: ${rKm} km<br>Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}</div></div>`,
          {
            autoPan: true,
            autoPanPaddingTopLeft: L.point(24, 48),
            autoPanPaddingBottomRight: L.point(24, 36),
          }
        )
        .addTo(mapCore.layers.bufferLayer);
    }

    mapCore.bringAnalysisLayersToFront();

    const hits = [];
    allFeatures.forEach((feat) => {
      const fId = String(feat.properties?.ID || '');
      if (excludeFeatureId && fId === String(excludeFeatureId)) return;
      const coords = feat.geometry?.coordinates;
      if (!coords || coords.length < 2) return;
      const distKm = window.turf.distance(centerPt, window.turf.point(coords), { units: 'kilometers' });
      if (distKm <= rKm) {
        hits.push({ feature: feat, distanceKm: distKm });
      }
    });

    hits.sort((a, b) => a.distanceKm - b.distanceKm);

    const bounds = bufferPolyLayer.getBounds();
    if (bounds.isValid()) {
      mapCore.fitBoundsAdaptive(bounds);
    }

    renderBufferResults(centerLabel, rKm, hits);
    onStatusChange(`Buffer ${rKm} km: ${hits.length} objek di sekitar ${centerLabel}`, 'buffer');
    onToast(`Buffer ${rKm} km selesai: ditemukan ${hits.length} objek di dalam radius.`, 'success');

    return { centerLabel, radiusKm: rKm, hits };
  }

  function runBuffer(featureId, radiusKm = activeBufferRadius) {
    const centerFeature = allFeatures.find((f) => String(f.properties?.ID) === String(featureId));
    if (!centerFeature) {
      if (activeBufferCenter && activeBufferCenter.type === 'point') {
        return runBufferFromCoords(
          activeBufferCenter.lat,
          activeBufferCenter.lng,
          radiusKm,
          activeBufferCenter.label
        );
      }
      onToast('Pilih objek dari daftar atau klik "Klik Titik Bebas di Peta" terlebih dahulu.', 'warning');
      return null;
    }

    const selectEl = document.getElementById('buffer-object-select');
    if (selectEl) selectEl.value = String(featureId);

    const [lng, lat] = centerFeature.geometry.coordinates;
    const label = centerFeature.properties?.NAMA_OBJEK || 'Titik Terpilih';

    activeBufferCenter = { type: 'feature', featureId: String(featureId) };
    return executeBuffer({
      lat,
      lng,
      radiusKm,
      centerLabel: label,
      excludeFeatureId: String(featureId),
    });
  }

  function runBufferFromCoords(lat, lng, radiusKm = activeBufferRadius, label = 'Titik Bebas Peta') {
    const labelWithCoords = `${label} (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    activeBufferCenter = { type: 'point', lat, lng, label };
    return executeBuffer({
      lat,
      lng,
      radiusKm,
      centerLabel: labelWithCoords,
      excludeFeatureId: null,
    });
  }

  function rerunActiveBuffer(radiusKm) {
    activeBufferRadius = Number(radiusKm) || 1;
    if (!activeBufferCenter) return null;
    if (activeBufferCenter.type === 'feature') {
      return runBuffer(activeBufferCenter.featureId, activeBufferRadius);
    }
    return runBufferFromCoords(
      activeBufferCenter.lat,
      activeBufferCenter.lng,
      activeBufferRadius,
      activeBufferCenter.label
    );
  }

  function renderBufferResults(centerLabel, radiusKm, hits) {
    const resultBox = document.getElementById('buffer-result-box');
    const summaryEl = document.getElementById('buffer-summary');
    const listEl = document.getElementById('buffer-list');
    const clearBtn = document.getElementById('clear-buffer-btn');

    if (!resultBox || !summaryEl || !listEl) return;

    const schoolHits = hits.filter((h) => normalizeKategori(h.feature.properties?.KATEGORI) === 'Sekolah').length;
    const tourismHits = hits.length - schoolHits;

    summaryEl.innerHTML = `
      <div class="buffer-summary-title">
        Radius <strong>${radiusKm} km</strong> dari <strong>${escapeHTML(centerLabel)}</strong>
      </div>
      <div class="buffer-kpi-strip tabular">
        <span class="buffer-kpi-pill">Total: <strong>${hits.length}</strong></span>
        <span class="buffer-kpi-pill"><span class="dot dot-sekolah"></span> Sekolah: <strong>${schoolHits}</strong></span>
        <span class="buffer-kpi-pill"><span class="dot dot-pariwisata"></span> Pariwisata: <strong>${tourismHits}</strong></span>
      </div>
    `;

    if (!hits.length) {
      listEl.innerHTML = '<div class="empty-state">Tidak ada objek lain dalam radius ini. Coba perbesar ke 3 km atau 5 km.</div>';
    } else {
      listEl.innerHTML = hits
        .map(({ feature, distanceKm }) => {
          const p = feature.properties || {};
          const kat = normalizeKategori(p.KATEGORI);
          const badgeCls = kat === 'Sekolah' ? 'cat-pill-sekolah' : 'cat-pill-pariwisata';
          return `
            <button type="button" class="buffer-hit-item" data-hit-id="${escapeHTML(p.ID || '')}">
              <div class="buffer-hit-main">
                <div class="buffer-hit-name">${escapeHTML(p.NAMA_OBJEK || '-')}</div>
                <div class="buffer-hit-sub">
                  <span class="mini-cat-pill ${badgeCls}">${escapeHTML(kat)}</span>
                  <span>${escapeHTML(p.SUB_KAT || '-')} &bull; ${escapeHTML(p.DESA_KEL || '-')}</span>
                </div>
              </div>
              <span class="distance-pill mono-text tabular">${escapeHTML(formatDistance(distanceKm))}</span>
            </button>
          `;
        })
        .join('');

      listEl.querySelectorAll('.buffer-hit-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-hit-id');
          if (id) onFocusFeature(id);
        });
      });
    }

    resultBox.classList.remove('hidden');
    if (clearBtn) clearBtn.classList.remove('hidden');
  }

  function clearBuffer() {
    setBufferPickMode(false);
    activeBufferCenter = null;
    mapCore.layers.bufferLayer.clearLayers();
    const resultBox = document.getElementById('buffer-result-box');
    const clearBtn = document.getElementById('clear-buffer-btn');
    if (resultBox) resultBox.classList.add('hidden');
    if (clearBtn) clearBtn.classList.add('hidden');
    restoreBaselineStatus();
  }

  // =========================================================================
  // 3. ANALISIS JARAK TERDEKAT (TOP 3 SEKOLAH & TOP 3 PARIWISATA + RUTE)
  // =========================================================================

  function setPickMode(active) {
    if (active && bufferPickActive) setBufferPickMode(false);

    nearestPickActive = active;
    const mapEl = document.getElementById('map');
    const bannerEl = document.getElementById('pick-mode-banner');
    const pickBtn = document.getElementById('nearest-pick-map-btn');

    if (mapEl) mapEl.classList.toggle('picking-point', active || bufferPickActive);
    if (bannerEl) bannerEl.classList.toggle('hidden', !active);
    if (pickBtn) pickBtn.classList.toggle('active', active);

    if (nearestClickHandler) {
      mapCore.map.off('click', nearestClickHandler);
      nearestClickHandler = null;
    }

    if (active) {
      onStatusChange('Mode Pilih Titik Asal: Klik lokasi di Pulau Siau, Tagulandang, Biaro, atau Makalehi', 'nearest');
      nearestClickHandler = (e) => {
        setPickMode(false);
        runNearestAnalysis(e.latlng.lat, e.latlng.lng, 'Titik Peta');
      };
      mapCore.map.once('click', nearestClickHandler);
    } else {
      restoreBaselineStatus();
    }
  }

  function runNearestAnalysis(lat, lng, sourceLabel = 'Titik Asal') {
    if (typeof window.turf === 'undefined') {
      onToast('Library Turf.js gagal dimuat.', 'error');
      return null;
    }

    if (!allFeatures.length) {
      onToast('Data objek belum dimuat.', 'warning');
      return null;
    }

    const origin = { lat, lng, label: sourceLabel };
    mapCore.setReferenceOrigin(origin);

    const refPt = window.turf.point([lng, lat]);
    const schoolDistances = [];
    const tourismDistances = [];

    allFeatures.forEach((feat) => {
      const coords = feat.geometry?.coordinates;
      if (!coords || coords.length < 2) return;
      const distKm = window.turf.distance(refPt, window.turf.point(coords), { units: 'kilometers' });
      const kat = normalizeKategori(feat.properties?.KATEGORI);

      if (kat === 'Sekolah') schoolDistances.push({ feature: feat, distanceKm: distKm });
      else if (kat === 'Pariwisata') tourismDistances.push({ feature: feat, distanceKm: distKm });
    });

    schoolDistances.sort((a, b) => a.distanceKm - b.distanceKm);
    tourismDistances.sort((a, b) => a.distanceKm - b.distanceKm);

    const topSchools = schoolDistances.slice(0, 3);
    const topTourisms = tourismDistances.slice(0, 3);

    mapCore.layers.nearestLayer.clearLayers();
    if (!mapCore.map.hasLayer(mapCore.layers.nearestLayer)) {
      mapCore.layers.nearestLayer.addTo(mapCore.map);
    }

    const refIcon = L.divIcon({
      className: 'custom-pin-wrapper',
      html: '<div class="ref-point-pin">&#9733;</div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    L.marker([lat, lng], { icon: refIcon })
      .bindPopup(
        `<div class="popup-card"><div class="popup-body"><strong>Titik Asal (${escapeHTML(sourceLabel)})</strong><br>Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}</div></div>`,
        {
          autoPan: true,
          autoPanPaddingTopLeft: L.point(24, 48),
          autoPanPaddingBottomRight: L.point(24, 36),
        }
      )
      .addTo(mapCore.layers.nearestLayer);

    const boundsPoints = [[lat, lng]];

    const drawConnector = (target, color, labelPrefix) => {
      if (!target) return;
      const [tLng, tLat] = target.feature.geometry.coordinates;
      boundsPoints.push([tLat, tLng]);

      const line = L.polyline(
        [
          [lat, lng],
          [tLat, tLng],
        ],
        { color, weight: 3.2, opacity: 0.92, dashArray: '8, 8' }
      ).addTo(mapCore.layers.nearestLayer);

      line.bindTooltip(`${labelPrefix} #1: ${formatDistance(target.distanceKm)}`, {
        permanent: true,
        direction: 'center',
        className: 'distance-label-tooltip',
      });
    };

    drawConnector(topSchools[0], CONFIG.COLORS.NEAREST_SEKOLAH, 'Sekolah');
    drawConnector(topTourisms[0], CONFIG.COLORS.NEAREST_PARIWISATA, 'Wisata');

    mapCore.bringAnalysisLayersToFront();

    if (boundsPoints.length > 1) {
      mapCore.fitBoundsAdaptive(L.latLngBounds(boundsPoints));
    }

    renderNearestCards(origin, topSchools, topTourisms);
    onStatusChange(`Jarak Terdekat aktif dari ${sourceLabel} (Top 3 Sekolah & Wisata)`, 'nearest');
    onToast('Analisis Top 3 jarak terdekat selesai.', 'success');

    return { topSchools, topTourisms };
  }

  function renderNearestCards(origin, topSchools, topTourisms) {
    const box = document.getElementById('nearest-result-box');
    const refEl = document.getElementById('nearest-ref-coords');
    const cardsEl = document.getElementById('nearest-cards');
    if (!box || !cardsEl) return;

    if (refEl) {
      refEl.textContent = `${origin.label} (${origin.lat.toFixed(4)}, ${origin.lng.toFixed(4)})`;
    }

    const renderGroup = (title, items, cssClass) => {
      if (!items.length) return '';
      const cardsHtml = items
        .map((item, idx) => {
          const rank = idx + 1;
          const p = item.feature.properties || {};
          const [tLng, tLat] = item.feature.geometry.coordinates;
          const routeMeta = estimateRouteMeta(item.distanceKm);
          const routeUrl = buildGoogleMapsRouteUrl(tLat, tLng, origin);

          const crossIslandBadge = routeMeta.isCrossIsland
            ? `<div class="cross-island-pill">${escapeHTML(routeMeta.notice)}</div>`
            : '';

          const lineTag = rank === 1
            ? `<span class="nearest-line-badge ${cssClass}">Terhubung di Peta</span>`
            : '';

          return `
            <div class="nearest-card ${cssClass}">
              <div class="nearest-card-top">
                <span class="nearest-rank-wrap">
                  <span class="nearest-rank-badge mono-text tabular">#${rank}</span>
                  ${lineTag}
                </span>
                <span class="nearest-distance mono-text tabular">${escapeHTML(routeMeta.distanceText)}</span>
              </div>
              <div class="nearest-name">${escapeHTML(p.NAMA_OBJEK || '-')}</div>
              <div class="nearest-meta">
                ${escapeHTML(p.SUB_KAT || '-')} &bull; ${escapeHTML(p.DESA_KEL || '-')}, ${escapeHTML(normalizeKecamatan(p.KECAMATAN))}
              </div>
              <div class="nearest-eta tabular">
                Estimasi darat: <strong>${escapeHTML(routeMeta.durationText)}</strong> (~${CONFIG.ROUTING.ISLAND_SPEED_KMH} km/jam)
              </div>
              ${crossIslandBadge}
              <div class="nearest-actions">
                <button type="button" data-nearest-focus="${escapeHTML(p.ID || '')}">Lihat di Peta</button>
                <a href="${routeUrl}" target="_blank" rel="noopener noreferrer">Buka Rute Google Maps &rarr;</a>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <div class="nearest-group">
          <div class="nearest-group-header ${cssClass}">${escapeHTML(title)}</div>
          ${cardsHtml}
        </div>
      `;
    };

    cardsEl.innerHTML =
      renderGroup('Top 3 Sekolah Terdekat', topSchools, 'sekolah') +
      renderGroup('Top 3 Destinasi Wisata Terdekat', topTourisms, 'pariwisata');

    cardsEl.querySelectorAll('[data-nearest-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-nearest-focus');
        if (id) onFocusFeature(id);
      });
    });

    box.classList.remove('hidden');
  }

  function clearNearest() {
    setPickMode(false);
    mapCore.setReferenceOrigin(null);
    mapCore.layers.nearestLayer.clearLayers();
    const box = document.getElementById('nearest-result-box');
    if (box) box.classList.add('hidden');
    restoreBaselineStatus();
  }

  return {
    setMode,
    getMode: () => currentMode,
    setData,
    setChoropleth,
    refreshTheme,
    isChoroplethActive: () => choroplethEnabled,
    setBufferPickMode,
    isBufferPickActive: () => bufferPickActive,
    runBuffer,
    runBufferFromCoords,
    rerunActiveBuffer,
    hasActiveBuffer: () => Boolean(activeBufferCenter),
    clearBuffer,
    setPickMode,
    isPickModeActive: () => bufferPickActive || nearestPickActive,
    isNearestPickActive: () => nearestPickActive,
    runNearestAnalysis,
    clearNearest,
  };
}
