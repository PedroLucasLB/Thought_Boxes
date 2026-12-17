(function (global) {
  'use strict';

  const CFG_STORAGE_KEY = 'caixinhas_supabase_cfg_v1';
  const PENDING_SYNC_KEY = 'caixinhas_pending_sync_v1';
  const SYNC_META_KEY = 'caixinhas_sync_meta_v1';
  const LAST_USER_KEY = 'caixinhas_last_user_v1';

  let client = null;
  let currentUser = null;
  let currentConfig = { supabaseUrl: '', supabaseKey: '' };
  let syncStatus = 'local'; // 'local' | 'unconfigured' | 'syncing' | 'synced' | 'offline' | 'error'
  let syncMessage = 'Modo local';
  let lastSyncedAt = null;
  let pushTimer = null;
  let realtimePullTimer = null;
  let realtimeChannel = null;
  let isApplyingRemote = false;
  let isPushing = false;
  let lastLocalPushAt = 0;
  let pendingConflict = null;

  const statusListeners = new Set();
  const knownIds = {
    boxes: new Set(),
    blocks: new Set(),
    fixedDebts: new Set(),
    transactions: new Set(),
    optionalPlans: new Set()
  };
  const pendingDeletes = {
    boxes: new Set(),
    blocks: new Set(),
    fixedDebts: new Set(),
    transactions: new Set(),
    optionalPlans: new Set()
  };

  function emitStatus() {
    const info = getStatus();
    for (const fn of statusListeners) {
      try {
        fn(info);
      } catch (e) {
        console.error(e);
      }
    }
  }

  function setStatus(status, message) {
    syncStatus = status;
    syncMessage = message;
    emitStatus();
  }

  function getStatus() {
    return {
      configured: Boolean(currentConfig.supabaseUrl && currentConfig.supabaseKey),
      sdkLoaded: Boolean(global.supabase && typeof global.supabase.createClient === 'function'),
      user: currentUser,
      status: syncStatus,
      message: syncMessage,
      lastSyncedAt,
      pendingConflict,
      config: currentConfig
    };
  }

  function subscribeStatus(fn) {
    statusListeners.add(fn);
    return () => statusListeners.delete(fn);
  }

  function readLocalCfg() {
    try {
      const raw = localStorage.getItem(CFG_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.supabaseUrl && parsed.supabaseKey) return parsed;
    } catch {}
    return null;
  }

  async function resolveConfig() {
    // 1. Configuração salva pelo usuário diretamente no navegador
    const localCfg = readLocalCfg();
    if (localCfg) return localCfg;

    // 2. Configuração estática em js/config.js (manual ou injetada via GitHub Actions no GitHub Pages)
    const fileCfg = global.CAIXINHAS_CONFIG;
    if (fileCfg && fileCfg.supabaseUrl && fileCfg.supabaseKey) {
      return fileCfg;
    }

    return { supabaseUrl: '', supabaseKey: '' };
  }

  function topologicalBoxes(boxes) {
    const byId = new Map(boxes.map((b) => [b.id, b]));
    const ordered = [];
    const visited = new Set();

    function visit(box) {
      if (!box || visited.has(box.id)) return;
      if (box.parentId && byId.has(box.parentId)) {
        visit(byId.get(box.parentId));
      }
      visited.add(box.id);
      ordered.push(box);
    }

    boxes.forEach(visit);
    return ordered;
  }

  function toBlockPayload(blk) {
    if (blk.type === 'text') return { content: blk.content || '' };
    if (blk.type === 'calc') return { lines: blk.lines || [] };
    if (blk.type === 'table') return { columns: blk.columns || [], rows: blk.rows || [] };
    if (blk.type === 'checklist') return { items: blk.items || [] };
    return {};
  }

  function fromRemoteBlock(row) {
    const p = row.payload || {};
    const base = { id: row.id, type: row.block_type, title: row.title || '' };
    if (row.block_type === 'text') return Object.assign(base, { content: p.content || '' });
    if (row.block_type === 'calc') return Object.assign(base, { lines: Array.isArray(p.lines) ? p.lines : [] });
    if (row.block_type === 'table') return Object.assign(base, { columns: p.columns || [], rows: p.rows || [] });
    if (row.block_type === 'checklist') return Object.assign(base, { items: p.items || [] });
    return base;
  }

  function collectStateIds(state) {
    const blocks = new Set();
    (state.boxes || []).forEach((b) => (b.blocks || []).forEach((blk) => blocks.add(blk.id)));
    return {
      boxes: new Set((state.boxes || []).map((b) => b.id)),
      blocks,
      fixedDebts: new Set((state.fixedDebts || []).map((d) => d.id)),
      transactions: new Set((state.transactions || []).map((t) => t.id)),
      optionalPlans: new Set((state.optionalPlans || []).map((p) => p.id))
    };
  }

  function saveSyncMeta(userId = currentUser?.id || null) {
    try {
      const payload = {
        userId,
        knownIds: {
          boxes: [...knownIds.boxes],
          blocks: [...knownIds.blocks],
          fixedDebts: [...knownIds.fixedDebts],
          transactions: [...knownIds.transactions],
          optionalPlans: [...knownIds.optionalPlans]
        },
        pendingDeletes: {
          boxes: [...pendingDeletes.boxes],
          blocks: [...pendingDeletes.blocks],
          fixedDebts: [...pendingDeletes.fixedDebts],
          transactions: [...pendingDeletes.transactions],
          optionalPlans: [...pendingDeletes.optionalPlans]
        }
      };
      localStorage.setItem(SYNC_META_KEY, JSON.stringify(payload));
    } catch {}
  }

  function loadSyncMeta(userId) {
    const keys = ['boxes', 'blocks', 'fixedDebts', 'transactions', 'optionalPlans'];
    keys.forEach((k) => {
      knownIds[k] = new Set();
      pendingDeletes[k] = new Set();
    });
    try {
      const raw = localStorage.getItem(SYNC_META_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.userId !== userId) return;
      keys.forEach((k) => {
        knownIds[k] = new Set(parsed.knownIds?.[k] || []);
        pendingDeletes[k] = new Set(parsed.pendingDeletes?.[k] || []);
      });
    } catch {}
  }

  function clearSyncMeta() {
    ['boxes', 'blocks', 'fixedDebts', 'transactions', 'optionalPlans'].forEach((k) => {
      knownIds[k] = new Set();
      pendingDeletes[k] = new Set();
    });
    localStorage.removeItem(SYNC_META_KEY);
    localStorage.removeItem(PENDING_SYNC_KEY);
  }

  function queueDeletesFromDiff(state) {
    const cur = collectStateIds(state);
    for (const k of ['boxes', 'blocks', 'fixedDebts', 'transactions', 'optionalPlans']) {
      for (const id of knownIds[k]) {
        if (!cur[k].has(id)) {
          pendingDeletes[k].add(id);
        }
      }
      // If an ID was re-added/present locally, don't delete it
      for (const id of cur[k]) {
        pendingDeletes[k].delete(id);
      }
    }
    saveSyncMeta();
  }

  function refreshKnownIds(state) {
    const cur = collectStateIds(state);
    for (const k of ['boxes', 'blocks', 'fixedDebts', 'transactions', 'optionalPlans']) {
      knownIds[k] = cur[k];
      pendingDeletes[k] = new Set();
    }
    if (currentUser?.id) localStorage.setItem(LAST_USER_KEY, currentUser.id);
    saveSyncMeta();
  }

  async function pullFromCloud({ promptIfEmpty = true } = {}) {
    if (!client || !currentUser) return { ok: false, reason: 'not_signed_in' };

    setStatus('syncing', 'Carregando da nuvem...');
    try {
      const [boxesRes, blocksRes, debtsRes, txRes, plansRes, prefRes] = await Promise.all([
        client.from('boxes').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
        client.from('box_blocks').select('*').order('position', { ascending: true }),
        client.from('fixed_debts').select('*').order('due_date', { ascending: true }),
        client.from('transactions').select('*').order('tx_date', { ascending: false }).order('created_at', { ascending: false }),
        client.from('optional_plans').select('*').order('created_at', { ascending: true }),
        client.from('user_preferences').select('*').eq('user_id', currentUser.id).maybeSingle()
      ]);

      for (const r of [boxesRes, blocksRes, debtsRes, txRes, plansRes, prefRes]) {
        if (r.error) throw r.error;
      }

      const remoteBoxes = boxesRes.data || [];
      const remoteBlocks = blocksRes.data || [];
      const remoteDebts = debtsRes.data || [];
      const remoteTx = txRes.data || [];
      const remotePlans = plansRes.data || [];
      const remotePref = prefRes.data || null;

      const cloudIsEmpty =
        remoteBoxes.length === 0 &&
        remoteDebts.length === 0 &&
        remoteTx.length === 0 &&
        remotePlans.length === 0;

      const localState = global.ThoughtsStore.getState();
      const localHasData =
        (localState.boxes || []).length > 0 ||
        (localState.transactions || []).length > 0 ||
        (localState.fixedDebts || []).length > 0 ||
        (localState.optionalPlans || []).length > 0;

      const lastUserId = localStorage.getItem(LAST_USER_KEY);
      const isDifferentAccount = Boolean(lastUserId && lastUserId !== currentUser.id);

      if (cloudIsEmpty && localHasData && promptIfEmpty && !isDifferentAccount) {
        // First time user logs into a brand new Supabase account while having local boxes:
        // automatically push their local boxes/finances into their cloud account!
        await pushToCloud();
        return { ok: true, migratedLocal: true };
      }

      const blocksByBox = new Map();
      for (const row of remoteBlocks) {
        if (!blocksByBox.has(row.box_id)) blocksByBox.set(row.box_id, []);
        blocksByBox.get(row.box_id).push(fromRemoteBlock(row));
      }

      const assembled = {
        theme: remotePref?.theme || localState.theme || 'light',
        simMode: remotePref?.sim_mode || localState.simMode || 'monthly',
        boxes: remoteBoxes.map((b) => ({
          id: b.id,
          parentId: b.parent_id || null,
          title: b.title,
          icon: b.icon || '📦',
          color: b.color || 'blue',
          description: b.description || '',
          expanded: Boolean(b.expanded),
          createdAt: new Date(b.created_at).getTime(),
          updatedAt: new Date(b.updated_at).getTime(),
          blocks: blocksByBox.get(b.id) || []
        })),
        fixedDebts: remoteDebts.map((d) => ({
          id: d.id,
          title: d.title,
          amount: Number(d.amount) || 0,
          dueDate: d.due_date,
          recurrence: d.recurrence || 'monthly',
          boxId: d.box_id || null,
          paid: Boolean(d.paid),
          paidAt: d.paid_at || undefined
        })),
        transactions: remoteTx.map((t) => ({
          id: t.id,
          type: t.tx_type,
          title: t.title,
          amount: Number(t.amount) || 0,
          date: t.tx_date,
          boxId: t.box_id || null,
          note: t.note || '',
          sourceDebtId: t.source_debt_id || undefined
        })),
        optionalPlans: remotePlans.map((p) => ({
          id: p.id,
          title: p.title,
          amount: Number(p.amount) || 0,
          installments: Number(p.installments) || 1,
          priority: p.priority || 'medium',
          boxId: p.box_id || null,
          simulated: Boolean(p.simulated),
          status: p.status || 'considering',
          note: p.note || ''
        }))
      };

      const remoteBoxIds = new Set(assembled.boxes.map((b) => b.id));
      const remoteTxIds = new Set(assembled.transactions.map((t) => t.id));
      const remoteDebtIds = new Set(assembled.fixedDebts.map((d) => d.id));
      const remotePlanIds = new Set(assembled.optionalPlans.map((p) => p.id));

      const hasLocalOnlyItems =
        (localState.boxes || []).some((b) => !remoteBoxIds.has(b.id)) ||
        (localState.transactions || []).some((t) => !remoteTxIds.has(t.id)) ||
        (localState.fixedDebts || []).some((d) => !remoteDebtIds.has(d.id)) ||
        (localState.optionalPlans || []).some((p) => !remotePlanIds.has(p.id));

      const shouldAskConflict =
        !cloudIsEmpty &&
        localHasData &&
        !localState.isDefaultSeed &&
        promptIfEmpty &&
        (isDifferentAccount || hasLocalOnlyItems || knownIds.boxes.size === 0);

      if (shouldAskConflict) {
        pendingConflict = {
          localCount: {
            boxes: (localState.boxes || []).length,
            transactions: (localState.transactions || []).length,
            fixedDebts: (localState.fixedDebts || []).length,
            optionalPlans: (localState.optionalPlans || []).length
          },
          remoteCount: {
            boxes: assembled.boxes.length,
            transactions: assembled.transactions.length,
            fixedDebts: assembled.fixedDebts.length,
            optionalPlans: assembled.optionalPlans.length
          },
          remoteAssembled: assembled
        };
        setStatus('conflict', 'Conflito: escolha local ou nuvem');
        return { ok: true, conflict: true };
      }

      pendingConflict = null;
      isApplyingRemote = true;
      global.ThoughtsStore.replaceFromCloud(assembled);
      isApplyingRemote = false;

      refreshKnownIds(assembled);
      localStorage.removeItem(PENDING_SYNC_KEY);
      lastSyncedAt = new Date();
      setStatus('synced', 'Sincronizado');
      return { ok: true };
    } catch (err) {
      isApplyingRemote = false;
      console.error('Supabase pull error:', err);
      setStatus('error', err.message || 'Erro ao carregar da nuvem');
      return { ok: false, error: err };
    }
  }

  function stopRealtime() {
    clearTimeout(realtimePullTimer);
    if (realtimeChannel && client) {
      client.removeChannel(realtimeChannel);
    }
    realtimeChannel = null;
  }

  function startRealtime() {
    if (!client || !currentUser) return;
    stopRealtime();

    const uid = currentUser.id;
    const handleEvent = () => {
      if (isPushing || isApplyingRemote) return;
      if (Date.now() - lastLocalPushAt < 2500) return;
      clearTimeout(realtimePullTimer);
      realtimePullTimer = setTimeout(() => {
        pullFromCloud({ promptIfEmpty: false });
      }, 550);
    };

    const tables = ['boxes', 'box_blocks', 'fixed_debts', 'transactions', 'optional_plans', 'user_preferences'];
    let ch = client.channel(`caixinhas-rt-${uid}`);
    for (const tbl of tables) {
      ch = ch.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: tbl, filter: `user_id=eq.${uid}` },
        handleEvent
      );
    }

    realtimeChannel = ch.subscribe((status) => {
      if (status === 'SUBSCRIBED' && syncStatus === 'synced') {
        setStatus('synced', 'Sincronizado (Realtime)');
      }
    });
  }

  async function pushToCloud() {
    if (!client || !currentUser) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      localStorage.setItem(PENDING_SYNC_KEY, '1');
      setStatus('offline', 'Offline (salvo localmente)');
      return;
    }

    isPushing = true;
    setStatus('syncing', 'Salvando na nuvem...');
    const state = global.ThoughtsStore.getState();
    const uid = currentUser.id;

    try {
      // 1. Boxes (parents before children)
      const orderedBoxes = topologicalBoxes(state.boxes || []);
      if (orderedBoxes.length) {
        const boxRows = orderedBoxes.map((b, idx) => ({
          id: b.id,
          user_id: uid,
          parent_id: b.parentId || null,
          title: b.title || 'Sem nome',
          icon: b.icon || '📦',
          color: b.color || 'blue',
          description: b.description || '',
          expanded: Boolean(b.expanded),
          sort_order: idx
        }));
        const { error } = await client.from('boxes').upsert(boxRows, { onConflict: 'id' });
        if (error) throw error;
      }

      // 2. Blocks
      const blockRows = [];
      const currentBlockIds = new Set();
      (state.boxes || []).forEach((b) => {
        (b.blocks || []).forEach((blk, pos) => {
          currentBlockIds.add(blk.id);
          blockRows.push({
            id: blk.id,
            user_id: uid,
            box_id: b.id,
            block_type: blk.type,
            title: blk.title || '',
            position: pos,
            payload: toBlockPayload(blk)
          });
        });
      });
      if (blockRows.length) {
        const { error } = await client.from('box_blocks').upsert(blockRows, { onConflict: 'id' });
        if (error) throw error;
      }

      // 3. Fixed Debts (before transactions due to source_debt_id FK)
      const debtRows = (state.fixedDebts || []).map((d) => ({
        id: d.id,
        user_id: uid,
        box_id: d.boxId || null,
        title: d.title || 'Compromisso',
        amount: Number(d.amount) || 0,
        due_date: d.dueDate || global.ThoughtsStore.todayISO(),
        recurrence: d.recurrence || 'monthly',
        paid: Boolean(d.paid),
        paid_at: d.paidAt || null
      }));
      if (debtRows.length) {
        const { error } = await client.from('fixed_debts').upsert(debtRows, { onConflict: 'id' });
        if (error) throw error;
      }

      // 4. Transactions
      const debtIdSet = new Set((state.fixedDebts || []).map((d) => d.id));
      const txRows = (state.transactions || []).map((t) => ({
        id: t.id,
        user_id: uid,
        box_id: t.boxId || null,
        tx_type: t.type === 'income' ? 'income' : 'expense',
        title: t.title || 'Lançamento',
        amount: Number(t.amount) || 0,
        tx_date: t.date || global.ThoughtsStore.todayISO(),
        note: t.note || '',
        source_debt_id: t.sourceDebtId && debtIdSet.has(t.sourceDebtId) ? t.sourceDebtId : null
      }));
      if (txRows.length) {
        const { error } = await client.from('transactions').upsert(txRows, { onConflict: 'id' });
        if (error) throw error;
      }

      // 5. Optional Plans
      const planRows = (state.optionalPlans || []).map((p) => ({
        id: p.id,
        user_id: uid,
        box_id: p.boxId || null,
        title: p.title || 'Plano',
        amount: Number(p.amount) || 0,
        installments: Math.max(1, Number(p.installments) || 1),
        priority: p.priority || 'medium',
        simulated: Boolean(p.simulated),
        status: p.status || 'considering',
        note: p.note || ''
      }));
      if (planRows.length) {
        const { error } = await client.from('optional_plans').upsert(planRows, { onConflict: 'id' });
        if (error) throw error;
      }

      // 6. User Preferences
      const { error: prefErr } = await client.from('user_preferences').upsert({
        user_id: uid,
        theme: state.theme === 'dark' ? 'dark' : 'light',
        sim_mode: state.simMode === 'total' ? 'total' : 'monthly'
      }, { onConflict: 'user_id' });
      if (prefErr) throw prefErr;

      // 7. Delete records removed locally (persisted + current diff)
      const curBoxIds = new Set((state.boxes || []).map((b) => b.id));
      const curTxIds = new Set((state.transactions || []).map((t) => t.id));
      const curDebtIds = new Set((state.fixedDebts || []).map((d) => d.id));
      const curPlanIds = new Set((state.optionalPlans || []).map((p) => p.id));

      const mergeDel = (k, curSet) => {
        const set = new Set(pendingDeletes[k]);
        for (const id of knownIds[k]) {
          if (!curSet.has(id)) set.add(id);
        }
        for (const id of curSet) set.delete(id);
        return [...set];
      };

      const delBlocks = mergeDel('blocks', currentBlockIds);
      const delBoxes = mergeDel('boxes', curBoxIds);
      const delTx = mergeDel('transactions', curTxIds);
      const delDebts = mergeDel('fixedDebts', curDebtIds);
      const delPlans = mergeDel('optionalPlans', curPlanIds);

      for (const [tbl, ids] of [
        ['transactions', delTx],
        ['fixed_debts', delDebts],
        ['optional_plans', delPlans],
        ['box_blocks', delBlocks],
        ['boxes', delBoxes]
      ]) {
        if (ids.length) {
          const { error: delErr } = await client.from(tbl).delete().in('id', ids);
          if (delErr) throw delErr;
        }
      }

      refreshKnownIds(state);
      localStorage.removeItem(PENDING_SYNC_KEY);
      lastLocalPushAt = Date.now();
      lastSyncedAt = new Date();
      setStatus('synced', realtimeChannel ? 'Sincronizado (Realtime)' : 'Sincronizado');
    } catch (err) {
      console.error('Supabase push error:', err);
      localStorage.setItem(PENDING_SYNC_KEY, '1');
      setStatus('error', err.message || 'Erro ao sincronizar');
    } finally {
      isPushing = false;
    }
  }

  function schedulePush() {
    if (!client || !currentUser || isApplyingRemote) return;
    queueDeletesFromDiff(global.ThoughtsStore.getState());
    localStorage.setItem(PENDING_SYNC_KEY, '1');
    setStatus('syncing', 'Aguardando envio...');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushToCloud();
    }, 900);
  }

  async function initClientWithConfig(cfg) {
    currentConfig = {
      supabaseUrl: String(cfg?.supabaseUrl || '').trim(),
      supabaseKey: String(cfg?.supabaseKey || '').trim()
    };

    if (!currentConfig.supabaseUrl || !currentConfig.supabaseKey) {
      client = null;
      currentUser = null;
      setStatus('unconfigured', 'Nuvem não configurada');
      return;
    }

    if (!global.supabase || typeof global.supabase.createClient !== 'function') {
      setStatus('offline', 'Offline (modo local)');
      return;
    }

    client = global.supabase.createClient(currentConfig.supabaseUrl, currentConfig.supabaseKey);

    const { data: sessionData } = await client.auth.getSession();
    currentUser = sessionData?.session?.user || null;

    if (currentUser) {
      loadSyncMeta(currentUser.id);
      const lastUserId = localStorage.getItem(LAST_USER_KEY);
      const hadPending = localStorage.getItem(PENDING_SYNC_KEY) === '1' && (!lastUserId || lastUserId === currentUser.id);
      if (hadPending) {
        await pushToCloud();
      } else {
        await pullFromCloud();
      }
      startRealtime();
    } else {
      stopRealtime();
      setStatus('local', 'Entrar na nuvem');
    }

    client.auth.onAuthStateChange(async (event, session) => {
      const prevId = currentUser?.id || null;
      currentUser = session?.user || null;
      if (event === 'SIGNED_IN' && currentUser && currentUser.id !== prevId) {
        loadSyncMeta(currentUser.id);
        await pullFromCloud();
        startRealtime();
      } else if (event === 'SIGNED_OUT') {
        stopRealtime();
        clearSyncMeta();
        setStatus('local', 'Entrar na nuvem');
      }
    });
  }

  async function saveManualConfig(supabaseUrl, supabaseKey) {
    const cfg = {
      supabaseUrl: String(supabaseUrl || '').trim(),
      supabaseKey: String(supabaseKey || '').trim()
    };
    localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify(cfg));
    await initClientWithConfig(cfg);
  }

  function clearManualConfig() {
    localStorage.removeItem(CFG_STORAGE_KEY);
  }

  async function signUp(email, password) {
    if (!client) throw new Error('Configure o Supabase primeiro.');
    const { data, error } = await client.auth.signUp({
      email: String(email).trim(),
      password
    });
    if (error) throw error;
    return data;
  }

  async function signIn(email, password) {
    if (!client) throw new Error('Configure o Supabase primeiro.');
    const { data, error } = await client.auth.signInWithPassword({
      email: String(email).trim(),
      password
    });
    if (error) throw error;
    currentUser = data.user;
    loadSyncMeta(currentUser.id);
    await pullFromCloud();
    startRealtime();
    return data;
  }

  async function sendMagicLink(email) {
    if (!client) throw new Error('Configure o Supabase primeiro.');
    const redirectTo = global.location.protocol !== 'file:'
      ? global.location.origin + global.location.pathname
      : undefined;
    const { error } = await client.auth.signInWithOtp({
      email: String(email).trim(),
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined
    });
    if (error) throw error;
  }

  async function signOut() {
    if (!client) return;
    stopRealtime();
    pendingConflict = null;
    await client.auth.signOut();
    currentUser = null;
    clearSyncMeta();
    setStatus('local', 'Entrar na nuvem');
  }

  async function testConnection() {
    if (!client) {
      return { ok: false, message: 'Cliente Supabase não configurado.' };
    }
    const { data: sessionData, error: authErr } = await client.auth.getSession();
    if (authErr) {
      return { ok: false, message: `Erro no Auth: ${authErr.message}` };
    }
    if (!sessionData?.session?.user) {
      return { ok: true, authReady: true, signedIn: false, message: 'Projeto Supabase alcançado! Faça login ou crie uma conta para testar a leitura das tabelas.' };
    }
    const { data, error } = await client.from('boxes').select('id, title').limit(5);
    if (error) {
      return { ok: false, message: `Conectado ao Auth, mas erro ao ler tabela boxes: ${error.message}` };
    }
    return {
      ok: true,
      authReady: true,
      signedIn: true,
      rows: data || [],
      realtimeActive: Boolean(realtimeChannel),
      message: `Conexão OK! Lido(s) ${(data || []).length} registro(s) da tabela boxes.`
    };
  }

  async function resolveConflict(choice) {
    if (!pendingConflict) return;
    const conflict = pendingConflict;
    pendingConflict = null;

    if (choice === 'merge') {
      isApplyingRemote = true;
      global.ThoughtsStore.mergeWithCloud(conflict.remoteAssembled);
      isApplyingRemote = false;
      refreshKnownIds(conflict.remoteAssembled);
      await pushToCloud();
    } else if (choice === 'cloud') {
      isApplyingRemote = true;
      global.ThoughtsStore.replaceFromCloud(conflict.remoteAssembled);
      isApplyingRemote = false;
      refreshKnownIds(conflict.remoteAssembled);
      localStorage.removeItem(PENDING_SYNC_KEY);
      lastSyncedAt = new Date();
      setStatus('synced', realtimeChannel ? 'Sincronizado (Realtime)' : 'Sincronizado');
    } else if (choice === 'local') {
      refreshKnownIds(conflict.remoteAssembled);
      await pushToCloud();
    }
  }

  async function init() {
    const cfg = await resolveConfig();
    await initClientWithConfig(cfg);

    global.ThoughtsStore.subscribeSync(() => {
      schedulePush();
    });

    global.addEventListener('online', () => {
      if (currentUser && localStorage.getItem(PENDING_SYNC_KEY) === '1') {
        pushToCloud();
      }
    });

    global.addEventListener('offline', () => {
      if (currentUser) setStatus('offline', 'Offline (salvo localmente)');
    });
  }

  global.ThoughtsCloud = {
    init,
    getStatus,
    subscribeStatus,
    saveManualConfig,
    clearManualConfig,
    signUp,
    signIn,
    sendMagicLink,
    signOut,
    pullFromCloud,
    pushToCloud,
    resolveConflict,
    testConnection
  };
})(window);
