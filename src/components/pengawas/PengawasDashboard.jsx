import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import * as XLSX from 'xlsx'

const KELAS_LIST = ['X A','X B','X C','X D','X E','X F','XI A','XI B','XI C','XI D','XI E','XI F','XII A','XII B','XII C','XII D','XII E','XII F']

function ToggleSwitch({ value, onChange, disabled }) {
  return (
    <button onClick={onChange} disabled={disabled}
      style={{ display:'flex',alignItems:'center',gap:6,padding:'3px 0',border:'none',background:'transparent',cursor:disabled?'not-allowed':'pointer',opacity:disabled?0.45:1 }}>
      <div style={{ width:36,height:20,borderRadius:10,background:value?'#16a34a':'#cbd5e1',position:'relative',transition:'background .2s',flexShrink:0 }}>
        <div style={{ position:'absolute',top:3,left:value?18:3,width:14,height:14,borderRadius:'50%',background:'#fff',transition:'left .2s',boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
      </div>
      <span style={{ fontSize:11,fontWeight:700,color:value?'#16a34a':'#94a3b8',fontFamily:'inherit' }}>{value?'ON':'OFF'}</span>
    </button>
  )
}

function ViolationBadge({ count }) {
  if (!count || count === 0) return <span style={{ color:'#94a3b8',fontSize:12 }}>-</span>
  const color = count >= 6 ? '#dc2626' : count >= 4 ? '#d97706' : '#f59e0b'
  const bg    = count >= 6 ? '#fee2e2' : count >= 4 ? '#fef3c7' : '#fffbeb'
  return (
    <span style={{ display:'inline-flex',alignItems:'center',gap:4,padding:'3px 10px',borderRadius:20,background:bg,border:`1px solid ${color}`,fontSize:12,fontWeight:700,color }}>
      <span className="material-symbols-rounded" style={{ fontSize:13 }}>warning</span>
      {count}x
    </span>
  )
}

export default function PengawasDashboard() {
  const { profile } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('rooms')

  const [rooms, setRooms]           = useState([])
  const [sessions, setSessions]     = useState([])
  const [guruList, setGuruList]     = useState([])
  const [filterGuru, setFilterGuru] = useState('')
  const [liveKelas, setLiveKelas]   = useState('')
  const [liveRoom, setLiveRoom]     = useState('')
  const liveChannelRef = useRef(null)
  const [liveEnabled, setLiveEnabled]     = useState(false)
  const [liveCountdown, setLiveCountdown] = useState(15)
  const pollIntervalRef                   = useRef(null)
  const debounceRef                       = useRef(null)
  // Ban
  const [bans, setBans]                   = useState([])
  const [loadingBans, setLoadingBans]     = useState(false)
  const [banSearch, setBanSearch]         = useState('')

  // Log generate kode
  const [logModal, setLogModal]       = useState(false)
  const [logRoom, setLogRoom]         = useState(null)
  const [codeLogs, setCodeLogs]       = useState([])
  const [loadingLogs, setLoadingLogs] = useState(false)

  // Absensi state
  const [students, setStudents]         = useState([])  // semua peserta
  const [absenKelas, setAbsenKelas]     = useState('')
  // Map: user_id -> 'hadir'|'alfa'|'sakit'|'izin'  (default 'hadir')
  const [absenStatus, setAbsenStatus]   = useState(new Map())
  const [savingAbsen, setSavingAbsen]   = useState(false)
  const [rekapKelas, setRekapKelas]     = useState('')
  const [rekapData, setRekapData]       = useState([])
  const [loadingRekap, setLoadingRekap] = useState(false)
  const [deletingRekap, setDeletingRekap] = useState(null) // tanggal yang sedang dikonfirmasi hapus

  const TABS = [
    { id:'rooms',    label:'Room Ujian',   icon:'meeting_room' },
    { id:'absensi',  label:'Absensi',      icon:'fact_check' },
    { id:'live',     label:'Live Monitor', icon:'radio_button_checked' },
    { id:'bans',     label:'Log Ban',      icon:'block' },
  ]

  useEffect(() => { loadRooms(); loadStudents() }, [])
  useEffect(() => { if (tab === 'bans') loadBans() }, [tab])

  async function loadBans() {
    setLoadingBans(true)

    // ── 1. global_bans (absensi) ─────────────────────────────────────────
    const { data: globalData, error: globalErr } = await supabase
      .from('global_bans')
      .select('*, profiles:user_id(name, kelas, nis)')
      .order('banned_at', { ascending: false })
    if (globalErr) console.warn('[loadBans] global_bans:', globalErr.message)

    // ── 2. room_bans tanpa join (paling robust) ───────────────────────────
    // Tidak pakai join karena foreign key mungkin belum di-set di Supabase
    let roomRows = []
    const { data: rawRoom, error: rawRoomErr } = await supabase
      .from('room_bans')
      .select('*')
    if (rawRoomErr) {
      console.warn('[loadBans] room_bans error:', rawRoomErr.message)
    } else if (rawRoom && rawRoom.length > 0) {
      // Fetch profile untuk setiap user_id unik
      const userIds = [...new Set(rawRoom.map(r => r.user_id).filter(Boolean))]
      const { data: profileRows } = await supabase
        .from('profiles')
        .select('id, name, kelas, nis')
        .in('id', userIds)
      const profileMap = Object.fromEntries((profileRows || []).map(p => [p.id, p]))

      // Fetch nama room untuk setiap room_id unik
      const roomIds = [...new Set(rawRoom.map(r => r.room_id).filter(Boolean))]
      let examRoomMap = {}
      if (roomIds.length > 0) {
        const { data: examRoomRows } = await supabase
          .from('exam_rooms')
          .select('id, name, code')
          .in('id', roomIds)
        examRoomMap = Object.fromEntries((examRoomRows || []).map(r => [r.id, r]))
      }

      roomRows = rawRoom.map(r => ({
        ...r,
        profiles:    profileMap[r.user_id]    || null,
        exam_rooms:  examRoomMap[r.room_id]   || null,
      }))
    }

    // Sort room_bans by banned_at descending (client-side, aman meski kolom tidak ada)
    roomRows.sort((a, b) => new Date(b.banned_at || 0) - new Date(a.banned_at || 0))

    const allRoomBans = roomRows.map(rb => ({
      ...rb,
      _source: 'room_only',
      banned_until: rb.banned_until || new Date(0).toISOString(),
    }))

    setBans([
      ...(globalData || []).map(b => ({ ...b, _source: 'global' })),
      ...allRoomBans,
    ])
    setLoadingBans(false)
  }

  async function removeBan(id, userId, userName) {
    if (!confirm(`Hapus ban akun "${userName}"? Peserta bisa langsung masuk ujian kembali.`)) return
    if (id) {
      const { error } = await supabase.from('global_bans').delete().eq('id', id)
      if (error) { toast('Gagal hapus ban: ' + error.message, 'error'); return }
    }
    if (userId) {
      await supabase.from('room_bans').delete().eq('user_id', userId)
    }
    toast(`Ban "${userName}" berhasil dihapus`, 'success')
    loadBans()
  }
  useEffect(() => {
    if (tab === 'live' && liveEnabled) {
      loadSessions()
      setLiveCountdown(15)
      startLive()
      const cd = setInterval(() => setLiveCountdown(v => v <= 1 ? 15 : v - 1), 1000)
      return () => { clearInterval(cd); stopLive() }
    } else {
      stopLive()
      setLiveCountdown(15)
    }
  }, [tab, liveEnabled])
  useEffect(() => {
    if (tab === 'absensi' && rekapKelas) loadRekap()
  }, [rekapKelas])

  async function loadRooms() {
    const { data } = await supabase.from('exam_rooms').select('*').order('created_at',{ascending:false})
    setRooms(data || [])
    if (data) {
      const seen = new Map()
      data.forEach(r => { if (r.guru_id && !seen.has(r.guru_id)) seen.set(r.guru_id, r.guru_name||'-') })
      setGuruList(Array.from(seen.entries()).map(([id,name])=>({id,name})))
    }
  }

  async function loadStudents() {
    const { data } = await supabase.from('profiles').select('id,name,kelas,nis').eq('role','peserta').order('kelas').order('name')
    setStudents((data||[]).sort((a,b)=>(a.kelas||'').localeCompare(b.kelas||'','id')||(a.name||'').localeCompare(b.name||'','id')))
  }

  async function loadSessions() {
    const { data } = await supabase.from('exam_sessions').select('*').eq('is_active',true).order('started_at',{ascending:false})
    if (!data) return
    const map = new Map()
    for (const s of data) {
      const ex = map.get(s.user_id)
      if (!ex || s.violations > ex.violations || new Date(s.started_at) > new Date(ex.started_at)) map.set(s.user_id, s)
    }
    setSessions(Array.from(map.values()).sort((a,b) => b.violations - a.violations || (a.kelas||'').localeCompare(b.kelas||'','id') || (a.user_name||'').localeCompare(b.user_name||'','id')))
  }

  function startLive() {
    if (pollIntervalRef.current) return
    pollIntervalRef.current = setInterval(() => {
      clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => loadSessions(), 500)
    }, 15000)
  }
  function stopLive() {
    if (pollIntervalRef.current) { clearInterval(pollIntervalRef.current); pollIntervalRef.current = null }
    if (liveChannelRef.current) { supabase.removeChannel(liveChannelRef.current); liveChannelRef.current = null }
    clearTimeout(debounceRef.current)
  }

  function genCode() { return Math.random().toString(36).substring(2,8).toUpperCase() }

  async function regenCode(room) {
    if (room.end_time && new Date() > new Date(room.end_time)) {
      toast('Waktu ujian sudah berakhir, tidak bisa generate kode baru','error'); return
    }
    const newCode = genCode()
    const exp = new Date(Date.now() + 20*60*1000)
    await supabase.from('exam_rooms').update({ code:newCode, code_expires_at:exp.toISOString() }).eq('id',room.id)
    // Insert log
    await supabase.from('room_code_logs').insert({
      room_id: room.id, room_name: room.name,
      new_code: newCode, generated_by_id: profile.id,
      generated_by_name: profile.name, generated_by_role: profile.role,
    })
    toast(`Kode baru: ${newCode} — berlaku 20 menit`,'success')
    loadRooms()
  }

  async function loadCodeLogs(room) {
    setLogRoom(room); setLogModal(true); setLoadingLogs(true); setCodeLogs([])
    const { data } = await supabase.from('room_code_logs')
      .select('*').eq('room_id', room.id).order('created_at', { ascending: false })
    setCodeLogs(data||[]); setLoadingLogs(false)
  }

  async function toggleRoom(id, active) {
    await supabase.from('exam_rooms').update({ is_active: !active }).eq('id',id)
    toast(!active?'Room diaktifkan':'Room dinonaktifkan','info')
    loadRooms()
  }

  async function kickSession(session) {
    if (!confirm(`Keluarkan ${session.user_name}? Peserta tidak bisa masuk room yang sama lagi.`)) return
    await supabase.from('exam_sessions').update({ is_active:false, force_exit:true }).eq('id',session.id)
    // Kick = ban dari room spesifik SAJA (bukan global ban)
    await supabase.from('room_bans').upsert({
      user_id:        session.user_id,
      room_id:        session.room_id,
      reason:         'kicked',
      kicked_by_role: profile.role,
      kicked_by_name: profile.name,
      banned_at:      new Date().toISOString(),
    }, { onConflict:'user_id,room_id' })
    toast(`${session.user_name} telah dikeluarkan dari room ini`,'info')
    loadSessions()
  }

  // ── Absensi ──────────────────────────────────────────────────────────────
  function setStatusAbsen(userId, status) {
    setAbsenStatus(prev => {
      const next = new Map(prev)
      next.set(userId, status)
      return next
    })
  }

  async function simpanAbsensi() {
    if (!absenKelas) { toast('Pilih kelas terlebih dahulu','error'); return }
    setSavingAbsen(true)
    const today = new Date().toISOString().split('T')[0]
    const kelasStudents = [...students.filter(s=>s.kelas===absenKelas)].sort((a,b)=>(a.name||'').localeCompare(b.name||'','id'))

    // Upsert absensi semua siswa kelas ini
    const rows = kelasStudents.map(s => {
      const status = absenStatus.get(s.id) || 'hadir'
      return {
        user_id:          s.id,
        user_name:        s.name,
        kelas:            s.kelas,
        nis:              s.nis || null,
        tanggal:          today,
        hadir:            status === 'hadir',
        status_kehadiran: status,
        dicatat_oleh:     profile.id,
        dicatat_nama:     profile.name,
      }
    })

    const { error } = await supabase.from('absensi').upsert(rows, { onConflict:'user_id,tanggal' })
    if (error) { toast('Gagal simpan: '+error.message,'error'); setSavingAbsen(false); return }

    // Peserta yang Alfa/Sakit/Izin → insert global_bans sampai tengah malam besok
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(0, 0, 0, 0)
    const tidakHadirRows = kelasStudents.filter(s => (absenStatus.get(s.id)||'hadir') !== 'hadir')
    if (tidakHadirRows.length > 0) {
      const banRows = tidakHadirRows.map(s => ({
        user_id:          s.id,
        reason:           'absensi',
        kicked_by_role:   profile.role,
        kicked_by_name:   profile.name,
        status_kehadiran: absenStatus.get(s.id),
        banned_at:        new Date().toISOString(),
        banned_until:     tomorrow.toISOString(),
      }))
      await supabase.from('global_bans').upsert(banRows, { onConflict:'user_id' })
    }

    // Peserta yang sebelumnya tidak hadir tapi sekarang hadir → hapus ban
    const hadirRows = kelasStudents.filter(s => (absenStatus.get(s.id)||'hadir') === 'hadir')
    if (hadirRows.length > 0) {
      const hadirIds = hadirRows.map(s => s.id)
      await supabase.from('global_bans').delete().in('user_id', hadirIds).eq('reason','absensi')
    }

    toast(`Absensi ${absenKelas} tanggal ${today} berhasil disimpan`,'success')
    setAbsenStatus(new Map())
    setSavingAbsen(false)
  }

  async function loadRekap() {
    if (!rekapKelas) return
    setLoadingRekap(true)
    // Ambil 7 hari terakhir
    const today = new Date()
    const sevenDaysAgo = new Date(today)
    sevenDaysAgo.setDate(today.getDate() - 6)
    const from = sevenDaysAgo.toISOString().split('T')[0]
    const to   = today.toISOString().split('T')[0]

    const { data } = await supabase.from('absensi')
      .select('*')
      .eq('kelas', rekapKelas)
      .gte('tanggal', from)
      .lte('tanggal', to)
      .order('tanggal')
    setRekapData(data || [])
    setLoadingRekap(false)
  }

  async function deleteRekapTanggal(tanggal) {
    // Ambil semua user_id yang akan dihapus dari tanggal ini
    const rows = rekapData.filter(r => r.tanggal === tanggal)
    const userIds = rows.map(r => r.user_id)

    // Hapus data absensi tanggal ini untuk kelas ini
    const { error } = await supabase.from('absensi')
      .delete()
      .eq('kelas', rekapKelas)
      .eq('tanggal', tanggal)
    if (error) { toast('Gagal hapus: ' + error.message, 'error'); setDeletingRekap(null); return }

    // Hapus global_bans absensi untuk user-user ini (agar akses ujian mereka pulih)
    if (userIds.length > 0) {
      await supabase.from('global_bans')
        .delete()
        .in('user_id', userIds)
        .eq('reason', 'absensi')
    }

    toast(`Rekap absensi ${new Date(tanggal).toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'})} berhasil dihapus`, 'success')
    setDeletingRekap(null)
    loadRekap()
  }

  function exportRekap() {
    if (!rekapData.length) { toast('Tidak ada data untuk di-export','error'); return }

    // Kumpulkan tanggal unik
    const dates = [...new Set(rekapData.map(r=>r.tanggal))].sort()
    // Kumpulkan siswa unik
    const siswas = [...new Map(rekapData.map(r=>[r.user_id,{id:r.user_id,name:r.user_name,nis:r.nis}])).values()]
      .sort((a,b)=>(a.name||'').localeCompare(b.name||'','id'))

    const header = ['No','NIS','Nama', ...dates.map(d=>new Date(d).toLocaleDateString('id-ID',{day:'2-digit',month:'short'})), 'Total Absen']
    const rows = siswas.map((s,i) => {
      const absens = dates.map(d => {
        const rec = rekapData.find(r=>r.user_id===s.id&&r.tanggal===d)
        if (!rec) return '-'
        return rec.hadir ? 'H' : 'A'
      })
      const totalAbsen = absens.filter(a=>a==='A').length
      return [i+1, s.nis||'-', s.name, ...absens, totalAbsen]
    })

    const ws = XLSX.utils.aoa_to_sheet([header, ...rows])
    ws['!cols'] = [
      {wch:4}, {wch:12}, {wch:28},
      ...dates.map(()=>({wch:10})),
      {wch:12}
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, `Absensi ${rekapKelas}`)
    XLSX.writeFile(wb, `rekap_absensi_${rekapKelas.replace(' ','_')}_${new Date().toISOString().split('T')[0]}.xlsx`)
    toast('File Excel berhasil diunduh','success')
  }

  const filteredSessions = sessions.filter(s => {
    if (liveKelas && s.kelas !== liveKelas) return false
    if (liveRoom  && s.room_id !== liveRoom)  return false
    return true
  })

  const filteredRooms = filterGuru ? rooms.filter(r=>r.guru_id===filterGuru) : rooms
  const absenKelasStudents = absenKelas ? [...students.filter(s=>s.kelas===absenKelas)].sort((a,b)=>(a.name||'').localeCompare(b.name||'','id')) : []

  return (
    <div style={{ display:'flex',flexDirection:'column',minHeight:'calc(100vh - 52px)',fontFamily:"'Segoe UI',system-ui,sans-serif",background:'#f0f2f5' }}>
      {/* Mobile bottom nav */}
      <div className="md:hidden" style={{ position:'fixed',bottom:0,left:0,right:0,background:'#1976d2',display:'flex',zIndex:40 }}>
        {TABS.map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)}
            style={{ flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:2,padding:'8px 0',border:'none',background:'transparent',cursor:'pointer',fontFamily:'inherit',fontSize:9,fontWeight:600,color:tab===t.id?'#fff':'rgba(255,255,255,0.6)',position:'relative',borderBottom:tab===t.id?'3px solid #fff':'3px solid transparent' }}>
            <span className="material-symbols-rounded" style={{ fontSize:20 }}>{t.icon}</span>
            <span>{t.label}</span>
            {t.id==='live'&&sessions.length>0&&(
              <span style={{ position:'absolute',top:4,right:'10%',width:16,height:16,borderRadius:'50%',background:'#ef4444',color:'#fff',fontSize:9,fontWeight:900,display:'flex',alignItems:'center',justifyContent:'center' }}>{sessions.length}</span>
            )}
          </button>
        ))}
      </div>

      <div style={{ display:'flex',flex:1 }}>
        {/* Sidebar desktop */}
        <aside className="hidden md:flex" style={{ width:200,background:'#1976d2',flexDirection:'column',flexShrink:0,minHeight:'calc(100vh - 52px)' }}>
          <div style={{ padding:'20px 16px 12px',borderBottom:'1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ width:40,height:40,borderRadius:8,background:'rgba(255,255,255,0.18)',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:900,color:'#fff',fontSize:15,marginBottom:8 }}>
              {(profile?.name||'P').charAt(0).toUpperCase()}
            </div>
            <p style={{ color:'#fff',fontWeight:700,fontSize:13,margin:0 }}>{profile?.name}</p>
            <span style={{ fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:20,marginTop:4,display:'inline-block',background:'#e0f2fe',color:'#0369a1',border:'1px solid #bae6fd' }}>Pengawas Ujian</span>
          </div>
          <nav style={{ flex:1,paddingTop:8 }}>
            {TABS.map(t=>(
              <button key={t.id} onClick={()=>setTab(t.id)}
                style={{ width:'100%',display:'flex',alignItems:'center',gap:10,padding:'12px 18px',border:'none',borderLeft:tab===t.id?'3px solid #fff':'3px solid transparent',background:tab===t.id?'rgba(255,255,255,0.15)':'transparent',color:tab===t.id?'#fff':'rgba(255,255,255,0.7)',fontFamily:'inherit',fontWeight:600,fontSize:13,cursor:'pointer',position:'relative' }}>
                <span className="material-symbols-rounded" style={{ fontSize:18 }}>{t.icon}</span>
                {t.label}
                {t.id==='live'&&sessions.length>0&&(
                  <span style={{ position:'absolute',top:8,right:12,width:18,height:18,borderRadius:'50%',background:'#ef4444',color:'#fff',fontSize:10,fontWeight:900,display:'flex',alignItems:'center',justifyContent:'center' }}>{sessions.length}</span>
                )}
              </button>
            ))}
          </nav>
          <div style={{ padding:'12px 16px',fontSize:10,color:'rgba(255,255,255,0.3)' }}>ArvorQuest CBT v2.0</div>
        </aside>

        <main style={{ flex:1,overflow:'auto',paddingBottom:80 }}>
          <div style={{ background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'14px 20px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:12 }}>
            <div>
              <h1 style={{ fontWeight:700,fontSize:15,margin:0,color:'#1e293b' }}>{TABS.find(t=>t.id===tab)?.label}</h1>
              <p style={{ fontSize:11,color:'#94a3b8',margin:0 }}>Panel Pengawas Ujian — ArvorQuest CBT</p>
            </div>
            <button onClick={()=>{loadRooms();if(tab==='live')loadSessions()}}
              style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
              <span className="material-symbols-rounded" style={{ fontSize:16 }}>refresh</span> Refresh
            </button>
          </div>

          <div style={{ padding:16 }}>

            {/* ── ROOM UJIAN ── */}
            {tab==='rooms'&&(
              <div>
                <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10,flexWrap:'wrap',gap:8 }}>
                  <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                    <div style={{ width:3,height:18,borderRadius:2,background:'#1976d2' }}/>
                    <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Daftar Room Ujian ({filteredRooms.length})</h3>
                  </div>
                </div>
                <div style={{ display:'flex',gap:8,marginBottom:12,flexWrap:'wrap' }}>
                  <select value={filterGuru} onChange={e=>setFilterGuru(e.target.value)}
                    style={{ padding:'7px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit',minWidth:180 }}>
                    <option value="">— Semua Guru —</option>
                    {guruList.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  {filterGuru&&(
                    <button onClick={()=>setFilterGuru('')}
                      style={{ padding:'7px 10px',borderRadius:8,border:'1.5px solid #fca5a5',background:'#fee2e2',fontSize:12,fontWeight:600,color:'#dc2626',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:14 }}>close</span> Reset
                    </button>
                  )}
                </div>

                {filteredRooms.length===0?(
                  <div style={{ textAlign:'center',padding:40,color:'#94a3b8',fontSize:13,background:'#fff',borderRadius:12,border:'1px solid #e2e8f0' }}>
                    <span className="material-symbols-rounded" style={{ fontSize:48,display:'block',marginBottom:8 }}>meeting_room</span>
                    Belum ada room ujian
                  </div>
                ):(
                  <div style={{ display:'flex',flexDirection:'column',gap:10 }}>
                    {filteredRooms.map(r=>{
                      const now=new Date()
                      const end=r.end_time?new Date(r.end_time):null
                      const codeExp=r.code_expires_at?new Date(r.code_expires_at):null
                      const ujianSelesai=end&&now>end
                      const codeExpired=codeExp&&now>codeExp
                      const pesertaAktif=sessions.filter(s=>s.room_id===r.id).length
                      return(
                        <div key={r.id} style={{ background:'#fff',borderRadius:12,padding:16,border:'1px solid #e2e8f0',boxShadow:'0 1px 4px rgba(0,0,0,0.05)' }}>
                          <div style={{ display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8 }}>
                            <div>
                              <p style={{ fontWeight:700,fontSize:14,margin:'0 0 2px',color:'#1e293b' }}>{r.name}</p>
                              <p style={{ fontSize:11,color:'#94a3b8',margin:0 }}>Guru: {r.guru_name||'-'}</p>
                            </div>
                            <div style={{ display:'flex',alignItems:'center',gap:6,flexWrap:'wrap' }}>
                              <span style={{ fontSize:11,fontWeight:700,padding:'3px 10px',borderRadius:20,background:ujianSelesai?'#fee2e2':r.is_active?'#dcfce7':'#f1f5f9',color:ujianSelesai?'#dc2626':r.is_active?'#16a34a':'#94a3b8',border:`1px solid ${ujianSelesai?'#fca5a5':r.is_active?'#86efac':'#e2e8f0'}` }}>
                                {ujianSelesai?'Berakhir':r.is_active?'Aktif':'Nonaktif'}
                              </span>
                              <span style={{ display:'flex',alignItems:'center',gap:4,fontSize:12,fontWeight:700,color:pesertaAktif>0?'#1976d2':'#94a3b8',background:pesertaAktif>0?'#e8f0fb':'#f8fafc',padding:'3px 10px',borderRadius:20,border:`1px solid ${pesertaAktif>0?'#b8d0f0':'#e2e8f0'}` }}>
                                <span className="material-symbols-rounded" style={{ fontSize:14 }}>group</span>
                                {pesertaAktif} peserta
                              </span>
                            </div>
                          </div>
                          <div style={{ display:'flex',alignItems:'center',gap:10,marginBottom:12,padding:'10px 14px',borderRadius:8,background:codeExpired?'#fff5f5':'#f0f7ff',border:`1px solid ${codeExpired?'#fca5a5':'#b8d0f0'}`,flexWrap:'wrap' }}>
                            <span style={{ fontFamily:'monospace',fontSize:22,fontWeight:900,letterSpacing:4,color:codeExpired?'#dc2626':'#1976d2' }}>{r.code}</span>
                            {codeExpired&&!ujianSelesai&&<span style={{ fontSize:10,fontWeight:700,color:'#f59e0b',background:'#fef3c7',padding:'2px 8px',borderRadius:20 }}>Kode expired</span>}
                            {ujianSelesai&&<span style={{ fontSize:10,fontWeight:700,color:'#dc2626',background:'#fee2e2',padding:'2px 8px',borderRadius:20 }}>Ujian selesai</span>}
                          </div>
                          <div style={{ display:'flex',gap:12,marginBottom:12,fontSize:11,color:'#64748b',flexWrap:'wrap' }}>
                            <span style={{ display:'flex',alignItems:'center',gap:3 }}>
                              <span className="material-symbols-rounded" style={{ fontSize:13 }}>schedule</span>
                              {r.start_time?new Date(r.start_time).toLocaleString('id-ID',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'-'}
                            </span>
                            <span style={{ display:'flex',alignItems:'center',gap:3 }}>
                              <span className="material-symbols-rounded" style={{ fontSize:13 }}>flag</span>
                              {end?end.toLocaleString('id-ID',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'-'}
                            </span>
                          </div>
                          <div style={{ display:'flex',alignItems:'center',gap:10,flexWrap:'wrap' }}>
                            <ToggleSwitch value={r.is_active} onChange={()=>toggleRoom(r.id,r.is_active)} disabled={ujianSelesai}/>
                            <button onClick={()=>regenCode(r)} disabled={ujianSelesai}
                              style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 14px',borderRadius:8,border:'none',background:ujianSelesai?'#f1f5f9':codeExpired?'#1976d2':'#e8f0fb',color:ujianSelesai?'#cbd5e1':codeExpired?'#fff':'#1976d2',fontWeight:700,fontSize:12,cursor:ujianSelesai?'not-allowed':'pointer',fontFamily:'inherit',opacity:ujianSelesai?0.5:1 }}>
                              <span className="material-symbols-rounded" style={{ fontSize:15 }}>refresh</span>Kode Baru
                            </button>
                            <button onClick={()=>loadCodeLogs(r)}
                              style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 14px',borderRadius:8,border:'none',background:'#f1f5f9',color:'#475569',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>
                              <span className="material-symbols-rounded" style={{ fontSize:15 }}>history</span>Log
                            </button>
                          </div>
                          {pesertaAktif>0&&(
                            <div style={{ marginTop:12,paddingTop:12,borderTop:'1px solid #f1f5f9' }}>
                              <p style={{ fontSize:11,fontWeight:700,color:'#475569',margin:'0 0 6px' }}>Peserta aktif:</p>
                              <div style={{ display:'flex',flexWrap:'wrap',gap:4 }}>
                                {sessions.filter(s=>s.room_id===r.id).map(s=>(
                                  <span key={s.id} style={{ fontSize:11,padding:'2px 10px',borderRadius:20,background:'#e8f0fb',color:'#1976d2',fontWeight:600,border:'1px solid #b8d0f0' }}>
                                    {s.user_name}{s.kelas?` (${s.kelas})`:''}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── ABSENSI ── */}
            {tab==='absensi'&&(
              <div>
                {/* Input absensi hari ini */}
                <div style={{ background:'#fff',borderRadius:12,padding:16,border:'1px solid #e2e8f0',marginBottom:16 }}>
                  <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:14 }}>
                    <div style={{ width:3,height:18,borderRadius:2,background:'#1976d2' }}/>
                    <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>
                      Input Absensi Hari Ini — {new Date().toLocaleDateString('id-ID',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}
                    </h3>
                  </div>

                  {/* Pilih kelas */}
                  <div style={{ display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center' }}>
                    <select value={absenKelas} onChange={e=>{setAbsenKelas(e.target.value);setAbsenStatus(new Map())}}
                      style={{ padding:'8px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:13,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit',minWidth:160 }}>
                      <option value="">— Pilih Kelas —</option>
                      {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                    </select>
                    {absenKelas&&(
                      <span style={{ fontSize:12,color:'#64748b' }}>
                        {absenKelasStudents.length} siswa · {[...absenStatus.values()].filter(v=>v!=='hadir').length} tidak hadir
                      </span>
                    )}
                  </div>

                  {absenKelas&&absenKelasStudents.length===0&&(
                    <div style={{ textAlign:'center',padding:24,color:'#94a3b8',fontSize:13 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:36,display:'block',marginBottom:6 }}>person_off</span>
                      Tidak ada siswa di kelas {absenKelas}
                    </div>
                  )}

                  {absenKelas&&absenKelasStudents.length>0&&(
                    <>
                      {/* Info */}
                      <div style={{ marginBottom:10,padding:'8px 12px',borderRadius:8,background:'#eff6ff',border:'1px solid #bfdbfe',fontSize:12,color:'#1e40af',display:'flex',alignItems:'center',gap:6 }}>
                        <span className="material-symbols-rounded" style={{ fontSize:14 }}>info</span>
                        Pilih status kehadiran setiap siswa. Default: <strong>Hadir</strong>. Siswa Alfa/Sakit/Izin otomatis diblokir dari semua room ujian hingga tengah malam.
                      </div>

                      {/* Legend */}
                      <div style={{ display:'flex',gap:6,marginBottom:10,flexWrap:'wrap' }}>
                        {[
                          {s:'hadir', label:'Hadir', bg:'#dcfce7', color:'#15803d', border:'#86efac', icon:'check_circle'},
                          {s:'alfa',  label:'Alfa',  bg:'#fee2e2', color:'#b91c1c', border:'#fca5a5', icon:'cancel'},
                          {s:'sakit', label:'Sakit', bg:'#fef3c7', color:'#92400e', border:'#fcd34d', icon:'medical_services'},
                          {s:'izin',  label:'Izin',  bg:'#ede9fe', color:'#5b21b6', border:'#c4b5fd', icon:'event_available'},
                        ].map(({s,label,bg,color,border,icon})=>(
                          <div key={s} style={{ display:'flex',alignItems:'center',gap:4,padding:'3px 10px',borderRadius:20,background:bg,border:`1px solid ${border}`,fontSize:11,fontWeight:700,color }}>
                            <span className="material-symbols-rounded" style={{fontSize:13}}>{icon}</span>{label}
                          </div>
                        ))}
                      </div>

                      {/* Daftar siswa dengan 4 tombol status */}
                      <div style={{ display:'flex',flexDirection:'column',gap:5,marginBottom:14 }}>
                        {absenKelasStudents.map((s,i)=>{
                          const status = absenStatus.get(s.id) || 'hadir'
                          const STATUS = [
                            {s:'hadir', label:'Hadir', bg:'#16a34a', border:'#15803d', icon:'check_circle'},
                            {s:'alfa',  label:'Alfa',  bg:'#dc2626', border:'#b91c1c', icon:'cancel'},
                            {s:'sakit', label:'Sakit', bg:'#d97706', border:'#b45309', icon:'medical_services'},
                            {s:'izin',  label:'Izin',  bg:'#7c3aed', border:'#5b21b6', icon:'event_available'},
                          ]
                          const rowBg   = status==='hadir'?'#f0fdf4':status==='alfa'?'#fff1f2':status==='sakit'?'#fffbeb':'#faf5ff'
                          const rowBdr  = status==='hadir'?'#bbf7d0':status==='alfa'?'#fecaca':status==='sakit'?'#fde68a':'#ddd6fe'
                          return(
                            <div key={s.id} style={{ borderRadius:10,border:`1.5px solid ${rowBdr}`,background:rowBg,padding:'10px 12px',display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',transition:'all .15s' }}>
                              {/* Nomor + Nama */}
                              <div style={{ flex:1,minWidth:120,display:'flex',alignItems:'center',gap:8 }}>
                                <span style={{ width:24,height:24,borderRadius:'50%',background:'#e2e8f0',display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,fontWeight:700,color:'#64748b',flexShrink:0 }}>{i+1}</span>
                                <div>
                                  <p style={{ margin:0,fontSize:13,fontWeight:700,color:'#1e293b' }}>{s.name}</p>
                                  {s.nis&&<p style={{ margin:0,fontSize:10,color:'#94a3b8',fontFamily:'monospace' }}>NIS: {s.nis}</p>}
                                </div>
                              </div>
                              {/* 4 tombol status */}
                              <div style={{ display:'flex',gap:4,flexShrink:0 }}>
                                {STATUS.map(({s:sv,label,bg,border,icon})=>{
                                  const active = status===sv
                                  return(
                                    <button key={sv} onClick={()=>setStatusAbsen(s.id,sv)}
                                      style={{ display:'flex',alignItems:'center',gap:3,padding:'5px 9px',borderRadius:7,border:`1.5px solid ${active?border:'#e2e8f0'}`,background:active?bg:'#fff',color:active?'#fff':'#64748b',fontWeight:700,fontSize:11,cursor:'pointer',fontFamily:'inherit',transition:'all .12s',boxShadow:active?`0 1px 6px ${bg}88`:'none' }}>
                                      <span className="material-symbols-rounded" style={{fontSize:13}}>{icon}</span>
                                      {label}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      <button onClick={simpanAbsensi} disabled={savingAbsen}
                        style={{ width:'100%',padding:'13px',borderRadius:10,border:'none',background:savingAbsen?'#90caf9':'#1976d2',color:'#fff',fontWeight:700,fontSize:14,cursor:savingAbsen?'not-allowed':'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',justifyContent:'center',gap:8 }}>
                        {savingAbsen
                          ? <><div style={{ width:18,height:18,border:'3px solid rgba(255,255,255,0.4)',borderTopColor:'#fff',borderRadius:'50%',animation:'spin .7s linear infinite' }}/>Menyimpan...</>
                          : <><span className="material-symbols-rounded" style={{ fontSize:18 }}>save</span>Simpan Data Absensi Hari Ini</>
                        }
                      </button>
                    </>
                  )}
                </div>

                {/* Rekap mingguan */}
                <div style={{ background:'#fff',borderRadius:12,padding:16,border:'1px solid #e2e8f0' }}>
                  <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:14 }}>
                    <div style={{ width:3,height:18,borderRadius:2,background:'#16a34a' }}/>
                    <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Rekap Absensi (7 Hari Terakhir)</h3>
                  </div>

                  <div style={{ display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center' }}>
                    <select value={rekapKelas} onChange={e=>setRekapKelas(e.target.value)}
                      style={{ padding:'8px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:13,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit',minWidth:160 }}>
                      <option value="">— Pilih Kelas —</option>
                      {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                    </select>
                    {rekapKelas&&rekapData.length>0&&(
                      <button onClick={exportRekap}
                        style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 16px',borderRadius:8,border:'none',background:'#16a34a',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>
                        <span className="material-symbols-rounded" style={{ fontSize:16 }}>download</span>
                        Export Excel
                      </button>
                    )}
                  </div>

                  {loadingRekap&&<div style={{ textAlign:'center',padding:24,color:'#94a3b8' }}>Memuat rekap...</div>}

                  {rekapKelas&&!loadingRekap&&rekapData.length===0&&(
                    <div style={{ textAlign:'center',padding:24,color:'#94a3b8',fontSize:13 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:36,display:'block',marginBottom:6 }}>event_busy</span>
                      Belum ada data absensi untuk kelas {rekapKelas}
                    </div>
                  )}

                  {rekapKelas&&!loadingRekap&&rekapData.length>0&&(()=>{
                    const dates = [...new Set(rekapData.map(r=>r.tanggal))].sort()
                    const siswas = [...new Map(rekapData.map(r=>[r.user_id,{id:r.user_id,name:r.user_name,nis:r.nis}])).values()].sort((a,b)=>(a.name||'').localeCompare(b.name||'','id'))
                    return(
                      <div style={{ overflowX:'auto',WebkitOverflowScrolling:'touch' }}>
                        <table style={{ width:'100%',minWidth:400,borderCollapse:'collapse',fontSize:12 }}>
                          <thead>
                            <tr style={{ background:'#1e293b',color:'#fff' }}>
                              <th style={{ padding:'8px 12px',textAlign:'left',fontWeight:700,whiteSpace:'nowrap' }}>Nama</th>
                              <th style={{ padding:'8px 10px',fontWeight:700,whiteSpace:'nowrap',textAlign:'center' }}>NIS</th>
                              {dates.map(d=>(
                                <th key={d} style={{ padding:'6px 10px',fontWeight:700,whiteSpace:'nowrap',textAlign:'center',minWidth:72 }}>
                                  <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:3 }}>
                                    <span>{new Date(d).toLocaleDateString('id-ID',{day:'2-digit',month:'short'})}</span>
                                    <button
                                      onClick={()=>setDeletingRekap(d)}
                                      title={`Hapus rekap ${d}`}
                                      style={{ background:'#fee2e2',border:'none',borderRadius:4,padding:'1px 5px',cursor:'pointer',display:'flex',alignItems:'center',gap:2,color:'#b91c1c',fontSize:9,fontWeight:700,fontFamily:'inherit' }}>
                                      <span className="material-symbols-rounded" style={{fontSize:11}}>delete</span>
                                      Hapus
                                    </button>
                                  </div>
                                </th>
                              ))}
                              <th style={{ padding:'8px 10px',fontWeight:700,whiteSpace:'nowrap',textAlign:'center' }}>Absen</th>
                            </tr>
                          </thead>
                          <tbody>
                            {siswas.map((s,i)=>{
                              const totalAbsen = dates.filter(d=>{
                                const rec=rekapData.find(r=>r.user_id===s.id&&r.tanggal===d)
                                return rec&&!(rec.status_kehadiran==='hadir'||rec.hadir)
                              }).length
                              return(
                                <tr key={s.id} style={{ borderBottom:'1px solid #f1f5f9',background:i%2===0?'#fff':'#f8fafc' }}>
                                  <td style={{ padding:'8px 12px',fontWeight:600,color:'#1e293b' }}>{s.name}</td>
                                  <td style={{ padding:'8px 10px',textAlign:'center',fontFamily:'monospace',color:'#64748b' }}>{s.nis||'-'}</td>
                                  {dates.map(d=>{
                                    const rec=rekapData.find(r=>r.user_id===s.id&&r.tanggal===d)
                                    if(!rec) return <td key={d} style={{ padding:'8px 10px',textAlign:'center',color:'#cbd5e1' }}>-</td>
                                    return(
                                      <td key={d} style={{ padding:'8px 10px',textAlign:'center' }}>
                                        <span style={{ display:'inline-block',width:28,height:28,borderRadius:'50%',
                                          background:rec.status_kehadiran==='hadir'||rec.hadir?'#dcfce7':rec.status_kehadiran==='sakit'?'#fef3c7':rec.status_kehadiran==='izin'?'#ede9fe':'#fee2e2',
                                          color:rec.status_kehadiran==='hadir'||rec.hadir?'#16a34a':rec.status_kehadiran==='sakit'?'#92400e':rec.status_kehadiran==='izin'?'#5b21b6':'#dc2626',
                                          fontWeight:900,fontSize:11,lineHeight:'28px',textAlign:'center' }}>
                                          {rec.status_kehadiran==='hadir'||rec.hadir?'H':rec.status_kehadiran==='sakit'?'S':rec.status_kehadiran==='izin'?'I':'A'}
                                        </span>
                                      </td>
                                    )
                                  })}
                                  <td style={{ padding:'8px 10px',textAlign:'center' }}>
                                    {totalAbsen>0
                                      ? <span style={{ fontWeight:700,color:'#dc2626' }}>{totalAbsen}x</span>
                                      : <span style={{ color:'#16a34a',fontWeight:700 }}>0</span>
                                    }
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )
                  })()}
                </div>
              </div>
            )}

            {/* ── LIVE MONITOR ── */}
            {tab==='live'&&(
              <div>
                <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10,flexWrap:'wrap',gap:8 }}>
                  <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                    <div style={{ width:3,height:18,borderRadius:2,background:'#dc2626' }}/>
                    <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Peserta Sedang Ujian</h3>
                    {liveEnabled && (
                      <span style={{ display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:700,color:'#dc2626' }}>
                        <span style={{ width:8,height:8,borderRadius:'50%',background:'#dc2626',display:'inline-block',animation:'live-pulse 1.5s ease-in-out infinite' }}/>LIVE
                      </span>
                    )}
                    <span style={{ fontSize:12,color:'#94a3b8',fontWeight:600 }}>({filteredSessions.length} peserta)</span>
                  </div>
                  <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                    {/* Toggle */}
                    <div style={{ display:'flex',alignItems:'center',gap:8,padding:'6px 12px',borderRadius:8,border:`1px solid ${liveEnabled?'#dc2626':'#e2e8f0'}`,background:liveEnabled?'#fef2f2':'#f8fafc',cursor:'pointer' }}
                      onClick={()=>setLiveEnabled(v=>!v)}>
                      <div style={{ width:34,height:18,borderRadius:99,background:liveEnabled?'#dc2626':'#cbd5e1',position:'relative',transition:'background .2s',flexShrink:0 }}>
                        <div style={{ position:'absolute',top:2,left:liveEnabled?'calc(100% - 16px)':2,width:14,height:14,borderRadius:'50%',background:'#fff',transition:'left .2s',boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
                      </div>
                      <span style={{ fontSize:11,fontWeight:700,color:liveEnabled?'#dc2626':'#94a3b8' }}>{liveEnabled?'LIVE ON':'LIVE OFF'}</span>
                    </div>
                    {liveEnabled && (
                      <button onClick={()=>{ loadSessions(); setLiveCountdown(15) }} style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
                        <span className="material-symbols-rounded" style={{ fontSize:16 }}>refresh</span> Refresh
                        <span style={{ fontSize:10, color:'#94a3b8', fontWeight:400 }}>({liveCountdown}s)</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Info saat live off */}
                {!liveEnabled && (
                  <div style={{ padding:'24px',borderRadius:10,background:'#f8fafc',border:'1px solid #e2e8f0',textAlign:'center',marginBottom:12 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:36,color:'#94a3b8',display:'block',marginBottom:8 }}>sensors_off</span>
                    <p style={{ fontWeight:700,fontSize:13,color:'#475569',margin:'0 0 4px' }}>Live Monitor Dinonaktifkan</p>
                    <p style={{ fontSize:12,color:'#94a3b8',margin:'0 0 14px' }}>Aktifkan untuk memantau peserta ujian secara realtime. Direkomendasikan hanya saat ujian berlangsung.</p>
                    <button onClick={()=>setLiveEnabled(true)}
                      style={{ padding:'8px 20px',borderRadius:8,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',display:'inline-flex',alignItems:'center',gap:6 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:16 }}>sensors</span> Aktifkan Live Monitor
                    </button>
                  </div>
                )}
                {liveEnabled && (<>
                <div style={{ display:'flex',gap:8,marginBottom:12,flexWrap:'wrap' }}>
                  <select value={liveKelas} onChange={e=>setLiveKelas(e.target.value)}
                    style={{ padding:'7px 10px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit',minWidth:130 }}>
                    <option value="">— Semua Kelas —</option>
                    {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                  </select>
                  <select value={liveRoom} onChange={e=>setLiveRoom(e.target.value)}
                    style={{ padding:'7px 10px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit',minWidth:160 }}>
                    <option value="">— Semua Room —</option>
                    {rooms.filter(r=>r.is_active).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  {(liveKelas||liveRoom)&&(
                    <button onClick={()=>{setLiveKelas('');setLiveRoom('')}}
                      style={{ padding:'7px 10px',borderRadius:8,border:'1.5px solid #fca5a5',background:'#fee2e2',fontSize:12,fontWeight:600,color:'#dc2626',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:14 }}>close</span> Reset
                    </button>
                  )}
                </div>
                {filteredSessions.length===0?(
                  <div style={{ textAlign:'center',padding:40,color:'#94a3b8',fontSize:13,background:'#fff',borderRadius:12,border:'1px solid #e2e8f0' }}>
                    <span className="material-symbols-rounded" style={{ fontSize:48,display:'block',marginBottom:8 }}>radio_button_unchecked</span>
                    {sessions.length===0?'Tidak ada peserta yang sedang ujian':'Tidak ada peserta yang cocok dengan filter'}
                  </div>
                ):(
                  <div style={{ background:'#fff',borderRadius:12,overflow:'hidden',border:'1px solid #e2e8f0' }}>
                    <div style={{ overflowX:'auto',WebkitOverflowScrolling:'touch' }}>
                      <table style={{ width:'100%',minWidth:480,borderCollapse:'collapse',fontSize:13 }}>
                        <thead>
                          <tr style={{ background:'#1e293b',color:'#fff' }}>
                            {['Status','Peserta','Kelas','Room','Pelanggaran','Aksi'].map(h=>(
                              <th key={h} style={{ padding:'10px 12px',textAlign:'left',fontSize:11,fontWeight:700,whiteSpace:'nowrap' }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSessions.map(s=>{
                            const isActive=(Date.now()-new Date(s.last_ping))<30000
                            const viol=s.violations||0
                            return(
                              <tr key={s.id} style={{ borderBottom:'1px solid #f1f5f9',background:viol>=6?'#fff5f5':viol>=4?'#fffbeb':undefined }}>
                                <td style={{ padding:'10px 12px' }}>
                                  <span style={{ display:'flex',alignItems:'center',gap:5,fontSize:12,fontWeight:700,color:isActive?'#16a34a':'#94a3b8' }}>
                                    <span style={{ width:8,height:8,borderRadius:'50%',background:isActive?'#16a34a':'#94a3b8',display:'inline-block',animation:isActive?'live-pulse 1.5s ease-in-out infinite':undefined }}/>
                                    {isActive?'Aktif':'Idle'}
                                  </span>
                                </td>
                                <td style={{ padding:'10px 12px' }}>
                                  <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                                    <div style={{ width:28,height:28,borderRadius:'50%',background:'#e8f0fb',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:11,color:'#1976d2',flexShrink:0 }}>
                                      {(s.user_name||'?').charAt(0).toUpperCase()}
                                    </div>
                                    <span style={{ fontWeight:600,fontSize:13 }}>{s.user_name}</span>
                                  </div>
                                </td>
                                <td style={{ padding:'10px 12px' }}>
                                  {s.kelas?<span style={{ fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:4,background:'#f1f5f9',color:'#334155' }}>{s.kelas}</span>:<span style={{ fontSize:12,color:'#94a3b8' }}>-</span>}
                                </td>
                                <td style={{ padding:'10px 12px',fontSize:12,color:'#64748b' }}>{s.room_name}</td>
                                <td style={{ padding:'10px 12px' }}><ViolationBadge count={viol}/></td>
                                <td style={{ padding:'10px 12px' }}>
                                  <button onClick={()=>kickSession(s)}
                                    style={{ display:'flex',alignItems:'center',gap:5,padding:'5px 12px',borderRadius:6,border:'none',background:'#dc2626',color:'#fff',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap' }}>
                                    <span className="material-symbols-rounded" style={{ fontSize:13 }}>exit_to_app</span>
                                    Keluarkan
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                </>)}
              </div>
            )}

            {/* ── LOG BAN ── */}
            {tab==='bans' && (
              <div>
                <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10,flexWrap:'wrap',gap:8 }}>
                  <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                    <div style={{ width:3,height:18,borderRadius:2,background:'#dc2626' }}/>
                    <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>
                      Log Ban Peserta
                      <span style={{ fontWeight:400,color:'#94a3b8',marginLeft:6 }}>({bans.filter(b=>b._source==='room_only'||new Date(b.banned_until)>new Date()).length} aktif)</span>
                    </h3>
                  </div>
                  <button onClick={loadBans}
                    style={{ display:'flex',alignItems:'center',gap:5,padding:'6px 12px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
                    <span className="material-symbols-rounded" style={{ fontSize:15 }}>refresh</span> Refresh
                  </button>
                </div>

                <div style={{ position:'relative',marginBottom:10 }}>
                  <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                  <input type="text" placeholder="Cari nama peserta..." value={banSearch} onChange={e=>setBanSearch(e.target.value)}
                    style={{ width:'100%',padding:'8px 12px 8px 34px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                  {banSearch && <button onClick={()=>setBanSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}><span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span></button>}
                </div>

                {loadingBans ? (
                  <div style={{ textAlign:'center',padding:'32px 0',color:'#94a3b8' }}>
                    <div style={{ width:24,height:24,border:'3px solid #e2e8f0',borderTopColor:'#dc2626',borderRadius:'50%',animation:'spin .7s linear infinite',margin:'0 auto 8px' }}/>Memuat...
                  </div>
                ) : bans.length === 0 ? (
                  <div style={{ background:'#fff',borderRadius:10,border:'1px solid #e2e8f0',padding:'32px',textAlign:'center' }}>
                    <span className="material-symbols-rounded" style={{ fontSize:36,color:'#94a3b8',display:'block',marginBottom:8 }}>verified_user</span>
                    <p style={{ fontWeight:700,fontSize:13,color:'#475569',margin:'0 0 4px' }}>Tidak ada peserta yang di-ban</p>
                  </div>
                ) : (
                  <div style={{ display:'flex',flexDirection:'column',gap:8 }}>
                    {bans.filter(b=>!banSearch||b.profiles?.name?.toLowerCase().includes(banSearch.toLowerCase())).map((b)=>{
                      const isActive = b._source==='room_only' || new Date(b.banned_until) > new Date()
                      const name     = b.profiles?.name  || '—'
                      const kelas    = b.profiles?.kelas || ''
                      const nis      = b.profiles?.nis   || ''

                      // ── Tentukan label, warna, icon berdasarkan reason ──────
                      let reasonLabel, reasonColor, reasonIcon
                      if (b.reason === 'absensi') {
                        const sk = b.status_kehadiran || 'alfa'
                        reasonLabel = sk==='sakit'?'Absen Sakit':sk==='izin'?'Absen Izin':'Absen Alfa'
                        reasonColor = sk==='sakit'?'#b45309':sk==='izin'?'#5b21b6':'#b91c1c'
                        reasonIcon  = sk==='sakit'?'medical_services':sk==='izin'?'event_available':'cancel'
                      } else if (b.reason === 'violations') {
                        reasonLabel = '3× Pelanggaran'; reasonColor = '#854d0e'; reasonIcon = 'warning'
                      } else if (b._source === 'room_only') {
                        const rn = b.exam_rooms?.name || b.exam_rooms?.code || ''
                        reasonLabel = `Ban Room${rn?' '+rn:''}`; reasonColor = '#c2410c'; reasonIcon = 'meeting_room'
                      } else if (b.kicked_by_role === 'admin') {
                        reasonLabel = `Kick Admin${b.kicked_by_name?' ('+b.kicked_by_name+')':''}`; reasonColor = '#b91c1c'; reasonIcon = 'admin_panel_settings'
                      } else {
                        reasonLabel = `Kick Pengawas${b.kicked_by_name?' ('+b.kicked_by_name+')':''}`; reasonColor = '#6d28d9'; reasonIcon = 'supervisor_account'
                      }

                      // ── Nama room asal kick (dari global_bans.room_name atau room_bans.exam_rooms) ──
                      const kickRoomName = b.room_name || b.exam_rooms?.name || b.exam_rooms?.code || null

                      return (
                        <div key={b.id||b.user_id} style={{ borderRadius:12,border:`1.5px solid ${isActive?'#dc2626':'#cbd5e1'}`,background:isActive?'#fff1f2':'#f8fafc',overflow:'hidden' }}>
                          <div style={{ display:'flex',alignItems:'flex-start',gap:12,padding:'13px 14px' }}>
                            {/* Avatar */}
                            <div style={{ width:44,height:44,borderRadius:10,background:isActive?reasonColor:'#94a3b8',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontWeight:800,fontSize:16,flexShrink:0,boxShadow:isActive?`0 2px 8px ${reasonColor}55`:'none' }}>
                              {name.charAt(0).toUpperCase()}
                            </div>
                            <div style={{ flex:1,minWidth:0 }}>
                              {/* Nama + badges */}
                              <div style={{ display:'flex',alignItems:'center',gap:5,flexWrap:'wrap',marginBottom:5 }}>
                                <span style={{ fontWeight:700,fontSize:13,color:isActive?'#7f1d1d':'#1e293b' }}>{name}</span>
                                {kelas&&<span style={{ fontSize:10,padding:'2px 7px',borderRadius:20,background:'#dbeafe',color:'#1d4ed8',fontWeight:700 }}>{kelas}</span>}
                                {nis&&<span style={{ fontSize:10,padding:'2px 7px',borderRadius:20,background:'#f1f5f9',color:'#64748b',fontWeight:500,fontFamily:'monospace' }}>{nis}</span>}
                                <span style={{ display:'flex',alignItems:'center',gap:3,fontSize:10,padding:'2px 8px',borderRadius:20,background:isActive?'#dc2626':'#16a34a',color:'#fff',fontWeight:700 }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:11 }}>{isActive?'radio_button_checked':'check_circle'}</span>
                                  {isActive?'Aktif':'Berakhir'}
                                </span>
                              </div>
                              {/* Alasan badge */}
                              <div style={{ display:'inline-flex',alignItems:'center',gap:5,fontSize:11,padding:'4px 10px',borderRadius:6,background:isActive?reasonColor:'#64748b',color:'#fff',fontWeight:700,marginBottom:7,boxShadow:`0 1px 4px ${isActive?reasonColor+'55':'#00000022'}` }}>
                                <span className="material-symbols-rounded" style={{ fontSize:13 }}>{reasonIcon}</span>
                                {reasonLabel}
                              </div>
                              {/* Info waktu + room */}
                              <div style={{ display:'flex',flexDirection:'column',gap:3 }}>
                                <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#64748b' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:13,color:'#94a3b8' }}>schedule</span>
                                  Diblokir: <strong style={{color:'#334155'}}>{new Date(b.banned_at).toLocaleString('id-ID',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</strong>
                                </div>
                                {/* Tampilkan nama room untuk kick & room_only */}
                                {kickRoomName && (b.reason==='kicked'||b._source==='room_only') && (
                                  <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#64748b' }}>
                                    <span className="material-symbols-rounded" style={{ fontSize:13,color:'#94a3b8' }}>meeting_room</span>
                                    Room: <strong style={{color:'#334155'}}>{kickRoomName}</strong>
                                  </div>
                                )}
                                {b._source!=='room_only' && b.reason==='absensi' && (
                                  <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:isActive?'#dc2626':'#94a3b8' }}>
                                    <span className="material-symbols-rounded" style={{ fontSize:13 }}>timer_off</span>
                                    Berakhir: <strong>{new Date(b.banned_until).toLocaleString('id-ID',{weekday:'long',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</strong>
                                  </div>
                                )}
                                {(b._source==='room_only' || b.reason==='kicked' || b.reason==='violations') && (
                                  <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:isActive?'#b45309':'#94a3b8' }}>
                                    <span className="material-symbols-rounded" style={{ fontSize:13 }}>manage_accounts</span>
                                    Berakhir: <strong>Tergantung Admin/Pengawas</strong>
                                  </div>
                                )}
                              </div>
                            </div>
                            {/* Hapus ban */}
                            {isActive && (
                              <button onClick={()=>removeBan(b._source==='global'?b.id:null, b.user_id, name)}
                                style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:3,padding:'8px 11px',borderRadius:8,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:10,cursor:'pointer',fontFamily:'inherit',flexShrink:0,lineHeight:1.3,boxShadow:'0 2px 8px rgba(220,38,38,0.4)',transition:'opacity .15s' }}
                                onMouseEnter={e=>e.currentTarget.style.opacity='0.85'}
                                onMouseLeave={e=>e.currentTarget.style.opacity='1'}>
                                <span className="material-symbols-rounded" style={{ fontSize:18 }}>person_remove</span>
                                Hapus Ban
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

          </div>
        </main>
      </div>
      <style>{`
        @keyframes live-pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.4;transform:scale(0.85)} }
        @keyframes spin { to { transform:rotate(360deg) } }
      `}</style>

      {/* ── Modal Log Generate Kode ── */}
      {logModal && (
        <div style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:100,display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}
          onClick={e=>{ if(e.target===e.currentTarget){ setLogModal(false) } }}>
          <div style={{ background:'#fff',borderRadius:14,padding:'24px 20px',width:'100%',maxWidth:460,maxHeight:'85vh',display:'flex',flexDirection:'column',gap:14,boxShadow:'0 8px 32px rgba(0,0,0,0.18)' }}>
            {/* Header */}
            <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between' }}>
              <h3 style={{ fontWeight:700,fontSize:16,margin:0,color:'#1e293b' }}>Log Generate Kode Room</h3>
              <button onClick={()=>setLogModal(false)} style={{ background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:4 }}>
                <span className="material-symbols-rounded" style={{ fontSize:20 }}>close</span>
              </button>
            </div>

            {/* Info room */}
            {logRoom && (
              <div style={{ padding:'10px 14px',background:'#eff6ff',borderRadius:8,border:'1px solid #bfdbfe' }}>
                <p style={{ fontSize:13,fontWeight:700,color:'#1e293b',margin:'0 0 2px' }}>{logRoom.name}</p>
                <p style={{ fontSize:11,color:'#64748b',margin:0 }}>
                  Kode aktif: <span style={{ fontFamily:'monospace',fontWeight:700,color:'#1976d2' }}>{logRoom.code}</span>
                </p>
              </div>
            )}

            {/* Isi log */}
            <div style={{ flex:1,overflowY:'auto' }}>
              {loadingLogs ? (
                <div style={{ textAlign:'center',padding:'24px 0',color:'#94a3b8' }}>
                  <div style={{ width:24,height:24,border:'3px solid #e2e8f0',borderTopColor:'#1976d2',borderRadius:'50%',animation:'spin .7s linear infinite',margin:'0 auto 8px' }}/>
                  Memuat log...
                </div>
              ) : codeLogs.length === 0 ? (
                <div style={{ textAlign:'center',padding:'24px 0',color:'#94a3b8',fontSize:13 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:32,display:'block',marginBottom:8 }}>history</span>
                  Belum ada log generate kode
                </div>
              ) : (
                <div style={{ display:'flex',flexDirection:'column',gap:8 }}>
                  {codeLogs.map((log,i) => (
                    <div key={log.id||i} style={{ padding:'10px 14px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0',display:'flex',alignItems:'flex-start',gap:12 }}>
                      <div style={{ width:36,height:36,borderRadius:'50%',background:log.generated_by_role==='admin'?'#d97706':log.generated_by_role==='pengawas'?'#0891b2':'#1976d2',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                        <span className="material-symbols-rounded" style={{ fontSize:18,color:'#fff' }}>person</span>
                      </div>
                      <div style={{ flex:1,minWidth:0 }}>
                        <div style={{ display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:2 }}>
                          <span style={{ fontWeight:700,fontSize:13,color:'#1e293b' }}>{log.generated_by_name}</span>
                          <span style={{ fontSize:10,padding:'2px 6px',borderRadius:10,background:log.generated_by_role==='admin'?'#d97706':log.generated_by_role==='guru'?'#7c3aed':log.generated_by_role==='pengawas'?'#0891b2':'#1976d2',color:'#fff',fontWeight:700,textTransform:'uppercase' }}>
                            {log.generated_by_role}
                          </span>
                        </div>
                        <p style={{ fontSize:11,color:'#64748b',margin:'0 0 4px' }}>
                          {new Date(log.created_at).toLocaleString('id-ID',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
                        </p>
                        <p style={{ fontSize:12,color:'#475569',margin:0 }}>
                          Generate kode: <span style={{ fontFamily:'monospace',fontWeight:900,color:'#1976d2',letterSpacing:2 }}>{log.new_code}</span>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button onClick={()=>setLogModal(false)}
              style={{ padding:'10px',borderRadius:8,border:'1px solid #e2e8f0',background:'#f8fafc',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
              Tutup
            </button>
          </div>
        </div>
      )}
      {/* ── Konfirmasi Hapus Rekap Absensi ── */}
      {deletingRekap && (
        <div style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.55)',zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}>
          <div style={{ background:'#fff',borderRadius:16,padding:28,maxWidth:380,width:'100%',boxShadow:'0 20px 60px rgba(0,0,0,0.25)',display:'flex',flexDirection:'column',gap:16 }}>
            <div style={{ display:'flex',alignItems:'center',gap:10 }}>
              <span className="material-symbols-rounded" style={{ fontSize:28,color:'#dc2626' }}>warning</span>
              <p style={{ fontWeight:800,fontSize:15,color:'#1e293b',margin:0 }}>Hapus Rekap Absensi?</p>
            </div>
            <div style={{ background:'#fef2f2',borderRadius:10,padding:'12px 14px',border:'1px solid #fecaca' }}>
              <p style={{ margin:'0 0 6px',fontSize:13,color:'#991b1b',fontWeight:700 }}>
                Tanggal: {new Date(deletingRekap).toLocaleDateString('id-ID',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}
              </p>
              <p style={{ margin:0,fontSize:12,color:'#7f1d1d',lineHeight:1.6 }}>
                Semua data absensi kelas <strong>{rekapKelas}</strong> pada tanggal ini akan dihapus. Siswa yang sebelumnya ditandai tidak hadir akan dipulihkan aksesnya ke ujian.
              </p>
            </div>
            <p style={{ margin:0,fontSize:12,color:'#64748b' }}>Aksi ini tidak dapat dibatalkan. Lanjutkan?</p>
            <div style={{ display:'flex',gap:10,justifyContent:'flex-end' }}>
              <button onClick={()=>setDeletingRekap(null)}
                style={{ padding:'8px 18px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#f8fafc',color:'#475569',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
                Batal
              </button>
              <button onClick={()=>deleteRekapTanggal(deletingRekap)}
                style={{ padding:'8px 18px',borderRadius:8,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:6 }}>
                <span className="material-symbols-rounded" style={{ fontSize:16 }}>delete_forever</span>
                Ya, Hapus Rekap
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
