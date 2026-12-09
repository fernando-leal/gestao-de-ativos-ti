/* Utilitários de interface, ícones, modais, gráficos e componentes reutilizáveis */
import { api } from './api.js';

/* ---------- Ícones (SVG inline, traço) ---------- */
const ICON_PATHS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  laptop: '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
  display: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  tablet: '<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M12 18h.01"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 15h10"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 6v4"/>',
  headset: '<path d="M3 14v-3a9 9 0 0 1 18 0v3"/><path d="M21 16a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z"/><path d="M3 16a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2Z"/><path d="M19 18v1a3 3 0 0 1-3 3h-3"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/><path d="M17 12h.01"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>',
  mapPin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01M12 6h.01M12 10h.01M12 14h.01"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 12.18-9.17 4.16a2 2 0 0 1-1.66 0L2 12.18"/><path d="m22 17.18-9.17 4.16a2 2 0 0 1-1.66 0L2 17.18"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3Z"/><path d="m9 12 2 2 4-4"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  tag: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m18 15-6-6-6 6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowUpRight: '<path d="M7 17 17 7M7 7h10v10"/>',
  alertTriangle: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM19 14h2M14 19h2M19 19h2v2h-2zM14 21v.01M21 21v.01"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3Z"/><circle cx="12" cy="13" r="3"/>',
  paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  moreHorizontal: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
  fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
  truck: '<path d="M10 17h4V5H2v12h3M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
  move: '<path d="M5 9 2 12l3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.14a1.68 1.68 0 0 1 1.23-2.82h2.06A5.5 5.5 0 0 0 22 10.85C22 5.95 17.5 2 12 2Z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2"/>',
  hardDrive: '<path d="M22 12H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/><path d="M6 16h.01M10 16h.01"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/>',
  shieldCheck: '<path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3Z"/><path d="m9 12 2 2 4-4"/>',
  userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  arrowDownUp: '<path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  phoneCall: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z"/>',
  idCard: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M6 16c.5-1.5 1.5-2 2-2s1.5.5 2 2M14 9h5M14 13h5"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/>',
  cornerDownLeft: '<path d="m9 10-5 5 5 5"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  warehouse: '<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12M6 14h12M6 10h12"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
  helpCircle: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
  filterX: '<path d="M13.01 4H2l8 9.46V19l4 2v-8.54"/><path d="m17 8 5 5M22 8l-5 5"/>',
  layoutGrid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  packageCheck: '<path d="m16 16 2 2 4-4"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01M10 6h.01M10 18h.01"/>',
  smartphone: '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 18h.01"/>',
  headphones: '<path d="M3 14v-3a9 9 0 0 1 18 0v3"/><path d="M21 16a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z"/><path d="M3 16a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2Z"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
  columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18M3 9h18"/>',
  xCircle: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  userX: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5M22 8l-5 5"/>',
};

export function icon(name, size = 18, cls = '') {
  const path = ICON_PATHS[name] || ICON_PATHS.box;
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function iconForCategory(category) {
  const map = { Desktop: 'monitor', Notebook: 'laptop', Monitor: 'display', Celular: 'phone', Tablet: 'tablet', Teclado: 'keyboard', Mouse: 'mouse', Headset: 'headset', Impressora: 'printer', 'Outros Periféricos': 'box' };
  return map[category] || category || 'box';
}

/* ---------- Meta / labels ---------- */
let metaCache = { statuses: [], conditions: [], movementTypes: [], rooms: [], categories: [], brands: [], collaborators: [], units: [], departments: [], disposalReasons: [], maintenanceTypes: [], settings: {} };
export function setMetaCache(meta) { metaCache = { ...metaCache, ...meta }; }
export function getMeta() { return metaCache; }

export function statusMeta(key) {
  return (metaCache.statuses || []).find((s) => s.key === key) || { key, label: key, color: '#64748b' };
}
export function conditionMeta(key) {
  return (metaCache.conditions || []).find((c) => c.key === key) || { key, label: key, color: '#64748b' };
}
export function movementMeta(key) {
  return (metaCache.movementTypes || []).find((m) => m.key === key) || { key, label: key };
}
export function maintenanceMeta(key) {
  return (metaCache.maintenanceStatuses || []).find((m) => m.key === key) || { key, label: key, color: '#64748b' };
}

export function hexToRgba(hex, alpha = 0.12) {
  if (!hex) return `rgba(100,116,139,${alpha})`;
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return `rgba(100,116,139,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function statusBadge(key, { lg = false } = {}) {
  const m = statusMeta(key);
  return `<span class="badge${lg ? ' badge-lg' : ''}" style="color:${m.color};background:${hexToRgba(m.color, 0.13)}"><span class="dot"></span>${esc(m.label)}</span>`;
}
export function conditionBadge(key, { lg = false } = {}) {
  const m = conditionMeta(key);
  return `<span class="badge${lg ? ' badge-lg' : ''}" style="color:${m.color};background:${hexToRgba(m.color, 0.13)}"><span class="dot"></span>${esc(m.label)}</span>`;
}
export function maintenanceBadge(key) {
  const m = maintenanceMeta(key);
  return `<span class="badge" style="color:${m.color};background:${hexToRgba(m.color, 0.13)}"><span class="dot"></span>${esc(m.label)}</span>`;
}

/* ---------- Formatação ---------- */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR');
}
export function fmtDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function fmtMoney(value) {
  if (value === null || value === undefined || value === '') return '—';
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
export function fmtNumber(value) {
  return Number(value || 0).toLocaleString('pt-BR');
}
export function timeAgo(value) {
  if (!value) return '—';
  const d = new Date(value);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return `há ${months} ${months === 1 ? 'mês' : 'meses'}`;
  return `há ${Math.floor(months / 12)} ano(s)`;
}
export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}
export function avatar(name, size = '') {
  return `<span class="avatar ${size}">${esc(initials(name))}</span>`;
}
export function dateOnly(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}
export function pluralize(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`;
}
export function debounce(fn, wait = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

/* ---------- Toasts ---------- */
export function toast(message, type = 'success', timeout = 4200) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  const iconName = type === 'error' ? 'alertTriangle' : type === 'warning' ? 'alertTriangle' : type === 'info' ? 'info' : 'checkCircle';
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(iconName, 18)}<div>${esc(message)}</div><button class="t-close" aria-label="Fechar">${icon('x', 14)}</button>`;
  const close = () => { el.style.animation = 'fadeOut .18s ease forwards'; setTimeout(() => el.remove(), 180); };
  el.querySelector('.t-close').addEventListener('click', close);
  box.appendChild(el);
  setTimeout(close, timeout);
}

/* ---------- Modal ---------- */
export function openModal({ title, subtitle = '', body = '', footer = '', size = 'md', onMount = null, closable = true }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <div><h3>${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
        ${closable ? `<button class="modal-close" data-modal-close aria-label="Fechar">${icon('x', 19)}</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';
  const close = () => {
    backdrop.remove();
    if (!document.querySelector('.modal-backdrop')) document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape' && closable) close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && closable) close();
  });
  backdrop.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
  if (onMount) onMount(backdrop.querySelector('.modal'), close);
  return { el: backdrop.querySelector('.modal'), backlog: backdrop, close };
}

export function confirmDialog({ title = 'Confirmação', message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, details = '' }) {
  return new Promise((resolve) => {
    const modal = openModal({
      title,
      body: `<p style="font-size:13px;color:var(--text-soft);line-height:1.6">${message}</p>${details ? `<div class="alert-box ${danger ? 'danger' : 'info'} mt-16">${icon(danger ? 'alertTriangle' : 'info', 17)}<div>${details}</div></div>` : ''}`,
      footer: `<button class="btn" data-cancel>${esc(cancelLabel)}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmLabel)}</button>`,
      size: '',
      onMount(el, close) {
        el.querySelector('[data-cancel]').addEventListener('click', () => { close(); resolve(false); });
        el.querySelector('[data-ok]').addEventListener('click', () => { close(); resolve(true); });
      },
    });
    modal.backlog.addEventListener('click', (e) => { if (e.target === modal.backlog) resolve(false); });
  });
}

/* ---------- Formulários ---------- */
export function serializeForm(form) {
  const out = {};
  for (const el of Array.from(form.elements)) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') {
      out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === 'file') {
      continue;
    } else if (el.multiple) {
      out[el.name] = Array.from(el.selectedOptions).map((o) => o.value);
    } else {
      out[el.name] = el.value;
    }
  }
  return out;
}

export function setFieldError(form, name, message) {
  const wrap = form.querySelector(`[data-field="${name}"]`) || form.querySelector(`[name="${name}"]`)?.closest('.field');
  if (!wrap) return;
  wrap.classList.add('invalid');
  let err = wrap.querySelector('.error');
  if (!err) {
    err = document.createElement('div');
    err.className = 'error';
    wrap.appendChild(err);
  }
  err.textContent = message;
}

export function clearFormErrors(form) {
  form.querySelectorAll('.field.invalid').forEach((f) => f.classList.remove('invalid'));
  form.querySelectorAll('.field .error').forEach((e) => { e.textContent = ''; });
}

export function showFormErrors(form, err) {
  clearFormErrors(form);
  if (!err) return false;
  if (err.details && typeof err.details === 'object') {
    for (const [name, message] of Object.entries(err.details)) setFieldError(form, name, message);
    const first = form.querySelector('.field.invalid input, .field.invalid select, .field.invalid textarea');
    if (first) first.focus();
    return true;
  }
  return false;
}

export function formToJson(form) {
  const data = serializeForm(form);
  for (const [k, v] of Object.entries(data)) {
    if (v === '') data[k] = null;
  }
  return data;
}

export function field({ name, label, type = 'text', value = '', required = false, placeholder = '', hint = '', options = null, span = 1, min, max, step, disabled = false, rows = 3 }) {
  const req = required ? '<span class="req">*</span>' : '';
  const cls = span === 2 ? 'span-2' : span === 3 ? 'span-3' : '';
  let control;
  if (type === 'select') {
    control = `<select name="${name}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''}>
      ${options.map((o) => {
        const val = typeof o === 'object' ? o.value : o;
        const lbl = typeof o === 'object' ? o.label : o;
        return `<option value="${esc(val)}" ${String(val) === String(value ?? '') ? 'selected' : ''}>${esc(lbl)}</option>`;
      }).join('')}
    </select>`;
  } else if (type === 'textarea') {
    control = `<textarea name="${name}" placeholder="${esc(placeholder)}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} rows="${rows}">${esc(value ?? '')}</textarea>`;
  } else {
    control = `<input type="${type}" name="${name}" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} ${min !== undefined ? `min="${min}"` : ''} ${max !== undefined ? `max="${max}"` : ''} ${step !== undefined ? `step="${step}"` : ''} />`;
  }
  return `<div class="field ${cls}" data-field="${name}"><label>${esc(label)}${req}</label>${control}${hint ? `<span class="hint">${hint}</span>` : ''}<span class="error"></span></div>`;
}

/* ---------- Tabela / paginação ---------- */
export function pageNumbers(page, pages) {
  const out = [];
  const add = (p) => out.push(p);
  if (pages <= 7) { for (let i = 1; i <= pages; i += 1) add(i); return out; }
  add(1);
  if (page > 3) add('...');
  for (let i = Math.max(2, page - 1); i <= Math.min(pages - 1, page + 1); i += 1) add(i);
  if (page < pages - 2) add('...');
  add(pages);
  return out;
}

export function paginationHtml(page, pages, total, pageSize) {
  const list = pageNumbers(page, pages).map((p) => p === '...'
    ? '<span class="page-dots">…</span>'
    : `<button class="page-btn ${p === page ? 'active' : ''}" data-page="${p}">${p}</button>`).join('');
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return `<div class="table-footer">
    <div class="info">Mostrando <strong>${from}–${to}</strong> de <strong>${total}</strong> registro(s)</div>
    <div class="pagination">
      <button class="page-btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 14)}</button>
      ${list}
      <button class="page-btn" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${icon('chevronRight', 14)}</button>
    </div>
  </div>`;
}

export function bindPagination(root, onPage) {
  root.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = Number(btn.dataset.page);
      if (p >= 1) onPage(p);
    });
  });
}

export function emptyState(iconName, title, text = '', action = '') {
  return `<div class="empty-state"><div class="icon">${icon(iconName, 26)}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}

/* ---------- Gráficos ---------- */
const chartInstances = new Map();
export function renderChart(canvasId, config) {
  if (typeof Chart === 'undefined') return;
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  if (chartInstances.has(canvasId)) {
    try { chartInstances.get(canvasId).destroy(); } catch { /* ignore */ }
    chartInstances.delete(canvasId);
  }
  const css = getComputedStyle(document.documentElement);
  const textColor = css.getPropertyValue('--muted').trim() || '#64748b';
  const gridColor = css.getPropertyValue('--border').trim() || '#e4e9f2';
  const font = css.getPropertyValue('--font').trim() || 'Inter, sans-serif';
  const defaults = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 500 },
    plugins: {
      legend: { labels: { color: textColor, boxWidth: 9, boxHeight: 9, usePointStyle: true, pointStyle: 'circle', padding: 14, font: { family: font, size: 11.5 } } },
      tooltip: { backgroundColor: '#0b1428', titleFont: { family: font, size: 12 }, bodyFont: { family: font, size: 12 }, padding: 10, cornerRadius: 8, displayColors: true, boxPadding: 4 },
    },
    scales: config.type === 'doughnut' || config.type === 'pie' ? undefined : {
      x: { grid: { display: false, drawBorder: false }, ticks: { color: textColor, font: { family: font, size: 11 }, maxRotation: 35, minRotation: 0 } },
      y: { beginAtZero: true, border: { display: false }, grid: { color: gridColor, drawTicks: false }, ticks: { color: textColor, font: { family: font, size: 11 }, precision: 0 } },
    },
  };
  const merged = {
    ...config,
    options: {
      ...defaults,
      ...(config.options || {}),
      plugins: { ...defaults.plugins, ...(config.options?.plugins || {}) },
      scales: config.options?.scales || defaults.scales,
    },
  };
  if (config.options?.onClick) merged.options.onClick = config.options.onClick;
  const chart = new Chart(canvas, merged);
  chartInstances.set(canvasId, chart);
  return chart;
}

/* ---------- Dropdown ---------- */
/* ---------- Política de senha (espelha o backend) ---------- */
export const PASSWORD_RULES = [
  { key: 'length', label: 'Mínimo de 10 caracteres', test: (p) => p.length >= 10 },
  { key: 'upper', label: 'Pelo menos uma letra maiúscula', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'Pelo menos uma letra minúscula', test: (p) => /[a-z]/.test(p) },
  { key: 'digit', label: 'Pelo menos um número', test: (p) => /\d/.test(p) },
  { key: 'special', label: 'Pelo menos um caractere especial', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export function passwordStrength(password) {
  const p = String(password || '');
  if (!p) return { score: 0, label: 'Muito fraca' };
  let score = 0;
  if (p.length >= 10) score += 1;
  if (p.length >= 14) score += 1;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score += 1;
  if (/\d/.test(p)) score += 1;
  if (/[^A-Za-z0-9]/.test(p)) score += 1;
  const capped = Math.min(4, score);
  return { score: capped, label: ['Muito fraca', 'Fraca', 'Razoável', 'Forte', 'Muito forte'][capped] };
}

export function bindPasswordStrength(input, meter, rulesEl, minLength = 10) {
  if (!input) return;
  const update = () => {
    const value = input.value;
    const strength = passwordStrength(value);
    if (meter) {
      meter.innerHTML = `<span class="pw-bar"><i style="width:${(strength.score / 4) * 100}%;background:${['var(--red)', 'var(--red)', 'var(--amber)', 'var(--green)', 'var(--green)'][strength.score]}"></i></span><span class="pw-label">${strength.label}</span>`;
    }
    if (rulesEl) {
      rulesEl.innerHTML = PASSWORD_RULES.map((rule) => {
        const lengthRule = rule.key === 'length';
        const passed = lengthRule ? value.length >= minLength : rule.test(value);
        const label = lengthRule ? `Mínimo de ${minLength} caracteres` : rule.label;
        return `<span class="pw-rule ${passed ? 'ok' : ''}">${icon(passed ? 'checkCircle' : 'x', 13)} ${label}</span>`;
      }).join('');
    }
  };
  input.addEventListener('input', update);
  update();
}

export function setupDropdown(trigger, menu) {  const toggle = (e) => {
    e.stopPropagation();
    const isOpen = !menu.hidden;
    document.querySelectorAll('.dropdown-menu').forEach((m) => { m.hidden = true; });
    menu.hidden = isOpen;
  };
  trigger.addEventListener('click', toggle);
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.addEventListener('click', (e) => e.stopPropagation());
  return () => trigger.removeEventListener('click', toggle);
}

/* ---------- Seletor de equipamento (busca) ---------- */
export function mountEquipmentPicker(root, { initial = null, placeholder = 'Buscar por nome, código, patrimônio ou série...', onSelect = null, status = null, module = 'movements' } = {}) {
  root.innerHTML = `
    <div class="eq-picker" style="position:relative">
      <div class="input-with-icon">${icon('search', 16)}<input type="text" class="picker-input" placeholder="${esc(placeholder)}" autocomplete="off" /></div>
      <div class="picker-results" hidden style="position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;background:var(--surface);border:1px solid var(--border);border-radius:10px;box-shadow:var(--shadow-lg);max-height:260px;overflow-y:auto"></div>
      <div class="picker-selected mt-8" hidden></div>
      <input type="hidden" name="equipment_id" />
    </div>`;
  const input = root.querySelector('.picker-input');
  const results = root.querySelector('.picker-results');
  const selected = root.querySelector('.picker-selected');
  const hidden = root.querySelector('[name="equipment_id"]');
  let current = null;
  let items = [];

  const renderSelected = () => {
    if (!current) { selected.hidden = true; selected.innerHTML = ''; hidden.value = ''; return; }
    hidden.value = current.id;
    selected.hidden = false;
    selected.innerHTML = `<div class="card card-pad" style="padding:11px 13px;display:flex;align-items:center;gap:10px">
      <div class="eq-card-icon" style="width:34px;height:34px;flex-basis:34px">${icon(iconForCategory(current.category_name), 17)}</div>
      <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:12.5px">${esc(current.name)}</div>
      <div class="tiny muted"><span class="mono">${esc(current.code)}</span> · ${esc(current.room_name || 'Sem localização')} · ${esc(statusMeta(current.status).label)}</div></div>
      <button type="button" class="icon-btn plain" data-clear-picker style="width:28px;height:28px">${icon('x', 14)}</button></div>`;
    selected.querySelector('[data-clear-picker]').addEventListener('click', () => {
      current = null; renderSelected(); input.value = ''; input.focus();
      if (onSelect) onSelect(null);
    });
  };

  const search = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 1) { results.hidden = true; return; }
    try {
      const params = new URLSearchParams({ q, pageSize: '8' });
      if (status) params.set('status', status);
      const data = await api.get(`/equipment-choices/${module}?${params.toString()}`);
      items = data.items;
      if (!items.length) {
        results.innerHTML = `<div class="search-empty">Nenhum equipamento encontrado.</div>`;
      } else {
        results.innerHTML = items.map((e, i) => `<button type="button" class="search-item" data-i="${i}" style="width:100%;border:none;background:transparent;text-align:left;cursor:pointer">
          <span class="si-icon">${icon(iconForCategory(e.category_name), 15)}</span>
          <span style="flex:1;min-width:0"><span class="si-title" style="display:block">${esc(e.name)}</span>
          <span class="si-sub" style="display:block">${esc(e.code)} · ${esc(e.room_name || 'Sem localização')} · ${esc(statusMeta(e.status).label)}</span></span>
          <span style="flex:0 0 auto">${statusBadge(e.status)}</span></button>`).join('');
        results.querySelectorAll('[data-i]').forEach((btn) => btn.addEventListener('click', () => {
          current = items[Number(btn.dataset.i)];
          input.value = current.name;
          results.hidden = true;
          renderSelected();
          if (onSelect) onSelect(current);
        }));
      }
      results.hidden = false;
    } catch (err) {
      results.innerHTML = `<div class="search-empty">${esc(err.message)}</div>`;
      results.hidden = false;
    }
  }, 220);

  input.addEventListener('input', () => { current = null; hidden.value = ''; search(); });
  input.addEventListener('focus', () => { if (input.value.trim()) search(); });
  document.addEventListener('click', (e) => { if (!root.contains(e.target)) results.hidden = true; });
  if (initial) { current = initial; input.value = initial.name; renderSelected(); }

  return {
    get value() { return current; },
    set(equipment) { current = equipment; input.value = equipment ? equipment.name : ''; renderSelected(); if (onSelect) onSelect(equipment); },
  };
}

/* ---------- Impressão de documentos ---------- */
export async function printHtml(title, innerHtml, module) {
  const win = window.open('', '_blank', 'width=1100,height=800');
  if (!win) { toast('O navegador bloqueou a janela de impressão. Permita pop-ups.', 'warning'); return; }
  try {
    const response = await fetch(`/api/print/${encodeURIComponent(module)}`, { method: 'POST' });
    if (!response.ok) throw new Error('A impressão não está disponível para esta sessão.');
  } catch (err) {
    win.close();
    toast(err.message, 'error');
    return;
  }
  const css = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => `<link rel="stylesheet" href="${l.href}">`).join('');
  win.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title>${css}
    <style>
      body { background:#fff; color:#0f172a; padding:24px; }
      .print-doc { max-width:1100px; margin:0 auto; }
      .print-head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #0b1c3d; padding-bottom:14px; margin-bottom:18px; }
      .print-head img { max-height:52px; max-width:160px; object-fit:contain; }
      .print-head h1 { font-size:20px; margin:0; }
      .print-head .sub { font-size:11px; color:#64748b; margin-top:3px; }
      .print-meta { font-size:11px; color:#64748b; text-align:right; line-height:1.7; }
      .print-summary { display:flex; gap:30px; margin-bottom:16px; flex-wrap:wrap; }
      .print-summary .ps .n { font-size:18px; font-weight:800; color:#0f172a; }
      .print-summary .ps .l { font-size:9px; text-transform:uppercase; letter-spacing:.06em; color:#64748b; }
      table.print-table { width:100%; border-collapse:collapse; font-size:10.5px; }
      table.print-table th { text-align:left; background:#f1f5f9; border:1px solid #cbd5e1; padding:6px 7px; font-size:9px; text-transform:uppercase; letter-spacing:.04em; color:#334155; }
      table.print-table td { border:1px solid #e2e8f0; padding:5px 7px; vertical-align:top; }
      table.print-table tr:nth-child(even) td { background:#f8fafc; }
      .print-foot { margin-top:16px; padding-top:10px; border-top:1px solid #cbd5e1; font-size:9.5px; color:#64748b; display:flex; justify-content:space-between; }
      @page { size: A4 landscape; margin: 12mm; }
      @media print { body { padding:0; } .no-print { display:none !important; } }
    </style></head><body><div class="print-doc">${innerHtml}
    <div class="print-foot"><span>Documento gerado pelo sistema de Gestão de Ativos de TI</span><span>${new Date().toLocaleString('pt-BR')}</span></div>
    </div>
    <script>
      (function(){
        var fired=false;
        function go(){ if(fired) return; fired=true; window.print(); }
        var imgs=[].slice.call(document.images);
        var pending=imgs.filter(function(i){ return !i.complete; }).length;
        if(!pending){ setTimeout(go,400); return; }
        var done=function(){ pending--; if(pending<=0) setTimeout(go,250); };
        imgs.forEach(function(i){ if(!i.complete){ i.addEventListener('load',done); i.addEventListener('error',done); } });
        setTimeout(go,4000);
      })();
    <\/script>
    </body></html>`);
  win.document.close();
}
