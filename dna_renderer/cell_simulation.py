"""
Cell formation / division simulation.

Stages
------
0  CONDENSATION  – chromosomes appear scattered and condense toward centre
1  NUCLEUS       – nuclear envelope forms around the chromosome cluster
2  INTERPHASE    – cell grows (cytoplasm sphere expands)
3  METAPHASE     – chromosomes align at metaphase plate
4  DIVISION      – cell pinches and splits into two daughter cells
"""
from __future__ import annotations

import numpy as np
from dataclasses import dataclass, field


@dataclass
class CellState:
    """Mutable state describing the cell at a given animation frame."""

    # Nucleus
    nucleus_radius: float = 0.0
    nucleus_alpha: float  = 0.0

    # Cytoplasm shell
    cell_radius: float    = 0.0
    cell_alpha: float     = 0.0

    # Chromosomes: list of (translation, rotation_angle, scale) per chromosome
    chr_translations: list[np.ndarray] = field(default_factory=list)
    chr_rotations: list[float]         = field(default_factory=list)
    chr_scales: list[float]            = field(default_factory=list)

    # Division progress [0,1]; 0 = undivided, 1 = fully split
    division_progress: float = 0.0

    # Label shown in the title
    stage_label: str = ""


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * np.clip(t, 0.0, 1.0)


def smooth(t: float) -> float:
    """Smoothstep: eases in and out."""
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


class CellAnimation:
    """
    Generates a sequence of CellState objects for a given number of frames.

    Parameters
    ----------
    n_chromosomes  : how many chromosomes to animate
    total_frames   : total animation length
    nucleus_radius : final nucleus radius in plot-space units
    cell_radius    : final cell radius
    resting_offsets: (N, 3) array — the "home" positions inside the nucleus
    """

    STAGE_FRACS = {
        "condensation": (0.00, 0.20),
        "nucleus":      (0.20, 0.35),
        "interphase":   (0.35, 0.55),
        "metaphase":    (0.55, 0.70),
        "division":     (0.70, 1.00),
    }

    def __init__(
        self,
        n_chromosomes: int,
        total_frames: int,
        nucleus_radius: float,
        cell_radius: float,
        resting_offsets: np.ndarray,
    ) -> None:
        self.n   = n_chromosomes
        self.F   = total_frames
        self.nr  = nucleus_radius
        self.cr  = cell_radius
        self.home = np.array(resting_offsets)  # (N, 3)

        # Random initial scatter positions (outside nucleus)
        rng = np.random.default_rng(42)
        self._scatter = (
            rng.uniform(-1, 1, (n_chromosomes, 3)) * nucleus_radius * 2.5
        )

    # ------------------------------------------------------------------
    def get_state(self, frame: int) -> CellState:
        frac = frame / max(self.F - 1, 1)
        state = CellState()

        # ── CONDENSATION ────────────────────────────────────────────────
        s0, s1 = self.STAGE_FRACS["condensation"]
        if frac <= s1:
            t = smooth((frac - s0) / (s1 - s0))
            state.stage_label = "Condensation — chromosomes assembling"
            translations = [
                self._scatter[i] * (1 - t) + self.home[i] * t
                for i in range(self.n)
            ]
            state.chr_translations = translations
            state.chr_rotations    = [lerp(float(i) * 30, 0.0, t) for i in range(self.n)]
            state.chr_scales       = [lerp(0.3, 1.0, t)] * self.n
            state.nucleus_radius   = 0.0
            state.nucleus_alpha    = 0.0
            state.cell_radius      = lerp(0, self.cr * 0.4, t)
            state.cell_alpha       = lerp(0, 0.08, t)
            return state

        # ── NUCLEUS FORMS ───────────────────────────────────────────────
        s0, s1 = self.STAGE_FRACS["nucleus"]
        if frac <= s1:
            t = smooth((frac - s0) / (s1 - s0))
            state.stage_label      = "Nuclear envelope forming"
            state.chr_translations = list(self.home)
            state.chr_rotations    = [0.0] * self.n
            state.chr_scales       = [1.0] * self.n
            state.nucleus_radius   = lerp(0, self.nr, t)
            state.nucleus_alpha    = lerp(0, 0.18, t)
            state.cell_radius      = lerp(self.cr * 0.4, self.cr * 0.7, t)
            state.cell_alpha       = 0.10
            return state

        # ── INTERPHASE ─────────────────────────────────────────────────
        s0, s1 = self.STAGE_FRACS["interphase"]
        if frac <= s1:
            t = smooth((frac - s0) / (s1 - s0))
            state.stage_label      = "Interphase — cell growth"
            state.chr_translations = list(self.home)
            state.chr_rotations    = [0.0] * self.n
            state.chr_scales       = [1.0] * self.n
            state.nucleus_radius   = self.nr
            state.nucleus_alpha    = 0.18
            state.cell_radius      = lerp(self.cr * 0.7, self.cr, t)
            state.cell_alpha       = lerp(0.10, 0.15, t)
            return state

        # ── METAPHASE ──────────────────────────────────────────────────
        s0, s1 = self.STAGE_FRACS["metaphase"]
        if frac <= s1:
            t = smooth((frac - s0) / (s1 - s0))
            state.stage_label    = "Metaphase — chromosomes aligning"
            state.cell_radius    = self.cr
            state.cell_alpha     = 0.15
            state.nucleus_radius = lerp(self.nr, 0, t)
            state.nucleus_alpha  = lerp(0.18, 0.0, t)

            # Align each chromosome toward z=0 metaphase plate
            plate_positions = self._metaphase_positions()
            translations = [
                self.home[i] * (1 - t) + plate_positions[i] * t
                for i in range(self.n)
            ]
            state.chr_translations = translations
            state.chr_rotations    = [lerp(0, 90, t)] * self.n
            state.chr_scales       = [1.0] * self.n
            return state

        # ── DIVISION ──────────────────────────────────────────────────
        s0, s1 = self.STAGE_FRACS["division"]
        t = smooth((frac - s0) / (s1 - s0))
        state.stage_label      = "Cytokinesis — cell dividing"
        state.cell_radius      = self.cr
        state.cell_alpha       = 0.15
        state.nucleus_radius   = 0.0
        state.nucleus_alpha    = 0.0
        state.division_progress = t

        # Move chromosomes toward the two daughter poles
        plate_positions = self._metaphase_positions()
        pole_offset = np.array([0.0, 0.0, self.nr * 1.5])
        translations = []
        for i in range(self.n):
            pole = pole_offset if i % 2 == 0 else -pole_offset
            translations.append(plate_positions[i] * (1 - t) + pole * t)
        state.chr_translations = translations
        state.chr_rotations    = [90.0] * self.n
        state.chr_scales       = [1.0] * self.n
        return state

    # ------------------------------------------------------------------
    def _metaphase_positions(self) -> list[np.ndarray]:
        """Evenly space chromosomes on the z=0 metaphase plate."""
        positions = []
        for i in range(self.n):
            angle = 2 * np.pi * i / max(self.n, 1)
            r     = self.nr * 0.65
            positions.append(np.array([r * np.cos(angle), r * np.sin(angle), 0.0]))
        return positions
