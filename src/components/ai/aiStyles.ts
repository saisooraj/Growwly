// Styles for the Growwly x Claude page (/ai), injected by AiHub so nothing here reaches
// globals.css or any other page. Colours come from the app's tokens, so dark mode just works.
export const AI_STYLES = `
.ai-hero {
  position: relative; overflow: hidden;
  display: flex; flex-direction: column; gap: 16px;
  padding: 22px; border-radius: var(--radius-xl);
  background: linear-gradient(150deg, var(--brand-deep) 0%, var(--brand) 55%, var(--brand-2) 100%);
  box-shadow: 0 8px 32px -8px var(--brand);
}
.ai-hero-pill {
  display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; white-space: nowrap;
  font: inherit; font-size: 12px; font-weight: 600; color: #fff;
  padding: 6px 11px; border-radius: 999px; cursor: pointer;
  background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.22);
  transition: background .15s;
}
.ai-hero-pill:hover { background: rgba(255,255,255,.26); }
.ai-hero-continue { background: #fff; color: var(--brand-deep); border-color: #fff; font-weight: 700; }
.ai-hero-continue:hover { background: rgba(255,255,255,.88); }
@media (max-width: 720px) { .ai-kbd { display: none; } .ai-hero { padding: 18px; } }

.ai-tabs {
  display: flex; gap: 2px; padding: 4px; width: fit-content; max-width: 100%; overflow-x: auto;
  background: var(--surface-2); border-radius: 14px;
}
.ai-tab {
  display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
  border: none; background: transparent; padding: 8px 14px; border-radius: 10px;
  font: inherit; font-size: 13px; font-weight: 600; color: var(--text-3); cursor: pointer;
  transition: color .15s, background .15s, box-shadow .15s;
}
.ai-tab:hover { color: var(--text); }
.ai-tab[aria-selected="true"] { background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }
.ai-tab[aria-selected="true"] svg { color: var(--brand); }

.ai-grid2 {
  display: grid; gap: 16px; align-items: start;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
}
.ai-grid2[hidden] { display: none; }

.ai-chip {
  display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;
  font: inherit; font-size: 11.5px; font-weight: 600; line-height: 1.3;
  padding: 3px 9px; border-radius: 999px; border: none;
  background: var(--surface-2); color: var(--text-2);
}
.ai-chip-warn { background: var(--warn-soft); color: var(--warn-ink); }
.ai-chip-good { background: var(--good-soft); color: var(--good-ink); }
button.ai-chip-good { padding: 5px 10px; cursor: default; justify-content: center; }
.ai-chip-btn {
  cursor: pointer; padding: 6px 11px; font-size: 12px;
  background: var(--surface); border: 1px solid var(--border); color: var(--text-2);
  transition: border-color .15s, background .15s;
}
.ai-chip-btn:hover { border-color: var(--brand); background: var(--surface-2); }

.ai-icon-btn {
  width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: var(--text-3); cursor: pointer;
  transition: background .15s, color .15s;
}
.ai-icon-btn:hover { background: var(--surface-2); color: var(--text); }
.ai-icon-btn:disabled { opacity: .5; cursor: default; }

.ai-ask-btn {
  display: inline-flex; align-items: center; gap: 6px;
  border: none; border-radius: 999px; padding: 7px 13px; cursor: pointer;
  font: inherit; font-size: 12.5px; font-weight: 650;
  background: var(--brand-soft); color: var(--brand-ink);
  transition: filter .15s, transform .15s;
}
.ai-ask-btn:hover { filter: brightness(.96); }
.ai-ask-btn:active { transform: scale(.97); }
.ai-ask-btn:disabled { opacity: .5; cursor: default; }

.ai-more {
  align-self: flex-start; display: inline-flex; align-items: center; gap: 4px;
  border: none; background: none; padding: 2px 0; cursor: pointer;
  font: inherit; font-size: 12.5px; font-weight: 600; color: var(--brand-ink);
}

.ai-link-row { display: block; color: inherit; text-decoration: none; margin: -6px; padding: 6px; border-radius: 10px; transition: background .15s; }
.ai-link-row:hover { background: var(--surface-2); }

.ai-input {
  display: flex; align-items: center; gap: 8px;
  padding: 4px 4px 4px 14px; border-radius: 14px;
  background: var(--surface-2); border: 1px solid transparent;
  transition: border-color .15s, background .15s;
}
.ai-input:focus-within { border-color: var(--brand); background: var(--surface); }
.ai-input input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font: inherit; font-size: 14px; color: var(--text); padding: 8px 0; }
.ai-input input::placeholder { color: var(--text-4); }
.ai-input button {
  width: 34px; height: 34px; border-radius: 10px; border: none; flex-shrink: 0; cursor: default;
  display: flex; align-items: center; justify-content: center;
  background: var(--surface-3); color: var(--text-4); transition: background .15s, color .15s;
}
.ai-input button.ready { background: var(--brand); color: #fff; cursor: pointer; }

.ai-drop {
  display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center;
  padding: 24px 16px; border-radius: 16px; cursor: pointer; font: inherit;
  background: var(--surface-2); border: 1.5px dashed var(--border-strong);
  transition: border-color .15s, background .15s;
}
.ai-drop:hover { border-color: var(--brand); background: var(--brand-soft); }

.ai-skel {
  height: 12px; border-radius: 6px;
  background: linear-gradient(90deg, var(--surface-2) 25%, var(--surface-3) 50%, var(--surface-2) 75%);
  background-size: 200% 100%; animation: ai-shimmer 1.4s ease infinite;
}
@keyframes ai-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }

.ai-drawer-root { position: fixed; inset: 0; z-index: 210; }
.ai-drawer-backdrop { position: absolute; inset: 0; background: rgba(0,0,0,.32); backdrop-filter: blur(2px); }
.ai-drawer {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(440px, 100%);
  display: flex; flex-direction: column;
  background: var(--bg); border-left: 1px solid var(--border); box-shadow: var(--elev-lg);
  animation: gw-in-right .3s cubic-bezier(.22,1,.36,1) both;
}
@media (max-width: 720px) {
  .ai-drawer {
    top: auto; left: 0; width: 100%; height: 88dvh; border-left: none;
    border-radius: 22px 22px 0 0; animation: gw-sheet-up .38s cubic-bezier(.22,1,.36,1) both;
  }
}
`
