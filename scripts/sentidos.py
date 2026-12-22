"""Gera public/sentidos.bin: o dicionário de sentidos que o app usa para organizar sem internet.

Reduz o ConceptNet Numberbatch 19.08 (CC BY-SA 4.0) às palavras mais usadas em português e inglês, com 96 números
por palavra. Palavras de sentido parecido, nas duas línguas, ficam com números parecidos.

    pip install h5py numpy wordfreq
    curl -O https://conceptnet.s3.amazonaws.com/precomputed-data/2016/numberbatch/19.08/mini.h5
    python scripts/sentidos.py mini.h5 public/sentidos.bin

Formato: três uint32 (palavras, dimensões, bytes do texto), as palavras em ordem alfabética separadas por \\n,
um byte por palavra com a frequência (escala Zipf x 25) e os vetores em int8.
"""
import re
import struct
import sys
import unicodedata

import h5py
import numpy as np
from wordfreq import top_n_list, zipf_frequency

WORDS, DIM = 45_000, 96


def fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)).lower()


def main(source: str, target: str) -> None:
    file = h5py.File(source)
    wanted = {f"/c/{lang}/{w}".encode() for lang in ("pt", "en") for w in top_n_list(lang, 60_000) if re.fullmatch(r"[^\W\d_]{3,}", w)}
    rows = [(i, key.decode()) for i, key in enumerate(file["mat/axis1"][:]) if key in wanted]
    index, values = np.array([i for i, _ in rows]), file["mat/block0_values"]
    raw = np.zeros((len(rows), values.shape[1]), np.float32)
    for start in range(0, values.shape[0], 100_000):
        here = (index >= start) & (index < start + 100_000)
        raw[here] = values[start : start + 100_000][index[here] - start]
    raw /= np.linalg.norm(raw, axis=1, keepdims=True) + 1e-9

    # A mesma grafia nas duas línguas vira uma palavra só, pesada pela frequência em cada uma.
    merged: dict[str, tuple[np.ndarray, float]] = {}
    for (_, key), vector in zip(rows, raw):
        _, _, lang, word = key.split("/", 3)
        zipf, (total, best) = zipf_frequency(word, lang), merged.get(fold(word), (0, 0.0))
        merged[fold(word)] = (total + vector * 10 ** (zipf - 3), max(best, zipf))
    words = sorted(sorted(merged, key=lambda w: -merged[w][1])[:WORDS])
    full = np.stack([merged[w][0] for w in words])
    full /= np.linalg.norm(full, axis=1, keepdims=True)

    _, axes = np.linalg.eigh(full.T @ full)
    small = full @ axes[:, ::-1][:, :DIM]
    small = np.round(small / np.abs(small).max(axis=1, keepdims=True) * 127).astype(np.int8)
    text = "\n".join(words).encode()
    with open(target, "wb") as out:
        out.write(struct.pack("<III", len(words), DIM, len(text)) + text)
        out.write(bytes(min(255, round(merged[w][1] * 25)) for w in words))
        out.write(small.tobytes())


main(*sys.argv[1:])
