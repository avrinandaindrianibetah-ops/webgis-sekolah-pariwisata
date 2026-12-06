/**
 * js/category-visuals.js
 * Sistem ikon pin kartografis SVG per kategori/subkategori, pratinjau citra satelit lokasi (WGS84 -> Slippy Tile),
 * serta builder Hover Pop-Up Card bergambar yang dipakai bersama oleh 2D Leaflet dan 3D MapLibre Globe.
 */

import { normalizeKategori, normalizeKecamatan } from './config.js';

function escapeText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(rawUrl) {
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

// Ikon vektor kartografis tajam (stroke 1.9, viewBox 24x24, bebas dependensi eksternal)
const ICONS = {
  gradCap:
    '<path d="M22 10L12 5 2 10l10 5 10-5Z"/><path d="M6 12.5V17c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-4.5"/>',
  bookOpen:
    '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H9a3 3 0 0 1 3 3v14a2.5 2.5 0 0 0-2.5-2.5H4.5A2.5 2.5 0 0 1 2 15V5.5Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H15a3 3 0 0 0-3 3v14a2.5 2.5 0 0 1 2.5-2.5h5a2.5 2.5 0 0 0 2.5-2.5V5.5Z"/>',
  schoolBuilding:
    '<path d="M12 4L3 9v11h18V9l-9-5Z"/><path d="M9 20v-6h6v6"/><path d="M12 4v3"/>',
  blocks:
    '<rect x="3" y="13" width="7.5" height="7.5" rx="1.2"/><rect x="13.5" y="13" width="7.5" height="7.5" rx="1.2"/><rect x="8.25" y="3.5" width="7.5" height="7.5" rx="1.2"/>',
  mountainWaves:
    '<path d="M3 16.5L9.2 7.5l4.2 6 2.6-3.4 5 6.4"/><path d="M2.5 20c2-1.3 4-1.3 6 0s4 1.3 6 0 4-1.3 6 0"/>',
  monument:
    '<path d="M3 10h18"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M2.5 19.5h19"/><path d="M12 3.5L3.5 8.5h17L12 3.5Z"/>',
  utensils:
    '<path d="M5 3v7a3 3 0 0 0 6 0V3"/><path d="M8 3v18"/><path d="M18 3v18"/><path d="M18 3c2 2.5 2 6.5 0 9"/>',
  domeReligi:
    '<path d="M12 3v3"/><path d="M6 12a6 6 0 0 1 12 0v8H6v-8Z"/><path d="M10 20v-4a2 2 0 0 1 4 0v4"/><path d="M3 20h18"/>',
  compassLandmark:
    '<circle cx="12" cy="12" r="8.5"/><polygon points="15.8 8.2 13.8 13.8 8.2 15.8 10.2 10.2 15.8 8.2" fill="currentColor" stroke="none"/>',
};

/**
 * Mengembalikan spesifikasi warna, ikon SVG, dan label ringkas berdasarkan kategori & subkategori.
 * Palet kartografis dewasa: spektrum biru maritim (Sekolah) vs spektrum amber/terakota hangat (Pariwisata).
 */
export function getCategoryVisual(rawKategori, rawSubKat = '') {
  const kategori = normalizeKategori(rawKategori);
  const sub = String(rawSubKat || '').trim().toLowerCase();

  if (kategori === 'Sekolah') {
    if (sub.includes('perguruan') || sub.includes('sma') || sub.includes('smk')) {
      return {
        group: 'Sekolah',
        key: 'sma-smk',
        label: 'SMA / SMK / PT',
        color: '#1D5BB3',
        borderColor: '#133A76',
        iconSvg: ICONS.gradCap,
      };
    }
    if (sub.includes('smp')) {
      return {
        group: 'Sekolah',
        key: 'smp',
        label: 'SMP',
        color: '#2563EB',
        borderColor: '#1D4ED8',
        iconSvg: ICONS.bookOpen,
      };
    }
    if (sub.includes('tk') || sub.includes('paud')) {
      return {
        group: 'Sekolah',
        key: 'tk',
        label: 'TK / PAUD',
        color: '#0D9488',
        borderColor: '#0F766E',
        iconSvg: ICONS.blocks,
      };
    }
    return {
      group: 'Sekolah',
      key: 'sd',
      label: 'SD / Dasar',
      color: '#0284C7',
      borderColor: '#0369A1',
      iconSvg: ICONS.schoolBuilding,
    };
  }

  // Pariwisata (Spektrum hangat kartografis)
  if (sub.includes('budaya') || sub.includes('sejarah')) {
    return {
      group: 'Pariwisata',
      key: 'wisata-budaya',
      label: 'Budaya & Sejarah',
      color: '#C2410C',
      borderColor: '#9A3412',
      iconSvg: ICONS.monument,
    };
  }
  if (sub.includes('kuliner')) {
    return {
      group: 'Pariwisata',
      key: 'wisata-kuliner',
      label: 'Wisata Kuliner',
      color: '#B45309',
      borderColor: '#92400E',
      iconSvg: ICONS.utensils,
    };
  }
  if (sub.includes('religi')) {
    return {
      group: 'Pariwisata',
      key: 'wisata-religi',
      label: 'Wisata Religi',
      color: '#A16207',
      borderColor: '#854D0E',
      iconSvg: ICONS.domeReligi,
    };
  }
  if (sub.includes('buatan')) {
    return {
      group: 'Pariwisata',
      key: 'wisata-buatan',
      label: 'Wisata Buatan',
      color: '#EA580C',
      borderColor: '#C2410C',
      iconSvg: ICONS.compassLandmark,
    };
  }
  return {
    group: 'Pariwisata',
    key: 'wisata-alam',
    label: 'Wisata Alam',
    color: '#D97706',
    borderColor: '#B45309',
    iconSvg: ICONS.mountainWaves,
  };
}

/**
 * Membangun markup HTML pin kartografis berbentuk teardrop dengan ikon SVG kategori di dalamnya.
 */
export function buildCategoryPinHTML(rawKategori, rawSubKat = '') {
  const vis = getCategoryVisual(rawKategori, rawSubKat);
  return `
    <div class="cat-pin cat-pin-${escapeText(vis.key)}" style="--pin-bg:${vis.color};--pin-ring:${vis.borderColor};">
      <div class="cat-pin-head">
        <svg class="cat-pin-svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          ${vis.iconSvg}
        </svg>
      </div>
      <span class="cat-pin-tip" aria-hidden="true"></span>
    </div>
  `;
}

/**
 * Mengonversi koordinat geografis WGS84 (lat, lng) menjadi URL tile satelit Google aktual
 * untuk pratinjau foto udara lokasi saat FOTO_URL belum tersedia.
 */
export function latLngToSatelliteTileUrl(lat, lng, zoom = 16) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (clampedLat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  const sub = Math.abs(x + y) % 4;
  return `https://mt${sub}.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${zoom}`;
}

export function getLocationImageInfo(feature) {
  const p = feature?.properties || {};
  const coords = feature?.geometry?.coordinates || [NaN, NaN];
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  const fotoUrl = sanitizeUrl(p.FOTO_URL);

  if (fotoUrl) {
    return {
      url: fotoUrl,
      fallbackUrl: latLngToSatelliteTileUrl(lat, lng, 16),
      caption: 'Dokumentasi Lokasi',
      isSatellite: false,
    };
  }

  return {
    url: latLngToSatelliteTileUrl(lat, lng, 16),
    fallbackUrl: latLngToSatelliteTileUrl(lat, lng, 15),
    caption: 'Citra Satelit Lokasi • Z16',
    isSatellite: true,
  };
}

/**
 * Membangun HTML kartu pratinjau Hover Pop-Up Card (dipakai saat kursor diarahkan ke marker 2D & 3D).
 */
export function buildHoverCardHTML(feature, routeMeta = null) {
  const p = feature?.properties || {};
  const coords = feature?.geometry?.coordinates || [NaN, NaN];
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);

  const kategori = normalizeKategori(p.KATEGORI);
  const subKat = String(p.SUB_KAT || 'Lainnya').trim() || 'Lainnya';
  const vis = getCategoryVisual(kategori, subKat);
  const imgInfo = getLocationImageInfo(feature);

  const id = escapeText(p.ID || '-');
  const nama = escapeText(p.NAMA_OBJEK || 'Lokasi Tanpa Nama');
  const alamat = escapeText(p.ALAMAT || 'Alamat belum tercatat');
  const desa = escapeText(p.DESA_KEL || '-');
  const kecamatan = escapeText(normalizeKecamatan(p.KECAMATAN));
  const sumber = escapeText(p.Sumber || 'Google Maps');
  const tahun = escapeText(p.TAHUN || '2026');
  const coordText =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? 'LU' : 'LS'}, ${Math.abs(lng).toFixed(5)}° ${lng >= 0 ? 'BT' : 'BB'}`
      : '-';

  const routeLine = routeMeta
    ? `<div class="hover-card-route tabular">
         <span>Jarak: <strong>${escapeText(routeMeta.distanceText)}</strong></span>
         <span>&bull;</span>
         <span>Estimasi: <strong>${escapeText(routeMeta.durationText)}</strong></span>
       </div>`
    : '';

  return `
    <div class="hover-card-media" style="--pin-bg:${vis.color};">
      ${
        imgInfo.url
          ? `<img class="hover-card-img" src="${escapeText(imgInfo.url)}" alt="${nama}" loading="eager" referrerpolicy="no-referrer" data-fallback-src="${escapeText(imgInfo.fallbackUrl || '')}">`
          : ''
      }
      <div class="hover-card-media-scrim" aria-hidden="true"></div>
      ${imgInfo.isSatellite ? '<div class="hover-card-reticle" aria-hidden="true"><span></span></div>' : ''}
      <div class="hover-card-top-badges">
        <span class="hover-cat-pill" style="background-color:${vis.color};">
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${vis.iconSvg}</svg>
          <span>${escapeText(subKat)}</span>
        </span>
        <span class="hover-id-pill mono-text">${id}</span>
      </div>
      <div class="hover-card-caption mono-text">${escapeText(imgInfo.caption)}</div>
    </div>
    <div class="hover-card-body">
      <div class="hover-card-kicker">${escapeText(kategori)} &bull; Kec. ${kecamatan}</div>
      <div class="hover-card-title">${nama}</div>
      <div class="hover-card-addr">${alamat} &mdash; Desa/Kel. ${desa}</div>
      ${routeLine}
      <div class="hover-card-meta-grid">
        <div class="hover-meta-item">
          <span class="hover-meta-lbl">Koordinat</span>
          <span class="hover-meta-val mono-text tabular">${coordText}</span>
        </div>
        <div class="hover-meta-item">
          <span class="hover-meta-lbl">Referensi</span>
          <span class="hover-meta-val">${sumber} (${tahun})</span>
        </div>
      </div>
      <div class="hover-card-foot">Klik titik untuk detail lengkap, analisis buffer &amp; rute &rarr;</div>
    </div>
  `;
}

/**
 * Daftar item ikon legenda kartografis (Sekolah & Pariwisata) untuk Legenda Peta.
 */
export function getLegendIconItems() {
  return [
    { ...getCategoryVisual('Sekolah', 'SMA'), title: 'SMA / SMK / PT' },
    { ...getCategoryVisual('Sekolah', 'SMP'), title: 'SMP' },
    { ...getCategoryVisual('Sekolah', 'SD'), title: 'SD / Dasar' },
    { ...getCategoryVisual('Sekolah', 'TK'), title: 'TK / PAUD' },
    { ...getCategoryVisual('Pariwisata', 'Wisata Alam'), title: 'Wisata Alam' },
    { ...getCategoryVisual('Pariwisata', 'Wisata Budaya'), title: 'Budaya & Sejarah' },
    { ...getCategoryVisual('Pariwisata', 'Wisata Buatan'), title: 'Wisata Buatan' },
    { ...getCategoryVisual('Pariwisata', 'Wisata Kuliner'), title: 'Kuliner & Religi' },
  ];
}
