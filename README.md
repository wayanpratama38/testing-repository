# ArvorQuest CBT v2.0

Platform Ujian Berbasis Komputer (Computer-Based Test) untuk sekolah — dibangun dengan React, Vite, Tailwind CSS, dan Supabase.

---

## 🚀 Fitur Utama

### 👨‍🎓 Peserta Didik
- Login & daftar akun
- Join room ujian dengan kode 6 digit (dengan validasi waktu & kedaluwarsa kode)
- Mode ujian **fullscreen** dengan deteksi pelanggaran otomatis
  - Keluar fullscreen → pelanggaran
  - Pindah tab / minimize → pelanggaran
  - 3x pelanggaran → dikeluarkan & diblokir otomatis dari room
- Timer countdown
- Navigasi antar soal bebas
- Tampilkan hasil + kunci jawaban setelah selesai
- Riwayat ujian dengan nilai & grade
- Soal mendukung **LaTeX** (rumus matematika & fisika)
- Soal mendukung **gambar** (upload / Google Drive URL)

### 👩‍🏫 Guru
- Dashboard manajemen soal (CRUD)
- **Import soal** dari Excel (.xlsx/.xls), Word (.docx), CSV, dan JSON
- Template download untuk setiap format import
- Upload gambar soal ke Supabase Storage
- **Paket Soal**: kelompokkan soal ke dalam paket, assign ke room tertentu
- Bulk select & bulk delete soal
- Bulk assign soal ke paket
- Buat & kelola room ujian (kode 6 digit, batas waktu, start/end time, acak soal)
- Generate ulang kode room (berlaku 20 menit, ada riwayat log)
- Toggle aktif/nonaktif room
- Lihat hasil & nilai peserta per room
- **Export hasil ke Excel**: rekap nilai + detail jawaban per soal + statistik distribusi
- Statistik distribusi nilai per room (bar chart & donut chart)
- Live monitoring peserta yang sedang ujian

### 🧑‍💼 Pengawas
- Panel khusus role pengawas (terpisah dari guru)
- Kelola room ujian (toggle aktif/nonaktif, generate ulang kode)
- **Live Monitor**: pantau peserta sedang ujian secara realtime
  - Filter per kelas & per room
  - Lihat jumlah pelanggaran tiap peserta
  - **Kick peserta** dari sesi ujian (force exit)
- **Absensi**: catat kehadiran siswa per kelas per hari
  - Rekap absensi 7 hari terakhir per kelas
  - Export rekap absensi ke Excel

### 🛡️ Admin
- Panel manajemen pengguna (CRUD akun peserta, guru, pengawas)
- Tambah akun user baru langsung dari panel (tanpa logout)
- Ubah role, kelas, nama, password user
- Bulk delete akun
- Cek password plaintext user (jika disimpan)
- Overview statistik sistem (total user, room, hasil ujian, bank soal)
- Kelola semua room ujian (dari semua guru)
- Lihat & hapus semua bank soal dari semua guru
- Lihat & hapus semua hasil ujian
- Export hasil ujian ke Excel
- **Live Monitor**: pantau semua peserta sedang ujian
  - Filter per kelas & per room
  - Kick peserta dari sesi ujian
- Riwayat generate kode room (audit log)

---

## 📁 Struktur Project

```
arvorquest/
├── src/
│   ├── components/
│   │   ├── admin/         AdminDashboard.jsx
│   │   ├── guru/          GuruDashboard.jsx
│   │   ├── pengawas/      PengawasDashboard.jsx
│   │   ├── quiz/          DashboardPeserta.jsx, QuizPage.jsx
│   │   └── shared/        UI.jsx, Navbar.jsx, LoadingScreen.jsx, LatexRenderer.jsx
│   ├── hooks/             useAuth.jsx, useToast.jsx
│   ├── lib/               supabase.js
│   ├── pages/             AuthPage.jsx, AppPage.jsx
│   ├── utils/             importSoal.js, exportExcel.js, imageUrl.js
│   ├── index.css
│   └── main.jsx
├── public/                Aset publik (logo sekolah, dll)
├── supabase_setup.sql     ← SQL lengkap untuk dijalankan di Supabase
├── .env.example
├── vite.config.js
├── tailwind.config.js
└── package.json
```

---

## 🗄️ Struktur Database

| Tabel | Keterangan |
|-------|-----------|
| `profiles` | Data user (peserta, guru, pengawas, admin) |
| `soal_guru` | Bank soal milik guru |
| `paket_soal` | Pengelompokan soal ke paket |
| `exam_rooms` | Room/sesi ujian |
| `exam_results` | Hasil ujian per peserta per room |
| `exam_sessions` | Sesi aktif untuk live monitoring |
| `room_bans` | Daftar peserta yang diblokir dari room |
| `room_code_logs` | Riwayat generate ulang kode room |
| `absensi` | Catatan absensi harian siswa |

---

## ⚙️ Setup & Instalasi

### 1. Buat Project Supabase
1. Buka [supabase.com](https://supabase.com) → New Project
2. Catat **Project URL** dan **anon/public key** dari Settings > API

### 2. Jalankan SQL
1. Buka Supabase Dashboard → SQL Editor
2. Salin isi file `supabase_setup.sql` dan jalankan seluruhnya
3. Buat bucket storage `soal-images` di Storage (centang **Public**)
4. Aktifkan Realtime untuk tabel `exam_sessions` dan `exam_results` di Dashboard > Database > Replication

### 3. Install & Jalankan

```bash
# Clone atau extract project
cd arvorquest

# Buat file .env
cp .env.example .env
# Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY

# Install dependencies
npm install

# Jalankan development server
npm run dev

# Build untuk production
npm run build
```

### 4. Buat Akun Admin
1. Daftar akun pertama di aplikasi
2. Di SQL Editor Supabase, jalankan:
```sql
UPDATE profiles
SET role = 'admin', name = 'Administrator'
WHERE email = 'email_kamu@domain.com';
```

### 5. Buat Akun Pengawas
Di panel Admin → Pengguna → Tambah Pengguna, pilih role **Pengawas Ujian**.
Atau via SQL:
```sql
UPDATE profiles SET role = 'pengawas' WHERE email = 'pengawas@sekolah.com';
```

---

## 📊 Format Import Soal

### Excel (.xlsx / .xls)
Buat file dengan header kolom berikut:

| question | option_a | option_b | option_c | option_d | option_e | answer | points |
|----------|----------|----------|----------|----------|----------|--------|--------|
| Apa ibukota Indonesia? | Jakarta | Surabaya | Bandung | Medan | Bali | A | 10 |

- Kolom `answer`: isi dengan huruf (A/B/C/D/E) atau teks jawaban lengkap
- Kolom `option_e` dan `points` bersifat opsional

### Word (.docx)
Format tiap soal:
```
1. Apa ibukota Indonesia?
A. Jakarta
B. Surabaya
C. Bandung
D. Medan
Jawaban: A
Poin: 10

2. Soal berikutnya...
```

### JSON
```json
[
  {
    "question": "Apa ibukota Indonesia?",
    "options": ["Jakarta", "Surabaya", "Bandung", "Medan"],
    "answer": "Jakarta",
    "points": 10
  }
]
```

### CSV
Format kolom sama seperti Excel.

> 💡 Gunakan tombol **Download Template** di halaman import untuk mendapatkan file contoh.

---

## 🎨 Tech Stack

| Teknologi | Versi | Kegunaan |
|-----------|-------|---------|
| React | 18 | UI Framework |
| Vite | 5 | Build tool |
| Tailwind CSS | 3 | Utility-first styling |
| Bootstrap | 5.3 | Komponen tambahan |
| Supabase | 2 | Database, Auth, Storage, Realtime |
| Material Symbols Rounded | CDN | Icon set |
| SheetJS (xlsx) | 0.18 | Import/Export Excel |
| ExcelJS | 4 | Export Excel lanjutan |
| mammoth | 1.7 | Import Word (.docx) |
| docx | 8 | Generate template Word |
| file-saver | 2 | Download file |
| KaTeX | CDN | Render LaTeX/rumus |

---

## 🔐 Roles & Akses

| Fitur | Peserta | Guru | Pengawas | Admin |
|-------|---------|------|----------|-------|
| Ikut ujian | ✅ | — | — | — |
| Buat & kelola soal | — | ✅ | — | ✅ |
| Import soal | — | ✅ | — | ✅ |
| Paket soal | — | ✅ | — | — |
| Buat & kelola room | — | ✅ | ✅ | ✅ |
| Lihat hasil ujian | Sendiri | Room-nya | Semua | Semua |
| Hapus hasil ujian | — | — | — | ✅ |
| Export Excel | — | ✅ | ✅ | ✅ |
| Live monitor | — | ✅ | ✅ | ✅ |
| Kick peserta | — | ✅ | ✅ | ✅ |
| Absensi | — | — | ✅ | ✅ |
| Kelola user | — | — | — | ✅ |
| Tambah akun baru | — | — | — | ✅ |

---

## 📱 Responsif
Dioptimalkan untuk:
- Android (Chrome, Firefox)
- iOS (Safari, Chrome)
- Windows/Mac (semua browser modern)
- Tablet

---

## 🐛 Catatan Penting

- **RLS (Row Level Security)** aktif di semua tabel. Pastikan SQL dijalankan lengkap agar setiap role mendapat akses yang benar.
- **Admin delete hasil ujian** membutuhkan policy `exam_results: admin all` (sudah termasuk di `supabase_setup.sql` terbaru). Versi lama hanya punya policy SELECT untuk admin.
- **force_exit** di `exam_sessions` adalah kolom boolean yang diubah oleh admin/pengawas dan dipantau via Realtime oleh client peserta.
- **code_expires_at** di `exam_rooms` — kode join berlaku 20 menit setelah di-generate ulang.
- **plain_password** di `profiles` bersifat opsional dan hanya untuk kemudahan admin sekolah. Tidak disarankan untuk production dengan data sensitif.

---

Dibuat dengan ❤️ untuk pendidikan Indonesia
