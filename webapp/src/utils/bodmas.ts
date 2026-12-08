export interface BodmasResult {
  value: number | null;
  error: string | null;
  isExpression: boolean;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expr: string): { tokens?: Token[]; error?: string } {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        if (expr[i] === '.') dotCount++;
        numStr += expr[i];
        i++;
      }
      if (dotCount > 1 || numStr === '.') {
        return { error: 'Invalid number format' };
      }
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        return { error: 'Invalid number' };
      }
      tokens.push({ type: 'num', value: num });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    return { error: `Unsupported character "${ch}"` };
  }

  return { tokens };
}

/**
 * Safely evaluates a mathematical expression following BODMAS/PEMDAS precedence
 * without using eval() or Function(). Never throws on malformed input.
 */
export function evaluateBodmasExpression(raw: string, maxAllowed: number): BodmasResult {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { value: null, error: null, isExpression: false };
  }

  const isExpression = /[+\-*/()]/.test(trimmed);
  const { tokens, error: tokError } = tokenize(trimmed);
  if (tokError || !tokens) {
    return { value: null, error: tokError || 'Invalid expression', isExpression };
  }

  if (tokens.length === 0) {
    return { value: null, error: null, isExpression: false };
  }

  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  const parseExpression = (): { val?: number; error?: string } => {
    const leftRes = parseTerm();
    if (leftRes.error || leftRes.val === undefined) return leftRes;
    let val = leftRes.val;

    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const rightRes = parseTerm();
        if (rightRes.error || rightRes.val === undefined) return rightRes;
        val = t.value === '+' ? val + rightRes.val : val - rightRes.val;
      } else {
        break;
      }
    }
    return { val };
  };

  const parseTerm = (): { val?: number; error?: string } => {
    const leftRes = parseFactor();
    if (leftRes.error || leftRes.val === undefined) return leftRes;
    let val = leftRes.val;

    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '*' || t.value === '/')) {
        consume();
        const rightRes = parseFactor();
        if (rightRes.error || rightRes.val === undefined) return rightRes;
        if (t.value === '/') {
          if (rightRes.val === 0) return { error: 'Cannot divide by zero' };
          val = val / rightRes.val;
        } else {
          val = val * rightRes.val;
        }
      } else {
        break;
      }
    }
    return { val };
  };

  const parseFactor = (): { val?: number; error?: string } => {
    const t = peek();
    if (!t) {
      return { error: 'Incomplete expression' };
    }

    if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const inner = parseFactor();
      if (inner.error || inner.val === undefined) return inner;
      return { val: t.value === '-' ? -inner.val : inner.val };
    }

    if (t.type === 'lparen') {
      consume();
      if (peek()?.type === 'rparen') {
        return { error: 'Empty parentheses ()' };
      }
      const inner = parseExpression();
      if (inner.error || inner.val === undefined) return inner;
      if (peek()?.type !== 'rparen') {
        return { error: 'Unclosed "(" bracket' };
      }
      consume();
      return inner;
    }

    if (t.type === 'num') {
      consume();
      return { val: t.value };
    }

    if (t.type === 'rparen') {
      return { error: 'Unexpected ")" bracket' };
    }

    return { error: 'Invalid expression syntax' };
  };

  const parsed = parseExpression();
  if (parsed.error || parsed.val === undefined) {
    return { value: null, error: parsed.error || 'Invalid expression', isExpression };
  }

  if (pos < tokens.length) {
    const leftover = tokens[pos];
    if (leftover.type === 'rparen') {
      return { value: null, error: 'Unmatched ")" bracket', isExpression };
    }
    return { value: null, error: 'Unexpected token in expression', isExpression };
  }

  if (!Number.isFinite(parsed.val)) {
    return { value: null, error: 'Result is not a finite number', isExpression };
  }

  const rounded = Math.round(parsed.val * 100) / 100;
  if (rounded < 0) {
    return { value: null, error: 'Marks cannot be negative', isExpression };
  }
  if (rounded > maxAllowed) {
    return { value: null, error: `Cannot exceed ${maxAllowed} marks`, isExpression };
  }

  return { value: rounded, error: null, isExpression };
}
