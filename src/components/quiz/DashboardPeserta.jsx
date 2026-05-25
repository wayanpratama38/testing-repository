import { useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { supabase } from '../../lib/supabase'

const MENU = [
  { id: 'room',   label: 'Room Ujian',   icon: 'meeting_room' },
  { id: 'aturan', label: 'Aturan Ujian', icon: 'rule' },
  { id: 'about',  label: 'Tentang',      icon: 'info' },
]

export default function DashboardPeserta({ onJoinRoom, examDone, onDismissDone }) {
  const { profile } = useAuth()
  const toast = useToast()
  const [code, setCode]               = useState('')
  const [joinLoading, setJoinLoading] = useState(false)
  const [activeMenu, setActiveMenu]   = useState('room')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  async function handleJoin(e) {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (!trimmed) { toast('Masukkan kode room terlebih dahulu', 'error'); return }
    setJoinLoading(true)
    try {
      const { data: room, error } = await supabase
        .from('exam_rooms').select('*')
        .eq('code', trimmed).eq('is_active', true).single()

      if (error || !room) { toast('Kode room tidak ditemukan atau tidak aktif', 'error'); return }

      // Cek global ban (absensi / pelanggaran / kick)
      try {
        const { data: globalBan } = await supabase
          .from('global_bans')
          .select('banned_until, reason, status_kehadiran, kicked_by_name, kicked_by_role')
          .eq('user_id', profile.id)
          .gt('banned_until', new Date().toISOString())
          .maybeSingle()
        if (globalBan) {
          const until = new Date(globalBan.banned_until)
          const dateOpts = { weekday:'long', day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' }
          const untilStr = until.toLocaleDateString('id-ID', dateOpts)
          let msg = ''
          if (globalBan.reason === 'absensi') {
            const statusLabel = globalBan.status_kehadiran === 'sakit' ? 'Sakit'
              : globalBan.status_kehadiran === 'izin' ? 'Izin' : 'Alfa'
            msg = `Akun kamu diblokir karena kamu tercatat ${statusLabel} hari ini. Hubungi pengawas jika ada kesalahan. Akses kembali pada ${untilStr}.`
          } else if (globalBan.reason === 'violations') {
            msg = `Akun kamu diblokir karena 3x pelanggaran. Bisa masuk kembali setelah ${untilStr}.`
          } else if (globalBan.reason === 'kicked') {
            const byWho = globalBan.kicked_by_name ? ` oleh ${globalBan.kicked_by_name}` : ''
            msg = `Akun kamu diblokir${byWho}. Hubungi pengawas atau tunggu hingga ${untilStr}.`
          } else {
            msg = `Akun kamu sementara diblokir. Coba lagi setelah ${untilStr}.`
          }
          toast(msg, 'error')
          setJoinLoading(false)
          return
        }
      } catch (_) { /* tabel belum ada, lewati */ }

      const now     = new Date()
      const start   = room.start_time      ? new Date(room.start_time)      : null
      const end     = room.end_time        ? new Date(room.end_time)        : null
      const codeExp = room.code_expires_at ? new Date(room.code_expires_at) : null

      if (start && now < start) {
        toast(`Ujian belum dimulai. Mulai pukul ${start.toLocaleTimeString('id-ID', { hour:'2-digit', minute:'2-digit' })}`, 'error'); return
      }
      if (end && now > end) { toast('Waktu ujian sudah berakhir', 'error'); return }
      if (codeExp && now > codeExp) {
        toast('Kode room sudah expired. Minta guru/pengawas buat kode baru', 'error'); return
      }

      const { data: ban } = await supabase
        .from('room_bans').select('id, reason, kicked_by_name, kicked_by_role')
        .eq('user_id', profile.id).eq('room_id', room.id).single()
      if (ban) {
        let reasonMsg = ''
        if (ban.reason === 'violations') {
          reasonMsg = 'Kamu diblokir dari room ini karena 3x pelanggaran.'
        } else {
          const roleLabel = ban.kicked_by_role === 'admin' ? 'Admin'
            : ban.kicked_by_role === 'pengawas' ? 'Pengawas'
            : ban.kicked_by_role === 'guru' ? 'Guru' : 'Pengawas/Admin'
          const byWho = ban.kicked_by_name ? `${roleLabel} (${ban.kicked_by_name})` : roleLabel
          reasonMsg = `Kamu telah dikeluarkan dari room ini oleh ${byWho}.`
        }
        toast(`${reasonMsg} Hubungi pengawas jika ada kesalahan.`, 'error'); return
      }

      const { data: existing } = await supabase.from('exam_results')
        .select('id').eq('user_id', profile.id).eq('room_id', room.id).single()
      if (existing) { toast('Kamu sudah pernah mengerjakan ujian ini', 'error'); return }

      onJoinRoom(room)
    } catch (err) {
      toast(err.message || 'Terjadi kesalahan', 'error')
    } finally {
      setJoinLoading(false)
    }
  }

  const isMobile = window.innerWidth < 768

  return (
    <div style={{ minHeight: 'calc(100vh - 52px)', background: '#f0f2f5', display: 'flex', fontFamily: "'Segoe UI', system-ui, sans-serif", position: 'relative' }}>

      {/* Overlay mobile */}
      {sidebarOpen && isMobile && (
        <div onClick={() => setSidebarOpen(false)}
          style={{ position: 'fixed', inset: 0, top: 62, background: 'rgba(0,0,0,0.4)', zIndex: 40 }} />
      )}

      {/* ── Sidebar ── */}
      <aside style={{
        width: 220, flexShrink: 0,
        background: '#1e293b',
        display: 'flex', flexDirection: 'column',
        position: isMobile ? 'fixed' : 'sticky',
        top: isMobile ? 62 : 0,
        left: 0,
        height: isMobile ? 'calc(100vh - 62px)' : 'calc(100vh - 62px)',
        zIndex: 50,
        transform: isMobile ? (sidebarOpen ? 'translateX(0)' : 'translateX(-100%)') : 'none',
        transition: 'transform .25s ease',
      }}>
        {/* User info */}
        <div style={{ padding: '20px 16px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#1976d2', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
            <span className="material-symbols-rounded" style={{ fontSize: 22, color: '#fff' }}>person</span>
          </div>
          <p style={{ color: '#fff', fontWeight: 700, fontSize: 13, margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile?.name}</p>
          <p style={{ color: '#94a3b8', fontSize: 11, margin: 0 }}>Peserta</p>
        </div>

        {/* Nav menu */}
        <nav style={{ flex: 1, padding: '10px 8px' }}>
          {MENU.map(m => (
            <button key={m.id} onClick={() => { setActiveMenu(m.id); setSidebarOpen(false) }}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                width: '100%', padding: '10px 12px', borderRadius: 8, border: 'none',
                background: activeMenu === m.id ? '#1976d2' : 'transparent',
                color: activeMenu === m.id ? '#fff' : '#94a3b8',
                fontWeight: activeMenu === m.id ? 700 : 500,
                fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
                marginBottom: 2, transition: 'all .15s', textAlign: 'left',
              }}>
              <span className="material-symbols-rounded" style={{ fontSize: 19 }}>{m.icon}</span>
              {m.label}
            </button>
          ))}
        </nav>

        {/* Bottom brand */}
        <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 10, margin: 0, letterSpacing: 1.5, textTransform: 'uppercase' }}>ArvorQuest</p>
        </div>
      </aside>

      {/* ── Main content ── */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflowX: 'hidden' }}>

        {/* Mobile topbar */}
        {isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: '#fff', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, zIndex: 30 }}>
            <button onClick={() => setSidebarOpen(true)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', color: '#1e293b' }}>
              <span className="material-symbols-rounded" style={{ fontSize: 22 }}>menu</span>
            </button>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>
              {MENU.find(m => m.id === activeMenu)?.label}
            </span>
          </div>
        )}

        <div style={{ flex: 1, padding: '24px 20px' }}>

          {/* Exam done banner */}
          {examDone && (
            <div style={{ borderRadius: 10, overflow: 'hidden', border: '2px solid #16a34a', marginBottom: 20, maxWidth: 500 }}>
              <div style={{ background: '#16a34a', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, color: '#fff' }}>
                <span className="material-symbols-rounded" style={{ fontSize: 20 }}>check_circle</span>
                <span style={{ fontWeight: 700, fontSize: 14 }}>Ujian Berhasil Dikumpulkan!</span>
                <button onClick={onDismissDone} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#fff', opacity: 0.8, display: 'flex', alignItems: 'center' }}>
                  <span className="material-symbols-rounded" style={{ fontSize: 18 }}>close</span>
                </button>
              </div>
              <div style={{ background: '#dcfce7', padding: '10px 16px' }}>
                <p style={{ fontSize: 13, color: '#16a34a', margin: 0, fontWeight: 500 }}>Jawaban kamu sudah tersimpan.</p>
              </div>
            </div>
          )}

          {/* ══ ROOM UJIAN ══ */}
          {activeMenu === 'room' && (
            <div style={{ maxWidth: 460 }}>
              <div style={{ background: '#fff', borderRadius: 12, padding: '28px 28px 24px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24, paddingBottom: 20, borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ width: 48, height: 48, borderRadius: 12, background: '#e8f0fb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-rounded" style={{ fontSize: 26, color: '#1976d2' }}>school</span>
                  </div>
                  <div>
                    <h2 style={{ fontWeight: 700, fontSize: 16, margin: 0, color: '#1e293b' }}>
                      Selamat datang, {profile?.name?.split(' ')[0]}!
                    </h2>
                    <p style={{ fontSize: 12, color: '#94a3b8', margin: '3px 0 0' }}>
                      Masukkan kode room untuk memulai ujian
                    </p>
                  </div>
                </div>

                <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#475569', display: 'block', marginBottom: 8 }}>
                      Kode Room Ujian
                    </label>
                    <input
                      value={code}
                      onChange={e => setCode(e.target.value.toUpperCase())}
                      placeholder="Contoh: AB1234"
                      maxLength={8} required
                      style={{
                        width: '100%', padding: '14px 16px', borderRadius: 8,
                        border: '2px solid #e2e8f0', fontFamily: 'monospace',
                        fontWeight: 900, fontSize: 26, letterSpacing: 8,
                        textAlign: 'center', textTransform: 'uppercase', color: '#1976d2',
                        outline: 'none', transition: 'border-color .15s', boxSizing: 'border-box',
                      }}
                      onFocus={e => e.target.style.borderColor = '#1976d2'}
                      onBlur={e => e.target.style.borderColor = '#e2e8f0'}
                    />
                  </div>
                  <button type="submit" disabled={joinLoading}
                    style={{
                      padding: '14px', borderRadius: 8, border: 'none',
                      background: joinLoading ? '#90caf9' : '#1976d2',
                      color: '#fff', fontWeight: 700, fontSize: 15,
                      cursor: joinLoading ? 'not-allowed' : 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      gap: 8, fontFamily: 'inherit', transition: 'background .15s',
                    }}>
                    {joinLoading
                      ? <div style={{ width: 18, height: 18, border: '3px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin .7s linear infinite' }} />
                      : <span className="material-symbols-rounded" style={{ fontSize: 20 }}>play_arrow</span>
                    }
                    {joinLoading ? 'Memeriksa...' : 'Mulai Ujian'}
                  </button>
                </form>

                <div style={{ marginTop: 16, padding: '10px 14px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span className="material-symbols-rounded" style={{ fontSize: 16, color: '#94a3b8', flexShrink: 0, marginTop: 1 }}>info</span>
                  <p style={{ fontSize: 12, color: '#64748b', margin: 0, lineHeight: 1.6 }}>
                    Kode room diberikan oleh guru/pengawas sebelum ujian dimulai. Pastikan koneksi internet stabil sebelum memulai.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ══ ATURAN UJIAN ══ */}
          {activeMenu === 'aturan' && (
            <div style={{ maxWidth: 560 }}>
              <div style={{ background: '#fff', borderRadius: 12, padding: '28px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                  <span className="material-symbols-rounded" style={{ fontSize: 24, color: '#1976d2' }}>rule</span>
                  <h2 style={{ fontWeight: 700, fontSize: 16, margin: 0, color: '#1e293b' }}>Aturan Ujian</h2>
                </div>
                {[
                  { icon: 'visibility',  color: '#1976d2', title: 'Jangan Tinggalkan Halaman',    desc: 'Selama ujian berlangsung, jangan berpindah tab, minimize browser, atau menekan tombol Home. Setiap pelanggaran akan dicatat.' },
                  { icon: 'timer',       color: '#d97706', title: 'Perhatikan Waktu',              desc: 'Ujian memiliki batas waktu. Jawaban akan otomatis dikumpulkan saat waktu habis.' },
                  { icon: 'wifi',        color: '#16a34a', title: 'Pastikan Koneksi Stabil',       desc: 'Gunakan jaringan internet yang stabil selama ujian. Gangguan koneksi dapat memengaruhi pengiriman jawaban.' },
                  { icon: 'smartphone',  color: '#7c3aed', title: 'Gunakan Satu Perangkat',        desc: 'Kerjakan ujian menggunakan satu perangkat saja. Dilarang membuka ujian di perangkat lain secara bersamaan.' },
                  { icon: 'warning',     color: '#dc2626', title: 'Batas Pelanggaran',             desc: 'Maksimal 3 pelanggaran diizinkan. Jika melebihi batas, sesi ujian dihentikan otomatis, jawaban dikumpulkan, dan akun terkena banned dari room ujian.' },
                  { icon: 'save',        color: '#0891b2', title: 'Jawaban Tersimpan Otomatis',    desc: 'Setiap jawaban yang kamu pilih langsung tersimpan. Kamu bisa kembali mengubah jawaban sebelum waktu habis.' },
                ].map((item, i, arr) => (
                  <div key={i} style={{ display: 'flex', gap: 14, padding: '14px 0', borderBottom: i < arr.length - 1 ? '1px solid #f1f5f9' : 'none' }}>
                    <div style={{ width: 38, height: 38, borderRadius: 10, background: item.color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span className="material-symbols-rounded" style={{ fontSize: 20, color: item.color }}>{item.icon}</span>
                    </div>
                    <div>
                      <p style={{ fontWeight: 700, fontSize: 13, color: '#1e293b', margin: '0 0 4px' }}>{item.title}</p>
                      <p style={{ fontSize: 12, color: '#64748b', margin: 0, lineHeight: 1.7 }}>{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ══ ABOUT ══ */}
          {activeMenu === 'about' && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 'calc(100vh - 160px)' }}>
              <div style={{ background: '#fff', borderRadius: 16, padding: '40px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)', border: '1px solid #e2e8f0', textAlign: 'center', width: '100%', maxWidth: 420 }}>

                <h2 style={{ fontWeight: 900, fontSize: 22, color: '#1e293b', margin: '0 0 4px', letterSpacing: 0.5 }}>ARVORQuest</h2>
                <p style={{ fontSize: 11, color: '#94a3b8', margin: '0 0 24px', letterSpacing: 1.5, textTransform: 'uppercase' }}>SMAN 13 Pontianak</p>

                <div style={{ width: 48, height: 1, background: '#e2e8f0', margin: '0 auto 24px' }} />

                {/* Created by */}
                <p style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1.5, margin: '0 0 20px' }}>Created by</p>

                <div style={{ display: 'flex', justifyContent: 'center', gap: 32, marginBottom: 28, flexWrap: 'wrap' }}>
                  {/* Azril */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', border: '3px solid #e8f0fb', background: '#1976d2', flexShrink: 0 }}>
                      <img src="/azril.png" alt="Azril"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={e => { e.target.parentNode.style.background = '#1976d2'; e.target.style.display = 'none'; e.target.parentNode.innerHTML = '<span class="material-symbols-rounded" style="font-size:42px;color:#fff;display:flex;align-items:center;justify-content:center;height:100%">person</span>' }}
                      />
                    </div>
                    <div>
                      <p style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', margin: '0 0 4px', lineHeight: 1.5 }}>Azril Ardiansyah<br/>Febriyanto</p>
                      <p style={{ fontSize: 11, color: '#64748b', margin: '0 0 2px' }}>Full Stack Developer</p>
                      <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>UI/UX Designer</p>
                    </div>
                  </div>

                  {/* Ibnu */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', border: '3px solid #ede9fe', background: '#7c3aed', flexShrink: 0 }}>
                      <img src="/ibnu.png" alt="Ibnu"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={e => { e.target.parentNode.style.background = '#7c3aed'; e.target.style.display = 'none'; e.target.parentNode.innerHTML = '<span class="material-symbols-rounded" style="font-size:42px;color:#fff;display:flex;align-items:center;justify-content:center;height:100%">person</span>' }}
                      />
                    </div>
                    <div>
                      <p style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', margin: '0 0 4px', lineHeight: 1.5 }}>Ibnu<br/>Atthahilla</p>
                      <p style={{ fontSize: 11, color: '#64748b', margin: '0 0 2px' }}>Idea Planner</p>
                      <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>Exam Card System Builder</p>
                    </div>
                  </div>
                </div>

                <div style={{ width: 48, height: 1, background: '#e2e8f0', margin: '0 auto 20px' }} />

                {/* Team */}
                <p style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5, margin: '0 0 4px' }}>Team</p>
                <p style={{ fontWeight: 900, fontSize: 30, color: '#1976d2', margin: '0 0 4px', letterSpacing: 3 }}>ARVOR</p>
                <p style={{ fontSize: 12, color: '#94a3b8', margin: '0 0 20px' }}>Ardi &amp; Vorie</p>

                <div style={{ width: 48, height: 1, background: '#e2e8f0', margin: '0 auto 16px' }} />

                <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>
                  Dibuat pada <strong style={{ color: '#475569' }}>30 April 2026</strong>
                </p>
              </div>
            </div>
          )}

        </div>
      </main>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
