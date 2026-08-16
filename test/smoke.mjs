// Runtime smoke test for the bildkryss maker core logic.
// Run with: node test/smoke.mjs
import { Puzzle, CELL_TYPES } from '../js/cells.js';
import { cellRect, subCellRect, gridSize, hitTest, neighbor } from '../js/grid.js';
import { isTerminator, isLetterCell } from '../js/rules/terminators.js';
import { selectWord, wordCandidates, MODES } from '../js/rules/wordselection.js';
import { resolveClueLink, resolveClueDirection } from '../js/rules/clueLink.js';
import { nextCell } from '../js/rules/letterflow.js';
import { Editor } from '../js/editor.js';
import { serialize, deserialize } from '../js/storage.js';

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS:', msg); }
  else { failed++; console.error('  FAIL:', msg); }
}

console.log('== Puzzle creation ==');
const puzzle = new Puzzle({ cols: 5, rows: 5 });
assert(puzzle.cols === 5 && puzzle.rows === 5, 'puzzle is 5x5');
assert(puzzle.getCell(0, 0) !== null, 'cell(0,0) exists');
assert(puzzle.getCell(0, 0).isLetter(), 'cell(0,0) is a letter cell');
assert(puzzle.getCell(0, 0).subCells.length === 1, 'unsplit cell has 1 subcell');

console.log('== Grid geometry ==');
const rect = cellRect(puzzle, 0, 0);
assert(rect.w === 40 && rect.h === 40, 'cellRect is 40x40');
const size = gridSize(puzzle);
assert(size.w === 5 * 42 - 2 && size.h === 5 * 42 - 2, 'gridSize accounts for gutters');
const ht = hitTest(puzzle, 5, 5);
assert(ht && ht.col === 0 && ht.row === 0, 'hitTest returns (0,0)');
const n = neighbor(puzzle, 0, 0, 'right');
assert(n && n.col === 1 && n.row === 0, 'neighbor right is (1,0)');

console.log('== Cell splitting ==');
const cell = puzzle.getCell(1, 1);
cell.splitInto('v');
assert(cell.split && cell.split.axis === 'v', 'cell split vertically');
assert(cell.subCells.length === 2, 'split cell has 2 subcells');
const subRect = subCellRect(puzzle, cell, 0);
assert(subRect.w === 20 && subRect.h === 40, 'vertical split gives half-width subcells');
cell.unsplit();
assert(!cell.split && cell.subCells.length === 1, 'cell unsplit back to 1 subcell');

console.log('== Serialization round-trip ==');
puzzle.metadata.title = 'Test Puzzle';
puzzle.metadata.author = 'Roo';
const json = serialize(puzzle);
const restored = deserialize(json);
assert(restored.cols === 5 && restored.rows === 5, 'restored puzzle is 5x5');
assert(restored.metadata.title === 'Test Puzzle', 'restored title preserved');
assert(restored.getCell(0, 0).isLetter(), 'restored cell is letter');
assert(restored.getCell(0, 0).subCells.length === 1, 'restored cell has 1 subcell');

console.log('== Bent word selection ==');
// Build a bent word: A(1,0) -> B(2,0) -> C(2,1). The turn from right to down
// happens at B, so B carries the right-down turn arrow. Clicking B (the middle)
// should select the whole bent word A,B,C.
const bp = new Puzzle({ cols: 5, rows: 5 });
bp.getCell(1, 0).subCells[0].solutionLetter = 'A';
bp.getCell(2, 0).subCells[0].solutionLetter = 'B';
bp.getCell(2, 0).subCells[0].turnArrow = 'right-down';
bp.getCell(2, 1).subCells[0].solutionLetter = 'C';
bp.getCell(0, 0).setType(CELL_TYPES.BLOCKED);
bp.getCell(3, 0).setType(CELL_TYPES.BLOCKED);
bp.getCell(2, 2).setType(CELL_TYPES.BLOCKED);
const bsel = selectWord(bp, bp.getCell(2, 0));
assert(bsel && bsel.text === 'ABC', 'bent word text is ABC');
assert(bsel && bsel.cells.length === 3, 'bent word has 3 cells');

console.log('== Word selection ==');
// An empty puzzle has no letters, so clicking any cell selects nothing.
const emptyPuzzle = new Puzzle({ cols: 5, rows: 5 });
assert(selectWord(emptyPuzzle, emptyPuzzle.getCell(2, 2)) === null, 'empty puzzle selects nothing');
// A lone letter is a valid single-letter word and is selectable.
const lonePuzzle = new Puzzle({ cols: 5, rows: 5 });
lonePuzzle.getCell(2, 2).subCells[0].solutionLetter = 'X';
const loneSel = selectWord(lonePuzzle, lonePuzzle.getCell(2, 2));
assert(loneSel && loneSel.cells.length === 1 && loneSel.text === 'X', 'lone letter is selectable as a single-letter word');
// Clicking an empty cell next to a letter selects nothing.
assert(selectWord(lonePuzzle, lonePuzzle.getCell(3, 2)) === null, 'empty cell next to letter selects nothing');
// Two separated letters in a row select only the contiguous run.
const runPuzzle = new Puzzle({ cols: 5, rows: 5 });
runPuzzle.getCell(1, 1).subCells[0].solutionLetter = 'A';
runPuzzle.getCell(2, 1).subCells[0].solutionLetter = 'B';
runPuzzle.getCell(4, 1).subCells[0].solutionLetter = 'C';
const runSel = selectWord(runPuzzle, runPuzzle.getCell(1, 1));
assert(runSel && runSel.text === 'AB', 'contiguous run selects only AB, not C');
// A plain vertical word selects the vertical word first, then the single
// horizontal letter on the second click.
const vp = new Puzzle({ cols: 5, rows: 5 });
vp.getCell(2, 1).subCells[0].solutionLetter = 'K';
vp.getCell(2, 2).subCells[0].solutionLetter = 'A';
vp.getCell(2, 3).subCells[0].solutionLetter = 'T';
const vCands = wordCandidates(vp, vp.getCell(2, 2));
assert(vCands.length === 2, 'vertical word has two candidates (word + single letter)');
assert(vCands[0].mode === 'v-without' && vCands[0].text === 'KAT', 'vertical word selected first (v-without)');
assert(vCands[1].cells.length === 1, 'single horizontal letter selected second');
// A bent word offers both the full bent word (h-with) and the straight part.
const bCands = wordCandidates(bp, bp.getCell(2, 0));
assert(bCands.some((c) => c.mode === 'h-with' && c.text === 'ABC'), 'bent word offers h-with (ABC)');
assert(bCands.some((c) => c.mode === 'h-without' && c.text === 'AB'), 'bent word offers h-without (AB)');
// Build a horizontal word KATT across cells (1,1)-(4,1), with (0,1) blocked.
puzzle.getCell(0, 1).setType(CELL_TYPES.BLOCKED);
puzzle.getCell(1, 1).subCells[0].solutionLetter = 'K';
puzzle.getCell(2, 1).subCells[0].solutionLetter = 'A';
puzzle.getCell(3, 1).subCells[0].solutionLetter = 'T';
puzzle.getCell(4, 1).subCells[0].solutionLetter = 'T';
// Clicking a middle cell selects the whole word.
const sel = selectWord(puzzle, puzzle.getCell(3, 1));
assert(sel && sel.cells.length === 4, 'selectWord finds 4-cell horizontal word');
assert(sel.text === 'KATT', 'word text is KATT');
assert(MODES.includes(sel.mode), 'selection has a valid mode');
// Mode cycling: a plain horizontal word selects the horizontal word first,
// then the single vertical letter on the second click.
const hCands = wordCandidates(puzzle, puzzle.getCell(3, 1));
assert(hCands.length === 2, 'horizontal word has two candidates (word + single letter)');
assert(hCands[0].mode === 'h-without' && hCands[0].text === 'KATT', 'horizontal word selected first (h-without)');
assert(hCands[1].cells.length === 1, 'single vertical letter selected second');
// When a cell is part of both a horizontal and a vertical real word of the
// same length, the horizontal word is selected first.
const cross = new Puzzle({ cols: 5, rows: 5 });
cross.getCell(1, 2).subCells[0].solutionLetter = 'A';
cross.getCell(2, 2).subCells[0].solutionLetter = 'B';
cross.getCell(3, 2).subCells[0].solutionLetter = 'C'; // horizontal ABC
cross.getCell(2, 1).subCells[0].solutionLetter = 'D';
cross.getCell(2, 3).subCells[0].solutionLetter = 'E'; // vertical DBE
const crossCands = wordCandidates(cross, cross.getCell(2, 2));
const crossFirst = crossCands[0];
assert(crossFirst.mode.startsWith('h-'), 'horizontal word selected before vertical');
assert(crossFirst.text === 'ABC', 'horizontal word ABC selected first');

console.log('== Clue link ==');
// Make a clue cell to the left of the word at (0,1)
const clueCell = puzzle.getCell(0, 1);
clueCell.setType(CELL_TYPES.CLUE);
clueCell.subCells[0].clueText = 'Animal';
clueCell.subCells[0].clueArrow = 'right';
const dir = resolveClueDirection(puzzle, clueCell);
assert(dir === 'right', 'clue direction resolves to right');
const link = resolveClueLink(puzzle, clueCell);
assert(link && link.text === 'KATT', 'clue link resolves to KATT');

// Angled clue arrows resolve to the word's starting direction.
clueCell.subCells[0].clueArrow = 'right-down';
assert(resolveClueDirection(puzzle, clueCell) === 'right', 'right-down clue arrow resolves to right');
clueCell.subCells[0].clueArrow = 'down-right';
assert(resolveClueDirection(puzzle, clueCell) === 'down', 'down-right clue arrow resolves to down');
clueCell.subCells[0].clueArrow = 'right';

console.log('== Letter flow ==');
const next = nextCell(puzzle, puzzle.getCell(1, 1), 0, null, null);
assert(next && next.cell.col === 2, 'letter flow advances right');

console.log('== Editor ==');
let renderCount = 0;
let panelCount = 0;
let histCount = 0;
const editor = new Editor(puzzle, {
  onRender: () => renderCount++,
  onPanelUpdate: () => panelCount++,
  onHistoryChange: () => histCount++,
});
editor.focusCell(puzzle.getCell(1, 1), 0);
assert(editor.canUndo() === false, 'no undo before edits');
editor.enterLetter(puzzle.getCell(1, 1), 0, 'X');
assert(puzzle.getCell(1, 1).subCells[0].solutionLetter === 'X', 'enterLetter sets letter');
assert(editor.canUndo() === true, 'can undo after edit');
editor.undo();
assert(puzzle.getCell(1, 1).subCells[0].solutionLetter === 'K', 'undo restores letter');
editor.redo();
assert(puzzle.getCell(1, 1).subCells[0].solutionLetter === 'X', 'redo reapplies letter');
editor.clearLetter(puzzle.getCell(1, 1), 0);
assert(puzzle.getCell(1, 1).subCells[0].solutionLetter === '', 'clearLetter clears the letter');
editor.undo();
assert(puzzle.getCell(1, 1).subCells[0].solutionLetter === 'X', 'clearLetter is undoable');

// Focusing a clue cell must never trigger word selection.
editor.focusCell(puzzle.getCell(1, 1), 0);
assert(puzzle.selection.wordCellIds.length > 0, 'a letter cell selects a word');
editor.focusCell(clueCell, 0);
assert(puzzle.selection.wordCellIds.length === 0, 'focusing a clue cell clears word selection');

console.log('== Resize ==');
editor.resize(6, 6);
assert(puzzle.cols === 6 && puzzle.rows === 6, 'resize to 6x6');
assert(puzzle.getCell(5, 5) !== null, 'new cell exists after resize');

console.log('\n=== RESULT: ' + passed + ' passed, ' + failed + ' failed ===');
process.exit(failed > 0 ? 1 : 0);
