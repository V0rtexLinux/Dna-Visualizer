"""
Core 3D renderer.

Uses matplotlib's Axes3D for cross-platform rendering (no GPU required).
Can save an animated GIF or MP4, or display interactively.
"""
from __future__ import annotations

import sys
import numpy as np
import matplotlib
matplotlib.use("Agg")          # headless-safe backend
import matplotlib.pyplot as plt
import matplotlib.animation as animation
from mpl_toolkits.mplot3d import Axes3D          # noqa: F401
from mpl_toolkits.mplot3d.art3d import Line3DCollection
from matplotlib.patches import FancyArrowPatch
from matplotlib.colors import to_rgba

from dna_renderer.fasta_parser  import parse_fasta, gc_profile
from dna_renderer.helix_geometry import (
    build_chromosome_helix,
    arrange_chromosomes_in_nucleus,
)
from dna_renderer.cell_simulation import CellAnimation


# ── palette ─────────────────────────────────────────────────────────────────
BG_COLOR       = "#0a0a14"
NUCLEUS_COLOR  = "#4488ff"
CELL_COLOR     = "#22cc88"
STRAND1_ALPHA  = 0.92
STRAND2_ALPHA  = 0.75
RUNG_ALPHA     = 0.35
NUCLEUS_ALPHA  = 0.12
CELL_ALPHA     = 0.10


# ── sphere helper ────────────────────────────────────────────────────────────
def _sphere_mesh(centre: np.ndarray, radius: float, n: int = 20):
    u = np.linspace(0, 2 * np.pi, n)
    v = np.linspace(0,     np.pi, n)
    x = centre[0] + radius * np.outer(np.cos(u), np.sin(v))
    y = centre[1] + radius * np.outer(np.sin(u), np.sin(v))
    z = centre[2] + radius * np.outer(np.ones(n), np.cos(v))
    return x, y, z


# ── main renderer ────────────────────────────────────────────────────────────
class DNARenderer:
    """
    Parameters
    ----------
    fasta_path     : path to FASTA / multi-FASTA file
    resolution     : bp per bead (lower = more detail, slower)
    max_beads      : cap beads per chromosome
    total_frames   : animation length
    fps            : frames per second
    output         : output file path  (.gif or .mp4)
                     None → interactive window (requires a display)
    colour_mode    : 'base' (nucleotide colours) or 'gc' (GC-content gradient)
    dpi            : figure DPI
    """

    def __init__(
        self,
        fasta_path: str,
        resolution:    int   = 50,
        max_beads:     int   = 600,
        total_frames:  int   = 180,
        fps:           int   = 24,
        output:        str | None = "dna_animation.gif",
        colour_mode:   str   = "gc",
        dpi:           int   = 120,
    ) -> None:
        self.fasta_path   = fasta_path
        self.resolution   = resolution
        self.max_beads    = max_beads
        self.total_frames = total_frames
        self.fps          = fps
        self.output       = output
        self.colour_mode  = colour_mode
        self.dpi          = dpi

        self._chromosomes: list[tuple[str, str]] = []
        self._helices:     list[dict]             = []
        self._offsets:     list[np.ndarray]       = []
        self._anim_ctrl:   CellAnimation | None   = None

        NUCLEUS_R = 12.0
        CELL_R    = 22.0
        self.NUCLEUS_R = NUCLEUS_R
        self.CELL_R    = CELL_R

    # ── build ────────────────────────────────────────────────────────────────
    def load(self) -> "DNARenderer":
        print(f"[dna_renderer] Parsing {self.fasta_path} …")
        self._chromosomes = parse_fasta(self.fasta_path)
        print(f"  → {len(self._chromosomes)} sequence(s) found:")
        for cid, seq in self._chromosomes:
            print(f"     {cid:30s}  {len(seq):,} bp")

        print("[dna_renderer] Building 3-D helix geometry …")
        for cid, seq in self._chromosomes:
            gc = gc_profile(seq, window=max(1, len(seq) // 200))
            h  = build_chromosome_helix(
                seq,
                resolution = self.resolution,
                max_beads  = self.max_beads,
                gc_profile = gc,
            )
            self._helices.append(h)

        self._offsets = arrange_chromosomes_in_nucleus(
            self._helices, nucleus_radius=self.NUCLEUS_R
        )

        self._anim_ctrl = CellAnimation(
            n_chromosomes   = len(self._chromosomes),
            total_frames    = self.total_frames,
            nucleus_radius  = self.NUCLEUS_R,
            cell_radius     = self.CELL_R,
            resting_offsets = np.array(self._offsets),
        )
        return self

    # ── render ───────────────────────────────────────────────────────────────
    def render(self) -> None:
        if not self._helices:
            self.load()

        fig = plt.figure(figsize=(10, 9), facecolor=BG_COLOR)
        ax  = fig.add_subplot(111, projection="3d", facecolor=BG_COLOR)
        self._style_axes(ax)

        # Legend patches
        from matplotlib.lines import Line2D
        legend_elements = [
            Line2D([0], [0], color=(0.96, 0.26, 0.21), lw=2, label="Adenine (A)"),
            Line2D([0], [0], color=(0.13, 0.59, 0.95), lw=2, label="Thymine (T)"),
            Line2D([0], [0], color=(0.30, 0.69, 0.31), lw=2, label="Guanine (G)"),
            Line2D([0], [0], color=(1.00, 0.76, 0.03), lw=2, label="Cytosine (C)"),
        ]
        if self.colour_mode == "gc":
            legend_elements = [
                Line2D([0], [0], color=(0.0, 0.0, 1.0), lw=2, label="Low GC"),
                Line2D([0], [0], color=(0.0, 1.0, 0.0), lw=2, label="Med GC"),
                Line2D([0], [0], color=(1.0, 0.0, 0.0), lw=2, label="High GC"),
            ]
        leg = ax.legend(
            handles=legend_elements, loc="upper left",
            framealpha=0.15, facecolor="#111122",
            labelcolor="white", fontsize=7,
        )

        title = ax.set_title("", color="white", fontsize=10, pad=6)

        # ── chromosome info text ─────────────────────────────────────────────
        info_lines = [
            f"{cid}: {len(seq):,} bp"
            for cid, seq in self._chromosomes
        ]
        ax.text2D(
            0.98, 0.98, "\n".join(info_lines),
            transform=ax.transAxes,
            ha="right", va="top",
            fontsize=6.5, color="#aaaacc",
            family="monospace",
        )

        def _update(frame: int):
            ax.cla()
            self._style_axes(ax)
            state = self._anim_ctrl.get_state(frame)

            title.set_text(
                f"3-D DNA  |  {len(self._chromosomes)} chromosomes  "
                f"|  {sum(len(s) for _, s in self._chromosomes):,} bp\n"
                f"{state.stage_label}"
            )

            # ── cell membrane ────────────────────────────────────────────────
            if state.cell_radius > 0.1:
                cx, cy, cz = _sphere_mesh(np.zeros(3), state.cell_radius, 24)
                ax.plot_surface(
                    cx, cy, cz,
                    color=CELL_COLOR, alpha=state.cell_alpha,
                    linewidth=0, antialiased=True,
                )
                # Equator ring
                theta = np.linspace(0, 2 * np.pi, 120)
                r_eq  = state.cell_radius
                if state.division_progress > 0.05:
                    r_eq *= (1.0 - 0.5 * state.division_progress)
                ax.plot(
                    r_eq * np.cos(theta),
                    r_eq * np.sin(theta),
                    np.zeros_like(theta),
                    color=CELL_COLOR, lw=0.8, alpha=0.5,
                )

            # ── daughter cell bulges during division ─────────────────────────
            dp = state.division_progress
            if dp > 0.2:
                t2 = (dp - 0.2) / 0.8
                offset = np.array([0, 0, self.NUCLEUS_R * 1.6 * t2])
                for sign in (+1, -1):
                    cx, cy, cz = _sphere_mesh(
                        sign * offset, self.CELL_R * 0.75 * t2, 20
                    )
                    ax.plot_surface(
                        cx, cy, cz,
                        color=CELL_COLOR,
                        alpha=state.cell_alpha * 0.9,
                        linewidth=0, antialiased=True,
                    )

            # ── nuclear envelope ─────────────────────────────────────────────
            if state.nucleus_radius > 0.1:
                nx, ny, nz = _sphere_mesh(np.zeros(3), state.nucleus_radius, 20)
                ax.plot_surface(
                    nx, ny, nz,
                    color=NUCLEUS_COLOR,
                    alpha=state.nucleus_alpha,
                    linewidth=0, antialiased=True,
                )

            # ── chromosomes ──────────────────────────────────────────────────
            for i, (h, offset_home) in enumerate(
                zip(self._helices, self._offsets)
            ):
                if i >= len(state.chr_translations):
                    break

                trans = state.chr_translations[i]
                rot   = state.chr_rotations[i]
                sc    = state.chr_scales[i]

                s1 = h["strand1"] * sc
                s2 = h["strand2"] * sc

                # Apply rotation around Y axis
                if abs(rot) > 0.5:
                    angle = np.deg2rad(rot)
                    Ry = np.array([
                        [ np.cos(angle), 0, np.sin(angle)],
                        [ 0,             1, 0            ],
                        [-np.sin(angle), 0, np.cos(angle)],
                    ])
                    s1 = s1 @ Ry.T
                    s2 = s2 @ Ry.T

                # Centre the helix at origin before translating
                centre = (s1.mean(axis=0) + s2.mean(axis=0)) / 2
                s1 = s1 - centre + trans
                s2 = s2 - centre + trans

                # Choose colour array
                if self.colour_mode == "gc":
                    c1 = h["gc_colors"]
                    c2 = h["gc_colors"]
                else:
                    c1 = h["colors1"]
                    c2 = h["colors2"]

                # Draw strand 1
                self._draw_strand(ax, s1, c1, STRAND1_ALPHA)
                # Draw strand 2
                self._draw_strand(ax, s2, c2, STRAND2_ALPHA)
                # Draw rungs
                for pt1_orig, pt2_orig in h["rungs"]:
                    pt1 = pt1_orig * sc
                    pt2 = pt2_orig * sc
                    if abs(rot) > 0.5:
                        pt1 = pt1 @ Ry.T
                        pt2 = pt2 @ Ry.T
                    pt1 = pt1 - centre + trans
                    pt2 = pt2 - centre + trans
                    ax.plot(
                        [pt1[0], pt2[0]],
                        [pt1[1], pt2[1]],
                        [pt1[2], pt2[2]],
                        color="white", lw=0.4, alpha=RUNG_ALPHA,
                    )

                # Chromosome label
                cid = self._chromosomes[i][0]
                mid = (s1[len(s1) // 2] + s2[len(s2) // 2]) / 2
                ax.text(
                    mid[0], mid[1], mid[2] + 1.2,
                    cid.replace("CHR_", "Chr "),
                    color="white", fontsize=5.5, ha="center",
                    alpha=min(1.0, sc),
                )

            ax.set_xlim(-self.CELL_R * 1.1, self.CELL_R * 1.1)
            ax.set_ylim(-self.CELL_R * 1.1, self.CELL_R * 1.1)
            ax.set_zlim(-self.CELL_R * 1.1, self.CELL_R * 1.1)

            # Slow camera rotation
            ax.view_init(elev=20 + 10 * np.sin(frame * 0.04),
                         azim=frame * 1.2)

            return []

        print(f"[dna_renderer] Rendering {self.total_frames} frames …")
        ani = animation.FuncAnimation(
            fig, _update, frames=self.total_frames,
            interval=1000 // self.fps, blit=False,
        )

        if self.output:
            ext = self.output.rsplit(".", 1)[-1].lower()
            if ext == "mp4":
                writer = animation.FFMpegWriter(fps=self.fps, bitrate=1800)
            else:
                writer = animation.PillowWriter(fps=self.fps)
            print(f"[dna_renderer] Saving → {self.output}")
            ani.save(self.output, writer=writer, dpi=self.dpi)
            print(f"[dna_renderer] Done!  Output: {self.output}")
        else:
            plt.show()

        plt.close(fig)

    # ── helpers ──────────────────────────────────────────────────────────────
    @staticmethod
    def _style_axes(ax) -> None:
        ax.set_facecolor(BG_COLOR)
        for pane in (ax.xaxis.pane, ax.yaxis.pane, ax.zaxis.pane):
            pane.fill  = False
            pane.set_edgecolor("#1a1a2e")
        ax.tick_params(colors="#333355", labelsize=0)
        ax.set_xlabel("x", color="#222244", fontsize=6)
        ax.set_ylabel("y", color="#222244", fontsize=6)
        ax.set_zlabel("z", color="#222244", fontsize=6)
        for spine in ax.spines.values():
            spine.set_visible(False)

    @staticmethod
    def _draw_strand(ax, pts: np.ndarray, colors: np.ndarray, alpha: float) -> None:
        """Draw a strand as a sequence of coloured line segments."""
        n = len(pts)
        if n < 2:
            return
        segs = [
            [pts[i].tolist(), pts[i + 1].tolist()]
            for i in range(n - 1)
        ]
        rgba_colors = np.zeros((n - 1, 4))
        rgba_colors[:, :3] = colors[:-1]
        rgba_colors[:, 3] = alpha
        lc = Line3DCollection(segs, colors=rgba_colors, linewidths=1.4)
        ax.add_collection3d(lc)

        # Backbone dots at each bead
        ax.scatter(
            pts[:, 0], pts[:, 1], pts[:, 2],
            c=colors, s=4, alpha=alpha * 0.7,
            depthshade=True, edgecolors="none",
        )
