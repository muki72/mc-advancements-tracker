'use strict';

/* ── Audio ── */
const SND_EXP   = new Audio('exp.mp3');
const SND_MULTI = new Audio('exp-multi.mp3');
SND_EXP.volume   = 0.5;
SND_MULTI.volume = 0.5;

/* ── Constants ── */
const LS_VALIDATED = 'mcAdvValidated';
const LS_TODO      = 'mcAdvTodo';

const KNOWN_LABELS = new Set([
  'EN','ID','Onglet','Prérequis','Type','Icône','Description','Méthode','Tip'
]);

const NODE_W    = 190;   // card width (px)
const NODE_H    = 60;    // used only for bezier midpoint
const COL       = 230;   // horizontal gap per depth level
const ROW       = 72;    // vertical row height
const MIN_SCALE = 0.25;
const MAX_SCALE = 2.5;

const TAB_ORDER  = ['Minecraft', 'Nether', 'The End', 'Adventure', 'Husbandry'];
const TAB_LABELS = {
  Minecraft: 'Minecraft', Nether: 'Nether',
  'The End': "L'End", Adventure: 'Aventure', Husbandry: 'Agriculture'
};

/* ── Mutable state ── */
let advancements = [];
let validated    = new Set();
let todo         = new Set();

let tx = 20, ty = 10, scale = 0.9;
let isDragging = false, dragLastX = 0, dragLastY = 0;

/* ════════════════════════════════
   PARSING  (unchanged)
════════════════════════════════ */
function parseData(text) {
  const lines  = text.split('\n');
  const result = [];
  let cur      = null;

  for (const raw of lines) {
    const m = raw.match(/^\[(\d+)\]\s+(.+)$/);
    if (m) {
      if (cur) result.push(cur);
      cur = {
        num: parseInt(m[1], 10), nameFr: m[2].trim(),
        en: '', id: '', tab: '', prereqName: null,
        type: 'task', icon: '', description: '', method: '', tip: '',
        _x: 0, _y: 0,
      };
      continue;
    }
    if (!cur || !/^\s/.test(raw)) continue;
    const ci = raw.indexOf(':');
    if (ci === -1) continue;
    const label = raw.slice(0, ci).trim();
    const value = raw.slice(ci + 1).trim();
    if (!KNOWN_LABELS.has(label)) continue;
    switch (label) {
      case 'EN':          cur.en          = value; break;
      case 'ID':          cur.id          = value; break;
      case 'Onglet':      cur.tab         = value; break;
      case 'Prérequis':   cur.prereqName  = value === '— (racine)' ? null : value; break;
      case 'Type':        cur.type        = value; break;
      case 'Icône':       cur.icon        = (value.match(/\S+\.png/) || [''])[0]; break;
      case 'Description': cur.description = value; break;
      case 'Méthode':     cur.method      = value; break;
      case 'Tip':         cur.tip         = value; break;
    }
  }
  if (cur) result.push(cur);
  return result;
}

/* ════════════════════════════════
   STATE  (unchanged)
════════════════════════════════ */
function loadState() {
  try {
    validated = new Set(JSON.parse(localStorage.getItem(LS_VALIDATED) || '[]'));
    todo      = new Set(JSON.parse(localStorage.getItem(LS_TODO)      || '[]'));
  } catch {
    validated = new Set();
    todo      = new Set();
  }
}

function saveState() {
  localStorage.setItem(LS_VALIDATED, JSON.stringify([...validated]));
  localStorage.setItem(LS_TODO,      JSON.stringify([...todo]));
}

/* ════════════════════════════════
   ACTIONS
════════════════════════════════ */

// true si au moins un progrès du même onglet a ce progrès pour prérequis.
function hasChildren(id) {
  const adv = advancements.find(a => a.id === id);
  if (!adv) return false;
  return advancements.some(a => a.tab === adv.tab && a.prereqName === adv.nameFr);
}

function playValidationSound(id) {
  const snd = hasChildren(id) ? SND_EXP : SND_MULTI;
  snd.currentTime = 0;
  snd.play().catch(() => {});
}

// Returns all ancestor IDs (same tab, walking up prereqName chain).
function getAncestors(id) {
  const byId   = new Map(advancements.map(a => [a.id, a]));
  const byName = new Map(advancements.map(a => [a.nameFr, a]));
  const result = [];
  let cur = byId.get(id);
  while (cur?.prereqName) {
    const parent = byName.get(cur.prereqName);
    if (!parent || parent.tab !== cur.tab) break;
    result.push(parent.id);
    cur = parent;
  }
  return result;
}

// Returns all descendant IDs (same tab, DFS on children).
function getDescendants(id) {
  const byName = new Map(advancements.map(a => [a.nameFr, a]));
  // Build children map scoped to the same tab
  const adv  = advancements.find(a => a.id === id);
  if (!adv) return [];
  const childrenOf = new Map();
  for (const a of advancements) {
    if (a.tab !== adv.tab) continue;
    if (!childrenOf.has(a.id)) childrenOf.set(a.id, []);
    if (a.prereqName) {
      const parent = byName.get(a.prereqName);
      if (parent && parent.tab === a.tab) {
        if (!childrenOf.has(parent.id)) childrenOf.set(parent.id, []);
        childrenOf.get(parent.id).push(a.id);
      }
    }
  }
  const result = [];
  const stack  = [...(childrenOf.get(id) || [])];
  while (stack.length) {
    const cid = stack.pop();
    result.push(cid);
    stack.push(...(childrenOf.get(cid) || []));
  }
  return result;
}

function toggleValidated(id) {
  if (validated.has(id)) {
    // Un-validate this card + all descendants
    const toRemove = [id, ...getDescendants(id)];
    toRemove.forEach(rid => validated.delete(rid));
    saveState();
    toRemove.forEach(rid => {
      refreshCardValidated(rid);
      refreshTodoItemDone(rid);
    });
  } else {
    // Validate this card + all its ancestors
    const toAdd = [id, ...getAncestors(id)];
    toAdd.forEach(aid => validated.add(aid));
    saveState();
    toAdd.forEach(aid => {
      refreshCardValidated(aid);
      refreshTodoItemDone(aid);
    });
    playValidationSound(id);
  }
  updateProgress();
  refreshTodoItemDone(id);
}

function toggleTodo(id) {
  if (todo.has(id)) todo.delete(id);
  else              todo.add(id);
  saveState();
  refreshCardTodoBtn(id);
  renderTodo();
}

function validateFromTodo(id) {
  // validate (+ ancestors) AND remove from todo
  const toAdd = [id, ...getAncestors(id)];
  toAdd.forEach(aid => validated.add(aid));
  todo.delete(id);
  saveState();
  toAdd.forEach(aid => refreshCardValidated(aid));
  refreshCardTodoBtn(id);
  updateProgress();
  playValidationSound(id);
  renderTodo();
}

function removeFromTodo(id) {
  todo.delete(id);
  saveState();
  refreshCardTodoBtn(id);
  renderTodo();
}

/* ════════════════════════════════
   DOM HELPERS
════════════════════════════════ */
function esc(str) {
  return str
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cardEl(id) { return document.querySelector(`.node-card[data-id="${id}"]`); }

function refreshCardValidated(id) {
  const c = cardEl(id);
  if (c) c.classList.toggle('validated', validated.has(id));
}

function refreshCardTodoBtn(id) {
  const c = cardEl(id);
  if (!c) return;
  const btn = c.querySelector('.node-todo-btn');
  if (!btn) return;
  const inTodo = todo.has(id);
  btn.classList.toggle('in-todo', inTodo);
  btn.title       = inTodo ? 'Retirer de la to-do' : 'Ajouter à la to-do';
  btn.textContent = inTodo ? '★' : '+';
}

function refreshTodoItemDone(id) {
  const item = document.querySelector(`#todo-list .todo-item[data-id="${id}"]`);
  if (!item) return;
  item.querySelector('.todo-name')?.classList.toggle('done', validated.has(id));
}

/* ════════════════════════════════
   LAYOUT ALGORITHM
════════════════════════════════ */
function buildLayout() {
  const byName = new Map(advancements.map(a => [a.nameFr, a]));
  const titlePositions = [];
  let currentRow = 0;

  for (const tabName of TAB_ORDER) {
    const nodes = advancements.filter(a => a.tab === tabName);
    if (!nodes.length) continue;

    // Build children map for this tab
    const cm = new Map();
    for (const n of nodes) cm.set(n.id, []);
    for (const n of nodes) {
      if (!n.prereqName) continue;
      const parent = byName.get(n.prereqName);
      if (parent && parent.tab === tabName) cm.get(parent.id).push(n);
    }

    const root = nodes.find(n => !n.prereqName);
    if (!root) continue;

    // Reserve 1 row for the tab title above the first node
    currentRow += 1;
    const tabOffsetY = currentRow * ROW;

    // DFS: assign _depth and _row
    let nextRow = 0;
    const dfs = (node, depth) => {
      node._depth = depth;
      const children = cm.get(node.id) || [];
      if (children.length === 0) {
        node._row = nextRow++;
      } else {
        for (const child of children) dfs(child, depth + 1);
        node._row = (children[0]._row + children[children.length - 1]._row) / 2;
      }
    };
    dfs(root, 0);

    // Handle orphan nodes (shouldn't happen in clean data)
    for (const n of nodes) {
      if (n._depth === undefined) { n._depth = 0; n._row = nextRow++; }
    }

    // World positions
    for (const n of nodes) {
      n._x = n._depth * COL;
      n._y = n._row  * ROW + tabOffsetY;
    }

    // Tab title: above the root node
    titlePositions.push({
      label: `${TAB_LABELS[tabName] || tabName} — ${nodes.length}`,
      x: root._x,
      y: root._y - 34,
    });

    currentRow += nextRow + 1; // +1 gap before next tab
  }

  return titlePositions;
}

/* ════════════════════════════════
   RENDER — WORLD (once)
════════════════════════════════ */
function renderWorld(titlePositions) {
  const world = document.getElementById('world');
  world.innerHTML = '';

  // World bounding box
  let maxX = 0, maxY = 0;
  for (const a of advancements) {
    if (a._x + NODE_W > maxX) maxX = a._x + NODE_W;
    if (a._y + NODE_H > maxY) maxY = a._y + NODE_H;
  }
  const W = maxX + 220;
  const H = maxY + 180;
  world.style.width  = W + 'px';
  world.style.height = H + 'px';

  const byName = new Map(advancements.map(a => [a.nameFr, a]));

  // ── SVG arrows ──
  const NS  = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width',  W);
  svg.setAttribute('height', H);
  svg.style.cssText = 'position:absolute;inset:0;pointer-events:none;';

  const defs = document.createElementNS(NS, 'defs');
  defs.innerHTML =
    `<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5"
             markerWidth="5" markerHeight="5" orient="auto-start-reverse">
       <path d="M0 1.5 L9 5 L0 8.5z" fill="#3a3a46"/>
     </marker>`;
  svg.appendChild(defs);

  for (const adv of advancements) {
    if (!adv.prereqName) continue;
    const parent = byName.get(adv.prereqName);
    if (!parent || parent.tab !== adv.tab) continue;

    const x1 = parent._x + NODE_W;
    const y1 = parent._y + NODE_H / 2;
    const x2 = adv._x;
    const y2 = adv._y + NODE_H / 2;
    const cp = Math.min(90, Math.abs(x2 - x1) * 0.42);

    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', `M${x1} ${y1} C${x1+cp} ${y1} ${x2-cp} ${y2} ${x2} ${y2}`);
    path.setAttribute('stroke', '#3a3a46');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('fill', 'none');
    path.setAttribute('marker-end', 'url(#arr)');
    svg.appendChild(path);
  }
  world.appendChild(svg);

  // ── Tab labels ──
  for (const tp of titlePositions) {
    const lbl = document.createElement('div');
    lbl.className = 'tab-label';
    lbl.style.left = tp.x + 'px';
    lbl.style.top  = tp.y + 'px';
    lbl.textContent = tp.label;
    world.appendChild(lbl);
  }

  // ── Node cards ──
  const frag = document.createDocumentFragment();
  for (const adv of advancements) {
    const inTodo = todo.has(adv.id);
    const isVal  = validated.has(adv.id);

    const card = document.createElement('div');
    card.className = `node-card type-${adv.type}${isVal ? ' validated' : ''}`;
    card.dataset.id = adv.id;
    card.style.left = adv._x + 'px';
    card.style.top  = adv._y + 'px';

    card.innerHTML =
      `<div class="node-top">` +
        `<img class="node-icon" src="img/${esc(adv.icon)}" alt="" loading="lazy">` +
        `<div class="node-name">${esc(adv.nameFr)}</div>` +
        `<button class="node-todo-btn${inTodo ? ' in-todo' : ''}"` +
                `title="${inTodo ? 'Retirer de la to-do' : 'Ajouter à la to-do'}"` +
                `>${inTodo ? '★' : '+'}</button>` +
      `</div>`;

    card.addEventListener('click', () => toggleValidated(adv.id));

    card.querySelector('.node-todo-btn').addEventListener('click', e => {
      e.stopPropagation();
      toggleTodo(adv.id);
    });

    card.addEventListener('mouseenter', e => showTooltip(adv, e));
    card.addEventListener('mouseleave', hideTooltip);
    card.addEventListener('mousemove',  e => moveTooltip(e));

    frag.appendChild(card);
  }
  world.appendChild(frag);
}

/* ════════════════════════════════
   RENDER — TODO SIDEBAR
════════════════════════════════ */
function renderTodo() {
  const list      = document.getElementById('todo-list');
  const todoItems = advancements.filter(a => todo.has(a.id));

  if (!todoItems.length) {
    list.innerHTML = '<p class="todo-empty">Ajoute des progrès depuis les cartes</p>';
    return;
  }

  list.innerHTML = '';
  const frag = document.createDocumentFragment();

  for (const adv of todoItems) {
    const isDone = validated.has(adv.id);
    const item   = document.createElement('div');
    item.className  = 'todo-item';
    item.dataset.id = adv.id;

    item.innerHTML =
      `<img src="img/${esc(adv.icon)}" alt="" width="26" height="26">` +
      `<div class="todo-body">` +
        `<span class="todo-name${isDone ? ' done' : ''}">${esc(adv.nameFr)}</span>` +
        `<span class="todo-method">${esc(adv.method)}</span>` +
      `</div>` +
      `<button class="todo-check"  title="Valider">✓</button>` +
      `<button class="todo-remove" title="Retirer">×</button>`;

    item.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      focusCard(adv.id);
    });
    item.querySelector('.todo-check').addEventListener('click', e => {
      e.stopPropagation();
      validateFromTodo(adv.id);
    });
    item.querySelector('.todo-remove').addEventListener('click', e => {
      e.stopPropagation();
      removeFromTodo(adv.id);
    });

    frag.appendChild(item);
  }
  list.appendChild(frag);
}

/* ════════════════════════════════
   PROGRESS
════════════════════════════════ */
function updateProgress() {
  const count = validated.size;
  const total = advancements.length;
  document.getElementById('progress-count').textContent = `${count} / ${total} validés`;
  document.getElementById('progress-bar-inner').style.width =
    total ? `${(count / total) * 100}%` : '0%';
}

/* ════════════════════════════════
   CANVAS — TRANSFORM
════════════════════════════════ */
function applyTransform() {
  document.getElementById('world').style.transform =
    `translate(${tx}px,${ty}px) scale(${scale})`;
}

function focusCard(id) {
  const adv = advancements.find(a => a.id === id);
  if (!adv) return;
  const vp = document.getElementById('viewport');
  tx = vp.clientWidth  / 2 - (adv._x + NODE_W / 2) * scale;
  ty = vp.clientHeight / 2 - (adv._y + NODE_H / 2) * scale;
  applyTransform();

  const c = cardEl(id);
  if (c) {
    c.classList.remove('highlight');
    void c.offsetWidth;
    c.classList.add('highlight');
    c.addEventListener('animationend', () => c.classList.remove('highlight'), { once: true });
  }
}

/* ════════════════════════════════
   CANVAS — INTERACTION
════════════════════════════════ */
function initCanvasInteraction() {
  const vp = document.getElementById('viewport');

  // Wheel → zoom centred on cursor
  vp.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const rect   = vp.getBoundingClientRect();
    const mx     = e.clientX - rect.left;
    const my     = e.clientY - rect.top;
    const wx     = (mx - tx) / scale;
    const wy     = (my - ty) / scale;
    scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
    tx = mx - wx * scale;
    ty = my - wy * scale;
    applyTransform();
  }, { passive: false });

  // Drag → pan
  vp.addEventListener('mousedown', e => {
    if (e.target.closest('.node-card')) return;
    isDragging = true;
    dragLastX  = e.clientX;
    dragLastY  = e.clientY;
    vp.classList.add('dragging');
    e.preventDefault();
  });

  window.addEventListener('mousemove', e => {
    if (!isDragging) return;
    tx += e.clientX - dragLastX;
    ty += e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
    document.getElementById('viewport').classList.remove('dragging');
  });

  // Zoom buttons
  document.getElementById('btn-zoom-in').addEventListener('click',
    () => zoomCenter(1.25));
  document.getElementById('btn-zoom-out').addEventListener('click',
    () => zoomCenter(1 / 1.25));
  document.getElementById('btn-reset').addEventListener('click', () => {
    tx = 20; ty = 10; scale = 0.9;
    applyTransform();
  });
}

function zoomCenter(factor) {
  const vp = document.getElementById('viewport');
  const cx = vp.clientWidth  / 2;
  const cy = vp.clientHeight / 2;
  const wx = (cx - tx) / scale;
  const wy = (cy - ty) / scale;
  scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
  tx = cx - wx * scale;
  ty = cy - wy * scale;
  applyTransform();
}

/* ════════════════════════════════
   TOOLTIP
════════════════════════════════ */
let tooltipEl = null;

function showTooltip(adv, e) {
  if (!tooltipEl) return;
  tooltipEl.innerHTML =
    `<div class="tt-method">${esc(adv.method)}</div>` +
    `<div class="tt-tip">Astuce : ${esc(adv.tip)}</div>`;
  tooltipEl.classList.add('visible');
  moveTooltip(e);
}

function hideTooltip() {
  tooltipEl?.classList.remove('visible');
}

function moveTooltip(e) {
  if (!tooltipEl) return;
  const W = tooltipEl.offsetWidth  || 260;
  const H = tooltipEl.offsetHeight || 80;
  let x = e.clientX + 16;
  let y = e.clientY + 14;
  if (x + W > window.innerWidth  - 8) x = e.clientX - W - 16;
  if (y + H > window.innerHeight - 8) y = e.clientY - H - 14;
  tooltipEl.style.left = x + 'px';
  tooltipEl.style.top  = y + 'px';
}

/* ════════════════════════════════
   RESET ALL
════════════════════════════════ */
function resetAll() {
  validated.clear();
  todo.clear();
  saveState();

  // Refresh every card visual state
  document.querySelectorAll('.node-card').forEach(c => {
    c.classList.remove('validated');
    const btn = c.querySelector('.node-todo-btn');
    if (btn) { btn.classList.remove('in-todo'); btn.textContent = '+'; btn.title = 'Ajouter à la to-do'; }
  });

  renderTodo();
  updateProgress();
}

function initResetButton() {
  const modal  = document.getElementById('confirm-modal');
  const btnOpen   = document.getElementById('btn-reset-all');
  const btnCancel = document.getElementById('confirm-cancel');
  const btnOk     = document.getElementById('confirm-ok');

  btnOpen.addEventListener('click', () => { modal.hidden = false; });

  btnCancel.addEventListener('click', () => { modal.hidden = true; });

  // Close on backdrop click
  modal.addEventListener('click', e => { if (e.target === modal) modal.hidden = true; });

  // Close on Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) modal.hidden = true;
  });

  btnOk.addEventListener('click', () => {
    modal.hidden = true;
    resetAll();
  });
}

/* ════════════════════════════════
   INIT
════════════════════════════════ */
async function init() {
  loadState();
  tooltipEl = document.getElementById('tooltip');

  let text;
  try {
    const resp = await fetch('data.txt');
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    text = await resp.text();
  } catch {
    document.getElementById('error-overlay').hidden = false;
    return;
  }

  advancements = parseData(text);

  const titlePositions = buildLayout();
  renderWorld(titlePositions);
  renderTodo();
  updateProgress();
  initCanvasInteraction();
  initResetButton();
  applyTransform();
}

document.addEventListener('DOMContentLoaded', init);
