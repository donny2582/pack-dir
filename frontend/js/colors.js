// 依副檔名配色，以及開啟前需要先確認的副檔名。

/** 副檔名（小寫、不含點）→ 顏色。同類型的檔案用相近的顏色，圖例上一眼看得出資料、程式碼、圖片的比例。 */
const EXT_COLORS = new Map(Object.entries({
  // Python 與筆記本
  py: '#4B8BBE', pyw: '#4B8BBE', pyi: '#4B8BBE', pyx: '#4B8BBE', ipynb: '#F37626',
  // 資料
  csv: '#3FB950', tsv: '#3FB950', xlsx: '#2EA043', xls: '#2EA043', xlsm: '#2EA043', xlsb: '#2EA043', ods: '#2EA043',
  parquet: '#39C5CF', feather: '#39C5CF', arrow: '#39C5CF', orc: '#39C5CF', avro: '#39C5CF', h5: '#56D4DD', hdf5: '#56D4DD',
  pkl: '#7EE787', pickle: '#7EE787', npy: '#7EE787', npz: '#7EE787',
  json: '#E3B341', jsonl: '#E3B341', ndjson: '#E3B341', geojson: '#E3B341', yaml: '#D29922', yml: '#D29922', toml: '#C9824A',
  xml: '#E37933', ini: '#9DA7B3', cfg: '#9DA7B3', conf: '#9DA7B3', env: '#9DA7B3',
  sql: '#F0883E', db: '#BC8CFF', sqlite: '#BC8CFF', sqlite3: '#BC8CFF', duckdb: '#BC8CFF',
  // 文件
  md: '#79C0FF', markdown: '#79C0FF', rst: '#79C0FF', txt: '#B1BAC4', log: '#768390', pdf: '#F85149',
  doc: '#4A8BDF', docx: '#4A8BDF', odt: '#4A8BDF', rtf: '#4A8BDF', ppt: '#E8693F', pptx: '#E8693F',
  // 程式碼
  js: '#F1E05A', mjs: '#F1E05A', cjs: '#F1E05A', jsx: '#F1E05A', ts: '#3178C6', tsx: '#3178C6', mts: '#3178C6',
  html: '#E34C26', htm: '#E34C26', css: '#8F6FD6', scss: '#C6538C', vue: '#41B883', svelte: '#FF3E00',
  rs: '#DEA584', go: '#00ADD8', java: '#B07219', kt: '#A97BFF', c: '#8A9BA8', h: '#8A9BA8', cpp: '#F34B7D', hpp: '#F34B7D',
  cs: '#2BAF4A', rb: '#CC342D', php: '#777BB4', r: '#198CE7', jl: '#A270BA', swift: '#F05138', dart: '#00B4AB', lua: '#6C7FD8',
  sh: '#89E051', bash: '#89E051', ps1: '#5391FE', psm1: '#5391FE', bat: '#C1F12E', cmd: '#C1F12E',
  // 圖片
  png: '#D2A8FF', jpg: '#D2A8FF', jpeg: '#D2A8FF', gif: '#D2A8FF', bmp: '#D2A8FF', webp: '#D2A8FF', tif: '#D2A8FF',
  tiff: '#D2A8FF', ico: '#D2A8FF', heic: '#D2A8FF', svg: '#FFB13B', psd: '#31A8FF', ai: '#FF9A00',
  // 影音
  mp4: '#FF7B72', mov: '#FF7B72', avi: '#FF7B72', mkv: '#FF7B72', webm: '#FF7B72',
  mp3: '#FFA657', wav: '#FFA657', flac: '#FFA657', m4a: '#FFA657', ogg: '#FFA657',
  // 壓縮檔與二進位
  zip: '#A5814B', '7z': '#A5814B', rar: '#A5814B', tar: '#A5814B', gz: '#A5814B', bz2: '#A5814B', xz: '#A5814B',
  exe: '#6E7681', dll: '#6E7681', msi: '#6E7681', so: '#6E7681', bin: '#6E7681', lock: '#545D68',
}));

/** 用預設程式開啟時可能會直接「執行」的類型：開啟前先跳確認 */
export const RISKY = new Set(('exe com scr pif msi msp msc cpl bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta lnk url reg ' +
  'py pyw jar appref-ms application gadget').split(' '));

/** 小寫副檔名（不含點）；沒有副檔名或以點開頭的檔名（如 .gitignore）回傳空字串 */
export function extOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 && i < name.length - 1 ? name.slice(i + 1).toLowerCase() : '';
}

/** 不在清單裡的副檔名算出來的顏色（快取起來，不必每次重算） */
const colorCache = new Map();
/** 副檔名對應的顏色；不在清單裡的副檔名用雜湊產生固定的顏色 */
export function colorFor(ext) {
  if (EXT_COLORS.has(ext)) return EXT_COLORS.get(ext);
  if (!ext) return '#768390';
  let c = colorCache.get(ext);
  if (!c) {
    // 簡單的字串雜湊 → 色相；飽和度與亮度固定，顏色才不會太刺眼或太暗
    let h = 0;
    for (const ch of ext) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    c = `hsl(${h % 360},42%,60%)`;
    colorCache.set(ext, c);
  }
  return c;
}
