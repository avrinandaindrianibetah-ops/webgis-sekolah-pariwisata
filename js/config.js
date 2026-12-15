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
    NAVY: '#0A2558',
    BLUE: '#0D6EFD',
    TEAL: '#0D6EFD',
    SEKOLAH: '#0D6EFD',
    PARIWISATA: '#FF6B00',
    KABUPATEN_STROKE: '#071326',
    KABUPATEN_STROKE_DARK: '#94B4DA',
    KECAMATAN_STROKE: '#5F7896',
    KECAMATAN_STROKE_DARK: '#6B86A6',
    BUFFER_FILL: '#0D6EFD',
    BUFFER_STROKE: '#0A2558',
    NEAREST_SEKOLAH: '#0D6EFD',
    NEAREST_PARIWISATA: '#FF6B00',
  },

  // Skala gradasi choropleth editorial Biru Terang, Oranye Terang & Kuning
  CHOROPLETH_SCALES: {
    Semua: ['#EEF5FF', '#BCD8FF', '#6EA8FE', '#0D6EFD', '#0A2558'],
    Sekolah: ['#EEF5FF', '#BCD8FF', '#6EA8FE', '#0D6EFD', '#0047B3'],
    Pariwisata: ['#FFF9DB', '#FFE066', '#FFA94D', '#FF6B00', '#B84700'],
    Kepadatan: ['#EFF6FF', '#93C5FD', '#3B96FF', '#0D6EFD', '#0A2558'],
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
