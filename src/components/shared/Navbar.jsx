import { useAuth } from '../../hooks/useAuth'
import { Icon } from './UI'
import { useNavigate } from 'react-router-dom'

export default function Navbar({ onLogoClick }) {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const roleLabel = { admin:'Administrator', guru:'Guru', peserta:'Peserta' }
  const roleBadge = { admin:'badge-admin', guru:'badge-guru', peserta:'badge-peserta' }

  async function handleSignOut() {
    await signOut()
    navigate('/')
  }

  return (
    <>
      <div style={{ height:4, background:'linear-gradient(90deg,#1565c0,#42a5f5)' }}/>
      <nav style={{ background:'#1976d2', color:'#fff', position:'sticky', top:0, zIndex:50, boxShadow:'0 2px 8px rgba(0,0,0,0.2)' }}
        className="flex items-center justify-between px-5 py-2.5">
        <button onClick={onLogoClick||(()=>navigate('/'))}
          className="flex items-center gap-3 hover:opacity-90 transition-opacity"
          style={{ background:'none', border:'none', cursor:'pointer', padding:0 }}>
          <img src="/smantas.png" alt="Logo" style={{ width:38, height:38, objectFit:'contain', filter:'drop-shadow(0 1px 4px rgba(0,0,0,0.3))' }}/>
          <div className="hidden sm:block text-left">
            <p style={{ color:'#fff', fontWeight:800, fontSize:15, margin:0, letterSpacing:0.5, lineHeight:1.2 }}>ARVORQUEST</p>
            <p style={{ color:'rgba(255,255,255,0.75)', fontSize:10, margin:0, letterSpacing:1.5 }}>CBT Application</p>
          </div>
        </button>
        {profile && (
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex flex-col items-end">
              <span style={{ color:'#fff', fontSize:13, fontWeight:600, lineHeight:1.3 }}>{profile.name||'-'}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold mt-0.5 ${roleBadge[profile.role]||'badge-peserta'}`}>
                {profile.custom_role_name||roleLabel[profile.role]||profile.role}
              </span>
            </div>
            <div style={{ width:1, height:28, background:'rgba(255,255,255,0.25)' }}/>
            <button onClick={handleSignOut}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 hover:bg-white/10 transition-colors"
              style={{ color:'#fff', border:'none', cursor:'pointer', background:'transparent', fontFamily:'inherit', fontSize:13, fontWeight:600 }}>
              <Icon name="logout" size="sm"/>
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        )}
      </nav>
    </>
  )
}
