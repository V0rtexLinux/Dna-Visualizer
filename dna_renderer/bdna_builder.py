"""
Sequence-dependent B-DNA 3D model builder.

Each dinucleotide step has its own twist, roll, tilt and rise derived from
the crystallographic database (Olson et al. 1998, PNAS).  Accumulated roll
angles — rotated by the local helix twist — cause the DNA trajectory to
curve exactly the way the sequence dictates (the "wedge model").

Output: per-basepair (or per-window) 3D positions for both backbone strands,
ready to be passed to the PyMOL CGO renderer.
"""
from __future__ import annotations

import numpy as np
from typing import Sequence

# ── Dinucleotide step parameters (Olson et al. 1998) ─────────────────────────
# Keys are 5'→3' dinucleotide on strand 1.
# Values: (twist °, roll °, tilt °, rise Å)
DINUC = {
    "AA": (35.1,  0.5,  0.0, 3.41), "AT": (31.9, -1.5,  0.0, 3.31),
    "AC": (34.1,  0.9,  0.0, 3.38), "AG": (32.5, -0.8,  0.0, 3.34),
    "TA": (36.0,  6.0,  0.0, 3.45), "TT": (35.1,  0.5,  0.0, 3.41),
    "TC": (36.3,  4.8,  0.0, 3.43), "TG": (34.5,  2.5,  0.0, 3.41),
    "CA": (34.5,  2.5,  0.0, 3.41), "CT": (32.5, -0.8,  0.0, 3.34),
    "CC": (33.7,  1.5,  0.0, 3.38), "CG": (29.8,  7.4,  0.0, 3.43),
    "GA": (36.3,  4.8,  0.0, 3.43), "GT": (34.1,  0.9,  0.0, 3.38),
    "GC": (40.0,  3.6,  0.0, 3.44), "GG": (33.7,  1.5,  0.0, 3.38),
}
DEFAULT_STEP = (36.0, 0.0, 0.0, 3.40)

# B-DNA geometry (Å)
P_RADIUS  = 9.0   # phosphate radial distance from helical axis
C4_RADIUS = 6.2   # C4' sugar
# Angular offset between strand 1 and strand 2 phosphates (minor groove side)
STRAND2_OFFSET_DEG = 154.0


def _Rz(deg: float) -> np.ndarray:
    a = np.deg2rad(deg)
    return np.array([[np.cos(a), -np.sin(a), 0],
                     [np.sin(a),  np.cos(a), 0],
                     [0,          0,          1]], dtype=float)


def _Ry(deg: float) -> np.ndarray:
    a = np.deg2rad(deg)
    return np.array([[ np.cos(a), 0, np.sin(a)],
                     [ 0,         1, 0         ],
                     [-np.sin(a), 0, np.cos(a)]], dtype=float)


def _Rx(deg: float) -> np.ndarray:
    a = np.deg2rad(deg)
    return np.array([[1, 0,          0         ],
                     [0, np.cos(a), -np.sin(a) ],
                     [0, np.sin(a),  np.cos(a) ]], dtype=float)


def _window_params(seq: str) -> tuple[float, float, float, float]:
    """
    Average step parameters over a sequence window.

    Returns total_twist, mean_roll, mean_tilt, and a FIXED visual rise
    (so the coarse-grained model fits in a viewable scale regardless of
    how many bp the window covers).  The curvature (roll/tilt) is still
    100 % sequence-dependent.
    """
    twists, rolls, tilts = [], [], []
    for i in range(len(seq) - 1):
        dinuc = seq[i : i + 2]
        if all(b in "ACGT" for b in dinuc):
            t, r, ti, ri = DINUC.get(dinuc, DEFAULT_STEP)
        else:
            t, r, ti, ri = DEFAULT_STEP
        twists.append(t)
        rolls.append(r)
        tilts.append(ti)
    if not twists:
        return (*DEFAULT_STEP[:3], 20.0)
    n = len(twists)
    # fixed visual step of 20 Å per coarse-grained node
    return (sum(twists) / n * n, sum(rolls) / n, sum(tilts) / n, 20.0)


class BDNAChromosome:
    """
    Coarse-grained B-DNA model for one chromosome / sequence.

    Parameters
    ----------
    seq_id   : chromosome label
    sequence : raw sequence string (ACGT)
    grain    : bp per output node (coarse-graining)
    max_nodes: cap to limit memory / render time
    """

    def __init__(
        self,
        seq_id:    str,
        sequence:  str,
        grain:     int = 300,
        max_nodes: int = 300,
    ) -> None:
        self.seq_id   = seq_id
        self.sequence = sequence.upper()
        self.grain    = grain
        self.max_nodes = max_nodes
        self._built   = False

        # outputs (set by build())
        self.strand1: np.ndarray = np.empty((0, 3))
        self.strand2: np.ndarray = np.empty((0, 3))
        self.gc_values: np.ndarray = np.empty(0)   # per node GC fraction
        self.dom_base: list[str]  = []              # dominant base per node

    # ── build ─────────────────────────────────────────────────────────────────
    def build(self) -> "BDNAChromosome":
        seq  = self.sequence
        n    = len(seq)
        step = max(self.grain, n // self.max_nodes)

        # ── walk the helix axis using the moving-frame (wedge) model ─────────
        frame   = np.eye(3, dtype=float)   # columns: x̂, ŷ, ẑ (helix axis)
        origin  = np.zeros(3)
        cum_twist = 0.0                    # accumulated twist for atom placement

        axis_origins : list[np.ndarray] = [origin.copy()]
        axis_frames  : list[np.ndarray] = [frame.copy()]
        cum_twists   : list[float]      = [0.0]
        gc_vals      : list[float]      = []
        dom_bases    : list[str]        = []

        for i in range(0, n - 1, step):
            win = seq[i : i + step]
            total_twist, mean_roll, mean_tilt, total_rise = _window_params(win)

            # Step rotation matrix (3DNA half-twist convention)
            R_step = _Rz(total_twist / 2) @ _Ry(mean_roll) @ _Rx(mean_tilt) @ _Rz(total_twist / 2)
            frame  = frame @ R_step

            # Translate along current z-axis of mid-frame
            z_hat  = frame[:, 2]
            origin = origin + z_hat * total_rise

            cum_twist += total_twist
            axis_origins.append(origin.copy())
            axis_frames.append(frame.copy())
            cum_twists.append(cum_twist)

            # GC content of window
            gc = sum(1 for b in win if b in "GC") / max(len(win), 1)
            gc_vals.append(gc)

            # Dominant base
            counts = {b: win.count(b) for b in "ACGT"}
            dom_bases.append(max(counts, key=counts.get))

        # Pad gc/dom for first node
        gc_vals.insert(0, gc_vals[0] if gc_vals else 0.5)
        dom_bases.insert(0, dom_bases[0] if dom_bases else "A")

        # ── place backbone atoms ───────────────────────────────────────────────
        s1 = np.zeros((len(axis_origins), 3))
        s2 = np.zeros((len(axis_origins), 3))

        for k, (orig, frm, ct) in enumerate(
            zip(axis_origins, axis_frames, cum_twists)
        ):
            phi1 = np.deg2rad(ct % 360)
            phi2 = phi1 + np.deg2rad(STRAND2_OFFSET_DEG)

            # Local phosphate positions in base-pair frame
            loc1 = np.array([P_RADIUS * np.cos(phi1),
                             P_RADIUS * np.sin(phi1), 0.0])
            loc2 = np.array([P_RADIUS * np.cos(phi2),
                             P_RADIUS * np.sin(phi2), 0.0])

            s1[k] = orig + frm @ loc1
            s2[k] = orig + frm @ loc2

        self.strand1   = s1
        self.strand2   = s2
        self.gc_values = np.array(gc_vals[: len(s1)])
        self.dom_base  = dom_bases[: len(s1)]
        self._built    = True
        return self

    # ── convenience ───────────────────────────────────────────────────────────
    def translate(self, offset: np.ndarray) -> "BDNAChromosome":
        self.strand1 += offset
        self.strand2 += offset
        return self

    @property
    def n_nodes(self) -> int:
        return len(self.strand1)

    @property
    def length_angstrom(self) -> float:
        if self.n_nodes < 2:
            return 0.0
        return float(np.linalg.norm(self.strand1[-1] - self.strand1[0]))


def build_chromosomes(
    fasta_records: list[tuple[str, str]],
    grain: int    = 300,
    max_nodes: int = 250,
    separation: float = 250.0,
) -> list[BDNAChromosome]:
    """
    Build and spatially arrange chromosomes side by side.

    Parameters
    ----------
    fasta_records : list of (id, sequence) from parse_fasta
    grain         : bp per node
    max_nodes     : cap nodes per chromosome
    separation    : Å between chromosome columns
    """
    chrs: list[BDNAChromosome] = []
    for seq_id, seq in fasta_records:
        c = BDNAChromosome(seq_id, seq, grain=grain, max_nodes=max_nodes)
        c.build()
        chrs.append(c)

    # Layout: spread along X axis
    n = len(chrs)
    total_w = (n - 1) * separation
    for i, c in enumerate(chrs):
        x_off = -total_w / 2 + i * separation
        # Centre each chromosome at its own column
        ctr = (c.strand1.mean(0) + c.strand2.mean(0)) / 2
        c.translate(np.array([x_off - ctr[0], -ctr[1], -ctr[2]]))

    return chrs
