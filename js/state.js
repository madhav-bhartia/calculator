/**
 * Application state and safe localStorage persistence.
 */

export const STORAGE_KEYS = Object.freeze({
  theme: 'calc_theme',
  mode: 'calc_mode',
  angleMode: 'calc_angle_mode',
  memory: 'calc_memory',
  ans: 'calc_ans',
  history: 'calc_history',
});

const MAX_HISTORY_ITEMS = 50;

function safeReadStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Ignore storage quota or privacy-mode errors */
  }
}

function loadValidTheme() {
  const raw = safeReadStorage(STORAGE_KEYS.theme);
  return raw === 'light' || raw === 'dark' ? raw : 'dark';
}

function loadValidMode() {
  const raw = safeReadStorage(STORAGE_KEYS.mode);
  return raw === 'scientific' || raw === 'normal' ? raw : 'normal';
}

function loadValidAngleMode() {
  const raw = safeReadStorage(STORAGE_KEYS.angleMode);
  return raw === 'RAD' || raw === 'DEG' ? raw : 'DEG';
}

function loadFiniteNumber(key, fallback = 0) {
  const raw = safeReadStorage(key);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? (Object.is(parsed, -0) ? 0 : parsed) : fallback;
}

function isValidToken(tok) {
  return Boolean(
    tok &&
      typeof tok === 'object' &&
      typeof tok.type === 'string' &&
      typeof tok.value === 'string'
  );
}

function loadHistory() {
  const raw = safeReadStorage(STORAGE_KEYS.history);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          Array.isArray(item.tokens) &&
          item.tokens.length > 0 &&
          item.tokens.every(isValidToken) &&
          typeof item.expression === 'string' &&
          typeof item.resultFormatted === 'string' &&
          typeof item.resultValue === 'number' &&
          Number.isFinite(item.resultValue)
      )
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function createInitialState() {
  return {
    theme: loadValidTheme(),
    mode: loadValidMode(),
    angleMode: loadValidAngleMode(),
    isSecond: false,
    tokens: [],
    ans: loadFiniteNumber(STORAGE_KEYS.ans, 0),
    memory: loadFiniteNumber(STORAGE_KEYS.memory, 0),
    lastResult: null,
    error: null,
    justEvaluated: false,
    historyOpen: false,
    history: loadHistory(),
  };
}

export function persistTheme(theme) {
  safeWriteStorage(STORAGE_KEYS.theme, theme);
}

export function persistMode(mode) {
  safeWriteStorage(STORAGE_KEYS.mode, mode);
}

export function persistAngleMode(angleMode) {
  safeWriteStorage(STORAGE_KEYS.angleMode, angleMode);
}

export function persistMemory(memory) {
  const clean = Object.is(memory, -0) ? 0 : memory;
  safeWriteStorage(STORAGE_KEYS.memory, String(clean));
}

export function persistAns(ans) {
  const clean = Object.is(ans, -0) ? 0 : ans;
  safeWriteStorage(STORAGE_KEYS.ans, String(clean));
}

export function persistHistory(history) {
  try {
    safeWriteStorage(
      STORAGE_KEYS.history,
      JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    /* Ignore serialization errors */
  }
}

export function appendHistoryEntry(history, entry) {
  const nextEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tokens: entry.tokens.map((t) => ({ ...t })),
    expression: entry.expression,
    resultFormatted: entry.resultFormatted,
    resultValue: Object.is(entry.resultValue, -0) ? 0 : entry.resultValue,
    angleMode: entry.angleMode,
    timestamp: Date.now(),
  };
  return [nextEntry, ...history].slice(0, MAX_HISTORY_ITEMS);
}
