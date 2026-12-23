import { NextRequest, NextResponse } from 'next/server'
import { SHARE_DB_NAME, SHARE_STORE, SHARE_KEY } from '@/lib/shareTargetDb'

// Vercel serverless functions cap response body size (~4.5MB on Hobby/Pro) — the
// shared image is inlined as base64 in this response's HTML, so it's capped well
// under that ceiling. Camera/file-picker uploads inside the app aren't affected,
// since those never round-trip through a server function.
const MAX_SHARE_SIZE = 3_000_000

// The type is chosen by whoever sends the request, and any website can make a visitor's browser
// post here. It used to go into the page's script as sent, so a "type" holding a script tag ran
// as part of Growwly with the visitor signed in. Only these exact values are accepted now.
const IMAGE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif', 'image/bmp',
])

/** A value as a JS literal that can't close the script tag it sits in, whatever it contains. */
function jsLiteral(value: string): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}

function failRedirect(req: NextRequest) {
  return NextResponse.redirect(new URL('/transactions?scan=share-failed', req.url), 303)
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('images')

    if (!(file instanceof File) || file.size > MAX_SHARE_SIZE) return failRedirect(req)
    // Some phones say image/jpg, which isn't a real type but is a real photo
    const mime = file.type.toLowerCase().replace(/^image\/jpg$/, 'image/jpeg')
    if (!IMAGE_TYPES.has(mime)) return failRedirect(req)

    const buffer = Buffer.from(await file.arrayBuffer())
    // Only the script written below may run on this page, and it may not talk to any site
    const nonce = crypto.randomUUID()
    const html = buildHandoffHtml(buffer.toString('base64'), mime, nonce)
    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      },
    })
  } catch {
    return failRedirect(req)
  }
}

function buildHandoffHtml(base64: string, mime: string, nonce: string): string {
  const dbName = jsLiteral(SHARE_DB_NAME)
  const storeName = jsLiteral(SHARE_STORE)
  const key = jsLiteral(SHARE_KEY)
  const mimeJson = jsLiteral(mime)
  const dataJson = jsLiteral(base64)

  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><title>Growwly</title></head>
<body>
<script nonce="${nonce}">
(function () {
  function b64ToBlob(b64, mime) {
    var binary = atob(b64)
    var bytes = new Uint8Array(binary.length)
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new Blob([bytes], { type: mime })
  }

  function fail() { location.replace('/transactions?scan=share-failed') }

  try {
    var blob = b64ToBlob(${dataJson}, ${mimeJson})
    var openReq = indexedDB.open(${dbName}, 1)
    openReq.onupgradeneeded = function () { openReq.result.createObjectStore(${storeName}) }
    openReq.onsuccess = function () {
      var db = openReq.result
      var tx = db.transaction(${storeName}, 'readwrite')
      tx.objectStore(${storeName}).put({ blob: blob, mime: ${mimeJson} }, ${key})
      tx.oncomplete = function () { location.replace('/transactions?scan=shared') }
      tx.onerror = fail
    }
    openReq.onerror = fail
  } catch (e) {
    fail()
  }
})()
</script>
</body>
</html>`
}
