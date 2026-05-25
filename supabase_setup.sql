-- ══════════════════════════════════════════════════════════════════════════
-- ArvorQuest CBT — SQL Setup Lengkap untuk Supabase
-- Jalankan semua query ini di SQL Editor Supabase (Settings > SQL Editor)
-- Urutan eksekusi: jalankan dari atas ke bawah secara berurutan
-- ══════════════════════════════════════════════════════════════════════════


-- ─── 1. EXTENSION ────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- Dibutuhkan oleh fungsi crypt() di RPC password


-- ─── 2. FUNGSI HELPER ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- ─── 3. TABEL PROFILES ───────────────────────────────────────────────────
-- Menyimpan data profil pengguna (peserta, guru, pengawas, admin)
CREATE TABLE IF NOT EXISTS profiles (
  id               UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name             TEXT,
  email            TEXT,
  role             TEXT        NOT NULL DEFAULT 'peserta'
                                 CHECK (role IN ('peserta', 'guru', 'pengawas', 'admin')),
  custom_role_name TEXT,                     -- Nama role kustom misal "Wali Kelas"
  kelas            TEXT,                     -- Kelas peserta, misal "X IPA 1"
  nis              TEXT,                     -- Nomor Induk Siswa (untuk peserta)
  avatar_url       TEXT,
  plain_password   TEXT,                     -- Password plaintext (opsional, untuk keperluan admin)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role  ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_kelas ON profiles(kelas);
CREATE INDEX IF NOT EXISTS idx_profiles_nis   ON profiles(nis);

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ─── 4. TABEL PAKET_SOAL ─────────────────────────────────────────────────
-- Pengelompokan soal ke dalam paket oleh guru
CREATE TABLE IF NOT EXISTS paket_soal (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guru_name   TEXT,
  nama        TEXT        NOT NULL,
  deskripsi   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_paket_soal_guru_id ON paket_soal(guru_id);


-- ─── 5. TABEL SOAL_GURU ──────────────────────────────────────────────────
-- Bank soal milik masing-masing guru, bisa dikelompokkan ke paket
CREATE TABLE IF NOT EXISTS soal_guru (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guru_name   TEXT,
  title       TEXT,                                -- Judul soal (opsional, tampil di atas gambar)
  question    TEXT        NOT NULL,
  options     JSONB       NOT NULL DEFAULT '[]',   -- Array string pilihan jawaban
  answer      TEXT        NOT NULL,                -- Teks jawaban yang benar
  points      INTEGER     NOT NULL DEFAULT 10 CHECK (points > 0),
  image_url   TEXT,
  paket_id    UUID        REFERENCES paket_soal(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_soal_guru_guru_id  ON soal_guru(guru_id);
CREATE INDEX IF NOT EXISTS idx_soal_guru_paket_id ON soal_guru(paket_id);

CREATE TRIGGER soal_guru_updated_at
  BEFORE UPDATE ON soal_guru
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ─── 6. TABEL EXAM_ROOMS ─────────────────────────────────────────────────
-- Room / sesi ujian yang dibuat guru
CREATE TABLE IF NOT EXISTS exam_rooms (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT        NOT NULL,
  code              TEXT        UNIQUE NOT NULL,    -- Kode 6 huruf untuk join
  guru_id           UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guru_name         TEXT,
  soal_count        INTEGER     NOT NULL DEFAULT 10,
  time_limit        INTEGER,                        -- Menit. NULL = tanpa batas
  shuffle_questions BOOLEAN     NOT NULL DEFAULT true,
  is_active         BOOLEAN     NOT NULL DEFAULT true,
  start_time        TIMESTAMPTZ,                    -- Waktu mulai ujian (opsional)
  end_time          TIMESTAMPTZ,                    -- Waktu selesai ujian (opsional)
  code_expires_at   TIMESTAMPTZ,                   -- Kedaluwarsa kode join (20 menit sejak generate)
  paket_id          UUID        REFERENCES paket_soal(id) ON DELETE SET NULL,
  paket_name        TEXT,                           -- Cache nama paket (denormalisasi)
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam_rooms_guru_id ON exam_rooms(guru_id);
CREATE INDEX IF NOT EXISTS idx_exam_rooms_code    ON exam_rooms(code);


-- ─── 7. TABEL EXAM_SESSIONS ──────────────────────────────────────────────
-- Sesi ujian aktif (untuk live monitoring oleh guru/pengawas/admin)
CREATE TABLE IF NOT EXISTS exam_sessions (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name   TEXT,
  kelas       TEXT,
  room_id     UUID        NOT NULL REFERENCES exam_rooms(id) ON DELETE CASCADE,
  room_name   TEXT,
  guru_id     UUID,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_ping   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  violations  INTEGER     NOT NULL DEFAULT 0,
  is_active   BOOLEAN     NOT NULL DEFAULT true,
  force_exit  BOOLEAN     NOT NULL DEFAULT false    -- Di-set true oleh admin/pengawas untuk paksa keluar
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_room_id   ON exam_sessions(room_id);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_is_active ON exam_sessions(is_active);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_user_id   ON exam_sessions(user_id);


-- ─── 8. TABEL EXAM_RESULTS ───────────────────────────────────────────────
-- Hasil ujian per peserta per room (satu kali per room)
CREATE TABLE IF NOT EXISTS exam_results (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name      TEXT,
  kelas          TEXT,                              -- Kelas peserta saat ujian
  room_id        UUID        NOT NULL REFERENCES exam_rooms(id) ON DELETE CASCADE,
  score          INTEGER     NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  correct        INTEGER     NOT NULL DEFAULT 0,
  wrong          INTEGER     NOT NULL DEFAULT 0,
  total          INTEGER     NOT NULL DEFAULT 0,
  violations     INTEGER     NOT NULL DEFAULT 0,
  duration       INTEGER,                           -- Durasi dalam detik
  answers_detail JSONB,                             -- Detail per soal: [{question,chosen,correct_answer,is_correct,points}]
  force_exited   BOOLEAN     NOT NULL DEFAULT false, -- True jika keluar paksa (kick/violations/waktu habis)
  completed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, room_id)                         -- Satu peserta satu kali per room
);

CREATE INDEX IF NOT EXISTS idx_exam_results_user_id ON exam_results(user_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_room_id ON exam_results(room_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_kelas   ON exam_results(kelas);


-- ─── 9. TABEL ROOM_BANS ──────────────────────────────────────────────────
-- Peserta yang diblokir dari room tertentu (ban per room)
CREATE TABLE IF NOT EXISTS room_bans (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  room_id         UUID        NOT NULL REFERENCES exam_rooms(id) ON DELETE CASCADE,
  reason          TEXT,                                 -- 'violations' | 'kicked'
  kicked_by_name  TEXT,                                 -- Nama admin/pengawas yang kick
  kicked_by_role  TEXT,                                 -- Role yang kick: 'admin' | 'pengawas'
  banned_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, room_id)
);

CREATE INDEX IF NOT EXISTS idx_room_bans_user_room ON room_bans(user_id, room_id);


-- ─── 10. TABEL GLOBAL_BANS ───────────────────────────────────────────────
-- Ban global peserta lintas room — ditampilkan di panel "Log Ban" admin & pengawas
-- reason: 'violations' | 'kicked' | 'absensi'
-- status_kehadiran: NULL | 'alfa' | 'sakit' | 'izin'  (diisi saat reason='absensi')
-- room_id/room_name: diisi saat reason='kicked' (room tempat peserta di-kick)
CREATE TABLE IF NOT EXISTS global_bans (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reason          TEXT        NOT NULL DEFAULT 'violations',
  kicked_by_role  TEXT,
  kicked_by_name  TEXT,
  room_id         UUID        REFERENCES exam_rooms(id) ON DELETE SET NULL,
  room_name       TEXT,
  status_kehadiran TEXT,
  banned_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  banned_until    TIMESTAMPTZ NOT NULL,

  UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_global_bans_user_id      ON global_bans(user_id);
CREATE INDEX IF NOT EXISTS idx_global_bans_banned_until ON global_bans(banned_until);


-- ─── 11. TABEL ROOM_CODE_LOGS ────────────────────────────────────────────
-- Riwayat generate ulang kode room (audit trail)
CREATE TABLE IF NOT EXISTS room_code_logs (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id           UUID        NOT NULL REFERENCES exam_rooms(id) ON DELETE CASCADE,
  room_name         TEXT,
  new_code          TEXT        NOT NULL,
  generated_by_id   UUID,
  generated_by_name TEXT,
  generated_by_role TEXT,                           -- 'admin' | 'pengawas' | 'guru'
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_room_code_logs_room_id ON room_code_logs(room_id);


-- ─── 12. TABEL ABSENSI ───────────────────────────────────────────────────
-- Catatan absensi harian siswa oleh pengawas
CREATE TABLE IF NOT EXISTS absensi (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name        TEXT,
  kelas            TEXT,
  nis              TEXT,
  tanggal          DATE        NOT NULL DEFAULT CURRENT_DATE,
  hadir            BOOLEAN     NOT NULL DEFAULT true,
  status_kehadiran TEXT        NOT NULL DEFAULT 'hadir'  -- 'hadir' | 'alfa' | 'sakit' | 'izin'
                                 CHECK (status_kehadiran IN ('hadir','alfa','sakit','izin')),
  dicatat_oleh     UUID,
  dicatat_nama     TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, tanggal)
);

CREATE INDEX IF NOT EXISTS idx_absensi_kelas_tanggal ON absensi(kelas, tanggal);
CREATE INDEX IF NOT EXISTS idx_absensi_user_id       ON absensi(user_id);


-- ─── 13. TABEL APP_SETTINGS ──────────────────────────────────────────────
-- Pengaturan global aplikasi yang persisten (key-value)
-- Digunakan untuk menyimpan status live monitor agar tetap ON meski admin logout
CREATE TABLE IF NOT EXISTS app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Nilai default
INSERT INTO app_settings (key, value)
  VALUES ('live_monitor_enabled', 'false')
  ON CONFLICT (key) DO NOTHING;


-- ─── 14. FUNGSI AUTO-CREATE PROFILE ──────────────────────────────────────
-- Otomatis buat profil saat user baru mendaftar via Auth
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, email, name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'peserta')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();


-- ─── 15. FUNGSI RPC: ADMIN UPDATE PASSWORD ───────────────────────────────
-- Memungkinkan admin mengupdate password user lain langsung di auth.users
CREATE OR REPLACE FUNCTION admin_update_user_password(
  target_user_id UUID,
  new_password   TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: hanya admin yang dapat menggunakan fungsi ini';
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(new_password, gen_salt('bf'))
  WHERE id = target_user_id;
END;
$$;


-- ─── 16. ROW LEVEL SECURITY (RLS) ────────────────────────────────────────

-- ── profiles ─────────────────────────────────────────────────────────────
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles: read own"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "profiles: update own"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "profiles: insert own"
  ON profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles: admin read all"
  ON profiles FOR SELECT
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin'));

CREATE POLICY "profiles: admin update all"
  ON profiles FOR UPDATE
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin'));

CREATE POLICY "profiles: admin delete"
  ON profiles FOR DELETE
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin'));

-- Pengawas bisa lihat semua profil (untuk absensi & live monitor)
CREATE POLICY "profiles: pengawas read all"
  ON profiles FOR SELECT
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'pengawas'));

-- Guru bisa lihat semua profil (untuk manajemen room & soal)
CREATE POLICY "profiles: guru read all"
  ON profiles FOR SELECT
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'guru'));


-- ── paket_soal ────────────────────────────────────────────────────────────
ALTER TABLE paket_soal ENABLE ROW LEVEL SECURITY;

CREATE POLICY "paket_soal: guru manage own"
  ON paket_soal FOR ALL
  USING (auth.uid() = guru_id);

CREATE POLICY "paket_soal: authenticated read"
  ON paket_soal FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "paket_soal: admin all"
  ON paket_soal FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));


-- ── soal_guru ─────────────────────────────────────────────────────────────
ALTER TABLE soal_guru ENABLE ROW LEVEL SECURITY;

CREATE POLICY "soal_guru: guru manage own"
  ON soal_guru FOR ALL
  USING (auth.uid() = guru_id);

CREATE POLICY "soal_guru: authenticated read"
  ON soal_guru FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "soal_guru: admin all"
  ON soal_guru FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));


-- ── exam_rooms ────────────────────────────────────────────────────────────
ALTER TABLE exam_rooms ENABLE ROW LEVEL SECURITY;

CREATE POLICY "exam_rooms: guru manage own"
  ON exam_rooms FOR ALL
  USING (auth.uid() = guru_id);

CREATE POLICY "exam_rooms: authenticated read"
  ON exam_rooms FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "exam_rooms: admin all"
  ON exam_rooms FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- Pengawas bisa baca & update room (toggle aktif, regen kode)
CREATE POLICY "exam_rooms: pengawas manage"
  ON exam_rooms FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pengawas'));


-- ── exam_sessions ─────────────────────────────────────────────────────────
ALTER TABLE exam_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "exam_sessions: user manage own"
  ON exam_sessions FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "exam_sessions: guru read own rooms"
  ON exam_sessions FOR SELECT
  USING (EXISTS (SELECT 1 FROM exam_rooms WHERE id = exam_sessions.room_id AND guru_id = auth.uid()));

CREATE POLICY "exam_sessions: admin all"
  ON exam_sessions FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

CREATE POLICY "exam_sessions: pengawas all"
  ON exam_sessions FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pengawas'));


-- ── exam_results ──────────────────────────────────────────────────────────
ALTER TABLE exam_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "exam_results: user manage own"
  ON exam_results FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "exam_results: guru read own rooms"
  ON exam_results FOR SELECT
  USING (EXISTS (SELECT 1 FROM exam_rooms WHERE id = exam_results.room_id AND guru_id = auth.uid()));

-- Admin full access termasuk DELETE
CREATE POLICY "exam_results: admin all"
  ON exam_results FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

CREATE POLICY "exam_results: pengawas read all"
  ON exam_results FOR SELECT
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pengawas'));


-- ── room_bans ─────────────────────────────────────────────────────────────
ALTER TABLE room_bans ENABLE ROW LEVEL SECURITY;

-- Peserta bisa baca ban milik sendiri (untuk cek saat join room)
CREATE POLICY "room_bans: user read own"
  ON room_bans FOR SELECT
  USING (auth.uid() = user_id);

-- Peserta bisa insert ban sendiri (saat force exit karena pelanggaran)
CREATE POLICY "room_bans: user insert own"
  ON room_bans FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "room_bans: guru manage own rooms"
  ON room_bans FOR ALL
  USING (EXISTS (SELECT 1 FROM exam_rooms WHERE id = room_bans.room_id AND guru_id = auth.uid()));

CREATE POLICY "room_bans: admin all"
  ON room_bans FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

CREATE POLICY "room_bans: pengawas all"
  ON room_bans FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pengawas'));


-- ── global_bans ───────────────────────────────────────────────────────────
ALTER TABLE global_bans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "global_bans: admin all"
  ON global_bans FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

CREATE POLICY "global_bans: pengawas all"
  ON global_bans FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pengawas'));

CREATE POLICY "global_bans: guru manage"
  ON global_bans FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'guru'));

-- Peserta bisa baca ban dirinya sendiri (pesan blokir di DashboardPeserta)
CREATE POLICY "global_bans: user read own"
  ON global_bans FOR SELECT
  USING (auth.uid() = user_id);

-- Peserta bisa insert ban sendiri (trigger violations di QuizPage)
CREATE POLICY "global_bans: user insert own"
  ON global_bans FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Peserta bisa update ban sendiri (upsert dari QuizPage)
CREATE POLICY "global_bans: user update own"
  ON global_bans FOR UPDATE
  USING (auth.uid() = user_id);


-- ── room_code_logs ────────────────────────────────────────────────────────
ALTER TABLE room_code_logs ENABLE ROW LEVEL SECURITY;

-- Guru lihat log room miliknya sendiri
CREATE POLICY "room_code_logs: guru read own rooms"
  ON room_code_logs FOR SELECT
  USING (EXISTS (SELECT 1 FROM exam_rooms WHERE id = room_code_logs.room_id AND guru_id = auth.uid()));

-- Semua yang login bisa insert log (guru, pengawas, admin bisa regen kode)
CREATE POLICY "room_code_logs: authenticated insert"
  ON room_code_logs FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "room_code_logs: admin all"
  ON room_code_logs FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

CREATE POLICY "room_code_logs: pengawas all"
  ON room_code_logs FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pengawas'));


-- ── absensi ───────────────────────────────────────────────────────────────
ALTER TABLE absensi ENABLE ROW LEVEL SECURITY;

CREATE POLICY "absensi: user read own"
  ON absensi FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "absensi: pengawas manage all"
  ON absensi FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('pengawas', 'admin')));


-- ── app_settings ──────────────────────────────────────────────────────────
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- Admin: read & write
CREATE POLICY "app_settings: admin all"
  ON app_settings FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- Semua user yang login: boleh baca
CREATE POLICY "app_settings: authenticated read"
  ON app_settings FOR SELECT
  TO authenticated
  USING (true);


-- ─── 17. REALTIME ─────────────────────────────────────────────────────────
-- Aktifkan Realtime untuk live monitoring peserta & hasil ujian
ALTER PUBLICATION supabase_realtime ADD TABLE exam_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE exam_results;
ALTER PUBLICATION supabase_realtime ADD TABLE global_bans;


-- ─── 18. STORAGE BUCKET ───────────────────────────────────────────────────
-- Buat bucket "soal-images" di Supabase Dashboard > Storage
-- Centang "Public bucket" agar gambar soal bisa diakses tanpa autentikasi
--
-- Setelah bucket dibuat, uncomment dan jalankan policy berikut:

/*
CREATE POLICY "soal-images: guru & admin upload"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'soal-images'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('guru', 'admin'))
  );

CREATE POLICY "soal-images: public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'soal-images');

CREATE POLICY "soal-images: guru delete own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'soal-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "soal-images: admin delete all"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'soal-images'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );
*/


-- ─── 19. DATA AWAL: AKUN ADMIN ────────────────────────────────────────────
-- Setelah mendaftar akun pertama, uncomment dan jalankan ini:
/*
UPDATE profiles
SET role = 'admin', name = 'Administrator'
WHERE email = 'admin@emailkamu.com';
*/


-- ─── 20. UPGRADE DARI VERSI LAMA ─────────────────────────────────────────
-- Jalankan bagian ini jika database sudah ada dan perlu di-migrate:
/*
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS nis              TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS kelas            TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS plain_password   TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_url       TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS custom_role_name TEXT;
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('peserta', 'guru', 'pengawas', 'admin'));

ALTER TABLE soal_guru ADD COLUMN IF NOT EXISTS paket_id   UUID;
ALTER TABLE soal_guru ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE soal_guru ADD COLUMN IF NOT EXISTS title      TEXT;

ALTER TABLE exam_rooms ADD COLUMN IF NOT EXISTS start_time      TIMESTAMPTZ;
ALTER TABLE exam_rooms ADD COLUMN IF NOT EXISTS end_time        TIMESTAMPTZ;
ALTER TABLE exam_rooms ADD COLUMN IF NOT EXISTS code_expires_at TIMESTAMPTZ;
ALTER TABLE exam_rooms ADD COLUMN IF NOT EXISTS paket_id        UUID;
ALTER TABLE exam_rooms ADD COLUMN IF NOT EXISTS paket_name      TEXT;

ALTER TABLE exam_results ADD COLUMN IF NOT EXISTS answers_detail JSONB;
ALTER TABLE exam_results ADD COLUMN IF NOT EXISTS kelas          TEXT;
ALTER TABLE exam_results ADD COLUMN IF NOT EXISTS force_exited   BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS force_exit BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS kelas      TEXT;

ALTER TABLE absensi ADD COLUMN IF NOT EXISTS nis              TEXT;
ALTER TABLE absensi ADD COLUMN IF NOT EXISTS status_kehadiran TEXT DEFAULT 'hadir';
ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS kicked_by_role TEXT;
ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS kicked_by_name TEXT;
ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS room_id UUID REFERENCES exam_rooms(id) ON DELETE SET NULL;
ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS room_name TEXT;
ALTER TABLE global_bans ADD COLUMN IF NOT EXISTS status_kehadiran TEXT;

ALTER TABLE room_bans ADD COLUMN IF NOT EXISTS kicked_by_name TEXT;
ALTER TABLE room_bans ADD COLUMN IF NOT EXISTS kicked_by_role TEXT;
*/


-- ══════════════════════════════════════════════════════════════════════════
-- SELESAI! Checklist langkah selanjutnya:
-- ──────────────────────────────────────────────────────────────────────────
-- [ ] 1. Buat Storage bucket "soal-images" di Dashboard > Storage
--        → Centang "Public bucket"
--        → Jalankan storage policy di bagian 18 (uncomment dulu)
-- [ ] 2. Aktifkan Realtime di Dashboard > Database > Replication
--        → Centang tabel: exam_sessions, exam_results, global_bans
-- [ ] 3. Daftar akun pertama, lalu jalankan UPDATE profiles (bagian 19)
--        untuk menjadikannya admin
-- [ ] 4. Salin Project URL dan anon key ke file .env:
--        VITE_SUPABASE_URL=https://xxx.supabase.co
--        VITE_SUPABASE_ANON_KEY=eyJ...
-- ══════════════════════════════════════════════════════════════════════════
