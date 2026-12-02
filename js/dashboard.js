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

  let kecamatanRows = [];
  let schoolSubkats = [];
  let tourismSubkats = [];
  let totalCount = 0;
  let schoolTotal = 0;
  let tourismTotal = 0;
  let currentChartMode = 'Perbandingan';
  let currentRankSort = 'total';
  let currentIsDark = false;

  function getThemeColors(isDark) {
    return {
      text: isDark ? '#E2E8F0' : '#1E293B',
      title: isDark ? '#FFFFFF' : '#091326',
      muted: isDark ? '#E2E8F0' : '#1E293B',
      grid: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.10)',
      surface: isDark ? '#111B2E' : '#FFFFFF',
      tooltipBg: isDark ? '#0B1220' : '#091326',
      tooltipBorder: isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(255, 255, 255, 0.18)',
      sekolah: isDark ? '#3B82F6' : '#1D5BB3',
      pariwisata: isDark ? '#FBBF24' : '#F59E0B',
    };
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  function init(allFeatures, isDark = false) {
    currentIsDark = isDark;
    if (typeof window.Chart !== 'undefined') {
      const tc = getThemeColors(currentIsDark);
      window.Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
      window.Chart.defaults.font.weight = '600';
      window.Chart.defaults.font.size = 13;
      window.Chart.defaults.color = tc.text;
    }
    const features = allFeatures || [];
    totalCount = features.length;
    schoolTotal = 0;
    tourismTotal = 0;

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
        });
      }

      const entry = kecMap.get(kec);
      entry.total += 1;
      entry.subkats.add(subkat);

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
      .map((row) => ({
        ...row,
        pct: totalCount ? (row.total / totalCount) * 100 : 0,
        schoolRatio: row.total ? (row.sekolah / row.total) * 100 : 0,
        tourismRatio: row.total ? (row.pariwisata / row.total) * 100 : 0,
      }))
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

    renderExecutiveKPIs();
    renderMainBarChart();
    renderSpatialInsights();
    renderSeparateSubkatCharts();
    renderRankingTable();
    bindDashboardControls();
  }

  function renderExecutiveKPIs() {
    const schoolPct = totalCount ? (schoolTotal / totalCount) * 100 : 0;
    const tourismPct = totalCount ? (tourismTotal / totalCount) * 100 : 0;
    const densest = kecamatanRows[0];

    setText('stat-total', totalCount);
    setText('stat-school', schoolTotal);
    setText('stat-tourism', tourismTotal);
    setText('stat-school-pct', `${schoolPct.toFixed(1)}%`);
    setText('stat-tourism-pct', `${tourismPct.toFixed(1)}%`);
    setText('stat-kec-count', kecamatanRows.length);
    setText(
      'stat-densest-kec',
      densest ? `Terpadat: ${densest.name} (${densest.total} objek)` : 'Terpadat: -'
    );
    setText('school-subkat-total', `${schoolTotal} Sekolah`);
    setText('tourism-subkat-total', `${tourismTotal} Wisata`);

    const schoolBar = document.getElementById('stat-school-bar');
    const tourismBar = document.getElementById('stat-tourism-bar');
    if (schoolBar) schoolBar.style.width = `${schoolPct.toFixed(1)}%`;
    if (tourismBar) tourismBar.style.width = `${tourismPct.toFixed(1)}%`;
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

  function renderMainBarChart() {
    const canvas = document.getElementById('kecamatan-bar-chart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    if (barChart) {
      barChart.destroy();
      barChart = null;
    }

    const tc = getThemeColors(currentIsDark);
    const rows = getSortedRowsForChart(currentChartMode);
    const labels = rows.map((r) => r.name);

    const datasets = [];
    if (currentChartMode === 'Perbandingan' || currentChartMode === 'Sekolah') {
      datasets.push({
        label: 'Sekolah',
        data: rows.map((r) => r.sekolah),
        backgroundColor: tc.sekolah,
        borderRadius: 3,
        barPercentage: currentChartMode === 'Perbandingan' ? 0.78 : 0.62,
        categoryPercentage: 0.78,
      });
    }
    if (currentChartMode === 'Perbandingan' || currentChartMode === 'Pariwisata') {
      datasets.push({
        label: 'Pariwisata',
        data: rows.map((r) => r.pariwisata),
        backgroundColor: tc.pariwisata,
        borderRadius: 3,
        barPercentage: currentChartMode === 'Perbandingan' ? 0.78 : 0.62,
        categoryPercentage: 0.78,
      });
    }

    barChart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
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
              color: tc.text,
              usePointStyle: true,
              pointStyle: 'circle',
              padding: 16,
              font: { family: "'Inter', system-ui, sans-serif", size: 13, weight: '600' },
            },
          },
          tooltip: {
            backgroundColor: tc.tooltipBg,
            borderColor: tc.tooltipBorder,
            borderWidth: 1,
            padding: 10,
            cornerRadius: 6,
            titleFont: { family: "'Plus Jakarta Sans', system-ui, sans-serif", size: 13.5, weight: '700' },
            bodyFont: { family: "'Inter', system-ui, sans-serif", size: 12.5, weight: '600' },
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
            beginAtZero: true,
            ticks: {
              color: tc.text,
              stepSize: 2,
              font: { family: "'Inter', system-ui, sans-serif", size: 12.5, weight: '600' },
            },
            grid: { color: tc.grid },
            border: { display: false },
          },
          y: {
            ticks: {
              color: tc.text,
              font: { family: "'Inter', system-ui, sans-serif", size: 13, weight: '600' },
            },
            grid: { display: false },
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

  function buildDoughnut(canvasId, items, palette, totalForGroup) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof window.Chart === 'undefined') return null;

    const tc = getThemeColors(currentIsDark);
    const labels = items.map((s) => s.label);
    const values = items.map((s) => s.count);
    const colors = items.map((_, i) => palette[i % palette.length]);

    return new window.Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: tc.surface,
            borderWidth: 3,
            hoverOffset: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '58%',
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color: tc.text,
              usePointStyle: true,
              pointStyle: 'circle',
              padding: 14,
              font: { family: "'Inter', system-ui, sans-serif", size: 13, weight: '600' },
              generateLabels: (chart) => {
                const base = window.Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart);
                return base.map((item) => {
                  const val = values[item.index] || 0;
                  const pct = totalForGroup ? ((val / totalForGroup) * 100).toFixed(0) : '0';
                  return { ...item, text: `${item.text} (${val} • ${pct}%)` };
                });
              },
            },
          },
          tooltip: {
            backgroundColor: tc.tooltipBg,
            borderColor: tc.tooltipBorder,
            borderWidth: 1,
            padding: 10,
            cornerRadius: 6,
            titleFont: { family: "'Plus Jakarta Sans', system-ui, sans-serif", size: 13, weight: '700' },
            bodyFont: { family: "'Inter', system-ui, sans-serif", size: 12.5, weight: '600' },
            callbacks: {
              label: (ctx) => {
                const count = ctx.parsed || 0;
                const pct = totalForGroup ? ((count / totalForGroup) * 100).toFixed(1) : '0';
                return ` ${ctx.label}: ${count} objek (${pct}%)`;
              },
            },
          },
        },
      },
    });
  }

  function renderSeparateSubkatCharts() {
    if (schoolChart) { schoolChart.destroy(); schoolChart = null; }
    if (tourismChart) { tourismChart.destroy(); tourismChart = null; }

    schoolChart = buildDoughnut(
      'school-subkat-chart',
      schoolSubkats,
      CONFIG.SCHOOL_SUBKAT_COLORS,
      schoolTotal
    );

    tourismChart = buildDoughnut(
      'tourism-subkat-chart',
      tourismSubkats,
      CONFIG.TOURISM_SUBKAT_COLORS,
      tourismTotal
    );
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
      barChart.options.plugins.legend.labels.color = tc.text;
      barChart.options.plugins.tooltip.backgroundColor = tc.tooltipBg;
      barChart.options.plugins.tooltip.borderColor = tc.tooltipBorder;
      barChart.options.scales.x.ticks.color = tc.text;
      barChart.options.scales.x.grid.color = tc.grid;
      barChart.options.scales.y.ticks.color = tc.text;
      barChart.update();
    }

    [schoolChart, tourismChart].forEach((chart) => {
      if (!chart) return;
      chart.data.datasets[0].borderColor = tc.surface;
      chart.options.plugins.legend.labels.color = tc.text;
      chart.options.plugins.tooltip.backgroundColor = tc.tooltipBg;
      chart.options.plugins.tooltip.borderColor = tc.tooltipBorder;
      chart.update();
    });
  }

  function resizeCharts() {
    if (barChart) barChart.resize();
    if (schoolChart) schoolChart.resize();
    if (tourismChart) tourismChart.resize();
  }

  return {
    init,
    updateTheme,
    resizeCharts,
  };
}
