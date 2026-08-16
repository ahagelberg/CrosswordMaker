// rules/letterflow.js — Smart letter-entry flow (next-cell decision).
//
// Responsibility: decide the next cell/sub-cell for letter entry after typing
// a letter. Does NOT render, edit, or do selection.

import { isLetterCell } from './terminators.js';
import { neighbor, subNeighborWithinCell } from '../grid.js';

// Decide the next focus target after entering a letter in the given cell/sub-cell.
//
// Rules:
//   - If the previously filled square was the one ABOVE the current square,
//     focus moves DOWN.
//   - Otherwise, focus moves RIGHT (horizontal).
//   - If no square was filled before, or the previous square was not adjacent,
//     default to horizontal movement.
//
// Returns { cell, subIndex } for the next target, or null if none.
export function nextCell(puzzle, currentCell, currentSubIndex, prevCell, prevSubIndex) {
  if (!currentCell) return null;

  // Determine whether the previous filled square was directly above the current.
  let moveDown = false;
  if (prevCell) {
    if (prevCell.col === currentCell.col && prevCell.row === currentCell.row - 1) {
      // Previous cell is directly above the current cell.
      // If the current cell is split horizontally (top/bottom), the previous
      // sub-cell may be the top half of the same cell.
      moveDown = true;
    } else if (
      prevCell.id === currentCell.id &&
      currentCell.split &&
      currentCell.split.axis === 'h' &&
      prevSubIndex === 0 &&
      currentSubIndex === 1
    ) {
      // Previous was the top half of the same split cell, current is bottom half.
      moveDown = true;
    }
  }

  if (moveDown) {
    // Try to move down.
    // First, if the current cell is split horizontally and we're in the top
    // half, move to the bottom half of the same cell.
    if (currentCell.split && currentCell.split.axis === 'h' && currentSubIndex === 0) {
      return { cell: currentCell, subIndex: 1 };
    }
    const below = neighbor(puzzle, currentCell.col, currentCell.row, 'down');
    if (below && isLetterCell(below.subCells[0])) {
      return { cell: below, subIndex: 0 };
    }
    return null;
  }

  // Otherwise move right (horizontal).
  // If the current cell is split vertically and we're in the left half, move
  // to the right half of the same cell.
  if (currentCell.split && currentCell.split.axis === 'v' && currentSubIndex === 0) {
    return { cell: currentCell, subIndex: 1 };
  }
  const right = neighbor(puzzle, currentCell.col, currentCell.row, 'right');
  if (right && isLetterCell(right.subCells[0])) {
    return { cell: right, subIndex: 0 };
  }
  return null;
}
