# 📱 Phone Lock (Arc Secure) — Complete Master UI/UX Design Specification

**Document:** `docs/superpowers/specs/2026-11-17-phone-lock-uiux-design.md`  
**Date:** 2026-11-17  
**Status:** Approved for Implementation  
**Target:** Unified Multi-Artboard Interactive Studio Suite in Anti-Canvas (`t:\ArcX\anti-canvas`)  

---

## 1. Executive Vision & Problem Statement

### 1.1 The Problem
The current **Phone Lock (Arc Secure)** application (`t:\ArcX\phone lock`) contains robust cryptographic infrastructure (AES-256-GCM AEAD, PBKDF2 derivation, dual-salt duress partition, and legacy backup interoperability), but its visual user interface is fragmented into disparate sections with unpolished ergonomics, inconsistent typography, and lack of visual cohesiveness across devices.

### 1.2 The Solution
Test and validate **Anti-Canvas** (the unified multi-agent visual design studio inspired by Claude Design) by building a **Master UI/UX Design Suite** that models, unifies, and renders the complete application lifecycle across phone, tablet, and desktop viewports side-by-side.

Every screen that a UI/UX Master would design for a high-security privacy application is rendered with live click-interactivity, micro-interactions, and generative parameter knobs (Tweaks).

---

## 2. Complete Screen & Journey Inventory

Anti-Canvas lays out 10 coordinated artboards covering the entire product surface:

### 2.1 Screen 1: Onboarding & Master Key Setup (`ab-pl-onboarding`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - Cyber-Shield brand mark with cryptographic enclave visualization
  - Security tier explanation (Confidentiality vs Camouflage vs Recoverability)
  - Interactive PIN formulation input (4 to 8 digits) with constant-time entropy indicator
  - Decoy Vault explanation & setup prompt
  - Recovery passkey generation badge

### 2.2 Screen 2: Stealth Camouflage Launcher (`ab-pl-cover`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - Live switchable disguise covers via generative tweak:
    1. **Calculator Cover:** Working arithmetic keypad, display accumulator, secret trigger `1337=` (genuine) and `9999=` (decoy).
    2. **FM Radio Tuner Cover:** Draggable frequency needle/slider (87.5 MHz to 135.0 MHz) with stealth unlock at `133.7 MHz`.
    3. **Notes Cover:** Functional notepad with long-press title bar unlock.
    4. **World Clock Cover:** Analog clock face with timezone offset trigger.
    5. **Weather Radar Cover:** Barometric sensor readout with calibrate trigger.

### 2.3 Screen 3: Genuine Authenticated Vault & Media Hub (`ab-pl-vault`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - Stealth status bar with quick Panic Relock button
  - Category pill tabs: `All Files (142)`, `Photos (94)`, `Videos (18)`, `Audio (12)`, `Documents (16)`, `Notes (2)`
  - Breadcrumb navigation (`Vault / Personal / Tax_2026`)
  - Media grid/list with AEAD lock badges, file sizes, and encryption tags
  - Floating Action Button (FAB) with speed dial: Private Camera, Import Files, New Encrypted Note, New Folder

### 2.4 Screen 4: In-Vault Media Decryption Viewer (`ab-pl-viewer`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - High-fidelity private document / image viewer
  - Live metadata inspector showing EXIF scrubbed status (GPS coordinates stripped, camera model sanitized)
  - Cryptographic verification badge (`AES-256-GCM Authentic Tag Verified`)
  - Bottom action bar: Export/Unhide, Move Folder, Secure Shred, Air-Gapped LAN Share

### 2.5 Screen 5: Duress & Decoy Vault Partition (`ab-pl-decoy`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - Independent keyspace demonstration triggered by decoy PIN `9999`
  - Plausible public content (generic landscape photos, recipe notes, harmless receipts)
  - Subtle decoy identity indicator (invisible to casual observers, explicit for UI audit)
  - Panic shake-to-lock action bar

### 2.6 Screen 6: App Locker & Intruder Defense Center (`ab-pl-applock`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - System and installed application matrix (Settings, WhatsApp, Banking, Photos, Files, Gallery) with instant toggle switches
  - Biometric fingerprint/FaceID simulator overlay
  - Intruder Snapshot Trap feed: Front camera selfies captured on failed PIN attempts with timestamps and attempt count

### 2.7 Screen 7: Cryptographic Health Center & Interop Hub (`ab-pl-health`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - 100% Security Health Score circular gauge
  - AEAD bit-flip integrity tester (validates ciphertext tamper rejection)
  - RAM Key Zeroization status (confirms memory wipe on lock)
  - Legacy `phone_lock_backup_tool_v4.py` bidirectional import/export status

### 2.8 Screen 8: Air-Gapped Local Wi-Fi Transfer Client (`ab-pl-transfer`)
- **Viewport:** Mobile Phone (`390 × 844`)
- **Components:**
  - Local HTTP shelf server telemetry (`http://192.168.1.104:8080`)
  - 6-digit mutual pairing PIN (`842-195`) and animated connection wave
  - Device pairing list (Authorized Mac, Linux Workstation)
  - Live file transfer progress queue

### 2.9 Screen 9: Tablet Master-Detail Split Workspace (`ab-pl-tablet`)
- **Viewport:** Tablet (`1024 × 768`)
- **Components:**
  - Adaptive NavigationRail (Vault, App Lock, Health, Transfer, Settings)
  - Left pane: Hierarchical folder tree and quick filter categories
  - Middle pane: Responsive media thumbnail grid with multi-select checkboxes
  - Right inspector pane: Selected item cryptographic metadata, thumbnail hex preview, and shredding actions

### 2.10 Screen 10: Web Companion & Architecture Portal (`ab-pl-web`)
- **Viewport:** Desktop (`1280 × 750`)
- **Components:**
  - Responsive web companion dashboard for browser-based air-gapped LAN sync
  - Security architecture breakdown (PBKDF2 SHA-256 + AES-GCM + zero-cloud guarantee)
  - Direct file drop zone with client-side decryption

---

## 3. Design System & Theming Tokens

### 3.1 Color Palettes (Look Tweak)
- **Cyber Defense (`cyber` - Default):**
  - Accent: `#00f0ff` (Cyan Neon)
  - Paper: `#0a0e17` (Deep Cyber Navy)
  - Ink: `#f0f6fc` (Bright Crisp White)
  - Surface: `#111827` (Charcoal Enclave)
- **Obsidian Stealth (`obsidian`):**
  - Accent: `#10b981` (Emerald Guard)
  - Paper: `#09090b` (OLED Pure Black)
  - Ink: `#fafafa` (Zinc White)
  - Surface: `#18181b` (Zircon Gray)
- **Tactical Amber (`stealth`):**
  - Accent: `#f59e0b` (Amber Alert)
  - Paper: `#13110d` (Dark Carbon)
  - Ink: `#fef3c7` (Warm Amber Glow)
  - Surface: `#221c14` (Tactical Brown)
- **Titanium Clean (`titanium`):**
  - Accent: `#2563eb` (Royal Cobalt)
  - Paper: `#f8fafc` (Clean Slate White)
  - Ink: `#0f172a` (Deep Slate Ink)
  - Surface: `#ffffff` (Pure Card White)

### 3.2 Generative Tweak Controls
Every artboard binds to live parameters:
- `look`: `cyber` | `obsidian` | `stealth` | `titanium`
- `coverType`: `calculator` | `radio` | `notes` | `clock` | `weather`
- `vaultMode`: `genuine` | `decoy`
- `density`: `compact` | `comfortable` | `spacious`
- `biometrics`: `true` | `false`
- `intruderTrap`: `true` | `false`
- `securityScore`: `85%` | `100%`

---

## 4. Verification & Click-Review Acceptance Criteria

1. Anti-Canvas Studio successfully loads the project `/studio/phonelock` with all 10 artboards rendered side-by-side.
2. Clicking calculator buttons on the Calculator Cover updates the display; typing `1337=` shows the genuine vault unlocked state; typing `9999=` triggers decoy mode.
3. Dragging or stepping the Radio Cover frequency slider reaches `133.7 MHz` and triggers the stealth vault alert.
4. Toggling generative tweak knobs (look palette, density, vault mode) updates all responsive artboards in real time via postMessage.
5. All 10 artboards maintain 60fps pan/zoom performance and responsive integrity in Anti-Canvas Studio.
