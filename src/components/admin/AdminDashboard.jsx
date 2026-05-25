import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { Btn, Icon, Modal, Input, Select, Textarea, EmptyState, SectionHeader, Badge } from '../shared/UI'
import { exportResultsToExcel } from '../../utils/exportExcel'
import ImportSiswa from './ImportSiswa'
import LatexRenderer from '../shared/LatexRenderer'
import { processImageUrl, isGoogleDriveUrl } from '../../utils/imageUrl'


// ── CropModal (sama persis dengan GuruDashboard) ──────────────────────────
function CropModal({ src, onConfirm, onCancel }) {
  const canvasRef    = useRef()
  const containerRef = useRef()
  const [drag, setDrag]       = useState(null)
  const [box, setBox]         = useState(null)
  const [imgEl, setImgEl]     = useState(null)
  const [scale, setScale]     = useState(1)
  const [aspect, setAspect]   = useState(null)
  const [corsError, setCorsError] = useState(false)
  const HANDLE = 10

  function isExternalUrl(url) {
    if (!url) return false
    if (url.startsWith('data:') || url.startsWith('blob:')) return false
    return true
  }

  useEffect(() => {
    if (!src) return
    setCorsError(false); setImgEl(null); setBox(null)
    const img = new Image()
    if (isExternalUrl(src)) img.crossOrigin = 'anonymous'
    img.onload = () => {
      const maxW = Math.min(window.innerWidth * 0.85, 600)
      const maxH = window.innerHeight * 0.5
      const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1)
      setScale(s); setImgEl(img)
      const dw = Math.round(img.naturalWidth * s), dh = Math.round(img.naturalHeight * s)
      const initW = Math.round(dw * 0.8), initH = Math.round(dh * 0.8)
      setBox({ x: Math.round((dw - initW) / 2), y: Math.round((dh - initH) / 2), w: initW, h: initH })
    }
    img.onerror = () => {
      if (isExternalUrl(src)) {
        const img2 = new Image()
        img2.onload = () => setCorsError(true)
        img2.onerror = () => setCorsError(true)
        img2.src = src
      } else { setCorsError(true) }
    }
    img.src = src
  }, [src])

  useEffect(() => {
    if (!canvasRef.current || !imgEl || !box || !scale) return
    const dw = Math.round(imgEl.naturalWidth * scale), dh = Math.round(imgEl.naturalHeight * scale)
    const cv = canvasRef.current; cv.width = dw; cv.height = dh
    const ctx = cv.getContext('2d')
    try {
      ctx.drawImage(imgEl, 0, 0, dw, dh)
      ctx.fillStyle = 'rgba(0,0,0,0.50)'; ctx.fillRect(0, 0, dw, dh)
      ctx.clearRect(box.x, box.y, box.w, box.h)
      ctx.drawImage(imgEl, box.x / scale, box.y / scale, box.w / scale, box.h / scale, box.x, box.y, box.w, box.h)
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.setLineDash([]); ctx.strokeRect(box.x, box.y, box.w, box.h)
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1
      for (let r = 1; r < 3; r++) {
        ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h * r / 3); ctx.lineTo(box.x + box.w, box.y + box.h * r / 3); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(box.x + box.w * r / 3, box.y); ctx.lineTo(box.x + box.w * r / 3, box.y + box.h); ctx.stroke()
      }
      const corners = [[box.x, box.y], [box.x+box.w, box.y], [box.x, box.y+box.h], [box.x+box.w, box.y+box.h]]
      ctx.fillStyle = '#ffffff'
      corners.forEach(([cx, cy]) => { ctx.fillRect(cx - HANDLE/2, cy - HANDLE/2, HANDLE, HANDLE) })
    } catch { setCorsError(true) }
  }, [imgEl, box, scale])

  function clampBox(b, dw, dh) {
    const minSz = 40; let { x, y, w, h } = b
    w = Math.max(minSz, w); h = Math.max(minSz, h)
    x = Math.max(0, Math.min(x, dw - w)); y = Math.max(0, Math.min(y, dh - h))
    if (x + w > dw) w = dw - x; if (y + h > dh) h = dh - y
    return { x, y, w, h }
  }
  function getCornerAt(px, py) {
    if (!box) return null
    const corners = [{ name:'tl',x:box.x,y:box.y },{ name:'tr',x:box.x+box.w,y:box.y },{ name:'bl',x:box.x,y:box.y+box.h },{ name:'br',x:box.x+box.w,y:box.y+box.h }]
    return corners.find(c => Math.abs(px-c.x) <= HANDLE && Math.abs(py-c.y) <= HANDLE)?.name ?? null
  }
  function getPos(e) {
    const rect = canvasRef.current.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e
    return { px: t.clientX - rect.left, py: t.clientY - rect.top }
  }
  function onDown(e) {
    e.preventDefault(); const { px, py } = getPos(e); const corner = getCornerAt(px, py)
    if (corner) { setDrag({ type:'resize', corner, startX:px, startY:py, startBox:{ ...box } }) }
    else if (box && px>=box.x && px<=box.x+box.w && py>=box.y && py<=box.y+box.h) { setDrag({ type:'move', startX:px, startY:py, startBox:{ ...box } }) }
  }
  const onMove = useCallback((e) => {
    if (!drag || !imgEl) return; e.preventDefault()
    const { px, py } = getPos(e); const dx = px - drag.startX, dy = py - drag.startY
    const dw = Math.round(imgEl.naturalWidth * scale), dh = Math.round(imgEl.naturalHeight * scale); const sb = drag.startBox
    if (drag.type === 'move') { setBox(clampBox({ ...sb, x: sb.x+dx, y: sb.y+dy }, dw, dh)) }
    else {
      let { x, y, w, h } = sb; const c = drag.corner
      if (c==='tl') { x=sb.x+dx; y=sb.y+dy; w=sb.w-dx; h=sb.h-dy } else if (c==='tr') { y=sb.y+dy; w=sb.w+dx; h=sb.h-dy }
      else if (c==='bl') { x=sb.x+dx; w=sb.w-dx; h=sb.h+dy } else if (c==='br') { w=sb.w+dx; h=sb.h+dy }
      if (aspect) { h = w / aspect }
      setBox(clampBox({ x, y, w: Math.max(40, w), h: Math.max(40, h) }, dw, dh))
    }
  }, [drag, imgEl, scale, aspect])
  const onUp = useCallback(() => setDrag(null), [])
  function getCursor(e) {
    if (!canvasRef.current || !box) return; const { px, py } = getPos(e); const corner = getCornerAt(px, py)
    const cursors = { tl:'nwse-resize', tr:'nesw-resize', bl:'nesw-resize', br:'nwse-resize' }
    if (corner) { canvasRef.current.style.cursor = cursors[corner] }
    else if (px>=box.x && px<=box.x+box.w && py>=box.y && py<=box.y+box.h) { canvasRef.current.style.cursor = 'move' }
    else { canvasRef.current.style.cursor = 'default' }
  }
  function confirmCrop() {
    if (!imgEl || !box || !scale) return
    const out = document.createElement('canvas')
    const srcX = Math.round(box.x/scale), srcY = Math.round(box.y/scale), srcW = Math.round(box.w/scale), srcH = Math.round(box.h/scale)
    out.width = srcW; out.height = srcH; out.getContext('2d').drawImage(imgEl, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH)
    out.toBlob(blob => { const url = URL.createObjectURL(blob); onConfirm(url, blob) }, 'image/jpeg', 0.92)
  }
  const ASPECTS = [{ label:'Bebas', val:null },{ label:'1:1', val:1 },{ label:'4:3', val:4/3 },{ label:'16:9', val:16/9 }]
  if (!src) return null
  if (corsError) {
    return (
      <div style={{ position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,0.85)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:16 }}>
        <div style={{ background:'#1e293b',borderRadius:16,overflow:'hidden',maxWidth:440,width:'100%',boxShadow:'0 25px 60px rgba(0,0,0,0.7)' }}>
          <div style={{ padding:'14px 18px',borderBottom:'1px solid rgba(255,255,255,0.1)',display:'flex',alignItems:'center',gap:8 }}>
            <span className="material-symbols-rounded" style={{fontSize:18,color:'#f59e0b'}}>warning</span>
            <span style={{ color:'#fff',fontWeight:700,fontSize:14 }}>Crop Tidak Tersedia</span>
          </div>
          <div style={{ padding:'20px 18px' }}>
            <div style={{ marginBottom:14,borderRadius:8,overflow:'hidden',background:'#0f172a',display:'flex',alignItems:'center',justifyContent:'center',minHeight:100 }}>
              <img src={src} alt="preview" style={{ maxWidth:'100%',maxHeight:160,objectFit:'contain' }} onError={e=>e.target.style.display='none'}/>
            </div>
            <div style={{ padding:'10px 14px',borderRadius:8,background:'rgba(245,158,11,0.15)',border:'1px solid rgba(245,158,11,0.35)',marginBottom:14 }}>
              <p style={{ color:'#fbbf24',fontSize:12,fontWeight:600,margin:'0 0 5px',display:'flex',alignItems:'center',gap:5 }}>
                <span className="material-symbols-rounded" style={{fontSize:14}}>info</span> Gambar dari URL eksternal tidak dapat di-crop
              </p>
              <p style={{ color:'rgba(255,255,255,0.6)',fontSize:11,margin:0,lineHeight:1.6 }}>
                Gambar dari Google Drive, Supabase, atau URL eksternal lain tidak mengizinkan browser membaca pikselnya (kebijakan CORS). Kamu tetap bisa memakai gambar ini tanpa crop, atau upload file gambar langsung untuk bisa di-crop.
              </p>
            </div>
            <div style={{ display:'flex',gap:8 }}>
              <button type="button" onClick={onCancel} style={{ flex:1,padding:'9px',borderRadius:8,border:'1.5px solid rgba(255,255,255,0.2)',background:'transparent',color:'rgba(255,255,255,0.7)',fontWeight:600,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>Batal</button>
              <button type="button" onClick={()=>onConfirm(src, null)} style={{ flex:2,padding:'9px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',justifyContent:'center',gap:6 }}>
                <span className="material-symbols-rounded" style={{fontSize:15}}>check</span> Gunakan Tanpa Crop
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div style={{ position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,0.85)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:16 }}>
      <div style={{ background:'#1e293b',borderRadius:16,overflow:'hidden',maxWidth:640,width:'100%',boxShadow:'0 25px 60px rgba(0,0,0,0.7)' }}>
        <div style={{ padding:'12px 16px',borderBottom:'1px solid rgba(255,255,255,0.1)',display:'flex',alignItems:'center',justifyContent:'space-between' }}>
          <span style={{ color:'#fff',fontWeight:700,fontSize:14,display:'flex',alignItems:'center',gap:6 }}>
            <span className="material-symbols-rounded" style={{fontSize:18}}>crop</span> Crop Gambar
          </span>
          <div style={{ display:'flex',gap:4 }}>
            {ASPECTS.map(a => (
              <button key={String(a.val)} type="button" onClick={()=>setAspect(a.val)}
                style={{ padding:'3px 9px',borderRadius:5,border:'1.5px solid',fontSize:11,fontWeight:700,cursor:'pointer',background:aspect===a.val?'#3b82f6':'transparent',borderColor:aspect===a.val?'#3b82f6':'rgba(255,255,255,0.3)',color:aspect===a.val?'#fff':'rgba(255,255,255,0.6)' }}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
        <div ref={containerRef} style={{ overflowX:'auto',padding:16,display:'flex',justifyContent:'center',background:'#0f172a' }}>
          {!imgEl && <div style={{ color:'rgba(255,255,255,0.5)',fontSize:13,padding:40 }}>Memuat gambar…</div>}
          <canvas ref={canvasRef} style={{ display:imgEl?'block':'none', maxWidth:'100%', touchAction:'none', borderRadius:4 }}
            onMouseDown={onDown} onMouseMove={e=>{onMove(e);getCursor(e)}} onMouseUp={onUp} onMouseLeave={onUp}
            onTouchStart={onDown} onTouchMove={onMove} onTouchEnd={onUp}/>
        </div>
        <div style={{ padding:'12px 16px',borderTop:'1px solid rgba(255,255,255,0.1)',display:'flex',gap:8,justifyContent:'flex-end' }}>
          <button type="button" onClick={onCancel} style={{ padding:'8px 18px',borderRadius:8,border:'1.5px solid rgba(255,255,255,0.2)',background:'transparent',color:'rgba(255,255,255,0.7)',fontWeight:600,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>Batal</button>
          <button type="button" onClick={confirmCrop} style={{ padding:'8px 18px',borderRadius:8,border:'none',background:'#3b82f6',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:6 }}>
            <span className="material-symbols-rounded" style={{fontSize:16}}>check</span> Terapkan Crop
          </button>
        </div>
      </div>
    </div>
  )
}

// Export akun pengguna ke Excel — dipisah per sheet berdasarkan role
async function exportUsersToExcel(users, roleFilter) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()

  const ROLES = roleFilter
    ? [roleFilter]
    : ['peserta', 'guru', 'pengawas', 'admin']

  const LABELS = { peserta:'Peserta', guru:'Guru', pengawas:'Pengawas', admin:'Admin' }

  for (const role of ROLES) {
    const list = users.filter(u => u.role === role)
    if (!list.length) continue
    const sorted = [...list].sort((a,b) => {
      if (role === 'peserta') return (a.kelas||'').localeCompare(b.kelas||'','id') || (a.name||'').localeCompare(b.name||'','id')
      return (a.name||'').localeCompare(b.name||'','id')
    })
    const rows = sorted.map((u,i) => {
      const base = { 'No': i+1, 'Nama': u.name||'', 'Password': u.plain_password||'' }
      if (role === 'peserta') return { ...base, 'Kelas': u.kelas||'', 'NIS/NIPD': u.nis||'' }
      return base
    })
    const ws = XLSX.utils.json_to_sheet(rows)
    ws['!cols'] = role === 'peserta'
      ? [5,32,18,10,14].map(w=>({wch:w}))
      : [5,32,18].map(w=>({wch:w}))
    XLSX.utils.book_append_sheet(wb, ws, LABELS[role])
  }

  const suffix = roleFilter ? `-${roleFilter}` : '-semua'
  XLSX.writeFile(wb, `akun${suffix}-${new Date().toISOString().slice(0,10)}.xlsx`)
}

const TABS = [
  { id:'overview', label:'Overview',     icon:'dashboard' },
  { id:'users',    label:'Pengguna',     icon:'people' },
  { id:'rooms',    label:'Room Ujian',   icon:'meeting_room' },
  { id:'results',  label:'Hasil Ujian',  icon:'leaderboard' },
  { id:'soal',     label:'Bank Soal',    icon:'quiz' },
  { id:'live',     label:'Live Monitor', icon:'radio_button_checked' },
  { id:'bans',     label:'Log Ban',      icon:'block' },
]

const KELAS_LIST = ['X A','X B','X C','X D','X E','X F','XI A','XI B','XI C','XI D','XI E','XI F','XII A','XII B','XII C','XII D','XII E','XII F']

function BarChart({ data }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <div style={{ display:'flex', alignItems:'flex-end', gap:12, height:160, padding:'8px 0' }}>
      {data.map((d, i) => {
        const pct = Math.round((d.value / max) * 100)
        return (
          <div key={i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:6, height:'100%', justifyContent:'flex-end' }}>
            <span style={{ fontSize:13, fontWeight:800, color:d.color, fontFamily:'monospace' }}>{d.value}</span>
            <div style={{ width:'100%', borderRadius:'6px 6px 0 0', background:d.color, height:`${Math.max(pct, 4)}%`, transition:'height .8s ease', opacity:0.9 }}/>
            <span style={{ fontSize:10, color:'#757575', textAlign:'center', lineHeight:1.3, fontWeight:600 }}>{d.label}</span>
          </div>
        )
      })}
    </div>
  )
}

// Komponen badge pelanggaran dengan warna progresif
function ViolationBadge({ count }) {
  if (!count || count === 0) return <span style={{ color:'#94a3b8', fontSize:12 }}>-</span>
  const color = count >= 3 ? '#dc2626' : count === 2 ? '#d97706' : '#f59e0b'
  const bg    = count >= 3 ? '#fee2e2' : count === 2 ? '#fef3c7' : '#fffbeb'
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 10px', borderRadius:20, background:bg, border:`1px solid ${color}`, fontSize:12, fontWeight:700, color }}>
      <span className="material-symbols-rounded" style={{ fontSize:13 }}>warning</span>
      {count}x
    </span>
  )
}

export default function AdminDashboard() {
  const { profile } = useAuth()
  const toast = useToast()
  const [tab, setTab]             = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [users, setUsers]         = useState([])
  const [rooms, setRooms]         = useState([])
  const [results, setResults]     = useState([])
  const [soals, setSoals]         = useState([])
  const [adminFilterTanpaPaket, setAdminFilterTanpaPaket] = useState(false)
  const [adminUnassignedCount, setAdminUnassignedCount] = useState(0)
  const [sessions, setSessions]   = useState([])
  const [loading, setLoading]     = useState(false)
  const [stats, setStats]         = useState({ users:0, rooms:0, results:0, soals:0 })
  const [editUser, setEditUser]   = useState(null)
  const [editRole, setEditRole]   = useState('')
  const [editName, setEditName]   = useState('')
  const [editCustomRole, setEditCustomRole] = useState('')
  const [savingU, setSavingU]     = useState(false)
  const [roomFilter, setRoomFilter]   = useState('')
  const [guruFilter, setGuruFilter]         = useState('')
  const [resultKelasFilter, setResultKelasFilter] = useState('')
  // Live monitor filters
  const [liveKelasFilter, setLiveKelasFilter] = useState('')
  const [liveRoomFilter, setLiveRoomFilter]   = useState('')
  const liveChannelRef                         = useRef(null)
  const [liveEnabled, setLiveEnabled]          = useState(false)
  const [liveCountdown, setLiveCountdown]      = useState(15)
  const liveEnabledRef                          = useRef(false)
  // Ban log
  const [bans, setBans]                        = useState([])
  const [loadingBans, setLoadingBans]          = useState(false)
  const [banSearch, setBanSearch]              = useState('')

  // Edit room waktu
  const [editRoomModal, setEditRoomModal] = useState(false)
  const [editRoomData, setEditRoomData]   = useState(null)
  const [erStartTime, setErStartTime]     = useState('')
  const [erEndTime, setErEndTime]         = useState('')
  const [erSoalCount, setErSoalCount]     = useState('')
  const [erPaketId, setErPaketId]         = useState('')
  const [erPaketList, setErPaketList]     = useState([])
  const [savingER, setSavingER]           = useState(false)
  // Log generate kode
  const [logModal, setLogModal]     = useState(false)
  const [logRoom, setLogRoom]       = useState(null)
  const [codeLogs, setCodeLogs]     = useState([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  // Edit password
  const [editNewPass, setEditNewPass]   = useState('')
  const [showEditPass, setShowEditPass] = useState(false)
  // Cek password
  const [checkPassModal, setCheckPassModal] = useState(false)
  const [checkPassUser, setCheckPassUser]   = useState(null)
  const [checkPassValue, setCheckPassValue] = useState('')
  const [showCheckPass, setShowCheckPass]   = useState(false)
  const [savingPass, setSavingPass]         = useState(false)

  // Create user (universal)
  const [createUserModal, setCreateUserModal]   = useState(false)
  const [cuName, setCuName]     = useState('')
  const [cuRole, setCuRole]     = useState('peserta')
  const [cuKelas, setCuKelas]   = useState('')
  const [cuNis, setCuNis]       = useState('')
  const [cuPass, setCuPass]     = useState('')
  const [cuCustomRole, setCuCustomRole] = useState('')
  const [savingCu, setSavingCu] = useState(false)
  // Edit NIS
  const [editNis, setEditNis]   = useState('')

  // Filter pengguna
  const [userKelasFilter, setUserKelasFilter] = useState('')
  const [userRoleFilter, setUserRoleFilter]   = useState('')
  const [userSearch, setUserSearch]           = useState('')
  const [showExportMenu, setShowExportMenu]   = useState(false)
  const exportMenuRef                         = useRef(null)
  const [roomSearch, setRoomSearch]           = useState('')
  const [resultSearch, setResultSearch]       = useState('')
  const [soalSearch, setSoalSearch]           = useState('')
  // Edit soal admin
  const [editSoalModal, setEditSoalModal]     = useState(false)
  const [editSoalData, setEditSoalData]       = useState(null)
  const [esTitle, setEsTitle]                 = useState('')
  const [esQuestion, setEsQuestion]           = useState('')
  const [esOpts, setEsOpts]                   = useState(['','','',''])
  const [esOptImgs, setEsOptImgs]             = useState(['','','','',''])
  const [esOptImgMode, setEsOptImgMode]       = useState(['none','none','none','none','none'])
  const [esAnswer, setEsAnswer]               = useState('')
  const [esPoints, setEsPoints]               = useState(10)
  const [esImageUrl, setEsImageUrl]           = useState('')
  const [esImageUrlInput, setEsImageUrlInput] = useState('')
  const [esImgInputMode, setEsImgInputMode]   = useState('upload')
  const [esImgPreviewOk, setEsImgPreviewOk]   = useState(true)
  const [esUploadingImg, setEsUploadingImg]   = useState(false)
  const [esCropSrc, setEsCropSrc]             = useState(null)
  const [esCropCallback, setEsCropCallback]   = useState(null)
  const [savingES, setSavingES]               = useState(false)
  const esImgRef                              = useRef()
  const [liveSearch, setLiveSearch]           = useState('')
  const [selectedUsers, setSelectedUsers]     = useState(new Set())
  const [deletingBulk, setDeletingBulk]       = useState(false)

  // Create room (as guru)
  const [createRoomModal, setCreateRoomModal] = useState(false)
  const [crGuruId, setCrGuruId]       = useState('')
  const [crName, setCrName]           = useState('')
  const [crSoalCount, setCrSoalCount] = useState('')
  const [crStartTime, setCrStartTime] = useState('')
  const [crEndTime, setCrEndTime]     = useState('')
  const [crShuffle, setCrShuffle]     = useState(true)
  const [crPaketId, setCrPaketId]     = useState('')
  const [crPaketList, setCrPaketList] = useState([])
  const [savingCr, setSavingCr]       = useState(false)

  // Load live monitor state from Supabase on mount
  useEffect(() => {
    async function loadLiveState() {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'live_monitor_enabled')
        .single()
      if (data) {
        const val = data.value === 'true' || data.value === true
        liveEnabledRef.current = val
        setLiveEnabled(val)
      }
    }
    loadLiveState()
  }, [])

  async function setLiveEnabledPersist(val) {
    liveEnabledRef.current = val
    setLiveEnabled(val)
    await supabase.from('app_settings').upsert(
      { key: 'live_monitor_enabled', value: String(val) },
      { onConflict: 'key' }
    )
  }

  useEffect(() => { loadAll() }, [])
  useEffect(() => { if (tab==='results') loadResults() }, [tab, roomFilter, resultKelasFilter])
  useEffect(() => { if (tab==='soal') loadSoals() }, [tab, guruFilter, adminFilterTanpaPaket])
  useEffect(() => {
    if (!showExportMenu) return
    const handler = e => { if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) setShowExportMenu(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showExportMenu])
  useEffect(() => { if (tab==='bans') loadBans() }, [tab])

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
    // Hapus dari global_bans jika ada
    if (id) {
      const { error } = await supabase.from('global_bans').delete().eq('id', id)
      if (error) { toast('Gagal hapus ban: ' + error.message, 'error'); return }
    }
    // Hapus juga dari room_bans agar tidak tertahan di room manapun
    if (userId) {
      await supabase.from('room_bans').delete().eq('user_id', userId)
    }
    toast(`Ban "${userName}" berhasil dihapus`, 'success')
    loadBans()
  }

  useEffect(() => {
    if (tab==='live' && liveEnabled) {
      loadSessions()
      setLiveCountdown(15)
      startLiveSubscription()
      const cd = setInterval(() => setLiveCountdown(v => v <= 1 ? 15 : v - 1), 1000)
      return () => { clearInterval(cd); stopLiveSubscription() }
    } else {
      stopLiveSubscription()
      setLiveCountdown(15)
    }
  }, [tab, liveEnabled])

  const pollIntervalRef = useRef(null)
  const debounceRef     = useRef(null)

  function startLiveSubscription() {
    if (pollIntervalRef.current) return
    // Polling setiap 15 detik — jauh lebih hemat dari websocket untuk 1000+ peserta
    pollIntervalRef.current = setInterval(() => {
      clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => loadSessions(), 500)
    }, 15000)
  }

  function stopLiveSubscription() {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current)
      pollIntervalRef.current = null
    }
    if (liveChannelRef.current) {
      supabase.removeChannel(liveChannelRef.current)
      liveChannelRef.current = null
    }
    clearTimeout(debounceRef.current)
  }

  async function loadAll() {
    setLoading(true)
    const [u,r,res] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at',{ascending:false}),
      supabase.from('exam_rooms').select('*').order('created_at',{ascending:false}),
      supabase.from('exam_results').select('*,exam_rooms(name,code)').order('completed_at',{ascending:false}).limit(200),
    ])
    setUsers((u.data||[]).sort((a,b)=>(a.name||'').localeCompare(b.name||'','id')))
    setRooms(r.data||[]); setResults(res.data||[])
    // Muat soal dengan tetap menghormati guruFilter yang sedang aktif
    let sq = supabase.from('soal_guru').select('*').order('created_at',{ascending:false})
    if (guruFilter) sq = sq.eq('guru_id', guruFilter)
    const { data: sData } = await sq
    setSoals(sData||[])
    setStats({ users:u.data?.length||0, rooms:r.data?.length||0, results:res.data?.length||0, soals:sData?.length||0 })
    setLoading(false)
  }

  async function loadResults() {
    let q = supabase.from('exam_results').select('*,exam_rooms(name,code)').order('completed_at',{ascending:false})
    if (roomFilter)         q = q.eq('room_id', roomFilter)
    if (resultKelasFilter)  q = q.eq('kelas', resultKelasFilter)
    const { data } = await q; setResults(data||[])
  }

  async function loadSoals() {
    let q = supabase.from('soal_guru').select('*').order('created_at',{ascending:false})
    if (guruFilter) q = q.eq('guru_id', guruFilter)
    const { data } = await q
    const all = data || []
    setAdminUnassignedCount(all.filter(s => !s.paket_id).length)
    if (adminFilterTanpaPaket) {
      setSoals(all.filter(s => !s.paket_id))
    } else {
      setSoals(all)
    }
  }

  async function loadSessions() {
    // Ambil semua sesi aktif, lalu deduplikasi per user — tampilkan 1 baris per user
    // dengan violations terbaru (sesi terakhir aktif per user)
    const { data } = await supabase
      .from('exam_sessions')
      .select('*')
      .eq('is_active', true)
      .order('started_at', { ascending: false })

    if (!data) return

    // Deduplikasi: per user_id, ambil sesi dengan violations tertinggi (atau terbaru)
    const userMap = new Map()
    for (const s of data) {
      const existing = userMap.get(s.user_id)
      if (!existing || s.violations > existing.violations || new Date(s.started_at) > new Date(existing.started_at)) {
        userMap.set(s.user_id, s)
      }
    }
    setSessions(Array.from(userMap.values()).sort((a,b) => b.violations - a.violations || (a.kelas||'').localeCompare(b.kelas||'','id') || (a.user_name||'').localeCompare(b.user_name||'','id')))
  }

  async function saveUser() {
    setSavingU(true)
    const profileUpdate = {
      role: editRole,
      name: editName,
      custom_role_name: editRole==='guru' ? (editCustomRole||null) : null,
      kelas: editRole==='peserta' ? (editUser?.kelas||null) : null,
      nis:   editRole==='peserta' ? (editNis.trim()||null) : null,
    }
    // Simpan plain_password jika ada password baru
    if (editNewPass.trim()) profileUpdate.plain_password = editNewPass.trim()

    const { error } = await supabase.from('profiles').update(profileUpdate).eq('id', editUser.id)
    if (error) { toast('Gagal: '+error.message,'error'); setSavingU(false); return }

    // Update password di Auth via RPC
    if (editNewPass.trim()) {
      const { error: passErr } = await supabase.rpc('admin_update_user_password', {
        target_user_id: editUser.id,
        new_password: editNewPass.trim(),
      })
      if (passErr) toast('Profil disimpan, tapi password gagal diupdate: '+passErr.message,'warning')
      else toast('Pengguna & password diperbarui','success')
    } else {
      toast('Pengguna diperbarui','success')
    }
    setEditUser(null); setEditNewPass(''); setShowEditPass(false); loadAll()
    setSavingU(false)
  }

  async function updatePasswordDirect(userId, newPassword) {
    setSavingPass(true)
    const { error } = await supabase.rpc('admin_update_user_password', {
      target_user_id: userId,
      new_password: newPassword,
    })
    if (error) {
      toast('Gagal update password: '+error.message,'error')
    } else {
      // Simpan juga plain_password ke profiles agar bisa dicek admin
      await supabase.from('profiles').update({ plain_password: newPassword }).eq('id', userId)
      toast('Password berhasil diperbarui','success')
      setCheckPassModal(false); setCheckPassValue(''); setCheckPassUser(null)
      loadAll()
    }
    setSavingPass(false)
  }

  async function deleteUser(id) {
    if (!confirm('Hapus akun ini secara permanen?')) return
    await supabase.from('profiles').delete().eq('id',id)
    toast('Akun dihapus','success'); loadAll()
  }

  async function bulkDeleteUsers() {
    const ids = [...selectedUsers].filter(id => id !== profile.id)
    if (ids.length === 0) { toast('Tidak ada akun yang dipilih','error'); return }
    if (!confirm(`Hapus ${ids.length} akun secara permanen? Tindakan ini tidak dapat dibatalkan.`)) return
    setDeletingBulk(true)
    const { error } = await supabase.from('profiles').delete().in('id', ids)
    if (error) toast('Gagal menghapus: '+error.message,'error')
    else { toast(`${ids.length} akun berhasil dihapus`,'success'); setSelectedUsers(new Set()) }
    setDeletingBulk(false); loadAll()
  }

  function toggleSelectUser(id) {
    setSelectedUsers(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function selectAllFiltered(filtered) {
    const ids = filtered.filter(u=>u.id!==profile.id).map(u=>u.id)
    setSelectedUsers(prev => {
      const allSelected = ids.every(id=>prev.has(id))
      if (allSelected) { const next=new Set(prev); ids.forEach(id=>next.delete(id)); return next }
      return new Set([...prev,...ids])
    })
  }

  async function deleteResult(id, userName) {
    if (!confirm(`Hapus hasil ujian "${userName}"? Tindakan ini tidak bisa dibatalkan.`)) return
    const { error } = await supabase.from('exam_results').delete().eq('id', id)
    if (error) toast('Gagal hapus: '+error.message,'error')
    else { toast('Hasil ujian dihapus','success'); loadResults() }
  }

  async function deleteRoom(id) {
    if (!confirm('Hapus room ini?')) return
    await supabase.from('exam_rooms').delete().eq('id',id)
    toast('Room dihapus','success'); loadAll()
  }

  // ── Edit soal helpers ──────────────────────────────────────────
  function openEditSoal(s) {
    setEditSoalData(s)
    setEsTitle(s.title || '')
    setEsQuestion(s.question || '')
    const parsed    = JSON.parse(s.options || '[]')
    const parsedImgs = parsed.map(o => { const idx = o.indexOf('__IMG__:'); return idx > -1 ? o.slice(idx + 8) : '' })
    const pureOpts   = parsed.map(o => { const idx = o.indexOf('__IMG__:'); return idx > -1 ? o.slice(0, idx).trim() : o })
    setEsOpts([...pureOpts, ...Array(Math.max(0, 4 - pureOpts.length)).fill('')])
    setEsOptImgs([...parsedImgs, ...Array(Math.max(0, 5 - parsedImgs.length)).fill('')])
    setEsOptImgMode([...parsedImgs.map(img => img ? 'url' : 'none'), ...Array(Math.max(0, 5 - parsedImgs.length)).fill('none')])
    const aIdx = s.answer ? parsed.indexOf(s.answer) : -1
    let cleanAnswer
    if (aIdx > -1) { cleanAnswer = pureOpts[aIdx].trim() ? pureOpts[aIdx] : `__IMGONLY__${aIdx}` }
    else if ((s.answer || '').indexOf('__IMG__:') > -1) { cleanAnswer = s.answer.slice(0, s.answer.indexOf('__IMG__:')).trim() }
    else { cleanAnswer = s.answer || '' }
    setEsAnswer(cleanAnswer)
    setEsPoints(s.points || 10)
    setEsImageUrl(s.image_url || '')
    setEsImageUrlInput(s.image_url || '')
    setEsImgInputMode(s.image_url ? 'url' : 'upload')
    setEsImgPreviewOk(true)
    setEditSoalModal(true)
  }

  function openEsCropFromFile(file, onConfirm) {
    const reader = new FileReader()
    reader.onload = ev => { setEsCropSrc(ev.target.result); setEsCropCallback(() => onConfirm) }
    reader.readAsDataURL(file)
  }
  function openEsCropFromUrl(url, onConfirm) { setEsCropSrc(url); setEsCropCallback(() => onConfirm) }

  async function uploadEsBlob(blob, ext = 'jpg') {
    setEsUploadingImg(true)
    const path = `soal-images/${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('soal-images').upload(path, blob)
    if (error) { toast('Gagal upload: ' + error.message, 'error'); setEsUploadingImg(false); return }
    const { data: { publicUrl } } = supabase.storage.from('soal-images').getPublicUrl(path)
    setEsImageUrl(publicUrl); setEsImageUrlInput(publicUrl); setEsImgPreviewOk(true)
    setEsUploadingImg(false); toast('Gambar berhasil diupload', 'success')
  }
  function uploadEsImage(file) {
    openEsCropFromFile(file, async (blobUrl, blob) => { setEsCropSrc(null); await uploadEsBlob(blob, file.name.split('.').pop() || 'jpg') })
  }
  function applyEsImageUrl(rawUrl) { setEsImageUrl(processImageUrl(rawUrl)); setEsImgPreviewOk(true) }

  async function saveEditSoal() {
    if (!esQuestion.trim()) { toast('Pertanyaan wajib diisi','error'); return }
    // Gabungkan teks + gambar per pilihan dengan format __IMG__: (sama persis dengan guru)
    const mergedOpts = esOpts.map((o, i) => {
      const img = esOptImgs[i] || ''
      if (o.trim() && img.trim()) return o.trim() + '__IMG__:' + img.trim()
      if (img.trim()) return '__IMG__:' + img.trim()
      return o.trim()
    })
    const validOpts = mergedOpts.filter(o => o.trim())
    if (validOpts.length < 2) { toast('Minimal 2 pilihan jawaban','error'); return }
    let mergedAnswer = ''
    const imgOnlyMatch = esAnswer.match(/^__IMGONLY__(\d+)$/)
    if (imgOnlyMatch) { mergedAnswer = mergedOpts[parseInt(imgOnlyMatch[1])] || '' }
    else { const aIdx = esOpts.indexOf(esAnswer); mergedAnswer = aIdx > -1 ? mergedOpts[aIdx] : esAnswer.trim() }
    if (!mergedAnswer) { toast('Kunci jawaban wajib diisi','error'); return }
    if (!validOpts.includes(mergedAnswer)) { toast('Kunci jawaban harus salah satu dari pilihan','error'); return }
    setSavingES(true)
    const { error } = await supabase.from('soal_guru').update({
      title:     esTitle.trim(),
      question:  esQuestion.trim(),
      options:   JSON.stringify(validOpts),
      answer:    mergedAnswer,
      points:    esPoints || 10,
      image_url: esImageUrl.trim(),
    }).eq('id', editSoalData.id)
    if (error) toast('Gagal: ' + error.message, 'error')
    else { toast('Soal diperbarui', 'success'); setEditSoalModal(false); loadSoals() }
    setSavingES(false)
  }

  async function deleteSoal(id) {
    if (!confirm('Hapus soal ini?')) return
    await supabase.from('soal_guru').delete().eq('id',id)
    toast('Soal dihapus','success'); loadSoals()
  }

  function genCode() { return Math.random().toString(36).substring(2,8).toUpperCase() }

  // Buat akun siswa baru (pakai Supabase Admin via service role dari env)
  async function createUser() {
    if (!cuName.trim()) { toast('Nama wajib diisi','error'); return }
    if (!cuPass.trim()) { toast('Password wajib diisi','error'); return }
    setSavingCu(true)
    try {
      const nameClean = cuName.trim()
      // Suffix unik (timestamp base-36) agar email tidak pernah bentrok
      const emailBase   = nameClean.toLowerCase().replace(/\s+/g,'.').replace(/[^a-z.]/g,'')
      const emailSuffix = Date.now().toString(36)
      const email       = `${emailBase}.${emailSuffix}@arvorquest.com`

      const { data: existing } = await supabase.from('profiles').select('id').ilike('name', nameClean).maybeSingle()
      if (existing) { toast('Nama sudah terdaftar','error'); setSavingCu(false); return }

      // ── Simpan sesi admin & token sebelum signUp ──────────────────────────
      const { data: adminSessionData } = await supabase.auth.getSession()
      const adminSession = adminSessionData?.session
      if (!adminSession) { toast('Sesi admin tidak ditemukan, silakan login ulang','error'); setSavingCu(false); return }

      // ── Buat client terpisah khusus untuk signUp agar sesi admin TIDAK terganggu ──
      // Import createClient secara dinamis dari instance yang sudah ada
      const { createClient } = await import('@supabase/supabase-js')
      const supabaseUrl  = supabase.supabaseUrl
      const supabaseKey  = supabase.supabaseKey
      const tempClient   = createClient(supabaseUrl, supabaseKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,   // ← KUNCI: tidak menyentuh localStorage/session utama
          detectSessionInUrl: false,
        }
      })

      const { data, error } = await tempClient.auth.signUp({
        email, password: cuPass.trim(),
        options: { data: { name: nameClean, role: cuRole } }
      })

      if (error) { toast('Gagal: '+error.message,'error'); setSavingCu(false); return }

      if (data?.user) {
        // Sesi admin masih utuh (tempClient tidak menyentuhnya)
        // Gunakan supabase (sesi admin) untuk upsert profile user baru
        const profilePayload = {
          id:   data.user.id,
          name: nameClean,
          email,
          role: cuRole,
          kelas:            cuRole==='peserta' ? (cuKelas||null) : null,
          nis:              cuRole==='peserta' ? (cuNis.trim()||null) : null,
          custom_role_name: cuRole==='guru'    ? (cuCustomRole.trim()||null) : null,
        }

        // Tunggu sebentar agar trigger handle_new_user() di DB selesai duluan
        await new Promise(r => setTimeout(r, 600))

        // Update (bukan upsert) — trigger sudah insert row-nya, kita tinggal update
        const { error: upErr } = await supabase.from('profiles').update({
          role:             profilePayload.role,
          name:             profilePayload.name,
          kelas:            profilePayload.kelas,
          nis:              profilePayload.nis,
          custom_role_name: profilePayload.custom_role_name,
          plain_password:   cuPass.trim(),
        }).eq('id', data.user.id)

        // Jika update gagal (row belum ada karena trigger lambat), fallback ke upsert
        if (upErr) {
          await supabase.from('profiles').upsert({
            ...profilePayload,
            plain_password: cuPass.trim(),
          }, { onConflict: 'id' })
        }

        toast(`Akun "${nameClean}" (${cuRole}) berhasil dibuat`,'success')
        setCuName(''); setCuPass(''); setCuKelas(''); setCuNis(''); setCuCustomRole('')
        setCreateUserModal(false)

        // Reload list setelah sedikit jeda agar DB konsisten
        setTimeout(() => loadAll(), 300)
      }
    } catch(e) { toast(e.message,'error') }
    setSavingCu(false)
  }

  // Load paket soal milik guru tertentu
  async function loadPaketByGuru(guruId) {
    if (!guruId) { setCrPaketList([]); setCrPaketId(''); return }
    const { data } = await supabase
      .from('paket_soal')
      .select('id, nama')
      .eq('guru_id', guruId)
      .order('nama')
    if (!data) { setCrPaketList([]); setCrPaketId(''); return }
    // Fetch jumlah soal per paket
    const withCount = await Promise.all(data.map(async p => {
      const { count } = await supabase.from('soal_guru')
        .select('id', { count: 'exact', head: true }).eq('paket_id', p.id)
      return { ...p, soal_count: count || 0 }
    }))
    setCrPaketList(withCount)
    setCrPaketId('')
  }

  // Admin buat room atas nama guru yang dipilih
  async function createRoomAsGuru() {
    if (!crGuruId)      { toast('Pilih guru','error'); return }
    if (!crName.trim()) { toast('Nama room wajib diisi','error'); return }
    if (!crStartTime)   { toast('Waktu mulai wajib diisi','error'); return }
    if (!crEndTime)     { toast('Waktu selesai wajib diisi','error'); return }
    const start = new Date(crStartTime), end = new Date(crEndTime)
    if (end <= start) { toast('Waktu selesai harus setelah mulai','error'); return }
    // Validasi: jumlah soal tidak boleh melebihi soal di paket yang dipilih
    if (crPaketId) {
      const selectedPaket = crPaketList.find(p => p.id === crPaketId)
      const soalNum = parseInt(crSoalCount||0)
      if (selectedPaket && selectedPaket.soal_count < soalNum) {
        toast(`Paket "${selectedPaket.nama}" hanya memiliki ${selectedPaket.soal_count} soal — kurang ${soalNum - selectedPaket.soal_count} soal dari yang diminta`, 'error')
        return
      }
    }
    setSavingCr(true)
    const guru = users.find(u=>u.id===crGuruId)
    const code = genCode()
    const codeExpiresAt = new Date(start.getTime() + 20*60*1000)
    const { error } = await supabase.from('exam_rooms').insert({
      name: crName.trim(), code,
      guru_id: crGuruId, guru_name: guru?.name||'',
      soal_count: parseInt(crSoalCount)||10,
      shuffle_questions: crShuffle,
      paket_id: crPaketId || null,
      is_active: true,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      code_expires_at: codeExpiresAt.toISOString(),
    })
    if (error) { toast('Gagal: '+error.message,'error') }
    else {
      toast(`Room "${crName}" dibuat dengan kode ${code}`,'success')
      setCrName(''); setCrGuruId(''); setCrStartTime(''); setCrEndTime('')
      setCrSoalCount(''); setCrPaketId(''); setCrPaketList([])
      setCreateRoomModal(false); loadAll()
    }
    setSavingCr(false)
  }

  // Generate ulang kode room — hanya jika waktu ujian (end_time) belum berakhir
  async function regenRoomCode(room) {
    if (room.end_time && new Date() > new Date(room.end_time)) {
      toast('Waktu ujian sudah berakhir, tidak bisa generate kode baru','error')
      return
    }
    const newCode = genCode()
    const codeExpiresAt = new Date(Date.now() + 20*60*1000)
    await supabase.from('exam_rooms').update({
      code: newCode,
      code_expires_at: codeExpiresAt.toISOString(),
    }).eq('id', room.id)
    // Insert log
    await supabase.from('room_code_logs').insert({
      room_id: room.id, room_name: room.name,
      new_code: newCode, generated_by_id: profile.id,
      generated_by_name: profile.name, generated_by_role: profile.role,
    })
    toast(`Kode baru: ${newCode} (berlaku 20 menit)`,'success')
    loadAll()
  }

  async function saveEditRoom() {
    if (!erStartTime || !erEndTime) { toast('Waktu mulai dan selesai wajib diisi','error'); return }
    const start = new Date(erStartTime)
    const end   = new Date(erEndTime)
    if (end <= start) { toast('Waktu selesai harus setelah waktu mulai','error'); return }
    const soalNum = parseInt(erSoalCount)
    if (!erSoalCount || isNaN(soalNum) || soalNum < 1) { toast('Jumlah soal tidak valid','error'); return }
    // Validasi: jumlah soal tidak boleh melebihi soal di paket
    if (erPaketId) {
      const selectedPaket = erPaketList.find(p => p.id === erPaketId)
      if (selectedPaket && selectedPaket.soal_count < soalNum) {
        toast(`Paket "${selectedPaket.nama}" hanya memiliki ${selectedPaket.soal_count} soal, tidak cukup untuk ${soalNum} soal`, 'error')
        return
      }
    }
    setSavingER(true)
    const { error } = await supabase.from('exam_rooms')
      .update({
        start_time: start.toISOString(), end_time: end.toISOString(),
        soal_count: soalNum,
        paket_id: erPaketId || null,
      })
      .eq('id', editRoomData.id)
    if (error) toast('Gagal menyimpan: '+error.message,'error')
    else { toast('Room berhasil diperbarui','success'); setEditRoomModal(false); loadAll() }
    setSavingER(false)
  }

  async function loadCodeLogs(room) {
    setLogRoom(room); setLogModal(true); setLoadingLogs(true); setCodeLogs([])
    const { data } = await supabase.from('room_code_logs')
      .select('*').eq('room_id', room.id).order('created_at', { ascending: false })
    setCodeLogs(data||[]); setLoadingLogs(false)
  }

  async function toggleRoom(id, active) {
    await supabase.from('exam_rooms').update({ is_active: !active }).eq('id', id)
    toast(!active ? 'Room diaktifkan' : 'Room dinonaktifkan', 'info')
    loadAll()
  }

  async function kickSession(session) {
    if (!confirm(`Keluarkan ${session.user_name}? Peserta akan diblokir dari room ini saja.`)) return
    await supabase.from('exam_sessions').update({ is_active: false, force_exit: true }).eq('id', session.id)
    // Kick = ban dari room spesifik SAJA (bukan global ban)
    await supabase.from('room_bans').upsert({
      user_id:        session.user_id,
      room_id:        session.room_id,
      reason:         'kicked',
      kicked_by_role: profile.role,
      kicked_by_name: profile.name,
      banned_at:      new Date().toISOString(),
    }, { onConflict: 'user_id,room_id' })
    toast(`${session.user_name} telah dikeluarkan dari room ini`, 'info')
    loadSessions()
  }

  const guruUsers = users.filter(u=>u.role==='guru')

  // Filter sessions untuk live monitor
  const filteredSessions = sessions.filter(s => {
    if (liveKelasFilter && s.kelas !== liveKelasFilter) return false
    if (liveRoomFilter && s.room_id !== liveRoomFilter) return false
    if (liveSearch && !s.user_name?.toLowerCase().includes(liveSearch.toLowerCase())) return false
    return true
  })

  const barData = [
    { label:'Pengguna',  value:stats.users,   color:'#1976d2' },
    { label:'Room',      value:stats.rooms,   color:'#7c3aed' },
    { label:'Hasil',     value:stats.results, color:'#16a34a' },
    { label:'Bank Soal', value:stats.soals,   color:'#d97706' },
  ]

  const Sidebar = ({ mobile = false }) => (
    <aside style={{ background:'#1976d2', width:mobile?'100%':220, minHeight:mobile?'auto':'100%', display:'flex', flexDirection:mobile?'row':'column', flexShrink:0 }}>
      {!mobile&&(
        <div style={{ padding:'20px 16px 16px', borderBottom:'1px solid rgba(255,255,255,0.12)' }}>
          <div style={{ width:42, height:42, borderRadius:8, background:'rgba(255,255,255,0.18)', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:900, color:'#fff', fontSize:16, marginBottom:10 }}>
            {(profile?.name||'A').charAt(0).toUpperCase()}
          </div>
          <p style={{ color:'#fff', fontWeight:700, fontSize:13, margin:0, lineHeight:1.3, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{profile?.name}</p>
          <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:20, marginTop:4, display:'inline-block', background:'#fef3c7', color:'#b45309', border:'1px solid #fcd34d' }}>Administrator</span>
        </div>
      )}
      <nav style={{ flex:1, paddingTop:mobile?0:8, display:'flex', flexDirection:mobile?'row':'column', overflowX:mobile?'auto':'unset' }}>
        {TABS.map(t=>(
          <button key={t.id} onClick={()=>{setTab(t.id);setSidebarOpen(false)}}
            style={{ display:'flex', alignItems:'center', flexDirection:mobile?'column':'row', gap:mobile?2:10, padding:mobile?'10px 14px':'12px 18px', cursor:'pointer', border:'none', borderLeft:!mobile&&tab===t.id?'3px solid #fff':'3px solid transparent', borderBottom:mobile&&tab===t.id?'3px solid #fff':mobile?'3px solid transparent':'none', background:tab===t.id?'rgba(255,255,255,0.15)':'transparent', color:tab===t.id?'#fff':'rgba(255,255,255,0.7)', fontFamily:'inherit', fontWeight:600, fontSize:mobile?9:13, whiteSpace:'nowrap', flexShrink:0, transition:'all .15s', position:'relative' }}>
            <span className="material-symbols-rounded" style={{ fontSize:mobile?20:18 }}>{t.icon}</span>
            <span>{t.label}</span>
            {t.id==='live'&&liveEnabled&&sessions.length>0&&(
              <span style={{ position:'absolute', top:mobile?2:6, right:mobile?2:8, width:18, height:18, borderRadius:'50%', background:'#ef4444', color:'#fff', fontSize:10, fontWeight:900, display:'flex', alignItems:'center', justifyContent:'center', lineHeight:1, pointerEvents:'none' }}>
                {sessions.length}
              </span>
            )}
          </button>
        ))}
      </nav>
      {!mobile&&<div style={{ padding:'12px 16px', fontSize:10, color:'rgba(255,255,255,0.3)' }}>ArvorQuest CBT v2.0</div>}
    </aside>
  )

  return (
    <div style={{ display:'flex', minHeight:'calc(100vh - 52px)', fontFamily:"'Segoe UI',system-ui,sans-serif" }}>
      <div className="hidden md:block" style={{ width:220, flexShrink:0 }}>
        <div style={{ position:'sticky', top:52, height:'calc(100vh - 52px)', overflowY:'auto' }}><Sidebar/></div>
      </div>
      <main style={{ flex:1, background:'#f0f2f5', overflow:'auto', display:'flex', flexDirection:'column' }}>
        <div style={{ background:'#fff', borderBottom:'1px solid #e2e8f0', padding:'14px 20px', display:'flex', alignItems:'center', gap:12 }}>
          <div style={{ flex:1 }}>
            <h1 style={{ fontWeight:700, fontSize:15, margin:0, color:'#1e293b' }}>{TABS.find(t=>t.id===tab)?.label}</h1>
            <p style={{ fontSize:11, color:'#94a3b8', margin:0 }}>Panel Administrator — ArvorQuest CBT</p>
          </div>
          <button onClick={loadAll} disabled={loading}
            style={{ display:'flex', alignItems:'center', gap:6, padding:'7px 14px', borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', cursor:'pointer', fontSize:12, fontWeight:600, color:'#475569', fontFamily:'inherit' }}>
            <span className="material-symbols-rounded" style={{ fontSize:16 }}>refresh</span> Refresh
          </button>
        </div>
        <div className="md:hidden" style={{ position:'fixed', bottom:0, left:0, right:0, zIndex:40 }}><Sidebar mobile/></div>

        <div style={{ padding:'16px', paddingBottom:80 }}>

          {/* ── OVERVIEW ── */}
          {tab==='overview'&&(
            <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
              <div style={{ background:'#fff', borderRadius:10, padding:'20px', border:'1px solid #e2e8f0', boxShadow:'0 1px 4px rgba(0,0,0,0.06)' }}>
                <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#1976d2' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>Statistik Sistem</h3>
                </div>
                <p style={{ fontSize:11, color:'#94a3b8', margin:'0 0 16px' }}>Jumlah data keseluruhan per kategori</p>
                <BarChart data={barData}/>
                <div style={{ display:'flex', flexWrap:'wrap', gap:'8px 16px', marginTop:12 }}>
                  {barData.map((d,i)=>(
                    <div key={i} style={{ display:'flex', alignItems:'center', gap:6 }}>
                      <div style={{ width:10, height:10, borderRadius:2, background:d.color }}/>
                      <span style={{ fontSize:11, color:'#475569', fontWeight:600 }}>{d.label}: <strong style={{color:d.color}}>{d.value}</strong></span>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                <div style={{ background:'#fff', borderRadius:10, padding:16, border:'1px solid #e2e8f0' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:14 }}>
                    <div style={{ width:3, height:16, borderRadius:2, background:'#1976d2' }}/>
                    <h3 style={{ fontWeight:700, fontSize:12, margin:0, color:'#1e293b' }}>Distribusi Role</h3>
                  </div>
                  {[{role:'admin',color:'#d97706',bg:'#fef3c7'},{role:'guru',color:'#7c3aed',bg:'#f3e8ff'},{role:'peserta',color:'#1976d2',bg:'#e8f0fb'}].map(({role,color,bg})=>{
                    const cnt=users.filter(u=>u.role===role).length
                    const pct=users.length?Math.round(cnt/users.length*100):0
                    return(
                      <div key={role} style={{ marginBottom:12 }}>
                        <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, marginBottom:4 }}>
                          <span style={{ fontWeight:600, textTransform:'capitalize', color:'#1e293b' }}>{role}</span>
                          <span style={{ color:'#64748b' }}>{cnt}</span>
                        </div>
                        <div style={{ height:8, borderRadius:4, background:'#f1f5f9', overflow:'hidden' }}>
                          <div style={{ height:'100%', borderRadius:4, background:color, width:`${pct}%`, transition:'width .8s' }}/>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div style={{ background:'#fff', borderRadius:10, padding:16, border:'1px solid #e2e8f0' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:14 }}>
                    <div style={{ width:3, height:16, borderRadius:2, background:'#16a34a' }}/>
                    <h3 style={{ fontWeight:700, fontSize:12, margin:0, color:'#1e293b' }}>Aktivitas Terbaru</h3>
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', gap:8, maxHeight:160, overflowY:'auto' }}>
                    {results.slice(0,6).map(r=>(
                      <div key={r.id} style={{ display:'flex', alignItems:'center', gap:8, paddingBottom:8, borderBottom:'1px solid #f1f5f9' }}>
                        <div style={{ width:28, height:28, borderRadius:'50%', background:'#e8f0fb', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, fontSize:11, color:'#1976d2', flexShrink:0 }}>
                          {(r.user_name||'?').charAt(0).toUpperCase()}
                        </div>
                        <span style={{ flex:1, fontSize:11, color:'#334155', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.user_name}</span>
                        <span style={{ fontWeight:800, fontSize:13, fontFamily:'monospace', color:r.score>=70?'#16a34a':'#dc2626' }}>{r.score}</span>
                      </div>
                    ))}
                    {results.length===0&&<p style={{ fontSize:11, color:'#94a3b8' }}>Belum ada aktivitas</p>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── USERS ── */}
          {tab==='users'&&(
            <div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10, flexWrap:'wrap', gap:8 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#1976d2' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>
                    Daftar Pengguna ({(() => {
                      let u = users
                      if (userRoleFilter)  u = u.filter(x=>x.role===userRoleFilter)
                      if (userKelasFilter) u = u.filter(x=>x.kelas===userKelasFilter)
                      if (userSearch.trim()) {
                        const q = userSearch.trim().toLowerCase()
                        u = u.filter(x=>(x.name||'').toLowerCase().includes(q)||(x.nis||'').toLowerCase().includes(q)||(x.email||'').toLowerCase().includes(q))
                      }
                      return u.length
                    })()})
                  </h3>
                </div>
                <div style={{ display:'flex',gap:8,alignItems:'center',flexWrap:'wrap' }}>
                  {/* Tambah Pengguna */}
                  <button onClick={()=>{setCuName('');setCuPass('');setCuRole('peserta');setCuKelas('');setCuNis('');setCuCustomRole('');setCreateUserModal(true)}}
                    style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>
                    <span className="material-symbols-rounded" style={{ fontSize:16 }}>person_add</span>
                    Tambah
                  </button>
                  {/* Import Excel */}
                  <ImportSiswa onDone={()=>{ setTimeout(()=>loadAll(),500); setShowExportMenu(false) }}/>
                  {/* Dropdown Export */}
                  <div style={{ position:'relative' }} ref={exportMenuRef}>
                    <button onClick={()=>setShowExportMenu(v=>!v)}
                      style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 12px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',color:'#475569',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>
                      <span className="material-symbols-rounded" style={{ fontSize:16 }}>download</span>
                      Export
                      <span className="material-symbols-rounded" style={{ fontSize:14 }}>expand_more</span>
                    </button>
                    {showExportMenu && (
                      <div style={{ position:'fixed',background:'#fff',borderRadius:10,boxShadow:'0 4px 20px rgba(0,0,0,0.15)',border:'1px solid #e2e8f0',zIndex:9999,minWidth:180,overflow:'hidden',
                        top: exportMenuRef.current ? exportMenuRef.current.getBoundingClientRect().bottom + 4 : 0,
                        left: exportMenuRef.current ? Math.min(exportMenuRef.current.getBoundingClientRect().left, window.innerWidth - 196) : 0,
                      }}>
                        {[
                          { label:'Semua Akun',  role:null,       icon:'groups' },
                          { label:'Peserta',     role:'peserta',  icon:'school' },
                          { label:'Guru',        role:'guru',     icon:'person_book' },
                          { label:'Pengawas',    role:'pengawas', icon:'supervisor_account' },
                        ].map(item=>(
                          <button key={item.label} onClick={()=>{ exportUsersToExcel(users, item.role); setShowExportMenu(false) }}
                            style={{ display:'flex',alignItems:'center',gap:10,width:'100%',padding:'10px 14px',border:'none',background:'none',cursor:'pointer',fontFamily:'inherit',fontSize:12,fontWeight:600,color:'#1e293b',textAlign:'left',boxSizing:'border-box' }}
                            onMouseEnter={e=>e.currentTarget.style.background='#f8fafc'}
                            onMouseLeave={e=>e.currentTarget.style.background='none'}>
                            <span className="material-symbols-rounded" style={{ fontSize:16,color:'#64748b' }}>{item.icon}</span>
                            {item.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Search + Filter bar */}
              <div style={{ display:'flex', gap:8, marginBottom:10, flexWrap:'wrap' }}>
                {/* Search box */}
                <div style={{ position:'relative', flex:'1 1 200px', minWidth:180 }}>
                  <span className="material-symbols-rounded" style={{ position:'absolute',left:9,top:'50%',transform:'translateY(-50%)',fontSize:16,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                  <input
                    type="text"
                    value={userSearch}
                    onChange={e=>setUserSearch(e.target.value)}
                    placeholder="Cari nama, NIS, atau email..."
                    style={{ width:'100%',paddingLeft:32,paddingRight:10,paddingTop:7,paddingBottom:7,borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:500,color:'#1e293b',fontFamily:'inherit',boxSizing:'border-box',outline:'none' }}
                  />
                  {userSearch && (
                    <button onClick={()=>setUserSearch('')}
                      style={{ position:'absolute',right:6,top:'50%',transform:'translateY(-50%)',border:'none',background:'none',cursor:'pointer',padding:2,display:'flex',alignItems:'center',color:'#94a3b8' }}>
                      <span className="material-symbols-rounded" style={{ fontSize:14 }}>close</span>
                    </button>
                  )}
                </div>
                <select value={userRoleFilter} onChange={e=>{setUserRoleFilter(e.target.value);setUserKelasFilter('');setSelectedUsers(new Set())}}
                  style={{ padding:'6px 10px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit' }}>
                  <option value="">— Semua Role —</option>
                  <option value="peserta">Peserta</option>
                  <option value="guru">Guru</option>
                  <option value="pengawas">Pengawas</option>
                  <option value="admin">Admin</option>
                </select>
                {userRoleFilter === 'peserta' && (
                  <select value={userKelasFilter} onChange={e=>setUserKelasFilter(e.target.value)}
                    style={{ padding:'6px 10px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit' }}>
                    <option value="">— Semua Kelas —</option>
                    {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                  </select>
                )}
                {(userRoleFilter||userKelasFilter||userSearch) && (
                  <button onClick={()=>{setUserRoleFilter('');setUserKelasFilter('');setUserSearch('');setSelectedUsers(new Set())}}
                    style={{ padding:'6px 10px',borderRadius:8,border:'1.5px solid #fca5a5',background:'#fee2e2',color:'#dc2626',fontSize:12,fontWeight:600,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>close</span> Reset
                  </button>
                )}
              </div>

              {/* Bulk action toolbar — muncul saat ada yang dipilih */}
              {selectedUsers.size > 0 && (
                <div style={{ display:'flex',alignItems:'center',gap:10,padding:'10px 14px',borderRadius:8,background:'#fff7ed',border:'1.5px solid #fed7aa',marginBottom:10,flexWrap:'wrap' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:18,color:'#ea580c' }}>checklist</span>
                  <span style={{ fontSize:13,fontWeight:700,color:'#c2410c',flex:1 }}>{selectedUsers.size} akun dipilih</span>
                  <button onClick={()=>setSelectedUsers(new Set())}
                    style={{ padding:'5px 12px',borderRadius:6,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',fontSize:12,fontWeight:600,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>deselect</span> Batal Pilih
                  </button>
                  <button onClick={bulkDeleteUsers} disabled={deletingBulk}
                    style={{ padding:'5px 14px',borderRadius:6,border:'none',background:'#dc2626',color:'#fff',fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:6,opacity:deletingBulk?0.6:1 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>delete_forever</span>
                    {deletingBulk ? 'Menghapus...' : `Hapus ${selectedUsers.size} Akun`}
                  </button>
                </div>
              )}

              {/* User grid dengan soal-nav-btn style */}
              {(()=>{
                let filtered = users
                if (userRoleFilter)  filtered = filtered.filter(x=>x.role===userRoleFilter)
                if (userKelasFilter) filtered = filtered.filter(x=>x.kelas===userKelasFilter)
                if (userSearch.trim()) {
                  const q = userSearch.trim().toLowerCase()
                  filtered = filtered.filter(x=>(x.name||'').toLowerCase().includes(q)||(x.nis||'').toLowerCase().includes(q)||(x.email||'').toLowerCase().includes(q))
                }
                filtered = [...filtered].sort((a,b)=>(a.name||'').localeCompare(b.name||'','id'))
                if (filtered.length===0) return <div style={{ background:'#fff',borderRadius:10,border:'1px solid #e2e8f0',padding:24 }}><span style={{fontSize:13,color:'#94a3b8'}}>Tidak ada pengguna ditemukan</span></div>

                const allSelectable = filtered.filter(u=>u.id!==profile.id)
                const allSelected = allSelectable.length>0 && allSelectable.every(u=>selectedUsers.has(u.id))

                return (
                  <div style={{ display:'flex',flexDirection:'column',gap:0,background:'#fff',borderRadius:10,border:'1px solid #e2e8f0',overflow:'hidden' }}>
                    {/* Tabel header + pilih semua */}
                    <div style={{ display:'flex',alignItems:'center',gap:10,padding:'10px 16px',borderBottom:'1px solid #f1f5f9',background:'#f8fafc' }}>
                      {/* Tombol pilih semua */}
                      <button
                        onClick={()=>selectAllFiltered(filtered)}
                        className={`soal-nav-btn${allSelected?' answered':''}`}
                        style={{ width:22,height:22,borderRadius:4,fontSize:12,flexShrink:0 }}
                        title={allSelected?'Batalkan semua':'Pilih semua'}
                      >
                        {allSelected
                          ? <span className="material-symbols-rounded" style={{fontSize:13}}>check</span>
                          : <span className="material-symbols-rounded" style={{fontSize:13}}>check_box_outline_blank</span>}
                      </button>
                      <span style={{ fontSize:11,fontWeight:700,color:'#64748b',textTransform:'uppercase',letterSpacing:0.5 }}>
                        {allSelected ? 'Semua dipilih' : `Pilih semua (${allSelectable.length})`}
                      </span>
                    </div>

                    {filtered.map(u=>{
                      const isSelected = selectedUsers.has(u.id)
                      const isSelf = u.id === profile.id
                      return (
                        <div key={u.id} style={{ display:'flex',alignItems:'center',gap:10,padding:'11px 16px',borderBottom:'1px solid #f1f5f9',background:isSelected?'#eff6ff':'#fff',transition:'background .12s' }}>
                          {/* Selection button (UNBK style) */}
                          <button
                            onClick={()=>!isSelf && toggleSelectUser(u.id)}
                            className={`soal-nav-btn${isSelected?' answered':''}`}
                            style={{ width:22,height:22,borderRadius:4,fontSize:12,flexShrink:0,cursor:isSelf?'not-allowed':'pointer',opacity:isSelf?0.3:1 }}
                            title={isSelf?'Tidak bisa memilih akun sendiri':isSelected?'Batalkan pilih':'Pilih akun ini'}
                            disabled={isSelf}
                          >
                            {isSelected
                              ? <span className="material-symbols-rounded" style={{fontSize:13}}>check</span>
                              : <span style={{ fontSize:9,color:'#94a3b8' }}>{filtered.indexOf(u)+1}</span>}
                          </button>

                          {/* Avatar */}
                          <div style={{ width:32,height:32,borderRadius:'50%',background: u.role==='admin'?'#d97706':u.role==='guru'?'#7c3aed':u.role==='pengawas'?'#0891b2':'#1976d2',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontSize:12,fontWeight:700,flexShrink:0 }}>
                            {(u.name||'?').charAt(0).toUpperCase()}
                          </div>

                          {/* Info */}
                          <div style={{ flex:1,minWidth:0 }}>
                            <div style={{ display:'flex',alignItems:'center',gap:6,flexWrap:'wrap' }}>
                              <span style={{ fontWeight:700,fontSize:13,color:'#1e293b' }}>{u.name||'-'}</span>
                              <Badge variant={u.role==='admin'?'gold':u.role==='guru'?'purple':u.role==='pengawas'?'cyan':'accent'}>{u.role==='admin'?'Admin':u.role==='guru'?'Guru':u.role==='pengawas'?'Pengawas':'Peserta'}</Badge>
                              {u.kelas && <span style={{ fontSize:11,padding:'1px 6px',borderRadius:3,background:'#f1f5f9',color:'#475569',fontWeight:600 }}>{u.kelas}</span>}
                              {u.nis && <span style={{ fontSize:11,fontFamily:'monospace',color:'#64748b' }}>NIS: {u.nis}</span>}
                            </div>
                            <div style={{ fontSize:11,color:'#94a3b8',marginTop:2,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' }}>
                              {u.email}{u.custom_role_name ? ` · ${u.custom_role_name}` : ''}
                            </div>
                          </div>

                          {/* Actions */}
                          <div style={{ display:'flex',gap:2,flexShrink:0 }}>
                            <button onClick={()=>{ setCheckPassUser(u); setCheckPassValue(''); setShowCheckPass(false); setCheckPassModal(true) }}
                              title="Lihat / ubah password"
                              style={{ padding:'5px 7px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#1976d2',display:'flex',alignItems:'center' }}>
                              <span className="material-symbols-rounded" style={{ fontSize:17 }}>visibility</span>
                            </button>
                            <button onClick={()=>{setEditUser(u);setEditRole(u.role);setEditName(u.name||'');setEditCustomRole(u.custom_role_name||'');setEditNis(u.nis||'');setEditNewPass('');setShowEditPass(false)}}
                              title="Edit pengguna"
                              style={{ padding:'5px 7px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#1976d2',display:'flex',alignItems:'center' }}>
                              <span className="material-symbols-rounded" style={{ fontSize:17 }}>edit</span>
                            </button>
                            {!isSelf && (
                              <button onClick={()=>deleteUser(u.id)}
                                title="Hapus akun"
                                style={{ padding:'5px 7px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#dc2626',display:'flex',alignItems:'center' }}>
                                <span className="material-symbols-rounded" style={{ fontSize:17 }}>delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })()}
            </div>
          )}

          {/* ── ROOMS ── */}
          {tab==='rooms'&&(
            <div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10, flexWrap:'wrap', gap:8 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#1976d2' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>Room Ujian ({rooms.length})</h3>
                </div>
                <button onClick={()=>{setCrName('');setCrGuruId('');setCrStartTime('');setCrEndTime('');setCrSoalCount('');setCrShuffle(true);setCreateRoomModal(true)}}
                  style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:16 }}>add</span>
                  Buat Room
                </button>
              </div>
              {/* Search rooms */}
              <div style={{ position:'relative', marginBottom:10 }}>
                <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                <input type="text" placeholder="Cari nama room atau guru..." value={roomSearch} onChange={e=>setRoomSearch(e.target.value)}
                  style={{ width:'100%',padding:'8px 12px 8px 34px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                {roomSearch && <button onClick={()=>setRoomSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}><span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span></button>}
              </div>
              <div style={{ background:'#fff', borderRadius:10, overflow:'hidden', border:'1px solid #e2e8f0' }}>
                <div style={{ overflowX:'auto' }}>
                  <table className="aq-table">
                    <thead><tr><th>Nama Room</th><th>Kode</th><th>Guru</th><th>Soal</th><th>Kode Expires</th><th>Status</th><th>Aksi</th></tr></thead>
                    <tbody>
                      {rooms.length===0&&<tr><td colSpan={7}><EmptyState icon="meeting_room" title="Belum ada room"/></td></tr>}
                      {rooms.filter(r => !roomSearch || r.name?.toLowerCase().includes(roomSearch.toLowerCase()) || r.guru_name?.toLowerCase().includes(roomSearch.toLowerCase()) || r.code?.toLowerCase().includes(roomSearch.toLowerCase())).map(r=>{
                        const codeExpired = r.code_expires_at && new Date() > new Date(r.code_expires_at)
                        return (
                          <tr key={r.id}>
                            <td style={{ fontWeight:600, fontSize:13 }}>{r.name}</td>
                            <td>
                              <span style={{ fontFamily:'monospace',fontWeight:700,fontSize:13,background: codeExpired?'#fee2e2':'#e8f0fb',color:codeExpired?'#dc2626':'#1976d2',padding:'2px 8px',borderRadius:4 }}>{r.code}</span>
                            </td>
                            <td style={{ fontSize:12, color:'#64748b' }}>{r.guru_name||'-'}</td>
                            <td style={{ fontWeight:600 }}>{r.soal_count}</td>
                            <td>
                              {r.code_expires_at ? (
                                <span style={{ fontSize:11, color: codeExpired?'#dc2626':'#16a34a', fontWeight:600 }}>
                                  {codeExpired ? <><span className="material-symbols-rounded" style={{fontSize:12,verticalAlign:'middle',color:'#dc2626'}}>cancel</span> Expired</> : <><span className="material-symbols-rounded" style={{fontSize:12,verticalAlign:'middle',color:'#16a34a'}}>check_circle</span> {new Date(r.code_expires_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</>}
                                </span>
                              ) : <span style={{ fontSize:11,color:'#94a3b8' }}>-</span>}
                            </td>
                            <td><Badge variant={r.is_active?'success':'default'}>{r.is_active?'Aktif':'Nonaktif'}</Badge></td>
                            <td>
                              <div style={{ display:'flex', gap:4, alignItems:'center' }}>
                                {/* Generate ulang kode — hanya jika ujian belum selesai */}
                                {(() => {
                                  const ujianSelesai = r.end_time && new Date() > new Date(r.end_time)
                                  return (
                                    <button onClick={()=>regenRoomCode(r)}
                                      title={ujianSelesai ? 'Waktu ujian sudah berakhir' : 'Generate ulang kode (berlaku 20 menit)'}
                                      disabled={ujianSelesai}
                                      style={{ display:'flex',alignItems:'center',gap:4,padding:'4px 8px',borderRadius:6,border:'none',background:ujianSelesai?'#f1f5f9':codeExpired?'#1976d2':'#e8f0fb',color:ujianSelesai?'#cbd5e1':codeExpired?'#fff':'#1976d2',cursor:ujianSelesai?'not-allowed':'pointer',fontSize:11,fontWeight:700,fontFamily:'inherit',whiteSpace:'nowrap',opacity:ujianSelesai?0.5:1 }}>
                                      <span className="material-symbols-rounded" style={{ fontSize:14 }}>refresh</span>
                                      Regen
                                    </button>
                                  )
                                })()}
                                {/* Log */}
                                <button onClick={()=>loadCodeLogs(r)}
                                  title="Log generate kode"
                                  style={{ display:'flex',alignItems:'center',gap:4,padding:'4px 8px',borderRadius:6,border:'none',background:'#f1f5f9',color:'#475569',cursor:'pointer',fontSize:11,fontWeight:700,fontFamily:'inherit' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:14 }}>history</span>
                                  Log
                                </button>
                                {/* Edit waktu */}
                                <button onClick={async ()=>{
                                  setEditRoomData(r)
                                  const toLocal = iso => iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset()*60000).toISOString().slice(0,16) : ''
                                  setErStartTime(toLocal(r.start_time))
                                  setErEndTime(toLocal(r.end_time))
                                  setErSoalCount(String(r.soal_count||10))
                                  setErPaketId(r.paket_id||'')
                                  // Load paket soal milik guru room ini
                                  if (r.guru_id) {
                                    const { data: pd } = await supabase.from('paket_soal').select('id,nama').eq('guru_id',r.guru_id).order('nama')
                                    const withCount = await Promise.all((pd||[]).map(async p => {
                                      const { count } = await supabase.from('soal_guru').select('id',{count:'exact',head:true}).eq('paket_id',p.id)
                                      return { ...p, soal_count: count||0 }
                                    }))
                                    setErPaketList(withCount)
                                  } else { setErPaketList([]) }
                                  setEditRoomModal(true)
                                }}
                                  title="Edit waktu room"
                                  style={{ display:'flex',alignItems:'center',gap:4,padding:'4px 8px',borderRadius:6,border:'none',background:'#e8f0fb',color:'#1976d2',cursor:'pointer',fontSize:11,fontWeight:700,fontFamily:'inherit' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:14 }}>edit</span>
                                  Edit
                                </button>
                                {/* Toggle switch */}
                                {(()=>{
                                  const ujianSelesai = r.end_time && new Date() > new Date(r.end_time)
                                  return (
                                    <button
                                      onClick={ujianSelesai ? undefined : ()=>toggleRoom(r.id, r.is_active)}
                                      disabled={ujianSelesai}
                                      title={ujianSelesai?'Waktu ujian sudah berakhir':r.is_active?'Nonaktifkan room':'Aktifkan room'}
                                      style={{ display:'flex',alignItems:'center',gap:4,padding:'3px 6px',borderRadius:20,border:'none',background:'transparent',cursor:ujianSelesai?'not-allowed':'pointer',opacity:ujianSelesai?0.4:1 }}>
                                      <div style={{ width:32,height:18,borderRadius:9,background:ujianSelesai?'#e2e8f0':r.is_active?'#16a34a':'#cbd5e1',position:'relative',transition:'background .2s',flexShrink:0 }}>
                                        <div style={{ position:'absolute',top:2,left:r.is_active?16:2,width:14,height:14,borderRadius:'50%',background:'#fff',transition:'left .2s',boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
                                      </div>
                                    </button>
                                  )
                                })()}
                                <button onClick={()=>deleteRoom(r.id)} style={{ padding:'4px 6px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#dc2626' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:16 }}>delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── RESULTS ── */}
          {tab==='results'&&(
            <div>
              <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10, flexWrap:'wrap' }}>
                <div style={{ display:'flex', alignItems:'center', gap:8, flex:1 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#16a34a' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>
                    Hasil Ujian ({results.length})
                  </h3>
                </div>
                <button onClick={()=>exportResultsToExcel(results, rooms.find(r=>r.id===roomFilter)?.name || 'Ujian', resultKelasFilter || null)}
                  style={{ display:'flex', alignItems:'center', gap:6, padding:'7px 14px', borderRadius:8, border:'none', background:'#16a34a', color:'#fff', cursor:'pointer', fontSize:12, fontWeight:600, fontFamily:'inherit' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:16 }}>download</span> Export Excel
                </button>
              </div>

              {/* Filter bar */}
              <div style={{ display:'flex', gap:8, marginBottom:8, flexWrap:'wrap' }}>
                <div style={{ position:'relative', flex:1, minWidth:180 }}>
                  <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                  <input type="text" placeholder="Cari nama peserta..." value={resultSearch} onChange={e=>setResultSearch(e.target.value)}
                    style={{ width:'100%',padding:'7px 12px 7px 34px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:12,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                  {resultSearch && <button onClick={()=>setResultSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}><span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span></button>}
                </div>
                <select className="aq-input" style={{ padding:'7px 10px', fontSize:12, minWidth:160 }}
                  value={roomFilter} onChange={e=>setRoomFilter(e.target.value)}>
                  <option value="">— Semua Room —</option>
                  {rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <select className="aq-input" style={{ padding:'7px 10px', fontSize:12, minWidth:140 }}
                  value={resultKelasFilter} onChange={e=>setResultKelasFilter(e.target.value)}>
                  <option value="">— Semua Kelas —</option>
                  {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                </select>
                {(roomFilter||resultKelasFilter) && (
                  <button onClick={()=>{setRoomFilter('');setResultKelasFilter('')}}
                    style={{ padding:'7px 10px',borderRadius:8,border:'1.5px solid #fca5a5',background:'#fee2e2',color:'#dc2626',fontSize:12,fontWeight:600,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>close</span> Reset
                  </button>
                )}
              </div>

              <div style={{ background:'#fff', borderRadius:10, overflow:'hidden', border:'1px solid #e2e8f0' }}>
                <div style={{ overflowX:'auto' }}>
                  <table className="aq-table">
                    <thead><tr><th>Peserta</th><th>Kelas</th><th>Room</th><th>Nilai</th><th>Benar</th><th>Salah</th><th>Pelanggaran</th><th>Durasi</th><th>Selesai</th><th></th></tr></thead>
                    <tbody>
                      {results.length===0&&<tr><td colSpan={10}><EmptyState icon="leaderboard" title="Belum ada hasil"/></td></tr>}
                      {[...results].filter(r => !resultSearch || r.user_name?.toLowerCase().includes(resultSearch.toLowerCase()) || r.kelas?.toLowerCase().includes(resultSearch.toLowerCase())).sort((a,b)=>(a.kelas||'').localeCompare(b.kelas||'','id')||(a.user_name||'').localeCompare(b.user_name||'','id')).map(r=>{
                        const gc=r.score>=70?'#16a34a':r.score>=60?'#d97706':'#dc2626'
                        return(
                          <tr key={r.id}>
                            <td style={{ fontWeight:600, fontSize:13 }}>{r.user_name}</td>
                            <td style={{ fontSize:12, color:'#64748b' }}>{r.kelas||'-'}</td>
                            <td style={{ fontSize:12, color:'#64748b' }}>{r.exam_rooms?.name||'-'}</td>
                            <td><span style={{ fontWeight:800, fontFamily:'monospace', fontSize:15, color:gc }}>{r.score}</span></td>
                            <td style={{ fontWeight:600, color:'#16a34a' }}>{r.correct}</td>
                            <td style={{ fontWeight:600, color:'#dc2626' }}>{r.wrong}</td>
                            <td><ViolationBadge count={r.violations}/></td>
                            <td style={{ fontSize:12, color:'#64748b' }}>{r.duration?`${Math.floor(r.duration/60)}m ${r.duration%60}s`:'-'}</td>
                            <td style={{ fontSize:11, color:'#94a3b8' }}>{new Date(r.completed_at).toLocaleDateString('id-ID',{day:'numeric',month:'short'})}</td>
                            <td>
                              <button onClick={()=>deleteResult(r.id, r.user_name)}
                                title="Hapus hasil ujian"
                                style={{ padding:'4px 6px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#dc2626',display:'flex',alignItems:'center' }}>
                                <span className="material-symbols-rounded" style={{ fontSize:16 }}>delete</span>
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── SOAL ── */}
          {tab==='soal'&&(
            <div>
              <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:8, flexWrap:'wrap' }}>
                <div style={{ display:'flex', alignItems:'center', gap:8, flex:1 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#d97706' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>Bank Soal ({soals.length})</h3>
                </div>
                <select className="aq-input" style={{ width:'auto', minWidth:160, padding:'7px 12px', fontSize:12 }} value={guruFilter} onChange={e=>setGuruFilter(e.target.value)}>
                  <option value="">— Semua Guru —</option>
                  {guruUsers.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                {/* Tombol filter: Belum di Paket */}
                <button
                  onClick={() => setAdminFilterTanpaPaket(v => !v)}
                  style={{
                    display:'flex',alignItems:'center',gap:6,padding:'7px 12px',borderRadius:8,
                    border:`1.5px solid ${adminFilterTanpaPaket ? '#f59e0b' : '#e2e8f0'}`,
                    background: adminFilterTanpaPaket ? '#fef3c7' : '#fff',
                    color: adminFilterTanpaPaket ? '#b45309' : '#475569',
                    cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit',flexShrink:0,
                    transition:'all .15s'
                  }}>
                  <span className="material-symbols-rounded" style={{ fontSize:15 }}>folder_off</span>
                  Belum di Paket
                  {adminUnassignedCount > 0 && (
                    <span style={{
                      background: adminFilterTanpaPaket ? '#f59e0b' : '#ef4444',
                      color:'#fff',borderRadius:99,padding:'1px 7px',
                      fontSize:11,fontWeight:700,lineHeight:'18px',minWidth:20,textAlign:'center'
                    }}>{adminUnassignedCount}</span>
                  )}
                </button>
              </div>
              <div style={{ position:'relative', marginBottom:10 }}>
                <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                <input type="text" placeholder="Cari teks soal..." value={soalSearch} onChange={e=>setSoalSearch(e.target.value)}
                  style={{ width:'100%',padding:'8px 12px 8px 34px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                {soalSearch && <button onClick={()=>setSoalSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}><span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span></button>}
              </div>
              {soals.length===0?<EmptyState icon="quiz" title="Belum ada soal"/>:(
                <div style={{ background:'#fff', borderRadius:10, overflow:'hidden', border:'1px solid #e2e8f0' }}>
                  {soals.filter(s => !soalSearch || s.question?.toLowerCase().includes(soalSearch.toLowerCase()) || JSON.parse(s.options||'[]').some(o=>o.toLowerCase().includes(soalSearch.toLowerCase()))).map((s,i)=>{
                    const parsed=JSON.parse(s.options||'[]')
                    return(
                      <div key={s.id} style={{ display:'flex', gap:12, padding:'14px 16px', borderBottom:'1px solid #f1f5f9', alignItems:'flex-start' }}>
                        <span style={{ fontWeight:700, fontSize:12, color:'#94a3b8', minWidth:24, paddingTop:2 }}>{i+1}.</span>
                        <div style={{ flex:1, minWidth:0 }}>
                          {s.title && <p style={{ fontSize:12, fontWeight:700, color:'#1976d2', margin:'0 0 4px' }}>{s.title}</p>}
                          {s.image_url && (
                            <img src={s.image_url} alt="Gambar soal"
                              onClick={()=>setEsZoomImg(s.image_url)}
                              style={{ maxWidth:'100%', maxHeight:160, objectFit:'contain', borderRadius:6, marginBottom:6, cursor:'zoom-in', border:'1px solid #e2e8f0' }}
                            />
                          )}
                          <p style={{ fontSize:13, color:'#1e293b', margin:'0 0 8px' }}>{s.question}</p>
                          <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                            {parsed.map((o,oi)=>{
                              const hasImg = o.includes('__IMG__:')
                              const isAns = o===s.answer
                              const imgIdx = o.indexOf('__IMG__:')
                              const text = imgIdx>-1 ? o.slice(0,imgIdx).trim() : o
                              const imgUrl = imgIdx>-1 ? processImageUrl(o.slice(imgIdx+8).trim()) : null
                              return (
                              <span key={oi} style={{ fontSize:11, padding:'2px 8px', borderRadius:4, border:'1px solid', background:isAns?'#dcfce7':'#f8fafc', color:isAns?'#16a34a':'#64748b', borderColor:isAns?'#16a34a':'#e2e8f0', display:'inline-flex', alignItems:'center', gap:4, flexDirection: hasImg?'column':'row' }}>
                                <span style={{fontFamily:'monospace'}}>{String.fromCharCode(65+oi)}.</span>
                                {text && <LatexRenderer text={text} as="span"/>}
                                {imgUrl && <img src={imgUrl} alt="Pilihan" style={{maxWidth:100,maxHeight:70,objectFit:'contain',borderRadius:3,border:'1px solid #e2e8f0'}}/>}
                              </span>
                              )
                            })}
                            <span style={{ fontSize:10, color:'#94a3b8', alignSelf:'center' }}>— {s.guru_name}</span>
                          </div>
                        </div>
                        <div style={{ display:'flex',gap:4,flexShrink:0 }}>
                          <button onClick={()=>openEditSoal(s)} style={{ padding:'4px 6px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#1976d2' }}>
                            <span className="material-symbols-rounded" style={{ fontSize:16 }}>edit</span>
                          </button>
                          <button onClick={()=>deleteSoal(s.id)} style={{ padding:'4px 6px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#dc2626' }}>
                            <span className="material-symbols-rounded" style={{ fontSize:16 }}>delete</span>
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── LIVE MONITOR ── */}
          {tab==='live'&&(
            <div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#dc2626' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>Peserta Sedang Ujian</h3>
                  {liveEnabled && (
                    <span style={{ display:'flex', alignItems:'center', gap:4, fontSize:11, fontWeight:700, color:'#dc2626' }}>
                      <span style={{ display:'inline-block', width:8, height:8, borderRadius:'50%', background:'#dc2626', animation:'live-pulse 1.5s ease-in-out infinite' }}/>LIVE
                    </span>
                  )}
                  <span style={{ fontSize:12, color:'#94a3b8', fontWeight:600 }}>({filteredSessions.length} peserta)</span>
                </div>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  {/* Toggle Live */}
                  <div style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 12px', borderRadius:8, border:`1px solid ${liveEnabled?'#dc2626':'#e2e8f0'}`, background: liveEnabled?'#fef2f2':'#f8fafc', cursor:'pointer' }}
                    onClick={()=>setLiveEnabledPersist(!liveEnabled)}>
                    <div style={{ width:34, height:18, borderRadius:99, background:liveEnabled?'#dc2626':'#cbd5e1', position:'relative', transition:'background .2s', flexShrink:0 }}>
                      <div style={{ position:'absolute', top:2, left: liveEnabled?'calc(100% - 16px)':2, width:14, height:14, borderRadius:'50%', background:'#fff', transition:'left .2s', boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
                    </div>
                    <span style={{ fontSize:11, fontWeight:700, color: liveEnabled?'#dc2626':'#94a3b8' }}>{liveEnabled?'LIVE ON':'LIVE OFF'}</span>
                  </div>
                  {liveEnabled && (
                    <button onClick={()=>{ loadSessions(); setLiveCountdown(15) }} style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 12px', borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', cursor:'pointer', fontSize:12, fontWeight:600, color:'#475569', fontFamily:'inherit', flexShrink:0 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:15 }}>refresh</span> Refresh
                      <span style={{ fontSize:10, color:'#94a3b8', fontWeight:400 }}>({liveCountdown}s)</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Info saat live off */}
              {!liveEnabled && (
                <div style={{ padding:'20px', borderRadius:10, background:'#f8fafc', border:'1px solid #e2e8f0', textAlign:'center', marginBottom:12 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:32, color:'#94a3b8', display:'block', marginBottom:8 }}>sensors_off</span>
                  <p style={{ fontWeight:700, fontSize:13, color:'#475569', margin:'0 0 4px' }}>Live Monitor Dinonaktifkan</p>
                  <p style={{ fontSize:12, color:'#94a3b8', margin:'0 0 12px' }}>Aktifkan untuk memantau peserta ujian secara realtime. Direkomendasikan hanya saat dibutuhkan.</p>
                  <button onClick={()=>setLiveEnabledPersist(true)}
                    style={{ padding:'8px 20px', borderRadius:8, border:'none', background:'#dc2626', color:'#fff', fontWeight:700, fontSize:12, cursor:'pointer', fontFamily:'inherit', display:'inline-flex', alignItems:'center', gap:6 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:16 }}>sensors</span> Aktifkan Live Monitor
                  </button>
                </div>
              )}

              {liveEnabled && (<>
              {/* Filter bar */}
              <div style={{ background:'#f8fafc', borderRadius:10, border:'1px solid #e2e8f0', padding:'10px 12px', marginBottom:10, display:'flex', flexDirection:'column', gap:8 }}>
                <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:15, color:'#64748b' }}>filter_list</span>
                  <span style={{ fontSize:11, fontWeight:700, color:'#64748b', textTransform:'uppercase', letterSpacing:'0.05em' }}>Filter</span>
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                  <select
                    value={liveKelasFilter}
                    onChange={e=>setLiveKelasFilter(e.target.value)}
                    style={{ padding:'8px 10px', borderRadius:8, border:'1.5px solid #e2e8f0', background:'#fff', fontSize:12, fontWeight:600, color:'#1e293b', cursor:'pointer', fontFamily:'inherit', width:'100%' }}>
                    <option value="">— Semua Kelas —</option>
                    {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                  </select>
                  <select
                    value={liveRoomFilter}
                    onChange={e=>setLiveRoomFilter(e.target.value)}
                    style={{ padding:'8px 10px', borderRadius:8, border:'1.5px solid #e2e8f0', background:'#fff', fontSize:12, fontWeight:600, color:'#1e293b', cursor:'pointer', fontFamily:'inherit', width:'100%' }}>
                    <option value="">— Semua Room —</option>
                    {rooms.filter(r=>r.is_active).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
                {(liveKelasFilter||liveRoomFilter)&&(
                  <button onClick={()=>{setLiveKelasFilter('');setLiveRoomFilter('')}}
                    style={{ alignSelf:'flex-start', padding:'6px 12px', borderRadius:8, border:'1px solid #fca5a5', background:'#fee2e2', fontSize:12, fontWeight:600, color:'#dc2626', cursor:'pointer', fontFamily:'inherit', display:'flex', alignItems:'center', gap:4 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>close</span> Reset Filter
                  </button>
                )}
              </div>
              <div style={{ position:'relative', marginBottom:14 }}>
                <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                <input type="text" placeholder="Cari nama peserta..." value={liveSearch} onChange={e=>setLiveSearch(e.target.value)}
                  style={{ width:'100%',padding:'8px 12px 8px 34px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                {liveSearch && <button onClick={()=>setLiveSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}><span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span></button>}
              </div>

              {filteredSessions.length===0?(
                <EmptyState icon="radio_button_unchecked" title={sessions.length===0?"Tidak ada peserta yang sedang ujian":"Tidak ada peserta yang cocok dengan filter"}/>
              ):(
                <div style={{ background:'#fff', borderRadius:10, overflow:'hidden', border:'1px solid #e2e8f0' }}>
                  <div style={{ overflowX:'auto', WebkitOverflowScrolling:'touch' }}>
                  <table className="aq-table" style={{ minWidth:520 }}>
                    <thead>
                      <tr>
                        <th style={{ whiteSpace:'nowrap' }}>Status</th>
                        <th style={{ whiteSpace:'nowrap' }}>Peserta</th>
                        <th style={{ whiteSpace:'nowrap' }}>Kelas</th>
                        <th style={{ whiteSpace:'nowrap' }}>Room</th>
                        <th style={{ whiteSpace:'nowrap' }}>Mulai</th>
                        <th style={{ whiteSpace:'nowrap' }}>Pelanggaran</th>
                        <th style={{ whiteSpace:'nowrap' }}>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSessions.map(s=>{
                        const isActive=(Date.now()-new Date(s.last_ping))<30000
                        const viol=s.violations||0
                        return(
                          <tr key={s.id} style={{ background: viol>=3?'#fff5f5': viol===2?'#fffbeb':undefined }}>
                            <td>
                              <span style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, fontWeight:700, color:isActive?'#16a34a':'#94a3b8' }}>
                                <span style={{ width:8,height:8,borderRadius:'50%',background:isActive?'#16a34a':'#94a3b8',display:'inline-block',animation:isActive?'live-pulse 1.5s ease-in-out infinite':undefined }}/>
                                {isActive?'Aktif':'Idle'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                <div style={{ width:30,height:30,borderRadius:'50%',background:'#e8f0fb',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:12,color:'#1976d2',flexShrink:0 }}>
                                  {(s.user_name||'?').charAt(0).toUpperCase()}
                                </div>
                                <span style={{ fontWeight:600, fontSize:13 }}>{s.user_name}</span>
                              </div>
                            </td>
                            <td>
                              {s.kelas
                                ? <span style={{ fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:4,background:'#f1f5f9',color:'#334155' }}>{s.kelas}</span>
                                : <span style={{ fontSize:12,color:'#94a3b8' }}>-</span>
                              }
                            </td>
                            <td style={{ fontSize:12, color:'#64748b' }}>{s.room_name}</td>
                            <td style={{ fontSize:12, color:'#64748b' }}>{new Date(s.started_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</td>
                            <td>
                              <ViolationBadge count={viol}/>
                            </td>
                            <td>
                              <button
                                onClick={()=>kickSession(s)}
                                disabled={!isActive}
                                title={!isActive?'Tidak bisa kick peserta yang sedang Idle':'Keluarkan peserta dari room ini'}
                                style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 14px',borderRadius:6,border:'none',background:isActive?'#dc2626':'#e2e8f0',color:isActive?'#fff':'#94a3b8',fontSize:12,fontWeight:700,cursor:isActive?'pointer':'not-allowed',fontFamily:'inherit',whiteSpace:'nowrap',opacity:isActive?1:0.7 }}>
                                <span className="material-symbols-rounded" style={{ fontSize:14 }}>exit_to_app</span>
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

              {/* Keterangan */}
              <div style={{ marginTop:12, display:'flex', gap:16, flexWrap:'wrap', fontSize:11, color:'#64748b' }}>
                <span style={{ display:'flex',alignItems:'center',gap:4 }}>
                  <span style={{ width:10,height:10,borderRadius:'50%',background:'#f59e0b',border:'1.5px solid #f59e0b',display:'inline-block' }}/>
                  1x Pelanggaran
                </span>
                <span style={{ display:'flex',alignItems:'center',gap:4 }}>
                  <span style={{ width:10,height:10,borderRadius:'50%',background:'#d97706',border:'1.5px solid #d97706',display:'inline-block' }}/>
                  2x Pelanggaran
                </span>
                <span style={{ display:'flex',alignItems:'center',gap:4 }}>
                  <span style={{ width:10,height:10,borderRadius:'50%',background:'#dc2626',border:'1.5px solid #dc2626',display:'inline-block' }}/>
                  3x Pelanggaran (Otomatis dikeluarkan)
                </span>
                <span style={{ display:'flex',alignItems:'center',gap:4 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:13,color:'#dc2626' }}>exit_to_app</span>
                  Tombol "Keluarkan" = kick + blokir room
                </span>
              </div>
              </>)}
            </div>
          )}

          {/* ── LOG BAN ── */}
          {tab==='bans' && (
            <div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10, flexWrap:'wrap', gap:8 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:3, height:18, borderRadius:2, background:'#dc2626' }}/>
                  <h3 style={{ fontWeight:700, fontSize:13, margin:0, color:'#1e293b' }}>
                    Log Ban Peserta
                    <span style={{ fontWeight:400, color:'#94a3b8', marginLeft:6 }}>
                      ({bans.filter(b => b._source==='room_only' || new Date(b.banned_until) > new Date()).length} aktif)
                    </span>
                  </h3>
                </div>
                <button onClick={loadBans}
                  style={{ display:'flex',alignItems:'center',gap:5,padding:'6px 12px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:15 }}>refresh</span> Refresh
                </button>
              </div>

              {/* Search */}
              <div style={{ position:'relative', marginBottom:10 }}>
                <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                <input type="text" placeholder="Cari nama peserta..." value={banSearch} onChange={e=>setBanSearch(e.target.value)}
                  style={{ width:'100%',padding:'8px 12px 8px 34px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                {banSearch && <button onClick={()=>setBanSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}><span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span></button>}
              </div>

              {loadingBans ? (
                <div style={{ textAlign:'center', padding:'40px 0', color:'#94a3b8' }}>
                  <div style={{ width:24,height:24,border:'3px solid #e2e8f0',borderTopColor:'#dc2626',borderRadius:'50%',animation:'spin .7s linear infinite',margin:'0 auto 12px' }}/>
                  <span style={{ fontSize:12 }}>Memuat data ban...</span>
                </div>
              ) : bans.length === 0 ? (
                <div style={{ background:'#fff',borderRadius:10,border:'1px solid #e2e8f0',padding:'40px 24px',textAlign:'center' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:40,color:'#cbd5e1',display:'block',marginBottom:10 }}>shield</span>
                  <p style={{ fontWeight:600,fontSize:13,color:'#475569',margin:'0 0 4px' }}>Tidak ada peserta yang diblokir</p>
                  <p style={{ fontSize:12,color:'#94a3b8',margin:0 }}>Semua peserta dapat mengakses ujian</p>
                </div>
              ) : (
                <div style={{ display:'flex',flexDirection:'column',gap:8 }}>
                  {bans.filter(b => !banSearch || b.profiles?.name?.toLowerCase().includes(banSearch.toLowerCase())).map((b) => {
                    const isActive     = b._source==='room_only' || new Date(b.banned_until) > new Date()
                    const name         = b.profiles?.name  || '—'
                    const kelas        = b.profiles?.kelas || ''
                    const nis          = b.profiles?.nis   || ''
                    // ── Reason label/color/icon ──────────────────────────────
                    let reasonLabel, reasonColor, reasonIcon
                    if (b.reason === 'absensi') {
                      const sk = b.status_kehadiran || 'alfa'
                      reasonLabel = sk==='sakit'?'Absen Sakit':sk==='izin'?'Absen Izin':'Absen Alfa'
                      reasonColor = sk==='sakit'?'#b45309':sk==='izin'?'#5b21b6':'#b91c1c'
                      reasonIcon  = sk==='sakit'?'medical_services':sk==='izin'?'event_available':'cancel'
                    } else if (b.reason === 'violations') {
                      reasonLabel = '3× Pelanggaran Otomatis'; reasonColor = '#854d0e'; reasonIcon = 'warning'
                    } else if (b.kicked_by_role === 'admin') {
                      reasonLabel = `Kick Admin${b.kicked_by_name?' ('+b.kicked_by_name+')':''}`; reasonColor = '#b91c1c'; reasonIcon = 'admin_panel_settings'
                    } else if (b.kicked_by_role === 'pengawas') {
                      reasonLabel = `Kick Pengawas${b.kicked_by_name?' ('+b.kicked_by_name+')':''}`; reasonColor = '#6d28d9'; reasonIcon = 'supervisor_account'
                    } else if (b.kicked_by_role === 'guru') {
                      reasonLabel = `Kick Guru${b.kicked_by_name?' ('+b.kicked_by_name+')':''}`; reasonColor = '#0369a1'; reasonIcon = 'school'
                    } else if (b._source === 'room_only') {
                      const rn = b.exam_rooms?.name || b.exam_rooms?.code || ''
                      reasonLabel = `Ban Room${rn?' '+rn:''}`; reasonColor = '#c2410c'; reasonIcon = 'meeting_room'
                    } else {
                      reasonLabel = 'Diblokir'; reasonColor = '#475569'; reasonIcon = 'block'
                    }
                    // ── Nama room kick ───────────────────────────────────────
                    const kickRoom = b.room_name || b.exam_rooms?.name || b.exam_rooms?.code || null
                    return (
                      <div key={b.id||b.user_id} style={{ borderRadius:12,overflow:'hidden',border:`1.5px solid ${isActive?'#dc2626':'#cbd5e1'}`,background:isActive?'#fff1f2':'#f8fafc' }}>
                        <div style={{ display:'flex',alignItems:'flex-start',gap:12,padding:'14px 14px' }}>
                          {/* Avatar */}
                          <div style={{ width:44,height:44,borderRadius:10,background:isActive?reasonColor:'#94a3b8',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,color:'#fff',fontWeight:800,fontSize:17,boxShadow:isActive?`0 2px 8px ${reasonColor}55`:'none' }}>
                            {name.charAt(0).toUpperCase()}
                          </div>
                          {/* Info */}
                          <div style={{ flex:1,minWidth:0 }}>
                            {/* Nama + badges */}
                            <div style={{ display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:5 }}>
                              <span style={{ fontWeight:700,fontSize:14,color:isActive?'#7f1d1d':'#1e293b' }}>{name}</span>
                              {kelas && <span style={{ fontSize:10,padding:'2px 7px',borderRadius:20,background:'#dbeafe',color:'#1d4ed8',fontWeight:700 }}>{kelas}</span>}
                              {nis && <span style={{ fontSize:10,padding:'2px 7px',borderRadius:20,background:'#e2e8f0',color:'#475569',fontWeight:500,fontFamily:'monospace' }}>NIS {nis}</span>}
                              <span style={{ display:'flex',alignItems:'center',gap:3,fontSize:10,padding:'2px 8px',borderRadius:20,background:isActive?'#dc2626':'#16a34a',color:'#fff',fontWeight:700 }}>
                                <span className="material-symbols-rounded" style={{ fontSize:11 }}>{isActive?'radio_button_checked':'check_circle'}</span>
                                {isActive ? 'Aktif' : 'Berakhir'}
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
                                Diblokir: <strong style={{ color:'#334155' }}>{new Date(b.banned_at).toLocaleString('id-ID',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}</strong>
                              </div>
                              {kickRoom && (b.reason==='kicked'||b._source==='room_only') && (
                                <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#64748b' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:13,color:'#94a3b8' }}>meeting_room</span>
                                  Room: <strong style={{color:'#334155'}}>{kickRoom}</strong>
                                </div>
                              )}
                              {b._source === 'global' && b.reason === 'absensi' && (
                                <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:isActive?'#dc2626':'#94a3b8' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:13 }}>timer_off</span>
                                  Berakhir: <strong>{new Date(b.banned_until).toLocaleString('id-ID',{weekday:'long',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</strong>
                                </div>
                              )}
                              {(b._source === 'room_only' || b.reason === 'kicked' || b.reason === 'violations') && (
                                <div style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:isActive?'#b45309':'#94a3b8' }}>
                                  <span className="material-symbols-rounded" style={{ fontSize:13 }}>manage_accounts</span>
                                  Berakhir: <strong>Tergantung Admin/Pengawas</strong>
                                </div>
                              )}
                            </div>
                          </div>
                          {/* Tombol hapus ban */}
                          {isActive && (
                            <button onClick={()=>removeBan(b._source==='global'?b.id:null, b.user_id, name)}
                              title="Hapus ban — peserta bisa langsung masuk ujian"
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

      {/* Modal edit user */}
      <Modal open={!!editUser} onClose={()=>setEditUser(null)} title="Edit Pengguna">
        <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
          <Input label="Nama Lengkap" value={editName} onChange={e=>setEditName(e.target.value)}/>
          <Select label="Role" value={editRole} onChange={e=>setEditRole(e.target.value)}>
            <option value="peserta">Peserta</option>
            <option value="guru">Guru</option>
            <option value="pengawas">Pengawas Ujian</option>
            <option value="admin">Admin</option>
          </Select>
          {editRole==='guru'&&(
            <Input label="Keterangan / Jabatan (opsional)" placeholder="Misal: Wali Kelas, Staf TU, Mata Pelajaran" value={editCustomRole} onChange={e=>setEditCustomRole(e.target.value)}/>
          )}
          {editRole==='peserta'&&(
            <>
              <div>
                <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Kelas</label>
                <select className="aq-input" value={editUser?.kelas||''} onChange={e=>setEditUser(u=>({...u,kelas:e.target.value}))}>
                  <option value="">— Pilih Kelas —</option>
                  {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <Input label="NIS (opsional)" placeholder="Contoh: 12345" value={editNis} onChange={e=>setEditNis(e.target.value)}/>
            </>
          )}
          {/* Edit password */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>
              Password Baru <span style={{ fontWeight:400,textTransform:'none',letterSpacing:0,color:'#94a3b8' }}>(kosongkan jika tidak ingin mengubah)</span>
            </label>
            <div style={{ position:'relative' }}>
              <input
                type={showEditPass ? 'text' : 'password'}
                className="aq-input"
                placeholder="Masukkan password baru..."
                value={editNewPass}
                onChange={e=>setEditNewPass(e.target.value)}
                style={{ paddingRight:40 }}
              />
              <button onClick={()=>setShowEditPass(v=>!v)}
                type="button"
                style={{ position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',alignItems:'center',padding:2 }}>
                <span className="material-symbols-rounded" style={{ fontSize:18 }}>{showEditPass?'visibility_off':'visibility'}</span>
              </button>
            </div>
          </div>
          <div style={{ display:'flex', gap:10, paddingTop:4 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>{setEditUser(null);setEditNewPass('');setShowEditPass(false)}}>Batal</Btn>
            <Btn variant="accent" className="flex-1" onClick={saveUser} loading={savingU}>
              <Icon name="save" size="sm"/> Simpan
            </Btn>
          </div>
        </div>
      </Modal>

      {/* ── Modal Tambah Pengguna (Universal) ── */}
      <Modal open={createUserModal} onClose={()=>setCreateUserModal(false)} title="Tambah Pengguna">
        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
          <Input label="Nama Lengkap" placeholder="Contoh: Abdul Aziz Aufa" value={cuName} onChange={e=>setCuName(e.target.value)}/>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Role</label>
            <select className="aq-input" value={cuRole} onChange={e=>setCuRole(e.target.value)}>
              <option value="peserta">Peserta</option>
              <option value="guru">Guru</option>
              <option value="pengawas">Pengawas Ujian</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {cuRole==='peserta'&&(
            <>
              <div>
                <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Kelas</label>
                <select className="aq-input" value={cuKelas} onChange={e=>setCuKelas(e.target.value)}>
                  <option value="">— Pilih Kelas —</option>
                  {KELAS_LIST.map(k=><option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <Input label="NIS (opsional)" placeholder="Contoh: 12345" value={cuNis} onChange={e=>setCuNis(e.target.value)}/>
            </>
          )}
          {cuRole==='guru'&&(
            <Input label="Keterangan / Jabatan (opsional)" placeholder="Misal: Wali Kelas, Staf TU" value={cuCustomRole} onChange={e=>setCuCustomRole(e.target.value)}/>
          )}
          <Input label="Password" placeholder="Contoh: 00001234" value={cuPass} onChange={e=>setCuPass(e.target.value)}/>
          <div style={{ padding:'10px 12px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0',fontSize:12,color:'#64748b',lineHeight:1.6 }}>
            <span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',color:'#1976d2',marginRight:4}}>info</span>
            Login menggunakan <strong>Nama Lengkap</strong> + password.
          </div>
          <div style={{ display:'flex', gap:8, paddingTop:4 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>setCreateUserModal(false)}>Batal</Btn>
            <Btn variant="accent" className="flex-1" onClick={createUser} loading={savingCu}>
              <Icon name="person_add" size="sm"/> Buat Akun
            </Btn>
          </div>
        </div>
      </Modal>

      {/* ── Modal Buat Room Ujian (atas nama Guru) ── */}
      <Modal open={createRoomModal} onClose={()=>setCreateRoomModal(false)} title="Buat Room Ujian">
        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>

          {/* Pilih Guru — hanya role guru */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Pilih Guru</label>
            <select className="aq-input" value={crGuruId} onChange={e=>{ setCrGuruId(e.target.value); loadPaketByGuru(e.target.value) }}>
              <option value="">— Pilih Guru —</option>
              {users.filter(u=>u.role==='guru').map(u=>(
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          {/* Paket soal milik guru — muncul setelah guru dipilih */}
          {crGuruId && (
            <div>
              <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Paket Soal</label>
              {crPaketList.length === 0 ? (
                <div style={{ padding:'10px 12px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0',fontSize:12,color:'#94a3b8' }}>
                  Guru ini belum memiliki paket soal — soal akan diambil dari semua soal milik guru.
                </div>
              ) : (
                <>
                  <select className="aq-input" value={crPaketId} onChange={e=>setCrPaketId(e.target.value)}>
                    <option value="">— Semua soal (tanpa filter paket) —</option>
                    {crPaketList.map(p=>(
                      <option key={p.id} value={p.id}>{p.nama} ({p.soal_count} soal)</option>
                    ))}
                  </select>
                  {/* Indikator jumlah soal paket yang dipilih */}
                  {crPaketId && (() => {
                    const selected = crPaketList.find(p => p.id === crPaketId)
                    if (!selected) return null
                    const enough = selected.soal_count >= parseInt(crSoalCount||0)
                    return (
                      <div style={{ marginTop:8, padding:'8px 12px', borderRadius:8, background: enough ? '#f0fdf4' : '#fef3c7', border:`1px solid ${enough?'#bbf7d0':'#fcd34d'}`, display:'flex', alignItems:'center', gap:8 }}>
                        <span className="material-symbols-rounded" style={{ fontSize:16, color: enough?'#16a34a':'#d97706' }}>
                          {enough ? 'check_circle' : 'warning'}
                        </span>
                        <span style={{ fontSize:12, fontWeight:600, color: enough?'#15803d':'#92400e' }}>
                          Paket ini memiliki <strong>{selected.soal_count} soal</strong>
                          {crSoalCount && ` — kamu meminta ${crSoalCount} soal`}
                          {crSoalCount && !enough && ` (kurang ${parseInt(crSoalCount) - selected.soal_count} soal)`}
                        </span>
                      </div>
                    )
                  })()}
                </>
              )}
            </div>
          )}

          <Input label="Nama Ujian / Room" placeholder="Contoh: UH Matematika Kelas XI D" value={crName} onChange={e=>setCrName(e.target.value)}/>
          <Input label="Jumlah Soal" type="number" min="1" placeholder="Contoh: 20" value={crSoalCount} onChange={e=>setCrSoalCount(e.target.value)}/>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Tanggal & Jam Mulai</label>
            <input type="datetime-local" className="aq-input" value={crStartTime} onChange={e=>setCrStartTime(e.target.value)}/>
          </div>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Tanggal & Jam Selesai</label>
            <input type="datetime-local" className="aq-input" value={crEndTime} onChange={e=>setCrEndTime(e.target.value)}/>
          </div>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Acak Urutan Soal</label>
            <select className="aq-input" value={crShuffle?'1':'0'} onChange={e=>setCrShuffle(e.target.value==='1')}>
              <option value="1">Ya, acak soal setiap peserta</option>
              <option value="0">Tidak, urutan tetap</option>
            </select>
          </div>
          <div style={{ padding:'10px 12px',borderRadius:8,background:'#fef3c7',border:'1px solid #fcd34d',fontSize:12,color:'#92400e',lineHeight:1.6 }}>
            <><span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4}}>timer</span>Kode room otomatis <strong>expired 20 menit</strong> setelah jam mulai. Admin dapat generate ulang kode kapan saja dari tab Room Ujian.</>
          </div>
          <div style={{ display:'flex', gap:8, paddingTop:4 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>setCreateRoomModal(false)}>Batal</Btn>
            <Btn variant="accent" className="flex-1" onClick={createRoomAsGuru} loading={savingCr}>
              <Icon name="meeting_room" size="sm"/> Buat Room
            </Btn>
          </div>
        </div>
      </Modal>

      {/* ── Modal Cek / Ubah Password ── */}
      <Modal open={checkPassModal} onClose={()=>{setCheckPassModal(false);setCheckPassValue('');setShowCheckPass(false)}} title="Password Pengguna">
        {checkPassUser && (
          <div style={{ display:'flex',flexDirection:'column',gap:16 }}>
            {/* Info user — nama bisa panjang, pakai truncate + expand */}
            <div style={{ display:'flex',alignItems:'center',gap:12,padding:'10px 14px',background:'#f8fafc',borderRadius:8,border:'1px solid #e2e8f0',minWidth:0 }}>
              <div style={{ width:38,height:38,borderRadius:'50%',background:checkPassUser.role==='admin'?'#d97706':checkPassUser.role==='guru'?'#7c3aed':checkPassUser.role==='pengawas'?'#0891b2':'#1976d2',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontWeight:700,fontSize:14,flexShrink:0 }}>
                {(checkPassUser.name||'?').charAt(0).toUpperCase()}
              </div>
              <div style={{ minWidth:0,flex:1 }}>
                <p style={{ fontWeight:700,fontSize:13,color:'#1e293b',margin:'0 0 2px',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' }}
                  title={checkPassUser.name}>
                  {checkPassUser.name}
                </p>
                <span style={{ fontSize:10,padding:'2px 7px',borderRadius:10,background:checkPassUser.role==='admin'?'#d97706':checkPassUser.role==='guru'?'#7c3aed':checkPassUser.role==='pengawas'?'#0891b2':'#1976d2',color:'#fff',fontWeight:700,textTransform:'uppercase' }}>
                  {checkPassUser.role}
                </span>
              </div>
            </div>

            {/* Tampilkan password dari kolom plain_password jika ada */}
            {checkPassUser.plain_password ? (
              <div>
                <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Password Tersimpan</label>
                <div style={{ position:'relative' }}>
                  <input readOnly type={showCheckPass?'text':'password'} value={checkPassUser.plain_password}
                    className="aq-input" style={{ paddingRight:40,fontFamily:'monospace',fontWeight:700,letterSpacing:2,background:'#f8fafc' }}
                  />
                  <button onClick={()=>setShowCheckPass(v=>!v)} type="button"
                    style={{ position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',alignItems:'center',padding:2 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:18 }}>{showCheckPass?'visibility_off':'visibility'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ padding:'10px 14px',background:'#fef3c7',border:'1px solid #fcd34d',borderRadius:8,fontSize:12,color:'#92400e',display:'flex',gap:8,alignItems:'flex-start' }}>
                <span className="material-symbols-rounded" style={{ fontSize:16,flexShrink:0,marginTop:1 }}>info</span>
                <span>Password tidak tersimpan dalam teks biasa di database (terenkripsi oleh Supabase Auth). Gunakan fitur <strong>Reset Password</strong> di bawah untuk menggantinya.</span>
              </div>
            )}

            {/* Reset / ubah password baru */}
            <div>
              <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>
                Set Password Baru
              </label>
              <div style={{ position:'relative' }}>
                <input type={showCheckPass?'text':'password'} className="aq-input"
                  placeholder="Masukkan password baru..."
                  value={checkPassValue} onChange={e=>setCheckPassValue(e.target.value)}
                  style={{ paddingRight:40 }}
                />
                <button onClick={()=>setShowCheckPass(v=>!v)} type="button"
                  style={{ position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',alignItems:'center',padding:2 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:18 }}>{showCheckPass?'visibility_off':'visibility'}</span>
                </button>
              </div>
            </div>

            <div style={{ display:'flex',gap:10 }}>
              <Btn variant="ghost" style={{ flex:1 }} onClick={()=>{setCheckPassModal(false);setCheckPassValue('');setShowCheckPass(false)}}>Tutup</Btn>
              <Btn variant="accent" style={{ flex:2 }} onClick={()=>updatePasswordDirect(checkPassUser.id, checkPassValue)} loading={savingPass}
                disabled={!checkPassValue.trim()}>
                <Icon name="lock_reset" size="sm"/> Reset Password
              </Btn>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Modal Edit Soal ── */}
      <Modal open={editSoalModal} onClose={()=>setEditSoalModal(false)} title="Edit Soal" maxWidth="max-w-2xl">
        <div style={{ display:'flex',flexDirection:'column',gap:16 }}>
          {/* Judul soal (opsional) */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>
              Judul <span style={{ fontWeight:400,textTransform:'none',letterSpacing:0,color:'#94a3b8' }}>(opsional — tampil di atas gambar)</span>
            </label>
            <input className="aq-input" placeholder="Contoh: Perhatikan teks berikut!" value={esTitle} onChange={e=>setEsTitle(e.target.value)}/>
          </div>

          {/* Teks Pertanyaan */}
          <div>
            <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6 }}>
              <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569' }}>Pertanyaan</label>
              <div style={{ display:'flex',gap:6,flexWrap:'wrap' }}>
                <span style={{ fontSize:10,color:'#7c3aed',background:'#f3e8ff',padding:'2px 8px',borderRadius:20,border:'1px solid #ddd6fe',fontWeight:600,fontFamily:'monospace' }}>$...$ &nbsp; $$...$$</span>
                <span style={{ fontSize:10,color:'#0369a1',background:'#e0f2fe',padding:'2px 8px',borderRadius:20,border:'1px solid #bae6fd',fontWeight:600,fontFamily:'monospace' }}>{'\\texttt{} \\textbf{} \\textit{}'}</span>
              </div>
            </div>
            <Textarea placeholder={'Tulis soal di sini...\nContoh math: Jika $x^2 = 4$, maka $x = \\pm 2$'} value={esQuestion} onChange={e=>setEsQuestion(e.target.value)}/>
            {esQuestion && /\$|\\[a-zA-Z]/.test(esQuestion) && (
              <div style={{ marginTop:6,padding:'8px 12px',borderRadius:8,background:'#faf5ff',border:'1px solid #e9d5ff',fontSize:13 }}>
                <p style={{ fontSize:10,color:'#7c3aed',fontWeight:700,margin:'0 0 4px',textTransform:'uppercase',letterSpacing:0.5 }}>Preview LaTeX</p>
                <LatexRenderer text={esQuestion} style={{ color:'#1e293b',lineHeight:1.7,whiteSpace:'pre-wrap',overflowX:'auto',wordBreak:'break-word' }}/>
              </div>
            )}
          </div>

          {/* Pilihan Jawaban */}
          <div>
            <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8 }}>
              <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569' }}>Pilihan Jawaban</label>
              <span style={{ fontSize:10,color:'#16a34a',display:'flex',alignItems:'center',gap:4 }}>
                <span className="material-symbols-rounded" style={{ fontSize:13 }}>check_circle</span> Klik = jadikan kunci jawaban
              </span>
            </div>
            <div style={{ display:'flex',flexDirection:'column',gap:8 }}>
              {esOpts.map((o, i) => {
                const imgVal   = esOptImgs[i] || ''
                const isAnswer = esAnswer === `__IMGONLY__${i}` ? (!o.trim() && !!imgVal) : o === esAnswer
                const letter   = String.fromCharCode(65 + i)
                return (
                  <div key={i} style={{ padding:'10px 12px',borderRadius:10,border:`1.5px solid ${isAnswer?'#16a34a':'#e2e8f0'}`,background:isAnswer?'#f0fdf4':'#fafafa' }}>
                    <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:imgVal?6:0 }}>
                      <div style={{ width:28,height:28,borderRadius:6,display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:900,fontFamily:'monospace',flexShrink:0,background:isAnswer?'#16a34a':'#e2e8f0',color:isAnswer?'#fff':'#64748b' }}>{letter}</div>
                      <input className="aq-input" style={{ flex:1,padding:'8px 12px' }} placeholder={`Teks pilihan ${letter} (opsional jika pakai gambar)`}
                        value={o} onChange={e=>{const n=[...esOpts];n[i]=e.target.value;setEsOpts(n);if(esAnswer===esOpts[i])setEsAnswer(e.target.value)}}/>
                      <button type="button" onClick={()=>{ if(o.trim()) setEsAnswer(o); else if(imgVal.trim()) setEsAnswer(`__IMGONLY__${i}`); }} disabled={!o.trim()&&!imgVal.trim()}
                        title="Jadikan kunci jawaban"
                        style={{ border:'none',cursor:(o.trim()||imgVal.trim())?'pointer':'not-allowed',background:'transparent',color:isAnswer?'#16a34a':'#94a3b8',padding:'4px',display:'flex',alignItems:'center' }}>
                        <span className="material-symbols-rounded icon-fill" style={{ fontSize:20 }}>{isAnswer?'check_circle':'radio_button_unchecked'}</span>
                      </button>
                    </div>
                    {/* Toggle gambar pilihan */}
                    <div style={{ marginLeft:36,marginTop:6 }}>
                      {esOptImgMode[i] === 'none' ? (
                        <button type="button" onClick={()=>{const n=[...esOptImgMode];n[i]='url';setEsOptImgMode(n)}}
                          style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',background:'none',border:'1px dashed #cbd5e1',borderRadius:6,padding:'4px 10px',cursor:'pointer' }}>
                          <span className="material-symbols-rounded" style={{ fontSize:13 }}>add_photo_alternate</span> Tambah gambar pilihan
                        </button>
                      ) : (
                        <div style={{ display:'flex',flexDirection:'column',gap:6 }}>
                          <div style={{ display:'flex',alignItems:'center',gap:6 }}>
                            <span className="material-symbols-rounded" style={{ fontSize:14,color:'#94a3b8',flexShrink:0 }}>image</span>
                            <div style={{ display:'flex',borderRadius:6,overflow:'hidden',border:'1.5px solid #e2e8f0',flexShrink:0 }}>
                              <button type="button" onClick={()=>{const n=[...esOptImgMode];n[i]='url';setEsOptImgMode(n)}}
                                style={{ padding:'3px 10px',fontSize:11,fontWeight:600,border:'none',cursor:'pointer',background:esOptImgMode[i]==='url'?'#3b82f6':'#f8fafc',color:esOptImgMode[i]==='url'?'#fff':'#64748b',transition:'all .15s' }}>URL</button>
                              <button type="button" onClick={()=>{const n=[...esOptImgMode];n[i]='upload';setEsOptImgMode(n)}}
                                style={{ padding:'3px 10px',fontSize:11,fontWeight:600,border:'none',borderLeft:'1.5px solid #e2e8f0',cursor:'pointer',background:esOptImgMode[i]==='upload'?'#3b82f6':'#f8fafc',color:esOptImgMode[i]==='upload'?'#fff':'#64748b',transition:'all .15s' }}>Upload</button>
                            </div>
                            <button type="button" onClick={()=>{const ni=[...esOptImgs];ni[i]='';setEsOptImgs(ni);const nm=[...esOptImgMode];nm[i]='none';setEsOptImgMode(nm)}}
                              title="Hapus gambar pilihan"
                              style={{ border:'none',background:'transparent',cursor:'pointer',color:'#ef4444',padding:'2px',display:'flex',alignItems:'center',marginLeft:'auto' }}>
                              <span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span>
                            </button>
                          </div>
                          {esOptImgMode[i] === 'url' && (
                            <input className="aq-input" style={{ flex:1,padding:'6px 10px',fontSize:12 }}
                              placeholder="URL gambar pilihan — Google Drive / link langsung"
                              value={imgVal} onChange={e=>{const n=[...esOptImgs];n[i]=e.target.value;setEsOptImgs(n)}}/>
                          )}
                          {esOptImgMode[i] === 'upload' && (
                            <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                              <label style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 12px',borderRadius:7,border:'1.5px solid #e2e8f0',background:'#f8fafc',cursor:'pointer',fontSize:12,color:'#475569',fontWeight:500 }}>
                                <span className="material-symbols-rounded" style={{ fontSize:15 }}>upload</span> Pilih file gambar
                                <input type="file" accept="image/*" style={{ display:'none' }} onChange={e => {
                                  const file = e.target.files?.[0]; if(!file) return
                                  const reader = new FileReader()
                                  reader.onload = ev => { const n=[...esOptImgs];n[i]=ev.target.result;setEsOptImgs(n) }
                                  reader.readAsDataURL(file); e.target.value = ''
                                }}/>
                              </label>
                              {imgVal && <span style={{ fontSize:11,color:'#16a34a',display:'flex',alignItems:'center',gap:3 }}><span className="material-symbols-rounded" style={{fontSize:13}}>check_circle</span>Gambar dipilih</span>}
                            </div>
                          )}
                          {imgVal && (
                            <div style={{ position:'relative',display:'inline-flex',alignItems:'flex-start',gap:6,marginTop:2 }}>
                              <img src={imgVal.startsWith('data:') ? imgVal : imgVal.replace(/drive\.google\.com\/file\/d\/([^/]+)\/.*/,'drive.google.com/uc?id=$1')}
                                alt={`Preview ${letter}`}
                                style={{ maxHeight:100,maxWidth:'100%',objectFit:'contain',borderRadius:6,border:'1px solid #e2e8f0' }}
                                onError={e=>e.target.style.display='none'} onLoad={e=>e.target.style.display='block'}/>
                              {imgVal.startsWith('data:') && (
                                <button type="button" title="Crop gambar"
                                  onClick={()=>{ openEsCropFromUrl(imgVal, (blobUrl) => { setEsCropSrc(null); const n=[...esOptImgs]; n[i]=blobUrl; setEsOptImgs(n) }) }}
                                  style={{ flexShrink:0,padding:'3px 7px',borderRadius:6,border:'1.5px solid #e2e8f0',background:'#fff',cursor:'pointer',display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:600,color:'#475569' }}>
                                  <span className="material-symbols-rounded" style={{fontSize:14}}>crop</span> Crop
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    {/* Preview LaTeX pilihan */}
                    {o && /\$|\\[a-zA-Z]/.test(o) && (
                      <div style={{ marginLeft:36,marginTop:4,padding:'4px 10px',borderRadius:6,background:'#faf5ff',border:'1px solid #e9d5ff',fontSize:12 }}>
                        <LatexRenderer text={o} style={{ color:'#1e293b' }}/>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {esOpts.length < 5 && (
              <Btn variant="ghost" size="sm" style={{ marginTop:8 }} onClick={()=>{setEsOpts([...esOpts,'']);setEsOptImgs([...esOptImgs,'']);setEsOptImgMode([...esOptImgMode,'none'])}}>
                <Icon name="add" size="sm"/> Tambah Pilihan
              </Btn>
            )}
            {esAnswer && (
              <div style={{ fontSize:12,color:'#16a34a',margin:'8px 0 0',display:'flex',alignItems:'center',gap:6,padding:'6px 10px',borderRadius:6,background:'#dcfce7',border:'1px solid #86efac' }}>
                <span className="material-symbols-rounded icon-fill" style={{ fontSize:14 }}>check_circle</span>
                Kunci: {esAnswer?<LatexRenderer text={esAnswer} style={{ fontWeight:700 }}/>:<span style={{fontWeight:700}}>— (pilih salah satu di atas)</span>}
              </div>
            )}
          </div>

          {/* Bobot Poin */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Bobot Poin</label>
            <input className="aq-input" type="number" min="1" max="100" placeholder="Contoh: 10"
              value={esPoints === 0 ? '' : esPoints}
              onChange={e => { const val = e.target.value; if (val===''||val==='-') { setEsPoints(0); return }; const n=parseInt(val); if(!isNaN(n)&&n>=0) setEsPoints(n) }}
              onBlur={e => { if(!e.target.value||parseInt(e.target.value)<1) setEsPoints(10) }}/>
          </div>

          {/* Gambar Soal */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Gambar Soal (opsional)</label>
            <div style={{ display:'flex',gap:0,marginBottom:10,borderRadius:8,overflow:'hidden',border:'1.5px solid #e2e8f0' }}>
              {['upload','url'].map(mode => (
                <button key={mode} type="button" onClick={()=>setEsImgInputMode(mode)}
                  style={{ flex:1,padding:'8px',border:'none',cursor:'pointer',fontFamily:'inherit',fontSize:12,fontWeight:700,transition:'all .15s',background:esImgInputMode===mode?'#1976d2':'#fff',color:esImgInputMode===mode?'#fff':'#64748b' }}>
                  {mode==='upload'
                    ? <><span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4}}>cloud_upload</span>Upload File</>
                    : <><span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4}}>link</span>URL / Google Drive</>}
                </button>
              ))}
            </div>
            {esImgInputMode === 'upload' ? (
              <>
                <input ref={esImgRef} type="file" accept="image/*" style={{ display:'none' }} onChange={e=>e.target.files?.[0]&&uploadEsImage(e.target.files[0])}/>
                <Btn variant="ghost" size="sm" onClick={()=>esImgRef.current?.click()} loading={esUploadingImg} className="w-full">
                  <Icon name="upload" size="sm"/> {esImageUrl&&esImgInputMode==='upload'?'Ganti Gambar':'Pilih Gambar'}
                </Btn>
                <p style={{ fontSize:11,color:'#94a3b8',margin:'5px 0 0' }}>JPG, PNG, WEBP, GIF — maks. 5 MB</p>
              </>
            ) : (
              <>
                <div style={{ display:'flex',gap:6 }}>
                  <input type="text" placeholder="https://drive.google.com/file/d/... atau URL gambar langsung"
                    value={esImageUrlInput} onChange={e=>setEsImageUrlInput(e.target.value)}
                    style={{ flex:1,padding:'9px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',fontSize:12,fontFamily:'inherit',color:'#334155',outline:'none' }}/>
                  <button type="button" onClick={()=>applyEsImageUrl(esImageUrlInput)}
                    style={{ padding:'9px 14px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap' }}>Terapkan</button>
                </div>
                {esImageUrlInput && isGoogleDriveUrl(esImageUrlInput) && (
                  <div style={{ marginTop:5,padding:'5px 10px',borderRadius:6,background:'#e8f0fb',border:'1px solid #b8d0f0',fontSize:11,color:'#1565c0',display:'flex',alignItems:'center',gap:5 }}>
                    <span className="material-symbols-rounded" style={{fontSize:14,color:'#1565c0'}}>sync</span>
                    <span>Link Google Drive terdeteksi — akan dikonversi otomatis ke format embed saat diterapkan.</span>
                  </div>
                )}
                <p style={{ fontSize:11,color:'#94a3b8',margin:'5px 0 0' }}>Tempel URL Google Drive (share link) atau URL gambar langsung lainnya.</p>
              </>
            )}
            {esImageUrl && (
              <div style={{ marginTop:10,position:'relative',display:'inline-block' }}>
                <img src={esImageUrl} alt="preview"
                  onLoad={()=>setEsImgPreviewOk(true)} onError={()=>setEsImgPreviewOk(false)}
                  style={{ borderRadius:8,maxHeight:140,maxWidth:'100%',objectFit:'contain',border:'1.5px solid #e2e8f0',display:esImgPreviewOk?'block':'none' }}/>
                {!esImgPreviewOk && (
                  <div style={{ padding:'10px 14px',borderRadius:8,background:'#fee2e2',border:'1px solid #fca5a5',fontSize:12,color:'#dc2626' }}>
                    <span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4,color:'#dc2626'}}>warning</span>
                    Gambar tidak dapat dimuat. Pastikan URL valid dan aksesibel.
                  </div>
                )}
                <button type="button" onClick={()=>{setEsImageUrl('');setEsImageUrlInput('');setEsImgPreviewOk(true)}}
                  style={{ position:'absolute',top:-6,right:-6,width:22,height:22,borderRadius:'50%',border:'none',background:'#dc2626',color:'#fff',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:900,padding:0 }}>×</button>
                {esImageUrl && esImgPreviewOk && (esImageUrl.startsWith('blob:')||esImageUrl.startsWith('data:')) && (
                  <button type="button" title="Crop gambar"
                    onClick={()=>openEsCropFromUrl(esImageUrl, (blobUrl) => { setEsCropSrc(null); if(blobUrl) setEsImageUrl(blobUrl); setEsImgPreviewOk(true) })}
                    style={{ position:'absolute',bottom:-6,right:-6,padding:'3px 8px',borderRadius:6,border:'1.5px solid #e2e8f0',background:'#fff',cursor:'pointer',display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:700,color:'#475569',boxShadow:'0 1px 4px rgba(0,0,0,0.1)' }}>
                    <span className="material-symbols-rounded" style={{fontSize:14}}>crop</span> Crop
                  </button>
                )}
              </div>
            )}
          </div>

          <div style={{ display:'flex',gap:10,paddingTop:4 }}>
            <Btn variant="ghost" style={{ flex:1 }} onClick={()=>setEditSoalModal(false)}>Batal</Btn>
            <Btn variant="accent" style={{ flex:2 }} onClick={saveEditSoal} loading={savingES}>
              <Icon name="save" size="sm"/> Simpan Perubahan
            </Btn>
          </div>
        </div>
      </Modal>

      {/* ── CropModal admin (sama persis guru) ── */}
      {esCropSrc && (
        <CropModal src={esCropSrc}
          onConfirm={(blobUrl, blob) => { if(esCropCallback) esCropCallback(blobUrl, blob); setEsCropSrc(null) }}
          onCancel={() => setEsCropSrc(null)}/>
      )}

      <Modal open={editRoomModal} onClose={()=>setEditRoomModal(false)} title="Edit Room Ujian">
        {editRoomData && (
          <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
            <div style={{ padding:'10px 14px',background:'#eff6ff',borderRadius:8,border:'1px solid #bfdbfe' }}>
              <p style={{ fontSize:13,fontWeight:700,color:'#1e293b',margin:'0 0 2px' }}>{editRoomData.name}</p>
              <p style={{ fontSize:11,color:'#64748b',margin:0 }}>
                Guru: {editRoomData.guru_name} · Kode: <span style={{ fontFamily:'monospace',fontWeight:700 }}>{editRoomData.code}</span>
              </p>
            </div>

            {/* Paket soal */}
            <div>
              <label style={{ fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6 }}>Paket Soal</label>
              {erPaketList.length === 0 ? (
                <div style={{ padding:'9px 12px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0',fontSize:12,color:'#94a3b8' }}>
                  Guru ini belum memiliki paket soal — soal diambil dari semua soal milik guru.
                </div>
              ) : (
                <>
                  <select className="aq-input" value={erPaketId} onChange={e=>setErPaketId(e.target.value)}>
                    <option value="">— Semua soal (tanpa filter paket) —</option>
                    {erPaketList.map(p=>(
                      <option key={p.id} value={p.id}>{p.nama} ({p.soal_count} soal)</option>
                    ))}
                  </select>
                  {erPaketId && (() => {
                    const sel = erPaketList.find(p=>p.id===erPaketId)
                    if (!sel) return null
                    const enough = sel.soal_count >= parseInt(erSoalCount||0)
                    return (
                      <div style={{ marginTop:6,padding:'8px 12px',borderRadius:8,background:enough?'#f0fdf4':'#fff7ed',border:`1px solid ${enough?'#bbf7d0':'#fed7aa'}`,display:'flex',alignItems:'center',gap:8 }}>
                        <span className="material-symbols-rounded" style={{ fontSize:15,color:enough?'#16a34a':'#ea580c' }}>{enough?'check_circle':'warning'}</span>
                        <span style={{ fontSize:12,fontWeight:600,color:enough?'#15803d':'#9a3412' }}>
                          {sel.soal_count} soal tersedia
                          {erSoalCount && !enough && ` — kurang ${parseInt(erSoalCount)-sel.soal_count} soal`}
                        </span>
                      </div>
                    )
                  })()}
                </>
              )}
            </div>

            {/* Jumlah soal */}
            <div>
              <label style={{ fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6 }}>Jumlah Soal</label>
              <input type="number" min="1" className="aq-input" value={erSoalCount} onChange={e=>setErSoalCount(e.target.value)} placeholder="Contoh: 20" />
            </div>

            <div>
              <label style={{ fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6 }}>Waktu Mulai</label>
              <input type="datetime-local" className="aq-input" value={erStartTime} onChange={e=>setErStartTime(e.target.value)} />
            </div>
            <div>
              <label style={{ fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6 }}>Waktu Selesai</label>
              <input type="datetime-local" className="aq-input" value={erEndTime} onChange={e=>setErEndTime(e.target.value)} />
            </div>
            <div style={{ padding:'10px 14px',background:'#fef3c7',borderRadius:8,border:'1px solid #fcd34d',fontSize:12,color:'#92400e' }}>
              <span className="material-symbols-rounded" style={{ fontSize:15,verticalAlign:'middle',marginRight:4 }}>info</span>
              Perubahan paket/jumlah soal hanya berlaku untuk sesi ujian berikutnya. Peserta yang sudah mengerjakan tidak terpengaruh.
            </div>
            <div style={{ display:'flex',gap:10 }}>
              <Btn variant="ghost" style={{ flex:1 }} onClick={()=>setEditRoomModal(false)}>Batal</Btn>
              <Btn variant="accent" style={{ flex:2 }} onClick={saveEditRoom} loading={savingER}>
                <Icon name="save" size="sm"/> Simpan Perubahan
              </Btn>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Modal Log Generate Kode ── */}
      <Modal open={logModal} onClose={()=>setLogModal(false)} title="Log Generate Kode Room">
        {logRoom && (
          <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
            <div style={{ padding:'10px 14px',background:'#eff6ff',borderRadius:8,border:'1px solid #bfdbfe' }}>
              <p style={{ fontSize:13,fontWeight:700,color:'#1e293b',margin:'0 0 2px' }}>{logRoom.name}</p>
              <p style={{ fontSize:11,color:'#64748b',margin:0 }}>
                Guru: {logRoom.guru_name} · Kode aktif: <span style={{ fontFamily:'monospace',fontWeight:700,color:'#1976d2' }}>{logRoom.code}</span>
              </p>
            </div>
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
              <div style={{ maxHeight:320,overflowY:'auto',display:'flex',flexDirection:'column',gap:8 }}>
                {codeLogs.map((log,i) => (
                  <div key={log.id||i} style={{ padding:'10px 14px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0',display:'flex',alignItems:'flex-start',gap:12 }}>
                    <div style={{ width:36,height:36,borderRadius:'50%',background:log.generated_by_role==='admin'?'#d97706':log.generated_by_role==='pengawas'?'#0891b2':'#1976d2',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:18,color:'#fff' }}>person</span>
                    </div>
                    <div style={{ flex:1,minWidth:0 }}>
                      <div style={{ display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:2 }}>
                        <span style={{ fontWeight:700,fontSize:13,color:'#1e293b' }}>{log.generated_by_name}</span>
                        <span style={{ fontSize:10,padding:'2px 6px',borderRadius:10,background:log.generated_by_role==='admin'?'#d97706':log.generated_by_role==='guru'?'#7c3aed':log.generated_by_role==='pengawas'?'#0891b2':'#1976d2',color:'#fff',fontWeight:700,textTransform:'uppercase' }}>{log.generated_by_role}</span>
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
            <Btn variant="ghost" onClick={()=>setLogModal(false)}>Tutup</Btn>
          </div>
        )}
      </Modal>

      <style>{`
        @keyframes live-pulse {
          0%,100% { opacity:1; transform:scale(1); }
          50% { opacity:0.4; transform:scale(0.85); }
        }
        @keyframes spin { to { transform:rotate(360deg); } }
      `}</style>
    </div>
  )
}
