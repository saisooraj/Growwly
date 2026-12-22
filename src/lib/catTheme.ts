// The Cat theme (the 7th accent swatch): its colours and fonts live in globals.css under
// [data-accent="cat"]; its rounded fonts are fetched only once someone picks Cat.

export const CAT_FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@400..700&family=Nunito:wght@400..800&display=swap'

// The accent is remembered on the device so the page can paint in it before settings load
// (otherwise a Cat user would see the plain app flash on every open)
export const ACCENT_KEY = 'gw-accent'
export const EARLY_ACCENT_SCRIPT = `try{var a=localStorage.getItem('${ACCENT_KEY}');if(a&&a!=='green'){document.documentElement.setAttribute('data-accent',a);if(a==='cat'){var l=document.createElement('link');l.id='cat-fonts';l.rel='stylesheet';l.href='${CAT_FONTS_HREF}';document.head.appendChild(l)}}}catch(e){}`

/** Signed out: the next person on this device starts from the plain look */
export function forgetAccent() {
  document.documentElement.removeAttribute('data-accent')
  try { localStorage.removeItem(ACCENT_KEY) } catch {}
}

export function loadCatFonts() {
  if (typeof document === 'undefined' || document.getElementById('cat-fonts')) return
  const link = document.createElement('link')
  link.id = 'cat-fonts'
  link.rel = 'stylesheet'
  link.href = CAT_FONTS_HREF
  document.head.appendChild(link)
}
