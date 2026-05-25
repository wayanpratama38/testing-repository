// ─── Import Soal — Multi Format ─────────────────────────────────────────────
// Format yang didukung:
//  .xlsx / .xls  — Excel
//  .csv          — CSV
//  .docx / .doc  — Word
//  .txt          — Plain text
//  .json         — JSON array
//
// Image options: gunakan prefix __IMG__: pada teks pilihan
//  Contoh: "__IMG__:https://url.com/gambar.png"
//  Atau teks + gambar: "Teks pilihan__IMG__:https://url.com/gambar.png"

import * as XLSX from 'xlsx'
import mammoth from 'mammoth'

// ── Excel ────────────────────────────────────────────────────────────────────
export async function parseExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result)
        const wb = XLSX.read(data, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })
        resolve(rowsToQuestions(rows))
      } catch (err) {
        reject(new Error('Gagal membaca file Excel: ' + err.message))
      }
    }
    reader.onerror = () => reject(new Error('Gagal membaca file'))
    reader.readAsArrayBuffer(file)
  })
}

// ── CSV ──────────────────────────────────────────────────────────────────────
export async function parseCSVFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'string' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })
        resolve(rowsToQuestions(rows))
      } catch (err) {
        reject(new Error('Gagal membaca CSV: ' + err.message))
      }
    }
    reader.onerror = () => reject(new Error('Gagal membaca file'))
    reader.readAsText(file, 'UTF-8')
  })
}

// ── Konversi HTML mammoth ke teks dengan marker bold/italic ─────────────────
function htmlToFormattedText(html) {
  return html
    // Bold/italic/underline: hapus tag, pertahankan teks saja
    // (jangan jadikan **...**  karena akan merusak regex parser)
    .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_,t) => t)
    .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi,        (_,t) => t)
    .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi,                       (_,t) => t)
    // Paragraf & line break → newline
    .replace(/<\/p>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/li>/gi, '\n').replace(/<\/h[1-6]>/gi, '\n')
    // Hapus semua tag sisanya
    .replace(/<[^>]+>/g, '')
    // Decode HTML entities
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
}

// ── Word ─────────────────────────────────────────────────────────────────────
export async function parseWordFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = async (e) => {
      try {
        // Gunakan convertToHtml agar bold/italic/underline bisa dipreserve
        const result = await mammoth.convertToHtml({ arrayBuffer: e.target.result })
        const formattedText = htmlToFormattedText(result.value)
        resolve(parseTextToQuestions(formattedText))
      } catch (err) {
        reject(new Error('Gagal membaca file Word: ' + err.message))
      }
    }
    reader.onerror = () => reject(new Error('Gagal membaca file'))
    reader.readAsArrayBuffer(file)
  })
}

// ── TXT ──────────────────────────────────────────────────────────────────────
export async function parseTxtFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        resolve(parseTextToQuestions(e.target.result))
      } catch (err) {
        reject(new Error('Gagal membaca file TXT: ' + err.message))
      }
    }
    reader.onerror = () => reject(new Error('Gagal membaca file'))
    reader.readAsText(file, 'UTF-8')
  })
}

// ── JSON ─────────────────────────────────────────────────────────────────────
export async function parseJsonFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const raw = JSON.parse(e.target.result)
        const arr = Array.isArray(raw) ? raw : raw.soal || raw.questions || raw.data || []
        const questions = arr.map(item => {
          const opts = item.options || item.pilihan || item.choices ||
            ['a','b','c','d','e']
              .map(l => item[`option_${l}`] || item[`opsi_${l}`] || item[l])
              .filter(Boolean)
          // Gabungkan teks + gambar pilihan jika ada option_images
          const optImages = item.option_images || []
          const mergedOpts = opts.map((o, i) => {
            const img = optImages[i] || ''
            return mergeTextImage(o.toString().trim(), img)
          })
          const rawAnswer = String(item.answer || item.jawaban || item.kunci || '').trim()
          const rawPoints = String(item.points || item.poin || item.bobot || '').trim()
          const rawTitle  = stripQuotes((item.title || item.judul || '').toString().trim())
          const rawImg    = (item.image_url || item.gambar || '').toString().trim()
          const letters   = ['A','B','C','D','E']
          let answerValue
          if (isDash(rawAnswer) || !rawAnswer) {
            answerValue = randomAnswer(mergedOpts)
          } else if (letters.includes(rawAnswer.toUpperCase())) {
            answerValue = mergedOpts[letters.indexOf(rawAnswer.toUpperCase())] || rawAnswer
          } else {
            answerValue = rawAnswer
          }
          return {
            title:     isDash(rawTitle) ? '' : rawTitle,
            question:  (item.question || item.soal || item.pertanyaan || '').toString().trim(),
            options:   mergedOpts,
            answer:    answerValue.toString().trim(),
            points:    isDash(rawPoints) ? 0 : (parseInt(rawPoints) || 0),
            image_url: isDash(rawImg) ? '' : rawImg,
          }
        }).filter(q => q.question && q.options.length >= 2)
        resolve(questions)
      } catch (err) {
        reject(new Error('Gagal membaca JSON: ' + err.message))
      }
    }
    reader.onerror = () => reject(new Error('Gagal membaca file'))
    reader.readAsText(file, 'UTF-8')
  })
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Gabungkan teks pilihan dengan URL gambar menggunakan prefix __IMG__: */
function mergeTextImage(text, imgUrl) {
  const t = (text || '').trim()
  const u = (imgUrl || '').trim()
  if (!u) return t
  if (!t) return `__IMG__:${u}`
  return `${t}__IMG__:${u}`
}

/** Hapus tanda kutip di awal/akhir string */
function stripQuotes(s) {
  return s.replace(/^["'""'']|["'""'']$/g, '').trim()
}

function isDash(val) {
  return !val || /^\s*[-–—]\s*$/.test(val.toString())
}

function randomAnswer(opts) {
  if (!opts || opts.length === 0) return ''
  return opts[Math.floor(Math.random() * Math.min(opts.length, 4))]
}

function rowsToQuestions(rows) {
  return rows
    .filter(r => r.question || r.soal || r.pertanyaan)
    .map(r => {
      const rawTitle = stripQuotes((r.title || r.judul || '').toString().trim())
      const title = isDash(rawTitle) ? '' : rawTitle
      const q = r.question || r.soal || r.pertanyaan || ''
      // Teks pilihan
      const tA = (r.option_a || r.a || r.opsi_a || r['Pilihan A'] || r['A'] || '').toString().trim()
      const tB = (r.option_b || r.b || r.opsi_b || r['Pilihan B'] || r['B'] || '').toString().trim()
      const tC = (r.option_c || r.c || r.opsi_c || r['Pilihan C'] || r['C'] || '').toString().trim()
      const tD = (r.option_d || r.d || r.opsi_d || r['Pilihan D'] || r['D'] || '').toString().trim()
      const tE = (r.option_e || r.e || r.opsi_e || r['Pilihan E'] || r['E'] || '').toString().trim()
      // Gambar pilihan (opsional)
      const iA = (r.option_image_a || r.gambar_a || r['Gambar A'] || '').toString().trim()
      const iB = (r.option_image_b || r.gambar_b || r['Gambar B'] || '').toString().trim()
      const iC = (r.option_image_c || r.gambar_c || r['Gambar C'] || '').toString().trim()
      const iD = (r.option_image_d || r.gambar_d || r['Gambar D'] || '').toString().trim()
      const iE = (r.option_image_e || r.gambar_e || r['Gambar E'] || '').toString().trim()
      const rawOpts = [
        mergeTextImage(tA, iA), mergeTextImage(tB, iB),
        mergeTextImage(tC, iC), mergeTextImage(tD, iD),
        mergeTextImage(tE, iE),
      ]
      const opts = rawOpts.filter(Boolean)
      const rawAnswer = String(r.answer || r.jawaban || r.kunci || '').trim()
      const rawPoints = String(r.points || r.poin || r.bobot || '').trim()
      // Poin: default 0 jika kosong/strip
      const points = isDash(rawPoints) ? 0 : (parseInt(rawPoints) || 0)
      // Jawaban: random jika kosong/strip
      const letters = ['A','B','C','D','E']
      let answerValue
      if (isDash(rawAnswer) || !rawAnswer) {
        answerValue = randomAnswer(opts)
      } else if (letters.includes(rawAnswer.toUpperCase())) {
        answerValue = rawOpts[letters.indexOf(rawAnswer.toUpperCase())] || rawAnswer
      } else {
        answerValue = rawAnswer
      }
      // image_url: null jika kosong/strip
      const rawImg = (r.image_url || r.gambar || '').toString().trim()
      const image_url = isDash(rawImg) ? '' : rawImg
      return { title, question: q.toString().trim(), options: opts, answer: answerValue.toString().trim(), points, image_url }
    })
    .filter(q => q.question && q.options.length >= 2)
}

// ─── Parser Utama TXT/DOCX ───────────────────────────────────────────────────
function isNewQuestion(line) {
  // Mendukung: "1. teks", "1) teks", "1.\tteks" (tab), "1 . teks"
  return /^(\d+)\s*[.)]\s+\S/.test(line) || /^(\d+)\s*[.)]\t\S/.test(line)
}
function isHeaderLine(line) {
  return /^={3,}/.test(line) || /^-{3,}/.test(line) || /^FORMAT\s/i.test(line) ||
    /^Petunjuk/i.test(line) || /^=====/.test(line) ||
    /^=+\s*.+\s*=+$/.test(line) || /^[-–—]+$/.test(line) ||
    /^#+\s/.test(line) || // heading markdown dari mammoth
    /^•\s/.test(line)     // bullet list (petunjuk)
}
function isOptionLine(line) {
  return /^([A-Ea-e])\s*[.)]\s+.+/.test(line)
}
function isAnswerLine(line) {
  // Support: "Jawaban: A", "Jawaban: GambarA", "Jawaban: ImageA", "Jawaban: -"
  return /^(?:Jawaban|Kunci|Answer)\s*[:=]\s*([A-Ea-e]|[-–—]|(?:Gambar|Image)[A-Ea-e])/i.test(line)
}
function isPointsLine(line) {
  return /^(?:Poin|Points|Bobot)\s*[:=]\s*(\d+|[-–—])/i.test(line)
}
function isTitleLine(line) {
  return /^(?:Judul|Title)\s*[:=]\s*.*/i.test(line)
}
function isImageLine(line) {
  return /^(?:Gambar|Image|image_url)\s*[:=]\s*(https?:\/\/.+|[-–—])/i.test(line)
}
function isOptionImageLine(line) {
  // "GambarA: url" atau "ImageA: url" — bisa standalone (tanpa A. B. C.)
  return /^(?:Gambar|Image)\s*[A-Ea-e]\s*[:=]\s*https?:\/\/.+/i.test(line)
}
function isImageOnlyOptionLine(line) {
  // "GambarA:" tanpa teks pilihan A. sebelumnya — ini ADALAH pilihan itu sendiri
  // Bedakan dari isOptionImageLine dengan memeriksa apakah ada teks pilihan sudah ada
  return /^(?:Gambar|Image)\s*[A-Ea-e]\s*[:=]\s*https?:\/\/.+/i.test(line)
}

/**
 * Deteksi baris "stimulus/teks bacaan untuk nomor X-Y"
 * Contoh: "The text is for number 1-5", "Teks untuk soal nomor 1 sampai 5",
 *         "Bacalah teks berikut untuk menjawab soal nomor 1-4"
 */
function parsePassageMarker(line) {
  const m =
    line.match(/for\s+(?:number|soal|question|nomor)\s+(\d+)\s*[-–to sampai]+\s*(\d+)/i) ||
    line.match(/(?:soal|nomor|pertanyaan|question)\s+(?:nomor\s+)?(\d+)\s*[-–]+\s*(\d+)/i) ||
    line.match(/number\s+(\d+)\s*[-–]+\s*(\d+)/i)
  if (m) return { from: parseInt(m[1]), to: parseInt(m[2]) }
  return null
}

function parseTextToQuestions(text) {
  const rawLines = text.split('\n').map(l => l.trimEnd().replace(/\t/g, ' ').trim())
  const questions = []
  let current = null
  let state = 'pre' // pre = sebelum soal pertama, question, options
  let questionIndex = 0

  // ── Passage/stimulus tracking ──────────────────────────────────────────────
  let passage = ''            // teks bacaan yang sedang dikumpulkan
  let passageRange = null     // { from, to } nomor soal yang memakai passage ini
  let passageLines = []       // akumulasi baris passage

  const passages = []         // [ { from, to, text } ] — semua passage yang ditemukan

  function flushPassage() {
    if (passageRange && passageLines.length) {
      passages.push({
        ...passageRange,
        text: passageLines
          .map(l => l.trim())
          .filter(Boolean)
          .join('\n')
          .trim()
      })
    }
    passage = ''; passageLines = []; passageRange = null
  }

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i]
    if (!line) continue
    if (isHeaderLine(line)) { flushPassage(); continue }

    // ── Deteksi marker stimulus ─────────────────────────────────────────────
    const pm = parsePassageMarker(line)
    if (pm) {
      flushPassage()
      passageRange = pm
      // Kumpulkan baris berikutnya sebagai isi passage hingga soal bernomor dimulai
      i++
      while (i < rawLines.length) {
        const next = rawLines[i]
        if (!next) { i++; continue }
        if (isNewQuestion(next) || isHeaderLine(next) || parsePassageMarker(next)) { i--; break }
        passageLines.push(next)
        i++
      }
      flushPassage()
      continue
    }

    // ── Soal baru ───────────────────────────────────────────────────────────
    const numMatch = line.match(/^(\d+)\s*[.)]\s+(.+)/)
    if (numMatch) {
      if (current?.question) questions.push(finalizeCurrent(current))
      questionIndex++
      const afterNum = numMatch[2].trim()

      // Cek apakah inline judul
      const inlineTitle = afterNum.match(/^(?:Judul|Title)\s*[:=]\s*(.+)/i)
      let titleVal = '', questionVal = afterNum
      if (inlineTitle) {
        titleVal = stripQuotes(inlineTitle[1].trim())
        questionVal = ''
      }

      // Cari passage yang berlaku untuk nomor soal ini
      const applicablePassage = passages.find(p => questionIndex >= p.from && questionIndex <= p.to)
      if (applicablePassage && !titleVal) {
        // Passage selalu jadi title (tampil terpisah di atas pertanyaan),
        // tidak di-prepend ke question agar tidak menumpuk teks
        titleVal = applicablePassage.text
      }

      current = {
        title: titleVal, question: questionVal,
        options: [], optionImages: ['','','','',''],
        answer: '', points: 10, image_url: '',
        _num: questionIndex,
      }
      state = 'question'
      continue
    }

    if (!current) continue

    // ── Field khusus ─────────────────────────────────────────────────────────
    if (isTitleLine(line)) {
      const m = line.match(/^(?:Judul|Title)\s*[:=]\s*(.*)/i)
      if (m) {
        const val = m[1].trim()
        current.title = isDash(val) ? '' : stripQuotes(val)
      }
      continue
    }
    if (isImageLine(line)) {
      const m = line.match(/^(?:Gambar|Image|image_url)\s*[:=]\s*(.+)/i)
      if (m) {
        const val = m[1].trim()
        current.image_url = isDash(val) ? '' : val
      }
      continue
    }
    if (isOptionImageLine(line)) {
      const m = line.match(/^(?:Gambar|Image)\s*([A-Ea-e])\s*[:=]\s*(.+)/i)
      if (m) {
        const idx = 'abcde'.indexOf(m[1].toLowerCase())
        if (idx >= 0) {
          current.optionImages[idx] = m[2].trim()
          // Jika belum ada pilihan teks untuk index ini, tambahkan slot kosong
          while (current.options.length <= idx) current.options.push('')
          state = 'options'
        }
      }
      continue
    }
    if (isAnswerLine(line)) {
      const mImg = line.match(/^(?:Jawaban|Kunci|Answer)\s*[:=]\s*(?:Gambar|Image)\s*([A-Ea-e])/i)
      const mLetter = line.match(/^(?:Jawaban|Kunci|Answer)\s*[:=]\s*([A-Ea-e]|[-–—])/i)
      if (mImg) {
        // "Jawaban: GambarA" → resolve ke gambar di optionImages[idx]
        const idx = 'abcde'.indexOf(mImg[1].toLowerCase())
        const img = current.optionImages[idx] || ''
        const opt = current.options[idx] || ''
        current.answer = img ? mergeTextImage(opt, img) : ('__IMGIDX__' + idx)
      } else if (mLetter) {
        if (isDash(mLetter[1])) {
          current.answer = '__random__'
        } else {
          const idx = ['a','b','c','d','e'].indexOf(mLetter[1].toLowerCase())
          const opt = current.options[idx] || ''
          const img = current.optionImages[idx] || ''
          current.answer = mergeTextImage(opt, img) || mLetter[1].toUpperCase()
        }
      }
      continue
    }
    if (isPointsLine(line)) {
      const m = line.match(/^(?:Poin|Points|Bobot)\s*[:=]\s*(\d+|[-–—])/i)
      if (m) current.points = isDash(m[1]) ? 0 : (parseInt(m[1]) || 0)
      continue
    }

    // ── Pilihan jawaban ───────────────────────────────────────────────────────
    if (isOptionLine(line)) {
      const m = line.match(/^([A-Ea-e])\s*[.)]\s+(.+)/)
      if (m) {
        const optText = m[2].trim()
        const isDirectImg = /^https?:\/\/.+\.(jpg|jpeg|png|gif|webp|svg)(\?.*)?$/i.test(optText)
        current.options.push(isDirectImg ? `__IMG__:${optText}` : optText)
        state = 'options'
      }
      continue
    }

    // ── Continuation ──────────────────────────────────────────────────────────
    if (state === 'question' && !isNewQuestion(line)) {
      current.question += (current.question ? '\n' : '') + line
    } else if (state === 'options' && current.options.length > 0 && !isNewQuestion(line)) {
      current.options[current.options.length - 1] += ' ' + line
    }
  }

  if (current?.question) questions.push(finalizeCurrent(current))
  return questions.filter(q => q.question && q.options.length >= 2)
}

function finalizeCurrent(current) {
  // Tentukan jumlah slot pilihan: maks dari options.length dan optionImages yang terisi
  const imgCount = (current.optionImages || []).filter(Boolean).length
  const slotCount = Math.max(current.options.length, imgCount)
  // Gabungkan teks pilihan dengan gambar pilihan
  const opts = Array.from({ length: slotCount }, (_, i) => {
    const img = current.optionImages?.[i] || ''
    const text = (current.options[i] || '').replace(/\n+$/, '').trim()
    return mergeTextImage(text, img)
  }).filter(Boolean)
  // Resolve jawaban: __IMGIDX__n → gunakan opts[n]; __random__ → random
  let answer = current.answer
  if (!answer || answer === '__random__') {
    answer = randomAnswer(opts)
  } else if (answer.startsWith('__IMGIDX__')) {
    const idx = parseInt(answer.replace('__IMGIDX__',''))
    answer = opts[idx] || randomAnswer(opts)
  }
  // Poin default 0 jika tidak diset
  const points = typeof current.points === 'number' ? current.points : 0
  return {
    title:     (current.title || '').trim(),
    question:  current.question.replace(/^\n+/, '').replace(/\n+$/, '').trimStart(),
    options:   opts,
    answer,
    points,
    image_url: current.image_url || '',
  }
}

// ── Router ───────────────────────────────────────────────────────────────────
export function getFileParser(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) return parseExcelFile
  if (name.endsWith('.docx') || name.endsWith('.doc')) return parseWordFile
  if (name.endsWith('.csv'))  return parseCSVFile
  if (name.endsWith('.txt'))  return parseTxtFile
  if (name.endsWith('.json')) return parseJsonFile
  return null
}

// ── Template Generator ───────────────────────────────────────────────────────
export function downloadTemplateExcel() {
  const headers = [
    'title','question',
    'option_a','option_b','option_c','option_d','option_e',
    'option_image_a','option_image_b','option_image_c','option_image_d','option_image_e',
    'answer','points','image_url'
  ]
  const ws = XLSX.utils.aoa_to_sheet([
    headers,
    // Soal biasa
    ['','Ibu kota Indonesia adalah?','Jakarta','Surabaya','Bandung','Medan','','','','','','','A',10,''],
    // Soal dengan gambar di soal
    ['Perhatikan gambar!','Proses yang ditunjukkan panah nomor 2 adalah...','Evaporasi','Kondensasi','Presipitasi','Infiltrasi','','','','','','','B',10,'https://contoh.com/siklus-air.png'],
    // Soal dengan gambar di pilihan (option_image)
    ['Perhatikan gambar berikut!','Manakah yang menunjukkan sel hewan?','','','','','','https://contoh.com/sel-a.png','https://contoh.com/sel-b.png','https://contoh.com/sel-c.png','https://contoh.com/sel-d.png','','C',10,''],
    // Soal dengan teks + gambar di pilihan
    ['','Perhatikan gambar di bawah. Bangun apakah yang memiliki sudut terbesar?','Segitiga','Persegi','Pentagon','Heksagon','','https://contoh.com/segitiga.png','https://contoh.com/persegi.png','https://contoh.com/pentagon.png','https://contoh.com/heksagon.png','','D',10,''],
    // Soal kode
    ['Perhatikan kode:','Apa output dari program tersebut?','5','6','Error','0','','','','','','','B',15,''],
  ])
  const colWidths = [28,38,18,18,18,18,18,35,35,35,35,35,8,8,35]
  ws['!cols'] = colWidths.map(w => ({ wch: w }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Soal')
  XLSX.writeFile(wb, 'template_soal_arvorquest.xlsx')
}

export function downloadTemplateTxt() {
  const content = `FORMAT IMPORT SOAL ARVORQUEST
==============================
PETUNJUK PENULISAN:
- Setiap soal diawali dengan nomor (contoh: 1. atau 1))
- Pilihan jawaban diawali A. B. C. D. E.
- Jawaban: diikuti huruf A/B/C/D/E
- Poin: diikuti angka (opsional, default 10)
- Judul: teks judul/konteks di atas soal (opsional)
- Gambar: URL gambar soal (opsional)
- GambarA:/GambarB: URL gambar untuk pilihan (opsional)
- LaTeX: $...$ atau \\texttt{kode}
- Kimia: $\\ce{rumus}$ — contoh: $\\ce{H2O}$, $\\ce{CO2}$
- Teks bacaan: tulis "The text is for number 1-3" lalu paragrafnya
==============================

The text is for number 1-3

Pak Ahmad adalah seorang nelayan yang tinggal di desa pesisir kecil di Indonesia. Sementara nelayan lain sibuk menangkap ikan sebanyak-banyaknya, Pak Ahmad memperhatikan sesuatu yang mengkhawatirkan: garis pantai terus terkikis dan hutan bakau yang dulu lebat kini menghilang, digantikan oleh tambak udang dan bangunan.

Para warga menertawakannya saat ia mulai menanam bibit bakau kecil di tepi pantai. Namun Pak Ahmad tidak berhenti. Ia menghabiskan uangnya sendiri dan setiap sore selama sepuluh tahun menanam dan merawat pohon-pohon itu.

Suatu malam, badai dahsyat menghantam desa. Rumah-rumah di dekat pantai hancur diterjang ombak pasang, kecuali area di belakang hutan bakau milik Pak Ahmad yang kini sudah lebat. Pepohonan itu bertindak sebagai penghalang alami, memecah kekuatan ombak dan menyelamatkan puluhan rumah.

1. Apa gagasan utama cerita tentang Pak Ahmad?
A. Pak Ahmad adalah nelayan berbakat
B. Hutan bakau dapat melindungi desa pesisir dari badai
C. Desa tersebut hancur diterjang badai
D. Warga membantu Pak Ahmad menanam bakau
Jawaban: B
Poin: 10

2. Berapa lama Pak Ahmad menanam bakau?
A. 5 tahun
B. 8 tahun
C. 10 tahun
D. 15 tahun
Jawaban: C
Poin: 10

3. Apa yang terjadi pada rumah di belakang hutan bakau Pak Ahmad saat badai?
A. Semuanya hancur total
B. Terendam banjir
C. Selamat dari terjangan ombak
D. Dipindahkan ke tempat lebih tinggi
Jawaban: C
Poin: 10

4. Judul: Perhatikan reaksi kimia berikut!
Diketahui: $\\Delta H_f\\, CO_2 = -394$ kJ/mol, $\\Delta H_f\\, H_2O = -286$ kJ/mol, $\\Delta H_f\\, CH_4 = -75$ kJ/mol.
Persamaan reaksi pembakaran metana: $\\ce{CH4 + 2O2 -> CO2 + 2H2O}$
Perubahan entalpi ($\\Delta H$) reaksi tersebut adalah...
A. $-890$ kJ/mol
B. $-605$ kJ/mol
C. $+890$ kJ/mol
D. $-755$ kJ/mol
Jawaban: A
Poin: 15

5. Sebuah benda bermassa $m = 2$ kg dilempar vertikal ke atas dengan kecepatan awal $v_0 = 20$ m/s. Jika $g = 10$ m/s², ketinggian maksimum yang dicapai benda adalah...
A. $10$ m
B. $15$ m
C. $20$ m
D. $25$ m
Jawaban: C
Poin: 15

6. Dalam Al-Qur'an surah Al-Baqarah ayat 183, Allah mewajibkan puasa Ramadan kepada orang-orang yang beriman. Hikmah utama dari ibadah puasa adalah...
A. Melatih kesabaran dan meningkatkan ketakwaan
B. Mengurangi berat badan secara alami
C. Mempererat hubungan sosial antar tetangga
D. Melatih disiplin waktu dalam bekerja
Jawaban: A
Poin: 10

7. Judul: Perhatikan gambar siklus air berikut!
Gambar: https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Water_cycle.png/800px-Water_cycle.png
Proses yang ditunjukkan oleh panah nomor 2 adalah...
A. Evaporasi
B. Kondensasi
C. Presipitasi
D. Infiltrasi
Jawaban: B
Poin: 10
`
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = 'template_soal_arvorquest.txt'; a.click()
}

export async function downloadTemplateDocx() {
  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, BorderStyle,
  } = await import('docx')
  const { saveAs } = await import('file-saver')

  const bold = (text) => new TextRun({ text, bold: true })
  const normal = (text) => new TextRun({ text })
  const heading = (text) =>
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, bold: true })] })
  const para = (...runs) => new Paragraph({ children: runs })
  const hr = () => new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'AAAAAA', space: 1 } }, children: [] })
  const blank = () => new Paragraph({ children: [] })

  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: 'FORMAT IMPORT SOAL ARVORQUEST — WORD (.docx)', bold: true })],
        }),
        hr(), blank(),
        heading('Petunjuk Penulisan:'),
        para(normal('• Setiap soal diawali dengan nomor (contoh: 1. atau 1))')),
        para(normal('• Pilihan jawaban diawali A.  B.  C.  D.  atau  E.')),
        para(normal('• Jawaban: diikuti huruf A / B / C / D / E')),
        para(normal('• Poin: diikuti angka (opsional, default 10)')),
        para(normal('• Judul: teks yang tampil di atas soal/gambar (opsional)')),
        para(normal('• Gambar: URL gambar yang akan tampil setelah teks soal (opsional)')),
        para(normal('• Soal multi-baris: tekan Enter dan lanjutkan teks di baris berikutnya')),
        para(normal('• LaTeX: gunakan $...$ atau \\texttt{kode}')),
        para(normal('• Kimia: gunakan $\\ce{rumus}$ — contoh: $\\ce{H2O}$, $\\ce{CO2 + H2O -> H2CO3}$')),
        para(normal('• Teks bacaan: tulis "The text is for number 1-3" lalu paragrafnya di bawah')),
        blank(), hr(), blank(),

        // === CONTOH 1: Teks cerita + soal reading ===
        heading('Contoh 1 — Soal Bahasa (Teks Bacaan + Soal)'),
        blank(),
        para(normal('The text is for number 1-3')),
        blank(),
        para(normal('Pak Ahmad adalah seorang nelayan yang tinggal di desa pesisir kecil di Indonesia. Sementara nelayan lain sibuk menangkap ikan sebanyak-banyaknya, Pak Ahmad memperhatikan sesuatu yang mengkhawatirkan: garis pantai terus terkikis dan hutan bakau yang dulu lebat kini menghilang, digantikan oleh tambak udang dan bangunan.')),
        blank(),
        para(normal('Para warga menertawakannya saat ia mulai menanam bibit bakau kecil di tepi pantai. Namun Pak Ahmad tidak berhenti. Ia menghabiskan uangnya sendiri dan setiap sore selama sepuluh tahun menanam dan merawat pohon-pohon itu.')),
        blank(),
        para(normal('Suatu malam, badai dahsyat menghantam desa. Rumah-rumah di dekat pantai hancur diterjang ombak pasang, kecuali area di belakang hutan bakau milik Pak Ahmad yang kini sudah lebat. Pepohonan itu bertindak sebagai penghalang alami, memecah kekuatan ombak dan menyelamatkan puluhan rumah.')),
        blank(),
        para(bold('1. Apa gagasan utama cerita tentang Pak Ahmad?')),
        para(normal('A. Pak Ahmad adalah nelayan berbakat')),
        para(normal('B. Hutan bakau dapat melindungi desa pesisir dari badai')),
        para(normal('C. Desa tersebut hancur diterjang badai')),
        para(normal('D. Warga membantu Pak Ahmad menanam bakau')),
        para(bold('Jawaban: '), normal('B')),
        para(bold('Poin: '), normal('10')),
        blank(),
        para(bold('2. Berapa lama Pak Ahmad menanam bakau?')),
        para(normal('A. 5 tahun')),
        para(normal('B. 8 tahun')),
        para(normal('C. 10 tahun')),
        para(normal('D. 15 tahun')),
        para(bold('Jawaban: '), normal('C')),
        para(bold('Poin: '), normal('10')),
        blank(),
        para(bold('3. Apa yang terjadi pada rumah di belakang hutan bakau Pak Ahmad saat badai?')),
        para(normal('A. Semuanya hancur total')),
        para(normal('B. Terendam banjir')),
        para(normal('C. Selamat dari terjangan ombak')),
        para(normal('D. Dipindahkan ke tempat lebih tinggi')),
        para(bold('Jawaban: '), normal('C')),
        para(bold('Poin: '), normal('10')),
        blank(), hr(), blank(),

        // === CONTOH 2: Kimia (LaTeX + persamaan reaksi) ===
        heading('Contoh 2 — Soal Kimia (dengan LaTeX)'),
        blank(),
        para(bold('4. '), bold('Judul: '), normal('Perhatikan reaksi kimia berikut!')),
        para(normal('Diketahui: $\\Delta H_f\\, CO_2 = -394$ kJ/mol, $\\Delta H_f\\, H_2O = -286$ kJ/mol, $\\Delta H_f\\, CH_4 = -75$ kJ/mol.')),
        para(normal('Persamaan reaksi pembakaran metana: $\\ce{CH4 + 2O2 -> CO2 + 2H2O}$')),
        para(normal('Perubahan entalpi ($\\Delta H$) reaksi tersebut adalah...')),
        para(normal('A. $-890$ kJ/mol')),
        para(normal('B. $-605$ kJ/mol')),
        para(normal('C. $+890$ kJ/mol')),
        para(normal('D. $-755$ kJ/mol')),
        para(bold('Jawaban: '), normal('A')),
        para(bold('Poin: '), normal('15')),
        blank(),
        para(bold('5. '), bold('Judul: '), normal('Perhatikan data berikut!')),
        para(normal('Gas $\\ce{N2}$ dan $\\ce{H2}$ bereaksi menurut persamaan: $\\ce{N2 + 3H2 <=> 2NH3}$')),
        para(normal('Jika 2 mol $\\ce{N2}$ dan 6 mol $\\ce{H2}$ direaksikan, mol $\\ce{NH3}$ yang dihasilkan adalah...')),
        para(normal('A. 2 mol')),
        para(normal('B. 4 mol')),
        para(normal('C. 6 mol')),
        para(normal('D. 8 mol')),
        para(bold('Jawaban: '), normal('B')),
        para(bold('Poin: '), normal('15')),
        blank(), hr(), blank(),

        // === CONTOH 3: Fisika ===
        heading('Contoh 3 — Soal Fisika (dengan rumus)'),
        blank(),
        para(bold('6. Sebuah benda bermassa $m = 2$ kg dilempar vertikal ke atas dengan kecepatan awal $v_0 = 20$ m/s. Jika $g = 10$ m/s², ketinggian maksimum yang dicapai adalah...')),
        para(normal('A. $10$ m')),
        para(normal('B. $15$ m')),
        para(normal('C. $20$ m')),
        para(normal('D. $25$ m')),
        para(bold('Jawaban: '), normal('C')),
        para(bold('Poin: '), normal('15')),
        blank(),
        para(bold('7. Sebuah kawat penghantar dialiri arus $I = 5$ A dalam medan magnet $B = 0{,}4$ T. Jika panjang kawat $L = 2$ m dan tegak lurus terhadap medan magnet, gaya Lorentz yang bekerja adalah...')),
        para(normal('A. $2$ N')),
        para(normal('B. $4$ N')),
        para(normal('C. $8$ N')),
        para(normal('D. $10$ N')),
        para(bold('Jawaban: '), normal('B')),
        para(bold('Poin: '), normal('15')),
        blank(), hr(), blank(),

        // === CONTOH 4: Agama Islam ===
        heading('Contoh 4 — Soal Pendidikan Agama Islam'),
        blank(),
        para(bold('8. Dalam Al-Qur\'an surah Al-Baqarah ayat 183, Allah mewajibkan puasa Ramadan. Hikmah utama dari ibadah puasa adalah...')),
        para(normal('A. Melatih kesabaran dan meningkatkan ketakwaan')),
        para(normal('B. Mengurangi berat badan secara alami')),
        para(normal('C. Mempererat hubungan sosial antar tetangga')),
        para(normal('D. Melatih disiplin waktu dalam bekerja')),
        para(bold('Jawaban: '), normal('A')),
        para(bold('Poin: '), normal('10')),
        blank(),
        para(bold('9. Salah satu rukun Islam adalah membayar zakat. Nisab zakat emas adalah 85 gram. Apabila seseorang memiliki emas 100 gram selama satu tahun (haul), zakat yang wajib dibayarkan sebesar...')),
        para(normal('A. 2% dari total emas')),
        para(normal('B. 2,5% dari total emas')),
        para(normal('C. 5% dari total emas')),
        para(normal('D. 10% dari total emas')),
        para(bold('Jawaban: '), normal('B')),
        para(bold('Poin: '), normal('10')),
        blank(), hr(), blank(),

        // === CONTOH 5: Gambar di soal ===
        heading('Contoh 5 — Soal dengan Gambar di Soal'),
        blank(),
        para(bold('10. '), bold('Judul: '), normal('Perhatikan gambar siklus air berikut!')),
        para(bold('Gambar: '), normal('https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Water_cycle.png/800px-Water_cycle.png')),
        para(normal('Proses yang ditunjukkan panah nomor 2 adalah...')),
        para(normal('A. Evaporasi')),
        para(normal('B. Kondensasi')),
        para(normal('C. Presipitasi')),
        para(normal('D. Infiltrasi')),
        para(bold('Jawaban: '), normal('B')),
        para(bold('Poin: '), normal('10')),
        blank(), hr(), blank(),

        // === CONTOH 6: Pilihan gambar ===
        heading('Contoh 6 — Soal dengan Pilihan Berupa Gambar'),
        blank(),
        para(bold('11. Manakah yang menunjukkan sel hewan?')),
        para(bold('GambarA: '), normal('https://contoh.com/sel-a.png')),
        para(bold('GambarB: '), normal('https://contoh.com/sel-b.png')),
        para(bold('GambarC: '), normal('https://contoh.com/sel-c.png')),
        para(bold('GambarD: '), normal('https://contoh.com/sel-d.png')),
        para(bold('Jawaban: '), normal('GambarC')),
        para(bold('Poin: '), normal('10')),
      ],
    }],
  })

  const blob = await Packer.toBlob(doc)
  saveAs(blob, 'template_soal_arvorquest.docx')
}


export function downloadTemplateJson() {
  const data = [
    {
      title: '',
      question: 'Apa gagasan utama cerita tentang Pak Ahmad?',
      options: [
        'Pak Ahmad adalah nelayan berbakat',
        'Hutan bakau dapat melindungi desa pesisir dari badai',
        'Desa tersebut hancur diterjang badai',
        'Warga membantu Pak Ahmad menanam bakau'
      ],
      answer: 'Hutan bakau dapat melindungi desa pesisir dari badai',
      points: 10,
      image_url: ''
    },
    {
      title: 'Perhatikan reaksi kimia berikut!',
      question: 'Perubahan entalpi ($\\Delta H$) reaksi pembakaran metana $\\ce{CH4 + 2O2 -> CO2 + 2H2O}$ jika $\\Delta H_f\\, CO_2 = -394$, $\\Delta H_f\\, H_2O = -286$, $\\Delta H_f\\, CH_4 = -75$ (kJ/mol) adalah...',
      options: ['$-890$ kJ/mol', '$-605$ kJ/mol', '$+890$ kJ/mol', '$-755$ kJ/mol'],
      answer: '$-890$ kJ/mol',
      points: 15,
      image_url: ''
    },
    {
      title: '',
      question: 'Sebuah benda bermassa $m = 2$ kg dilempar vertikal ke atas dengan $v_0 = 20$ m/s dan $g = 10$ m/s². Ketinggian maksimum yang dicapai adalah...',
      options: ['$10$ m', '$15$ m', '$20$ m', '$25$ m'],
      answer: '$20$ m',
      points: 15,
      image_url: ''
    },
    {
      title: '',
      question: 'Dalam Al-Qur\'an surah Al-Baqarah ayat 183, Allah mewajibkan puasa Ramadan. Hikmah utama dari ibadah puasa adalah...',
      options: [
        'Melatih kesabaran dan meningkatkan ketakwaan',
        'Mengurangi berat badan secara alami',
        'Mempererat hubungan sosial antar tetangga',
        'Melatih disiplin waktu dalam bekerja'
      ],
      answer: 'Melatih kesabaran dan meningkatkan ketakwaan',
      points: 10,
      image_url: ''
    },
    {
      title: 'Perhatikan gambar siklus air berikut!',
      question: 'Proses yang ditunjukkan panah nomor 2 adalah...',
      options: ['Evaporasi', 'Kondensasi', 'Presipitasi', 'Infiltrasi'],
      answer: 'Kondensasi',
      points: 10,
      image_url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Water_cycle.png/800px-Water_cycle.png'
    },
    {
      title: '',
      question: 'Manakah yang menunjukkan sel hewan?',
      options: [
        '__IMG__:https://contoh.com/sel-a.png',
        '__IMG__:https://contoh.com/sel-b.png',
        '__IMG__:https://contoh.com/sel-c.png',
        '__IMG__:https://contoh.com/sel-d.png'
      ],
      answer: '__IMG__:https://contoh.com/sel-c.png',
      points: 10,
      image_url: ''
    }
  ]
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = 'template_soal_arvorquest.json'; a.click()
}
