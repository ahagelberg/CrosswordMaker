// rules/clueLink.js — Clue-to-word linkage resolution.
//
// Responsibility: resolve which word a clue points to, using the standard rule
// plus a clue-arrow override. Does NOT render, edit, or do selection.

import { isTerminator, isLetterCell } from './terminators.js';
import { neighbor } from '../grid.js';

// Count consecutive letter cells to the right of a clue cell.
function countRight(puzzle, clueCell) {
  let count = 0;
  let cell = neighbor(puzzle, clueCell.col, clueCell.row, 'right');
  while (cell) {
    const s = cell.subCells[0];
    if (!isLetterCell(s)) break;
    count++;
    cell = neighbor(puzzle, cell.col, cell.row, 'right');
  }
  return count;
}

// Count consecutive letter cells below a clue cell.
function countDown(puzzle, clueCell) {
  let count = 0;
  let cell = neighbor(puzzle, clueCell.col, clueCell.row, 'down');
  while (cell) {
    const s = cell.subCells[0];
    if (!isLetterCell(s)) break;
    count++;
    cell = neighbor(puzzle, cell.col, cell.row, 'down');
  }
  return count;
}

// Resolve the direction a clue points to.
// Returns 'right' | 'down' | null.
//
// Standard rule (no arrow):
//   - If >=2 letter squares to the right => horizontal (right).
//   - Otherwise => vertical (down).
// Single-letter words:
//   - If only one letter free to the right and no or one free below => right.
//   - If only one letter free below and none free to the right => down.
//
// Arrow override: a clue arrow explicitly sets the direction.
export function resolveClueDirection(puzzle, clueCell) {
  if (!clueCell) return null;

  // Arrow override. The clue arrow points from the clue cell into the word.
  // 'right'/'right-down' start the word to the right; 'down'/'down-right'
  // start the word below. up/left arrows indicate the word is elsewhere, so
  // we fall through to the standard rule for the linkage target.
  const s = clueCell.subCells[0];
  if (s && s.clueArrow) {
    if (s.clueArrow === 'right' || s.clueArrow === 'right-down') return 'right';
    if (s.clueArrow === 'down' || s.clueArrow === 'down-right') return 'down';
  }

  const right = countRight(puzzle, clueCell);
  const down = countDown(puzzle, clueCell);

  // Standard rule.
  if (right >= 2) return 'right';

  // Single-letter rules.
  if (right === 1 && down <= 1) return 'right';
  if (down === 1 && right === 0) return 'down';

  // Otherwise vertical down.
  return 'down';
}

// Resolve the full linkage for a clue cell: returns
// { dir, startCell, cells, text } or null if no word found.
export function resolveClueLink(puzzle, clueCell) {
  const dir = resolveClueDirection(puzzle, clueCell);
  if (!dir) return null;
  const start = neighbor(puzzle, clueCell.col, clueCell.row, dir);
  if (!start) return null;
  const s = start.subCells[0];
  if (!isLetterCell(s)) return null;

  // Follow the word from the start cell in the given direction (with bends).
  const cells = [];
  let cell = start;
  let curDir = dir;
  let guard = 0;
  while (cell && guard < 1000) {
    guard++;
    const cs = cell.subCells[0];
    if (isTerminator(cs)) break;
    cells.push(cell);
    // Follow turn arrows.
    if (cs.turnArrow === 'right-down' && curDir === 'right') curDir = 'down';
    else if (cs.turnArrow === 'down-right' && curDir === 'down') curDir = 'right';
    cell = neighbor(puzzle, cell.col, cell.row, curDir);
  }
  if (cells.length === 0) return null;
  const text = cells.map((c) => c.subCells[0].solutionLetter || '').join('');
  return { dir, startCell: start, cells, text };
}
