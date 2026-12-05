#!/usr/bin/env python3
"""Compile Merck Manual (临床校订本 + 全书合订) and 2019 NHC Clinical/Surgical Pathways into clean static JSON bundles for med.sencium.org."""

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

DEFAULT_CLINICAL_DB = Path(r"D:\Downloads\申椿手册索引\默克诊疗手册整理本\本地临床校订本\全书.sqlite")
DEFAULT_MERGED_DB = Path(r"D:\Downloads\申椿手册索引\默克诊疗手册整理本\全书合订\全书.sqlite")
DEFAULT_RESEARCH_DB = Path(r"D:\Downloads\申椿手册索引\临床研究库\疾病查询.sqlite")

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

EDITORIAL_BRACKET_RE = re.compile(r"〔([^〕]+)〕")
EDITORIAL_INNER_RE = re.compile(
    r"(?:^编校|^校$|^原书|^底本|^原印|^印本|^原表|^原版|^原译|见本段|见表注|见下注|见上注|"
    r"参见表注|存疑|存误|疑误|误作|误译|误名|拟补|2014年原文|现行美国说明书|"
    r"不能作为通用儿科|该日总量|两句在此页|这里对应|单位勘正|历史表述|历史图说|历史方案|"
    r"引文拼写|临床选|余行未收|漏「|漏/L|衍「|重复「|见校录注)"
)
FOOTNOTE_MARKER_RE = re.compile(r"^[a-zA-Z](?:\s*,\s*[a-zA-Z])*$")
HEADING_EXCERPT_SUFFIX_RE = re.compile(r"[（(](?:常见用药节录|临床用药选行|临床选行|临床选段|临床选栏|机制栏)[）)]")

# Maps NHC Pathway Specialty -> compatible Merck discipline names (gives high priority when matching)
SPECIALTY_DISCIPLINE_MAP: dict[str, set[str]] = {
    "普通外科": {"消化系统疾病", "内分泌与代谢性疾病", "肌肉骨骼与结缔组织疾病", "损伤与中毒"},
    "小儿内科": {"儿科学", "呼吸系统疾病", "感染性疾病", "消化系统疾病", "血液系统与肿瘤", "肾脏与泌尿疾病"},
    "小儿外科": {"儿科学", "消化系统疾病", "肾脏与泌尿疾病"},
    "骨科": {"肌肉骨骼与结缔组织疾病", "损伤与中毒", "神经系统疾病"},
    "心血管外科": {"心血管疾病"},
    "心血管系统": {"心血管疾病"},
    "口腔医学": {"耳鼻咽喉及口腔疾病"},
    "耳鼻咽喉科": {"耳鼻咽喉及口腔疾病"},
    "眼科": {"眼部疾病"},
    "神经外科": {"神经系统疾病", "损伤与中毒"},
    "胸外科": {"呼吸系统疾病", "心血管疾病", "消化系统疾病"},
    "消化病": {"消化系统疾病"},
    "妇产科": {"妇产科学"},
    "泌尿外科": {"肾脏与泌尿疾病", "血液系统与肿瘤"},
    "呼吸病": {"呼吸系统疾病"},
    "内分泌病与代谢病": {"内分泌与代谢性疾病", "营养性疾病"},
    "肾脏病": {"肾脏与泌尿疾病"},
    "血液病": {"血液系统与肿瘤"},
    "皮肤性病学": {"皮肤病", "感染性疾病"},
}

SURGICAL_KEYWORD_RE = re.compile(
    r"(?:手术|切除|摘除|植入|置换|成形|修补|固定|吻合|造口|引流|清创|穿刺|活检|"
    r"介入|消融|封堵|球囊|支架|腹腔镜|胸腔镜|宫腔镜|关节镜|内镜|微创|剖宫产|"
    r"截骨|矫形|松解|取石|碎石|剥脱|搭桥|分流)"
)

PATHWAY_SYNONYMS: dict[str, list[str]] = {
    "白内障囊外摘除联合人工晶体植入术": ["白内障"],
    "超声乳化白内障吸除联合人工晶体植入术": ["白内障"],
    "老年性白内障": ["白内障"],
    "年龄相关性白内障": ["白内障"],
    "原发性急性闭角型青光眼": ["青光眼", "闭角型青光眼"],
    "原发性开角型青光眼": ["青光眼", "开角型青光眼"],
    "孔源性视网膜脱离": ["视网膜脱离"],
    "计划性剖宫产": ["剖宫产"],
    "胎膜早破行阴道分娩": ["胎膜早破"],
    "完全性前置胎盘": ["前置胎盘"],
    "急性单纯性阑尾炎": ["阑尾炎"],
    "急性化脓性阑尾炎": ["阑尾炎"],
    "腹股沟疝": ["腹壁疝"],
    "成人腹股沟疝": ["腹壁疝"],
    "胃十二指肠溃疡穿孔": ["消化性溃疡病"],
    "结节性甲状腺肿": ["简单无毒性甲状腺肿"],
    "甲状腺癌": ["甲状腺癌"],
    "垂体催乳素瘤": ["垂体病变", "泌乳素瘤", "高催乳素血症"],
    "主动脉瓣置换及升主动脉置换术": ["主动脉瓣", "主动脉夹层"],
    "二尖瓣关闭不全成形修复术": ["二尖瓣反流"],
    "二尖瓣关闭不全，三尖瓣关闭不全成形修复术": ["二尖瓣反流", "三尖瓣反流"],
    "二尖瓣手术和房颤手术": ["二尖瓣狭窄", "二尖瓣反流", "心房颤动"],
    "二尖瓣手术，三尖瓣手术和房颤手术": ["二尖瓣狭窄", "三尖瓣反流", "心房颤动"],
    "二尖瓣置换合并三尖瓣成形手术": ["二尖瓣狭窄", "三尖瓣反流"],
    "心脏黏液瘤切除术": ["心脏肿瘤"],
    "心房间隔缺损": ["房间隔缺损"],
    "心室间隔缺损": ["室间隔缺损"],
    "动脉导管未闭": ["动脉导管未闭"],
    "慢性扁桃体炎": ["咽扁桃体炎"],
    "慢性鼻-鼻窦炎": ["鼻窦炎"],
    "原发性支气管肺癌": ["肺癌"],
    "支气管肺癌": ["肺癌"],
    "股骨颈骨折": ["髋部骨折"],
    "股骨粗隆间骨折": ["髋部骨折"],
    "腰椎间盘突出症": ["髓核突出", "腰痛"],
    "颈椎病": ["颈髓压迫", "颈、背痛"],
    "良性前列腺增生": ["良性前列腺增生"],
    "肾结石": ["泌尿系结石"],
    "输尿管结石": ["泌尿系结石"],
    "食管癌": ["食管癌"],
    "胃癌": ["胃癌"],
    "结肠癌": ["结直肠癌"],
    "直肠癌": ["结直肠癌"],
    "原发性肝癌": ["肝细胞癌"],
    "乳腺癌": ["乳腺癌"],
    "下颌前突畸形": ["错牙合"],
    "慢性胆囊炎": ["胆囊炎", "胆石症"],
    "胆囊结石": ["胆石症"],
    "胆总管结石": ["胆总管结石和胆管炎"],
}


def open_sqlite_ro(path: Path) -> sqlite3.Connection:
    if not path.is_file():
        raise FileNotFoundError(f"Missing SQLite database: {path}")
    uri = path.resolve().as_uri() + "?mode=ro&immutable=1"
    try:
        con = sqlite3.connect(uri, uri=True)
    except sqlite3.OperationalError:
        con = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    return con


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
    return clean_clinical_text(t)


def clean_clinical_text(text: str) -> str:
    """Strip internal proofreading/OCR annotations while keeping genuine medical parentheticals and footnote refs."""
    if not text:
        return ""
    # Unwrap direct grammatical noun replacements like 或者〔编校：局部使用医用肉毒毒素制剂〕
    t = re.sub(r"(或者|有时可)〔编校：([^〕；。]+)〕", r"\1\2", text)

    def _replace_bracket(match: re.Match[str]) -> str:
        inner = match.group(1).strip()
        if FOOTNOTE_MARKER_RE.match(inner):
            return f"（{inner}）"
        if EDITORIAL_INNER_RE.search(inner):
            return ""
        # Keep short genuine anatomical/unit/acronym glosses inside standard parentheses
        if len(inner) <= 36 and not re.search(r"校|原印|原书|底本|OCR|页", inner):
            return f"（{inner}）"
        return ""

    t = EDITORIAL_BRACKET_RE.sub(_replace_bracket, t)
    # Remove any leftover stray editorial lines or punctuation artifacts
    t = re.sub(r"（[，、；：\s]*）", "", t)
    t = re.sub(r"[ \t]+\n", "\n", t)
    t = re.sub(r"\n{3,}", "\n\n", t)
    t = re.sub(r"([，。；：]){2,}", r"\1", t)
    return t.strip()


def clean_heading_text(heading: str) -> str:
    h = clean_clinical_text(heading or "")
    h = HEADING_EXCERPT_SUFFIX_RE.sub("", h)
    return re.sub(r"[\s\u3000]+", " ", h).strip()


def resolve_conjectures(body: str, proposals: list[str]) -> str:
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
    h = clean_heading_text(raw_heading or "")
    if h.startswith("〔检索〕"):
        return "", h[4:].strip()
    if h in ("条目起始", "概述", "总论", "条目摘要"):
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
    return clean_clinical_text(re.sub(r"\s+", " ", t).strip())


def norm_match(text: str) -> str:
    return re.sub(r"[\s，。、；：（）()\[\]【】「」“”\"'·—\-]+", "", text or "")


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


def export_webp_asset(
    raw_bytes: bytes,
    out_path: Path,
    crop_box: tuple[int, int, int, int] | None = None,
    rotation: int = 0,
) -> tuple[int, int]:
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


def extract_topic_figures(
    con_merged: sqlite3.Connection,
    con_clinical: sqlite3.Connection,
    fig_dir: Path,
) -> tuple[dict[int, list[dict[str, Any]]], set[int], dict[str, dict[str, Any]]]:
    """Extract genuine inline diagrams, clinical color plates, and figure crops (never duplicate table scans)."""
    fig_dir.mkdir(parents=True, exist_ok=True)
    figs_by_item: dict[int, list[dict[str, Any]]] = defaultdict(list)

    # Map figure numbers -> descriptive headings from db_clinical.paragraphs (kind='原图')
    fig_title_by_num: dict[tuple[int, str], str] = {}
    for pr in con_clinical.execute(
        "SELECT item_id, heading FROM paragraphs WHERE kind='原图' AND heading <> ''"
    ):
        h = clean_clinical_text(pr["heading"] or "")
        m = re.match(r"^(图\d+-\d+)", h)
        if m and len(h) > len(m.group(1)):
            fig_title_by_num[(int(pr["item_id"]), m.group(1))] = h

    # 1. Minipage figures from book_section_tex (276 genuine figures + clinical color plates)
    tex_rows = con_merged.execute(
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
        for m in matches:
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

    png_blobs: dict[str, bytes] = {}
    if needed_png_paths:
        for pr in con_merged.execute("SELECT path, data FROM book_assets WHERE mime='image/png'"):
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
    fb_rows = con_merged.execute(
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
        for sr in con_merged.execute("SELECT path, data FROM book_assets WHERE mime='image/jpeg'"):
            if sr["path"] in needed_sheets:
                sheet_blobs[sr["path"]] = sr["data"]

    for idx, r in enumerate(fb_rows):
        tid = int(r["item_id"])
        raw_label = (r["label"] or "").strip()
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
        rich_caption = fig_title_by_num.get((tid, raw_label), raw_label)
        figs_by_item[tid].append(
            {
                "kind": "crop",
                "label": raw_label,
                "caption": rich_caption,
                "sec_heading": "",
                "prev_hint": "",
                "next_hint": "",
                "src": f"/figures/{fname}",
                "width": w,
                "height": h,
                "placed": False,
            }
        )

    # 3. Direct named illustrations in db_clinical (e.g. M475 图339-1 蝮蛇鉴别)
    direct_figs_by_rec: dict[str, dict[str, Any]] = {}
    for ir in con_clinical.execute(
        """
        SELECT il.record_id, il.item_id, il.path, il.caption, img.data
        FROM illustrations il
        JOIN images img ON img.path = il.path
        WHERE il.record_id = 'M475'
        """
    ):
        rec_id = ir["record_id"]
        stem = Path(ir["path"]).stem
        out_file = fig_dir / f"{stem}.webp"
        w, h = export_webp_asset(ir["data"], out_file)
        direct_figs_by_rec[rec_id] = {
            "type": "figure",
            "src": f"/figures/{stem}.webp",
            "caption": clean_clinical_text(ir["caption"] or ""),
            "width": w,
            "height": h,
        }

    return figs_by_item, crop_items, direct_figs_by_rec


def build_table_from_cells(
    cells_rows: list[sqlite3.Row], footnotes: list[str]
) -> dict[str, Any] | None:
    if not cells_rows:
        return None
    grid_map: dict[int, dict[int, str]] = defaultdict(dict)
    max_col = 0
    for c in cells_rows:
        rno = int(c["row_no"])
        cno = int(c["col_no"])
        max_col = max(max_col, cno)
        grid_map[rno][cno] = clean_cell(c["body"] or "")
    if not grid_map or max_col == 0:
        return None
    ordered_rows: list[list[str]] = []
    for rno in sorted(grid_map.keys()):
        row_cells = [grid_map[rno].get(ci, "") for ci in range(1, max_col + 1)]
        ordered_rows.append(row_cells)
    headers = ordered_rows[0]
    body_rows = ordered_rows[1:] if len(ordered_rows) > 1 else []
    tbl: dict[str, Any] = {"type": "table", "headers": headers, "rows": body_rows}
    if footnotes:
        tbl["footnotes"] = footnotes
    return tbl


def normalize_pathway_vertical_label(text: str) -> str:
    t = text.strip()
    if "\n" in t and all(len(part.strip()) <= 3 for part in t.splitlines() if part.strip()):
        return "".join(part.strip() for part in t.splitlines() if part.strip())
    return re.sub(r"[ \t]+", " ", t).strip()


def clean_pathway_heading(raw: str) -> str:
    h = (raw or "").strip()
    h = re.sub(r"^一、.*?标准住院流程$", "标准住院流程", h)
    return h


def classify_pathway_stage(heading: str) -> str:
    h = heading or ""
    if re.search(r"术前|用药（术前）|抗菌药物", h):
        return "术前准备"
    if re.search(r"手术|麻醉|术后|住院期间.*治疗|治疗方案|选择用药|化疗", h):
        return "手术与治疗"
    if re.search(r"出院|随访|复诊", h):
        return "术后与出院"
    if re.search(r"变异", h):
        return "变异分析"
    return "诊断与入径"


def compile_pathways(
    con_res: sqlite3.Connection,
    catalog_topics: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[int, list[dict[str, Any]]]]:
    """Compile all 224 NHC 2019 clinical/surgical pathways and link bidirectionally to Merck topics."""
    pw_items = con_res.execute(
        "SELECT id, title, discipline FROM items WHERE source_id=3 ORDER BY id"
    ).fetchall()

    # Fetch codes for pathways
    pw_codes_map: dict[int, list[tuple[str, str]]] = defaultdict(list)
    for cr in con_res.execute(
        """
        SELECT c.item_id, c.system, c.code
        FROM codes c
        JOIN items i ON i.id = c.item_id
        WHERE i.source_id = 3
        ORDER BY c.item_id, c.system, c.code
        """
    ):
        pw_codes_map[int(cr["item_id"])].append((cr["system"].strip(), cr["code"].strip()))

    # Fetch passages for pathways
    pw_passages_map: dict[int, list[sqlite3.Row]] = defaultdict(list)
    for pr in con_res.execute(
        """
        SELECT p.item_id, p.id, p.kind, p.context, p.heading, p.body
        FROM passages p
        JOIN items i ON i.id = p.item_id
        WHERE i.source_id = 3
        ORDER BY p.item_id, p.id
        """
    ):
        pw_passages_map[int(pr["item_id"])].append(pr)

    # Fetch schedule tables for pathways
    pw_tables_map: dict[int, dict[int, list[sqlite3.Row]]] = defaultdict(lambda: defaultdict(list))
    for tc in con_res.execute(
        """
        SELECT tc.item_id, tc.table_no, tc.row_no, tc.col_no, tc.col_span, tc.vertical_merge, tc.body
        FROM table_cells tc
        JOIN items i ON i.id = tc.item_id
        WHERE i.source_id = 3
        ORDER BY tc.item_id, tc.table_no, tc.row_no, tc.col_no
        """
    ):
        pw_tables_map[int(tc["item_id"])][int(tc["table_no"])].append(tc)

    # Build Merck lookup indices for bidirectional cross-linking
    merck_by_id: dict[int, dict[str, Any]] = {t["id"]: t for t in catalog_topics}
    merck_icd_full: dict[str, list[int]] = defaultdict(list)
    merck_icd3: dict[str, list[int]] = defaultdict(list)
    for t in catalog_topics:
        for code in t.get("c", []):
            uc = code.strip().upper()
            if not uc:
                continue
            merck_icd_full[uc].append(t["id"])
            merck_icd3[uc.split(".")[0]].append(t["id"])

    def norm_disease(s: str) -> str:
        s2 = re.sub(r"[\s（）()·、，,\-—/]+", "", s)
        s2 = re.sub(
            r"(?:临床路径|2019年版|手术治疗|外科治疗|内科治疗|住院|原发性|小儿|儿童|成人|老年性|急性|慢性|完全性|计划性|单纯性|化脓性)",
            "",
            s2,
        )
        return s2

    merck_norm_titles = [(t["id"], t["t"], norm_disease(t["t"]), t["d"], t["ch"]) for t in catalog_topics]

    icd10_inline_re = re.compile(r"ICD[-–—]?10\s*[：:]\s*([A-Z]\d{2}(?:\.\d+)?(?:\s*[/／,、-]\s*[A-Z]?\d{2,3}(?:\.\d+)?)*)")
    icd9_inline_re = re.compile(r"ICD[-–—]?9[-–—]?CM[-–—]?3\s*[：:]\s*([0-9.xX]+(?:\s*[/／,、～\-]\s*[0-9.xX]+)*)")
    stay_re = re.compile(r"标准住院日(?:（[^）]+）)?(?:为|约为)?\s*([^。；\n]+)")
    proc_re = re.compile(r"(?:^|，|。|；|\s)(?:行|拟行|择期行)([^。；\n（）()]{3,38}?(?:术|治疗|切除|置换|修补|成形|移植|固定|剖宫产|分娩|介入|造影|消融|取石|引流|活检))")

    specialty_counts: dict[str, dict[str, int]] = defaultdict(lambda: {"count": 0, "surgical": 0})
    pathways_catalog: list[dict[str, Any]] = []
    pathways_full: list[dict[str, Any]] = []
    topic_to_pathways: dict[int, list[dict[str, Any]]] = defaultdict(list)

    for row in pw_items:
        pwid = int(row["id"])
        title = row["title"].strip()
        specialty = row["discipline"].strip()
        raw_passages = pw_passages_map.get(pwid, [])
        raw_codes = pw_codes_map.get(pwid, [])

        icd10_list: list[str] = []
        icd9_list: list[str] = []
        for sys_name, code_val in raw_codes:
            uc = code_val.upper()
            if sys_name.upper().startswith("ICD-9"):
                if uc not in icd9_list:
                    icd9_list.append(uc)
            else:
                # Filter ICD-O morphology codes like M82710/0 unless musculoskeletal M80-M85
                if re.match(r"^M8\d{3,}", uc):
                    continue
                if uc not in icd10_list:
                    icd10_list.append(uc)

        # Build clean text sections from 路径段落
        sections: list[dict[str, Any]] = []
        cur_heading: str | None = None
        cur_items: list[str] = []

        stay_days = ""
        procedure = title if re.search(r"术$", title) else ""
        all_prose_parts: list[str] = []

        for pr in raw_passages:
            if pr["kind"] != "路径段落":
                continue
            body = re.sub(r"[ \t]+", " ", (pr["body"] or "").strip())
            if not body:
                continue
            raw_head = (pr["heading"] or "").strip()
            ctx = (pr["context"] or "").strip()

            # Skip cover title lines and form header echoes before schedule table
            if raw_head == "文首":
                if (
                    body == title
                    or body == f"{title}临床路径"
                    or body in ("（2019年版）", "(2019年版)")
                    or body.endswith("临床路径")
                ):
                    continue
                if not raw_head or raw_head == "文首":
                    raw_head = "概述"

            if "临床路径表单" in ctx or "临床路径表单" in raw_head:
                # Extract metadata like 标准住院日 / 适用对象 from form header before skipping
                sm = stay_re.search(body)
                if sm and not stay_days:
                    stay_days = sm.group(1).strip()
                continue

            disp_h = clean_pathway_heading(raw_head)
            if not disp_h:
                disp_h = "临床路径说明"

            # Extract structured clinical metadata
            for m in icd10_inline_re.finditer(body):
                for tok in re.split(r"[/／,、]+", m.group(1)):
                    tok_c = tok.strip().upper()
                    if re.match(r"^[A-Z]\d{2}", tok_c) and tok_c not in icd10_list:
                        icd10_list.append(tok_c)
            for m in icd9_inline_re.finditer(body):
                for tok in re.split(r"[/／,、]+", m.group(1)):
                    tok_c = tok.strip()
                    if tok_c and tok_c not in icd9_list:
                        icd9_list.append(tok_c)
            if not stay_days:
                sm = stay_re.search(body)
                if sm:
                    cand = sm.group(1).strip()
                    if len(cand) <= 24:
                        stay_days = cand
            if not procedure:
                pm = proc_re.search(body)
                if pm:
                    cand_p = pm.group(1).strip("（()）：: ")
                    if len(cand_p) >= 4:
                        procedure = cand_p

            # Skip lines that just repeat the section heading
            if norm_match(body) == norm_match(raw_head) or norm_match(body) == norm_match(disp_h):
                if disp_h != cur_heading:
                    if cur_heading is not None and cur_items:
                        sections.append(
                            {
                                "heading": cur_heading,
                                "stage": classify_pathway_stage(cur_heading),
                                "items": cur_items,
                            }
                        )
                    cur_heading = disp_h
                    cur_items = []
                continue

            if cur_heading != disp_h:
                if cur_heading is not None and cur_items:
                    sections.append(
                        {
                            "heading": cur_heading,
                            "stage": classify_pathway_stage(cur_heading),
                            "items": cur_items,
                        }
                    )
                cur_heading = disp_h
                cur_items = []

            cur_items.append(body)
            all_prose_parts.append(body)

        if cur_heading is not None and cur_items:
            sections.append(
                {
                    "heading": cur_heading,
                    "stage": classify_pathway_stage(cur_heading),
                    "items": cur_items,
                }
            )

        # Build inpatient schedule tables from table_cells
        schedules: list[dict[str, Any]] = []
        tbl_dict = pw_tables_map.get(pwid, {})
        for tno in sorted(tbl_dict.keys()):
            tcells = tbl_dict[tno]
            rows_map: dict[int, dict[int, str]] = defaultdict(dict)
            max_c = 0
            for cell in tcells:
                rno = int(cell["row_no"])
                cno = int(cell["col_no"])
                cspan = max(1, int(cell["col_span"] or 1))
                max_c = max(max_c, cno + cspan - 1)
                txt = normalize_pathway_vertical_label(cell["body"] or "")
                # Skip form signature/discharge/variation meta footer lines embedded at row end if blank boilerplate
                if cell["vertical_merge"] == "continue" and not txt:
                    continue
                rows_map[rno][cno] = txt

            if not rows_map or max_c == 0:
                continue
            ordered = []
            for rno in sorted(rows_map.keys()):
                row_vals = [rows_map[rno].get(ci, "") for ci in range(1, max_c + 1)]
                # Forward-fill empty col 1 if multi-row merge for same category except signature lines
                if any(v.strip() for v in row_vals):
                    ordered.append(row_vals)
            if not ordered:
                continue
            # Filter noisy form boilerplate header rows if table starts with "适用对象：..." single spanning line
            while len(ordered) > 2 and (
                ordered[0][0].startswith("适用对象")
                or ordered[0][0].startswith("患者姓名")
                or ordered[0][0].startswith("住院日期")
            ):
                ordered.pop(0)
            if len(ordered) < 2:
                continue
            headers = ordered[0]
            body_rows = ordered[1:]
            # Drop trailing signature-only boilerplate row ("医师签名..." without schedule content)
            while body_rows and all(
                (c == "" or "医师签名" in c or "护士签名" in c) for c in body_rows[-1]
            ):
                body_rows.pop()
            if body_rows:
                schedules.append({"headers": headers, "rows": body_rows})

        joined_headings = " ".join(s["heading"] for s in sections)
        is_surgical = bool(
            icd9_list
            or SURGICAL_KEYWORD_RE.search(procedure)
            or SURGICAL_KEYWORD_RE.search(title)
            or ("术前" in joined_headings)
            or ("手术日" in joined_headings)
        )

        # Match pathway to Merck topics (scored ranking)
        compat_disc = SPECIALTY_DISCIPLINE_MAP.get(specialty, set())
        candidate_scores: dict[int, float] = defaultdict(float)

        for code in icd10_list:
            uc = code.upper()
            p3 = uc.split(".")[0]
            if re.match(r"^M8[0-9]{2,}", p3) and specialty not in ("骨科", "内分泌病与代谢病"):
                continue
            for mid in merck_icd_full.get(uc, []):
                candidate_scores[mid] += 120.0
            for mid in merck_icd3.get(p3, []):
                candidate_scores[mid] += 65.0

        pw_norm = norm_disease(title)
        syn_targets = [norm_match(x) for x in PATHWAY_SYNONYMS.get(title, [])]
        for tid, t_title, t_norm, t_disc, t_ch in merck_norm_titles:
            if t_title == title:
                candidate_scores[tid] += 200.0
            elif syn_targets and any(st == norm_match(t_title) or (len(st) >= 3 and st in norm_match(t_title)) for st in syn_targets):
                candidate_scores[tid] += 140.0
            elif len(pw_norm) >= 3 and len(t_norm) >= 2:
                if pw_norm == t_norm:
                    candidate_scores[tid] += 130.0
                elif len(t_norm) >= 3 and t_norm in pw_norm:
                    candidate_scores[tid] += 70.0
                elif pw_norm in t_norm:
                    candidate_scores[tid] += 60.0

        # Apply discipline boost & adult-topic preference (unless pediatric pathway)
        is_ped_pw = "小儿" in specialty or "儿童" in title or "新生儿" in title or "乳牙" in title
        ranked_topics: list[tuple[float, int]] = []
        for mid, base_score in candidate_scores.items():
            if base_score < 60.0:
                continue
            mt = merck_by_id[mid]
            score = base_score
            if mt["d"] in compat_disc:
                score += 28.0
            if not is_ped_pw and mt["ch"] != "ch-19":
                score += 18.0
            if is_ped_pw and mt["ch"] == "ch-19":
                score += 22.0
            ranked_topics.append((score, mid))

        ranked_topics.sort(key=lambda x: (-x[0], x[1]))
        # Deduplicate topics with identical titles keeping highest score
        related_topics: list[dict[str, Any]] = []
        seen_t_titles: set[str] = set()
        for _, mid in ranked_topics:
            mt = merck_by_id[mid]
            if mt["t"] in seen_t_titles:
                continue
            seen_t_titles.add(mt["t"])
            related_topics.append({"id": mid, "title": mt["t"], "discipline": mt["d"]})
            topic_to_pathways[mid].append(
                {
                    "id": pwid,
                    "title": title,
                    "specialty": specialty,
                    "isSurgical": is_surgical,
                    "stayDays": stay_days,
                    "procedure": procedure,
                }
            )
            if len(related_topics) >= 4:
                break

        summary_src = all_prose_parts[0] if all_prose_parts else (sections[0]["heading"] if sections else title)
        summary = re.sub(r"\s+", " ", summary_src).strip()
        summary = summary[:115] + ("…" if len(summary) > 115 else "")

        specialty_counts[specialty]["count"] += 1
        if is_surgical:
            specialty_counts[specialty]["surgical"] += 1

        pathways_catalog.append(
            {
                "id": pwid,
                "t": title,
                "sp": specialty,
                "sg": is_surgical,
                "pr": procedure,
                "st": stay_days,
                "c10": icd10_list[:5],
                "c9": icd9_list[:5],
                "s": summary,
                "rt": related_topics,
            }
        )
        pathways_full.append(
            {
                "id": pwid,
                "title": title,
                "specialty": specialty,
                "isSurgical": is_surgical,
                "procedure": procedure,
                "stayDays": stay_days,
                "icd10": icd10_list[:8],
                "icd9cm3": icd9_list[:8],
                "relatedTopics": related_topics,
                "sections": sections,
                "schedules": schedules,
            }
        )

    specialties_meta = [
        {
            "name": sp,
            "count": info["count"],
            "surgicalCount": info["surgical"],
        }
        for sp, info in sorted(specialty_counts.items(), key=lambda kv: (-kv[1]["count"], kv[0]))
    ]
    return specialties_meta, pathways_catalog, pathways_full, topic_to_pathways


def compile_manual(
    clinical_db: Path,
    merged_db: Path,
    research_db: Path,
    out_dir: Path,
    fig_dir: Path,
) -> None:
    con_clinical = open_sqlite_ro(clinical_db)
    con_merged = open_sqlite_ro(merged_db)
    con_res = open_sqlite_ro(research_db)

    figs_by_item, crop_item_ids, direct_figs_by_rec = extract_topic_figures(
        con_merged, con_clinical, fig_dir
    )

    chapters_rows = con_merged.execute("SELECT id, title FROM chapters ORDER BY id").fetchall()
    chapter_by_title = {r["title"]: int(r["id"]) for r in chapters_rows}
    chapters_meta = [
        {"id": f"ch-{int(r['id']):02d}", "num": int(r["id"]), "title": r["title"]}
        for r in chapters_rows
    ]

    # Disease children mapping (from merged DB)
    children_map: dict[int, list[int]] = defaultdict(list)
    for r in con_merged.execute(
        "SELECT parent_id, child_id FROM disease_children ORDER BY parent_id, ordinal"
    ):
        children_map[int(r["parent_id"])].append(int(r["child_id"]))

    # Conjectures keyed by paragraph_id (for fallback paragraphs from merged DB)
    conj_by_para: dict[int, list[str]] = defaultdict(list)
    for r in con_merged.execute(
        """
        SELECT eb.paragraph_id, ec.proposed
        FROM edition_conjectures ec
        JOIN edition_blocks eb ON eb.source_id = ec.source_id
        ORDER BY eb.paragraph_id, ec.ordinal
        """
    ):
        conj_by_para[int(r["paragraph_id"])].append(r["proposed"])

    # Aliases & ICD-10 codes (from merged DB)
    aliases_by_title: dict[str, set[str]] = defaultdict(set)
    for r in con_merged.execute("SELECT alias, expansion FROM aliases"):
        aliases_by_title[r["expansion"].strip().lower()].add(r["alias"].strip())

    aliases_by_item: dict[int, set[str]] = defaultdict(set)
    for r in con_merged.execute("SELECT alias, item_id FROM manual_topic_aliases"):
        aliases_by_item[int(r["item_id"])].add(r["alias"].strip())

    codes_by_item: dict[int, list[str]] = defaultdict(list)
    for r in con_merged.execute(
        "SELECT item_id, code FROM codes ORDER BY item_id, system, code"
    ):
        code_str = str(r["code"]).strip()
        if code_str and code_str not in codes_by_item[int(r["item_id"])]:
            codes_by_item[int(r["item_id"])].append(code_str)

    # Topics ordered canonically by db_clinical.position
    topics_rows = con_clinical.execute(
        "SELECT id, position, title, discipline, scope FROM topics ORDER BY position, id"
    ).fetchall()
    topic_title_map = {int(r["id"]): r["title"].strip() for r in topics_rows}

    # Preload structured table cells & authentic book footnotes from db_clinical
    cells_by_rec: dict[str, list[sqlite3.Row]] = defaultdict(list)
    for cr in con_clinical.execute(
        "SELECT record_id, row_no, col_no, body FROM cells ORDER BY record_id, row_no, col_no"
    ):
        cells_by_rec[cr["record_id"]].append(cr)

    notes_by_rec: dict[str, list[str]] = defaultdict(list)
    for nr in con_clinical.execute(
        "SELECT record_id, body FROM notes WHERE kind IN ('原表注', '表注', '缩写') ORDER BY rowid"
    ):
        nb = clean_clinical_text(nr["body"] or "")
        if nb:
            notes_by_rec[nr["record_id"]].append(nb)

    # Group clinical paragraphs (excluding editorial notes)
    clinical_paras_by_item: dict[int, list[sqlite3.Row]] = defaultdict(list)
    clinical_len_by_item: dict[int, int] = defaultdict(int)
    for r in con_clinical.execute(
        """
        SELECT id, item_id, position, kind, heading, body
        FROM paragraphs
        WHERE kind <> '校注'
        ORDER BY item_id, position
        """
    ):
        tid = int(r["item_id"])
        clinical_paras_by_item[tid].append(r)
        clinical_len_by_item[tid] += len((r["body"] or "").strip())

    # Group merged fallback paragraphs (excluding editorial notes)
    merged_paras_by_item: dict[int, list[sqlite3.Row]] = defaultdict(list)
    merged_len_by_item: dict[int, int] = defaultdict(int)
    for r in con_merged.execute(
        """
        SELECT item_id, paragraph_id, heading, body, kind, phases
        FROM book_paragraphs
        WHERE review_state <> '原整理本编校说明'
        ORDER BY item_id, paragraph_id
        """
    ):
        tid = int(r["item_id"])
        merged_paras_by_item[tid].append(r)
        merged_len_by_item[tid] += len((r["body"] or "").strip())

    out_chapters_dir = out_dir / "chapters"
    out_chapters_dir.mkdir(parents=True, exist_ok=True)

    topics_by_chapter: dict[int, list[dict[str, Any]]] = defaultdict(list)
    catalog_topics: list[dict[str, Any]] = []
    fulltext_records: list[dict[str, Any]] = []
    chapter_counts: dict[int, int] = defaultdict(int)

    fallback_used = 0
    cells_tables_used = 0
    footnotes_attached = 0

    for tr in topics_rows:
        tid = int(tr["id"])
        title = tr["title"].strip()
        discipline = tr["discipline"].strip()
        scope = (tr["scope"] or "").strip()
        ch_num = chapter_by_title.get(discipline, 1)
        ch_id = f"ch-{ch_num:02d}"
        chapter_counts[ch_num] += 1

        c_paras = clinical_paras_by_item.get(tid, [])
        m_paras = merged_paras_by_item.get(tid, [])
        c_len = clinical_len_by_item.get(tid, 0)
        m_len = merged_len_by_item.get(tid, 0)

        # Prefer complete merged content only if clinical DB has zero paragraphs while merged DB has content
        use_merged_fallback = bool(m_paras and len(c_paras) == 0)
        if use_merged_fallback:
            fallback_used += 1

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
        source_rows = m_paras if use_merged_fallback else c_paras

        for pr in source_rows:
            kind = pr["kind"]
            if use_merged_fallback:
                pid = int(pr["paragraph_id"])
                body_raw = resolve_conjectures(pr["body"] or "", conj_by_para.get(pid, []))
                rec_id = ""
                explicit_phase = pr["phases"] or ""
            else:
                rec_id = str(pr["id"])
                body_raw = pr["body"] or ""
                explicit_phase = ""

            if kind == "原图" and re.fullmatch(r"图\d+-\d+", body_raw.strip()):
                continue

            body = clean_clinical_text(body_raw)
            if not body and rec_id not in cells_by_rec:
                continue
            if kind in ("标题", "条目标题") and norm_match(body) == norm_match(title):
                continue
            if tid in crop_item_ids and kind == "版面文字":
                continue

            disp_heading, implicit_phase = normalize_heading(pr["heading"])
            row_phases = classify_phases(
                disp_heading or pr["heading"] or "",
                ",".join(filter(None, [explicit_phase, implicit_phase])),
            )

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

            # Direct illustration block (e.g. M475 图339-1)
            if rec_id in direct_figs_by_rec:
                flush_pipes()
                flush_bullets()
                current_blocks.append(direct_figs_by_rec[rec_id])

            # Explicit [图...] / [插图...] placeholder paragraph -> minipage figure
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

            # Structured cells table (from db_clinical.cells)
            if not use_merged_fallback and rec_id in cells_by_rec:
                flush_pipes()
                flush_bullets()
                tbl = build_table_from_cells(
                    cells_by_rec[rec_id], notes_by_rec.get(rec_id, [])
                )
                if tbl:
                    cells_tables_used += 1
                    if tbl.get("footnotes"):
                        footnotes_attached += 1
                    current_blocks.append(tbl)
                continue

            # Tab-delimited table
            if kind in ("表格", "表格续行", "原图") and "\t" in body:
                flush_pipes()
                flush_bullets()
                t_rows = [
                    [clean_cell(c) for c in line.split("\t")]
                    for line in body.splitlines()
                    if line.strip()
                ]
                if t_rows:
                    hdr = t_rows[0] if kind in ("表格", "原图") else []
                    bdy = t_rows[1:] if kind in ("表格", "原图") and len(t_rows) > 1 else t_rows
                    tbl_obj: dict[str, Any] = {"type": "table", "headers": hdr, "rows": bdy}
                    if notes_by_rec.get(rec_id):
                        tbl_obj["footnotes"] = notes_by_rec[rec_id]
                        footnotes_attached += 1
                    current_blocks.append(tbl_obj)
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

        # Place remaining minipage & crop figures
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

        # Fold adjacent "图中标注..." legend into figure block, merge identical-header consecutive tables, & drop duplicate short tail line
        for sec in sections:
            blks = sec["blocks"]
            new_blks: list[dict[str, Any]] = []
            i = 0
            while i < len(blks):
                cur_b = blks[i]
                if (
                    cur_b["type"] == "table"
                    and len(new_blks) > 0
                    and new_blks[-1]["type"] == "table"
                    and new_blks[-1]["headers"] == cur_b["headers"]
                    and cur_b["headers"]
                    and not new_blks[-1].get("footnotes")
                    and not cur_b.get("footnotes")
                ):
                    new_blks[-1]["rows"].extend(cur_b["rows"])
                    i += 1
                    continue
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

        child_ids = children_map.get(tid, [])
        children_info = [
            {"id": cid, "title": topic_title_map[cid]}
            for cid in child_ids
            if cid in topic_title_map
        ]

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
                    for fn in blk.get("footnotes", []):
                        parts.append(fn)
            joined = re.sub(r"\s+", " ", " ".join(parts)).strip()
            if joined:
                sec_texts.append([sec["heading"], ",".join(sec["phases"]), joined])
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

    # Compile 224 NHC 2019 pathways & link back into Merck topics
    specialties_meta, pathways_catalog, pathways_full, topic_to_pathways = compile_pathways(
        con_res, catalog_topics
    )

    for ch_num, topic_list in topics_by_chapter.items():
        for tp in topic_list:
            rpw = topic_to_pathways.get(tp["id"])
            if rpw:
                tp["relatedPathways"] = rpw[:4]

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

    # Compile 12 clinical appendices (strip internal 校勘 notes)
    app_rows = con_clinical.execute(
        "SELECT id, appendix, title, intro_json, columns_json, notes FROM appendices ORDER BY id"
    ).fetchall()
    appendices_full: list[dict[str, Any]] = []
    appendices_meta: list[dict[str, Any]] = []

    for ar in app_rows:
        aid = int(ar["id"])
        group_id = int(ar["appendix"])
        group_title = APPENDIX_GROUP_LABELS.get(group_id, f"附录 {group_id}")
        intro_list = [clean_clinical_text(x) for x in json.loads(ar["intro_json"]) if clean_clinical_text(x)]
        columns = [clean_clinical_text(x) for x in json.loads(ar["columns_json"])]
        notes_list = [
            clean_clinical_text(n)
            for n in json.loads(ar["notes"])
            if not re.match(r"^(?:校勘|编校|〔编校)[：:\s]", n.strip())
            and "OCR" not in n
            and "原印" not in n
            and "https://" not in n
        ]
        notes_list = [n for n in notes_list if n]

        row_items = con_clinical.execute(
            "SELECT ordinal, group_name, cells_json FROM appendix_rows WHERE section_id=? ORDER BY ordinal",
            (aid,),
        ).fetchall()

        groups: list[dict[str, Any]] = []
        current_group_name: str | None = None
        current_rows: list[list[str]] = []
        for rr in row_items:
            gname = (rr["group_name"] or "").strip()
            cells = [clean_clinical_text(str(c)) for c in json.loads(rr["cells_json"])]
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

    pw_catalog_path = out_dir / "pathways-catalog.json"
    pw_catalog_path.write_text(
        json.dumps(
            {"specialties": specialties_meta, "pathways": pathways_catalog},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )

    pw_full_path = out_dir / "pathways.json"
    pw_full_path.write_text(
        json.dumps(pathways_full, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    max_ch_mb = max(p.stat().st_size / (1024 * 1024) for p in out_chapters_dir.glob("*.json"))
    fig_files = list(fig_dir.glob("*.webp"))
    fig_mb = sum(p.stat().st_size for p in fig_files) / (1024 * 1024)
    total_placed_figs = sum(
        sum(1 for blk in sec["blocks"] if blk["type"] == "figure")
        for tlist in topics_by_chapter.values()
        for tp in tlist
        for sec in tp["sections"]
    )
    linked_pw = sum(1 for pw in pathways_catalog if pw["rt"])
    linked_topics = len(topic_to_pathways)
    print(
        f"Compiled {len(catalog_topics)} topics ({fallback_used} merged-fallback, "
        f"{cells_tables_used} cells-tables, {footnotes_attached} tables with footnotes), "
        f"{len(appendices_full)} appendices, {total_placed_figs} inline figures ({len(fig_files)} WebP, {fig_mb:.2f}MB).\n"
        f"Compiled {len(pathways_catalog)} NHC 2019 pathways across {len(specialties_meta)} specialties "
        f"({linked_pw} pathways <-> {linked_topics} Merck topics cross-linked).\n"
        f"Sizes: catalog={catalog_path.stat().st_size/1024:.1f}KB, "
        f"fulltext={fulltext_path.stat().st_size/(1024*1024):.2f}MB, "
        f"pw_catalog={pw_catalog_path.stat().st_size/1024:.1f}KB, "
        f"pw_full={pw_full_path.stat().st_size/(1024*1024):.2f}MB, "
        f"max_chapter={max_ch_mb:.2f}MB"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db-clinical", type=Path, default=DEFAULT_CLINICAL_DB)
    parser.add_argument("--db-merged", type=Path, default=DEFAULT_MERGED_DB)
    parser.add_argument("--db-research", type=Path, default=DEFAULT_RESEARCH_DB)
    parser.add_argument("--out", type=Path, default=OUT_DATA)
    parser.add_argument("--figures", type=Path, default=OUT_FIGURES)
    args = parser.parse_args()
    compile_manual(args.db_clinical, args.db_merged, args.db_research, args.out, args.figures)


if __name__ == "__main__":
    main()
