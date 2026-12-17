# Migas Program

Aplikasi berbasis browser untuk mengolah dan memvisualisasikan data sumur, meninjau program casing dan kapasitas rig, serta menyusun analisis drilling. Jalankan di komputer lokal dengan Python dan Flask, atau gunakan backend pada VPS.

Antarmuka menggabungkan tabel yang dapat diedit, paste dari Excel, grafik, ekspor gambar, dan file proyek JSON. Menu aplikasi menggunakan campuran bahasa Indonesia dan Inggris.

![Well Trajectory Profile dengan lintasan, casing shoe, dan marker formasi](docs/screenshots/trajectory.png)

*Screenshot memakai survei dan nama formasi contoh untuk memperlihatkan antarmuka.*

## Daftar isi

- [Fitur](#fitur)
- [Mulai menggunakan aplikasi](#mulai-menggunakan-aplikasi)
- [Casing dan survei trajektori](#casing-dan-survei-trajektori)
- [Well Trajectory Profile](#well-trajectory-profile)
- [Konversi MD ↔ TVD](#konversi-md--tvd)
- [Drilling Summary](#drilling-summary)
- [Rig Capacity](#rig-capacity)
- [AI Suggestion](#ai-suggestion)
- [AutoML dan Graph Grabber](#automl-dan-graph-grabber)
- [Penyimpanan proyek](#penyimpanan-proyek)
- [Menjalankan pada VPS](#menjalankan-pada-vps)
- [Pemecahan masalah](#pemecahan-masalah)
- [Struktur proyek](#struktur-proyek)

## Fitur

| Tab | Penggunaan |
| --- | --- |
| **Azimuth** | Grafik polar azimuth dan inklinasi. |
| **Casing** | Program casing/liner, kedalaman shoe, formasi, kurva pore pressure dan fracture gradient, serta survei per sumur. |
| **Well Trajectory Profile** | Penampang vertikal berdasarkan survei, casing shoe, marker formasi, sumbu yang bisa diatur, legenda yang bisa dipindahkan, dan ekspor PNG. |
| **Konversi MD ↔ TVD** | Tabel di dalam Well Trajectory Profile untuk mencari kedalaman dan inklinasi, termasuk input massal dari Excel dan pilihan ekstrapolasi. |
| **Koordinat sumur** | Konversi latitude/longitude dalam decimal atau DMS ke UTM easting/northing, konversi balik, pilihan datum, dan copy hasil ke Excel. |
| **Rig Capacity** | Perhitungan hook load dan drawworks horsepower, hasil per string, serta sensitivitas hoisting speed. |
| **Drilling** | Grafik day versus depth, beberapa sumur, kategori masalah, serta casing dan formasi tertaut. |
| **Boxplot** | Visualisasi persebaran properti dari kolom data. |
| **AI** | Ringkasan sumur, usulan casing, dan usulan lumpur dengan konteks data proyek. |
| **AutoML** | Pelatihan model dari CSV serta prediksi menggunakan model tersimpan. |
| **Graph Grabber** | Digitasi titik dari gambar grafik dan ekspor koordinat ke CSV. |

## Mulai menggunakan aplikasi

### Windows

Siapkan Python yang tersedia melalui perintah `py` atau `python`, browser modern, dan koneksi internet untuk pemasangan dependensi pertama. Paket AutoML memiliki kebutuhan versi Python sendiri. Skrip pemasangan memilih versi AutoML-Alex berdasarkan interpreter yang digunakan.

1. Unduh ZIP repo melalui **Code → Download ZIP**, lalu ekstrak. Atau clone repo.

   ```bash
   git clone https://github.com/labiibalhuda/Migas-Program.git
   cd Migas-Program
   ```

2. Jalankan `Install_Or_Update.bat`. Skrip membuat lingkungan `.venv` di folder aplikasi dan memasang dependensi.
3. Jalankan `Start_Migas.bat`, lalu buka alamat yang ditampilkan.

   ```text
   http://127.0.0.1:5055/
   ```

4. Biarkan proses server tetap berjalan selama aplikasi digunakan.
5. Untuk penggunaan lokal, kosongkan **API base URL** di **Pengaturan** agar permintaan mengikuti server lokal.

**Menjalankan lingkungan yang sudah terpasang**

Versi `Start_Migas.bat` di repo ini memeriksa dan memasang paket saat dijalankan. Jika dependensi sudah lengkap, server dapat dijalankan langsung dari PowerShell.

```powershell
.\.venv\Scripts\python.exe launcher.py
```

Cara ini juga dapat dipakai saat offline setelah dependensi selesai dipasang. Grafik dan pengolahan lokal berjalan dengan dependensi yang tersedia. Permintaan ke penyedia AI eksternal dan server jarak jauh memerlukan koneksi ke layanan tersebut.

### Linux / macOS untuk menjalankan lokal

Buat lingkungan Python, pasang dependensi aplikasi, lalu jalankan launcher.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-portable.txt
python launcher.py
```

Jika pemasangan AutoML gagal, modul grafik dan simpan-buka proyek dapat dijalankan dengan dependensi web dasar.

```bash
python -m pip install flask flask-cors waitress
python launcher.py
```

Kompatibilitas seluruh paket AutoML bergantung pada versi Python dan sistem operasi. Lihat keluaran pemasangan untuk paket yang perlu diperbaiki.

## Casing dan survei trajektori

1. Buka **Casing Setting Depth** dan tambahkan sumur.
2. Isi nama sumur dan program casing/liner.
3. Buka **Survei trajektori** pada sumur tersebut.
4. Tempel data dari Excel atau unggah CSV/Excel dengan kolom **MD**, **Inc**, dan **Azi**.
5. Terapkan survei. Kedalaman akhir dan TVD shoe dihitung dari survei berdasarkan MD.

Contoh survei dalam ft dan derajat, yang dapat disalin ke Excel sebelum ditempel ke aplikasi.

| MD (ft) | Inc (°) | Azi (°) |
| ---: | ---: | ---: |
| 0 | 0 | 90 |
| 500 | 0 | 90 |
| 1000 | 15 | 90 |
| 1600 | 35 | 90 |
| 2400 | 40 | 90 |
| 4000 | 40 | 90 |

MD survei harus dimulai dari 0 dan meningkat pada setiap stasiun. Inklinasi menerima 0–180° dan azimuth 0–360°. File Excel memakai lembar pertama. Gunakan survei yang mencakup MD casing shoe dan marker yang ingin ditampilkan.

Perhitungan koordinat dan interpolasi lintasan menggunakan model **minimum curvature** di [trajectory/survey.js](trajectory/survey.js). Satuan MD untuk survei adalah **ft**, meskipun tampilan kedalaman pada tab lain dapat menggunakan satuan berbeda.

## Well Trajectory Profile

Pilih sumur dari daftar **Sumur dari Casing Setting Depth**. Profil mengikuti survei yang tersimpan pada sumur tersebut.

- **Azimut penampang otomatis** mengikuti arah perpindahan horizontal survei.
- **Tampilkan casing shoe** menambahkan simbol dan label pada MD shoe.
- **Batas sumbu** mengatur X sebagai vertical section dan Y sebagai TVD. Kosongkan nilai untuk memakai batas otomatis.
- **Formasi dari Drilling Summary** memilih sumber formasi yang ingin ditautkan.
- **Formasi / marker manual** menambahkan nama dan MD, dengan gaya solid, dashed, dotted, atau dash-dot. Beberapa marker dapat ditempel dari Excel.
- **Legenda** dapat digeser pada plot.
- **Copy image** dan **Download PNG** menghasilkan gambar profil.
- **Koordinat sumur** membuka konverter koordinat.

TVD bertambah ke bawah pada grafik. Periksa datum dan satuan kedalaman ketika menggabungkan data casing, drilling, dan survei.

### Koordinat sumur

Di **Koordinat sumur**, pilih arah konversi dan datum yang sesuai.

1. Masukkan latitude/longitude dalam decimal atau DMS, atau masukkan koordinat UTM untuk konversi balik.
2. Tinjau zona dan informasi CRS/EPSG yang ditampilkan.
3. Jalankan konversi dan gunakan copy hasil untuk menempelkannya ke Excel.

## Konversi MD ↔ TVD

Tabel konversi berada di bawah grafik **Well Trajectory Profile** dan tersedia ketika sumur terpilih sudah memiliki survei.

![Tabel input MD dan TVD dengan hasil kedalaman serta inklinasi](docs/screenshots/lookup.png)

*Contoh mencakup hasil di dalam survei dan estimasi setelah stasiun terakhir.*

1. Isi **MD input (ft)** atau **TVD input (ft)** pada setiap baris.
2. Untuk banyak kedalaman, salin satu kolom dari Excel, pilih sel awal pada kolom MD atau TVD, lalu paste. Baris bertambah otomatis.
3. Isi satu jenis kedalaman per baris, kemudian klik **Hitung**.
4. Baca tabel hasil **MD**, **TVD**, **Inc**, dan **Keterangan**.

Angka desimal menerima titik maupun koma. Gunakan bentuk yang jelas seperti `1500`, `1500.00`, atau `1.500,00`. Angka seperti `1.500` dapat berarti ribuan atau desimal, sehingga aplikasi meminta penulisan yang lebih jelas.

### Perilaku hasil

| Kondisi | Hasil |
| --- | --- |
| MD berada di dalam survei | TVD dan inklinasi mengikuti lintasan minimum curvature. |
| TVD dilewati lebih dari sekali | Setiap MD yang cocok ditampilkan dalam baris hasil tersendiri. |
| TVD konstan sepanjang interval horizontal | MD ditampilkan sebagai rentang. |
| Nilai berada di luar cakupan dan ekstrapolasi belum diaktifkan | Tabel menampilkan keterangan cakupan. |
| Ekstrapolasi diaktifkan | Estimasi melanjutkan inklinasi stasiun terakhir dan ditandai **Ekstrapolasi**. |
| Bagian terakhir horizontal dan ekstrapolasi diaktifkan | TVD terakhir dapat mewakili MD mulai dari stasiun terakhir dan seterusnya. |

Ekstrapolasi mengasumsikan inklinasi terakhir tetap. Input konversi dan opsi ekstrapolasi tersimpan di pengaturan profil sumur dalam file proyek.

## Drilling Summary

![Drilling Summary dengan lintasan day versus depth, formasi, dan kategori masalah](docs/screenshots/drilling.png)

*Screenshot menggunakan data contoh bawaan aplikasi.*

1. Tambahkan sumur atau gunakan **Duplikat** untuk menyalin data sumur aktif.
2. Isi progress drilling berupa day, MD, dan TVD jika tersedia.
3. Tambahkan formasi dan event masalah pada kedalaman terkait.
4. Pilih casing tertaut dan aktifkan tampilan casing/formasi yang diperlukan.
5. Gunakan tampilan satu sumur atau perbandingan untuk meninjau beberapa sumur.

Untuk mengganti kategori beberapa masalah sekaligus, centang baris yang dituju, lalu pilih kategori pada salah satu baris tercentang. Kategori diterapkan ke baris yang dipilih. **Kelola jenis masalah & warna** menyediakan kategori khusus yang disimpan bersama proyek.

Grafik dapat diekspor melalui tombol **PNG**, **JPG**, dan **PDF** pada tab ini.

## Rig Capacity

1. Tempel survei MD (ft), inclination (°), dan azimuth jika tersedia, mulai dari MD 0 hingga TD.
2. Tambahkan string casing/liner, atau ambil shoe MD dari **Casing Setting Depth** dan lengkapi berat nominalnya.
3. Untuk liner, isi overlap terhadap shoe sebelumnya.
4. Periksa berat drill pipe, friction, block weight, overpull, buoyancy, hoisting speed, dan efisiensi yang digunakan.
5. Klik **Hitung kapasitas rig**.
6. Tinjau hook load maksimum, kebutuhan drawworks horsepower, hasil per string, serta sensitivitas kecepatan hoisting.

Tabel laporan dapat diedit dan diekspor melalui kontrol yang tersedia pada laporan. Nilai input, basis perhitungan, serta batas peralatan perlu ditinjau sebelum hasil dipakai untuk keputusan lapangan.

## AI Suggestion

Buka **Pengaturan** untuk memilih provider, Base URL/endpoint, Model ID, dan API key. Gunakan **Uji koneksi** sebelum menjalankan analisis dengan data proyek.

AI Suggestion mencakup ringkasan sumur, usulan casing, dan usulan lumpur per seksi. Pada usulan lumpur, pilih target well dari Casing Setting Depth dan pilih sumber formasi yang sesuai. Data drilling, formasi, PP/FG, dan distribusi properti lumpur yang tersedia menjadi konteks analisis.

Hasil usulan lumpur dapat ditinjau sebagai laporan dan disalin atau diunduh sebagai gambar melalui kontrol hasil. Mode **Demo** memakai hasil lokal untuk mencoba alur aplikasi.

API key, endpoint, dan model mengikuti penyedia yang dipilih. Bila respons menyebut quota, billing, atau akses model, periksa layanan penyedia tersebut. Ketika meminta bantuan, sertakan pesan error dan nama model sambil menyembunyikan API key.

## AutoML dan Graph Grabber

### AutoML

1. Unggah CSV untuk pelatihan.
2. Pilih target Y dan fitur X, lalu lengkapi pilihan pelatihan.
3. Jalankan training dan tinjau progress, log, serta skor evaluasi.
4. Gunakan model tersimpan untuk prediksi.

**Predict from CSV** memproses baris satu per satu dengan laporan progress. Jika suatu baris gagal, pesan menunjukkan nomor baris untuk membantu pemeriksaan data. Pastikan nama kolom, tipe data, dan model yang digunakan cocok dengan proses training.

### Graph Grabber

1. Unggah gambar grafik.
2. Masukkan nilai referensi X1, X2, Y1, dan Y2.
3. Klik posisi pada gambar dalam urutan **X1 → X2 → Y1 → Y2**.
4. Gunakan mouse wheel atau slider untuk zoom dan drag untuk menggeser gambar.
5. Klik titik kurva yang ingin didigitasi, lalu periksa tabel X/Y.
6. Unduh CSV hasil.

Kontrol mendukung mouse dan sentuhan. Ketepatan titik dipengaruhi kualitas gambar serta penempatan titik kalibrasi.

## Penyimpanan proyek

| Cara | Penggunaan |
| --- | --- |
| **Simpan / Buka** di bagian atas | Unduh proyek JSON dan buka kembali file yang disimpan. |
| **Folder → simpan ke perangkat** | Ekspor proyek melalui pengelola penyimpanan. |
| **Folder → server/lokal** | Simpan dan muat JSON melalui API Migas yang dipilih di Pengaturan. |
| Penyimpanan browser pada modul | Membantu memulihkan pekerjaan pada browser dan alamat aplikasi yang sama. |

Gunakan file JSON untuk memindahkan atau mencadangkan proyek. Browser storage mengikuti profil browser dan alamat aplikasi. Perubahan alamat atau penghapusan data situs dapat memengaruhi pemulihannya.

Survei MD/Inc/Azi disimpan sebagai data di proyek, sehingga file survei asal dapat dimuat kembali melalui JSON bersama sumurnya. Data konversi MD–TVD berada di pengaturan profil sumur.

Jalur **Folder** menyertakan snapshot tambahan seperti Rig Capacity dan AutoML. Gunakan jalur ini saat membutuhkan konfigurasi modul tersebut dalam satu file proyek.

Folder data default launcher adalah `migas_data/` di samping aplikasi.

| Folder | Isi |
| --- | --- |
| `migas_data/savefile/` | Proyek JSON yang disimpan melalui backend. |
| `migas_data/ml_model/` | Model yang disimpan backend. |
| `migas_data/jobs/` | Berkas pekerjaan analisis. |
| `migas_data/uploads/` | Berkas masukan backend. |

Lokasi dapat diatur melalui pengaturan folder lokal atau variabel lingkungan backend. Lihat [server/config.py](server/config.py) untuk pilihan yang tersedia.

## Menjalankan pada VPS

Backend Flask menyediakan simpan-buka proyek, proxy AI, serta layanan AutoML. Panduan setup server, Nginx, izin folder, dan koneksi API tersedia di [SETUP_VPS.md](SETUP_VPS.md).

Komponen terkait deployment tersedia di `scripts/`. Periksa path, host, port, dan API token sesuai lingkungan sebelum menjalankan skrip setup.

## Pemecahan masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Python atau `py` tidak dikenali | Pasang Python dan pastikan interpreter bisa dijalankan dari terminal. |
| Pemasangan AutoML gagal | Periksa kompatibilitas versi Python dan pesan paket yang gagal. Launcher grafik dapat berjalan dengan Flask, Flask-CORS, dan Waitress. |
| Startup mencoba mengunduh paket lagi | Jalankan `.venv\Scripts\python.exe launcher.py` dari folder aplikasi setelah lingkungan selesai dipasang. |
| Browser gagal membuka aplikasi | Periksa keluaran launcher dan buka `http://127.0.0.1:5055/`. Pastikan port tersedia. |
| Fitur terbaru belum terlihat | Refresh halaman dengan Ctrl+F5 dan pastikan server membuka folder aplikasi yang sudah diperbarui. |
| Profil sumur kosong | Pilih sumur yang memiliki survei valid. Pastikan MD meningkat dari 0. |
| Konversi MD–TVD belum tersedia | Tabel konversi memerlukan survei pada sumur profil yang dipilih. |
| Satu TVD menghasilkan beberapa MD | Tinjau semua hasil. Lintasan dapat naik kembali atau memiliki bagian horizontal. |
| Marker atau casing shoe tidak tampil | Periksa bahwa MD berada dalam cakupan survei dan casing/marker diaktifkan. |
| Save/load menghasilkan Failed to fetch | Periksa apakah backend berjalan, API base URL benar, dan token sesuai. |
| Copy image gagal | Coba Download PNG. Dukungan clipboard gambar bergantung pada browser dan konteks halaman. |
| AI mengembalikan error | Tinjau endpoint, Model ID, API key, koneksi, kuota penyedia, dan pesan error yang ditampilkan. |

## Struktur proyek

```text
Migas-Program/
├── migas.html                  # Halaman utama
├── Migas Program.html          # Halaman alternatif
├── launcher.py                 # API lokal dan static file server
├── Start_Migas.bat             # Launcher Windows
├── Install_Or_Update.bat        # Instalasi dependensi Windows
├── requirements-portable.txt   # Dependensi lokal
├── azimuth/                    # Grafik polar
├── casing/                     # Program casing, PP/FG, dan data sumur
├── trajectory/
│   ├── survey.js               # Model survei dan depth lookup
│   ├── profile.js              # Grafik profil sumur
│   ├── depth-lookup.js          # Tabel konversi MD ↔ TVD
│   └── coordinates.js          # Konverter koordinat
├── rig/                        # Perhitungan kapasitas rig
├── drilling/                   # Drilling Summary
├── boxplot/                    # Box-and-whisker plot
├── ai/                         # Pengaturan provider dan laporan AI
├── automl/                     # Antarmuka training/prediction
├── grabber/                    # Digitasi grafik
├── server/                     # Flask, konfigurasi, dan workers
├── shared/                     # Styles, storage, dan library browser
├── scripts/                    # Setup dan konfigurasi VPS
└── docs/screenshots/            # Screenshot README
```

## Kontribusi dan laporan masalah

Saat melaporkan masalah, sertakan tab yang digunakan, langkah reproduksi, contoh data kecil, hasil yang diharapkan, dan hasil aktual. Tambahkan versi Python jika masalah terkait instalasi atau AutoML. Gunakan contoh data yang boleh dibagikan.

Untuk perubahan kode, jelaskan dampaknya terhadap input lama, simpan-buka proyek, satuan, dan hasil grafik. Sertakan pemeriksaan yang sudah dilakukan.

## Asal proyek dan lisensi

Proyek ini merupakan fork dari [Rayhankamal18/Migas-Program](https://github.com/Rayhankamal18/Migas-Program).

Repo ini belum memuat berkas `LICENSE` tersendiri. Periksa ketentuan lisensi proyek asal dan hak penggunaan komponen pihak ketiga sebelum mendistribusikan ulang.
