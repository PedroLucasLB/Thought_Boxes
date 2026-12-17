(function (global) {
  'use strict';

  const NODE_W = 210;
  const NODE_H = 62;
  const H_GAP = 72;
  const V_GAP = 22;

  function buildTreeLayout(rootBoxId = null) {
    const Store = global.ThoughtsStore;
    const state = Store.getState();

    function makeTreeNode(box) {
      const children = Store.getChildren(box.id).map(makeTreeNode);
      return {
        id: box.id,
        title: box.title,
        icon: box.icon,
        color: box.color,
        isRootVirtual: false,
        blocksCount: (box.blocks || []).length,
        subCount: children.length,
        children
      };
    }

    let rootNode;
    if (rootBoxId) {
      const target = Store.getBox(rootBoxId);
      if (target) {
        rootNode = makeTreeNode(target);
      }
    }

    if (!rootNode) {
      const roots = Store.getChildren(null).map(makeTreeNode);
      rootNode = {
        id: '__root__',
        title: 'Minha Mente',
        icon: '🧠',
        color: 'blue',
        isRootVirtual: true,
        blocksCount: 0,
        subCount: roots.length,
        children: roots
      };
    }

    // Measure subtree height in leaf units
    function measureHeight(node) {
      if (!node.children.length) {
        node.subtreeH = NODE_H;
        return node.subtreeH;
      }
      let total = 0;
      node.children.forEach((child, idx) => {
        total += measureHeight(child);
        if (idx > 0) total += V_GAP;
      });
      node.subtreeH = Math.max(NODE_H, total);
      return node.subtreeH;
    }

    measureHeight(rootNode);

    const nodes = [];
    const edges = [];
    let maxX = 0;
    let maxY = 0;

    function assignCoords(node, depth, topY) {
      const x = depth * (NODE_W + H_GAP) + 20;
      const y = topY + (node.subtreeH - NODE_H) / 2;
      node.x = x;
      node.y = y;
      nodes.push(node);

      maxX = Math.max(maxX, x + NODE_W + 40);
      maxY = Math.max(maxY, y + NODE_H + 40);

      let cursorY = topY;
      for (const child of node.children) {
        assignCoords(child, depth + 1, cursorY);
        edges.push({ from: node, to: child });
        cursorY += child.subtreeH + V_GAP;
      }
    }

    assignCoords(rootNode, 0, 20);

    return {
      nodes,
      edges,
      width: Math.max(maxX, 540),
      height: Math.max(maxY, 340),
      totalBoxes: state.boxes.length
    };
  }

  function renderMindmapView(container, callbacks) {
    const Store = global.ThoughtsStore;
    const state = Store.getState();
    const zoom = callbacks.getZoom ? callbacks.getZoom() : 1;
    const layout = buildTreeLayout(state.mindmapRootId);

    const focusedBox = state.mindmapRootId ? Store.getBox(state.mindmapRootId) : null;

    container.innerHTML = '';

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'mindmap-toolbar';
    toolbar.innerHTML = `
      <div>
        <h2 style="margin:0;font-size:19px;">🌿 Mapa Mental &amp; Árvore ${focusedBox ? `— ${escapeHtml(focusedBox.icon)} ${escapeHtml(focusedBox.title)}` : 'Completa'}</h2>
        <span style="font-size:12.5px;color:var(--text-muted);">Clique em qualquer caixinha para abrir ou no <strong>+</strong> para criar sub-caixinhas infinitas.</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        ${focusedBox ? `<button class="btn btn-secondary btn-sm" id="mm-show-all-btn">Ver Mapa Completo</button>` : ''}
        <button class="btn btn-secondary btn-sm" id="mm-zoom-out">−</button>
        <span style="font-size:12.5px;font-weight:700;min-width:44px;text-align:center;">${Math.round(zoom * 100)}%</span>
        <button class="btn btn-secondary btn-sm" id="mm-zoom-in">+</button>
        <button class="btn btn-primary btn-sm" id="mm-add-root-btn">+ Nova Caixinha</button>
      </div>
    `;
    container.appendChild(toolbar);

    toolbar.querySelector('#mm-zoom-out')?.addEventListener('click', () => callbacks.setZoom(Math.max(0.5, zoom - 0.12)));
    toolbar.querySelector('#mm-zoom-in')?.addEventListener('click', () => callbacks.setZoom(Math.min(1.5, zoom + 0.12)));
    toolbar.querySelector('#mm-show-all-btn')?.addEventListener('click', () => Store.setMindmapRoot(null));
    toolbar.querySelector('#mm-add-root-btn')?.addEventListener('click', () => {
      callbacks.openBoxModal({ parentId: state.mindmapRootId || null });
    });

    const viewport = document.createElement('div');
    viewport.className = 'mindmap-viewport';

    const stage = document.createElement('div');
    stage.className = 'mindmap-stage';
    stage.style.width = `${layout.width}px`;
    stage.style.height = `${layout.height}px`;
    stage.style.transform = `scale(${zoom})`;

    // SVG Edges
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'mindmap-svg');
    svg.setAttribute('width', layout.width);
    svg.setAttribute('height', layout.height);

    for (const edge of layout.edges) {
      const x1 = edge.from.x + NODE_W;
      const y1 = edge.from.y + NODE_H / 2;
      const x2 = edge.to.x;
      const y2 = edge.to.y + NODE_H / 2;
      const mx = (x1 + x2) / 2;

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`);
      path.setAttribute('fill', 'none');
      const colorInfo = Store.BOX_COLORS[edge.to.color] || Store.BOX_COLORS.blue;
      path.setAttribute('stroke', colorInfo.hex);
      path.setAttribute('stroke-opacity', '0.45');
      path.setAttribute('stroke-width', '2.5');
      svg.appendChild(path);
    }

    stage.appendChild(svg);

    // HTML Nodes
    for (const node of layout.nodes) {
      const colorInfo = Store.BOX_COLORS[node.color] || Store.BOX_COLORS.blue;
      const el = document.createElement('div');
      el.className = `mindmap-node ${node.isRootVirtual ? 'root-node' : ''}`;
      el.style.left = `${node.x}px`;
      el.style.top = `${node.y}px`;
      el.style.height = `${NODE_H}px`;
      el.style.setProperty('--box-color', colorInfo.hex);
      el.style.setProperty('--box-border', colorInfo.border);

      const subInfo = node.isRootVirtual
        ? `${node.subCount} pastas principais`
        : `${node.subCount} sub • ${node.blocksCount} blocos`;

      el.innerHTML = `
        <span class="mindmap-node-icon">${escapeHtml(node.icon)}</span>
        <div class="mindmap-node-info">
          <div class="mindmap-node-title">${escapeHtml(node.title)}</div>
          <div class="mindmap-node-sub">${subInfo}</div>
        </div>
        <button class="mindmap-node-add" title="Criar sub-caixinha aqui">+</button>
      `;

      el.addEventListener('click', (e) => {
        if (e.target.closest('.mindmap-node-add')) {
          e.stopPropagation();
          callbacks.openBoxModal({ parentId: node.isRootVirtual ? null : node.id });
          return;
        }
        if (!node.isRootVirtual) {
          Store.setView('box', node.id);
        }
      });

      stage.appendChild(el);
    }

    viewport.appendChild(stage);
    container.appendChild(viewport);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  global.ThoughtsMindmap = {
    renderMindmapView
  };
})(window);
