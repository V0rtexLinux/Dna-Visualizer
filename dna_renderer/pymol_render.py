"""
PyMOL CGO renderer for the B-DNA visualizer.

Uses Compiled Graphical Objects (cylinders + spheres) so the helix looks like
a proper molecular model — the same style as PyMOL's built-in DNA cartoon but
with full control over colour and geometry.

Colour schemes
--------------
  gc    — blue (low GC) → green (mid) → red (high GC)
  base  — A=red  T=blue  G=green  C=amber
  chain — each chromosome gets a distinct solid colour
"""
from __future__ import annotations

import io
import os
import math
import numpy as np
from PIL import Image

os.environ.setdefault("PYMOL_QUIET", "1")

import pymol2
from pymol.cgo import (
    BEGIN, END, LINES, CYLINDER, SPHERE, COLOR,
    VERTEX, LINEWIDTH, SAUSAGE,
)

# ── colour helpers ─────────────────────────────────────────────────────────────
BASE_RGB = {
    "A": (0.95, 0.25, 0.20),
    "T": (0.15, 0.55, 0.97),
    "G": (0.20, 0.75, 0.30),
    "C": (1.00, 0.75, 0.05),
    "N": (0.55, 0.55, 0.55),
}

CHAIN_PALETTE = [
    (0.22, 0.60, 1.00),  # blue
    (0.15, 0.85, 0.55),  # teal
    (1.00, 0.45, 0.20),  # orange
    (0.85, 0.25, 0.75),  # violet
    (0.95, 0.85, 0.20),  # yellow
    (0.45, 0.90, 0.90),  # cyan
    (1.00, 0.35, 0.50),  # pink
]


def _gc_rgb(gc: float) -> tuple[float, float, float]:
    gc = float(np.clip(gc, 0, 1))
    if gc < 0.33:
        t = gc / 0.33
        return (0.08, 0.18 + t * 0.60, 1.00 - t * 0.50)
    elif gc < 0.66:
        t = (gc - 0.33) / 0.33
        return (t * 0.75, 0.78 + t * 0.22, 0.50 - t * 0.50)
    else:
        t = (gc - 0.66) / 0.34
        return (0.75 + t * 0.25, 1.00 - t * 0.90, 0.00)


def _node_color(
    i: int,
    gc: float,
    dom_base: str,
    colour_mode: str,
    chr_idx: int,
) -> tuple[float, float, float]:
    if colour_mode == "gc":
        return _gc_rgb(gc)
    elif colour_mode == "base":
        return BASE_RGB.get(dom_base, BASE_RGB["N"])
    else:  # chain
        return CHAIN_PALETTE[chr_idx % len(CHAIN_PALETTE)]


# ── CGO assembly ───────────────────────────────────────────────────────────────
def _build_cgo(
    chr_obj,        # BDNAChromosome
    chr_idx: int,
    colour_mode: str,
    tube_r: float   = 1.8,   # backbone tube radius (Å)
    sphere_r: float = 2.2,   # phosphate sphere radius
    rung_r: float   = 0.45,  # base-pair rung radius
    rung_every: int = 4,     # draw a rung every N nodes
) -> list:
    """Build the CGO list for one chromosome."""
    s1 = chr_obj.strand1
    s2 = chr_obj.strand2
    gc = chr_obj.gc_values
    db = chr_obj.dom_base
    n  = len(s1)
    cgo: list = []

    def col(i: int) -> tuple:
        return _node_color(i, gc[i], db[i], colour_mode, chr_idx)

    # ── strand 1 backbone cylinders + spheres ─────────────────────────────────
    for i in range(n - 1):
        c0 = col(i); c1 = col(i + 1)
        p0 = s1[i];  p1 = s1[i + 1]
        cgo += [
            CYLINDER,
            p0[0], p0[1], p0[2],
            p1[0], p1[1], p1[2],
            tube_r,
            *c0, *c1,
        ]

    for i in range(n):
        c = col(i); p = s1[i]
        cgo += [COLOR, *c, SPHERE, p[0], p[1], p[2], sphere_r]

    # ── strand 2 backbone cylinders + spheres (slightly darker) ──────────────
    def col2(i: int) -> tuple:
        r, g, b = col(i)
        return (r * 0.72, g * 0.72, b * 0.72)

    for i in range(n - 1):
        c0 = col2(i); c1 = col2(i + 1)
        p0 = s2[i];   p1 = s2[i + 1]
        cgo += [
            CYLINDER,
            p0[0], p0[1], p0[2],
            p1[0], p1[1], p1[2],
            tube_r,
            *c0, *c1,
        ]

    for i in range(n):
        c = col2(i); p = s2[i]
        cgo += [COLOR, *c, SPHERE, p[0], p[1], p[2], sphere_r * 0.85]

    # ── base-pair rungs ────────────────────────────────────────────────────────
    rung_white = (0.95, 0.95, 0.95)
    for i in range(0, n, rung_every):
        p1 = s1[i]; p2 = s2[i]
        cgo += [
            CYLINDER,
            p1[0], p1[1], p1[2],
            p2[0], p2[1], p2[2],
            rung_r,
            *rung_white, *rung_white,
        ]

    return cgo


# ── labels helper (PyMOL pseudoatom labels) ───────────────────────────────────
def _add_label(pm, obj_name: str, position: np.ndarray, text: str) -> None:
    x, y, z = position.tolist()
    pm.cmd.pseudoatom(obj_name, pos=[x, y, z], label=text)
    pm.cmd.set("label_color",  "white",     obj_name)
    pm.cmd.set("label_size",   -0.8,         obj_name)   # font-size in Å
    pm.cmd.set("label_font_id", 7,           obj_name)   # bold
    pm.cmd.hide("everything", obj_name)
    pm.cmd.show("label",      obj_name)


# ── main renderer ──────────────────────────────────────────────────────────────
class PyMOLRenderer:
    """
    Renders a list of BDNAChromosome objects using PyMOL CGO.

    Parameters
    ----------
    chromosomes   : list of built BDNAChromosome objects
    fasta_records : original (id, seq) list (for statistics)
    colour_mode   : 'gc' | 'base' | 'chain'
    total_frames  : number of animation frames (full 360° rotation)
    fps           : frames per second of output GIF
    output        : output file path (.gif)
    width / height: render resolution
    """

    def __init__(
        self,
        chromosomes,
        fasta_records,
        colour_mode:   str = "gc",
        total_frames:  int = 48,
        fps:           int = 12,
        output:        str = "dna_animation.gif",
        width:         int = 1280,
        height:        int = 800,
    ) -> None:
        self.chromosomes  = chromosomes
        self.fasta_records = fasta_records
        self.colour_mode  = colour_mode
        self.total_frames = total_frames
        self.fps          = fps
        self.output       = output
        self.width        = width
        self.height       = height

    # ── render ────────────────────────────────────────────────────────────────
    def render(self) -> None:
        print("[pymol_render] Iniciando PyMOL headless …")
        imgs: list[Image.Image] = []

        with pymol2.PyMOL() as pm:
            self._setup(pm)
            self._load_geometry(pm)
            self._setup_view(pm)

            import tempfile, pathlib
            tmp_dir = pathlib.Path(tempfile.mkdtemp(prefix="dna_frames_"))
            step = 360.0 / self.total_frames

            print(f"[pymol_render] Renderizando {self.total_frames} frames …")
            for fi in range(self.total_frames):
                pm.cmd.turn("y", step)
                frame_path = str(tmp_dir / f"frame_{fi:04d}.png")
                pm.cmd.png(
                    frame_path,
                    width  = self.width,
                    height = self.height,
                    dpi    = 96,
                    ray    = 0,
                    quiet  = 1,
                )
                imgs.append(Image.open(frame_path).copy())
                if fi % 12 == 0:
                    print(f"  frame {fi + 1}/{self.total_frames}")

        print("[pymol_render] Montando GIF …")
        imgs[0].save(
            self.output,
            save_all=True,
            append_images=imgs[1:],
            optimize=False,
            duration=int(1000 / self.fps),
            loop=0,
        )
        print(f"[pymol_render] Salvo → {self.output}")

    def render_preview(self, path: str = "dna_preview.png") -> None:
        """Render a single high-quality frame."""
        print("[pymol_render] Gerando preview estático …")
        with pymol2.PyMOL() as pm:
            self._setup(pm)
            self._load_geometry(pm)
            self._setup_view(pm)
            pm.cmd.turn("x", -10)
            pm.cmd.turn("y", 30)
            pm.cmd.png(
                path,
                width  = self.width,
                height = self.height,
                dpi    = 150,
                ray    = 1,   # ray-trace the preview
                quiet  = 1,
            )
        print(f"[pymol_render] Preview → {path}")

    # ── internal ──────────────────────────────────────────────────────────────
    def _setup(self, pm) -> None:
        pm.cmd.bg_color("0x080812")
        pm.cmd.set("ray_opaque_background", 0)
        pm.cmd.set("ambient",  0.30)
        pm.cmd.set("specular", 0.60)
        pm.cmd.set("shininess", 80)
        pm.cmd.set("depth_cue", 1)
        pm.cmd.set("fog",       0.35)
        pm.cmd.set("antialias", 2)
        pm.cmd.set("hash_max",  300)

    def _load_geometry(self, pm) -> None:
        all_chr_names: list[str] = []

        for idx, (chr_obj, (seq_id, seq)) in enumerate(
            zip(self.chromosomes, self.fasta_records)
        ):
            obj_name = f"chr{idx + 1}"
            cgo = _build_cgo(chr_obj, idx, self.colour_mode)
            pm.cmd.load_cgo(cgo, obj_name)
            all_chr_names.append(obj_name)

            # ── chromosome label above the top of the helix ──────────────────
            top = chr_obj.strand1.max(axis=0)
            label_pos = np.array([
                (chr_obj.strand1[:, 0].mean() + chr_obj.strand2[:, 0].mean()) / 2,
                top[1] + 18,
                (chr_obj.strand1[:, 2].mean() + chr_obj.strand2[:, 2].mean()) / 2,
            ])
            short = seq_id.replace("CHR_", "Chr ")
            _add_label(pm, f"lbl_name_{idx}", label_pos, short)

            # GC info below
            gc_mean = sum(1 for b in seq if b in "GC") / max(len(seq), 1) * 100
            bot = chr_obj.strand1.min(axis=0)
            bot_pos = np.array([label_pos[0], bot[1] - 22, label_pos[2]])
            _add_label(
                pm, f"lbl_info_{idx}", bot_pos,
                f"{len(seq):,} pb  |  GC {gc_mean:.1f}%",
            )

            # ── GC colour scale bar (thin vertical line of spheres) ───────────
            bar_cgo: list = []
            n_ticks = 20
            s1_x_mean = float(chr_obj.strand1[:, 0].mean())
            bar_x = s1_x_mean + 18.0
            bar_z = float((chr_obj.strand1[:, 2].mean() + chr_obj.strand2[:, 2].mean()) / 2)
            y_min = float(chr_obj.strand1[:, 1].min())
            y_max = float(chr_obj.strand1[:, 1].max())
            for ti in range(n_ticks):
                gc_frac = ti / max(n_ticks - 1, 1)
                col = _gc_rgb(gc_frac)
                y_pos = y_min + (y_max - y_min) * ti / max(n_ticks - 1, 1)
                bar_cgo += [COLOR, *col,
                            SPHERE, bar_x, y_pos, bar_z, 2.0]
                if ti < n_ticks - 1:
                    y_next = y_min + (y_max - y_min) * (ti + 1) / max(n_ticks - 1, 1)
                    nc = _gc_rgb((ti + 1) / max(n_ticks - 1, 1))
                    bar_cgo += [CYLINDER,
                                bar_x, y_pos,  bar_z,
                                bar_x, y_next, bar_z,
                                1.2, *col, *nc]
            bar_name = f"gc_bar_{idx}"
            pm.cmd.load_cgo(bar_cgo, bar_name)

            # Tick labels 0 / 50 / 100 %
            for pct, lbl in [(0, "0%"), (0.5, "50%"), (1.0, "100%")]:
                y_tick = y_min + (y_max - y_min) * pct
                _add_label(
                    pm, f"lbl_gc_{idx}_{int(pct*100)}",
                    np.array([bar_x + 8, y_tick, bar_z]),
                    lbl,
                )

        pm.cmd.group("dna_helices",  " ".join(all_chr_names))

    def _setup_view(self, pm) -> None:
        pm.cmd.zoom("all", complete=1)
        pm.cmd.orient()
        # Tilt the view slightly for a nicer angle
        pm.cmd.turn("x", -20)
        pm.cmd.turn("y", -20)
