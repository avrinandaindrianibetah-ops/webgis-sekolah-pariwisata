// 1. Inisialisasi Peta Leaflet (Berpusat di Kepulauan Siau Tagulandang Biaro)
const map = L.map('map').setView([2.65, 125.38], 10);

// 2. Basemap OpenStreetMap
const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

// 3. Layer Group untuk menampung tiap data GeoJSON
const kabupatenLayer = L.layerGroup().addTo(map);
const kecamatanLayer = L.layerGroup().addTo(map);
const objekLayer = L.layerGroup().addTo(map);

let allFeatures = []; // Menyimpan seluruh data titik untuk keperluan filter

// 4. Memuat Batas Kabupaten (batas_kabupaten.geojson)
fetch('data/Batas_Kabupaten.geojson')
  .then(res => res.json())
  .then(data => {
    L.geoJSON(data, {
      style: {
        color: '#1e293b',
        weight: 2.5,
        fillColor: '#94a3b8',
        fillOpacity: 0.08
      }
    }).addTo(kabupatenLayer);
  })
  .catch(err => console.warn('File batas_kabupaten.geojson tidak dimuat:', err));

// 5. Memuat Batas Kecamatan (batas_kecamatan.geojson)
fetch('data/Batas_Kecamatan.geojson')
  .then(res => res.json())
  .then(data => {
    L.geoJSON(data, {
      style: {
        color: '#475569',
        weight: 1.5,
        dashArray: '5, 5',
        fillColor: '#cbd5e1',
        fillOpacity: 0.05
      },
      onEachFeature: (feature, layer) => {
        const namaKec = feature.properties.NAMOBJ || feature.properties.KECAMATAN || 'Wilayah Kecamatan';
        layer.bindTooltip(namaKec, { sticky: true });
      }
    }).addTo(kecamatanLayer);
  })
  .catch(err => console.warn('File batas_kecamatan.geojson tidak dimuat:', err));

// 6. Fungsi untuk merender marker titik berdasarkan kategori yang dipilih
function renderMarkers(selectedCategory) {
  objekLayer.clearLayers();

  const filteredData = selectedCategory === 'Semua'
    ? allFeatures
    : allFeatures.filter(item => {
        const kat = (item.properties.KATEGORI || '').trim().toLowerCase();
        return kat === selectedCategory.toLowerCase();
      });

  // Perbarui angka jumlah objek yang ditampilkan
  const countEl = document.getElementById('object-count');
  if (countEl) countEl.textContent = filteredData.length;

  L.geoJSON(filteredData, {
    pointToLayer: (feature, latlng) => {
      const kategori = (feature.properties.KATEGORI || '').trim().toLowerCase();
      const isSekolah = kategori === 'sekolah';

      // Simbolisasi berbeda: Biru (#2563eb) untuk Sekolah, Oranye (#f97316) untuk Pariwisata
      return L.circleMarker(latlng, {
        radius: 7,
        fillColor: isSekolah ? '#2563eb' : '#f97316',
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9
      });
    },
    onEachFeature: (feature, layer) => {
      const p = feature.properties;
      const isSekolah = (p.KATEGORI || '').trim().toLowerCase() === 'sekolah';
      const badgeClass = isSekolah ? 'badge-sekolah' : 'badge-pariwisata';
      const coords = feature.geometry.coordinates; // [Longitude, Latitude]
      const gmapsUrl = `https://www.google.com/maps?q=${coords[1]},${coords[0]}`;

      // Konten Popup Informasi Lengkap
      const popupContent = `
        <div class="popup-card">
          <div class="popup-title">${p.NAMA_OBJEK || '-'}</div>
          <span class="popup-badge ${badgeClass}">${p.KATEGORI || '-'}</span>
          <table class="popup-table">
            <tr><td>Subkategori</td><td>: ${p.SUB_KAT || '-'}</td></tr>
            <tr><td>Alamat</td><td>: ${p.ALAMAT || '-'}</td></tr>
            <tr><td>Desa/Kel.</td><td>: ${p.DESA_KEL || '-'}</td></tr>
            <tr><td>Kecamatan</td><td>: ${p.KECAMATAN || '-'}</td></tr>
            <tr><td>Kabupaten</td><td>: ${p.KABUPATEN || 'Kepulauan Sitaro'}</td></tr>
          </table>
          <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" class="popup-link">
            Buka di Google Maps &rarr;
          </a>
        </div>
      `;

      layer.bindPopup(popupContent);
    }
  }).addTo(objekLayer);
}

// 7. Memuat Data Titik Sekolah & Pariwisata (sekolah_pariwisata.geojson)
fetch('data/Sekolah_Pariwisata.geojson')
  .then(res => res.json())
  .then(data => {
    allFeatures = data.features || [];

    // Hitung jumlah Sekolah & Pariwisata otomatis dari GeoJSON (Langkah 11)
    const totalSekolah = allFeatures.filter(f => (f.properties.KATEGORI || '').trim().toLowerCase() === 'sekolah').length;
    const totalPariwisata = allFeatures.filter(f => (f.properties.KATEGORI || '').trim().toLowerCase() === 'pariwisata').length;
    document.getElementById('school-count').textContent = totalSekolah;
    document.getElementById('tourism-count').textContent = totalPariwisata;

    renderMarkers('Semua');

    // Sesuaikan tampilan peta otomatis agar mencakup seluruh titik
    const bounds = L.geoJSON(data).getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [25, 25] });
    }
  })
  .catch(err => {
    console.error('Gagal memuat sekolah_pariwisata.geojson:', err);
    alert('Gagal memuat data GeoJSON. Pastikan membuka halaman menggunakan Live Server.');
  });

// 8. Event Listener Tombol Filter Kategori
const filterButtons = document.querySelectorAll('.filter-btn');
filterButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    filterButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const category = btn.getAttribute('data-category');
    renderMarkers(category);
  });
});

// 9. Kontrol Layer (Layer Control) di Pojok Kanan Atas
const baseMaps = {
  "OpenStreetMap": osmLayer
};

const overlayMaps = {
  "Objek Sekolah & Pariwisata": objekLayer,
  "Batas Kecamatan": kecamatanLayer,
  "Batas Kabupaten": kabupatenLayer
};

L.control.layers(baseMaps, overlayMaps, { collapsed: false }).addTo(map);

// 10. Kotak Legenda di Pojok Kanan Bawah
const legend = L.control({ position: 'bottomright' });

legend.onAdd = function () {
  const div = L.DomUtil.create('div', 'legend');
  div.innerHTML = `
    <h4>Legenda Peta</h4>
    <div class="legend-item">
      <span class="legend-dot" style="background-color: #2563eb;"></span>
      <span>Fasilitas Sekolah</span>
    </div>
    <div class="legend-item">
      <span class="legend-dot" style="background-color: #f97316;"></span>
      <span>Objek Pariwisata</span>
    </div>
    <div class="legend-item">
      <span class="legend-line" style="border-top: 2px dashed #475569;"></span>
      <span>Batas Kecamatan</span>
    </div>
    <div class="legend-item">
      <span class="legend-line" style="background-color: #1e293b;"></span>
      <span>Batas Kabupaten</span>
    </div>
  `;
  return div;
};

legend.addTo(map);
