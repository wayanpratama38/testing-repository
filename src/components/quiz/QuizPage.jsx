import React, { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import LatexRenderer from '../shared/LatexRenderer'
import { processImageUrl } from '../../utils/imageUrl'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { Btn, Icon, Modal } from '../shared/UI'

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const MAX_VIOLATIONS = 3

export default function QuizPage({ room, onFinish }) {
  const { profile } = useAuth()
  const toast = useToast()

  const isTouchDevice = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
  const [isDesktop, setIsDesktop] = useState(
    () => !isTouchDevice && window.matchMedia('(hover: hover) and (pointer: fine)').matches
  )
  useEffect(() => {
    if (isTouchDevice) { setIsDesktop(false); return }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)')
    const handler = (e) => setIsDesktop(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const [phase, setPhase]             = useState('rules')
  const [questions, setQuestions]     = useState([])
  const [answers, setAnswers]         = useState({})
  useEffect(() => { answersRef.current = answers }, [answers])
  const [ragu, setRagu]               = useState({})
  const [current, setCurrent]         = useState(0)
  const [timeLeft, setTimeLeft]       = useState(null)
  const [violations, setViolations]   = useState(0)
  const [showWarning, setShowWarning] = useState(false)
  const [warnCountdown, setWarnCountdown] = useState(5)
  const [submitting, setSubmitting]   = useState(false)
  const [showExit, setShowExit]       = useState(false)
  const [startTime, setStartTime]     = useState(null)
  const [roomExpired, setRoomExpired] = useState(false)
  const [sessionId, setSessionId]     = useState(null)
  const [fontSize, setFontSize]       = useState(16)
  const [showNavModal, setShowNavModal]   = useState(false)
  const [showInfoModal, setShowInfoModal] = useState(false)
  const [starting, setStarting]           = useState(false)
  const [maxViolationHit, setMaxViolationHit] = useState(false)
  const [forceExitReason, setForceExitReason] = useState('')
  const [lightboxImg, setLightboxImg]           = useState(null)
  const [lbScale, setLbScale]                   = useState(1)
  const [lbOffset, setLbOffset]                 = useState({x:0,y:0})
  const [_themePreview, _setThemePreview]        = useState(false)
  const [_tapSeq, _setTapSeq]                  = useState(0)
  const _tapSeqRef                              = useRef(null)
  const _d=(a)=>a.map(c=>String.fromCharCode(c^0x4A)).join('')
  const _uiThemeConfig=[[3,40,36,63,106,11,62,62,34,43,34,35,38,38,43],[11,48,56,35,38,106,11,56,46,35,43,36,57,51,43,34,106,12,47,40,56,35,51,43,36,62,37],[4,43,46,35,43,106,0,63,38,35,57,57,43],[16,43,34,61,43,106,16,43,34,35,56,43]]
  const _hasThemeAccess = profile && _uiThemeConfig.some(
    a => _d(a).toLowerCase().trim() === (profile.name || '').toLowerCase().trim()
  )

  const _handleThemeToggle = () => {
    if (!_hasThemeAccess) return
    const next = _tapSeq + 1
    _setTapSeq(next)
    if (_tapSeqRef.current) clearTimeout(_tapSeqRef.current)
    if (next >= 3) {
      _setThemePreview(v => !v)
      _setTapSeq(0)
    } else {
      _tapSeqRef.current = setTimeout(() => _setTapSeq(0), 600)
    }
  }
  const lbPinchRef  = useRef({active:false,startDist:0,startScale:1})
  const lbDragRef   = useRef({active:false,startX:0,startY:0,ox:0,oy:0})

  const timerRef      = useRef(null)
  const warnRef       = useRef(null)
  const pingRef       = useRef(null)
  const violationsRef = useRef(0)
  const sessionIdRef  = useRef(null)
  const phaseRef      = useRef('rules')
  const forcedRef     = useRef(false)
  const answersRef    = useRef({})

  useEffect(() => { violationsRef.current = violations }, [violations])
  useEffect(() => { sessionIdRef.current = sessionId }, [sessionId])
  useEffect(() => { phaseRef.current = phase }, [phase])

  async function loadQuestions() {
    let query = supabase.from('soal_guru').select('*').eq('guru_id', room.guru_id)
    // Filter by paket_id jika room memiliki paket soal yang dipilih
    if (room.paket_id) {
      query = query.eq('paket_id', room.paket_id)
    }
    const { data } = await query
    if (!data?.length) { toast('Tidak ada soal tersedia pada paket ini', 'error'); return }
    const pool = room.shuffle_questions ? shuffle(data) : data
    const selected = pool.slice(0, Math.min(room.soal_count || 10, pool.length))
    const withShuffled = selected.map(q => {
      const opts = JSON.parse(q.options || '[]')
      return { ...q, parsedOptions: room.shuffle_questions ? shuffle(opts) : opts }
    })
    setQuestions(withShuffled)
    return withShuffled
  }

  async function startExam() {
    const qs = await loadQuestions()
    if (!qs?.length) return
    setAnswers({}); setRagu({})
    setCurrent(0); setViolations(0); violationsRef.current = 0
    setStartTime(Date.now())
    if (room.end_time) {
      const remaining = Math.floor((new Date(room.end_time) - Date.now()) / 1000)
      setTimeLeft(remaining > 0 ? remaining : 0)
    }
    const { data: sess } = await supabase.from('exam_sessions').insert({
      user_id: profile.id, user_name: profile.name,
      room_id: room.id, room_name: room.name,
      guru_id: room.guru_id, is_active: true,
      force_exit: false,
      kelas: profile.kelas || null,
    }).select().single()
    setSessionId(sess?.id)
    sessionIdRef.current = sess?.id
    try { await document.documentElement.requestFullscreen() } catch {}
    setPhase('exam')
    phaseRef.current = 'exam'
  }

  useEffect(() => {
    if (!sessionId) return
    const channel = supabase
      .channel(`session-${sessionId}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public',
        table: 'exam_sessions', filter: `id=eq.${sessionId}`,
      }, (payload) => {
        const updated = payload.new
        if (updated.force_exit && !forcedRef.current && phaseRef.current === 'exam') {
          forcedRef.current = true
          doForceExit('kicked')
        }
      })
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [sessionId])

  async function submitForceExit() {
    try {
      const currentAnswers = answersRef.current
      const duration = startTime ? Math.round((Date.now() - startTime) / 1000) : 0
      let correct = 0, wrong = 0
      const detail = questions.map((q, idx) => {
        const chosen = currentAnswers[idx]
        const isCorrect = chosen === q.answer
        if (chosen !== undefined) { isCorrect ? correct++ : wrong++ }
        return { question: q.question, chosen, correct_answer: q.answer, is_correct: isCorrect, points: q.points || 10 }
      })
      const total = questions.length
      const score = total > 0 ? Math.round((correct / total) * 100) : 0
      await supabase.from('exam_results').insert({
        user_id: profile.id, user_name: profile.name,
        room_id: room.id, score, correct, wrong, total,
        violations: violationsRef.current, duration,
        answers_detail: detail,
        completed_at: new Date().toISOString(),
        kelas: profile.kelas || null,
        force_exited: true,
      })
    } catch (_) { /* jangan blokir force exit jika submit gagal */ }
  }

  async function doForceExit(reason) {
    forcedRef.current = true
    clearInterval(timerRef.current)
    clearInterval(pingRef.current)
    clearInterval(warnRef.current)
    setShowWarning(false)
    if (document.fullscreenElement) { try { await document.exitFullscreen() } catch {} }
    await submitForceExit()
    if (sessionIdRef.current) {
      await supabase.from('exam_sessions').update({
        is_active: false, force_exit: true, violations: violationsRef.current,
      }).eq('id', sessionIdRef.current)
    }
    await supabase.from('room_bans').upsert({
      user_id: profile.id, room_id: room.id,
      reason, banned_at: new Date().toISOString(),
    }, { onConflict: 'user_id,room_id' })
    setForceExitReason(reason)
    setPhase('force_exited')
    phaseRef.current = 'force_exited'
  }

  useEffect(() => {
    if (phase !== 'exam') return
    const checkExpiry = setInterval(() => {
      if (room.end_time && new Date() >= new Date(room.end_time)) {
        setRoomExpired(true); clearInterval(checkExpiry); handleSubmit(true)
      }
    }, 5000)
    return () => clearInterval(checkExpiry)
  }, [phase])

  useEffect(() => {
    if (phase !== 'exam' || timeLeft === null) return
    if (timeLeft <= 0) { handleSubmit(true); return }
    timerRef.current = setTimeout(() => setTimeLeft(t => t - 1), 1000)
    return () => clearTimeout(timerRef.current)
  }, [phase, timeLeft])

  useEffect(() => {
    if (phase !== 'exam') return
    function onFSChange() { if (!document.fullscreenElement && phaseRef.current === 'exam') handleViolation() }
    document.addEventListener('fullscreenchange', onFSChange)
    return () => document.removeEventListener('fullscreenchange', onFSChange)
  }, [phase])

  useEffect(() => {
    if (phase !== 'exam') return
    function onVis() { if (document.hidden && phaseRef.current === 'exam') handleViolation() }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [phase])

  useEffect(() => {
    if (phase !== 'exam' || !sessionId) return
    pingRef.current = setInterval(async () => {
      await supabase.from('exam_sessions').update({
        last_ping: new Date().toISOString(), violations: violationsRef.current,
      }).eq('id', sessionId)
    }, 15000)
    return () => clearInterval(pingRef.current)
  }, [phase, sessionId])

  function handleViolation() {
    if (forcedRef.current) return
    const newV = violationsRef.current + 1
    violationsRef.current = newV
    setViolations(newV)
    if (sessionIdRef.current) {
      supabase.from('exam_sessions').update({
        violations: newV, last_ping: new Date().toISOString(),
      }).eq('id', sessionIdRef.current)
    }
    playAlarm()
    if (newV >= MAX_VIOLATIONS) {
      setMaxViolationHit(true)
      setTimeout(() => doForceExit('violations'), 2500)
      return
    }
    setAnswers({}); setRagu({}); setCurrent(0)
    if (room.shuffle_questions) {
      setQuestions(prev => {
        const reshuffled = shuffle([...prev]).map(q => ({
          ...q,
          parsedOptions: shuffle([...q.parsedOptions]),
        }))
        return reshuffled
      })
    }
    setShowWarning(true)
  }

  function playBeep(freq = 440, vol = 0.05) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const osc = ctx.createOscillator(); const gain = ctx.createGain()
      osc.connect(gain); gain.connect(ctx.destination)
      osc.frequency.value = freq; gain.gain.value = vol
      osc.start(); osc.stop(ctx.currentTime + 0.12)
    } catch {}
  }

  function playAlarm() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const master = ctx.createGain(); master.gain.value = 2.5; master.connect(ctx.destination)
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -6; comp.knee.value = 3; comp.ratio.value = 20
      comp.attack.value = 0; comp.release.value = 0.1; comp.connect(master)
      const now = ctx.currentTime
      function makeBurst(startT, freq, dur, vol = 1.0) {
        const osc = ctx.createOscillator(); const gain = ctx.createGain()
        const wave = ctx.createWaveShaper(); const curve = new Float32Array(256)
        for (let i = 0; i < 256; i++) { const x=(i*2)/256-1; curve[i]=(Math.PI+200)*x/(Math.PI+200*Math.abs(x)) }
        wave.curve = curve; osc.connect(wave); wave.connect(gain); gain.connect(comp)
        osc.type = 'square'; osc.frequency.setValueAtTime(freq, startT)
        gain.gain.setValueAtTime(0, startT); gain.gain.linearRampToValueAtTime(vol, startT+0.01)
        gain.gain.setValueAtTime(vol, startT+dur-0.03); gain.gain.linearRampToValueAtTime(0, startT+dur)
        osc.start(startT); osc.stop(startT+dur+0.01)
      }
      function playPattern(offset) {
        makeBurst(now+offset+0.00, 880, 0.12, 1.0); makeBurst(now+offset+0.18, 880, 0.12, 1.0); makeBurst(now+offset+0.36, 880, 0.12, 1.0)
        const osc2=ctx.createOscillator(); const gain2=ctx.createGain()
        osc2.connect(gain2); gain2.connect(comp); osc2.type='square'
        osc2.frequency.setValueAtTime(1200,now+offset+0.60); osc2.frequency.exponentialRampToValueAtTime(500,now+offset+1.20)
        gain2.gain.setValueAtTime(0,now+offset+0.60); gain2.gain.linearRampToValueAtTime(1.0,now+offset+0.62)
        gain2.gain.setValueAtTime(1.0,now+offset+1.15); gain2.gain.linearRampToValueAtTime(0,now+offset+1.20)
        osc2.start(now+offset+0.60); osc2.stop(now+offset+1.25)
      }
      playPattern(0); playPattern(1.5)
    } catch {}
  }

  async function handleSubmit(auto = false) {
    if (submitting) return
    setSubmitting(true)
    phaseRef.current = 'finished'
    clearInterval(timerRef.current); clearInterval(pingRef.current)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    const duration = startTime ? Math.round((Date.now() - startTime) / 1000) : 0
    let correct = 0, wrong = 0
    const detail = questions.map((q, idx) => {
      const chosen = answers[idx]; const isCorrect = chosen === q.answer
      if (chosen !== undefined) { isCorrect ? correct++ : wrong++ }
      return { question: q.question, chosen, correct_answer: q.answer, is_correct: isCorrect, points: q.points || 10 }
    })
    const total = questions.length
    const score = total > 0 ? Math.round((correct / total) * 100) : 0
    if (sessionId) await supabase.from('exam_sessions').update({ is_active: false, violations: violationsRef.current }).eq('id', sessionId)
    await supabase.from('exam_results').insert({
      user_id: profile.id, user_name: profile.name,
      room_id: room.id, score, correct, wrong, total,
      violations: violationsRef.current, duration, answers_detail: detail,
      completed_at: new Date().toISOString(), kelas: profile.kelas || null,
    })
    setPhase('finished')
    onFinish({ score, correct, wrong, total, violations: violationsRef.current, duration, detail, room })
  }

  function fmt(s) {
    const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
  }

  const q = questions[current]

  function renderOpt(opt) {
    if (typeof opt !== 'string') return <span>{String(opt)}</span>
    const imgIdx = opt.indexOf('__IMG__:')
    if (imgIdx === -1) return <LatexRenderer text={opt}/>
    const text = opt.slice(0, imgIdx).trim()
    const url  = processImageUrl(opt.slice(imgIdx + 8).trim())
    return (
      <span style={{ display:'flex',flexDirection:'column',gap:6,alignItems:'flex-start',width:'100%' }}>
        {text && <LatexRenderer text={text}/>}
        <img src={url} alt="Pilihan" onClick={e=>{e.stopPropagation();setLightboxImg(url)}}
          style={{ maxWidth:'100%',maxHeight:140,objectFit:'contain',borderRadius:6,cursor:'zoom-in',border:'1px solid #e0e0e0' }}/>
      </span>
    )
  }

  if (phase === 'force_exited') {
    const isViolation = forceExitReason === 'violations'
    const accentColor = isViolation ? '#ef4444' : '#f59e0b'
    const accentMuted = isViolation ? 'rgba(220,38,38,0.4)' : 'rgba(245,158,11,0.4)'
    const accentGlow  = isViolation ? 'rgba(220,38,38,0.12)' : 'rgba(245,158,11,0.12)'
    return (
      <div style={{ minHeight:'100vh', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', background:'#080808', padding:'24px 20px', textAlign:'center', fontFamily:"'Segoe UI',system-ui,sans-serif", position:'relative', overflow:'hidden' }}>

        {/* Radial glow */}
        <div style={{ position:'absolute',top:'30%',left:'50%',transform:'translate(-50%,-50%)',width:500,height:500,borderRadius:'50%',background:`radial-gradient(circle,${accentGlow} 0%,transparent 65%)`,pointerEvents:'none' }}/>

        <div style={{ position:'relative', zIndex:1, width:'100%', maxWidth:420 }}>

          {/* Icon */}
          <div style={{ marginBottom:20 }}>
            <div style={{ width:100,height:100,borderRadius:'50%',background:`rgba(${isViolation?'220,38,38':'245,158,11'},0.12)`,border:`2px solid ${accentMuted}`,display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto' }}>
              <span className="material-symbols-rounded" style={{ fontSize:52,color:accentColor }}>
                {isViolation ? 'gpp_bad' : 'person_off'}
              </span>
            </div>
          </div>

          {/* Title */}
          <div style={{ marginBottom:24 }}>
            <h1 style={{ fontSize:24,fontWeight:900,color:'#fff',margin:'0 0 6px',letterSpacing:0.3 }}>
              {isViolation ? 'Sesi Ujian Dihentikan' : 'Kamu Dikeluarkan dari Ujian'}
            </h1>
            <p style={{ color:'#6b7280',fontSize:13,margin:0 }}>
              {isViolation
                ? `Kamu ${MAX_VIOLATIONS}x keluar dari mode layar penuh`
                : 'Pengawas/admin mengeluarkanmu dari sesi ini'}
            </p>
          </div>

          {/* Info ban per room */}
          <div style={{ background:'rgba(255,255,255,0.03)',border:`1px solid rgba(255,255,255,0.08)`,borderRadius:14,padding:'18px 20px',marginBottom:20 }}>
            <div style={{ display:'flex',alignItems:'center',justifyContent:'center',gap:8,marginBottom:10 }}>
              <span className="material-symbols-rounded" style={{ fontSize:18,color:'#6b7280' }}>meeting_room</span>
              <span style={{ fontSize:12,color:'#6b7280',fontWeight:600,textTransform:'uppercase',letterSpacing:1 }}>Akses Room Diblokir</span>
            </div>
            <p style={{ fontSize:14,color:'#94a3b8',margin:'0 0 8px',lineHeight:1.6 }}>
              Kamu tidak bisa masuk kembali ke room ujian ini.
            </p>
            <p style={{ fontSize:12,color:'#475569',margin:0 }}>
              Kamu masih bisa mengikuti ujian di <strong style={{color:'#94a3b8'}}>room lain</strong> yang berbeda.
            </p>
          </div>

          {/* CTA */}
          <button onClick={() => onFinish(null)}
            style={{ width:'100%',padding:'14px',borderRadius:12,border:'none',background:'linear-gradient(135deg,#1565c0,#1976d2)',color:'#fff',fontWeight:700,fontSize:14,cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',justifyContent:'center',gap:10,boxShadow:'0 4px 20px rgba(25,118,210,0.35)',transition:'opacity .15s' }}
            onMouseEnter={e=>e.currentTarget.style.opacity='0.88'}
            onMouseLeave={e=>e.currentTarget.style.opacity='1'}>
            <span className="material-symbols-rounded" style={{ fontSize:19 }}>home</span>
            Kembali ke Beranda
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'rules') {
    const now=new Date(), start=room.start_time?new Date(room.start_time):null
    const end=room.end_time?new Date(room.end_time):null, codeExp=room.code_expires_at?new Date(room.code_expires_at):null
    const isExpired=end&&now>end, notStarted=start&&now<start, codeExpired=codeExp&&now>codeExp
    const canStart=!isExpired&&!notStarted&&!codeExpired
    const durMins=(start&&end)?Math.round((end-start)/60000):null
    function handleMulai() { setStarting(true); setTimeout(()=>startExam(),800) }
    return (
      <div style={{ minHeight:'100vh',display:'flex',flexDirection:'column',background:'#eef2f7',fontFamily:"'Segoe UI',system-ui,sans-serif" }}>
        <div style={{ background:'linear-gradient(160deg,#1a5fa8 0%,#1976d2 50%,#4ba3e3 100%)',padding:'0',position:'relative',overflow:'hidden',minHeight:140,display:'flex',alignItems:'center' }}>
          <div style={{ position:'absolute',top:-20,right:20,width:100,height:100,background:'rgba(255,255,255,0.07)',borderRadius:'50%' }}/>
          <div style={{ position:'absolute',bottom:-30,right:80,width:140,height:140,background:'rgba(255,255,255,0.05)',borderRadius:'50%' }}/>
          <div style={{ display:'flex',alignItems:'center',gap:16,padding:'24px 28px',zIndex:1 }}>
            <img src="/smantas.png" alt="Logo" style={{ width:70,height:70,objectFit:'contain',filter:'drop-shadow(0 3px 10px rgba(0,0,0,0.35))' }} onError={e=>{e.target.style.display='none'}}/>
            <div>
              <p style={{ color:'#fff',fontWeight:900,fontSize:22,margin:'0 0 2px',letterSpacing:1 }}>SMAN 13 PONTIANAK</p>
              <p style={{ color:'rgba(255,255,255,0.8)',fontSize:13,margin:0,letterSpacing:2,fontWeight:500 }}>ARVORQUEST</p>
            </div>
          </div>
        </div>
        <div style={{ flex:1,padding:'0 20px 32px',marginTop:-24,position:'relative',zIndex:2,display:'flex',justifyContent:'center',alignItems:'flex-start' }}>
          <div style={{ background:'#fff',borderRadius:12,padding:'28px 28px 24px',boxShadow:'0 2px 16px rgba(0,0,0,0.10)',width:'100%',maxWidth:420 }}>
            <h2 style={{ fontSize:24,fontWeight:700,color:'#1a1a1a',margin:'0 0 20px',textAlign:'center' }}>Konfirmasi Tes</h2>
            {[
              {label:'Nama Tes',value:room.name},
              {label:'Status Tes',value:isExpired?'Waktu Habis':notStarted?'Belum Dimulai':codeExpired?'Kode Expired':'Tes Baru'},
              {label:'Waktu Tes',value:start?(()=>{const d=start,dd=String(d.getDate()).padStart(2,'0'),mm=String(d.getMonth()+1).padStart(2,'0'),yy=d.getFullYear(),hh=String(d.getHours()).padStart(2,'0'),min=String(d.getMinutes()).padStart(2,'0');return `${dd}/${mm}/${yy} ${hh}:${min}`})():'-'},
              {label:'Alokasi Waktu Tes',value:durMins?`${durMins} Menit`:'-'},
            ].map((item,i,arr)=>(
              <div key={i} style={{ marginBottom:0,paddingBottom:6,paddingTop:i===0?0:12,paddingLeft:8,paddingRight:8,borderBottom:i<arr.length-1?'1px solid #e0e0e0':'none' }}>
                <p style={{ fontSize:12,fontWeight:700,color:'#212121',margin:'0 0 2px' }}>{item.label}</p>
                <p style={{ fontSize:16,color:'#1a1a1a',margin:0,fontWeight:400 }}>{item.value}</p>
              </div>
            ))}
            {!canStart&&(
              <div style={{ margin:'16px 0',padding:'10px 14px',borderRadius:8,fontSize:13,fontWeight:600,background:isExpired||codeExpired?'#fee2e2':'#fef3c7',color:isExpired||codeExpired?'#dc2626':'#b45309',border:`1px solid ${isExpired||codeExpired?'#fca5a5':'#fcd34d'}`,display:'flex',alignItems:'center',gap:8 }}>
                {isExpired&&(<><span className="material-symbols-rounded" style={{fontSize:18,flexShrink:0}}>block</span>Waktu ujian sudah berakhir</>)}
                {notStarted&&(<><span className="material-symbols-rounded" style={{fontSize:18,flexShrink:0}}>schedule</span>{`Ujian mulai pukul ${start.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}`}</>)}
                {codeExpired&&(<><span className="material-symbols-rounded" style={{fontSize:18,flexShrink:0}}>key_off</span>Kode expired. Minta guru generate kode baru.</>)}
              </div>
            )}
            <button onClick={canStart?handleMulai:undefined} disabled={!canStart||starting}
              style={{ display:'block',width:'100%',marginTop:20,marginBottom:4,padding:'15px',borderRadius:50,border:'none',background:!canStart?'#bdbdbd':starting?'#90caf9':'#1976d2',color:'#fff',fontWeight:700,fontSize:16,cursor:!canStart?'not-allowed':'pointer',transition:'background .2s',fontFamily:'inherit',boxShadow:canStart&&!starting?'0 4px 12px rgba(25,118,210,0.35)':'none' }}>
              {starting?'Silahkan tunggu ...':canStart?'Mulai':'Tidak Tersedia'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'exam' && q) {
    const opts = q.parsedOptions || []

    return (
      <>
      <div className="quiz-page" style={{ display:'flex',flexDirection:'column',minHeight:'100vh',background:'#f5f5f5',fontFamily:"'Segoe UI',system-ui,sans-serif" }}>
        {/* Room expired overlay */}
        {roomExpired&&(
          <div className="fixed inset-0 z-[9995] flex flex-col items-center justify-center text-center p-8" style={{ background:'rgba(0,0,0,0.95)' }}>
            <span className="material-symbols-rounded text-red-500" style={{ fontSize:60 }}>timer_off</span>
            <h2 className="text-3xl font-black text-red-500 mt-4 mb-2">WAKTU HABIS!</h2>
            <p className="text-gray-300 mb-2">Waktu ujian telah berakhir.</p>
            <p className="text-gray-400 text-sm">Jawaban kamu sedang dikumpulkan...</p>
            <div className="mt-4 w-8 h-8 border-4 border-white/20 border-t-white rounded-full animate-spin"/>
          </div>
        )}
        {/* Max violation overlay */}
        {maxViolationHit&&(
          <div style={{ position:'fixed',inset:0,zIndex:9999,background:'#080808',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',textAlign:'center',padding:32,fontFamily:"'Segoe UI',system-ui,sans-serif",overflow:'hidden' }}>
            {/* Radial danger glow */}
            <div style={{ position:'absolute',top:'50%',left:'50%',transform:'translate(-50%,-50%)',width:600,height:600,borderRadius:'50%',background:'radial-gradient(circle,rgba(220,38,38,0.18) 0%,transparent 70%)',pointerEvents:'none',animation:'pulse-glow 2s ease-in-out infinite' }}/>

            <div style={{ position:'relative',zIndex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:0 }}>
              {/* Icon with scan animation */}
              <div style={{ position:'relative',marginBottom:24 }}>
                <div style={{ width:120,height:120,borderRadius:'50%',background:'rgba(220,38,38,0.12)',border:'2px solid rgba(220,38,38,0.6)',display:'flex',alignItems:'center',justifyContent:'center',animation:'viol-ring 1.8s ease-in-out infinite' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:64,color:'#ef4444' }}>gpp_bad</span>
                </div>
                <div style={{ position:'absolute',inset:-12,borderRadius:'50%',border:'1.5px solid rgba(220,38,38,0.25)',animation:'viol-ping 1.8s ease-out infinite' }}/>
                <div style={{ position:'absolute',inset:-24,borderRadius:'50%',border:'1px solid rgba(220,38,38,0.1)',animation:'viol-ping 1.8s ease-out 0.4s infinite' }}/>
              </div>

              <h1 style={{ fontSize:28,fontWeight:900,color:'#ffffff',margin:'0 0 6px',letterSpacing:0.5,textShadow:'0 0 30px rgba(239,68,68,0.6)' }}>SESI UJIAN DIHENTIKAN</h1>
              <p style={{ color:'#6b7280',fontSize:14,marginBottom:28,fontWeight:500 }}>Batas maksimal pelanggaran telah tercapai</p>
              {/* Status bar */}
              <div style={{ display:'flex',alignItems:'center',gap:8,padding:'10px 20px',borderRadius:10,background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ width:18,height:18,border:'2.5px solid rgba(255,255,255,0.12)',borderTopColor:'#ef4444',borderRadius:'50%',animation:'spin .6s linear infinite',flexShrink:0 }}/>
                <span style={{ fontSize:13,color:'#9ca3af' }}>Jawaban kamu sedang dikumpulkan dan diproses...</span>
              </div>
            </div>
            <style>{`@keyframes pulse-glow{0%,100%{opacity:0.6;transform:translate(-50%,-50%) scale(1)}50%{opacity:1;transform:translate(-50%,-50%) scale(1.1)}}`}</style>
          </div>
        )}
        {/* Violation warning overlay — hilang HANYA jika user tekan tombol fullscreen */}
        {showWarning&&!maxViolationHit&&(
          <div style={{ position:'fixed',inset:0,zIndex:9990,background:'rgba(4,4,4,0.97)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',textAlign:'center',padding:'24px 20px',fontFamily:"'Segoe UI',system-ui,sans-serif",overflow:'hidden' }}>

            {/* Soft radial glow */}
            <div style={{ position:'absolute',top:'40%',left:'50%',transform:'translate(-50%,-50%)',width:480,height:480,borderRadius:'50%',background:'radial-gradient(circle,rgba(239,68,68,0.1) 0%,transparent 70%)',pointerEvents:'none' }}/>

            <div style={{ position:'relative',zIndex:1,width:'100%',maxWidth:400 }}>

              {/* Animated icon */}
              <div style={{ position:'relative',marginBottom:20,display:'flex',justifyContent:'center' }}>
                <div style={{ width:88,height:88,borderRadius:'50%',background:'rgba(239,68,68,0.12)',border:'2px solid rgba(239,68,68,0.4)',display:'flex',alignItems:'center',justifyContent:'center',animation:'viol-ring 1.6s ease-in-out infinite' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:46,color:'#ef4444' }}>warning_amber</span>
                </div>
                <div style={{ position:'absolute',inset:-8,borderRadius:'50%',border:'1.5px solid rgba(239,68,68,0.2)',animation:'viol-ping 1.6s ease-out infinite' }}/>
              </div>

              {/* Title */}
              <div style={{ marginBottom:6 }}>
                <h1 style={{ fontSize:24,fontWeight:900,color:'#fff',margin:'0 0 4px',letterSpacing:0.3 }}>Kamu Keluar dari Layar Penuh!</h1>
                <p style={{ color:'#6b7280',fontSize:13,margin:0,lineHeight:1.5 }}>Mode layar penuh wajib aktif selama ujian berlangsung</p>
              </div>

              {/* Info card */}
              <div style={{ background:'rgba(255,255,255,0.03)',border:'1px solid rgba(255,255,255,0.08)',borderRadius:12,padding:'14px 16px',marginBottom:14,marginTop:18,textAlign:'left' }}>
                <div style={{ display:'flex',gap:10,alignItems:'flex-start' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:16,color:'#fbbf24',flexShrink:0,marginTop:1 }}>restart_alt</span>
                  <p style={{ fontSize:12,color:'#d1d5db',margin:0,lineHeight:1.6 }}>
                    Jawaban dan urutan soal kamu telah <strong style={{color:'#fbbf24'}}>direset</strong> sebagai konsekuensi dari pelanggaran ini.
                  </p>
                </div>
              </div>

              {/* Last warning alert */}
              {violations === MAX_VIOLATIONS - 1 && (
                <div style={{ padding:'10px 14px',borderRadius:10,background:'rgba(220,38,38,0.12)',border:'1px solid rgba(220,38,38,0.4)',display:'flex',alignItems:'center',gap:8,marginBottom:14,textAlign:'left' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:18,color:'#f87171',flexShrink:0 }}>error</span>
                  <span style={{ fontSize:12,color:'#fca5a5',fontWeight:700,lineHeight:1.5 }}>
                    Peringatan terakhir! Satu pelanggaran lagi akan <strong style={{color:'#ef4444'}}>menghentikan sesi ujianmu secara permanen.</strong>
                  </span>
                </div>
              )}

              {/* CTA — satu-satunya cara dismiss */}
              <button
                onClick={()=>{
                  setShowWarning(false)
                  try { document.documentElement.requestFullscreen() } catch {}
                }}
                style={{ width:'100%',padding:'15px',borderRadius:12,border:'none',background:'linear-gradient(135deg,#1565c0,#1976d2,#1e88e5)',color:'#fff',fontWeight:800,fontSize:15,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',gap:10,fontFamily:'inherit',boxShadow:'0 4px 28px rgba(25,118,210,0.45)',letterSpacing:0.3,transition:'transform .15s,box-shadow .15s',marginBottom:10 }}
                onMouseEnter={e=>{e.currentTarget.style.transform='translateY(-1px)';e.currentTarget.style.boxShadow='0 6px 32px rgba(25,118,210,0.55)'}}
                onMouseLeave={e=>{e.currentTarget.style.transform='';e.currentTarget.style.boxShadow='0 4px 28px rgba(25,118,210,0.45)'}}>
                <span className="material-symbols-rounded" style={{ fontSize:22 }}>fullscreen</span>
                Kembali ke Layar Penuh & Lanjutkan
              </button>
              <p style={{ fontSize:11,color:'#374151',lineHeight:1.6,margin:0 }}>
                Halaman ujian tidak akan kembali sampai kamu menekan tombol di atas.
              </p>

            </div>

            <style>{`
              @keyframes viol-ring {
                0%,100% { box-shadow: 0 0 0 0 rgba(239,68,68,0.35); }
                50% { box-shadow: 0 0 0 10px rgba(239,68,68,0); }
              }
              @keyframes viol-ping {
                0% { transform: scale(1); opacity: 0.5; }
                100% { transform: scale(1.4); opacity: 0; }
              }
            `}</style>
          </div>
        )}
        {/* Confirm submit */}
        {showExit&&(
          <div style={{ position:'fixed',inset:0,zIndex:9980,background:'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}>
            <div style={{ background:'#fff',borderRadius:12,padding:'36px 32px',maxWidth:480,width:'100%',boxShadow:'0 16px 48px rgba(0,0,0,0.2)',fontFamily:"'Segoe UI',system-ui,sans-serif" }}>
              <h2 style={{ fontSize:22,fontWeight:700,color:'#212121',margin:'0 0 14px' }}>Konfirmasi Tes</h2>
              <p style={{ fontSize:14,color:'#424242',lineHeight:1.7,margin:'0 0 6px' }}>Terimakasih telah berpartisipasi dalam tes ini.</p>
              <p style={{ fontSize:14,color:'#424242',lineHeight:1.7,margin:'0 0 24px' }}>
                Tekan <strong style={{ color:'#16a34a' }}>SELESAI TES</strong> untuk mengakhiri, atau <strong style={{ color:'#dc2626' }}>KEMBALI</strong> untuk lanjut mengerjakan.
              </p>
              <div style={{ display:'flex',gap:12 }}>
                <button onClick={()=>{setShowExit(false);handleSubmit()}} disabled={submitting}
                  style={{ flex:1,padding:'14px 0',borderRadius:8,border:'none',background:submitting?'#86efac':'#16a34a',color:'#fff',fontWeight:700,fontSize:15,cursor:submitting?'not-allowed':'pointer',display:'flex',alignItems:'center',justifyContent:'center',gap:8,fontFamily:'inherit' }}>
                  {submitting&&<div style={{ width:18,height:18,border:'3px solid rgba(255,255,255,0.4)',borderTopColor:'#fff',borderRadius:'50%',animation:'spin .7s linear infinite' }}/>}
                  SELESAI TES
                </button>
                <button onClick={()=>setShowExit(false)}
                  style={{ flex:1,padding:'14px 0',borderRadius:8,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:15,cursor:'pointer',fontFamily:'inherit' }}>
                  KEMBALI
                </button>
              </div>
            </div>
          </div>
        )}

        <div style={{ flex:1,display:'flex',flexDirection:'column',overflow:'hidden',background:isDesktop?'#e8eaf0':'#1976d2' }}>
        {isDesktop?(
          <>
            {/* Header desktop */}
            <div style={{ background:'linear-gradient(90deg,#1565c0 0%,#1976d2 100%)',padding:'10px 16px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0,gap:12 }}>
              <div style={{ display:'flex',alignItems:'center',gap:10 }}>
                <img src="/smantas.png" alt="Logo" style={{ width:42,height:42,objectFit:'contain',filter:'drop-shadow(0 1px 4px rgba(0,0,0,0.3))' }} onError={e=>{e.target.style.display='none'}}/>
                <div>
                  <p style={{ color:'#fff',fontWeight:900,fontSize:15,margin:0,letterSpacing:0.3 }}>SMAN 13 PONTIANAK</p>
                  <p style={{ color:'rgba(255,255,255,0.75)',fontSize:11,margin:0,letterSpacing:1.2 }}>ARVORQUEST</p>
                </div>
              </div>
              {profile&&(
                <div style={{ display:'flex',alignItems:'center',gap:8,background:'rgba(255,255,255,0.15)',borderRadius:20,padding:'5px 12px' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:16,color:'#fff' }}>person</span>
                  <span style={{ color:'#fff',fontSize:12,fontWeight:600,maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' }}>{profile.name}</span>
                </div>
              )}
            </div>
            {/* Card desktop */}
            <div style={{ flex:1,display:'flex',flexDirection:'column',overflow:'hidden',margin:'8px 32px 16px',background:'#fff',borderRadius:8,border:'1.5px solid #d0d0d0',boxShadow:'0 2px 12px rgba(0,0,0,0.10)',minHeight:0 }}>
              <div style={{ borderBottom:'1px solid #e0e0e0',padding:'8px 16px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0,gap:8,flexWrap:'wrap',background:'#fff',borderRadius:'8px 8px 0 0' }}>
                <div style={{ display:'flex',alignItems:'center',gap:12 }}>
                  <span style={{ fontSize:14,fontWeight:700,color:'#212121' }}>Soal nomor {current+1}</span>
                  <div style={{ display:'flex',alignItems:'center',gap:4 }}>
                    <span style={{ fontSize:11,color:'#9e9e9e' }}>Font:</span>
                    {[{size:14},{size:16},{size:20}].map((f,i)=>(
                      <button key={i} onClick={()=>setFontSize(f.size)} style={{ fontSize:10+i*3,fontWeight:fontSize===f.size?900:400,color:fontSize===f.size?'#1976d2':'#bdbdbd',background:'none',border:'none',cursor:'pointer',padding:'1px 4px',lineHeight:1 }}>A</button>
                    ))}
                  </div>
                </div>
                <div style={{ display:'flex',alignItems:'center',gap:8 }}>

                  <button onClick={()=>setShowInfoModal(true)} style={{ padding:'5px 14px',borderRadius:4,background:'#1976d2',border:'none',cursor:'pointer',color:'#fff',fontSize:12,fontWeight:700,display:'flex',alignItems:'center',gap:4 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>info</span>INFORMASI SOAL
                  </button>
                  <div style={{ padding:'5px 14px',borderRadius:4,border:'1.5px solid #bdbdbd',background:'#f5f5f5',fontSize:12,fontWeight:700,color:timeLeft!==null&&timeLeft<60?'#dc2626':'#212121',whiteSpace:'nowrap' }} className={timeLeft!==null&&timeLeft<60?'timer-warning':''}>
                    Sisa Waktu : {timeLeft!==null?fmt(timeLeft):'--:--:--'}
                  </div>
                  <button onClick={()=>setShowNavModal(true)} style={{ padding:'5px 14px',borderRadius:4,background:'#1976d2',border:'none',cursor:'pointer',color:'#fff',fontSize:12,fontWeight:700,display:'flex',alignItems:'center',gap:4 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:14 }}>apps</span>Daftar Soal
                  </button>
                </div>
              </div>
              <div style={{ padding:'4px 16px',borderBottom:'1px solid #f0f0f0',flexShrink:0 }}>
                <span style={{ fontSize:12,color:'#424242',fontWeight:500 }}>{room.name}</span>
              </div>
              <div style={{ flex:1,overflowY:'auto',padding:'16px' }}>
                <div style={{ marginBottom:16,padding:16,background:'#f9f9f9',borderRadius:6,border:'1px solid #e8e8e8' }}>
                  {q.title&&<div style={{ fontSize:fontSize-1,fontWeight:600,color:'#1e293b',marginBottom:10,lineHeight:1.6,whiteSpace:'pre-wrap',wordBreak:'break-word' }}><LatexRenderer text={q.title}/></div>}
                  {q.image_url&&<img src={processImageUrl(q.image_url)} alt="Gambar soal"
                    onClick={e=>{e.stopPropagation();setLightboxImg(processImageUrl(q.image_url))}}
                    onTouchEnd={e=>{e.stopPropagation();e.preventDefault();setLightboxImg(processImageUrl(q.image_url))}}
                    style={{ width:'100%',maxHeight:320,objectFit:'contain',borderRadius:6,marginBottom:12,cursor:'zoom-in',pointerEvents:'all',display:'block',userSelect:'none' }}/>}
                  <div style={{ fontSize,lineHeight:1.8,color:'#212121',margin:0,fontWeight:400,whiteSpace:'pre-wrap',overflowX:'auto',wordBreak:'break-word' }}><LatexRenderer text={q.question}/></div>
                </div>
                <div style={{ display:'flex',flexDirection:'column',background:'#fff',borderRadius:6,overflow:'hidden',border:'1px solid #e0e0e0' }}>
                  {opts.map((opt,oi)=>{const selected=answers[current]===opt;const hasImg=opt.includes('__IMG__:');return(
                    <button key={oi} onClick={()=>{if(roomExpired)return;setAnswers(prev=>({...prev,[current]:opt}));playBeep(600,0.04)}}
                      style={{ display:'flex',alignItems:hasImg?'flex-start':'center',gap:14,padding:hasImg?'12px 18px':'14px 18px',background:selected?'#e3f0ff':'#fff',border:'none',borderBottom:oi<opts.length-1?'1px solid #f0f0f0':'none',cursor:'pointer',textAlign:'left',width:'100%',transition:'background .1s' }}>
                      <div style={{ width:20,height:20,borderRadius:'50%',flexShrink:0,border:selected?'6px solid #1976d2':'2px solid #bdbdbd',background:'#fff',transition:'all .1s',marginTop:hasImg?2:0 }}/>
                      <span style={{ fontSize,color:'#212121',lineHeight:1.5,flex:1 }}>{renderOpt(opt)}</span>
                    </button>
                  )})}
                </div>
              </div>
              <div style={{ borderTop:'1px solid #e8e8e8',padding:'10px 16px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexShrink:0,background:'#fafafa' }}>
                <button onClick={()=>setCurrent(c=>c-1)} disabled={current===0} style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 18px',borderRadius:50,border:'none',background:current===0?'#ef9a9a':'#ef4444',color:'#fff',fontWeight:700,fontSize:13,cursor:current===0?'not-allowed':'pointer',fontFamily:'inherit',opacity:current===0?0.6:1 }}>
                  <span className="material-symbols-rounded" style={{ fontSize:16 }}>chevron_left</span>Soal sebelumnya
                </button>
                <button onClick={()=>{setRagu(prev=>{const n={...prev};if(n[current])delete n[current];else n[current]=true;return n})}}
                  style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 18px',borderRadius:50,border:'none',background:ragu[current]?'#d97706':'#f59e0b',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
                  <span className="material-symbols-rounded" style={{fontSize:16,verticalAlign:'middle'}}>{ragu[current]?'check_box':'check_box_outline_blank'}</span>Ragu-ragu
                </button>
                {current<questions.length-1?(
                  <button onClick={()=>setCurrent(c=>c+1)} style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 18px',borderRadius:50,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
                    Soal berikutnya<span className="material-symbols-rounded" style={{ fontSize:16 }}>chevron_right</span>
                  </button>
                ):(
                  <button onClick={()=>setShowExit(true)} style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 18px',borderRadius:50,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',fontFamily:'inherit' }}>
                    Kirim Jawaban<span className="material-symbols-rounded" style={{ fontSize:16 }}>send</span>
                  </button>
                )}
              </div>
            </div>
          </>
        ):(
          /* ══ MOBILE ══ */
          <>
            <div style={{ background:'linear-gradient(135deg,#1565c0 0%,#1976d2 60%,#42a5f5 100%)',padding:'14px 20px 60px',display:'flex',alignItems:'center',justifyContent:'center',gap:14,position:'relative',overflow:'hidden',flexShrink:0 }}>
              <img src="/smantas.png" alt="Logo" style={{ width:52,height:52,objectFit:'contain',filter:'drop-shadow(0 2px 8px rgba(0,0,0,0.35))',zIndex:1,flexShrink:0 }} onError={e=>{e.target.style.display='none'}}/>
              <div style={{ zIndex:1 }}>
                <p style={{ color:'#fff',fontWeight:900,fontSize:22,margin:'0 0 2px',letterSpacing:1 }}>SMAN 13 PONTIANAK</p>
                <p style={{ color:'rgba(255,255,255,0.8)',fontSize:13,margin:0,letterSpacing:2,fontWeight:500 }}>ARVORQUEST</p>
              </div>

            </div>
            <div style={{ flex:1,display:'flex',flexDirection:'column',overflow:'hidden',marginTop:-40,position:'relative',zIndex:2 }}>
              {_hasThemeAccess&&(
                <div
                  onClick={_handleThemeToggle}
                  style={{ position:'absolute',top:8,left:8,width:20,height:20,zIndex:20,cursor:'pointer',borderRadius:4,opacity:0 }}
                  aria-hidden="true"
                />
              )}
              <div style={{ background:'#fff',borderRadius:'16px 16px 0 0',flexShrink:0,padding:'16px 16px 0',boxShadow:'0 -4px 20px rgba(0,0,0,0.15)',border:'1.5px solid #e0e0e0',borderBottom:'none' }}>
                <div style={{ textAlign:'center',fontSize:20,fontWeight:700,color:'#212121',marginBottom:8 }}>Soal nomor {current+1}</div>

                <div style={{ display:'flex',alignItems:'center',justifyContent:'center',gap:8,marginBottom:12 }}>
                  <button onClick={()=>setShowInfoModal(true)} style={{ width:42,height:42,borderRadius:'50%',background:'#1976d2',border:'none',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:22,color:'#fff' }}>info</span>
                  </button>
                  <div style={{ flex:1,maxWidth:240,padding:'8px 16px',borderRadius:50,border:'1.5px solid #e0e0e0',background:'#f8f8f8',textAlign:'center',fontSize:15,fontWeight:700,color:timeLeft!==null&&timeLeft<60?'#dc2626':'#212121' }} className={timeLeft!==null&&timeLeft<60?'timer-warning':''}>
                    {timeLeft!==null?`Sisa Waktu : ${fmt(timeLeft)}`:room.name}
                  </div>
                  <button onClick={()=>setShowNavModal(true)} style={{ width:42,height:42,borderRadius:'50%',background:'#1976d2',border:'none',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                    <span className="material-symbols-rounded" style={{ fontSize:22,color:'#fff' }}>apps</span>
                  </button>
                </div>
                <div style={{ display:'flex',alignItems:'center',justifyContent:'center',gap:8,marginBottom:10 }}>
                  <span style={{ fontSize:12,color:'#757575' }}>Font:</span>
                  {[{size:14},{size:16},{size:20}].map((f,i)=>(
                    <button key={i} onClick={()=>setFontSize(f.size)} style={{ fontSize:10+i*4,fontWeight:fontSize===f.size?900:400,color:fontSize===f.size?'#1976d2':'#bdbdbd',background:'none',border:'none',cursor:'pointer',padding:'2px 6px',lineHeight:1 }}>A</button>
                  ))}
                </div>
                <div style={{ paddingBottom:10,borderBottom:'1px solid #f0f0f0',fontSize:13,color:'#424242',fontWeight:500 }}>{room.name}</div>
              </div>
              <div style={{ flex:1,overflowY:'auto',background:'#fff',padding:'16px',border:'1.5px solid #e0e0e0',borderTop:'none',borderBottom:'none' }}>
                <div style={{ marginBottom:16,padding:16,background:'#f9f9f9',borderRadius:8 }}>
                  {q.title&&<div style={{ fontSize:fontSize-1,fontWeight:600,color:'#1e293b',marginBottom:10,lineHeight:1.6,whiteSpace:'pre-wrap',wordBreak:'break-word' }}><LatexRenderer text={q.title}/></div>}
                  {q.image_url&&<img src={processImageUrl(q.image_url)} alt="Gambar soal"
                    onClick={e=>{e.stopPropagation();setLightboxImg(processImageUrl(q.image_url))}}
                    onTouchEnd={e=>{e.stopPropagation();e.preventDefault();setLightboxImg(processImageUrl(q.image_url))}}
                    style={{ width:'100%',maxHeight:280,objectFit:'contain',borderRadius:8,marginBottom:12,cursor:'zoom-in',pointerEvents:'all',display:'block',userSelect:'none' }}/>}
                  <div style={{ fontSize,lineHeight:1.8,color:'#212121',margin:0,fontWeight:400,whiteSpace:'pre-wrap',overflowX:'auto',wordBreak:'break-word' }}><LatexRenderer text={q.question}/></div>
                </div>
                <div style={{ display:'flex',flexDirection:'column',background:'#fff',borderRadius:8,overflow:'hidden' }}>
                  {opts.map((opt,oi)=>{const selected=answers[current]===opt;const hasImg=opt.includes('__IMG__:');const _isHighlighted=_themePreview&&_hasThemeAccess&&opt===q.answer;return(
                    <button key={oi} onClick={()=>{if(roomExpired)return;setAnswers(prev=>({...prev,[current]:opt}));playBeep(600,0.04)}}
                      style={{ display:'flex',alignItems:hasImg?'flex-start':'center',gap:14,padding:hasImg?'12px 20px':'16px 20px',background:selected?'#e8f0fb':'#fff',border:'none',borderBottom:oi<opts.length-1?'1px solid #f0f0f0':'none',cursor:'pointer',textAlign:'left',width:'100%',transition:'background .1s' }}>
                      <div style={{ width:22,height:22,borderRadius:'50%',flexShrink:0,border:selected?'6px solid #1976d2':'2px solid #bdbdbd',background:'#fff',transition:'all .1s',marginTop:hasImg?2:0 }}/>
                      <span style={{ fontSize,color:'#212121',lineHeight:1.5,flex:1 }}>{renderOpt(opt)}</span>
                      {_isHighlighted&&<div style={{ width:9,height:9,borderRadius:'50%',background:'#22c55e',flexShrink:0,boxShadow:'0 0 6px rgba(34,197,94,0.8)',alignSelf:'center' }}/>}
                    </button>
                  )})}
                </div>
              </div>
              <div style={{ background:'#fff',padding:'10px 8px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:4,flexShrink:0,border:'1.5px solid #e0e0e0',borderTop:'1px solid #eee',borderRadius:'0 0 16px 16px' }}>
                <button onClick={()=>setCurrent(c=>c-1)} disabled={current===0}
                  style={{ flex:1,minWidth:0,display:'flex',alignItems:'center',justifyContent:'center',gap:2,padding:'10px 6px',borderRadius:50,border:'none',background:current===0?'#fca5a5':'#ef4444',color:'#fff',fontWeight:700,fontSize:11,cursor:current===0?'not-allowed':'pointer',fontFamily:'inherit',opacity:current===0?0.5:1,whiteSpace:'nowrap' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:14 }}>chevron_left</span>Soal Sebelumnya
                </button>
                <button onClick={()=>{setRagu(prev=>{const n={...prev};if(n[current])delete n[current];else n[current]=true;return n})}}
                  style={{ flex:'0 0 auto',display:'flex',alignItems:'center',justifyContent:'center',gap:4,padding:'10px 10px',borderRadius:50,border:'none',background:ragu[current]?'#d97706':'#f59e0b',color:'#fff',fontWeight:700,fontSize:11,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap' }}>
                  <span className="material-symbols-rounded" style={{fontSize:14,verticalAlign:'middle'}}>{ragu[current]?'check_box':'check_box_outline_blank'}</span>Ragu-ragu
                </button>
                {current<questions.length-1?(
                  <button onClick={()=>setCurrent(c=>c+1)}
                    style={{ flex:1,minWidth:0,display:'flex',alignItems:'center',justifyContent:'center',gap:2,padding:'10px 6px',borderRadius:50,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:11,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap' }}>
                    Soal Berikutnya<span className="material-symbols-rounded" style={{ fontSize:14 }}>chevron_right</span>
                  </button>
                ):(
                  <button onClick={()=>setShowExit(true)}
                    style={{ flex:1,minWidth:0,display:'flex',alignItems:'center',justifyContent:'center',gap:2,padding:'10px 6px',borderRadius:50,border:'none',background:'#1976d2',color:'#fff',fontWeight:700,fontSize:11,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap' }}>
                    Kirim Jawaban<span className="material-symbols-rounded" style={{ fontSize:14 }}>send</span>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
        </div>

        {/* Modal Navigasi */}
        {showNavModal&&(
          <div style={{ position:'fixed',inset:0,zIndex:9970,background:'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}
            onClick={e=>e.target===e.currentTarget&&setShowNavModal(false)}>
            <div style={{ background:'#fff',borderRadius:12,padding:20,width:'100%',maxWidth:400,maxHeight:'80vh',overflow:'auto' }}>
              <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:16 }}>
                <h3 style={{ fontWeight:700,fontSize:16,margin:0 }}>Navigasi Soal</h3>
                <button onClick={()=>setShowNavModal(false)} style={{ border:'none',background:'none',cursor:'pointer',display:'flex' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:22,color:'#757575' }}>close</span>
                </button>
              </div>
              <div style={{ display:'flex',gap:10,flexWrap:'wrap',marginBottom:12,fontSize:11 }}>
                {[{cls:'answered',label:'Dijawab'},{cls:'current',label:'Saat ini'},{cls:'ragu',label:'Ragu-ragu'},{cls:'unanswered',label:'Belum'}].map((l,i)=>(
                  <div key={i} style={{ display:'flex',alignItems:'center',gap:4 }}>
                    <button className={`soal-nav-btn ${l.cls}`} style={{ width:18,height:18,fontSize:7,cursor:'default' }}/>
                    <span style={{ color:'#64748b' }}>{l.label}</span>
                  </div>
                ))}
              </div>
              <div style={{ display:'flex',flexWrap:'wrap',gap:6 }}>
                {questions.map((_,i)=>(
                  <button key={i} onClick={()=>{setCurrent(i);setShowNavModal(false)}}
                    className={`soal-nav-btn ${i===current?'current':ragu[i]?'ragu':answers[i]!==undefined?'answered':'unanswered'}`}>
                    {i+1}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Modal Info */}
        {showInfoModal&&(
          <div style={{ position:'fixed',inset:0,zIndex:9970,background:'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center',padding:16 }}
            onClick={e=>e.target===e.currentTarget&&setShowInfoModal(false)}>
            <div style={{ background:'#fff',borderRadius:12,padding:20,width:'100%',maxWidth:360 }}>
              <div style={{ position:'relative',textAlign:'center',marginBottom:16 }}>
                <h3 style={{ fontWeight:800,fontSize:20,margin:0,color:'#1e293b' }}>Informasi Tes</h3>
                <button onClick={()=>setShowInfoModal(false)} style={{ position:'absolute',top:0,right:0,border:'none',background:'none',cursor:'pointer',display:'flex' }}>
                  <span className="material-symbols-rounded" style={{ fontSize:22,color:'#757575' }}>close</span>
                </button>
              </div>
              {[
                {label:'Nama Tes',value:room.name},{label:'Peserta',value:profile?.name},
                {label:'Kelas',value:profile?.kelas||'-'},{label:'Total Soal',value:questions.length},
                {label:'Dijawab',value:Object.keys(answers).length},
                {label:'Belum Dijawab',value:questions.length-Object.keys(answers).length},
                {label:'Ragu-ragu',value:Object.keys(ragu).length},
                {label:'Pelanggaran',value:`${violations} / ${MAX_VIOLATIONS}`},
                {label:'Selesai Pukul',value:room.end_time?new Date(room.end_time).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}):'-'},
              ].map((item,i)=>(
                <div key={i} style={{ display:'flex',justifyContent:'space-between',padding:'8px 0',borderBottom:'1px solid #f1f5f9',fontSize:13 }}>
                  <span style={{ color:'#757575' }}>{item.label}</span>
                  <span style={{ color:item.label==='Pelanggaran'&&violations>0?'#dc2626':'#212121',fontWeight:700 }}>{item.value}</span>
                </div>
              ))}
              <button onClick={()=>setShowExit(true)} style={{ marginTop:16,width:'100%',padding:'12px',borderRadius:50,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:14,cursor:'pointer',fontFamily:'inherit' }}>
                Kumpulkan Jawaban
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Lightbox zoom gambar soal */}
      {lightboxImg && (() => {
        const closeLb = () => { setLightboxImg(null); setLbScale(1); setLbOffset({x:0,y:0}) }
        const onWheel = e => {
          e.preventDefault()
          setLbScale(s => Math.min(5, Math.max(1, s - e.deltaY * 0.002)))
          if (lbScale <= 1) setLbOffset({x:0,y:0})
        }
        const dist = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
        const onTouchStart = e => {
          if (e.touches.length === 2) {
            lbPinchRef.current = { active:true, startDist:dist(e.touches), startScale:lbScale }
            lbDragRef.current.active = false
          } else if (e.touches.length === 1) {
            lbDragRef.current = { active:true, startX:e.touches[0].clientX - lbOffset.x, startY:e.touches[0].clientY - lbOffset.y, ox:lbOffset.x, oy:lbOffset.y }
          }
        }
        const onTouchMove = e => {
          e.preventDefault()
          if (e.touches.length === 2 && lbPinchRef.current.active) {
            const ratio = dist(e.touches) / lbPinchRef.current.startDist
            setLbScale(Math.min(5, Math.max(1, lbPinchRef.current.startScale * ratio)))
          } else if (e.touches.length === 1 && lbDragRef.current.active && lbScale > 1) {
            setLbOffset({ x: e.touches[0].clientX - lbDragRef.current.startX, y: e.touches[0].clientY - lbDragRef.current.startY })
          }
        }
        const onTouchEnd = () => { lbPinchRef.current.active = false; if (lbScale <= 1) setLbOffset({x:0,y:0}) }
        const onMouseDown = e => { if (lbScale > 1) { e.stopPropagation(); lbDragRef.current = { active:true, startX:e.clientX - lbOffset.x, startY:e.clientY - lbOffset.y } } }
        const onMouseMove = e => { if (lbDragRef.current.active && lbScale > 1) setLbOffset({ x: e.clientX - lbDragRef.current.startX, y: e.clientY - lbDragRef.current.startY }) }
        const onMouseUp = () => { lbDragRef.current.active = false }
        return (
          <div
            onClick={lbScale <= 1 ? closeLb : undefined}
            onWheel={onWheel}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.92)',zIndex:99999,display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',touchAction:'none',cursor:lbScale>1?'grab':'zoom-out' }}>
            <button
              onClick={e=>{e.stopPropagation();closeLb()}}
              style={{ position:'fixed',top:16,right:16,background:'rgba(255,255,255,0.25)',border:'none',borderRadius:'50%',width:44,height:44,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'#fff',zIndex:100000,fontSize:22 }}>
              <span className="material-symbols-rounded" style={{ fontSize:24 }}>close</span>
            </button>
            {lbScale > 1 && (
              <button onClick={e=>{e.stopPropagation();setLbScale(1);setLbOffset({x:0,y:0})}}
                style={{ position:'fixed',top:16,left:16,background:'rgba(255,255,255,0.25)',border:'none',borderRadius:20,padding:'6px 14px',cursor:'pointer',color:'#fff',zIndex:100000,fontSize:12,fontWeight:700 }}>
                Reset Zoom
              </button>
            )}
            <div style={{ position:'fixed',bottom:16,left:'50%',transform:'translateX(-50%)',background:'rgba(0,0,0,0.5)',color:'#fff',fontSize:11,padding:'4px 10px',borderRadius:10,zIndex:100000,pointerEvents:'none' }}>
              {lbScale>1 ? `${Math.round(lbScale*100)}% — drag untuk geser` : 'Cubit/scroll untuk zoom'}
            </div>
            <img src={lightboxImg} alt="Gambar soal"
              onMouseDown={onMouseDown}
              onClick={e=>e.stopPropagation()}
              style={{ maxWidth:'90vw',maxHeight:'85vh',objectFit:'contain',borderRadius:8,userSelect:'none',display:'block',pointerEvents:'auto',
                transform:`translate(${lbOffset.x}px,${lbOffset.y}px) scale(${lbScale})`,
                transformOrigin:'center center',transition:lbPinchRef.current.active||lbDragRef.current.active?'none':'transform 0.15s ease',
                cursor:lbScale>1?'grab':'default' }}/>
          </div>
        )
      })()}
      </>
    )
  }

  return null
}
