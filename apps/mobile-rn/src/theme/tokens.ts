// Token sistem desain SKELIO (acuan DESIGN.md, rasio kontras terverifikasi WCAG AA).
export const palette = {
  // Latar terang editorial
  paper: '#f5f5f3',
  surface: '#ffffff',
  surfaceSubtle: '#efefed',
  line: '#e4e4e2',
  ink: '#15161a',
  muted: '#52545b', // 6.93:1 di atas paper, 7.56:1 di atas surface (PASS AA/AAA)

  // Identitas utama Burgundy / Wine
  wine: '#76172f', // 10.86:1 dengan teks putih (PASS AAA)
  wineDeep: '#4f0d1e',
  wineBright: '#bd3157',
  wineTint: '#f1e7e9',
  wineSoftBar: '#d8b4be',
  wineBorder: '#dfc2cb',

  // Panggung kamera gelap (khusus layar Analisis)
  camBg: '#101115',
  camSurface: '#18191d',
  camElevated: '#22242a',
  camLine: '#303137',
  camText: '#f5f5f7',
  camMuted: '#a5a8b1', // 7.94:1 di atas camBg (PASS AAA)
  wineOnDark: '#f06a8f', // 6.44:1 di atas camBg (PASS AA)
  frameBracket: '#b92b52',

  // Indikator status postur (selalu dipasangkan dengan teks/ikon)
  goodBgLight: '#e8f5ee',
  goodTextLight: '#1b5e3a',
  goodOnDark: '#34d399',
  goodBgDark: 'rgba(52, 211, 153, 0.14)',
  goodBorderDark: '#285f43',
  warnOnDark: '#fbbf24',
  warnBgDark: 'rgba(251, 191, 36, 0.14)',
  warnBorderDark: '#785713',
  dangerOnDark: '#f87171',
  white: '#ffffff',
} as const;

export const radius = {
  card: 12,
  control: 8,
  pill: 999,
} as const;

export const touch = {
  minTarget: 44,
  gap: 8,
} as const;

export const typeScale = {
  hero: 32,
  title: 24,
  section: 19,
  cardTitle: 16,
  body: 14,
  label: 13,
  caption: 12, // Batas minimum keterbacaan mobile (menggantikan 6px-9px)
} as const;
