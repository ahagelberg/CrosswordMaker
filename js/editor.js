// editor.js — User interaction, applying edits to cells/grid, undo/redo,
// calling rules, reading/updating the Selection.
//
// Responsibility: editing and interaction. Does NOT do rendering internals,
// rule logic, or file I/O.

import { CELL_TYPES } from './cells.js';
import { hitTest, subCellRect, neighbor } from './grid.js';
import { wordCandidates } from './rules/wordselection.js';
import { nextCell } from './rules/letterflow.js';
import { isLetterCell } from './rules/terminators.js';

// ---------------------------------------------------------------------------
// Undo/redo — based on individual edits.
// Each edit is a { type, ...payload } command with apply/undo functions.
// ---------------------------------------------------------------------------
class EditHistory {
  constructor() {
    this.undoStack = [];
    this.redoStack = [];
  }

  push(edit) {
    this.undoStack.push(edit);
    this.redoStack = [];
    if (this.undoStack.length > 500) this.undoStack.shift();
  }

  undo() {
    const edit = this.undoStack.pop();
    if (!edit) return null;
    edit.undo();
    this.redoStack.push(edit);
    return edit;
  }

  redo() {
    const edit = this.redoStack.pop();
    if (!edit) return null;
    edit.apply();
    this.undoStack.push(edit);
    return edit;
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------
export class Editor {
  constructor(puzzle, { onRender, onPanelUpdate, onHistoryChange } = {}) {
    this.puzzle = puzzle;
    this.history = new EditHistory();
    this.onRender = onRender || (() => {});
    this.onPanelUpdate = onPanelUpdate || (() => {});
    this.onHistoryChange = onHistoryChange || (() => {});
    this._prevCell = null;
    this._prevSubIndex = 0;
    this._cycleIndex = 0;
    this._candidates = [];
    this._lastWordCellId = null;
  }

  // --- selection ----------------------------------------------------------
  focusCell(cell, subIndex = 0) {
    if (!cell) return;
    this.puzzle.selection.focusedCellId = cell.id;
    this.puzzle.selection.focusedSubIndex = subIndex;
    this._updateWordSelection(cell);
    this.onRender();
    this.onPanelUpdate();
  }

  _updateWordSelection(cell) {
    const sub = cell.subCells[this.puzzle.selection.focusedSubIndex] || cell.subCells[0];
    // Clue cells are never part of words and never trigger word selection.
    // They are only focused so their properties can be edited via the context
    // menu; any previously selected word is cleared.
    if (sub.isClue()) {
      this.puzzle.selection.clearWord();
      return;
    }
    // Otherwise cycle through candidate word interpretations.
    // Reset the cycle when focusing a different cell so the mode is consistent
    // (always starts at the first candidate) instead of drifting with each click.
    if (this._lastWordCellId !== cell.id) {
      this._cycleIndex = 0;
      this._lastWordCellId = cell.id;
    }
    this._candidates = wordCandidates(this.puzzle, cell);
    if (this._candidates.length === 0) {
      this.puzzle.selection.clearWord();
      return;
    }
    // Advance the cycle on each focus of a new cell.
    const cand = this._candidates[this._cycleIndex % this._candidates.length];
    this._cycleIndex = (this._cycleIndex + 1) % this._candidates.length;
    this.puzzle.selection.setWord(cand.cells.map((c) => c.id), cand.text, cand.mode);
  }

  // Cycle to the next word interpretation for the focused cell.
  cycleWord() {
    const cell = this.puzzle.getCellById(this.puzzle.selection.focusedCellId);
    if (!cell) return;
    this._candidates = wordCandidates(this.puzzle, cell);
    if (this._candidates.length === 0) {
      this.puzzle.selection.clearWord();
      this.onRender();
      return;
    }
    const cand = this._candidates[this._cycleIndex % this._candidates.length];
    this._cycleIndex = (this._cycleIndex + 1) % this._candidates.length;
    this.puzzle.selection.setWord(cand.cells.map((c) => c.id), cand.text, cand.mode);
    this.onRender();
    this.onPanelUpdate();
  }

  // --- hit testing --------------------------------------------------------
  // Given pixel coords, return { cell, subIndex } or null.
  hitTest(px, py) {
    const pos = hitTest(this.puzzle, px, py);
    if (!pos) return null;
    const cell = this.puzzle.getCell(pos.col, pos.row);
    if (!cell) return null;
    // Determine which sub-cell was clicked.
    let subIndex = 0;
    if (cell.split) {
      const rect = subCellRect(this.puzzle, cell, 0);
      if (cell.split.axis === 'v') {
        subIndex = px >= rect.x + rect.w ? 1 : 0;
      } else {
        subIndex = py >= rect.y + rect.h ? 1 : 0;
      }
    }
    return { cell, subIndex };
  }

  // --- edits --------------------------------------------------------------
  setCellType(cell, type) {
    if (!cell || cell.type === type) return;
    const oldType = cell.type;
    const edit = {
      type: 'set-type',
      apply: () => cell.setType(type),
      undo: () => cell.setType(oldType),
    };
    this._apply(edit);
  }

  setSubProperty(cell, subIndex, prop, value) {
    const sub = cell.subCells[subIndex];
    if (!sub) return;
    const oldValue = sub[prop];
    if (oldValue === value) return;
    const edit = {
      type: 'set-prop',
      apply: () => { sub[prop] = value; },
      undo: () => { sub[prop] = oldValue; },
    };
    this._apply(edit);
  }

  splitCell(cell, axis) {
    if (!cell || cell.split) return;
    const edit = {
      type: 'split',
      apply: () => cell.splitInto(axis),
      undo: () => cell.unsplit(),
    };
    this._apply(edit);
  }

  unsplitCell(cell) {
    if (!cell || !cell.split) return;
    const axis = cell.split.axis;
    const edit = {
      type: 'unsplit',
      apply: () => cell.unsplit(),
      undo: () => cell.splitInto(axis),
    };
    this._apply(edit);
  }

  // --- letter entry -------------------------------------------------------
  enterLetter(cell, subIndex, letter) {
    const sub = cell.subCells[subIndex];
    if (!sub || !sub.isLetter()) return;
    const oldLetter = sub.solutionLetter;
    const edit = {
      type: 'letter',
      apply: () => { sub.solutionLetter = letter; },
      undo: () => { sub.solutionLetter = oldLetter; },
    };
    this._apply(edit, { advance: true, cell, subIndex });
  }

  // Clear the solution letter of a letter cell (DEL/Backspace). Unlike
  // enterLetter this does not advance to the next cell.
  clearLetter(cell, subIndex) {
    const sub = cell.subCells[subIndex];
    if (!sub || !sub.isLetter() || !sub.solutionLetter) return;
    const oldLetter = sub.solutionLetter;
    const edit = {
      type: 'letter',
      apply: () => { sub.solutionLetter = ''; },
      undo: () => { sub.solutionLetter = oldLetter; },
    };
    this._apply(edit, { advance: false, cell, subIndex });
  }

  // --- grid resize --------------------------------------------------------
  resize(cols, rows) {
    const old = { cols: this.puzzle.cols, rows: this.puzzle.rows };
    const edit = {
      type: 'resize',
      apply: () => this.puzzle.resize(cols, rows),
      undo: () => this.puzzle.resize(old.cols, old.rows),
    };
    this._apply(edit);
  }

  // --- internal -----------------------------------------------------------
  _apply(edit, opts = {}) {
    edit.apply();
    this.history.push(edit);
    this._afterEdit(opts);
  }

  _afterEdit({ advance = false, cell, subIndex } = {}) {
    if (advance && cell) {
      const next = nextCell(this.puzzle, cell, subIndex, this._prevCell, this._prevSubIndex);
      this._prevCell = cell;
      this._prevSubIndex = subIndex;
      if (next) {
        this.focusCell(next.cell, next.subIndex);
        this.onHistoryChange();
        return;
      }
    }
    this.onRender();
    this.onPanelUpdate();
    this.onHistoryChange();
  }

  undo() {
    const edit = this.history.undo();
    if (edit) {
      this.onRender();
      this.onPanelUpdate();
      this.onHistoryChange();
    }
  }

  redo() {
    const edit = this.history.redo();
    if (edit) {
      this.onRender();
      this.onPanelUpdate();
      this.onHistoryChange();
    }
  }

  canUndo() { return this.history.canUndo(); }
  canRedo() { return this.history.canRedo(); }
}
