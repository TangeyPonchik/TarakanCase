import {
  CASE_BY_SLUG,
  ITEM_BY_ID,
  RARITIES,
  RARITY_ORDER,
  RARITY_WEIGHT_TOTAL,
} from './data.js?v=1.0.1';

export const STORAGE_KEY = 'tarakancase.profile.v1';
export const START_BALANCE = 3000;
export const HISTORY_LIMIT = 300;
export const INVENTORY_LIMIT = 500;

const DEFAULT_STATE = () => ({
  version: 1,
  balance: START_BALANCE,
  inventory: [],
  history: [],
  favorites: [],
  sound: true,
  stats: { opened: 0, spent: 0, earned: 0, bestDrop: null },
});

let loadNotice = null;
let state = loadState();
let storageAvailable = true;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function toCount(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
}

function sanitize(raw) {
  const base = DEFAULT_STATE();
  if (!raw || typeof raw !== 'object') return base;
  const isSafeUid = (uid) => typeof uid === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(uid);

  const inventory = Array.isArray(raw.inventory)
    ? raw.inventory
        .filter((entry) => entry && isSafeUid(entry.uid) && ITEM_BY_ID[entry.itemId])
        .slice(0, INVENTORY_LIMIT)
        .map((entry) => {
          const item = ITEM_BY_ID[entry.itemId];
          return {
            uid: entry.uid,
            itemId: item.id,
            caseId: item.caseId,
            caseSlug: item.slug,
            name: item.name,
            rarity: item.rarity,
            price: item.price,
            obtainedAt: toCount(entry.obtainedAt, Date.now()),
            dropNumber: toCount(entry.dropNumber, 1),
          };
        })
    : [];

  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((entry) => entry && typeof entry.type === 'string')
        .slice(0, HISTORY_LIMIT)
        .map((entry) => ({ ...entry }))
    : [];

  const knownUids = new Set(inventory.map((entry) => entry.uid));

  // Лучший дроп храним отдельно от ограниченной истории, чтобы рекорд
  // не «откатывался» после 300 событий журнала.
  let bestDrop = null;
  for (const entry of history) {
    if (entry.type !== 'drop') continue;
    const item = ITEM_BY_ID[entry.itemId];
    const price = Number(entry.price);
    if (!item || !Number.isFinite(price) || price < 0) continue;
    if (!bestDrop || price > bestDrop.price) {
      bestDrop = {
        price,
        name: item.name,
        itemId: item.id,
        rarity: item.rarity,
        at: toCount(entry.at, Date.now()),
        caseName: entry.caseName || item.caseName,
      };
    }
  }
  const storedBest = raw.stats?.bestDrop;
  const storedBestItem = storedBest && ITEM_BY_ID[storedBest.itemId];
  const storedBestPrice = Number(storedBest?.price);
  if (storedBestItem && Number.isFinite(storedBestPrice) && storedBestPrice >= 0) {
    if (!bestDrop || storedBestPrice > bestDrop.price) {
      bestDrop = {
        price: storedBestPrice,
        name: storedBestItem.name,
        itemId: storedBestItem.id,
        rarity: storedBestItem.rarity,
        at: toCount(storedBest.at, Date.now()),
        caseName: storedBest.caseName || storedBestItem.caseName,
      };
    }
  }

  return {
    version: 1,
    balance: toCount(raw.balance, START_BALANCE),
    inventory,
    history,
    favorites: Array.isArray(raw.favorites)
      ? [...new Set(raw.favorites.filter((uid) => knownUids.has(uid)))]
      : [],
    sound: raw.sound !== false,
    stats: {
      opened: toCount(raw.stats?.opened),
      spent: toCount(raw.stats?.spent),
      earned: toCount(raw.stats?.earned),
      bestDrop,
    },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE();
    const parsed = JSON.parse(raw);
    const rawInventoryCount = Array.isArray(parsed?.inventory) ? parsed.inventory.length : 0;
    const clean = sanitize(parsed);
    if (rawInventoryCount > INVENTORY_LIMIT) {
      loadNotice = { type: 'inventory-trimmed', removed: rawInventoryCount - clean.inventory.length };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      } catch {
        // Если запись недоступна, очищенный профиль останется только в памяти.
      }
    }
    return clean;
  } catch {
    return DEFAULT_STATE();
  }
}

function commit() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
}

/** Равномерное целое [0, max) без смещения по модулю. */
function randomBelow(max) {
  if (!Number.isInteger(max) || max <= 0) throw new RangeError('max must be a positive integer');
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  let value;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return value % max;
}

function makeId(prefix) {
  if (globalThis.crypto?.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}_${randomBelow(0x7fffffff).toString(36)}`;
}

function pushHistory(entry) {
  state.history.unshift(entry);
  if (state.history.length > HISTORY_LIMIT) state.history.length = HISTORY_LIMIT;
}

function pickWeightedRarity() {
  let roll = randomBelow(RARITY_WEIGHT_TOTAL);
  for (const rarity of RARITY_ORDER) {
    roll -= RARITIES[rarity].weight;
    if (roll < 0) return rarity;
  }
  return RARITY_ORDER[0];
}

export function getState() {
  return state;
}

export function isStorageAvailable() {
  return storageAvailable;
}

export function getLoadNotice() {
  return loadNotice;
}

export function setSound(enabled) {
  state.sound = Boolean(enabled);
  commit();
  return state.sound;
}

export function addCoins(amount) {
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  if (!value) return null;
  const at = Date.now();
  const entry = { id: makeId('h'), type: 'bonus', amount: value, at };
  state.balance += value;
  pushHistory(entry);
  commit();
  return entry;
}

export function resetProfile() {
  const sound = state.sound;
  state = DEFAULT_STATE();
  state.sound = sound;
  commit();
}

export function toggleFavorite(uid) {
  const index = state.favorites.indexOf(uid);
  if (index >= 0) {
    state.favorites.splice(index, 1);
  } else if (state.inventory.some((entry) => entry.uid === uid)) {
    state.favorites.push(uid);
  }
  commit();
  return index < 0;
}

export function isFavorite(uid) {
  return state.favorites.includes(uid);
}

/**
 * Сначала честно выбираем предмет, потом фиксируем чек, а анимация лишь
 * показывает уже известный результат. Так перезагрузка страницы посреди
 * вращения не отнимает дроп.
 */
export function openCase(slug) {
  const caseData = CASE_BY_SLUG[slug];
  if (!caseData) return { ok: false, reason: 'unknown-case' };
  if (state.inventory.length >= INVENTORY_LIMIT) return { ok: false, reason: 'inventory-full' };
  if (state.balance < caseData.price) return { ok: false, reason: 'funds' };

  const rarity = pickWeightedRarity();
  const candidates = caseData.items.filter((item) => item.rarity === rarity);
  const item = candidates[randomBelow(candidates.length)];
  const at = Date.now();
  const uid = makeId('i');
  const dropNumber = state.stats.opened + 1;
  const cost = caseData.price;

  state.balance -= cost;
  state.stats.opened = dropNumber;
  state.stats.spent += cost;

  const owned = {
    uid,
    itemId: item.id,
    caseId: caseData.id,
    caseSlug: caseData.slug,
    name: item.name,
    rarity: item.rarity,
    price: item.price,
    obtainedAt: at,
    dropNumber,
  };
  state.inventory.unshift(owned);

  const entry = {
    id: makeId('h'),
    type: 'drop',
    itemUid: uid,
    itemId: item.id,
    name: item.name,
    rarity: item.rarity,
    caseId: caseData.id,
    caseSlug: caseData.slug,
    caseName: caseData.name,
    price: item.price,
    cost,
    at,
    dropNumber,
  };
  pushHistory(entry);
  if (!state.stats.bestDrop || item.price > state.stats.bestDrop.price) {
    state.stats.bestDrop = {
      price: item.price,
      name: item.name,
      itemId: item.id,
      rarity: item.rarity,
      at,
      caseName: caseData.name,
    };
  }
  commit();

  return {
    ok: true,
    item,
    caseData,
    uid,
    cost,
    dropNumber,
    entry,
    chance: RARITIES[rarity].chance / candidates.length,
  };
}

export function sellItem(uid) {
  const index = state.inventory.findIndex((entry) => entry.uid === uid);
  if (index < 0) return null;

  const [owned] = state.inventory.splice(index, 1);
  state.favorites = state.favorites.filter((favorite) => favorite !== uid);
  state.balance += owned.price;
  state.stats.earned += owned.price;

  const entry = {
    id: makeId('h'),
    type: 'sale',
    itemUid: owned.uid,
    itemId: owned.itemId,
    name: owned.name,
    rarity: owned.rarity,
    caseId: owned.caseId,
    caseSlug: owned.caseSlug,
    price: owned.price,
    at: Date.now(),
  };
  pushHistory(entry);
  commit();

  return { owned, entry };
}

export function getBestDrop() {
  if (state.stats.bestDrop) return state.stats.bestDrop;
  let best = null;
  for (const entry of state.history) {
    if (entry.type === 'drop' && ITEM_BY_ID[entry.itemId]) {
      if (!best || entry.price > best.price) best = entry;
    }
  }
  return best;
}

export function getCollectionValue() {
  return state.inventory.reduce((sum, entry) => sum + entry.price, 0);
}

export function exportSnapshot() {
  return clone(state);
}

/** Для тестов и консоли: детерминированно заменить профиль. */
export function replaceStateForTests(nextState) {
  state = sanitize(nextState);
  commit();
  return state;
}
