"""
3D double-helix geometry generator.

Uses the same parametric model as pyTADbit's IMP-based chromatin
representation:  a right-handed B-DNA helix where each base-pair rises
~0.34 nm and the helix repeats every ~10.5 bp (~3.57 nm pitch).

For chromosome-scale visualisation we coarse-grain: each 'bead' represents
`resolution` base-pairs and the helix is scaled so all chromosomes fit in
a single cell nucleus.
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import CubicSpline
from typing import Sequence


# ── Physical constants (B-DNA) ──────────────────────────────────────────────
BP_RISE_NM   = 0.34          # nm per base-pair
HELIX_PITCH  = 3.57          # nm per full turn  (10.5 bp)
HELIX_RADIUS = 1.0           # nm  (minor groove radius, simplified)
BACKBONE_RAD = 0.18          # nm  (phosphate backbone tube radius)


def _helix_curve(
    n_beads: int,
    pitch: float,
    radius: float,
    rise_per_bead: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Parametric right-handed helix (strand 1) and its antiparallel strand."""
    t = np.linspace(0, 2 * np.pi * n_beads * rise_per_bead / pitch, n_beads)
    x1 =  radius * np.cos(t)
    y1 =  radius * np.sin(t)
    z1 = np.linspace(0, n_beads * rise_per_bead, n_beads)

    # Strand 2 is offset by half a turn (π radians)
    x2 =  radius * np.cos(t + np.pi)
    y2 =  radius * np.sin(t + np.pi)
    z2 = z1.copy()
    return np.c_[x1, y1, z1], np.c_[x2, y2, z2], t


def build_chromosome_helix(
    sequence: str,
    resolution: int = 50,
    max_beads: int = 800,
    gc_profile: Sequence[float] | None = None,
) -> dict:
    """
    Build the 3D geometry for one chromosome.

    Parameters
    ----------
    sequence   : raw DNA sequence (ACGT…)
    resolution : bp per bead (coarse-graining level)
    max_beads  : cap to keep rendering fast
    gc_profile : per-window GC content (used for colour mapping)

    Returns
    -------
    dict with keys:
        strand1, strand2   – (N,3) float arrays (bead centres)
        rungs              – list of (pt1, pt2) pairs for base-pair rungs
        colors1, colors2   – (N,3) RGB arrays for each strand bead
        gc_colors          – (N,3) RGB array based on GC content
        total_bp           – int
        n_beads            – int
    """
    seq = sequence.upper()
    total_bp = len(seq)
    n_beads_raw = total_bp // resolution
    n_beads = min(n_beads_raw, max_beads) if n_beads_raw > 0 else max(1, min(total_bp, max_beads))

    # Scale pitch so the whole chromosome fits nicely
    scale = 1.0
    effective_rise = BP_RISE_NM * resolution * scale
    effective_pitch = HELIX_PITCH * scale
    radius = HELIX_RADIUS * scale

    strand1, strand2, t = _helix_curve(n_beads, effective_pitch, radius, effective_rise)

    # ── Per-bead base colours (dominant base in window) ─────────────────────
    from dna_renderer.fasta_parser import BASE_COLORS
    def _dominant_color(window: str) -> tuple[float, float, float]:
        counts = {b: window.count(b) for b in "ATGCN"}
        dom = max(counts, key=counts.get)
        return BASE_COLORS.get(dom, BASE_COLORS["N"])

    colors1 = np.zeros((n_beads, 3))
    colors2 = np.zeros((n_beads, 3))
    for i in range(n_beads):
        start = i * (total_bp // n_beads)
        end   = start + (total_bp // n_beads)
        win   = seq[start:end] if end <= total_bp else seq[start:]
        c     = _dominant_color(win)
        colors1[i] = c
        # Complementary base on strand 2
        comp_map = {"A": "T", "T": "A", "G": "C", "C": "G", "N": "N"}
        comp_win = "".join(comp_map.get(b, "N") for b in win)
        colors2[i] = _dominant_color(comp_win)

    # ── GC-content colour map (blue=low, red=high) ──────────────────────────
    if gc_profile is not None and len(gc_profile) > 0:
        gc_arr = np.array(gc_profile)
        # Resample gc_profile to n_beads using interpolation
        x_orig = np.linspace(0, 1, len(gc_arr))
        x_new  = np.linspace(0, 1, n_beads)
        gc_resampled = np.interp(x_new, x_orig, gc_arr)
    else:
        # compute from sequence directly
        gc_resampled = np.zeros(n_beads)
        for i in range(n_beads):
            start = i * (total_bp // n_beads)
            end   = start + (total_bp // n_beads)
            win   = seq[start:end] if end <= total_bp else seq[start:]
            gc_resampled[i] = sum(1 for b in win if b in "GC") / max(len(win), 1)

    # Map GC → colour: low GC = cool blue, high GC = hot red
    gc_colors = np.zeros((n_beads, 3))
    for i, gc in enumerate(gc_resampled):
        # Blue→Cyan→Green→Yellow→Red gradient
        gc_colors[i] = _gc_to_rgb(gc)

    # ── Base-pair rungs (every ~10th bead for clarity) ──────────────────────
    rung_step = max(1, n_beads // 60)
    rungs = [(strand1[i], strand2[i]) for i in range(0, n_beads, rung_step)]

    return dict(
        strand1=strand1,
        strand2=strand2,
        rungs=rungs,
        colors1=colors1,
        colors2=colors2,
        gc_colors=gc_colors,
        total_bp=total_bp,
        n_beads=n_beads,
    )


def _gc_to_rgb(gc: float) -> tuple[float, float, float]:
    """Map GC content [0,1] to an RGB colour through a blue→red gradient."""
    gc = float(np.clip(gc, 0, 1))
    if gc < 0.25:
        t = gc / 0.25
        return (0.0, t * 0.5, 1.0 - t * 0.5)
    elif gc < 0.50:
        t = (gc - 0.25) / 0.25
        return (0.0, 0.5 + t * 0.5, 0.5 - t * 0.5)
    elif gc < 0.75:
        t = (gc - 0.50) / 0.25
        return (t, 1.0, 0.0)
    else:
        t = (gc - 0.75) / 0.25
        return (1.0, 1.0 - t, 0.0)


def arrange_chromosomes_in_nucleus(
    helices: list[dict],
    nucleus_radius: float = 10.0,
) -> list[np.ndarray]:
    """
    Return one translation vector per chromosome so they are distributed
    inside a sphere of `nucleus_radius` (roughly).
    """
    n = len(helices)
    offsets: list[np.ndarray] = []

    # Golden-angle spiral on sphere
    golden = np.pi * (3.0 - np.sqrt(5.0))
    for i in range(n):
        y    = 1.0 - (i / max(n - 1, 1)) * 2.0
        r    = np.sqrt(max(0.0, 1.0 - y * y))
        theta = golden * i
        x = r * np.cos(theta)
        z = r * np.sin(theta)
        scale = nucleus_radius * 0.55
        offsets.append(np.array([x * scale, y * scale, z * scale]))
    return offsets
