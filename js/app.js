/**
 * Application controller: connects UI events and keyboard shortcuts
 * to the pure token/math engine and persisted state.
 */

import {
  pushDigit,
  pushOperator,
  pushFunction,
  pushConstant,
  pushAns,
  pushParen,
  pushFactorial,
  toggleSign,
  backspace,
  formatTokens,
  countOpenParens,
} from './tokens.js';
import {
  evaluateTokens,
  evaluatePreview,
  formatNumber,
} from './engine.js';
import {
  createInitialState,
  persistTheme,
  persistMode,
  persistAngleMode,
  persistMemory,
  persistAns,
  persistHistory,
  appendHistoryEntry,
} from './state.js';
import { SCI_PAIR_CONFIG, getElements, renderApp } from './ui.js';

const COMPLETE_VALUE_TYPES = new Set([
  'number',
  'rparen',
  'const',
  'ans',
  'postfix',
]);

function insertNumberIntoTokens(tokens, num) {
  if (!Number.isFinite(num)) return tokens;
  const clean = Object.is(num, -0) ? 0 : num;
  const formatted = formatNumber(clean);

  // If previous token is a number literal, insert explicit multiplication
  // so recalling MR after "2" yields "2 × M" instead of concatenating digits.
  let next = tokens;
  const last = next[next.length - 1];
  if (last && last.type === 'number') {
    next = pushOperator(next, '*');
  }

  const pushPositiveDecimalDigits = (arr, decimalStr) => {
    let cur = arr;
    for (const ch of decimalStr) {
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        cur = pushDigit(cur, ch);
      }
    }
    return cur;
  };

  // Handle scientific notation (e.g. "1.5e+12" or "-2.3e-8") via public token API
  if (formatted.includes('e') || formatted.includes('E')) {
    const absStr = formatNumber(Math.abs(clean));
    const [mantissa, expRaw] = absStr.split(/[eE]/);
    const expNum = Number(expRaw);
    const needsParens =
      clean < 0 ||
      (next.length > 0 && COMPLETE_VALUE_TYPES.has(next[next.length - 1].type));

    if (needsParens) {
      next = pushParen(next, '(');
    }
    if (clean < 0) {
      next = pushOperator(next, '-');
    }
    next = pushPositiveDecimalDigits(next, mantissa);
    next = pushOperator(next, '*');
    next = pushFunction(next, 'pow10');
    if (expNum < 0) {
      next = pushOperator(next, '-');
    }
    next = pushPositiveDecimalDigits(next, String(Math.abs(expNum)));
    next = pushParen(next, ')'); // close pow10(
    if (needsParens) {
      next = pushParen(next, ')');
    }
    return next;
  }

  if (clean < 0) {
    const absStr = formatted.startsWith('-') ? formatted.slice(1) : formatted;
    const prev = next[next.length - 1];
    if (prev && COMPLETE_VALUE_TYPES.has(prev.type)) {
      next = pushParen(next, '(');
      next = pushOperator(next, '-');
      next = pushPositiveDecimalDigits(next, absStr);
      next = pushParen(next, ')');
      return next;
    }
    next = pushOperator(next, '-');
    return pushPositiveDecimalDigits(next, absStr);
  }

  return pushPositiveDecimalDigits(next, formatted);
}

function initApp() {
  const state = createInitialState();
  const els = getElements();

  function render() {
    const formattedExpression =
      state.tokens.length > 0 ? formatTokens(state.tokens) : '';
    const openParens = countOpenParens(state.tokens);
    const preview =
      !state.error && !state.justEvaluated && state.tokens.length > 0
        ? evaluatePreview(state.tokens, {
            angleMode: state.angleMode,
            ans: state.ans,
          })
        : null;

    renderApp(els, state, {
      formattedExpression,
      openParens,
      preview,
      formattedMemory: formatNumber(state.memory),
    });
  }

  function prepareForValueInput() {
    if (state.justEvaluated || state.error) {
      state.tokens = [];
      state.justEvaluated = false;
      state.error = null;
      state.lastResult = null;
    }
  }

  function prepareForOperatorInput() {
    if (state.error) {
      state.tokens = [];
      state.error = null;
      state.justEvaluated = false;
      state.lastResult = null;
      return;
    }
    if (state.justEvaluated) {
      state.tokens = pushAns([]);
      state.justEvaluated = false;
      state.lastResult = null;
    }
  }

  const actions = {
    digit(digit) {
      prepareForValueInput();
      state.tokens = pushDigit(state.tokens, digit);
      render();
    },

    op(op) {
      prepareForOperatorInput();
      state.tokens = pushOperator(state.tokens, op);
      render();
    },

    func(fn) {
      prepareForValueInput();
      state.tokens = pushFunction(state.tokens, fn);
      render();
    },

    const(name) {
      prepareForValueInput();
      state.tokens = pushConstant(state.tokens, name);
      render();
    },

    ans() {
      prepareForValueInput();
      state.tokens = pushAns(state.tokens);
      render();
    },

    paren(kind) {
      if (kind === '(') {
        prepareForValueInput();
      } else if (kind === 'auto') {
        if (state.justEvaluated || state.error) {
          prepareForValueInput();
        }
      } else if (state.error) {
        prepareForValueInput();
      } else if (state.justEvaluated) {
        state.justEvaluated = false;
        state.lastResult = null;
      }
      state.tokens = pushParen(state.tokens, kind);
      render();
    },

    factorial() {
      prepareForOperatorInput();
      state.tokens = pushFactorial(state.tokens);
      render();
    },

    square() {
      prepareForOperatorInput();
      const withPow = pushOperator(state.tokens, '^');
      if (
        withPow.length > state.tokens.length &&
        withPow[withPow.length - 1].type === 'op' &&
        withPow[withPow.length - 1].value === '^'
      ) {
        state.tokens = pushDigit(withPow, '2');
      }
      render();
    },

    sign() {
      prepareForOperatorInput();
      state.tokens = toggleSign(state.tokens);
      render();
    },

    backspace() {
      if (state.error) {
        state.error = null;
        render();
        return;
      }
      state.justEvaluated = false;
      state.lastResult = null;
      state.tokens = backspace(state.tokens);
      render();
    },

    clear() {
      state.tokens = [];
      state.justEvaluated = false;
      state.lastResult = null;
      state.error = null;
      render();
    },

    equals() {
      if (state.tokens.length === 0) return;
      const result = evaluateTokens(state.tokens, {
        angleMode: state.angleMode,
        ans: state.ans,
      });

      if (result.ok) {
        const cleanVal = Object.is(result.value, -0) ? 0 : result.value;
        const expression = formatTokens(state.tokens);
        state.ans = cleanVal;
        state.lastResult = { value: cleanVal, formatted: result.formatted };
        state.error = null;
        state.justEvaluated = true;
        state.history = appendHistoryEntry(state.history, {
          tokens: state.tokens,
          expression,
          resultFormatted: result.formatted,
          resultValue: cleanVal,
          angleMode: state.angleMode,
        });
        persistAns(state.ans);
        persistHistory(state.history);
      } else {
        state.error = { code: result.code, error: result.error };
        state.lastResult = null;
        state.justEvaluated = false;
      }
      render();
    },

    toggleTheme() {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      persistTheme(state.theme);
      render();
    },

    setMode(mode) {
      if (mode !== 'normal' && mode !== 'scientific') return;
      if (state.mode === mode) return;
      state.mode = mode;
      persistMode(mode);
      render();
    },

    toggleAngleMode() {
      state.angleMode = state.angleMode === 'DEG' ? 'RAD' : 'DEG';
      persistAngleMode(state.angleMode);
      render();
    },

    toggleSecond() {
      state.isSecond = !state.isSecond;
      render();
    },

    mc() {
      state.memory = 0;
      persistMemory(state.memory);
      render();
    },

    mr() {
      prepareForValueInput();
      state.tokens = insertNumberIntoTokens(state.tokens, state.memory);
      render();
    },

    memoryAdjust(sign) {
      if (state.error) return;
      let val = 0;
      if (state.justEvaluated && state.lastResult) {
        val = state.lastResult.value;
      } else if (state.tokens.length > 0) {
        const res = evaluateTokens(state.tokens, {
          angleMode: state.angleMode,
          ans: state.ans,
        });
        if (!res.ok) {
          state.error = { code: res.code, error: res.error };
          render();
          return;
        }
        val = res.value;
      }

      const raw = state.memory + sign * val;
      if (!Number.isFinite(raw)) {
        state.error = { code: 'OVERFLOW', error: 'Overflow' };
        render();
        return;
      }
      const cleaned = Math.abs(raw) < 1e-15 ? 0 : Number(raw.toPrecision(12));
      state.memory = Object.is(cleaned, -0) ? 0 : cleaned;
      persistMemory(state.memory);
      render();
    },

    setHistoryOpen(open) {
      state.historyOpen = open;
      render();
    },

    clearHistory() {
      state.history = [];
      persistHistory(state.history);
      render();
    },

    loadHistoryEntry(id) {
      const entry = state.history.find((item) => item.id === id);
      if (!entry) return;
      state.tokens = entry.tokens.map((t) => ({ ...t }));
      if (entry.angleMode === 'DEG' || entry.angleMode === 'RAD') {
        state.angleMode = entry.angleMode;
        persistAngleMode(state.angleMode);
      }
      state.justEvaluated = false;
      state.lastResult = null;
      state.error = null;
      state.historyOpen = false;
      render();
    },

    insertHistoryResult(id) {
      const entry = state.history.find((item) => item.id === id);
      if (!entry) return;
      prepareForValueInput();
      state.tokens = insertNumberIntoTokens(state.tokens, entry.resultValue);
      state.historyOpen = false;
      render();
    },
  };

  function handleKeypadClick(event) {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const { action, value, pair } = btn.dataset;

    switch (action) {
      case 'digit':
        actions.digit(value);
        break;
      case 'op':
        actions.op(value);
        break;
      case 'func':
        actions.func(value);
        break;
      case 'const':
        actions.const(value);
        break;
      case 'ans':
        actions.ans();
        break;
      case 'paren':
        actions.paren(value);
        break;
      case 'factorial':
        actions.factorial();
        break;
      case 'sign':
        actions.sign();
        break;
      case 'backspace':
        actions.backspace();
        break;
      case 'clear':
        actions.clear();
        break;
      case 'equals':
        actions.equals();
        break;
      case 'angle':
        actions.toggleAngleMode();
        break;
      case 'second':
        actions.toggleSecond();
        break;
      case 'mc':
        actions.mc();
        break;
      case 'mr':
        actions.mr();
        break;
      case 'm-plus':
        actions.memoryAdjust(1);
        break;
      case 'm-minus':
        actions.memoryAdjust(-1);
        break;
      case 'sci-pair': {
        const cfg = SCI_PAIR_CONFIG[pair];
        if (!cfg) break;
        const spec = state.isSecond ? cfg.secondary : cfg.primary;
        if (spec.kind === 'square') {
          actions.square();
        } else {
          actions.func(spec.value);
        }
        break;
      }
      default:
        break;
    }
  }

  // Event listeners
  els.keypadNormal.addEventListener('click', handleKeypadClick);
  els.keypadSci.addEventListener('click', handleKeypadClick);

  for (const btn of els.modeButtons) {
    btn.addEventListener('click', () => {
      actions.setMode(btn.dataset.modeBtn);
    });
  }

  els.themeToggle.addEventListener('click', actions.toggleTheme);
  els.angleChip.addEventListener('click', actions.toggleAngleMode);

  els.historyToggle.addEventListener('click', () => {
    actions.setHistoryOpen(!state.historyOpen);
  });
  els.historyClose.addEventListener('click', () => {
    actions.setHistoryOpen(false);
  });
  els.drawerBackdrop.addEventListener('click', () => {
    actions.setHistoryOpen(false);
  });
  els.historyClear.addEventListener('click', actions.clearHistory);

  els.historyList.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-history-action]');
    if (!btn) return;
    const { historyAction, historyId } = btn.dataset;
    if (historyAction === 'load') {
      actions.loadHistoryEntry(historyId);
    } else if (historyAction === 'insert') {
      actions.insertHistoryResult(historyId);
    }
  });

  // Physical Keyboard Shortcuts
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const { key, shiftKey } = event;

    if (key >= '0' && key <= '9') {
      event.preventDefault();
      actions.digit(key);
      return;
    }

    switch (key) {
      case '.':
        event.preventDefault();
        actions.digit('.');
        break;
      case '+':
      case '-':
      case '*':
      case '/':
      case '^':
      case '%':
        event.preventDefault();
        actions.op(key);
        break;
      case '(':
      case ')':
        event.preventDefault();
        actions.paren(key);
        break;
      case '!':
        event.preventDefault();
        actions.factorial();
        break;
      case 'Enter':
      case '=':
        event.preventDefault();
        actions.equals();
        break;
      case 'Backspace':
        event.preventDefault();
        actions.backspace();
        break;
      case 'Escape':
        event.preventDefault();
        if (state.historyOpen) {
          actions.setHistoryOpen(false);
        } else {
          actions.clear();
        }
        break;
      case 'p':
      case 'P':
        event.preventDefault();
        actions.const('PI');
        break;
      case 'e':
      case 'E':
        event.preventDefault();
        actions.const('E');
        break;
      case 's':
      case 'S':
        event.preventDefault();
        actions.func(state.isSecond || shiftKey ? 'asin' : 'sin');
        break;
      case 'c':
      case 'C':
        event.preventDefault();
        actions.func(state.isSecond || shiftKey ? 'acos' : 'cos');
        break;
      case 't':
      case 'T':
        event.preventDefault();
        actions.func(state.isSecond || shiftKey ? 'atan' : 'tan');
        break;
      case 'l':
      case 'L':
        event.preventDefault();
        if (shiftKey) {
          actions.func('ln');
        } else {
          actions.func(state.isSecond ? 'pow10' : 'log');
        }
        break;
      case 'r':
      case 'R':
        event.preventDefault();
        actions.func('sqrt');
        break;
      default:
        break;
    }
  });

  render();
}

initApp();
