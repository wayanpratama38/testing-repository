import * as XLSX from 'xlsx'

const KELAS_LIST = [
  'X A','X B','X C','X D','X E','X F',
  'XI A','XI B','XI C','XI D','XI E','XI F',
  'XII A','XII B','XII C','XII D','XII E','XII F',
]

export function exportResultsToExcel(results, roomName = 'Ujian', selectedKelas = null) {
  const wb = XLSX.utils.book_new()

  const kelasList = selectedKelas
    ? [selectedKelas]
    : KELAS_LIST.filter(k => results.some(r => r.kelas === k))

  if (kelasList.length === 0) {
    XLSX.utils.book_append_sheet(wb, buildSheet(results, roomName), 'Semua Peserta')
  } else {
    kelasList.forEach(kelas => {
      const filtered = results.filter(r => r.kelas === kelas)
      if (!filtered.length) return
      XLSX.utils.book_append_sheet(wb, buildSheet(filtered, roomName, kelas), `Kelas ${kelas}`.substring(0, 31))
    })
  }

  const filename = selectedKelas
    ? `Hasil_${roomName}_Kelas_${selectedKelas.replace(' ','_')}.xlsx`
    : `Hasil_${roomName}_Semua_Kelas.xlsx`

  XLSX.writeFile(wb, filename)
}

function buildSheet(results, roomName, kelas = null) {
  const now  = new Date().toLocaleDateString('id-ID', { day:'numeric', month:'long', year:'numeric' })
  const title = kelas ? `${roomName} — Kelas ${kelas}` : roomName

  const rows = [
    [title],
    [`Tanggal: ${now}`, '', kelas ? `Kelas: ${kelas}` : 'Semua Kelas'],
    [],
    ['No', 'Nama Siswa', 'Kelas', 'Nilai'],
  ]

  results.forEach((r, i) => {
    rows.push([i + 1, r.user_name || '-', r.kelas || '-', r.score])
  })

  const scores = results.map(r => r.score)
  const avg = scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : 0
  rows.push(
    [],
    ['Jumlah Peserta', results.length],
    ['Nilai Rata-rata', avg],
    ['Nilai Tertinggi', scores.length ? Math.max(...scores) : '-'],
    ['Nilai Terendah',  scores.length ? Math.min(...scores) : '-'],
  )

  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = [{ wch:4 }, { wch:30 }, { wch:8 }, { wch:8 }]
  ws['!merges'] = [{ s:{r:0,c:0}, e:{r:0,c:3} }]
  return ws
}

export { KELAS_LIST }
