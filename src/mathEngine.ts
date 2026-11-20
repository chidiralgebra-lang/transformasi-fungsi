export function escapeHTML(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

const ALLOWED_FUNCS = new Set(['sin', 'cos', 'tan', 'abs', 'sqrt', 'log', 'ln', 'exp']);
const ALLOWED_CONSTS = new Set(['pi', 'e', 'x']);

function tokenizeMath(rawStr: string): Token[] {
  let s = String(rawStr || '').trim().toLowerCase();
  if (!s) throw new Error('Persamaan kosong');

  // Normalisasi simbol umum
  s = s
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/×/g, '*')
    .replace(/·/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([a-z0-9.]+)/g, 'sqrt($1)')
    .replace(/\|([^|]+)\|/g, 'abs($1)');

  const rawTokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') dotCount++;
        numStr += s[i++];
      }
      if (dotCount > 1 || numStr === '.') {
        throw new Error('Format angka tidak valid');
      }
      rawTokens.push({ type: 'num', value: parseFloat(numStr) });
      continue;
    }
    if (/[a-z]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-z]/.test(s[i])) {
        ident += s[i++];
      }
      if (!ALLOWED_FUNCS.has(ident) && !ALLOWED_CONSTS.has(ident)) {
        throw new Error('Gunakan variabel x dan fungsi standar (sin, cos, tan, abs, sqrt, log, ln, exp)');
      }
      rawTokens.push({ type: 'ident', value: ident });
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      rawTokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      rawTokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      rawTokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    throw new Error(`Karakter tidak dikenali: "${ch}"`);
  }

  // Sisipkan perkalian implisit: 2x -> 2*x, 2(x) -> 2*(x), x(x) -> x*(x), )x -> )*x, )( -> )*(, 2sin(x) -> 2*sin(x)
  const tokens: Token[] = [];
  for (let k = 0; k < rawTokens.length; k++) {
    const curr = rawTokens[k];
    if (k > 0) {
      const prev = rawTokens[k - 1];
      const prevIsVal =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && ALLOWED_CONSTS.has(prev.value));
      const currStartsVal =
        curr.type === 'num' ||
        curr.type === 'lparen' ||
        curr.type === 'ident';
      if (prevIsVal && currStartsVal) {
        tokens.push({ type: 'op', value: '*' });
      }
    }
    tokens.push(curr);
  }
  return tokens;
}

type EvalNode = (x: number) => number;

export function compileMathFunction(rawStr: string): EvalNode {
  const tokens = tokenizeMath(rawStr);
  let pos = 0;

  function peek(): Token | undefined {
    return tokens[pos];
  }
  function consume(): Token {
    return tokens[pos++];
  }

  // Grammar (standard math precedence where -x^2 = -(x^2)):
  // expr       := term (('+' | '-') term)*
  // term       := unary (('*' | '/') unary)*
  // unary      := ('+' | '-') unary | power
  // power      := primary ('^' unary)?
  // primary    := num | const | func '(' expr ')' | '(' expr ')'

  function parseExpr(): EvalNode {
    let left = parseTerm();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const right = parseTerm();
        const l = left;
        left = t.value === '+' ? (x) => l(x) + right(x) : (x) => l(x) - right(x);
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): EvalNode {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '*' || t.value === '/')) {
        consume();
        const right = parseUnary();
        const l = left;
        left = t.value === '*' ? (x) => l(x) * right(x) : (x) => l(x) / right(x);
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): EvalNode {
    const t = peek();
    if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const operand = parseUnary();
      return t.value === '-' ? (x) => -operand(x) : operand;
    }
    return parsePower();
  }

  function parsePower(): EvalNode {
    const base = parsePrimary();
    const t = peek();
    if (t && t.type === 'op' && t.value === '^') {
      consume();
      const exp = parseUnary();
      return (x) => Math.pow(base(x), exp(x));
    }
    return base;
  }

  function parsePrimary(): EvalNode {
    const t = peek();
    if (!t) throw new Error('Ekspresi tidak lengkap');

    if (t.type === 'num') {
      consume();
      const v = t.value;
      return () => v;
    }

    if (t.type === 'ident') {
      consume();
      if (t.value === 'x') return (x) => x;
      if (t.value === 'pi') return () => Math.PI;
      if (t.value === 'e') return () => Math.E;

      if (ALLOWED_FUNCS.has(t.value)) {
        const next = peek();
        if (!next || next.type !== 'lparen') {
          throw new Error(`Fungsi ${t.value} harus diikuti tanda kurung, contoh: ${t.value}(x)`);
        }
        consume(); // '('
        const arg = parseExpr();
        const close = peek();
        if (!close || close.type !== 'rparen') {
          throw new Error('Tanda kurung tutup ")" belum lengkap');
        }
        consume(); // ')'
        switch (t.value) {
          case 'sin': return (x) => Math.sin(arg(x));
          case 'cos': return (x) => Math.cos(arg(x));
          case 'tan': return (x) => Math.tan(arg(x));
          case 'abs': return (x) => Math.abs(arg(x));
          case 'sqrt': return (x) => Math.sqrt(arg(x));
          case 'log': return (x) => Math.log10(arg(x));
          case 'ln': return (x) => Math.log(arg(x));
          case 'exp': return (x) => Math.exp(arg(x));
        }
      }
    }

    if (t.type === 'lparen') {
      consume();
      const inner = parseExpr();
      const close = peek();
      if (!close || close.type !== 'rparen') {
        throw new Error('Tanda kurung tutup ")" tidak ditemukan');
      }
      consume();
      return inner;
    }

    throw new Error('Sintaks persamaan tidak valid');
  }

  const ast = parseExpr();
  if (pos < tokens.length) {
    throw new Error('Terdapat token berlebih pada persamaan');
  }

  // Sanity evaluation
  ast(1);
  return (x: number) => {
    try {
      return ast(x);
    } catch {
      return NaN;
    }
  };
}

export function buildMiniGraphSVG(
  origExpr: string,
  transExpr: string,
  caption = '',
  options: { range?: number; extraSvg?: string } = {}
): string {
  const w = 320;
  const h = 210;
  const range = options.range || 6;
  const cx = w / 2;
  const cy = h / 2;
  const sc = (h - 24) / (2 * range);
  const toX = (x: number) => cx + x * sc;
  const toY = (y: number) => cy - y * sc;

  const samplePath = (expr: string, color: string, dashed = false): string => {
    if (!expr) return '';
    let fn: EvalNode;
    try {
      fn = compileMathFunction(expr);
    } catch {
      return '';
    }
    let d = '';
    let penDown = false;
    let prevY: number | null = null;
    for (let i = -range * 1.4; i <= range * 1.4; i += 0.08) {
      const y = fn(i);
      if (!Number.isFinite(y) || Math.abs(y) > range * 1.6 || (prevY !== null && Math.abs(y - prevY) > range)) {
        penDown = false;
        prevY = null;
        continue;
      }
      const px = toX(i).toFixed(1);
      const py = toY(y).toFixed(1);
      d += penDown ? ` L${px},${py}` : ` M${px},${py}`;
      penDown = true;
      prevY = y;
    }
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" ${dashed ? 'stroke-dasharray="5,4"' : ''} stroke-linecap="round"/>`;
  };

  let grid = '';
  for (let i = -range; i <= range; i++) {
    if (i === 0) continue;
    const gx = toX(i);
    const gy = toY(i);
    grid += `<line x1="${gx}" y1="0" x2="${gx}" y2="${h}" stroke="#e2e8f0" stroke-width="1"/>`;
    grid += `<line x1="0" y1="${gy}" x2="${w}" y2="${gy}" stroke="#e2e8f0" stroke-width="1"/>`;
    if (i % 2 === 0) {
      grid += `<text x="${gx}" y="${cy + 12}" text-anchor="middle" fill="#94a3b8" font-size="9">${i}</text>`;
      grid += `<text x="${cx - 7}" y="${gy + 3}" text-anchor="end" fill="#94a3b8" font-size="9">${i}</text>`;
    }
  }

  const extraSvg = options.extraSvg || '';
  return `
    <div class="inline-flex flex-col items-center gap-1.5">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="bg-white rounded-xl border border-slate-200 max-w-full h-auto">
        ${grid}
        <line x1="0" y1="${cy}" x2="${w}" y2="${cy}" stroke="#475569" stroke-width="1.5"/>
        <line x1="${cx}" y1="0" x2="${cx}" y2="${h}" stroke="#475569" stroke-width="1.5"/>
        <text x="${w - 10}" y="${cy - 5}" fill="#475569" font-size="10" font-weight="700">X</text>
        <text x="${cx + 6}" y="12" fill="#475569" font-size="10" font-weight="700">Y</text>
        ${extraSvg}
        ${samplePath(origExpr, '#2563eb', false)}
        ${samplePath(transExpr, '#e11d48', false)}
      </svg>
      ${caption ? `<span class="text-[11px] font-semibold text-slate-600">${escapeHTML(caption)}</span>` : ''}
    </div>
  `;
}
