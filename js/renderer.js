// renderer.js — Drawing the grid to SVG.
//
// Responsibility: render the Puzzle (and its Selection) to an SVG string/element.
// Does NOT do rules, editing, or mutate cells/grid.

import { cellRect, subCellRect, gridSize, pictureRect } from './grid.js';

// Pastel palette (colorId -> hex). Only letter cells can use these.
export const PASTEL_COLORS = {
  yellow: '#FFF3B0',
  pink: '#FFD6E0',
  blue: '#D6E4FF',
  green: '#D8F3DC',
  lavender: '#E6D9F5',
  peach: '#FFE0C2',
  mint: '#CFF3E8',
  sky: '#D6F0FF',
};

// SVG namespace.
const SVG_NS = 'http://www.w3.org/2000/svg';

function el(name, attrs = {}) {
  const e = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  return e;
}

// ---------------------------------------------------------------------------
// Arrow path helpers
// ---------------------------------------------------------------------------
// Clue arrow: points FROM the clue cell outward INTO a letter cell. It is drawn
// at the edge/corner of the clue cell, never in the center.
//   - 'right' | 'down' | 'up' | 'left'  -> a small triangle on that edge.
//   - 'right-down'                      -> a bent arrow in the upper-right corner
//                                          (right then down, arrowhead down).
//   - 'down-right'                      -> a bent arrow in the lower-left corner
//                                          (down then right, arrowhead right).
function clueArrowPath(rect, dir) {
  const t = Math.min(rect.w, rect.h) * 0.28;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const r = Math.min(rect.w, rect.h) * 0.22;
  const head = r * 0.6;
  switch (dir) {
    // Small triangle on the edge, pointing outward.
    case 'right':
      return `M ${rect.x + rect.w - 1} ${cy - t} L ${rect.x + rect.w - 1} ${cy + t} L ${rect.x + rect.w - t} ${cy} Z`;
    case 'left':
      return `M ${rect.x + 1} ${cy - t} L ${rect.x + 1} ${cy + t} L ${rect.x + t} ${cy} Z`;
    case 'down':
      return `M ${cx - t} ${rect.y + rect.h - 1} L ${cx + t} ${rect.y + rect.h - 1} L ${cx} ${rect.y + rect.h - t} Z`;
    case 'up':
      return `M ${cx - t} ${rect.y + 1} L ${cx + t} ${rect.y + 1} L ${cx} ${rect.y + t} Z`;
    // Bent corner arrows.
    case 'right-down': {
      const x1 = rect.x + rect.w - 2 * r;
      const y1 = rect.y + r;
      const x2 = rect.x + rect.w - r;
      const y2 = rect.y + 2 * r;
      return `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} ` +
        `L ${x2 - head} ${y2 - head} M ${x2} ${y2} L ${x2 + head} ${y2 - head}`;
    }
    case 'down-right': {
      const x1 = rect.x + r;
      const y1 = rect.y + rect.h - 2 * r;
      const x2 = rect.x + 2 * r;
      const y2 = rect.y + rect.h - r;
      return `M ${x1} ${y1} L ${x1} ${y2} L ${x2} ${y2} ` +
        `L ${x2 - head} ${y2 - head} M ${x2} ${y2} L ${x2 - head} ${y2 + head}`;
    }
    default:
      return null;
  }
}

// Turn arrow: a small bent arrow inside a letter cell.
// 'right-down': right then down. 'down-right': down then right.
function turnArrowPath(rect, kind) {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const r = Math.min(rect.w, rect.h) * 0.22;
  let d;
  if (kind === 'right-down') {
    d = `M ${cx - r} ${cy - r} L ${cx + r} ${cy - r} L ${cx + r} ${cy + r}`;
  } else {
    d = `M ${cx - r} ${cy - r} L ${cx - r} ${cy + r} L ${cx + r} ${cy + r}`;
  }
  return d;
}

// Triangle separator: a triangle arrow on a side of a letter cell.
function separatorPath(rect, side) {
  const t = Math.min(rect.w, rect.h) * 0.28;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  switch (side) {
    case 'top': return `M ${cx - t} ${rect.y + 1} L ${cx + t} ${rect.y + 1} L ${cx} ${rect.y + t} Z`;
    case 'bottom': return `M ${cx - t} ${rect.y + rect.h - 1} L ${cx + t} ${rect.y + rect.h - 1} L ${cx} ${rect.y + rect.h - t} Z`;
    case 'left': return `M ${rect.x + 1} ${cy - t} L ${rect.x + 1} ${cy + t} L ${rect.x + t} ${cy} Z`;
    case 'right': return `M ${rect.x + rect.w - 1} ${cy - t} L ${rect.x + rect.w - 1} ${cy + t} L ${rect.x + rect.w - t} ${cy} Z`;
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Main render function
// ---------------------------------------------------------------------------
// options: { showLetters: boolean, showSelection: boolean }
export function render(puzzle, options = {}) {
  const { showLetters = true, showSelection = true, showClueBorders = true } = options;
  const size = gridSize(puzzle);
  const svg = el('svg', {
    xmlns: SVG_NS,
    width: size.w,
    height: size.h,
    viewBox: `0 0 ${size.w} ${size.h}`,
    class: 'grid-svg',
  });

  const wordSet = new Set(puzzle.selection.wordCellIds || []);

  puzzle.forEachCell((cell) => {
    const isFocused = puzzle.selection.focusedCellId === cell.id;
    const isInWord = wordSet.has(cell.id);

    // Draw each sub-cell.
    cell.subCells.forEach((sub, idx) => {
      const rect = subCellRect(puzzle, cell, idx);
      drawSubCell(svg, puzzle, cell, sub, rect, {
        showLetters,
        showClueBorders,
        isFocused: isFocused && puzzle.selection.focusedSubIndex === idx,
        isInWord,
      });
    });
  });

  // Draw pictures (future) over their regions.
  for (const pic of puzzle.pictures) {
    if (!pic.imageData || !pic.region) continue;
    const rect = pictureRect(puzzle, pic.region);
    const img = el('image', {
      x: rect.x,
      y: rect.y,
      width: rect.w,
      height: rect.h,
      href: pic.imageData,
      'preserveAspectRatio': 'xMidYMid slice',
    });
    svg.appendChild(img);
    if (pic.showCredit && pic.credit) {
      const credit = el('text', {
        x: rect.x + rect.w - 4,
        y: rect.y + rect.h - 4,
        'text-anchor': 'end',
        class: 'image-credit',
      });
      credit.textContent = pic.credit;
      svg.appendChild(credit);
    }
  }

  // Draw the grid lines (single thin lines between cells), sub-cell dividers,
  // and the thicker outer border on top of the cell fills.
  drawGridLines(svg, puzzle);

  return svg;
}

// Draw the grid: single thin black lines between cells (no double borders),
// sub-cell dividers within split cells, and a thicker outer border.
//
// Anti-aliasing note: SVG strokes are centered on the path, so a 1px stroke on
// a fractional coordinate straddles two pixels and renders grey/blurry. We use
// `shape-rendering="crispEdges"` so the lines snap to whole pixels and render
// as crisp solid black. The outer border is inset by half its stroke width so
// it isn't clipped at the viewBox edge and keeps its full thickness.
function drawGridLines(svg, puzzle) {
  const { cellSize, gutter } = puzzle.settings;
  const step = cellSize + gutter;
  const totalW = puzzle.cols * step - gutter;
  const totalH = puzzle.rows * step - gutter;
  const crisp = { 'shape-rendering': 'crispEdges' };

  // Internal vertical lines, centered in the gutter between columns.
  for (let col = 0; col < puzzle.cols - 1; col++) {
    const x = col * step + cellSize + gutter / 2;
    svg.appendChild(el('line', { x1: x, y1: 0, x2: x, y2: totalH, stroke: '#000', 'stroke-width': 1, class: 'grid-line', ...crisp }));
  }
  // Internal horizontal lines, centered in the gutter between rows.
  for (let row = 0; row < puzzle.rows - 1; row++) {
    const y = row * step + cellSize + gutter / 2;
    svg.appendChild(el('line', { x1: 0, y1: y, x2: totalW, y2: y, stroke: '#000', 'stroke-width': 1, class: 'grid-line', ...crisp }));
  }

  // Sub-cell dividers within split cells.
  puzzle.forEachCell((cell) => {
    if (!cell.split) return;
    const base = cellRect(puzzle, cell.col, cell.row);
    if (cell.split.axis === 'v') {
      const x = base.x + base.w / 2;
      svg.appendChild(el('line', { x1: x, y1: base.y, x2: x, y2: base.y + base.h, stroke: '#000', 'stroke-width': 1, class: 'grid-line', ...crisp }));
    } else {
      const y = base.y + base.h / 2;
      svg.appendChild(el('line', { x1: base.x, y1: y, x2: base.x + base.w, y2: y, stroke: '#000', 'stroke-width': 1, class: 'grid-line', ...crisp }));
    }
  });

  // Outer border, thicker than the internal grid lines. Inset by half the
  // stroke width so the full thickness is visible (not clipped at the edge).
  const border = 3;
  const inset = border / 2;
  svg.appendChild(el('rect', {
    x: inset,
    y: inset,
    width: totalW - border,
    height: totalH - border,
    fill: 'none',
    stroke: '#000',
    'stroke-width': border,
    class: 'grid-outer',
    ...crisp,
  }));
}

function drawSubCell(svg, puzzle, cell, sub, rect, { showLetters, showClueBorders, isFocused, isInWord }) {
  // Background fill.
  let fill = '#ffffff';
  if (sub.isBlocked()) {
    fill = '#000000';
  } else if (sub.isLetter() && sub.color && PASTEL_COLORS[sub.color]) {
    fill = PASTEL_COLORS[sub.color];
  }
  const bg = el('rect', {
    x: rect.x,
    y: rect.y,
    width: rect.w,
    height: rect.h,
    fill,
    class: 'cell-bg',
  });
  svg.appendChild(bg);

  // Selection highlight (behind content).
  if (isInWord) {
    const hl = el('rect', {
      x: rect.x + 1,
      y: rect.y + 1,
      width: rect.w - 2,
      height: rect.h - 2,
      fill: 'rgba(80, 140, 255, 0.18)',
      class: 'word-highlight',
    });
    svg.appendChild(hl);
  }
  if (isFocused) {
    const fl = el('rect', {
      x: rect.x + 1,
      y: rect.y + 1,
      width: rect.w - 2,
      height: rect.h - 2,
      fill: 'none',
      stroke: '#2f6fed',
      'stroke-width': 2,
      class: 'focus-highlight',
    });
    svg.appendChild(fl);
  }

  // Blocked cells: no content.
  if (sub.isBlocked()) return;

  // Clue text.
  if (sub.isClue() && sub.clueText) {
    const t = el('text', {
      x: rect.x + rect.w / 2,
      y: rect.y + rect.h / 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      class: 'clue-text',
    });
    t.textContent = sub.clueText;
    svg.appendChild(t);
  }

  // Clue arrow: points from the clue cell outward into a letter cell. Drawn at
  // the edge/corner of the clue cell (never in the center). Triangles are
  // filled; bent corner arrows are stroked.
  if (sub.clueArrow) {
    const p = clueArrowPath(rect, sub.clueArrow);
    if (p) {
      const isTriangle = ['right', 'left', 'up', 'down'].includes(sub.clueArrow);
      svg.appendChild(el('path', {
        d: p,
        fill: isTriangle ? '#333' : 'none',
        stroke: '#333',
        'stroke-width': 1.5,
        class: 'clue-arrow',
      }));
    }
  }

  // Turn arrow.
  if (sub.turnArrow) {
    const d = turnArrowPath(rect, sub.turnArrow);
    svg.appendChild(el('path', { d, fill: 'none', stroke: '#333', 'stroke-width': 1.5, class: 'turn-arrow' }));
  }

  // Triangle separator.
  if (sub.separator) {
    const d = separatorPath(rect, sub.separator);
    if (d) {
      svg.appendChild(el('path', { d, fill: '#333', class: 'separator' }));
    }
  }

  // Solution letter.
  if (sub.isLetter() && showLetters && sub.solutionLetter) {
    const t = el('text', {
      x: rect.x + rect.w / 2,
      y: rect.y + rect.h / 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      class: 'solution-letter',
    });
    t.textContent = sub.solutionLetter;
    svg.appendChild(t);
  }

  // Block border (thicker border on a side). Clue cells do NOT get a different
  // border from letter cells; they are only marked with a subtle colored border
  // while editing (showClueBorders) so the author can tell them apart. That
  // marking is suppressed when printing so clue cells print like any other cell.
  if (sub.isClue() && showClueBorders) {
    svg.appendChild(el('rect', {
      x: rect.x + 0.5,
      y: rect.y + 0.5,
      width: rect.w - 1,
      height: rect.h - 1,
      fill: 'none',
      stroke: '#b58900',
      'stroke-width': 1.5,
      class: 'clue-border',
    }));
  }
  if (sub.blockBorder) {
    let x1, y1, x2, y2;
    const w = 3;
    switch (sub.blockBorder) {
      case 'top': x1 = rect.x; y1 = rect.y; x2 = rect.x + rect.w; y2 = rect.y; break;
      case 'bottom': x1 = rect.x; y1 = rect.y + rect.h; x2 = rect.x + rect.w; y2 = rect.y + rect.h; break;
      case 'left': x1 = rect.x; y1 = rect.y; x2 = rect.x; y2 = rect.y + rect.h; break;
      case 'right': x1 = rect.x + rect.w; y1 = rect.y; x2 = rect.x + rect.w; y2 = rect.y + rect.h; break;
    }
    svg.appendChild(el('line', { x1, y1, x2, y2, stroke: '#000', 'stroke-width': w, class: 'block-border' }));
  }

}
