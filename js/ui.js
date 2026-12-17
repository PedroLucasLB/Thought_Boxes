(function (global) {
  'use strict';

  const Store = global.ThoughtsStore;
  const Calc = global.ThoughtsCalc;
  const Mindmap = global.ThoughtsMindmap;
  const Cloud = global.ThoughtsCloud;

  let searchQuery = '';
  let mindmapZoom = 1;
  let txFilterType = 'all';
  let txFilterBoxId = 'all';

  // ---- DOM Refs ----
  const $ = (sel, root = document) => root.querySelector(sel);
  const sidebarEl = $('#sidebar');
  const sidebarBackdrop = $('#sidebar-backdrop');
  const boxTreeEl = $('#box-tree');
  const mainContentEl = $('#main-content');
  const breadcrumbsEl = $('#breadcrumbs');
  const quickBalanceChip = $('#quick-balance-chip');
  const quickBalanceValue = $('#quick-balance-value');
  const cloudStatusChip = $('#cloud-status-chip');
  const cloudStatusLabel = $('#cloud-status-label');
  const modalRoot = $('#modal-root');
  const toastContainer = $('#toast-container');

  // Calculator Drawer Refs
  const calcDrawer = $('#calc-drawer');
  const calcExprInput = $('#calc-expr-input');
  const calcLiveResult = $('#calc-live-result');
  const calcHistoryList = $('#calc-history-list');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function formatDateBR(iso) {
    if (!iso) return '';
    const parts = String(iso).split('-');
    if (parts.length !== 3) return escapeHtml(iso);
    return escapeHtml(`${parts[2]}/${parts[1]}/${parts[0]}`);
  }

  // ---- Sidebar & Navigation ----
  function openSidebar() {
    sidebarEl.classList.add('open');
    sidebarBackdrop.classList.add('open');
  }

  function closeSidebar() {
    sidebarEl.classList.remove('open');
    sidebarBackdrop.classList.remove('open');
  }

  function applyTheme() {
    const { theme } = Store.getState();
    document.documentElement.setAttribute('data-theme', theme);
    const icon = $('#theme-icon');
    const label = $('#theme-label');
    if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
    if (label) label.textContent = theme === 'dark' ? 'Tema Claro' : 'Tema Escuro';
  }

  function renderSidebarTree() {
    const state = Store.getState();
    boxTreeEl.innerHTML = '';

    const q = searchQuery.trim().toLowerCase();

    if (q) {
      const matches = state.boxes.filter((b) => {
        const inTitle = b.title.toLowerCase().includes(q);
        const inDesc = (b.description || '').toLowerCase().includes(q);
        const inBlocks = (b.blocks || []).some((blk) =>
          (blk.title || '').toLowerCase().includes(q) ||
          (blk.content || '').toLowerCase().includes(q)
        );
        return inTitle || inDesc || inBlocks;
      });

      if (!matches.length) {
        boxTreeEl.innerHTML = `<div style="padding:14px;font-size:13px;color:var(--text-soft);text-align:center;">Nenhuma caixinha encontrada.</div>`;
        return;
      }

      for (const box of matches) {
        const pathNames = Store.getBoxPath(box.id).map((p) => p.title).join(' › ');
        const colorInfo = Store.BOX_COLORS[box.color] || Store.BOX_COLORS.blue;
        const row = document.createElement('div');
        row.className = `tree-node-row ${state.activeView === 'box' && state.activeBoxId === box.id ? 'active' : ''}`;
        row.style.setProperty('--box-color', colorInfo.hex);
        row.style.setProperty('--box-soft', colorInfo.soft);
        row.innerHTML = `
          <span class="tree-icon">${escapeHtml(box.icon)}</span>
          <div style="min-width:0;flex:1;">
            <div class="tree-label">${escapeHtml(box.title)}</div>
            <div style="font-size:11px;color:var(--text-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(pathNames)}</div>
          </div>
        `;
        row.addEventListener('click', () => {
          Store.setView('box', box.id);
          closeSidebar();
        });
        boxTreeEl.appendChild(row);
      }
      return;
    }

    function buildBranch(parentId) {
      const children = Store.getChildren(parentId);
      if (!children.length) return null;

      const frag = document.createDocumentFragment();
      for (const box of children) {
        const subChildren = Store.getChildren(box.id);
        const hasSubs = subChildren.length > 0;
        const colorInfo = Store.BOX_COLORS[box.color] || Store.BOX_COLORS.blue;
        const isActive = state.activeView === 'box' && state.activeBoxId === box.id;

        const wrapper = document.createElement('div');
        const row = document.createElement('div');
        row.className = `tree-node-row ${isActive ? 'active' : ''}`;
        row.style.setProperty('--box-color', colorInfo.hex);
        row.style.setProperty('--box-soft', colorInfo.soft);
        row.setAttribute('role', 'treeitem');
        row.setAttribute('aria-expanded', hasSubs ? String(Boolean(box.expanded)) : 'false');

        row.innerHTML = `
          <button class="tree-toggle ${hasSubs ? '' : 'empty'}" aria-label="Expandir ou recolher">
            ${box.expanded ? '▾' : '▸'}
          </button>
          <span class="tree-icon">${escapeHtml(box.icon)}</span>
          <span class="tree-label">${escapeHtml(box.title)}</span>
          <button class="tree-add-child" title="Criar sub-caixinha em ${escapeHtml(box.title)}">+</button>
        `;

        row.querySelector('.tree-toggle').addEventListener('click', (e) => {
          e.stopPropagation();
          if (hasSubs) Store.toggleBoxExpanded(box.id);
        });

        row.querySelector('.tree-add-child').addEventListener('click', (e) => {
          e.stopPropagation();
          openBoxModal({ parentId: box.id });
        });

        row.addEventListener('click', () => {
          Store.setView('box', box.id);
          closeSidebar();
        });

        wrapper.appendChild(row);

        if (hasSubs && box.expanded) {
          const childContainer = document.createElement('div');
          childContainer.className = 'tree-children';
          const branch = buildBranch(box.id);
          if (branch) childContainer.appendChild(branch);
          wrapper.appendChild(childContainer);
        }

        frag.appendChild(wrapper);
      }
      return frag;
    }

    const treeContent = buildBranch(null);
    if (treeContent) {
      boxTreeEl.appendChild(treeContent);
    } else {
      boxTreeEl.innerHTML = `<div style="padding:16px;text-align:center;font-size:13px;color:var(--text-soft);">Crie sua primeira caixinha clicando em <strong>+ Nova</strong>.</div>`;
    }
  }

  function renderNavHighlights() {
    const { activeView } = Store.getState();
    document.querySelectorAll('.nav-pill, .mobile-nav-btn[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === activeView);
    });
  }

  function renderTopbar() {
    const state = Store.getState();
    const summary = Store.getFinanceSummary();

    quickBalanceValue.textContent = Calc.formatBRL(summary.freeBalance);
    quickBalanceChip.classList.toggle('positive', summary.freeBalance >= 0);
    quickBalanceChip.classList.toggle('negative', summary.freeBalance < 0);

    breadcrumbsEl.innerHTML = '';
    const homeBtn = document.createElement('button');
    homeBtn.className = `crumb-btn ${state.activeView === 'dashboard' ? 'current' : ''}`;
    homeBtn.innerHTML = `🏠 <span>Início</span>`;
    homeBtn.addEventListener('click', () => Store.setView('dashboard'));
    breadcrumbsEl.appendChild(homeBtn);

    if (state.activeView === 'mindmap') {
      breadcrumbsEl.appendChild(makeSep());
      const mmBtn = document.createElement('button');
      mmBtn.className = 'crumb-btn current';
      mmBtn.textContent = '🌿 Mapa Mental';
      breadcrumbsEl.appendChild(mmBtn);
    } else if (state.activeView === 'finance') {
      breadcrumbsEl.appendChild(makeSep());
      const fBtn = document.createElement('button');
      fBtn.className = 'crumb-btn current';
      fBtn.textContent = '💰 Finanças & Simulador';
      breadcrumbsEl.appendChild(fBtn);
    } else if (state.activeView === 'box' && state.activeBoxId) {
      const path = Store.getBoxPath(state.activeBoxId);
      path.forEach((b, idx) => {
        breadcrumbsEl.appendChild(makeSep());
        const btn = document.createElement('button');
        btn.className = `crumb-btn ${idx === path.length - 1 ? 'current' : ''}`;
        btn.innerHTML = `<span>${escapeHtml(b.icon)}</span> <span>${escapeHtml(b.title)}</span>`;
        btn.addEventListener('click', () => Store.setView('box', b.id));
        breadcrumbsEl.appendChild(btn);
      });
    }
  }

  function makeSep() {
    const s = document.createElement('span');
    s.className = 'crumb-sep';
    s.textContent = '›';
    return s;
  }

  // ---- Dashboard View ----
  function renderDashboard() {
    const state = Store.getState();
    const summary = Store.getFinanceSummary();
    const rootBoxes = Store.getChildren(null);

    mainContentEl.innerHTML = '';

    const hero = document.createElement('section');
    hero.className = 'hero-banner';
    hero.innerHTML = `
      <div>
        <h1>Sua mente em caixinhas organizadas</h1>
        <p>Separe cada assunto no seu próprio espaço, crie sub-caixinhas infinitas como uma árvore, faça contas sem se perder e simule o que cabe no seu bolso.</p>
      </div>
      <div class="hero-actions">
        <button class="btn btn-primary" id="dash-new-box">+ Nova Caixinha</button>
        <button class="btn btn-secondary" id="dash-open-mindmap">🌿 Ver Mapa Mental</button>
        <button class="btn btn-secondary" id="dash-open-finance">💰 Finanças &amp; Simulador</button>
      </div>
    `;
    mainContentEl.appendChild(hero);

    hero.querySelector('#dash-new-box').addEventListener('click', () => openBoxModal({ parentId: null }));
    hero.querySelector('#dash-open-mindmap').addEventListener('click', () => {
      Store.setMindmapRoot(null);
      Store.setView('mindmap');
    });
    hero.querySelector('#dash-open-finance').addEventListener('click', () => Store.setView('finance'));

    // Mini KPI Strip
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'kpi-grid';
    kpiGrid.innerHTML = `
      <div class="kpi-card ${summary.currentBalance >= 0 ? 'good' : 'bad'}">
        <div class="kpi-label"><span>Saldo Atual</span><span>💳</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.currentBalance)}</div>
        <div class="kpi-sub">Entradas − Saídas registradas</div>
      </div>
      <div class="kpi-card warn">
        <div class="kpi-label"><span>Dívidas Certas Pendentes</span><span>📅</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.totalPendingDebts)}</div>
        <div class="kpi-sub">${summary.pendingDebts.length} compromisso(s) certo(s)</div>
      </div>
      <div class="kpi-card ${summary.freeBalance >= 0 ? 'good' : 'bad'}">
        <div class="kpi-label"><span>Saldo Livre Real</span><span>✨</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.freeBalance)}</div>
        <div class="kpi-sub">O que sobra após contas certas</div>
      </div>
      <div class="kpi-card ${summary.balanceAfterSim >= 0 ? 'good' : 'bad'}">
        <div class="kpi-label"><span>Após Planos Simulados</span><span>🧪</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.balanceAfterSim)}</div>
        <div class="kpi-sub">${summary.simulatedPlans.length} desejo(s) marcado(s)</div>
      </div>
    `;
    mainContentEl.appendChild(kpiGrid);

    // Pretty Boxes Grid
    const heading = document.createElement('div');
    heading.className = 'section-heading';
    heading.innerHTML = `
      <h2>📦 Suas Caixinhas Principais (${rootBoxes.length})</h2>
      <button class="btn btn-secondary btn-sm" id="dash-add-tx">+ Registrar Entrada / Saída</button>
    `;
    mainContentEl.appendChild(heading);
    heading.querySelector('#dash-add-tx').addEventListener('click', () => openTransactionModal());

    if (!rootBoxes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <span class="emoji">📦</span>
        <strong>Nenhuma caixinha criada ainda</strong>
        <p>Crie caixinhas como Casa, Veículos, Hobbies, Investimentos ou Estudos para começar.</p>
        <button class="btn btn-primary" id="empty-create-box">+ Criar Primeira Caixinha</button>
      `;
      empty.querySelector('#empty-create-box').addEventListener('click', () => openBoxModal({ parentId: null }));
      mainContentEl.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'boxes-grid';

    for (const box of rootBoxes) {
      const colorInfo = Store.BOX_COLORS[box.color] || Store.BOX_COLORS.blue;
      const descIds = Store.getDescendantIds(box.id);
      const subCount = descIds.length - 1;
      const fin = Store.getFinanceSummary(descIds);
      const totalBlocks = descIds.reduce((sum, id) => sum + ((Store.getBox(id)?.blocks || []).length), 0);

      const card = document.createElement('article');
      card.className = 'pretty-box-card';
      card.style.setProperty('--box-color', colorInfo.hex);
      card.style.setProperty('--box-soft', colorInfo.soft);
      card.style.setProperty('--box-border', colorInfo.border);

      card.innerHTML = `
        <div class="box-card-top">
          <div class="box-card-badge">${escapeHtml(box.icon)}</div>
          <button class="btn-mini" title="Criar sub-caixinha">+ Sub</button>
        </div>
        <div>
          <h3 class="box-card-title">${escapeHtml(box.title)}</h3>
          <p class="box-card-desc">${escapeHtml(box.description || 'Sem descrição — clique para abrir e organizar.')}</p>
        </div>
        <div class="box-card-meta">
          <span class="meta-tag highlight">${subCount} sub-caixinha${subCount === 1 ? '' : 's'}</span>
          <span class="meta-tag">${totalBlocks} bloco${totalBlocks === 1 ? '' : 's'}</span>
          ${fin.totalPendingDebts > 0 ? `<span class="meta-tag">📅 ${Calc.formatBRL(fin.totalPendingDebts)}</span>` : ''}
        </div>
      `;

      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-mini')) {
          e.stopPropagation();
          openBoxModal({ parentId: box.id });
          return;
        }
        Store.setView('box', box.id);
      });

      grid.appendChild(card);
    }

    mainContentEl.appendChild(grid);

    // Quick Simulation Preview on Dashboard
    if (state.optionalPlans.length) {
      const simSection = document.createElement('div');
      simSection.className = 'section-heading';
      simSection.innerHTML = `<h2>🧪 Decisões rápidas: Posso ou não fazer?</h2><button class="btn-text" id="see-all-sim">Abrir simulador completo →</button>`;
      mainContentEl.appendChild(simSection);
      simSection.querySelector('#see-all-sim').addEventListener('click', () => Store.setView('finance'));

      const simPanel = document.createElement('div');
      simPanel.className = 'panel-card';
      const list = document.createElement('div');
      list.className = 'finance-list';
      state.optionalPlans.slice(0, 4).forEach((plan) => {
        list.appendChild(createOptionalPlanRow(plan));
      });
      simPanel.appendChild(list);
      mainContentEl.appendChild(simPanel);
    }
  }

  // ---- Single Box View ----
  function renderBoxView() {
    const state = Store.getState();
    const box = Store.getBox(state.activeBoxId);
    if (!box) {
      Store.setView('dashboard');
      return;
    }

    const colorInfo = Store.BOX_COLORS[box.color] || Store.BOX_COLORS.blue;
    const subBoxes = Store.getChildren(box.id);
    const descIds = Store.getDescendantIds(box.id);
    const fin = Store.getFinanceSummary(descIds);

    mainContentEl.innerHTML = '';

    // Header Card
    const header = document.createElement('section');
    header.className = 'box-header-card';
    header.style.setProperty('--box-color', colorInfo.hex);
    header.style.setProperty('--box-soft', colorInfo.soft);
    header.style.setProperty('--box-border', colorInfo.border);

    header.innerHTML = `
      <div class="box-header-top">
        <div class="box-title-group">
          <div class="box-big-icon">${escapeHtml(box.icon)}</div>
          <div>
            <h1>${escapeHtml(box.title)}</h1>
            <p>${escapeHtml(box.description || 'Organize textos, tabelas, cálculos e finanças dentro desta caixinha.')}</p>
          </div>
        </div>
        <div class="box-header-actions">
          <button class="btn btn-primary btn-sm" id="bx-add-sub">+ Sub-caixinha</button>
          <button class="btn btn-secondary btn-sm" id="bx-view-tree">🌿 Árvore daqui</button>
          <button class="btn btn-secondary btn-sm" id="bx-edit">✏️ Editar</button>
          <button class="btn btn-danger btn-sm" id="bx-delete">Excluir</button>
        </div>
      </div>

      <div class="box-sub-strip">
        <div class="sub-strip-header">
          <span>SUB-CAIXINHAS (${subBoxes.length})</span>
          <button class="btn-text" id="bx-add-sub-inline">+ Criar dentro de ${escapeHtml(box.title)}</button>
        </div>
        <div class="subboxes-pills" id="subboxes-pills"></div>
      </div>
    `;

    mainContentEl.appendChild(header);

    header.querySelector('#bx-add-sub').addEventListener('click', () => openBoxModal({ parentId: box.id }));
    header.querySelector('#bx-add-sub-inline').addEventListener('click', () => openBoxModal({ parentId: box.id }));
    header.querySelector('#bx-view-tree').addEventListener('click', () => {
      Store.setMindmapRoot(box.id);
      Store.setView('mindmap');
    });
    header.querySelector('#bx-edit').addEventListener('click', () => openBoxModal({ editBoxId: box.id }));
    header.querySelector('#bx-delete').addEventListener('click', () => {
      const descCount = Store.getDescendantIds(box.id).length - 1;
      const msg = descCount > 0
        ? `Excluir "${box.title}" e suas ${descCount} sub-caixinha(s)? Os lançamentos financeiros serão mantidos sem vínculo.`
        : `Excluir a caixinha "${box.title}"?`;
      if (confirm(msg)) {
        Store.deleteBox(box.id);
        showToast('Caixinha removida');
      }
    });

    const subPills = header.querySelector('#subboxes-pills');
    if (!subBoxes.length) {
      subPills.innerHTML = `<span style="font-size:13px;color:var(--text-soft);">Nenhuma sub-caixinha ainda — você pode criar níveis infinitos aqui dentro.</span>`;
    } else {
      for (const child of subBoxes) {
        const cColor = Store.BOX_COLORS[child.color] || Store.BOX_COLORS.blue;
        const grandChildrenCount = Store.getChildren(child.id).length;
        const pill = document.createElement('button');
        pill.className = 'subbox-chip';
        pill.style.setProperty('--box-color', cColor.hex);
        pill.style.setProperty('--box-soft', cColor.soft);
        pill.style.setProperty('--box-border', cColor.border);
        pill.innerHTML = `
          <span>${escapeHtml(child.icon)}</span>
          <span>${escapeHtml(child.title)}</span>
          ${grandChildrenCount > 0 ? `<span class="count">+${grandChildrenCount}</span>` : ''}
        `;
        pill.addEventListener('click', () => Store.setView('box', child.id));
        subPills.appendChild(pill);
      }
    }

    // Add Block Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'block-toolbar';
    toolbar.innerHTML = `
      <span class="block-toolbar-label">ADICIONAR BLOCO:</span>
      <button class="btn btn-secondary btn-sm" data-add-block="text">📝 Texto / Nota</button>
      <button class="btn btn-secondary btn-sm" data-add-block="calc">🧮 Bloco de Cálculo</button>
      <button class="btn btn-secondary btn-sm" data-add-block="table">📊 Tabela Inteligente</button>
      <button class="btn btn-secondary btn-sm" data-add-block="checklist">✅ Checklist</button>
    `;
    toolbar.querySelectorAll('[data-add-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Store.addBlock(box.id, btn.dataset.addBlock);
        showToast('Bloco adicionado!');
      });
    });
    mainContentEl.appendChild(toolbar);

    // Blocks Stack
    const stack = document.createElement('div');
    stack.className = 'blocks-stack';

    if (!(box.blocks || []).length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <span class="emoji">✨</span>
        <strong>Caixinha vazia por enquanto</strong>
        <p>Adicione um bloco de <strong>Texto</strong>, <strong>Cálculo</strong>, <strong>Tabela</strong> ou <strong>Checklist</strong> acima.</p>
      `;
      stack.appendChild(empty);
    } else {
      box.blocks.forEach((blk, idx) => {
        stack.appendChild(renderBlockCard(box.id, blk, idx, box.blocks.length));
      });
    }
    mainContentEl.appendChild(stack);

    // Box-linked Finance Summary
    const finSection = document.createElement('div');
    finSection.className = 'section-heading';
    finSection.innerHTML = `
      <h2>💰 Finanças vinculadas a "${escapeHtml(box.title)}" ${subBoxes.length ? '(e sub-caixinhas)' : ''}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm" id="bx-add-tx">+ Entrada/Saída</button>
        <button class="btn btn-secondary btn-sm" id="bx-add-debt">+ Dívida Certa</button>
        <button class="btn btn-secondary btn-sm" id="bx-add-plan">+ Posso/Não Fazer?</button>
      </div>
    `;
    mainContentEl.appendChild(finSection);

    finSection.querySelector('#bx-add-tx').addEventListener('click', () => openTransactionModal({ boxId: box.id }));
    finSection.querySelector('#bx-add-debt').addEventListener('click', () => openFixedDebtModal({ boxId: box.id }));
    finSection.querySelector('#bx-add-plan').addEventListener('click', () => openOptionalPlanModal({ boxId: box.id }));

    const boxTxs = state.transactions.filter((t) => descIds.includes(t.boxId));
    const boxDebts = state.fixedDebts.filter((d) => descIds.includes(d.boxId));
    const boxPlans = state.optionalPlans.filter((p) => descIds.includes(p.boxId));

    const finCard = document.createElement('div');
    finCard.className = 'panel-card';
    finCard.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--border);font-size:13.5px;">
        <span>Entradas: <strong style="color:var(--success)">${Calc.formatBRL(fin.totalIncome)}</strong></span>
        <span>Saídas: <strong style="color:var(--danger)">${Calc.formatBRL(fin.totalExpense)}</strong></span>
        <span>Dívidas Certas Pendentes: <strong style="color:var(--warning)">${Calc.formatBRL(fin.totalPendingDebts)}</strong></span>
        <span>Planos Opcionais: <strong>${boxPlans.length}</strong></span>
      </div>
    `;

    const finList = document.createElement('div');
    finList.className = 'finance-list';
    if (!boxTxs.length && !boxDebts.length && !boxPlans.length) {
      finList.innerHTML = `<span style="font-size:13px;color:var(--text-soft);">Nenhum lançamento, dívida certa ou plano vinculado a esta caixinha ainda.</span>`;
    } else {
      boxPlans.forEach((p) => finList.appendChild(createOptionalPlanRow(p)));
      boxDebts.forEach((d) => finList.appendChild(createFixedDebtRow(d)));
      boxTxs.slice(0, 6).forEach((t) => finList.appendChild(createTransactionRow(t)));
    }
    finCard.appendChild(finList);
    mainContentEl.appendChild(finCard);
  }

  // ---- Block Cards ----
  function renderBlockCard(boxId, block, index, total) {
    const card = document.createElement('article');
    card.className = 'block-card';

    const typeIcon = {
      text: '📝',
      calc: '🧮',
      table: '📊',
      checklist: '✅'
    }[block.type] || '📄';

    const header = document.createElement('div');
    header.className = 'block-card-header';
    header.innerHTML = `
      <div class="block-title-wrap">
        <span>${typeIcon}</span>
        <input class="block-title-input" type="text" value="${escapeHtml(block.title || '')}" placeholder="Título do bloco..." />
      </div>
      <div class="block-card-actions">
        <button class="btn-mini" data-move="-1" ${index === 0 ? 'disabled' : ''} title="Mover para cima">↑</button>
        <button class="btn-mini" data-move="1" ${index === total - 1 ? 'disabled' : ''} title="Mover para baixo">↓</button>
        <button class="btn-mini" data-del-block title="Remover bloco" style="color:var(--danger);">✕</button>
      </div>
    `;

    header.querySelector('.block-title-input').addEventListener('change', (e) => {
      Store.updateBlock(boxId, block.id, (b) => { b.title = e.target.value; });
    });

    header.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => Store.moveBlock(boxId, block.id, Number(btn.dataset.move)));
    });

    header.querySelector('[data-del-block]').addEventListener('click', () => {
      if (confirm('Remover este bloco?')) {
        Store.deleteBlock(boxId, block.id);
      }
    });

    const body = document.createElement('div');
    body.className = 'block-card-body';

    if (block.type === 'text') {
      const area = document.createElement('textarea');
      area.className = 'text-block-area';
      area.placeholder = 'Escreva seus pensamentos, ideias ou anotações aqui...';
      area.value = block.content || '';
      area.addEventListener('input', () => {
        // Save silently without triggering full DOM re-render so focus stays smooth
        const box = Store.getBox(boxId);
        const blk = box?.blocks.find((x) => x.id === block.id);
        if (blk) {
          blk.content = area.value;
          blk.updatedAt = Date.now();
          Store.saveSilent();
        }
      });
      area.addEventListener('blur', () => {
        Store.updateBlock(boxId, block.id, (b) => { b.content = area.value; });
      });
      body.appendChild(area);
    } else if (block.type === 'calc') {
      renderCalcBlockBody(body, boxId, block);
    } else if (block.type === 'table') {
      renderTableBlockBody(body, boxId, block);
    } else if (block.type === 'checklist') {
      renderChecklistBlockBody(body, boxId, block);
    }

    card.appendChild(header);
    card.appendChild(body);
    return card;
  }

  function renderCalcBlockBody(body, boxId, block) {
    const rowsWrap = document.createElement('div');
    rowsWrap.className = 'calc-pad-rows';

    const footer = document.createElement('div');
    footer.className = 'calc-pad-footer';

    function recomputeInPlace() {
      const evalRes = Calc.evaluateLines(block.lines || []);
      const rowEls = rowsWrap.querySelectorAll('.calc-pad-row');
      evalRes.lines.forEach((lineRes, i) => {
        const rowEl = rowEls[i];
        if (!rowEl) return;
        const resSpan = rowEl.querySelector('.calc-pad-result');
        const sendBtn = rowEl.querySelector('[data-send-line]');
        if (lineRes.empty) {
          resSpan.className = 'calc-pad-result muted';
          resSpan.textContent = lineRes.isComment ? 'nota' : '—';
          if (sendBtn) sendBtn.hidden = true;
        } else if (lineRes.ok) {
          resSpan.className = 'calc-pad-result';
          resSpan.textContent = `= ${Calc.formatNumber(lineRes.value, 2)}`;
          if (sendBtn) {
            sendBtn.hidden = false;
            sendBtn.dataset.val = String(lineRes.value);
            sendBtn.dataset.label = lineRes.label || block.title || 'Cálculo';
          }
        } else {
          resSpan.className = 'calc-pad-result error';
          resSpan.textContent = lineRes.error;
          if (sendBtn) sendBtn.hidden = true;
        }
      });

      const lastValid = [...evalRes.lines].reverse().find((l) => l.ok && !l.empty);
      const lastVal = lastValid ? lastValid.value : 0;
      footer.querySelector('#calc-last-val').textContent = Calc.formatBRL(lastVal);
      footer.querySelector('#calc-sum-val').textContent = Calc.formatBRL(evalRes.grandTotal);
    }

    (block.lines || []).forEach((lineText, idx) => {
      const row = document.createElement('div');
      row.className = 'calc-pad-row';
      row.innerHTML = `
        <input class="calc-pad-input" type="text" value="${escapeHtml(lineText)}" placeholder="Ex: Peças = 450 + 180" />
        <span class="calc-pad-result">...</span>
        <div style="display:flex;gap:4px;">
          <button class="btn-mini accent" data-send-line title="Enviar este valor para Finanças" hidden>💰</button>
          <button class="btn-mini" data-remove-line title="Apagar linha">✕</button>
        </div>
      `;

      const input = row.querySelector('.calc-pad-input');
      input.addEventListener('input', () => {
        block.lines[idx] = input.value;
        Store.saveSilent();
        recomputeInPlace();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          Store.updateBlock(boxId, block.id, (b) => {
            b.lines.splice(idx + 1, 0, '');
          });
        }
      });

      row.querySelector('[data-send-line]').addEventListener('click', (e) => {
        const btn = e.currentTarget;
        openFinanceQuickChoice({
          title: btn.dataset.label,
          amount: Number(btn.dataset.val) || 0,
          boxId
        });
      });

      row.querySelector('[data-remove-line]').addEventListener('click', () => {
        Store.updateBlock(boxId, block.id, (b) => {
          b.lines.splice(idx, 1);
          if (!b.lines.length) b.lines.push('');
        });
      });

      rowsWrap.appendChild(row);
    });

    footer.innerHTML = `
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm" id="add-calc-line">+ Nova linha</button>
        <span class="calc-pad-hint">Dica: dê nome com <code>=</code> (ex: <code>Frete = 120</code>) e reutilize nas linhas de baixo!</span>
      </div>
      <div style="display:flex;gap:14px;font-size:13px;">
        <span>Último: <strong id="calc-last-val">R$ 0,00</strong></span>
        <span>Soma linhas: <strong id="calc-sum-val" style="color:var(--accent)">R$ 0,00</strong></span>
      </div>
    `;

    footer.querySelector('#add-calc-line').addEventListener('click', () => {
      Store.updateBlock(boxId, block.id, (b) => {
        b.lines.push('');
      });
    });

    body.appendChild(rowsWrap);
    body.appendChild(footer);
    recomputeInPlace();
  }

  function renderTableBlockBody(body, boxId, block) {
    const columns = block.columns || [];
    const rows = block.rows || [];

    function evaluateTableRow(row) {
      const vars = {};
      columns.forEach((col, cIdx) => {
        if (col.kind !== 'formula') {
          const num = Calc.parseFlexibleNumber(row.cells[col.id]);
          vars[col.id] = num;
          vars[col.name] = num;
          vars[`col${cIdx + 1}`] = num;
        }
      });
      const out = {};
      columns.forEach((col) => {
        if (col.kind === 'formula') {
          const res = Calc.evaluate(col.formula || '', vars);
          out[col.id] = res.ok ? res.value : 0;
          vars[col.id] = out[col.id];
          vars[col.name] = out[col.id];
        } else {
          out[col.id] = row.cells[col.id] ?? '';
        }
      });
      return out;
    }

    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    const table = document.createElement('table');
    table.className = 'smart-table';

    // Head
    const thead = document.createElement('thead');
    const headTr = document.createElement('tr');
    columns.forEach((col) => {
      const th = document.createElement('th');
      th.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <span>${escapeHtml(col.name)}</span>
          <span style="font-size:10px;opacity:0.7;">${col.kind === 'formula' ? 'fx' : col.kind === 'currency' ? 'R$' : col.kind === 'number' ? '#' : 'abc'}</span>
        </div>
      `;
      th.title = col.kind === 'formula' ? `Fórmula: ${col.formula}` : 'Clique para editar coluna';
      th.style.cursor = 'pointer';
      th.addEventListener('click', () => openTableColumnModal(boxId, block.id, col.id));
      headTr.appendChild(th);
    });
    const actTh = document.createElement('th');
    actTh.style.width = '42px';
    headTr.appendChild(actTh);
    thead.appendChild(headTr);
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');
    const tfoot = document.createElement('tfoot');

    function updateTotalsAndFormulas() {
      const colTotals = {};
      columns.forEach((c) => { colTotals[c.id] = 0; });

      const trList = tbody.querySelectorAll('tr');
      rows.forEach((row, rIdx) => {
        const computed = evaluateTableRow(row);
        const tr = trList[rIdx];
        columns.forEach((col) => {
          if (col.kind === 'formula') {
            colTotals[col.id] += Number(computed[col.id]) || 0;
            const td = tr?.querySelector(`[data-formula-col="${col.id}"]`);
            if (td) td.textContent = Calc.formatBRL(computed[col.id]);
          } else if (col.kind === 'currency' || col.kind === 'number') {
            colTotals[col.id] += Calc.parseFlexibleNumber(row.cells[col.id]);
          }
        });
      });

      const footCells = tfoot.querySelectorAll('[data-total-col]');
      footCells.forEach((td) => {
        const col = columns.find((c) => c.id === td.dataset.totalCol);
        if (!col) return;
        if (col.kind === 'currency' || col.kind === 'formula') {
          td.textContent = Calc.formatBRL(colTotals[col.id]);
        } else if (col.kind === 'number') {
          td.textContent = Calc.formatNumber(colTotals[col.id]);
        } else {
          td.textContent = 'Total';
        }
      });
    }

    rows.forEach((row, rIdx) => {
      const tr = document.createElement('tr');
      const computed = evaluateTableRow(row);

      columns.forEach((col) => {
        const td = document.createElement('td');
        if (col.kind === 'formula') {
          td.className = 'formula-cell';
          td.dataset.formulaCol = col.id;
          td.textContent = Calc.formatBRL(computed[col.id]);
        } else {
          const input = document.createElement('input');
          input.type = 'text';
          input.value = row.cells[col.id] ?? '';
          input.placeholder = col.kind === 'currency' ? '0,00' : col.kind === 'number' ? '0' : '...';
          input.addEventListener('input', () => {
            row.cells[col.id] = input.value;
            Store.saveSilent();
            updateTotalsAndFormulas();
          });
          td.appendChild(input);
        }
        tr.appendChild(td);
      });

      const delTd = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.className = 'btn-mini';
      delBtn.textContent = '✕';
      delBtn.title = 'Remover linha';
      delBtn.addEventListener('click', () => {
        Store.updateBlock(boxId, block.id, (b) => {
          b.rows.splice(rIdx, 1);
        });
      });
      delTd.appendChild(delBtn);
      tr.appendChild(delTd);
      tbody.appendChild(tr);
    });

    const footTr = document.createElement('tr');
    columns.forEach((col) => {
      const td = document.createElement('td');
      td.dataset.totalCol = col.id;
      footTr.appendChild(td);
    });
    footTr.appendChild(document.createElement('td'));
    tfoot.appendChild(footTr);

    table.appendChild(tbody);
    table.appendChild(tfoot);
    scroll.appendChild(table);
    body.appendChild(scroll);

    updateTotalsAndFormulas();

    const bar = document.createElement('div');
    bar.className = 'table-actions-bar';
    bar.innerHTML = `
      <button class="btn btn-secondary btn-sm" id="tbl-add-row">+ Linha</button>
      <button class="btn btn-secondary btn-sm" id="tbl-add-col">+ Coluna</button>
      <span style="font-size:12px;color:var(--text-soft);align-self:center;">Clique no nome de qualquer coluna para mudar tipo ou fórmula.</span>
    `;
    bar.querySelector('#tbl-add-row').addEventListener('click', () => {
      Store.updateBlock(boxId, block.id, (b) => {
        const cells = {};
        b.columns.forEach((c) => { if (c.kind !== 'formula') cells[c.id] = ''; });
        b.rows.push({ id: Store.uid('row'), cells });
      });
    });
    bar.querySelector('#tbl-add-col').addEventListener('click', () => openTableColumnModal(boxId, block.id, null));
    body.appendChild(bar);
  }

  function renderChecklistBlockBody(body, boxId, block) {
    const items = block.items || [];
    const doneCount = items.filter((i) => i.done).length;

    const progress = document.createElement('div');
    progress.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-size:12.5px;color:var(--text-muted);';
    progress.innerHTML = `<span>Progresso: <strong>${doneCount}/${items.length}</strong> concluído(s)</span>`;
    body.appendChild(progress);

    const list = document.createElement('div');
    list.className = 'checklist-items';

    items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = `checklist-row ${item.done ? 'done' : ''}`;
      row.innerHTML = `
        <input type="checkbox" ${item.done ? 'checked' : ''} />
        <input type="text" value="${escapeHtml(item.text)}" placeholder="Tarefa..." />
        <button class="btn-mini" title="Remover item">✕</button>
      `;

      row.querySelector('input[type="checkbox"]').addEventListener('change', (e) => {
        Store.updateBlock(boxId, block.id, (b) => {
          b.items[idx].done = e.target.checked;
        });
      });

      const txtInput = row.querySelector('input[type="text"]');
      txtInput.addEventListener('input', () => {
        item.text = txtInput.value;
        Store.saveSilent();
      });

      row.querySelector('button').addEventListener('click', () => {
        Store.updateBlock(boxId, block.id, (b) => {
          b.items.splice(idx, 1);
        });
      });

      list.appendChild(row);
    });

    body.appendChild(list);

    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-secondary btn-sm';
    addBtn.style.marginTop = '10px';
    addBtn.textContent = '+ Novo item';
    addBtn.addEventListener('click', () => {
      Store.updateBlock(boxId, block.id, (b) => {
        b.items.push({ id: Store.uid('chk'), text: '', done: false });
      });
    });
    body.appendChild(addBtn);
  }

  // ---- Finance & Decision Simulator View ----
  function renderFinanceView() {
    const state = Store.getState();
    const summary = Store.getFinanceSummary();

    mainContentEl.innerHTML = '';

    // Page header
    const head = document.createElement('div');
    head.className = 'section-heading';
    head.style.marginTop = '0';
    head.innerHTML = `
      <div>
        <h1 style="margin:0;font-size:23px;">💰 Finanças, Dívidas Certas &amp; Simulador</h1>
        <p style="margin:4px 0 0;color:var(--text-muted);font-size:13.5px;">Separe o que já entrou/saiu, suas obrigações certas (ex: aluguel) e teste se cabe fazer novos gastos.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" id="fin-new-tx">+ Entrada / Saída</button>
        <button class="btn btn-secondary btn-sm" id="fin-new-debt">+ Dívida Certa</button>
        <button class="btn btn-secondary btn-sm" id="fin-new-plan">+ Posso ou Não Fazer?</button>
      </div>
    `;
    mainContentEl.appendChild(head);

    head.querySelector('#fin-new-tx').addEventListener('click', () => openTransactionModal());
    head.querySelector('#fin-new-debt').addEventListener('click', () => openFixedDebtModal());
    head.querySelector('#fin-new-plan').addEventListener('click', () => openOptionalPlanModal());

    // KPI Cards
    const kpi = document.createElement('div');
    kpi.className = 'kpi-grid';
    kpi.innerHTML = `
      <div class="kpi-card ${summary.currentBalance >= 0 ? 'good' : 'bad'}">
        <div class="kpi-label"><span>Saldo Atual (Histórico)</span><span>💳</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.currentBalance)}</div>
        <div class="kpi-sub">Entradas: ${Calc.formatBRL(summary.totalIncome)} • Saídas: ${Calc.formatBRL(summary.totalExpense)}</div>
      </div>
      <div class="kpi-card warn">
        <div class="kpi-label"><span>Dívidas Futuras Certas</span><span>📌</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.totalPendingDebts)}</div>
        <div class="kpi-sub">${summary.pendingDebts.length} conta(s) pendente(s)</div>
      </div>
      <div class="kpi-card ${summary.freeBalance >= 0 ? 'good' : 'bad'}">
        <div class="kpi-label"><span>Saldo Livre Real</span><span>🛡️</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.freeBalance)}</div>
        <div class="kpi-sub">Depois de garantir as dívidas certas</div>
      </div>
      <div class="kpi-card ${summary.balanceAfterSim >= 200 ? 'good' : summary.balanceAfterSim >= 0 ? 'warn' : 'bad'}">
        <div class="kpi-label"><span>Saldo Após Simulação</span><span>🧪</span></div>
        <div class="kpi-value">${Calc.formatBRL(summary.balanceAfterSim)}</div>
        <div class="kpi-sub">Impacto simulado: ${Calc.formatBRL(summary.simAmount)}</div>
      </div>
    `;
    mainContentEl.appendChild(kpi);

    // Verdict Banner
    let verdictClass = 'good';
    let verdictTitle = '✅ Cabe no seu orçamento!';
    let verdictMsg = `Mesmo com as dívidas certas e os ${summary.simulatedPlans.length} plano(s) marcado(s) na simulação, ainda sobram ${Calc.formatBRL(summary.balanceAfterSim)}.`;
    if (summary.balanceAfterSim < 0) {
      verdictClass = 'bad';
      verdictTitle = '🚨 Cuidado: não fecha a conta!';
      verdictMsg = `Se você fizer todos os planos simulados agora, vai faltar ${Calc.formatBRL(Math.abs(summary.balanceAfterSim))} após pagar as dívidas certas.`;
    } else if (summary.balanceAfterSim < 250 && summary.simulatedPlans.length > 0) {
      verdictClass = 'warn';
      verdictTitle = '⚠️ Passa raspando!';
      verdictMsg = `Tecnicamente cabe, mas deixa sua folga bem apertada (${Calc.formatBRL(summary.balanceAfterSim)}). Avalie parcelar ou adiar um item.`;
    }

    const banner = document.createElement('div');
    banner.className = `sim-verdict-banner ${verdictClass}`;
    banner.innerHTML = `
      <div>
        <strong>${verdictTitle}</strong>
        <div style="font-size:13.5px;margin-top:2px;">${verdictMsg}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        <span style="font-size:12px;font-weight:700;">Simular por:</span>
        <button class="btn-mini ${state.simMode === 'monthly' ? 'accent' : ''}" id="sim-mode-monthly">Parcela do mês</button>
        <button class="btn-mini ${state.simMode === 'total' ? 'accent' : ''}" id="sim-mode-total">Valor total</button>
      </div>
    `;
    banner.querySelector('#sim-mode-monthly').addEventListener('click', () => Store.setSimMode('monthly'));
    banner.querySelector('#sim-mode-total').addEventListener('click', () => Store.setSimMode('total'));
    mainContentEl.appendChild(banner);

    // 2 Columns: Optional Plans ("Posso ou não fazer?") & Fixed Debts ("Dívidas Certas")
    const cols = document.createElement('div');
    cols.className = 'finance-columns';

    // Col 1: Optional Plans
    const optPanel = document.createElement('section');
    optPanel.className = 'panel-card';
    optPanel.innerHTML = `
      <div class="panel-header">
        <div>
          <h3>🤔 Posso ou Não Fazer? (Simulador)</h3>
          <span style="font-size:12px;color:var(--text-muted);">Ative ou desative para testar o impacto antes de gastar.</span>
        </div>
        <button class="btn-mini accent" id="opt-add-btn">+ Novo Plano</button>
      </div>
      <div class="finance-list" id="opt-list"></div>
    `;
    optPanel.querySelector('#opt-add-btn').addEventListener('click', () => openOptionalPlanModal());
    const optList = optPanel.querySelector('#opt-list');
    if (!state.optionalPlans.length) {
      optList.innerHTML = `<div style="font-size:13px;color:var(--text-soft);padding:12px 0;">Nenhum desejo ou gasto opcional cadastrado (ex: conserto do carro, Meta Quest 3).</div>`;
    } else {
      state.optionalPlans.forEach((p) => optList.appendChild(createOptionalPlanRow(p)));
    }
    cols.appendChild(optPanel);

    // Col 2: Fixed Debts
    const debtPanel = document.createElement('section');
    debtPanel.className = 'panel-card';
    debtPanel.innerHTML = `
      <div class="panel-header">
        <div>
          <h3>📌 Dívidas Futuras Certas</h3>
          <span style="font-size:12px;color:var(--text-muted);">Compromissos garantidos como aluguel, seguro e contas fixas.</span>
        </div>
        <button class="btn-mini accent" id="debt-add-btn">+ Nova Dívida Certa</button>
      </div>
      <div class="finance-list" id="debt-list"></div>
    `;
    debtPanel.querySelector('#debt-add-btn').addEventListener('click', () => openFixedDebtModal());
    const debtList = debtPanel.querySelector('#debt-list');
    if (!state.fixedDebts.length) {
      debtList.innerHTML = `<div style="font-size:13px;color:var(--text-soft);padding:12px 0;">Nenhuma dívida futura certa cadastrada.</div>`;
    } else {
      // Pending first, then paid
      const sortedDebts = [...state.fixedDebts].sort((a, b) => Number(a.paid) - Number(b.paid));
      sortedDebts.forEach((d) => debtList.appendChild(createFixedDebtRow(d)));
    }
    cols.appendChild(debtPanel);

    mainContentEl.appendChild(cols);

    // Transaction History Panel
    const txPanel = document.createElement('section');
    txPanel.className = 'panel-card';
    const boxOptions = state.boxes.map((b) => `<option value="${escapeHtml(b.id)}" ${txFilterBoxId === b.id ? 'selected' : ''}>${escapeHtml(b.icon)} ${escapeHtml(b.title)}</option>`).join('');

    txPanel.innerHTML = `
      <div class="panel-header">
        <h3>📜 Histórico de Entradas e Saídas</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select id="tx-filter-type" class="form-control" style="width:auto;padding:6px 10px;font-size:13px;">
            <option value="all" ${txFilterType === 'all' ? 'selected' : ''}>Todas</option>
            <option value="income" ${txFilterType === 'income' ? 'selected' : ''}>Só Entradas</option>
            <option value="expense" ${txFilterType === 'expense' ? 'selected' : ''}>Só Saídas</option>
          </select>
          <select id="tx-filter-box" class="form-control" style="width:auto;padding:6px 10px;font-size:13px;">
            <option value="all" ${txFilterBoxId === 'all' ? 'selected' : ''}>Todas as caixinhas</option>
            ${boxOptions}
          </select>
          <button class="btn btn-primary btn-sm" id="tx-add-btn">+ Registrar</button>
        </div>
      </div>
      <div class="finance-list" id="tx-history-list"></div>
    `;

    txPanel.querySelector('#tx-filter-type').addEventListener('change', (e) => {
      txFilterType = e.target.value;
      renderFinanceView();
    });
    txPanel.querySelector('#tx-filter-box').addEventListener('change', (e) => {
      txFilterBoxId = e.target.value;
      renderFinanceView();
    });
    txPanel.querySelector('#tx-add-btn').addEventListener('click', () => openTransactionModal());

    const txListEl = txPanel.querySelector('#tx-history-list');
    let filteredTx = state.transactions;
    if (txFilterType !== 'all') {
      filteredTx = filteredTx.filter((t) => t.type === txFilterType);
    }
    if (txFilterBoxId !== 'all') {
      const descIds = Store.getDescendantIds(txFilterBoxId);
      filteredTx = filteredTx.filter((t) => descIds.includes(t.boxId));
    }

    if (!filteredTx.length) {
      txListEl.innerHTML = `<div style="font-size:13px;color:var(--text-soft);padding:12px 0;">Nenhum lançamento para o filtro selecionado.</div>`;
    } else {
      filteredTx.forEach((tx) => txListEl.appendChild(createTransactionRow(tx)));
    }

    mainContentEl.appendChild(txPanel);
  }

  function boxBadgeHtml(boxId) {
    if (!boxId) return '';
    const box = Store.getBox(boxId);
    if (!box) return '';
    return `<span class="badge" style="cursor:pointer;" data-jump-box="${escapeHtml(box.id)}">${escapeHtml(box.icon)} ${escapeHtml(box.title)}</span>`;
  }

  function wireJumpBoxes(el) {
    el.querySelectorAll('[data-jump-box]').forEach((b) => {
      b.addEventListener('click', () => Store.setView('box', b.dataset.jumpBox));
    });
  }

  function createOptionalPlanRow(plan) {
    const installments = Math.max(1, Number(plan.installments) || 1);
    const amount = Number(plan.amount) || 0;
    const perMonth = installments > 1 ? amount / installments : amount;
    const safePriority = ['high', 'medium', 'low'].includes(plan.priority) ? plan.priority : 'medium';
    const priorityLabel = { high: 'Alta', medium: 'Média', low: 'Baixa' }[safePriority];

    const row = document.createElement('div');
    row.className = `fin-item ${plan.simulated ? 'simulated' : ''}`;
    row.innerHTML = `
      <div class="fin-item-main">
        <div class="fin-item-title">
          <span>${escapeHtml(plan.title)}</span>
          <span class="badge ${safePriority}">${escapeHtml(priorityLabel)}</span>
          ${boxBadgeHtml(plan.boxId)}
        </div>
        <div class="fin-item-meta">
          <span>Total: <strong>${Calc.formatBRL(amount)}</strong></span>
          ${installments > 1 ? `<span>Parcelado: <strong>${installments}x de ${Calc.formatBRL(perMonth)}</strong></span>` : '<span>À vista</span>'}
          ${plan.note ? `<span>• ${escapeHtml(plan.note)}</span>` : ''}
        </div>
      </div>
      <div class="fin-item-right">
        <label class="switch-label" title="Incluir na simulação de orçamento">
          <input type="checkbox" ${plan.simulated ? 'checked' : ''} />
          <span>Simular</span>
        </label>
        <button class="btn-mini accent" data-approve title="Aprovar e transformar em Dívida Certa">Aprovar</button>
        <button class="btn-mini" data-del title="Excluir plano">✕</button>
      </div>
    `;

    wireJumpBoxes(row);
    row.querySelector('input[type="checkbox"]').addEventListener('change', () => Store.toggleOptionalSimulated(plan.id));
    row.querySelector('[data-approve]').addEventListener('click', () => {
      if (confirm(`Aprovar "${plan.title}" e mover para Dívidas Futuras Certas?`)) {
        Store.convertOptionalToFixed(plan.id);
        showToast('Movido para Dívidas Certas!');
      }
    });
    row.querySelector('[data-del]').addEventListener('click', () => Store.deleteOptionalPlan(plan.id));
    return row;
  }

  function createFixedDebtRow(debt) {
    const recLabel = { monthly: 'Mensal', once: 'Única', installment: 'Parcelada' }[debt.recurrence] || 'Única';
    const row = document.createElement('div');
    row.className = `fin-item ${debt.paid ? 'paid' : ''}`;
    row.innerHTML = `
      <div class="fin-item-main">
        <div class="fin-item-title">
          <span>${debt.paid ? '✅' : '📌'} ${escapeHtml(debt.title)}</span>
          <span class="badge">${recLabel}</span>
          ${boxBadgeHtml(debt.boxId)}
        </div>
        <div class="fin-item-meta">
          <span>Vence em: <strong>${formatDateBR(debt.dueDate)}</strong></span>
          ${debt.paid ? '<span>• Pago e lançado no histórico</span>' : ''}
        </div>
      </div>
      <div class="fin-item-right">
        <span class="fin-amount expense">${Calc.formatBRL(debt.amount)}</span>
        <button class="btn-mini ${debt.paid ? '' : 'accent'}" data-toggle-paid>
          ${debt.paid ? 'Reabrir' : 'Pagar'}
        </button>
        <button class="btn-mini" data-del title="Excluir">✕</button>
      </div>
    `;

    wireJumpBoxes(row);
    row.querySelector('[data-toggle-paid]').addEventListener('click', () => {
      Store.toggleFixedDebtPaid(debt.id);
      if (!debt.paid) showToast('Marcada como paga e registrada no histórico!');
    });
    row.querySelector('[data-del]').addEventListener('click', () => Store.deleteFixedDebt(debt.id));
    return row;
  }

  function createTransactionRow(tx) {
    const safeType = tx.type === 'income' ? 'income' : 'expense';
    const row = document.createElement('div');
    row.className = 'fin-item';
    row.innerHTML = `
      <div class="fin-item-main">
        <div class="fin-item-title">
          <span>${safeType === 'income' ? '⬆️' : '⬇️'} ${escapeHtml(tx.title)}</span>
          ${boxBadgeHtml(tx.boxId)}
        </div>
        <div class="fin-item-meta">
          <span>${formatDateBR(tx.date)}</span>
          ${tx.note ? `<span>• ${escapeHtml(tx.note)}</span>` : ''}
        </div>
      </div>
      <div class="fin-item-right">
        <span class="fin-amount ${safeType}">${safeType === 'income' ? '+' : '−'} ${Calc.formatBRL(tx.amount)}</span>
        <button class="btn-mini" data-del title="Remover lançamento">✕</button>
      </div>
    `;
    wireJumpBoxes(row);
    row.querySelector('[data-del]').addEventListener('click', () => Store.deleteTransaction(tx.id));
    return row;
  }

  // ---- Modals ----
  function closeModal() {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
  }

  function showModal(title, bodyHtml, onMount) {
    modalRoot.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h2>${escapeHtml(title)}</h2>
          <button class="icon-btn" id="modal-close-x" aria-label="Fechar">✕</button>
        </div>
        <div id="modal-body">${bodyHtml}</div>
      </div>
    `;
    modalRoot.hidden = false;
    modalRoot.querySelector('#modal-close-x').addEventListener('click', closeModal);
    modalRoot.onclick = (e) => {
      if (e.target === modalRoot) closeModal();
    };
    onMount(modalRoot.querySelector('#modal-body'));
  }

  function buildBoxSelectOptions(selectedId = null, excludeIds = []) {
    const state = Store.getState();
    let opts = `<option value="">— Sem caixinha específica —</option>`;
    function walk(parentId, depth) {
      const children = Store.getChildren(parentId);
      for (const b of children) {
        if (excludeIds.includes(b.id)) continue;
        const pad = '— '.repeat(depth);
        opts += `<option value="${escapeHtml(b.id)}" ${selectedId === b.id ? 'selected' : ''}>${pad}${escapeHtml(b.icon)} ${escapeHtml(b.title)}</option>`;
        walk(b.id, depth + 1);
      }
    }
    walk(null, 0);
    return opts;
  }

  function openBoxModal({ parentId = null, editBoxId = null } = {}) {
    const editing = editBoxId ? Store.getBox(editBoxId) : null;
    let chosenIcon = editing ? editing.icon : '📦';
    let chosenColor = editing ? editing.color : (parentId ? Store.getRootColor(parentId) : 'blue');

    const excludeIds = editing ? Store.getDescendantIds(editing.id) : [];
    const currentParent = editing ? editing.parentId : parentId;

    const iconsHtml = Store.ICON_PRESETS.map((ic) => `
      <button type="button" class="emoji-option ${ic === chosenIcon ? 'selected' : ''}" data-emoji="${ic}">${ic}</button>
    `).join('');

    const colorsHtml = Object.entries(Store.BOX_COLORS).map(([key, info]) => `
      <button type="button" class="color-swatch ${key === chosenColor ? 'selected' : ''}" data-color="${key}" style="background:${info.hex};" title="${info.label}"></button>
    `).join('');

    showModal(editing ? `Editar Caixinha` : (parentId ? `Nova Sub-caixinha` : `Nova Caixinha Principal`), `
      <form id="box-form">
        <div class="form-group">
          <label>Nome da Caixinha</label>
          <input class="form-control" id="bf-title" required placeholder="Ex: Veículos, Carro, Meta Quest 3..." value="${escapeHtml(editing?.title || '')}" />
        </div>
        <div class="form-group">
          <label>Fica dentro de (Pasta Pai)</label>
          <select class="form-control" id="bf-parent">
            <option value="">🌐 Raiz (Caixinha Principal)</option>
            ${buildBoxSelectOptions(currentParent, excludeIds).replace('<option value="">— Sem caixinha específica —</option>', '')}
          </select>
        </div>
        <div class="form-group">
          <label>Descrição curta (opcional)</label>
          <input class="form-control" id="bf-desc" placeholder="Para que serve este espaço?" value="${escapeHtml(editing?.description || '')}" />
        </div>
        <div class="form-group">
          <label>Ícone</label>
          <div class="emoji-grid" id="bf-emojis">${iconsHtml}</div>
        </div>
        <div class="form-group">
          <label>Cor da Caixinha</label>
          <div class="color-grid" id="bf-colors">${colorsHtml}</div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="bf-cancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">${editing ? 'Salvar Alterações' : 'Criar Caixinha'}</button>
        </div>
      </form>
    `, (body) => {
      const titleInput = body.querySelector('#bf-title');
      setTimeout(() => titleInput.focus(), 40);

      body.querySelectorAll('.emoji-option').forEach((btn) => {
        btn.addEventListener('click', () => {
          chosenIcon = btn.dataset.emoji;
          body.querySelectorAll('.emoji-option').forEach((b) => b.classList.toggle('selected', b === btn));
        });
      });

      body.querySelectorAll('.color-swatch').forEach((btn) => {
        btn.addEventListener('click', () => {
          chosenColor = btn.dataset.color;
          body.querySelectorAll('.color-swatch').forEach((b) => b.classList.toggle('selected', b === btn));
        });
      });

      body.querySelector('#bf-cancel').addEventListener('click', closeModal);
      body.querySelector('#box-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const title = titleInput.value.trim();
        if (!title) return;
        const pId = body.querySelector('#bf-parent').value || null;
        const desc = body.querySelector('#bf-desc').value.trim();

        if (editing) {
          Store.updateBox(editing.id, { title, parentId: pId, description: desc, icon: chosenIcon, color: chosenColor });
          showToast('Caixinha atualizada!');
        } else {
          Store.createBox({ title, parentId: pId, description: desc, icon: chosenIcon, color: chosenColor });
          showToast('Caixinha criada!');
        }
        closeModal();
      });
    });
  }

  function openTableColumnModal(boxId, blockId, colId) {
    const box = Store.getBox(boxId);
    const block = box?.blocks.find((b) => b.id === blockId);
    if (!block) return;
    const col = colId ? block.columns.find((c) => c.id === colId) : null;

    showModal(col ? 'Editar Coluna' : 'Nova Coluna da Tabela', `
      <form id="col-form">
        <div class="form-group">
          <label>Nome da Coluna</label>
          <input class="form-control" id="cf-name" required value="${escapeHtml(col?.name || '')}" placeholder="Ex: Preço, Quantidade, Total..." />
        </div>
        <div class="form-group">
          <label>Tipo de Dado</label>
          <select class="form-control" id="cf-kind">
            <option value="text" ${col?.kind === 'text' ? 'selected' : ''}>Texto livre</option>
            <option value="number" ${col?.kind === 'number' ? 'selected' : ''}>Número (soma no rodapé)</option>
            <option value="currency" ${col?.kind === 'currency' ? 'selected' : ''}>Dinheiro R$ (soma no rodapé)</option>
            <option value="formula" ${col?.kind === 'formula' ? 'selected' : ''}>Fórmula automática (fx)</option>
          </select>
        </div>
        <div class="form-group" id="cf-formula-wrap" ${col?.kind === 'formula' ? '' : 'hidden'}>
          <label>Fórmula (use <code>col1</code>, <code>col2</code>...)</label>
          <input class="form-control" id="cf-formula" value="${escapeHtml(col?.formula || 'col2 * col3')}" placeholder="Ex: col2 * col3" />
          <small style="color:var(--text-muted);font-size:12px;">Colunas atuais: ${block.columns.map((c, i) => `col${i + 1} (${escapeHtml(c.name)})`).join(', ')}</small>
        </div>
        <div class="modal-footer" style="justify-content:space-between;">
          ${col && block.columns.length > 1 ? `<button type="button" class="btn btn-danger" id="cf-del">Excluir Coluna</button>` : '<span></span>'}
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary" id="cf-cancel">Cancelar</button>
            <button type="submit" class="btn btn-primary">Salvar</button>
          </div>
        </div>
      </form>
    `, (body) => {
      const kindSel = body.querySelector('#cf-kind');
      const formulaWrap = body.querySelector('#cf-formula-wrap');
      kindSel.addEventListener('change', () => {
        formulaWrap.hidden = kindSel.value !== 'formula';
      });
      body.querySelector('#cf-cancel').addEventListener('click', closeModal);
      body.querySelector('#cf-del')?.addEventListener('click', () => {
        Store.updateBlock(boxId, blockId, (b) => {
          b.columns = b.columns.filter((c) => c.id !== col.id);
        });
        closeModal();
      });
      body.querySelector('#col-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = body.querySelector('#cf-name').value.trim();
        const kind = kindSel.value;
        const formula = body.querySelector('#cf-formula').value.trim();
        Store.updateBlock(boxId, blockId, (b) => {
          if (col) {
            const target = b.columns.find((c) => c.id === col.id);
            if (target) {
              target.name = name;
              target.kind = kind;
              if (kind === 'formula') target.formula = formula;
            }
          } else {
            b.columns.push({ id: Store.shortId('col'), name, kind, formula: kind === 'formula' ? formula : undefined });
          }
        });
        closeModal();
      });
    });
  }

  function openTransactionModal(defaults = {}) {
    showModal('Registrar Entrada ou Saída', `
      <form id="tx-form">
        <div class="form-row">
          <div class="form-group">
            <label>Tipo</label>
            <select class="form-control" id="tx-type">
              <option value="expense" ${defaults.type !== 'income' ? 'selected' : ''}>⬇️ Saída (Gasto)</option>
              <option value="income" ${defaults.type === 'income' ? 'selected' : ''}>⬆️ Entrada (Receita)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Valor (R$ ou conta)</label>
            <input class="form-control" id="tx-amount" required placeholder="Ex: 250 ou 120 + 80" value="${escapeHtml(defaults.amount ? String(defaults.amount) : '')}" />
          </div>
        </div>
        <div class="form-group">
          <label>Descrição</label>
          <input class="form-control" id="tx-title" required placeholder="Ex: Salário, Mercado, Gasolina..." value="${escapeHtml(defaults.title || '')}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Data</label>
            <input class="form-control" type="date" id="tx-date" value="${escapeHtml(defaults.date || Store.todayISO())}" />
          </div>
          <div class="form-group">
            <label>Vincular à Caixinha</label>
            <select class="form-control" id="tx-box">${buildBoxSelectOptions(defaults.boxId || null)}</select>
          </div>
        </div>
        <div class="form-group">
          <label>Observação (opcional)</label>
          <input class="form-control" id="tx-note" placeholder="Detalhes extras..." />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="tx-cancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Salvar no Histórico</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#tx-cancel').addEventListener('click', closeModal);
      body.querySelector('#tx-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const amount = Calc.parseFlexibleNumber(body.querySelector('#tx-amount').value);
        Store.addTransaction({
          type: body.querySelector('#tx-type').value,
          amount,
          title: body.querySelector('#tx-title').value,
          date: body.querySelector('#tx-date').value,
          boxId: body.querySelector('#tx-box').value || null,
          note: body.querySelector('#tx-note').value
        });
        showToast('Lançamento salvo no histórico!');
        closeModal();
      });
    });
  }

  function openFixedDebtModal(defaults = {}) {
    showModal('Nova Dívida Futura Certa', `
      <form id="fd-form">
        <div class="form-group">
          <label>O que é? (Compromisso certo)</label>
          <input class="form-control" id="fd-title" required placeholder="Ex: Aluguel, IPVA, Seguro..." value="${escapeHtml(defaults.title || '')}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Valor (R$ ou conta)</label>
            <input class="form-control" id="fd-amount" required placeholder="Ex: 1800" value="${escapeHtml(defaults.amount ? String(defaults.amount) : '')}" />
          </div>
          <div class="form-group">
            <label>Vencimento</label>
            <input class="form-control" type="date" id="fd-date" value="${Store.todayISO(10)}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Frequência</label>
            <select class="form-control" id="fd-rec">
              <option value="monthly">Mensal (fixa)</option>
              <option value="installment">Parcelada</option>
              <option value="once">Única</option>
            </select>
          </div>
          <div class="form-group">
            <label>Caixinha vinculada</label>
            <select class="form-control" id="fd-box">${buildBoxSelectOptions(defaults.boxId || null)}</select>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="fd-cancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Adicionar Dívida Certa</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#fd-cancel').addEventListener('click', closeModal);
      body.querySelector('#fd-form').addEventListener('submit', (e) => {
        e.preventDefault();
        Store.addFixedDebt({
          title: body.querySelector('#fd-title').value,
          amount: Calc.parseFlexibleNumber(body.querySelector('#fd-amount').value),
          dueDate: body.querySelector('#fd-date').value,
          recurrence: body.querySelector('#fd-rec').value,
          boxId: body.querySelector('#fd-box').value || null
        });
        showToast('Dívida futura certa adicionada!');
        closeModal();
      });
    });
  }

  function openOptionalPlanModal(defaults = {}) {
    showModal('Novo Plano: Posso ou Não Fazer?', `
      <form id="op-form">
        <div class="form-group">
          <label>O que você está pensando em fazer/comprar?</label>
          <input class="form-control" id="op-title" required placeholder="Ex: Consertar carro, Meta Quest 3..." value="${escapeHtml(defaults.title || '')}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Valor Total (R$ ou conta)</label>
            <input class="form-control" id="op-amount" required placeholder="Ex: 3200" value="${escapeHtml(defaults.amount ? String(defaults.amount) : '')}" />
          </div>
          <div class="form-group">
            <label>Parcelas (1 = à vista)</label>
            <input class="form-control" type="number" min="1" max="60" id="op-inst" value="1" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Prioridade</label>
            <select class="form-control" id="op-prio">
              <option value="high">Alta (importante)</option>
              <option value="medium" selected>Média</option>
              <option value="low">Baixa (desejo)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Caixinha vinculada</label>
            <select class="form-control" id="op-box">${buildBoxSelectOptions(defaults.boxId || null)}</select>
          </div>
        </div>
        <div class="form-group">
          <label>Observação</label>
          <input class="form-control" id="op-note" placeholder="Ex: Só fechar se sobrar reserva..." />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="op-cancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Adicionar ao Simulador</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#op-cancel').addEventListener('click', closeModal);
      body.querySelector('#op-form').addEventListener('submit', (e) => {
        e.preventDefault();
        Store.addOptionalPlan({
          title: body.querySelector('#op-title').value,
          amount: Calc.parseFlexibleNumber(body.querySelector('#op-amount').value),
          installments: Number(body.querySelector('#op-inst').value) || 1,
          priority: body.querySelector('#op-prio').value,
          boxId: body.querySelector('#op-box').value || null,
          note: body.querySelector('#op-note').value,
          simulated: true
        });
        showToast('Adicionado ao simulador!');
        closeModal();
      });
    });
  }

  function openFinanceQuickChoice({ title, amount, boxId }) {
    showModal('Usar valor nas Finanças', `
      <p style="margin-top:0;color:var(--text-muted);">Como você deseja registrar <strong>${escapeHtml(title)}</strong> (${Calc.formatBRL(amount)})?</p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button class="btn btn-secondary" id="qc-tx">📜 Lançar no Histórico (Entrada/Saída)</button>
        <button class="btn btn-secondary" id="qc-debt">📌 Adicionar como Dívida Futura Certa</button>
        <button class="btn btn-primary" id="qc-plan">🤔 Simular em "Posso ou Não Fazer?"</button>
      </div>
    `, (body) => {
      body.querySelector('#qc-tx').addEventListener('click', () => openTransactionModal({ title, amount, boxId }));
      body.querySelector('#qc-debt').addEventListener('click', () => openFixedDebtModal({ title, amount, boxId }));
      body.querySelector('#qc-plan').addEventListener('click', () => openOptionalPlanModal({ title, amount, boxId }));
    });
  }

  function openBackupModal() {
    showModal('Backup, Exportar e Dados', `
      <p style="margin-top:0;color:var(--text-muted);font-size:13.5px;">
        Seus dados ficam salvos automaticamente neste navegador. Use a exportação abaixo para levar suas caixinhas entre computador, tablet e celular.
      </p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button class="btn btn-primary" id="bk-export">⬇️ Baixar Backup (.json)</button>
        <label class="btn btn-secondary" style="cursor:pointer;">
          ⬆️ Restaurar de arquivo (.json)
          <input type="file" id="bk-import-file" accept=".json,application/json" hidden />
        </label>
        <hr style="width:100%;border:none;border-top:1px solid var(--border);margin:6px 0;" />
        <button class="btn btn-secondary" id="bk-seed">✨ Restaurar Exemplos Iniciais</button>
        <button class="btn btn-danger" id="bk-clear">🗑️ Começar do Zero (Apagar Tudo)</button>
      </div>
    `, (body) => {
      body.querySelector('#bk-export').addEventListener('click', () => {
        const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `caixinhas-backup-${Store.todayISO()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Backup exportado!');
      });

      body.querySelector('#bk-import-file').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            Store.importJSON(String(reader.result));
            showToast('Dados importados com sucesso!');
            closeModal();
          } catch (err) {
            alert(err.message || 'Erro ao importar backup.');
          }
        };
        reader.readAsText(file);
      });

      body.querySelector('#bk-seed').addEventListener('click', () => {
        if (confirm('Substituir os dados atuais pelos exemplos iniciais?')) {
          Store.resetToSeed();
          closeModal();
          showToast('Exemplos restaurados!');
        }
      });

      body.querySelector('#bk-clear').addEventListener('click', () => {
        if (confirm('Apagar TODAS as caixinhas e registros financeiros para começar em branco?')) {
          Store.resetToEmpty();
          closeModal();
          showToast('Tudo limpo — pronto para começar!');
        }
      });
    });
  }

  // ---- Cloud & Auth UI ----
  let conflictModalShown = false;

  function renderCloudChip(info = Cloud?.getStatus?.()) {
    if (!cloudStatusChip || !cloudStatusLabel || !info) return;
    cloudStatusChip.className = `cloud-chip ${info.status || ''}`;
    if (info.pendingConflict && !conflictModalShown) {
      conflictModalShown = true;
      openConflictModal(info.pendingConflict);
    }
    if (!info.pendingConflict) {
      conflictModalShown = false;
    }
    if (info.user) {
      cloudStatusLabel.textContent = info.message || 'Sincronizado';
      cloudStatusChip.title = `Conectado como ${info.user.email} (${info.message})`;
    } else if (info.configured) {
      cloudStatusLabel.textContent = 'Entrar na nuvem';
      cloudStatusChip.title = 'Clique para entrar ou criar sua conta Supabase';
    } else {
      cloudStatusLabel.textContent = 'Modo local';
      cloudStatusChip.title = 'Clique para conectar ao Supabase';
    }
  }

  function downloadLocalBackupFile() {
    const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caixinhas-backup-antes-sync-${Store.todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openConflictModal(conflict) {
    if (!conflict) return;
    const loc = conflict.localCount;
    const rem = conflict.remoteCount;
    showModal('Dados locais e na nuvem encontrados', `
      <p style="margin-top:0;font-size:13.5px;color:var(--text-muted);">
        Você editou dados localmente enquanto esta conta já possui registros na nuvem. Escolha como deseja resolver sem perder nada:
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
        <div style="padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);font-size:12.5px;">
          <strong>💻 Neste aparelho</strong>
          <div>${loc.boxes} caixinha(s)</div>
          <div>${loc.transactions} lançamento(s)</div>
          <div>${loc.fixedDebts} dívida(s) • ${loc.optionalPlans} plano(s)</div>
        </div>
        <div style="padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);font-size:12.5px;">
          <strong>☁️ Na nuvem</strong>
          <div>${rem.boxes} caixinha(s)</div>
          <div>${rem.transactions} lançamento(s)</div>
          <div>${rem.fixedDebts} dívida(s) • ${rem.optionalPlans} plano(s)</div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button class="btn btn-primary" id="cf-merge">🔀 Mesclar tudo (Recomendado — mantém os dois)</button>
        <button class="btn btn-secondary" id="cf-cloud">☁️ Usar só da nuvem (baixar backup local .json antes)</button>
        <button class="btn btn-secondary" id="cf-local">💻 Manter só dados locais e enviar para nuvem</button>
      </div>
    `, (body) => {
      body.querySelector('#cf-merge').addEventListener('click', async () => {
        await Cloud.resolveConflict('merge');
        showToast('Dados mesclados e sincronizados!');
        closeModal();
      });
      body.querySelector('#cf-cloud').addEventListener('click', async () => {
        downloadLocalBackupFile();
        await Cloud.resolveConflict('cloud');
        showToast('Backup local baixado e nuvem carregada!');
        closeModal();
      });
      body.querySelector('#cf-local').addEventListener('click', async () => {
        await Cloud.resolveConflict('local');
        showToast('Dados locais enviados para a nuvem!');
        closeModal();
      });
    });
  }

  function openCloudModal() {
    const info = Cloud.getStatus();
    if (info.pendingConflict) {
      openConflictModal(info.pendingConflict);
      return;
    }

    if (info.user) {
      const lastSync = info.lastSyncedAt ? info.lastSyncedAt.toLocaleTimeString('pt-BR') : 'Agora';
      showModal('Conta & Nuvem (Supabase)', `
        <div style="padding:14px;border-radius:12px;background:var(--bg);border:1px solid var(--border);margin-bottom:16px;">
          <div style="font-size:12.5px;color:var(--text-muted);">Conectado como:</div>
          <strong style="font-size:15px;">${escapeHtml(info.user.email)}</strong>
          <div style="font-size:12.5px;margin-top:6px;color:var(--success);">Status: ${escapeHtml(info.message)} • Última sync: ${lastSync}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <button class="btn btn-primary" id="cl-push">⬆️ Enviar dados locais agora</button>
          <button class="btn btn-secondary" id="cl-pull">⬇️ Baixar versão mais recente da nuvem</button>
          <button class="btn btn-secondary" id="cl-test">🔍 Testar conexão e leitura no banco</button>
          <div id="cl-test-result" style="font-size:12.5px;"></div>
          <hr style="width:100%;border:none;border-top:1px solid var(--border);margin:4px 0;" />
          <button class="btn btn-danger" id="cl-signout">Sair da conta</button>
        </div>
      `, (body) => {
        body.querySelector('#cl-push').addEventListener('click', async () => {
          await Cloud.pushToCloud();
          showToast('Sincronizado com o PostgreSQL!');
          closeModal();
        });
        body.querySelector('#cl-pull').addEventListener('click', async () => {
          const res = await Cloud.pullFromCloud({ promptIfEmpty: false });
          if (res.ok) showToast('Dados atualizados da nuvem!');
          closeModal();
        });
        body.querySelector('#cl-test').addEventListener('click', async () => {
          const out = body.querySelector('#cl-test-result');
          out.style.color = 'var(--text-muted)';
          out.textContent = 'Testando...';
          const res = await Cloud.testConnection();
          out.style.color = res.ok ? 'var(--success)' : 'var(--danger)';
          out.textContent = res.message;
        });
        body.querySelector('#cl-signout').addEventListener('click', async () => {
          await Cloud.signOut();
          showToast('Você saiu da conta.');
          closeModal();
        });
      });
      return;
    }

    showModal('Sincronizar na Nuvem (Supabase)', `
      <p style="margin-top:0;font-size:13.5px;color:var(--text-muted);">
        Entre com sua conta para manter suas caixinhas, cálculos e finanças sincronizados entre computador, tablet e celular.
      </p>

      ${info.configured ? `
        <form id="auth-form">
          <div class="form-group">
            <label>E-mail</label>
            <input class="form-control" type="email" id="auth-email" required placeholder="seu@email.com" />
          </div>
          <div class="form-group">
            <label>Senha (mín. 6 caracteres)</label>
            <input class="form-control" type="password" id="auth-pass" placeholder="••••••••" />
          </div>
          <div id="auth-feedback" style="font-size:13px;margin-bottom:10px;"></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="submit" class="btn btn-primary" id="auth-signin-btn">Entrar</button>
            <button type="button" class="btn btn-secondary" id="auth-signup-btn">Criar Conta</button>
            <button type="button" class="btn btn-secondary" id="auth-magic-btn">Enviar Link Mágico</button>
          </div>
        </form>
        <hr style="width:100%;border:none;border-top:1px solid var(--border);margin:16px 0;" />
      ` : `
        <div style="padding:12px;border-radius:10px;background:var(--warning-soft);font-size:13px;margin-bottom:14px;">
          <strong>Conexão ainda não configurada:</strong> cole sua <code>Project URL</code> e <code>Publishable Key</code> do Supabase abaixo (ou preencha em <code>js/config.js</code> / GitHub Actions).
        </div>
      `}

      <details ${info.configured ? '' : 'open'}>
        <summary style="cursor:pointer;font-weight:650;font-size:13px;color:var(--text-muted);">⚙️ Configurar URL e Publishable Key do Supabase</summary>
        <form id="cfg-form" style="margin-top:12px;">
          <div class="form-group">
            <label>Project URL (Supabase)</label>
            <input class="form-control" id="cfg-url" required placeholder="https://xxxxx.supabase.co" value="${escapeHtml(info.config.supabaseUrl || '')}" />
          </div>
          <div class="form-group">
            <label>Publishable Key / Anon Key</label>
            <input class="form-control" id="cfg-key" required placeholder="sb_publishable_... ou eyJhbGci..." value="${escapeHtml(info.config.supabaseKey || '')}" />
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">Salvar Conexão</button>
          </div>
        </form>
      </details>
    `, (body) => {
      const authForm = body.querySelector('#auth-form');
      if (authForm) {
        const emailEl = body.querySelector('#auth-email');
        const passEl = body.querySelector('#auth-pass');
        const fbEl = body.querySelector('#auth-feedback');

        const setFb = (msg, isErr = false) => {
          fbEl.style.color = isErr ? 'var(--danger)' : 'var(--success)';
          fbEl.textContent = msg;
        };

        authForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            setFb('Entrando...');
            await Cloud.signIn(emailEl.value, passEl.value);
            showToast('Conectado à nuvem!');
            closeModal();
          } catch (err) {
            setFb(err.message || 'Erro ao entrar', true);
          }
        });

        body.querySelector('#auth-signup-btn').addEventListener('click', async () => {
          if (!emailEl.value || passEl.value.length < 6) {
            setFb('Informe um e-mail válido e senha com pelo menos 6 caracteres.', true);
            return;
          }
          try {
            const data = await Cloud.signUp(emailEl.value, passEl.value);
            if (data.session) {
              await Cloud.pullFromCloud();
              showToast('Conta criada e sincronizada!');
              closeModal();
            } else {
              setFb('Conta criada! Verifique seu e-mail para confirmar o cadastro.');
            }
          } catch (err) {
            setFb(err.message || 'Erro ao criar conta', true);
          }
        });

        body.querySelector('#auth-magic-btn').addEventListener('click', async () => {
          if (!emailEl.value) {
            setFb('Digite seu e-mail primeiro.', true);
            return;
          }
          try {
            await Cloud.sendMagicLink(emailEl.value);
            setFb('Link mágico enviado! Abra o link no seu e-mail.');
          } catch (err) {
            setFb(err.message || 'Erro ao enviar link', true);
          }
        });
      }

      body.querySelector('#cfg-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await Cloud.saveManualConfig(
          body.querySelector('#cfg-url').value,
          body.querySelector('#cfg-key').value
        );
        showToast('Conexão Supabase salva!');
        openCloudModal();
      });
    });
  }

  // ---- Floating Calculator Logic ----
  function updateCalcPreview() {
    const res = Calc.evaluate(calcExprInput.value);
    if (res.empty) {
      calcLiveResult.textContent = 'R$ 0,00';
      calcLiveResult.style.color = 'var(--accent)';
    } else if (res.ok) {
      calcLiveResult.textContent = Calc.formatBRL(res.value);
      calcLiveResult.style.color = 'var(--accent)';
    } else {
      calcLiveResult.textContent = res.error;
      calcLiveResult.style.color = 'var(--danger)';
    }
  }

  function renderCalcHistory() {
    const { calcHistory } = Store.getState();
    calcHistoryList.innerHTML = '';
    if (!calcHistory.length) {
      calcHistoryList.innerHTML = `<div style="font-size:12px;color:var(--text-soft);">Sem contas recentes.</div>`;
      return;
    }
    calcHistory.forEach((item) => {
      const div = document.createElement('div');
      div.className = 'calc-hist-item';
      div.innerHTML = `<span>${escapeHtml(item.expr)}</span><strong>${Calc.formatNumber(item.value)}</strong>`;
      div.addEventListener('click', () => {
        calcExprInput.value = item.expr;
        updateCalcPreview();
      });
      calcHistoryList.appendChild(div);
    });
  }

  function commitCalcToHistory() {
    const expr = calcExprInput.value.trim();
    if (!expr) return;
    const res = Calc.evaluate(expr);
    if (res.ok && !res.empty) {
      Store.pushCalcHistory(expr, res.value);
      calcExprInput.value = String(res.value).replace('.', ',');
      updateCalcPreview();
    }
  }

  function toggleCalcDrawer(forceOpen) {
    const shouldOpen = forceOpen !== undefined ? forceOpen : calcDrawer.hidden;
    calcDrawer.hidden = !shouldOpen;
    if (shouldOpen) {
      setTimeout(() => calcExprInput.focus(), 50);
    }
  }

  function wireStaticEvents() {
    $('#open-sidebar-btn').addEventListener('click', openSidebar);
    $('#close-sidebar-btn').addEventListener('click', closeSidebar);
    sidebarBackdrop.addEventListener('click', closeSidebar);

    $('#brand-home').addEventListener('click', () => {
      Store.setView('dashboard');
      closeSidebar();
    });

    document.querySelectorAll('.nav-pill[data-view], .mobile-nav-btn[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.view === 'mindmap') Store.setMindmapRoot(null);
        Store.setView(btn.dataset.view);
        closeSidebar();
      });
    });

    $('#mobile-boxes-btn').addEventListener('click', openSidebar);
    $('#mobile-calc-btn').addEventListener('click', () => toggleCalcDrawer());

    $('#box-search-input').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderSidebarTree();
    });

    $('#add-root-box-btn').addEventListener('click', () => openBoxModal({ parentId: null }));
    $('#quick-add-box-btn').addEventListener('click', () => {
      const st = Store.getState();
      openBoxModal({ parentId: st.activeView === 'box' ? st.activeBoxId : null });
    });

    $('#quick-balance-chip').addEventListener('click', () => Store.setView('finance'));
    cloudStatusChip?.addEventListener('click', openCloudModal);
    $('#theme-toggle-btn').addEventListener('click', () => Store.toggleTheme());
    $('#backup-btn').addEventListener('click', openBackupModal);

    // Calculator
    $('#open-calc-btn').addEventListener('click', () => toggleCalcDrawer());
    $('#close-calc-btn').addEventListener('click', () => toggleCalcDrawer(false));
    calcExprInput.addEventListener('input', updateCalcPreview);
    calcExprInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitCalcToHistory();
      }
    });

    $('#calc-keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-key]');
      if (!btn) return;
      const key = btn.dataset.key;
      if (key === 'C') {
        calcExprInput.value = '';
      } else if (key === 'BACK') {
        calcExprInput.value = calcExprInput.value.slice(0, -1);
      } else if (key === '=') {
        commitCalcToHistory();
        return;
      } else {
        calcExprInput.value += key;
      }
      updateCalcPreview();
      calcExprInput.focus();
    });

    document.querySelectorAll('.helper-chip[data-insert]').forEach((chip) => {
      chip.addEventListener('click', () => {
        calcExprInput.value = chip.dataset.insert;
        updateCalcPreview();
        calcExprInput.focus();
      });
    });

    $('#calc-copy-btn').addEventListener('click', async () => {
      const res = Calc.evaluate(calcExprInput.value);
      if (res.ok && !res.empty) {
        try {
          await navigator.clipboard.writeText(String(res.value).replace('.', ','));
          showToast('Valor copiado!');
        } catch {
          showToast(`Valor: ${Calc.formatNumber(res.value)}`);
        }
      }
    });

    $('#calc-send-finance-btn').addEventListener('click', () => {
      const res = Calc.evaluate(calcExprInput.value);
      if (!res.ok || res.empty) {
        showToast('Digite um cálculo válido primeiro');
        return;
      }
      const st = Store.getState();
      openFinanceQuickChoice({
        title: calcExprInput.value.trim(),
        amount: res.value,
        boxId: st.activeView === 'box' ? st.activeBoxId : null
      });
    });

    $('#clear-calc-history-btn').addEventListener('click', () => Store.clearCalcHistory());

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!modalRoot.hidden) closeModal();
        else if (!calcDrawer.hidden) toggleCalcDrawer(false);
        else closeSidebar();
      }
    });
  }

  // ---- Main Render Loop ----
  function render() {
    applyTheme();
    renderNavHighlights();
    renderTopbar();
    renderSidebarTree();
    renderCalcHistory();

    const { activeView } = Store.getState();
    if (activeView === 'dashboard') {
      renderDashboard();
    } else if (activeView === 'box') {
      renderBoxView();
    } else if (activeView === 'mindmap') {
      Mindmap.renderMindmapView(mainContentEl, {
        getZoom: () => mindmapZoom,
        setZoom: (z) => {
          mindmapZoom = z;
          render();
        },
        openBoxModal
      });
    } else if (activeView === 'finance') {
      renderFinanceView();
    }
  }

  // Init
  wireStaticEvents();
  Store.subscribe(render);
  render();
  updateCalcPreview();
  if (Cloud) {
    Cloud.subscribeStatus(renderCloudChip);
    renderCloudChip();
    Cloud.init();
  }
})(window);
