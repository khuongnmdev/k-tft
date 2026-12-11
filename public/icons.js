// Custom 24x24 SVG icon set for k-tft (zero-dependency ES module).
// Designed for 14px–24px legibility on dark surfaces (#121211 / #1a1a19) using currentColor
// with subtle duotone fills (fill-opacity="0.14") for instant visual hierarchy.

const RAW_ICONS = {
  // ---------- Navigation & Tabs ----------
  profile: `
    <circle cx="12" cy="8" r="3.75" fill="currentColor" fill-opacity="0.14"/>
    <path d="M4.5 20c.4-3.6 3.5-6 7.5-6s7.1 2.4 7.5 6"/>
    <path d="M18.5 5.5 20 7l1.5-1.5L20 4z" fill="currentColor" fill-opacity="0.25" stroke-width="1.4"/>
  `,
  meta: `
    <path d="M5 10.5 6.8 5l3.2 2.5L12 4l2 3.5L17.2 5 19 10.5z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M4 14.5h16"/>
    <path d="M6 18.5h12"/>
  `,
  compare: `
    <path d="M5 4.5 15.5 15"/>
    <path d="M5 4.5h4.2L17 12.3l-2.5 2.5"/>
    <path d="M19 4.5 8.5 15"/>
    <path d="M19 4.5h-4.2L7 12.3l2.5 2.5"/>
    <path d="M5 19.5 8.5 16"/>
    <path d="M19 19.5 15.5 16"/>
    <path d="M6.5 13.5 10.5 17.5"/>
    <path d="M17.5 13.5 13.5 17.5"/>
  `,
  favorites: `
    <path d="m12 3.2 2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 16.72l-5.3 2.79 1.01-5.9-4.29-4.18 5.93-.86z" fill="currentColor" fill-opacity="0.14"/>
  `,
  favoriteFilled: `
    <path d="m12 3.2 2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 16.72l-5.3 2.79 1.01-5.9-4.29-4.18 5.93-.86z" fill="currentColor"/>
  `,
  recent: `
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.12"/>
    <path d="M12 7.5v4.75l3 1.75"/>
  `,
  search: `
    <circle cx="10.75" cy="10.75" r="6.75" fill="currentColor" fill-opacity="0.12"/>
    <path d="m15.75 15.75 4.5 4.5"/>
  `,
  refresh: `
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/>
    <path d="M4 4v4h4"/>
    <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/>
    <path d="M20 20v-4h-4"/>
  `,

  // ---------- Section Headings & Charts ----------
  stats: `
    <rect x="3.5" y="13" width="3.8" height="7.5" rx="1" fill="currentColor" fill-opacity="0.16"/>
    <rect x="10.1" y="9" width="3.8" height="11.5" rx="1" fill="currentColor" fill-opacity="0.16"/>
    <rect x="16.7" y="11" width="3.8" height="9.5" rx="1" fill="currentColor" fill-opacity="0.16"/>
    <path d="M13.5 3 9.5 7.5h3L11 11.5"/>
  `,
  seasonHistory: `
    <path d="M3.5 18.5 8.5 13l4 2.5L20 6.5"/>
    <path d="M16.5 6.5H20V10"/>
    <circle cx="8.5" cy="13" r="1.4" fill="currentColor" stroke="none"/>
    <circle cx="12.5" cy="15.5" r="1.4" fill="currentColor" stroke="none"/>
    <path d="M3.5 20.5h17" stroke-opacity="0.45"/>
  `,
  lpClimb: `
    <path d="M3.5 18.5 8.5 13l3.5 2.5 5.5-7 3 2" fill="none"/>
    <path d="M3.5 18.5 8.5 13l3.5 2.5 5.5-7 3 2v8H3.5z" fill="currentColor" fill-opacity="0.14" stroke="none"/>
    <path d="M14.5 8.5h3v3"/>
    <path d="M3.5 20h17"/>
  `,
  lpCum: `
    <path d="M3.5 19.5h17"/>
    <path d="M4.5 16.5c3.5-.5 5.5-3 8-5.5s4.5-4 7-5"/>
    <path d="M4.5 19.5c3.5-.5 6-1.8 8.5-3.5s4.5-2.5 6.5-3.2" stroke-opacity="0.55"/>
    <circle cx="19.5" cy="6" r="1.4" fill="currentColor" stroke="none"/>
  `,
  lpNet: `
    <path d="M12 3.5v17" stroke-opacity="0.5"/>
    <rect x="12" y="5.5" width="8" height="3.2" rx="1" fill="currentColor" fill-opacity="0.22"/>
    <rect x="12" y="10.4" width="5" height="3.2" rx="1" fill="currentColor" fill-opacity="0.14"/>
    <rect x="5" y="15.3" width="7" height="3.2" rx="1" fill="currentColor" fill-opacity="0.14"/>
  `,
  placement: `
    <rect x="9.5" y="4.5" width="5" height="15.5" rx="1" fill="currentColor" fill-opacity="0.2"/>
    <rect x="3.5" y="9.5" width="6" height="10.5" rx="1" fill="currentColor" fill-opacity="0.12"/>
    <rect x="14.5" y="12.5" width="6" height="7.5" rx="1" fill="currentColor" fill-opacity="0.12"/>
    <path d="M2.5 20h19"/>
  `,
  summary: `
    <rect x="3.5" y="3.5" width="7.2" height="7.2" rx="1.5" fill="currentColor" fill-opacity="0.16"/>
    <rect x="13.3" y="3.5" width="7.2" height="7.2" rx="1.5" fill="currentColor" fill-opacity="0.12"/>
    <rect x="3.5" y="13.3" width="7.2" height="7.2" rx="1.5" fill="currentColor" fill-opacity="0.12"/>
    <rect x="13.3" y="13.3" width="7.2" height="7.2" rx="1.5" fill="currentColor" fill-opacity="0.16"/>
  `,
  compTable: `
    <path d="M12 3 16 5.3v4.4L12 12 8 9.7V5.3z" fill="currentColor" fill-opacity="0.2"/>
    <path d="M8 10.5 12 12.8v4.4L8 19.5 4 17.2v-4.4z" fill="currentColor" fill-opacity="0.12"/>
    <path d="M16 10.5 20 12.8v4.4l-4 2.3-4-2.3v-4.4z" fill="currentColor" fill-opacity="0.12"/>
  `,
  commonComps: `
    <circle cx="9.25" cy="12" r="5.75" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="14.75" cy="12" r="5.75" fill="currentColor" fill-opacity="0.12"/>
  `,
  topComps: `
    <path d="M12.3 3.2c.6 2.8-1.8 4.4-1.8 6.8 0 1.4 1 2.5 2.3 2.5 1.7 0 2.7-1.5 2.4-3.7 2.4 1.6 3.8 4 3.8 6.5a7 7 0 0 1-14 0c0-3.4 2.2-6.5 7.3-12.1z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M12 20a2.8 2.8 0 0 1-2.8-2.8c0-1.5 1.1-2.6 2.8-3.8 1.7 1.2 2.8 2.3 2.8 3.8A2.8 2.8 0 0 1 12 20z" fill="currentColor" fill-opacity="0.22" stroke="none"/>
  `,
  mastery: `
    <path d="M12 3.5 19 6.2v5.3c0 4.6-2.9 7.8-7 9.2-4.1-1.4-7-4.6-7-9.2V6.2z" fill="currentColor" fill-opacity="0.14"/>
    <path d="M12 7.5v8"/>
    <path d="M9.5 12.5h5"/>
  `,
  matchHistory: `
    <rect x="4" y="3.5" width="16" height="17" rx="2.2" fill="currentColor" fill-opacity="0.12"/>
    <path d="M8 8.5h8"/>
    <path d="M8 12h8"/>
    <path d="M8 15.5h5"/>
  `,
  champions: `
    <path d="M12 3.5 18 6v5.5c0 3.7-2.4 6.6-6 8-3.6-1.4-6-4.3-6-8V6z" fill="currentColor" fill-opacity="0.14"/>
    <path d="M8.5 10.5h7"/>
    <path d="M12 10.5v5.5"/>
    <path d="M9 6.5 12 8l3-1.5"/>
  `,
  items: `
    <path d="M18.5 4.5 20 6l-9.2 9.2-2-2z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M8.8 13.2 6.5 11"/>
    <path d="M10.8 15.2 13 17.5"/>
    <path d="M4.5 19.5 8.2 15.8"/>
    <path d="M5.5 6.5h3M7 5v3" stroke-width="1.5"/>
  `,

  // ---------- Actions & Controls ----------
  swap: `
    <path d="M4.5 8.5h15"/>
    <path d="m16 5 3.5 3.5L16 12"/>
    <path d="M19.5 15.5h-15"/>
    <path d="m8 12-3.5 3.5L8 19"/>
  `,
  link: `
    <path d="M10 14a4.2 4.2 0 0 0 6 0l2.8-2.8a4.2 4.2 0 0 0-6-6L11.3 6.7"/>
    <path d="M14 10a4.2 4.2 0 0 0-6 0L5.2 12.8a4.2 4.2 0 0 0 6 6l1.5-1.5"/>
  `,
  share: `
    <rect x="3.5" y="5.5" width="17" height="13" rx="2.2" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="9" cy="10" r="1.4" fill="currentColor" stroke="none"/>
    <path d="m5.5 16.5 4-4 2.8 2.6 2.7-3.1 3.5 4.5"/>
  `,
  download: `
    <path d="M12 4v11"/>
    <path d="m7.5 11.5 4.5 4.5 4.5-4.5"/>
    <path d="M4.5 19.5h15"/>
  `,
  copy: `
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" fill="currentColor" fill-opacity="0.14"/>
    <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>
  `,
  addPlayer: `
    <circle cx="9.5" cy="8.5" r="3.5" fill="currentColor" fill-opacity="0.14"/>
    <path d="M3.5 19.5c.4-3.3 2.8-5.5 6-5.5s5.6 2.2 6 5.5"/>
    <path d="M18 8v6"/>
    <path d="M15 11h6"/>
  `,
  chevronDown: `
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>
  `,
  chevronUp: `
    <path d="m6.5 14.5 5.5-5.5 5.5 5.5"/>
  `,
  close: `
    <path d="m6.5 6.5 11 11"/>
    <path d="m17.5 6.5-11 11"/>
  `,
  filter: `
    <path d="M4 5.5h16l-6.2 7.2v5.3l-3.6 1.8v-7.1z" fill="currentColor" fill-opacity="0.14"/>
  `,
  check: `
    <path d="m5 12.5 4.5 4.5L19 7.5"/>
  `,
  back: `
    <path d="M19 12H5"/>
    <path d="m11 6-6 6 6 6"/>
  `,
  density: `
    <rect x="4" y="4.5" width="16" height="3.2" rx="1" fill="currentColor" fill-opacity="0.16"/>
    <rect x="4" y="10.4" width="16" height="3.2" rx="1" fill="currentColor" fill-opacity="0.16"/>
    <rect x="4" y="16.3" width="16" height="3.2" rx="1" fill="currentColor" fill-opacity="0.16"/>
  `,

  // ---------- Stats, Metrics & Streaks ----------
  trophy: `
    <path d="M7.5 4.5h9v5.2a4.5 4.5 0 0 1-9 0z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M7.5 6.5H4.8a1.8 1.8 0 0 0 0 3.6c1 0 2 .6 2.7 1.4"/>
    <path d="M16.5 6.5h2.7a1.8 1.8 0 0 1 0 3.6c-1 0-2 .6-2.7 1.4"/>
    <path d="M12 14.2v4.3"/>
    <path d="M8.5 19.5h7"/>
  `,
  lp: `
    <path d="M12 3.2 19.5 10 12 20.8 4.5 10z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M4.5 10h15"/>
    <path d="M9.5 10 12 3.2 14.5 10"/>
  `,
  games: `
    <rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fill-opacity="0.12"/>
    <path d="M9.5 4v16M14.5 4v16M4 9.5h16M4 14.5h16" stroke-opacity="0.5"/>
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>
  `,
  rank: `
    <path d="M12 3.2 19 6.5v5.3c0 4.4-2.8 7.5-7 9-4.2-1.5-7-4.6-7-9V6.5z" fill="currentColor" fill-opacity="0.16"/>
    <path d="m9 11.5 3-2.5 3 2.5"/>
    <path d="m9 15 3-2.5 3 2.5"/>
  `,
  serverRank: `
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.12"/>
    <ellipse cx="12" cy="12" rx="3.8" ry="8.5"/>
    <path d="M4 9.5h16M4 14.5h16"/>
  `,
  winrate: `
    <path d="M4.5 17.5 6 7.5l4.2 3.8L12 5.5l1.8 5.8L18 7.5l1.5 10z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M5.5 20h13"/>
  `,
  top4: `
    <circle cx="12" cy="9.5" r="5.5" fill="currentColor" fill-opacity="0.16"/>
    <path d="m9.6 9.5 1.7 1.7 3.2-3.4"/>
    <path d="M8.8 14.3 7.5 20.5l4.5-2 4.5 2-1.3-6.2"/>
  `,
  avgPlace: `
    <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.1"/>
    <circle cx="12" cy="12" r="4.6"/>
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>
  `,
  eighthRate: `
    <path d="M4 7.5 10 13.5l3.5-3.5 6.5 6.5"/>
    <path d="M15.5 16.5H20V12"/>
  `,
  level: `
    <path d="m6.5 15.5 5.5-5.5 5.5 5.5"/>
    <path d="m6.5 10.5 5.5-5.5 5.5 5.5"/>
    <path d="M7.5 19.5h9"/>
  `,
  round: `
    <path d="M7 3.5h10M7 20.5h10"/>
    <path d="M8 3.5v3.2a4 4 0 0 0 1.6 3.2L12 12l2.4-2.1A4 4 0 0 0 16 6.7V3.5" fill="currentColor" fill-opacity="0.14"/>
    <path d="M8 20.5v-3.2a4 4 0 0 1 1.6-3.2L12 12l2.4 2.1a4 4 0 0 1 1.6 3.2v3.2" fill="currentColor" fill-opacity="0.14"/>
  `,
  streakHot: `
    <path d="M12.2 3.2c.6 2.8-1.7 4.4-1.7 6.8 0 1.3.9 2.3 2.2 2.3 1.5 0 2.5-1.3 2.2-3.3 2.3 1.5 3.6 3.8 3.6 6.2a6.5 6.5 0 0 1-13 0c0-3.3 2.1-6.3 6.7-12z" fill="currentColor" fill-opacity="0.18"/>
  `,
  streakCold: `
    <path d="M12 3.5v17"/>
    <path d="m4.6 7.75 14.8 8.5"/>
    <path d="m19.4 7.75-14.8 8.5"/>
    <path d="m9.5 5.5 2.5 2 2.5-2"/>
    <path d="m9.5 18.5 2.5-2 2.5 2"/>
  `,
  formSteady: `
    <path d="M3.5 12h4l2-3.5 3 7 2-3.5h6"/>
  `,

  // ---------- Playstyles (exact keys from shared.js + aliases) ----------
  balanced: `
    <path d="M12 4v15.5"/>
    <path d="M7.5 19.5h9"/>
    <path d="M5 7.5h14"/>
    <path d="M5 7.5 3 13a2.6 2.6 0 0 0 4 0z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M19 7.5 17 13a2.6 2.6 0 0 0 4 0z" fill="currentColor" fill-opacity="0.16"/>
  `,
  highRoller: `
    <rect x="4" y="4" width="16" height="16" rx="3.2" fill="currentColor" fill-opacity="0.14"/>
    <circle cx="8.7" cy="8.7" r="1.25" fill="currentColor" stroke="none"/>
    <circle cx="15.3" cy="8.7" r="1.25" fill="currentColor" stroke="none"/>
    <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none"/>
    <circle cx="8.7" cy="15.3" r="1.25" fill="currentColor" stroke="none"/>
    <circle cx="15.3" cy="15.3" r="1.25" fill="currentColor" stroke="none"/>
  `,
  champion: `
    <path d="M4.5 17.5 6 7.5l4.2 3.8L12 5.5l1.8 5.8L18 7.5l1.5 10z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M5.5 20h13"/>
    <circle cx="12" cy="14" r="1.15" fill="currentColor" stroke="none"/>
  `,
  stabilizer: `
    <path d="M12 3.5 19 6.2v5.3c0 4.6-2.9 7.8-7 9.2-4.1-1.4-7-4.6-7-9.2V6.2z" fill="currentColor" fill-opacity="0.16"/>
    <path d="m9 12 2.2 2.2L15.5 9.8"/>
  `,
  consistent: `
    <path d="M4 17.5 9.5 12l3.5 3 7-7.5"/>
    <path d="M15.5 7.5H20V12"/>
    <path d="M4 20h16" stroke-opacity="0.45"/>
  `,
  fast8th: `
    <path d="M10.6 4.4 3.6 17a1.6 1.6 0 0 0 1.4 2.4h14a1.6 1.6 0 0 0 1.4-2.4L13.4 4.4a1.6 1.6 0 0 0-2.8 0z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M12 9.5v4.2"/>
    <circle cx="12" cy="16.4" r="1.05" fill="currentColor" stroke="none"/>
  `,
  specialist: `
    <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="12" cy="12" r="4.5"/>
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>
  `,
  tilt: `
    <path d="M13 3 5.5 13h5.5l-1 8L18.5 11H13z" fill="currentColor" fill-opacity="0.16"/>
  `,
  firstOrEighth: `
    <path d="M8 19V5"/>
    <path d="m4.5 8.5 3.5-3.5 3.5 3.5"/>
    <path d="M16 5v14"/>
    <path d="m12.5 15.5 3.5 3.5 3.5-3.5"/>
  `,

  // ---------- Player Titles & Badges ----------
  bolt: `
    <path d="M13.2 3 5.5 13.2h5.7L10.3 21 18.5 10.8h-5.7z" fill="currentColor" fill-opacity="0.18"/>
  `,
  flex: `
    <rect x="7.5" y="4.5" width="10.5" height="14.5" rx="2" fill="currentColor" fill-opacity="0.14"/>
    <path d="M5 7.5 3.8 18a1.8 1.8 0 0 0 1.6 2l7.6.8"/>
    <path d="M12.75 9.2 14.5 11.75 12.75 14.3 11 11.75z" fill="currentColor" fill-opacity="0.28" stroke-width="1.3"/>
  `,
  medal: `
    <path d="M8.5 3.5h7l-2 5.5h-3z" fill="currentColor" fill-opacity="0.14"/>
    <circle cx="12" cy="14.5" r="5.5" fill="currentColor" fill-opacity="0.16"/>
    <path d="m12 11.8.8 1.7 1.9.3-1.4 1.3.3 1.9-1.6-.9-1.6.9.3-1.9-1.4-1.3 1.9-.3z" fill="currentColor" stroke="none"/>
  `,
  sprout: `
    <path d="M12 20v-9"/>
    <path d="M12 12c0-4.2 3-7 7.5-7 0 4.5-2.8 7-7.5 7z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M12 14c0-3.2-2.2-5.5-6-5.5 0 3.5 2 5.5 6 5.5z" fill="currentColor" fill-opacity="0.14"/>
  `,
  sparkle: `
    <path d="M12 3.2 14 9.5 20.3 11.5 14 13.5 12 19.8 10 13.5 3.7 11.5 10 9.5z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M18.5 4.2v2.6M17.2 5.5h2.6" stroke-width="1.5"/>
  `,

  // ---------- Meta Bento, Augments, Team Codes, Tables & Notes ----------
  pin: `
    <path d="M9 4.5h6l-1 5.5 2.5 2.5v1.5H7.5v-1.5L10 10z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M12 14v6"/>
  `,
  pinFilled: `
    <path d="M9 4.5h6l-1 5.5 2.5 2.5v1.5H7.5v-1.5L10 10z" fill="currentColor"/>
    <path d="M12 14v6"/>
  `,
  eye: `
    <path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6z" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="12" cy="12" r="2.7" fill="currentColor" fill-opacity="0.22"/>
  `,
  tips: `
    <path d="M9.5 17.5h5M10 20h4"/>
    <path d="M12 3.8a6 6 0 0 0-3.7 10.7c.7.6 1.2 1.4 1.3 2.2h4.8c.1-.8.6-1.6 1.3-2.2A6 6 0 0 0 12 3.8z" fill="currentColor" fill-opacity="0.15"/>
  `,
  board: `
    <path d="M4.5 7.5 8 5.5l3.5 2v4L8 13.5l-3.5-2z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M12.5 7.5 16 5.5l3.5 2v4L16 13.5l-3.5-2z" fill="currentColor" fill-opacity="0.12"/>
    <path d="M8.5 13.5 12 11.5l3.5 2v4L12 19.5l-3.5-2z" fill="currentColor" fill-opacity="0.2"/>
  `,
  bookmark: `
    <path d="M6.5 4.5h11a1.5 1.5 0 0 1 1.5 1.5v14l-7-4-7 4V6a1.5 1.5 0 0 1 1.5-1.5z" fill="currentColor" fill-opacity="0.16"/>
  `,
  edit: `
    <path d="M12 20h9"/>
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" fill="currentColor" fill-opacity="0.14"/>
  `,
  trash: `
    <path d="M4 7h16"/>
    <path d="M9 7V4.5h6V7"/>
    <path d="M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5L17.5 7" fill="currentColor" fill-opacity="0.12"/>
  `,
  exportBox: `
    <path d="M14 4.5h5.5V10"/>
    <path d="M10.5 13.5 19.5 4.5"/>
    <path d="M18.5 13.5v4a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2h4" fill="currentColor" fill-opacity="0.1"/>
  `,
  table: `
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" fill="currentColor" fill-opacity="0.12"/>
    <path d="M3.5 9.5h17"/>
    <path d="M3.5 14.5h17"/>
    <path d="M9.5 9.5v10"/>
  `,
  notes: `
    <path d="M6.5 3.5h8.5l3.5 3.5v13a1.5 1.5 0 0 1-1.5 1.5h-10.5a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5z" fill="currentColor" fill-opacity="0.14"/>
    <path d="M14.5 3.5v4h4"/>
    <path d="M8.5 11.5h7"/>
    <path d="M8.5 15.5h5"/>
  `,
  fontSize: `
    <path d="M4 18 8.5 6 13 18"/>
    <path d="M5.5 14h6"/>
    <path d="M15.5 18v-8"/>
    <path d="M13 12.5 15.5 10l2.5 2.5"/>
  `,
};

/**
 * Returns an inline `<svg>` string for the named k-tft icon.
 * @param {keyof typeof RAW_ICONS} name
 * @param {string} [cls=''] Additional CSS classes appended after `k-icon`.
 * @returns {string}
 */
export function icon(name, cls = '') {
  const body = RAW_ICONS[name];
  if (!body) return '';
  const classAttr = cls ? `k-icon ${cls}` : 'k-icon';
  return `<svg class="${classAttr}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/**
 * Frozen map of all icon keys to their default `<svg class="k-icon" ...>` markup.
 */
export const ICONS = Object.freeze(
  Object.fromEntries(Object.keys(RAW_ICONS).map((k) => [k, icon(k)])),
);

export const ICON_NAMES = Object.freeze(Object.keys(RAW_ICONS));
