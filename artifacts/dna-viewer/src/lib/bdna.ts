/**
 * Sequence-dependent B-DNA geometry — ported from dna_renderer/bdna_builder.py
 *
 * Dinucleotide step parameters from Olson et al. 1998 (PNAS).
 * Roll angles accumulate curvature along the helix axis (wedge model),
 * making the FASTA sequence guide the 3-D trajectory of the DNA.
 */

// ── Dinucleotide params: [twist°, roll°, tilt°] ─────────────────────────────
const DINUC: Record<string, [number, number, number]> = {
  AA: [35.1,  0.5,  0.0], AT: [31.9, -1.5,  0.0],
  AC: [34.1,  0.9,  0.0], AG: [32.5, -0.8,  0.0],
  TA: [36.0,  6.0,  0.0], TT: [35.1,  0.5,  0.0],
  TC: [36.3,  4.8,  0.0], TG: [34.5,  2.5,  0.0],
  CA: [34.5,  2.5,  0.0], CT: [32.5, -0.8,  0.0],
  CC: [33.7,  1.5,  0.0], CG: [29.8,  7.4,  0.0],
  GA: [36.3,  4.8,  0.0], GT: [34.1,  0.9,  0.0],
  GC: [40.0,  3.6,  0.0], GG: [33.7,  1.5,  0.0],
};
const DEFAULT_STEP: [number, number, number] = [36.0, 0.0, 0.0];

const P_RADIUS     = 9.0;   // Å — phosphate backbone
const STRAND2_OFF  = 154.0; // ° — minor groove offset

// ── Matrix helpers ────────────────────────────────────────────────────────────
function Rz(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [c,-s,0, s,c,0, 0,0,1];
}
function Ry(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [c,0,s, 0,1,0, -s,0,c];
}
function Rx(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [1,0,0, 0,c,-s, 0,s,c];
}
function matMul(A: number[], B: number[]): number[] {
  const R = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++)
        R[i*3+j] += A[i*3+k] * B[k*3+j];
  return R;
}
function matVec(M: number[], v: [number,number,number]): [number,number,number] {
  return [
    M[0]*v[0]+M[1]*v[1]+M[2]*v[2],
    M[3]*v[0]+M[4]*v[1]+M[5]*v[2],
    M[6]*v[0]+M[7]*v[1]+M[8]*v[2],
  ];
}
function ident(): number[] { return [1,0,0, 0,1,0, 0,0,1]; }

// ── Window params ─────────────────────────────────────────────────────────────
function windowParams(seq: string): [number, number, number] {
  const twists: number[] = [], rolls: number[] = [], tilts: number[] = [];
  for (let i = 0; i < seq.length - 1; i++) {
    const d = seq.slice(i, i+2);
    const [tw, ro, ti] = DINUC[d] ?? DEFAULT_STEP;
    twists.push(tw); rolls.push(ro); tilts.push(ti);
  }
  if (!twists.length) return DEFAULT_STEP;
  const n = twists.length;
  const sum = (a: number[]) => a.reduce((x,y)=>x+y,0);
  return [sum(twists)/n*n, sum(rolls)/n, sum(tilts)/n];
}

export interface ChromosomeGeometry {
  id: string;
  totalBp: number;
  gcMean: number;
  strand1: Float32Array;  // [x,y,z, x,y,z, ...]
  strand2: Float32Array;
  gcValues: Float32Array; // per-node GC fraction
  domBase: string[];      // per-node dominant base
  offsetX: number;        // column X offset
}

function gcColor(gc: number): [number, number, number] {
  gc = Math.max(0, Math.min(1, gc));
  if (gc < 0.33) { const t=gc/0.33; return [0.08, 0.18+t*0.60, 1.00-t*0.50]; }
  if (gc < 0.66) { const t=(gc-0.33)/0.33; return [t*0.75, 0.78+t*0.22, 0.50-t*0.50]; }
  const t=(gc-0.66)/0.34; return [0.75+t*0.25, 1.00-t*0.90, 0.00];
}
export { gcColor };

const BASE_COLORS: Record<string, [number,number,number]> = {
  A: [0.95, 0.25, 0.20], T: [0.15, 0.55, 0.97],
  G: [0.20, 0.75, 0.30], C: [1.00, 0.75, 0.05],
  N: [0.55, 0.55, 0.55],
};
export { BASE_COLORS };

export function buildChromosomeGeometry(
  id: string,
  seq: string,
  grain: number,
  maxNodes: number,
  offsetX: number,
): ChromosomeGeometry {
  const n = seq.length;
  const step = Math.max(grain, Math.floor(n / maxNodes));

  // Moving frame walk
  let frame = ident();
  let origin: [number,number,number] = [0,0,0];
  let cumTwist = 0;

  const origins: [number,number,number][] = [[0,0,0]];
  const frames:  number[][] = [ident()];
  const cumTwists: number[] = [0];
  const gcVals: number[] = [];
  const domBases: string[] = [];

  for (let i = 0; i < n - 1; i += step) {
    const win = seq.slice(i, i + step);
    const [totalTwist, meanRoll, meanTilt] = windowParams(win);
    const RISE = 20.0; // fixed visual rise per node

    const R = matMul(matMul(matMul(Rz(totalTwist/2), Ry(meanRoll)), Rx(meanTilt)), Rz(totalTwist/2));
    frame = matMul(frame, R);

    const zHat = matVec(frame, [0,0,1]);
    origin = [origin[0]+zHat[0]*RISE, origin[1]+zHat[1]*RISE, origin[2]+zHat[2]*RISE];
    cumTwist += totalTwist;

    origins.push([...origin]);
    frames.push([...frame]);
    cumTwists.push(cumTwist);

    const gc = [...win].filter(b => 'GC'.includes(b)).length / Math.max(win.length, 1);
    gcVals.push(gc);

    const counts: Record<string,number> = {A:0,T:0,G:0,C:0,N:0};
    for (const b of win) counts[b in counts ? b : 'N']++;
    domBases.push(Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0]);
  }
  // Pad first node
  gcVals.unshift(gcVals[0] ?? 0.5);
  domBases.unshift(domBases[0] ?? 'A');

  const N = origins.length;
  const s1 = new Float32Array(N * 3);
  const s2 = new Float32Array(N * 3);
  const gcOut = new Float32Array(Math.min(gcVals.length, N));

  // Centre the chromosome vertically
  let meanY = 0;
  for (let k = 0; k < N; k++) meanY += origins[k][1];
  meanY /= N;

  for (let k = 0; k < N; k++) {
    const phi1 = (cumTwists[k] % 360) * Math.PI / 180;
    const phi2 = phi1 + STRAND2_OFF * Math.PI / 180;
    const frm = frames[k];
    const orig = origins[k];

    const loc1: [number,number,number] = [P_RADIUS*Math.cos(phi1), P_RADIUS*Math.sin(phi1), 0];
    const loc2: [number,number,number] = [P_RADIUS*Math.cos(phi2), P_RADIUS*Math.sin(phi2), 0];
    const g1 = matVec(frm, loc1);
    const g2 = matVec(frm, loc2);

    s1[k*3]   = orig[0] + g1[0] + offsetX;
    s1[k*3+1] = orig[1] + g1[1] - meanY;
    s1[k*3+2] = orig[2] + g1[2];
    s2[k*3]   = orig[0] + g2[0] + offsetX;
    s2[k*3+1] = orig[1] + g2[1] - meanY;
    s2[k*3+2] = orig[2] + g2[2];

    if (k < gcOut.length) gcOut[k] = gcVals[k];
  }

  const gcMean = [...seq].filter(b=>'GC'.includes(b)).length / Math.max(seq.length, 1);

  return { id, totalBp: seq.length, gcMean, strand1: s1, strand2: s2, gcValues: gcOut, domBase: domBases, offsetX };
}

export interface ParsedFasta { id: string; seq: string }

export function parseFasta(text: string): ParsedFasta[] {
  const records: ParsedFasta[] = [];
  let cur: ParsedFasta | null = null;
  for (const line of text.split('\n')) {
    const l = line.trim();
    if (!l) continue;
    if (l.startsWith('>')) {
      if (cur) records.push(cur);
      cur = { id: l.slice(1).split(/\s+/)[0], seq: '' };
    } else if (cur) {
      cur.seq += l.toUpperCase();
    }
  }
  if (cur) records.push(cur);
  return records;
}

export function buildAllChromosomes(
  records: ParsedFasta[],
  grain = 300,
  maxNodes = 200,
  separation = 280,
): ChromosomeGeometry[] {
  const n = records.length;
  const totalW = (n - 1) * separation;
  return records.map((r, i) => {
    const offsetX = -totalW / 2 + i * separation;
    return buildChromosomeGeometry(r.id, r.seq, grain, maxNodes, offsetX);
  });
}
