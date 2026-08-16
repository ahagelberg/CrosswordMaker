# Bildkryss Maker — Implementation Plan

## Overview

A self-contained, single-user web app (Vanilla JS + HTML/CSS, no framework, no backend) for building Swedish-style **bildkryss** (picture crosswords). In this puzzle type, clues are short and written *into* the grid squares, with arrows indicating answer direction when ambiguous. Squares can be sub-divided into exactly 2 cells vertically or horizontally.

The editor renders the grid exactly as it will print, with solution letters filled in. On print/export the user chooses either:
- **Puzzle** — grid without letters, but with all clues, arrows, and decorations.
- **Key** — everything, including the solution letters.

### Picture clues (deferred to a later phase)
Pictures can be placed over rectangular regions of the grid (often large, e.g. 10x8), selected by mouse-dragging. A picture **replaces** the squares it covers and acts as a clue. The answer letters for a picture go into a separate run of **colored cells** elsewhere, each marked with a reference to the picture. **Big arrows** are placed manually between answer cells to show word breaks and direction.

**Image/picture support is deferred to a later phase (after the word-definition panel).** The initial build delivers a working app first. The architecture must remain ready for this future feature:
- **Picture clue cells** are modeled as a **sub-class of the letter cell class** — they inherit and behave exactly like a regular letter cell but with a different background color and remain distinguishable by type.
- **Big arrows** are ignored by the word-selection algorithm. Picture clues are multi-word; the big arrows delimit the words. Picture answer cells are treated as **non-letter cells** that stop the word-search algorithm.
- The app does **not** need to track which clue belongs to which word or which picture a clue belongs to — the user sets the arrows and clue cells manually.

## Architecture & Design Principles

The program must track many rules (word selection, clue-to-word linkage, letter-entry flow, sub-division, block borders, separators, etc.). These rules must be **well defined, structured, and modular** so they can be easily modified or replaced. The following principles guide the code:

- **Rules are isolated and swappable.** Each rule set (word selection, clue-to-word linkage, letter-entry flow, etc.) lives in its own module behind a small, stable interface. Changing a rule's internal logic does not ripple through the rest of the app. A rule set can be replaced wholesale without touching the editor or renderer.
- **DRY (Don't Repeat Yourself).** Shared logic — e.g. "is this sub-cell a letter cell?", "does a word run terminate here?", "what is the next cell in a direction?" — is defined once and reused. No duplicated rule logic across modules.
- **Encapsulation.** Objects expose only what they need to. A `Cell`/`SubCell` knows its own state and answers questions about itself; it does not reach into the grid or other cells. Grid-level queries (neighbors, runs, regions) are provided by the engine, not scattered through the code.
- **Strict separation of responsibilities (single responsibility).** Functionality is strictly split; **no class or module is responsible for anything that logically belongs to another.** Each module owns one clear concern and delegates everything else. See the responsibility map below.
- **No spaghetti dependencies.** Dependencies flow in one direction: UI → editor → engine/rules → model. Rules modules depend only on the model and engine, never on the UI. No circular or tangled object references.
- **Restraint in class count.** Use classes where they genuinely reduce complexity (e.g. the cell type hierarchy), but avoid an excessive number of tiny classes. Prefer plain data objects + focused rule modules where a class adds no real value.
- **Single source of truth.** The grid model is the only source of truth for layout and content. Derived data (word runs, clue-to-word links, highlight sets) is computed on demand by rule modules and cached only where necessary, then invalidated on grid change.

### Responsibility map (strict ownership)
Each module owns exactly one concern and delegates all others:

| Module / class | Owns (responsible for) | Does NOT do (delegates) |
|---|---|---|
| `cells.js` | The `Puzzle` class (the puzzle/grid itself), the cell class hierarchy + sub-cell state (type, clue text, arrows, letter, color, borders, separators, self-description), and the `Selection` object. | No grid queries, no rules, no rendering, no editing logic, no file I/O. |
| `cells.js` — `Puzzle` | Owns the grid of cell objects, the `Selection`, and **serialization/deserialization of itself** (to/from plain JSON via a serializer helper). | No actual file saving/loading (delegates to `storage.js`), no rendering, no rules. |
| `cells.js` — `Selection` | Tracks the focused cell/sub-cell and the selected word (set of highlighted cells). | No rendering, no editing, no rules. |
| `grid.js` | Grid structure (cols/rows), sub-division, geometry (pixel rects), neighbor/run/region queries — operates on a `Puzzle`. | No rules, no rendering, no editing. |
| `rules/terminators.js` | The single definition of what ends a word run. | No selection logic, no linkage logic. |
| `rules/wordselection.js` | Bent-word detection + H/V selection cycle; returns a set of selected cells. | No rendering, no editing, no linkage. |
| `rules/clueLink.js` | Resolving which word a clue points to. | No rendering, no editing, no selection. |
| `rules/letterflow.js` | Deciding the next cell for letter entry. | No rendering, no editing. |
| `renderer.js` | Drawing the grid to SVG. | No rules, no editing, no mutation of cells/grid. |
| `editor.js` | User interaction, applying edits to cells/grid, undo/redo, calling rules, reading/updating the `Selection`. | No rendering internals, no rule logic, no file I/O. |
| `storage.js` | The **actual file saving/loading** and autosave: browser file save/open dialogs, the custom file extension, and persistence. It calls `Puzzle`'s serialization methods to get/restore the JSON. | No editing, no rendering, no rule logic. |
| `export.js` | Print/export mode handling. | No editing, no rules. |

This map is enforced during implementation: a module that starts doing another module's job is refactored back to its own responsibility.

### Rule module structure
```
js/rules/
  wordselection.js   # bent-word detection + H/V selection cycle
  clueLink.js        # clue-to-word linkage resolution (standard rule + arrow override)
  letterflow.js      # smart letter-entry flow (next-cell decision)
  terminators.js     # shared: what terminates a word run (blocked, clue, block border, separator)
```
- `terminators.js` is shared by `wordselection.js` and `clueLink.js` so the "where does a word end" logic is defined once (DRY).
- Each rule module exposes a small set of pure functions over the cells/grid; the editor calls them and applies the result. This keeps rules testable in isolation and easy to modify or replace.

> **Naming convention:** file and class names are short and descriptive of their actual responsibility (e.g. `cells.js` for the cell classes, `grid.js` for grid structure/geometry, `renderer.js` for drawing). A vague name like `model.js` or `engine.js` is avoided.

## Core Data Model

The engine uses a **uniform base grid** plus a **sub-division layer** so split squares are handled elegantly.

### Base grid (the `Puzzle` class)
- `Puzzle` — the class representing the puzzle itself (the grid): `{ cols, rows, cells: Cell[][], metadata, decorations, settings, pictures, bigArrows }`.
- **Puzzle metadata** — a `metadata` object holding the puzzle's identifying/descriptive information:
  - `title` — the puzzle title.
  - `author` — the puzzle author.
  - `description` — optional free-text description.
  - `language` — the puzzle's language (used later for dictionary/definition lookup).
  - Extensible to other metadata fields as needed.
- Grid size is **puzzle config**; defaults to **20x20** and can be changed later.
- `Cell` — a logical base square, an instance of a cell sub-class: `{ id, col, row, type: 'letter'|'clue'|'blocked', split: null | { axis: 'v'|'h' }, subCells: SubCell[] }`
  - A cell is either a **letter cell**, a **clue cell**, or a **blocked cell** — never more than one.
  - **Blocked cells** are filled black and cannot hold content.
  - When `split` is null, the cell behaves as a single square with one implicit sub-cell.
  - When split, `subCells` holds exactly **2** pieces. Sub-division is limited to a split into two, either vertically or horizontally. A divided cell can have one sub-cell that is a clue and one that is a letter.

### Sub-cell (the actual editable square)
- `SubCell` — `{ id, parentCellId, index, type: 'letter'|'clue'|'blocked', clueText, clueArrow: null | 'up'|'down'|'left'|'right', turnArrow: null | 'right-down'|'down-right', solutionLetter, pictureRef: null | pictureId, color: null | colorId, blockBorder: null | 'top'|'right'|'bottom'|'left', separator: null | 'top'|'right'|'bottom'|'left' }`
  - Every rendered square (full or sub-divided) is a `SubCell`, so all squares share identical options and rendering — just different sizes.
  - `type` mirrors the cell type; a sub-cell is a letter cell, clue cell, or blocked cell.
  - `solutionLetter` lives on letter sub-cells (so split squares can each hold a letter).
  - `pictureRef` marks a letter sub-cell as an **answer cell** belonging to a picture clue.
  - `color` — a pastel background color; **only letter cells** can have a custom background color. **Clue cells are always white.**
  - `blockBorder` — a **block border**: a letter cell can have a thicker border on a side (top/right/bottom/left) that acts as a block (word separator). **Clue cells always act as blocks**, so they don't need this property. Borders sit between cells, so which cell carries the border does not matter.
  - `separator` — a **triangle arrow** drawn in a letter cell on a side (top/right/bottom/left) that acts as a word separator. To the word-selection algorithm it behaves like a thick border. Rendered as a triangle arrow (e.g. `+---+ / |>  | / +---+`).
  - `clueArrow` — a **clue arrow** originating from a clue cell, pointing outward to show where the word starts and its direction.
  - `turnArrow` — a **small direction-change arrow** drawn inside a letter cell. Only two kinds: `right-down` (right then down) or `down-right` (down then right).

### OOP class design
The program uses well-structured OOP. A **`Puzzle`** class represents the puzzle itself (the grid); each cell is an object of a cell class, with multiple sub-classes for the different cell types:
- `Puzzle` — the puzzle/grid itself. Holds the grid of cell objects (`cols`, `rows`, `cells`), the puzzle `metadata` (title, author, description, language), decorations/settings, and the picture/big-arrow collections. Owns grid-level structure and answers grid-level queries (neighbors, runs, regions) via the engine. It is the single object the editor, rules, and renderer operate on. **It knows how to serialize and deserialize itself** (to/from plain JSON via a serializer helper), but does **not** perform the actual file saving/loading — that stays in `storage.js`. It also owns a **`Selection`** object used to select cells.
- `Cell` (base class) — common grid position, split, sub-cells. Every square in the grid is a `Cell` object. **Each cell knows what type it is and keeps track of its own content and features** (clue text, arrows, letter, color, borders, separators).
- `LetterCell` — a regular letter cell (solution letter, color, arrows, borders).
- `PictureClueCell` — a **sub-class of `LetterCell`**, inheriting and behaving exactly like a regular letter cell but with a different background color and distinguishable by type. (Future feature; modeled now.)
- `ClueCell` — holds clue text and clue arrow; always acts as a block.
- `BlockedCell` — solid black, no content.
- `SubCell` — the actual editable square (see below); a `Cell` holds one implicit `SubCell` when unsplit, or exactly two when split.
- `Selection` — an object used by the `Puzzle` class to select cells. Tracks the currently focused cell/sub-cell and the currently selected word (the set of highlighted cells). The `Puzzle` owns a `Selection`; the editor reads and updates it, and the renderer draws it.

Each cell is an instance of the appropriate cell sub-class, so type-specific behavior and self-description live on the class (encapsulation), while grid-level queries stay on `Puzzle`/engine.

### Pictures
- `Picture` — `{ id, name, imageData (data URL), region: { col, row, cols, rows }, credit, showCredit }`
  - `region` is the rectangular block of base cells the picture covers/replaces.
  - The picture is drawn over its region; the covered cells are not rendered as normal squares.
  - **Image credit metadata** — `credit` is optional attribution text for the image (e.g. photographer/source/license). `showCredit` is a per-image boolean controlling whether the credit is rendered in the corner of the image. When shown, the credit is drawn in the image corner and preserved in print/export.
  - Rendering the credit **outside** the puzzle is a future feature, to be added later in another way.

### Big arrows (word-break / direction markers)
- `BigArrow` — `{ id, fromCellId, toCellId, direction }` — a large arrow spanning between two answer cells, drawn over the grid to show flow and word separation.
- Placed manually by the user between answer cells.

### Document / serialization
- The `Puzzle` class **is** the document. It holds the grid of cell objects plus `pictures`, `bigArrows`, `metadata` (title, author, description, language), `decorations`, and `settings`.
- **The `Puzzle` class knows how to serialize and deserialize itself.** It exposes `toJSON()` / `fromJSON()` (and static `fromJSON(...)`) methods. Internally it uses a **serializer** helper that converts the `Puzzle` (and its cell sub-classes) to/from plain JSON, reconstructing the correct cell sub-classes by type on load.
- **The actual file saving/loading stays in `storage.js`.** `storage.js` handles the custom file extension, the browser file save/open dialogs, and autosave. It calls `Puzzle`'s serialization methods to get the JSON for saving and to restore a `Puzzle` from loaded JSON. This keeps `Puzzle`/cell classes as live objects that know their own serialization, while the browser/file concerns stay in `storage.js`.
- **Save/load is in scope**: puzzles are saved/loaded as JSON with a custom file extension.
- **Autosave**: the current puzzle is autosaved regularly and reloaded on start.

## Grid Engine Design

- **Uniform grid** is the source of truth for layout coordinates. Each base cell occupies `1x1` in a `cols x rows` coordinate space.
- **Sub-division** is a rendering/geometry concern layered on top: a split cell's two sub-cells are each drawn as half of the base cell along the split axis.
- **Pictures** occupy whole base cells (a rectangular region); geometry helpers return the pixel rect of the region for image placement.
- Geometry helpers compute pixel rects for every sub-cell and picture region given cell size + gutter, so rendering and hit-testing share one code path.

## Rendering

- **SVG** for the grid (crisp at print resolution, easy arrows, borders, images, and text placement). Canvas is a fallback option but SVG is preferred for print fidelity.
- **Handwriting-style font** for all puzzle text (clue text, solution letters, labels) to give an authentic hand-drawn look. Use a bundled web font (e.g. a handwriting font like Caveat or similar) so it renders consistently and prints correctly.
- Each sub-cell renders:
  - Cell border (with thicker outer/blocked borders as needed).
  - **Block border** — a letter cell with `blockBorder` renders a thicker border on that side (top/right/bottom/left), acting as a word separator. Clue cells always render as blocks (thick borders on all sides).
  - **Triangle separator** — a letter cell with `separator` renders a triangle arrow on that side, acting as a word separator.
  - **Blocked cells** render as solid black squares with no content.
  - Pastel fill color when `color` is set — **only on letter cells**; clue cells are always white.
  - Clue text (small, wrapped, positioned in the cell) — only on clue cells.
  - **Clue arrow** (`clueArrow`) — an arrow originating from the clue cell pointing outward to the first letter cell.
  - **Turn arrow** (`turnArrow`) — a small direction-change arrow drawn inside a letter cell; either right-then-down or down-then-right.
  - Solution letter (centered) — shown in editor and in Key export, hidden in Puzzle export; only on letter cells.
  - A small reference label linking to its picture when `pictureRef` is set.
- **Pictures** render as `<image>` elements over their region, replacing the covered squares.
- **Big arrows** render as large arrow shapes spanning between answer cells.
- **Print modes** are a render flag: `showLetters: true|false`. The same renderer produces both outputs.

## UI / UX Principles

- **Modern and clean** — uncluttered interface, minimal pop-ups, few clicks to perform tasks.
- **Right-click context menu** is the primary interaction for changing square types, adding decorations, and other operations. Right-clicking a cell/sub-cell opens a contextual menu with the relevant actions for that cell.
- Toolbar holds the main tools (select, sub-divide, picture, answer-cell, big-arrow, color) as a compact, icon-based set.
- Contextual side panel reflects the currently selected cell's editable properties (clue text, arrows, letter, color, picture ref).
- Keyboard shortcuts for common actions to reduce clicks.

## Editing UX

- **Grid size** is puzzle config (default 20x20), changeable later. Cells are added or removed to the **right and bottom**. When reducing size, cells are deleted and data may be lost — a **confirmation dialog** appears if data might be lost.
- Click a sub-cell to select it; a side panel (or inline) edits:
  - Cell type: **letter**, **clue**, or **blocked**.
  - Clue text (textarea, wraps) — only on clue cells.
  - Clue arrow direction (none/up/down/left/right) — points from the clue cell to the word start.
  - Turn arrow (none / right-down / down-right) — small direction-change arrow inside a letter cell.
  - Solution letter — only on letter cells.
  - Color from a **pastel palette** — only on letter cells; clue cells are always white.
  - **Block border** (none / top / right / bottom / left) — a thicker border on a letter cell acting as a block. Clue cells always act as blocks.
  - **Triangle separator** (none / top / right / bottom / left) — a triangle arrow in a letter cell acting as a word separator.
  - Picture reference assignment (marks a letter cell as an answer cell for a picture).
- **Sub-divide tool**: select a base cell, choose split axis (vertical or horizontal). Splitting creates exactly two sub-cells; unsplitting merges them back. A divided cell can have one clue sub-cell and one letter sub-cell.
- **Picture tool**: drag a rectangular region on the grid to place a picture; upload/choose an image for it. The covered cells are replaced by the picture.
- **Answer-cell tool**: paint letter cells as colored answer cells and assign them to a picture.
- **Big-arrow tool**: click two adjacent answer cells to place a big arrow between them showing word break/direction.
- Keyboard navigation between cells; tab/arrow keys move selection.
- **Smart letter-entry flow**: squares are selectable and highlighted with the mouse. When the user types a letter into a letter square, the letter is entered and the next square is highlighted for input. The next square is either the one to the right or the one below:
  - If the previously filled square was the one **above** the current square, focus moves **down**.
  - Otherwise, focus moves **right** (horizontal).
  - If no square was filled before, or the previous square was not adjacent, the program defaults to **horizontal** movement.
- **Undo/redo**: multi-level, based on **individual edits** (not whole-document snapshots).

## Word Selection (bent-word detection)

When the user clicks a cell, the app attempts to select the whole word that cell is part of. Words can **bend** — a word may start horizontal, then a turn arrow (e.g. an angled arrow in the upper-right corner pointing right-then-down) shows the word continues vertically. A word may bend several times, switching between horizontal and vertical, but always reading left-to-right or up-to-down.

### Selection cycle
Clicking a cell cycles through candidate word interpretations, skipping any option that has no letters. The cycle order is:
1. **Horizontal with arrows** — follow the word horizontally, including bent parts (following turn arrows).
2. **Horizontal without arrows** — the straight horizontal word, ignoring bends.
3. **Vertical with arrows** — follow the word vertically, including bent parts.
4. **Vertical without arrows** — the straight vertical word, ignoring bends.
5. Back to step 1.

Each click advances to the next valid option.

### Algorithm notes
- A **turn arrow** on a letter cell indicates the word changes direction at that cell. There are only two kinds: `right-down` (right then down) or `down-right` (down then right). The algorithm follows the arrow to continue the word into the next segment.
- The "with arrows" pass follows turn arrows to trace the full bent word; the "without arrows" pass treats the word as a straight run in the given orientation.
- The algorithm must detect whether a cell is part of a horizontal and/or vertical word, and only offer options that actually contain letters. Blocked cells, clue cells (without letters), **block borders**, and **triangle separators** terminate a word run.
- **Cell type may be used to select the clue word (priority 1)** — e.g. clicking a clue cell selects the word it points to.
- **Picture answer cells are non-letter cells** that stop the word-search algorithm. Big arrows are ignored by word selection.
- Selection highlights all cells belonging to the chosen word interpretation.

### Clue-to-word linkage (in scope)
The program makes an effort to keep track of which word each clue belongs to. It does not require the user to set this explicitly — it is **derived automatically** from the grid layout, with arrows used to override the default when needed.

**Standard rule (no arrow):**
- If there are **at least two letter squares to the right** of the clue cell, the word is **horizontal to the right** of the clue.
- Otherwise the word is **vertical, going down** from the clue square.

**Single-letter words:**
- If there is **only one letter square free to the right** and **no or one free below**, the single letter is **to the right**.
- If there is **only one letter square free below** and **none free to the right**, the word is **one letter down**.

**Arrow override:** A **clue arrow** on the clue cell explicitly points to the word start and direction, overriding the standard rule. This is especially important for **divided clue cells**, where the default direction may be ambiguous.

**Behavior:**
- The linkage is recomputed whenever the grid changes (letters, arrows, borders, separators, cell types).
- Clicking a clue cell selects the word it points to (priority 1), using the resolved direction.
- The resolved word is shown in the selected-word panel alongside the clue text, so the maker can verify the linkage is correct.
- If the automatic resolution is ambiguous or the user disagrees, they can add a **clue arrow** to force the direction.

### Highlighting (in scope)
- Word selection happens whenever a square is selected.
- The **focused cell** is highlighted specifically to show the input focus.
- The **whole word** (all its cells) is highlighted in a separate, distinct way.
- The selected word text is assembled from its letters and shown in a panel to the right of the grid.

### Deferred to later phases (out of scope for initial build)
- Word definition lookup panel (online dictionaries and other sources).
- Multi-language support (Swedish primary, others available) with per-language dictionary/source configuration.
- JSON-based configuration file for language/dictionary sources.
- Program-level configuration file (beyond the puzzle document itself).
- **Image/picture support** — pictures covering rectangular regions, picture clue cells, big arrows between answer cells. Deferred until after the word-definition panel. The data model, OOP class design (`PictureClueCell`), and rendering architecture are kept ready for it, but no picture/big-arrow UI is built in the initial version.

## Print / Export

- Print stylesheet (`@media print`) hides editor chrome, shows only the grid.
- Export dialog offers **Puzzle** (no letters) or **Key** (with letters).
- Optional PDF export via the browser print-to-PDF (keeps it dependency-free).
- **Puzzle metadata** (title, author, description) is rendered in the print/export header.
- **Image credits** are rendered in the corner of the image (per-image `showCredit` option), so they appear in print/export. Credits outside the puzzle are a future feature.

## Project Structure

```
index.html
css/
  styles.css          # editor + layout
  print.css           # print/export rules
js/
  cells.js            # Puzzle class (the grid) + cell class hierarchy + sub-cell state + Selection object; Puzzle serializes/deserializes itself
  grid.js             # grid structure (cols/rows), sub-division, geometry helpers
  renderer.js         # SVG rendering (grid, cells, arrows, letters, borders, separators)
  editor.js           # editing, sub-divide, tools, undo/redo; reads/updates the Selection
  storage.js          # actual file save/load (JSON, custom extension) + autosave, using Puzzle serialization
  export.js           # print/export mode handling
  main.js             # bootstrap + wiring
  rules/
    terminators.js    # shared: what terminates a word run (blocked, clue, block border, separator)
    wordselection.js  # bent-word detection + H/V selection cycle
    clueLink.js       # clue-to-word linkage resolution (standard rule + arrow override)
    letterflow.js     # smart letter-entry flow (next-cell decision)
```

## Implementation Steps

1. **Define the `Puzzle`, cell, and `Selection` classes** (`cells.js`) — the `Puzzle` class (the puzzle/grid itself, holding the grid of cell objects, the `metadata` object, and owning a `Selection`) plus the cell hierarchy: `Cell` (base), `LetterCell`, `PictureClueCell` (subclass of `LetterCell`, modeled now for future), `ClueCell`, `BlockedCell`, and `SubCell`. Each cell knows its type and tracks its own content/features. Picture/BigArrow types are stubbed for future use (including the `credit` and `showCredit` fields).
2. **Implement `Puzzle` self-serialization** (`cells.js`) — `Puzzle.toJSON()` / `fromJSON()` using a serializer helper that reconstructs the correct cell sub-classes by type on load (including `metadata` and picture `credit`/`showCredit`).
3. **Build grid structure** (`grid.js`) — uniform grid (cols/rows) + sub-division + geometry helpers operating on a `Puzzle` (including future picture-region geometry).
4. **Scaffold project** — `index.html`, `styles.css`, `print.css`, module wiring in `main.js`.
5. **Implement SVG rendering** (`renderer.js`) — draw grid, sub-cells (letter/clue/blocked), block borders (all 4 sides), triangle separators, clue text, clue/turn arrows, letters, and the `Selection` highlight; honor `showLetters` flag.
6. **Implement editing** (`editor.js`) — cell-type setting, clue/arrow/letter editing, sub-divide/unsplit tool, block-border tool (none/top/right/bottom/left), triangle-separator tool (none/top/right/bottom/left), pastel color palette, grid resize with data-loss confirmation, keyboard nav, multi-level undo/redo (individual edits). Reads/updates the `Selection` via the `Puzzle`.
7. **Implement shared terminators rule** (`rules/terminators.js`) — single source of truth for what ends a word run (blocked cells, clue cells without letters, block borders, triangle separators). Used by both word selection and clue linkage (DRY).
8. **Implement word selection** (`rules/wordselection.js`) — bent-word detection via turn arrows, H-with/V-with/H-without/V-without cycle, cell-type priority (clue word), using `terminators.js`; dual highlighting, selected-word panel.
9. **Implement clue-to-word linkage** (`rules/clueLink.js`) — automatic resolution of each clue's word using the standard rule (≥2 letters right → horizontal, else vertical down), single-letter-word rules, and clue-arrow override; recompute on grid change; show resolved word with clue in the selected-word panel.
10. **Implement letter-entry flow** (`rules/letterflow.js`) — smart next-cell decision (right/down based on previous cell), used by the editor's typing flow.
11. **Implement storage** (`storage.js`) — the actual file save/load as JSON with custom extension (calling `Puzzle`'s serialization), regular autosave, reload on start.
12. **Implement print/export** (`export.js`) — Puzzle vs Key modes, print stylesheet, PDF via browser; render puzzle metadata (title/author/description) in the header and image credits in the image corner when `showCredit` is set.
13. **Puzzle metadata editing** — UI to set title, author, description, and language.
14. **Decorations/design options** — fonts, colors, border thickness.
15. **Test & polish** — verify split rendering, cell types, block borders, triangle separators, word selection, clue-to-word linkage, letter flow, print fidelity, undo/redo, save/load/autosave, metadata and image-credit rendering.

## Mermaid — Architecture

```mermaid
flowchart LR
  A[Editor UI] --> B[editor.js]
  B --> C[grid.js Geometry]
  B --> R[rules modules]
  R --> M[Puzzle class in cells.js]
  C --> M
  M --> D[renderer.js SVG]
  D --> E[Print Puzzle]
  D --> F[Print Key]
  B --> G[export.js]
  G --> E
  G --> F
  M --> H[storage.js File Save Load]
  H --> M
  R --> T[terminators.js shared]
  R --> W[wordselection.js]
  R --> L[clueLink.js]
  R --> F2[letterflow.js]
```
