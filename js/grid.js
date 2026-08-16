// grid.js — Grid structure (cols/rows), sub-division, geometry (pixel rects),
// and neighbor/run/region queries. Operates on a Puzzle.
//
// Responsibility: grid structure and geometry. Does NOT do rules, rendering,
// or editing.

// ---------------------------------------------------------------------------
// Geometry — pixel rects for sub-cells and picture regions.
// ---------------------------------------------------------------------------

// Returns the pixel rect of a base cell: { x, y, w, h }.
export function cellRect(puzzle, col, row) {
  const { cellSize, gutter } = puzzle.settings;
  return {
    x: col * (cellSize + gutter),
    y: row * (cellSize + gutter),
    w: cellSize,
    h: cellSize,
  };
}

// Returns the pixel rect of a sub-cell within its base cell.
// axis 'v' => vertical divider => sub-cells are left/right halves.
// axis 'h' => horizontal divider => sub-cells are top/bottom halves.
export function subCellRect(puzzle, cell, subIndex) {
  const base = cellRect(puzzle, cell.col, cell.row);
  if (!cell.split) {
    return { ...base };
  }
  if (cell.split.axis === 'v') {
    const half = base.w / 2;
    return subIndex === 0
      ? { x: base.x, y: base.y, w: half, h: base.h }
      : { x: base.x + half, y: base.y, w: base.w - half, h: base.h };
  } else {
    const half = base.h / 2;
    return subIndex === 0
      ? { x: base.x, y: base.y, w: base.w, h: half }
      : { x: base.x, y: base.y + half, w: base.w, h: base.h - half };
  }
}

// Returns the pixel rect of a picture region.
export function pictureRect(puzzle, region) {
  const { cellSize, gutter } = puzzle.settings;
  return {
    x: region.col * (cellSize + gutter),
    y: region.row * (cellSize + gutter),
    w: region.cols * (cellSize + gutter) - gutter,
    h: region.rows * (cellSize + gutter) - gutter,
  };
}

// Total pixel size of the grid.
export function gridSize(puzzle) {
  const { cellSize, gutter } = puzzle.settings;
  return {
    w: puzzle.cols * (cellSize + gutter) - gutter,
    h: puzzle.rows * (cellSize + gutter) - gutter,
  };
}

// Hit-test: given pixel coords, return { col, row } or null.
export function hitTest(puzzle, px, py) {
  const { cellSize, gutter } = puzzle.settings;
  const step = cellSize + gutter;
  const col = Math.floor(px / step);
  const row = Math.floor(py / step);
  if (col < 0 || row < 0 || col >= puzzle.cols || row >= puzzle.rows) return null;
  return { col, row };
}

// ---------------------------------------------------------------------------
// Neighbor queries
// ---------------------------------------------------------------------------
export function neighbor(puzzle, col, row, dir) {
  switch (dir) {
    case 'up': return puzzle.getCell(col, row - 1);
    case 'down': return puzzle.getCell(col, row + 1);
    case 'left': return puzzle.getCell(col - 1, row);
    case 'right': return puzzle.getCell(col + 1, row);
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Sub-cell navigation within a cell
// ---------------------------------------------------------------------------
// For a split cell, returns the neighboring sub-cell in the given direction
// within the same cell, or null if none. For unsplit cells, returns null.
export function subNeighborWithinCell(cell, subIndex, dir) {
  if (!cell.split) return null;
  if (cell.split.axis === 'v') {
    // left/right halves
    if (dir === 'left' && subIndex === 1) return 0;
    if (dir === 'right' && subIndex === 0) return 1;
    return null;
  } else {
    // top/bottom halves
    if (dir === 'up' && subIndex === 1) return 0;
    if (dir === 'down' && subIndex === 0) return 1;
    return null;
  }
}
