#!/usr/bin/env python3
"""Compile Merck Manual SQLite (全书.sqlite) into clean static JSON bundles for med.sencium.org."""

from __future__ import annotations

import argparse
from collections import defaultdict
import json
from pathlib import Path
import re
import sqlite3
from typing import Any

DEFAULT_DB = Path(r"D:\Downloads\申椿手册索引\默克诊疗手册整理本\全书合订\全书.sqlite")
OUT_DATA = Path(__file__).resolve().parent.parent / "public" / "data"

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


def compile_manual(db_path: Path, out_dir: Path) -> None:
    if not db_path.is_file():
        raise FileNotFoundError(f"Missing SQLite database: {db_path}")

    uri = db_path.resolve().as_uri() + "?mode=ro&immutable=1"
    try:
        con = sqlite3.connect(uri, uri=True)
    except sqlite3.OperationalError:
        con = sqlite3.connect(db_path.resolve().as_uri() + "?mode=ro", uri=True)

    con.row_factory = sqlite3.Row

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

        for pr in raw_paras:
            pid = int(pr["paragraph_id"])
            kind = pr["kind"]
            body_raw = resolve_conjectures(pr["body"] or "", conj_by_para.get(pid, []))
            body = body_raw.strip()
            if not body:
                continue
            if kind == "标题" and body == title:
                continue
            # Filter any stray bracketed proofreading notes if present
            if body.startswith("〔编校") or body.startswith("〔读图〕"):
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
    print(
        f"Compiled {len(catalog_topics)} topics across {len(chapters_meta)} chapters, "
        f"{len(appendices_full)} appendices. "
        f"catalog={catalog_path.stat().st_size/1024:.1f}KB, "
        f"fulltext={fulltext_path.stat().st_size/(1024*1024):.2f}MB, "
        f"max_chapter={max_ch_mb:.2f}MB"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=OUT_DATA)
    args = parser.parse_args()
    compile_manual(args.db, args.out)


if __name__ == "__main__":
    main()
