// main.js — bootstrap + wiring.

import { Puzzle, CELL_TYPES } from './cells.js';
import { Editor } from './editor.js';
import { render, PASTEL_COLORS } from './renderer.js';
import { gridSize, cellRect } from './grid.js';
import { saveToFile, openFromFile, loadAutosave, startAutosave, autosave } from './storage.js';
import { printMode } from './export.js';
import { resolveClueLink } from './rules/clueLink.js';

// --- State -----------------------------------------------------------------
let puzzle;
let editor;
let stopAutosave = null;

// --- DOM refs --------------------------------------------------------------
const gridHost = document.getElementById('grid-host');
const puzzleTitle = document.getElementById('puzzle-title');
const cellInfo = document.getElementById('cell-info');
const wordInfo = document.getElementById('word-info');
const wordMode = document.getElementById('word-mode');
const wordClue = document.getElementById('word-clue');
const contextMenu = document.getElementById('context-menu');
const cluePopup = document.getElementById('clue-popup');
const clueInput = document.getElementById('clue-input');
const clueOk = document.getElementById('clue-ok');
const clueCancel = document.getElementById('clue-cancel');
const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');

// State for the clue editor popup (opened by selecting a clue cell).
let clueEditCell = null; // { cell, subIndex }

// --- Init ------------------------------------------------------------------
function init() {
  // Try to restore autosave, else create a fresh puzzle.
  const saved = loadAutosave();
  puzzle = saved || new Puzzle({ cols: 20, rows: 20 });
  editor = new Editor(puzzle, {
    onRender: renderGrid,
    onPanelUpdate: updatePanel,
    onHistoryChange: updateHistoryButtons,
  });
  stopAutosave = startAutosave(puzzle);
  bindEvents();
  renderGrid();
  updatePanel();
  updateHistoryButtons();
}

// --- Rendering -------------------------------------------------------------
function renderGrid() {
  const svg = render(puzzle, { showLetters: true, showSelection: true });
  // Remove only the previous SVG, keeping the clue-editor popup and the title
  // (siblings of the SVG inside #grid-host) in the DOM. Wiping innerHTML would
  // destroy those elements, breaking the clue editor and title editing.
  const old = gridHost.querySelector('svg');
  if (old) gridHost.removeChild(old);
  gridHost.appendChild(svg);
  syncTitle();
}

// Keep the editable title above the grid in sync with the puzzle metadata.
function syncTitle() {
  const title = puzzle.metadata.title || '';
  if (puzzleTitle.textContent !== title) {
    puzzleTitle.textContent = title;
  }
}

// Commit the edited title back into the puzzle metadata and autosave.
function commitTitle() {
  const title = puzzleTitle.textContent.trim();
  if (puzzle.metadata.title !== title) {
    puzzle.metadata.title = title;
    autosave(puzzle);
  }
  syncTitle();
}

// --- Panel -----------------------------------------------------------------
// The right panel is for WORD selection info. Cell editing is done via the
// right-click context menu, so this panel only reports the current selection.
function updatePanel() {
  const sel = puzzle.selection;
  const cell = sel.focusedCellId ? puzzle.getCellById(sel.focusedCellId) : null;

  // Word selection info.
  if (sel.wordText) {
    wordInfo.textContent = sel.wordText;
    wordMode.textContent = modeLabel(sel.wordMode);
    wordMode.style.display = '';
  } else {
    wordInfo.textContent = '—';
    wordMode.textContent = '';
    wordMode.style.display = 'none';
  }

  // Clue linkage: if the focused cell is a clue, show the word it points to.
  if (cell) {
    const sub = cell.subCells[sel.focusedSubIndex] || cell.subCells[0];
    if (sub.isClue()) {
      const link = resolveClueLink(puzzle, cell);
      if (link) {
        wordClue.textContent = `Ledtråd → ${link.text}`;
        wordClue.style.display = '';
      } else {
        wordClue.textContent = 'Ledtråd → (inget ord)';
        wordClue.style.display = '';
      }
    } else {
      wordClue.textContent = '';
      wordClue.style.display = 'none';
    }
  } else {
    wordClue.textContent = '';
    wordClue.style.display = 'none';
  }

  // Cell status (informational only).
  if (!cell) {
    cellInfo.textContent = 'Ingen ruta vald';
    return;
  }
  const sub = cell.subCells[sel.focusedSubIndex] || cell.subCells[0];
  const typeName = { letter: 'Bokstav', clue: 'Ledtråd', blocked: 'Blockerad' }[sub.type] || sub.type;
  cellInfo.textContent = `Ruta (${cell.col + 1}, ${cell.row + 1})${cell.split ? ' · delad' : ''} — ${typeName}`;
}

function modeLabel(mode) {
  switch (mode) {
    case 'h-with': return 'Vågrätt (med vändpilar)';
    case 'h-without': return 'Vågrätt';
    case 'v-with': return 'Lodrätt (med vändpilar)';
    case 'v-without': return 'Lodrätt';
    default: return '';
  }
}

// --- History buttons -------------------------------------------------------
function updateHistoryButtons() {
  btnUndo.disabled = !editor.canUndo();
  btnRedo.disabled = !editor.canRedo();
}

// --- Context menu ----------------------------------------------------------
function showContextMenu(x, y, cell, subIndex) {
  contextMenu.innerHTML = '';
  contextMenu.classList.remove('hidden');

  const addItem = (text, fn) => {
    const item = document.createElement('div');
    item.className = 'menu-item';
    item.textContent = text;
    item.addEventListener('click', () => {
      fn();
      hideContextMenu();
    });
    contextMenu.appendChild(item);
  };
  const addLabel = (text) => {
    const l = document.createElement('div');
    l.className = 'menu-label';
    l.textContent = text;
    contextMenu.appendChild(l);
  };
  const addSep = () => {
    const s = document.createElement('div');
    s.className = 'menu-separator';
    contextMenu.appendChild(s);
  };

  const sub = cell.subCells[subIndex] || cell.subCells[0];

  addLabel('Typ');
  // Changing the cell type rebuilds the menu so the options for the new type
  // (e.g. entering clue text after switching to Ledtråd) are immediately
  // available instead of showing the stale options for the old type.
  const changeType = (type) => {
    editor.setCellType(cell, type);
    showContextMenu(x, y, cell, subIndex);
  };
  addItem('Bokstav', () => changeType(CELL_TYPES.LETTER));
  addItem('Ledtråd', () => changeType(CELL_TYPES.CLUE));
  addItem('Blockerad', () => changeType(CELL_TYPES.BLOCKED));
  addSep();

  if (sub.isClue()) {
    // Clue cells: arrow direction. The arrow points from the clue cell outward
    // into a letter cell. (Clue text is entered via the popup when selecting
    // the cell, so there is no text prompt here.)
    addLabel('Ledtrådspil');
    for (const [val, text] of [
      ['none', 'Ingen'],
      ['right-down', 'Höger → Ner (övre högra hörnet)'],
      ['down-right', 'Ner → Höger (nedre vänstra hörnet)'],
      ['right', 'Höger'],
      ['down', 'Ner'],
      ['up', 'Upp'],
      ['left', 'Vänster'],
    ]) {
      addItem(text, () => editor.setSubProperty(cell, subIndex, 'clueArrow', val === 'none' ? null : val));
    }
    addSep();
  }

  if (sub.isLetter()) {
    addLabel('Dela');
    if (cell.split) {
      addItem('Slå ihop ruta', () => editor.unsplitCell(cell));
    } else {
      addItem('Dela lodrätt', () => editor.splitCell(cell, 'v'));
      addItem('Dela vågrätt', () => editor.splitCell(cell, 'h'));
    }
    addSep();
    addLabel('Vändpil');
    for (const [val, text] of [['none', 'Ingen'], ['right-down', 'Höger → Ner'], ['down-right', 'Ner → Höger']]) {
      addItem(text, () => editor.setSubProperty(cell, subIndex, 'turnArrow', val === 'none' ? null : val));
    }
    addSep();
    addLabel('Blockkant');
    for (const [val, text] of [['none', 'Ingen'], ['top', 'Topp'], ['right', 'Höger'], ['bottom', 'Botten'], ['left', 'Vänster']]) {
      addItem(text, () => editor.setSubProperty(cell, subIndex, 'blockBorder', val === 'none' ? null : val));
    }
    addSep();
    addLabel('Triangelavgränsare');
    for (const [val, text] of [['none', 'Ingen'], ['top', 'Topp'], ['right', 'Höger'], ['bottom', 'Botten'], ['left', 'Vänster']]) {
      addItem(text, () => editor.setSubProperty(cell, subIndex, 'separator', val === 'none' ? null : val));
    }
    addSep();
    addLabel('Färg');
    addItem('Ingen färg', () => editor.setSubProperty(cell, subIndex, 'color', null));
    for (const [id, hex] of Object.entries(PASTEL_COLORS)) {
      const swatch = document.createElement('div');
      swatch.className = 'menu-swatch';
      swatch.style.background = hex;
      swatch.title = id;
      swatch.addEventListener('click', () => {
        editor.setSubProperty(cell, subIndex, 'color', id);
        hideContextMenu();
      });
      contextMenu.appendChild(swatch);
    }
  }

  // Position within viewport. The menu opens downward from the pointer by
  // default, and is flipped upward only when it would overflow the bottom. It
  // is always clamped so it never clips outside the window.
  const menuW = contextMenu.offsetWidth || 200;
  const menuH = contextMenu.offsetHeight || 300;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = x;
  let top = y;
  // Flip upward if the menu would extend past the bottom of the viewport.
  if (top + menuH > vh) top = y - menuH;
  // Clamp so the menu stays fully inside the viewport.
  left = Math.max(0, Math.min(left, vw - menuW));
  top = Math.max(0, Math.min(top, vh - menuH));
  contextMenu.style.left = left + 'px';
  contextMenu.style.top = top + 'px';
}

function hideContextMenu() {
  contextMenu.classList.add('hidden');
}

// --- Clue editor popup -----------------------------------------------------
// Selecting a clue cell opens a small popup with an input for the clue text and
// two buttons (✓ save, ✗ cancel). It commits on ENTER, ✓, or clicking elsewhere,
// and cancels (no update) on ESC or ✗. The popup is positioned just to the
// right of the cell (flipped left if it would overflow the grid-host).
function openClueInput(cell, subIndex) {
  const sub = cell.subCells[subIndex] || cell.subCells[0];
  if (!sub || !sub.isClue()) return;
  clueEditCell = { cell, subIndex };

  const rect = cellRect(puzzle, cell.col, cell.row);
  const pad = 12; // #grid-host padding
  clueInput.value = sub.clueText || '';
  cluePopup.classList.remove('hidden');
  // Position the popup to the right of the cell, clamped inside the grid-host.
  const hostW = gridHost.clientWidth;
  const popupW = cluePopup.offsetWidth || 200;
  let left = pad + rect.x + rect.w + 4;
  if (left + popupW > hostW - pad) left = pad + rect.x - popupW - 4;
  cluePopup.style.left = Math.max(pad, left) + 'px';
  cluePopup.style.top = (pad + rect.y) + 'px';
  clueInput.focus();
  clueInput.select();
}

function commitClueInput() {
  if (!clueEditCell) return;
  const { cell, subIndex } = clueEditCell;
  const sub = cell.subCells[subIndex] || cell.subCells[0];
  const value = clueInput.value;
  clueEditCell = null;
  cluePopup.classList.add('hidden');
  if (sub && sub.isClue() && value !== (sub.clueText || '')) {
    editor.setSubProperty(cell, subIndex, 'clueText', value);
  }
}

function cancelClueInput() {
  clueEditCell = null;
  cluePopup.classList.add('hidden');
}

// --- Event binding ---------------------------------------------------------
function bindEvents() {
  // Grid click / right-click
  gridHost.addEventListener('click', (e) => {
    const target = e.target.closest('svg');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = editor.hitTest(px, py);
    if (hit) {
      editor.focusCell(hit.cell, hit.subIndex);
      // Selecting a clue cell opens the clue editor popup. Stop propagation so
      // the document-level click handler doesn't immediately commit/close it.
      const sub = hit.cell.subCells[hit.subIndex] || hit.cell.subCells[0];
      if (sub && sub.isClue()) {
        openClueInput(hit.cell, hit.subIndex);
        e.stopPropagation();
      }
    }
  });

  gridHost.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const target = e.target.closest('svg');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = editor.hitTest(px, py);
    if (hit) {
      editor.focusCell(hit.cell, hit.subIndex);
      showContextMenu(e.clientX, e.clientY, hit.cell, hit.subIndex);
    }
  });

  // Editable title above the grid: commit to metadata on blur / Enter.
  puzzleTitle.addEventListener('blur', () => commitTitle());
  puzzleTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      puzzleTitle.blur();
    }
  });

  // Clue editor popup: ENTER commits, ESC cancels.
  clueInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitClueInput();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelClueInput();
    }
  });

  // Clicking outside the popup commits (and closes) it. Clicking the ✓ button
  // commits; clicking the ✗ button cancels. We use mousedown on the buttons to
  // prevent the input from blurring first (which would otherwise commit before
  // a cancel), so the button's own action is the only one that runs.
  clueOk.addEventListener('mousedown', (e) => e.preventDefault());
  clueCancel.addEventListener('mousedown', (e) => e.preventDefault());
  clueOk.addEventListener('click', () => commitClueInput());
  clueCancel.addEventListener('click', () => cancelClueInput());

  document.addEventListener('click', (e) => {
    if (!contextMenu.contains(e.target)) hideContextMenu();
    // Clicking outside the clue popup commits and closes it.
    if (clueEditCell && !cluePopup.contains(e.target)) {
      commitClueInput();
    }
  });

  // Keyboard
  document.addEventListener('keydown', (e) => {
    // While the inline clue editor is open, let it handle its own keys
    // (typing, ENTER, ESC) and don't treat input as grid commands.
    if (clueEditCell && document.activeElement === clueInput) {
      return;
    }
    // While the editable title (or any text input/textarea/contenteditable) is
    // focused, let it handle its own keys instead of treating them as grid
    // commands (letter entry, navigation, etc.).
    const ae = document.activeElement;
    if (ae && (ae === puzzleTitle || ae.isContentEditable ||
        ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) {
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); editor.undo(); }
      else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) { e.preventDefault(); editor.redo(); }
      else if (e.key === 's') { e.preventDefault(); doSave(); }
      return;
    }
    // Letter entry
    if (e.key.length === 1 && /[a-zA-ZåäöÅÄÖ]/.test(e.key)) {
      const cell = puzzle.getCellById(puzzle.selection.focusedCellId);
      if (cell) {
        const subIndex = puzzle.selection.focusedSubIndex;
        const sub = cell.subCells[subIndex];
        if (sub && sub.isLetter()) {
          editor.enterLetter(cell, subIndex, e.key.toUpperCase());
        }
      }
      return;
    }
    // DEL / Backspace clears the focused letter cell.
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const cell = puzzle.getCellById(puzzle.selection.focusedCellId);
      if (cell) {
        editor.clearLetter(cell, puzzle.selection.focusedSubIndex);
      }
      return;
    }
    // Cycle word on space
    if (e.key === ' ') {
      e.preventDefault();
      editor.cycleWord();
      return;
    }
    // Arrow navigation
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      navigate(e.key);
    }
  });

  // Toolbar buttons
  document.getElementById('btn-undo').addEventListener('click', () => editor.undo());
  document.getElementById('btn-redo').addEventListener('click', () => editor.redo());
  document.getElementById('btn-save').addEventListener('click', doSave);
  document.getElementById('btn-open').addEventListener('click', doOpen);
  document.getElementById('btn-print-puzzle').addEventListener('click', () => printMode(puzzle, 'puzzle'));
  document.getElementById('btn-print-key').addEventListener('click', () => printMode(puzzle, 'key'));
  document.getElementById('btn-metadata').addEventListener('click', openMetadataModal);

  // Metadata modal
  document.getElementById('meta-cancel').addEventListener('click', closeMetadataModal);
  document.getElementById('meta-save').addEventListener('click', saveMetadata);

  // Resize modal
  document.getElementById('btn-resize')?.addEventListener('click', openResizeModal);
  document.getElementById('resize-cancel')?.addEventListener('click', closeResizeModal);
  document.getElementById('resize-apply')?.addEventListener('click', applyResize);
}

function navigate(key) {
  const cell = puzzle.getCellById(puzzle.selection.focusedCellId);
  if (!cell) return;
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[key];
  const target = {
    up: puzzle.getCell(cell.col, cell.row - 1),
    down: puzzle.getCell(cell.col, cell.row + 1),
    left: puzzle.getCell(cell.col - 1, cell.row),
    right: puzzle.getCell(cell.col + 1, cell.row),
  }[dir];
  if (target) editor.focusCell(target, 0);
}

// --- Save / Open -----------------------------------------------------------
function doSave() {
  const name = (puzzle.metadata.title || 'puzzle').replace(/[^\w\-]+/g, '_');
  saveToFile(puzzle, name);
  autosave(puzzle);
}

async function doOpen() {
  try {
    const loaded = await openFromFile();
    if (stopAutosave) stopAutosave();
    puzzle = loaded;
    editor = new Editor(puzzle, {
      onRender: renderGrid,
      onPanelUpdate: updatePanel,
      onHistoryChange: updateHistoryButtons,
    });
    stopAutosave = startAutosave(puzzle);
    renderGrid();
    updatePanel();
    updateHistoryButtons();
  } catch (e) {
    alert('Kunde inte öppna filen: ' + e.message);
  }
}

// --- Metadata modal --------------------------------------------------------
function openMetadataModal() {
  document.getElementById('meta-title').value = puzzle.metadata.title || '';
  document.getElementById('meta-author').value = puzzle.metadata.author || '';
  document.getElementById('meta-description').value = puzzle.metadata.description || '';
  document.getElementById('meta-language').value = puzzle.metadata.language || 'sv';
  document.getElementById('metadata-modal').classList.remove('hidden');
}

function closeMetadataModal() {
  document.getElementById('metadata-modal').classList.add('hidden');
}

function saveMetadata() {
  puzzle.metadata.title = document.getElementById('meta-title').value;
  puzzle.metadata.author = document.getElementById('meta-author').value;
  puzzle.metadata.description = document.getElementById('meta-description').value;
  puzzle.metadata.language = document.getElementById('meta-language').value;
  closeMetadataModal();
  autosave(puzzle);
}

// --- Resize modal ----------------------------------------------------------
function openResizeModal() {
  document.getElementById('resize-cols').value = puzzle.cols;
  document.getElementById('resize-rows').value = puzzle.rows;
  document.getElementById('resize-warning').style.display = 'none';
  document.getElementById('resize-modal').classList.remove('hidden');
}

function closeResizeModal() {
  document.getElementById('resize-modal').classList.add('hidden');
}

function applyResize() {
  const cols = parseInt(document.getElementById('resize-cols').value, 10);
  const rows = parseInt(document.getElementById('resize-rows').value, 10);
  if (isNaN(cols) || isNaN(rows) || cols < 1 || rows < 1) return;
  const shrinking = cols < puzzle.cols || rows < puzzle.rows;
  if (shrinking) {
    const ok = confirm('Minskning kan förlora data. Fortsätta?');
    if (!ok) return;
  }
  editor.resize(cols, rows);
  closeResizeModal();
}

// --- Start -----------------------------------------------------------------
init();
