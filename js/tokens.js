/**
 * Pure immutable token stream builder and formatter for the calculator engine.
 * All tokens are plain JSON-serializable objects. Zero DOM dependencies.
 */

const COMPLETE_VALUE_TYPES = new Set([
  'number',
  'rparen',
  'const',
  'ans',
  'postfix',
]);

const VALID_OPS = new Set(['+', '-', '*', '/', '^', '%']);
const VALID_CONSTS = new Set(['PI', 'E']);
const VALID_FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'log',
  'ln',
  'sqrt',
  'abs',
  'inv',
  'pow10',
  'exp',
]);

const FUNC_DISPLAY = Object.freeze({
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  asin: 'sin⁻¹',
  acos: 'cos⁻¹',
  atan: 'tan⁻¹',
  log: 'log',
  ln: 'ln',
  sqrt: '√',
  abs: 'abs',
  inv: '1/',
  pow10: '10^',
  exp: 'e^',
});

const OP_DISPLAY = Object.freeze({
  '+': ' + ',
  '-': ' − ',
  '*': ' × ',
  '/': ' ÷ ',
  '%': ' % ',
  '^': '^',
});

function isCompleteValue(token) {
  return Boolean(token && COMPLETE_VALUE_TYPES.has(token.type));
}

function asArray(tokens) {
  return Array.isArray(tokens) ? tokens : [];
}

/**
 * Count the number of unclosed '(' tokens.
 * @param {Array} tokens
 * @returns {number}
 */
export function countOpenParens(tokens) {
  const list = asArray(tokens);
  let open = 0;
  for (const tok of list) {
    if (tok.type === 'lparen') open += 1;
    else if (tok.type === 'rparen' && open > 0) open -= 1;
  }
  return open;
}

/**
 * Push a digit ('0'-'9') or decimal point ('.') onto the token stream.
 * @param {Array} tokens
 * @param {string} digit
 * @returns {Array}
 */
export function pushDigit(tokens, digit) {
  const list = asArray(tokens);
  const d = String(digit);
  if (d !== '.' && !/^[0-9]$/.test(d)) {
    throw new RangeError(`Invalid digit: ${digit}`);
  }

  const last = list[list.length - 1];

  if (last && last.type === 'number') {
    if (d === '.') {
      if (last.value.includes('.')) {
        return [...list];
      }
      return [...list.slice(0, -1), { type: 'number', value: `${last.value}.` }];
    }
    const nextVal = last.value === '0' ? d : `${last.value}${d}`;
    return [...list.slice(0, -1), { type: 'number', value: nextVal }];
  }

  const next = [...list];
  if (last && (last.type === 'rparen' || last.type === 'const' || last.type === 'ans' || last.type === 'postfix')) {
    next.push({ type: 'op', value: '*' });
  }
  next.push({ type: 'number', value: d === '.' ? '0.' : d });
  return next;
}

/**
 * Push an arithmetic operator (+, -, *, /, ^, %).
 * Converts '-' to unary 'neg' at start or after lparen/op/unary.
 * @param {Array} tokens
 * @param {string} op
 * @returns {Array}
 */
export function pushOperator(tokens, op) {
  const list = asArray(tokens);
  if (!VALID_OPS.has(op)) {
    throw new RangeError(`Invalid operator: ${op}`);
  }

  const last = list[list.length - 1];

  if (op === '-') {
    if (!last || last.type === 'lparen' || last.type === 'op' || last.type === 'unary') {
      return [...list, { type: 'unary', value: 'neg' }];
    }
    return [...list, { type: 'op', value: '-' }];
  }

  if (!last || last.type === 'lparen' || last.type === 'unary') {
    return [...list];
  }

  if (last.type === 'op') {
    return [...list.slice(0, -1), { type: 'op', value: op }];
  }

  return [...list, { type: 'op', value: op }];
}

/**
 * Push a function token followed by '('. Inserts implicit '*' after a complete value.
 * @param {Array} tokens
 * @param {string} fn
 * @returns {Array}
 */
export function pushFunction(tokens, fn) {
  const list = asArray(tokens);
  if (!VALID_FUNCS.has(fn)) {
    throw new RangeError(`Invalid function: ${fn}`);
  }

  const next = [...list];
  const last = next[next.length - 1];
  if (isCompleteValue(last)) {
    next.push({ type: 'op', value: '*' });
  }
  next.push({ type: 'func', value: fn }, { type: 'lparen', value: '(' });
  return next;
}

/**
 * Push a mathematical constant ('PI' | 'E'). Inserts implicit '*' after a complete value.
 * @param {Array} tokens
 * @param {'PI' | 'E'} name
 * @returns {Array}
 */
export function pushConstant(tokens, name) {
  const list = asArray(tokens);
  if (!VALID_CONSTS.has(name)) {
    throw new RangeError(`Invalid constant: ${name}`);
  }

  const next = [...list];
  const last = next[next.length - 1];
  if (isCompleteValue(last)) {
    next.push({ type: 'op', value: '*' });
  }
  next.push({ type: 'const', value: name });
  return next;
}

/**
 * Push the previous-answer token ('ANS'). Inserts implicit '*' after a complete value.
 * @param {Array} tokens
 * @returns {Array}
 */
export function pushAns(tokens) {
  const list = asArray(tokens);
  const next = [...list];
  const last = next[next.length - 1];
  if (isCompleteValue(last)) {
    next.push({ type: 'op', value: '*' });
  }
  next.push({ type: 'ans', value: 'ANS' });
  return next;
}

/**
 * Push a parenthesis ('(' | ')' | 'auto').
 * @param {Array} tokens
 * @param {'(' | ')' | 'auto'} kind
 * @returns {Array}
 */
export function pushParen(tokens, kind = 'auto') {
  const list = asArray(tokens);
  const last = list[list.length - 1];
  const openCount = countOpenParens(list);

  if (kind === ')') {
    if (openCount > 0 && isCompleteValue(last)) {
      return [...list, { type: 'rparen', value: ')' }];
    }
    return [...list];
  }

  if (kind === '(') {
    const next = [...list];
    if (isCompleteValue(last)) {
      next.push({ type: 'op', value: '*' });
    }
    next.push({ type: 'lparen', value: '(' });
    return next;
  }

  if (kind === 'auto') {
    if (openCount > 0 && isCompleteValue(last)) {
      return [...list, { type: 'rparen', value: ')' }];
    }
    const next = [...list];
    if (isCompleteValue(last)) {
      next.push({ type: 'op', value: '*' });
    }
    next.push({ type: 'lparen', value: '(' });
    return next;
  }

  throw new RangeError(`Invalid paren kind: ${kind}`);
}

/**
 * Push postfix factorial ('!') after a complete value.
 * @param {Array} tokens
 * @returns {Array}
 */
export function pushFactorial(tokens) {
  const list = asArray(tokens);
  const last = list[list.length - 1];
  if (!isCompleteValue(last)) {
    return [...list];
  }
  return [...list, { type: 'postfix', value: '!' }];
}

/**
 * Toggle unary 'neg' on the active trailing number or term cleanly.
 * @param {Array} tokens
 * @returns {Array}
 */
export function toggleSign(tokens) {
  const list = asArray(tokens);
  if (list.length === 0) {
    return [{ type: 'unary', value: 'neg' }];
  }

  const last = list[list.length - 1];

  if (last.type === 'unary') {
    return list.slice(0, -1);
  }

  if (last.type === 'op' || last.type === 'lparen') {
    return [...list, { type: 'unary', value: 'neg' }];
  }

  if (!isCompleteValue(last)) {
    return [...list];
  }

  // Locate start index of the trailing term (including any postfix '!' and wrapped func(...) / (...))
  let termStart = list.length - 1;
  while (termStart > 0 && list[termStart].type === 'postfix') {
    termStart -= 1;
  }

  if (list[termStart].type === 'rparen') {
    let depth = 1;
    termStart -= 1;
    while (termStart >= 0 && depth > 0) {
      if (list[termStart].type === 'rparen') depth += 1;
      else if (list[termStart].type === 'lparen') depth -= 1;
      if (depth > 0) termStart -= 1;
    }
    if (termStart > 0 && list[termStart - 1].type === 'func') {
      termStart -= 1;
    }
  }

  if (termStart > 0 && list[termStart - 1].type === 'unary') {
    return [...list.slice(0, termStart - 1), ...list.slice(termStart)];
  }

  return [
    ...list.slice(0, termStart),
    { type: 'unary', value: 'neg' },
    ...list.slice(termStart),
  ];
}

/**
 * Smart backspace: trims 1 char from multi-char numbers, removes func + '(' together,
 * or removes the last token.
 * @param {Array} tokens
 * @returns {Array}
 */
export function backspace(tokens) {
  const list = asArray(tokens);
  if (list.length === 0) return [];

  const last = list[list.length - 1];

  if (last.type === 'number' && last.value.length > 1) {
    return [...list.slice(0, -1), { type: 'number', value: last.value.slice(0, -1) }];
  }

  if (last.type === 'lparen' && list.length >= 2 && list[list.length - 2].type === 'func') {
    return list.slice(0, -2);
  }

  return list.slice(0, -1);
}

/**
 * Format a token array into a human-readable math expression string.
 * @param {Array} tokens
 * @returns {string}
 */
export function formatTokens(tokens) {
  const list = asArray(tokens);
  let out = '';
  for (const tok of list) {
    switch (tok.type) {
      case 'number':
        out += tok.value;
        break;
      case 'const':
        out += tok.value === 'PI' ? 'π' : 'e';
        break;
      case 'ans':
        out += 'Ans';
        break;
      case 'op':
        out += OP_DISPLAY[tok.value] ?? tok.value;
        break;
      case 'unary':
        out += '-';
        break;
      case 'postfix':
        out += '!';
        break;
      case 'func':
        out += FUNC_DISPLAY[tok.value] ?? tok.value;
        break;
      case 'lparen':
        out += '(';
        break;
      case 'rparen':
        out += ')';
        break;
      default:
        break;
    }
  }
  return out;
}
