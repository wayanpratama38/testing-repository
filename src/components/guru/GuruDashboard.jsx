import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { Btn, Icon, Modal, Input, Select, Textarea, EmptyState, SectionHeader, Badge } from '../shared/UI'
import { getFileParser, downloadTemplateExcel, downloadTemplateTxt, downloadTemplateDocx, downloadTemplateJson } from '../../utils/importSoal'
import { exportResultsToExcel, KELAS_LIST } from '../../utils/exportExcel'

const PAKET_COLORS = ['#1976d2','#7c3aed','#16a34a','#d97706','#dc2626','#0891b2','#db2777','#65a30d','#ea580c','#4f46e5']
function buildPaketColorMap(paketList) {
  const map = {}
  const used = []
  paketList.forEach(p => {
    const color = PAKET_COLORS.find(c => !used.includes(c)) ?? PAKET_COLORS[used.length % PAKET_COLORS.length]
    map[p.id] = color
    used.push(color)
  })
  return map
}
function getPaketColor(colorMap, paketId) {
  return colorMap[paketId] ?? '#475569'
}
import { processImageUrl, isGoogleDriveUrl, isValidImageUrl } from '../../utils/imageUrl'
import LatexRenderer from '../shared/LatexRenderer'

const TABS = [
  { id:'overview',  label:'Overview',     icon:'dashboard' },
  { id:'paket',     label:'Paket Soal',   icon:'folder' },
  { id:'soal',      label:'Bank Soal',    icon:'quiz' },
  { id:'rooms',     label:'Room Ujian',   icon:'meeting_room' },
  { id:'hasil',     label:'Hasil & Nilai',icon:'leaderboard' },
  { id:'statistik', label:'Statistik',    icon:'bar_chart' },
]


// ── FormatGuideModal ──────────────────────────────────────────
function FormatGuideModal({ onClose }) {
  const [tab, setTab] = useState('excel')

  const TABS = [
    { id:'excel', label:'Excel / CSV',  icon:'table_chart',    color:'#16a34a' },
    { id:'word',  label:'Word / TXT',   icon:'description',    color:'#2563eb' },
    { id:'latex', label:'LaTeX di Word',icon:'functions',      color:'#7c3aed' },
    { id:'tips',  label:'Tips & Aturan',icon:'lightbulb',      color:'#0891b2' },
  ]

  const CODE = ({ children }) => (
    <code style={{ background:'#f1f5f9',padding:'1px 5px',borderRadius:4,fontSize:11,fontFamily:'monospace',color:'#0f172a' }}>{children}</code>
  )

  const Block = ({ children }) => (
    <pre style={{ background:'#0f172a',color:'#e2e8f0',borderRadius:8,padding:'12px 14px',fontFamily:'monospace',fontSize:11,lineHeight:1.9,overflowX:'auto',whiteSpace:'pre-wrap',wordBreak:'break-word',margin:'8px 0 0' }}>{children}</pre>
  )

  const Badge2 = ({ label, color, bg }) => (
    <span style={{ fontSize:10,padding:'2px 8px',borderRadius:12,background:bg||color+'22',color,fontWeight:700,border:`1px solid ${color}44` }}>{label}</span>
  )

  const Section = ({ title, badge, children }) => (
    <div style={{ marginBottom:16 }}>
      <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:6 }}>
        <p style={{ margin:0,fontWeight:700,fontSize:12,color:'#1e293b' }}>{title}</p>
        {badge && <Badge2 {...badge}/>}
      </div>
      {children}
    </div>
  )

  return (
    <div style={{ display:'flex',flexDirection:'column',gap:0,maxHeight:'72vh' }}>
      {/* Tab bar */}
      <div style={{ display:'flex',gap:4,marginBottom:14,flexWrap:'wrap' }}>
        {TABS.map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)}
            style={{ display:'flex',alignItems:'center',gap:5,padding:'6px 12px',borderRadius:8,border:`1.5px solid ${tab===t.id?t.color:'#e2e8f0'}`,background:tab===t.id?t.color+'14':'#fff',color:tab===t.id?t.color:'#64748b',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',transition:'all .15s' }}>
            <span className="material-symbols-rounded" style={{fontSize:15}}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* Scrollable content */}
      <div style={{ overflowY:'auto',flex:1,paddingRight:4 }}>

        {/* ── EXCEL / CSV ─────────────────────────────────────── */}
        {tab==='excel' && (
          <div>
            <div style={{ padding:'10px 14px',borderRadius:8,background:'#f0fdf4',border:'1px solid #bbf7d0',marginBottom:14,display:'flex',alignItems:'flex-start',gap:8 }}>
              <span className="material-symbols-rounded" style={{fontSize:16,color:'#16a34a',flexShrink:0,marginTop:1}}>info</span>
              <p style={{ margin:0,fontSize:12,color:'#14532d',lineHeight:1.6 }}>Format paling mudah. Buat spreadsheet dengan kolom header di baris pertama, satu baris = satu soal.</p>
            </div>

            <Section title="Kolom yang tersedia">
              <div style={{ overflowX:'auto' }}>
                <table style={{ width:'100%',borderCollapse:'collapse',fontSize:12 }}>
                  <thead>
                    <tr style={{ background:'#1e293b',color:'#fff' }}>
                      {['Kolom','Keterangan','Wajib?'].map(h=>(
                        <th key={h} style={{ padding:'7px 10px',textAlign:'left',fontWeight:700,whiteSpace:'nowrap',fontSize:11 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody style={{ fontSize:11 }}>
                    {[
                      ['question','Teks soal','Wajib'],
                      ['option_a … option_e','Pilihan jawaban (min. 2)','Wajib (a–d)'],
                      ['answer','Huruf jawaban benar: A / B / C / D / E','Wajib'],
                      ['points','Bobot nilai (default: 10)','Opsional'],
                      ['title','Teks paragraf/konteks di atas soal','Opsional'],
                      ['image_url','URL gambar soal (https://...)','Opsional'],
                      ['option_image_a … d','URL gambar untuk pilihan A–D','Opsional'],
                    ].map(([k,v,w],i)=>(
                      <tr key={k} style={{ borderBottom:'1px solid #f1f5f9',background:i%2===0?'#fff':'#f8fafc' }}>
                        <td style={{ padding:'7px 10px',fontFamily:'monospace',color:'#1d4ed8',fontWeight:700,whiteSpace:'nowrap' }}>{k}</td>
                        <td style={{ padding:'7px 10px',color:'#334155' }}>{v}</td>
                        <td style={{ padding:'7px 10px' }}><Badge2 label={w} color={w==='Wajib'?'#16a34a':'#64748b'}/></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section title="Contoh isi Excel" badge={{label:'Baris 1 = header', color:'#2563eb'}}>
              <Block>{`question          | option_a  | option_b | option_c | option_d | answer | points | title
Ibu kota Indonesia? | Jakarta  | Bandung  | Surabaya | Medan    | A      | 10     |
Nilai \sqrt{4} = ?  | 1        | 2        | 3        | 4        | B      | 15     | Matematika Dasar`}</Block>
            </Section>
          </div>
        )}

        {/* ── WORD / TXT ──────────────────────────────────────── */}
        {tab==='word' && (
          <div>
            <div style={{ padding:'10px 14px',borderRadius:8,background:'#eff6ff',border:'1px solid #bfdbfe',marginBottom:14,display:'flex',alignItems:'flex-start',gap:8 }}>
              <span className="material-symbols-rounded" style={{fontSize:16,color:'#2563eb',flexShrink:0,marginTop:1}}>info</span>
              <p style={{ margin:0,fontSize:12,color:'#1e3a8a',lineHeight:1.6 }}>Tulis soal satu per satu dengan format di bawah. Baris kosong antar soal tidak diperlukan tetapi membantu keterbacaan.</p>
            </div>

            <Section title="Field yang tersedia">
              <div style={{ background:'#f8fafc',borderRadius:8,padding:'10px 12px',border:'1px solid #e2e8f0' }}>
                {[
                  {f:'1.', d:'Nomor soal (diikuti teks soal langsung)', c:'#1e293b'},
                  {f:'A. / B. / C. / D. / E.', d:'Pilihan jawaban', c:'#1e293b'},
                  {f:'Jawaban:', d:'Huruf jawaban benar (A/B/C/D/E)', c:'#16a34a'},
                  {f:'Poin:', d:'Bobot nilai, default 10', c:'#16a34a'},
                  {f:'Judul:', d:'Teks paragraf/konteks (tampil di atas soal)', c:'#7c3aed'},
                  {f:'Gambar:', d:'URL gambar soal', c:'#7c3aed'},
                  {f:'GambarA: … GambarD:', d:'URL gambar untuk pilihan A–D', c:'#7c3aed'},
                ].map(({f,d,c})=>(
                  <div key={f} style={{ display:'flex',gap:10,padding:'4px 0',borderBottom:'1px solid #f1f5f9',fontSize:12,alignItems:'baseline' }}>
                    <code style={{ color:c,fontWeight:700,fontSize:11,flexShrink:0,minWidth:140 }}>{f}</code>
                    <span style={{ color:'#475569' }}>{d}</span>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="Contoh 1 — Soal biasa" badge={{label:'Paling umum',color:'#16a34a'}}>
              <Block>{`1. Siapa presiden pertama Indonesia?
A. Soekarno
B. Soeharto
C. Habibie
D. Megawati
Jawaban: A
Poin: 10`}</Block>
            </Section>

            <Section title="Contoh 2 — Teks bacaan (berlaku untuk beberapa soal)">
              <Block>{`The text is for number 2-4

Pak Ahmad menanam bakau selama 10 tahun di tepi pantai.
Suatu malam, badai besar menghantam desa. Hutan bakau
melindungi puluhan rumah warga dari terjangan ombak.

2. Apa gagasan utama teks?
A. Pak Ahmad adalah nelayan
B. Bakau melindungi desa dari badai
C. Desa hancur diterjang ombak
D. Warga menanam pohon bersama
Jawaban: B
Poin: 10

3. Berapa lama Pak Ahmad menanam bakau?
A. 5 tahun
B. 10 tahun
C. 15 tahun
D. 20 tahun
Jawaban: B
Poin: 10`}</Block>
            </Section>

            <Section title="Contoh 3 — Gambar di soal dan pilihan">
              <Block>{`5. Judul: Perhatikan gambar berikut!
Gambar: https://contoh.com/siklus-air.png
Proses yang ditunjukkan panah no. 2 adalah...
A. Evaporasi
B. Kondensasi
C. Presipitasi
D. Infiltrasi
Jawaban: B

6. Manakah yang merupakan sel hewan?
GambarA: https://contoh.com/sel-a.png
GambarB: https://contoh.com/sel-b.png
GambarC: https://contoh.com/sel-c.png
GambarD: https://contoh.com/sel-d.png
Jawaban: C`}</Block>
            </Section>
          </div>
        )}

        {/* ── LATEX DI WORD ────────────────────────────────────── */}
        {tab==='latex' && (
          <div>
            <div style={{ padding:'10px 14px',borderRadius:8,background:'#faf5ff',border:'1px solid #ddd6fe',marginBottom:14,display:'flex',alignItems:'flex-start',gap:8 }}>
              <span className="material-symbols-rounded" style={{fontSize:16,color:'#7c3aed',flexShrink:0,marginTop:1}}>functions</span>
              <p style={{ margin:0,fontSize:12,color:'#3b0764',lineHeight:1.6 }}>Tulis rumus matematika dan kimia menggunakan sintaks LaTeX di dalam tanda <strong>$...$</strong>. Sistem akan merender rumus secara otomatis saat soal ditampilkan ke peserta.</p>
            </div>

            <Section title="Cara konversi Equation Word ke LaTeX" badge={{label:'Langkah-langkah',color:'#7c3aed'}}>
              <div style={{ display:'flex',flexDirection:'column',gap:8 }}>
                {[
                  {n:1, title:'Klik rumus di Word', desc:'Klik pada Equation yang sudah dibuat di Microsoft Word untuk memilihnya.'},
                  {n:2, title:'Salin sebagai LaTeX (Word 365)', desc:'Di Equation Tools → pilih "LaTeX" di dropdown kiri atas, lalu Ctrl+C. Atau: klik kanan equation → Copy as LaTeX.'},
                  {n:3, title:'Cara alternatif (Word lama)', desc:'Screenshot equation → upload ke tools.mathpix.com (gratis) → salin kode LaTeX yang dihasilkan.'},
                  {n:4, title:'Tempel di file soal', desc:'Paste kode LaTeX di antara tanda dollar: $kode_latex_di_sini$'},
                  {n:5, title:'Cek hasilnya', desc:'Preview soal di panel ini untuk memastikan rumus tampil benar sebelum import.'},
                ].map(({n,title,desc})=>(
                  <div key={n} style={{ display:'flex',gap:10,padding:'10px 12px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0' }}>
                    <div style={{ width:24,height:24,borderRadius:'50%',background:'#7c3aed',color:'#fff',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:900,fontSize:12,flexShrink:0 }}>{n}</div>
                    <div>
                      <p style={{ margin:'0 0 2px',fontWeight:700,fontSize:12,color:'#1e293b' }}>{title}</p>
                      <p style={{ margin:0,fontSize:11,color:'#64748b',lineHeight:1.5 }}>{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="Referensi sintaks LaTeX yang sering dipakai">
              <div style={{ overflowX:'auto' }}>
                <table style={{ width:'100%',borderCollapse:'collapse',fontSize:11 }}>
                  <thead>
                    <tr style={{ background:'#1e293b',color:'#fff' }}>
                      {['Kode LaTeX','Keterangan','Hasil tampil'].map(h=>(
                        <th key={h} style={{ padding:'7px 10px',textAlign:'left',fontWeight:700,whiteSpace:'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['$x^2 + y^2 = z^2$','Pangkat','x² + y² = z²'],
                      ['$\\frac{a}{b}$','Pecahan a/b','a/b'],
                      ['$\\sqrt{x}$','Akar kuadrat','√x'],
                      ['$\\sqrt[3]{x}$','Akar pangkat 3','∛x'],
                      ['$\\sum_{i=1}^{n} x_i$','Sigma/jumlah','Σxᵢ'],
                      ['$\\int_a^b f(x)\\,dx$','Integral','∫f(x)dx'],
                      ['$\\Delta H$','Delta H (kimia)','ΔH'],
                      ['$\\ce{H2O}$','Rumus kimia','H₂O'],
                      ['$\\ce{CH4 + 2O2 -> CO2 + 2H2O}$','Reaksi kimia','CH₄+2O₂→CO₂+2H₂O'],
                      ['$\\ce{A <=> B}$','Reaksi bolak-balik','A ⇌ B'],
                      ['$\\alpha, \\beta, \\gamma$','Huruf Yunani','α, β, γ'],
                      ['$\\vec{F} = m\\vec{a}$','Vektor','F⃗ = ma⃗'],
                    ].map(([k,d,r],i)=>(
                      <tr key={k} style={{ borderBottom:'1px solid #f1f5f9',background:i%2===0?'#fff':'#f8fafc' }}>
                        <td style={{ padding:'6px 10px',fontFamily:'monospace',color:'#6d28d9',fontSize:11 }}>{k}</td>
                        <td style={{ padding:'6px 10px',color:'#475569' }}>{d}</td>
                        <td style={{ padding:'6px 10px',color:'#1e293b',fontWeight:600 }}>{r}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section title="Contoh soal fisika & kimia lengkap">
              <Block>{`4. Judul: Perhatikan reaksi pembakaran metana!
Reaksi: $\ce{CH4 + 2O2 -> CO2 + 2H2O}$
Jika $\Delta H_f(CO_2) = -394$ kJ/mol dan
$\Delta H_f(H_2O) = -286$ kJ/mol, maka nilai
$\Delta H$ reaksi adalah...
A. $-890$ kJ/mol
B. $-605$ kJ/mol
C. $+890$ kJ/mol
D. $-755$ kJ/mol
Jawaban: A
Poin: 15`}</Block>
            </Section>
          </div>
        )}


        {/* ── TIPS & ATURAN ────────────────────────────────────── */}
        {tab==='tips' && (
          <div style={{ display:'flex',flexDirection:'column',gap:10 }}>
            {[
              { icon:'check_circle', color:'#16a34a', bg:'#f0fdf4', border:'#bbf7d0',
                title:'Minimal 2 pilihan jawaban',
                desc:'Soal yang tidak memiliki setidaknya 2 pilihan jawaban akan dilewati otomatis saat import.' },
              { icon:'warning', color:'#d97706', bg:'#fffbeb', border:'#fde68a',
                title:'Kolom Jawaban wajib diisi',
                desc:'Jika kosong atau berisi "-", sistem akan memilih jawaban secara acak. Pastikan selalu diisi dengan huruf yang benar.' },
              { icon:'link', color:'#2563eb', bg:'#eff6ff', border:'#bfdbfe',
                title:'URL gambar harus valid',
                desc:'URL harus diawali https:// dan mengarah langsung ke file gambar (jpg, png, gif, webp). Link Google Drive biasa tidak akan tampil — gunakan tombol "Berbagi" dan pilih "Siapa saja dengan tautan".' },
              { icon:'preview', color:'#7c3aed', bg:'#faf5ff', border:'#ddd6fe',
                title:'Selalu preview sebelum digunakan',
                desc:'Setelah import, buka bank soal dan periksa tampilan soal, terutama jika menggunakan LaTeX atau gambar. Perbaiki soal yang bermasalah sebelum dimasukkan ke room ujian.' },
              { icon:'format_size', color:'#0891b2', bg:'#ecfeff', border:'#a5f3fc',
                title:'LaTeX: gunakan tanda dollar $...$',
                desc:'Semua rumus LaTeX harus diapit tanda dollar tunggal: $rumus$. Jangan gunakan \[ \] atau \( \) karena tidak didukung.' },
              { icon:'table_chart', color:'#c2410c', bg:'#fff7ed', border:'#fed7aa',
                title:'Excel: hindari merge cell',
                desc:'Jangan merge (gabung) sel di Excel karena akan menyebabkan data terbaca tidak lengkap. Setiap kolom harus berdiri sendiri.' },
            ].map(({icon,color,bg,border,title,desc})=>(
              <div key={title} style={{ padding:'12px 14px',borderRadius:10,background:bg,border:`1px solid ${border}`,display:'flex',alignItems:'flex-start',gap:10 }}>
                <span className="material-symbols-rounded" style={{fontSize:20,color,flexShrink:0,marginTop:1}}>{icon}</span>
                <div>
                  <p style={{ margin:'0 0 3px',fontWeight:700,fontSize:12,color:'#1e293b' }}>{title}</p>
                  <p style={{ margin:0,fontSize:11,color:'#475569',lineHeight:1.6 }}>{desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>

      {/* Footer */}
      <div style={{ display:'flex',justifyContent:'flex-end',paddingTop:12,borderTop:'1px solid #f1f5f9',marginTop:12 }}>
        <button onClick={onClose}
          style={{ display:'flex',alignItems:'center',gap:6,padding:'9px 20px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
          <span className="material-symbols-rounded" style={{fontSize:16}}>check</span>
          Mengerti
        </button>
      </div>
    </div>
  )
}

// ── CropModal ─────────────────────────────────────────────────
function CropModal({ src, onConfirm, onCancel }) {
  const canvasRef   = useRef()
  const containerRef = useRef()
  const [drag, setDrag]   = useState(null)
  const [box, setBox]     = useState(null)
  const [imgEl, setImgEl] = useState(null)
  const [scale, setScale] = useState(1)
  const [aspect, setAspect] = useState(null)
  const [corsError, setCorsError] = useState(false)  // true jika gambar tidak bisa di-crop (CORS)
  const HANDLE = 10

  // Deteksi apakah URL adalah external yang rawan CORS
  function isExternalUrl(url) {
    if (!url) return false
    if (url.startsWith('data:') || url.startsWith('blob:')) return false
    return true
  }

  // Load gambar ke canvas
  useEffect(() => {
    if (!src) return
    setCorsError(false)
    setImgEl(null)
    setBox(null)

    const img = new Image()
    // Hanya set crossOrigin untuk URL eksternal — diperlukan agar canvas bisa drawImage
    if (isExternalUrl(src)) img.crossOrigin = 'anonymous'

    img.onload = () => {
      const maxW = Math.min(window.innerWidth * 0.85, 600)
      const maxH = window.innerHeight * 0.5
      const s    = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1)
      setScale(s)
      setImgEl(img)
      const dw = Math.round(img.naturalWidth * s)
      const dh = Math.round(img.naturalHeight * s)
      const initW = Math.round(dw * 0.8), initH = Math.round(dh * 0.8)
      setBox({ x: Math.round((dw - initW) / 2), y: Math.round((dh - initH) / 2), w: initW, h: initH })
    }

    img.onerror = () => {
      // Coba load ulang TANPA crossOrigin (beberapa host tidak izinkan CORS header)
      if (isExternalUrl(src)) {
        const img2 = new Image()
        img2.onload = () => {
          // Berhasil load tapi tidak bisa di-crop (canvas akan tainted)
          setCorsError(true)
        }
        img2.onerror = () => {
          // Benar-benar gagal load
          setCorsError(true)
        }
        img2.src = src
      } else {
        setCorsError(true)
      }
    }

    img.src = src
  }, [src])

  // Gambar overlay setiap kali box berubah
  useEffect(() => {
    if (!canvasRef.current || !imgEl || !box || !scale) return
    const dw = Math.round(imgEl.naturalWidth * scale)
    const dh = Math.round(imgEl.naturalHeight * scale)
    const cv = canvasRef.current
    cv.width  = dw
    cv.height = dh
    const ctx = cv.getContext('2d')
    try {
      ctx.drawImage(imgEl, 0, 0, dw, dh)
      // Overlay gelap di luar crop
      ctx.fillStyle = 'rgba(0,0,0,0.50)'
      ctx.fillRect(0, 0, dw, dh)
      ctx.clearRect(box.x, box.y, box.w, box.h)
      ctx.drawImage(imgEl, box.x / scale, box.y / scale, box.w / scale, box.h / scale, box.x, box.y, box.w, box.h)
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.setLineDash([])
      ctx.strokeRect(box.x, box.y, box.w, box.h)
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1
      for (let r = 1; r < 3; r++) {
        ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h * r / 3); ctx.lineTo(box.x + box.w, box.y + box.h * r / 3); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(box.x + box.w * r / 3, box.y); ctx.lineTo(box.x + box.w * r / 3, box.y + box.h); ctx.stroke()
      }
      const corners = [[box.x, box.y], [box.x+box.w, box.y], [box.x, box.y+box.h], [box.x+box.w, box.y+box.h]]
      ctx.fillStyle = '#ffffff'
      corners.forEach(([cx, cy]) => { ctx.fillRect(cx - HANDLE/2, cy - HANDLE/2, HANDLE, HANDLE) })
    } catch {
      // canvas tainted karena CORS → tampilkan error
      setCorsError(true)
    }
  }, [imgEl, box, scale])

  function clampBox(b, dw, dh) {
    const minSz = 40
    let { x, y, w, h } = b
    w = Math.max(minSz, w); h = Math.max(minSz, h)
    x = Math.max(0, Math.min(x, dw - w))
    y = Math.max(0, Math.min(y, dh - h))
    if (x + w > dw) w = dw - x
    if (y + h > dh) h = dh - y
    return { x, y, w, h }
  }

  function getCornerAt(px, py) {
    if (!box) return null
    const corners = [
      { name:'tl', x:box.x,       y:box.y },
      { name:'tr', x:box.x+box.w, y:box.y },
      { name:'bl', x:box.x,       y:box.y+box.h },
      { name:'br', x:box.x+box.w, y:box.y+box.h },
    ]
    return corners.find(c => Math.abs(px - c.x) <= HANDLE && Math.abs(py - c.y) <= HANDLE)?.name ?? null
  }

  function getPos(e) {
    const rect = canvasRef.current.getBoundingClientRect()
    const t = e.touches ? e.touches[0] : e
    return { px: t.clientX - rect.left, py: t.clientY - rect.top }
  }

  function onDown(e) {
    e.preventDefault()
    const { px, py } = getPos(e)
    const corner = getCornerAt(px, py)
    if (corner) {
      setDrag({ type:'resize', corner, startX:px, startY:py, startBox:{ ...box } })
    } else if (box && px>=box.x && px<=box.x+box.w && py>=box.y && py<=box.y+box.h) {
      setDrag({ type:'move', startX:px, startY:py, startBox:{ ...box } })
    }
  }

  const onMove = useCallback((e) => {
    if (!drag || !imgEl) return
    e.preventDefault()
    const { px, py } = getPos(e)
    const dx = px - drag.startX, dy = py - drag.startY
    const dw = Math.round(imgEl.naturalWidth * scale)
    const dh = Math.round(imgEl.naturalHeight * scale)
    const sb = drag.startBox

    if (drag.type === 'move') {
      setBox(clampBox({ ...sb, x: sb.x + dx, y: sb.y + dy }, dw, dh))
    } else {
      let { x, y, w, h } = sb
      const c = drag.corner
      if (c==='tl')      { x = sb.x+dx; y = sb.y+dy; w = sb.w-dx; h = sb.h-dy }
      else if (c==='tr') { y = sb.y+dy; w = sb.w+dx; h = sb.h-dy }
      else if (c==='bl') { x = sb.x+dx; w = sb.w-dx; h = sb.h+dy }
      else if (c==='br') { w = sb.w+dx; h = sb.h+dy }
      // Paksa aspek rasio jika dipilih
      if (aspect) { h = w / aspect }
      setBox(clampBox({ x, y, w: Math.max(40, w), h: Math.max(40, h) }, dw, dh))
    }
  }, [drag, imgEl, scale, aspect])

  const onUp = useCallback(() => setDrag(null), [])

  function getCursor(e) {
    if (!canvasRef.current || !box) return
    const { px, py } = getPos(e)
    const corner = getCornerAt(px, py)
    const cursors = { tl:'nwse-resize', tr:'nesw-resize', bl:'nesw-resize', br:'nwse-resize' }
    if (corner) { canvasRef.current.style.cursor = cursors[corner] }
    else if (px>=box.x && px<=box.x+box.w && py>=box.y && py<=box.y+box.h) { canvasRef.current.style.cursor = 'move' }
    else { canvasRef.current.style.cursor = 'default' }
  }

  function confirmCrop() {
    if (!imgEl || !box || !scale) return
    const out = document.createElement('canvas')
    const srcX = Math.round(box.x / scale), srcY = Math.round(box.y / scale)
    const srcW = Math.round(box.w / scale), srcH = Math.round(box.h / scale)
    out.width  = srcW; out.height = srcH
    out.getContext('2d').drawImage(imgEl, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH)
    out.toBlob(blob => {
      const url = URL.createObjectURL(blob)
      onConfirm(url, blob)
    }, 'image/jpeg', 0.92)
  }

  const ASPECTS = [
    { label:'Bebas', val:null },
    { label:'1:1',   val:1 },
    { label:'4:3',   val:4/3 },
    { label:'16:9',  val:16/9 },
  ]

  if (!src) return null

  // ── UI saat CORS error ──────────────────────────────────────────────────
  if (corsError) {
    return (
      <div style={{ position:'fixed',inset:0,zIndex:9999,background:'rgba(15,23,42,0.6)',backdropFilter:'blur(4px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}>
        <div style={{ background:'#fff',borderRadius:14,overflow:'hidden',maxWidth:420,width:'100%',boxShadow:'0 20px 60px rgba(0,0,0,0.15)',border:'1px solid #e2e8f0' }}>
          <div style={{ padding:'16px 20px',borderBottom:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between' }}>
            <div style={{ display:'flex',alignItems:'center',gap:8 }}>
              <div style={{ width:32,height:32,borderRadius:8,background:'#fef3c7',display:'flex',alignItems:'center',justifyContent:'center' }}>
                <span className="material-symbols-rounded" style={{fontSize:18,color:'#d97706'}}>warning</span>
              </div>
              <span style={{ fontWeight:700,fontSize:14,color:'#1e293b' }}>Crop Tidak Tersedia</span>
            </div>
            <button type="button" onClick={onCancel} style={{ border:'none',background:'none',cursor:'pointer',display:'flex',color:'#94a3b8',padding:4 }}>
              <span className="material-symbols-rounded" style={{fontSize:20}}>close</span>
            </button>
          </div>
          <div style={{ padding:'20px' }}>
            <div style={{ marginBottom:14,borderRadius:8,overflow:'hidden',background:'#f8fafc',border:'1px solid #e2e8f0',display:'flex',alignItems:'center',justifyContent:'center',minHeight:100 }}>
              <img src={src} alt="preview" style={{ maxWidth:'100%',maxHeight:150,objectFit:'contain' }} onError={e=>e.target.style.display='none'}/>
            </div>
            <div style={{ padding:'10px 14px',borderRadius:8,background:'#fef3c7',border:'1px solid #fcd34d',marginBottom:16 }}>
              <p style={{ color:'#92400e',fontSize:12,fontWeight:600,margin:'0 0 4px' }}>Gambar dari URL eksternal tidak dapat di-crop</p>
              <p style={{ color:'#78350f',fontSize:11,margin:0,lineHeight:1.6 }}>
                Gambar dari URL eksternal tidak mengizinkan browser membaca pikselnya (CORS). Kamu tetap bisa memakai gambar ini tanpa crop, atau upload file langsung agar bisa di-crop.
              </p>
            </div>
            <div style={{ display:'flex',gap:8 }}>
              <button type="button" onClick={onCancel}
                style={{ flex:1,padding:'9px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',fontWeight:600,fontSize:12,cursor:'pointer',fontFamily:'inherit' }}>
                Batal
              </button>
              <button type="button" onClick={()=>onConfirm(src, null)}
                style={{ flex:2,padding:'9px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',justifyContent:'center',gap:6 }}>
                <span className="material-symbols-rounded" style={{fontSize:15}}>check</span>
                Gunakan Tanpa Crop
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ position:'fixed',inset:0,zIndex:9999,background:'rgba(15,23,42,0.6)',backdropFilter:'blur(4px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}>
      <div style={{ background:'#fff',borderRadius:14,overflow:'hidden',maxWidth:640,width:'100%',boxShadow:'0 20px 60px rgba(0,0,0,0.15)',border:'1px solid #e2e8f0' }}>
        {/* Header */}
        <div style={{ padding:'14px 20px',borderBottom:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between' }}>
          <div style={{ display:'flex',alignItems:'center',gap:8 }}>
            <div style={{ width:32,height:32,borderRadius:8,background:'#e8f0fb',display:'flex',alignItems:'center',justifyContent:'center' }}>
              <span className="material-symbols-rounded" style={{fontSize:18,color:'#1976d2'}}>crop</span>
            </div>
            <span style={{ fontWeight:700,fontSize:14,color:'#1e293b' }}>Crop Gambar</span>
          </div>
          <div style={{ display:'flex',alignItems:'center',gap:8 }}>
            <div style={{ display:'flex',gap:4,background:'#f1f5f9',borderRadius:8,padding:3 }}>
              {ASPECTS.map(a => (
                <button key={String(a.val)} type="button" onClick={()=>setAspect(a.val)}
                  style={{ padding:'4px 10px',borderRadius:6,border:'none',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'inherit',transition:'all .15s',
                    background:aspect===a.val?'#fff':'transparent',
                    color:aspect===a.val?'#1976d2':'#64748b',
                    boxShadow:aspect===a.val?'0 1px 4px rgba(0,0,0,0.1)':'none' }}>
                  {a.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={onCancel} style={{ border:'none',background:'none',cursor:'pointer',display:'flex',color:'#94a3b8',padding:4 }}>
              <span className="material-symbols-rounded" style={{fontSize:20}}>close</span>
            </button>
          </div>
        </div>
        {/* Canvas area */}
        <div ref={containerRef} style={{ overflowX:'auto',padding:16,display:'flex',justifyContent:'center',background:'#f8fafc',borderBottom:'1px solid #f1f5f9' }}>
          {!imgEl && (
            <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:8,padding:40,color:'#94a3b8' }}>
              <span className="material-symbols-rounded" style={{fontSize:32}}>image</span>
              <span style={{fontSize:13}}>Memuat gambar…</span>
            </div>
          )}
          <canvas ref={canvasRef}
            style={{ display:imgEl?'block':'none', maxWidth:'100%', touchAction:'none', borderRadius:6, boxShadow:'0 2px 12px rgba(0,0,0,0.12)' }}
            onMouseDown={onDown} onMouseMove={e=>{onMove(e);getCursor(e)}} onMouseUp={onUp} onMouseLeave={onUp}
            onTouchStart={onDown} onTouchMove={onMove} onTouchEnd={onUp}/>
        </div>
        {/* Footer */}
        <div style={{ padding:'14px 20px',display:'flex',alignItems:'center',gap:8 }}>
          <span style={{ fontSize:11,color:'#94a3b8',flex:1 }}>Seret sudut untuk resize · Seret tengah untuk pindah</span>
          <button type="button" onClick={onCancel}
            style={{ padding:'8px 16px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
            Batal
          </button>
          <button type="button" onClick={confirmCrop}
            style={{ padding:'8px 18px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:6 }}>
            <span className="material-symbols-rounded" style={{fontSize:16}}>check</span> Terapkan
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Bar Chart ────────────────────────────────────────────────
function BarChart({ data, height = 160 }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <div style={{ display:'flex', alignItems:'flex-end', gap:10, height, padding:'4px 0' }}>
      {data.map((d, i) => {
        const pct = Math.round((d.value / max) * 100)
        return (
          <div key={i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:5, height:'100%', justifyContent:'flex-end' }}>
            <span style={{ fontSize:13, fontWeight:800, color:d.color, fontFamily:'monospace' }}>{d.value}</span>
            <div style={{ width:'100%', borderRadius:'6px 6px 0 0', background:d.color, height:`${Math.max(pct,4)}%`, transition:'height .8s ease', opacity:0.85 }}/>
            <span style={{ fontSize:10, color:'#757575', textAlign:'center', lineHeight:1.3, fontWeight:600 }}>{d.label}</span>
          </div>
        )
      })}
    </div>
  )
}


// ── Donut Chart ──────────────────────────────────────────────
function DonutChart({ value, max, color, size = 100, label, sublabel }) {
  const r = 36
  const circ = 2 * Math.PI * r
  const pct = max > 0 ? Math.min(value / max, 1) : 0
  const dash = pct * circ
  const gap  = circ - dash
  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:6 }}>
      <svg width={size} height={size} viewBox="0 0 100 100">
        {/* Track */}
        <circle cx="50" cy="50" r={r} fill="none" stroke="#f1f5f9" strokeWidth="10"/>
        {/* Progress */}
        <circle cx="50" cy="50" r={r} fill="none"
          stroke={color} strokeWidth="10"
          strokeDasharray={`${dash} ${gap}`}
          strokeLinecap="round"
          transform="rotate(-90 50 50)"
          style={{ transition:'stroke-dasharray .9s ease' }}
        />
        {/* Center text */}
        <text x="50" y="47" textAnchor="middle" dominantBaseline="middle"
          style={{ fontSize:16, fontWeight:800, fill:color, fontFamily:'monospace' }}>
          {label}
        </text>
        {sublabel && (
          <text x="50" y="62" textAnchor="middle"
            style={{ fontSize:9, fill:'#94a3b8', fontFamily:'sans-serif' }}>
            {sublabel}
          </text>
        )}
      </svg>
    </div>
  )
}

export default function GuruDashboard() {
  const { profile } = useAuth()
  const toast = useToast()
  const [tab, setTab]               = useState('overview')
  const [soalList, setSoalList]     = useState([])
  const [allSoalCount, setAllSoalCount] = useState(0)
  const [unassignedCount, setUnassignedCount] = useState(0)
  const [filterTanpaPaket, setFilterTanpaPaket] = useState(false)
  const [rooms, setRooms]           = useState([])
  const [results, setResults]       = useState([])
  const [selectedRoom, setSelectedRoom] = useState('')
  const [filterKelas, setFilterKelas]   = useState('')
  const [paketList, setPaketList]       = useState([])
  const [paketModal, setPaketModal]     = useState(false)
  const [paketNama, setPaketNama]       = useState('')
  const [paketDesc, setPaketDesc]       = useState('')
  const [savingPaket, setSavingPaket]   = useState(false)
  const [editPaket, setEditPaket]       = useState(null)
  const [selectedPaket, setSelectedPaket] = useState('')  // for soal filter
  const [selectedSoals, setSelectedSoals] = useState(new Set()) // bulk select
  const [bulkPaketId, setBulkPaketId]     = useState('')        // paket target untuk bulk assign
  const [bulkLoading, setBulkLoading]     = useState(false)
  const [exportModal, setExportModal]   = useState(false)
  const [exportKelas, setExportKelas]   = useState('')
  const [exportRoom, setExportRoom]     = useState('')
  const [loading, setLoading]       = useState(false)

  const [soalModal, setSoalModal]   = useState(false)
  const [editSoal, setEditSoal]     = useState(null)
  const [question, setQuestion]     = useState('')
  const [soalTitle, setSoalTitle]   = useState('')
  const [opts, setOpts]             = useState(['','','',''])
  const [optImgs, setOptImgs]       = useState(['','','','','']) // URL gambar per pilihan
  const [optImgMode, setOptImgMode] = useState(['none','none','none','none','none']) // 'none'|'url'|'upload' per pilihan
  const [answer, setAnswer]         = useState('')
  const [points, setPoints]         = useState(10)
  const [imageUrl, setImageUrl]         = useState('')
  const [imageUrlInput, setImageUrlInput] = useState('') // input URL mentah (sebelum dikonversi)
  const [imgInputMode, setImgInputMode]   = useState('upload') // 'upload' | 'url'
  const [imgPreviewOk, setImgPreviewOk]   = useState(true)
  const [soalPaketId, setSoalPaketId]   = useState('')
  const [savingS, setSavingS]           = useState(false)
  const [uploadingImg, setUploadingImg] = useState(false)
  const imgRef = useRef()
  const optImgRefs = useRef([])

  // Crop modal state
  const [cropSrc, setCropSrc]         = useState(null)   // data-URL atau object-URL untuk di-crop
  const [cropTarget, setCropTarget]   = useState(null)   // 'soal' | { optIdx: number }
  const [cropCallback, setCropCallback] = useState(null) // fn(blobUrl, blob)

  const [roomModal, setRoomModal]   = useState(false)
  const [rName, setRName]           = useState('')
  const [rCount, setRCount]         = useState('')
  const [rTime, setRTime]           = useState('')
  const [rShuffle, setRShuffle]     = useState(true)
  const [rPaketId, setRPaketId]     = useState('')
  const [rStartTime, setRStartTime] = useState('')
  const [rEndTime, setREndTime]     = useState('')
  const [savingR, setSavingR]       = useState(false)

  const [editRoomModal, setEditRoomModal] = useState(false)
  const [editRoomData, setEditRoomData]   = useState(null)
  const [erStartTime, setErStartTime]     = useState('')
  const [erEndTime, setErEndTime]         = useState('')
  const [erSoalCount, setErSoalCount]     = useState('')
  const [erPaketId, setErPaketId]         = useState('')
  const [savingER, setSavingER]           = useState(false)

  const [logModal, setLogModal]     = useState(false)
  const [logRoom, setLogRoom]       = useState(null)
  const [codeLogs, setCodeLogs]     = useState([])
  const [loadingLogs, setLoadingLogs] = useState(false)

  const [importModal, setImportModal] = useState(false)
  const [importing, setImporting]     = useState(false)
  const [importPreview, setImportPreview] = useState([])
  const [importPaketId, setImportPaketId] = useState('')   // paket tujuan saat import
  const [formatInfoModal, setFormatInfoModal] = useState(false)
  const importRef = useRef()
  const [soalSearch, setSoalSearch]   = useState('')        // search bank soal

  // Lightbox zoom gambar soal di bank soal
  const [zoomImg, setZoomImg] = useState(null)

  useEffect(() => { loadSoal(); loadRooms(); loadPaket() }, [])
  useEffect(() => { loadSoal() }, [selectedPaket, filterTanpaPaket])
  useEffect(() => { if (tab==='hasil'||tab==='statistik'||tab==='overview') loadResults() }, [tab, selectedRoom, rooms])

  // ── Helper: render satu pilihan jawaban (teks / gambar / teks+gambar) ──────
  function renderOptGuru(opt) {
    if (typeof opt !== 'string') return <span>{String(opt)}</span>
    const imgIdx = opt.indexOf('__IMG__:')
    if (imgIdx === -1) return <LatexRenderer text={opt} as="span"/>
    const text = opt.slice(0, imgIdx).trim()
    const url  = processImageUrl(opt.slice(imgIdx + 8).trim())
    return (
      <span style={{ display:'inline-flex',flexDirection:'column',gap:4,alignItems:'flex-start' }}>
        {text && <LatexRenderer text={text} as="span"/>}
        <img src={url} alt="Pilihan" style={{ maxWidth:120,maxHeight:80,objectFit:'contain',borderRadius:4,border:'1px solid #e2e8f0' }}/>
      </span>
    )
  }

  async function loadPaket() {
    const { data } = await supabase.from('paket_soal').select('*').eq('guru_id',profile.id).order('created_at')
    if (!data) { setPaketList([]); return }
    const withCount = await Promise.all(data.map(async p => {
      const { count } = await supabase.from('soal_guru')
        .select('id', { count: 'exact', head: true }).eq('paket_id', p.id)
      return { ...p, soal_count: count || 0 }
    }))
    setPaketList(withCount)
  }

  async function loadSoal() {
    setLoading(true)
    // Ambil semua soal untuk keperluan count (buat room & indikator)
    const { data: allData } = await supabase.from('soal_guru').select('*').eq('guru_id',profile.id).order('created_at')
    const all = allData || []
    setAllSoalCount(all.length)
    setUnassignedCount(all.filter(s => !s.paket_id).length)
    // Terapkan filter tampilan
    let filtered = all
    if (filterTanpaPaket) {
      filtered = all.filter(s => !s.paket_id)
    } else if (selectedPaket) {
      filtered = all.filter(s => s.paket_id === selectedPaket)
    }
    setSoalList(filtered); setLoading(false)
  }
  async function loadRooms() {
    const { data } = await supabase.from('exam_rooms').select('*').eq('guru_id',profile.id).order('created_at',{ascending:false})
    const now = new Date()
    const expired = (data||[]).filter(r => r.is_active && r.end_time && now > new Date(r.end_time))
    if (expired.length > 0) {
      await supabase.from('exam_rooms').update({ is_active: false }).in('id', expired.map(r => r.id))
      const updated = (data||[]).map(r => expired.find(e => e.id === r.id) ? { ...r, is_active: false } : r)
      setRooms(updated)
    } else {
      setRooms(data||[])
    }
  }
  async function loadResults() {
    let q = supabase.from('exam_results').select('*,exam_rooms(name,code)').order('completed_at',{ascending:false})
    if (selectedRoom) q = q.eq('room_id',selectedRoom)
    else {
      const ids = rooms.map(r=>r.id)
      if (!ids.length) { setResults([]); return }
      q = q.in('room_id',ids)
    }
    const { data } = await q; setResults((data||[]).sort((a,b)=>(a.kelas||'').localeCompare(b.kelas||'','id')||(a.user_name||'').localeCompare(b.user_name||'','id')))
  }

  function openAddSoal() { setEditSoal(null);setQuestion('');setSoalTitle('');setOpts(['','','','']);setOptImgs(['','','','','']);setOptImgMode(['none','none','none','none','none']);setAnswer('');setPoints(10);setImageUrl('');setImageUrlInput('');setImgInputMode('upload');setImgPreviewOk(true);setSoalPaketId('');setSoalModal(true) }
  function openEditSoal(s) {
    setEditSoal(s);setQuestion(s.question);setSoalTitle(s.title||'')
    const parsed = JSON.parse(s.options||'[]')
    setOpts([...parsed,...Array(Math.max(0,4-parsed.length)).fill('')])
    // Load gambar per pilihan (decode __IMG__: prefix)
    const parsedImgs = parsed.map(o => { const idx=o.indexOf('__IMG__:'); return idx>-1?o.slice(idx+8):'' })
    const pureOpts   = parsed.map(o => { const idx=o.indexOf('__IMG__:'); return idx>-1?o.slice(0,idx).trim():o })
    setOpts([...pureOpts,...Array(Math.max(0,4-pureOpts.length)).fill('')])
    setOptImgs([...parsedImgs,...Array(Math.max(0,5-parsedImgs.length)).fill('')])
    const restoredModes = parsedImgs.map(img => img ? 'url' : 'none')
    setOptImgMode([...restoredModes,...Array(Math.max(0,5-restoredModes.length)).fill('none')])
    const currAnswer = s.answer||''
    const aIdx = s.answer ? parsed.indexOf(s.answer) : -1
    let cleanAnswer
    if (aIdx > -1) {
      // Jika pilihan gambar saja (teks kosong), pakai __IMGONLY__idx
      cleanAnswer = pureOpts[aIdx].trim() ? pureOpts[aIdx] : `__IMGONLY__${aIdx}`
    } else if (currAnswer.indexOf('__IMG__:') > -1) {
      cleanAnswer = currAnswer.slice(0, currAnswer.indexOf('__IMG__:')).trim()
    } else {
      cleanAnswer = currAnswer
    }
    setAnswer(cleanAnswer);setPoints(s.points||10);setImageUrl(s.image_url||'');setImageUrlInput(s.image_url||'');setImgInputMode(s.image_url?'url':'upload');setImgPreviewOk(true);setSoalPaketId(s.paket_id||'');setSoalModal(true)
  }
  async function saveSoal() {
    if (!question.trim()) { toast('Pertanyaan wajib diisi','error'); return }
    // Gabungkan teks + gambar per pilihan dengan format __IMG__:
    const mergedOpts = opts.map((o, i) => {
      const img = optImgs[i] || ''
      if (o.trim() && img.trim()) return o.trim() + '__IMG__:' + img.trim()
      if (img.trim()) return '__IMG__:' + img.trim()
      return o.trim()
    })
    const validOpts = mergedOpts.filter(o => o.trim())
    if (validOpts.length < 2) { toast('Minimal 2 pilihan jawaban','error'); return }
    // Cari answer yang sudah di-merge (termasuk gambar)
    let mergedAnswer = ''
    const imgOnlyMatch = answer.match(/^__IMGONLY__(\d+)$/)
    if (imgOnlyMatch) {
      const idx = parseInt(imgOnlyMatch[1])
      mergedAnswer = mergedOpts[idx] || ''
    } else {
      const answerIdx = opts.indexOf(answer)
      mergedAnswer = answerIdx > -1 ? mergedOpts[answerIdx] : answer.trim()
    }
    if (!mergedAnswer) { toast('Kunci jawaban wajib diisi','error'); return }
    if (!validOpts.includes(mergedAnswer)) { toast('Kunci jawaban harus salah satu dari pilihan','error'); return }
    setSavingS(true)
    const payload = { guru_id:profile.id,guru_name:profile.name,title:soalTitle.trim(),question:question.trim(),options:JSON.stringify(validOpts),answer:mergedAnswer,points,image_url:imageUrl,paket_id:soalPaketId||null }
    if (editSoal) {
      const { error } = await supabase.from('soal_guru').update(payload).eq('id',editSoal.id)
      if (error) { toast('Gagal memperbarui: '+error.message,'error'); setSavingS(false); return }
      toast('Soal diperbarui','success')
    } else {
      const { error } = await supabase.from('soal_guru').insert(payload)
      if (error) { toast('Gagal menambahkan: '+error.message,'error'); setSavingS(false); return }
      toast('Soal ditambahkan','success')
    }
    setSavingS(false);setSoalModal(false);loadSoal()
  }
  async function deleteSoal(id) {
    if (!confirm('Hapus soal ini?')) return
    await supabase.from('soal_guru').delete().eq('id',id)
    toast('Soal dihapus','success');loadSoal()
  }

  async function bulkDelete() {
    if (selectedSoals.size === 0) return
    if (!confirm(`Hapus ${selectedSoals.size} soal yang dipilih? Tindakan ini tidak bisa dibatalkan.`)) return
    setBulkLoading(true)
    const ids = Array.from(selectedSoals)
    await supabase.from('soal_guru').delete().in('id', ids)
    toast(`${ids.length} soal berhasil dihapus`, 'success')
    setSelectedSoals(new Set())
    loadSoal()
    setBulkLoading(false)
  }

  async function bulkAssignPaket() {
    if (selectedSoals.size === 0 || !bulkPaketId) {
      toast('Pilih paket tujuan terlebih dahulu', 'error'); return
    }
    setBulkLoading(true)
    const ids = Array.from(selectedSoals)
    await supabase.from('soal_guru').update({ paket_id: bulkPaketId }).in('id', ids)
    const paket = paketList.find(p => p.id === bulkPaketId)
    toast(`${ids.length} soal dimasukkan ke paket "${paket?.nama || ''}"`, 'success')
    setSelectedSoals(new Set())
    setBulkPaketId('')
    loadSoal()
    setBulkLoading(false)
  }

  function toggleSelectSoal(id) {
    setSelectedSoals(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll(filtered) {
    if (filtered.every(s => selectedSoals.has(s.id))) {
      setSelectedSoals(new Set())
    } else {
      setSelectedSoals(new Set(filtered.map(s => s.id)))
    }
  }
  // ── Crop helpers ──────────────────────────────────────────────
  function openCropFromFile(file, onConfirm) {
    const reader = new FileReader()
    reader.onload = ev => { setCropSrc(ev.target.result); setCropCallback(() => onConfirm) }
    reader.readAsDataURL(file)
  }

  function openCropFromUrl(url, onConfirm) {
    // Wrap in proxy-friendly way; gambar cross-origin dimuat via Image + canvas
    setCropSrc(url)
    setCropCallback(() => onConfirm)
  }

  async function uploadImage(file) {
    // Buka crop dulu, upload setelah dikonfirmasi
    openCropFromFile(file, async (blobUrl, blob) => {
      setCropSrc(null)
      await uploadBlob(blob, file.name.split('.').pop() || 'jpg')
    })
  }

  async function uploadBlob(blob, ext = 'jpg') {
    setUploadingImg(true)
    const path = `soal-images/${profile.id}/${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('soal-images').upload(path, blob)
    if (error) { toast('Gagal upload: '+error.message,'error');setUploadingImg(false);return }
    const { data:{ publicUrl } } = supabase.storage.from('soal-images').getPublicUrl(path)
    setImageUrl(publicUrl)
    setImageUrlInput(publicUrl)
    setImgPreviewOk(true)
    setUploadingImg(false)
    toast('Gambar berhasil diupload','success')
  }

  // Terapkan URL manual (termasuk konversi Google Drive)
  // Crop TIDAK dibuka untuk URL eksternal — hanya tersedia saat upload file.
  function applyImageUrl(rawUrl) {
    const processed = processImageUrl(rawUrl)
    setImageUrl(processed)
    setImgPreviewOk(true)
  }
  async function handleImportFile(e) {
    const file = e.target.files?.[0]; if (!file) return
    const parser = getFileParser(file)
    if (!parser) { toast('Format tidak didukung','error'); return }
    setImporting(true)
    try { const parsed = await parser(file); setImportPreview(parsed); toast(`${parsed.length} soal siap diimpor`,'info') }
    catch (err) { toast(err.message,'error') }
    finally { setImporting(false); e.target.value='' }
  }
  async function confirmImport() {
    if (!importPreview.length) return
    setImporting(true)
    const rows = importPreview.map(q=>({
      guru_id:profile.id, guru_name:profile.name,
      title:q.title||'', question:q.question,
      options:JSON.stringify(q.options), answer:q.answer,
      points:q.points||10, image_url:q.image_url||'',
      paket_id: importPaketId || null   // ← inject paket
    }))
    const { error } = await supabase.from('soal_guru').insert(rows)
    if (error) toast('Gagal: '+error.message,'error')
    else {
      const paketNm = importPaketId ? (paketList.find(p=>p.id===importPaketId)?.nama||'') : ''
      toast(`${rows.length} soal berhasil diimpor!${paketNm?' ke paket "'+paketNm+'"':''}`, 'success')
      setImportPreview([]); setImportModal(false); setImportPaketId(''); loadSoal(); loadPaket()
    }
    setImporting(false)
  }
  function openAddRoom() { setRName('');setRCount('');setRStartTime('');setREndTime('');setRShuffle(true);setRPaketId('');setRoomModal(true) }
  function genCode() { return Math.random().toString(36).substring(2,8).toUpperCase() }

  async function savePaket() {
    if (!paketNama.trim()) return
    setSavingPaket(true)
    if (editPaket) {
      await supabase.from('paket_soal').update({ nama:paketNama, deskripsi:paketDesc }).eq('id', editPaket.id)
      toast('Paket diperbarui','success')
    } else {
      await supabase.from('paket_soal').insert({ guru_id:profile.id, guru_name:profile.name, nama:paketNama, deskripsi:paketDesc })
      toast('Paket dibuat','success')
    }
    setSavingPaket(false); setPaketModal(false); setPaketNama(''); setPaketDesc(''); setEditPaket(null)
    loadPaket()
  }

  async function deletePaket(id) {
    if (!confirm('Hapus paket ini? Soal di dalamnya tidak akan terhapus.')) return
    await supabase.from('paket_soal').delete().eq('id', id)
    toast('Paket dihapus','success'); loadPaket()
  }

  async function handleExport() {
    let q = supabase.from('exam_results').select('*,exam_rooms(name,code)').order('completed_at',{ascending:false})
    const ids = rooms.filter(r => !exportRoom || r.id === exportRoom).map(r => r.id)
    if (ids.length) q = q.in('room_id', ids)
    const { data } = await q
    const filtered = exportKelas ? (data||[]).filter(r => r.kelas === exportKelas) : (data||[])
    const rName = exportRoom ? rooms.find(r=>r.id===exportRoom)?.name||'Ujian' : 'Semua Room'
    exportResultsToExcel(filtered, rName, exportKelas||null)
    setExportModal(false)
  }

  async function saveRoom() {
    if (!rName.trim()) { toast('Nama ujian wajib diisi','error'); return }
    if (!rStartTime)   { toast('Waktu mulai wajib diisi','error'); return }
    if (!rEndTime)     { toast('Waktu selesai wajib diisi','error'); return }
    if (allSoalCount===0) { toast('Tambahkan soal terlebih dahulu','error'); return }
    const start = new Date(rStartTime)
    const end   = new Date(rEndTime)
    if (end <= start) { toast('Waktu selesai harus setelah waktu mulai','error'); return }
    // Validasi: jumlah soal tidak boleh melebihi soal di paket
    if (rPaketId) {
      const selPaket = paketList.find(p => p.id === rPaketId)
      if (selPaket && selPaket.soal_count < rCount) {
        toast(`Paket "${selPaket.nama}" hanya memiliki ${selPaket.soal_count} soal — kurang ${rCount - selPaket.soal_count} soal dari yang diminta`, 'error')
        return
      }
    }
    setSavingR(true)
    const code           = genCode()
    const codeExpiresAt  = new Date(start.getTime() + 20 * 60 * 1000) // +20 menit dari start
    const paketObj = rPaketId ? paketList.find(p=>p.id===rPaketId) : null
    const { error } = await supabase.from('exam_rooms').insert({
      name: rName.trim(), code, guru_id: profile.id, guru_name: profile.name,
      soal_count: rCount, shuffle_questions: rShuffle, is_active: true,
      start_time: start.toISOString(), end_time: end.toISOString(),
      code_expires_at: codeExpiresAt.toISOString(),
      paket_id: rPaketId||null, paket_name: paketObj?.nama||null,
    })
    if (error) toast('Gagal: '+error.message,'error')
    else { toast('Room ujian dibuat!','success');setRoomModal(false);loadRooms() }
    setSavingR(false)
  }

  async function regenerateCode(room) {
    if (room.end_time && new Date() > new Date(room.end_time)) {
      toast('Waktu ujian sudah berakhir, tidak bisa generate kode baru','error')
      return
    }
    const newCode       = genCode()
    const codeExpiresAt = new Date(Date.now() + 20 * 60 * 1000)
    const { error } = await supabase.from('exam_rooms')
      .update({ code: newCode, code_expires_at: codeExpiresAt.toISOString() })
      .eq('id', room.id)
    if (error) { toast('Gagal regenerate: '+error.message,'error'); return }
    // Insert log
    await supabase.from('room_code_logs').insert({
      room_id: room.id, room_name: room.name,
      new_code: newCode, generated_by_id: profile.id,
      generated_by_name: profile.name, generated_by_role: profile.role,
    })
    toast(`Kode baru: ${newCode} — berlaku 20 menit`, 'success')
    loadRooms()
  }

  async function saveEditRoom() {
    if (!erStartTime || !erEndTime) { toast('Waktu mulai dan selesai wajib diisi','error'); return }
    const start = new Date(erStartTime)
    const end   = new Date(erEndTime)
    if (end <= start) { toast('Waktu selesai harus setelah waktu mulai','error'); return }
    const soalNum = parseInt(erSoalCount)
    if (!erSoalCount || isNaN(soalNum) || soalNum < 1) { toast('Jumlah soal tidak valid','error'); return }
    // Validasi paket vs jumlah soal
    if (erPaketId) {
      const sel = paketList.find(p => p.id === erPaketId)
      if (sel && sel.soal_count < soalNum) {
        toast(`Paket "${sel.nama}" hanya memiliki ${sel.soal_count} soal, tidak cukup untuk ${soalNum} soal`, 'error')
        return
      }
    }
    setSavingER(true)
    const selPaket = erPaketId ? paketList.find(p=>p.id===erPaketId) : null
    const { error } = await supabase.from('exam_rooms')
      .update({
        start_time: start.toISOString(), end_time: end.toISOString(),
        soal_count: soalNum,
        paket_id: erPaketId || null,
        paket_name: selPaket?.nama || null,
        is_active: new Date() < end,
      })
      .eq('id', editRoomData.id)
    if (error) toast('Gagal menyimpan: '+error.message,'error')
    else { toast('Room berhasil diperbarui','success'); setEditRoomModal(false); loadRooms() }
    setSavingER(false)
  }

  async function loadCodeLogs(room) {
    setLogRoom(room); setLogModal(true); setLoadingLogs(true); setCodeLogs([])
    const { data } = await supabase.from('room_code_logs')
      .select('*').eq('room_id', room.id).order('created_at', { ascending: false })
    setCodeLogs(data||[]); setLoadingLogs(false)
  }
  async function toggleRoom(id,active) {
    await supabase.from('exam_rooms').update({is_active:!active}).eq('id',id)
    toast(!active?'Room diaktifkan':'Room dinonaktifkan','info');loadRooms()
  }
  async function deleteRoom(id) {
    if (!confirm('Hapus room ini?')) return
    await supabase.from('exam_rooms').delete().eq('id',id)
    toast('Room dihapus','success');loadRooms()
  }

  async function deleteResult(id) {
    if (!confirm('Hapus hasil ujian siswa ini?')) return
    const { error } = await supabase.from('exam_results').delete().eq('id',id)
    if (error) { toast('Gagal menghapus: '+error.message,'error'); return }
    toast('Hasil ujian dihapus','success');loadResults()
  }
  function copyCode(code) { navigator.clipboard.writeText(code);toast(`Kode ${code} disalin!`,'success') }
  function shareRoom(room) { navigator.clipboard.writeText(`${window.location.origin}/#room=${room.code}`);toast('Link disalin!','success') }

  const scores  = results.map(r=>r.score)
  const avg     = scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : 0
  const lulus   = scores.filter(s=>s>=70).length

  const barData = [
    { label:'Bank Soal',   value:soalList.length,                  color:'#1976d2' },
    { label:'Total Room',  value:rooms.length,                     color:'#7c3aed' },
    { label:'Room Aktif',  value:rooms.filter(r=>r.is_active).length, color:'#16a34a' },
    { label:'Peserta',     value:results.length,                   color:'#d97706' },
    { label:'Rata-rata',   value:avg,                              color:'#db2777' },
  ]

  const Sidebar = ({ mobile = false }) => (
    <aside style={{
      background:'#1976d2', width:mobile?'100%':210,
      minHeight:mobile?'auto':'100%', display:'flex',
      flexDirection:mobile?'row':'column', flexShrink:0,
    }}>
      {!mobile && (
        <div style={{ padding:'20px 16px 16px', borderBottom:'1px solid rgba(255,255,255,0.12)' }}>
          <div style={{ width:42,height:42,borderRadius:8,background:'rgba(255,255,255,0.18)',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:900,color:'#fff',fontSize:16,marginBottom:10 }}>
            {(profile?.name||'G').charAt(0).toUpperCase()}
          </div>
          <p style={{ color:'#fff',fontWeight:700,fontSize:13,margin:0,lineHeight:1.3,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis' }}>{profile?.name}</p>
          <span style={{ fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:20,marginTop:4,display:'inline-block',background:'#f3e8ff',color:'#7c3aed',border:'1px solid #d8b4fe' }}>
            {profile?.custom_role_name||'Guru'}
          </span>
        </div>
      )}
      <nav style={{ flex:1,paddingTop:mobile?0:8,display:'flex',flexDirection:mobile?'row':'column',overflowX:mobile?'auto':'unset' }}>
        {TABS.map(t => (
          <button key={t.id} onClick={()=>setTab(t.id)}
            style={{
              display:'flex',alignItems:'center',
              flexDirection:mobile?'column':'row',
              gap:mobile?2:10,
              padding:mobile?'10px 14px':'12px 18px',
              cursor:'pointer',border:'none',
              borderLeft:!mobile&&tab===t.id?'3px solid #fff':'3px solid transparent',
              borderBottom:mobile&&tab===t.id?'3px solid #fff':mobile?'3px solid transparent':'none',
              background:tab===t.id?'rgba(255,255,255,0.15)':'transparent',
              color:tab===t.id?'#fff':'rgba(255,255,255,0.7)',
              fontFamily:'inherit',fontWeight:600,
              fontSize:mobile?9:13,whiteSpace:'nowrap',flexShrink:0,transition:'all .15s',
            }}>
            <span className="material-symbols-rounded" style={{ fontSize:mobile?20:18 }}>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {!mobile && <div style={{ padding:'12px 16px',fontSize:10,color:'rgba(255,255,255,0.3)' }}>ArvorQuest CBT v2.0</div>}
    </aside>
  )

  return (
    <div style={{ display:'flex', minHeight:'calc(100vh - 52px)', fontFamily:"'Segoe UI',system-ui,sans-serif" }}>

      {/* Desktop sidebar */}
      <div className="hidden md:block" style={{ width:210,flexShrink:0 }}>
        <div style={{ position:'sticky',top:52,height:'calc(100vh - 52px)',overflowY:'auto' }}>
          <Sidebar/>
        </div>
      </div>

      {/* Main */}
      <main style={{ flex:1,background:'#f0f2f5',overflow:'auto',display:'flex',flexDirection:'column' }}>

        {/* Page header */}
        <div style={{ background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'14px 20px',display:'flex',alignItems:'center',gap:12 }}>
          <div style={{ flex:1 }}>
            <h1 style={{ fontWeight:700,fontSize:15,margin:0,color:'#1e293b' }}>{TABS.find(t=>t.id===tab)?.label}</h1>
            <p style={{ fontSize:11,color:'#94a3b8',margin:0 }}>Panel Guru — ArvorQuest CBT</p>
          </div>
          {tab==='paket' && (
            <button onClick={()=>{setEditPaket(null);setPaketNama('');setPaketDesc('');setPaketModal(true)}}
              style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit' }}>
              <span className="material-symbols-rounded" style={{ fontSize:16 }}>add</span> Buat Paket
            </button>
          )}
          {tab==='soal' && (
            <div style={{ display:'flex',gap:8 }}>
              <button onClick={()=>loadSoal()} title="Refresh bank soal"
                style={{ display:'flex',alignItems:'center',gap:4,padding:'7px 10px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
                <span className="material-symbols-rounded" style={{ fontSize:16 }}>refresh</span>
              </button>
              <button onClick={()=>{setImportPreview([]);setImportPaketId('');setImportModal(true)}}
                style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 12px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
                <span className="material-symbols-rounded" style={{ fontSize:16 }}>upload_file</span> Import
              </button>
              <button onClick={openAddSoal}
                style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit' }}>
                <span className="material-symbols-rounded" style={{ fontSize:16 }}>add</span> Tambah Soal
              </button>
            </div>
          )}
          {tab==='rooms' && (
            <button onClick={openAddRoom} disabled={allSoalCount===0}
              style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'none',background:allSoalCount===0?'#94a3b8':'#1976d2',color:'#fff',cursor:allSoalCount===0?'not-allowed':'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit' }}>
              <span className="material-symbols-rounded" style={{ fontSize:16 }}>add</span> Buat Room
            </button>
          )}
          {(tab==='hasil'||tab==='statistik') && (
            <button onClick={()=>{setExportRoom(selectedRoom);setExportKelas(filterKelas);setExportModal(true)}}
              style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:8,border:'none',background:'#16a34a',color:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit' }}>
              <span className="material-symbols-rounded" style={{ fontSize:16 }}>download</span> Export Excel
            </button>
          )}
        </div>

        {/* Mobile bottom tab */}
        <div className="md:hidden" style={{ position:'fixed',bottom:0,left:0,right:0,zIndex:40 }}>
          <Sidebar mobile/>
        </div>

        <div style={{ padding:16,paddingBottom:80 }}>

          {/* ── OVERVIEW ────────────────────────────────────── */}
          {tab==='overview' && (
            <div style={{ display:'flex',flexDirection:'column',gap:16 }}>

              {/* Bar chart */}
              <div style={{ background:'#fff',borderRadius:10,padding:20,border:'1px solid #e2e8f0',boxShadow:'0 1px 4px rgba(0,0,0,0.06)' }}>
                <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:4 }}>
                  <div style={{ width:3,height:18,borderRadius:2,background:'#1976d2' }}/>
                  <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Statistik Mengajar</h3>
                </div>
                <p style={{ fontSize:11,color:'#94a3b8',margin:'0 0 16px' }}>Ringkasan data ujian dan peserta</p>
                <BarChart data={barData} height={150}/>
                <div style={{ display:'flex',flexWrap:'wrap',gap:'6px 14px',marginTop:12 }}>
                  {barData.map((d,i) => (
                    <div key={i} style={{ display:'flex',alignItems:'center',gap:5 }}>
                      <div style={{ width:9,height:9,borderRadius:2,background:d.color }}/>
                      <span style={{ fontSize:11,color:'#475569',fontWeight:600 }}>{d.label}: <strong style={{color:d.color}}>{d.value}</strong></span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Score distribution bar chart */}
              {scores.length > 0 && (
                <div style={{ background:'#fff',borderRadius:10,padding:20,border:'1px solid #e2e8f0' }}>
                  <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:16 }}>
                    <div style={{ width:3,height:18,borderRadius:2,background:'#16a34a' }}/>
                    <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Distribusi Nilai Peserta</h3>
                  </div>
                  <BarChart height={130} data={[
                    { label:'A (90-100)', value:scores.filter(s=>s>=90).length,   color:'#16a34a' },
                    { label:'B (80-89)',  value:scores.filter(s=>s>=80&&s<90).length, color:'#1976d2' },
                    { label:'C (70-79)',  value:scores.filter(s=>s>=70&&s<80).length, color:'#d97706' },
                    { label:'D (60-69)',  value:scores.filter(s=>s>=60&&s<70).length, color:'#ea580c' },
                    { label:'E (<60)',    value:scores.filter(s=>s<60).length,     color:'#dc2626' },
                  ]}/>
                </div>
              )}

              {/* Quick stats */}
              <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:12 }}>
                {[
                  { label:'Nilai Tertinggi', value:scores.length?Math.max(...scores):'-', color:'#16a34a', bg:'#dcfce7', icon:'emoji_events' },
                  { label:'Nilai Terendah',  value:scores.length?Math.min(...scores):'-', color:'#dc2626', bg:'#fee2e2', icon:'trending_down' },
                  { label:'Rata-rata Nilai', value:avg||'-',                               color:'#1976d2', bg:'#e8f0fb', icon:'calculate' },

                ].map((s,i) => (
                  <div key={i} style={{ background:'#fff',borderRadius:10,padding:16,border:'1px solid #e2e8f0',display:'flex',alignItems:'center',gap:12 }}>
                    <div style={{ width:44,height:44,borderRadius:10,background:s.bg,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                      <span className="material-symbols-rounded" style={{ fontSize:22,color:s.color }}>{s.icon}</span>
                    </div>
                    <div>
                      <div style={{ fontWeight:800,fontSize:22,fontFamily:'monospace',color:s.color }}>{s.value}</div>
                      <div style={{ fontSize:10,color:'#94a3b8',textTransform:'uppercase',letterSpacing:0.5,fontWeight:600 }}>{s.label}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── PAKET SOAL ─────────────────────────────────────── */}
          {tab==='paket' && (
            <div>
              {paketList.length===0 ? (
                <div style={{ background:'#fff',borderRadius:10,padding:40,textAlign:'center',border:'1px solid #e2e8f0' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:48,color:'#94a3b8' }}>folder_open</span>
                  <p style={{ fontWeight:600,color:'#64748b',margin:'12px 0 4px' }}>Belum ada paket soal</p>
                  <p style={{ fontSize:12,color:'#94a3b8',margin:'0 0 16px' }}>Buat paket untuk mengelompokkan soal berdasarkan mata pelajaran atau topik</p>
                </div>
              ) : (
                <div style={{ display:'flex',flexDirection:'column',gap:10 }}>
                  {(() => { const _cm = buildPaketColorMap(paketList); return paketList.map((p,pi) => {
                    const pColor = getPaketColor(_cm, p.id)
                    return (
                      <div key={p.id} style={{ background:'#fff',borderRadius:10,padding:16,border:`1px solid ${pColor}30`,display:'flex',alignItems:'center',gap:14 }}>
                        <div style={{ width:44,height:44,borderRadius:10,background:pColor+'18',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                          <span className="material-symbols-rounded" style={{ fontSize:24,color:pColor }}>folder</span>
                        </div>
                        <div style={{ flex:1,minWidth:0 }}>
                          <p style={{ fontWeight:700,fontSize:14,margin:'0 0 2px',color:'#1e293b' }}>{p.nama}</p>
                          {p.deskripsi && <p style={{ fontSize:12,color:'#64748b',margin:0 }}>{p.deskripsi}</p>}
                          <p style={{ fontSize:11,color:'#94a3b8',margin:'3px 0 0' }}>
                            Dibuat {new Date(p.created_at).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})}
                          </p>
                        </div>
                        <div style={{ display:'flex',gap:6,flexShrink:0 }}>
                          <button onClick={()=>{setEditPaket(p);setPaketNama(p.nama);setPaketDesc(p.deskripsi||'');setPaketModal(true)}}
                            style={{ padding:'6px 10px',borderRadius:6,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#1976d2',display:'flex',alignItems:'center',gap:4,fontFamily:'inherit' }}>
                            <span className="material-symbols-rounded" style={{ fontSize:15 }}>edit</span> Edit
                          </button>
                          <button onClick={()=>deletePaket(p.id)}
                            style={{ padding:'6px 10px',borderRadius:6,border:'1px solid #fee2e2',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#dc2626',display:'flex',alignItems:'center',gap:4,fontFamily:'inherit' }}>
                            <span className="material-symbols-rounded" style={{ fontSize:15 }}>delete</span>
                          </button>
                        </div>
                      </div>
                    )
                  })})()}
                </div>
              )}
            </div>
          )}

          {/* ── SOAL ────────────────────────────────────────── */}
          {tab==='soal' && (
            <div>
              {/* Paket filter */}
              <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:12,flexWrap:'wrap' }}>
                {paketList.length > 0 && (
                  <select style={{ padding:'7px 12px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit',cursor:'pointer' }}
                    value={filterTanpaPaket ? '' : selectedPaket}
                    onChange={e=>{ setFilterTanpaPaket(false); setSelectedPaket(e.target.value) }}>
                    <option value="">— Semua Paket —</option>
                    {paketList.map(p=><option key={p.id} value={p.id}>{p.nama}</option>)}
                  </select>
                )}
                {/* Tombol filter: Belum di Paket */}
                <button
                  onClick={() => { setFilterTanpaPaket(v => !v); setSelectedPaket('') }}
                  style={{
                    display:'flex',alignItems:'center',gap:6,padding:'7px 12px',borderRadius:8,
                    border:`1.5px solid ${filterTanpaPaket ? '#f59e0b' : '#e2e8f0'}`,
                    background: filterTanpaPaket ? '#fef3c7' : '#fff',
                    color: filterTanpaPaket ? '#b45309' : '#475569',
                    cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit',
                    transition:'all .15s'
                  }}>
                  <span className="material-symbols-rounded" style={{ fontSize:15 }}>folder_off</span>
                  Belum di Paket
                  {unassignedCount > 0 && (
                    <span style={{
                      background: filterTanpaPaket ? '#f59e0b' : '#ef4444',
                      color:'#fff',borderRadius:99,padding:'1px 7px',
                      fontSize:11,fontWeight:700,lineHeight:'18px',minWidth:20,textAlign:'center'
                    }}>{unassignedCount}</span>
                  )}
                </button>
                <span style={{ fontSize:11,color:'#94a3b8',marginLeft:'auto' }}>
                  {filterTanpaPaket ? `${soalList.length} soal belum di paket` : selectedPaket ? `${soalList.length} soal` : `${allSoalCount} soal`}
                </span>
              </div>
              {/* Search box */}
              <div style={{ position:'relative',marginBottom:10 }}>
                <span className="material-symbols-rounded" style={{ position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',fontSize:17,color:'#94a3b8',pointerEvents:'none' }}>search</span>
                <input
                  type="text" placeholder="Cari soal..."
                  value={soalSearch} onChange={e=>setSoalSearch(e.target.value)}
                  style={{ width:'100%',padding:'8px 34px 8px 36px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,fontFamily:'inherit',color:'#1e293b',outline:'none',boxSizing:'border-box',background:'#fff' }}/>
                {soalSearch && (
                  <button onClick={()=>setSoalSearch('')} style={{ position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#94a3b8',display:'flex',padding:2 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span>
                  </button>
                )}
              </div>
              {loading ? (
                <div style={{ display:'flex',flexDirection:'column',gap:8 }}>{[1,2,3].map(i=><div key={i} className="skeleton" style={{ height:64,borderRadius:8 }}/>)}</div>
              ) : soalList.length===0 ? (
                <EmptyState icon="quiz" title="Belum ada soal" desc="Tambahkan soal atau import dari file." action={
                  <div style={{ display:'flex',gap:8,flexWrap:'wrap',justifyContent:'center' }}>
                    <Btn variant="accent" size="sm" onClick={openAddSoal}><Icon name="add" size="sm"/>Tambah Manual</Btn>
                    <Btn variant="ghost" size="sm" onClick={()=>setImportModal(true)}><Icon name="upload_file" size="sm"/>Import File</Btn>
                  </div>
                }/>
              ) : (() => {
                const filtered = soalSearch
                  ? soalList.filter(s =>
                      s.question?.toLowerCase().includes(soalSearch.toLowerCase()) ||
                      s.title?.toLowerCase().includes(soalSearch.toLowerCase()) ||
                      JSON.parse(s.options||'[]').some(o => typeof o==='string' && o.toLowerCase().includes(soalSearch.toLowerCase()))
                    )
                  : soalList
                const allSelected = filtered.length > 0 && filtered.every(s=>selectedSoals.has(s.id))
                const someSelected = selectedSoals.size > 0
                return (
                  <>
                    {/* ── Toolbar select-all + bulk action ── */}
                    <div style={{ display:'flex',alignItems:'center',gap:6,marginBottom:8 }}>

                      {/* Tombol select-all: hanya checkbox + jumlah */}
                      <button onClick={()=>toggleSelectAll(filtered)} title={allSelected?'Batal pilih semua':'Pilih semua'}
                        style={{ display:'flex',alignItems:'center',gap:5,padding:'5px 10px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',cursor:'pointer',fontFamily:'inherit',fontSize:12,fontWeight:700,color:'#475569',flexShrink:0 }}>
                        <div style={{ width:16,height:16,borderRadius:4,border:`2px solid ${allSelected?'#1976d2':'#cbd5e1'}`,background:allSelected?'#1976d2':someSelected&&!allSelected?'#dbeafe':'#fff',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,transition:'all .15s' }}>
                          {allSelected && <span className="material-symbols-rounded" style={{ fontSize:11,color:'#fff',fontVariationSettings:"'FILL' 1" }}>check</span>}
                          {someSelected && !allSelected && <div style={{ width:8,height:2,background:'#1976d2',borderRadius:1 }}/>}
                        </div>
                        {someSelected
                          ? <span style={{ display:'flex',alignItems:'center',gap:3 }}>
                              <span className="material-symbols-rounded" style={{ fontSize:13,color:'#1976d2' }}>check_circle</span>
                              {selectedSoals.size}
                            </span>
                          : <span style={{ fontSize:11,color:'#94a3b8' }}>Pilih</span>
                        }
                      </button>

                      {/* Bulk actions — hanya muncul saat ada yang dipilih */}
                      {someSelected && (
                        <div style={{ display:'flex',alignItems:'center',gap:5,flex:1 }}>
                          {/* Assign ke paket: dropdown + icon + */}
                          {paketList.length > 0 && (
                            <div style={{ display:'flex',alignItems:'center',gap:3,flex:1,minWidth:0 }}>
                              <select value={bulkPaketId} onChange={e=>setBulkPaketId(e.target.value)}
                                style={{ flex:1,minWidth:0,padding:'5px 8px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:11,fontWeight:600,color:'#475569',cursor:'pointer',fontFamily:'inherit' }}>
                                <option value="">— Paket —</option>
                                {paketList.map(p=><option key={p.id} value={p.id}>{p.nama}</option>)}
                              </select>
                              {/* Tombol: hanya icon folder + tanda + */}
                              <button onClick={bulkAssignPaket} disabled={!bulkPaketId||bulkLoading}
                                title="Masukkan ke paket"
                                style={{ width:32,height:32,borderRadius:8,border:'none',background:!bulkPaketId?'#e2e8f0':'#1976d2',color:!bulkPaketId?'#94a3b8':'#fff',cursor:!bulkPaketId?'not-allowed':'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,position:'relative' }}>
                                <span className="material-symbols-rounded" style={{ fontSize:17 }}>folder_open</span>
                                <span style={{ position:'absolute',top:-4,right:-4,width:14,height:14,borderRadius:'50%',background:!bulkPaketId?'#94a3b8':'#16a34a',color:'#fff',fontSize:10,fontWeight:900,display:'flex',alignItems:'center',justifyContent:'center',lineHeight:1 }}>+</span>
                              </button>
                            </div>
                          )}

                          {/* Tombol hapus: icon tong sampah + jumlah */}
                          <button onClick={bulkDelete} disabled={bulkLoading}
                            title={`Hapus ${selectedSoals.size} soal`}
                            style={{ display:'flex',alignItems:'center',gap:3,padding:'5px 10px',borderRadius:8,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',flexShrink:0 }}>
                            <span className="material-symbols-rounded" style={{ fontSize:16 }}>delete</span>
                            <span>{selectedSoals.size}</span>
                          </button>

                          {/* Batal: icon × */}
                          <button onClick={()=>{setSelectedSoals(new Set());setBulkPaketId('')}}
                            title="Batalkan pilihan"
                            style={{ width:30,height:30,borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',color:'#94a3b8',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,padding:0 }}>
                            <span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* ── List soal ── */}
                    <div style={{ background:'#fff',borderRadius:10,overflow:'hidden',border:'1px solid #e2e8f0' }}>
                      {filtered.map((s,i) => {
                        const parsed = JSON.parse(s.options||'[]')
                        const isSelected = selectedSoals.has(s.id)
                        return (
                          <div key={s.id} style={{ display:'flex',gap:10,padding:'12px 14px',borderBottom:'1px solid #f1f5f9',alignItems:'flex-start',background:isSelected?'#eff6ff':'#fff',transition:'background .1s' }}>
                            {/* Checkbox */}
                            <button onClick={()=>toggleSelectSoal(s.id)}
                              style={{ marginTop:2,width:18,height:18,borderRadius:4,border:`2px solid ${isSelected?'#1976d2':'#cbd5e1'}`,background:isSelected?'#1976d2':'#fff',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,cursor:'pointer',padding:0,transition:'all .15s' }}>
                              {isSelected && <span className="material-symbols-rounded" style={{ fontSize:12,color:'#fff',fontVariationSettings:"'FILL' 1" }}>check</span>}
                            </button>
                            <span style={{ fontWeight:700,fontSize:12,color:'#94a3b8',minWidth:22,paddingTop:2 }}>{i+1}.</span>
                            <div style={{ flex:1,minWidth:0 }}>
                              {/* Teks paragraf/judul soal (sama seperti di admin) */}
                              {s.title && (
                                <p style={{ fontSize:12,fontWeight:700,color:'#1976d2',margin:'0 0 5px',lineHeight:1.5,padding:'4px 8px',borderRadius:5,background:'#eff6ff',borderLeft:'3px solid #1976d2' }}>
                                  {s.title}
                                </p>
                              )}
                              {s.image_url && <img src={processImageUrl(s.image_url)} alt="" style={{ marginBottom:8,borderRadius:6,maxHeight:80,maxWidth:'100%',objectFit:'contain',cursor:'zoom-in',border:'1px solid #e2e8f0' }} onClick={()=>setZoomImg(processImageUrl(s.image_url))}/>}
                              <div style={{ fontSize:13,color:'#1e293b',margin:'0 0 8px',lineHeight:1.6,whiteSpace:'pre-wrap',overflowX:'auto',wordBreak:'break-word' }}>
                                <LatexRenderer text={s.question}/>
                              </div>
                              <div style={{ display:'flex',flexWrap:'wrap',gap:6 }}>
                                {parsed.map((o,oi) => {
                                  const hasImg = o.includes('__IMG__:')
                                  // Bandingkan full string __IMG__:url, atau teks saja
                                  const isAns = o === s.answer
                                  return (
                                  <span key={oi} style={{ fontSize:11,padding:'3px 10px',borderRadius:4,border:'1px solid',
                                    background:isAns?'#dcfce7':'#f8fafc',
                                    color:isAns?'#16a34a':'#64748b',
                                    borderColor:isAns?'#16a34a':'#e2e8f0',
                                    display:'inline-flex',alignItems:'center',gap:4,
                                    flexDirection: hasImg ? 'column' : 'row' }}>
                                    <span style={{fontWeight:600}}>{String.fromCharCode(65+oi)}.</span> {renderOptGuru(o)}
                                  </span>
                                  )
                                })}
                                <span style={{ fontSize:10,padding:'2px 8px',borderRadius:4,background:'#f59e0b',color:'#fff',fontWeight:700,display:'inline-flex',alignItems:'center',lineHeight:1 }}>{s.points||10} poin</span>
                                {s.paket_id && paketList.find(p=>p.id===s.paket_id) && (
                                  <span style={{ fontSize:10,padding:'2px 8px',borderRadius:4,background:getPaketColor(buildPaketColorMap(paketList),s.paket_id),color:'#fff',fontWeight:700,display:'inline-flex',alignItems:'center',lineHeight:1 }}>
                                    {paketList.find(p=>p.id===s.paket_id)?.nama}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div style={{ display:'flex',gap:2,flexShrink:0 }}>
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
                  </>
                )
              })()}
            </div>
          )}

          {/* ── ROOMS ───────────────────────────────────────── */}
          {tab==='rooms' && (
            <div>
              {allSoalCount===0 && (
                <div style={{ display:'flex',alignItems:'center',gap:8,padding:'12px 16px',marginBottom:12,borderRadius:8,background:'#fef3c7',border:'1px solid #fcd34d',color:'#b45309',fontSize:13 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:18 }}>info</span>
                  Tambahkan soal dulu sebelum membuat room ujian.
                </div>
              )}
              {rooms.length===0 ? <EmptyState icon="meeting_room" title="Belum ada room"/> : (
                <div style={{ display:'flex',flexDirection:'column',gap:12 }}>
                  {rooms.map(r => (
                    <div key={r.id} style={{ background:'#fff',borderRadius:10,padding:16,border:'1px solid #e2e8f0' }}>
                      <div style={{ display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginBottom:12 }}>
                        <div>
                          <h4 style={{ fontWeight:700,fontSize:14,margin:'0 0 4px',color:'#1e293b' }}>{r.name}</h4>
                          <p style={{ fontSize:12,color:'#64748b',margin:0 }}>{r.soal_count} soal · {r.shuffle_questions?'Diacak':'Urut'}</p>
                          {r.start_time && (
                            <p style={{ fontSize:11,color:'#475569',margin:'3px 0 0',display:'flex',alignItems:'center',gap:4 }}>
                              <span className="material-symbols-rounded" style={{ fontSize:13 }}>schedule</span>
                              {new Date(r.start_time).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                              {' → '}
                              {new Date(r.end_time).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}
                              {' · Kode expired: '}
                              <strong>{new Date(r.code_expires_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</strong>
                            </p>
                          )}
                        </div>
                        <div style={{ display:'flex',alignItems:'center',gap:8,flexWrap:'wrap' }}>
                          {(() => {
                            const now = new Date()
                            const start = r.start_time ? new Date(r.start_time) : null
                            const end   = r.end_time   ? new Date(r.end_time)   : null
                            const codeExp = r.code_expires_at ? new Date(r.code_expires_at) : null
                            if (!r.is_active) return <Badge variant="default">Nonaktif</Badge>
                            if (end && now > end) return <Badge variant="danger">Berakhir</Badge>
                            if (start && now < start) return <Badge variant="gold">Belum Mulai</Badge>
                            if (codeExp && now > codeExp) return <Badge variant="accent">Kode Expired</Badge>
                            return <Badge variant="success">Berjalan</Badge>
                          })()}
                          {(() => {
                            const ujianSelesai = r.end_time && new Date() > new Date(r.end_time)
                            return (
                              <>
                              {/* Toggle switch on/off room code */}
                              <button
                                onClick={ujianSelesai ? undefined : ()=>toggleRoom(r.id,r.is_active)}
                                disabled={ujianSelesai}
                                title={ujianSelesai?'Waktu ujian sudah berakhir':r.is_active?'Nonaktifkan room':'Aktifkan room'}
                                style={{ display:'flex',alignItems:'center',gap:6,padding:'4px 8px',borderRadius:20,border:'none',background:'transparent',cursor:ujianSelesai?'not-allowed':'pointer',fontFamily:'inherit',fontSize:11,fontWeight:700,color:ujianSelesai?'#94a3b8':r.is_active?'#16a34a':'#94a3b8',opacity:ujianSelesai?0.45:1 }}>
                                <div style={{ width:36,height:20,borderRadius:10,background:ujianSelesai?'#e2e8f0':r.is_active?'#16a34a':'#cbd5e1',position:'relative',transition:'background .2s',flexShrink:0 }}>
                                  <div style={{ position:'absolute',top:3,left:r.is_active?18:3,width:14,height:14,borderRadius:'50%',background:'#fff',transition:'left .2s',boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
                                </div>
                                <span style={{ fontSize:11 }}>{r.is_active?'ON':'OFF'}</span>
                              </button>
                              </>
                            )
                          })()}
                          {(() => {
                            const ujianSelesai = r.end_time && new Date() > new Date(r.end_time)
                            return (
                              <Btn variant={ujianSelesai?'ghost':'gold'} size="sm"
                                onClick={()=>regenerateCode(r)}
                                title={ujianSelesai?'Waktu ujian sudah berakhir':'Generate kode baru (berlaku 20 menit)'}
                                style={{ opacity: ujianSelesai?0.45:1, cursor: ujianSelesai?'not-allowed':'pointer' }}>
                                <Icon name="refresh" size="sm"/> Kode Baru
                              </Btn>
                            )
                          })()}
                          <Btn variant="ghost" size="sm" onClick={()=>loadCodeLogs(r)} title="Lihat log generate kode">
                            <Icon name="history" size="sm"/> Log
                          </Btn>
                          <Btn variant="accent" size="sm" onClick={()=>{
                            setEditRoomData(r)
                            const toLocal = iso => iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset()*60000).toISOString().slice(0,16) : ''
                            setErStartTime(toLocal(r.start_time))
                            setErEndTime(toLocal(r.end_time))
                            setErSoalCount(String(r.soal_count||10))
                            setErPaketId(r.paket_id||'')
                            setEditRoomModal(true)
                          }} title="Edit waktu room ujian">
                            <Icon name="edit" size="sm"/> Edit
                          </Btn>
                          <Btn variant="danger" size="sm" onClick={()=>deleteRoom(r.id)}>
                            <Icon name="delete" size="sm"/>
                          </Btn>
                        </div>
                      </div>
                      <div style={{ display:'flex',alignItems:'center',gap:8,paddingTop:12,borderTop:'1px solid #f1f5f9',flexWrap:'wrap' }}>
                        <button onClick={()=>copyCode(r.code)}
                          style={{ fontFamily:'monospace',fontSize:20,fontWeight:900,padding:'8px 16px',borderRadius:8,background:'#e8f0fb',color:'#1976d2',border:'1px solid #b8d0f0',cursor:'pointer',letterSpacing:4 }}>
                          {r.code}
                        </button>
                        <Btn variant="ghost" size="sm" onClick={()=>copyCode(r.code)}><Icon name="content_copy" size="sm"/> Salin Kode</Btn>

                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── HASIL ───────────────────────────────────────── */}
          {tab==='hasil' && (
            <div>
              <div style={{ display:'flex',alignItems:'center',gap:10,marginBottom:12,flexWrap:'wrap' }}>
                <select className="aq-input" style={{ width:'auto',minWidth:160,padding:'7px 12px',fontSize:12 }}
                  value={selectedRoom} onChange={e=>setSelectedRoom(e.target.value)}>
                  <option value="">— Semua Room —</option>
                  {rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <select className="aq-input" style={{ width:'auto',minWidth:140,padding:'7px 12px',fontSize:12 }}
                  value={filterKelas} onChange={e=>setFilterKelas(e.target.value)}>
                  <option value="">— Semua Kelas —</option>
                  {KELAS_LIST.map(k=><option key={k} value={k}>Kelas {k}</option>)}
                </select>
                <button onClick={loadResults} style={{ display:'flex',alignItems:'center',gap:4,padding:'7px 12px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer',fontSize:12,fontWeight:600,color:'#475569',fontFamily:'inherit' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:16 }}>refresh</span>
                </button>
              </div>
              {(() => {
                const filtered = [...results.filter(r => !filterKelas || r.kelas === filterKelas)].sort((a,b)=>(a.kelas||'').localeCompare(b.kelas||'','id')||(a.user_name||'').localeCompare(b.user_name||'','id'))
                return filtered.length===0 ? <EmptyState icon="leaderboard" title="Belum ada hasil ujian"/> : (
                  <div style={{ background:'#fff',borderRadius:10,overflow:'hidden',border:'1px solid #e2e8f0' }}>
                    <div style={{ overflowX:'auto' }}>
                      <table className="aq-table">
                        <thead><tr><th style={{width:40,textAlign:'center'}}>No</th><th>Peserta</th><th>Kelas</th><th>Room</th><th>Nilai</th><th>Hapus</th></tr></thead>
                        <tbody>
                          {filtered.map((r, idx) => (
                              <tr key={r.id}>
                                <td style={{ textAlign:'center',fontSize:12,color:'#94a3b8',fontWeight:600 }}>{idx+1}</td>
                                <td style={{ fontWeight:600,fontSize:13 }}>{r.user_name}</td>
                                <td style={{ fontSize:12,color:'#64748b' }}>{r.kelas||'-'}</td>
                                <td style={{ fontSize:12,color:'#64748b' }}>{r.exam_rooms?.name||'-'}</td>
                                <td><span style={{ fontWeight:800,fontFamily:'monospace',fontSize:15,color:r.score>=70?'#16a34a':'#dc2626' }}>{r.score}</span></td>
                                <td>
                                  <button onClick={()=>deleteResult(r.id)} style={{ padding:'4px 6px',borderRadius:6,border:'none',cursor:'pointer',background:'transparent',color:'#dc2626' }}>
                                    <span className="material-symbols-rounded" style={{ fontSize:16 }}>delete</span>
                                  </button>
                                </td>
                              </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })()}
            </div>
          )}

          {/* ── STATISTIK ───────────────────────────────────── */}
          {tab==='statistik' && (
            <div style={{ display:'flex',flexDirection:'column',gap:16 }}>
              <div style={{ display:'flex',alignItems:'center',gap:10,marginBottom:4,flexWrap:'wrap' }}>
                <select className="aq-input" style={{ width:'auto',minWidth:160,padding:'7px 12px',fontSize:12 }}
                  value={selectedRoom} onChange={e=>{setSelectedRoom(e.target.value);loadResults()}}>
                  <option value="">— Semua Room —</option>
                  {rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <select className="aq-input" style={{ width:'auto',minWidth:140,padding:'7px 12px',fontSize:12 }}
                  value={filterKelas} onChange={e=>setFilterKelas(e.target.value)}>
                  <option value="">— Semua Kelas —</option>
                  {KELAS_LIST.map(k=><option key={k} value={k}>Kelas {k}</option>)}
                </select>
              </div>
              {scores.length===0 ? <EmptyState icon="bar_chart" title="Belum ada data"/> : (
                <>
                  {/* Bar chart nilai */}
                  <div style={{ background:'#fff',borderRadius:10,padding:20,border:'1px solid #e2e8f0' }}>
                    <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:16 }}>
                      <div style={{ width:3,height:18,borderRadius:2,background:'#1976d2' }}/>
                      <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Distribusi Nilai</h3>
                    </div>
                    <BarChart height={140} data={[
                      { label:'A (90-100)', value:scores.filter(s=>s>=90).length,       color:'#16a34a' },
                      { label:'B (80-89)',  value:scores.filter(s=>s>=80&&s<90).length, color:'#1976d2' },
                      { label:'C (70-79)',  value:scores.filter(s=>s>=70&&s<80).length, color:'#d97706' },
                      { label:'D (60-69)',  value:scores.filter(s=>s>=60&&s<70).length, color:'#ea580c' },
                      { label:'E (<60)',    value:scores.filter(s=>s<60).length,         color:'#dc2626' },
                    ]}/>
                  </div>

                  {/* Top 50 tabel */}
                  {(() => {
                    const top50 = [...results
                      .filter(r => (!selectedRoom || r.room_id === selectedRoom) && (!filterKelas || r.kelas === filterKelas))
                    ].sort((a,b) => b.score - a.score).slice(0,10)
                    return top50.length > 0 && (
                      <div style={{ background:'#fff',borderRadius:10,border:'1px solid #e2e8f0',overflow:'hidden' }}>
                        <div style={{ padding:'14px 16px',borderBottom:'1px solid #f1f5f9',display:'flex',alignItems:'center',gap:8 }}>
                          <span className="material-symbols-rounded" style={{ fontSize:18,color:'#f59e0b' }}>emoji_events</span>
                          <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>10 Nilai Tertinggi</h3>
                          <span style={{ marginLeft:'auto',fontSize:11,color:'#94a3b8',fontWeight:600 }}>{top50.length} peserta</span>
                        </div>
                        <div style={{ overflowY:'auto',maxHeight:420 }}>
                          <table className="aq-table">
                            <thead><tr>
                              <th style={{ width:36,textAlign:'center' }}>No</th>
                              <th>Peserta</th><th>Kelas</th><th>Room</th><th>Nilai</th>
                            </tr></thead>
                            <tbody>
                              {top50.map((r,idx) => (
                                <tr key={r.id}>
                                  <td style={{ textAlign:'center',fontWeight:700,fontSize:12,color:idx===0?'#f59e0b':idx===1?'#94a3b8':idx===2?'#cd7c3a':'#94a3b8' }}>
                                    {idx===0
                                      ? <span className="material-symbols-rounded" style={{ fontSize:16,verticalAlign:'middle' }}>emoji_events</span>
                                      : idx+1}
                                  </td>
                                  <td style={{ fontWeight:600,fontSize:13 }}>{r.user_name}</td>
                                  <td style={{ fontSize:12,color:'#64748b' }}>{r.kelas||'-'}</td>
                                  <td style={{ fontSize:12,color:'#64748b' }}>{r.exam_rooms?.name||'-'}</td>
                                  <td><span style={{ fontWeight:800,fontFamily:'monospace',fontSize:15,color:r.score>=70?'#16a34a':'#dc2626' }}>{r.score}</span></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )
                  })()}

                  {/* Donut charts statistik */}
                  <div style={{ background:'#fff',borderRadius:10,padding:20,border:'1px solid #e2e8f0' }}>
                    <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:16 }}>
                      <div style={{ width:3,height:18,borderRadius:2,background:'#7c3aed' }}/>
                      <h3 style={{ fontWeight:700,fontSize:13,margin:0,color:'#1e293b' }}>Ringkasan Nilai</h3>
                    </div>
                    <div style={{ display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8 }}>
                      <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:4 }}>
                        <DonutChart value={Math.max(...scores)} max={100} color="#16a34a" size={90} label={Math.max(...scores)} sublabel="/100"/>
                        <span style={{ fontSize:10,fontWeight:700,color:'#475569',textAlign:'center' }}>Tertinggi</span>
                      </div>
                      <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:4 }}>
                        <DonutChart value={Math.min(...scores)} max={100} color="#dc2626" size={90} label={Math.min(...scores)} sublabel="/100"/>
                        <span style={{ fontSize:10,fontWeight:700,color:'#475569',textAlign:'center' }}>Terendah</span>
                      </div>
                      <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:4 }}>
                        <DonutChart value={avg} max={100} color="#1976d2" size={90} label={avg} sublabel="/100"/>
                        <span style={{ fontSize:10,fontWeight:700,color:'#475569',textAlign:'center' }}>Rata-rata</span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

        </div>
      </main>

      {/* Modal Soal */}
      <Modal open={soalModal} onClose={()=>setSoalModal(false)} title={editSoal?'Edit Soal':'Tambah Soal'} maxWidth="max-w-2xl">
        <div style={{ display:'flex',flexDirection:'column',gap:16 }}>
          {/* Judul soal (opsional) */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>
              Judul <span style={{ fontWeight:400,textTransform:'none',letterSpacing:0,color:'#94a3b8' }}>(opsional — tampil di atas gambar)</span>
            </label>
            <input className="aq-input" placeholder="Contoh: Perhatikan teks berikut!" value={soalTitle} onChange={e=>setSoalTitle(e.target.value)}/>
          </div>

          {/* Teks Pertanyaan */}
          <div>
            <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6 }}>
              <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569' }}>Pertanyaan</label>
              <div style={{ display:'flex',gap:6,flexWrap:'wrap' }}>
                <span style={{ fontSize:10,color:'#7c3aed',background:'#f3e8ff',padding:'2px 8px',borderRadius:20,border:'1px solid #ddd6fe',fontWeight:600,fontFamily:'monospace' }}>
                  $...$ &nbsp; $$...$$
                </span>
                <span style={{ fontSize:10,color:'#0369a1',background:'#e0f2fe',padding:'2px 8px',borderRadius:20,border:'1px solid #bae6fd',fontWeight:600,fontFamily:'monospace' }}>
                  \texttt&#123;&#125; \textbf&#123;&#125; \textit&#123;&#125;
                </span>
              </div>
            </div>
            <Textarea placeholder={'Tulis soal di sini...\nContoh math: Jika $x^2 = 4$, maka $x = \\pm 2$\nContoh kode: \\texttt{template<class T> T maxVal(T a, T b)}'} value={question} onChange={e=>setQuestion(e.target.value)}/>
            {/* Preview LaTeX real-time */}
            {question && /\$|\\[a-zA-Z]/.test(question) && (
              <div style={{ marginTop:6,padding:'8px 12px',borderRadius:8,background:'#faf5ff',border:'1px solid #e9d5ff',fontSize:13 }}>
                <p style={{ fontSize:10,color:'#7c3aed',fontWeight:700,margin:'0 0 4px',textTransform:'uppercase',letterSpacing:0.5 }}>Preview LaTeX</p>
                <LatexRenderer text={question} style={{ color:'#1e293b',lineHeight:1.7,whiteSpace:'pre-wrap',overflowX:'auto',wordBreak:'break-word' }}/>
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
              {opts.map((o,i) => {
                const imgVal = optImgs[i]||''
                const isAnswer = answer === `__IMGONLY__${i}` ? (!o.trim() && !!imgVal) : o===answer
                const letter = String.fromCharCode(65+i)
                return (
                <div key={i} style={{ padding:'10px 12px',borderRadius:10,border:`1.5px solid ${isAnswer?'#16a34a':'#e2e8f0'}`,background:isAnswer?'#f0fdf4':'#fafafa' }}>
                  {/* Baris atas: badge + input teks + toggle jawaban */}
                  <div style={{ display:'flex',alignItems:'center',gap:8,marginBottom:imgVal?6:0 }}>
                    <div style={{ width:28,height:28,borderRadius:6,display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:900,fontFamily:'monospace',flexShrink:0,background:isAnswer?'#16a34a':'#e2e8f0',color:isAnswer?'#fff':'#64748b' }}>
                      {letter}
                    </div>
                    <input className="aq-input" style={{ flex:1,padding:'8px 12px' }} placeholder={`Teks pilihan ${letter} (opsional jika pakai gambar)`}
                      value={o} onChange={e=>{const n=[...opts];n[i]=e.target.value;setOpts(n);if(answer===opts[i])setAnswer(e.target.value)}}/>
                    <button type="button" onClick={()=>{ if(o.trim()) setAnswer(o); else if(imgVal.trim()) setAnswer(`__IMGONLY__${i}`); }} disabled={!o.trim()&&!imgVal.trim()}
                      title="Jadikan kunci jawaban"
                      style={{ border:'none',cursor:(o.trim()||imgVal.trim())?'pointer':'not-allowed',background:'transparent',color:isAnswer?'#16a34a':'#94a3b8',padding:'4px',display:'flex',alignItems:'center' }}>
                      <span className="material-symbols-rounded icon-fill" style={{ fontSize:20 }}>{isAnswer?'check_circle':'radio_button_unchecked'}</span>
                    </button>
                  </div>
                  {/* Toggle gambar pilihan */}
                  <div style={{ marginLeft:36,marginTop:6 }}>
                    {optImgMode[i] === 'none' ? (
                      <button type="button"
                        onClick={()=>{const n=[...optImgMode];n[i]='url';setOptImgMode(n)}}
                        style={{ display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#94a3b8',background:'none',border:'1px dashed #cbd5e1',borderRadius:6,padding:'4px 10px',cursor:'pointer' }}>
                        <span className="material-symbols-rounded" style={{ fontSize:13 }}>add_photo_alternate</span>
                        Tambah gambar pilihan
                      </button>
                    ) : (
                      <div style={{ display:'flex',flexDirection:'column',gap:6 }}>
                        <div style={{ display:'flex',alignItems:'center',gap:6 }}>
                          <span className="material-symbols-rounded" style={{ fontSize:14,color:'#94a3b8',flexShrink:0 }}>image</span>
                          <div style={{ display:'flex',borderRadius:6,overflow:'hidden',border:'1.5px solid #e2e8f0',flexShrink:0 }}>
                            <button type="button"
                              onClick={()=>{const n=[...optImgMode];n[i]='url';setOptImgMode(n)}}
                              style={{ padding:'3px 10px',fontSize:11,fontWeight:600,border:'none',cursor:'pointer',background:optImgMode[i]==='url'?'#3b82f6':'#f8fafc',color:optImgMode[i]==='url'?'#fff':'#64748b',transition:'all .15s' }}>
                              URL
                            </button>
                            <button type="button"
                              onClick={()=>{const n=[...optImgMode];n[i]='upload';setOptImgMode(n)}}
                              style={{ padding:'3px 10px',fontSize:11,fontWeight:600,border:'none',borderLeft:'1.5px solid #e2e8f0',cursor:'pointer',background:optImgMode[i]==='upload'?'#3b82f6':'#f8fafc',color:optImgMode[i]==='upload'?'#fff':'#64748b',transition:'all .15s' }}>
                              Upload
                            </button>
                          </div>
                          <button type="button"
                            onClick={()=>{const ni=[...optImgs];ni[i]='';setOptImgs(ni);const nm=[...optImgMode];nm[i]='none';setOptImgMode(nm)}}
                            title="Hapus gambar pilihan"
                            style={{ border:'none',background:'transparent',cursor:'pointer',color:'#ef4444',padding:'2px',display:'flex',alignItems:'center',marginLeft:'auto' }}>
                            <span className="material-symbols-rounded" style={{ fontSize:16 }}>close</span>
                          </button>
                        </div>
                        {optImgMode[i] === 'url' && (
                          <input className="aq-input" style={{ flex:1,padding:'6px 10px',fontSize:12 }}
                            placeholder="URL gambar pilihan — Google Drive / link langsung"
                            value={imgVal}
                            onChange={e=>{const n=[...optImgs];n[i]=e.target.value;setOptImgs(n)}}/>
                        )}
                        {optImgMode[i] === 'upload' && (
                          <div style={{ display:'flex',alignItems:'center',gap:8 }}>
                            <label style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 12px',borderRadius:7,border:'1.5px solid #e2e8f0',background:'#f8fafc',cursor:'pointer',fontSize:12,color:'#475569',fontWeight:500 }}>
                              <span className="material-symbols-rounded" style={{ fontSize:15 }}>upload</span>
                              Pilih file gambar
                              <input type="file" accept="image/*" style={{ display:'none' }}
                                onChange={e => {
                                  const file = e.target.files?.[0]; if(!file) return
                                  const reader = new FileReader()
                                  reader.onload = ev => { const n=[...optImgs];n[i]=ev.target.result;setOptImgs(n) }
                                  reader.readAsDataURL(file)
                                  e.target.value = ''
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
                            {/* Tombol Crop hanya untuk gambar upload file (data: URL), bukan URL eksternal */}
                            {imgVal.startsWith('data:') && (
                              <button type="button" title="Crop gambar"
                                onClick={()=>{
                                  openCropFromUrl(imgVal, (blobUrl) => {
                                    setCropSrc(null)
                                    const n=[...optImgs]; n[i]=blobUrl; setOptImgs(n)
                                  })
                                }}
                                style={{ flexShrink:0,padding:'3px 7px',borderRadius:6,border:'1.5px solid #e2e8f0',background:'#fff',cursor:'pointer',display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:600,color:'#475569' }}>
                                <span className="material-symbols-rounded" style={{fontSize:14}}>crop</span> Crop
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Preview LaTeX */}
                  {o && /\$|\\[a-zA-Z]/.test(o) && (
                    <div style={{ marginLeft:36,marginTop:4,padding:'4px 10px',borderRadius:6,background:'#faf5ff',border:'1px solid #e9d5ff',fontSize:12 }}>
                      <LatexRenderer text={o} style={{ color:'#1e293b' }}/>
                    </div>
                  )}
                </div>
              )})}
            </div>
            {opts.length<5 && (
              <Btn variant="ghost" size="sm" style={{ marginTop:8 }} onClick={()=>{setOpts([...opts,'']);setOptImgs([...optImgs,'']);setOptImgMode([...optImgMode,'none'])}}>
                <Icon name="add" size="sm"/> Tambah Pilihan
              </Btn>
            )}
            {answer && (
              <div style={{ fontSize:12,color:'#16a34a',margin:'8px 0 0',display:'flex',alignItems:'center',gap:6,padding:'6px 10px',borderRadius:6,background:'#dcfce7',border:'1px solid #86efac' }}>
                <span className="material-symbols-rounded icon-fill" style={{ fontSize:14 }}>check_circle</span>
                Kunci: {answer?<LatexRenderer text={answer} style={{ fontWeight:700 }}/>:<span style={{fontWeight:700}}>— (pilih salah satu di atas)</span>}
                {optImgs[opts.indexOf(answer)] && <img src={optImgs[opts.indexOf(answer)]} alt="kunci" style={{height:28,borderRadius:4,objectFit:'contain',marginLeft:4}}/>}
              </div>
            )}
          </div>
          <div style={{ display:'flex',flexDirection:'column',gap:10 }}>
            {paketList.length > 0 && (
              <div>
                <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Masukkan ke Paket</label>
                <select style={{ width:'100%',padding:'9px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:13,color:'#334155',fontFamily:'inherit',cursor:'pointer' }}
                  value={soalPaketId}
                  onChange={e=>setSoalPaketId(e.target.value)}>
                  <option value="">— Tanpa Paket —</option>
                  {paketList.map(p=><option key={p.id} value={p.id}>{p.nama}</option>)}
                </select>
              </div>
            )}
          </div>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Bobot Poin</label>
            <input
              className="aq-input"
              type="number"
              min="1"
              max="100"
              placeholder="Contoh: 10"
              value={points === 0 ? '' : points}
              onChange={e => {
                const val = e.target.value
                if (val === '' || val === '-') { setPoints(0); return }
                const n = parseInt(val)
                if (!isNaN(n) && n >= 0) setPoints(n)
              }}
              onBlur={e => {
                if (!e.target.value || parseInt(e.target.value) < 1) setPoints(10)
              }}
            />
          </div>

          {/* ── Gambar Soal ── */}
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Gambar Soal (opsional)</label>

            {/* Tab: Upload vs URL */}
            <div style={{ display:'flex',gap:0,marginBottom:10,borderRadius:8,overflow:'hidden',border:'1.5px solid #e2e8f0' }}>
              {['upload','url'].map(mode => (
                <button key={mode} type="button"
                  onClick={()=>setImgInputMode(mode)}
                  style={{ flex:1,padding:'8px',border:'none',cursor:'pointer',fontFamily:'inherit',fontSize:12,fontWeight:700,transition:'all .15s',
                    background:imgInputMode===mode?'#1976d2':'#fff',
                    color:imgInputMode===mode?'#fff':'#64748b' }}>
                  {mode==='upload'
                    ? <><span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4}}>cloud_upload</span>Upload File</>
                    : <><span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4}}>link</span>URL / Google Drive</>}
                </button>
              ))}
            </div>

            {imgInputMode==='upload' ? (
              <>
                <input ref={imgRef} type="file" accept="image/*" style={{ display:'none' }}
                  onChange={e=>e.target.files?.[0]&&uploadImage(e.target.files[0])}/>
                <Btn variant="ghost" size="sm" onClick={()=>imgRef.current?.click()} loading={uploadingImg} className="w-full">
                  <Icon name="upload" size="sm"/> {imageUrl&&imgInputMode==='upload'?'Ganti Gambar':'Pilih Gambar'}
                </Btn>
                <p style={{ fontSize:11,color:'#94a3b8',margin:'5px 0 0' }}>JPG, PNG, WEBP, GIF — maks. 5 MB</p>
              </>
            ) : (
              <>
                <div style={{ display:'flex',gap:6 }}>
                  <input
                    type="text"
                    placeholder="https://drive.google.com/file/d/... atau URL gambar langsung"
                    value={imageUrlInput}
                    onChange={e=>setImageUrlInput(e.target.value)}
                    style={{ flex:1,padding:'9px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',fontSize:12,fontFamily:'inherit',color:'#334155',outline:'none' }}
                  />
                  <button type="button"
                    onClick={()=>applyImageUrl(imageUrlInput)}
                    style={{ padding:'9px 14px',borderRadius:8,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap' }}>
                    Terapkan
                  </button>
                </div>
                {/* Deteksi GDrive dan beri info */}
                {imageUrlInput && isGoogleDriveUrl(imageUrlInput) && (
                  <div style={{ marginTop:5,padding:'5px 10px',borderRadius:6,background:'#e8f0fb',border:'1px solid #b8d0f0',fontSize:11,color:'#1565c0',display:'flex',alignItems:'center',gap:5 }}>
                    <span className="material-symbols-rounded" style={{fontSize:14,color:'#1565c0'}}>sync</span>
                    <span>Link Google Drive terdeteksi — akan dikonversi otomatis ke format embed saat diterapkan.</span>
                  </div>
                )}
                <p style={{ fontSize:11,color:'#94a3b8',margin:'5px 0 0' }}>
                  Tempel URL Google Drive (share link) atau URL gambar langsung lainnya.
                </p>
              </>
            )}

            {/* Preview gambar */}
            {imageUrl && (
              <div style={{ marginTop:10,position:'relative',display:'inline-block' }}>
                <img
                  src={imageUrl}
                  alt="preview"
                  onLoad={()=>setImgPreviewOk(true)}
                  onError={()=>setImgPreviewOk(false)}
                  style={{ borderRadius:8,maxHeight:140,maxWidth:'100%',objectFit:'contain',border:'1.5px solid #e2e8f0',display:imgPreviewOk?'block':'none' }}/>
                {!imgPreviewOk && (
                  <div style={{ padding:'10px 14px',borderRadius:8,background:'#fee2e2',border:'1px solid #fca5a5',fontSize:12,color:'#dc2626' }}>
                    <><span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle',marginRight:4,color:'#dc2626'}}>warning</span>Gambar tidak dapat dimuat. Pastikan URL valid dan aksesibel.</>
                    {isGoogleDriveUrl(imageUrlInput) && <span> Untuk Google Drive, pastikan file sudah di-share ke "Anyone with the link".</span>}
                  </div>
                )}
                <button type="button"
                  onClick={()=>{setImageUrl('');setImageUrlInput('');setImgPreviewOk(true)}}
                  style={{ position:'absolute',top:-6,right:-6,width:22,height:22,borderRadius:'50%',border:'none',background:'#dc2626',color:'#fff',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:900,padding:0 }}>
                  ×
                </button>
                {/* Tombol Crop — HANYA untuk gambar hasil upload file (blob: / data: URL),
                    TIDAK ditampilkan untuk URL eksternal (Google Drive, Supabase, dsb.) */}
                {imageUrl && imgPreviewOk && (imageUrl.startsWith('blob:') || imageUrl.startsWith('data:')) && (
                  <button type="button" title="Crop gambar"
                    onClick={()=>openCropFromUrl(imageUrl, (blobUrl) => {
                      setCropSrc(null)
                      if (blobUrl) setImageUrl(blobUrl)
                      setImgPreviewOk(true)
                    })}
                    style={{ position:'absolute',bottom:-6,right:-6,padding:'3px 8px',borderRadius:6,border:'1.5px solid #e2e8f0',background:'#fff',cursor:'pointer',display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:700,color:'#475569',boxShadow:'0 1px 4px rgba(0,0,0,0.1)' }}>
                    <span className="material-symbols-rounded" style={{fontSize:14}}>crop</span> Crop
                  </button>
                )}
              </div>
            )}
          </div>
          <div style={{ display:'flex',gap:10,paddingTop:4 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>setSoalModal(false)}>Batal</Btn>
            <Btn variant="accent" className="flex-1" onClick={saveSoal} loading={savingS}>
              <Icon name="save" size="sm"/> {editSoal?'Simpan':'Tambah Soal'}
            </Btn>
          </div>
        </div>
      </Modal>

      {/* Modal Import */}
      <Modal open={importModal} onClose={()=>{setImportModal(false);setImportPreview([]);setImportPaketId('')}} title="Import Soal dari File" maxWidth="max-w-2xl">
        <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
          <div style={{ padding:12,borderRadius:8,background:'#e8f0fb',border:'1px solid #b8d0f0',fontSize:13 }}>
            <p style={{ fontWeight:600,margin:'0 0 6px',color:'#1565c0',display:'flex',alignItems:'center',gap:6,justifyContent:'space-between' }}>
              <span style={{ display:'flex',alignItems:'center',gap:6 }}>
                <Icon name="info" size="sm"/> Format yang didukung
              </span>
              <button
                onClick={()=>setFormatInfoModal(true)}
                title="Lihat panduan lengkap tiap format"
                style={{ display:'flex',alignItems:'center',justifyContent:'center',width:22,height:22,borderRadius:'50%',border:'1.5px solid #1565c0',background:'#1565c0',color:'#fff',cursor:'pointer',fontSize:13,fontWeight:900,padding:0,flexShrink:0,lineHeight:1 }}>
                i
              </button>
            </p>
            <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:'2px 12px',fontSize:12,color:'#475569' }}>
              <span><span className="material-symbols-rounded" style={{fontSize:12,verticalAlign:'middle',marginRight:2}}>table_chart</span>Excel (.xlsx, .xls)</span><span><span className="material-symbols-rounded" style={{fontSize:12,verticalAlign:'middle',marginRight:2}}>description</span>Word (.docx)</span>
              <span><span className="material-symbols-rounded" style={{fontSize:12,verticalAlign:'middle',marginRight:2}}>grid_on</span>CSV (.csv)</span><span><span className="material-symbols-rounded" style={{fontSize:12,verticalAlign:'middle',marginRight:2}}>text_snippet</span>TXT (.txt)</span>
            </div>
          </div>
          <div style={{ display:'flex',flexWrap:'wrap',gap:8 }}>
            <Btn variant="ghost" size="sm" onClick={downloadTemplateExcel}><Icon name="table" size="sm"/>Template Excel</Btn>
            <Btn variant="ghost" size="sm" onClick={downloadTemplateDocx}><Icon name="description" size="sm"/>Template Word</Btn>
            <Btn variant="ghost" size="sm" onClick={downloadTemplateTxt}><Icon name="text_snippet" size="sm"/>Template TXT</Btn>
          </div>
          {/* ── Pilih Paket Soal Tujuan ── */}
          <div style={{ display:'flex',flexDirection:'column',gap:6 }}>
            <label style={{ fontSize:12,fontWeight:700,color:'#1e293b',display:'flex',alignItems:'center',gap:6 }}>
              <span className="material-symbols-rounded" style={{ fontSize:16,color:'#1976d2' }}>folder</span>
              Masukkan ke Paket Soal
              <span style={{ fontWeight:400,color:'#94a3b8',fontSize:11 }}>(opsional)</span>
            </label>
            {paketList.length === 0 ? (
              <div style={{ padding:'10px 14px',borderRadius:8,background:'#fef9c3',border:'1px solid #fde68a',fontSize:12,color:'#92400e',display:'flex',alignItems:'center',gap:6 }}>
                <span className="material-symbols-rounded" style={{ fontSize:15 }}>info</span>
                Belum ada paket soal. Buat paket dulu di menu <strong>Paket Soal</strong>.
              </div>
            ) : (
              <select
                value={importPaketId}
                onChange={e => setImportPaketId(e.target.value)}
                style={{ padding:'9px 12px',borderRadius:8,border:`1.5px solid ${importPaketId?'#1976d2':'#e2e8f0'}`,background:'#fff',fontSize:13,fontWeight:600,color:importPaketId?'#1976d2':'#475569',fontFamily:'inherit',cursor:'pointer',outline:'none',transition:'border-color .15s' }}>
                <option value="">— Tanpa Paket (simpan ke bank soal umum) —</option>
                {paketList.map(p => (
                  <option key={p.id} value={p.id}>{p.nama}{p.soal_count ? ` (${p.soal_count} soal)` : ''}</option>
                ))}
              </select>
            )}
            {importPaketId && (
              <div style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 10px',borderRadius:6,background:'#e8f0fb',fontSize:11,color:'#1565c0' }}>
                <span className="material-symbols-rounded" style={{ fontSize:14 }}>check_circle</span>
                Soal akan dimasukkan ke paket <strong>{paketList.find(p=>p.id===importPaketId)?.nama}</strong>
              </div>
            )}
          </div>
          {/* ── Upload File ── */}
          <div className="drop-zone" onClick={()=>importRef.current?.click()}>
            <input ref={importRef} type="file" accept=".xlsx,.xls,.docx,.doc,.csv,.txt" style={{ display:'none' }} onChange={handleImportFile}/>
            <Icon name="upload_file" className="text-txt3 mx-auto mb-2" size="xl"/>
            <p style={{ fontWeight:600,fontSize:13,color:'#475569',margin:'0 0 4px' }}>Klik untuk pilih file</p>
            <p style={{ fontSize:11,color:'#94a3b8',margin:0 }}>Excel, Word, CSV, TXT — maks. 10MB</p>
          </div>
          {importing && (
            <div style={{ display:'flex',alignItems:'center',gap:10,padding:12,borderRadius:8,background:'#f8fafc' }}>
              <div style={{ width:16,height:16,borderRadius:'50%',border:'2px solid #e2e8f0',borderTopColor:'#1976d2',animation:'spin .7s linear infinite' }}/>
              <span style={{ fontSize:13,color:'#475569' }}>Memproses file...</span>
            </div>
          )}
          {importPreview.length>0 && (
            <div>
              <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8 }}>
                <span style={{ fontSize:12,fontWeight:700,color:'#16a34a',display:'flex',alignItems:'center',gap:4 }}>
                  <Icon name="check_circle" size="sm" fill/> {importPreview.length} soal siap diimpor
                </span>
                <Btn variant="ghost" size="sm" onClick={()=>setImportPreview([])}><Icon name="close" size="sm"/> Reset</Btn>
              </div>
              <div style={{ maxHeight:200,overflowY:'auto',display:'flex',flexDirection:'column',gap:8 }}>
                {importPreview.map((q,i) => (
                  <div key={i} style={{ borderRadius:8,padding:12,fontSize:12,background:'#f8fafc',border:'1px solid #e2e8f0' }}>
                    <p style={{ fontWeight:600,margin:'0 0 6px',color:'#1e293b' }}>{i+1}. {q.question}</p>
                    <div style={{ display:'flex',flexWrap:'wrap',gap:4 }}>
                      {q.options.map((o,oi) => {
                        const hasImg = o.includes('__IMG__:')
                        const isAns = o === q.answer
                        return (
                        <span key={oi} style={{ padding:'2px 8px',borderRadius:4,border:'1px solid',fontSize:11,
                          background:isAns?'#dcfce7':'#f1f5f9',
                          color:isAns?'#16a34a':'#64748b',
                          borderColor:isAns?'#16a34a':'#e2e8f0',
                          display:'inline-flex',alignItems:'center',gap:4,
                          flexDirection: hasImg ? 'column' : 'row' }}>
                          <span style={{fontWeight:600,fontFamily:'monospace'}}>{String.fromCharCode(65+oi)}.</span>
                          {renderOptGuru(o)}
                        </span>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{ display:'flex',gap:10 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>{setImportModal(false);setImportPreview([]);setImportPaketId('')}}>Batal</Btn>
            <Btn variant="success" className="flex-1" onClick={confirmImport} loading={importing} disabled={!importPreview.length}>
              <Icon name="save" size="sm"/> Simpan {importPreview.length>0?`${importPreview.length} Soal`:''}
            </Btn>
          </div>
        </div>
      </Modal>

      {/* Modal Room */}
      <Modal open={roomModal} onClose={()=>setRoomModal(false)} title="Buat Room Ujian">
        <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
          <Input label="Nama Ujian / Room *" icon="title" placeholder="Misal: UH Matematika Bab 3" value={rName} onChange={e=>setRName(e.target.value)}/>
          <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:12 }}>
            <Input label="Jumlah Soal" type="number" min="1" placeholder="Contoh: 20, 35, 50..." value={rCount} onChange={e=>{ const v=e.target.value; if(v===''||/^\d+$/.test(v)) setRCount(v) }}/>
            <div/>
          </div>
          <div style={{ display:'flex',flexDirection:'column',gap:12 }}>
            <Input label="Tanggal & Jam Mulai *" type="datetime-local" value={rStartTime} onChange={e=>setRStartTime(e.target.value)}/>
            <Input label="Tanggal & Jam Selesai *" type="datetime-local" value={rEndTime} onChange={e=>setREndTime(e.target.value)}/>
            <div style={{ padding:10,borderRadius:8,background:'#fef3c7',border:'1px solid #fcd34d',fontSize:12,color:'#b45309',display:'flex',alignItems:'flex-start',gap:6 }}>
              <span className="material-symbols-rounded" style={{ fontSize:15,flexShrink:0 }}>info</span>
              <span>Kode room otomatis <strong>expired 20 menit</strong> setelah jam mulai. Guru dapat generate kode baru jika ada peserta terlambat.</span>
            </div>
          </div>
          <Select label="Acak Urutan Soal?" value={rShuffle?'1':'0'} onChange={e=>setRShuffle(e.target.value==='1')}>
            <option value="1">Ya, acak soal setiap peserta</option>
            <option value="0">Tidak, urut sesuai input</option>
          </Select>
          {paketList.length > 0 && (
            <div>
              <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>
                Pilih Paket Soal (opsional)
              </label>
              <select style={{ width:'100%',padding:'10px 14px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:13,color:'#334155',fontFamily:'inherit',cursor:'pointer' }}
                value={rPaketId} onChange={e=>setRPaketId(e.target.value)}>
                <option value="">— Semua soal (tanpa filter paket) —</option>
                {paketList.map(p=>(
                  <option key={p.id} value={p.id}>{p.nama} ({p.soal_count} soal)</option>
                ))}
              </select>
              {/* Badge indikator jumlah soal */}
              {rPaketId && (() => {
                const selected = paketList.find(p => p.id === rPaketId)
                if (!selected) return null
                const requested = parseInt(rCount || 0)
                const enough = !requested || selected.soal_count >= requested
                return (
                  <div style={{ marginTop:8, padding:'8px 12px', borderRadius:8, background: enough ? '#f0fdf4' : '#fef3c7', border:`1px solid ${enough?'#bbf7d0':'#fcd34d'}`, display:'flex', alignItems:'center', gap:8 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:16, color: enough?'#16a34a':'#d97706' }}>
                      {enough ? 'check_circle' : 'warning'}
                    </span>
                    <span style={{ fontSize:12, fontWeight:600, color: enough?'#15803d':'#92400e' }}>
                      Paket ini memiliki <strong>{selected.soal_count} soal</strong>
                      {requested > 0 && ` — kamu meminta ${requested} soal`}
                      {requested > 0 && !enough && ` (kurang ${requested - selected.soal_count} soal)`}
                    </span>
                  </div>
                )
              })()}
            </div>
          )}
          <div style={{ padding:12,borderRadius:8,background:'#e8f0fb',border:'1px solid #b8d0f0',fontSize:13,color:'#1565c0' }}>
            Bank soal tersedia: <strong>{rPaketId ? (paketList.find(p=>p.id===rPaketId)?.soal_count ?? 0) : soalList.length}</strong> soal
          </div>
          <div style={{ display:'flex',gap:10 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>setRoomModal(false)}>Batal</Btn>
            <Btn variant="accent" className="flex-1" onClick={saveRoom} loading={savingR}>
              <Icon name="meeting_room" size="sm"/> Buat Room
            </Btn>
          </div>
        </div>
      </Modal>

      {/* ── Modal Paket ── */}
      <Modal open={paketModal} onClose={()=>setPaketModal(false)} title={editPaket?'Edit Paket Soal':'Buat Paket Soal'}>
        <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
          <Input label="Nama Paket *" placeholder="Misal: Matematika Wajib, Fisika Bab 3" value={paketNama} onChange={e=>setPaketNama(e.target.value)}/>
          <Input label="Deskripsi (opsional)" placeholder="Keterangan singkat tentang paket ini" value={paketDesc} onChange={e=>setPaketDesc(e.target.value)}/>
          <div style={{ display:'flex',gap:10 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>setPaketModal(false)}>Batal</Btn>
            <Btn variant="accent" className="flex-1" onClick={savePaket} loading={savingPaket}>
              <Icon name="save" size="sm"/> {editPaket?'Simpan':'Buat Paket'}
            </Btn>
          </div>
        </div>
      </Modal>

      {/* ── Modal Export Excel ── */}
      <Modal open={exportModal} onClose={()=>setExportModal(false)} title="Export Hasil ke Excel">
        <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Filter Room</label>
            <select style={{ width:'100%',padding:'9px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:13,color:'#334155',fontFamily:'inherit',cursor:'pointer' }}
              value={exportRoom} onChange={e=>setExportRoom(e.target.value)}>
              <option value="">— Semua Room —</option>
              {rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:0.5,color:'#475569',display:'block',marginBottom:6 }}>Filter Kelas</label>
            <select style={{ width:'100%',padding:'9px 12px',borderRadius:8,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:13,color:'#334155',fontFamily:'inherit',cursor:'pointer' }}
              value={exportKelas} onChange={e=>setExportKelas(e.target.value)}>
              <option value="">— Semua Kelas (semua sheet) —</option>
              {KELAS_LIST.map(k=><option key={k} value={k}>Kelas {k}</option>)}
            </select>
          </div>
          <div style={{ padding:12,borderRadius:8,background:'#f0fdf4',border:'1px solid #bbf7d0',fontSize:12,color:'#16a34a',lineHeight:1.6 }}>
            {exportKelas
              ? `Export 1 sheet untuk Kelas ${exportKelas}`
              : 'Export semua kelas dalam sheet terpisah'
            }
          </div>
          <div style={{ display:'flex',gap:10 }}>
            <Btn variant="ghost" className="flex-1" onClick={()=>setExportModal(false)}>Batal</Btn>
            <Btn variant="success" className="flex-1" onClick={handleExport}>
              <Icon name="download" size="sm"/> Download Excel
            </Btn>
          </div>
        </div>
      </Modal>




      {/* ── Modal Panduan Format File ── */}
      <Modal open={formatInfoModal} onClose={()=>setFormatInfoModal(false)} title="Panduan Format File Import Soal" maxWidth="max-w-3xl">
        <FormatGuideModal onClose={()=>setFormatInfoModal(false)}/>
      </Modal>

      {/* ── Modal Edit Waktu Room ── */}
      <Modal open={editRoomModal} onClose={()=>setEditRoomModal(false)} title="Edit Room Ujian">
        {editRoomData && (
          <div style={{ display:'flex',flexDirection:'column',gap:14 }}>
            <div style={{ padding:'10px 14px',background:'#eff6ff',borderRadius:8,border:'1px solid #bfdbfe' }}>
              <p style={{ fontSize:13,fontWeight:700,color:'#1e293b',margin:'0 0 2px' }}>{editRoomData.name}</p>
              <p style={{ fontSize:11,color:'#64748b',margin:0 }}>Kode: <span style={{ fontFamily:'monospace',fontWeight:700 }}>{editRoomData.code}</span></p>
            </div>

            {/* Paket soal */}
            <div>
              <label style={{ fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6 }}>Paket Soal</label>
              {paketList.length === 0 ? (
                <div style={{ padding:'9px 12px',borderRadius:8,background:'#f8fafc',border:'1px solid #e2e8f0',fontSize:12,color:'#94a3b8' }}>
                  Kamu belum memiliki paket soal — soal diambil dari semua soalmu.
                </div>
              ) : (
                <>
                  <select className="aq-input" value={erPaketId} onChange={e=>setErPaketId(e.target.value)}>
                    <option value="">— Semua soal (tanpa filter paket) —</option>
                    {paketList.map(p=>(
                      <option key={p.id} value={p.id}>{p.nama} ({p.soal_count} soal)</option>
                    ))}
                  </select>
                  {erPaketId && (() => {
                    const sel = paketList.find(p=>p.id===erPaketId)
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
              Perubahan paket/jumlah soal hanya berlaku untuk sesi berikutnya. Peserta yang sudah mengerjakan tidak terpengaruh.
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
              <p style={{ fontSize:11,color:'#64748b',margin:0 }}>Kode aktif: <span style={{ fontFamily:'monospace',fontWeight:700,color:'#1976d2' }}>{logRoom.code}</span></p>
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

      {/* ── Lightbox zoom gambar soal di bank soal ── */}
      {zoomImg && (
        <div onClick={()=>setZoomImg(null)}
          style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.92)',zIndex:9998,display:'flex',alignItems:'center',justifyContent:'center',padding:16,cursor:'zoom-out' }}>
          <button onClick={()=>setZoomImg(null)}
            style={{ position:'absolute',top:16,right:16,background:'rgba(255,255,255,0.2)',border:'none',borderRadius:'50%',width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'#fff' }}>
            <span className="material-symbols-rounded" style={{ fontSize:22 }}>close</span>
          </button>
          <img src={zoomImg} alt="Gambar soal" onClick={e=>e.stopPropagation()}
            style={{ maxWidth:'100%',maxHeight:'90vh',objectFit:'contain',borderRadius:8,userSelect:'none' }}/>
        </div>
      )}

      {/* Crop Modal */}
      {cropSrc && (
        <CropModal
          src={cropSrc}
          onConfirm={(blobUrl, blob) => { cropCallback && cropCallback(blobUrl, blob) }}
          onCancel={() => setCropSrc(null)}
        />
      )}

      <style>{`@keyframes spin { to { transform:rotate(360deg); } }`}</style>
    </div>
  )
}
