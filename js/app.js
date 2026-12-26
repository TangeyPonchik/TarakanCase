import {
  CASES,
  CASE_BY_SLUG,
  ITEM_BY_ID,
  RARITIES,
  RARITY_ORDER,
} from './data.js?v=1.0.1';
import * as store from './store.js?v=1.0.1';
import { audio } from './audio.js?v=1.0.1';
import { createFx } from './fx.js?v=1.0.1';

/* ==========================================================================
   Утилиты
   ========================================================================== */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const numberFormat = new Intl.NumberFormat('ru-RU');
const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const VIEWS = ['cases', 'collection', 'history', 'about'];
const VIEW_TITLES = {
  cases: 'TarakanCase — кейсы, которые шевелятся',
  collection: 'Коллекция — TarakanCase',
  history: 'Хроника — TarakanCase',
  about: 'Механика — TarakanCase',
};
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function formatMoney(value) {
  return `${numberFormat.format(Math.max(0, Math.round(Number(value) || 0)))} Ж`;
}

function formatPct(fraction, maxDigits = 3) {
  const value = fraction * 100;
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: maxDigits }).format(value)}%`;
}

function escapeHtml(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (character) => map[character]);
}

function icon(name, extraClass = '') {
  return `<svg class="icon${extraClass ? ` ${extraClass}` : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex).replace('#', '');
  const value = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const number = Number.parseInt(value, 16);
  if (!Number.isFinite(number)) return `rgba(255, 122, 26, ${alpha})`;
  const red = (number >> 16) & 255;
  const green = (number >> 8) & 255;
  const blue = number & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function plural(number, forms) {
  const mod100 = Math.abs(number) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return forms[2];
  if (mod10 > 1 && mod10 < 5) return forms[1];
  if (mod10 === 1) return forms[0];
  return forms[2];
}

function randomOf(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function shuffled(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function localDayKey(timestamp) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayLabel(timestamp) {
  const key = localDayKey(timestamp);
  const now = new Date();
  const todayKey = localDayKey(now.getTime());
  const yesterdayKey = localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime());
  if (key === todayKey) return 'Сегодня';
  if (key === yesterdayKey) return 'Вчера';
  const date = new Date(timestamp);
  const sameYear = date.getFullYear() === now.getFullYear();
  const formatted = date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return formatted;
}

function chanceForItem(caseData, rarity) {
  const total = caseData.items.filter((item) => item.rarity === rarity).length;
  return RARITIES[rarity].chance / Math.max(1, total);
}

function rarityVars(rarityKey, alpha = 0.3) {
  const rarity = RARITIES[rarityKey] || RARITIES.milspec;
  return `--rarity:${rarity.color};--rarity-soft:${hexToRgba(rarity.color, alpha)};`;
}

/** Подпись для мест, где перед названием уже стоит цветная точка. */
function plainRarity(rarity, short = false) {
  return (short ? rarity.short : rarity.label).replace(/^★\s*/, '');
}

function focusSoon(selector, fallbackSelector = '') {
  window.requestAnimationFrame(() => {
    const target = document.querySelector(selector) || (fallbackSelector ? document.querySelector(fallbackSelector) : null);
    target?.focus({ preventScroll: true });
  });
}

function focusViewHeading(view) {
  const section = document.getElementById(`view-${view}`);
  const heading = section?.querySelector('h1');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

const FLAGS = {
  milspec: 'Базовый, но бодрый трофей. Отличное начало коллекции — и повод проверить следующую ленту.',
  restricted: 'Уже интереснее: такой предмет приятно видеть на ленте. В коллекции он смотрится ещё лучше.',
  classified: 'Серьёзная находка. Тропа явно к тебе благосклонна — это уже не случайная мелочь.',
  covert: 'Красная зона! Такие дропы случаются редко и запоминаются надолго. Рокки одобряет.',
  rare: 'Легендарный дроп! Нож или перчатки — вершина местной пищевой цепочки. Ты сорвал главный приз.',
};

const DROP_HEADLINES = {
  milspec: { eyebrow: 'Новый трофей', note: 'С чего-то же нужно начинать коллекцию. Рокки уже гордится.' },
  restricted: { eyebrow: 'Приятный улов', note: 'Лента остановилась там, где надо. Ещё один предмет в копилку.' },
  classified: { eyebrow: 'Серьёзная находка', note: 'Вот это уже по-взрослому. Такой дроп стоит показать друзьям.' },
  covert: { eyebrow: 'Это легенда!', note: 'Красная редкость на тропе — большая удача. Рокки аж усы поднял.' },
  rare: { eyebrow: '★ Джекпот!', note: 'Легендарный предмет из категории ★ Rare Special. Такое запоминается навсегда.' },
};

const SPIN_CARDS = 58;
const WIN_INDEX = 53;
const SPIN_START_POS = 2;
const IDLE_START_POS = 2;

/* ==========================================================================
   Состояние интерфейса
   ========================================================================== */

const el = {};
let fx = null;
let currentView = null;
let collectionFilter = 'all';
let collectionSort = 'new';
let historyFilter = 'all';
let currentCase = null;
let railCards = [];
let currentRailPos = SPIN_START_POS;
let spin = null;
let openingLastFocus = null;
let modalLastFocus = null;
let lastBalanceText = '';
let heroParallaxFrame = 0;
let heroParallaxX = 0;
let heroParallaxY = 0;

function cacheDom() {
  el.pageShell = $('.page-shell');
  el.header = $('#siteHeader');
  el.mobileMenuBtn = $('#mobileMenuBtn');
  el.mobileNav = $('#mobileNav');
  el.soundToggle = $('#soundToggle');
  el.walletBtn = $('#walletBtn');
  el.collectionBadge = $('#collectionBadge');
  el.mobileCollectionBadge = $('#mobileCollectionBadge');
  el.year = $('#year');

  el.casesGrid = $('#casesGrid');
  el.homeRecent = $('#homeRecent');
  el.recentStrip = $('#recentStrip');
  el.heroArt = $('#heroArt');

  el.collectionGrid = $('#collectionGrid');
  el.collectionEmpty = $('#collectionEmpty');
  el.collectionFilters = $('#collectionFilters');
  el.collectionSort = $('#collectionSort');
  el.collectionTotal = $('#collectionTotal');
  el.collectionCount = $('#collectionCount');
  el.collectionBest = $('#collectionBest');
  el.collectionEmptyTitle = $('#collectionEmptyTitle');
  el.collectionEmptyText = $('#collectionEmptyText');
  el.collectionEmptyAction = $('#collectionEmptyAction');
  el.collectionToolbar = $('.collection-toolbar');

  el.historyStats = $('#historyStats');
  el.historyFilters = $('#historyFilters');
  el.historyList = $('#historyList');
  el.historySide = $('#historySide');
  el.historyEmpty = $('#historyEmpty');
  el.historyLayout = $('#historyLayout');

  el.oddsList = $('#oddsList');

  el.modalLayer = $('#modalLayer');
  el.modalCard = $('#modalCard');
  el.modalContent = $('#modalContent');
  el.toastStack = $('#toastStack');
  el.fxCanvas = $('#fxCanvas');

  el.openingRoom = $('#openingRoom');
  el.openingClose = $('#openingClose');
  el.openingTitle = $('#openingTitle');
  el.openingBigNum = $('#openingBigNum');
  el.openingBadge = $('#openingBadge');
  el.openingCaseTitle = $('#openingCaseTitle');
  el.openingSubtitle = $('#openingSubtitle');
  el.openingRareName = $('#openingRareName');
  el.openingOddsMini = $('#openingOddsMini');
  el.openingPrice = $('#openingPrice');
  el.openingSpinBtn = $('#openingSpinBtn');
  el.openingSpinLabel = $('#openingSpinLabel');
  el.openingSpinSub = $('#openingSpinSub');
  el.openingSkipBtn = $('#openingSkipBtn');
  el.showcaseCase = $('#showcaseCase');
  el.showcaseCaseWrap = $('#showcaseCaseWrap');
  el.railViewport = $('#railViewport');
  el.railTrack = $('#railTrack');
  el.railStatus = $('#railStatus');
  el.railHint = $('#railHint');

  el.resultLayer = $('#resultLayer');
  el.resultCard = $('#resultCard');
  el.resultEyebrow = $('#resultEyebrow');
  el.resultNumber = $('#resultNumber');
  el.resultImage = $('#resultImage');
  el.resultRarity = $('#resultRarity');
  el.resultName = $('#resultName');
  el.resultNote = $('#resultNote');
  el.resultPrice = $('#resultPrice');
  el.resultChance = $('#resultChance');
  el.resultCase = $('#resultCase');
  el.resultKeep = $('#resultKeep');
  el.resultAgain = $('#resultAgain');
  el.resultShare = $('#resultShare');
}

function getState() {
  return store.getState();
}

function showDefaultEmptyState() {
  el.collectionEmptyTitle.innerHTML = 'Рокки уже занял<br>лучшее место.';
  el.collectionEmptyText.textContent =
    'Открой первый кейс — и здесь появится твой первый трофей с официальным рендером и паспортом.';
  el.collectionEmptyAction.dataset.goto = 'cases';
  delete el.collectionEmptyAction.dataset.resetFilter;
  el.collectionEmptyAction.innerHTML = `Выбрать кейс ${icon('arrow')}`;
}

function showFilteredEmptyState() {
  el.collectionEmptyTitle.innerHTML = 'Под этот фильтр<br>никто не попал.';
  if (collectionFilter === 'favorite') {
    el.collectionEmptyText.textContent =
      'В избранном пока пусто. Отмечай сердечком скины, которые хочешь оставить на виду, — они соберутся здесь.';
  } else {
    el.collectionEmptyText.textContent =
      'Такой редкости в коллекции пока нет. Попробуй другой фильтр — все твои трофеи на месте.';
  }
  delete el.collectionEmptyAction.dataset.goto;
  el.collectionEmptyAction.dataset.resetFilter = 'true';
  el.collectionEmptyAction.innerHTML = `Показать всё ${icon('arrow')}`;
}

/* ==========================================================================
   Тосты
   ========================================================================== */

const TOAST_ICONS = {
  success: { type: 'icon', name: 'check' },
  info: { type: 'icon', name: 'spark' },
  warn: { type: 'icon', name: 'close' },
  coins: { type: 'text', value: 'Ж' },
  rare: { type: 'icon', name: 'star' },
};

function dismissToast(toast) {
  if (!toast || toast.classList.contains('is-leaving')) return;
  window.clearTimeout(toast._timer);
  toast.classList.add('is-leaving');
  window.setTimeout(() => toast.remove(), 300);
}

function toast({ title, text = '', type = 'success', icon: iconName = null, duration = 3700 }) {
  const visual = iconName ? { type: 'icon', name: iconName } : TOAST_ICONS[type] || TOAST_ICONS.success;
  const node = document.createElement('div');
  node.className = `toast toast--${type}`;
  node.setAttribute('role', type === 'warn' ? 'alert' : 'status');
  node.innerHTML = `
    <span class="toast-icon" aria-hidden="true">${visual.type === 'text' ? visual.value : icon(visual.name)}</span>
    <span class="toast-copy"><strong>${escapeHtml(title)}</strong>${text ? `<p>${escapeHtml(text)}</p>` : ''}</span>
    <button class="toast-close" type="button" aria-label="Скрыть уведомление">${icon('close')}</button>
  `;
  el.toastStack.append(node);
  while (el.toastStack.children.length > 4) {
    el.toastStack.firstElementChild?.remove();
  }
  node._timer = window.setTimeout(() => dismissToast(node), duration);
}

/* ==========================================================================
   Глобальные элементы: баланс, бейджи, звук
   ========================================================================== */

function syncSoundUi() {
  const enabled = Boolean(getState().sound);
  $$('#soundToggle, [data-sound-toggle]').forEach((button) => {
    button.classList.toggle('is-on', enabled);
    button.setAttribute('aria-pressed', String(enabled));
    if (button.id === 'soundToggle') {
      button.setAttribute('aria-label', enabled ? 'Выключить звук' : 'Включить звук');
      button.title = enabled ? 'Звук включён' : 'Звук выключен';
    }
    const label = $('[data-sound-label]', button);
    if (label) label.textContent = enabled ? 'Включён' : 'Выключен';
  });
}

function toggleSound() {
  const next = !getState().sound;
  store.setSound(next);
  audio.setEnabled(next);
  if (next) audio.click();
  syncSoundUi();
}

function updateBalanceNodes() {
  const nextText = formatMoney(getState().balance);
  $$('[data-balance]').forEach((node) => {
    if (node.textContent === nextText) return;
    node.textContent = nextText;
    if (lastBalanceText && lastBalanceText !== nextText) {
      node.classList.remove('balance-bump');
      void node.offsetWidth;
      node.classList.add('balance-bump');
      window.setTimeout(() => node.classList.remove('balance-bump'), 430);
    }
  });
  lastBalanceText = nextText;
}

function renderGlobal() {
  const state = getState();
  updateBalanceNodes();

  const count = state.inventory.length;
  if (el.collectionBadge) {
    el.collectionBadge.hidden = count === 0;
    el.collectionBadge.textContent = count > 99 ? '99+' : String(count);
  }
  if (el.mobileCollectionBadge) {
    el.mobileCollectionBadge.textContent = count > 99 ? '99+' : String(count);
  }
  syncSoundUi();
  if (!el.openingRoom.hidden && !spin) updateSpinReadyState();
}

function renderAfterStateChange() {
  renderGlobal();
  renderRecent();
  renderCollection();
  renderHistory();
}

/* ==========================================================================
   Каталог кейсов и последние трофеи
   ========================================================================== */

function caseCardHtml(caseData, index) {
  const rare = caseData.items.find((item) => item.rarity === 'rare');
  const covert = caseData.items.find((item) => item.rarity === 'covert');
  const [accent1, accent2] = caseData.accent;
  const style = [
    `--a1:${accent1}`,
    `--a2:${accent2}`,
    `--a1-soft:${hexToRgba(accent1, 0.27)}`,
    `--a2-soft:${hexToRgba(accent2, 0.2)}`,
    `--i:${index}`,
  ].join(';');
  return `
    <article class="case-card" style="${style}" data-case-card="${caseData.slug}" aria-labelledby="case-title-${caseData.slug}">
      <div class="case-card-top">
        <span class="case-index">${escapeHtml(caseData.index)} / 06</span>
        <span class="case-badge">${escapeHtml(caseData.badge)}</span>
      </div>
      <div class="case-art" aria-hidden="true">
        <span class="case-halo"></span>
        <span class="case-platform"></span>
        ${rare ? `<span class="case-mini case-mini--a"><img src="${rare.image}" alt="" draggable="false"></span>` : ''}
        ${covert ? `<span class="case-mini case-mini--b"><img src="${covert.image}" alt="" draggable="false"></span>` : ''}
        <img class="case-art-case" src="${caseData.image}" alt="" width="600" height="450" draggable="false">
      </div>
      <div class="case-body">
        <h3 class="case-title" id="case-title-${caseData.slug}">${escapeHtml(caseData.name)}</h3>
        <p class="case-subtitle">${escapeHtml(caseData.subtitle)}</p>
        <div class="case-meta">
          <span><b>14</b> предметов</span>
          <span><b>★</b> 0,26%</span>
          <span>${escapeHtml(caseData.mood)}</span>
        </div>
        <div class="case-foot">
          <span class="case-price"><small>вскрытие</small><strong>${numberFormat.format(caseData.price)}<em>Ж</em></strong></span>
          <button class="case-open-btn" type="button" data-open-case="${caseData.slug}" aria-label="Открыть ${escapeHtml(caseData.name)} за ${caseData.price} жуков">
            Вскрыть ${icon('arrow')}
          </button>
        </div>
      </div>
    </article>
  `;
}

function attachCaseTilt() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || reducedMotion.matches) return;
  $$('.case-card', el.casesGrid).forEach((card) => {
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      card.style.setProperty('--ry', `${(px * 5.5).toFixed(2)}deg`);
      card.style.setProperty('--rx', `${(-py * 4.2).toFixed(2)}deg`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--rx', '0deg');
    });
  });
}

function renderCasesGrid() {
  el.casesGrid.innerHTML = CASES.map(caseCardHtml).join('');
  attachCaseTilt();
}

function renderRecent() {
  const recent = getState().inventory.slice(0, 4);
  el.homeRecent.hidden = recent.length === 0;
  if (recent.length === 0) {
    el.recentStrip.innerHTML = '';
    return;
  }
  el.recentStrip.innerHTML = recent
    .map((owned, index) => {
      const item = ITEM_BY_ID[owned.itemId];
      const rarity = RARITIES[owned.rarity];
      if (!item || !rarity) return '';
      return `
        <button class="recent-card" type="button" data-view-item="${owned.uid}" style="${rarityVars(owned.rarity, 0.28)}--i:${index}" aria-label="Открыть паспорт ${escapeHtml(owned.name)}">
          <span class="recent-thumb"><img src="${item.image}" alt="" draggable="false"></span>
          <span class="recent-copy">
            <small>${escapeHtml(rarity.label)}</small>
            <strong>${escapeHtml(owned.name)}</strong>
            <em>${escapeHtml(item.caseName)} · ${formatMoney(owned.price)}</em>
          </span>
        </button>
      `;
    })
    .join('');
}

/* ==========================================================================
   Коллекция
   ========================================================================== */

function inventoryCounts() {
  const counts = Object.fromEntries(RARITY_ORDER.map((key) => [key, 0]));
  for (const owned of getState().inventory) {
    if (counts[owned.rarity] !== undefined) counts[owned.rarity] += 1;
  }
  return counts;
}

function filteredInventory() {
  const state = getState();
  let list = state.inventory.slice();
  if (collectionFilter === 'favorite') {
    const favorites = new Set(state.favorites);
    list = list.filter((owned) => favorites.has(owned.uid));
  } else if (collectionFilter !== 'all') {
    list = list.filter((owned) => owned.rarity === collectionFilter);
  }

  switch (collectionSort) {
    case 'price-desc':
      list.sort((a, b) => b.price - a.price || b.obtainedAt - a.obtainedAt);
      break;
    case 'price-asc':
      list.sort((a, b) => a.price - b.price || b.obtainedAt - a.obtainedAt);
      break;
    case 'rarity':
      list.sort(
        (a, b) =>
          (RARITIES[b.rarity]?.order || 0) - (RARITIES[a.rarity]?.order || 0) ||
          b.price - a.price ||
          b.obtainedAt - a.obtainedAt,
      );
      break;
    case 'new':
    default:
      list.sort((a, b) => b.obtainedAt - a.obtainedAt);
      break;
  }
  return list;
}

function collectCardHtml(owned, index, isFavorite) {
  const item = ITEM_BY_ID[owned.itemId];
  const rarity = RARITIES[owned.rarity];
  if (!item || !rarity) return '';
  return `
    <article class="collect-card" style="${rarityVars(owned.rarity, 0.3)}--i:${index}" data-uid="${owned.uid}">
      <div class="collect-top">
        <span class="collect-rarity"><i></i>${escapeHtml(plainRarity(rarity))}</span>
        <button class="collect-fav${isFavorite ? ' is-active' : ''}" type="button" data-favorite="${owned.uid}" aria-pressed="${isFavorite}" aria-label="${isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}: ${escapeHtml(owned.name)}">
          ${icon('heart')}
        </button>
      </div>
      <div class="collect-art" data-view-item="${owned.uid}" aria-hidden="true">
        <span class="collect-art-glow"></span>
        <img src="${item.image}" alt="" width="1024" height="768" draggable="false">
      </div>
      <button class="collect-info" type="button" data-view-item="${owned.uid}" aria-label="Открыть паспорт ${escapeHtml(owned.name)}">
        <span class="collect-name">${escapeHtml(owned.name)}</span>
        <span class="collect-source">${escapeHtml(item.caseName)} · дроп #${String(owned.dropNumber).padStart(4, '0')}</span>
      </button>
      <div class="collect-foot">
        <span class="collect-price"><small>оценка</small><strong>${numberFormat.format(owned.price)}<em>Ж</em></strong></span>
        <button class="collect-sell" type="button" data-sell="${owned.uid}" aria-label="Продать ${escapeHtml(owned.name)} за ${owned.price} жуков">
          ${icon('sell')} Продать
        </button>
      </div>
    </article>
  `;
}

function renderCollection() {
  const state = getState();
  const inventory = state.inventory;
  const counts = inventoryCounts();
  const favCount = state.favorites.length;
  const totalValue = store.getCollectionValue();
  const best = store.getBestDrop();

  el.collectionTotal.textContent = formatMoney(totalValue);
  el.collectionCount.textContent = numberFormat.format(inventory.length);
  el.collectionBest.textContent = best ? best.name : 'пока нет';

  const filters = [
    { key: 'all', label: 'Все', count: inventory.length },
    ...RARITY_ORDER.map((key) => ({
      key,
      label: RARITIES[key].short,
      count: counts[key],
      color: RARITIES[key].color,
    })),
    { key: 'favorite', label: 'Избранное', count: favCount, favorite: true },
  ];
  el.collectionFilters.innerHTML = filters
    .map(
      (filter) => `
        <button class="chip${collectionFilter === filter.key ? ' is-active' : ''}${filter.favorite ? ' chip--fav' : ''}" type="button" data-collection-filter="${filter.key}" aria-pressed="${collectionFilter === filter.key}"${filter.color ? ` style="--rarity:${filter.color}"` : ''}>
          ${filter.favorite ? icon('star') : ''}${escapeHtml(filter.label)}
          <span class="chip-count">${filter.count}</span>
        </button>
      `,
    )
    .join('');

  const list = filteredInventory();
  const favorites = new Set(state.favorites);
  el.collectionGrid.innerHTML = list
    .map((owned, index) => collectCardHtml(owned, index, favorites.has(owned.uid)))
    .join('');

  const isEmpty = list.length === 0;
  el.collectionGrid.hidden = isEmpty;
  el.collectionEmpty.hidden = !isEmpty;
  if (el.collectionToolbar) el.collectionToolbar.hidden = inventory.length === 0;
  if (isEmpty) {
    if (inventory.length === 0) showDefaultEmptyState();
    else showFilteredEmptyState();
  }
}

/* ==========================================================================
   Хроника
   ========================================================================== */

function historyEvents() {
  return getState().history.filter((entry) => {
    if (entry.type === 'bonus') return Number(entry.amount) > 0;
    if (entry.type === 'drop' || entry.type === 'sale') return Boolean(ITEM_BY_ID[entry.itemId]);
    return false;
  });
}

function historyMeta(entry) {
  if (entry.type === 'bonus') return 'Зачисление в кошелёк';
  const item = ITEM_BY_ID[entry.itemId];
  const caseName = entry.caseName || item?.caseName || 'Кейс';
  if (entry.type === 'sale') return `Продажа · ${caseName}`;
  return `${caseName} · вскрытие за ${formatMoney(entry.cost || 0)}`;
}

function historyItemHtml(entry, index) {
  const time = timeFormat.format(new Date(entry.at));
  if (entry.type === 'bonus') {
    return `
      <article class="history-item" style="--i:${index};--rarity:var(--orange-2)">
        <span class="history-thumb history-thumb--coin" aria-hidden="true"><span class="coin">Ж</span></span>
        <div class="history-copy">
          <div class="history-line"><strong>Бонус от Рокки</strong><span class="history-amount history-amount--plus">+${formatMoney(entry.amount)}</span></div>
          <p><span class="history-tag">Бонус</span> ${time} · демо-пополнение кошелька</p>
        </div>
      </article>
    `;
  }

  const item = ITEM_BY_ID[entry.itemId];
  const rarity = RARITIES[entry.rarity] || RARITIES.milspec;
  const isSale = entry.type === 'sale';
  const action = isSale
    ? `<span class="history-amount history-amount--plus">+${formatMoney(entry.price)}</span>`
    : `<span class="history-amount history-amount--drop">${formatMoney(entry.price)}</span>`;
  return `
    <article class="history-item" style="${rarityVars(entry.rarity, 0.3)}--i:${index}">
      <span class="history-thumb" aria-hidden="true"><img src="${item.image}" alt="" loading="lazy" draggable="false"></span>
      <div class="history-copy">
        <div class="history-line"><strong>${escapeHtml(entry.name)}</strong>${action}</div>
        <p><span class="history-tag">${isSale ? 'Продажа' : 'Дроп'}</span> ${escapeHtml(historyMeta(entry))} · ${time}</p>
      </div>
    </article>
  `;
}

function historyFilterCounts(events) {
  const counts = { all: events.length, drop: 0, sale: 0, bonus: 0 };
  for (const entry of events) counts[entry.type] += 1;
  return counts;
}

function renderHistorySide(dropEvents) {
  const totalDrops = dropEvents.length;
  const openedTotal = getState().stats.opened;
  const counts = Object.fromEntries(RARITY_ORDER.map((key) => [key, 0]));
  for (const entry of dropEvents) {
    if (counts[entry.rarity] !== undefined) counts[entry.rarity] += 1;
  }
  const rows = RARITY_ORDER.map((key, index) => {
    const rarity = RARITIES[key];
    const count = counts[key];
    const width = totalDrops > 0 ? Math.round((count / totalDrops) * 100) : 0;
    return `
      <div class="dist-row" style="--rarity:${rarity.color};--i:${index}">
        <span class="dist-label"><i></i>${escapeHtml(plainRarity(rarity, true))}</span>
        <span class="dist-bar"><i style="--w:${count > 0 ? Math.max(width, 3) : 0}%"></i></span>
        <span class="dist-count">${count}</span>
      </div>
    `;
  }).join('');

  const best = store.getBestDrop();
  let bestCard = '';
  if (best) {
    const item = ITEM_BY_ID[best.itemId];
    const rarity = RARITIES[best.rarity] || RARITIES.milspec;
    bestCard = `
      <div class="side-card side-best" style="${rarityVars(best.rarity, 0.28)}">
        <span class="side-label">Лучший дроп</span>
        <div class="side-best-art"><img src="${item.image}" alt="${escapeHtml(best.name)}" loading="lazy"></div>
        <strong>${escapeHtml(best.name)}</strong>
        <p>${escapeHtml(best.caseName || item.caseName)} · оценка ${formatMoney(best.price)}</p>
        <button class="btn btn-primary btn-sm" type="button" data-goto="collection">${icon('bag')} В коллекцию</button>
      </div>
    `;
  }

  el.historySide.innerHTML = `
    <div class="side-card">
      <h3>${icon('spark')} Редкость дропов</h3>
      <p>${
        totalDrops > 0
          ? openedTotal > totalDrops
            ? `Распределение по последним ${totalDrops} дропам в журнале (всего открыто: ${openedTotal}).`
            : `Распределение твоих находок. Всего дропов: ${totalDrops}.`
          : 'Здесь появится статистика, как только откроешь первый кейс.'
      }</p>
      ${rows}
    </div>
    ${bestCard}
  `;
}

function renderHistory() {
  const state = getState();
  const events = historyEvents();
  const best = store.getBestDrop();
  const avgCheck = state.stats.opened > 0 ? Math.round(state.stats.spent / state.stats.opened) : 0;
  const summary = [
    {
      label: 'Кейсов открыто',
      value: numberFormat.format(state.stats.opened),
      small: state.stats.opened > 0 ? `средний чек — ${formatMoney(avgCheck)}` : 'начни с любого кейса',
    },
    {
      label: 'Потрачено на кейсы',
      value: formatMoney(state.stats.spent),
      small: 'без учёта бонусов и продаж',
      className: 'stat-money',
    },
    {
      label: 'Получено с продаж',
      value: formatMoney(state.stats.earned),
      small: `${numberFormat.format(state.inventory.length)} ${plural(state.inventory.length, ['предмет', 'предмета', 'предметов'])} сейчас в коллекции`,
    },
    {
      label: 'Лучший дроп',
      value: best ? formatMoney(best.price) : '—',
      small: best ? best.name : 'пока впереди пустота',
      className: best ? 'stat-gold' : '',
    },
  ];
  el.historyStats.innerHTML = summary
    .map(
      (tile) => `
        <div class="stat-tile">
          <span>${tile.label}</span>
          <strong class="${tile.className || ''}">${escapeHtml(tile.value)}</strong>
          <small title="${escapeHtml(tile.small)}">${escapeHtml(tile.small)}</small>
        </div>
      `,
    )
    .join('');

  const isEmpty = events.length === 0;
  el.historyEmpty.hidden = !isEmpty;
  el.historyLayout.hidden = isEmpty;
  if (isEmpty) {
    el.historyList.innerHTML = '';
    el.historySide.innerHTML = '';
    el.historyFilters.innerHTML = '';
    return;
  }

  const counts = historyFilterCounts(events);
  const filters = [
    { key: 'all', label: 'Все', count: counts.all },
    { key: 'drop', label: 'Дропы', count: counts.drop },
    { key: 'sale', label: 'Продажи', count: counts.sale },
    { key: 'bonus', label: 'Бонусы', count: counts.bonus },
  ];
  el.historyFilters.innerHTML = filters
    .map(
      (filter) => `
        <button class="chip${historyFilter === filter.key ? ' is-active' : ''}" type="button" data-history-filter="${filter.key}" aria-pressed="${historyFilter === filter.key}">
          ${filter.label}<span class="chip-count">${filter.count}</span>
        </button>
      `,
    )
    .join('');

  const filtered = historyFilter === 'all' ? events : events.filter((entry) => entry.type === historyFilter);
  if (filtered.length === 0) {
    const filterLabel = filters.find((filter) => filter.key === historyFilter)?.label || 'этой категории';
    el.historyList.innerHTML = `
      <div class="history-filter-empty">
        <strong>В разделе «${escapeHtml(filterLabel)}» пока пусто</strong>
        <p>События появятся здесь, как только ты совершишь первое действие этого типа.</p>
        <button class="text-link" type="button" data-history-filter="all">Показать все события ${icon('arrow')}</button>
      </div>
    `;
  } else {
    let html = '';
    let openGroup = false;
    let lastKey = '';
    filtered.forEach((entry, index) => {
      const key = localDayKey(entry.at);
      if (key !== lastKey) {
        if (openGroup) html += '</div>';
        html += `<div class="history-group"><div class="history-date">${escapeHtml(dayLabel(entry.at))}</div>`;
        openGroup = true;
        lastKey = key;
      }
      html += historyItemHtml(entry, index);
    });
    if (openGroup) html += '</div>';
    el.historyList.innerHTML = html;
  }

  renderHistorySide(events.filter((entry) => entry.type === 'drop'));
}

/* ==========================================================================
   Шансы и таблицы
   ========================================================================== */

function oddsRowsHtml(caseData) {
  const counts = Object.fromEntries(RARITY_ORDER.map((key) => [key, 0]));
  for (const item of caseData.items) {
    if (counts[item.rarity] !== undefined) counts[item.rarity] += 1;
  }
  return RARITY_ORDER.map((key, index) => {
    const rarity = RARITIES[key];
    const count = counts[key];
    const chance = rarity.chance;
    const itemChance = count > 0 ? chance / count : 0;
    return `
      <div class="odds-row" style="--rarity:${rarity.color};--i:${index}">
        <div class="odds-name">
          <i></i>
          <div><strong>${escapeHtml(plainRarity(rarity))}</strong><small>${escapeHtml(rarity.ru)}</small></div>
        </div>
        <div class="odds-bar-wrap">
          <div class="odds-bar"><i style="--w:${(chance * 100).toFixed(2)}%"></i></div>
          <div class="odds-bar-note">${formatPct(chance, 2)}${count > 0 ? ` · один предмет — ${formatPct(itemChance, 3)}` : ''}</div>
        </div>
        <div class="odds-count">${count}</div>
      </div>
    `;
  }).join('');
}

function renderAboutOdds() {
  if (!el.oddsList) return;
  el.oddsList.innerHTML = oddsRowsHtml(CASES[0]);
}

/* ==========================================================================
   Модальные окна
   ========================================================================== */

function openModal(html, { cardClass = '' } = {}) {
  modalLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el.modalCard.className = `modal-card${cardClass ? ` ${cardClass}` : ''}`;
  el.modalContent.innerHTML = html;
  el.modalLayer.hidden = false;
  syncScrollLock();
  window.requestAnimationFrame(() => el.modalCard.focus({ preventScroll: true }));
}

function closeModal({ restoreFocus = true } = {}) {
  if (el.modalLayer.hidden) return;
  el.modalLayer.hidden = true;
  el.modalCard.className = 'modal-card';
  el.modalContent.innerHTML = '';
  syncScrollLock();
  const previous = modalLastFocus;
  modalLastFocus = null;
  if (restoreFocus && previous && previous.isConnected) {
    window.requestAnimationFrame(() => previous.focus({ preventScroll: true }));
  }
}

function walletModalHtml() {
  const state = getState();
  const offers = [
    { amount: 1000, hint: 'на разогрев' },
    { amount: 3000, hint: 'с запасом' },
    { amount: 10000, hint: 'как магнат' },
  ];
  return `
    <div class="wallet-modal">
      <span class="eyebrow">Кошелёк Рокки</span>
      <h2 class="modal-title" id="modalTitle">Жуки на кармане</h2>
      <p class="modal-lead">Жуки — игровая валюта TarakanCase. Здесь можно бесплатно взять демо-бонус, чтобы проверить ещё пару лент. Это не пополнение реальными деньгами.</p>
      <div class="wallet-balance">
        <span class="coin" aria-hidden="true">Ж</span>
        <div class="wallet-balance-copy"><span>Текущий баланс</span><strong>${formatMoney(state.balance)}</strong></div>
      </div>
      <div class="wallet-offer-grid">
        ${offers
          .map(
            (offer) => `
              <button class="wallet-offer" type="button" data-modal-action="add-coins" data-amount="${offer.amount}" aria-label="Получить ${numberFormat.format(offer.amount)} жуков">
                <span class="coin" aria-hidden="true">Ж</span>
                <strong>+${numberFormat.format(offer.amount)}</strong>
                <small>${offer.hint}</small>
              </button>
            `,
          )
          .join('')}
      </div>
      <div class="wallet-note">${icon('shield')}<span>Никаких платежей, карт и выводов. Бонус начисляется мгновенно и остаётся в этом браузере.</span></div>
      ${!store.isStorageAvailable() ? `<p class="wallet-warning">Браузер не разрешил локальное сохранение. Прогресс может исчезнуть после перезагрузки страницы.</p>` : ''}
      <button class="modal-link" type="button" data-modal-action="ask-reset">${icon('trash')} Сбросить прогресс и начать заново</button>
    </div>
  `;
}

function openWalletModal() {
  const previousFocus = modalLastFocus;
  openModal(walletModalHtml());
  if (previousFocus) modalLastFocus = previousFocus;
}

function openResetConfirm() {
  const previousFocus = modalLastFocus;
  openModal(`
    <span class="eyebrow">Сброс профиля</span>
    <h2 class="modal-title" id="modalTitle">Начать с чистого листа?</h2>
    <p class="modal-lead">Баланс вернётся к стартовым 3 000 Ж, коллекция, избранное и хроника исчезнут. Это действие нельзя отменить.</p>
    <div class="modal-actions">
      <button class="btn btn-danger" type="button" data-modal-action="confirm-reset">${icon('trash')} Сбросить прогресс</button>
      <button class="btn btn-secondary" type="button" data-modal-action="close">Оставить всё как есть</button>
    </div>
  `);
  if (previousFocus) modalLastFocus = previousFocus;
}

function openSellConfirm(uid) {
  const owned = getState().inventory.find((entry) => entry.uid === uid);
  if (!owned) return;
  const item = ITEM_BY_ID[owned.itemId];
  const rarity = RARITIES[owned.rarity];
  if (!item || !rarity) return;
  const previousFocus = modalLastFocus;
  openModal(`
    <span class="eyebrow">Витрина / продажа</span>
    <h2 class="modal-title" id="modalTitle">Продать этот скин?</h2>
    <p class="modal-lead">Ты получишь <strong>${formatMoney(owned.price)}</strong> жуков. Предмет исчезнет из коллекции, но останется в хронике как запись о продаже.</p>
    <div class="confirm-box">
      <img src="${item.image}" alt="${escapeHtml(owned.name)}">
      <span><strong>${escapeHtml(owned.name)}</strong>${escapeHtml(rarity.label)} · ${escapeHtml(item.caseName)}</span>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" data-modal-action="confirm-sell" data-uid="${owned.uid}">${icon('sell')} Продать за ${formatMoney(owned.price)}</button>
      <button class="btn btn-secondary" type="button" data-modal-action="close">Оставить себе</button>
    </div>
  `);
  if (previousFocus) modalLastFocus = previousFocus;
}

function openItemModal(uid) {
  const owned = getState().inventory.find((entry) => entry.uid === uid);
  if (!owned) return;
  const item = ITEM_BY_ID[owned.itemId];
  const rarity = RARITIES[owned.rarity];
  const caseData = CASE_BY_SLUG[owned.caseSlug];
  if (!item || !rarity || !caseData) return;
  const chance = chanceForItem(caseData, owned.rarity);
  const note = FLAGS[owned.rarity] || FLAGS.milspec;
  openModal(
    `
      <div class="item-modal-art" style="${rarityVars(owned.rarity, 0.28)}">
        <img src="${item.image}" alt="${escapeHtml(owned.name)}" width="1024" height="768">
      </div>
      <div class="item-modal-body">
        <span class="result-rarity" style="--rarity:${rarity.color}">${escapeHtml(plainRarity(rarity))}</span>
        <h2 class="modal-title" id="modalTitle">${escapeHtml(owned.name)}</h2>
        <p class="modal-lead">${escapeHtml(note)}</p>
        <dl class="item-facts">
          <div><dt>Оценка</dt><dd>${formatMoney(owned.price)}</dd></div>
          <div><dt>Шанс</dt><dd>${formatPct(chance, 3)}</dd></div>
          <div><dt>Кейс</dt><dd title="${escapeHtml(caseData.name)}">${escapeHtml(caseData.name)}</dd></div>
          <div><dt>Редкость</dt><dd>${escapeHtml(rarity.ru)}</dd></div>
          <div><dt>Получен</dt><dd>${escapeHtml(dateTimeFormat.format(new Date(owned.obtainedAt)))}</dd></div>
          <div><dt>Номер дропа</dt><dd>#${String(owned.dropNumber).padStart(4, '0')}</dd></div>
        </dl>
        <div class="item-modal-actions">
          <button class="btn btn-primary" type="button" data-open-case="${owned.caseSlug}">${icon('cube')} Открыть ещё</button>
          <button class="btn btn-secondary" type="button" data-sell="${owned.uid}">${icon('sell')} Продать за ${formatMoney(owned.price)}</button>
        </div>
      </div>
    `,
    { cardClass: 'modal-card--item' },
  );
}

function openOddsModal() {
  if (!currentCase) return;
  openModal(
    `
      <div class="odds-modal">
        <span class="eyebrow">Шансы / ${escapeHtml(currentCase.name)}</span>
        <h2 class="modal-title" id="modalTitle">Шансы без секретов</h2>
        <p class="modal-lead">Вероятности категорий — как в классическом CS:GO. Внутри категории все предметы равновероятны. Шансы указаны на один запуск ленты.</p>
        <div class="odds-table-wrap">
          <div class="odds-head"><span>Редкость</span><span>Шанс категории</span><span>Предметов</span></div>
          ${oddsRowsHtml(currentCase)}
        </div>
        <p class="modal-small" style="margin-top:15px">Сумма вероятностей — ровно 100%. В курируемой выборке кейса 14 предметов: 5 Mil-Spec, 4 Restricted, 2 Classified, 2 Covert и 1 ★.</p>
      </div>
    `,
    { cardClass: 'modal-card--wide' },
  );
}

function handleModalAction(button) {
  const action = button.dataset.modalAction;
  if (action === 'close') {
    closeModal();
    return;
  }
  if (action === 'add-coins') {
    const amount = Math.max(0, Math.floor(Number(button.dataset.amount) || 0));
    const entry = store.addCoins(amount);
    if (!entry) return;
    const previousFocus = modalLastFocus;
    audio.bonus();
    renderAfterStateChange();
    if (!el.openingRoom.hidden) updateSpinReadyState();
    openWalletModal();
    if (previousFocus) modalLastFocus = previousFocus;
    fx?.burst(window.innerWidth / 2, Math.max(160, window.innerHeight * 0.36), {
      count: 28,
      colors: ['#ffd36a', '#ff9b1a', '#fff4e4', '#19ddf0'],
      speed: [130, 460],
      gravity: 820,
      life: [0.5, 0.95],
      shapes: ['circle', 'rect'],
      size: [4, 9],
    });
    toast({
      type: 'coins',
      title: `Кошелёк пополнен на ${formatMoney(amount)}`,
      text: 'Это бесплатный демо-бонус симулятора, а не реальные деньги.',
    });
    return;
  }
  if (action === 'ask-reset') {
    openResetConfirm();
    return;
  }
  if (action === 'confirm-reset') {
    store.resetProfile();
    audio.setEnabled(getState().sound);
    collectionFilter = 'all';
    collectionSort = 'new';
    historyFilter = 'all';
    el.collectionSort.value = 'new';
    closeModal({ restoreFocus: false });
    if (!el.openingRoom.hidden) closeOpeningRoom({ silent: true });
    renderAfterStateChange();
    navigate('cases');
    toast({ type: 'success', title: 'Чистый старт', text: 'Баланс снова 3 000 Ж. Рокки делает вид, что ничего не было.' });
    return;
  }
  if (action === 'confirm-sell') {
    const uid = button.dataset.uid;
    const result = store.sellItem(uid);
    if (!result) {
      closeModal();
      renderAfterStateChange();
      toast({ type: 'warn', title: 'Предмет уже недоступен', text: 'Возможно, он уже продан. Обнови коллекцию.' });
      return;
    }
    audio.sell();
    closeModal();
    renderAfterStateChange();
    if (currentView === 'collection') {
      const activeChip = document.querySelector('#collectionFilters .chip.is-active');
      const chipVisible = Boolean(activeChip && activeChip.getClientRects().length > 0);
      focusSoon(chipVisible ? '#collectionFilters .chip.is-active' : '#collectionEmptyAction', '#view-collection h1');
    } else if (currentView) {
      focusSoon(`#view-${currentView} h1`);
    }
    fx?.burst(window.innerWidth / 2, Math.max(160, window.innerHeight * 0.42), {
      count: 30,
      colors: ['#ffd36a', '#ff9b1a', '#fff4e4', '#19ddf0'],
      speed: [150, 540],
      gravity: 860,
      life: [0.55, 1.05],
      shapes: ['circle', 'rect', 'strip'],
      size: [4, 10],
    });
    toast({
      type: 'coins',
      title: `+${formatMoney(result.owned.price)}`,
      text: `${result.owned.name} продан. Жуки уже в кошельке.`,
    });
  }
}

/* ==========================================================================
   Навигация и мобильное меню
   ========================================================================== */

function viewFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split(/[?&]/)[0];
  return VIEWS.includes(raw) ? raw : 'cases';
}

function showView(view) {
  if (!VIEWS.includes(view)) view = 'cases';
  currentView = view;
  $$('.view').forEach((section) => {
    const active = section.dataset.view === view;
    section.hidden = !active;
    section.classList.toggle('is-active', active);
  });
  $$('.nav-link, .mobile-link').forEach((link) => {
    const active = link.dataset.route === view;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.title = VIEW_TITLES[view];
  renderGlobal();
  if (view === 'collection') renderCollection();
  if (view === 'history') renderHistory();
  if (view === 'about') renderAboutOdds();
  if (view === 'cases') renderRecent();
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  closeMobileNav();
  focusViewHeading(view);
}

function navigate(view) {
  if (!VIEWS.includes(view)) view = 'cases';
  closeMobileNav();
  const target = `#${view}`;
  if (window.location.hash === target) showView(view);
  else window.location.hash = target;
}

function handleHashChange() {
  const view = viewFromHash();
  if (!el.openingRoom.hidden) {
    if (spin && !spin.finished) {
      window.history.replaceState(null, '', `#${currentView || 'cases'}`);
      return;
    }
    closeOpeningRoom({ silent: true });
  }
  showView(view);
}

function openMobileNav() {
  if (!el.mobileNav.hidden) return;
  el.mobileNav.hidden = false;
  el.mobileMenuBtn.setAttribute('aria-expanded', 'true');
  el.mobileMenuBtn.setAttribute('aria-label', 'Закрыть меню');
  window.requestAnimationFrame(() => $('.mobile-link', el.mobileNav)?.focus({ preventScroll: true }));
}

function closeMobileNav({ restoreFocus = false } = {}) {
  if (el.mobileNav.hidden) return;
  el.mobileNav.hidden = true;
  el.mobileMenuBtn.setAttribute('aria-expanded', 'false');
  el.mobileMenuBtn.setAttribute('aria-label', 'Открыть меню');
  if (restoreFocus) el.mobileMenuBtn.focus({ preventScroll: true });
}

function toggleMobileNav() {
  if (el.mobileNav.hidden) openMobileNav();
  else closeMobileNav({ restoreFocus: true });
}

/* ==========================================================================
   Блокировка прокрутки, инертные фоны и фокус
   ========================================================================== */

function syncScrollLock() {
  const roomOpen = !el.openingRoom.hidden;
  const modalOpen = !el.modalLayer.hidden;
  document.body.classList.toggle('no-scroll', roomOpen || modalOpen);
  if (el.pageShell) el.pageShell.inert = roomOpen || modalOpen;
  el.openingRoom.inert = modalOpen;
}

function trapTab(event, container) {
  const focusables = $$(
    'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    container,
  ).filter((node) => !node.hidden && !node.closest('[hidden]') && node.getClientRects().length > 0);
  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (active === container || active?.getAttribute('tabindex') === '-1') {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

function onKeyDown(event) {
  if (event.key === 'Escape') {
    if (!el.modalLayer.hidden) {
      event.preventDefault();
      closeModal();
      return;
    }
    if (!el.openingRoom.hidden) {
      if (spin && !spin.finished) return;
      if (!el.resultLayer.hidden) {
        event.preventDefault();
        resetRoomIdle();
        el.openingRoom.focus({ preventScroll: true });
        return;
      }
      event.preventDefault();
      closeOpeningRoom();
      return;
    }
    if (!el.mobileNav.hidden) {
      event.preventDefault();
      closeMobileNav({ restoreFocus: true });
    }
    return;
  }
  if (event.key !== 'Tab') return;
  if (!el.modalLayer.hidden) {
    trapTab(event, el.modalCard);
    return;
  }
  if (!el.openingRoom.hidden) {
    trapTab(event, !el.resultLayer.hidden ? el.resultLayer : el.openingRoom);
  }
}

/* ==========================================================================
   Комната вскрытия: открытие, витрина, лента
   ========================================================================== */

function openingIsOpen() {
  return !el.openingRoom.hidden;
}

function setRailMarkup(items) {
  el.railTrack.innerHTML = items
    .map((item, index) => {
      const rarity = RARITIES[item.rarity] || RARITIES.milspec;
      return `
        <div class="rail-card" data-index="${index}" style="${rarityVars(item.rarity, 0.3)}">
          <div class="rail-card-art"><img src="${item.image}" alt="" draggable="false" decoding="async"></div>
          <span class="rail-card-rarity"><i></i>${escapeHtml(plainRarity(rarity, true))}</span>
          <span class="rail-card-name">${escapeHtml(item.name)}</span>
          <span class="rail-card-price">${formatMoney(item.price)}</span>
        </div>
      `;
    })
    .join('');
  railCards = $$('.rail-card', el.railTrack);
}

function railSpacing() {
  const width = el.railViewport.clientWidth || 800;
  if (width < 430) return 140;
  if (width < 610) return 153;
  if (width < 760) return 168;
  return 188;
}

function applyRail(position) {
  currentRailPos = position;
  if (railCards.length === 0) return;
  const step = railSpacing();
  for (const card of railCards) {
    const index = Number(card.dataset.index);
    const offset = index - position;
    const distance = Math.abs(offset);
    if (distance > 6.05) {
      card.style.visibility = 'hidden';
      card.classList.remove('is-center');
      continue;
    }
    const x = offset * step;
    const y = Math.pow(distance, 1.58) * 8;
    const z = -Math.pow(distance, 1.5) * 34;
    const rotate = Math.max(-58, Math.min(58, -offset * 12));
    const scale = Math.max(0.72, 1 - distance * 0.043);
    const opacity = Math.max(0, 1 - Math.pow(distance / 6.15, 2.3));
    card.style.visibility = 'visible';
    card.style.opacity = opacity.toFixed(3);
    card.style.zIndex = String(200 - Math.round(distance * 10));
    card.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${rotate.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    card.classList.toggle('is-center', Math.round(position) === index && distance <= 0.5);
  }
}

function populateIdleRail(caseData) {
  const base = shuffled(caseData.items);
  const items = [...base];
  while (items.length < 18) items.push(randomOf(caseData.items));
  const ordered = [randomOf(caseData.items), randomOf(caseData.items), ...items.slice(0, 16)];
  setRailMarkup(ordered);
  el.railTrack.classList.remove('is-fast', 'is-braking');
  applyRail(IDLE_START_POS);
}

function applyRoomTheme(caseData) {
  const [accent1, accent2] = caseData.accent;
  el.openingRoom.style.setProperty('--a1', accent1);
  el.openingRoom.style.setProperty('--a2', accent2);
  el.openingRoom.style.setProperty('--a1-soft', hexToRgba(accent1, 0.3));
  el.openingRoom.style.setProperty('--a2-soft', hexToRgba(accent2, 0.24));
}

function renderOpeningStatic(caseData) {
  const rare = caseData.items.find((item) => item.rarity === 'rare');
  const counts = Object.fromEntries(RARITY_ORDER.map((key) => [key, 0]));
  for (const item of caseData.items) counts[item.rarity] += 1;

  applyRoomTheme(caseData);
  el.openingBigNum.textContent = caseData.index;
  el.openingTitle.textContent = caseData.name;
  el.openingBadge.textContent = caseData.badge;
  el.openingCaseTitle.textContent = caseData.name;
  el.openingSubtitle.textContent = caseData.subtitle;
  el.openingRareName.textContent = rare ? rare.name.replace(/^★\s*/, '') : '—';
  el.openingPrice.textContent = formatMoney(caseData.price);
  el.showcaseCase.src = caseData.image;
  el.showcaseCase.alt = caseData.name;
  el.openingOddsMini.innerHTML = RARITY_ORDER.filter((key) => counts[key] > 0)
    .map((key) => {
      const rarity = RARITIES[key];
      return `<span class="mini-odd" style="--rarity:${rarity.color}"><i></i>${escapeHtml(plainRarity(rarity, true))} <b>${formatPct(rarity.chance, 2)}</b></span>`;
    })
    .join('');
}

function updateSpinReadyState() {
  if (!currentCase || spin) return;
  const state = getState();
  const short = currentCase.price - state.balance;
  if (state.inventory.length >= store.INVENTORY_LIMIT) {
    el.openingSpinBtn.dataset.mode = 'funds';
    el.openingSpinLabel.textContent = 'Витрина заполнена';
    el.openingSpinSub.textContent = 'продай что-нибудь из коллекции';
  } else if (short > 0) {
    el.openingSpinBtn.dataset.mode = 'funds';
    el.openingSpinLabel.textContent = `Не хватает ${formatMoney(short)}`;
    el.openingSpinSub.textContent = 'нажми, чтобы добавить жуков';
  } else {
    delete el.openingSpinBtn.dataset.mode;
    el.openingSpinLabel.textContent = 'Вскрыть кейс';
    el.openingSpinSub.textContent = 'один клик — один дроп';
  }
}

function openOpening(slug, returnFocus = null) {
  const caseData = CASE_BY_SLUG[slug];
  if (!caseData) return;
  closeModal({ restoreFocus: false });
  openingLastFocus =
    returnFocus instanceof HTMLElement && returnFocus.isConnected
      ? returnFocus
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  currentCase = caseData;
  spin = null;
  renderOpeningStatic(caseData);
  el.resultLayer.hidden = true;
  el.openingRoom.classList.remove('is-spinning', 'is-bursting', 'is-revealed', 'is-landing');
  el.railViewport.classList.remove('is-spinning', 'is-landing');
  el.openingSpinBtn.disabled = false;
  el.openingSkipBtn.hidden = true;
  el.railStatus.textContent = 'Нажми — и лента понесётся';
  el.railHint.textContent = 'Метка остановится на твоём дропе';
  updateSpinReadyState();
  populateIdleRail(caseData);
  el.openingRoom.hidden = false;
  el.openingRoom.setAttribute('aria-hidden', 'false');
  syncScrollLock();
  window.requestAnimationFrame(() => {
    applyRail(IDLE_START_POS);
    el.openingRoom.focus({ preventScroll: true });
  });
}

function resetRoomIdle() {
  if (spin) {
    cancelAnimationFrame(spin.rafId);
    window.clearTimeout(spin.revealTimer);
    window.clearTimeout(spin.burstTimer);
  }
  spin = null;
  el.resultLayer.hidden = true;
  el.openingRoom.classList.remove('is-spinning', 'is-bursting', 'is-revealed', 'is-landing');
  el.railViewport.classList.remove('is-spinning', 'is-landing');
  el.railTrack.classList.remove('is-fast', 'is-braking');
  el.openingSpinBtn.disabled = false;
  el.openingSkipBtn.hidden = true;
  el.railStatus.textContent = 'Нажми — и лента понесётся';
  el.railHint.textContent = 'Метка остановится на твоём дропе';
  if (currentCase) populateIdleRail(currentCase);
  updateSpinReadyState();
}

function closeOpeningRoom({ toCollection = false, silent = false } = {}) {
  if (openingIsOpen() && spin && !spin.finished) {
    if (!silent) {
      audio.error();
      toast({ type: 'info', title: 'Лента ещё в пути', text: 'Осталось чуть-чуть. Нажми «Пропустить», если не терпится увидеть дроп.' });
    }
    return false;
  }
  if (spin) {
    cancelAnimationFrame(spin.rafId);
    window.clearTimeout(spin.revealTimer);
    window.clearTimeout(spin.burstTimer);
  }
  spin = null;
  el.resultLayer.hidden = true;
  el.openingRoom.classList.remove('is-spinning', 'is-bursting', 'is-revealed', 'is-landing');
  el.railViewport.classList.remove('is-spinning', 'is-landing');
  el.railTrack.classList.remove('is-fast', 'is-braking');
  el.openingRoom.hidden = true;
  el.openingRoom.setAttribute('aria-hidden', 'true');
  el.railTrack.innerHTML = '';
  railCards = [];
  currentCase = null;
  syncScrollLock();
  const previousFocus = openingLastFocus;
  openingLastFocus = null;
  if (toCollection) {
    collectionFilter = 'all';
    collectionSort = 'new';
    el.collectionSort.value = 'new';
    navigate('collection');
  } else {
    // Комната могла быть открыта поверх коллекции или хроники: обновляем их
    // после закрытия, чтобы новые дропы сразу были видны под оверлеем.
    renderRecent();
    renderCollection();
    renderHistory();
    if (!silent && previousFocus && previousFocus.isConnected) {
      window.requestAnimationFrame(() => previousFocus.focus({ preventScroll: true }));
    }
  }
  return true;
}

/* ==========================================================================
   Запуск ленты, честный дроп и результат
   ========================================================================== */

function buildSpinSequence(caseData, winner) {
  const items = Array.from({ length: SPIN_CARDS }, () => randomOf(caseData.items));
  items[WIN_INDEX] = winner;
  for (let index = WIN_INDEX - 1; index >= Math.max(0, WIN_INDEX - 6); index -= 1) {
    if (items[index].id === winner.id) {
      items[index] = randomOf(caseData.items.filter((item) => item.id !== winner.id));
    }
  }
  return items;
}

function burstCaseOpen(caseData) {
  if (!fx) return;
  const rect = el.showcaseCaseWrap.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height * 0.42;
  fx.burst(centerX, centerY, {
    count: 64,
    colors: [caseData.accent[0], caseData.accent[1], '#fff4e4', '#19ddf0'],
    speed: [180, 660],
    gravity: 920,
    life: [0.5, 1.05],
    shapes: ['rect', 'circle', 'strip'],
    size: [5, 12],
    spreadX: rect.width * 0.36,
    spreadY: rect.height * 0.2,
  });
}

function startSpin() {
  if (!openingIsOpen() || spin || !currentCase) return;
  const caseData = currentCase;
  if (!getState().sound) audio.setEnabled(false);
  const result = store.openCase(caseData.slug);
  if (!result.ok) {
    audio.error();
    if (result.reason === 'inventory-full') {
      toast({
        type: 'warn',
        title: 'Витрина заполнена',
        text: `В коллекции уже ${store.INVENTORY_LIMIT} предметов. Продай что-нибудь ненужное — и лента снова оживёт.`,
      });
      return;
    }
    if (result.reason === 'funds') {
      toast({ type: 'warn', title: 'Жуков пока не хватает', text: 'Возьми бесплатный демо-бонус в кошельке — и возвращайся к ленте.' });
      openWalletModal();
    }
    return;
  }

  // Полный ререндер спрятанных разделов здесь не нужен: коллекция и хроника
  // обновятся при переходе или закрытии комнаты. Это держит старт ленты плавным.
  renderGlobal();
  renderRecent();

  el.railViewport.classList.remove('is-landed', 'is-landing');
  el.openingRoom.classList.add('is-spinning', 'is-bursting');
  el.openingRoom.classList.remove('is-revealed');
  el.openingSpinBtn.disabled = true;
  el.openingSpinLabel.textContent = 'Лента крутится…';
  el.openingSpinSub.textContent = '«Пропустить» — если не терпится';
  el.openingSkipBtn.hidden = false;
  el.railStatus.textContent = 'Лента уже в пути…';
  el.railHint.textContent = 'Следи за меткой';

  const sequence = buildSpinSequence(caseData, result.item);
  setRailMarkup(sequence);
  applyRail(SPIN_START_POS);

  const duration = reducedMotion.matches ? 900 : 5700;
  spin = {
    result,
    caseData,
    sequence,
    startPos: SPIN_START_POS,
    targetPos: WIN_INDEX,
    pos: SPIN_START_POS,
    startedAt: performance.now(),
    duration,
    rafId: 0,
    finished: false,
    revealTimer: 0,
    burstTimer: 0,
    lastWhole: SPIN_START_POS,
    phase: 'run',
  };

  audio.spinStart();
  burstCaseOpen(caseData);
  spin.burstTimer = window.setTimeout(() => el.openingRoom.classList.remove('is-bursting'), 860);
  spin.rafId = window.requestAnimationFrame(spinFrame);
  focusSoon('#openingSkipBtn', '#openingRoom');
}

function spinFrame(now) {
  if (!spin || spin.finished) return;
  const active = spin;
  const elapsed = now - active.startedAt;
  const progress = Math.min(1, elapsed / active.duration);
  const eased = 1 - Math.pow(1 - progress, 4.3);
  const position = active.startPos + (active.targetPos - active.startPos) * eased;
  active.pos = position;
  applyRail(position);

  const whole = Math.floor(position);
  if (whole !== active.lastWhole) {
    active.lastWhole = whole;
    audio.tick(progress < 0.45 ? 0.45 : 0.95);
  }

  if (progress < 0.45) {
    el.railTrack.classList.add('is-fast');
    el.railTrack.classList.remove('is-braking');
  } else if (progress < 0.8) {
    el.railTrack.classList.remove('is-fast');
    el.railTrack.classList.add('is-braking');
    if (active.phase === 'run') {
      active.phase = 'brake';
      el.railStatus.textContent = 'Лента замедляется…';
    }
  } else {
    el.railTrack.classList.remove('is-fast', 'is-braking');
  }

  if (progress >= 1) {
    finishSpin();
    return;
  }
  active.rafId = window.requestAnimationFrame(spinFrame);
}

function finishSpin() {
  if (!spin || spin.finished) return;
  const active = spin;
  active.finished = true;
  cancelAnimationFrame(active.rafId);
  window.clearTimeout(active.burstTimer);
  active.pos = active.targetPos;
  applyRail(active.targetPos);

  el.openingRoom.classList.remove('is-spinning', 'is-bursting');
  el.railTrack.classList.remove('is-fast', 'is-braking');
  el.railViewport.classList.remove('is-spinning');
  el.railViewport.classList.add('is-landing');
  el.openingSkipBtn.hidden = true;
  el.railStatus.textContent = 'Есть дроп!';
  el.railHint.textContent = 'Смотрим, что попалось…';

  audio.spinEnd(active.result.item.rarity);
  active.revealTimer = window.setTimeout(() => {
    if (spin === active) showResult(active.result);
  }, 560);
}

function celebrateDrop(result) {
  if (!fx) return;
  const item = result.item;
  const rarity = RARITIES[item.rarity] || RARITIES.milspec;
  const tier = { milspec: 0.48, restricted: 0.68, classified: 1, covert: 1.35, rare: 1.85 }[item.rarity] || 0.6;
  const colors = [rarity.color, result.caseData.accent[0], result.caseData.accent[1], '#fff4e4', '#19ddf0'];
  const rect = el.resultImage.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height * 0.48;
  fx.burst(centerX, centerY, {
    count: Math.round(48 * tier),
    colors,
    speed: [160, 650 * Math.min(tier, 1.3)],
    gravity: 900,
    drag: 0.987,
    size: [5, 12],
    life: [0.7, 1.4],
    shapes: ['rect', 'circle', 'strip'],
    spreadX: rect.width * 0.28,
    spreadY: rect.height * 0.14,
  });
  if (item.rarity === 'classified' || item.rarity === 'covert' || item.rarity === 'rare') {
    fx.confetti({
      count: item.rarity === 'rare' ? 170 : item.rarity === 'covert' ? 115 : 76,
      colors: [...colors, '#ff4d5e', '#ffb020'],
      originX: centerX,
      spread: Math.min(window.innerWidth * 0.32, 430),
      y: -24,
      vy: [60, 380],
      gravity: 760,
      life: [1.9, 3.2],
      size: [6, 12],
    });
    if (item.rarity === 'rare') {
      window.setTimeout(() => {
        if (el.resultLayer.hidden) return;
        fx.confetti({ count: 80, colors, originX: window.innerWidth * 0.2, spread: 160, y: -20, vx: [-40, 240] });
        fx.confetti({ count: 80, colors, originX: window.innerWidth * 0.8, spread: 160, y: -20, vx: [-240, 40] });
      }, 280);
    }
  }
}

function showResult(result) {
  const item = result.item;
  const rarity = RARITIES[item.rarity] || RARITIES.milspec;
  const headline = DROP_HEADLINES[item.rarity] || DROP_HEADLINES.milspec;
  el.resultCard.style.setProperty('--rarity', rarity.color);
  el.resultCard.style.setProperty('--rarity-soft', hexToRgba(rarity.color, 0.25));
  el.resultCard.dataset.rarity = item.rarity;
  el.resultEyebrow.textContent = headline.eyebrow;
  el.resultNumber.textContent = `Дроп #${String(result.dropNumber).padStart(4, '0')}`;
  el.resultImage.src = item.image;
  el.resultImage.alt = item.name;
  el.resultRarity.textContent = plainRarity(rarity);
  el.resultName.textContent = item.name;
  el.resultNote.textContent = headline.note;
  el.resultPrice.textContent = formatMoney(item.price);
  el.resultChance.textContent = formatPct(result.chance, 3);
  el.resultCase.textContent = result.caseData.name.replace(/\s+Case$/, '');
  el.resultLayer.hidden = false;
  el.openingRoom.classList.add('is-revealed');
  el.openingRoom.classList.remove('is-bursting');
  window.requestAnimationFrame(() => {
    el.resultCard.focus({ preventScroll: true });
    celebrateDrop(result);
  });
}

function handleResultAgain() {
  if (!spin || !spin.finished || !currentCase) return;
  const state = getState();
  if (state.balance < currentCase.price) {
    audio.error();
    toast({
      type: 'warn',
      title: 'На следующий заход не хватает жуков',
      text: `Нужно ещё ${formatMoney(currentCase.price - state.balance)}. Возьми бесплатный бонус — и продолжим.`,
    });
    openWalletModal();
    return;
  }
  resetRoomIdle();
  startSpin();
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Ниже — запасной способ для браузеров без разрешения на буфер обмена.
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function shareResult() {
  if (!spin?.result || el.resultLayer.hidden) return;
  const { result } = spin;
  const chance = formatPct(result.chance, 3);
  const text = `Мне выпал ${result.item.name} из ${result.caseData.name} в TarakanCase! Шанс — ${chance}. Попробуй и ты: ${window.location.href.split('#')[0]}#cases`;
  const copied = await copyText(text);
  if (copied) {
    audio.click();
    toast({ type: 'success', icon: 'share', title: 'Текст о дропе скопирован', text: 'Вставь его в чат друзьям — пусть завидуют.' });
  } else {
    toast({ type: 'warn', title: 'Не получилось скопировать', text: 'Браузер не дал доступ к буферу обмена. Текст дропа виден на карточке.' });
  }
}

/* ==========================================================================
   События
   ========================================================================== */

function onDocumentClick(event) {
  const raw = event.target;
  if (!(raw instanceof Element)) return;

  if (!raw.closest('.site-header')) closeMobileNav();

  const toastClose = raw.closest('.toast-close');
  if (toastClose) {
    dismissToast(toastClose.closest('.toast'));
    return;
  }

  if (raw.closest('.mobile-link')) {
    closeMobileNav();
    return;
  }

  const soundButton = raw.closest('#soundToggle, [data-sound-toggle]');
  if (soundButton) {
    toggleSound();
    return;
  }

  const accordion = raw.closest('[data-accordion]');
  if (accordion) {
    const item = accordion.closest('.faq-item');
    const willOpen = !item.classList.contains('is-open');
    $$('.faq-item.is-open').forEach((other) => {
      if (other === item) return;
      other.classList.remove('is-open');
      $('.faq-q', other)?.setAttribute('aria-expanded', 'false');
    });
    item.classList.toggle('is-open', willOpen);
    accordion.setAttribute('aria-expanded', String(willOpen));
    audio.click();
    return;
  }

  const modalAction = raw.closest('[data-modal-action]');
  if (modalAction) {
    handleModalAction(modalAction);
    return;
  }

  if (raw.closest('[data-modal-close]')) {
    closeModal();
    return;
  }

  if (raw.closest('[data-reset-filter]')) {
    collectionFilter = 'all';
    renderCollection();
    focusSoon('[data-collection-filter="all"]', '#collectionEmptyAction');
    return;
  }

  const favoriteButton = raw.closest('[data-favorite]');
  if (favoriteButton) {
    const uid = favoriteButton.dataset.favorite;
    const active = store.toggleFavorite(uid);
    audio.favorite(active);
    renderGlobal();
    renderCollection();
    focusSoon(`[data-favorite="${uid}"]`, `[data-collection-filter="${collectionFilter}"]`);
    return;
  }

  const sellButton = raw.closest('[data-sell]');
  if (sellButton) {
    openSellConfirm(sellButton.dataset.sell);
    return;
  }

  const viewItem = raw.closest('[data-view-item]');
  if (viewItem) {
    openItemModal(viewItem.dataset.viewItem);
    return;
  }

  const collectionChip = raw.closest('[data-collection-filter]');
  if (collectionChip) {
    collectionFilter = collectionChip.dataset.collectionFilter;
    renderCollection();
    focusSoon(`[data-collection-filter="${collectionFilter}"]`, '#collectionEmptyAction');
    return;
  }

  const historyChip = raw.closest('[data-history-filter]');
  if (historyChip) {
    historyFilter = historyChip.dataset.historyFilter;
    renderHistory();
    focusSoon(`[data-history-filter="${historyFilter}"]`);
    return;
  }

  const openCaseButton = raw.closest('[data-open-case]');
  if (openCaseButton) {
    const slug = openCaseButton.dataset.openCase;
    const fromModal = Boolean(openCaseButton.closest('#modalContent'));
    closeModal({ restoreFocus: false });
    openOpening(slug, fromModal ? null : openCaseButton);
    return;
  }

  const gotoButton = raw.closest('[data-goto]');
  if (gotoButton) {
    navigate(gotoButton.dataset.goto);
    return;
  }

  const scrollButton = raw.closest('[data-scroll-to]');
  if (scrollButton) {
    const target = document.getElementById(scrollButton.dataset.scrollTo);
    if (target) {
      closeMobileNav();
      target.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
    }
    return;
  }

  const walletButton = raw.closest('[data-wallet]');
  if (walletButton) {
    closeMobileNav();
    openWalletModal();
    return;
  }

  if (raw.closest('[data-open-odds]')) {
    openOddsModal();
  }
}

function onResize() {
  if (!el.openingRoom.hidden && railCards.length > 0) {
    applyRail(spin ? spin.pos : currentRailPos);
  }
}

function initHeroParallax() {
  if (!el.heroArt || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || reducedMotion.matches) return;
  el.heroArt.addEventListener('pointermove', (event) => {
    const rect = el.heroArt.getBoundingClientRect();
    heroParallaxX = ((event.clientX - rect.left) / rect.width - 0.5) * 10;
    heroParallaxY = ((event.clientY - rect.top) / rect.height - 0.5) * 8;
    if (heroParallaxFrame) return;
    heroParallaxFrame = window.requestAnimationFrame(() => {
      heroParallaxFrame = 0;
      el.heroArt.style.transform = `translate3d(${heroParallaxX.toFixed(2)}px, ${heroParallaxY.toFixed(2)}px, 0)`;
    });
  });
  el.heroArt.addEventListener('pointerleave', () => {
    el.heroArt.style.transition = 'transform 0.65s var(--ease-out)';
    el.heroArt.style.transform = 'translate3d(0, 0, 0)';
    window.setTimeout(() => {
      el.heroArt.style.transition = '';
    }, 700);
  });
}

function initHeaderScroll() {
  const update = () => el.header.classList.toggle('is-scrolled', window.scrollY > 10);
  window.addEventListener('scroll', update, { passive: true });
  update();
}

function bindEvents() {
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('hashchange', handleHashChange);
  window.addEventListener('resize', onResize, { passive: true });
  el.mobileMenuBtn.addEventListener('click', toggleMobileNav);
  el.collectionSort.addEventListener('change', (event) => {
    collectionSort = event.target.value;
    renderCollection();
  });

  el.openingClose.addEventListener('click', () => closeOpeningRoom());
  el.openingSpinBtn.addEventListener('click', startSpin);
  el.openingSkipBtn.addEventListener('click', () => {
    if (spin && !spin.finished) finishSpin();
  });
  el.resultKeep.addEventListener('click', () => closeOpeningRoom({ toCollection: true }));
  el.resultAgain.addEventListener('click', handleResultAgain);
  el.resultShare.addEventListener('click', shareResult);

  document.addEventListener('pointerdown', () => audio.unlock(), { once: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && spin && !spin.finished) finishSpin();
  });
}

/* ==========================================================================
   Старт
   ========================================================================== */

function init() {
  cacheDom();
  fx = createFx(el.fxCanvas);
  el.year.textContent = String(new Date().getFullYear());
  el.collectionSort.value = collectionSort;
  audio.setEnabled(getState().sound);
  renderCasesGrid();
  renderRecent();
  renderCollection();
  renderHistory();
  renderAboutOdds();
  bindEvents();
  initHeaderScroll();
  initHeroParallax();
  syncSoundUi();
  renderGlobal();

  if (window.location.hash && !VIEWS.includes(window.location.hash.slice(1).split(/[?&]/)[0])) {
    window.history.replaceState(null, '', `#${viewFromHash()}`);
  }
  showView(viewFromHash());
  const loadNotice = store.getLoadNotice();
  if (loadNotice?.type === 'inventory-trimmed' && loadNotice.removed > 0) {
    toast({
      type: 'warn',
      title: 'Витрина загружена не полностью',
      text: `Коллекция вмещает ${store.INVENTORY_LIMIT} предметов. Сохранены самые новые, не загружено: ${loadNotice.removed}.`,
      duration: 6500,
    });
  }
}

init();
