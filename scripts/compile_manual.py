#!/usr/bin/env python3
"""Compile Merck Manual SQLite (全书.sqlite) into clean static JSON bundles for med.sencium.org."""

from __future__ import annotations

import argparse
from collections import defaultdict
import io
import json
from pathlib import Path
import re
import sqlite3
from typing import Any

from PIL import Image

DEFAULT_DB = Path(r"D:\Downloads\申椿手册索引\默克诊疗手册整理本\全书合订\全书.sqlite")
OUT_DATA = Path(__file__).resolve().parent.parent / "public" / "data"
OUT_FIGURES = Path(__file__).resolve().parent.parent / "public" / "figures"

PHASE_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("症状体征", re.compile(r"症状|体征|临床表现|表现|肠外征象")),
    (
        "检查诊断",
        re.compile(r"诊断|检查|评估|评价|鉴别|病史|体检|实验室|筛选|筛查|分级|分期"),
    ),
    ("治疗", re.compile(r"治疗|用药|药物|处理|预防|管理|手术|康复|护理")),
    ("病因与预后", re.compile(r"病因|病理|预后|危险因素|并发症|机制|流行病学")),
]

APPENDIX_GROUP_LABELS = {
    1: "快速参考指南与换算",
    2: "实验室正常参考值",
    3: "常用药物名对照",
}


def classify_phases(heading: str, explicit: str) -> list[str]:
    tags: list[str] = []
    if explicit:
        for p in re.split(r"[,、\s]+", explicit.strip()):
            if p in ("症状体征", "检查诊断", "治疗", "病因与预后") and p not in tags:
                tags.append(p)
    for label, pat in PHASE_PATTERNS:
        if heading and pat.search(heading) and label not in tags:
            tags.append(label)
    return tags


def clean_cell(text: str) -> str:
    t = text.strip()
    t = re.sub(r"^\*\*(.+)\*\*$", r"\1", t)
    t = t.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")
    return t


def resolve_conjectures(
    body: str, proposals: list[str]
) -> str:
    if "〔书影遮挡〕" not in body:
        return body
    parts = body.split("〔书影遮挡〕")
    if proposals and len(parts) == len(proposals) + 1:
        out = [parts[0]]
        for prop, tail in zip(proposals, parts[1:]):
            out.append(prop)
            out.append(tail)
        return "".join(out)
    return body.replace("〔书影遮挡〕", "")


def normalize_heading(raw_heading: str) -> tuple[str, str]:
    """Return (display_heading, implicit_phases_str)."""
    h = (raw_heading or "").strip()
    if h.startswith("〔检索〕"):
        return "", h[4:].strip()
    if h in ("条目起始", "概述", "总论"):
        return "概述", ""
    return h, ""


def parse_pipe_rows(lines: list[str]) -> dict[str, Any] | None:
    parsed: list[list[str]] = []
    for ln in lines:
        s = ln.strip()
        if not s.startswith("|"):
            continue
        inner = s[1:-1] if s.endswith("|") else s[1:]
        cells = [clean_cell(c) for c in inner.split("|")]
        if all(re.fullmatch(r"[-:\s]*", c) for c in cells):
            continue
        parsed.append(cells)
    if not parsed:
        return None
    headers = parsed[0]
    rows = parsed[1:] if len(parsed) > 1 else []
    return {"type": "table", "headers": headers, "rows": rows}


def clean_tex_fragment(raw: str) -> str:
    t = raw or ""
    t = t.replace("\\ensuremath{\\rightarrow}", "→")
    t = t.replace("\\ensuremath{\\ge}", "≥").replace("\\ensuremath{\\geq}", "≥")
    t = t.replace("\\ensuremath{\\le}", "≤").replace("\\ensuremath{\\leq}", "≤")
    t = re.sub(r"\\ensuremath\{([^}]*)\}", r"\1", t)
    for _ in range(3):
        t = re.sub(r"\\[a-zA-Z]+\*?\{([^{}]*)\}", r"\1", t)
    t = t.replace("\\%", "%").replace("\\&", "&").replace("\\_", "_")
    t = t.replace("\\par", " ").replace("\\smallskip", " ").replace("\\noindent", " ")
    t = re.sub(r"\\[a-zA-Z]+\*?", " ", t)
    t = t.replace("{", "").replace("}", "")
    return re.sub(r"\s+", " ", t).strip()


def norm_match(text: str) -> str:
    return re.sub(r"[\s，。、；：（）()\[\]【】「」“”\"'·—\-]+", "", text)


def is_grayscale_image(im: Image.Image) -> bool:
    if im.mode in ("1", "L", "LA"):
        return True
    rgb = im.convert("RGB")
    w, h = rgb.size
    step_x = max(1, w // 14)
    step_y = max(1, h // 14)
    px = rgb.load()
    for y in range(0, h, step_y):
        for x in range(0, w, step_x):
            r, g, b = px[x, y]
            if max(abs(r - g), abs(g - b), abs(r - b)) > 14:
                return False
    return True


def export_webp_asset(raw_bytes: bytes, out_path: Path, crop_box: tuple[int, int, int, int] | None = None, rotation: int = 0) -> tuple[int, int]:
    if out_path.is_file():
        with Image.open(out_path) as existing:
            return existing.size

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(raw_bytes)) as src:
        im = src.copy()
    if crop_box is not None:
        x0, y0, x1, y1 = crop_box
        cx0 = max(0, min(im.width - 1, x0))
        cy0 = max(0, min(im.height - 1, y0))
        cx1 = max(cx0 + 1, min(im.width, x1))
        cy1 = max(cy0 + 1, min(im.height, y1))
        im = im.crop((cx0, cy0, cx1, cy1))
    if rotation in (90, 180, 270):
        im = im.rotate(-rotation, expand=True)

    if im.width > 1280:
        new_h = max(1, int(round(im.height * 1280 / im.width)))
        im = im.resize((1280, new_h), Image.Resampling.LANCZOS)

    if is_grayscale_image(im):
        im = im.convert("L").point(lambda p: 255 if p >= 249 else p)
    elif im.mode != "RGB":
        im = im.convert("RGB")

    im.save(out_path, format="WEBP", quality=80, method=4)
    return im.size


def extract_topic_figures(con: sqlite3.Connection, fig_dir: Path) -> tuple[dict[int, list[dict[str, Any]]], set[int]]:
    """Extract genuine inline diagrams, clinical color plates, and figure crops (never duplicate table scans)."""
    fig_dir.mkdir(parents=True, exist_ok=True)
    figs_by_item: dict[int, list[dict[str, Any]]] = defaultdict(list)

    # 1. Minipage figures from book_section_tex (276 genuine figures + clinical color plates)
    tex_rows = con.execute(
        "SELECT item_id, body FROM book_section_tex WHERE body LIKE '%minipage%'"
    ).fetchall()
    needed_png_paths: set[str] = set()
    mp_pattern = re.compile(
        r"\\begin\{minipage\}\{\\linewidth\}\\centering\s*(.*?)\\par\\smallskip\s*\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}\\end\{minipage\}",
        re.S,
    )
    subsec_pattern = re.compile(r"\\subsection\*\{([^}]*)\}")

    parsed_tex_items: list[tuple[int, list[dict[str, Any]]]] = []
    for tr in tex_rows:
        tid = int(tr["item_id"])
        body = tr["body"] or ""
        matches = list(mp_pattern.finditer(body))
        if not matches:
            continue
        item_figs: list[dict[str, Any]] = []
        for idx, m in enumerate(matches):
            asset_path = m.group(2).strip()
            if "sheet-" in asset_path:
                continue
            needed_png_paths.add(asset_path)
            cap = clean_tex_fragment(m.group(1))
            prefix = body[: m.start()]
            secs = subsec_pattern.findall(prefix)
            sec_raw = secs[-1] if secs else ""
            sec_disp, _ = normalize_heading(sec_raw)
            if not sec_disp:
                sec_disp = "概述"

            prev_slice = body[max(0, m.start() - 280) : m.start()]
            next_slice = body[m.end() : m.end() + 280]
            item_figs.append(
                {
                    "kind": "minipage",
                    "asset_path": asset_path,
                    "caption": cap,
                    "sec_heading": sec_disp,
                    "prev_hint": clean_tex_fragment(prev_slice),
                    "next_hint": clean_tex_fragment(next_slice),
                    "placed": False,
                }
            )
        if item_figs:
            parsed_tex_items.append((tid, item_figs))

    # Load PNG blobs once for referenced assets
    png_blobs: dict[str, bytes] = {}
    if needed_png_paths:
        for pr in con.execute("SELECT path, data FROM book_assets WHERE mime='image/png'"):
            p = pr["path"]
            if p in needed_png_paths:
                png_blobs[p] = pr["data"]

    for tid, item_figs in parsed_tex_items:
        for f in item_figs:
            blob = png_blobs.get(f["asset_path"])
            if not blob:
                continue
            stem = Path(f["asset_path"]).stem
            out_file = fig_dir / f"{stem}.webp"
            w, h = export_webp_asset(blob, out_file)
            f["src"] = f"/figures/{stem}.webp"
            f["width"] = w
            f["height"] = h
            figs_by_item[tid].append(f)

    # 2. Cropped figure boxes from edition_figure_boxes (label LIKE '图%')
    fb_rows = con.execute(
        """
        SELECT s.item_id, fb.label, fb.sheet_id, MIN(fb.x0) AS x0, MIN(fb.y0) AS y0,
               MAX(fb.x1) AS x1, MAX(fb.y1) AS y1, MAX(fb.rotation) AS rotation
        FROM edition_figure_boxes fb
        JOIN edition_sheets s ON fb.sheet_id = s.sheet_id
        WHERE fb.label LIKE '图%'
        GROUP BY s.item_id, fb.label, fb.sheet_id
        ORDER BY s.item_id, fb.sheet_id, MIN(fb.y0)
        """
    ).fetchall()

    crop_items: set[int] = set()
    needed_sheets = {f"assets/sheet-{int(r['sheet_id']):04d}.jpg" for r in fb_rows}
    sheet_blobs: dict[str, bytes] = {}
    if needed_sheets:
        for sr in con.execute("SELECT path, data FROM book_assets WHERE mime='image/jpeg'"):
            if sr["path"] in needed_sheets:
                sheet_blobs[sr["path"]] = sr["data"]

    for idx, r in enumerate(fb_rows):
        tid = int(r["item_id"])
        label = (r["label"] or "").strip()
        sid = int(r["sheet_id"])
        spath = f"assets/sheet-{sid:04d}.jpg"
        blob = sheet_blobs.get(spath)
        if not blob:
            continue
        fname = f"crop-{tid}-{sid}-{idx}.webp"
        out_file = fig_dir / fname
        w, h = export_webp_asset(
            blob,
            out_file,
            crop_box=(int(r["x0"]), int(r["y0"]), int(r["x1"]), int(r["y1"])),
            rotation=int(r["rotation"] or 0),
        )
        crop_items.add(tid)
        figs_by_item[tid].append(
            {
                "kind": "crop",
                "label": label,
                "caption": label,
                "sec_heading": "",
                "prev_hint": "",
                "next_hint": "",
                "src": f"/figures/{fname}",
                "width": w,
                "height": h,
                "placed": False,
            }
        )

    return figs_by_item, crop_items


def compile_manual(db_path: Path, out_dir: Path, fig_dir: Path) -> None:
    if not db_path.is_file():
        raise FileNotFoundError(f"Missing SQLite database: {db_path}")

    uri = db_path.resolve().as_uri() + "?mode=ro&immutable=1"
    try:
        con = sqlite3.connect(uri, uri=True)
    except sqlite3.OperationalError:
        con = sqlite3.connect(db_path.resolve().as_uri() + "?mode=ro", uri=True)

    con.row_factory = sqlite3.Row

    figs_by_item, crop_item_ids = extract_topic_figures(con, fig_dir)

    chapters_rows = con.execute(
        "SELECT id, title FROM chapters ORDER BY id"
    ).fetchall()
    chapter_by_title = {r["title"]: int(r["id"]) for r in chapters_rows}
    chapters_meta = [
        {"id": f"ch-{int(r['id']):02d}", "num": int(r["id"]), "title": r["title"]}
        for r in chapters_rows
    ]

    # Disease children mapping
    children_map: dict[int, list[int]] = defaultdict(list)
    for r in con.execute(
        "SELECT parent_id, child_id FROM disease_children ORDER BY parent_id, ordinal"
    ):
        children_map[int(r["parent_id"])].append(int(r["child_id"]))

    # Conjectures keyed by paragraph_id
    conj_by_para: dict[int, list[str]] = defaultdict(list)
    for r in con.execute(
        """
        SELECT eb.paragraph_id, ec.proposed
        FROM edition_conjectures ec
        JOIN edition_blocks eb ON eb.source_id = ec.source_id
        ORDER BY eb.paragraph_id, ec.ordinal
        """
    ):
        conj_by_para[int(r["paragraph_id"])].append(r["proposed"])

    # Aliases & topic aliases
    aliases_by_title: dict[str, set[str]] = defaultdict(set)
    for r in con.execute("SELECT alias, expansion FROM aliases"):
        aliases_by_title[r["expansion"].strip().lower()].add(r["alias"].strip())

    aliases_by_item: dict[int, set[str]] = defaultdict(set)
    for r in con.execute("SELECT alias, item_id FROM manual_topic_aliases"):
        aliases_by_item[int(r["item_id"])].add(r["alias"].strip())

    # ICD-10 / clinical codes
    codes_by_item: dict[int, list[str]] = defaultdict(list)
    for r in con.execute(
        "SELECT item_id, system, code FROM codes ORDER BY item_id, system, code"
    ):
        code_str = f"{r['code']}"
        if code_str not in codes_by_item[int(r["item_id"])]:
            codes_by_item[int(r["item_id"])].append(code_str)

    # All topics
    topics_rows = con.execute(
        "SELECT item_id, title, discipline FROM book_topics ORDER BY item_id"
    ).fetchall()
    topic_title_map = {int(r["item_id"]): r["title"] for r in topics_rows}

    # Fetch all non-editorial-note paragraphs grouped by item_id
    paras_by_item: dict[int, list[sqlite3.Row]] = defaultdict(list)
    for r in con.execute(
        """
        SELECT item_id, paragraph_id, heading, body, kind, phases, review_state
        FROM book_paragraphs
        WHERE review_state <> '原整理本编校说明'
        ORDER BY item_id, paragraph_id
        """
    ):
        paras_by_item[int(r["item_id"])].append(r)

    out_chapters_dir = out_dir / "chapters"
    out_chapters_dir.mkdir(parents=True, exist_ok=True)

    topics_by_chapter: dict[int, list[dict[str, Any]]] = defaultdict(list)
    catalog_topics: list[dict[str, Any]] = []
    fulltext_records: list[dict[str, Any]] = []
    chapter_counts: dict[int, int] = defaultdict(int)

    for tr in topics_rows:
        tid = int(tr["item_id"])
        title = tr["title"].strip()
        discipline = tr["discipline"].strip()
        ch_num = chapter_by_title.get(discipline, 1)
        ch_id = f"ch-{ch_num:02d}"
        chapter_counts[ch_num] += 1

        raw_paras = paras_by_item.get(tid, [])

        # Build structured sections grouped by display_heading
        sections: list[dict[str, Any]] = []
        current_heading: str | None = None
        current_phases: list[str] = []
        current_blocks: list[dict[str, Any]] = []
        pending_pipe_lines: list[str] = []
        pending_bullets: list[str] = []

        def flush_pipes() -> None:
            nonlocal pending_pipe_lines
            if pending_pipe_lines:
                tbl = parse_pipe_rows(pending_pipe_lines)
                if tbl:
                    current_blocks.append(tbl)
                pending_pipe_lines = []

        def flush_bullets() -> None:
            nonlocal pending_bullets
            if pending_bullets:
                current_blocks.append({"type": "ul", "items": pending_bullets})
                pending_bullets = []

        def flush_section() -> None:
            flush_pipes()
            flush_bullets()
            if current_heading is not None and current_blocks:
                sections.append(
                    {
                        "heading": current_heading,
                        "phases": current_phases,
                        "blocks": current_blocks[:],
                    }
                )

        tid_figs = figs_by_item.get(tid, [])

        for pr in raw_paras:
            pid = int(pr["paragraph_id"])
            kind = pr["kind"]
            body_raw = resolve_conjectures(pr["body"] or "", conj_by_para.get(pid, []))
            body = body_raw.strip()
            if not body:
                continue
            if kind == "标题" and body == title:
                continue
            # Filter any stray bracketed proofreading or editorial notes if present
            if (
                body.startswith("〔编校")
                or body.startswith("〔读图〕")
                or body.startswith("编校\u3000")
                or body.startswith("编校 ")
            ):
                continue
            if tid in crop_item_ids and kind == "版面文字":
                continue

            disp_heading, implicit_phase = normalize_heading(pr["heading"])
            row_phases = classify_phases(
                disp_heading or pr["heading"] or "",
                ",".join(filter(None, [pr["phases"] or "", implicit_phase])),
            )

            # Determine section key
            sec_heading = disp_heading if disp_heading else (current_heading or "概述")
            if current_heading != sec_heading:
                flush_section()
                current_heading = sec_heading
                current_phases = list(row_phases)
                current_blocks = []
            else:
                for ph in row_phases:
                    if ph not in current_phases:
                        current_phases.append(ph)

            # Match explicit [图...] / [插图...] placeholder paragraph to minipage figure
            if re.fullmatch(r"\[(?:图|插图|彩图)[^\]]*\]", body):
                flush_pipes()
                flush_bullets()
                inner = body[1:-1].strip()
                norm_inner = norm_match(inner)
                matched_fig = None
                for fg in tid_figs:
                    if fg["placed"] or fg["kind"] != "minipage":
                        continue
                    nc = norm_match(fg["caption"])
                    if nc and (nc == norm_inner or nc in norm_inner or norm_inner in nc):
                        matched_fig = fg
                        break
                if matched_fig is None:
                    matched_fig = next(
                        (fg for fg in tid_figs if not fg["placed"] and fg["kind"] == "minipage"),
                        None,
                    )
                if matched_fig is not None:
                    matched_fig["placed"] = True
                    current_blocks.append(
                        {
                            "type": "figure",
                            "src": matched_fig["src"],
                            "caption": matched_fig["caption"] or inner,
                            "width": matched_fig["width"],
                            "height": matched_fig["height"],
                        }
                    )
                continue

            if kind in ("表格", "表格续行") and "\t" in body:
                flush_pipes()
                flush_bullets()
                t_rows = [
                    [clean_cell(c) for c in line.split("\t")]
                    for line in body.splitlines()
                    if line.strip()
                ]
                if t_rows:
                    hdr = t_rows[0] if kind == "表格" else []
                    bdy = t_rows[1:] if kind == "表格" and len(t_rows) > 1 else t_rows
                    current_blocks.append({"type": "table", "headers": hdr, "rows": bdy})
                continue

            if kind == "表格行" or body.startswith("|"):
                flush_bullets()
                pending_pipe_lines.extend(body.splitlines())
                continue

            flush_pipes()
            lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
            if len(lines) == 1 and re.match(r"^[▪•]\s*", lines[0]):
                pending_bullets.append(re.sub(r"^[▪•]\s*", "", lines[0]))
            else:
                # May contain inline bullets + paragraphs
                buf_p: list[str] = []
                for ln in lines:
                    if re.match(r"^[▪•]\s*", ln):
                        if buf_p:
                            flush_bullets()
                            current_blocks.append({"type": "p", "text": "\n".join(buf_p)})
                            buf_p = []
                        pending_bullets.append(re.sub(r"^[▪•]\s*", "", ln))
                    else:
                        flush_bullets()
                        buf_p.append(ln)
                if buf_p:
                    current_blocks.append({"type": "p", "text": "\n".join(buf_p)})

        flush_section()

        # Insert remaining unplaced figures (e.g. 插图 color plates & cropped edition_figure_boxes diagrams)
        for fg in tid_figs:
            if fg["placed"]:
                continue
            fig_block = {
                "type": "figure",
                "src": fg["src"],
                "caption": fg["caption"],
                "width": fg["width"],
                "height": fg["height"],
            }
            inserted = False
            if fg["kind"] == "crop":
                lbl = fg.get("label", "")
                for sec in sections:
                    for bi, blk in enumerate(sec["blocks"]):
                        txt_blob = (
                            blk["text"]
                            if blk["type"] == "p"
                            else (" ".join(blk["items"]) if blk["type"] == "ul" else "")
                        )
                        if lbl and lbl in txt_blob:
                            sec["blocks"].insert(bi + 1, fig_block)
                            inserted = True
                            break
                    if inserted:
                        break
                if not inserted and sections:
                    diag_sec = next(
                        (s for s in sections if "诊断" in s["heading"] or "治疗" in s["heading"]),
                        sections[0],
                    )
                    diag_sec["blocks"].append(fig_block)
                    inserted = True
            else:
                # Try hint match inside matching section first, then all sections
                prev_n = norm_match(fg["prev_hint"])[-24:]
                next_n = norm_match(fg["next_hint"])[:24]
                candidate_secs = sorted(
                    sections,
                    key=lambda s: 0 if s["heading"] == fg["sec_heading"] else 1,
                )
                for sec in candidate_secs:
                    for bi, blk in enumerate(sec["blocks"]):
                        if blk["type"] != "p":
                            continue
                        bn = norm_match(blk["text"])
                        if len(prev_n) >= 10 and prev_n[-12:] in bn:
                            sec["blocks"].insert(bi + 1, fig_block)
                            inserted = True
                            break
                        if len(next_n) >= 10 and next_n[:12] in bn:
                            sec["blocks"].insert(bi, fig_block)
                            inserted = True
                            break
                    if inserted:
                        break
                if not inserted and sections:
                    target_sec = next(
                        (s for s in sections if s["heading"] == fg["sec_heading"]),
                        sections[-1],
                    )
                    target_sec["blocks"].append(fig_block)
                    inserted = True
            if inserted:
                fg["placed"] = True

        # Post-pass: fold adjacent "图中标注..." legend into the figure block & drop duplicate short tail line
        for sec in sections:
            blks = sec["blocks"]
            new_blks: list[dict[str, Any]] = []
            i = 0
            while i < len(blks):
                cur_b = blks[i]
                if cur_b["type"] == "figure" and i + 1 < len(blks) and blks[i + 1]["type"] == "p":
                    nxt_text = blks[i + 1]["text"].strip()
                    if nxt_text.startswith("图中标注"):
                        cur_b["legend"] = nxt_text
                        new_blks.append(cur_b)
                        i += 2
                        continue
                    if (
                        cur_b["caption"].startswith("插图")
                        and len(nxt_text) <= 75
                        and len(new_blks) > 0
                        and new_blks[-1]["type"] == "p"
                        and norm_match(nxt_text)[-8:] in norm_match(new_blks[-1]["text"])
                    ):
                        new_blks.append(cur_b)
                        i += 2
                        continue
                new_blks.append(cur_b)
                i += 1
            sec["blocks"] = new_blks

        # Child subtopics (from disease_children)
        child_ids = children_map.get(tid, [])
        children_info = [
            {"id": cid, "title": topic_title_map[cid]}
            for cid in child_ids
            if cid in topic_title_map
        ]

        # Build clean summary from first non-bullet paragraph
        summary = ""
        for sec in sections:
            for blk in sec["blocks"]:
                if blk["type"] == "p" and blk["text"].strip():
                    txt = re.sub(r"\s+", " ", blk["text"].strip())
                    summary = txt[:110] + ("…" if len(txt) > 110 else "")
                    break
            if summary:
                break
        if not summary and children_info:
            summary = "包含相关分条：" + "、".join(c["title"] for c in children_info[:5])

        topic_aliases = sorted(
            aliases_by_title.get(title.lower(), set()) | aliases_by_item.get(tid, set())
        )
        topic_codes = codes_by_item.get(tid, [])
        all_phases: list[str] = []
        headings_list: list[str] = []
        for sec in sections:
            if sec["heading"] and sec["heading"] not in headings_list:
                headings_list.append(sec["heading"])
            for ph in sec["phases"]:
                if ph not in all_phases:
                    all_phases.append(ph)

        topics_by_chapter[ch_num].append(
            {
                "id": tid,
                "chapterId": ch_id,
                "title": title,
                "discipline": discipline,
                "aliases": topic_aliases,
                "codes": topic_codes,
                "children": children_info,
                "sections": sections,
            }
        )

        catalog_topics.append(
            {
                "id": tid,
                "ch": ch_id,
                "t": title,
                "d": discipline,
                "s": summary,
                "h": headings_list[:8],
                "p": all_phases,
                "a": topic_aliases,
                "c": topic_codes,
            }
        )

        # Compact fulltext chunks per section for client symptom search
        sec_texts: list[list[str]] = []
        for sec in sections:
            parts: list[str] = []
            for blk in sec["blocks"]:
                if blk["type"] == "p":
                    parts.append(blk["text"])
                elif blk["type"] == "ul":
                    parts.append(" ".join(blk["items"]))
                elif blk["type"] == "table":
                    if blk.get("headers"):
                        parts.append(" ".join(blk["headers"]))
                    for row in blk.get("rows", []):
                        parts.append(" ".join(row))
            joined = re.sub(r"\s+", " ", " ".join(parts)).strip()
            if joined:
                sec_texts.append(
                    [sec["heading"], ",".join(sec["phases"]), joined]
                )
        if sec_texts:
            fulltext_records.append(
                {
                    "id": tid,
                    "ch": ch_id,
                    "t": title,
                    "d": discipline,
                    "s": sec_texts,
                }
            )

    # Write 23 chapter bundles
    for ch_meta in chapters_meta:
        ch_num = ch_meta["num"]
        ch_meta["count"] = chapter_counts[ch_num]
        ch_payload = {
            "id": ch_meta["id"],
            "num": ch_num,
            "title": ch_meta["title"],
            "topics": topics_by_chapter.get(ch_num, []),
        }
        (out_chapters_dir / f"{ch_meta['id']}.json").write_text(
            json.dumps(ch_payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    # Compile 12 clinical appendices
    app_rows = con.execute(
        "SELECT id, appendix, title, intro, columns_json, notes FROM manual_appendices ORDER BY id"
    ).fetchall()
    appendices_full: list[dict[str, Any]] = []
    appendices_meta: list[dict[str, Any]] = []

    for ar in app_rows:
        aid = int(ar["id"])
        group_id = int(ar["appendix"])
        group_title = APPENDIX_GROUP_LABELS.get(group_id, f"附录 {group_id}")
        intro_list = json.loads(ar["intro"])
        columns = json.loads(ar["columns_json"])
        notes_list = [
            n
            for n in json.loads(ar["notes"])
            if not n.strip().startswith("〔编校") and "OCR" not in n
        ]

        row_items = con.execute(
            "SELECT ordinal, group_name, cells FROM manual_appendix_rows WHERE section_id=? ORDER BY ordinal",
            (aid,),
        ).fetchall()

        groups: list[dict[str, Any]] = []
        current_group_name: str | None = None
        current_rows: list[list[str]] = []
        for rr in row_items:
            gname = (rr["group_name"] or "").strip()
            cells = [str(c) for c in json.loads(rr["cells"])]
            if gname != current_group_name:
                if current_group_name is not None:
                    groups.append({"name": current_group_name, "rows": current_rows})
                current_group_name = gname
                current_rows = []
            current_rows.append(cells)
        if current_group_name is not None:
            groups.append({"name": current_group_name, "rows": current_rows})

        appendices_meta.append(
            {
                "id": aid,
                "group": group_title,
                "title": ar["title"].replace("\u3000", " "),
                "rowCount": len(row_items),
            }
        )
        appendices_full.append(
            {
                "id": aid,
                "group": group_title,
                "title": ar["title"].replace("\u3000", " "),
                "intro": intro_list,
                "columns": columns,
                "notes": notes_list,
                "groups": groups,
            }
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    catalog_path = out_dir / "catalog.json"
    catalog_path.write_text(
        json.dumps(
            {
                "chapters": chapters_meta,
                "topics": catalog_topics,
                "appendices": appendices_meta,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )

    appendices_path = out_dir / "appendices.json"
    appendices_path.write_text(
        json.dumps(appendices_full, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    fulltext_path = out_dir / "fulltext-index.json"
    fulltext_path.write_text(
        json.dumps(fulltext_records, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    max_ch_mb = max(
        p.stat().st_size / (1024 * 1024) for p in out_chapters_dir.glob("*.json")
    )
    fig_files = list(fig_dir.glob("*.webp"))
    fig_mb = sum(p.stat().st_size for p in fig_files) / (1024 * 1024)
    total_placed_figs = sum(
        sum(1 for blk in sec["blocks"] if blk["type"] == "figure")
        for tlist in topics_by_chapter.values()
        for tp in tlist
        for sec in tp["sections"]
    )
    print(
        f"Compiled {len(catalog_topics)} topics across {len(chapters_meta)} chapters, "
        f"{len(appendices_full)} appendices, {total_placed_figs} inline figures ({len(fig_files)} WebP, {fig_mb:.2f}MB). "
        f"catalog={catalog_path.stat().st_size/1024:.1f}KB, "
        f"fulltext={fulltext_path.stat().st_size/(1024*1024):.2f}MB, "
        f"max_chapter={max_ch_mb:.2f}MB"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=OUT_DATA)
    parser.add_argument("--figures", type=Path, default=OUT_FIGURES)
    args = parser.parse_args()
    compile_manual(args.db, args.out, args.figures)


if __name__ == "__main__":
    main()
