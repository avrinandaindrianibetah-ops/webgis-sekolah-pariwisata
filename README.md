# WebGIS Sekolah & Pariwisata — Kabupaten Kepulauan Siau Tagulandang Biaro (Sitaro)

Aplikasi Sistem Informasi Geografis berbasis web (**WebGIS**) interaktif untuk memetakan, mengeksplorasi, dan menganalisis persebaran fasilitas pendidikan (**62 Sekolah**) dan destinasi wisata (**38 Pariwisata**) di seluruh **10 kecamatan** wilayah **Kabupaten Kepulauan Siau Tagulandang Biaro (Sitaro)**, Provinsi Sulawesi Utara.

Aplikasi ini dibangun dengan arsitektur **statis modular tanpa build tools / Node.js** menggunakan HTML5, CSS3 (CSS Variables), Vanilla JavaScript ES Modules, serta pustaka spasial & visualisasi berbasis CDN.

---

## Wilayah Pemetaan

- **Kabupaten:** Kepulauan Siau Tagulandang Biaro (Sitaro), Provinsi Sulawesi Utara
- **Pusat Peta:** `2.65° LU, 125.38° BT`
- **Cakupan Administrasi (10 Kecamatan):**
  - Biaro
  - Siau Barat, Siau Barat Selatan, Siau Barat Utara, Siau Tengah, Siau Timur, Siau Timur Selatan
  - Tagulandang, Tagulandang Selatan, Tagulandang Utara
- **Sistem Referensi Koordinat:** WGS 1984 (`EPSG:4326`)

---

## Daftar Fitur Lengkap

### 1. Arsitektur 5 Halaman Penuh (Beranda Default + Map-First Modern)
- **Top Navigation Bar (`64px`):** 5 menu pill rapi tanpa *wrap* di layar laptop: **Beranda** (default awal), **Peta Interaktif**, **Statistik**, **Analisis GIS**, dan **Data & Laporan**, dilengkapi toggle Light/Dark Mode, tombol Info Sumber Data, serta menu mobile.
- **Halaman Beranda (Landing Page Default):** Hero 2 kolom (`7fr 5fr`) dengan kartu ringkasan gradien Navy–Teal otomatis dari GeoJSON (100 Objek, 62 Sekolah, 38 Wisata, 10 Kecamatan + rasio & wilayah terpadat), 4 kartu akses cepat fitur, ringkasan 3 gugus pulau utama Sitaro (Siau, Tagulandang, Biaro) dengan tombol pintas filter, metadata sumber data, serta footer bersih.
- **Peta Interaktif Map-First (Docked Slim Sub-Bar + Collapsible Location Drawer):**
  - Kanvas peta penuh (`calc(100vh - 64px - 54px)`) dengan **Docked Utility Sub-Bar (`54px`)** 1 baris lurus di desktop berisi input pencarian (debounce 250ms), pill Kategori, dropdown Subkategori & Kecamatan utuh, toggle Clustering, tombol Reset, dan tombol **`Daftar Lokasi (100)`**.
  - **Location Drawer (`370px`)** default **tertutup** agar peta tampil luas sejak detik pertama; dilengkapi **Slide-Over Detail Panel** hemat ruang vertikal (`108px` hero banner + quick actions 1 baris + `INFORMASI LENGKAP` langsung terlihat).
- **5 Pilihan Basemap Tajam (`maxZoom: 20`, Bebas API Key & Kotak Abu-Abu):** OpenStreetMap (Default, mendukung Export PDF kanvas), **Google Streets**, **Satellite (Google Hybrid)**, **Terrain (Google Terrain)**, dan **Dark (OpenStreetMap + CSS Dark Filter)**. Fokus lokasi (`flyTo`) otomatis ke zoom `17` dengan `autoPan` popup agar tidak pernah terpotong.

### 2. Pencarian, Filter Multi-Kriteria & Kontrol Peta
- **Pencarian Real-Time dengan Debounce (250ms):** Mencari berdasarkan nama objek (`NAMA_OBJEK`), ID, desa/kelurahan (`DESA_KEL`), subkategori, kecamatan, atau alamat dengan *empty state* yang ramah dan tombol reset cepat.
- **Filter Multi-Kriteria Terpadu:** Kombinasi segmented control **Kategori** (`Semua`, `Sekolah`, `Pariwisata`), **Subkategori dinamis** (`SUB_KAT`), dan **Kecamatan** (normalisasi otomatis `"Sitimsel"` → `"Siau Timur Selatan"`).
- **Marker Clustering (`Leaflet.markercluster`):** Pengelompokan marker dinamis berkode warna saat *zoom-out* dilengkapi sakelar on/off, tetap mempertahankan warna biru (`#2563EB`) untuk Sekolah dan oranye (`#F97316`) untuk Pariwisata.
- **Kontrol Peta Lanjutan & Anti-Gray-Area:** Geolocation (*Lokasi Saya*), *Reset Tampilan Sitaro*, Layar Penuh (*Fullscreen*), Layer Control, `preferCanvas: true`, serta `ResizeObserver` otomatis pada `#map`.

### 3. Dashboard Statistik Eksekutif (Halaman Penuh 100%)
- **4 Kartu KPI Eksekutif:** Total Objek (`100`), Fasilitas Sekolah (`62` / `62%`), Destinasi Pariwisata (`38` / `38%`), dan Cakupan `10` Kecamatan lengkap dengan wilayah terpadat.
- **Grafik Batang Utama & Spatial Insights (`7fr : 5fr`):** Grafik batang perbandingan Sekolah vs Pariwisata per kecamatan (toggle *Perbandingan | Sekolah | Pariwisata*; klik batang langsung memfilter & menyorot kecamatan di peta) berdampingan dengan kartu temuan spasial otomatis (konsentrasi pendidikan, pusat wisata, pemerataan SMA/SMK, dan klasifikasi dominasi wilayah).
- **2 Grafik Distribusi Terpisah:** Grafik **Distribusi Jenjang Sekolah** (`TK`–`Perguruan Tinggi`) dan **Distribusi Kategori Pariwisata** secara terpisah.
- **Tabel Ranking 10 Kecamatan Penuh:** Dilengkapi tombol *sort* (`Total`, `Sekolah`, `Pariwisata`), *dual-color stacked ratio bar* biru vs oranye, dan tombol **Lihat di Peta**.

### 4. Analisis Spasial GIS (Halaman 3 — Mode Tersegmentasi)
- **Single Persistent Map + Panel GIS (`410px`):** Menggunakan kembali instance peta utama dengan *Segmented Mode Switcher* (`Tematik` | `Buffer` | `Terdekat`) sehingga satu alat analisis tampil lapang dan fokus.
- **Mode Tematik (Choropleth):** Menghitung kepadatan objek per poligon kecamatan (`turf.pointsWithinPolygon` + pencocokan atribut pesisir) dengan 3 metrik (*Total Objek*, *Persebaran Sekolah*, *Persebaran Pariwisata*), pratinjau skala kelas warna, tooltip interaktif, dan legenda choropleth dinamis.
- **Mode Buffer (1, 3, 5 km):** Mendukung 3 sumber titik pusat (dropdown objek, tombol *Analisis Buffer* pada popup/Detail Panel, atau mode *Klik Titik Bebas di Peta*), lingkaran `turf.buffer`, dan daftar objek terurut dari jarak terdekat ke terjauh (`turf.distance`).
- **Mode Terdekat & Rute Kepulauan:** Menghitung **Top 3 Sekolah Terdekat** dan **Top 3 Destinasi Wisata Terdekat** dari GPS atau klik titik asal di peta, garis putus-putus biru/oranye ke lokasi #1, estimasi waktu darat pulau (~30 km/jam), deteksi lintas pulau (`> 15 km`), dan tombol **Buka Rute Google Maps**.

### 5. Data Master & Studio Laporan (Halaman 4 — Full Screen)
- **Report & Export Studio:** Pilihan cakupan (*Data Sesuai Filter Aktif* vs *Semua 100 Data*) dengan 4 kartu aksi: **Export Excel 2-Sheet** (`Data_Objek` & `Ringkasan_Kecamatan`), **Export CSV UTF-8 BOM**, **Download Peta PDF** (`html2canvas` + `jsPDF` A4 Landscape dengan fallback otomatis ke cetak browser bila terkena CORS), dan **Print Peta** (`@media print` bersih).
- **Tabel Data Master Lengkap:** Pencarian & filter terpadu, header sticky, tinggi baris lega `56px`, koordinat `tabular-nums`, dan tombol aksi **Peta** & **Rute** di setiap baris, dilengkapi 3 kartu Metadata & Sumber Data.

---

## Panduan Penggunaan Fitur Analisis & Export

### 1. Cara Menggunakan Analisis Buffer (1, 3, & 5 km)
1. Buka tab **Analisis GIS** di sidebar kiri (atau klik tombol **Analisis Buffer** langsung dari popup peta / Panel Detail Objek).
2. Pilih titik pusat melalui salah satu dari 3 cara:
   - Pilih objek dari dropdown **Pilih Titik Pusat**, atau
   - Klik **Klik Titik Bebas di Peta** lalu klik lokasi mana saja di Pulau Siau, Tagulandang, Biaro, atau Makalehi.
3. Pilih radius **1 km**, **3 km**, atau **5 km**, lalu klik **Jalankan Buffer**.
4. Peta akan otomatis menyorot lingkaran buffer; klik item mana saja pada daftar hasil (terurut dari terdekat ke terjauh) untuk *flyTo* dan membuka popup marker. Klik **Hapus Buffer** untuk membersihkan layer.

### 2. Cara Menggunakan Analisis Jarak Terdekat & Rute
1. Pada tab **Analisis GIS**, gulir ke kartu **Analisis Jarak Terdekat**.
2. Pilih sumber titik asal:
   - Klik **Dari Lokasi Saya (GPS)** untuk memakai posisi perangkat Anda, atau
   - Klik **Pilih Titik Referensi di Peta** lalu klik lokasi mana saja di kepulauan Sitaro (ideal saat menguji dari luar wilayah Sitaro).
3. Aplikasi menampilkan **Top 3 Sekolah Terdekat** dan **Top 3 Destinasi Wisata Terdekat**, lengkap dengan garis biru/oranye ke lokasi #1, jarak lurus, estimasi waktu darat (~30 km/jam), penanda rute penyeberangan apabila jarak > 15 km, dan tautan **Buka Rute Google Maps**.
4. Klik **Bersihkan Analisis** untuk menghapus marker asal dan garis rute.

### 3. Cara Export Laporan (Excel, CSV, PDF & Print)
1. Di bagian bawah sidebar, pilih cakupan data ekspor: **Filter Aktif** atau **Semua (100)**.
2. Klik **Excel** untuk mengunduh file `WebGIS_Sitaro_YYYY-MM-DD.xlsx` berisi 2 sheet (`Data_Objek` & `Ringkasan_Kecamatan`).
3. Klik **CSV** untuk mengunduh file `.csv` UTF-8 BOM.
4. Klik **PDF** untuk mengunduh langsung peta A4 Landscape (`html2canvas` + `jsPDF`; otomatis beralih ke dialog Simpan PDF browser bila tile terkena pembatasan CORS) atau klik **Print** untuk mencetak langsung dengan tata letak bersih.

---

## Struktur Folder & Modul

```text
WebGis_Sekolah_Pariwisata/
├── index.html                  # Struktur antarmuka utama & pemuatan CDN
├── README.md                   # Dokumentasi proyek
├── css/
│   └── style.css               # Styling split-screen, tema Light/Dark, detail drawer, modal, mobile & print
├── data/
│   ├── Sekolah_Pariwisata.geojson   # 100 fitur titik Sekolah & Pariwisata
│   ├── Batas_Kecamatan.geojson      # 10 fitur poligon batas kecamatan (RBI BIG)
│   └── Batas_Kabupaten.geojson      # 1 fitur multipoligon batas kabupaten (RBI BIG)
└── js/
    ├── config.js               # Koordinat pusat Sitaro, palet warna, URL basemap, normalisasi kecamatan
    ├── map-core.js             # Inisialisasi Leaflet (preferCanvas), basemap, cluster, popup anti-XSS, geolocation, fullscreen
    ├── dashboard.js            # Kartu statistik interaktif, grafik Chart.js, tabel ranking kecamatan
    ├── gis-analysis.js         # Choropleth kecamatan, buffer 1/3/5 km, dan analisis jarak terdekat (Turf.js)
    ├── export.js               # Export Excel (.xlsx), CSV (.csv), dan cetak/simpan PDF
    └── main.js                 # Entry point, validasi/normalisasi GeoJSON, state filter, detail panel, modal & dark mode
```

---

## Skema Atribut GeoJSON

### 1. `data/Sekolah_Pariwisata.geojson` (`Point`, 100 fitur)
| Atribut | Tipe | Deskripsi |
|---|---|---|
| `ID` | String | Pengenal unik objek (contoh: `S001`, `W001`) |
| `NAMA_OBJEK` | String | Nama fasilitas sekolah atau destinasi wisata |
| `KATEGORI` | String | Kategori utama: `"Sekolah"` atau `"Pariwisata"` |
| `SUB_KAT` | String | Subkategori (`SD`, `SMP`, `SMA`, `SMK`, `TK`, `Perguruan Tinggi`, `Wisata Alam`, dll.) |
| `ALAMAT` | String | Alamat lengkap objek |
| `DESA_KEL` | String | Nama desa atau kelurahan |
| `KECAMATAN` | String | Nama kecamatan (dinormalkan saat runtime bila berupa singkatan seperti `Sitimsel`) |
| `KABUPATEN` | String | Nama kabupaten (`Siau Tagulandang Biaro`) |
| `Latitude` / `Longitude` | Number | Koordinat geografis dalam WGS 1984 (`EPSG:4326`) |
| `Sumber` | String | Sumber pencatatan koordinat (contoh: `Google Maps`) |
| `TAHUN` | Number | Tahun pemutakhiran data (`2026`) |
| `KETERANGAN` | String | Catatan tambahan objek (opsional) |
| `FOTO_URL` | String | URL foto lokasi; bila kosong menampilkan banner ilustrasi *fallback* |
| `WEBSITE` | String | Tautan situs web resmi objek (opsional) |

### 2. `data/Batas_Kecamatan.geojson` (`Polygon` / `MultiPolygon`, 10 fitur)
- Atribut utama: `NAMOBJ` (nama kecamatan), `WADMKK` (nama kabupaten), `WADMPR` (`Sulawesi Utara`), `SHAPE_Leng`, `SHAPE_Area`.

### 3. `data/Batas_Kabupaten.geojson` (`MultiPolygon`, 1 fitur)
- Atribut utama: `NAMOBJ` / `WADMKK` (`Kepulauan Siau Tagulandang Biaro`), `WADMPR` (`Sulawesi Utara`).

---

## Cara Menjalankan Secara Lokal

Karena aplikasi menggunakan **ES Modules (`type="module"`)** dan **`fetch()`** untuk membaca file GeoJSON, halaman **harus dijalankan melalui HTTP server lokal** (bukan dibuka langsung via `file://`).

### Opsi 1 — VS Code Live Server (Direkomendasikan)
1. Buka folder `WebGis_Sekolah_Pariwisata` di Visual Studio Code.
2. Pasang ekstensi **Live Server** (*Ritwick Dey*).
3. Klik kanan pada `index.html` → pilih **Open with Live Server**.

### Opsi 2 — Menggunakan Node.js atau Python
```bash
# Menggunakan npx serve (Node.js)
npx serve .

# Atau menggunakan Python 3
python -m http.server 8000
```
Lalu buka alamat lokal yang muncul (misal `http://localhost:3000` atau `http://localhost:8000`) di browser.

---

## Panduan Deployment ke GitHub Pages

1. Buat repositori baru di GitHub, lalu unggah seluruh isi folder proyek (pastikan `index.html`, folder `css/`, `js/`, dan `data/` berada di root repositori).
2. Perhatikan penamaan berkas di folder `data/` bersifat *case-sensitive* di GitHub Pages (`Sekolah_Pariwisata.geojson`, `Batas_Kecamatan.geojson`, `Batas_Kabupaten.geojson` — aplikasi sudah menggunakan nama persis tersebut serta memiliki *fallback* huruf kecil).
3. Masuk ke menu **Settings** → **Pages** pada repositori GitHub Anda.
4. Pada bagian **Build and deployment**, pilih Source: **Deploy from a branch**, lalu pilih branch `main` dan folder `/ (root)`, kemudian klik **Save**.
5. Tunggu 1–2 menit hingga tautan publik (`https://<username>.github.io/<nama-repo>/`) aktif dan siap diakses.

---

## Teknologi & Pustaka CDN

- [Leaflet 1.9.4](https://leafletjs.com/) — Mesin peta interaktif (dengan renderer `preferCanvas: true`)
- [Leaflet.markercluster 1.5.3](https://github.com/Leaflet/Leaflet.markercluster) — Pengelompokan marker dinamis
- [Turf.js v7](https://turfjs.org/) — Analisis spasial client-side (choropleth, buffer, jarak terdekat)
- [Chart.js](https://www.chartjs.org/) — Grafik statistik interaktif
- [SheetJS (`xlsx-0.20.3`)](https://sheetjs.com/) — Export laporan Excel 2-sheet & CSV UTF-8 BOM
- [html2canvas](https://html2canvas.hertzen.com/) & [jsPDF](https://github.com/parallax/jsPDF) — Download peta PDF (A4 Landscape) dengan fallback cetak browser
- [Lucide Icons](https://lucide.dev/) — Set ikon vektor modern

---

## Kontributor

- **Avrinanda Indriani Betah** — Kontributor WebGIS Sekolah & Pariwisata Kabupaten Kepulauan Siau Tagulandang Biaro (Sitaro)
