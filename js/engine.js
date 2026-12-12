/**
 * Pure ES module math engine (zero DOM dependencies).
 * Pipeline: Token[] -> Shunting-Yard (toPostfix) -> RPN Stack Evaluator (evaluatePostfix).
 */

export class CalcError extends Error {
  /**
   * @param {'DIV_ZERO' | 'DOMAIN' | 'SYNTAX' | 'OVERFLOW'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'CalcError';
    this.code = code;
  }
}

const OP_PRECEDENCE = Object.freeze({
  '+': 1,
  '-': 1,
  '*': 2,
  '/': 2,
  '%': 2,
  neg: 3,
  '^': 4,
});

const RIGHT_ASSOC_OPS = new Set(['^', 'neg']);

function getPrecedence(token) {
  if (token.type === 'unary') return OP_PRECEDENCE.neg;
  if (token.type === 'op') return OP_PRECEDENCE[token.value] ?? 0;
  return 0;
}

function isRightAssoc(token) {
  if (token.type === 'unary') return true;
  return token.type === 'op' && RIGHT_ASSOC_OPS.has(token.value);
}

function cleanZero(n) {
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

function cleanPrecision(n) {
  if (!Number.isFinite(n)) return n;
  if (Object.is(n, -0) || n === 0) return 0;
  if (Number.isInteger(n)) return n;
  const cleaned = Number(n.toPrecision(14));
  return cleanZero(cleaned);
}

function addWithCancel(a, b) {
  const sum = a + b;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  if (scale > 0 && Math.abs(sum) <= 1e-14 * scale) return 0;
  return cleanZero(sum);
}

function subWithCancel(a, b) {
  const diff = a - b;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  if (scale > 0 && Math.abs(diff) <= 1e-14 * scale) return 0;
  return cleanZero(diff);
}

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function fromRadians(rad) {
  return (rad * 180) / Math.PI;
}

function factorial(n) {
  const val = cleanPrecision(n);
  if (val < 0 || !Number.isInteger(val)) {
    throw new CalcError('DOMAIN', 'Factorial requires a non-negative integer');
  }
  if (val > 170) {
    throw new CalcError('OVERFLOW', 'Result exceeds maximum limit');
  }
  let res = 1;
  for (let i = 2; i <= val; i += 1) {
    res *= i;
  }
  if (!Number.isFinite(res)) {
    throw new CalcError('OVERFLOW', 'Result exceeds maximum limit');
  }
  return res;
}

function evalSin(x, angleMode) {
  if (angleMode === 'DEG') {
    const norm = ((x % 360) + 360) % 360;
    if (norm === 0 || norm === 180) return 0;
    if (norm === 90) return 1;
    if (norm === 270) return -1;
    return cleanPrecision(Math.sin(toRadians(x)));
  }
  const res = Math.sin(x);
  if (Math.abs(x) >= 1 && Math.abs(res) < 1e-14) return 0;
  return cleanZero(res);
}

function evalCos(x, angleMode) {
  if (angleMode === 'DEG') {
    const norm = ((x % 360) + 360) % 360;
    if (norm === 90 || norm === 270) return 0;
    if (norm === 0) return 1;
    if (norm === 180) return -1;
    return cleanPrecision(Math.cos(toRadians(x)));
  }
  const res = Math.cos(x);
  if (Math.abs(x) >= 1 && Math.abs(res) < 1e-14) return 0;
  return cleanZero(res);
}

function evalTan(x, angleMode) {
  if (angleMode === 'DEG') {
    const norm = ((x % 180) + 180) % 180;
    if (Math.abs(norm - 90) < 1e-12) {
      throw new CalcError('DOMAIN', 'Tangent is undefined at 90° + 180°k');
    }
    if (norm === 0) return 0;
    if (norm === 45) return 1;
    if (norm === 135) return -1;
    return cleanPrecision(Math.tan(toRadians(x)));
  }
  if (Math.abs(Math.cos(x)) < 1e-12) {
    throw new CalcError('DOMAIN', 'Tangent is undefined at π/2 + πk');
  }
  const res = Math.tan(x);
  if (Math.abs(x) >= 1 && Math.abs(res) < 1e-14) return 0;
  return cleanZero(res);
}

/**
 * Convert an infix token stream into a postfix (RPN) queue using Shunting-Yard.
 * Precedence: func/postfix > '^' (right-assoc) > unary 'neg' (right-assoc) > '* / %' > '+ -'.
 * @param {Array} tokens
 * @param {{ autoClose?: boolean }} [options]
 * @returns {Array}
 */
export function toPostfix(tokens, { autoClose = true } = {}) {
  if (!Array.isArray(tokens) || tokens.length === 0) {
    throw new CalcError('SYNTAX', 'Empty expression');
  }

  const output = [];
  const opStack = [];
  let expectingOperand = true;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (!tok || typeof tok !== 'object') {
      throw new CalcError('SYNTAX', 'Invalid token');
    }

    if (expectingOperand) {
      if (tok.type === 'number') {
        const parsed = Number(tok.value);
        if (tok.value === '' || tok.value === '.' || !Number.isFinite(parsed)) {
          throw new CalcError('SYNTAX', `Invalid number: ${tok.value}`);
        }
        output.push(tok);
        expectingOperand = false;
      } else if (tok.type === 'const' || tok.type === 'ans') {
        output.push(tok);
        expectingOperand = false;
      } else if (tok.type === 'unary' && tok.value === 'neg') {
        // Prefix unary is pushed directly so preceding binary ops (like ^ in 2^-3) are not popped.
        opStack.push(tok);
      } else if (tok.type === 'lparen') {
        opStack.push(tok);
      } else if (tok.type === 'func') {
        const nextTok = tokens[i + 1];
        if (!nextTok || nextTok.type !== 'lparen') {
          throw new CalcError('SYNTAX', `Expected '(' after function ${tok.value}`);
        }
        opStack.push(tok);
        opStack.push(nextTok);
        i += 1;
      } else {
        throw new CalcError('SYNTAX', `Unexpected token: ${tok.type}`);
      }
      continue;
    }

    // !expectingOperand (previous token yielded a value)
    if (tok.type === 'postfix') {
      // Postfix '!' binds tighter than all prefix/infix operators outside parens.
      output.push(tok);
    } else if (tok.type === 'op') {
      const prec = getPrecedence(tok);
      const right = isRightAssoc(tok);
      while (opStack.length > 0) {
        const top = opStack[opStack.length - 1];
        if (top.type === 'lparen' || top.type === 'func') break;
        const topPrec = getPrecedence(top);
        if (topPrec > prec || (!right && topPrec === prec)) {
          output.push(opStack.pop());
        } else {
          break;
        }
      }
      opStack.push(tok);
      expectingOperand = true;
    } else if (tok.type === 'rparen') {
      let foundLeft = false;
      while (opStack.length > 0) {
        const top = opStack.pop();
        if (top.type === 'lparen') {
          foundLeft = true;
          break;
        }
        output.push(top);
      }
      if (!foundLeft) {
        throw new CalcError('SYNTAX', 'Mismatched parentheses');
      }
      if (opStack.length > 0 && opStack[opStack.length - 1].type === 'func') {
        output.push(opStack.pop());
      }
    } else {
      throw new CalcError('SYNTAX', `Unexpected token: ${tok.type}`);
    }
  }

  if (expectingOperand) {
    throw new CalcError('SYNTAX', 'Incomplete expression');
  }

  while (opStack.length > 0) {
    const top = opStack.pop();
    if (top.type === 'lparen') {
      if (!autoClose) {
        throw new CalcError('SYNTAX', 'Unclosed parenthesis');
      }
      if (opStack.length > 0 && opStack[opStack.length - 1].type === 'func') {
        output.push(opStack.pop());
      }
    } else {
      output.push(top);
    }
  }

  return output;
}

/**
 * Evaluate a postfix (RPN) token queue using a value stack.
 * @param {Array} postfix
 * @param {{ angleMode?: 'DEG' | 'RAD', ans?: number }} [options]
 * @returns {number}
 */
export function evaluatePostfix(postfix, { angleMode = 'DEG', ans = 0 } = {}) {
  if (!Array.isArray(postfix) || postfix.length === 0) {
    throw new CalcError('SYNTAX', 'Empty expression');
  }

  const mode = angleMode === 'RAD' ? 'RAD' : 'DEG';
  const stack = [];

  for (const tok of postfix) {
    switch (tok.type) {
      case 'number': {
        const val = Number(tok.value);
        if (!Number.isFinite(val)) {
          throw new CalcError('SYNTAX', `Invalid number: ${tok.value}`);
        }
        stack.push(cleanZero(val));
        break;
      }
      case 'const': {
        stack.push(tok.value === 'PI' ? Math.PI : Math.E);
        break;
      }
      case 'ans': {
        const val = Number(ans);
        if (!Number.isFinite(val)) {
          throw new CalcError('DOMAIN', 'Invalid Ans value');
        }
        stack.push(cleanZero(val));
        break;
      }
      case 'unary': {
        if (stack.length < 1) {
          throw new CalcError('SYNTAX', 'Missing operand for unary negation');
        }
        const a = stack.pop();
        stack.push(cleanZero(-a));
        break;
      }
      case 'postfix': {
        if (stack.length < 1) {
          throw new CalcError('SYNTAX', 'Missing operand for factorial');
        }
        const a = stack.pop();
        stack.push(factorial(a));
        break;
      }
      case 'op': {
        if (stack.length < 2) {
          throw new CalcError('SYNTAX', `Missing operands for operator ${tok.value}`);
        }
        const b = stack.pop();
        const a = stack.pop();
        let res;
        switch (tok.value) {
          case '+':
            res = addWithCancel(a, b);
            break;
          case '-':
            res = subWithCancel(a, b);
            break;
          case '*':
            res = cleanZero(a * b);
            break;
          case '/':
            if (b === 0) throw new CalcError('DIV_ZERO', 'Division by zero');
            res = cleanZero(a / b);
            break;
          case '%':
            if (b === 0) throw new CalcError('DIV_ZERO', 'Division by zero');
            res = cleanZero(a % b);
            break;
          case '^': {
            if (a === 0 && b < 0) {
              throw new CalcError('DIV_ZERO', 'Division by zero');
            }
            const cleanB = cleanPrecision(b);
            res = Math.pow(a, cleanB);
            if (Number.isNaN(res)) {
              throw new CalcError('DOMAIN', 'Invalid power domain');
            }
            break;
          }
          default:
            throw new CalcError('SYNTAX', `Unknown operator: ${tok.value}`);
        }
        if (!Number.isFinite(res)) {
          throw new CalcError('OVERFLOW', 'Result exceeds maximum limit');
        }
        stack.push(cleanZero(res));
        break;
      }
      case 'func': {
        if (stack.length < 1) {
          throw new CalcError('SYNTAX', `Missing argument for ${tok.value}`);
        }
        const a = stack.pop();
        let res;
        switch (tok.value) {
          case 'sin':
            res = evalSin(a, mode);
            break;
          case 'cos':
            res = evalCos(a, mode);
            break;
          case 'tan':
            res = evalTan(a, mode);
            break;
          case 'asin': {
            const clamped = cleanPrecision(a);
            if (clamped < -1 || clamped > 1) {
              throw new CalcError('DOMAIN', 'asin input must be in [-1, 1]');
            }
            res = Math.asin(clamped);
            if (mode === 'DEG') res = fromRadians(res);
            break;
          }
          case 'acos': {
            const clamped = cleanPrecision(a);
            if (clamped < -1 || clamped > 1) {
              throw new CalcError('DOMAIN', 'acos input must be in [-1, 1]');
            }
            res = Math.acos(clamped);
            if (mode === 'DEG') res = fromRadians(res);
            break;
          }
          case 'atan':
            res = Math.atan(a);
            if (mode === 'DEG') res = fromRadians(res);
            break;
          case 'log':
            if (a <= 0) throw new CalcError('DOMAIN', 'log input must be positive');
            res = Math.log10(a);
            break;
          case 'ln':
            if (a <= 0) throw new CalcError('DOMAIN', 'ln input must be positive');
            res = Math.log(a);
            break;
          case 'sqrt':
            if (a < 0) throw new CalcError('DOMAIN', 'Square root of negative number');
            res = Math.sqrt(a);
            break;
          case 'abs':
            res = Math.abs(a);
            break;
          case 'inv':
            if (a === 0) throw new CalcError('DIV_ZERO', 'Division by zero');
            res = 1 / a;
            break;
          case 'pow10':
            res = Math.pow(10, a);
            break;
          case 'exp':
            res = Math.exp(a);
            break;
          default:
            throw new CalcError('SYNTAX', `Unknown function: ${tok.value}`);
        }
        if (Number.isNaN(res)) {
          throw new CalcError('DOMAIN', 'Math domain error');
        }
        if (!Number.isFinite(res)) {
          throw new CalcError('OVERFLOW', 'Result exceeds maximum limit');
        }
        stack.push(cleanZero(res));
        break;
      }
      default:
        throw new CalcError('SYNTAX', `Unexpected postfix token: ${tok.type}`);
    }
  }

  if (stack.length !== 1) {
    throw new CalcError('SYNTAX', 'Malformed expression');
  }

  return cleanPrecision(stack[0]);
}

/**
 * Format a numeric result into a clean decimal or compact scientific notation string.
 * @param {number} num
 * @returns {string}
 */
export function formatNumber(num) {
  if (!Number.isFinite(num)) return String(num);
  const cleaned = cleanZero(Number.isInteger(num) ? num : Number(num.toPrecision(12)));
  if (cleaned === 0) return '0';

  const abs = Math.abs(cleaned);
  if (abs >= 1e12 || abs < 1e-6) {
    return cleaned
      .toExponential(10)
      .replace(/\.?0+(e[+-]\d+)$/, '$1');
  }

  return String(cleaned);
}

/**
 * Evaluate a token array cleanly, returning a structured result object.
 * @param {Array} tokens
 * @param {{ angleMode?: 'DEG' | 'RAD', ans?: number }} [options]
 * @returns {{ ok: true, value: number, formatted: string } | { ok: false, code: string, error: string }}
 */
export function evaluateTokens(tokens, { angleMode = 'DEG', ans = 0 } = {}) {
  try {
    const postfix = toPostfix(tokens, { autoClose: true });
    const value = evaluatePostfix(postfix, { angleMode, ans });
    return {
      ok: true,
      value,
      formatted: formatNumber(value),
    };
  } catch (err) {
    if (err instanceof CalcError) {
      return {
        ok: false,
        code: err.code,
        error: err.message,
      };
    }
    return {
      ok: false,
      code: 'SYNTAX',
      error: err?.message ?? 'Invalid expression',
    };
  }
}

/**
 * Evaluate a live preview while typing. Trims trailing incomplete operators, unary '-',
 * and empty '(' / 'func(' pairs. Returns null if empty, trivial, or invalid.
 * @param {Array} tokens
 * @param {{ angleMode?: 'DEG' | 'RAD', ans?: number }} [options]
 * @returns {{ ok: true, value: number, formatted: string } | null}
 */
export function evaluatePreview(tokens, { angleMode = 'DEG', ans = 0 } = {}) {
  if (!Array.isArray(tokens) || tokens.length === 0) return null;

  const trimmed = [...tokens];
  while (trimmed.length > 0) {
    const last = trimmed[trimmed.length - 1];
    if (last.type === 'op' || last.type === 'unary') {
      trimmed.pop();
    } else if (last.type === 'lparen') {
      trimmed.pop();
      if (trimmed.length > 0 && trimmed[trimmed.length - 1].type === 'func') {
        trimmed.pop();
      }
    } else {
      break;
    }
  }

  if (trimmed.length === 0) return null;

  const hasNonLiteral = trimmed.some(
    (t) =>
      t.type === 'op' ||
      t.type === 'func' ||
      t.type === 'postfix' ||
      t.type === 'const' ||
      t.type === 'ans',
  );
  if (!hasNonLiteral) return null;

  const res = evaluateTokens(trimmed, { angleMode, ans });
  return res.ok ? res : null;
}
