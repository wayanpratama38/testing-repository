export default function LoadingScreen({ message = 'Memuat...' }) {
  return (
    <div style={{
      position:'fixed', inset:0, zIndex:9999,
      background:'#f0f2f5',
      display:'flex', flexDirection:'column',
      alignItems:'center', justifyContent:'center',
      fontFamily:"'Segoe UI',system-ui,sans-serif",
    }}>
      <div style={{ height:4, position:'absolute', top:0, left:0, right:0, background:'linear-gradient(90deg,#1565c0,#42a5f5)' }}/>

      <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:16 }}>
        <div style={{ display:'flex', gap:8 }}>
          {[0,1,2].map(i => (
            <div key={i} style={{
              width:10, height:10, borderRadius:'50%',
              background:'#1976d2',
              animation:`bounce 1.2s ease-in-out ${i*0.2}s infinite`,
            }}/>
          ))}
        </div>
        <p style={{ fontSize:14, fontWeight:500, color:'#64748b', margin:0 }}>{message}</p>
      </div>

      <style>{`
        @keyframes bounce {
          0%,80%,100% { transform:scale(0.6); opacity:0.4; }
          40%          { transform:scale(1);   opacity:1; }
        }
      `}</style>
    </div>
  )
}
