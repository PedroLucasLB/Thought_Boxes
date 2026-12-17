(function (global) {
  'use strict';

  const STORAGE_KEY = 'thoughts_boxes_app_v1';

  const BOX_COLORS = {
    blue: { label: 'Azul', hex: '#2563eb', soft: 'rgba(37, 99, 235, 0.11)', border: 'rgba(37, 99, 235, 0.28)' },
    emerald: { label: 'Esmeralda', hex: '#059669', soft: 'rgba(5, 150, 105, 0.11)', border: 'rgba(5, 150, 105, 0.28)' },
    violet: { label: 'Violeta', hex: '#7c3aed', soft: 'rgba(124, 58, 237, 0.11)', border: 'rgba(124, 58, 237, 0.28)' },
    amber: { label: 'Âmbar', hex: '#d97706', soft: 'rgba(217, 119, 6, 0.12)', border: 'rgba(217, 119, 6, 0.28)' },
    rose: { label: 'Coral', hex: '#e11d48', soft: 'rgba(225, 29, 72, 0.10)', border: 'rgba(225, 29, 72, 0.28)' },
    cyan: { label: 'Ciano', hex: '#0891b2', soft: 'rgba(8, 145, 178, 0.11)', border: 'rgba(8, 145, 178, 0.28)' },
    orange: { label: 'Laranja', hex: '#ea580c', soft: 'rgba(234, 88, 12, 0.11)', border: 'rgba(234, 88, 12, 0.28)' },
    slate: { label: 'Neutro', hex: '#475569', soft: 'rgba(71, 85, 105, 0.10)', border: 'rgba(71, 85, 105, 0.26)' }
  };

  const ICON_PRESETS = [
    '📦', '🚗', '🚙', '🏍️', '🏠', '🔑', '🎮', '🥽', '📈', '💰',
    '📚', '💡', '🛠️', '✈️', '🏋️', '🎵', '💻', '🛒', '🧾', '❤️',
    '🌿', '🎯', '📌', '🧠'
  ];

  const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function isUuid(val) {
    return typeof val === 'string' && UUID_RX.test(val);
  }

  function shortId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function uid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function ensureUuidIds(data) {
    if (!data || !Array.isArray(data.boxes)) return data;
    const idMap = new Map();
    const mapId = (oldId) => {
      if (!oldId) return null;
      if (isUuid(oldId)) return oldId;
      if (!idMap.has(oldId)) idMap.set(oldId, uid());
      return idMap.get(oldId);
    };

    data.boxes.forEach((b) => { b.id = mapId(b.id); });
    data.boxes.forEach((b) => {
      b.parentId = b.parentId ? mapId(b.parentId) : null;
      (b.blocks || []).forEach((blk) => { blk.id = mapId(blk.id); });
    });
    (data.fixedDebts || []).forEach((d) => {
      d.id = mapId(d.id);
      d.boxId = d.boxId ? mapId(d.boxId) : null;
    });
    (data.transactions || []).forEach((t) => {
      t.id = mapId(t.id);
      t.boxId = t.boxId ? mapId(t.boxId) : null;
      if (t.sourceDebtId) t.sourceDebtId = mapId(t.sourceDebtId);
    });
    (data.optionalPlans || []).forEach((p) => {
      p.id = mapId(p.id);
      p.boxId = p.boxId ? mapId(p.boxId) : null;
    });
    if (data.activeBoxId) data.activeBoxId = mapId(data.activeBoxId);
    if (data.mindmapRootId) data.mindmapRootId = mapId(data.mindmapRootId);
    return data;
  }

  function todayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  const ISO_DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
  const BLOCK_TYPES = new Set(['text', 'calc', 'table', 'checklist']);
  const COL_KINDS = new Set(['text', 'number', 'currency', 'formula']);
  const RECURRENCES = new Set(['once', 'monthly', 'installment']);
  const PRIORITIES = new Set(['high', 'medium', 'low']);
  const PLAN_STATUSES = new Set(['considering', 'approved', 'discarded']);
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function sanitizeDate(val, fallback = '') {
    const s = String(val || '').trim();
    return ISO_DATE_RX.test(s) ? s : fallback;
  }

  function sanitizeStr(val, maxLen = 5000) {
    if (val === null || val === undefined) return '';
    return String(val).slice(0, maxLen);
  }

  function sanitizeAmount(val) {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function sanitizeBlock(rawBlk) {
    if (!rawBlk || typeof rawBlk !== 'object') return null;
    const type = BLOCK_TYPES.has(rawBlk.type) ? rawBlk.type : 'text';
    const base = {
      id: typeof rawBlk.id === 'string' && rawBlk.id ? rawBlk.id : uid(),
      type,
      title: sanitizeStr(rawBlk.title, 200)
    };
    if (type === 'text') {
      base.content = sanitizeStr(rawBlk.content, 50000);
    } else if (type === 'calc') {
      base.lines = Array.isArray(rawBlk.lines)
        ? rawBlk.lines.slice(0, 500).map((l) => sanitizeStr(l, 500))
        : [];
    } else if (type === 'table') {
      const cols = Array.isArray(rawBlk.columns) ? rawBlk.columns.slice(0, 40) : [];
      base.columns = cols.map((c, idx) => {
        const colId = typeof c?.id === 'string' && /^[a-zA-Z0-9_]+$/.test(c.id) ? c.id : shortId(`col${idx + 1}`);
        const kind = COL_KINDS.has(c?.kind) ? c.kind : 'text';
        const out = { id: colId, name: sanitizeStr(c?.name || `Col ${idx + 1}`, 80), kind };
        if (kind === 'formula') out.formula = sanitizeStr(c?.formula || '', 300);
        return out;
      });
      const validColIds = new Set(base.columns.map((c) => c.id));
      const rows = Array.isArray(rawBlk.rows) ? rawBlk.rows.slice(0, 1000) : [];
      base.rows = rows.map((r, rIdx) => {
        const cells = {};
        if (r && r.cells && typeof r.cells === 'object') {
          for (const [k, v] of Object.entries(r.cells)) {
            if (!FORBIDDEN_KEYS.has(k) && validColIds.has(k)) {
              cells[k] = sanitizeStr(v, 500);
            }
          }
        }
        return {
          id: typeof r?.id === 'string' && r.id ? r.id : shortId(`row${rIdx + 1}`),
          cells
        };
      });
    } else if (type === 'checklist') {
      const items = Array.isArray(rawBlk.items) ? rawBlk.items.slice(0, 500) : [];
      base.items = items.map((it, idx) => ({
        id: typeof it?.id === 'string' && it.id ? it.id : shortId(`chk${idx + 1}`),
        text: sanitizeStr(it?.text, 500),
        done: Boolean(it?.done)
      }));
    }
    return base;
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.boxes)) {
      throw new Error('Estrutura de dados inválida.');
    }

    const boxes = raw.boxes
      .filter((b) => b && typeof b === 'object')
      .map((b) => ({
        id: typeof b.id === 'string' && b.id ? b.id : uid(),
        parentId: typeof b.parentId === 'string' && b.parentId ? b.parentId : null,
        title: sanitizeStr(b.title || 'Caixinha', 160).trim() || 'Caixinha',
        icon: sanitizeStr(b.icon || '📦', 16) || '📦',
        color: BOX_COLORS[b.color] ? b.color : 'blue',
        description: sanitizeStr(b.description, 1000),
        expanded: b.expanded !== undefined ? Boolean(b.expanded) : true,
        createdAt: Number.isFinite(Number(b.createdAt)) ? Number(b.createdAt) : Date.now(),
        updatedAt: Number.isFinite(Number(b.updatedAt)) ? Number(b.updatedAt) : Date.now(),
        blocks: Array.isArray(b.blocks) ? b.blocks.map(sanitizeBlock).filter(Boolean) : []
      }));

    const transactions = (Array.isArray(raw.transactions) ? raw.transactions : [])
      .filter((t) => t && typeof t === 'object')
      .map((t) => ({
        id: typeof t.id === 'string' && t.id ? t.id : uid(),
        type: t.type === 'income' ? 'income' : 'expense',
        title: sanitizeStr(t.title || 'Lançamento', 200).trim() || 'Lançamento',
        amount: sanitizeAmount(t.amount),
        date: sanitizeDate(t.date, todayISO()),
        boxId: typeof t.boxId === 'string' && t.boxId ? t.boxId : null,
        note: sanitizeStr(t.note, 500),
        ...(typeof t.sourceDebtId === 'string' && t.sourceDebtId ? { sourceDebtId: t.sourceDebtId } : {})
      }));

    const fixedDebts = (Array.isArray(raw.fixedDebts) ? raw.fixedDebts : [])
      .filter((d) => d && typeof d === 'object')
      .map((d) => {
        const out = {
          id: typeof d.id === 'string' && d.id ? d.id : uid(),
          title: sanitizeStr(d.title || 'Compromisso', 200).trim() || 'Compromisso',
          amount: sanitizeAmount(d.amount),
          dueDate: sanitizeDate(d.dueDate, todayISO(7)),
          recurrence: RECURRENCES.has(d.recurrence) ? d.recurrence : 'monthly',
          boxId: typeof d.boxId === 'string' && d.boxId ? d.boxId : null,
          paid: Boolean(d.paid)
        };
        const paidAt = sanitizeDate(d.paidAt, '');
        if (paidAt) out.paidAt = paidAt;
        return out;
      });

    const optionalPlans = (Array.isArray(raw.optionalPlans) ? raw.optionalPlans : [])
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({
        id: typeof p.id === 'string' && p.id ? p.id : uid(),
        title: sanitizeStr(p.title || 'Plano', 200).trim() || 'Plano',
        amount: sanitizeAmount(p.amount),
        installments: Math.max(1, Math.min(120, Math.round(Number(p.installments) || 1))),
        priority: PRIORITIES.has(p.priority) ? p.priority : 'medium',
        boxId: typeof p.boxId === 'string' && p.boxId ? p.boxId : null,
        simulated: Boolean(p.simulated),
        status: PLAN_STATUSES.has(p.status) ? p.status : 'considering',
        note: sanitizeStr(p.note, 500)
      }));

    const calcHistory = (Array.isArray(raw.calcHistory) ? raw.calcHistory : [])
      .filter((h) => h && typeof h === 'object')
      .slice(0, 20)
      .map((h) => ({
        expr: sanitizeStr(h.expr, 200),
        value: Number.isFinite(Number(h.value)) ? Number(h.value) : 0,
        ts: Number.isFinite(Number(h.ts)) ? Number(h.ts) : Date.now()
      }));

    const validViews = new Set(['dashboard', 'box', 'mindmap', 'finance']);

    const sanitized = ensureUuidIds({
      version: 2,
      isDefaultSeed: Boolean(raw.isDefaultSeed),
      theme: raw.theme === 'dark' ? 'dark' : 'light',
      activeView: validViews.has(raw.activeView) ? raw.activeView : 'dashboard',
      activeBoxId: typeof raw.activeBoxId === 'string' && raw.activeBoxId ? raw.activeBoxId : null,
      mindmapRootId: typeof raw.mindmapRootId === 'string' && raw.mindmapRootId ? raw.mindmapRootId : null,
      simMode: raw.simMode === 'total' ? 'total' : 'monthly',
      calcHistory,
      boxes,
      transactions,
      fixedDebts,
      optionalPlans
    });

    // Ensure boxId references and parentId references point to existing boxes (prevent dangling links)
    const boxIdSet = new Set(sanitized.boxes.map((b) => b.id));
    sanitized.boxes.forEach((b) => {
      if (b.parentId && (!boxIdSet.has(b.parentId) || b.parentId === b.id)) b.parentId = null;
    });
    sanitized.transactions.forEach((t) => { if (t.boxId && !boxIdSet.has(t.boxId)) t.boxId = null; });
    sanitized.fixedDebts.forEach((d) => { if (d.boxId && !boxIdSet.has(d.boxId)) d.boxId = null; });
    sanitized.optionalPlans.forEach((p) => { if (p.boxId && !boxIdSet.has(p.boxId)) p.boxId = null; });
    if (sanitized.activeBoxId && !boxIdSet.has(sanitized.activeBoxId)) {
      sanitized.activeBoxId = sanitized.boxes[0]?.id || null;
      if (sanitized.activeView === 'box' && !sanitized.activeBoxId) sanitized.activeView = 'dashboard';
    }
    if (sanitized.mindmapRootId && !boxIdSet.has(sanitized.mindmapRootId)) {
      sanitized.mindmapRootId = null;
    }

    return sanitized;
  }

  function createSeedState() {
    const boxVeiculos = uid();
    const boxCarro = uid();
    const boxCarroManut = uid();
    const boxMoto = uid();
    const boxCasa = uid();
    const boxHobbies = uid();
    const boxQuest = uid();
    const boxInvest = uid();
    const boxEstudos = uid();

    const now = Date.now();

    return {
      version: 2,
      isDefaultSeed: true,
      theme: 'light',
      activeView: 'dashboard', // 'dashboard' | 'box' | 'mindmap' | 'finance'
      activeBoxId: boxVeiculos,
      mindmapRootId: null, // null = global root
      simMode: 'monthly', // 'monthly' | 'total'
      calcHistory: [
        { expr: '1800 + 120 + 210', value: 2130, ts: now - 3600000 }
      ],
      boxes: [
        {
          id: boxVeiculos,
          parentId: null,
          title: 'Veículos',
          icon: '🚗',
          color: 'blue',
          description: 'Tudo sobre carro, moto, documentos, IPVA e manutenções — separado do resto da vida.',
          expanded: true,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_v1',
              type: 'text',
              title: 'Visão Geral da Garagem',
              content: 'Use as sub-caixinhas abaixo para separar o que é do Carro e o que é da Moto.\nQualquer gasto futuro certo (como Seguro) ou opcional (como Conserto) pode ficar ligado direto a esta pasta.'
            }
          ]
        },
        {
          id: boxCarro,
          parentId: boxVeiculos,
          title: 'Carro',
          icon: '🚙',
          color: 'blue',
          description: 'Manutenção, combustível, seguro e melhorias do carro.',
          expanded: true,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_c1',
              type: 'calc',
              title: 'Cálculo: Custo Mensal do Carro',
              lines: [
                'Combustível = 420',
                'Seguro = 210',
                'Reserva manutenção = 150',
                'Custo mensal = Combustível + Seguro + Reserva manutenção',
                'Custo anual = Custo mensal * 12'
              ]
            },
            {
              id: 'blk_c2',
              type: 'table',
              title: 'Orçamento de Peças & Serviços',
              columns: [
                { id: 'col_item', name: 'Item / Serviço', kind: 'text' },
                { id: 'col_qtd', name: 'Qtd', kind: 'number' },
                { id: 'col_unit', name: 'Valor Unit.', kind: 'currency' },
                { id: 'col_total', name: 'Subtotal', kind: 'formula', formula: 'col_qtd * col_unit' }
              ],
              rows: [
                { id: 'r1', cells: { col_item: 'Amortecedores dianteiros (par)', col_qtd: '1', col_unit: '780' } },
                { id: 'r2', cells: { col_item: 'Alinhamento e balanceamento', col_qtd: '1', col_unit: '160' } },
                { id: 'r3', cells: { col_item: 'Mão de obra oficina', col_qtd: '1', col_unit: '510' } }
              ]
            }
          ]
        },
        {
          id: boxCarroManut,
          parentId: boxCarro,
          title: 'Revisões & Histórico',
          icon: '🛠️',
          color: 'slate',
          description: 'Sub-caixinha dentro de Carro para registrar quilometragem e trocas.',
          expanded: true,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_cm1',
              type: 'checklist',
              title: 'Próxima Revisão (60.000 km)',
              items: [
                { id: 'chk1', text: 'Trocar óleo 5W30 + filtro', done: true },
                { id: 'chk2', text: 'Verificar pastilhas de freio', done: false },
                { id: 'chk3', text: 'Orçar suspensão dianteira', done: false }
              ]
            }
          ]
        },
        {
          id: boxMoto,
          parentId: boxVeiculos,
          title: 'Moto',
          icon: '🏍️',
          color: 'orange',
          description: 'Custos rápidos do dia a dia e equipamentos da moto.',
          expanded: false,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_m1',
              type: 'checklist',
              title: 'Itens para verificar',
              items: [
                { id: 'mchk1', text: 'Calibrar pneus semanalmente', done: true },
                { id: 'mchk2', text: 'Lubrificar corrente a cada 500 km', done: false }
              ]
            }
          ]
        },
        {
          id: boxCasa,
          parentId: null,
          title: 'Casa',
          icon: '🏠',
          color: 'emerald',
          description: 'Aluguel, contas fixas, compras de mercado e melhorias do lar.',
          expanded: true,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_h1',
              type: 'table',
              title: 'Custos Fixos da Casa',
              columns: [
                { id: 'h_desc', name: 'Conta', kind: 'text' },
                { id: 'h_venc', name: 'Dia Venc.', kind: 'number' },
                { id: 'h_val', name: 'Valor', kind: 'currency' }
              ],
              rows: [
                { id: 'hr1', cells: { h_desc: 'Aluguel', h_venc: '10', h_val: '1800' } },
                { id: 'hr2', cells: { h_desc: 'Internet Fibra', h_venc: '15', h_val: '120' } },
                { id: 'hr3', cells: { h_desc: 'Energia + Água (média)', h_venc: '20', h_val: '260' } }
              ]
            }
          ]
        },
        {
          id: boxHobbies,
          parentId: null,
          title: 'Hobbies',
          icon: '🎮',
          color: 'violet',
          description: 'Projetos pessoais, lazer, games e coisas que quero conquistar sem culpa.',
          expanded: true,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_hb1',
              type: 'text',
              title: 'Regra de ouro dos hobbies',
              content: 'Só aprovar compras grandes depois de simular no painel Financeiro com todas as dívidas certas já descontadas.'
            }
          ]
        },
        {
          id: boxQuest,
          parentId: boxHobbies,
          title: 'Meta Quest 3',
          icon: '🥽',
          color: 'violet',
          description: 'Pesquisa de preço, parcelamento e acessórios.',
          expanded: false,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_q1',
              type: 'calc',
              title: 'Simulação Meta Quest 3',
              lines: [
                'Aparelho = 3200',
                'Strap confortável = 220',
                'Total com acessório = Aparelho + Strap confortável',
                'Parcela em 10x = parcela(Total com acessório, 10)'
              ]
            }
          ]
        },
        {
          id: boxInvest,
          parentId: null,
          title: 'Investimentos',
          icon: '📈',
          color: 'amber',
          description: 'Reserva de emergência, aportes mensais e metas financeiras.',
          expanded: false,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_inv1',
              type: 'calc',
              title: 'Meta Reserva de Emergência (6 meses)',
              lines: [
                'Custo de vida mensal = 2800',
                'Meta 6 meses = Custo de vida mensal * 6',
                'Aporte mensal = 600',
                'Meses até completar = Meta 6 meses / Aporte mensal'
              ]
            }
          ]
        },
        {
          id: boxEstudos,
          parentId: null,
          title: 'Estudos',
          icon: '📚',
          color: 'cyan',
          description: 'Cursos, livros, anotações e plano de aprendizado.',
          expanded: false,
          createdAt: now,
          updatedAt: now,
          blocks: [
            {
              id: 'blk_est1',
              type: 'checklist',
              title: 'Trilha da Semana',
              items: [
                { id: 'echk1', text: 'Separar 30 min por dia sem distrações', done: false },
                { id: 'echk2', text: 'Organizar resumos por caixinha', done: true }
              ]
            }
          ]
        }
      ],
      transactions: [
        { id: 'tx_1', type: 'income', title: 'Salário do mês', amount: 5200, date: todayISO(-12), boxId: boxInvest, note: 'Entrada principal' },
        { id: 'tx_2', type: 'income', title: 'Projeto extra / Freela', amount: 850, date: todayISO(-5), boxId: boxEstudos, note: 'Consultoria rápida' },
        { id: 'tx_3', type: 'expense', title: 'Mercado da semana', amount: 480, date: todayISO(-4), boxId: boxCasa, note: 'Compras gerais' },
        { id: 'tx_4', type: 'expense', title: 'Gasolina Carro', amount: 220, date: todayISO(-2), boxId: boxCarro, note: 'Tanque cheio' },
        { id: 'tx_5', type: 'expense', title: 'Troca de óleo Moto', amount: 95, date: todayISO(-1), boxId: boxMoto, note: 'Manutenção rápida' }
      ],
      fixedDebts: [
        { id: 'fd_1', title: 'Aluguel', amount: 1800, dueDate: todayISO(5), recurrence: 'monthly', boxId: boxCasa, paid: false },
        { id: 'fd_2', title: 'Internet Fibra', amount: 120, dueDate: todayISO(8), recurrence: 'monthly', boxId: boxCasa, paid: false },
        { id: 'fd_3', title: 'Seguro do Carro', amount: 210, dueDate: todayISO(12), recurrence: 'monthly', boxId: boxCarro, paid: false },
        { id: 'fd_4', title: 'Energia + Água', amount: 260, dueDate: todayISO(15), recurrence: 'monthly', boxId: boxCasa, paid: false }
      ],
      optionalPlans: [
        {
          id: 'op_1',
          title: 'Consertar suspensão do carro',
          amount: 1450,
          installments: 3,
          priority: 'high',
          boxId: boxCarro,
          simulated: true,
          status: 'considering',
          note: 'Orçamento de amortecedores + alinhamento + mão de obra'
        },
        {
          id: 'op_2',
          title: 'Comprar Meta Quest 3',
          amount: 3200,
          installments: 10,
          priority: 'medium',
          boxId: boxQuest,
          simulated: true,
          status: 'considering',
          note: 'Parcelado em 10x de R$ 320,00 — testar impacto antes de fechar'
        },
        {
          id: 'op_3',
          title: 'Capacete novo para Moto',
          amount: 680,
          installments: 4,
          priority: 'low',
          boxId: boxMoto,
          simulated: false,
          status: 'considering',
          note: 'Não é urgente agora'
        }
      ]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return sanitizeState(createSeedState());
      const parsed = JSON.parse(raw);
      return sanitizeState(parsed);
    } catch {
      return sanitizeState(createSeedState());
    }
  }

  let state = loadState();
  const listeners = new Set();
  const syncListeners = new Set();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Falha ao salvar no localStorage:', e);
    }
  }

  function emitSync(reason = 'change') {
    for (const fn of syncListeners) {
      try {
        fn(state, reason);
      } catch (err) {
        console.error(err);
      }
    }
  }

  function notify(skipCloud = false) {
    if (!skipCloud) state.isDefaultSeed = false;
    saveState();
    for (const fn of listeners) {
      try {
        fn(state);
      } catch (err) {
        console.error(err);
      }
    }
    if (!skipCloud) emitSync('mutation');
  }

  function saveSilent() {
    state.isDefaultSeed = false;
    saveState();
    emitSync('silent');
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function subscribeSync(fn) {
    syncListeners.add(fn);
    return () => syncListeners.delete(fn);
  }

  function replaceFromCloud(remote) {
    state = sanitizeState({
      version: 2,
      isDefaultSeed: false,
      theme: remote.theme || state.theme || 'light',
      activeView: state.activeView || 'dashboard',
      activeBoxId: state.activeBoxId,
      mindmapRootId: state.mindmapRootId,
      simMode: remote.simMode || state.simMode || 'monthly',
      calcHistory: state.calcHistory || [],
      boxes: remote.boxes || [],
      transactions: remote.transactions || [],
      fixedDebts: remote.fixedDebts || [],
      optionalPlans: remote.optionalPlans || []
    });
    notify(true);
  }

  function mergeWithCloud(remote) {
    const mergeArr = (remoteItems, localItems) => {
      const map = new Map();
      (remoteItems || []).forEach((it) => { if (it && it.id) map.set(it.id, it); });
      (localItems || []).forEach((it) => { if (it && it.id && !map.has(it.id)) map.set(it.id, it); });
      return [...map.values()];
    };

    state = sanitizeState({
      version: 2,
      isDefaultSeed: false,
      theme: remote.theme || state.theme || 'light',
      activeView: state.activeView || 'dashboard',
      activeBoxId: state.activeBoxId,
      mindmapRootId: state.mindmapRootId,
      simMode: remote.simMode || state.simMode || 'monthly',
      calcHistory: state.calcHistory || [],
      boxes: mergeArr(remote.boxes, state.boxes),
      transactions: mergeArr(remote.transactions, state.transactions),
      fixedDebts: mergeArr(remote.fixedDebts, state.fixedDebts),
      optionalPlans: mergeArr(remote.optionalPlans, state.optionalPlans)
    });
    notify(true);
  }

  function getState() {
    return state;
  }

  // ---- Tree Helpers ----
  function getBox(id) {
    return state.boxes.find((b) => b.id === id) || null;
  }

  function getChildren(parentId = null) {
    return state.boxes.filter((b) => (b.parentId || null) === (parentId || null));
  }

  function getBoxPath(id) {
    const path = [];
    let curr = getBox(id);
    const guard = new Set();
    while (curr && !guard.has(curr.id)) {
      guard.add(curr.id);
      path.unshift(curr);
      curr = curr.parentId ? getBox(curr.parentId) : null;
    }
    return path;
  }

  function getDescendantIds(rootId) {
    const ids = [rootId];
    const queue = [rootId];
    const guard = new Set([rootId]);
    while (queue.length) {
      const curr = queue.shift();
      for (const child of getChildren(curr)) {
        if (!guard.has(child.id)) {
          guard.add(child.id);
          ids.push(child.id);
          queue.push(child.id);
        }
      }
    }
    return ids;
  }

  function getRootColor(boxId) {
    const path = getBoxPath(boxId);
    return path.length ? path[0].color : 'blue';
  }

  // ---- Box CRUD ----
  function createBox({ parentId = null, title, icon = '📦', color = 'blue', description = '' }) {
    const now = Date.now();
    const box = {
      id: uid('box'),
      parentId: parentId || null,
      title: String(title || 'Nova Caixinha').trim(),
      icon: icon || '📦',
      color: BOX_COLORS[color] ? color : 'blue',
      description: String(description || '').trim(),
      expanded: true,
      createdAt: now,
      updatedAt: now,
      blocks: []
    };
    state.boxes.push(box);
    if (parentId) {
      const parent = getBox(parentId);
      if (parent) parent.expanded = true;
    }
    state.activeBoxId = box.id;
    state.activeView = 'box';
    notify();
    return box;
  }

  function updateBox(id, patch) {
    const box = getBox(id);
    if (!box) return;
    if (patch.title !== undefined) box.title = String(patch.title).trim() || box.title;
    if (patch.icon !== undefined) box.icon = patch.icon || '📦';
    if (patch.color !== undefined && BOX_COLORS[patch.color]) box.color = patch.color;
    if (patch.description !== undefined) box.description = String(patch.description);
    if (patch.expanded !== undefined) box.expanded = Boolean(patch.expanded);
    if (patch.parentId !== undefined) {
      // Prevent moving into itself or its own descendant
      const desc = getDescendantIds(id);
      if (!desc.includes(patch.parentId)) {
        box.parentId = patch.parentId || null;
      }
    }
    box.updatedAt = Date.now();
    notify();
  }

  function toggleBoxExpanded(id) {
    const box = getBox(id);
    if (!box) return;
    box.expanded = !box.expanded;
    notify();
  }

  function deleteBox(id) {
    const toRemove = new Set(getDescendantIds(id));
    const target = getBox(id);
    const fallbackId = target?.parentId || null;

    state.boxes = state.boxes.filter((b) => !toRemove.has(b.id));
    // Unlink financial items rather than destroying financial history
    state.transactions.forEach((t) => { if (toRemove.has(t.boxId)) t.boxId = null; });
    state.fixedDebts.forEach((d) => { if (toRemove.has(d.boxId)) d.boxId = null; });
    state.optionalPlans.forEach((p) => { if (toRemove.has(p.boxId)) p.boxId = null; });

    if (toRemove.has(state.activeBoxId)) {
      state.activeBoxId = fallbackId || (state.boxes[0]?.id || null);
      if (!state.activeBoxId) state.activeView = 'dashboard';
    }
    if (toRemove.has(state.mindmapRootId)) {
      state.mindmapRootId = null;
    }
    notify();
  }

  // ---- Block CRUD inside a Box ----
  function addBlock(boxId, type) {
    const box = getBox(boxId);
    if (!box) return null;
    let block;
    if (type === 'text') {
      block = { id: uid('blk'), type: 'text', title: 'Anotação', content: '' };
    } else if (type === 'calc') {
      block = {
        id: uid('blk'),
        type: 'calc',
        title: 'Cálculos Rápidos',
        lines: ['Valor base = 1000', 'Desconto = Valor base * 10%', 'Final = Valor base - Desconto']
      };
    } else if (type === 'table') {
      const c1 = shortId('col');
      const c2 = shortId('col');
      const c3 = shortId('col');
      const c4 = shortId('col');
      block = {
        id: uid(),
        type: 'table',
        title: 'Tabela de Itens',
        columns: [
          { id: c1, name: 'Descrição', kind: 'text' },
          { id: c2, name: 'Qtd', kind: 'number' },
          { id: c3, name: 'Valor', kind: 'currency' },
          { id: c4, name: 'Total', kind: 'formula', formula: `${c2} * ${c3}` }
        ],
        rows: [
          { id: shortId('row'), cells: { [c1]: 'Exemplo 1', [c2]: '1', [c3]: '100' } }
        ]
      };
    } else if (type === 'checklist') {
      block = {
        id: uid(),
        type: 'checklist',
        title: 'Lista de Tarefas',
        items: [{ id: shortId('chk'), text: 'Primeiro item', done: false }]
      };
    } else {
      return null;
    }
    box.blocks.push(block);
    box.updatedAt = Date.now();
    notify();
    return block;
  }

  function updateBlock(boxId, blockId, updater) {
    const box = getBox(boxId);
    if (!box) return;
    const block = box.blocks.find((b) => b.id === blockId);
    if (!block) return;
    updater(block);
    box.updatedAt = Date.now();
    notify();
  }

  function deleteBlock(boxId, blockId) {
    const box = getBox(boxId);
    if (!box) return;
    box.blocks = box.blocks.filter((b) => b.id !== blockId);
    box.updatedAt = Date.now();
    notify();
  }

  function moveBlock(boxId, blockId, dir) {
    const box = getBox(boxId);
    if (!box) return;
    const idx = box.blocks.findIndex((b) => b.id === blockId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= box.blocks.length) return;
    const [item] = box.blocks.splice(idx, 1);
    box.blocks.splice(target, 0, item);
    box.updatedAt = Date.now();
    notify();
  }

  // ---- Finance Operations ----
  function addTransaction({ type, title, amount, date, boxId = null, note = '' }) {
    state.transactions.unshift({
      id: uid('tx'),
      type: type === 'income' ? 'income' : 'expense',
      title: String(title || 'Lançamento').trim(),
      amount: Math.max(0, Number(amount) || 0),
      date: date || todayISO(),
      boxId: boxId || null,
      note: String(note || '').trim()
    });
    notify();
  }

  function deleteTransaction(id) {
    state.transactions = state.transactions.filter((t) => t.id !== id);
    notify();
  }

  function addFixedDebt({ title, amount, dueDate, recurrence = 'monthly', boxId = null }) {
    state.fixedDebts.push({
      id: uid('fd'),
      title: String(title || 'Compromisso').trim(),
      amount: Math.max(0, Number(amount) || 0),
      dueDate: dueDate || todayISO(7),
      recurrence,
      boxId: boxId || null,
      paid: false
    });
    notify();
  }

  function toggleFixedDebtPaid(id) {
    const debt = state.fixedDebts.find((d) => d.id === id);
    if (!debt) return;
    debt.paid = !debt.paid;
    if (debt.paid) {
      debt.paidAt = todayISO();
      // Register expense automatically in transaction history
      state.transactions.unshift({
        id: uid(),
        type: 'expense',
        title: `Pago: ${debt.title}`,
        amount: debt.amount,
        date: todayISO(),
        boxId: debt.boxId || null,
        note: 'Baixa automática de dívida certa',
        sourceDebtId: debt.id
      });
    } else {
      delete debt.paidAt;
      state.transactions = state.transactions.filter((t) => t.sourceDebtId !== debt.id);
    }
    notify();
  }

  function deleteFixedDebt(id) {
    state.fixedDebts = state.fixedDebts.filter((d) => d.id !== id);
    notify();
  }

  function addOptionalPlan({ title, amount, installments = 1, priority = 'medium', boxId = null, note = '', simulated = true }) {
    state.optionalPlans.push({
      id: uid('op'),
      title: String(title || 'Desejo / Plano').trim(),
      amount: Math.max(0, Number(amount) || 0),
      installments: Math.max(1, Math.round(Number(installments) || 1)),
      priority,
      boxId: boxId || null,
      simulated: Boolean(simulated),
      status: 'considering',
      note: String(note || '').trim()
    });
    notify();
  }

  function toggleOptionalSimulated(id) {
    const plan = state.optionalPlans.find((p) => p.id === id);
    if (!plan) return;
    plan.simulated = !plan.simulated;
    notify();
  }

  function convertOptionalToFixed(id) {
    const plan = state.optionalPlans.find((p) => p.id === id);
    if (!plan) return;
    const perMonth = plan.installments > 1 ? plan.amount / plan.installments : plan.amount;
    state.fixedDebts.push({
      id: uid('fd'),
      title: plan.installments > 1 ? `${plan.title} (1/${plan.installments})` : plan.title,
      amount: Math.round(perMonth * 100) / 100,
      dueDate: todayISO(10),
      recurrence: plan.installments > 1 ? 'installment' : 'once',
      boxId: plan.boxId || null,
      paid: false
    });
    state.optionalPlans = state.optionalPlans.filter((p) => p.id !== id);
    notify();
  }

  function deleteOptionalPlan(id) {
    state.optionalPlans = state.optionalPlans.filter((p) => p.id !== id);
    notify();
  }

  function getFinanceSummary(filterBoxIds = null) {
    const matchBox = (boxId) => !filterBoxIds || filterBoxIds.includes(boxId);

    const txs = state.transactions.filter((t) => matchBox(t.boxId));
    const totalIncome = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const totalExpense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const currentBalance = totalIncome - totalExpense;

    const pendingDebts = state.fixedDebts.filter((d) => !d.paid && matchBox(d.boxId));
    const totalPendingDebts = pendingDebts.reduce((s, d) => s + d.amount, 0);

    const freeBalance = currentBalance - totalPendingDebts;

    const plans = state.optionalPlans.filter((p) => matchBox(p.boxId));
    const simulatedPlans = plans.filter((p) => p.simulated);
    const simTotalImpact = simulatedPlans.reduce((s, p) => s + p.amount, 0);
    const simMonthlyImpact = simulatedPlans.reduce((s, p) => s + (p.amount / Math.max(1, p.installments || 1)), 0);

    const simAmount = state.simMode === 'monthly' ? simMonthlyImpact : simTotalImpact;
    const balanceAfterSim = freeBalance - simAmount;

    return {
      totalIncome,
      totalExpense,
      currentBalance,
      pendingDebts,
      totalPendingDebts,
      freeBalance,
      plans,
      simulatedPlans,
      simTotalImpact,
      simMonthlyImpact,
      simAmount,
      balanceAfterSim
    };
  }

  // ---- Navigation & Settings ----
  function setView(view, boxId = null) {
    state.activeView = view;
    if (boxId) state.activeBoxId = boxId;
    notify(true);
  }

  function setMindmapRoot(boxId = null) {
    state.mindmapRootId = boxId || null;
    notify(true);
  }

  function setSimMode(mode) {
    state.simMode = mode === 'total' ? 'total' : 'monthly';
    notify();
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    notify();
  }

  function pushCalcHistory(expr, value) {
    state.calcHistory.unshift({ expr, value, ts: Date.now() });
    if (state.calcHistory.length > 20) state.calcHistory.length = 20;
    notify(true);
  }

  function clearCalcHistory() {
    state.calcHistory = [];
    notify(true);
  }

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.boxes)) {
      throw new Error('Arquivo de backup inválido.');
    }
    parsed.isDefaultSeed = false;
    state = sanitizeState(parsed);
    notify();
  }

  function resetToEmpty() {
    state = {
      version: 2,
      isDefaultSeed: false,
      theme: state.theme,
      activeView: 'dashboard',
      activeBoxId: null,
      mindmapRootId: null,
      simMode: 'monthly',
      calcHistory: [],
      boxes: [],
      transactions: [],
      fixedDebts: [],
      optionalPlans: []
    };
    notify();
  }

  function resetToSeed() {
    const currentTheme = state.theme;
    state = sanitizeState(createSeedState());
    state.theme = currentTheme;
    notify(true);
    emitSync('mutation');
  }

  global.ThoughtsStore = {
    BOX_COLORS,
    ICON_PRESETS,
    uid,
    shortId,
    todayISO,
    subscribe,
    subscribeSync,
    saveSilent,
    replaceFromCloud,
    mergeWithCloud,
    getState,
    getBox,
    getChildren,
    getBoxPath,
    getDescendantIds,
    getRootColor,
    createBox,
    updateBox,
    toggleBoxExpanded,
    deleteBox,
    addBlock,
    updateBlock,
    deleteBlock,
    moveBlock,
    addTransaction,
    deleteTransaction,
    addFixedDebt,
    toggleFixedDebtPaid,
    deleteFixedDebt,
    addOptionalPlan,
    toggleOptionalSimulated,
    convertOptionalToFixed,
    deleteOptionalPlan,
    getFinanceSummary,
    setView,
    setMindmapRoot,
    setSimMode,
    toggleTheme,
    pushCalcHistory,
    clearCalcHistory,
    exportJSON,
    importJSON,
    resetToEmpty,
    resetToSeed
  };
})(window);
