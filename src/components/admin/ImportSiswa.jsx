import { useState, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { Btn, Icon, Modal } from '../shared/UI'

// Format kelas: "XA" → "X A", "XIB" → "XI B", "XIIC" → "XII C"
function formatKelas(raw) {
  if (!raw) return ''
  return raw.trim()
    .replace(/^(XII)([A-Z])$/i,  (_, r, h) => `${r.toUpperCase()} ${h.toUpperCase()}`)
    .replace(/^(XI)([A-Z])$/i,   (_, r, h) => `${r.toUpperCase()} ${h.toUpperCase()}`)
    .replace(/^(X)([A-Z])$/i,    (_, r, h) => `${r.toUpperCase()} ${h.toUpperCase()}`)
}
function parseSheet(XLSX, sheet) {
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false })
  const siswa = []
  let kelasLabel = ''

  for (const row of rows) {
    const firstCell = String(row[0] || '').trim()
    if (firstCell.toLowerCase().includes('kelas :')) {
      kelasLabel = firstCell.replace(/kelas\s*:\s*/i, '').trim()
    }

    const nama    = String(row[1] || '').trim()
    const nipdRaw = String(row[2] || '').trim()

    if (!nama || nama === 'Nama' || !nipdRaw || nipdRaw === 'NIPD') continue
    if (!/^\d+$/.test(nipdRaw)) continue

    const nipdPadded = nipdRaw.padStart(6, '0')
    const kelasCell  = String(row[14] || '').trim()
    const kelasRaw   = kelasCell && kelasCell !== 'Rombel Saat Ini' ? kelasCell : kelasLabel
    const kelas      = formatKelas(kelasRaw) || kelasRaw

    siswa.push({ nama: nama.toUpperCase(), nipd: nipdPadded, kelas })
  }
  return siswa
}

function parseExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = async e => {
      try {
        const XLSX = await import('xlsx')   // ← lazy, hanya load saat dipakai
        const wb   = XLSX.read(e.target.result, { type: 'array' })
        let all    = []
        for (const sheetName of wb.SheetNames) {
          if (sheetName === 'Daftar Peserta Didik') continue
          all = all.concat(parseSheet(XLSX, wb.Sheets[sheetName]))
        }
        resolve(all)
      } catch (err) { reject(err) }
    }
    reader.onerror = reject
    reader.readAsArrayBuffer(file)
  })
}

// ── Komponen utama ────────────────────────────────────────────────────────────
export default function ImportSiswa({ onDone }) {
  const [open, setOpen]         = useState(false)
  const [preview, setPreview]   = useState([])   // parsed siswa
  const [fileName, setFileName] = useState('')
  const [importing, setImporting] = useState(false)
  const [progress, setProgress]   = useState({ done: 0, total: 0, errors: [] })
  const [done, setDone]           = useState(false)
  const fileRef = useRef()

  function reset() {
    setPreview([]); setFileName(''); setImporting(false)
    setProgress({ done: 0, total: 0, errors: [] }); setDone(false)
  }

  async function handleFile(e) {
    const file = e.target.files[0]
    if (!file) return
    setFileName(file.name)
    setDone(false)
    try {
      const siswa = await parseExcel(file)
      setPreview(siswa)
    } catch (err) {
      alert('Gagal membaca file: ' + err.message)
    }
    e.target.value = ''
  }

  async function handleImport() {
    if (!preview.length) return
    setImporting(true)
    setDone(false)
    const errors = []
    let done = 0

    const { createClient } = await import('@supabase/supabase-js')
    const supabaseUrl = supabase.supabaseUrl
    const supabaseKey = supabase.supabaseKey

    for (const s of preview) {
      try {
        // Email unik: nipd@siswa.arvorquest.com
        const email    = `${s.nipd}@siswa.arvorquest.com`
        const password = s.nipd   // password = NIPD
        const name     = s.nama   // sudah CAPSLOCK dari parseSheet

        // Cek apakah NIPD sudah terdaftar
        const { data: existing } = await supabase
          .from('profiles').select('id, name').eq('nis', s.nipd).maybeSingle()

        if (existing) {
          // Nama sama → akun sudah ada, lewati diam-diam
          if (existing.name?.toUpperCase() === s.nama) {
            done++
            setProgress({ done, total: preview.length, errors: [...errors] })
            continue
          }
          // Nama berbeda → NIPD benar-benar dipakai orang lain, tampilkan log
          errors.push(`${s.nama} (NIPD: ${s.nipd}) — NIPD sudah dipakai oleh "${existing.name}"`)
          done++
          setProgress({ done, total: preview.length, errors: [...errors] })
          continue
        }

        // Buat akun via tempClient agar sesi admin tidak terganggu
        const tempClient = createClient(supabaseUrl, supabaseKey, {
          auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
        })

        const { data, error } = await tempClient.auth.signUp({
          email, password,
          options: { data: { name, role: 'peserta' } }
        })

        if (error) {
          // Jika email sudah ada di Auth tapi profil belum → coba upsert profil saja
          if (error.message?.toLowerCase().includes('already registered') ||
              error.message?.toLowerCase().includes('already been registered')) {
            errors.push(`${s.nama} (${s.nipd}) — email auth sudah ada, profil diperbarui`)
          } else {
            errors.push(`${s.nama} (${s.nipd}) — ${error.message}`)
            done++
            setProgress({ done, total: preview.length, errors: [...errors] })
            continue
          }
        }

        if (data?.user) {
          // Tunggu trigger handle_new_user()
          await new Promise(r => setTimeout(r, 400))

          const { error: upErr } = await supabase.from('profiles').update({
            name, role: 'peserta', kelas: s.kelas || null, nis: s.nipd,
            plain_password: s.nipd,
          }).eq('id', data.user.id)

          if (upErr) {
            await supabase.from('profiles').upsert({
              id: data.user.id, email, name, role: 'peserta',
              kelas: s.kelas || null, nis: s.nipd,
              plain_password: s.nipd,
            }, { onConflict: 'id' })
          }
        }

        done++
        setProgress({ done, total: preview.length, errors: [...errors] })
      } catch (err) {
        errors.push(`${s.nama} — ${err.message}`)
        done++
        setProgress({ done, total: preview.length, errors: [...errors] })
      }
    }

    setImporting(false)
    setDone(true)
    if (onDone) onDone()
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0
  const successCount = progress.done - progress.errors.length

  return (
    <>
      <Btn variant="secondary" onClick={() => { reset(); setOpen(true) }}>
        <Icon name="upload_file" size="sm" />
        Import Excel
      </Btn>

      <Modal open={open} onClose={() => { if (!importing) { reset(); setOpen(false) } }}
        title="Import Akun Siswa dari Excel">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Upload area */}
          {!done && (
            <div
              onClick={() => fileRef.current?.click()}
              style={{
                border: '2px dashed #cbd5e1', borderRadius: 10, padding: '24px 16px',
                textAlign: 'center', cursor: importing ? 'not-allowed' : 'pointer',
                background: '#f8fafc', transition: 'border-color .15s',
              }}
              onMouseEnter={e => !importing && (e.currentTarget.style.borderColor = '#1976d2')}
              onMouseLeave={e => (e.currentTarget.style.borderColor = '#cbd5e1')}
            >
              <span className="material-symbols-rounded" style={{ fontSize: 36, color: '#94a3b8', display: 'block', marginBottom: 8 }}>upload_file</span>
              {fileName
                ? <p style={{ fontWeight: 700, color: '#1e293b', margin: '0 0 4px', fontSize: 14 }}>{fileName}</p>
                : <p style={{ fontWeight: 600, color: '#475569', margin: '0 0 4px', fontSize: 14 }}>Klik untuk pilih file Excel</p>
              }
              <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>Format: .xlsx dari sistem dapodik/emis sekolah</p>
              <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={handleFile}
                style={{ display: 'none' }} disabled={importing} />
            </div>
          )}

          {/* Info format */}
          {!preview.length && !done && (
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '10px 14px', display: 'flex', gap: 8 }}>
              <span className="material-symbols-rounded" style={{ fontSize: 16, color: '#1976d2', flexShrink: 0, marginTop: 1 }}>info</span>
              <div style={{ fontSize: 12, color: '#1e40af', lineHeight: 1.7 }}>
                <strong>Format yang didukung:</strong> File Excel dengan kolom <strong>Nama</strong>, <strong>NIPD</strong>, dan <strong>Rombel</strong>.<br />
                Password otomatis diset = <strong>NIPD</strong> siswa. Nama akan disimpan dalam huruf kapital semua.
              </div>
            </div>
          )}

          {/* Preview tabel */}
          {preview.length > 0 && !done && !importing && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <p style={{ fontWeight: 700, fontSize: 13, color: '#1e293b', margin: 0 }}>
                  Preview — {preview.length} siswa ditemukan
                </p>
                <button onClick={reset}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span className="material-symbols-rounded" style={{ fontSize: 15 }}>close</span> Ganti file
                </button>
              </div>
              <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', position: 'sticky', top: 0 }}>
                      {['#', 'Nama', 'NIPD', 'Kelas', 'Password'].map(h => (
                        <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, color: '#475569', borderBottom: '1px solid #e2e8f0' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.slice(0, 50).map((s, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 10px', color: '#94a3b8' }}>{i + 1}</td>
                        <td style={{ padding: '6px 10px', fontWeight: 500, color: '#1e293b' }}>{s.nama}</td>
                        <td style={{ padding: '6px 10px', fontFamily: 'monospace', color: '#1976d2' }}>{s.nipd}</td>
                        <td style={{ padding: '6px 10px', color: '#475569' }}>{s.kelas}</td>
                        <td style={{ padding: '6px 10px', fontFamily: 'monospace', color: '#94a3b8' }}>{s.nipd}</td>
                      </tr>
                    ))}
                    {preview.length > 50 && (
                      <tr>
                        <td colSpan={5} style={{ padding: '8px 10px', textAlign: 'center', color: '#94a3b8', fontSize: 11 }}>
                          ... dan {preview.length - 50} siswa lainnya
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Progress bar */}
          {importing && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>Mengimpor akun...</span>
                <span style={{ fontSize: 13, color: '#475569' }}>{progress.done} / {progress.total}</span>
              </div>
              <div style={{ height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                <div style={{ height: '100%', background: '#1976d2', borderRadius: 99, width: `${pct}%`, transition: 'width .3s' }} />
              </div>
              <p style={{ fontSize: 11, color: '#94a3b8', margin: '6px 0 0' }}>
                Jangan tutup halaman ini. Proses mungkin memakan beberapa menit.
              </p>
            </div>
          )}

          {/* Hasil import */}
          {done && (
            <div>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '12px 16px', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span className="material-symbols-rounded" style={{ fontSize: 20, color: '#16a34a' }}>check_circle</span>
                  <span style={{ fontWeight: 700, fontSize: 14, color: '#15803d' }}>Import Selesai</span>
                </div>
                <p style={{ fontSize: 13, color: '#166534', margin: 0 }}>
                  <strong>{successCount}</strong> akun berhasil dibuat
                  {progress.errors.length > 0 && <span>, <strong>{progress.errors.length}</strong> dilewati/gagal</span>}
                </p>
              </div>

              {progress.errors.length > 0 && (
                <div style={{ maxHeight: 120, overflowY: 'auto', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 14px' }}>
                  <p style={{ fontSize: 11, fontWeight: 700, color: '#991b1b', margin: '0 0 6px' }}>Log error/dilewati:</p>
                  {progress.errors.map((e, i) => (
                    <p key={i} style={{ fontSize: 11, color: '#b91c1c', margin: '0 0 2px' }}>• {e}</p>
                  ))}
                </div>
              )}

              <Btn variant="primary" style={{ width: '100%', marginTop: 12 }}
                onClick={() => { reset(); setOpen(false) }}>
                Selesai
              </Btn>
            </div>
          )}

          {/* Tombol aksi */}
          {preview.length > 0 && !importing && !done && (
            <div style={{ display: 'flex', gap: 10 }}>
              <Btn variant="ghost" onClick={() => { reset(); setOpen(false) }} style={{ flex: 1 }}>Batal</Btn>
              <Btn variant="accent" onClick={handleImport} style={{ flex: 2 }}>
                <Icon name="person_add" size="sm" />
                Import {preview.length} Akun Siswa
              </Btn>
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}
