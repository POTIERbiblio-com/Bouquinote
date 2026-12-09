#!/usr/bin/env python3
"""Contrôle qualité du catalogue Bouquinote.

Lit toutes les sources de fiches présentes dans le dépôt (et, en option, un export
JSON de la table Supabase catalogue_editorial_books) et signale les fiches incomplètes.

Usage :
    python3 scripts/controle_qualite_catalogue.py                 # rapport texte
    python3 scripts/controle_qualite_catalogue.py --csv rapport.csv
    python3 scripts/controle_qualite_catalogue.py --supabase export.json
    python3 scripts/controle_qualite_catalogue.py --strict        # code 1 si erreur bloquante

Niveaux : BLOQUANT (fiche inutilisable), A_CORRIGER, A_AMELIORER.
Aucune donnée n'est modifiée : l'outil ne fait que lire et signaler.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIN_COVER_W, MIN_COVER_H = 400, 600          # couverture nette sur écran Retina
MIN_SUMMARY = 250                              # caractères
TEMPLATED_CHAPTER = re.compile(r"développent notamment les thèmes de|repérage thématique sert de guide", re.I)
URL_OK = re.compile(r"^https://[^\s]+$")


def norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def load_genres() -> dict:
    src = (ROOT / "js/app.js").read_text(encoding="utf-8")
    m = re.search(r"const GENRES=(\{.*?\});\n", src)
    return json.loads(m.group(1)) if m else {}


def extract_array(src: str, name: str) -> list:
    start = src.find(f"const {name}=[")
    if start < 0:
        return []
    i = src.index("[", start)
    depth, in_str, esc, quote = 0, False, False, ""
    for j in range(i, len(src)):
        c = src[j]
        if in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == quote:
                in_str = False
        elif c in "\"'":
            in_str, quote = True, c
        elif c == "[":
            depth += 1
        elif c == "]":
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(src[i:j + 1])
                except json.JSONDecodeError:
                    return []
    return []


def _links(raw: dict) -> list[str]:
    out = []
    for key in ("reviewLinks", "review_links", "external", "externalReviews"):
        val = raw.get(key)
        if isinstance(val, dict):
            val = [val]
        for item in val or []:
            url = item.get("url") or item.get("href") if isinstance(item, dict) else item
            if url:
                out.append(str(url))
    return out


GENRE_LABELS: dict = {}


def genre_id(value: str) -> str:
    """Accepte l'identifiant (« fiction ») ou le libellé (« Fiction »)."""
    return GENRE_LABELS.get(norm(value), value)


def sub_index(genre: str, value) -> str:
    value = str(value if value is not None else "")
    if value.isdigit():
        return value
    labels = GENRES_CACHE.get(genre, ["", []])[1]
    for i, label in enumerate(labels):
        if norm(label) == norm(value):
            return str(i)
    return value


GENRES_CACHE: dict = {}


def unify(raw: dict, source: str) -> dict:
    g = genre_id(raw.get("genre") or raw.get("category") or "")
    raw = {**raw, "genre": g, "sub": sub_index(g, raw.get("sub", raw.get("subcategory", "")))}
    return {
        "source": source,
        "id": raw.get("id") or raw.get("slug") or "",
        "title": raw.get("title") or raw.get("titre") or "",
        "author": raw.get("author") or raw.get("auteur") or "",
        "genre": raw.get("genre") or raw.get("category") or "",
        "sub": str(raw.get("sub", raw.get("subcategory", ""))),
        "summary": raw.get("presentation") or raw.get("summary") or raw.get("description") or "",
        "cover": raw.get("cover") or raw.get("cover_path") or "",
        "pdf": raw.get("pdfPath") or raw.get("pdf_path") or "",
        "private": bool(raw.get("privatePdf")),
        "chapters": raw.get("chapters") or [],
        "publisher": raw.get("publisher") or (raw.get("edition") or {}).get("publisher", "") if isinstance(raw.get("edition"), dict) else raw.get("publisher", ""),
        "year": raw.get("year") or raw.get("publication_year") or "",
        "links": _links(raw),
        "badge": raw.get("editorialBadge") or "",
        "rights": raw.get("rights_verified"),
    }


def collect(supabase_export: Path | None) -> list[dict]:
    books = []
    for b in extract_array((ROOT / "js/app.js").read_text(encoding="utf-8"), "LIVRES_INITIAUX"):
        books.append(unify(b, "js/app.js"))
    doc = ROOT / "catalogue-documente.json"
    if doc.exists():
        books += [unify(b, "catalogue-documente.json") for b in json.loads(doc.read_text(encoding="utf-8"))]
    for fiche in sorted((ROOT / "livres").glob("*/fiche.json")):
        b = json.loads(fiche.read_text(encoding="utf-8"))
        b.setdefault("id", fiche.parent.name)
        u = unify(b, f"livres/{fiche.parent.name}")
        if not u["cover"] and (fiche.parent / "couverture.jpg").exists():
            u["cover"] = f"livres/{fiche.parent.name}/couverture.jpg"
        if not u["pdf"] and (fiche.parent / "livre.pdf").exists():
            u["pdf"] = f"livres/{fiche.parent.name}/livre.pdf"
        books.append(u)
    if supabase_export:
        for row in json.loads(supabase_export.read_text(encoding="utf-8")):
            f = row.get("ficha") or row
            f.setdefault("id", row.get("id"))
            books.append(unify(f, "supabase"))
    return books


def cover_size(path: str):
    """Taille (largeur, hauteur) d'une couverture locale ou intégrée (data:image/...;base64)."""
    try:
        from PIL import Image
        import base64
        import io
        if path.startswith("data:image"):
            with Image.open(io.BytesIO(base64.b64decode(path.split(",", 1)[1]))) as im:
                return im.size
        if not path or path.startswith("http") or len(path) > 300:
            return None
        p = ROOT / path
        if not p.exists():
            return None
        with Image.open(p) as im:
            return im.size
    except Exception:
        return (0, 0)


def check(books: list[dict], genres: dict) -> list[tuple]:
    issues = []
    add = lambda b, lvl, msg: issues.append((lvl, b["source"], b["id"], b["title"][:60], msg))
    for b in books:
        if not b["title"]:
            add(b, "BLOQUANT", "titre manquant")
        if not b["author"]:
            add(b, "A_CORRIGER", "auteur manquant")
        g = genres.get(b["genre"])
        if not g:
            add(b, "A_CORRIGER", f"genre inconnu « {b['genre']} »")
        elif not b["sub"].isdigit() or int(b["sub"]) >= len(g[1]):
            add(b, "A_CORRIGER", f"sous-genre invalide « {b['sub']} » pour {g[0]}")
        if b["genre"] == "a-classer":
            add(b, "A_CORRIGER", "livre resté « À classer »")
        s = re.sub(r"<[^>]+>", "", b["summary"])
        if not s:
            add(b, "BLOQUANT", "résumé manquant")
        elif len(s) < MIN_SUMMARY:
            add(b, "A_AMELIORER", f"résumé court ({len(s)} caractères)")
        if not b["cover"]:
            add(b, "A_CORRIGER", "couverture manquante")
        else:
            size = cover_size(b["cover"])
            if size is None and not b["cover"].startswith("http") and b["source"] != "supabase":
                add(b, "BLOQUANT", f"fichier de couverture introuvable : {b['cover'][:80]}")
            elif size == (0, 0):
                add(b, "A_CORRIGER", "couverture illisible (image corrompue)")
            elif size and (size[0] < MIN_COVER_W or size[1] < MIN_COVER_H):
                add(b, "A_AMELIORER", f"couverture peu nette ({size[0]}×{size[1]} px)")
        if b["pdf"] and not b["pdf"].startswith("http") and b["source"] != "supabase":
            p = ROOT / b["pdf"]
            if not p.exists():
                add(b, "A_CORRIGER", f"PDF déclaré mais absent : {b['pdf']}")
            else:
                add(b, "BLOQUANT", f"PDF publié dans le dépôt public : {b['pdf']} (droits de diffusion à vérifier)")
        chapters = b["chapters"]
        templated = sum(1 for c in chapters if isinstance(c, dict) and TEMPLATED_CHAPTER.search(c.get("summary", "")))
        if chapters and templated:
            add(b, "A_AMELIORER", f"{templated}/{len(chapters)} résumés de chapitre générés automatiquement (mots-clés)")
        if not b["publisher"] and not b["year"]:
            add(b, "A_AMELIORER", "éditeur et année absents")
        for url in b["links"]:
            if not URL_OK.match(url):
                add(b, "A_CORRIGER", f"lien externe douteux : {url[:70]}")
    # doublons (même titre normalisé + même auteur), toutes sources confondues
    seen = defaultdict(list)
    for b in books:
        seen[(norm(b["title"]), norm(b["author"])[:20])].append(b)
    for (t, _), group in seen.items():
        ids = {(x["source"], x["id"]) for x in group}
        same_source = defaultdict(int)
        for x in group:
            same_source[x["source"]] += 1
        for src, n in same_source.items():
            if n > 1:
                add(group[0] | {"source": src}, "A_CORRIGER", f"doublon : {n} fiches « {group[0]['title'][:40]} » dans la même source")
        if len({x['source'] for x in group}) > 1:
            add(group[0] | {"source": "plusieurs"}, "A_AMELIORER", "fiche présente dans plusieurs sources : " + ", ".join(sorted({x['source'] for x in group})))
    return issues


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--supabase", type=Path, help="export JSON de catalogue_editorial_books")
    ap.add_argument("--csv", type=Path)
    ap.add_argument("--strict", action="store_true")
    a = ap.parse_args()
    genres = load_genres()
    GENRES_CACHE.update(genres)
    GENRE_LABELS.update({norm(v[0]): k for k, v in genres.items()})
    books = collect(a.supabase)
    issues = check(books, genres)
    order = {"BLOQUANT": 0, "A_CORRIGER": 1, "A_AMELIORER": 2}
    issues.sort(key=lambda i: (order[i[0]], i[1], i[2]))
    by_level = defaultdict(int)
    for i in issues:
        by_level[i[0]] += 1
    bad = {(i[1], i[2]) for i in issues if i[0] != "A_AMELIORER"}
    print(f"Fiches analysées : {len(books)} — fiches à corriger : {len(bad)}")
    for lvl in order:
        print(f"  {lvl:<12} {by_level[lvl]}")
    if a.csv:
        with a.csv.open("w", newline="", encoding="utf-8-sig") as fh:
            w = csv.writer(fh, delimiter=";")
            w.writerow(["niveau", "source", "id", "titre", "problème"])
            w.writerows(issues)
        print(f"Rapport détaillé : {a.csv}")
    else:
        for i in issues[:200]:
            print(" | ".join(map(str, i)))
    return 1 if a.strict and by_level["BLOQUANT"] else 0


if __name__ == "__main__":
    sys.exit(main())
