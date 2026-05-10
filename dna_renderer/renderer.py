"""
Core 3D renderer — visualizador de DNA com marcações, sem simulação celular.

Exibe todas as hélices duplas lado a lado, rotacionando a câmera,
com labels de cromossomo, anotações de GC e legenda de bases.
"""
from __future__ import annotations

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.animation as animation
from matplotlib.lines import Line2D
from mpl_toolkits.mplot3d import Axes3D          # noqa: F401
from mpl_toolkits.mplot3d.art3d import Line3DCollection

from dna_renderer.fasta_parser  import parse_fasta, gc_profile, BASE_COLORS
from dna_renderer.helix_geometry import build_chromosome_helix


# ── Palette ──────────────────────────────────────────────────────────────────
BG_COLOR      = "#080812"
AXIS_COLOR    = "#1a1a30"
LABEL_COLOR   = "#e0e0ff"
STRAND1_ALPHA = 0.95
STRAND2_ALPHA = 0.75
RUNG_ALPHA    = 0.30
MARKER_ALPHA  = 0.85

# Spacing between chromosomes in the layout
CHR_GAP = 6.0       # units between adjacent chromosomes (x-axis)
CHR_SCALE = 1.0     # visual scale of each helix


# ── helpers ───────────────────────────────────────────────────────────────────
def _draw_strand(ax, pts: np.ndarray, colors: np.ndarray, alpha: float,
                 lw: float = 1.6) -> None:
    n = len(pts)
    if n < 2:
        return
    segs = [[pts[i].tolist(), pts[i + 1].tolist()] for i in range(n - 1)]
    rgba = np.zeros((n - 1, 4))
    rgba[:, :3] = colors[:-1]
    rgba[:, 3]  = alpha
    ax.add_collection3d(Line3DCollection(segs, colors=rgba, linewidths=lw))
    ax.scatter(pts[:, 0], pts[:, 1], pts[:, 2],
               c=colors, s=5, alpha=alpha * 0.65,
               depthshade=True, edgecolors="none")


def _gc_annotation_bar(ax, x_center: float, gc_arr: np.ndarray,
                        z_min: float, z_max: float) -> None:
    """Draw a thin GC-content bar beside the helix as a colour strip."""
    n    = len(gc_arr)
    z_pts = np.linspace(z_min, z_max, n)
    x_bar = x_center + 3.2

    for i in range(n - 1):
        gc = float(gc_arr[i])
        color = _gc_color(gc)
        ax.plot([x_bar, x_bar], [0, 0], [z_pts[i], z_pts[i + 1]],
                color=color, lw=4, alpha=0.80, solid_capstyle="butt")


def _gc_color(gc: float) -> tuple:
    gc = float(np.clip(gc, 0, 1))
    if gc < 0.33:
        t = gc / 0.33
        return (0.1, t * 0.6 + 0.2, 1.0 - t * 0.4)
    elif gc < 0.66:
        t = (gc - 0.33) / 0.33
        return (t * 0.8, 1.0, (1 - t) * 0.6)
    else:
        t = (gc - 0.66) / 0.34
        return (0.8 + t * 0.2, 1.0 - t, 0.0)


def _style_axes(ax, lim: float) -> None:
    ax.set_facecolor(BG_COLOR)
    for pane in (ax.xaxis.pane, ax.yaxis.pane, ax.zaxis.pane):
        pane.fill = False
        pane.set_edgecolor(AXIS_COLOR)
    ax.tick_params(colors=AXIS_COLOR, labelsize=0)
    ax.set_xlabel(""); ax.set_ylabel(""); ax.set_zlabel("")
    for s in ax.spines.values():
        s.set_visible(False)
    ax.set_xlim(-lim, lim)
    ax.set_ylim(-lim, lim)
    ax.set_zlim(-lim * 0.6, lim * 0.6)


# ── main renderer ─────────────────────────────────────────────────────────────
class DNARenderer:
    """
    Parameters
    ----------
    fasta_path    : FASTA / multi-FASTA input
    resolution    : bp per bead
    max_beads     : cap per chromosome
    total_frames  : animation length
    fps           : frames per second
    output        : output path (.gif / .mp4 / None = interactive)
    colour_mode   : 'gc' or 'base'
    dpi           : output DPI
    """

    def __init__(
        self,
        fasta_path:   str,
        resolution:   int         = 50,
        max_beads:    int         = 600,
        total_frames: int         = 180,
        fps:          int         = 24,
        output:       str | None  = "dna_animation.gif",
        colour_mode:  str         = "gc",
        dpi:          int         = 120,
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
        self._gc_profiles: list[list[float]]      = []
        self._x_offsets:   list[float]            = []

    # ── load ─────────────────────────────────────────────────────────────────
    def load(self) -> "DNARenderer":
        print(f"[dna_renderer] Parsing {self.fasta_path} …")
        self._chromosomes = parse_fasta(self.fasta_path)
        print(f"  → {len(self._chromosomes)} sequência(s):")
        for cid, seq in self._chromosomes:
            print(f"     {cid:30s}  {len(seq):,} pb")

        print("[dna_renderer] Construindo geometria 3-D …")
        for cid, seq in self._chromosomes:
            gc = gc_profile(seq, window=max(1, len(seq) // 120))
            h  = build_chromosome_helix(
                seq,
                resolution = self.resolution,
                max_beads  = self.max_beads,
                gc_profile = gc,
            )
            self._helices.append(h)
            self._gc_profiles.append(gc)

        # Layout: chromosomes side by side along X
        n = len(self._helices)
        total_w = (n - 1) * CHR_GAP
        self._x_offsets = [
            -total_w / 2 + i * CHR_GAP for i in range(n)
        ]
        return self

    # ── render ────────────────────────────────────────────────────────────────
    def render(self) -> None:
        if not self._helices:
            self.load()

        n_chr = len(self._chromosomes)
        half_w = (n_chr - 1) * CHR_GAP / 2 + 5.0

        fig = plt.figure(figsize=(max(10, n_chr * 3.2), 9), facecolor=BG_COLOR)
        ax  = fig.add_subplot(111, projection="3d", facecolor=BG_COLOR)
        _style_axes(ax, half_w)

        # ── legend ───────────────────────────────────────────────────────────
        if self.colour_mode == "gc":
            legend_handles = [
                Line2D([0], [0], color=_gc_color(0.10), lw=3, label="GC baixo (<33%)"),
                Line2D([0], [0], color=_gc_color(0.50), lw=3, label="GC médio (33-66%)"),
                Line2D([0], [0], color=_gc_color(0.90), lw=3, label="GC alto (>66%)"),
                Line2D([0], [0], color="white",          lw=1, alpha=0.4, label="Pares de base"),
                Line2D([0], [0], color="#888888",         lw=4, label="Barra GC  →"),
            ]
        else:
            legend_handles = [
                Line2D([0], [0], color=BASE_COLORS["A"], lw=3, label="Adenina (A)"),
                Line2D([0], [0], color=BASE_COLORS["T"], lw=3, label="Timina (T)"),
                Line2D([0], [0], color=BASE_COLORS["G"], lw=3, label="Guanina (G)"),
                Line2D([0], [0], color=BASE_COLORS["C"], lw=3, label="Citosina (C)"),
                Line2D([0], [0], color="white",          lw=1, alpha=0.4, label="Pares de base"),
            ]
        ax.legend(
            handles=legend_handles,
            loc="upper left", framealpha=0.20,
            facecolor="#0d0d22", labelcolor=LABEL_COLOR,
            fontsize=8, title="Legenda", title_fontsize=8,
        )

        # ── static info text (chromosome table) ──────────────────────────────
        info_lines = [
            f"{'Cromossomo':<22}  {'Pares de base':>13}  {'%GC':>6}",
            "─" * 44,
        ]
        for cid, seq in self._chromosomes:
            gc_mean = sum(1 for b in seq if b in "GC") / max(len(seq), 1) * 100
            info_lines.append(f"{cid:<22}  {len(seq):>13,}  {gc_mean:>5.1f}%")

        ax.text2D(
            0.99, 0.99, "\n".join(info_lines),
            transform=ax.transAxes,
            ha="right", va="top",
            fontsize=6.2, color="#99aacc",
            family="monospace",
            bbox=dict(boxstyle="round,pad=0.4", facecolor="#0a0a1a",
                      edgecolor="#222244", alpha=0.75),
        )

        # ── pre-render chromosome geometry into the axes (static) ────────────
        # We'll draw static geometry once, then animate only the camera.
        # This is much faster than redrawing every frame.

        z_extents: list[tuple[float, float]] = []

        for i, (h, x_off) in enumerate(zip(self._helices, self._x_offsets)):
            s1 = h["strand1"].copy()
            s2 = h["strand2"].copy()

            # Center vertically; translate to X offset
            ctr_z = (s1[:, 2].mean() + s2[:, 2].mean()) / 2
            s1[:, 2] -= ctr_z;  s2[:, 2] -= ctr_z
            s1[:, 0] += x_off;  s2[:, 0] += x_off

            z_min = min(s1[:, 2].min(), s2[:, 2].min())
            z_max = max(s1[:, 2].max(), s2[:, 2].max())
            z_extents.append((z_min, z_max))

            c = h["gc_colors"] if self.colour_mode == "gc" else h["colors1"]
            c2 = h["gc_colors"] if self.colour_mode == "gc" else h["colors2"]

            _draw_strand(ax, s1, c,  STRAND1_ALPHA, lw=1.8)
            _draw_strand(ax, s2, c2, STRAND2_ALPHA, lw=1.4)

            # Base-pair rungs
            for p1_orig, p2_orig in h["rungs"]:
                p1 = p1_orig.copy(); p2 = p2_orig.copy()
                p1[2] -= ctr_z;  p2[2] -= ctr_z
                p1[0] += x_off;  p2[0] += x_off
                ax.plot([p1[0], p2[0]], [p1[1], p2[1]], [p1[2], p2[2]],
                        color="white", lw=0.45, alpha=RUNG_ALPHA)

            # GC annotation bar
            if self._gc_profiles:
                gc_arr = np.array(self._gc_profiles[i])
                _gc_annotation_bar(ax, x_off, gc_arr, z_min, z_max)

            # Chromosome label (above helix)
            cid = self._chromosomes[i][0]
            short = cid.replace("CHR_", "Chr ")
            ax.text(x_off, 0, z_max + 0.8, short,
                    color=LABEL_COLOR, fontsize=7, ha="center",
                    fontweight="bold", alpha=0.95)

            # GC bar label
            ax.text(x_off + 3.4, 0, z_max + 0.8, "GC%",
                    color="#8899cc", fontsize=5.5, ha="center", alpha=0.7)

            # bp scale bar at bottom
            total_bp = self._chromosomes[i][1]
            ax.text(x_off, 0, z_min - 1.0,
                    f"{len(total_bp):,} pb",
                    color="#6677aa", fontsize=5.5, ha="center", alpha=0.8)

            # GC tick marks (0%, 50%, 100%)
            for pct, label in [(0.0, "0%"), (0.5, "50%"), (1.0, "100%")]:
                z_tick = z_min + pct * (z_max - z_min)
                ax.plot([x_off + 3.0, x_off + 3.6], [0, 0],
                        [z_tick, z_tick], color="#555577", lw=0.8, alpha=0.7)
                ax.text(x_off + 3.8, 0, z_tick, label,
                        color="#6677aa", fontsize=4.5, va="center", alpha=0.7)

        # ── title ─────────────────────────────────────────────────────────────
        total_bp = sum(len(s) for _, s in self._chromosomes)
        ax.set_title(
            f"Visualizador 3-D de DNA  |  {n_chr} cromossomos  |  "
            f"{total_bp:,} pb totais",
            color=LABEL_COLOR, fontsize=10, pad=10,
        )

        # ── animate (camera rotation only) ────────────────────────────────────
        def _update(frame: int):
            elev = 18 + 10 * np.sin(frame * 0.035)
            azim = frame * 1.5
            ax.view_init(elev=elev, azim=azim)
            return []

        print(f"[dna_renderer] Animando {self.total_frames} frames (rotação de câmera) …")
        ani = animation.FuncAnimation(
            fig, _update,
            frames=self.total_frames,
            interval=1000 // self.fps,
            blit=False,
        )

        if self.output:
            ext = self.output.rsplit(".", 1)[-1].lower()
            writer = (
                animation.FFMpegWriter(fps=self.fps, bitrate=2200)
                if ext == "mp4"
                else animation.PillowWriter(fps=self.fps)
            )
            print(f"[dna_renderer] Salvando → {self.output}")
            ani.save(self.output, writer=writer, dpi=self.dpi)
            print(f"[dna_renderer] Concluído! Arquivo: {self.output}")
        else:
            matplotlib.use("TkAgg")
            plt.show()

        plt.close(fig)
