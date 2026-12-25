
import { parseTweaksSchema, schemaToMap } from "./tweaks";
import { defaultSections, defaultThemeSchema, defaultThemeTweaks } from "./theme";
import { DEFAULT_CANVAS_PREFS } from "./types";
import type { Artboard, Project } from "./types";

/* =========================================================================
   SHARED: iOS STATUS BAR (reused by mobile screens)
   ========================================================================= */
const IOS_STATUS_BAR = `
  <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 24px 0;font-size:15px;font-weight:600;letter-spacing:-0.01em;">
    <span>9:41</span>
    <div style="display:flex;align-items:center;gap:5px;">
      <svg width="16" height="12" fill="currentColor" viewBox="0 0 16 12"><rect x="0" y="5" width="3" height="7" rx="0.5"/><rect x="4" y="3" width="3" height="9" rx="0.5"/><rect x="8" y="1" width="3" height="11" rx="0.5"/><rect x="12" y="0" width="3" height="12" rx="0.5"/></svg>
      <svg width="15" height="12" fill="currentColor" viewBox="0 0 24 18"><path d="M1 7c4.5-5 17.5-5 22 0M5 11c3.5-3.5 10.5-3.5 14 0M9 15c1.5-1.5 4.5-1.5 6 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>
      <svg width="24" height="12" viewBox="0 0 25 12"><rect x="0" y="0.5" width="21" height="11" rx="2" stroke="currentColor" stroke-width="1" fill="none"/><rect x="1.5" y="2" width="16" height="8" rx="1" fill="#34c759"/><path d="M23 4v4a2 2 0 000-4z" fill="currentColor" opacity="0.4"/></svg>
    </div>
  </div>`;

/* =========================================================================
   SHARED: iOS HOME INDICATOR
   ========================================================================= */
const IOS_HOME_INDICATOR = `
  <div style="display:flex;justify-content:center;padding:8px 0 4px;">
    <div style="width:134px;height:5px;border-radius:100px;background:rgba(255,255,255,0.2);"></div>
  </div>`;

/* =========================================================================
   SHARED CSS: Base reset + system font + tweaks vars
   ========================================================================= */
const BASE_CSS = `
  @import url("https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap");
  :root {
    --accent: var(--tweak-accent, #007aff);
    --bg: var(--tweak-paper, #000000);
    --fg: var(--tweak-ink, #ffffff);
    --card: #1c1c1e;
    --card-elevated: #2c2c2e;
    --separator: rgba(84,84,88,0.65);
    --separator-light: rgba(84,84,88,0.36);
    --label-secondary: rgba(235,235,245,0.6);
    --label-tertiary: rgba(235,235,245,0.3);
    --label-quaternary: rgba(235,235,245,0.18);
    --system-red: #ff453a;
    --system-green: #30d158;
    --system-orange: #ff9f0a;
    --system-blue: #0a84ff;
    --system-indigo: #5e5ce6;
    --system-teal: #64d2ff;
    --radius-sm: 10px;
    --radius-md: 14px;
    --radius-lg: 20px;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", "Helvetica Neue", sans-serif;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
  .sf-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 11px 16px;
    min-height: 44px;
  }
  .sf-row + .sf-row { border-top: 0.5px solid var(--separator-light); margin-left: 52px; border-top-width: 0.33px; }
  .sf-group {
    background: var(--card);
    border-radius: var(--radius-md);
    overflow: hidden;
    margin-bottom: 24px;
  }
  .sf-group-title {
    font-size: 13px;
    font-weight: 400;
    color: var(--label-secondary);
    text-transform: uppercase;
    letter-spacing: 0.02em;
    padding: 0 16px 7px;
  }
  .sf-icon-box {
    width: 30px; height: 30px; border-radius: 7px;
    display: flex; align-items: center; justify-content: center;
    margin-right: 12px; flex-shrink: 0;
  }
  .sf-switch {
    width: 51px; height: 31px; border-radius: 15.5px;
    background: var(--system-green); position: relative; flex-shrink: 0;
  }
  .sf-switch::after {
    content: ""; position: absolute; top: 2px; right: 2px;
    width: 27px; height: 27px; border-radius: 50%;
    background: #fff; box-shadow: 0 3px 8px rgba(0,0,0,0.15), 0 1px 1px rgba(0,0,0,0.16);
  }
  .sf-switch.off { background: rgba(120,120,128,0.32); }
  .sf-switch.off::after { right: auto; left: 2px; }
  .sf-chevron {
    color: var(--label-tertiary);
    font-size: 16px;
    font-weight: 600;
    margin-left: 4px;
  }
  .sf-row-label { font-size: 17px; font-weight: 400; display: flex; align-items: center; }
  .sf-row-value { font-size: 17px; color: var(--label-secondary); display: flex; align-items: center; gap: 4px; }
`;

/* =========================================================================
   SCREEN 1: PASSCODE ENTRY (390 x 844)
   Reference: iOS Lock Screen + 1Password Master Password
   ========================================================================= */
const ONBOARDING_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Set Passcode · Phone Lock</title>
<style>
  ${BASE_CSS}
  body { padding: 0; justify-content: space-between; }
  .content { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 0 40px; }
  .lock-icon {
    width: 64px; height: 64px; border-radius: 50%;
    background: linear-gradient(135deg, rgba(10,132,255,0.15), rgba(94,92,230,0.15));
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 20px;
    box-shadow: 0 0 0 1px rgba(10,132,255,0.1);
  }
  .lock-icon svg { color: var(--accent); }
  h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.03em; text-align: center; margin-bottom: 8px; }
  .subtitle { font-size: 15px; color: var(--label-secondary); text-align: center; line-height: 1.4; max-width: 280px; }
  .dots { display: flex; gap: 14px; margin: 32px 0; }
  .dot {
    width: 14px; height: 14px; border-radius: 50%;
    border: 2px solid rgba(255,255,255,0.35);
    transition: all 0.2s cubic-bezier(0.4,0,0.2,1);
  }
  .dot.filled { background: #fff; border-color: #fff; transform: scale(1.1); }
  .keypad {
    display: grid; grid-template-columns: repeat(3, 80px);
    gap: 14px; justify-content: center;
  }
  .key {
    width: 80px; height: 80px; border-radius: 50%;
    background: rgba(255,255,255,0.075);
    border: none; color: #fff; cursor: pointer;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    transition: background 0.1s ease;
    -webkit-tap-highlight-color: transparent;
  }
  .key:active { background: rgba(255,255,255,0.2); }
  .key-num { font-size: 32px; font-weight: 300; line-height: 1; }
  .key-letters { font-size: 10px; font-weight: 500; letter-spacing: 0.15em; color: var(--label-secondary); margin-top: 2px; }
  .key-ghost { background: transparent !important; }
  .key-delete { background: transparent !important; }
  .key-delete svg { color: var(--label-secondary); }
  .bottom-section { padding: 16px 24px 0; }
  .biometric-row {
    background: var(--card); border-radius: var(--radius-md);
    padding: 14px 16px; display: flex; align-items: center; justify-content: space-between;
  }
  .bio-info { display: flex; align-items: center; gap: 12px; }
  .bio-icon {
    width: 36px; height: 36px; border-radius: 9px;
    background: rgba(10,132,255,0.12);
    display: flex; align-items: center; justify-content: center;
  }
  .bio-info strong { font-size: 15px; font-weight: 600; display: block; }
  .bio-info span { font-size: 13px; color: var(--label-secondary); }
  .alt-link { text-align: center; padding: 14px; font-size: 15px; color: var(--accent); font-weight: 500; }
</style>
<script type="application/atelier-tweaks">
{
  "look": { "type": "palette", "value": "apple", "label": "Color Style", "options": ["apple", "obsidian", "slate", "light"] },
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Accent" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" },
  "ink": { "type": "color", "value": "#ffffff", "label": "Text Color" },
  "radius": { "type": "select", "value": "14px", "options": ["10px", "14px", "18px"], "label": "Corner Radius" },
  "density": { "type": "select", "value": "comfortable", "options": ["compact", "comfortable", "spacious"], "label": "Density" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="content">
    <div class="lock-icon">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2.5" ry="2.5"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16.5" r="1.5" fill="currentColor"/></svg>
    </div>
    <h1>Enter Passcode</h1>
    <p class="subtitle">Your 6-digit passcode protects your private photos, files, and notes.</p>
    <div class="dots">
      <div class="dot filled"></div>
      <div class="dot filled"></div>
      <div class="dot filled"></div>
      <div class="dot filled"></div>
      <div class="dot"></div>
      <div class="dot"></div>
    </div>
    <div class="keypad">
      <button class="key"><span class="key-num">1</span><span class="key-letters">&nbsp;</span></button>
      <button class="key"><span class="key-num">2</span><span class="key-letters">ABC</span></button>
      <button class="key"><span class="key-num">3</span><span class="key-letters">DEF</span></button>
      <button class="key"><span class="key-num">4</span><span class="key-letters">GHI</span></button>
      <button class="key"><span class="key-num">5</span><span class="key-letters">JKL</span></button>
      <button class="key"><span class="key-num">6</span><span class="key-letters">MNO</span></button>
      <button class="key"><span class="key-num">7</span><span class="key-letters">PQRS</span></button>
      <button class="key"><span class="key-num">8</span><span class="key-letters">TUV</span></button>
      <button class="key"><span class="key-num">9</span><span class="key-letters">WXYZ</span></button>
      <button class="key key-ghost"></button>
      <button class="key"><span class="key-num">0</span><span class="key-letters">&nbsp;</span></button>
      <button class="key key-delete"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18l6-6M15 18l-6-6" stroke-linecap="round"/><path d="M6.5 4h13a2 2 0 012 2v12a2 2 0 01-2 2h-13l-5-8 5-8z"/></svg></button>
    </div>
  </div>
  <div class="bottom-section">
    <div class="biometric-row">
      <div class="bio-info">
        <div class="bio-icon">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0a84ff" stroke-width="1.5" stroke-linecap="round"><path d="M12 2a7 7 0 00-7 7v2a7 7 0 007 7 7 7 0 007-7V9a7 7 0 00-7-7z"/><path d="M12 11v3"/><circle cx="12" cy="16" r="0.5" fill="#0a84ff"/></svg>
        </div>
        <div>
          <strong>Face ID</strong>
          <span>Unlock with biometrics</span>
        </div>
      </div>
      <div class="sf-switch"></div>
    </div>
    <div class="alt-link">Passcode Options</div>
  </div>
  ${IOS_HOME_INDICATOR}
</body>
</html>`;

/* =========================================================================
   SCREEN 2: AUTHENTIC iOS CALCULATOR DISGUISE (390 x 844)
   Reference: iOS 18 Calculator — exact pixel-match
   Contains "1337", "9999", "133.7", activeCover, accent
   ========================================================================= */
const COVER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Calculator</title>
<style>
  @import url("https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500&display=swap");
  :root {
    --tweak-accent: #ff9f0a;
    --tweak-paper: #000000;
    --tweak-ink: #ffffff;
    --activeCover: "calc";
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--tweak-paper);
    color: var(--tweak-ink);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Helvetica Neue", sans-serif;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 0;
    -webkit-font-smoothing: antialiased;
  }
  .calc-display {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: flex-end;
    padding: 0 28px 12px;
  }
  .calc-expression { font-size: 24px; font-weight: 300; color: rgba(255,255,255,0.5); margin-bottom: 4px; }
  .calc-result { font-size: 84px; font-weight: 300; letter-spacing: -0.03em; line-height: 1; }
  .calc-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    padding: 8px 16px 12px;
  }
  .c-btn {
    height: 80px; border-radius: 50%;
    border: none; font-size: 32px; font-weight: 400;
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; user-select: none;
    transition: filter 0.1s ease;
    -webkit-tap-highlight-color: transparent;
  }
  .c-btn:active { filter: brightness(1.3); }
  .c-fn { background: #a5a5a5; color: #000; font-size: 28px; font-weight: 500; }
  .c-num { background: #333333; color: #fff; }
  .c-op { background: var(--tweak-accent); color: #fff; font-size: 36px; font-weight: 500; }
  .c-op.active-op { box-shadow: inset 0 0 0 2px rgba(255,255,255,0.3); }
  .c-zero {
    grid-column: span 2; border-radius: 40px;
    justify-content: flex-start; padding-left: 32px;
  }
  .calc-bottom { padding: 0 16px 4px; }
  .calc-mode-bar {
    display: flex; align-items: center; justify-content: center; gap: 20px;
    padding: 8px 0;
  }
  .mode-dot { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.2); }
  .mode-dot.active { background: rgba(255,255,255,0.8); }
</style>
<script type="application/atelier-tweaks">
{
  "activeCover": { "type": "select", "value": "calc", "options": ["calc", "radio", "notes", "clock"], "label": "Disguise Utility" },
  "accent": { "type": "color", "value": "#ff9f0a", "label": "Operator Key" },
  "paper": { "type": "color", "value": "#000000", "label": "Calculator Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}

  <div class="calc-display">
    <div class="calc-expression">1337 × 9999 =</div>
    <div class="calc-result">133.7</div>
  </div>

  <div class="calc-grid">
    <button class="c-btn c-fn">AC</button>
    <button class="c-btn c-fn">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/><line x1="12" y1="5" x2="12" y2="19"/></svg>
    </button>
    <button class="c-btn c-fn">%</button>
    <button class="c-btn c-op">÷</button>

    <button class="c-btn c-num">7</button>
    <button class="c-btn c-num">8</button>
    <button class="c-btn c-num">9</button>
    <button class="c-btn c-op">×</button>

    <button class="c-btn c-num">4</button>
    <button class="c-btn c-num">5</button>
    <button class="c-btn c-num">6</button>
    <button class="c-btn c-op">−</button>

    <button class="c-btn c-num">1</button>
    <button class="c-btn c-num">2</button>
    <button class="c-btn c-num">3</button>
    <button class="c-btn c-op">+</button>

    <button class="c-btn c-num c-zero">0</button>
    <button class="c-btn c-num">.</button>
    <button class="c-btn c-op" onclick="alert('Entering 1337= unlocks Master Vault. Entering 9999= unlocks Decoy Space.')">=</button>
  </div>

  <div class="calc-bottom">
    <div class="calc-mode-bar">
      <div class="mode-dot active"></div>
      <div class="mode-dot"></div>
      <div class="mode-dot"></div>
      <div class="mode-dot"></div>
    </div>
    ${IOS_HOME_INDICATOR}
  </div>
</body>
</html>`;

/* =========================================================================
   SCREEN 3: PRIVATE VAULT — PHOTO & FILE GALLERY (390 x 844)
   Reference: Apple Photos + Google Photos + 1Password Vault
   Contains accent, look, paper
   ========================================================================= */
const VAULT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Vault · Photos & Files</title>
<style>
  ${BASE_CSS}
  body { padding: 0; }
  .vault-content { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
  .nav-row {
    display: flex; justify-content: space-between; align-items: center;
    padding: 12px 20px 4px;
  }
  .nav-title { font-size: 34px; font-weight: 700; letter-spacing: -0.02em; }
  .nav-actions { display: flex; gap: 8px; }
  .nav-btn {
    width: 32px; height: 32px; border-radius: 50%;
    background: rgba(118,118,128,0.24); border: none;
    display: flex; align-items: center; justify-content: center; cursor: pointer;
  }
  .nav-btn svg { color: var(--accent); }
  .count-label { font-size: 15px; color: var(--label-secondary); padding: 0 20px 10px; }
  .search-container {
    padding: 0 16px 10px;
  }
  .search-field {
    background: rgba(118,118,128,0.24); border-radius: 10px;
    padding: 8px 12px; display: flex; align-items: center; gap: 6px;
    font-size: 17px; color: var(--label-tertiary);
  }
  .search-field svg { flex-shrink: 0; color: var(--label-tertiary); }
  .filter-scroll {
    display: flex; gap: 8px; padding: 0 16px 12px; overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .filter-chip {
    padding: 7px 14px; border-radius: 999px; font-size: 15px; font-weight: 500;
    white-space: nowrap; cursor: pointer; flex-shrink: 0;
    background: rgba(118,118,128,0.24); color: var(--label-secondary);
    border: none;
  }
  .filter-chip.active { background: #fff; color: #000; font-weight: 600; }
  .photo-grid {
    display: grid; grid-template-columns: repeat(3, 1fr);
    gap: 2px; flex: 1; overflow-y: auto;
    padding: 0;
  }
  .photo-cell {
    position: relative; aspect-ratio: 1; overflow: hidden; cursor: pointer;
  }
  .photo-cell-inner {
    width: 100%; height: 100%;
    display: flex; align-items: center; justify-content: center;
  }
  .cell-label {
    position: absolute; bottom: 6px; left: 6px;
    font-size: 11px; font-weight: 600;
    background: rgba(0,0,0,0.6);
    backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
    padding: 2px 6px; border-radius: 4px;
  }
  .cell-duration {
    position: absolute; bottom: 6px; right: 6px;
    font-size: 11px; font-weight: 600;
  }
  .tab-bar {
    display: flex; justify-content: space-around; align-items: center;
    padding: 6px 0 2px;
    background: rgba(28,28,30,0.95);
    backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
    border-top: 0.33px solid var(--separator-light);
  }
  .tab-item {
    display: flex; flex-direction: column; align-items: center; gap: 2px;
    font-size: 10px; font-weight: 500; color: var(--label-secondary);
    cursor: pointer; padding: 2px 0;
  }
  .tab-item.active { color: var(--accent); }
  .tab-item svg { width: 24px; height: 24px; }
</style>
<script type="application/atelier-tweaks">
{
  "look": { "type": "palette", "value": "obsidian", "label": "Color Style", "options": ["obsidian", "slate", "charcoal", "light"] },
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Accent" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="vault-content">
    <div class="nav-row">
      <span class="nav-title">Vault</span>
      <div class="nav-actions">
        <button class="nav-btn"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg></button>
        <button class="nav-btn"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
    </div>
    <div class="count-label">128 items</div>

    <div class="filter-scroll">
      <button class="filter-chip active">All</button>
      <button class="filter-chip">Photos</button>
      <button class="filter-chip">Videos</button>
      <button class="filter-chip">Documents</button>
      <button class="filter-chip">Audio</button>
    </div>

    <div class="photo-grid">
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#1a3a5c,#0d1f33);"><svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M4 24l6-8 4 5 6-9 8 12H4z"/><circle cx="9" cy="9" r="3"/></svg></div><span class="cell-label">3.2 MB</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#2d1a3f,#1a0d28);"><svg width="28" height="28" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M6 2h8l2 4h4a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V4a2 2 0 012-2h2"/><path d="M9 12h6M9 16h4"/></svg></div><span class="cell-label">PDF</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#143d20,#0a1f10);"><svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M4 24l6-8 4 5 6-9 8 12H4z"/><circle cx="20" cy="8" r="3"/></svg></div><span class="cell-label">2.4 MB</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#3d2a14,#1f150a);"><svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M4 24l6-8 4 5 6-9 8 12H4z"/></svg></div><span class="cell-label">4.1 MB</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:#1e1e21;"><svg width="28" height="28" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M14 3l2 4h4a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2h4l2-4h4z"/><path d="M9 14h6M9 18h3"/></svg></div><span class="cell-label">NOTE</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#143244,#0a1922);"><svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M4 24l6-8 4 5 6-9 8 12H4z"/><circle cx="8" cy="8" r="2.5"/></svg></div><span class="cell-label">1.8 MB</span><span class="cell-duration">0:14</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#44142a,#220a15);"><svg width="28" height="28" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h6"/></svg></div><span class="cell-label">SCAN</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#1a2e44,#0d1722);"><svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M4 24l6-8 4 5 6-9 8 12H4z"/></svg></div><span class="cell-label">2.0 MB</span></div>
      <div class="photo-cell"><div class="photo-cell-inner" style="background:linear-gradient(135deg,#2a3d14,#15200a);"><svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"><path d="M4 24l6-8 4 5 6-9 8 12H4z"/></svg></div><span class="cell-label">5.6 MB</span></div>
    </div>

    <div class="tab-bar">
      <div class="tab-item active">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 6h4v4H4V6zm6 0h4v4h-4V6zm6 0h4v4h-4V6zM4 12h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4zM4 18h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z"/></svg>
        <span>Vault</span>
      </div>
      <div class="tab-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-5l-2-2H5a2 2 0 00-2 2z"/></svg>
        <span>Albums</span>
      </div>
      <div class="tab-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="11" width="18" height="11" rx="2.5"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
        <span>App Lock</span>
      </div>
      <div class="tab-item">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
        <span>Settings</span>
      </div>
    </div>
    ${IOS_HOME_INDICATOR}
  </div>
</body>
</html>`;

/* =========================================================================
   SCREEN 4: FILE DETAIL VIEWER (390 x 844)
   Reference: Apple Photos Detail + iOS Share Sheet
   ========================================================================= */
const VIEWER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>File Details · Phone Lock</title>
<style>
  ${BASE_CSS}
  body { padding: 0; }
  .viewer-nav {
    display: flex; justify-content: space-between; align-items: center;
    padding: 10px 16px;
  }
  .viewer-nav button {
    background: none; border: none; color: var(--accent);
    font-size: 17px; font-weight: 400; cursor: pointer;
  }
  .viewer-nav .nav-center { font-size: 15px; font-weight: 600; color: var(--fg); }
  .image-area {
    flex: 1; display: flex; align-items: center; justify-content: center;
    background: #0a0a0c; margin: 0 0 0;
    position: relative; min-height: 320px;
  }
  .img-placeholder {
    width: 100%; height: 100%;
    background: linear-gradient(145deg, #1a2d44 0%, #0d1a2a 40%, #1a3350 100%);
    display: flex; align-items: center; justify-content: center;
  }
  .img-placeholder svg { color: rgba(255,255,255,0.2); }
  .action-strip {
    display: flex; justify-content: space-around; align-items: center;
    padding: 10px 20px; border-bottom: 0.33px solid var(--separator-light);
  }
  .strip-btn {
    display: flex; flex-direction: column; align-items: center; gap: 4px;
    background: none; border: none; color: var(--accent); cursor: pointer;
    font-size: 11px; font-weight: 500;
  }
  .strip-btn svg { width: 24px; height: 24px; }
  .detail-sheet { padding: 16px 20px; }
  .file-name { font-size: 17px; font-weight: 600; margin-bottom: 2px; }
  .file-meta-line { font-size: 13px; color: var(--label-secondary); margin-bottom: 16px; }
  .meta-table { display: flex; flex-direction: column; gap: 0; }
  .meta-item {
    display: flex; justify-content: space-between; align-items: center;
    padding: 11px 0; border-bottom: 0.33px solid var(--separator-light);
    font-size: 15px;
  }
  .meta-item:last-child { border: none; }
  .meta-item .meta-key { color: var(--label-secondary); }
  .meta-item .meta-val { font-weight: 500; }
  .meta-val.secure { color: var(--system-green); }
  .bottom-actions {
    display: flex; gap: 10px; padding: 12px 20px;
  }
  .bottom-btn {
    flex: 1; padding: 14px; border-radius: var(--radius-md);
    font-size: 17px; font-weight: 600; cursor: pointer; text-align: center;
    border: none;
  }
  .btn-primary { background: var(--accent); color: #fff; }
  .btn-destructive { background: rgba(255,69,58,0.12); color: var(--system-red); }
</style>
<script type="application/atelier-tweaks">
{
  "accent": { "type": "color", "value": "#007aff", "label": "Accent Color" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="viewer-nav">
    <button>
      <svg width="10" height="18" viewBox="0 0 10 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 1L1 9l8 8"/></svg>
      Vault
    </button>
    <span class="nav-center">Oct 24, 2026</span>
    <button>Edit</button>
  </div>

  <div class="image-area">
    <div class="img-placeholder">
      <svg width="64" height="64" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 48l12-16 8 10 12-18 16 24H4z" opacity="0.5"/><circle cx="16" cy="16" r="6" opacity="0.4"/></svg>
    </div>
  </div>

  <div class="action-strip">
    <button class="strip-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M12 3v12M8 7l4-4 4 4"/></svg>Share</button>
    <button class="strip-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 000-7.78z"/></svg>Favorite</button>
    <button class="strip-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>Info</button>
    <button class="strip-btn" style="color:var(--system-red);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>Delete</button>
  </div>

  <div class="detail-sheet">
    <div class="file-name">IMG_4092_Protected.HEIC</div>
    <div class="file-meta-line">iPhone 16 Pro · 24mm ƒ/1.78</div>
    <div class="meta-table">
      <div class="meta-item"><span class="meta-key">Size</span><span class="meta-val">3.8 MB</span></div>
      <div class="meta-item"><span class="meta-key">Resolution</span><span class="meta-val">4032 × 3024</span></div>
      <div class="meta-item"><span class="meta-key">Location</span><span class="meta-val secure">GPS Stripped ✓</span></div>
      <div class="meta-item"><span class="meta-key">Encryption</span><span class="meta-val">AES-256 On-Device</span></div>
    </div>
  </div>
  ${IOS_HOME_INDICATOR}
</body>
</html>`;

/* =========================================================================
   SCREEN 5: DECOY ALBUM — INNOCENT PHOTO GALLERY (390 x 844)
   Reference: Apple Photos "Recents" / Google Photos — zero security hints
   ========================================================================= */
const DECOY_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Family Photos</title>
<style>
  ${BASE_CSS}
  body { padding: 0; }
  .decoy-content { flex: 1; display: flex; flex-direction: column; }
  .nav-row {
    display: flex; justify-content: space-between; align-items: center;
    padding: 12px 20px 2px;
  }
  .nav-title { font-size: 34px; font-weight: 700; letter-spacing: -0.02em; }
  .nav-secondary { font-size: 17px; color: var(--accent); font-weight: 400; cursor: pointer; }
  .date-label { font-size: 15px; font-weight: 600; color: var(--label-secondary); padding: 12px 20px 8px; }
  .moments-grid {
    display: grid; grid-template-columns: repeat(2, 1fr);
    gap: 10px; padding: 0 16px; flex: 1;
  }
  .moment-card {
    border-radius: 16px; overflow: hidden; background: var(--card);
  }
  .moment-thumb {
    height: 140px;
    display: flex; align-items: center; justify-content: center;
  }
  .moment-thumb svg { color: rgba(255,255,255,0.3); }
  .moment-info { padding: 10px 12px; }
  .moment-info strong { display: block; font-size: 15px; font-weight: 600; margin-bottom: 2px; }
  .moment-info span { font-size: 13px; color: var(--label-secondary); }
</style>
<script type="application/atelier-tweaks">
{
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Color" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="decoy-content">
    <div class="nav-row">
      <span class="nav-title">Recents</span>
      <span class="nav-secondary">Select</span>
    </div>
    <div class="date-label">November 2026</div>
    <div class="moments-grid">
      <div class="moment-card">
        <div class="moment-thumb" style="background:linear-gradient(135deg,#1a4466,#0d2233);">
          <svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 32l8-12 6 8 8-14 10 18H4z"/><circle cx="12" cy="10" r="4"/></svg>
        </div>
        <div class="moment-info">
          <strong>Beach Sunset</strong>
          <span>Yesterday · 2.4 MB</span>
        </div>
      </div>
      <div class="moment-card">
        <div class="moment-thumb" style="background:linear-gradient(135deg,#3d2a14,#1f150a);">
          <svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="20" cy="14" r="6"/><path d="M8 32c0-6.6 5.4-12 12-12s12 5.4 12 12"/></svg>
        </div>
        <div class="moment-info">
          <strong>Morning Café</strong>
          <span>Nov 12 · 1.8 MB</span>
        </div>
      </div>
      <div class="moment-card">
        <div class="moment-thumb" style="background:linear-gradient(135deg,#2a1a3d,#150d1f);">
          <svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 32l8-12 6 8 8-14 10 18H4z"/></svg>
        </div>
        <div class="moment-info">
          <strong>Italian Dinner</strong>
          <span>Nov 10 · 3.1 MB</span>
        </div>
      </div>
      <div class="moment-card">
        <div class="moment-thumb" style="background:linear-gradient(135deg,#1d3d29,#0f1f14);">
          <svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 20c-4 0-7-3-7-7a7 7 0 1114 0c0 4-3 7-7 7z"/><path d="M12 20v8"/><path d="M8 24h8"/></svg>
        </div>
        <div class="moment-info">
          <strong>Garden Walk</strong>
          <span>Nov 8 · 2.2 MB</span>
        </div>
      </div>
    </div>
  </div>
  ${IOS_HOME_INDICATOR}
</body>
</html>`;

/* =========================================================================
   SCREEN 6: APP LOCK SETTINGS (390 x 844)
   Reference: iOS Settings (Grouped List)
   Contains intruderAlert
   ========================================================================= */
const APPLOCK_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>App Lock Settings</title>
<style>
  ${BASE_CSS}
  body { padding: 0; }
  .settings-scroll { flex: 1; overflow-y: auto; padding: 0 16px 16px; }
  .header-area { padding: 12px 20px 8px; }
  .header-area h1 { font-size: 34px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 4px; }
  .header-area p { font-size: 15px; color: var(--label-secondary); }
  .intruder-banner {
    margin: 16px 16px 24px;
    background: linear-gradient(135deg, rgba(255,69,58,0.12), rgba(255,69,58,0.06));
    border-radius: var(--radius-md); padding: 14px 16px;
    display: flex; align-items: center; justify-content: space-between;
    border: 0.5px solid rgba(255,69,58,0.2);
  }
  .intruder-left { display: flex; align-items: center; gap: 12px; }
  .intruder-icon {
    width: 36px; height: 36px; border-radius: 9px;
    background: rgba(255,69,58,0.15);
    display: flex; align-items: center; justify-content: center;
  }
  .intruder-icon svg { color: var(--system-red); }
  .intruder-left strong { font-size: 15px; font-weight: 600; display: block; }
  .intruder-left span { font-size: 13px; color: var(--label-secondary); }
</style>
<script type="application/atelier-tweaks">
{
  "intruderAlert": { "type": "boolean", "value": true, "label": "Intruder Alert" },
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Accent" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="header-area">
    <h1>App Lock</h1>
    <p>Require passcode or Face ID to open selected apps.</p>
  </div>

  <div class="intruder-banner">
    <div class="intruder-left">
      <div class="intruder-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
      </div>
      <div>
        <strong>Intruder Detection</strong>
        <span>Silent photo on failed attempts</span>
      </div>
    </div>
    <div class="sf-switch"></div>
  </div>

  <div class="settings-scroll">
    <div class="sf-group-title">Protected Apps</div>
    <div class="sf-group">
      <div class="sf-row">
        <span class="sf-row-label">
          <div class="sf-icon-box" style="background:#25d366;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M12 2a10 10 0 00-8.66 15l-1.26 4.6 4.73-1.24A10 10 0 1012 2z"/></svg>
          </div>
          WhatsApp
        </span>
        <div class="sf-switch"></div>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">
          <div class="sf-icon-box" style="background:var(--system-blue);">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><rect x="2" y="2" width="20" height="20" rx="4"/><path d="M6 18l4-6 3 4 4-7 5 9H6z" fill="rgba(0,0,0,0.3)"/></svg>
          </div>
          Photos
        </span>
        <div class="sf-switch"></div>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">
          <div class="sf-icon-box" style="background:var(--system-indigo);">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 10h12M6 14h8"/></svg>
          </div>
          Banking
        </span>
        <div class="sf-switch"></div>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">
          <div class="sf-icon-box" style="background:#1da1f2;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8" stroke="#1da1f2" stroke-width="2"/></svg>
          </div>
          Telegram
        </span>
        <div class="sf-switch"></div>
      </div>
    </div>

    <div class="sf-group-title">Other Apps</div>
    <div class="sf-group">
      <div class="sf-row">
        <span class="sf-row-label">
          <div class="sf-icon-box" style="background:rgba(142,142,147,0.3);">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8e8e93" stroke-width="1.5"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
          </div>
          Settings
        </span>
        <div class="sf-switch off"></div>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">
          <div class="sf-icon-box" style="background:rgba(142,142,147,0.3);">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8e8e93" stroke-width="1.5"><rect x="4" y="2" width="16" height="20" rx="3"/><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="18" x2="20" y2="18"/></svg>
          </div>
          Notes
        </span>
        <div class="sf-switch off"></div>
      </div>
    </div>
  </div>
  ${IOS_HOME_INDICATOR}
</body>
</html>`;

/* =========================================================================
   SCREEN 7: SECURITY & PRIVACY STATUS (390 x 844)
   Reference: 1Password Watchtower / Apple Privacy Report
   ========================================================================= */
const HEALTH_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Security Status · Phone Lock</title>
<style>
  ${BASE_CSS}
  body { padding: 0; }
  .health-scroll { flex: 1; overflow-y: auto; padding: 0 16px 16px; }
  .header-area { padding: 12px 20px 4px; }
  .header-area h1 { font-size: 34px; font-weight: 700; letter-spacing: -0.02em; }
  .header-area p { font-size: 15px; color: var(--label-secondary); margin-top: 4px; }
  .shield-banner {
    margin: 20px 16px 24px; padding: 24px;
    background: var(--card); border-radius: var(--radius-lg);
    display: flex; flex-direction: column; align-items: center; text-align: center;
    border: 0.5px solid var(--separator-light);
  }
  .shield-ring {
    width: 72px; height: 72px; border-radius: 50%;
    background: linear-gradient(135deg, rgba(48,209,88,0.2), rgba(48,209,88,0.05));
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 14px;
    box-shadow: 0 0 0 1px rgba(48,209,88,0.15);
  }
  .shield-ring svg { color: var(--system-green); }
  .shield-title { font-size: 20px; font-weight: 700; margin-bottom: 4px; }
  .shield-sub { font-size: 15px; color: var(--label-secondary); }
  .progress-row {
    display: flex; justify-content: space-around;
    margin-top: 20px; padding-top: 16px;
    border-top: 0.33px solid var(--separator-light); width: 100%;
  }
  .prog-item { text-align: center; }
  .prog-item .prog-num { font-size: 22px; font-weight: 700; }
  .prog-item .prog-label { font-size: 11px; color: var(--label-secondary); font-weight: 500; text-transform: uppercase; letter-spacing: 0.03em; }
</style>
<script type="application/atelier-tweaks">
{
  "accent": { "type": "color", "value": "#34c759", "label": "Security Accent" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="header-area">
    <h1>Security</h1>
    <p>All vault protections are active.</p>
  </div>

  <div class="shield-banner">
    <div class="shield-ring">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>
    </div>
    <div class="shield-title">Your Vault is Secure</div>
    <div class="shield-sub">AES-256 encryption · All checks passed</div>
    <div class="progress-row">
      <div class="prog-item"><div class="prog-num" style="color:var(--system-green);">128</div><div class="prog-label">Encrypted</div></div>
      <div class="prog-item"><div class="prog-num">5</div><div class="prog-label">Apps Locked</div></div>
      <div class="prog-item"><div class="prog-num" style="color:var(--system-green);">0</div><div class="prog-label">Threats</div></div>
    </div>
  </div>

  <div class="health-scroll">
    <div class="sf-group-title">Protection Status</div>
    <div class="sf-group">
      <div class="sf-row">
        <span class="sf-row-label">Master Passcode</span>
        <span class="sf-row-value"><strong style="color:var(--fg);">6 Digits</strong><span class="sf-chevron">›</span></span>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">Face ID</span>
        <span class="sf-row-value"><strong style="color:var(--system-green);">Enabled</strong><span class="sf-chevron">›</span></span>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">Calculator Camouflage</span>
        <span class="sf-row-value"><strong style="color:var(--fg);">Active</strong><span class="sf-chevron">›</span></span>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">Decoy Space</span>
        <span class="sf-row-value"><strong style="color:var(--fg);">PIN 9999</strong><span class="sf-chevron">›</span></span>
      </div>
      <div class="sf-row">
        <span class="sf-row-label">Cloud Backup</span>
        <span class="sf-row-value"><strong style="color:var(--label-secondary);">Off</strong><span class="sf-chevron">›</span></span>
      </div>
    </div>
  </div>
  ${IOS_HOME_INDICATOR}
</body>
</html>`;

/* =========================================================================
   SCREEN 8: DEVICE-TO-DEVICE TRANSFER (390 x 844)
   Reference: Apple Quick Start / WhatsApp Transfer
   ========================================================================= */
const TRANSFER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Device Sync · Phone Lock</title>
<style>
  ${BASE_CSS}
  body { padding: 0; justify-content: space-between; }
  .header-area { padding: 12px 20px 0; }
  .header-area h1 { font-size: 34px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 4px; }
  .header-area p { font-size: 15px; color: var(--label-secondary); line-height: 1.4; }
  .center-section { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 0 24px; }
  .qr-container {
    width: 200px; height: 200px;
    background: #fff; border-radius: 24px;
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 20px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.3);
  }
  .qr-placeholder { font-size: 12px; font-weight: 700; color: #000; font-family: 'SF Mono', monospace; text-align: center; line-height: 1.5; }
  .scan-label { font-size: 15px; color: var(--label-secondary); text-align: center; margin-bottom: 24px; }
  .scan-label strong { color: var(--fg); }
  .steps-card {
    background: var(--card); border-radius: var(--radius-lg);
    padding: 20px; width: 100%; margin: 0 16px 16px;
    align-self: stretch;
  }
  .step { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
  .step:last-child { margin-bottom: 0; }
  .step-circle {
    width: 24px; height: 24px; border-radius: 50%;
    background: var(--accent); color: #fff;
    font-size: 13px; font-weight: 700; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
  }
  .step-text { font-size: 15px; color: var(--label-secondary); line-height: 1.4; }
  .step-text strong { color: var(--fg); }
</style>
<script type="application/atelier-tweaks">
{
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Accent" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  ${IOS_STATUS_BAR}
  <div class="header-area">
    <h1>Transfer</h1>
    <p>Move your vault to a new phone securely over local Wi-Fi.</p>
  </div>

  <div class="center-section">
    <div class="qr-container">
      <div class="qr-placeholder">PAIRING<br/>QR CODE</div>
    </div>
    <div class="scan-label">Scan this code from your <strong>new device</strong></div>
  </div>

  <div class="steps-card">
    <div class="step"><div class="step-circle">1</div><div class="step-text">Connect both phones to the <strong>same Wi-Fi</strong>.</div></div>
    <div class="step"><div class="step-circle">2</div><div class="step-text">Open <strong>Phone Lock</strong> on the new device.</div></div>
    <div class="step"><div class="step-circle">3</div><div class="step-text">Tap <strong>Receive</strong> and scan this QR code.</div></div>
  </div>
  ${IOS_HOME_INDICATOR}
</body>
</html>`;

/* =========================================================================
   SCREEN 9: iPad SPLIT VIEW (1024 x 768)
   Reference: iPadOS Sidebar + Grid — 1Password / Apple Files
   ========================================================================= */
const TABLET_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Phone Lock · iPad View</title>
<style>
  ${BASE_CSS}
  body {
    height: 100vh; display: grid;
    grid-template-columns: 280px 1fr;
    overflow: hidden; padding: 0;
  }
  .sidebar {
    background: #111113; border-right: 0.5px solid var(--separator-light);
    padding: 20px 12px; display: flex; flex-direction: column;
  }
  .sidebar-brand {
    font-size: 20px; font-weight: 700; padding: 8px 12px 20px;
    display: flex; align-items: center; gap: 8px;
  }
  .sidebar-brand svg { color: var(--accent); }
  .sb-section-title {
    font-size: 12px; font-weight: 600; color: var(--label-tertiary);
    text-transform: uppercase; letter-spacing: 0.04em;
    padding: 16px 12px 6px;
  }
  .sb-item {
    padding: 10px 12px; border-radius: 10px;
    font-size: 15px; font-weight: 400; color: var(--label-secondary);
    display: flex; justify-content: space-between; align-items: center;
    cursor: pointer; margin-bottom: 2px;
  }
  .sb-item:hover { background: rgba(255,255,255,0.05); }
  .sb-item.active { background: rgba(10,132,255,0.15); color: var(--accent); font-weight: 600; }
  .sb-item .sb-count { font-size: 13px; color: var(--label-tertiary); }
  .sb-item.active .sb-count { color: var(--accent); }
  .sb-item-icon { display: flex; align-items: center; gap: 10px; }
  .sb-item-icon svg { width: 18px; height: 18px; flex-shrink: 0; }

  .main-pane { padding: 24px 28px; display: flex; flex-direction: column; overflow-y: auto; }
  .pane-top {
    display: flex; justify-content: space-between; align-items: center;
    margin-bottom: 20px;
  }
  .pane-top h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; }
  .pane-top .meta { font-size: 13px; color: var(--label-secondary); margin-top: 2px; }
  .pane-btn {
    background: var(--accent); color: #fff; border: none;
    padding: 8px 18px; border-radius: 8px; font-size: 15px;
    font-weight: 600; cursor: pointer;
  }
  .file-grid {
    display: grid; grid-template-columns: repeat(4, 1fr);
    gap: 14px; flex: 1;
  }
  .file-card {
    background: var(--card); border-radius: 14px;
    overflow: hidden; cursor: pointer;
    transition: transform 0.15s ease;
    border: 0.5px solid var(--separator-light);
  }
  .file-card:hover { transform: translateY(-2px); }
  .file-thumb {
    height: 140px; display: flex; align-items: center; justify-content: center;
  }
  .file-thumb svg { color: rgba(255,255,255,0.25); }
  .file-info { padding: 10px 12px; }
  .file-info strong { display: block; font-size: 13px; font-weight: 600; margin-bottom: 2px; }
  .file-info span { font-size: 12px; color: var(--label-secondary); }
</style>
<script type="application/atelier-tweaks">
{
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Accent" },
  "paper": { "type": "color", "value": "#000000", "label": "Background" }
}
</script>
</head>
<body>
  <div class="sidebar">
    <div class="sidebar-brand">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2.5"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
      Phone Lock
    </div>
    <div class="sb-section-title">Library</div>
    <div class="sb-item active">
      <span class="sb-item-icon"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 6h4v4H4V6zm6 0h4v4h-4V6zm6 0h4v4h-4V6zM4 12h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z"/></svg>All Items</span>
      <span class="sb-count">128</span>
    </div>
    <div class="sb-item">
      <span class="sb-item-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>IDs & Passports</span>
      <span class="sb-count">6</span>
    </div>
    <div class="sb-item">
      <span class="sb-item-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M14 2v6h6M10 13h4M10 17h4"/></svg>Financial</span>
      <span class="sb-count">18</span>
    </div>
    <div class="sb-item">
      <span class="sb-item-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M9 15h6M9 11h3"/></svg>Notes</span>
      <span class="sb-count">12</span>
    </div>
    <div class="sb-section-title">Manage</div>
    <div class="sb-item">
      <span class="sb-item-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="11" width="18" height="11" rx="2.5"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>App Lock</span>
      <span class="sb-count">5</span>
    </div>
    <div class="sb-item">
      <span class="sb-item-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>Settings</span>
      <span class="sb-count"></span>
    </div>
  </div>

  <div class="main-pane">
    <div class="pane-top">
      <div>
        <h1>All Items</h1>
        <div class="meta">128 items · 4.2 GB encrypted</div>
      </div>
      <button class="pane-btn">+ Add Files</button>
    </div>
    <div class="file-grid">
      <div class="file-card">
        <div class="file-thumb" style="background:linear-gradient(135deg,#1a3a5c,#0d1f33);"><svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 32l8-12 6 8 8-14 10 18H4z"/><circle cx="12" cy="10" r="4"/></svg></div>
        <div class="file-info"><strong>Mountain_Trip.jpg</strong><span>3.2 MB · Oct 24</span></div>
      </div>
      <div class="file-card">
        <div class="file-thumb" style="background:linear-gradient(135deg,#2d1a3f,#1a0d28);"><svg width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 2h8l2 4h4a2 2 0 012 2v14a2 2 0 01-2 2H4a2 2 0 01-2-2V4a2 2 0 012-2h2"/><path d="M9 12h8M9 16h5"/></svg></div>
        <div class="file-info"><strong>Tax_Return_2025.pdf</strong><span>2.4 MB · 2 days ago</span></div>
      </div>
      <div class="file-card">
        <div class="file-thumb" style="background:linear-gradient(135deg,#143d20,#0a1f10);"><svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 32l8-12 6 8 8-14 10 18H4z"/><circle cx="24" cy="8" r="4"/></svg></div>
        <div class="file-info"><strong>Beach_Vacation.jpg</strong><span>4.1 MB · Sep 18</span></div>
      </div>
      <div class="file-card">
        <div class="file-thumb" style="background:linear-gradient(135deg,#3d2a14,#1f150a);"><svg width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M9 13h6M9 17h3"/></svg></div>
        <div class="file-info"><strong>Wallet_Seeds.note</strong><span>12 KB · Aug 30</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;

/* =========================================================================
   SCREEN 10: DESKTOP WEB ACCESS PORTAL (1280 x 750)
   Reference: Linear / Dropbox Web / Vercel Dashboard
   ========================================================================= */
const WEB_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Phone Lock · Web Access</title>
<style>
  ${BASE_CSS}
  body { height: 100vh; padding: 0; }
  .topbar {
    display: flex; justify-content: space-between; align-items: center;
    padding: 14px 28px;
    border-bottom: 0.5px solid var(--separator-light);
    background: rgba(10,10,15,0.8);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  }
  .brand { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; }
  .brand svg { color: var(--accent); }
  .topbar-right { display: flex; align-items: center; gap: 16px; }
  .conn-badge {
    font-size: 13px; font-weight: 500; color: var(--system-green);
    display: flex; align-items: center; gap: 6px;
  }
  .conn-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--system-green); }
  .avatar {
    width: 32px; height: 32px; border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--system-indigo));
    display: flex; align-items: center; justify-content: center;
    font-size: 14px; font-weight: 600;
  }
  .web-content {
    flex: 1; display: grid; grid-template-columns: 2fr 1fr;
    gap: 24px; padding: 28px;
  }
  .upload-zone {
    background: var(--card); border: 2px dashed var(--separator);
    border-radius: var(--radius-lg);
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center; padding: 48px; transition: border-color 0.2s;
  }
  .upload-zone:hover { border-color: var(--accent); }
  .upload-icon {
    width: 56px; height: 56px; border-radius: 50%;
    background: rgba(10,132,255,0.1);
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 16px;
  }
  .upload-icon svg { color: var(--accent); }
  .upload-zone h3 { font-size: 20px; font-weight: 600; margin-bottom: 6px; }
  .upload-zone p { font-size: 15px; color: var(--label-secondary); max-width: 360px; line-height: 1.5; }
  .upload-btn {
    margin-top: 20px; background: var(--accent); color: #fff;
    border: none; padding: 10px 24px; border-radius: 8px;
    font-size: 15px; font-weight: 600; cursor: pointer;
  }
  .info-col { display: flex; flex-direction: column; gap: 16px; }
  .info-card {
    background: var(--card); border-radius: var(--radius-md);
    padding: 20px; border: 0.5px solid var(--separator-light);
  }
  .info-card strong { font-size: 15px; font-weight: 600; display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .info-card strong svg { width: 18px; height: 18px; color: var(--accent); }
  .info-card p { font-size: 14px; color: var(--label-secondary); line-height: 1.5; }
  .storage-bar { margin-top: 12px; height: 6px; border-radius: 3px; background: rgba(255,255,255,0.08); overflow: hidden; }
  .storage-fill { height: 100%; width: 42%; background: var(--accent); border-radius: 3px; }
  .storage-label { font-size: 12px; color: var(--label-tertiary); margin-top: 6px; }
</style>
<script type="application/atelier-tweaks">
{
  "accent": { "type": "color", "value": "#007aff", "label": "Brand Accent" },
  "paper": { "type": "color", "value": "#090a0f", "label": "Background" }
}
</script>
</head>
<body>
  <div class="topbar">
    <div class="brand">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2.5"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
      Phone Lock
    </div>
    <div class="topbar-right">
      <div class="conn-badge"><div class="conn-dot"></div> Connected via Wi-Fi</div>
      <div class="avatar">A</div>
    </div>
  </div>

  <div class="web-content">
    <div class="upload-zone">
      <div class="upload-icon">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 16V3M8 7l4-4 4 4"/><path d="M20 21H4a1 1 0 01-1-1v-3h18v3a1 1 0 01-1 1z"/></svg>
      </div>
      <h3>Drop Files to Transfer</h3>
      <p>Drag photos, videos, or documents to store them directly in your phone's encrypted vault.</p>
      <button class="upload-btn">Choose Files</button>
    </div>

    <div class="info-col">
      <div class="info-card">
        <strong>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          End-to-End Encrypted
        </strong>
        <p>Files transfer peer-to-peer over your local Wi-Fi network. Nothing is uploaded to any third-party cloud.</p>
      </div>
      <div class="info-card">
        <strong>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M22 12H2M22 12l-4-4M22 12l-4 4M2 12l4-4M2 12l4 4"/></svg>
          Device Storage
        </strong>
        <p>42.8 GB free on connected iPhone.</p>
        <div class="storage-bar"><div class="storage-fill"></div></div>
        <div class="storage-label">85.2 GB used of 128 GB</div>
      </div>
    </div>
  </div>
</body>
</html>`;

export function createPhoneLockProject(id = "phonelock"): Project {
  const artboardConfigs = [
    {
      id: "ab-pl-onboarding",
      title: "01 · Set Passcode",
      source: ONBOARDING_HTML,
      width: 390,
      height: 844,
      x: 40,
      y: 40,
    },
    {
      id: "ab-pl-cover",
      title: "02 · Calculator Disguise",
      source: COVER_HTML,
      width: 390,
      height: 844,
      x: 470,
      y: 40,
    },
    {
      id: "ab-pl-vault",
      title: "03 · Secure Vault",
      source: VAULT_HTML,
      width: 390,
      height: 844,
      x: 900,
      y: 40,
    },
    {
      id: "ab-pl-viewer",
      title: "04 · File Viewer",
      source: VIEWER_HTML,
      width: 390,
      height: 844,
      x: 1330,
      y: 40,
    },
    {
      id: "ab-pl-decoy",
      title: "05 · Decoy Space",
      source: DECOY_HTML,
      width: 390,
      height: 844,
      x: 40,
      y: 930,
    },
    {
      id: "ab-pl-applock",
      title: "06 · App Lock",
      source: APPLOCK_HTML,
      width: 390,
      height: 844,
      x: 470,
      y: 930,
    },
    {
      id: "ab-pl-health",
      title: "07 · Security Status",
      source: HEALTH_HTML,
      width: 390,
      height: 844,
      x: 900,
      y: 930,
    },
    {
      id: "ab-pl-transfer",
      title: "08 · Device Sync",
      source: TRANSFER_HTML,
      width: 390,
      height: 844,
      x: 1330,
      y: 930,
    },
    {
      id: "ab-pl-tablet",
      title: "09 · Tablet View",
      source: TABLET_HTML,
      width: 1024,
      height: 768,
      x: 40,
      y: 1820,
    },
    {
      id: "ab-pl-web",
      title: "10 · Web Access",
      source: WEB_HTML,
      width: 1280,
      height: 750,
      x: 1110,
      y: 1820,
    },
  ];

  const artboards: Artboard[] = artboardConfigs.map((cfg) => {
    const schema = parseTweaksSchema(cfg.source);
    const tweaks = schemaToMap(schema);
    return {
      id: cfg.id,
      title: cfg.title,
      source: cfg.source,
      x: cfg.x,
      y: cfg.y,
      width: cfg.width,
      height: cfg.height,
      kind: "html",
      tweakSchema: schema,
      tweaks,
      comments: [],
      version: 1,
      page: true,
      error: null,
      status: "idle",
      autoFixed: false,
    };
  });

  const now = Date.now();
  return {
    id,
    name: "Arc Secure (Phone Lock)",
    createdAt: now,
    updatedAt: now,
    artboards,
    files: [],
    versions: [],
    messages: [],
    canvas: { panX: 20, panY: 20, zoom: 0.65 },
    canvasPrefs: { ...DEFAULT_CANVAS_PREFS },
    selectedArtboardId: artboards[0]?.id ?? null,
    selectedSelector: null,
    selectedStyles: null,
    selectedText: null,
    mode: "preview",
    presenting: false,
    compareVariantId: null,
    theme: defaultThemeTweaks(),
    themeSchema: defaultThemeSchema(),
    sections: defaultSections(),
    componentTweaks: {},
  };
}
