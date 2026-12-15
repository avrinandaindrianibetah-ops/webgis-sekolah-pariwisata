/**
 * js/export.js
 * Studio Export & Cetak Laporan:
 * 1. Export Excel (.xlsx) 2 Sheet (Data_Objek & Ringkasan_Kecamatan) menggunakan SheetJS 0.20.3
 * 2. Export CSV (.csv) UTF-8 BOM
 * 3. Download Peta PDF (html2canvas + jsPDF Landscape A4) dengan fallback otomatis ke window.print() bila CORS memblokir kanvas
 * 4. Print Peta dengan @media print bersih (otomatis mengaktifkan view peta bila dipanggil dari Halaman Data & Laporan)
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';

function getIsoDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildExportRows(features) {
  const sorted = [...(features || [])].sort((a, b) =>
    String(a.properties?.ID || '').localeCompare(String(b.properties?.ID || ''), 'id', { numeric: true })
  );
  return sorted.map((feat, idx) => {
    const p = feat.properties || {};
    const coords = feat.geometry?.coordinates || [null, null];
    const lat = p.Latitude ?? coords[1] ?? '';
    const lng = p.Longitude ?? coords[0] ?? '';

    return {
      No: idx + 1,
      ID: p.ID || '',
      'Nama Objek': p.NAMA_OBJEK || '',
      Kategori: normalizeKategori(p.KATEGORI),
      Subkategori: p.SUB_KAT || '',
      Alamat: p.ALAMAT || '',
      'Desa/Kelurahan': p.DESA_KEL || '',
      Kecamatan: normalizeKecamatan(p.KECAMATAN),
      Kabupaten: p.KABUPATEN || 'Siau Tagulandang Biaro',
      Latitude: lat,
      Longitude: lng,
      Sumber: p.Sumber || '',
      Tahun: p.TAHUN || '',
    };
  });
}

function buildKecamatanSummaryRows(features) {
  const list = features || [];
  const totalAll = list.length || 1;
  const map = new Map();

  list.forEach((feat) => {
    const p = feat.properties || {};
    const kec = normalizeKecamatan(p.KECAMATAN);
    const kat = normalizeKategori(p.KATEGORI);
    if (!map.has(kec)) {
      map.set(kec, { name: kec, sekolah: 0, pariwisata: 0, total: 0 });
    }
    const entry = map.get(kec);
    if (kat === 'Sekolah') entry.sekolah += 1;
    else entry.pariwisata += 1;
    entry.total += 1;
  });

  const sorted = Array.from(map.values()).sort(
    (a, b) => b.total - a.total || a.name.localeCompare(b.name)
  );

  let totalSekolah = 0;
  let totalPariwisata = 0;

  const rows = sorted.map((item, idx) => {
    totalSekolah += item.sekolah;
    totalPariwisata += item.pariwisata;
    return {
      No: idx + 1,
      'Nama Kecamatan': item.name,
      'Jumlah Sekolah': item.sekolah,
      'Jumlah Pariwisata': item.pariwisata,
      'Total Objek': item.total,
      'Persentase (%)': Number(((item.total / totalAll) * 100).toFixed(1)),
    };
  });

  rows.push({
    No: '',
    'Nama Kecamatan': 'TOTAL KESELURUHAN',
    'Jumlah Sekolah': totalSekolah,
    'Jumlah Pariwisata': totalPariwisata,
    'Total Objek': list.length,
    'Persentase (%)': list.length ? 100.0 : 0.0,
  });

  rows.push({
    No: '',
    'Nama Kecamatan': '',
    'Jumlah Sekolah': '',
    'Jumlah Pariwisata': '',
    'Total Objek': '',
    'Persentase (%)': '',
  });

  rows.push({
    No: 'Kontributor',
    'Nama Kecamatan': 'Avrinanda Indriani Betah',
    'Jumlah Sekolah': '',
    'Jumlah Pariwisata': '',
    'Total Objek': '',
    'Persentase (%)': '',
  });

  return rows;
}

function buildFilename(ext, filterContext = {}) {
  const dateStr = getIsoDateString();
  const isFilteredScope = filterContext.scope === 'filtered' && filterContext.isActivelyFiltered;
  const suffix = isFilteredScope ? '_Terfilter' : '';
  return `WebGIS_Sitaro${suffix}_${dateStr}.${ext}`;
}

export function exportToExcel(features, filterContext = {}, onToast = () => {}) {
  if (!features || !features.length) {
    onToast('Tidak ada data untuk diekspor. Ubah filter terlebih dahulu.', 'warning');
    return;
  }

  if (typeof window.XLSX === 'undefined') {
    onToast('Library SheetJS (XLSX) gagal dimuat. Periksa koneksi internet.', 'error');
    return;
  }

  const dataRows = buildExportRows(features);
  const summaryRows = buildKecamatanSummaryRows(features);

  const wsData = window.XLSX.utils.json_to_sheet(dataRows);
  wsData['!cols'] = [
    { wch: 5 }, { wch: 8 }, { wch: 36 }, { wch: 13 }, { wch: 18 },
    { wch: 44 }, { wch: 18 }, { wch: 22 }, { wch: 24 },
    { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 8 },
  ];

  const wsSummary = window.XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 14 }, { wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 14 }, { wch: 16 },
  ];

  const workbook = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(workbook, wsData, 'Data_Objek');
  window.XLSX.utils.book_append_sheet(workbook, wsSummary, 'Ringkasan_Kecamatan');

  const filename = buildFilename('xlsx', filterContext);
  window.XLSX.writeFile(workbook, filename);
  onToast(`Berhasil mengunduh ${dataRows.length} objek (2 sheet) ke ${filename}`, 'success');
}

export function exportToCSV(features, filterContext = {}, onToast = () => {}) {
  if (!features || !features.length) {
    onToast('Tidak ada data untuk diekspor. Ubah filter terlebih dahulu.', 'warning');
    return;
  }

  const rows = buildExportRows(features);
  const headers = Object.keys(rows[0]);

  const escapeCSV = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };

  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escapeCSV(row[h])).join(',')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const filename = buildFilename('csv', filterContext);
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  onToast(`Berhasil mengunduh ${rows.length} data ke ${filename}`, 'success');
}

export function exportToGeoJSON(features, filterContext = {}, onToast = () => {}) {
  if (!features || !features.length) {
    onToast('Tidak ada data untuk diekspor ke GeoJSON. Ubah filter terlebih dahulu.', 'warning');
    return;
  }

  const cleanFeatures = features.map((feat) => {
    const props = { ...(feat.properties || {}) };
    delete props._RAW_KECAMATAN;
    return {
      type: 'Feature',
      geometry: feat.geometry,
      properties: props,
    };
  });

  const fc = {
    type: 'FeatureCollection',
    name: 'WebGIS_Sitaro_Sekolah_Pariwisata',
    metadata: {
      title: 'Dataset Spasial Sekolah & Pariwisata Kabupaten Kepulauan Sitaro',
      crs: 'urn:ogc:def:crs:OGC:1.3:CRS84',
      epsg: 'EPSG:4326',
      contributor: 'Avrinanda Indriani Betah',
      exportedAt: new Date().toISOString(),
      count: cleanFeatures.length,
      scope: filterContext.scope || 'filtered',
      category: filterContext.category || 'Semua',
      subkategori: filterContext.subkategori || 'Semua',
      kecamatan: filterContext.kecamatan || 'Semua',
    },
    features: cleanFeatures,
  };

  const blob = new Blob([JSON.stringify(fc, null, 2)], {
    type: 'application/geo+json;charset=utf-8;',
  });
  const filename = buildFilename('geojson', filterContext);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  onToast(`Berhasil mengunduh ${cleanFeatures.length} fitur GeoJSON ke ${filename}`, 'success');
}

export async function downloadMapPDF(mapCore, features = [], filterContext = {}, onToast = () => {}, ensureMapVisible = null) {
  if (typeof ensureMapVisible === 'function') {
    await ensureMapVisible();
  }

  const mapEl = document.getElementById('map');
  const jsPDFCtor = window.jspdf?.jsPDF;

  if (!mapEl || typeof window.html2canvas === 'undefined' || !jsPDFCtor) {
    onToast('Pustaka PDF belum siap — mengalihkan ke dialog Cetak / Simpan PDF browser.', 'warning');
    printMapPDF(mapCore, filterContext, onToast);
    return;
  }

  // Deteksi basemap Google yang tidak mengizinkan CORS kanvas — fallback mulus ke dialog Simpan PDF browser
  const activeBasemapKey = mapCore?.getCurrentBasemap?.() || 'osm';
  const basemapCfg = CONFIG.BASEMAPS[activeBasemapKey];
  if (basemapCfg && basemapCfg.supportsCanvasExport === false) {
    onToast(
      `Basemap ${basemapCfg.shortLabel} dibatasi CORS pada kanvas — mengalihkan otomatis ke dialog Simpan PDF browser agar peta tercetak tajam.`,
      'info'
    );
    printMapPDF(mapCore, filterContext, () => {});
    return;
  }

  onToast('Merender tangkapan peta ke dokumen PDF (A4 Landscape)...', 'info');

  try {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    const canvas = await window.html2canvas(mapEl, {
      useCORS: true,
      allowTaint: false,
      scale: 1.5,
      logging: false,
      backgroundColor: isDark ? '#0B1120' : '#E2E8F0',
      ignoreElements: (el) =>
        el.classList?.contains('leaflet-control-zoom') ||
        el.classList?.contains('leaflet-control-layers') ||
        el.classList?.contains('leaflet-custom-toolbar'),
    });

    const imgData = canvas.toDataURL('image/png');

    const pdf = new jsPDFCtor({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageW = pdf.internal.pageSize.getWidth();
    const margin = 12;

    pdf.setTextColor(11, 31, 75);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text('Peta Persebaran Fasilitas Pendidikan & Destinasi Pariwisata', margin, 14);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text('Kabupaten Kepulauan Siau Tagulandang Biaro (Sitaro), Provinsi Sulawesi Utara', margin, 19.5);

    const dateLabel = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(new Date());
    const cat = filterContext.category || 'Semua';
    const subkat = filterContext.subkategori && filterContext.subkategori !== 'Semua' ? ` (${filterContext.subkategori})` : '';
    const kec = filterContext.kecamatan || 'Semua';

    pdf.setFontSize(8.5);
    pdf.text(`Filter: ${cat}${subkat} | Kec: ${kec}`, pageW - margin, 14, { align: 'right' });
    pdf.text(`Tanggal: ${dateLabel}`, pageW - margin, 19, { align: 'right' });

    pdf.setDrawColor(11, 31, 75);
    pdf.setLineWidth(0.6);
    pdf.line(margin, 22.5, pageW - margin, 22.5);

    const mapTop = 25.5;
    const mapMaxW = pageW - margin * 2;
    const mapMaxH = 148;
    const imgRatio = canvas.width / canvas.height;
    let drawW = mapMaxW;
    let drawH = drawW / imgRatio;
    if (drawH > mapMaxH) {
      drawH = mapMaxH;
      drawW = drawH * imgRatio;
    }
    const drawX = margin + (mapMaxW - drawW) / 2;

    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.3);
    pdf.rect(drawX, mapTop, drawW, drawH);
    pdf.addImage(imgData, 'PNG', drawX, mapTop, drawW, drawH, undefined, 'FAST');

    const footerBoxY = mapTop + drawH + 4;
    const schoolCount = features.filter((f) => normalizeKategori(f.properties?.KATEGORI) === 'Sekolah').length;
    const tourismCount = features.length - schoolCount;

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(margin, footerBoxY, pageW - margin * 2, 16, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Legenda & Ringkasan:', margin + 4, footerBoxY + 6);

    pdf.setFillColor(37, 99, 235);
    pdf.circle(margin + 46, footerBoxY + 5, 1.8, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Sekolah (${schoolCount})`, margin + 50, footerBoxY + 6);

    pdf.setFillColor(249, 115, 22);
    pdf.circle(margin + 80, footerBoxY + 5, 1.8, 'F');
    pdf.text(`Pariwisata (${tourismCount})`, margin + 84, footerBoxY + 6);

    pdf.setFont('helvetica', 'bold');
    pdf.text(`Total Ditampilkan: ${features.length} Objek`, margin + 122, footerBoxY + 6);

    const choroLegend = mapCore?.getChoroplethLegend?.();
    if (choroLegend?.title) {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(30, 90, 168);
      pdf.text(`Peta Tematik: ${choroLegend.title}`, pageW - margin - 4, footerBoxY + 6, { align: 'right' });
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.6);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
      'Disusun oleh: Avrinanda Indriani Betah • WebGIS Kepulauan Sitaro | Sumber: Google Maps (2026) & RBI BIG',
      margin + 4,
      footerBoxY + 12.5
    );
    pdf.text(
      `WGS 1984 (EPSG:4326) | Pusat: ${CONFIG.MAP.CENTER.join(', ')}`,
      pageW - margin - 4,
      footerBoxY + 12.5,
      { align: 'right' }
    );

    const filename = buildFilename('pdf', filterContext);
    pdf.save(filename);
    onToast(`Peta PDF berhasil diunduh: ${filename}`, 'success');
  } catch (err) {
    console.warn('Export PDF kanvas gagal (kemungkinan pembatasan CORS tile peta):', err);
    onToast(
      'Tile basemap dibatasi CORS pada kanvas — mengalihkan otomatis ke dialog Simpan PDF browser.',
      'warning'
    );
    printMapPDF(mapCore, filterContext, () => {});
  }
}

export async function printMapPDF(mapCore, filterContext = {}, onToast = () => {}, ensureMapVisible = null) {
  if (typeof ensureMapVisible === 'function') {
    await ensureMapVisible();
  }

  const summaryEl = document.getElementById('print-filter-summary');
  const timeEl = document.getElementById('print-timestamp');

  const cat = filterContext.category || 'Semua';
  const subkat = filterContext.subkategori || 'Semua';
  const kec = filterContext.kecamatan || 'Semua';
  const count = filterContext.count ?? 0;

  if (summaryEl) {
    const subPart = subkat !== 'Semua' ? ` (${subkat})` : '';
    summaryEl.textContent = `Filter: ${cat}${subPart} • Kecamatan: ${kec} • Ditampilkan: ${count} Objek`;
  }
  if (timeEl) {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(new Date());
    timeEl.textContent = `Dicetak: ${formatted}`;
  }

  onToast('Membuka dialog Cetak / Simpan PDF browser...', 'info');
  if (mapCore && typeof mapCore.invalidateSize === 'function') {
    mapCore.invalidateSize();
  }

  setTimeout(() => {
    window.print();
  }, 240);
}
