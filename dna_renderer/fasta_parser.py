"""
Multi-FASTA / FASTA parser using Biopython.
Returns a list of (chromosome_id, sequence_string) tuples.
"""
from __future__ import annotations

from pathlib import Path
from typing import List, Tuple

from Bio import SeqIO


def parse_fasta(path: str | Path) -> List[Tuple[str, str]]:
    """Parse a FASTA or multi-FASTA file.

    Parameters
    ----------
    path : str or Path
        Path to the FASTA file.

    Returns
    -------
    list of (record_id, sequence) tuples, one per chromosome / contig.
    """
    records: List[Tuple[str, str]] = []
    for record in SeqIO.parse(str(path), "fasta"):
        records.append((record.id, str(record.seq).upper()))
    if not records:
        raise ValueError(f"No sequences found in {path}")
    return records


def gc_profile(sequence: str, window: int = 100) -> list[float]:
    """Sliding-window GC content (0-1) along the sequence."""
    seq = sequence.upper()
    n = len(seq)
    if n == 0:
        return []
    profile: list[float] = []
    for i in range(0, n, window):
        chunk = seq[i : i + window]
        gc = sum(1 for b in chunk if b in "GC") / max(len(chunk), 1)
        profile.append(gc)
    return profile


BASE_COLORS: dict[str, tuple[float, float, float]] = {
    "A": (0.96, 0.26, 0.21),  # red
    "T": (0.13, 0.59, 0.95),  # blue
    "G": (0.30, 0.69, 0.31),  # green
    "C": (1.00, 0.76, 0.03),  # amber
    "N": (0.60, 0.60, 0.60),  # grey (unknown)
}
