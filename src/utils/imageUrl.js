// ─── Image URL Utilities ─────────────────────────────────────────────────────
// Konversi berbagai format URL Google Drive ke direct-embed URL
// dan helper validasi URL gambar

/**
 * Konversi Google Drive URL ke format direct-view yang bisa di-embed di <img>
 *
 * Format yang didukung:
 *   1. https://drive.google.com/file/d/FILE_ID/view?...
 *   2. https://drive.google.com/open?id=FILE_ID
 *   3. https://drive.google.com/uc?id=FILE_ID&export=view
 *   4. https://drive.google.com/uc?export=view&id=FILE_ID
 *   5. https://docs.google.com/uc?id=FILE_ID
 *
 * Semua dikonversi ke:
 *   https://drive.google.com/thumbnail?id=FILE_ID&sz=w1000
 * (thumbnail endpoint tidak memerlukan login & tidak kena CORS)
 */
export function convertGoogleDriveUrl(url) {
  if (!url || typeof url !== 'string') return url

  const trimmed = url.trim()

  // ── Format 1: /file/d/FILE_ID/view ────────────────────────────
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/)
  if (fileMatch) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w1000`
  }

  // ── Format 2: open?id=FILE_ID ─────────────────────────────────
  const openMatch = trimmed.match(/drive\.google\.com\/open\?(?:.*&)?id=([a-zA-Z0-9_-]+)/)
  if (openMatch) {
    return `https://drive.google.com/thumbnail?id=${openMatch[1]}&sz=w1000`
  }

  // ── Format 3 & 4: uc?id=FILE_ID atau uc?export=view&id= ───────
  const ucMatch = trimmed.match(/drive\.google\.com\/uc\?(?:.*&)?id=([a-zA-Z0-9_-]+)/)
  if (ucMatch) {
    return `https://drive.google.com/thumbnail?id=${ucMatch[1]}&sz=w1000`
  }

  // ── Format 5: docs.google.com/uc?id= ──────────────────────────
  const docsMatch = trimmed.match(/docs\.google\.com\/uc\?(?:.*&)?id=([a-zA-Z0-9_-]+)/)
  if (docsMatch) {
    return `https://drive.google.com/thumbnail?id=${docsMatch[1]}&sz=w1000`
  }

  // ── Sudah format thumbnail (tidak perlu dikonversi) ────────────
  if (trimmed.includes('drive.google.com/thumbnail')) {
    return trimmed
  }

  // Bukan URL Google Drive — kembalikan apa adanya
  return trimmed
}

/**
 * Deteksi apakah URL berasal dari Google Drive
 */
export function isGoogleDriveUrl(url) {
  if (!url) return false
  return /drive\.google\.com|docs\.google\.com\/uc/.test(url)
}

/**
 * Deteksi apakah string adalah URL gambar yang valid
 */
export function isValidImageUrl(url) {
  if (!url || typeof url !== 'string') return false
  const trimmed = url.trim()
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return false
  // Google Drive tidak punya ekstensi gambar, tapi valid
  if (isGoogleDriveUrl(trimmed)) return true
  // Cek ekstensi umum atau URL Supabase storage
  return /\.(jpg|jpeg|png|gif|webp|svg|bmp)(\?|$)/i.test(trimmed) ||
    trimmed.includes('supabase') ||
    trimmed.includes('storage')
}

/**
 * Proses URL gambar: konversi GDrive jika perlu, lalu kembalikan URL siap pakai
 */
export function processImageUrl(url) {
  if (!url) return ''
  if (isGoogleDriveUrl(url)) return convertGoogleDriveUrl(url)
  return url.trim()
}
