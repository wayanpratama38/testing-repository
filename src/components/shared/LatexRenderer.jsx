// ─── LatexRenderer ───────────────────────────────────────────────────────────
// Render teks yang mengandung:
//   1. LaTeX display:  $$\frac{a}{b}$$
//   2. LaTeX inline:   $x^2 + 1$
//   3. LaTeX commands: \texttt{...} \textbf{...} \textit{...} dll (tanpa $ $)
//   4. \verb|...|  → dikonversi ke \texttt{...} otomatis
//   5. Teks biasa: dirender apa adanya
//
// KaTeX di-load dari CDN di index.html — tersedia sebagai window.katex

import { useMemo } from 'react'

// Regex: apakah string butuh rendering LaTeX?
const NEEDS_RENDER_RE = /\$|\\[a-zA-Z]|\*\*|\*[^*]|__/

// ─── Pre-process ─────────────────────────────────────────────────────────────
// Escape karakter spesial LaTeX di dalam \texttt{...} agar KaTeX tidak error
function escapeTextttArgs(text) {
  return text.replace(/\\texttt\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_m, inner) => {
    const escaped = inner
      .replace(/\\/g, '\\textbackslash{}')
      .replace(/&/g, '\\&')
      .replace(/</g, '{<}')
      .replace(/>/g, '{>}')
      .replace(/#/g, '\\#')
      .replace(/%/g, '\\%')
      .replace(/\^/g, '\\^{}')
      .replace(/~/g, '\\textasciitilde{}')
    return `\\texttt{${escaped}}`
  })
}

// Konversi \verb|code| → \texttt{code}
function preprocessVerb(text) {
  return text.replace(/\\verb([|!+`'"])(.+?)\1/g, (_m, _d, code) => {
    const esc = code.replace(/([{}_^$&#~\\])/g, '\\$1')
    return `\\texttt{${esc}}`
  })
}

// ─── Tokenizer ───────────────────────────────────────────────────────────────
// Pisahkan string menjadi array token:
//   { type: 'text' | 'latex-display' | 'latex-inline' | 'latex-cmd', content }

function tokenize(raw) {
  if (!raw || typeof raw !== 'string') return [{ type: 'text', content: raw || '' }]
  const text = escapeTextttArgs(preprocessVerb(raw))
  const tokens = []
  let i = 0
  const len = text.length

  while (i < len) {
    // ── Display $$...$$
    if (text[i] === '$' && text[i + 1] === '$') {
      const start = i + 2
      const end = text.indexOf('$$', start)
      if (end !== -1) {
        tokens.push({ type: 'latex-display', content: text.slice(start, end) })
        i = end + 2; continue
      }
    }

    // ── Inline $...$
    if (text[i] === '$') {
      let j = i + 1
      while (j < len && text[j] !== '$') j++
      if (j < len) {
        tokens.push({ type: 'latex-inline', content: text.slice(i + 1, j) })
        i = j + 1; continue
      }
    }

    // ── LaTeX command \cmd{...}
    if (text[i] === '\\' && i + 1 < len && /[a-zA-Z]/.test(text[i + 1])) {
      const cmdEnd = findCmdEnd(text, i)
      if (cmdEnd > i) {
        tokens.push({ type: 'latex-cmd', content: text.slice(i, cmdEnd) })
        i = cmdEnd; continue
      }
    }

    // ── Bold **text**
    if (text[i] === '*' && text[i+1] === '*') {
      const end = text.indexOf('**', i + 2)
      if (end !== -1) {
        tokens.push({ type: 'bold', content: text.slice(i + 2, end) })
        i = end + 2; continue
      }
    }

    // ── Italic *text*
    if (text[i] === '*' && text[i+1] !== '*') {
      const end = text.indexOf('*', i + 1)
      if (end !== -1 && end > i + 1) {
        tokens.push({ type: 'italic', content: text.slice(i + 1, end) })
        i = end + 1; continue
      }
    }

    // ── Underline __text__
    if (text[i] === '_' && text[i+1] === '_') {
      const end = text.indexOf('__', i + 2)
      if (end !== -1) {
        tokens.push({ type: 'underline', content: text.slice(i + 2, end) })
        i = end + 2; continue
      }
    }

    // ── Plain text
    let j = i + 1
    while (j < len) {
      if (text[j] === '$') break
      if (text[j] === '\\' && j + 1 < len && /[a-zA-Z]/.test(text[j + 1])) break
      if (text[j] === '*') break
      if (text[j] === '_' && text[j+1] === '_') break
      j++
    }
    tokens.push({ type: 'text', content: text.slice(i, j) })
    i = j
  }

  return tokens.length ? tokens : [{ type: 'text', content: text }]
}

// Cari akhir command termasuk semua argumennya (nested-brace aware)
function findCmdEnd(text, start) {
  let i = start
  if (text[i] === '\\') i++
  while (i < text.length && /[a-zA-Z*]/.test(text[i])) i++

  // optional [...]
  let s = 0
  while (i < text.length && text[i] === '[' && s++ < 3) {
    let d = 1; i++
    while (i < text.length && d > 0) {
      if (text[i] === '[') d++; else if (text[i] === ']') d--; i++
    }
  }
  while (i < text.length && text[i] === ' ') i++

  // required {...} — ambil sebanyak yang ada (misal \frac{a}{b})
  s = 0
  while (i < text.length && text[i] === '{' && s++ < 6) {
    let d = 1; i++
    while (i < text.length && d > 0) {
      if (text[i] === '{') d++; else if (text[i] === '}') d--; i++
    }
    while (i < text.length && text[i] === ' ') i++
  }

  return i
}

// ─── KaTeX Renderer ──────────────────────────────────────────────────────────
function katexRender(content, displayMode = false) {
  try {
    const katex = window.katex
    if (!katex) return null
    return katex.renderToString(content, {
      displayMode,
      throwOnError: false,
      errorColor: '#ef4444',
      strict: false,
      trust: false,
      output: 'html',
      macros: {
        '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}',
        '\\Z': '\\mathbb{Z}', '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}',
      },
    })
  } catch { return null }
}

// Ekstrak teks bersih dari argumen command: \texttt{hello} → "hello"
function extractArg(cmd) {
  const m = [...cmd.matchAll(/\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
  if (m.length) return m.map(x => x[1]).join(' ')
  return cmd.replace(/^\\[a-zA-Z*]+\s*/, '')
}

// ─── Komponen Utama ───────────────────────────────────────────────────────────
export default function LatexRenderer({
  text,
  className = '',
  style = {},
  as: Tag = 'span',
}) {
  const tokens = useMemo(() => tokenize(text), [text])
  const hasKatex = typeof window !== 'undefined' && !!window.katex

  if (!text) return <Tag className={className} style={style}/>

  const hasAnyLatex = tokens.some(t => t.type !== 'text')
  // Bold/italic tidak butuh KaTeX tapi tetap butuh rendering
  const hasBoldItalic = tokens.some(t => ['bold','italic','underline'].includes(t.type))

  // Bold/italic bisa dirender meski KaTeX belum load
  if (!hasKatex) {
    if (hasBoldItalic) {
      // Render bold/italic saja tanpa KaTeX
      return (
        <Tag className={className} style={style}>
          {tokens.map((tok, idx) => {
            if (tok.type === 'bold') return <strong key={idx} style={{fontWeight:700}}>{tok.content}</strong>
            if (tok.type === 'italic') return <em key={idx} style={{fontStyle:'italic'}}>{tok.content}</em>
            if (tok.type === 'underline') return <span key={idx} style={{textDecoration:'underline'}}>{tok.content}</span>
            return <span key={idx}>{tok.content}</span>
          })}
        </Tag>
      )
    }
    return <Tag className={className} style={style}>{stripLatexCommands(text)}</Tag>
  }
  if (!hasAnyLatex) return <Tag className={className} style={style}>{text}</Tag>

  return (
    <Tag className={className} style={{ ...style, wordBreak: 'break-word', whiteSpace: 'pre-wrap', overflowX: 'auto' }}>
      {tokens.map((tok, idx) => {
        if (tok.type === 'text') {
          return <span key={idx}>{tok.content}</span>
        }

        if (tok.type === 'latex-display') {
          const html = katexRender(tok.content, true)
          if (!html) return (
            <span key={idx} style={{ fontFamily:'monospace', color:'#ef4444', fontSize:'0.88em' }}>
              $${tok.content}$$
            </span>
          )
          return (
            <span key={idx}
              dangerouslySetInnerHTML={{ __html: html }}
              style={{ display:'block', textAlign:'center', margin:'10px 0', overflowX:'auto' }}
            />
          )
        }

        if (tok.type === 'latex-inline') {
          const html = katexRender(tok.content, false)
          if (!html) return (
            <span key={idx} style={{ fontFamily:'monospace', color:'#ef4444', fontSize:'0.88em' }}>
              ${tok.content}$
            </span>
          )
          return <span key={idx} dangerouslySetInnerHTML={{ __html: html }}/>
        }

        if (tok.type === 'latex-cmd') {
          // Coba render langsung (KaTeX support \texttt, \textbf, dll)
          let html = katexRender(tok.content, false)
          if (html) return <span key={idx} dangerouslySetInnerHTML={{ __html: html }}/>

          // Fallback: ekstrak teks di dalam argumen, tampilkan sebagai <code>
          const inner = extractArg(tok.content)
          const isTt = /^\\text(tt|rm|sf|sc)|^\\mathtt/.test(tok.content)
          return (
            <code key={idx} style={{
              fontFamily: 'Consolas, "Courier New", monospace',
              fontSize: '0.88em',
              background: isTt ? 'rgba(0,0,0,0.06)' : 'transparent',
              padding: isTt ? '1px 4px' : '0',
              borderRadius: 4,
              fontWeight: /^\\text(bf|up)|^\\mathbf/.test(tok.content) ? 700 : undefined,
              fontStyle: /^\\text(it|sl)|^\\emph|^\\mathit/.test(tok.content) ? 'italic' : undefined,
              textDecoration: /^\\underline/.test(tok.content) ? 'underline' : undefined,
            }}>
              {inner}
            </code>
          )
        }

        if (tok.type === 'bold') {
          // Recursive: isi bold bisa mengandung italic atau LaTeX
          return <strong key={idx} style={{ fontWeight:700 }}><LatexRenderer text={tok.content} as="span"/></strong>
        }

        if (tok.type === 'italic') {
          return <em key={idx} style={{ fontStyle:'italic' }}><LatexRenderer text={tok.content} as="span"/></em>
        }

        if (tok.type === 'underline') {
          return <span key={idx} style={{ textDecoration:'underline' }}><LatexRenderer text={tok.content} as="span"/></span>
        }

        return <span key={idx}>{tok.content}</span>
      })}
    </Tag>
  )
}

// Utilitas: strip semua LaTeX command → teks bersih (fallback tanpa KaTeX)
export function stripLatexCommands(text) {
  if (!text) return ''
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, c) => c)
    .replace(/\$([\s\S]+?)\$/g, (_, c) => c)
    .replace(/\\verb([|!+`'"])(.+?)\1/g, (_, _d, c) => c)
    .replace(/\\[a-zA-Z]+\*?\{([^{}]*)\}/g, (_, c) => c)
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
}

export function hasLatex(text) {
  if (!text) return false
  return NEEDS_RENDER_RE.test(text)
}

export function useKatexReady() {
  return typeof window !== 'undefined' && !!window.katex
}
