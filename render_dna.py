#!/usr/bin/env python3
"""
render_dna.py — 3-D DNA renderer with cell-formation animation
==============================================================

Usage
-----
    python render_dna.py [FASTA_FILE] [OPTIONS]

Examples
--------
    # Default: render the bundled example FASTA, save as GIF
    python render_dna.py

    # Custom file, save as MP4 (requires ffmpeg)
    python render_dna.py my_genome.fasta --output my_render.mp4

    # Higher quality, more frames
    python render_dna.py genome.fasta --frames 300 --resolution 30 --dpi 160

    # Colour by nucleotide type instead of GC content
    python render_dna.py genome.fasta --colour base

    # Interactive window (requires a graphical display)
    python render_dna.py genome.fasta --interactive

pyTADbit note
-------------
    pyTADbit (https://3dgenomes.github.io/TADbit/) specialises in modelling
    3-D genome structure from Hi-C contact maps.  When installed, it can be
    used to compute TAD boundaries, perform IMP-based 3-D modelling, and
    export models for visualisation in Chimera / PyMOL.

    This script implements the same mathematical helix model (B-DNA
    parametric double helix + chromatin coarse-graining) independently of
    pyTADbit so it works with FASTA-only input.  If you have Hi-C data and
    pyTADbit installed, replace `build_chromosome_helix` with
    `pytadbit.modelling` output coordinates and the cell-animation stage
    will still work correctly.
"""

import argparse
import sys
import os


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="render_dna.py",
        description="3-D DNA double-helix renderer with cell-formation animation",
    )
    parser.add_argument(
        "fasta",
        nargs="?",
        default="attached_assets/Vitisneuro_Stable_1778423456321.fasta",
        help="Path to FASTA or multi-FASTA file (default: bundled example)",
    )
    parser.add_argument(
        "--output", "-o",
        default="dna_animation.gif",
        help="Output file path (.gif or .mp4).  Use 'none' for interactive mode.",
    )
    parser.add_argument(
        "--frames", "-f",
        type=int, default=180,
        help="Total animation frames (default: 180)",
    )
    parser.add_argument(
        "--fps",
        type=int, default=24,
        help="Frames per second (default: 24)",
    )
    parser.add_argument(
        "--resolution", "-r",
        type=int, default=50,
        help="Base-pairs per bead — lower = more detail, slower (default: 50)",
    )
    parser.add_argument(
        "--max-beads",
        type=int, default=600,
        help="Max beads per chromosome (default: 600)",
    )
    parser.add_argument(
        "--colour", "-c",
        choices=["gc", "base"],
        default="gc",
        help="Colour mode: 'gc' = GC-content gradient, 'base' = nucleotide type (default: gc)",
    )
    parser.add_argument(
        "--dpi",
        type=int, default=120,
        help="Output DPI (default: 120)",
    )
    parser.add_argument(
        "--interactive",
        action="store_true",
        help="Open interactive matplotlib window instead of saving a file",
    )

    args = parser.parse_args()

    if not os.path.isfile(args.fasta):
        print(f"ERROR: FASTA file not found: {args.fasta}", file=sys.stderr)
        sys.exit(1)

    output = None if args.interactive else args.output
    if isinstance(output, str) and output.lower() == "none":
        output = None

    from dna_renderer.renderer import DNARenderer

    renderer = DNARenderer(
        fasta_path    = args.fasta,
        resolution    = args.resolution,
        max_beads     = args.max_beads,
        total_frames  = args.frames,
        fps           = args.fps,
        output        = output,
        colour_mode   = args.colour,
        dpi           = args.dpi,
    )
    renderer.load()
    renderer.render()


if __name__ == "__main__":
    main()
