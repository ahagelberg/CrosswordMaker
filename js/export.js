// export.js — Print/export mode handling.
//
// Responsibility: handle print/export (Puzzle vs Key modes). Does NOT edit or
// do rule logic.

import { render } from './renderer.js';

// Render the puzzle to an SVG element for export.
// mode: 'puzzle' (no letters) | 'key' (with letters)
export function renderForExport(puzzle, mode) {
  const showLetters = mode === 'key';
  // Clue cells print with no special border (showClueBorders: false); the
  // colored clue marking is only for the editing view.
  return render(puzzle, { showLetters, showSelection: false, showClueBorders: false });
}

// Build a printable document fragment containing the puzzle header (metadata)
// and the grid SVG.
export function buildPrintDocument(puzzle, mode) {
  const container = document.createElement('div');
  container.className = 'print-document';

  // Header with puzzle metadata.
  const header = document.createElement('div');
  header.className = 'print-header';
  if (puzzle.metadata.title) {
    const title = document.createElement('h1');
    title.className = 'print-title';
    title.textContent = puzzle.metadata.title;
    header.appendChild(title);
  }
  if (puzzle.metadata.author) {
    const author = document.createElement('div');
    author.className = 'print-author';
    author.textContent = `av ${puzzle.metadata.author}`;
    header.appendChild(author);
  }
  if (puzzle.metadata.description) {
    const desc = document.createElement('div');
    desc.className = 'print-description';
    desc.textContent = puzzle.metadata.description;
    header.appendChild(desc);
  }
  container.appendChild(header);

  // Grid.
  const svg = renderForExport(puzzle, mode);
  container.appendChild(svg);

  return container;
}

// Open the print dialog for the given mode.
export function printMode(puzzle, mode) {
  const doc = buildPrintDocument(puzzle, mode);
  const printWindow = window.open('', '_blank', 'width=900,height=1200');
  if (!printWindow) {
    alert('Popup blocked. Please allow popups to print.');
    return;
  }
  printWindow.document.write(`<!DOCTYPE html><html><head><title>${puzzle.metadata.title || 'Bildkryss'}</title>
    <link rel="stylesheet" href="css/print.css">
    </head><body>`);
  printWindow.document.body.appendChild(doc);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}
