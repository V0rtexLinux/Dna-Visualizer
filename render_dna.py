#!/usr/bin/env python3
"""
render_dna.py — 3-D DNA visualizer powered by PyMOL
=====================================================

Reads any FASTA / multi-FASTA file and builds a sequence-dependent B-DNA
model (dinucleotide step parameters from Olson et al. 1998) rendered with
PyMOL CGO (cylinders + spheres), then exports a rotating GIF or MP4.

Usage
-----
    python render_dna.py [FASTA] [OPTIONS]

Examples
--------
    python render_dna.py
    python render_dna.py genome.fasta --output render.gif
    python render_dna.py genome.fasta --colour base --frames 60
    python render_dna.py genome.fasta --width 1920 --height 1080
"""
import argparse, sys, os


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="render_dna.py",
        description="3-D DNA visualizer (PyMOL CGO + sequence-dependent B-DNA geometry)",
    )
    parser.add_argument(
        "fasta", nargs="?",
        default="attached_assets/Vitisneuro_Stable_1778423456321.fasta",
        help="FASTA / multi-FASTA input (default: bundled example)",
    )
    parser.add_argument("--output",  "-o", default="dna_animation.gif",
                        help="Output .gif or .mp4  (default: dna_animation.gif)")
    parser.add_argument("--frames",  "-f", type=int, default=48,
                        help="Animation frames (default: 48)")
    parser.add_argument("--fps",           type=int, default=12,
                        help="Frames per second (default: 12)")
    parser.add_argument("--resolution","-r",type=int, default=300,
                        help="bp per model node / bead (default: 300)")
    parser.add_argument("--max-beads",     type=int, default=250,
                        help="Max nodes per chromosome (default: 250)")
    parser.add_argument("--colour",  "-c", choices=["gc","base","chain"],
                        default="gc",
                        help="Colour mode: gc | base | chain  (default: gc)")
    parser.add_argument("--width",         type=int, default=1280,
                        help="Render width px (default: 1280)")
    parser.add_argument("--height",        type=int, default=800,
                        help="Render height px (default: 800)")
    parser.add_argument("--preview-only",  action="store_true",
                        help="Render only dna_preview.png, skip animation")

    args = parser.parse_args()

    if not os.path.isfile(args.fasta):
        print(f"ERRO: arquivo FASTA não encontrado: {args.fasta}", file=sys.stderr)
        sys.exit(1)

    from dna_renderer.renderer import DNARenderer
    r = DNARenderer(
        fasta_path   = args.fasta,
        resolution   = args.resolution,
        max_beads    = args.max_beads,
        total_frames = args.frames,
        fps          = args.fps,
        output       = None if args.preview_only else args.output,
        colour_mode  = args.colour,
        width        = args.width,
        height       = args.height,
    )
    r.load()
    r.render()


if __name__ == "__main__":
    main()
