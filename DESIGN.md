# SKELIO Design Direction (`DESIGN.md`)

## 1. Design Read & Liveliness Dials

> Reading this as: **Mobile biomechanical movement coach & real-time pose evaluator** for **university students and home calisthenics practitioners (UNESA Informatics)**, in an **athletic editorial burgundy-on-warm-paper** visual language, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

- `Dial: ENERGY 2 / RHYTHM 2 / MOTION 1`
- **ENERGY 2 (Balanced, Confident)**: Strong editorial contrast between deep burgundy blocks (`#76172f`) and warm off-white surfaces (`#f5f5f3`), paired with a dedicated dark theatre surface (`#101115`) strictly on the live camera analysis screen so skeleton overlays remain legible.
- **RHYTHM 2 (Structured with Focal Breaks)**: Each screen establishes one primary focal anchor (the streak/hero block on Home, the live camera viewport on Analyze, the score ring on Session Detail, the interactive bar chart on History/Analytics), followed by calm structured lists.
- **MOTION 1 (Functional & Tactile Only)**: Press feedback (`scale` / opacity on touch), accordion chevron rotation, and live joint/depth updates driven by real sensor telemetry. No decorative infinite loops or floating elements.

---

## 2. Brand Identity & Motif

- **Product Identity**: SKELIO (Sistem Evaluasi Postur Olahraga dan Penghitungan Repetisi Real-Time, Kelompok 11 Big Data S1 Teknik Informatika UNESA 2026).
- **Signature Motif**: Corner viewfinder brackets (`frame-corner` in `#b92b52`) framing active biomechanical capture zones, paired with crisp `12dp` structured cards on `1px` warm stone borders (`#e4e4e2`).

---

## 3. Color System & Verified WCAG AA Contrast

Active palette is capped at **2 core neutrals + 1 brand primary family (Burgundy/Wine)** plus semantic posture status indicators (`R-29`). Every text pairing below has been verified with `contrast-check.py` (`R-25`):

### A. Light Surfaces (Navigation, Onboarding, Home, History, Profile)
| Token | Hex | Role | Verified Contrast |
|---|---|---|---|
| `paper` | `#f5f5f3` | Main app background (warm editorial stone, avoids sterile `#ffffff` glare) | Base surface |
| `surface` | `#ffffff` | Elevated cards, list containers, form inputs | Base card |
| `line` | `#e4e4e2` | Hairline structural borders (`1dp`) | Structural |
| `ink` | `#15161a` | Primary headings, numbers, and body copy | `17.4:1` on `#f5f5f3` (PASS AAA) |
| `muted` | `#52545b` | Secondary labels, timestamps, subtitles (replaces low-contrast `#797b82`) | `6.93:1` on `#f5f5f3`, `7.56:1` on `#ffffff` (PASS AA/AAA) |
| `wine` | `#76172f` | Primary brand actions, active navigation bar, summary hero cards | `10.86:1` with `#ffffff` text (PASS AAA) |
| `wineDeep` | `#4f0d1e` | Pressed state for primary burgundy buttons | `14.8:1` with `#ffffff` text (PASS AAA) |
| `wineTint` | `#f1e7e9` | Soft icon container tint behind `#76172f` glyphs | `8.9:1` with `#76172f` icon/text (PASS AAA) |

### B. Dark Camera Surface (Analyze Screen Only)
| Token | Hex | Role | Verified Contrast |
|---|---|---|---|
| `camBg` | `#101115` | Camera stage & HUD background (prevents screen glare and maximizes skeleton visibility) | Base dark surface |
| `camSurface` | `#18191d` | Control bar and metric containers on Analyze screen | Base dark card |
| `camLine` | `#303137` | Subtle structural dividers on dark camera panel | Structural |
| `camText` | `#f5f5f7` | Primary live telemetry numbers & labels | `17.8:1` on `#101115` (PASS AAA) |
| `camMuted` | `#a5a8b1` | Secondary labels on dark camera panel (replaces low-contrast `#666870`) | `7.94:1` on `#101115` (PASS AAA) |
| `wineOnDark` | `#f06a8f` | Active exercise accent & focus highlight on dark surface | `6.44:1` on `#101115` (PASS AA) |
| `statusGood` | `#34d399` | Valid posture & clean repetition indicator (always paired with text/icon) | `9.6:1` on `#101115` (PASS AAA) |
| `statusWarn` | `#fbbf24` | Shallow depth or posture correction warning (always paired with text/icon) | `11.4:1` on `#101115` (PASS AAA) |

---

## 4. Typography & Scale

- **Web (`src/`)**: `Manrope` (700/800) for display headings and metric figures; `DM Sans` (400/500/600/700) for body copy, controls, and descriptions.
- **Android Native (`apps/mobile-rn/`)**: System geometric sans with tight display tracking (`fontWeight: '700' | '800'`, `letterSpacing: -0.6`) for headings and `fontVariant: ['tabular-nums']` for live angle/rep counters so numbers never jitter horizontally as digits change.
- **Minimum Mobile Type Scale (`R-03`, `R-25`)**:
  - Hero / Primary Counter: `30sp - 34sp`
  - Screen Title: `22sp - 26sp`
  - Section Heading / Card Title: `16sp - 18sp`
  - Body & Button Label: `14sp - 15sp`
  - Secondary Caption / Eyebrow: `12sp` minimum (replaces unreadable `6px - 9px` micro-labels).

---

## 5. Layout, Spacing, & Touch Standards

- **Touch Targets (`R-03`)**: Minimum `44x44 dp` hit area on every button, back control, exercise chip, filter pill, and bottom navigation tab, with `>= 8dp` gap between adjacent touch controls.
- **Border Radius Hierarchy (`R-11`)**:
  - `12dp` on primary cards, hero blocks, and primary action buttons.
  - `8dp` on secondary chips, inputs, and telemetry badges.
  - `999dp` (circle) strictly on avatars and round icon back buttons (never pill-shaping every element).
- **Adaptive Reflow (`R-03`)**:
  - **Portrait Phone**: Full-bleed native safe-area layout (`100%` width/height, no fake `9:41` status bar) with compact `64dp` bottom tab bar.
  - **Landscape Phone / Tablet (Analyze Screen)**: Camera viewport expands on the left (`flex: 1`) while exercise & telemetry controls dock into a scrollable right-hand side panel (`220dp - 260dp`) with a one-tap fullscreen toggle.

---

## 6. One-Line Decision Log (`R-31`)

- **Why Burgundy (`#76172f`) on Warm Paper (`#f5f5f3`)?** Gives SKELIO an unmistakable academic-athletic identity tied to UNESA without falling into generic blue-purple AI tech clichés.
- **Why switch to Dark (`#101115`) only on the Analyze screen?** High-contrast bright skeleton vectors (`#00e6ff`, `#50ff50`) and camera feeds read clearly against a dark surround without washing out in room lighting.
- **Why tabular numerals on counters instead of monospace eyebrows?** Tabular figures prevent horizontal layout jitter when angles/reps tick at 30 FPS, whereas monospace uppercase section eyebrows are decorative AI habits.
- **Why real Android safe-area insets instead of the mockup StatusBar?** A real Android APK already renders the OS status bar; a second `9:41` bar wastes vertical space and displays false clock/battery data.
- **Why zero pre-populated workout sessions?** Showing empty history until the user completes a real set honors scientific honesty (`R-17`, `R-38`) and makes the first recorded repetition meaningful.
