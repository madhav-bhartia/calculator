/**
 * Pure DOM rendering and UI synchronization for the calculator.
 */

export const SCI_PAIR_CONFIG = Object.freeze({
  sin: {
    primary: { label: 'sin', ariaLabel: 'Sine', kind: 'func', value: 'sin' },
    secondary: { label: 'sin⁻¹', ariaLabel: 'Inverse sine', kind: 'func', value: 'asin' },
  },
  cos: {
    primary: { label: 'cos', ariaLabel: 'Cosine', kind: 'func', value: 'cos' },
    secondary: { label: 'cos⁻¹', ariaLabel: 'Inverse cosine', kind: 'func', value: 'acos' },
  },
  tan: {
    primary: { label: 'tan', ariaLabel: 'Tangent', kind: 'func', value: 'tan' },
    secondary: { label: 'tan⁻¹', ariaLabel: 'Inverse tangent', kind: 'func', value: 'atan' },
  },
  log: {
    primary: { label: 'log', ariaLabel: 'Base 10 logarithm', kind: 'func', value: 'log' },
    secondary: { label: '10ˣ', ariaLabel: '10 to the power of x', kind: 'func', value: 'pow10' },
  },
  ln: {
    primary: { label: 'ln', ariaLabel: 'Natural logarithm', kind: 'func', value: 'ln' },
    secondary: { label: 'eˣ', ariaLabel: 'e to the power of x', kind: 'func', value: 'exp' },
  },
  sq: {
    primary: { label: 'x²', ariaLabel: 'Square', kind: 'square', value: '2' },
    secondary: { label: '√', ariaLabel: 'Square root', kind: 'func', value: 'sqrt' },
  },
});

export function getElements() {
  return {
    root: document.documentElement,
    modeButtons: Array.from(document.querySelectorAll('[data-mode-btn]')),
    angleChip: document.getElementById('angle-chip'),
    memoryBadge: document.getElementById('memory-badge'),
    themeToggle: document.getElementById('theme-toggle'),
    historyToggle: document.getElementById('history-toggle'),
    displayExpr: document.getElementById('display-expr'),
    exprTokens: document.getElementById('expr-tokens'),
    exprGhost: document.getElementById('expr-ghost'),
    displayMain: document.getElementById('display-main'),
    keypadSci: document.getElementById('keypad-sci'),
    keypadNormal: document.getElementById('keypad-normal'),
    sciAngleBtn: document.getElementById('sci-angle-btn'),
    sciSecondBtn: document.getElementById('sci-second-btn'),
    sciPairButtons: Array.from(document.querySelectorAll('[data-action="sci-pair"]')),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    historyDrawer: document.getElementById('history-drawer'),
    historyClose: document.getElementById('history-close'),
    historyClear: document.getElementById('history-clear'),
    historyEmpty: document.getElementById('history-empty'),
    historyList: document.getElementById('history-list'),
  };
}

function renderHistoryList(els, history) {
  els.historyList.textContent = '';
  const hasEntries = history.length > 0;
  els.historyEmpty.hidden = hasEntries;
  els.historyClear.disabled = !hasEntries;

  if (!hasEntries) return;

  const fragment = document.createDocumentFragment();
  for (const entry of history) {
    const li = document.createElement('li');
    li.className = 'history-item';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'history-load-btn';
    loadBtn.dataset.historyAction = 'load';
    loadBtn.dataset.historyId = entry.id;
    loadBtn.setAttribute(
      'aria-label',
      `Reload expression ${entry.expression} equals ${entry.resultFormatted}`
    );

    const exprSpan = document.createElement('span');
    exprSpan.className = 'history-expr';
    exprSpan.textContent = `${entry.expression} =`;

    const resSpan = document.createElement('span');
    resSpan.className = 'history-res';
    resSpan.textContent = entry.resultFormatted;

    loadBtn.appendChild(exprSpan);
    loadBtn.appendChild(resSpan);

    const insertBtn = document.createElement('button');
    insertBtn.type = 'button';
    insertBtn.className = 'history-insert-btn';
    insertBtn.dataset.historyAction = 'insert';
    insertBtn.dataset.historyId = entry.id;
    insertBtn.textContent = 'Ans';
    insertBtn.title = `Insert ${entry.resultFormatted}`;
    insertBtn.setAttribute('aria-label', `Insert result ${entry.resultFormatted}`);

    li.appendChild(loadBtn);
    li.appendChild(insertBtn);
    fragment.appendChild(li);
  }

  els.historyList.appendChild(fragment);
}

export function renderApp(els, state, derived) {
  // Theme & Mode attributes on <html>
  els.root.setAttribute('data-theme', state.theme);
  els.root.setAttribute('data-mode', state.mode);

  // Edge mode switcher buttons
  for (const btn of els.modeButtons) {
    const active = btn.dataset.modeBtn === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  // Theme toggle accessibility
  const isLight = state.theme === 'light';
  els.themeToggle.setAttribute(
    'aria-label',
    isLight ? 'Switch to dark theme' : 'Switch to light theme'
  );
  els.themeToggle.setAttribute('aria-pressed', String(isLight));

  // Status chips
  const isSci = state.mode === 'scientific';
  els.angleChip.hidden = !isSci;
  els.angleChip.textContent = state.angleMode;
  els.sciAngleBtn.textContent = state.angleMode;

  const hasMemory = state.memory !== 0;
  els.memoryBadge.hidden = !hasMemory;
  if (hasMemory) {
    els.memoryBadge.title = `Memory: ${derived.formattedMemory}`;
  } else {
    els.memoryBadge.removeAttribute('title');
  }

  // 2nd toggle & Scientific pair labels
  els.sciSecondBtn.classList.toggle('is-active', state.isSecond);
  els.sciSecondBtn.setAttribute('aria-pressed', String(state.isSecond));

  for (const btn of els.sciPairButtons) {
    const pair = SCI_PAIR_CONFIG[btn.dataset.pair];
    if (!pair) continue;
    const activeSpec = state.isSecond ? pair.secondary : pair.primary;
    btn.textContent = activeSpec.label;
    btn.setAttribute('aria-label', activeSpec.ariaLabel);
  }

  // Display expression + ghost closing parens
  els.exprTokens.textContent = derived.formattedExpression;
  els.exprGhost.textContent =
    derived.openParens > 0 ? ')'.repeat(derived.openParens) : '';
  els.displayExpr.classList.toggle(
    'is-active',
    !state.justEvaluated && state.tokens.length > 0
  );
  els.displayExpr.scrollLeft = els.displayExpr.scrollWidth;

  // Main display line (Error -> Committed Result -> Live Preview -> Default '0')
  els.displayMain.classList.remove('is-error', 'is-preview');
  if (state.error) {
    els.displayMain.classList.add('is-error');
    els.displayMain.textContent = state.error.error;
  } else if (state.justEvaluated && state.lastResult) {
    els.displayMain.textContent = state.lastResult.formatted;
  } else if (derived.preview && derived.preview.ok) {
    els.displayMain.classList.add('is-preview');
    els.displayMain.textContent = derived.preview.formatted;
  } else {
    els.displayMain.textContent = state.tokens.length === 0 ? '0' : '';
  }

  // History drawer
  els.historyToggle.setAttribute('aria-expanded', String(state.historyOpen));
  els.historyDrawer.setAttribute('aria-hidden', String(!state.historyOpen));
  els.historyDrawer.classList.toggle('is-open', state.historyOpen);
  els.drawerBackdrop.hidden = !state.historyOpen;
  els.drawerBackdrop.classList.toggle('is-open', state.historyOpen);

  renderHistoryList(els, state.history);
}
