(function (global) {
  'use strict';

  function normalizeVarName(name) {
    return String(name || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '_');
  }

  function formatBRL(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 'R$ 0,00';
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function formatNumber(value, decimals = 2) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '0';
    const isInt = Math.abs(num - Math.round(num)) < 1e-9;
    return num.toLocaleString('pt-BR', {
      minimumFractionDigits: isInt ? 0 : Math.min(2, decimals),
      maximumFractionDigits: decimals
    });
  }

  // Preprocess Brazilian numbers & operators before tokenizing
  function preprocessExpression(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (s.startsWith('=')) s = s.slice(1).trim();

    // Replace unicode math symbols
    s = s.replace(/[×✕]/g, '*').replace(/[÷]/g, '/').replace(/[−–]/g, '-');

    // Strip currency prefix R$
    s = s.replace(/R\$\s*/gi, '');

    // Convert Brazilian thousand-formatted numbers like 1.250,50 or 12.000 -> 1250.50 or 12000
    s = s.replace(/\b\d{1,3}(?:\.\d{3})+(?:,\d+)?\b/g, (match) => {
      return match.replace(/\./g, '').replace(',', '.');
    });

    // Convert decimal commas without space after comma (e.g. 12,50 -> 12.50)
    s = s.replace(/(\d),(\d)/g, '$1.$2');

    // Convert semicolon argument separators to comma
    s = s.replace(/;/g, ',');

    return s;
  }

  function tokenize(expr) {
    const tokens = [];
    let i = 0;
    const len = expr.length;

    while (i < len) {
      const ch = expr[i];

      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // Number literal
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        let dots = 0;
        while (i < len && /[0-9.]/.test(expr[i])) {
          if (expr[i] === '.') dots++;
          numStr += expr[i];
          i++;
        }
        if (dots > 1 || numStr === '.') {
          throw new Error('Número inválido');
        }
        tokens.push({ type: 'NUMBER', value: parseFloat(numStr) });
        continue;
      }

      // Identifier (function or variable, supports letters, accents, _, @)
      if (/[a-zA-ZÀ-ÿ_@]/.test(ch)) {
        let id = '';
        while (i < len && /[a-zA-ZÀ-ÿ0-9_@]/.test(expr[i])) {
          id += expr[i];
          i++;
        }
        tokens.push({ type: 'IDENT', value: id });
        continue;
      }

      // Operators and punctuation
      if ('+-*/^%(),'.includes(ch)) {
        if (ch === '(') tokens.push({ type: 'LPAREN', value: '(' });
        else if (ch === ')') tokens.push({ type: 'RPAREN', value: ')' });
        else if (ch === ',') tokens.push({ type: 'COMMA', value: ',' });
        else tokens.push({ type: 'OP', value: ch });
        i++;
        continue;
      }

      throw new Error(`Caractere não reconhecido: "${ch}"`);
    }

    return tokens;
  }

  const FUNCTIONS = {
    soma: (...args) => args.reduce((a, b) => a + b, 0),
    sum: (...args) => args.reduce((a, b) => a + b, 0),
    media: (...args) => (args.length ? args.reduce((a, b) => a + b, 0) / args.length : 0),
    avg: (...args) => (args.length ? args.reduce((a, b) => a + b, 0) / args.length : 0),
    min: (...args) => (args.length ? Math.min(...args) : 0),
    max: (...args) => (args.length ? Math.max(...args) : 0),
    abs: (x = 0) => Math.abs(x),
    raiz: (x = 0) => {
      if (x < 0) throw new Error('Raiz de número negativo');
      return Math.sqrt(x);
    },
    sqrt: (x = 0) => {
      if (x < 0) throw new Error('Raiz de número negativo');
      return Math.sqrt(x);
    },
    arred: (x = 0, casas = 2) => {
      const f = Math.pow(10, Math.max(0, Math.round(casas)));
      return Math.round(x * f) / f;
    },
    desconto: (valor = 0, pct = 0) => valor * (1 - pct / 100),
    acrescimo: (valor = 0, pct = 0) => valor * (1 + pct / 100),
    parcela: (valor = 0, n = 1, taxaMensalPct = 0) => {
      const parcelas = Math.max(1, Math.round(n));
      if (!taxaMensalPct) return valor / parcelas;
      const i = taxaMensalPct / 100;
      const factor = Math.pow(1 + i, parcelas);
      return (valor * i * factor) / (factor - 1);
    },
    juros: (valor = 0, taxaMensalPct = 0, meses = 1) => {
      return valor * Math.pow(1 + taxaMensalPct / 100, meses);
    }
  };

  function evaluate(rawExpr, variables = {}) {
    const clean = preprocessExpression(rawExpr);
    if (!clean) return { ok: true, value: 0, empty: true };

    // Build normalized variable lookup
    const varMap = Object.create(null);
    for (const [k, v] of Object.entries(variables || {})) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        varMap[normalizeVarName(k)] = v;
      }
    }

    try {
      const tokens = tokenize(clean);
      if (!tokens.length) return { ok: true, value: 0, empty: true };

      let pos = 0;
      const peek = () => tokens[pos];
      const consume = () => tokens[pos++];

      function parseExpression() {
        return parseAddSub();
      }

      function parseAddSub() {
        let left = parseMulDiv();
        while (peek() && peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
          const op = consume().value;
          const right = parseMulDiv();
          left = op === '+' ? left + right : left - right;
        }
        return left;
      }

      function parseMulDiv() {
        let left = parsePower();
        while (peek() && peek().type === 'OP' && (peek().value === '*' || peek().value === '/')) {
          const op = consume().value;
          const right = parsePower();
          if (op === '/') {
            if (right === 0) throw new Error('Divisão por zero');
            left = left / right;
          } else {
            left = left * right;
          }
        }
        return left;
      }

      function parsePower() {
        let base = parseUnary();
        if (peek() && peek().type === 'OP' && peek().value === '^') {
          consume();
          const exp = parsePower();
          base = Math.pow(base, exp);
        }
        return base;
      }

      function parseUnary() {
        if (peek() && peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
          const op = consume().value;
          const val = parseUnary();
          return op === '-' ? -val : val;
        }
        return parsePostfix();
      }

      function parsePostfix() {
        let val = parsePrimary();
        while (peek() && peek().type === 'OP' && peek().value === '%') {
          consume();
          val = val / 100;
        }
        return val;
      }

      function parsePrimary() {
        const tok = peek();
        if (!tok) throw new Error('Expressão incompleta');

        if (tok.type === 'NUMBER') {
          consume();
          return tok.value;
        }

        if (tok.type === 'LPAREN') {
          consume();
          const val = parseExpression();
          if (!peek() || peek().type !== 'RPAREN') {
            throw new Error('Faltou fechar parêntese ")"');
          }
          consume();
          return val;
        }

        if (tok.type === 'IDENT') {
          const name = consume().value;
          const norm = normalizeVarName(name);

          // Function call
          if (peek() && peek().type === 'LPAREN') {
            consume();
            const args = [];
            if (peek() && peek().type !== 'RPAREN') {
              args.push(parseExpression());
              while (peek() && peek().type === 'COMMA') {
                consume();
                args.push(parseExpression());
              }
            }
            if (!peek() || peek().type !== 'RPAREN') {
              throw new Error(`Faltou fechar parêntese em ${name}()`);
            }
            consume();
            const fn = FUNCTIONS[norm];
            if (!fn) throw new Error(`Função desconhecida: "${name}"`);
            return fn(...args);
          }

          // Variable lookup
          if (norm in varMap) {
            return varMap[norm];
          }
          // Try without leading @
          if (norm.startsWith('@') && norm.slice(1) in varMap) {
            return varMap[norm.slice(1)];
          }
          throw new Error(`Variável não definida: "${name}"`);
        }

        throw new Error('Sintaxe inválida');
      }

      const value = parseExpression();
      if (pos < tokens.length) {
        throw new Error('Expressão extra inesperada');
      }
      if (!Number.isFinite(value)) {
        throw new Error('Resultado indefinido');
      }
      return { ok: true, value, empty: false };
    } catch (err) {
      return { ok: false, error: err.message || 'Erro no cálculo', empty: false };
    }
  }

  /**
   * Evaluates a multi-line calculation notepad (each line may be "label = expr" or "expr").
   * Supports natural labels with spaces before "=" (e.g. "Troca de óleo = 280 + 90")
   * and referencing them later (e.g. "troca_de_oleo * 2" or "Troca de óleo" replaced smartly).
   */
  function evaluateLines(lines, extraVars = {}) {
    const scope = Object.assign(Object.create(null), extraVars);
    const labelMap = []; // { rawLabel, normKey }
    const results = [];
    let grandTotal = 0;

    for (const rawLine of lines) {
      const line = String(rawLine || '').trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) {
        results.push({ raw: rawLine, empty: true, isComment: line.startsWith('#') || line.startsWith('//') });
        continue;
      }

      let label = null;
      let expr = line;

      const eqIndex = line.indexOf('=');
      if (eqIndex > 0) {
        label = line.slice(0, eqIndex).trim();
        expr = line.slice(eqIndex + 1).trim();
      }

      // Replace multi-word variable labels defined earlier with their normalized identifier
      let preparedExpr = expr;
      if (labelMap.length) {
        const sorted = [...labelMap].sort((a, b) => b.rawLabel.length - a.rawLabel.length);
        for (const item of sorted) {
          if (!item.rawLabel) continue;
          const escaped = item.rawLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const rx = new RegExp(`(?<![a-zA-ZÀ-ÿ0-9_])${escaped}(?![a-zA-ZÀ-ÿ0-9_])`, 'gi');
          preparedExpr = preparedExpr.replace(rx, item.normKey);
        }
      }

      const res = evaluate(preparedExpr, scope);
      if (res.ok && !res.empty) {
        if (label) {
          const normKey = normalizeVarName(label);
          scope[normKey] = res.value;
          if (!labelMap.some((m) => m.normKey === normKey)) {
            labelMap.push({ rawLabel: label, normKey });
          }
        }
        grandTotal += res.value;
      }

      results.push({
        raw: rawLine,
        label,
        expr,
        ...res
      });
    }

    return { lines: results, scope, grandTotal };
  }

  function parseFlexibleNumber(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    const s = String(val || '').trim();
    if (!s) return 0;
    const res = evaluate(s);
    return res.ok ? res.value : 0;
  }

  global.ThoughtsCalc = {
    evaluate,
    evaluateLines,
    formatBRL,
    formatNumber,
    normalizeVarName,
    parseFlexibleNumber
  };
})(window);
