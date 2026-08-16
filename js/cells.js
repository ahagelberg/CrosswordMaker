// cells.js — The Puzzle class (the puzzle/grid itself), the cell class hierarchy,
// sub-cell state, the Selection object, and Puzzle self-serialization.
//
// Responsibility: owns the grid of cell objects, the Selection, and serialization
// of itself. Does NOT do grid queries (grid.js), rules (rules/), rendering
// (renderer.js), editing (editor.js), or file I/O (storage.js).

// ---------------------------------------------------------------------------
// Cell types
// ---------------------------------------------------------------------------
export const CELL_TYPES = {
  LETTER: 'letter',
  CLUE: 'clue',
  BLOCKED: 'blocked',
};

// ---------------------------------------------------------------------------
// SubCell — the actual editable square.
// A Cell holds one implicit SubCell when unsplit, or exactly two when split.
// ---------------------------------------------------------------------------
export class SubCell {
  constructor({ id, parentCellId, index, type = CELL_TYPES.LETTER } = {}) {
    this.id = id;
    this.parentCellId = parentCellId;
    this.index = index; // 0 for unsplit, 0/1 for split
    this.type = type;
    this.clueText = '';
    // Clue arrow: points from the clue cell outward into a letter cell.
    // 'right-down' (upper-right corner) | 'down-right' (lower-left corner)
    // | 'up' | 'down' | 'left' | 'right' (small triangle on that edge).
    this.clueArrow = null;
    this.turnArrow = null; // 'right-down' | 'down-right'
    this.solutionLetter = '';
    this.pictureRef = null; // pictureId (future)
    this.color = null; // colorId (pastel palette)
    this.blockBorder = null; // 'top' | 'right' | 'bottom' | 'left'
    this.separator = null; // 'top' | 'right' | 'bottom' | 'left'
  }

  // --- self-description ---------------------------------------------------
  isLetter() { return this.type === CELL_TYPES.LETTER; }
  isClue() { return this.type === CELL_TYPES.CLUE; }
  isBlocked() { return this.type === CELL_TYPES.BLOCKED; }
  hasClueArrow() { return !!this.clueArrow; }
  hasTurnArrow() { return !!this.turnArrow; }
  hasBlockBorder() { return !!this.blockBorder; }
  hasSeparator() { return !!this.separator; }
  hasLetter() { return this.isLetter() && !!this.solutionLetter; }
  hasColor() { return this.isLetter() && !!this.color; }

  // A clue cell always acts as a block (word separator).
  actsAsBlock() {
    return this.isClue() || this.isBlocked() || !!this.blockBorder || !!this.separator;
  }

  toJSON() {
    const o = {
      id: this.id,
      parentCellId: this.parentCellId,
      index: this.index,
      type: this.type,
    };
    if (this.clueText) o.clueText = this.clueText;
    if (this.clueArrow) o.clueArrow = this.clueArrow;
    if (this.turnArrow) o.turnArrow = this.turnArrow;
    if (this.solutionLetter) o.solutionLetter = this.solutionLetter;
    if (this.pictureRef) o.pictureRef = this.pictureRef;
    if (this.color) o.color = this.color;
    if (this.blockBorder) o.blockBorder = this.blockBorder;
    if (this.separator) o.separator = this.separator;
    return o;
  }

  static fromJSON(json) {
    const s = new SubCell({
      id: json.id,
      parentCellId: json.parentCellId,
      index: json.index,
      type: json.type,
    });
    s.clueText = json.clueText || '';
    s.clueArrow = json.clueArrow || null;
    s.turnArrow = json.turnArrow || null;
    s.solutionLetter = json.solutionLetter || '';
    s.pictureRef = json.pictureRef || null;
    s.color = json.color || null;
    s.blockBorder = json.blockBorder || null;
    s.separator = json.separator || null;
    return s;
  }
}

// ---------------------------------------------------------------------------
// Cell — base class. Every square in the grid is a Cell object.
// Each cell knows what type it is and keeps track of its own content/features.
// ---------------------------------------------------------------------------
export class Cell {
  constructor({ id, col, row, type = CELL_TYPES.LETTER } = {}) {
    this.id = id;
    this.col = col;
    this.row = row;
    this.type = type;
    this.split = null; // null | { axis: 'v' | 'h' }
    this.subCells = []; // SubCell[]
    this._initSubCells();
  }

  _initSubCells() {
    if (this.split) {
      this.subCells = [
        new SubCell({ id: `${this.id}-s0`, parentCellId: this.id, index: 0, type: this.type }),
        new SubCell({ id: `${this.id}-s1`, parentCellId: this.id, index: 1, type: this.type }),
      ];
    } else {
      this.subCells = [
        new SubCell({ id: `${this.id}-s0`, parentCellId: this.id, index: 0, type: this.type }),
      ];
    }
  }

  // --- self-description ---------------------------------------------------
  isLetter() { return this.type === CELL_TYPES.LETTER; }
  isClue() { return this.type === CELL_TYPES.CLUE; }
  isBlocked() { return this.type === CELL_TYPES.BLOCKED; }
  isSplit() { return !!this.split; }

  setType(type) {
    this.type = type;
    for (const s of this.subCells) s.type = type;
  }

  // Split into exactly two sub-cells along axis 'v' (vertical divider => left/right)
  // or 'h' (horizontal divider => top/bottom).
  splitInto(axis) {
    if (this.split) return;
    this.split = { axis };
    this.subCells = [
      new SubCell({ id: `${this.id}-s0`, parentCellId: this.id, index: 0, type: this.type }),
      new SubCell({ id: `${this.id}-s1`, parentCellId: this.id, index: 1, type: this.type }),
    ];
  }

  unsplit() {
    if (!this.split) return;
    // Merge: keep the first sub-cell's content as the single cell's content.
    const merged = this.subCells[0];
    this.split = null;
    this.subCells = [
      new SubCell({
        id: `${this.id}-s0`,
        parentCellId: this.id,
        index: 0,
        type: merged.type,
      }),
    ];
    const s = this.subCells[0];
    s.clueText = merged.clueText;
    s.clueArrow = merged.clueArrow;
    s.turnArrow = merged.turnArrow;
    s.solutionLetter = merged.solutionLetter;
    s.pictureRef = merged.pictureRef;
    s.color = merged.color;
    s.blockBorder = merged.blockBorder;
    s.separator = merged.separator;
  }

  toJSON() {
    const o = {
      id: this.id,
      col: this.col,
      row: this.row,
      type: this.type,
      subCells: this.subCells.map((s) => s.toJSON()),
    };
    if (this.split) o.split = { axis: this.split.axis };
    return o;
  }

  static fromJSON(json) {
    const c = new Cell({ id: json.id, col: json.col, row: json.row, type: json.type });
    if (json.split) c.split = { axis: json.split.axis };
    c.subCells = json.subCells.map((s) => SubCell.fromJSON(s));
    return c;
  }
}

// ---------------------------------------------------------------------------
// LetterCell — a regular letter cell.
// ---------------------------------------------------------------------------
export class LetterCell extends Cell {
  constructor(opts = {}) {
    super({ ...opts, type: CELL_TYPES.LETTER });
  }
}

// ---------------------------------------------------------------------------
// PictureClueCell — a sub-class of LetterCell. Behaves exactly like a regular
// letter cell but with a different background color and distinguishable by type.
// (Future feature; modeled now.)
// ---------------------------------------------------------------------------
export class PictureClueCell extends LetterCell {
  constructor(opts = {}) {
    super(opts);
    this.pictureClue = true;
  }

  isPictureClue() { return true; }
}

// ---------------------------------------------------------------------------
// ClueCell — holds clue text and clue arrow; always acts as a block.
// ---------------------------------------------------------------------------
export class ClueCell extends Cell {
  constructor(opts = {}) {
    super({ ...opts, type: CELL_TYPES.CLUE });
  }
}

// ---------------------------------------------------------------------------
// BlockedCell — solid black, no content.
// ---------------------------------------------------------------------------
export class BlockedCell extends Cell {
  constructor(opts = {}) {
    super({ ...opts, type: CELL_TYPES.BLOCKED });
  }
}

// ---------------------------------------------------------------------------
// Selection — an object used by the Puzzle class to select cells.
// Tracks the focused cell/sub-cell and the selected word (set of highlighted cells).
// ---------------------------------------------------------------------------
export class Selection {
  constructor() {
    this.focusedCellId = null; // Cell id
    this.focusedSubIndex = 0; // SubCell index within the cell
    this.wordCellIds = []; // Cell ids of the selected word
    this.wordText = ''; // assembled letters of the selected word
    this.mode = null; // 'h-with' | 'h-without' | 'v-with' | 'v-without'
  }

  focusedSubCell(puzzle) {
    if (!this.focusedCellId) return null;
    const cell = puzzle.getCellById(this.focusedCellId);
    if (!cell) return null;
    return cell.subCells[this.focusedSubIndex] || cell.subCells[0];
  }

  clearWord() {
    this.wordCellIds = [];
    this.wordText = '';
    this.mode = null;
  }

  setWord(cellIds, text, mode) {
    this.wordCellIds = cellIds;
    this.wordText = text;
    this.mode = mode;
  }

  toJSON() {
    return {
      focusedCellId: this.focusedCellId,
      focusedSubIndex: this.focusedSubIndex,
    };
  }

  static fromJSON(json) {
    const s = new Selection();
    if (json) {
      s.focusedCellId = json.focusedCellId || null;
      s.focusedSubIndex = json.focusedSubIndex || 0;
    }
    return s;
  }
}

// ---------------------------------------------------------------------------
// Picture (future) and BigArrow (future) — stubbed for serialization readiness.
// ---------------------------------------------------------------------------
export class Picture {
  constructor({ id, name = '', imageData = null, region = null, credit = '', showCredit = false } = {}) {
    this.id = id;
    this.name = name;
    this.imageData = imageData;
    this.region = region; // { col, row, cols, rows }
    this.credit = credit;
    this.showCredit = showCredit;
  }

  toJSON() {
    const o = { id: this.id, name: this.name, region: this.region };
    if (this.imageData) o.imageData = this.imageData;
    if (this.credit) o.credit = this.credit;
    if (this.showCredit) o.showCredit = this.showCredit;
    return o;
  }

  static fromJSON(json) {
    return new Picture({
      id: json.id,
      name: json.name,
      imageData: json.imageData || null,
      region: json.region || null,
      credit: json.credit || '',
      showCredit: !!json.showCredit,
    });
  }
}

export class BigArrow {
  constructor({ id, fromCellId = null, toCellId = null, direction = null } = {}) {
    this.id = id;
    this.fromCellId = fromCellId;
    this.toCellId = toCellId;
    this.direction = direction;
  }

  toJSON() {
    return { id: this.id, fromCellId: this.fromCellId, toCellId: this.toCellId, direction: this.direction };
  }

  static fromJSON(json) {
    return new BigArrow(json);
  }
}

// ---------------------------------------------------------------------------
// Puzzle — the puzzle/grid itself. Holds the grid of cell objects, the metadata,
// decorations/settings, picture/big-arrow collections, and a Selection.
// Knows how to serialize/deserialize itself (via a serializer helper).
// ---------------------------------------------------------------------------
export class Puzzle {
  constructor({ cols = 20, rows = 20 } = {}) {
    this.cols = cols;
    this.rows = rows;
    this.metadata = {
      title: '',
      author: '',
      description: '',
      language: 'sv',
    };
    this.decorations = {
      borderThickness: 1,
      fontFamily: 'handwriting',
    };
    this.settings = {
      cellSize: 40, // px
      gutter: 2, // px
    };
    this.pictures = []; // Picture[] (future)
    this.bigArrows = []; // BigArrow[] (future)
    this.selection = new Selection();
    this._cells = [];
    this._idSeq = 0;
    this._initGrid();
  }

  _initGrid() {
    this._cells = [];
    for (let r = 0; r < this.rows; r++) {
      const row = [];
      for (let c = 0; c < this.cols; c++) {
        row.push(this._makeCell(c, r, CELL_TYPES.LETTER));
      }
      this._cells.push(row);
    }
  }

  _makeCell(col, row, type) {
    const id = `c${this._idSeq++}`;
    let cell;
    switch (type) {
      case CELL_TYPES.CLUE: cell = new ClueCell({ id, col, row }); break;
      case CELL_TYPES.BLOCKED: cell = new BlockedCell({ id, col, row }); break;
      default: cell = new LetterCell({ id, col, row });
    }
    return cell;
  }

  // --- grid access --------------------------------------------------------
  getCell(col, row) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return null;
    return this._cells[row][col];
  }

  getCellById(id) {
    for (const row of this._cells) {
      for (const cell of row) {
        if (cell.id === id) return cell;
      }
    }
    return null;
  }

  forEachCell(fn) {
    for (const row of this._cells) {
      for (const cell of row) fn(cell);
    }
  }

  // --- grid resize (add/remove to right and bottom) -----------------------
  resize(newCols, newRows) {
    const oldCols = this.cols;
    const oldRows = this.rows;
    if (newCols < 1) newCols = 1;
    if (newRows < 1) newRows = 1;

    // Grow columns
    while (this.cols < newCols) {
      for (let r = 0; r < this.rows; r++) {
        this._cells[r].push(this._makeCell(this.cols, r, CELL_TYPES.LETTER));
      }
      this.cols++;
    }
    // Grow rows
    while (this.rows < newRows) {
      const row = [];
      for (let c = 0; c < this.cols; c++) {
        row.push(this._makeCell(c, this.rows, CELL_TYPES.LETTER));
      }
      this._cells.push(row);
      this.rows++;
    }
    // Shrink columns (data loss possible)
    if (newCols < this.cols) {
      for (let r = 0; r < this.rows; r++) {
        this._cells[r].length = newCols;
      }
      this.cols = newCols;
    }
    // Shrink rows (data loss possible)
    if (newRows < this.rows) {
      this._cells.length = newRows;
      this.rows = newRows;
    }
    return { oldCols, oldRows };
  }

  // --- serialization ------------------------------------------------------
  toJSON() {
    return {
      version: 1,
      cols: this.cols,
      rows: this.rows,
      metadata: { ...this.metadata },
      decorations: { ...this.decorations },
      settings: { ...this.settings },
      cells: this._cells.map((row) => row.map((cell) => cell.toJSON())),
      pictures: this.pictures.map((p) => p.toJSON()),
      bigArrows: this.bigArrows.map((a) => a.toJSON()),
      selection: this.selection.toJSON(),
    };
  }

  static fromJSON(json) {
    const puzzle = new Puzzle({ cols: json.cols, rows: json.rows });
    puzzle.metadata = { ...puzzle.metadata, ...(json.metadata || {}) };
    puzzle.decorations = { ...puzzle.decorations, ...(json.decorations || {}) };
    puzzle.settings = { ...puzzle.settings, ...(json.settings || {}) };
    puzzle.pictures = (json.pictures || []).map((p) => Picture.fromJSON(p));
    puzzle.bigArrows = (json.bigArrows || []).map((a) => BigArrow.fromJSON(a));
    puzzle.selection = Selection.fromJSON(json.selection);
    puzzle._cells = (json.cells || []).map((row, r) =>
      row.map((cellJson, c) => {
        const cell = Cell.fromJSON(cellJson);
        cell.col = c;
        cell.row = r;
        return cell;
      })
    );
    // Recompute id sequence to avoid collisions on future cells.
    let maxId = 0;
    puzzle.forEachCell((cell) => {
      const n = parseInt(String(cell.id).replace(/\D/g, ''), 10);
      if (!isNaN(n) && n > maxId) maxId = n;
    });
    puzzle._idSeq = maxId + 1;
    return puzzle;
  }
}
