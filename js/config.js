/**
 * js/config.js
 * Konfigurasi utama WebGIS Sekolah & Pariwisata Kabupaten Kepulauan Sitaro
 * 5 Basemap 100% gratis, bebas API key, & bebas watermark: OSM, Google Streets, Satellite Hybrid, Terrain, & Dark Kartografis.
 */

export const CONFIG = {
  MAP: {
    CENTER: [2.65, 125.38],
    ZOOM: 10,
    MIN_ZOOM: 8,
    MAX_ZOOM: 20,
  },

  // Rentang koordinat geografis valid Kepulauan Siau Tagulandang Biaro
  VALID_BOUNDS: {
    LAT_MIN: 1.8,
    LAT_MAX: 3.2,
    LNG_MIN: 124.8,
    LNG_MAX: 126.0,
  },

  COLORS: {
    NAVY: '#0B1F4B',
    BLUE: '#1D5BB3',
    TEAL: '#1D5BB3',
    SEKOLAH: '#1D5BB3',
    PARIWISATA: '#D97706',
    KABUPATEN_STROKE: '#0F172A',
    KABUPATEN_STROKE_DARK: '#94A3B8',
    KECAMATAN_STROKE: '#64748B',
    KECAMATAN_STROKE_DARK: '#64748B',
    BUFFER_FILL: '#1D5BB3',
    BUFFER_STROKE: '#0B1F4B',
    NEAREST_SEKOLAH: '#1D5BB3',
    NEAREST_PARIWISATA: '#D97706',
  },

  // Skala gradasi choropleth editorial institusional
  CHOROPLETH_SCALES: {
    Semua: ['#F1F5F9', '#CBD5E1', '#6489BF', '#1D5BB3', '#0B1F4B'],
    Sekolah: ['#EFF6FF', '#BFDBFE', '#60A5FA', '#1D5BB3', '#133A76'],
    Pariwisata: ['#FFFBEB', '#FDE68A', '#FBBF24', '#D97706', '#92400E'],
    Kepadatan: ['#F0FDFA', '#99F6E4', '#2DD4BF', '#0F766E', '#115E59'],
  },

  // Palet harmonis editorial untuk Jenjang Sekolah (Muted Maritime Blue / Slate)
  SCHOOL_SUBKAT_COLORS: [
    '#1D4ED8',
    '#163A5F',
    '#33658A',
    '#567D9A',
    '#64748B',
    '#334155',
  ],

  // Palet harmonis editorial untuk Kategori Pariwisata (Terracotta / Ochre / Sage / Stone)
  TOURISM_SUBKAT_COLORS: [
    '#C2410C',
    '#B45309',
    '#9A6343',
    '#4D7C6F',
    '#78716C',
    '#64748B',
  ],

  // Lokasi file GeoJSON (Path relatif penuh — siap GitHub Pages)
  DATA_PATHS: {
    OBJEK: ['data/Sekolah_Pariwisata.geojson', 'data/sekolah_pariwisata.geojson'],
    KECAMATAN: ['data/Batas_Kecamatan.geojson', 'data/batas_kecamatan.geojson'],
    KABUPATEN: ['data/Batas_Kabupaten.geojson', 'data/batas_kabupaten.geojson'],
  },

  // Daftar 5 Basemap Tajam (100% bebas API key, zoom hingga level 20, & tanpa CSS invert filter)
  BASEMAPS: {
    osm: {
      id: 'osm',
      shortLabel: 'OSM',
      label: 'OpenStreetMap (Default)',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      supportsCanvasExport: true,
      options: {
        maxZoom: 20,
        maxNativeZoom: 18,
        crossOrigin: true,
        keepBuffer: 4,
        updateWhenIdle: false,
        attribution: '&copy; OpenStreetMap contributors',
      },
    },
    googleStreets: {
      id: 'googleStreets',
      shortLabel: 'Google',
      label: 'Google Streets',
      url: 'https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
      supportsCanvasExport: false,
      options: {
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        maxZoom: 20,
        maxNativeZoom: 20,
        keepBuffer: 4,
        updateWhenIdle: false,
        attribution: '&copy; Google Maps',
      },
    },
    satellite: {
      id: 'satellite',
      shortLabel: 'Satellite',
      label: 'Satellite (Google Hybrid)',
      url: 'https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      supportsCanvasExport: false,
      options: {
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        maxZoom: 20,
        maxNativeZoom: 20,
        keepBuffer: 4,
        updateWhenIdle: false,
        attribution: '&copy; Google Maps',
      },
    },
    terrain: {
      id: 'terrain',
      shortLabel: 'Terrain',
      label: 'Terrain (Google Terrain)',
      url: 'https://{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
      supportsCanvasExport: false,
      options: {
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        maxZoom: 20,
        maxNativeZoom: 16,
        keepBuffer: 4,
        updateWhenIdle: false,
        attribution: '&copy; Google Maps',
      },
    },
    dark: {
      id: 'dark',
      shortLabel: 'Dark',
      label: 'Dark (Peta Gelap Kartografis)',
      url: 'https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
      supportsCanvasExport: false,
      options: {
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        maxZoom: 20,
        maxNativeZoom: 20,
        keepBuffer: 4,
        updateWhenIdle: false,
        className: 'basemap-dark-layer',
        attribution: '&copy; Google Maps',
      },
    },
  },

  // Estimasi rute darat pulau & deteksi penyeberangan lintas pulau
  ROUTING: {
    ISLAND_SPEED_KMH: 30,
    CROSS_ISLAND_THRESHOLD_KM: 15,
  },

  // Normalisasi singkatan nama kecamatan agar selaras dengan poligon Batas_Kecamatan
  KECAMATAN_ALIASES: {
    sitimsel: 'Siau Timur Selatan',
    'siau tim. sel.': 'Siau Timur Selatan',
    'siau bar.': 'Siau Barat',
    'siau tim.': 'Siau Timur',
  },
};

export function normalizeKecamatan(rawName) {
  const cleaned = String(rawName || '').trim();
  if (!cleaned) return 'Tidak Diketahui';
  const alias = CONFIG.KECAMATAN_ALIASES[cleaned.toLowerCase()];
  return alias || cleaned;
}

export function normalizeKategori(rawCategory) {
  const val = String(rawCategory || '').trim().toLowerCase();
  if (val === 'sekolah') return 'Sekolah';
  if (val === 'pariwisata') return 'Pariwisata';
  return String(rawCategory || 'Lainnya').trim();
}
