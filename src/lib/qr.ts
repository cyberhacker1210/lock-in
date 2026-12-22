// Générateur de QR code minimal (sans dépendance) : mode octet, correction d'erreur M, versions 1 à 10.
// Utilisé pour afficher un QR code de partage d'un groupe (lien d'invitation).

/** Niveaux de correction M : données, correction par bloc et longueurs de blocs (v1 → v10). */
const DATA_CODEWORDS = [16, 28, 44, 64, 86, 108, 124, 154, 182, 216];
const EC_CODEWORDS = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCK_DATA_LENGTHS: number[][] = [
  [16],
  [28],
  [44],
  [32, 32],
  [43, 43],
  [27, 27, 27, 27],
  [31, 31, 31, 31],
  [38, 38, 39, 39],
  [36, 36, 36, 37, 37],
  [43, 43, 43, 43, 44],
];
const ALIGNMENT_CENTERS: number[][] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];
const MAX_VERSION = 10;
// Niveau M : bits de format = 0 (L = 1, M = 0, Q = 3, H = 2).
const EC_FORMAT_M = 0;

// Tables GF(256) avec le polynôme 0x11D.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function polyMul(a: number[], b: number[]): number[] {
  const res = new Array<number>(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      res[i + j] ^= gfMul(a[i], b[j]);
    }
  }
  return res;
}

/** Reste de la division des données par le polynôme générateur RS (degré ecLen). */
function rsEncode(data: number[], ecLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) gen = polyMul(gen, [1, EXP[i]]);
  const rem = new Array<number>(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) rem[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return rem;
}

function utf8Bytes(text: string): number[] {
  return Array.from(new TextEncoder().encode(text));
}

class BitBuffer {
  bits: number[] = [];
  push(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
}

function pushFormatBits(bits: number): number {
  // BCH(15,5) sur (niveau de correction << 3 | masque), puis masque 0x5412.
  let rem = bits;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((bits << 10) | (rem & 0x3ff)) ^ 0x5412;
}

function pushVersionBits(version: number): number {
  // BCH(18,6).
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | (rem & 0xfff);
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

type Built = {
  size: number;
  version: number;
  base: boolean[][];
  isFunction: boolean[][];
  mask: number;
};

function buildMatrix(text: string, maskOverride?: number): Built {
  const bytes = utf8Bytes(text);
  let version = 0;
  for (let v = 1; v <= MAX_VERSION; v++) {
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + bytes.length * 8;
    if (neededBits <= DATA_CODEWORDS[v - 1] * 8) {
      version = v;
      break;
    }
  }
  if (version === 0) {
    throw new Error(`Texte trop long pour un QR code (${bytes.length} octets, maximum 213).`);
  }
  const dataCapacity = DATA_CODEWORDS[version - 1];

  // Flux de données : mode octet (0100), nombre d'octets, contenu.
  const buffer = new BitBuffer();
  buffer.push(0b0100, 4);
  buffer.push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) buffer.push(b, 8);
  // Fin du message : terminateur (4 bits max), alignement sur l'octet.
  const capacityBits = dataCapacity * 8;
  const terminator = Math.min(4, capacityBits - buffer.bits.length);
  buffer.push(0, terminator);
  while (buffer.bits.length % 8 !== 0) buffer.bits.push(0);
  // Octets de bourrage 0xEC / 0x11.
  const padBytes = [0xec, 0x11];
  let padIndex = 0;
  while (buffer.bits.length < capacityBits) {
    buffer.push(padBytes[padIndex % 2], 8);
    padIndex++;
  }
  const dataCw: number[] = [];
  for (let i = 0; i < buffer.bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | buffer.bits[i + j];
    dataCw.push(byte);
  }

  // Découpage en blocs + correction d'erreur + entrelacement.
  const lengths = BLOCK_DATA_LENGTHS[version - 1];
  const ecLen = EC_CODEWORDS[version - 1];
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (const len of lengths) {
    const block = dataCw.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, ecLen));
  }
  const codewords: number[] = [];
  const maxDataLen = Math.max(...lengths);
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) if (i < block.length) codewords.push(block[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const block of ecBlocks) codewords.push(block[i]);
  }
  const dataBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) dataBits.push((cw >>> i) & 1);
  }

  const size = version * 4 + 17;
  const base: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const set = (row: number, col: number, dark: boolean) => {
    if (row < 0 || col < 0 || row >= size || col >= size) return;
    base[row][col] = dark;
    isFunction[row][col] = true;
  };

  // Motifs de repérage (finder) + séparateurs.
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        set(r0 + dr, c0 + dc, d <= 3 && d !== 2);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Motifs de synchronisation.
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  // Motifs d'alignement.
  const centers = ALIGNMENT_CENTERS[version - 1];
  const last = centers.length - 1;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      const cr = centers[i];
      const cc = centers[j];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          set(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Zones réservées au format (deux copies) + module toujours sombre.
  for (let i = 0; i <= 8; i++) {
    if (i === 6) continue; // motifs de synchronisation
    set(8, i, false);
    set(i, 8, false);
  }
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, false);
  for (let i = 0; i < 8; i++) set(8, size - 1 - i, false);
  set(size - 8, 8, true);

  // Informations de version (v7 et plus).
  if (version >= 7) {
    const vBits = pushVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(b, a, bit); // en haut à droite
      set(a, b, bit); // en bas à gauche
    }
  }

  // Placement des données (zigzag) dans les modules libres.
  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const row = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        if (isFunction[row][col]) continue;
        const bit = bitIndex < dataBits.length ? dataBits[bitIndex] : 0;
        bitIndex++;
        base[row][col] = bit === 1;
      }
    }
    upward = !upward;
  }

  const applyMask = (mask: number): boolean[][] => {
    const out = base.map((r) => r.slice());
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (!isFunction[row][col] && maskBit(mask, row, col)) out[row][col] = !out[row][col];
      }
    }
    // Copie 1 du format.
    const fmt = pushFormatBits((EC_FORMAT_M << 3) | mask);
    const get = (i: number) => ((fmt >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) out[i][8] = get(i);
    out[7][8] = get(6);
    out[8][8] = get(7);
    out[8][7] = get(8);
    for (let i = 9; i < 15; i++) out[8][14 - i] = get(i);
    // Copie 2 du format.
    for (let i = 0; i < 8; i++) out[8][size - 1 - i] = get(i);
    for (let i = 8; i < 15; i++) out[size - 15 + i][8] = get(i);
    out[size - 8][8] = true;
    return out;
  };

  if (maskOverride !== undefined) {
    return { size, version, base: applyMask(maskOverride), isFunction, mask: maskOverride };
  }

  // Choix du masque : plus faible malus.
  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestGrid: boolean[][] | null = null;
  for (let mask = 0; mask < 8; mask++) {
    const grid = applyMask(mask);
    const penalty = penaltyScore(grid);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestGrid = grid;
    }
  }
  return { size, version, base: bestGrid as boolean[][], isFunction, mask: bestMask };
}

function penaltyScore(grid: boolean[][]): number {
  const n = grid.length;
  let score = 0;

  // N1 : suites de 5 modules ou plus de même couleur (lignes et colonnes).
  for (let row = 0; row < n; row++) {
    let run = 1;
    for (let col = 1; col <= n; col++) {
      if (col < n && grid[row][col] === grid[row][col - 1]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
  }
  for (let col = 0; col < n; col++) {
    let run = 1;
    for (let row = 1; row <= n; row++) {
      if (row < n && grid[row][col] === grid[row - 1][col]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
  }

  // N2 : blocs 2×2 de même couleur.
  for (let row = 0; row < n - 1; row++) {
    for (let col = 0; col < n - 1; col++) {
      const v = grid[row][col];
      if (v === grid[row][col + 1] && v === grid[row + 1][col] && v === grid[row + 1][col + 1]) score += 3;
    }
  }

  // N3 : motif 1:1:3:1:1 encadré de 4 modules clairs.
  const p1 = [true, false, true, true, true, false, true, false, false, false, false];
  const p2 = [false, false, false, false, true, false, true, true, true, false, true];
  const match = (get: (i: number) => boolean, start: number) => {
    let ok1 = true;
    let ok2 = true;
    for (let k = 0; k < 11; k++) {
      const v = get(start + k);
      if (v !== p1[k]) ok1 = false;
      if (v !== p2[k]) ok2 = false;
      if (!ok1 && !ok2) return false;
    }
    return ok1 || ok2;
  };
  for (let row = 0; row < n; row++) {
    for (let col = 0; col + 11 <= n; col++) {
      if (match((i) => grid[row][i], col)) score += 40;
    }
  }
  for (let col = 0; col < n; col++) {
    for (let row = 0; row + 11 <= n; row++) {
      if (match((i) => grid[i][col], row)) score += 40;
    }
  }

  // N4 : équilibre sombre / clair.
  let dark = 0;
  for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) if (grid[row][col]) dark++;
  const total = n * n;
  const k = Math.floor(Math.abs((dark * 100) / total - 50) / 5);
  score += k * 10;

  return score;
}

/** Matrice de modules du QR code (true = module sombre). `mask` force le masque (tests). */
export function qrMatrix(text: string, options?: { mask?: number }): boolean[][] {
  return buildMatrix(text, options?.mask).base;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** SVG complet du QR code (un seul `<path>` pour les modules sombres). */
export function qrSvg(
  text: string,
  options?: { size?: number; margin?: number; dark?: string; light?: string },
): string {
  const matrix = qrMatrix(text);
  const n = matrix.length;
  const margin = Math.max(0, options?.margin ?? 4);
  const size = options?.size ?? 220;
  const dark = options?.dark ?? '#000000';
  const light = options?.light ?? '#ffffff';
  const full = n + margin * 2;

  let path = '';
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (!matrix[row][col]) continue;
      path += `M${col + margin} ${row + margin}h1v1h-1z`;
    }
  }
  const background =
    light === 'none' ? '' : `<rect width="${full}" height="${full}" fill="${escapeAttr(light)}"/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${size}" height="${size}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    background +
    `<path d="${path}" fill="${escapeAttr(dark)}"/></svg>`
  );
}
