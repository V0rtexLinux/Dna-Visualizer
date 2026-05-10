"""
renderer.py — thin façade that wires fasta_parser → bdna_builder → pymol_render.
"""
from __future__ import annotations
from dna_renderer.fasta_parser  import parse_fasta
from dna_renderer.bdna_builder  import build_chromosomes
from dna_renderer.pymol_render  import PyMOLRenderer


class DNARenderer:
    def __init__(
        self,
        fasta_path:   str,
        resolution:   int        = 300,
        max_beads:    int        = 250,
        total_frames: int        = 48,
        fps:          int        = 12,
        output:       str | None = "dna_animation.gif",
        colour_mode:  str        = "gc",
        dpi:          int        = 120,
        width:        int        = 1280,
        height:       int        = 800,
    ) -> None:
        self.fasta_path   = fasta_path
        self.resolution   = resolution
        self.max_beads    = max_beads
        self.total_frames = total_frames
        self.fps          = fps
        self.output       = output
        self.colour_mode  = colour_mode
        self.dpi          = dpi
        self.width        = width
        self.height       = height
        self._records     = []
        self._chromosomes = []

    def load(self) -> "DNARenderer":
        print(f"[dna_renderer] Parsing {self.fasta_path} …")
        self._records = parse_fasta(self.fasta_path)
        print(f"  → {len(self._records)} sequência(s):")
        for cid, seq in self._records:
            print(f"     {cid:30s}  {len(seq):,} pb")

        print("[dna_renderer] Construindo modelo B-DNA sequência-dependente …")
        self._chromosomes = build_chromosomes(
            self._records,
            grain     = self.resolution,
            max_nodes = self.max_beads,
        )
        for c in self._chromosomes:
            print(f"     {c.seq_id:30s}  {c.n_nodes} nós")
        return self

    def render(self) -> None:
        if not self._chromosomes:
            self.load()
        r = PyMOLRenderer(
            chromosomes   = self._chromosomes,
            fasta_records = self._records,
            colour_mode   = self.colour_mode,
            total_frames  = self.total_frames,
            fps           = self.fps,
            output        = self.output or "dna_animation.gif",
            width         = self.width,
            height        = self.height,
        )
        r.render_preview("dna_preview.png")
        if self.output:
            r.render()
