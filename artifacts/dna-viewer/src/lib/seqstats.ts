/**
 * Real bioinformatics statistics computed from a DNA sequence.
 * These are sent to the AI analysis endpoint to ground the analysis in actual data.
 */

export interface SeqStats {
  totalBp: number;
  gcContent: number;       // 0-1
  atContent: number;       // 0-1
  gcSkew: number;          // (G-C)/(G+C) — replication orientation
  atSkew: number;          // (A-T)/(A+T)
  cpgRatio: number;        // observed/expected CpG dinucleotide
  tataDensity: number;     // TATAAA occurrences per 1000 bp
  homopolymerDensity: number; // runs ≥5 of same nucleotide per 1000 bp
  nucleotideCounts: { A: number; T: number; G: number; C: number; N: number };
  dinucleotideCounts: Record<string, number>; // top 8 dinucleotides
  gcVariance: number;       // GC heterogeneity across 500bp windows
  gcMin: number;
  gcMax: number;
  estimatedGenes: number;  // rough ORF-based estimate
  repeatPercent: number;   // % bases in simple repeats
}

export function computeSeqStats(seq: string): SeqStats {
  const n = seq.length;
  const counts = { A: 0, T: 0, G: 0, C: 0, N: 0 };
  for (const b of seq) {
    if (b in counts) counts[b as keyof typeof counts]++;
    else counts.N++;
  }

  const gc = counts.G + counts.C;
  const at = counts.A + counts.T;
  const gcContent = gc / Math.max(n, 1);
  const atContent = at / Math.max(n, 1);
  const gcSkew = (counts.G - counts.C) / Math.max(counts.G + counts.C, 1);
  const atSkew = (counts.A - counts.T) / Math.max(counts.A + counts.T, 1);

  // CpG ratio: observed / expected
  let cpgObs = 0;
  for (let i = 0; i < n - 1; i++) {
    if (seq[i] === "C" && seq[i + 1] === "G") cpgObs++;
  }
  const cpgExpected = (counts.C / n) * (counts.G / n) * n;
  const cpgRatio = cpgObs / Math.max(cpgExpected, 1);

  // TATA box density (TATAAA)
  let tataCount = 0;
  for (let i = 0; i <= n - 6; i++) {
    if (seq.slice(i, i + 6) === "TATAAA") tataCount++;
  }
  const tataDensity = (tataCount / Math.max(n, 1)) * 1000;

  // Homopolymer runs ≥5
  let homopolymerCount = 0;
  let runLen = 1;
  let runBase = seq[0];
  for (let i = 1; i < n; i++) {
    if (seq[i] === runBase) {
      runLen++;
      if (runLen === 5) homopolymerCount++;
    } else {
      runLen = 1;
      runBase = seq[i];
    }
  }
  const homopolymerDensity = (homopolymerCount / Math.max(n, 1)) * 1000;

  // Dinucleotide counts (top 16, track all)
  const dinuc: Record<string, number> = {};
  const allDinucs = ["AA","AT","AC","AG","TA","TT","TC","TG","CA","CT","CC","CG","GA","GT","GC","GG"];
  for (const d of allDinucs) dinuc[d] = 0;
  // Sample every 10bp for speed on large seqs
  const sampleStep = Math.max(1, Math.floor(n / 200_000));
  for (let i = 0; i < n - 1; i += sampleStep) {
    const d = seq[i] + seq[i + 1];
    if (d in dinuc) dinuc[d]++;
  }

  // GC heterogeneity across 500bp windows
  const WINDOW = 500;
  const gcWins: number[] = [];
  for (let i = 0; i < n - WINDOW; i += WINDOW) {
    const win = seq.slice(i, i + WINDOW);
    const gcWin = [...win].filter((b) => b === "G" || b === "C").length / WINDOW;
    gcWins.push(gcWin);
  }
  const gcMean = gcWins.reduce((s, v) => s + v, 0) / Math.max(gcWins.length, 1);
  const gcVariance =
    gcWins.reduce((s, v) => s + (v - gcMean) ** 2, 0) / Math.max(gcWins.length, 1);
  const gcMin = gcWins.length ? Math.min(...gcWins) : gcContent;
  const gcMax = gcWins.length ? Math.max(...gcWins) : gcContent;

  // Rough ORF estimate: count ATG codons in all 3 frames
  let orfCount = 0;
  for (let i = 0; i < n - 2; i += 3) {
    if (seq[i] === "A" && seq[i + 1] === "T" && seq[i + 2] === "G") orfCount++;
  }
  const estimatedGenes = Math.round(orfCount / 15); // very rough heuristic

  // Simple repeat estimate (di- and trinucleotide tandem repeats)
  let repeatBases = 0;
  const sampleCheck = Math.min(n, 100_000);
  for (let i = 0; i < sampleCheck - 4; i++) {
    const di = seq.slice(i, i + 2);
    if (seq.slice(i + 2, i + 4) === di && seq.slice(i + 4, i + 6) === di) {
      repeatBases += 6;
      i += 5;
    }
  }
  const repeatPercent = (repeatBases / Math.max(sampleCheck, 1)) * 100;

  return {
    totalBp: n,
    gcContent,
    atContent,
    gcSkew,
    atSkew,
    cpgRatio,
    tataDensity,
    homopolymerDensity,
    nucleotideCounts: counts,
    dinucleotideCounts: dinuc,
    gcVariance,
    gcMin,
    gcMax,
    estimatedGenes,
    repeatPercent,
  };
}
