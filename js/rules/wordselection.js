// rules/wordselection.js — Bent-word detection + H/V selection cycle.
//
// Responsibility: given a focused cell, determine the candidate word
// interpretations (horizontal/vertical, with/without arrows) and return the
// set of selected cells. Does NOT render, edit, or do clue linkage.

import { isLetterCell } from './terminators.js';
import { neighbor } from '../grid.js';

// The four selection modes, in cycle order.
export const MODES = ['h-with', 'h-without', 'v-with', 'v-without'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Get the primary sub-cell of a cell (index 0). For word runs we operate on
// the cell level using its first sub-cell as the representative.
function subOf(cell) {
  return cell ? cell.subCells[0] : null;
}

// A cell can be part of a word run only if it is a letter cell that actually
// holds a solution letter (and isn't blocked by a border/separator). Empty
// letter cells, clue cells, and blocked cells all stop the run. This makes
// selection step cell-by-cell and only highlight cells that contain letters,
// so a lone letter in an otherwise empty row selects just that cell.
function canBeInWord(subCell) {
  if (!subCell) return false;
  if (!subCell.isLetter()) return false;
  if (subCell.hasBlockBorder() || subCell.hasSeparator()) return false;
  return !!subCell.solutionLetter;
}

function opposite(dir) {
  switch (dir) {
    case 'right': return 'left';
    case 'left': return 'right';
    case 'up': return 'down';
    case 'down': return 'up';
    default: return null;
  }
}

// Does this cell have a turn arrow that bends the word in the given direction?
// A 'right-down' arrow means: coming horizontally, the word turns down.
// A 'down-right' arrow means: coming vertically, the word turns right.
function turnTo(cell, fromDir) {
  const s = subOf(cell);
  if (!s || !s.turnArrow) return null;
  if (s.turnArrow === 'right-down' && fromDir === 'right') return 'down';
  if (s.turnArrow === 'down-right' && fromDir === 'down') return 'right';
  return null;
}

// ---------------------------------------------------------------------------
// Backward extension — find the start of the word that a clicked cell belongs to.
// Words read left-to-right or up-to-down, so we walk backward from the clicked
// cell to the first letter cell before a terminator. Turn arrows are honoured so
// bent words are traced back to their true start.
// ---------------------------------------------------------------------------

// The direction the word travelled to reach `cell`, given the selection mode.
function initialBackDir(cell, mode) {
  const s = subOf(cell);
  if (s && s.turnArrow === 'right-down') return 'left';
  if (s && s.turnArrow === 'down-right') return 'up';
  return mode === 'h-with' || mode === 'h-without' ? 'left' : 'up';
}

// Walk one step backward from `cur` (which the word reached by moving in
// `backDir`). Returns { cell, backDir } for the previous cell, or null if the
// word starts at `cur`.
function backwardStep(puzzle, cur, backDir) {
  const prev = neighbor(puzzle, cur.col, cur.row, backDir);
  if (!prev) return null;
  const s = subOf(prev);
  if (!canBeInWord(s)) return null;
  // The word leaves `prev` toward `cur`, i.e. in the opposite of `backDir`.
  const leaveDir = opposite(backDir);
  let enterDir;
  const arrow = s.turnArrow;
  if (arrow === 'right-down') {
    if (leaveDir !== 'down') return null;
    enterDir = 'left';
  } else if (arrow === 'down-right') {
    if (leaveDir !== 'right') return null;
    enterDir = 'up';
  } else {
    enterDir = leaveDir;
  }
  return { cell: prev, backDir: opposite(enterDir) };
}

// Find the first cell of the word containing `cell` for the given mode.
function findStart(puzzle, cell, mode) {
  let cur = cell;
  let backDir = initialBackDir(cell, mode);
  let guard = 0;
  while (guard < 1000) {
    guard++;
    const step = backwardStep(puzzle, cur, backDir);
    if (!step) break;
    cur = step.cell;
    backDir = step.backDir;
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Straight run (no bends) in a given direction.
// Returns array of cells starting from startCell moving in dir until a terminator.
// ---------------------------------------------------------------------------
function straightRun(puzzle, startCell, dir) {
  const cells = [];
  let cell = startCell;
  while (cell) {
    const s = subOf(cell);
    if (!canBeInWord(s)) break;
    cells.push(cell);
    cell = neighbor(puzzle, cell.col, cell.row, dir);
  }
  return cells;
}

// ---------------------------------------------------------------------------
// Bent run (with arrows). Follows turn arrows to trace the full bent word.
// Starts at startCell moving in initialDir. At each cell, if there's a turn
// arrow matching the current direction, the word bends.
// ---------------------------------------------------------------------------
function bentRun(puzzle, startCell, initialDir) {
  const cells = [];
  let cell = startCell;
  let dir = initialDir;
  let guard = 0;
  while (cell && guard < 1000) {
    guard++;
    const s = subOf(cell);
    if (!canBeInWord(s)) break;
    cells.push(cell);
    const nextDir = turnTo(cell, dir);
    if (nextDir) {
      dir = nextDir;
    }
    cell = neighbor(puzzle, cell.col, cell.row, dir);
  }
  return cells;
}

// ---------------------------------------------------------------------------
// Candidate word for a given mode.
// Returns { cells, text } or null if the word has no letters.
// ---------------------------------------------------------------------------
function candidateWord(puzzle, cell, mode) {
  // Clicking a cell without a letter selects nothing. This also prevents the
  // backward extension from reaching into a neighbouring word when the clicked
  // cell itself is empty.
  if (!canBeInWord(subOf(cell))) return null;
  // Extend backward to the true start of the word, then run forward so that
  // clicking any cell in a word selects the whole word.
  const startCell = findStart(puzzle, cell, mode);
  let cells;
  if (mode === 'h-with') {
    // Horizontal with arrows: start by going right, following bends.
    cells = bentRun(puzzle, startCell, 'right');
  } else if (mode === 'h-without') {
    cells = straightRun(puzzle, startCell, 'right');
  } else if (mode === 'v-with') {
    cells = bentRun(puzzle, startCell, 'down');
  } else {
    cells = straightRun(puzzle, startCell, 'down');
  }
  if (cells.length === 0) return null;
  const text = cells
    .map((c) => subOf(c).solutionLetter || '')
    .join('');
  // A word is only selectable if it actually contains letters. In an empty
  // puzzle there are no terminators, so the run would span the whole row or
  // column; without letters there is nothing to select.
  if (text === '') return null;
  return { cells, text };
}

// ---------------------------------------------------------------------------
// Main entry: compute the word selection for a focused cell.
// Returns an array of valid candidate words (in cycle order), each
// { mode, cells, text }. The editor cycles through these on repeated clicks.
// ---------------------------------------------------------------------------
export function wordCandidates(puzzle, cell) {
  if (!cell) return [];
  const candidates = [];
  const seen = new Set();
  for (const mode of MODES) {
    const word = candidateWord(puzzle, cell, mode);
    if (!word || word.cells.length === 0) continue;
    // Skip arrow modes that contain no turn arrows: without any bends they are
    // identical to the corresponding without-arrow mode, so offering both would
    // make the cycle appear to "do nothing" on the second click.
    if ((mode === 'h-with' || mode === 'v-with') && !word.cells.some((c) => subOf(c).turnArrow)) continue;
    // Deduplicate by cell set (safety net for coinciding interpretations).
    const key = word.cells.map((c) => c.id).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ mode, cells: word.cells, text: word.text });
  }
  // Order candidates so the most useful interpretation is selected first:
  //   1. Real words (length >= 2) always come before single-letter
  //      interpretations, which are only reached on subsequent clicks.
  //   2. Among real words, horizontal comes before vertical (reading is
  //      left-to-right), so a horizontal word wins over a vertical word of
  //      similar length.
  //   3. Within the same orientation, longer words come first.
  // Equal-length candidates keep their MODES order (stable sort).
  const orient = (mode) => (mode === 'h-with' || mode === 'h-without') ? 0 : 1;
  const isSingle = (c) => c.cells.length <= 1;
  candidates.sort((a, b) => {
    if (isSingle(a) !== isSingle(b)) return isSingle(a) ? 1 : -1;
    if (!isSingle(a)) {
      const o = orient(a.mode) - orient(b.mode);
      if (o !== 0) return o;
    }
    return b.cells.length - a.cells.length;
  });
  return candidates;
}

// Convenience: get the first valid candidate (used when selecting a word).
export function selectWord(puzzle, cell) {
  const candidates = wordCandidates(puzzle, cell);
  return candidates.length > 0 ? candidates[0] : null;
}

// ---------------------------------------------------------------------------
// Clue word selection (priority 1): clicking a clue cell selects the word it
// points to. The direction is resolved by clueLink.js; here we just select the
// word starting at the clue's target using the resolved direction.
// ---------------------------------------------------------------------------
export function selectClueWord(puzzle, clueCell, dir) {
  if (!clueCell || !dir) return null;
  const start = neighbor(puzzle, clueCell.col, clueCell.row, dir);
  if (!start) return null;
  const s = subOf(start);
  if (!isLetterCell(s)) return null;
  // Follow the word from the start cell in the given direction (with bends).
  const cells = bentRun(puzzle, start, dir);
  if (cells.length === 0) return null;
  const text = cells.map((c) => subOf(c).solutionLetter || '').join('');
  if (text === '') return null;
  return { mode: dir === 'right' ? 'h-with' : 'v-with', cells, text };
}
