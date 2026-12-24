type QrModules = {
  size: number;
  get(row: number, column: number): number;
  isReserved(row: number, column: number): boolean;
};

type EncodedQr = {
  version: number;
  modules: QrModules;
};

// The exact encoder version already used by react-native-qrcode-svg is pinned
// directly so the artwork can reserve safe cells before painting the matrix.
const encoder = require('qrcode') as {
  create(value: string, options: { errorCorrectionLevel: 'H' | 'M' }): EncodedQr;
};

export const PROFILE_QR_QUIET_MODULES = 4;
// ISO QR H Reed–Solomon block lengths for versions 1–6. The encoder is
// pinned and the test verifies these against its own ECC tables.
const H_BLOCKS: Record<number, { data: number[]; ec: number }> = {
  1: { data: [9], ec: 17 },
  2: { data: [16], ec: 28 },
  3: { data: [13, 13], ec: 22 },
  4: { data: [9, 9, 9, 9], ec: 16 },
  5: { data: [11, 11, 12, 12], ec: 22 },
  6: { data: [15, 15, 15, 15], ec: 28 },
};
const MAX_CENTER_VERSION = 6;

interface CenterLabel {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  touchedCodewords: number;
  touchedPerBlock: number[];
}

export interface ProfileQrArtwork {
  modules: number;
  path: string;
  center: CenterLabel | null;
  correction: 'H' | 'M';
}

// QR payload placement zig-zags two columns at a time, skipping the reserved
// finder, alignment, timing, format and version modules. Count whole codewords
// in the exclusion even if some cells happen to be white; their block indexes
// are recovered from the interleave before applying the correction budget.
function getDataWordMap(matrix: QrModules) {
  const words = new Map<number, number>();
  let bit = 0;
  let row = matrix.size - 1;
  let direction = -1;
  for (let col = matrix.size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    while (true) {
      for (let lane = 0; lane < 2; lane += 1) {
        const column = col - lane;
        if (!matrix.isReserved(row, column)) {
          words.set(row * matrix.size + column, Math.floor(bit / 8));
          bit += 1;
        }
      }
      row += direction;
      if (row < 0 || row >= matrix.size) {
        row -= direction;
        direction = -direction;
        break;
      }
    }
  }
  return words;
}

function safeCenterLabel(matrix: QrModules, version: number, handle: string, size: number): CenterLabel | null {
  if (version > MAX_CENTER_VERSION || !/^@[A-Za-z0-9_.-]+$/.test(handle)) return null;
  const words = getDataWordMap(matrix);
  const blockSpec = H_BLOCKS[version];
  const wordBlocks: number[] = [];
  // Interleave data words, then ECC words, in exactly the QR stream order.
  for (let offset = 0; offset < Math.max(...blockSpec.data); offset += 1) {
    blockSpec.data.forEach((count, block) => { if (offset < count) wordBlocks.push(block); });
  }
  for (let offset = 0; offset < blockSpec.ec; offset += 1) {
    blockSpec.data.forEach((_length, block) => wordBlocks.push(block));
  }
  const height = 3;
  const top = (matrix.size - height) / 2;
  for (const width of [5, 7, 9, 11]) {
    if (width > matrix.size * 0.4) continue;
    const left = (matrix.size - width) / 2;
    const fontSize = Math.min(1.45, (width - 1) / (handle.length * 0.75));
    // Do not replace a working QR with an unreadably tiny username.
    if (fontSize * size / (matrix.size + PROFILE_QR_QUIET_MODULES * 2) < 8) continue;
    const touchedWords = new Set<number>();
    let safe = true;
    for (let row = top; row < top + height && safe; row += 1) {
      for (let col = left; col < left + width; col += 1) {
        const word = words.get(row * matrix.size + col);
        if (matrix.isReserved(row, col) || word === undefined || wordBlocks[word] === undefined) {
          safe = false;
          break;
        }
        touchedWords.add(word);
      }
    }
    // Each block can correct floor(ec/2) arbitrary symbol errors. Consume
    // at most half that capacity per block even if every touched cell is
    // inverted; leave the remaining budget for scanning/printing errors.
    const touchedPerBlock = blockSpec.data.map(() => 0);
    for (const word of touchedWords) touchedPerBlock[wordBlocks[word]] += 1;
    if (safe && touchedPerBlock.every(count => count <= Math.floor(blockSpec.ec / 4))) {
      return { text: handle, left, top, width, height, fontSize, touchedCodewords: touchedWords.size, touchedPerBlock };
    }
  }
  return null;
}

export function buildProfileQrArtwork(value: string, handle: string | null, size: number): ProfileQrArtwork {
  const correction = handle ? 'H' : 'M';
  const { version, modules } = encoder.create(value, { errorCorrectionLevel: correction });
  const center = handle ? safeCenterLabel(modules, version, handle, size) : null;
  const excluded = (row: number, col: number) => center &&
    row >= center.top && row < center.top + center.height &&
    col >= center.left && col < center.left + center.width;

  // One module-aligned path, with no separate white pill/plate, border or
  // rounded mask over the QR. The omitted data cells share its white canvas.
  const runs: string[] = [];
  for (let row = 0; row < modules.size; row += 1) {
    let col = 0;
    while (col < modules.size) {
      if (!modules.get(row, col) || excluded(row, col)) { col += 1; continue; }
      const start = col;
      while (col < modules.size && modules.get(row, col) && !excluded(row, col)) col += 1;
      runs.push(`M${start} ${row}h${col - start}v1h-${col - start}z`);
    }
  }
  return { modules: modules.size, path: runs.join(''), center, correction };
}
