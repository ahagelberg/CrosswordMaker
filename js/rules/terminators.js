// rules/terminators.js — The single definition of what ends a word run.
//
// Responsibility: defines whether a sub-cell terminates a word run.
// Shared by wordselection.js and clueLink.js (DRY).
// Does NOT do selection logic or linkage logic.

// A sub-cell terminates a word run if it is not a letter cell that can hold
// a solution letter. Blocked cells, clue cells (without letters), block borders,
// and triangle separators all terminate a run.
//
// Note: a clue cell is a terminator for word runs (it cannot hold a solution
// letter). Block borders and triangle separators on a letter cell also terminate.

// Returns true if the given sub-cell cannot be part of a word run.
export function isTerminator(subCell) {
  if (!subCell) return true;
  // Blocked cells terminate.
  if (subCell.isBlocked()) return true;
  // Clue cells terminate (they hold clue text, not letters).
  if (subCell.isClue()) return true;
  // A letter cell with a block border or separator terminates the run
  // (the border/separator acts as a word break).
  if (subCell.hasBlockBorder() || subCell.hasSeparator()) return true;
  // Otherwise it's a letter cell that can be part of a run.
  return false;
}

// Returns true if the given sub-cell is a letter cell that can hold a letter
// (i.e. is part of a word run).
export function isLetterCell(subCell) {
  return !!subCell && subCell.isLetter() && !subCell.hasBlockBorder() && !subCell.hasSeparator();
}
