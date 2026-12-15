/**
 * js/dashboard.js
 * Halaman 2 — Dashboard Statistik Eksekutif (100% Lebar Layar):
 * - 4 Kartu KPI Eksekutif
 * - Grafik Batang Utama Sekolah vs Pariwisata per Kecamatan (toggle Perbandingan | Sekolah | Pariwisata)
 * - Panel Spatial Insights otomatis (konsentrasi, pemerataan SMA/SMK, dominasi wilayah)
 * - 2 Grafik Distribusi Terpisah: Jenjang Sekolah & Kategori Pariwisata
 * - Tabel Ranking 10 Kecamatan penuh dengan sort pills, dual-color ratio bar, & tombol "Lihat di Peta"
 */

import { CONFIG, normalizeKategori, normalizeKecamatan } from './config.js';
import { escapeHTML } from './map-core.js';

const SCHOOL_ORDER = ['SD', 'SMP', 'SMK', 'SMA', 'TK', 'Perguruan Tinggi'];

export function createDashboard(options = {}) {
  const {
    onCategoryNavigate = () => {},
    onKecamatanNavigate = () => {},
  } = options;

  let barChart = null;
  let schoolChart = null;
  let tourismChart = null;
  let chartScrollObserver = null;
  let chartRenderedOnView = { main: false, school: false, tourism: false };

  let kecamatanRows = [];
  let schoolSubkats = [];
  let tourismSubkats = [];
  let totalCount = 0;
  let schoolTotal = 0;
  let tourismTotal = 0;
  let currentChartMode = 'Perbandingan';
  let currentRankSort = 'total';
  let currentIsDark = false;
  let compareKecA = '';
  let compareKecB = '';

  function getThemeColors(isDark) {
    return {
      text: isDark ? '#E2E8F0' : '#1E293B',
      title: isDark ? '#FFFFFF' : '#091326',
      muted: isDark ? '#E2E8F0' : '#1E293B',
      grid: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.10)',
      surface: isDark ? '#101B30' : '#FFFFFF',
      tooltipBg: isDark ? '#0A111F' : '#071326',
      tooltipBorder: isDark ? 'rgba(148, 178, 218, 0.28)' : 'rgba(255, 255, 255, 0.18)',
      sekolah: isDark ? '#3B96FF' : '#0D6EFD',
      pariwisata: isDark ? '#FF8524' : '#FF6B00',
    };
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  function init(allFeatures, isDark = false, kecamatanGeoJSON = null) {
    currentIsDark = isDark;
    if (typeof window.Chart !== 'undefined') {
      const tc = getThemeColors(currentIsDark);
      window.Chart.defaults.font.family = "'IBM Plex Sans', system-ui, sans-serif";
      window.Chart.defaults.font.weight = '700';
      window.Chart.defaults.font.size = 13;
      window.Chart.defaults.color = tc.text;
    }
    const features = allFeatures || [];
    totalCount = features.length;
    schoolTotal = 0;
    tourismTotal = 0;

    // Hitung luas wilayah (km²) tiap kecamatan dari Batas_Kecamatan.geojson
    const areaMap = new Map();
    if (kecamatanGeoJSON && Array.isArray(kecamatanGeoJSON.features)) {
      const hasTurf = typeof window.turf !== 'undefined';
      kecamatanGeoJSON.features.forEach((poly) => {
        const kecName = normalizeKecamatan(poly.properties?.NAMOBJ || poly.properties?.KECAMATAN);
        let km2 = 0;
        if (hasTurf) {
          try {
            km2 = window.turf.area(poly) / 1_000_000;
          } catch (_err) {
            km2 = 0;
          }
        }
        if (!Number.isFinite(km2) || km2 <= 0) {
          km2 = Number(poly.properties?.LUASWH) || 0;
        }
        areaMap.set(kecName, (areaMap.get(kecName) || 0) + km2);
      });
    }

    const kecMap = new Map();
    const schoolSubMap = new Map();
    const tourismSubMap = new Map();

    features.forEach((f) => {
      const p = f.properties || {};
      const kat = normalizeKategori(p.KATEGORI);
      const kec = normalizeKecamatan(p.KECAMATAN);
      const subkat = String(p.SUB_KAT || 'Lainnya').trim() || 'Lainnya';

      if (!kecMap.has(kec)) {
        kecMap.set(kec, {
          name: kec,
          sekolah: 0,
          pariwisata: 0,
          total: 0,
          hasSmaSmk: false,
          subkats: new Set(),
          subkatCounts: new Map(),
        });
      }

      const entry = kecMap.get(kec);
      entry.total += 1;
      entry.subkats.add(subkat);
      entry.subkatCounts.set(subkat, (entry.subkatCounts.get(subkat) || 0) + 1);

      if (kat === 'Sekolah') {
        schoolTotal += 1;
        entry.sekolah += 1;
        if (subkat.toUpperCase() === 'SMA' || subkat.toUpperCase() === 'SMK') {
          entry.hasSmaSmk = true;
        }
        schoolSubMap.set(subkat, (schoolSubMap.get(subkat) || 0) + 1);
      } else {
        tourismTotal += 1;
        entry.pariwisata += 1;
        tourismSubMap.set(subkat, (tourismSubMap.get(subkat) || 0) + 1);
      }
    });

    kecamatanRows = Array.from(kecMap.values())
      .map((row) => {
        const areaKm2 = areaMap.get(row.name) || 0;
        const density = areaKm2 > 0 ? row.total / areaKm2 : 0;
        const topEntry = Array.from(row.subkatCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
        return {
          ...row,
          areaKm2,
          density,
          topSubkat: topEntry ? `${topEntry[0]} (${topEntry[1]})` : '-',
          pct: totalCount ? (row.total / totalCount) * 100 : 0,
          schoolRatio: row.total ? (row.sekolah / row.total) * 100 : 0,
          tourismRatio: row.total ? (row.pariwisata / row.total) * 100 : 0,
        };
      })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

    schoolSubkats = Array.from(schoolSubMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => {
        const diff = b.count - a.count;
        if (diff !== 0) return diff;
        return SCHOOL_ORDER.indexOf(a.label) - SCHOOL_ORDER.indexOf(b.label);
      });

    tourismSubkats = Array.from(tourismSubMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    renderExecutiveKPIs(false);
    renderSpatialInsights();
    populateCompareDropdowns();
    renderKecamatanComparison();
    renderRankingTable();
    bindDashboardControls();

    const pageDash = document.getElementById('page-dashboard');
    if (pageDash && !pageDash.classList.contains('hidden')) {
      onPageShow();
    }
  }

  function animateStatCounter(id, targetValue, duration = 820) {
    const el = document.getElementById(id);
    if (!el) return;
    const target = Number(targetValue) || 0;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof requestAnimationFrame !== 'function' || target <= 0) {
      el.textContent = String(target);
      return;
    }
    const startTime = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      el.textContent = String(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(tick);
      else el.textContent = String(target);
    };
    el.textContent = '0';
    requestAnimationFrame(tick);
  }

  function renderExecutiveKPIs(animate = false) {
    const schoolPct = totalCount ? (schoolTotal / totalCount) * 100 : 0;
    const tourismPct = totalCount ? (tourismTotal / totalCount) * 100 : 0;
    const densest = kecamatanRows[0];

    if (animate) {
      animateStatCounter('stat-total', totalCount, 860);
      animateStatCounter('stat-school', schoolTotal, 880);
      animateStatCounter('stat-tourism', tourismTotal, 880);
      animateStatCounter('stat-kec-count', kecamatanRows.length, 760);
    } else {
      setText('stat-total', totalCount);
      setText('stat-school', schoolTotal);
      setText('stat-tourism', tourismTotal);
      setText('stat-kec-count', kecamatanRows.length);
    }

    setText('stat-school-pct', `${schoolPct.toFixed(1)}%`);
    setText('stat-tourism-pct', `${tourismPct.toFixed(1)}%`);
    setText(
      'stat-densest-kec',
      densest ? `Terpadat: ${densest.name} (${densest.total} objek)` : 'Terpadat: -'
    );
    setText('school-subkat-total', `${schoolTotal} Sekolah`);
    setText('tourism-subkat-total', `${tourismTotal} Wisata`);

    const schoolBar = document.getElementById('stat-school-bar');
    const tourismBar = document.getElementById('stat-tourism-bar');
    if (animate) {
      if (schoolBar) schoolBar.style.width = '0%';
      if (tourismBar) tourismBar.style.width = '0%';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (schoolBar) schoolBar.style.width = `${schoolPct.toFixed(1)}%`;
          if (tourismBar) tourismBar.style.width = `${tourismPct.toFixed(1)}%`;
        });
      });
    } else {
      if (schoolBar) schoolBar.style.width = `${schoolPct.toFixed(1)}%`;
      if (tourismBar) tourismBar.style.width = `${tourismPct.toFixed(1)}%`;
    }
  }

  function getSortedRowsForChart(mode) {
    const copy = [...kecamatanRows];
    if (mode === 'Sekolah') {
      return copy.sort((a, b) => b.sekolah - a.sekolah || a.name.localeCompare(b.name));
    }
    if (mode === 'Pariwisata') {
      return copy.sort((a, b) => b.pariwisata - a.pariwisata || a.name.localeCompare(b.name));
    }
    return copy.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }

  function renderMainBarChart(animate = true) {
    const canvas = document.getElementById('kecamatan-bar-chart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    if (barChart) {
      barChart.destroy();
      barChart = null;
    }

    const tc = getThemeColors(currentIsDark);
    const rows = getSortedRowsForChart(currentChartMode);
    const labels = rows.map((r) => r.name);
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const useAnim = animate && !prefersReduced;

    const datasets = [];
    if (currentChartMode === 'Perbandingan' || currentChartMode === 'Sekolah') {
      datasets.push({
        label: 'Sekolah',
        data: rows.map((r) => r.sekolah),
        backgroundColor: tc.sekolah,
        borderRadius: 6,
        borderSkipped: false,
        barPercentage: currentChartMode === 'Perbandingan' ? 0.82 : 0.56,
        categoryPercentage: 0.74,
        maxBarThickness: 42,
      });
    }
    if (currentChartMode === 'Perbandingan' || currentChartMode === 'Pariwisata') {
      datasets.push({
        label: 'Pariwisata',
        data: rows.map((r) => r.pariwisata),
        backgroundColor: tc.pariwisata,
        borderRadius: 6,
        borderSkipped: false,
        barPercentage: currentChartMode === 'Perbandingan' ? 0.82 : 0.56,
        categoryPercentage: 0.74,
        maxBarThickness: 42,
      });
    }

    barChart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        indexAxis: 'x',
        responsive: true,
        maintainAspectRatio: false,
        animation: useAnim
          ? {
              duration: 920,
              easing: 'easeOutQuart',
              delay: (ctx) => (ctx.type === 'data' && ctx.mode === 'default' ? ctx.dataIndex * 55 + ctx.datasetIndex * 80 : 0),
            }
          : false,
        onClick: (_evt, elements) => {
          if (elements && elements.length > 0) {
            const targetKec = labels[elements[0].index];
            if (targetKec) onKecamatanNavigate(targetKec);
          }
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'start',
            labels: {
              color: tc.title,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              padding: 18,
              font: { family: "'Bricolage Grotesque', system-ui, sans-serif", size: 13.5, weight: '700' },
            },
          },
          tooltip: {
            backgroundColor: tc.tooltipBg,
            borderColor: tc.tooltipBorder,
            borderWidth: 1,
            padding: 11,
            cornerRadius: 6,
            titleFont: { family: "'Bricolage Grotesque', system-ui, sans-serif", size: 14, weight: '800' },
            bodyFont: { family: "'IBM Plex Sans', system-ui, sans-serif", size: 13, weight: '700' },
            callbacks: {
              afterBody: (items) => {
                if (!items.length) return '';
                const row = rows[items[0].dataIndex];
                return row ? `Total Wilayah: ${row.total} objek (${row.pct.toFixed(1)}%)` : '';
              },
            },
          },
        },
        scales: {
          x: {
            ticks: {
              color: tc.title,
              autoSkip: false,
              maxRotation: 24,
              minRotation: 0,
              font: { family: "'IBM Plex Sans', system-ui, sans-serif", size: 12.5, weight: '700' },
            },
            grid: { display: false },
            border: { display: false },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: tc.text,
              stepSize: 2,
              font: { family: "'IBM Plex Sans', system-ui, sans-serif", size: 12.5, weight: '700' },
            },
            grid: { color: tc.grid },
            border: { display: false },
          },
        },
      },
    });
  }

  function renderSpatialInsights() {
    const container = document.getElementById('spatial-insights-list');
    if (!container || !kecamatanRows.length) return;

    const bySchool = [...kecamatanRows].sort((a, b) => b.sekolah - a.sekolah || a.name.localeCompare(b.name));
    const topSchool = bySchool[0];
    const lowSchool = bySchool[bySchool.length - 1];

    const byTourism = [...kecamatanRows].sort((a, b) => b.pariwisata - a.pariwisata || a.name.localeCompare(b.name));
    const topTourism = byTourism[0];
    const topTourismShare = tourismTotal ? ((topTourism.pariwisata / tourismTotal) * 100).toFixed(1) : '0';

    const withSmaSmk = kecamatanRows.filter((r) => r.hasSmaSmk);
    const withoutSmaSmk = kecamatanRows.filter((r) => !r.hasSmaSmk).map((r) => r.name);

    const domSchool = kecamatanRows.filter((r) => r.sekolah > r.pariwisata).length;
    const domTourism = kecamatanRows.filter((r) => r.pariwisata > r.sekolah).length;
    const balanced = kecamatanRows.filter((r) => r.sekolah === r.pariwisata).length;
    const kCount = kecamatanRows.length || 1;

    const withoutText = withoutSmaSmk.length
      ? `Kecamatan tanpa SMA/SMK terdata: <strong>${escapeHTML(withoutSmaSmk.join(', '))}</strong>.`
      : 'Seluruh 10 kecamatan sudah memiliki fasilitas SMA/SMK terdata.';

    container.innerHTML = `
      <div class="insight-card">
        <div class="insight-card-head">
          <span class="dot dot-sekolah"></span>
          <span>Konsentrasi Pendidikan</span>
        </div>
        <p>
          <strong>${escapeHTML(topSchool.name)}</strong> memiliki sekolah terbanyak (<strong>${topSchool.sekolah} sekolah</strong>), sedangkan
          <strong>${escapeHTML(lowSchool.name)}</strong> tercatat paling sedikit (<strong>${lowSchool.sekolah} sekolah</strong>).
        </p>
      </div>

      <div class="insight-card">
        <div class="insight-card-head tourism">
          <span class="dot dot-pariwisata"></span>
          <span>Pusat Destinasi Pariwisata</span>
        </div>
        <p>
          <strong>${escapeHTML(topTourism.name)}</strong> menjadi episentrum wisata Sitaro dengan
          <strong>${topTourism.pariwisata} destinasi</strong> (<span class="mono-text tabular">${topTourismShare}%</span> dari total wisata kabupaten).
        </p>
      </div>

      <div class="insight-card">
        <div class="insight-card-head warning">
          <span class="dot dot-warning"></span>
          <span>Pemerataan Jenjang SMA / SMK</span>
        </div>
        <p>
          Sebanyak <strong>${withSmaSmk.length} dari ${kecamatanRows.length} kecamatan</strong> memiliki SMA/SMK.
          ${withoutText}
        </p>
      </div>

      <div class="insight-card">
        <div class="insight-card-head teal">
          <span class="dot dot-neutral"></span>
          <span>Klasifikasi Dominasi Wilayah</span>
        </div>
        <p class="tabular">
          <strong>${domSchool}</strong> dominan pendidikan &bull;
          <strong>${domTourism}</strong> dominan wisata &bull;
          <strong>${balanced}</strong> seimbang.
        </p>
        <div class="dominance-bar" aria-hidden="true">
          <span class="dom-seg-school" style="width: ${(domSchool / kCount) * 100}%"></span>
          <span class="dom-seg-tourism" style="width: ${(domTourism / kCount) * 100}%"></span>
          <span class="dom-seg-balanced" style="width: ${(balanced / kCount) * 100}%"></span>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
  }

  function buildWideCategoryBarChart(canvasId, items, palette, totalForGroup, unitLabel, animate = true) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof window.Chart === 'undefined') return null;

    const tc = getThemeColors(currentIsDark);
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const useAnim = animate && !prefersReduced;
    const labels = items.map((s) => {
      const pct = totalForGroup ? ((s.count / totalForGroup) * 100).toFixed(0) : '0';
      return `${s.label} (${s.count} • ${pct}%)`;
    });
    const values = items.map((s) => s.count);
    const colors = items.map((_, i) => palette[i % palette.length]);

    return new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: unitLabel,
            data: values,
            backgroundColor: colors,
            borderRadius: 6,
            borderSkipped: false,
            barThickness: 28,
            maxBarThickness: 34,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: useAnim
          ? {
              duration: 940,
              easing: 'easeOutQuart',
              delay: (ctx) => (ctx.type === 'data' && ctx.mode === 'default' ? ctx.dataIndex * 85 : 0),
            }
          : false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tc.tooltipBg,
            borderColor: tc.tooltipBorder,
            borderWidth: 1,
            padding: 11,
            cornerRadius: 6,
            titleFont: { family: "'Bricolage Grotesque', system-ui, sans-serif", size: 13.5, weight: '800' },
            bodyFont: { family: "'IBM Plex Sans', system-ui, sans-serif", size: 13, weight: '700' },
            callbacks: {
              title: (ctxItems) => (ctxItems[0] ? items[ctxItems[0].dataIndex]?.label || '' : ''),
              label: (ctx) => {
                const count = ctx.parsed.x || 0;
                const pct = totalForGroup ? ((count / totalForGroup) * 100).toFixed(1) : '0';
                return ` ${count} ${unitLabel} (${pct}%)`;
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              color: tc.text,
              precision: 0,
              font: { family: "'IBM Plex Sans', system-ui, sans-serif", size: 12.5, weight: '700' },
            },
            grid: { color: tc.grid },
            border: { display: false },
          },
          y: {
            ticks: {
              color: tc.title,
              font: { family: "'IBM Plex Sans', system-ui, sans-serif", size: 13.5, weight: '700' },
            },
            grid: { display: false },
            border: { display: false },
          },
        },
      },
    });
  }

  function renderSchoolSubkatChart(animate = true) {
    if (schoolChart) { schoolChart.destroy(); schoolChart = null; }
    schoolChart = buildWideCategoryBarChart(
      'school-subkat-chart',
      schoolSubkats,
      CONFIG.SCHOOL_SUBKAT_COLORS,
      schoolTotal,
      'sekolah',
      animate
    );
  }

  function renderTourismSubkatChart(animate = true) {
    if (tourismChart) { tourismChart.destroy(); tourismChart = null; }
    tourismChart = buildWideCategoryBarChart(
      'tourism-subkat-chart',
      tourismSubkats,
      CONFIG.TOURISM_SUBKAT_COLORS,
      tourismTotal,
      'destinasi',
      animate
    );
  }

  function renderSeparateSubkatCharts(animate = true) {
    renderSchoolSubkatChart(animate);
    renderTourismSubkatChart(animate);
  }

  function destroyAllCharts() {
    if (barChart) { barChart.destroy(); barChart = null; }
    if (schoolChart) { schoolChart.destroy(); schoolChart = null; }
    if (tourismChart) { tourismChart.destroy(); tourismChart = null; }
  }

  function onPageShow() {
    if (!kecamatanRows.length) return;
    renderExecutiveKPIs(true);

    if (chartScrollObserver) {
      chartScrollObserver.disconnect();
      chartScrollObserver = null;
    }

    destroyAllCharts();
    chartRenderedOnView = { main: false, school: false, tourism: false };

    const pageDash = document.getElementById('page-dashboard');
    const mainCanvas = document.getElementById('kecamatan-bar-chart');
    const schoolCanvas = document.getElementById('school-subkat-chart');
    const tourismCanvas = document.getElementById('tourism-subkat-chart');

    if (typeof IntersectionObserver === 'undefined' || !pageDash) {
      chartRenderedOnView = { main: true, school: true, tourism: true };
      renderMainBarChart(true);
      renderSeparateSubkatCharts(true);
      return;
    }

    const triggerChart = (key) => {
      if (chartRenderedOnView[key]) return;
      chartRenderedOnView[key] = true;
      if (key === 'main') renderMainBarChart(true);
      else if (key === 'school') renderSchoolSubkatChart(true);
      else if (key === 'tourism') renderTourismSubkatChart(true);
    };

    const targetMap = new Map();
    if (mainCanvas?.parentElement) targetMap.set(mainCanvas.parentElement, 'main');
    if (schoolCanvas?.parentElement) targetMap.set(schoolCanvas.parentElement, 'school');
    if (tourismCanvas?.parentElement) targetMap.set(tourismCanvas.parentElement, 'tourism');

    chartScrollObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const key = targetMap.get(entry.target);
          if (key) {
            triggerChart(key);
            chartScrollObserver?.unobserve(entry.target);
          }
        });
      },
      {
        root: pageDash,
        threshold: 0.01,
        rootMargin: '0px 0px 48px 0px',
      }
    );

    targetMap.forEach((_key, el) => chartScrollObserver.observe(el));

    // Jaminan anti-blank: cek langsung elemen yang sudah masuk viewport saat dibuka
    requestAnimationFrame(() => {
      const rootRect = pageDash.getBoundingClientRect();
      targetMap.forEach((key, el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top <= rootRect.bottom + 48 && rect.bottom >= rootRect.top) {
          triggerChart(key);
          chartScrollObserver?.unobserve(el);
        }
      });
    });
  }

  function populateCompareDropdowns() {
    const selA = document.getElementById('compare-kec-a');
    const selB = document.getElementById('compare-kec-b');
    if (!selA || !selB || kecamatanRows.length < 2) return;

    const alpha = [...kecamatanRows].sort((a, b) => a.name.localeCompare(b.name));
    const optionsHtml = alpha
      .map((r) => `<option value="${escapeHTML(r.name)}">Kec. ${escapeHTML(r.name)} (${r.total})</option>`)
      .join('');

    selA.innerHTML = optionsHtml;
    selB.innerHTML = optionsHtml;

    const names = kecamatanRows.map((r) => r.name);
    if (!compareKecA || !names.includes(compareKecA)) {
      compareKecA = names.includes('Siau Timur') ? 'Siau Timur' : names[0];
    }
    if (!compareKecB || !names.includes(compareKecB) || compareKecB === compareKecA) {
      compareKecB = names.includes('Tagulandang') && compareKecA !== 'Tagulandang'
        ? 'Tagulandang'
        : names.find((n) => n !== compareKecA) || names[0];
    }

    selA.value = compareKecA;
    selB.value = compareKecB;
  }

  function renderKecamatanComparison() {
    const host = document.getElementById('compare-kec-result');
    if (!host || kecamatanRows.length < 2) return;

    const a = kecamatanRows.find((r) => r.name === compareKecA) || kecamatanRows[0];
    const b = kecamatanRows.find((r) => r.name === compareKecB) || kecamatanRows[1];
    if (!a || !b) return;

    const metrics = [
      {
        label: 'Total Objek Terpetakan',
        valA: a.total,
        valB: b.total,
        fmtA: `${a.total} objek`,
        fmtB: `${b.total} objek`,
        cls: 'bar-primary',
      },
      {
        label: 'Fasilitas Sekolah',
        valA: a.sekolah,
        valB: b.sekolah,
        fmtA: `${a.sekolah} sekolah`,
        fmtB: `${b.sekolah} sekolah`,
        cls: 'bar-sekolah',
      },
      {
        label: 'Destinasi Pariwisata',
        valA: a.pariwisata,
        valB: b.pariwisata,
        fmtA: `${a.pariwisata} wisata`,
        fmtB: `${b.pariwisata} wisata`,
        cls: 'bar-pariwisata',
      },
      {
        label: 'Luas Wilayah Administrasi',
        valA: a.areaKm2,
        valB: b.areaKm2,
        fmtA: a.areaKm2 > 0 ? `${a.areaKm2.toFixed(2)} km²` : '-',
        fmtB: b.areaKm2 > 0 ? `${b.areaKm2.toFixed(2)} km²` : '-',
        cls: 'bar-neutral',
      },
      {
        label: 'Kepadatan Spasial (Objek / km²)',
        valA: a.density,
        valB: b.density,
        fmtA: a.areaKm2 > 0 ? `${a.density.toFixed(2)} /km²` : '-',
        fmtB: b.areaKm2 > 0 ? `${b.density.toFixed(2)} /km²` : '-',
        cls: 'bar-density',
      },
    ];

    const rowsHtml = metrics
      .map((m) => {
        const maxVal = Math.max(m.valA, m.valB, 0.001);
        const pctA = Math.round((m.valA / maxVal) * 100);
        const pctB = Math.round((m.valB / maxVal) * 100);
        const winA = m.valA > m.valB;
        const winB = m.valB > m.valA;
        return `
          <div class="compare-metric-row">
            <div class="compare-side-cell side-a">
              <span class="compare-val tabular ${winA ? 'is-higher' : ''}">${escapeHTML(m.fmtA)}</span>
              <div class="compare-bar-track track-a"><span class="compare-bar-fill ${m.cls}" style="width:${pctA}%"></span></div>
            </div>
            <div class="compare-metric-label">${escapeHTML(m.label)}</div>
            <div class="compare-side-cell side-b">
              <div class="compare-bar-track track-b"><span class="compare-bar-fill ${m.cls}" style="width:${pctB}%"></span></div>
              <span class="compare-val tabular ${winB ? 'is-higher' : ''}">${escapeHTML(m.fmtB)}</span>
            </div>
          </div>
        `;
      })
      .join('');

    host.innerHTML = `
      <div class="compare-head-row">
        <div class="compare-head-box">
          <div class="compare-head-title-row">
            <h3>Kec. ${escapeHTML(a.name)}</h3>
            <button type="button" class="table-text-link" data-compare-jump="${escapeHTML(a.name)}">Sorot di peta &rarr;</button>
          </div>
          <div class="compare-head-tags">
            <span class="compare-chip">${a.hasSmaSmk ? 'SMA/SMK Tersedia' : 'Tanpa SMA/SMK'}</span>
            <span class="compare-chip">Dominan: ${escapeHTML(a.topSubkat)}</span>
          </div>
        </div>
        <div class="compare-vs-badge mono-text">VS</div>
        <div class="compare-head-box">
          <div class="compare-head-title-row">
            <h3>Kec. ${escapeHTML(b.name)}</h3>
            <button type="button" class="table-text-link" data-compare-jump="${escapeHTML(b.name)}">Sorot di peta &rarr;</button>
          </div>
          <div class="compare-head-tags">
            <span class="compare-chip">${b.hasSmaSmk ? 'SMA/SMK Tersedia' : 'Tanpa SMA/SMK'}</span>
            <span class="compare-chip">Dominan: ${escapeHTML(b.topSubkat)}</span>
          </div>
        </div>
      </div>
      <div class="compare-metrics-stack">${rowsHtml}</div>
    `;

    host.querySelectorAll('[data-compare-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-compare-jump');
        if (name) onKecamatanNavigate(name);
      });
    });
  }

  function renderRankingTable() {
    const tbody = document.getElementById('ranking-tbody');
    if (!tbody) return;

    if (!kecamatanRows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">Tidak ada data kecamatan.</td></tr>';
      return;
    }

    const sorted = [...kecamatanRows].sort((a, b) => {
      if (currentRankSort === 'sekolah') return b.sekolah - a.sekolah || b.total - a.total;
      if (currentRankSort === 'pariwisata') return b.pariwisata - a.pariwisata || b.total - a.total;
      return b.total - a.total || a.name.localeCompare(b.name);
    });

    tbody.innerHTML = sorted
      .map((row, idx) => {
        const rank = idx + 1;
        const badgeCls = rank <= 3 ? `top-${rank}` : '';
        return `
          <tr>
            <td><span class="rank-badge ${badgeCls} mono-text tabular">#${rank}</span></td>
            <td class="master-name-cell">${escapeHTML(row.name)}</td>
            <td class="num col-sek tabular">${row.sekolah}</td>
            <td class="num col-wis tabular">${row.pariwisata}</td>
            <td class="num tabular">
              <strong>${row.total}</strong>
              <span class="mono-text" style="color:var(--text-secondary);font-size:0.78rem;font-weight:600;"> (${row.pct.toFixed(1)}%)</span>
            </td>
            <td>
              <div class="stacked-ratio-wrap">
                <div class="stacked-ratio-bar" title="Sekolah ${row.schoolRatio.toFixed(0)}% vs Pariwisata ${row.tourismRatio.toFixed(0)}%">
                  <span class="ratio-seg-school" style="width:${row.schoolRatio.toFixed(1)}%"></span>
                  <span class="ratio-seg-tourism" style="width:${row.tourismRatio.toFixed(1)}%"></span>
                </div>
                <div class="stacked-ratio-legend tabular">
                  <span>Sekolah ${row.schoolRatio.toFixed(0)}%</span>
                  <span>Wisata ${row.tourismRatio.toFixed(0)}%</span>
                </div>
              </div>
            </td>
            <td class="action-col">
              <button type="button" class="table-text-link" data-jump-kec="${escapeHTML(row.name)}">
                Lihat di peta &rarr;
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    if (window.lucide) window.lucide.createIcons();

    tbody.querySelectorAll('[data-jump-kec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kecName = btn.getAttribute('data-jump-kec');
        if (kecName) onKecamatanNavigate(kecName);
      });
    });
  }

  function bindDashboardControls() {
    document.querySelectorAll('.exec-kpi-card[data-dash-filter]').forEach((card) => {
      if (card.dataset.bound === '1') return;
      card.dataset.bound = '1';
      card.addEventListener('click', () => {
        const cat = card.getAttribute('data-dash-filter');
        onCategoryNavigate(cat);
      });
    });

    document.querySelectorAll('[data-chart-mode]').forEach((btn) => {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        currentChartMode = btn.getAttribute('data-chart-mode') || 'Perbandingan';
        document.querySelectorAll('[data-chart-mode]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderMainBarChart();
      });
    });

    document.querySelectorAll('[data-rank-sort]').forEach((btn) => {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        currentRankSort = btn.getAttribute('data-rank-sort') || 'total';
        document.querySelectorAll('[data-rank-sort]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderRankingTable();
      });
    });

    const selA = document.getElementById('compare-kec-a');
    if (selA && selA.dataset.bound !== '1') {
      selA.dataset.bound = '1';
      selA.addEventListener('change', (e) => {
        compareKecA = e.target.value;
        renderKecamatanComparison();
      });
    }

    const selB = document.getElementById('compare-kec-b');
    if (selB && selB.dataset.bound !== '1') {
      selB.dataset.bound = '1';
      selB.addEventListener('change', (e) => {
        compareKecB = e.target.value;
        renderKecamatanComparison();
      });
    }

    const swapBtn = document.getElementById('compare-swap-btn');
    if (swapBtn && swapBtn.dataset.bound !== '1') {
      swapBtn.dataset.bound = '1';
      swapBtn.addEventListener('click', () => {
        const tmp = compareKecA;
        compareKecA = compareKecB;
        compareKecB = tmp;
        if (selA) selA.value = compareKecA;
        if (selB) selB.value = compareKecB;
        renderKecamatanComparison();
      });
    }
  }

  function updateTheme(isDark) {
    currentIsDark = isDark;
    const tc = getThemeColors(isDark);
    if (typeof window.Chart !== 'undefined') {
      window.Chart.defaults.color = tc.text;
    }

    if (barChart) {
      barChart.data.datasets.forEach((ds) => {
        if (ds.label === 'Sekolah') ds.backgroundColor = tc.sekolah;
        else if (ds.label === 'Pariwisata') ds.backgroundColor = tc.pariwisata;
      });
      if (barChart.options.plugins?.legend?.labels) {
        barChart.options.plugins.legend.labels.color = tc.title;
      }
      barChart.options.plugins.tooltip.backgroundColor = tc.tooltipBg;
      barChart.options.plugins.tooltip.borderColor = tc.tooltipBorder;
      barChart.options.scales.x.ticks.color = tc.title;
      barChart.options.scales.y.ticks.color = tc.text;
      barChart.options.scales.y.grid.color = tc.grid;
      barChart.update('none');
    }

    [schoolChart, tourismChart].forEach((chart) => {
      if (!chart) return;
      chart.options.plugins.tooltip.backgroundColor = tc.tooltipBg;
      chart.options.plugins.tooltip.borderColor = tc.tooltipBorder;
      chart.options.scales.x.ticks.color = tc.text;
      chart.options.scales.x.grid.color = tc.grid;
      chart.options.scales.y.ticks.color = tc.title;
      chart.update('none');
    });
  }

  function resizeCharts() {
    if (barChart) barChart.resize();
    if (schoolChart) schoolChart.resize();
    if (tourismChart) tourismChart.resize();
  }

  return {
    init,
    onPageShow,
    updateTheme,
    resizeCharts,
  };
}
