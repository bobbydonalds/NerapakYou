# NerapakYou

Versi awal aplikasi antar barang untuk uji coba lokal. Dibutuhkan Node.js 24 atau lebih baru.

```powershell
git clone https://github.com/bobbydonalds/NerapakYou.git
cd NerapakYou
npm.cmd ci
npm.cmd start
```

Buka portal sesuai peran Anda. Data akun, pesanan, sesi, dan tarif tersimpan di `data/app.sqlite`.

- [Pemesan](http://127.0.0.1:3000/)
- [Admin](http://127.0.0.1:3000/admin)
- [Kurir](http://127.0.0.1:3000/driver)

Setiap portal hanya menerima akun yang sesuai. Portal pemesan menampilkan menu setelah pengguna mendaftar atau masuk. Sesi ketiga portal terpisah, sehingga keluar dari satu portal tidak mengakhiri sesi di portal lain.

## Membuat akun

- **Pemesan** memilih **Daftar sebagai pemesan** dari halaman login.
- **Admin** dibuat dari terminal dalam folder proyek. Ganti email dan nama pada perintah, lalu simpan kata sandi yang tercetak di terminal.

  ```powershell
  npm.cmd run create-admin -- admin@contoh.id "Admin NerapakYou"
  ```

- **Kurir** dibuat oleh admin melalui menu **Akun kurir**. Isi nomor plat dan jenis motor. Foto kurir opsional dan dapat diganti atau dihapus melalui **Edit**. Setelah masuk di `/driver`, kurir memilih **Sedang offline** pada dasbornya untuk mulai menerima pesanan.

Kata sandi baru harus berisi 8–16 karakter. Pemesan dapat memilih **Ganti kata sandi** di **Akun saya**. Admin dan kurir dapat membuka formulir melalui ikon gembok di bagian atas portal. Masukkan kata sandi saat ini, kata sandi baru, dan konfirmasinya. Setelah berhasil, masuk kembali dengan kata sandi baru di perangkat yang digunakan.

Pesanan versi sebelumnya tetap tersimpan dan bisa dilihat admin. Pesanan itu belum terhubung ke akun pemesan sehingga tidak muncul di akun pemesan baru. Admin dapat menugaskan pesanan lama yang masih menunggu kepada kurir.

## Uji pengantaran

1. Dari **NerapakSend**, isi titik jemput dan tujuan. Tanpa kunci Geoapify, gunakan **Coba rute contoh**, cari salah satu lokasi contoh di Jakarta, atau pilih pin dari peta. Isi data barang dan kontak, lalu pilih **Buat pesanan**. Layar tunggu akan berubah menjadi peta dan kartu kurir saat pesanan diterima.
2. Dari **Dasbor kurir**, terima pesanan. Pada penjemputan, konfirmasikan barang dan uang tunai telah diterima. Konfirmasi ini mencatat nominal sebagai lunas.
3. Setelah barang diserahkan, pilih **Selesaikan pengantaran** di **Dasbor kurir**. Pemesan bisa melihat statusnya di **Pesanan saya**.
4. Dari **Manajemen pesanan**, pantau status dan jumlah tunai diterima, tugaskan kurir yang online, atau tangani laporan kendala. Gunakan **Pengaturan tarif** untuk mengubah ongkir pada estimasi berikutnya.

Total NerapakSend dan NerapakRide adalah nilai tertinggi antara tarif minimum dan tarif dasar ditambah jarak dikalikan tarif per kilometer. Total dibulatkan ke atas ke kelipatan Rp500. Konfirmasi menyimpan nominal yang ditampilkan. Estimasi berlaku 10 menit.

## Pesan ojek dengan NerapakRide

1. Dari beranda pemesan, buka **NerapakRide**. Pilih titik jemput dan tujuan, periksa kontak penumpang dan tarif, lalu pilih **Pesan ojek** untuk membuka layar tunggu.
2. Pengemudi online menerima pesanan dari **Dasbor kurir**. Layar tunggu berubah otomatis menjadi peta rute dan detail pengemudi, dengan tombol telepon dan chat. Setelah penumpang naik, pengemudi memilih **Mulai perjalanan**. Pemesan bisa membuka kembali perjalanan aktif melalui **Pesanan saya**.
3. Saat tiba di tujuan dan pembayaran tunai diterima, pengemudi memilih **Selesaikan perjalanan**. Tindakan ini langsung menyelesaikan pesanan dan mencatat pembayaran.

Untuk NerapakRide, GPS pengemudi aktif otomatis saat pesanan diterima. Setelah pengemudi memilih **Mulai perjalanan**, rute beralih otomatis ke GPS pemesan. Izinkan akses lokasi di browser dan biarkan NerapakYou terbuka di perangkat yang mengirim GPS. Kedua peta berbentuk persegi. Zoom menyesuaikan agar posisi aktif tetap di tengah sementara rute dan titik yang dituju tetap terlihat. Geser atau ubah zoom secara manual untuk menjeda pengikutan, lalu ketuk ikon lokasi untuk mengaktifkannya kembali.

Jika posisi terdeteksi keluar dari jalur, server meminta rute motor baru dari posisi terbaru dengan jeda minimal 10 detik antarpermintaan rute pada tahap yang sama. Garis putus-putus menunjukkan perkiraan langsung saat rute jalan belum tersedia, atau bagian pendek antara pin GPS dan rute jalan. Tarif pesanan tetap mengikuti estimasi saat pemesanan.

Untuk NerapakSend, GPS kurir aktif otomatis saat pesanan diterima. Peta persegi mengikuti kurir ke titik jemput, lalu ke tujuan setelah penjemputan dikonfirmasi. Gunakan HTTPS, izinkan akses lokasi, dan biarkan portal kurir tetap terbuka. Penanda menghilang jika posisi terakhir sudah berusia 30 detik. Berbagi lokasi berhenti saat tahap pelacakan berakhir atau kurir keluar dari portal.

NerapakRide memakai pengaturan tarif dan sumber rute yang sama dengan NerapakSend. Admin bisa menugaskan pengemudi dan menangani laporan kendala melalui **Manajemen pesanan**.

### Pembatalan pesanan

- Pemesan dapat membatalkan pesanan NerapakRide dan NerapakSend selama masih menunggu. Setelah pesanan diterima, gunakan chat untuk meminta pengemudi membatalkan.
- Pengemudi yang menangani pesanan dapat memilih **Batalkan pesanan** dari detail pesanan dan menambahkan alasan bila diperlukan. Jika barang NerapakSend sudah dijemput, status berubah menjadi **Dalam pengembalian**. Pilih **Konfirmasi pengembalian** setelah barang dikembalikan ke pengirim untuk menutup pesanan sebagai **Dibatalkan**.

## Mengaktifkan rute jalan

Salin `.env.example` ke `.env`, isi `GEOAPIFY_API_KEY` dengan kunci dari [Geoapify](https://www.geoapify.com/pricing/), lalu mulai ulang server. Aplikasi meminta rute motor yang mengutamakan jarak terpendek (`type=short`) dari Geoapify untuk NerapakRide dan NerapakSend. Pencarian alamat juga menggunakan Geoapify. Tanpa kunci, estimasi lokal memakai jarak garis lurus untuk simulasi.

Peta memakai tile [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) secara bawaan. Untuk memakai tile Geoapify, isi `GEOAPIFY_TILE_KEY` dengan kunci terpisah untuk browser dan batasi origin sesuai penggunaan. Jika tile gagal dimuat, peta menampilkan skema berlabel. Jangan gunakan skema untuk menentukan titik pengantaran nyata.

## Akses

Secara bawaan server mendengarkan pada loopback. Pemesan melihat pesanan miliknya. Kurir melihat ringkasan antrean tanpa alamat dan kontak, lalu menerima detail setelah penugasan. Admin melihat seluruh pesanan. Untuk penggunaan melalui proksi HTTPS, atur `NERAPAKYOU_SECURE_COOKIE=1`. Jalankan `npm.cmd test` untuk menguji pembatasan akses tanpa mengubah database aplikasi.

## Web Push untuk pemesan

Dari **Akun saya**, pilih **Aktifkan notifikasi chat** dan setujui permintaan browser. Aktifkan per perangkat. Pemesan menerima notifikasi sistem untuk pesan baru dari kurir yang ditugaskan. Ketika notifikasi diketuk, NerapakYou membuka chat pesanan. Bunyi mengikuti pengaturan perangkat. Pemesan dapat mematikan notifikasi kapan saja dari halaman akun.

Chat dapat dibaca selama tiga hari setelah perjalanan NerapakRide atau pengiriman NerapakSend ditandai **Selesai**. Setelah itu, percakapan hilang dari kedua portal dan server membersihkan pesannya secara otomatis.

Uji lokal dapat menggunakan `http://127.0.0.1:3000` di browser desktop yang mendukung Web Push. Untuk akses dari perangkat lain, tempatkan server di balik HTTPS dan isi `WEB_PUSH_SUBJECT` dengan URL HTTPS situs atau alamat kontak operator berawalan `mailto:`. Server harus tetap berjalan dan bisa menghubungi penyedia push. Di iPhone atau iPad, tambahkan NerapakYou ke Layar Utama sebelum mengaktifkan notifikasi.

Kunci VAPID dan langganan perangkat tersimpan di SQLite. Jika database diganti, perangkat perlu mengaktifkan notifikasi lagi.

### Uji dari HP pada jaringan yang sama

Gunakan IPv4 privat komputer yang terhubung ke router. Komputer boleh tersambung lewat Ethernet dan HP melalui Wi-Fi pada jaringan lokal yang sama.

```powershell
./tools/setup-lan-https.ps1 -IpAddress 192.168.1.50
npm.cmd run start:lan
```

Ganti alamat contoh bila IP komputer berubah. Jika server sudah berjalan, hentikan proses itu dulu sebelum menjalankan `start:lan`. Mode ini melayani alamat HTTPS di port 3443 pada IP yang dipilih dan alamat HTTP loopback untuk komputer. Kedua alamat memakai database yang sama.

Pindahkan **hanya** file publik `NerapakYou-LAN-CA.cer` dari direktori yang tercetak ke HP dan percayai sertifikat uji itu pada perangkat tersebut. Di Android, gunakan menu pemasangan **sertifikat CA**. Di iPhone, pasang profil sertifikat lalu aktifkan **kepercayaan penuh** untuk CA uji di **Pengaturan → Umum → Mengenai → Pengaturan Kepercayaan Sertifikat**. Buka alamat HTTPS yang tercetak. Di iPhone, tambahkan situs ke Layar Utama dan buka dari ikonnya.

Jika HP tidak dapat menjangkau port 3443, periksa aturan masuk Windows Firewall dan pastikan kedua perangkat berada pada subnet yang sama. Batasi aturan masuk ke TCP 3443, IP dan adaptor lokal yang dipakai, serta subnet lokal.

Masuk sebagai pemesan di HP dan pilih **Akun saya → Aktifkan notifikasi chat**. Buat pesanan uji, lalu dari komputer masuk sebagai kurir dan ambil pesanan. Tutup tab pemesan di HP atau keluar dari tampilan aplikasi Layar Utama sambil tetap masuk. Kirim pesan baru dari akun kurir. Periksa notifikasi dan suara pada HP, lalu ketuk notifikasi untuk membuka chat pesanan. Server dan kedua perangkat perlu tetap terhubung ke internet agar penyedia push bisa mengirim notifikasi. Hapus CA uji dari HP setelah pengujian selesai.
