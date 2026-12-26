#!/usr/bin/env node
// ============================================
// TarakanCase · version.js · управление версиями
// Запуск: node .scripts/version.js
// Флаги: --type=m|n|f|s  --yes  --no-backup  --no-push  --dry-run
// Зависимостей нет: ZIP собирается встроенным zlib.
// ============================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'version.config.json');

// ---------- Логгер ----------
const LOG = {
  info:  (m) => console.log(`ℹ️  ${m}`),
  ok:    (m) => console.log(`✅ ${m}`),
  warn:  (m) => console.warn(`⚠️  ${m}`),
  error: (m) => console.error(`❌ ${m}`),
  step:  (m) => console.log(`\n▶ ${m}`),
  raw:   (m) => console.log(m)
};

// ---------- CLI ----------
const argv = process.argv.slice(2);

function getFlagValue(name) {
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf(`--${name}`);
  if (i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('-')) return argv[i + 1];
  return null;
}

const FLAGS = {
  type: getFlagValue('type'),
  yes: argv.includes('--yes') || argv.includes('-y'),
  noBackup: argv.includes('--no-backup'),
  noPush: argv.includes('--no-push'),
  dryRun: argv.includes('--dry-run'),
  help: argv.includes('--help') || argv.includes('-h')
};

if (FLAGS.help) {
  console.log(`TarakanCase version manager

Usage: node .scripts/version.js [options]

Options:
  --type=m|n|f|s Тип обновления (m=мажор, n=минор, f=фикс, s=пропустить)
  --yes, -y      Не спрашивать подтверждения (бэкап делается, push — нет)
  --no-backup    Пропустить бэкап
  --no-push      Не предлагать git commit/push
  --dry-run      Показать что будет сделано, не менять файлы
  --help, -h     Эта справка

Версия хранится в package.json, показывается в футере index.html
(#appVersion) и подставляется в ?v= для CSS/JS-ассетов проекта.
`);
  process.exit(0);
}

// ---------- Конфигурация ----------
function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    LOG.error(`Конфиг не найден: ${CONFIG_PATH}`);
    process.exit(1);
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    for (const key of ['projectName', 'packageFile', 'indexFile', 'indexVersionRegex', 'cacheBust', 'backup']) {
      if (!cfg[key]) throw new Error(`в конфиге нет поля "${key}"`);
    }
    if (!Array.isArray(cfg.cacheBust.files) || cfg.cacheBust.files.length === 0) {
      throw new Error('cacheBust.files должен быть непустым массивом');
    }
    return cfg;
  } catch (e) {
    LOG.error(`Ошибка конфига: ${e.message}`);
    process.exit(1);
  }
}

const CONFIG = loadConfig();
const BACKUP_CFG = CONFIG.backup;
const CLEANUP = BACKUP_CFG.cleanup || {};
const SKIP_SET = new Set((BACKUP_CFG.skip || []).map(toPosix));

// ---------- Утилиты ----------
function toPosix(p) {
  return p.split(path.sep).join('/');
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(2) + ' MB';
  return (bytes / 1024 ** 3).toFixed(2) + ' GB';
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function isYes(answer) {
  return ['y', 'yes', 'д', 'да'].includes(String(answer).trim().toLowerCase());
}

let rl = null;
function ask(question) {
  if (!rl) rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl.question(question);
}

// ---------- Git ----------
function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'ignore']
  });
}

function gitInfo() {
  if (!CONFIG.git?.enabled) return { commit: '(git отключён)', status: '', branch: '' };
  try {
    const commit = git(['rev-parse', '--short', 'HEAD']).trim();
    const status = git(['status', '--porcelain']).trim();
    let branch = '';
    try { branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch (_) {}
    return { commit, status: status ? 'есть изменения' : 'чисто', branch };
  } catch (_) {
    return { commit: '(нет git)', status: '', branch: '' };
  }
}

// ---------- Версия ----------
function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v).trim());
  if (!m) throw new Error(`Некорректная версия: ${v}`);
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

function bumpVersion(cur, type) {
  const v = parseVersion(cur);
  if (type === 'm') return { major: v.major + 1, minor: 0, patch: 0 };
  if (type === 'n') return { major: v.major, minor: v.minor + 1, patch: 0 };
  if (type === 'f') return { major: v.major, minor: v.minor, patch: v.patch + 1 };
  if (type === 's') return { major: v.major, minor: v.minor, patch: v.patch };
  throw new Error('Тип должен быть m / n / f / s');
}

const formatVersion = ({ major, minor, patch }) => `${major}.${minor}.${patch}`;

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ---------- Cache-busting ----------
const VERSION_PARAM = escapeRegExp(CONFIG.versionParam || 'v');

/**
 * Проставляет ?v=<version> локальным CSS/JS-ссылкам.
 * HTML: href/src="styles.css", src="js/app.js".
 * JS:   import ... from './data.js', import './x.js', import('./x.js').
 */
function applyCacheBust(content, ext, version) {
  let count = 0;
  let next = content;

  if (ext === '.html') {
    const re = new RegExp(
      `(\\b(?:href|src)\\s*=\\s*)(["'])(?!https?:|//|data:|#|/)([^"'?#]+\\.(?:css|js))(?:\\?${VERSION_PARAM}=[^"']*)?\\2`,
      'g'
    );
    next = next.replace(re, (m, prefix, quote, asset) => {
      count++;
      return `${prefix}${quote}${asset}?${CONFIG.versionParam || 'v'}=${version}${quote}`;
    });
  } else if (ext === '.js' || ext === '.mjs') {
    const re = new RegExp(
      `((?:from\\s*|import\\s*\\(\\s*|import\\s+)['"])(\\.{1,2}\\/[^'"?#]+\\.(?:js|css))(?:\\?${VERSION_PARAM}=[^'"]*)?(['"])`,
      'g'
    );
    next = next.replace(re, (m, prefix, spec, quote) => {
      count++;
      return `${prefix}${spec}?${CONFIG.versionParam || 'v'}=${version}${quote}`;
    });
  }

  return { content: next, count };
}

// ---------- Подготовка изменений ----------
function buildUpdates(currentVersion, newVersion) {
  const updates = [];
  const seen = new Set();

  function add(absPath, oldContent, newContent, note) {
    if (newContent === oldContent) return;
    const key = path.resolve(absPath);
    if (seen.has(key)) throw new Error(`Файл указан дважды: ${toPosix(path.relative(ROOT, absPath))}`);
    seen.add(key);
    updates.push({
      abs: key,
      rel: toPosix(path.relative(ROOT, key)),
      oldContent,
      newContent,
      note
    });
  }

  // 1. package.json — единственный источник версии
  const pkgAbs = path.join(ROOT, CONFIG.packageFile);
  const pkgOld = fs.readFileSync(pkgAbs, 'utf8');
  const pkg = JSON.parse(pkgOld);
  if (typeof pkg.version !== 'string') throw new Error(`В ${CONFIG.packageFile} нет строкового поля version`);
  if (pkg.version !== currentVersion) {
    throw new Error(`Версия в ${CONFIG.packageFile} (${pkg.version}) не совпадает с ожидаемой (${currentVersion})`);
  }
  pkg.version = newVersion;
  add(pkgAbs, pkgOld, JSON.stringify(pkg, null, 2) + '\n', 'version');

  // 2. index.html — бейдж версии + cache-busting
  const indexAbs = path.join(ROOT, CONFIG.indexFile);
  const indexOld = fs.readFileSync(indexAbs, 'utf8');
  const badgeRe = new RegExp(CONFIG.indexVersionRegex);
  if (!badgeRe.test(indexOld)) {
    throw new Error(`В ${CONFIG.indexFile} не найден бейдж версии (indexVersionRegex)`);
  }
  let indexNew = indexOld.replace(badgeRe, (m, open, close) => `${open}v${newVersion}${close}`);
  const indexBust = applyCacheBust(indexNew, '.html', newVersion);
  if (indexBust.count === 0) {
    throw new Error(`В ${CONFIG.indexFile} не найдены локальные CSS/JS-ссылки для ?v=`);
  }
  indexNew = indexBust.content;
  if (!/<\/html>\s*$/.test(indexNew.trim())) throw new Error(`${CONFIG.indexFile}: неожиданный конец файла`);
  add(indexAbs, indexOld, indexNew, `бейдж v${newVersion}, ссылок: ${indexBust.count}`);

  // 3. JS-модули — версионируем относительные import-спецификаторы
  const indexRel = toPosix(path.relative(ROOT, indexAbs));
  for (const file of CONFIG.cacheBust.files) {
    const rel = toPosix(file);
    if (rel === indexRel) continue;
    const abs = path.resolve(ROOT, file);
    if (!abs.startsWith(ROOT + path.sep)) throw new Error(`Путь вне проекта: ${file}`);
    if (!fs.existsSync(abs)) throw new Error(`Файл из cacheBust.files не найден: ${file}`);
    const oldContent = fs.readFileSync(abs, 'utf8');
    const ext = path.extname(abs);
    const result = applyCacheBust(oldContent, ext, newVersion);
    add(abs, oldContent, result.content, `импортов: ${result.count}`);
  }

  return updates;
}

function validateUpdates(updates, newVersion) {
  for (const u of updates) {
    if (u.abs === path.join(ROOT, CONFIG.packageFile)) {
      const parsed = JSON.parse(u.newContent);
      if (parsed.version !== newVersion) throw new Error(`${u.rel}: версия не записалась`);
    }
    if (/\.m?js$/.test(u.abs)) {
      const tmp = `${u.abs}.check-${process.pid}.js`;
      try {
        fs.writeFileSync(tmp, u.newContent, 'utf8');
        // stdio: 'ignore' — без каналов, чтобы проверка работала и в песочницах,
        // где дочерним процессам запрещены pipes.
        const res = spawnSync(process.execPath, ['--check', tmp], { stdio: 'ignore' });
        if (res.error) throw new Error(`${u.rel}: не удалось запустить проверку синтаксиса (${res.error.message})`);
        if (res.status !== 0) throw new Error(`${u.rel}: синтаксическая ошибка (node --check)`);
      } finally {
        try { fs.unlinkSync(tmp); } catch (_) {}
      }
    }
  }
}

function writeUpdates(updates) {
  const written = [];
  try {
    for (const u of updates) {
      fs.writeFileSync(u.abs, u.newContent, 'utf8');
      written.push(u);
    }
  } catch (e) {
    for (const u of written.reverse()) {
      try { fs.writeFileSync(u.abs, u.oldContent, 'utf8'); } catch (_) {}
    }
    throw new Error(`Не удалось записать файл: ${e.message}. Изменения откатаны.`);
  }
  for (const u of updates) LOG.ok(`${u.rel}: обновлён (${u.note})`);
}

// ---------- ZIP (без внешних зависимостей) ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function isSkipped(rel, skipSet) {
  for (const skip of skipSet) {
    if (rel === skip || rel.startsWith(skip + '/')) return true;
  }
  return false;
}

function collectSourceFiles(backupRoot) {
  const skipSet = new Set(SKIP_SET);
  const relBackup = toPosix(path.relative(ROOT, backupRoot));
  if (relBackup && relBackup !== '.' && !relBackup.startsWith('..')) skipSet.add(relBackup);

  const files = [];
  (function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = toPosix(path.relative(ROOT, abs));
      if (isSkipped(rel, skipSet)) continue;
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile()) files.push({ abs, rel, stat: fs.statSync(abs) });
    }
  })(ROOT);

  return { files, skipSet };
}

function createZipBackup(zipPath, backupRoot) {
  const { files, skipSet } = collectSourceFiles(backupRoot);
  if (files.length === 0) throw new Error('Нет файлов для архива');

  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  let count = 0;

  for (const file of files) {
    let data;
    try { data = fs.readFileSync(file.abs); } catch (e) {
      LOG.warn(`Пропущен ${file.rel}: ${e.message}`);
      continue;
    }

    const crc = crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const payload = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const nameBuf = Buffer.from(file.rel, 'utf8');
    const { dosTime, dosDate } = dosDateTime(file.stat.mtime);
    const flags = 0x0800; // UTF-8 имена

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4); // made by: UNIX, 3.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // disk
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0x81a40000, 38); // -rw-r--r--
    central.writeUInt32LE(offset, 42);

    localChunks.push(local, nameBuf, payload);
    centralChunks.push(central, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
    count++;
  }

  if (count === 0) throw new Error('Не удалось прочитать ни одного файла');

  const centralSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const zip = Buffer.concat([...localChunks, ...centralChunks, eocd]);
  fs.writeFileSync(zipPath, zip);
  return { size: zip.length, sha256: sha256(zip), files: count, excluded: [...skipSet] };
}

// ---------- Backup root ----------
function isAbsolutePath(p) {
  return path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p);
}

function resolveBackupRoot() {
  const root = BACKUP_CFG.root;
  if (root) {
    if (isAbsolutePath(root)) {
      if (fs.existsSync(root)) return root;
      LOG.warn(`Backup root не найден: ${root}`);
    } else {
      const abs = path.resolve(ROOT, root);
      fs.mkdirSync(abs, { recursive: true });
      return abs;
    }
  }

  for (const fb of BACKUP_CFG.fallbackRoots || []) {
    if (/^[A-Za-z]:[\\/]/.test(fb) && process.platform !== 'win32') continue;
    if (isAbsolutePath(fb)) {
      if (fs.existsSync(fb)) return fb;
    } else {
      const abs = path.resolve(ROOT, fb);
      fs.mkdirSync(abs, { recursive: true });
      return abs;
    }
  }

  const local = path.join(ROOT, 'backups');
  fs.mkdirSync(local, { recursive: true });
  LOG.warn(`Использую локальный backup root: ${local}`);
  return local;
}

// ---------- Очистка старых бэкапов ----------
function parseBackupDate(filename) {
  const m = filename.match(/(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return new Date(+y, +mo - 1, +d, +h, +mi, +s);
}

const getDayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const getMonthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

function getWeekKey(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const y = d.getFullYear();
  const w = Math.floor(((d - new Date(y, 0, 4)) / 86400000 + 4) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

function cleanOldBackups(backupRoot) {
  if (!CLEANUP.enabled || FLAGS.dryRun) return;
  if (!fs.existsSync(backupRoot)) return;

  LOG.step('Автоочистка старых бэкапов');

  let entries;
  try { entries = fs.readdirSync(backupRoot); } catch (_) {
    LOG.warn('Не удалось прочитать папку бэкапов');
    return;
  }

  const backups = [];
  for (const name of entries) {
    if (!name.endsWith('.zip')) continue;
    const date = parseBackupDate(name);
    if (!date) continue;
    let size = 0;
    try { size = fs.statSync(path.join(backupRoot, name)).size; } catch (_) {}
    backups.push({ name, date, size });
  }

  if (backups.length === 0) {
    LOG.info('Нет бэкапов');
    return;
  }

  backups.sort((a, b) => b.date - a.date);

  const now = new Date();
  const MS_DAY = 86400000;
  const seenDays = new Set();
  const seenWeeks = new Set();
  const seenMonths = new Set();
  const toKeep = new Set();
  let toDelete = [];

  for (const b of backups) {
    const ageDays = (now - b.date) / MS_DAY;

    if (ageDays <= CLEANUP.keepAllDays) {
      toKeep.add(b.name);
      seenDays.add(getDayKey(b.date));
      seenWeeks.add(getWeekKey(b.date));
      seenMonths.add(getMonthKey(b.date));
      continue;
    }
    if (ageDays <= CLEANUP.keepDailyDays) {
      const k = getDayKey(b.date);
      if (!seenDays.has(k)) {
        seenDays.add(k);
        toKeep.add(b.name);
        seenWeeks.add(getWeekKey(b.date));
        seenMonths.add(getMonthKey(b.date));
      } else {
        toDelete.push(b);
      }
      continue;
    }
    if (ageDays <= CLEANUP.keepWeeklyDays) {
      const k = getWeekKey(b.date);
      if (!seenWeeks.has(k)) {
        seenWeeks.add(k);
        toKeep.add(b.name);
        seenMonths.add(getMonthKey(b.date));
      } else {
        toDelete.push(b);
      }
      continue;
    }
    if (CLEANUP.keepMonthlyForever) {
      const k = getMonthKey(b.date);
      if (!seenMonths.has(k)) {
        seenMonths.add(k);
        toKeep.add(b.name);
      } else {
        toDelete.push(b);
      }
    } else {
      toDelete.push(b);
    }
  }

  // Защита: не удалять последний бэкап
  const minKeep = CLEANUP.minKeep ?? 1;
  if (toKeep.size < minKeep) {
    for (const b of toDelete) {
      if (toKeep.size >= minKeep) break;
      toKeep.add(b.name);
    }
    toDelete = toDelete.filter((b) => !toKeep.has(b.name));
  }

  if (toDelete.length === 0) {
    LOG.ok(`Нечего удалять (всего: ${backups.length})`);
    return;
  }

  let freed = 0;
  let deleted = 0;
  for (const b of toDelete) {
    try {
      fs.unlinkSync(path.join(backupRoot, b.name));
      const txt = path.join(backupRoot, b.name.replace(/\.zip$/, '.txt'));
      if (fs.existsSync(txt)) { try { fs.unlinkSync(txt); } catch (_) {} }
      freed += b.size;
      deleted++;
    } catch (e) {
      LOG.warn(`Не удалось удалить ${b.name}: ${e.message}`);
    }
  }
  LOG.ok(`Удалено: ${deleted} (${formatBytes(freed)}), осталось: ${backups.length - deleted}`);
}

// ---------- Бэкап ----------
async function makeBackup(version, previousVersion, label = null) {
  if (FLAGS.dryRun) {
    LOG.info(`[dry-run] Бэкап v${version}${label ? '_' + label : ''} пропущен`);
    return true;
  }

  LOG.step('Создание ZIP-бэкапа');

  const backupRoot = resolveBackupRoot();
  const git = gitInfo();

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timeStr = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const safeLabel = label ? `_${String(label).trim().replace(/[\\/:*?"<>|\s]+/g, '_')}` : '';
  const zipName = `v${version}${safeLabel}_${dateStr}_${timeStr}.zip`;
  const zipPath = path.join(backupRoot, zipName);

  LOG.raw(`  📝 Версия: v${version} (было v${previousVersion})`);
  LOG.raw(`  🌿 Git: ${git.commit} (${git.status})${git.branch ? ' [' + git.branch + ']' : ''}`);
  LOG.raw(`  📁 Куда: ${zipPath}`);

  let zip;
  try {
    zip = createZipBackup(zipPath, backupRoot);
  } catch (e) {
    LOG.error(`Ошибка создания ZIP: ${e.message}`);
    return false;
  }

  const manifest = {
    project: CONFIG.projectName,
    version,
    previousVersion,
    label: label || null,
    date: now.toISOString(),
    dateLocal: now.toLocaleString('ru-RU'),
    git,
    source: ROOT,
    zip: zipName,
    zipSize: zip.size,
    zipSha256: zip.sha256,
    files: zip.files,
    excluded: zip.excluded
  };

  try {
    fs.writeFileSync(zipPath.replace(/\.zip$/, '.json'), JSON.stringify(manifest, null, 2), 'utf8');
  } catch (e) {
    LOG.warn(`Не удалось записать манифест: ${e.message}`);
  }

  const info = [
    `${CONFIG.projectName} Backup (ZIP)`,
    '='.repeat(30),
    `Версия: ${version}`,
    `Предыдущая версия: ${previousVersion}`,
    `Метка: ${label || '(нет)'}`,
    `Дата: ${now.toLocaleString('ru-RU')}`,
    `Git commit: ${git.commit}`,
    `Git status: ${git.status}`,
    `Git branch: ${git.branch || '(нет)'}`,
    `Источник: ${ROOT}`,
    `ZIP-файл: ${zipName}`,
    `Файлов: ${zip.files}`,
    `Размер архива: ${formatBytes(zip.size)}`,
    `SHA-256: ${zip.sha256}`,
    '',
    'Исключено из бэкапа:',
    ...zip.excluded.map((s) => `  - ${s}`)
  ].join('\n');

  try {
    fs.writeFileSync(zipPath.replace(/\.zip$/, '.txt'), info, 'utf8');
  } catch (_) {}

  LOG.ok(`Готово! ${formatBytes(zip.size)} → ${zipPath}`);
  cleanOldBackups(backupRoot);
  return true;
}

// ---------- Git commit + push ----------
function commitAndPush(files, version, message, skipVersion = false) {
  const fullMsg = skipVersion ? message : `v${version}: ${message}`;
  LOG.raw('');
  if (files === null) {
    LOG.raw('git add -A');
    git(['add', '-A'], { inherit: true });
  } else {
    LOG.raw(`git add -- ${files.join(' ')}`);
    git(['add', '--', ...files], { inherit: true });
  }

  const staged = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: ROOT, stdio: 'ignore' });
  if (staged.status === 0) {
    LOG.info('Нечего коммитить.');
    return;
  }

  LOG.raw(`git commit -m "${fullMsg}"`);
  git(['commit', '-m', fullMsg], { inherit: true });

  const remote = CONFIG.git?.remote || 'origin';
  LOG.raw(`git push ${remote} HEAD`);
  git(['push', remote, 'HEAD'], { inherit: true });
  LOG.ok('Push выполнен!');
}

// ---------- MAIN ----------
async function main() {
  LOG.raw('============================================');
  LOG.raw(`   ${CONFIG.projectName} · обновление версии`);
  LOG.raw('============================================');

  let type = FLAGS.type;
  if (!type) {
    LOG.raw('');
    LOG.raw('Тип обновления:');
    LOG.raw('  m - мажор   (2.0.0)');
    LOG.raw('  n - минор   (1.1.0)');
    LOG.raw('  f - фикс    (1.0.1)');
    LOG.raw('  s - пропустить (версия не меняется)');
    LOG.raw('');
    type = (await ask('Тип (m/n/f/s): ')).trim().toLowerCase();
  }
  if (!['m', 'n', 'f', 's'].includes(type)) {
    LOG.error('Неверный тип. Нужно m / n / f / s.');
    process.exitCode = 1;
    return;
  }
  const pkgPath = path.join(ROOT, CONFIG.packageFile);
  const currentVersion = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
  const parsed = parseVersion(currentVersion);
  const skipVersion = type === 's';
  const newVersion = skipVersion ? currentVersion : formatVersion(bumpVersion(currentVersion, type));
  let updates = [];

  if (skipVersion) {
    LOG.raw('');
    LOG.raw(`Текущая версия: v${currentVersion}`);
    LOG.raw('Режим s: версия и файлы не меняются, переходим к бэкапу и git.');

    if (FLAGS.dryRun) {
      LOG.raw('');
      LOG.ok('DRY-RUN: файлы не изменены, бэкап и git пропущены.');
      return;
    }
  } else {
    LOG.raw('');
    LOG.raw(`Текущая версия: v${currentVersion} (major=${parsed.major}, minor=${parsed.minor}, patch=${parsed.patch})`);
    LOG.raw(`Новая версия:   v${newVersion}`);
    LOG.raw(`В UI:           v${newVersion}`);
    LOG.raw(`Cache-busting:  ?${CONFIG.versionParam || 'v'}=${newVersion}`);

    try {
      updates = buildUpdates(currentVersion, newVersion);
      validateUpdates(updates, newVersion);
    } catch (e) {
      LOG.error(e.message);
      process.exitCode = 1;
      return;
    }

    LOG.raw('');
    LOG.raw('Будут обновлены:');
    for (const u of updates) LOG.raw(`  • ${u.rel} — ${u.note}`);

    if (FLAGS.dryRun) {
      LOG.raw('');
      LOG.ok('DRY-RUN: файлы не изменены, бэкап и git пропущены.');
      return;
    }

    if (!FLAGS.yes) {
      LOG.raw('');
      const confirm = await ask('Подтвердить? (y/n): ');
      if (!isYes(confirm)) {
        LOG.info('Отмена.');
        return;
      }
    }

    LOG.step('Обновление файлов');
    try {
      writeUpdates(updates);
    } catch (e) {
      LOG.error(e.message);
      process.exitCode = 1;
      return;
    }

    LOG.raw('');
    LOG.ok(`Готово! Версия: v${newVersion}`);
    LOG.raw('');
    LOG.raw('Что дальше:');
    LOG.raw('  1. Проверь файлы (git diff)');
    LOG.raw('  2. git add .');
    LOG.raw(`  3. git commit -m "v${newVersion}: [что изменил]"`);
    LOG.raw('  4. git push');
    LOG.raw('');
  }

  // Бэкап
  if (!FLAGS.noBackup) {
    const backupNow = FLAGS.yes ? true : isYes(await ask('💾 Сделать ZIP-бэкап? (y/n): '));
    if (backupNow) {
      const label = FLAGS.yes ? null : (await ask('Метка бэкапа (Enter — без метки): ')).trim();
      const ok = await makeBackup(newVersion, currentVersion, label || null);
      if (!ok) process.exitCode = 1;
    } else {
      LOG.info('Бэкап пропущен.');
    }
  }

  // Git commit + push
  if (CONFIG.git?.enabled && !FLAGS.noPush) {
    LOG.raw('');
    const pushNow = FLAGS.yes ? false : isYes(await ask('Сделать git commit + push сейчас? (y/n): '));
    if (pushNow) {
      const defaultMsg = skipVersion ? 'без смены версии' : 'обновление версии';
      const msg = (await ask('Commit message: ')).trim() || defaultMsg;
      try {
        commitAndPush(
          skipVersion ? null : updates.map((u) => u.rel),
          newVersion,
          msg,
          skipVersion
        );
      } catch (e) {
        LOG.error(`Ошибка git: ${e.message}`);
        process.exitCode = 1;
      }
    }
  }
}

main()
  .catch((e) => {
    LOG.error(e?.stack || e?.message || String(e));
    process.exitCode = 1;
  })
  .finally(() => {
    if (rl) rl.close();
  });
