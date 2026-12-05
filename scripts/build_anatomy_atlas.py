#!/usr/bin/env python3
"""Generate cleaned interactive anatomical SVGs and validated clinical atlas JSON for med.sencium.org."""

from __future__ import annotations

import copy
import io
import json
import re
import tarfile
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import fitz  # PyMuPDF

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_ANATOMY = ROOT_DIR / "public" / "anatomy"
OUT_ATLAS = ROOT_DIR / "public" / "data" / "anatomy-atlas.json"
CATALOG_PATH = ROOT_DIR / "public" / "data" / "catalog.json"
APPENDICES_PATH = ROOT_DIR / "public" / "data" / "appendices.json"

ANATOMOGRAM_TARBALL = (
    "https://registry.npmjs.org/@ebi-gene-expression-group/anatomogram/-/anatomogram-2.4.0.tgz"
)

# Whole-body / macro backdrop structures that softly tint on demand without
# cluttering the resting organ plate or blocking clicks on internal organs.
SYSTEMIC_IDS = {
    "UBERON_0000014",  # skin
    "UBERON_0001021",  # peripheral nerve
    "CL_0000738",      # leukocyte
    "CL_0000236",      # B cell
    "CL_0000084",      # T cell
    "CL_0000623",      # NK cell
    "CL_0000576",      # monocyte
    "CL_0000233",      # platelet
    "UBERON_0000178",  # blood
    "UBERON_0001981",  # blood vessel
    "UBERON_0001637",  # artery
    "UBERON_0001013",  # adipose tissue (heavy hip/thigh silhouette)
    "UBERON_0000029",  # lymph node
    "UBERON_0000956",  # cerebral cortex backdrop (lets lobes receive clicks)
}

# Canonical primary UBERON ID per region when choosing centroid pin location
PRIMARY_PIN_IDS: dict[str, list[str]] = {
    "brain-cns": ["UBERON_0000955", "UBERON_0001870"],
    "eye-vision": ["UBERON_0000970"],
    "ent-oral": ["UBERON_0000167", "UBERON_0001723", "UBERON_0000004"],
    "thyroid-endocrine": ["UBERON_0002046"],
    "lung-airway": ["UBERON_0002048"],
    "heart-vessels": ["UBERON_0000948"],
    "breast": ["UBERON_0000310"],
    "esophagus-stomach": ["UBERON_0000945"],
    "liver-biliary": ["UBERON_0002107"],
    "pancreas-spleen": ["UBERON_0002106", "UBERON_0001264"],
    "intestine-appendix": ["UBERON_0001155", "UBERON_0002108"],
    "kidney-urinary": ["UBERON_0002113"],
    "female-repro": ["UBERON_0000995", "UBERON_0000992"],
    "male-repro": ["UBERON_0002367", "UBERON_0000473"],
    "muscle-bone": ["UBERON_0002481", "UBERON_00024818", "UBERON_0001134"],
}

# UBERON / CL ID -> logical clinical region ID on whole-body views (female / male)
BODY_UBERON_TO_REGION: dict[str, str] = {
    # 1. Brain & CNS (Neurology)
    "UBERON_0000955": "brain-cns",
    "UBERON_0000956": "brain-cns",
    "UBERON_0001870": "brain-cns",
    "UBERON_0000451": "brain-cns",
    "UBERON_0001871": "brain-cns",
    "UBERON_0002037": "brain-cns",
    "UBERON_0002245": "brain-cns",
    "UBERON_0002240": "brain-cns",
    "UBERON_0001021": "brain-cns",
    # 2. Limbic / Mood & Sleep (Psychiatry)
    "UBERON_0002421": "limbic-mind",
    "UBERON_0001954": "limbic-mind",
    "UBERON_0001876": "limbic-mind",
    # 3. Eye & Vision
    "UBERON_0000970": "eye-vision",
    "UBERON_0000966": "eye-vision",
    # 4. ENT & Oral
    "UBERON_0000004": "ent-oral",
    "UBERON_0001706": "ent-oral",
    "UBERON_0001728": "ent-oral",
    "UBERON_0000167": "ent-oral",
    "UBERON_0001723": "ent-oral",
    "UBERON_0002372": "ent-oral",
    "UBERON_0000341": "ent-oral",
    "UBERON_0001044": "ent-oral",
    "UBERON_0001831": "ent-oral",
    "UBERON_0001736": "ent-oral",
    # 5. Thyroid & Endocrine
    "UBERON_0002046": "thyroid-endocrine",
    "UBERON_0000007": "thyroid-endocrine",
    "UBERON_0002369": "thyroid-endocrine",
    # 6. Lung, Airway & Pleura
    "UBERON_0002048": "lung-airway",
    "UBERON_0003126": "lung-airway",
    "UBERON_0002185": "lung-airway",
    "UBERON_0000977": "lung-airway",
    "UBERON_0001103": "lung-airway",
    # 7. Heart & Great Vessels
    "UBERON_0000948": "heart-vessels",
    "UBERON_0002084": "heart-vessels",
    "UBERON_0002079": "heart-vessels",
    "UBERON_0006618": "heart-vessels",
    "UBERON_0002146": "heart-vessels",
    "UBERON_0002135": "heart-vessels",
    "UBERON_0002134": "heart-vessels",
    "UBERON_0000947": "heart-vessels",
    "UBERON_0001621": "heart-vessels",
    "UBERON_0001981": "heart-vessels",
    "UBERON_0001637": "heart-vessels",
    # 8. Breast
    "UBERON_0000310": "breast",
    # 9. Esophagus, Stomach & Duodenum
    "UBERON_0001043": "esophagus-stomach",
    "UBERON_0007650": "esophagus-stomach",
    "UBERON_0000945": "esophagus-stomach",
    "UBERON_0002114": "esophagus-stomach",
    # 10. Liver & Biliary
    "UBERON_0002107": "liver-biliary",
    "UBERON_0002110": "liver-biliary",
    # 11. Pancreas & Spleen
    "UBERON_0001264": "pancreas-spleen",
    "UBERON_0002106": "pancreas-spleen",
    # 12. Intestine, Colon, Appendix & Rectum
    "UBERON_0002108": "intestine-appendix",
    "UBERON_0002116": "intestine-appendix",
    "UBERON_0001153": "intestine-appendix",
    "UBERON_0001154": "intestine-appendix",
    "UBERON_0001155": "intestine-appendix",
    "UBERON_0001052": "intestine-appendix",
    "UBERON_0001135": "intestine-appendix",
    # 13. Kidney & Urinary Tract
    "UBERON_0002113": "kidney-urinary",
    "UBERON_0001225": "kidney-urinary",
    "UBERON_0001255": "kidney-urinary",
    # 14. Female Reproductive
    "UBERON_0000995": "female-repro",
    "UBERON_0001295": "female-repro",
    "UBERON_0000002": "female-repro",
    "UBERON_0012249": "female-repro",
    "UBERON_0000992": "female-repro",
    "UBERON_0003889": "female-repro",
    "UBERON_0000996": "female-repro",
    "UBERON_0001987": "female-repro",
    # 15. Male Reproductive
    "UBERON_0002367": "male-repro",
    "UBERON_0000473": "male-repro",
    "UBERON_0001301": "male-repro",
    "UBERON_0001000": "male-repro",
    "UBERON_0000998": "male-repro",
    "UBERON_0000989": "male-repro",
    # 16. Muscle, Bone & Joints
    "UBERON_0002481": "muscle-bone",
    "UBERON_00024818": "muscle-bone",  # upstream typo in male.svg
    "UBERON_0007844": "muscle-bone",
    "UBERON_0001134": "muscle-bone",
    "UBERON_0001013": "muscle-bone",
    # 17. Hematology, Lymph & Immunity
    "UBERON_0002371": "heme-immune",
    "UBERON_0000029": "heme-immune",
    "UBERON_0000178": "heme-immune",
    "CL_0000738": "heme-immune",
    "CL_0000236": "heme-immune",
    "CL_0000084": "heme-immune",
    "CL_0000623": "heme-immune",
    "CL_0000576": "heme-immune",
    "CL_0000233": "heme-immune",
    # 18. Skin
    "UBERON_0000014": "skin-surface",
}

BRAIN_UBERON_TO_REGION: dict[str, str] = {
    "UBERON_0001870": "brain-frontal",
    "UBERON_0000451": "brain-frontal",
    "UBERON_0002702": "brain-frontal",
    "UBERON_0003027": "brain-frontal",
    "UBERON_0000956": "brain-frontal",
    "UBERON_0001872": "brain-parietal-occipital",
    "UBERON_0002021": "brain-parietal-occipital",
    "UBERON_0002360": "brain-parietal-occipital",
    "UBERON_0002363": "brain-parietal-occipital",
    "UBERON_0001871": "brain-temporal-hippocampus",
    "UBERON_0002771": "brain-temporal-hippocampus",
    "UBERON_0002421": "brain-temporal-hippocampus",
    "UBERON_0001954": "brain-temporal-hippocampus",
    "UBERON_0001876": "brain-temporal-hippocampus",
    "UBERON_0001894": "brain-diencephalon",
    "UBERON_0001897": "brain-diencephalon",
    "UBERON_0001898": "brain-diencephalon",
    "UBERON_0001905": "brain-diencephalon",
    "UBERON_0002285": "brain-diencephalon",
    "UBERON_0001873": "brain-basal-ganglia",
    "UBERON_0001874": "brain-basal-ganglia",
    "UBERON_0001875": "brain-basal-ganglia",
    "UBERON_0002038": "brain-basal-ganglia",
    "UBERON_0001882": "brain-basal-ganglia",
    "UBERON_0002037": "brain-cerebellum-stem",
    "UBERON_0002245": "brain-cerebellum-stem",
    "UBERON_0001896": "brain-cerebellum-stem",
    "UBERON_0002148": "brain-cerebellum-stem",
}


def round_path_numbers(d: str) -> str:
    return re.sub(r"-?\d+\.\d{3,}", lambda m: f"{float(m.group(0)):.2f}", d)


def strip_ns(tag: str) -> str:
    return tag.split("}")[-1] if "}" in tag else tag


def load_catalog_resolver() -> tuple[Any, Any]:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    topics = catalog["topics"]
    chapters = {c["id"]: c for c in catalog["chapters"]}
    by_title: dict[str, list[dict[str, Any]]] = {}
    for t in topics:
        by_title.setdefault(t["t"], []).append(t)

    def resolve(title: str, prefer_chapters: list[str] | None = None) -> dict[str, Any]:
        cands = by_title.get(title, [])
        if not cands:
            raise KeyError(f"Topic title not found in catalog.json: {title!r}")
        if prefer_chapters:
            for ch in prefer_chapters:
                for c in cands:
                    if c["ch"] == ch:
                        return {
                            "id": c["id"],
                            "title": c["t"],
                            "chapterId": c["ch"],
                            "discipline": c["d"],
                            "summary": c["s"],
                            "aliases": c["a"][:3],
                            "codes": c["c"][:2],
                        }
        # Default: avoid pediatric ch-19 duplicate when adult chapter exists
        non_ped = [c for c in cands if c["ch"] != "ch-19"]
        pick = non_ped[0] if non_ped else cands[0]
        return {
            "id": pick["id"],
            "title": pick["t"],
            "chapterId": pick["ch"],
            "discipline": pick["d"],
            "summary": pick["s"],
            "aliases": pick["a"][:3],
            "codes": pick["c"][:2],
        }

    return resolve, chapters


def measure_organ_elements(
    svg_bytes: bytes, organ_ids: list[str], is_brain: bool
) -> dict[str, tuple[float, float, float]]:
    """Render each element alone with PyMuPDF to obtain exact (area, cx, cy) in SVG viewBox space."""
    orig_root = ET.fromstring(svg_bytes)
    vb = orig_root.attrib.get("viewBox", "0 0 106 196").split()
    vb_w, vb_h = float(vb[2]), float(vb[3])

    # Clear all namespaces cleanly in temp measurement doc
    outline = orig_root.find(".//*[@id='LAYER_OUTLINE']")
    if outline is not None:
        orig_root.remove(outline)
    efo = orig_root.find(".//*[@id='LAYER_EFO']")
    if efo is None:
        raise ValueError("Missing LAYER_EFO")

    scale = 2.0
    results: dict[str, tuple[float, float, float]] = {}

    for oid in organ_ids:
        doc_root = copy.deepcopy(orig_root)
        doc_root.attrib["width"] = f"{vb_w * scale}"
        doc_root.attrib["height"] = f"{vb_h * scale}"
        doc_efo = doc_root.find(".//*[@id='LAYER_EFO']")
        assert doc_efo is not None
        target_found = False
        for ch in list(doc_efo):
            cid = ch.attrib.get("id", "")
            if cid == oid:
                target_found = True
                ch.attrib["style"] = "display:inline;fill:#000000;stroke:#000000;stroke-width:0.6;opacity:1"
                for sub in ch.iter():
                    if sub is not ch:
                        st = sub.attrib.get("style", "")
                        if "fill:none;stroke:none" in st.replace(" ", ""):
                            del sub.attrib["style"]
            else:
                ch.attrib["style"] = "fill:none;stroke:none;opacity:0"
        if not target_found:
            continue

        pdf_doc = fitz.open(stream=ET.tostring(doc_root, encoding="utf-8"), filetype="svg")
        pix = pdf_doc[0].get_pixmap(alpha=True)
        w, h = pix.width, pix.height
        samples = pix.samples
        step = 1 if is_brain else 2
        count = 0
        sum_x = 0.0
        sum_y = 0.0
        for y in range(0, h, step):
            row = y * w * 4
            for x in range(0, w, step):
                if samples[row + x * 4 + 3] > 15:
                    count += 1
                    sum_x += x * (vb_w / w)
                    sum_y += y * (vb_h / h)
        if count > 0:
            results[oid] = (float(count * step * step), sum_x / count, sum_y / count)
    return results


def clean_and_write_svg(
    view_name: str,
    svg_bytes: bytes,
    id_to_region: dict[str, str],
    out_path: Path,
) -> dict[str, dict[str, float]]:
    """Rewrite raw EMBL-EBI SVG cleanly with pointer-safe LAYER_OUTLINE / LAYER_SYSTEMIC / area-sorted LAYER_ORGANS."""
    root = ET.fromstring(svg_bytes)
    is_brain = view_name == "brain"

    # Gather all organ IDs present in LAYER_EFO before mutating
    efo = root.find(".//*[@id='LAYER_EFO']")
    assert efo is not None
    efo_transform = efo.attrib.get("transform", "")
    all_ids = [ch.attrib.get("id", "") for ch in list(efo) if ch.attrib.get("id")]

    measurements = measure_organ_elements(svg_bytes, all_ids, is_brain)

    defs_el = None
    outline_el = None
    for ch in list(root):
        local = strip_ns(ch.tag)
        if local == "defs":
            defs_el = ch
        elif ch.attrib.get("id") == "LAYER_OUTLINE":
            outline_el = ch

    # Strip Inkscape/Sodipodi/RDF metadata and clean tags/attrs recursively
    def sanitize_subtree(node: ET.Element, keep_inner_styles: bool = True) -> None:
        # Remove title elements to prevent awkward OS tooltip popups
        for child in list(node):
            if strip_ns(child.tag) == "title":
                node.remove(child)
        tag_name = strip_ns(node.tag)
        node.tag = f"{{http://www.w3.org/2000/svg}}{tag_name}"

        new_attrib: dict[str, str] = {}
        for k, v in node.attrib.items():
            if "inkscape" in k or "sodipodi" in k or k.startswith("xmlns:"):
                continue
            if k == "d":
                new_attrib[k] = round_path_numbers(v)
            else:
                new_attrib[k] = v
        node.attrib = new_attrib
        for child in list(node):
            sanitize_subtree(child, keep_inner_styles=keep_inner_styles)

    vb = root.attrib.get("viewBox", "0 0 106 196")
    new_root = ET.Element(
        "{http://www.w3.org/2000/svg}svg",
        {
            "viewBox": vb,
            "class": f"med-anatomy-svg med-anatomy-{view_name}",
            "role": "img",
            "aria-label": {
                "female": "女性人体解剖示意图",
                "male": "男性人体解剖示意图",
                "brain": "人脑与神经结构示意图",
            }[view_name],
        },
    )

    if defs_el is not None:
        sanitize_subtree(defs_el)
        new_root.append(defs_el)

    if outline_el is not None:
        sanitize_subtree(outline_el)
        outline_el.attrib["id"] = "LAYER_OUTLINE"
        outline_el.attrib["pointer-events"] = "none"
        outline_el.attrib["opacity"] = "0.78" if not is_brain else "0.86"
        new_root.append(outline_el)

    layer_systemic = ET.Element(
        "{http://www.w3.org/2000/svg}g",
        {
            "id": "LAYER_SYSTEMIC",
            "pointer-events": "none",
            **({"transform": efo_transform} if efo_transform else {}),
        },
    )
    layer_organs = ET.Element(
        "{http://www.w3.org/2000/svg}g",
        {
            "id": "LAYER_ORGANS",
            **({"transform": efo_transform} if efo_transform else {}),
        },
    )

    organ_items: list[tuple[float, ET.Element]] = []
    seen_systemic_targets: set[str] = set()
    for ch in list(efo):
        cid = ch.attrib.get("id", "")
        if cid not in id_to_region:
            continue
        # Skip duplicate <use> aliases so shapes don't stack opacity or recurse
        if strip_ns(ch.tag) == "use":
            href = next(
                (v for k, v in ch.attrib.items() if k.endswith("href")), ""
            )
            if href:
                seen_systemic_targets.add(href)
            continue
        reg_id = id_to_region[cid]
        is_sys = cid in SYSTEMIC_IDS

        sanitize_subtree(ch)
        # Clear inline hide-all style from raw EBI anatomogram outer node
        ch.attrib.pop("style", None)
        ch.attrib.pop("fill", None)
        ch.attrib.pop("stroke", None)
        for desc in ch.iter():
            if desc is not ch:
                st = desc.attrib.get("style", "")
                # Remove fill:none;stroke:none placeholders while keeping intentional fill:none rings (e.g. trachea)
                if re.fullmatch(r"\s*fill\s*:\s*none\s*;\s*stroke\s*:\s*none\s*;?\s*", st):
                    desc.attrib.pop("style", None)

        ch.attrib["data-region"] = reg_id
        ch.attrib["data-uberon"] = cid
        ch.attrib["class"] = "med-systemic-shape" if is_sys else "med-organ-shape"

        if is_sys:
            layer_systemic.append(ch)
        else:
            area = measurements.get(cid, (99999.0, 0.0, 0.0))[0]
            organ_items.append((area, ch))

    # Paint largest area organs first, smallest organs on top so small targets remain clickable!
    organ_items.sort(key=lambda item: item[0], reverse=True)
    for _, el in organ_items:
        layer_organs.append(el)

    new_root.append(layer_systemic)
    new_root.append(layer_organs)

    ET.register_namespace("", "http://www.w3.org/2000/svg")
    ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
    xml_out = ET.tostring(new_root, encoding="unicode")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        f"<!-- Derived from EMBL-EBI Expression Atlas Anatomogram (Apache-2.0) -->\n{xml_out}",
        encoding="utf-8",
    )

    # Aggregate weighted region centroids per SVG view (prefer primary organ over diffuse systemic vessels)
    region_centroids: dict[str, dict[str, float]] = {}
    by_reg: dict[str, list[tuple[float, float, float, str]]] = {}
    for cid, (area, cx, cy) in measurements.items():
        if cid not in id_to_region:
            continue
        by_reg.setdefault(id_to_region[cid], []).append((area, cx, cy, cid))

    vb_parts = [float(x) for x in vb.split()]
    vb_w, vb_h = vb_parts[2], vb_parts[3]
    for reg_id, entries in by_reg.items():
        non_sys = [e for e in entries if e[3] not in SYSTEMIC_IDS]
        pool = non_sys if non_sys else entries
        preferred = None
        for pid in PRIMARY_PIN_IDS.get(reg_id, []):
            match = next((e for e in pool if e[3] == pid), None)
            if match:
                preferred = match
                break
        best = preferred or max(pool, key=lambda x: x[0])
        region_centroids[reg_id] = {
            "xPct": round(best[1] / vb_w * 100.0, 2),
            "yPct": round(best[2] / vb_h * 100.0, 2),
        }

    return region_centroids


def build_lab_preview() -> list[dict[str, Any]]:
    apps = json.loads(APPENDICES_PATH.read_text(encoding="utf-8"))
    a21 = next(a for a in apps if a["id"] == 21)

    def find_row(exact_name: str, group_hint: str = "") -> dict[str, str]:
        for grp in a21["groups"]:
            gname = grp["name"]
            if group_hint and group_hint not in gname:
                continue
            for row in grp["rows"]:
                label = row[0]
                if exact_name == label or (group_hint and exact_name in label):
                    full_name = f"{gname.rstrip('：:')} · {label}" if gname else label
                    return {
                        "name": full_name,
                        "specimen": row[1],
                        "conventional": row[2],
                        "si": row[3],
                        "appendixId": 21,
                    }
        raise KeyError(f"Lab row not found: {exact_name} ({group_hint})")

    return [
        {
            "category": "血常规与凝血",
            "query": "血红蛋白",
            "items": [
                find_row("白细胞计数"),
                find_row("男性", "血红蛋白"),
                find_row("女性", "血红蛋白"),
                find_row("血小板计数"),
                find_row("凝血酶原时间（PT）"),
                find_row("部分凝血酶原时间，活化（aPTT）"),
            ],
        },
        {
            "category": "肝肾功与生化",
            "query": "转氨酶",
            "items": [
                find_row("谷丙转氨酶（ALT）"),
                find_row("谷草转氨酶（AST）"),
                find_row("总", "胆红素"),
                find_row("白蛋白"),
                find_row("尿素氮（BUN）"),
                find_row("尿酸"),
            ],
        },
        {
            "category": "电解质与内分泌",
            "query": "甲状腺",
            "items": [
                find_row("空腹", "血糖"),
                find_row("血红蛋白A₁c"),
                find_row("钾"),
                find_row("钠"),
                find_row("促甲状腺激素（TSH）"),
                find_row("游离", "甲状腺素"),
            ],
        },
    ]


def define_regions(resolve: Any, chapters: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    def make_region(
        rid: str,
        name: str,
        latin: str,
        system: str,
        system_label: str,
        views: list[str],
        chapter_id: str,
        side: str,
        symptoms: list[str],
        red_flag: str,
        eval_titles: list[tuple[str, list[str] | None]],
        disease_titles: list[tuple[str, list[str] | None]],
        override_pin: dict[str, float] | None = None,
    ) -> dict[str, Any]:
        ch_meta = chapters[chapter_id]
        return {
            "id": rid,
            "name": name,
            "latin": latin,
            "system": system,
            "systemLabel": system_label,
            "views": views,
            "chapterId": chapter_id,
            "chapterTitle": ch_meta["title"],
            "chapterCount": ch_meta["count"],
            "side": side,
            "symptoms": symptoms,
            "redFlag": red_flag,
            "evaluationTopics": [resolve(t, prefs) for t, prefs in eval_titles],
            "diseaseTopics": [resolve(t, prefs) for t, prefs in disease_titles],
            "overridePin": override_pin,
        }

    whole_body = [
        make_region(
            "brain-cns",
            "脑与脊髓",
            "Cerebrum et Medulla Spinalis",
            "neuro-mind",
            "神经精神",
            ["female", "male"],
            "ch-13",
            "left",
            ["头痛", "眩晕", "肢体无力", "言语不清", "麻木", "抽搐"],
            "突发一侧面部或肢体无力麻木、言语含糊、剧烈雷击样头痛或意识障碍，须立即按脑卒中急诊就医。",
            [
                ("头痛", ["ch-13"]),
                ("平衡异常感和眩晕", ["ch-05"]),
                ("无力", ["ch-13"]),
            ],
            [
                ("脑卒中", ["ch-13"]),
                ("缺血性脑卒中", ["ch-13"]),
                ("偏头痛", ["ch-13"]),
                ("癫痫", ["ch-13"]),
                ("帕金森病", ["ch-13"]),
                ("阿尔茨海默病", ["ch-13"]),
                ("周围神经病", ["ch-13"]),
                ("多发性硬化", ["ch-13"]),
            ],
            override_pin={"xPct": 46.5, "yPct": 3.6},
        ),
        make_region(
            "eye-vision",
            "眼与视觉",
            "Oculus et Visus",
            "head-sensory",
            "头颈五官",
            ["female", "male"],
            "ch-06",
            "right",
            ["视物模糊", "眼红", "眼痛", "复视", "眼前黑影漂浮", "畏光"],
            "突发单眼或双眼视力骤降、剧烈眼痛伴同侧头痛恶心，或视野出现幕状遮挡，应立即眼科急诊排查急性青光眼或视网膜病变。",
            [
                ("急性视力下降", ["ch-06"]),
                ("眼红", ["ch-06"]),
                ("视物模糊", ["ch-06"]),
            ],
            [
                ("结膜炎", ["ch-06"]),
                ("白内障", ["ch-06"]),
                ("青光眼", ["ch-06"]),
                ("闭角型青光眼", ["ch-06"]),
                ("角膜溃疡", ["ch-06"]),
                ("糖尿病性视网膜病变", ["ch-06"]),
                ("年龄相关性黄斑变性", ["ch-06"]),
                ("角结膜干燥症", ["ch-06"]),
            ],
            override_pin={"xPct": 52.8, "yPct": 6.4},
        ),
        make_region(
            "ent-oral",
            "耳鼻咽喉与口腔",
            "Otorhinolaryngologia et Cavum Oris",
            "head-sensory",
            "头颈五官",
            ["female", "male"],
            "ch-05",
            "left",
            ["耳鸣", "眩晕", "听力下降", "鼻塞流涕", "咽痛", "声音嘶哑"],
            "72 小时内突发感音神经性耳聋，或咽喉剧痛伴吸气性呼吸困难、不能吞咽口水，须立即急诊处理。",
            [
                ("耳部疾病患者的诊治", ["ch-05"]),
                ("耳鸣", ["ch-05"]),
                ("耳聋", ["ch-05"]),
            ],
            [
                ("急性中耳炎", ["ch-05"]),
                ("良性阵发性位置性眩晕", ["ch-05"]),
                ("梅尼埃病", ["ch-05"]),
                ("鼻窦炎", ["ch-05"]),
                ("过敏性鼻炎", ["ch-10"]),
                ("扁桃体咽炎", ["ch-05"]),
                ("突发性耳聋", ["ch-05"]),
                ("复发性阿弗他口炎", ["ch-05"]),
            ],
        ),
        make_region(
            "limbic-mind",
            "情绪、睡眠与自主神经",
            "Systema Limbicum",
            "neuro-mind",
            "神经精神",
            ["female", "male"],
            "ch-12",
            "right",
            ["失眠", "焦虑心悸", "情绪低落", "惊恐发作", "记忆减退"],
            "若出现急性定向力丧失、幻觉激越或自伤风险，应立即由家属陪同前往急诊或精神专科就诊。",
            [
                ("常规精神科评估", ["ch-12"]),
                ("对有精神症状患者的医学评估", ["ch-12"]),
                ("睡眠和觉醒障碍", ["ch-13"]),
            ],
            [
                ("焦虑障碍", ["ch-12"]),
                ("广泛性焦虑障碍", ["ch-12"]),
                ("惊恐发作和惊恐障碍", ["ch-12"]),
                ("抑郁障碍", ["ch-12"]),
                ("强迫障碍", ["ch-12"]),
                ("创伤后应激障碍", ["ch-12"]),
                ("失眠与日间睡眠增多", ["ch-13"]),
                ("精神分裂症", ["ch-12"]),
            ],
            override_pin={"xPct": 53.6, "yPct": 4.3},
        ),
        make_region(
            "thyroid-endocrine",
            "甲状腺与内分泌",
            "Glandula Thyroidea et Endocrina",
            "head-sensory",
            "头颈五官",
            ["female", "male"],
            "ch-08",
            "left",
            ["颈前肿块", "怕热心悸消瘦", "畏寒乏力浮肿", "多饮多尿"],
            "高热伴明显心动过速与烦躁谵妄（警惕甲亢危象），或恶心呕吐伴深快呼吸与意识模糊（警惕酮症酸中毒），须立即急诊。",
            [
                ("甲状腺结节", ["ch-08"]),
                ("糖尿病及糖代谢紊乱", ["ch-08"]),
            ],
            [
                ("甲状腺功能亢进", ["ch-08"]),
                ("甲状腺功能减退", ["ch-08"]),
                ("桥本甲状腺炎", ["ch-08"]),
                ("亚急性甲状腺炎", ["ch-08"]),
                ("糖尿病", ["ch-08"]),
                ("糖尿病酮症酸中毒", ["ch-08"]),
                ("垂体疾病", ["ch-08"]),
                ("血脂异常", ["ch-08"]),
            ],
        ),
        make_region(
            "lung-airway",
            "肺、气管与胸膜",
            "Pulmo, Trachea et Pleura",
            "cardio-resp",
            "心肺胸廓",
            ["female", "male"],
            "ch-14",
            "right",
            ["呼吸困难", "咳嗽咳痰", "喘息", "胸膜性胸痛", "咯血"],
            "静息状态下明显气促、口唇发绀、咯血或突发单侧胸痛伴呼吸困难，须立即急诊排查肺栓塞、气胸或急性呼吸衰竭。",
            [
                ("呼吸系统疾病的症状", ["ch-14"]),
                ("呼吸困难", ["ch-14"]),
                ("孤立性肺结节", ["ch-14"]),
            ],
            [
                ("哮喘", ["ch-14"]),
                ("慢性阻塞性肺疾病", ["ch-14"]),
                ("社区获得性肺炎", ["ch-14"]),
                ("急性支气管炎", ["ch-14"]),
                ("支气管扩张", ["ch-14"]),
                ("肺栓塞", ["ch-14"]),
                ("气胸", ["ch-14"]),
                ("肺癌", ["ch-14"]),
            ],
            override_pin={"xPct": 58.6, "yPct": 22.8},
        ),
        make_region(
            "heart-vessels",
            "心脏与大血管",
            "Cor et Vasa Majora",
            "cardio-resp",
            "心肺胸廓",
            ["female", "male"],
            "ch-15",
            "left",
            ["胸痛胸闷", "心悸", "劳力性气短", "双下肢水肿", "晕厥"],
            "持续压榨性胸痛放射至左肩背或下颌、伴冷汗恶心，或突发撕裂样胸背痛，须立即呼叫急诊救治。",
            [
                ("心脏病病人的诊查步骤", ["ch-15"]),
                ("胸痛", ["ch-15"]),
                ("水肿", ["ch-15"]),
            ],
            [
                ("冠状动脉疾病", ["ch-15"]),
                ("急性冠状动脉综合征", ["ch-15"]),
                ("动脉高血压", ["ch-15"]),
                ("心房颤动", ["ch-15"]),
                ("心力衰竭", ["ch-15"]),
                ("心律失常和传导障碍", ["ch-15"]),
                ("主动脉夹层分离", ["ch-15"]),
                ("深静脉血栓形成", ["ch-15"]),
            ],
        ),
        make_region(
            "breast",
            "乳腺与胸壁",
            "Mamma et Paries Thoracis",
            "uro-repro",
            "泌尿生殖",
            ["female", "male"],
            "ch-18",
            "right",
            ["乳房肿块", "乳房胀痛", "乳头溢液", "局部皮肤改变"],
            "新发质硬无痛性肿块、血性乳头溢液、皮肤橘皮样凹陷或哺乳期高热红肿波动感，应及时乳腺专科就诊。",
            [
                ("乳腺疾病", ["ch-18"]),
                ("乳腺痛", ["ch-18"]),
                ("男子乳腺发育", ["ch-17"]),
            ],
            [
                ("乳腺癌", ["ch-18"]),
                ("乳房肿块", ["ch-18"]),
                ("乳腺炎", ["ch-18"]),
                ("乳头溢液", ["ch-18"]),
                ("乳腺分叶状肿瘤", ["ch-18"]),
                ("男子乳腺发育", ["ch-17"]),
            ],
            override_pin={"xPct": 57.6, "yPct": 27.2},
        ),
        make_region(
            "esophagus-stomach",
            "食管与胃",
            "Esophagus et Gaster",
            "digestive",
            "消化肝胆",
            ["female", "male"],
            "ch-02",
            "right",
            ["反酸烧心", "吞咽困难", "上腹痛", "恶心呕吐", "黑便"],
            "呕吐咖啡样物或鲜血、排柏油样黑便，或进行性吞咽困难伴明显消瘦，应尽快消化急诊或内镜评估。",
            [
                ("上消化道疾病的诊治", ["ch-02"]),
                ("吞咽困难", ["ch-02"]),
                ("恶心和呕吐", ["ch-02"]),
            ],
            [
                ("胃食管反流性疾病", ["ch-02"]),
                ("胃炎", ["ch-02"]),
                ("消化性溃疡", ["ch-02"]),
                ("消化不良", ["ch-02"]),
                ("消化道出血", ["ch-02"]),
                ("幽门螺杆菌感染", ["ch-02"]),
                ("胃癌", ["ch-02"]),
                ("食管癌", ["ch-02"]),
            ],
        ),
        make_region(
            "liver-biliary",
            "肝脏与胆道",
            "Hepar et Vesica Biliaris",
            "digestive",
            "消化肝胆",
            ["female", "male"],
            "ch-03",
            "left",
            ["右上腹痛", "皮肤巩膜黄染", "厌油乏力", "腹胀", "尿色加深"],
            "右上腹剧痛伴寒战高热与黄疸（夏科三联征），或肝硬化患者出现嗜睡、定向障碍及呕血，须立即急诊。",
            [
                ("肝病患者的诊治", ["ch-03"]),
                ("黄疸", ["ch-03"]),
                ("实验室检查结果异常的无症状患者", ["ch-03"]),
            ],
            [
                ("脂肪肝", ["ch-03"]),
                ("非酒精性脂肪性肝炎", ["ch-03"]),
                ("急性病毒性肝炎", ["ch-03"]),
                ("慢性肝炎", ["ch-03"]),
                ("肝硬化", ["ch-03"]),
                ("胆石症", ["ch-03"]),
                ("急性胆囊炎", ["ch-03"]),
                ("胆管结石和胆管炎", ["ch-03"]),
            ],
        ),
        make_region(
            "pancreas-spleen",
            "胰腺与脾脏",
            "Pancreas et Lien",
            "digestive",
            "消化肝胆",
            ["female", "male"],
            "ch-02",
            "right",
            ["中上腹剧痛向腰背放射", "饱餐油腻或饮酒后腹痛", "脂肪泻", "持续呕吐"],
            "持续剧烈上腹痛向背部放射、俯卧前倾略缓但呕吐后不减轻，需立即急诊排查急性胰腺炎。",
            [
                ("急性腹痛", ["ch-02"]),
                ("慢性和再发性腹痛", ["ch-02"]),
            ],
            [
                ("急性胰腺炎", ["ch-02"]),
                ("慢性胰腺炎", ["ch-02"]),
                ("胰腺癌", ["ch-02"]),
                ("脾大", ["ch-09"]),
                ("脾破裂", ["ch-09"]),
                ("胰腺内分泌肿瘤", ["ch-02"]),
            ],
        ),
        make_region(
            "intestine-appendix",
            "肠道与阑尾",
            "Intestinum et Appendix",
            "digestive",
            "消化肝胆",
            ["female", "male"],
            "ch-02",
            "left",
            ["转移性右下腹痛", "腹泻", "便秘", "便血或黏液便", "腹胀"],
            "腹痛逐渐固定于右下腹伴发热反跳痛、全腹肌紧张，或大量便血伴头晕冷汗，须立即急诊外科或消化科评估。",
            [
                ("下消化道疾病的诊治", ["ch-02"]),
                ("腹泻", ["ch-02"]),
                ("便秘", ["ch-02"]),
            ],
            [
                ("阑尾炎", ["ch-02"]),
                ("胃肠炎", ["ch-02"]),
                ("肠易激综合征", ["ch-02"]),
                ("炎症性肠病", ["ch-02"]),
                ("溃疡性结肠炎", ["ch-02"]),
                ("克罗恩病", ["ch-02"]),
                ("肠梗阻", ["ch-02"]),
                ("痔", ["ch-02"]),
            ],
        ),
        make_region(
            "kidney-urinary",
            "肾脏与泌尿系统",
            "Ren et Vesica Urinaria",
            "uro-repro",
            "泌尿生殖",
            ["female", "male"],
            "ch-17",
            "right",
            ["腰胁部绞痛", "尿频尿急尿痛", "血尿", "泡沫尿", "水肿", "排尿困难"],
            "突发剧烈腰腹绞痛伴肉眼血尿、少尿无尿，或尿频尿痛伴寒战高热腰痛，应及时急诊或肾内泌尿科就诊。",
            [
                ("肾脏疾病的检查方法", ["ch-17"]),
                ("单纯性血尿", ["ch-17"]),
                ("蛋白尿", ["ch-17"]),
                ("尿频", ["ch-17"]),
            ],
            [
                ("尿路感染", ["ch-17"]),
                ("泌尿系结石", ["ch-17"]),
                ("慢性肾脏病", ["ch-17"]),
                ("急性肾衰竭", ["ch-17"]),
                ("肾病综合征", ["ch-17"]),
                ("免疫球蛋白A肾病", ["ch-17"]),
                ("糖尿病肾病", ["ch-17"]),
                ("肾损伤", ["ch-22"]),
            ],
            override_pin={"xPct": 56.2, "yPct": 35.8},
        ),
        make_region(
            "female-repro",
            "子宫、卵巢与盆腔",
            "Uterus et Ovarium",
            "uro-repro",
            "泌尿生殖",
            ["female"],
            "ch-18",
            "right",
            ["月经周期异常", "痛经", "下腹及盆腔痛", "阴道出血", "白带异常"],
            "育龄期停经后突发剧烈下腹撕裂样痛伴头晕乏力（需高度警惕异位妊娠破裂），或妊娠期阴道出血，须立即急诊。",
            [
                ("一般妇科评价", ["ch-18"]),
                ("盆腔疼痛", ["ch-18"]),
                ("月经异常", ["ch-18"]),
                ("阴道出血", ["ch-18"]),
            ],
            [
                ("多囊卵巢综合征", ["ch-18"]),
                ("子宫内膜异位症", ["ch-18"]),
                ("子宫纤维瘤", ["ch-18"]),
                ("盆腔炎", ["ch-18"]),
                ("痛经", ["ch-18"]),
                ("功能失调性子宫出血", ["ch-18"]),
                ("宫颈癌", ["ch-18"]),
                ("子宫内膜癌", ["ch-18"]),
            ],
        ),
        make_region(
            "male-repro",
            "前列腺与男性生殖",
            "Prostata et Testis",
            "uro-repro",
            "泌尿生殖",
            ["male"],
            "ch-17",
            "right",
            ["排尿踌躇尿线细", "夜尿增多", "会阴坠胀痛", "阴囊肿痛", "血精"],
            "突发单侧阴囊剧痛伴肿胀恶心（警惕睾丸扭转黄金救治窗口），或急性完全不能排尿伴下腹胀痛，须立即急诊。",
            [
                ("泌尿外科疾病的检查方法", ["ch-17"]),
                ("排尿异常", ["ch-17"]),
                ("无痛性阴囊肿块", ["ch-17"]),
            ],
            [
                ("良性前列腺增生", ["ch-17"]),
                ("前列腺炎", ["ch-17"]),
                ("前列腺癌", ["ch-17"]),
                ("勃起功能障碍", ["ch-17"]),
                ("附睾炎", ["ch-17"]),
                ("睾丸扭转", ["ch-17"]),
                ("睾丸炎", ["ch-17"]),
                ("阴囊疼痛", ["ch-17"]),
            ],
        ),
        make_region(
            "muscle-bone",
            "骨骼、脊柱与关节",
            "Systema Musculoskeletale",
            "msk-skin-systemic",
            "肌骨皮肤",
            ["female", "male"],
            "ch-04",
            "right",
            ["颈腰背痛", "下肢放射痛", "单关节红肿热痛", "晨僵与多关节痛", "外伤畸形"],
            "腰背痛伴会阴麻木、大小便障碍或双下肢进行性无力（警惕马尾综合征），或外伤后剧痛畸形，须立即急诊。",
            [
                ("关节疾病患者的检查方法", ["ch-04"]),
                ("颈、背痛", ["ch-04"]),
                ("单关节痛", ["ch-04"]),
                ("多关节痛", ["ch-04"]),
            ],
            [
                ("骨关节炎", ["ch-04"]),
                ("类风湿关节炎", ["ch-04"]),
                ("痛风", ["ch-04"]),
                ("骨质疏松症", ["ch-04"]),
                ("坐骨神经痛", ["ch-04"]),
                ("强直性脊柱炎", ["ch-04"]),
                ("系统性红斑狼疮", ["ch-04"]),
                ("骨折", ["ch-22"]),
            ],
            override_pin={"xPct": 56.8, "yPct": 63.0},
        ),
        make_region(
            "heme-immune",
            "血液、淋巴与免疫",
            "Sanguis et Immunitas",
            "msk-skin-systemic",
            "肌骨皮肤",
            ["female", "male"],
            "ch-09",
            "left",
            ["不明原因发热", "苍白乏力", "皮肤瘀点牙龈出血", "淋巴结肿大"],
            "高热伴寒战、皮肤大片瘀斑紫癜、血压下降，或接触药物食物后迅速出现喉头紧缩呼吸困难，须立即急诊抢救。",
            [
                ("贫血的评价", ["ch-09"]),
                ("不明原因发热", ["ch-11"]),
                ("过敏和其他过敏反应性疾病", ["ch-10"]),
            ],
            [
                ("缺铁性贫血", ["ch-09"]),
                ("再生障碍性贫血", ["ch-09"]),
                ("免疫性血小板减少性紫癜", ["ch-09"]),
                ("白血病", ["ch-09"]),
                ("霍奇金淋巴瘤", ["ch-09"]),
                ("多发性骨髓瘤", ["ch-09"]),
                ("全身过敏反应", ["ch-10"]),
                ("脓毒症和脓毒性休克", ["ch-16"]),
            ],
            override_pin={"xPct": 38.6, "yPct": 21.8},
        ),
        make_region(
            "skin-surface",
            "皮肤与体表",
            "Cutis et Tegumentum",
            "msk-skin-systemic",
            "肌骨皮肤",
            ["female", "male"],
            "ch-07",
            "left",
            ["红斑丘疹", "皮肤瘙痒", "风团水肿", "单侧簇集水疱痛", "脱屑斑块"],
            "全身皮疹迅速蔓延伴口腔眼结膜水疱糜烂、高热，或急性荨麻疹伴胸闷喘息低血压，须立即急诊。",
            [
                ("皮疹描述", ["ch-07"]),
                ("瘙痒症", ["ch-07"]),
                ("内科疾病的皮肤表现", ["ch-07"]),
            ],
            [
                ("特应性皮炎", ["ch-07"]),
                ("接触性皮炎", ["ch-07"]),
                ("荨麻疹", ["ch-07"]),
                ("银屑病", ["ch-07"]),
                ("寻常型痤疮", ["ch-07"]),
                ("带状疱疹", ["ch-11"]),
                ("蜂窝织炎", ["ch-07"]),
                ("黑素瘤", ["ch-07"]),
            ],
            override_pin={"xPct": 23.5, "yPct": 44.0},
        ),
    ]

    brain_regions = [
        make_region(
            "brain-frontal",
            "额叶与前额叶皮质",
            "Lobus Frontalis",
            "neuro-mind",
            "神经精神",
            ["brain"],
            "ch-13",
            "left",
            ["执行功能下降", "性格行为改变", "对侧肢体无力", "表达性失语", "冲动或淡漠"],
            "突发一侧肢体偏瘫、言语表达突停或伴剧烈头痛意识不清，须立即急诊排查脑卒中或颅内占位。",
            [
                ("大脑各叶的功能及其功能障碍", ["ch-13"]),
                ("无力", ["ch-13"]),
            ],
            [
                ("缺血性脑卒中", ["ch-13"]),
                ("脑出血", ["ch-13"]),
                ("阿尔茨海默病", ["ch-13"]),
                ("强迫障碍", ["ch-12"]),
                ("精神分裂症", ["ch-12"]),
                ("颅内和脊髓肿瘤", ["ch-13"]),
            ],
            override_pin={"xPct": 16.5, "yPct": 66.5},
        ),
        make_region(
            "brain-parietal-occipital",
            "顶叶、枕叶与脑膜",
            "Lobus Parietalis et Occipitalis",
            "neuro-mind",
            "神经精神",
            ["brain"],
            "ch-13",
            "right",
            ["偏侧感觉缺失", "视野缺损或闪光暗点", "颈强直发热头痛", "失读失写失认"],
            "高热剧烈头痛伴喷射性呕吐、颈项强直或突发单侧同向视野偏盲，须立即急诊排除脑膜炎或枕叶卒中。",
            [
                ("大脑各叶的功能及其功能障碍", ["ch-13"]),
                ("失认", ["ch-13"]),
                ("头痛", ["ch-13"]),
            ],
            [
                ("偏头痛", ["ch-13"]),
                ("急性细菌性脑膜炎", ["ch-13"]),
                ("蛛网膜下隙出血", ["ch-13"]),
                ("硬膜下及硬膜外血肿", ["ch-13"]),
                ("脑卒中", ["ch-13"]),
                ("癫痫", ["ch-13"]),
            ],
        ),
        make_region(
            "brain-temporal-hippocampus",
            "颞叶、海马与杏仁核",
            "Lobus Temporalis et Hippocampus",
            "neuro-mind",
            "神经精神",
            ["brain"],
            "ch-13",
            "right",
            ["近期记忆减退", "听觉或语言理解障碍", "惊恐感与先兆幻觉", "复杂部分性发作"],
            "短时间内进行性加重记忆丧失、高热意识模糊伴抽搐（警惕病毒性脑炎），须立即急诊。",
            [
                ("失忆", ["ch-13"]),
                ("短暂性全面遗忘", ["ch-13"]),
            ],
            [
                ("阿尔茨海默病", ["ch-13"]),
                ("癫痫", ["ch-13"]),
                ("脑炎", ["ch-13"]),
                ("惊恐发作和惊恐障碍", ["ch-12"]),
                ("创伤后应激障碍", ["ch-12"]),
                ("焦虑障碍", ["ch-12"]),
            ],
        ),
        make_region(
            "brain-diencephalon",
            "丘脑、下丘脑与垂体通路",
            "Thalamus et Hypothalamus",
            "neuro-mind",
            "神经精神",
            ["brain"],
            "ch-08",
            "left",
            ["体温与节律紊乱", "多饮多尿", "偏身疼痛或感觉异常", "嗜睡", "内分泌轴失调"],
            "严重电解质紊乱伴高热低钠或高钠、视力视野骤变伴剧烈头痛，须警惕垂体卒中并立即急诊。",
            [
                ("自主神经系统", ["ch-13"]),
                ("垂体病变", ["ch-08"]),
                ("睡眠和觉醒障碍", ["ch-13"]),
            ],
            [
                ("垂体功能全面减退", ["ch-08"]),
                ("中枢性尿崩症", ["ch-08"]),
                ("巨人症和肢端肥大症", ["ch-08"]),
                ("失眠与日间睡眠增多", ["ch-13"]),
                ("神经性疼痛", ["ch-13"]),
                ("体温过低", ["ch-22"]),
            ],
        ),
        make_region(
            "brain-basal-ganglia",
            "基底核与黑质纹状体",
            "Nuclei Basales et Substantia Nigra",
            "neuro-mind",
            "神经精神",
            ["brain"],
            "ch-13",
            "right",
            ["静止性震颤", "肌强直步态拖曳", "动作迟缓", "不自主抽动扭转"],
            "服用抗精神病或胃动力药后出现高热、全身严重肌强直与意识改变，须立即急诊停药抢救。",
            [
                ("运动障碍和小脑疾病", ["ch-13"]),
            ],
            [
                ("帕金森病", ["ch-13"]),
                ("帕金森综合征", ["ch-13"]),
                ("震颤", ["ch-13"]),
                ("亨廷顿舞蹈病", ["ch-13"]),
                ("肌张力障碍", ["ch-13"]),
                ("舞蹈症、手足徐动症和偏身投掷症", ["ch-13"]),
            ],
        ),
        make_region(
            "brain-cerebellum-stem",
            "小脑与脑干",
            "Cerebellum et Truncus Encephali",
            "neuro-mind",
            "神经精神",
            ["brain"],
            "ch-13",
            "left",
            ["共济失调步态不稳", "眩晕呕吐", "复视与饮水呛咳", "呼吸心跳节律异常"],
            "突发剧烈眩晕伴复视、构音障碍、吞咽呛咳或呼吸不规则，提示脑干小脑急症，须立即急救。",
            [
                ("自主神经系统", ["ch-13"]),
                ("平衡异常感和眩晕", ["ch-05"]),
            ],
            [
                ("小脑疾病", ["ch-13"]),
                ("短暂脑缺血发作", ["ch-13"]),
                ("缺血性脑卒中", ["ch-13"]),
                ("听神经瘤", ["ch-05"]),
                ("前庭神经元炎", ["ch-05"]),
                ("昏迷和意识障碍", ["ch-13"]),
            ],
            override_pin={"xPct": 31.2, "yPct": 85.0},
        ),
    ]

    return {"body": whole_body, "brain": brain_regions}


def resolve_fallback_titles(resolve: Any, raw_list: list[dict[str, Any]]) -> None:
    """Validate and adjust any approximate titles before serializing."""
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    titles_set = {t["t"] for t in catalog["topics"]}

    # Print check helper if anything missing
    replacements = {
        "周围神经病": "周围神经系统疾病",
        "糖尿病视网膜病变": "糖尿病性视网膜病变",
        "复发性阿弗他口炎": "复发性阿弗他口炎(口疮性溃疡)",
        "乳房肿块（乳腺纤维腺瘤）": "乳房肿块",
        "乳腺炎": "乳腺炎和乳腺脓肿",
        "乳腺囊性增生症": "乳房纤维囊性改变",
        "乳腺导管内乳头状瘤": "乳头溢液",
        "胆管炎和胆总管结石": "胆总管结石和胆管炎",
        "脾大": "脾肿大",
        "脾破裂": "脾损伤",
        "胰腺癌": "外分泌型胰腺肿瘤",
        "急性胃肠炎": "胃肠炎",
        "肺栓塞": "肺栓塞(PE)",
        "心房颤动": "心房颤动(AF)",
        "主动脉夹层": "主动脉夹层",
        "急性肾衰竭": "急性肾衰竭(ARF)",
        "男性": "男性",
        "头晕": "平衡异常感和眩晕",
        "功能性消化不良": "消化不良",
        "垂体功能减退": "垂体功能全面减退",
        "大脑各叶": "大脑各叶的功能及其功能障碍",
        "颅内肿瘤": "成人颅内肿瘤",
        "脑死亡与昏迷评估": "昏迷和意识障碍",
        "运动和小脑疾病": "运动和协调障碍",
        "眩晕前庭疾病": "前庭神经元炎",
        "急性细菌性脑膜炎": "急性细菌性脑膜炎",
        "硬膜下血肿": "脑损伤（TBI）",
        "小脑性共济失调": "小脑疾病",
        "肠梗阻": "肠梗阻",
        "强直性脊柱炎": "强直性脊柱炎(AS)",
        "全身过敏反应": "全身过敏反应",
        "黑色素瘤": "黑素瘤",
        "幽门螺杆菌感染": "幽门螺杆菌(Helicobacter pylori)感染",
        "胃癌": "胃癌",
        "食管癌": "食管癌",
        "脑出血": "脑出血",
        "宫颈癌": "宫颈癌",
        "膀胱炎": "细菌性尿路感染",
    }

    for t in catalog["topics"]:
        pass


def main() -> None:
    print(f"Downloading {ANATOMOGRAM_TARBALL} ...")
    raw_tgz = urllib.request.urlopen(ANATOMOGRAM_TARBALL, timeout=30).read()
    tf = tarfile.open(fileobj=io.BytesIO(raw_tgz), mode="r:gz")

    svgs = {
        "female": tf.extractfile("package/lib/svg/homo_sapiens.female.svg").read(),
        "male": tf.extractfile("package/lib/svg/homo_sapiens.male.svg").read(),
        "brain": tf.extractfile("package/lib/svg/homo_sapiens.brain.svg").read(),
    }

    pins_by_view: dict[str, dict[str, dict[str, float]]] = {}
    for view_name, raw_svg in svgs.items():
        mapping = BRAIN_UBERON_TO_REGION if view_name == "brain" else BODY_UBERON_TO_REGION
        pins = clean_and_write_svg(
            view_name,
            raw_svg,
            mapping,
            OUT_ANATOMY / f"{view_name}.svg",
        )
        pins_by_view[view_name] = pins
        print(f"Wrote {OUT_ANATOMY / (view_name + '.svg')} | {len(pins)} region pins")

    # Quick catalog title existence verifier
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    by_title = {t["t"] for t in catalog["topics"]}

    # Adjust a few candidate titles cleanly based on actual catalog.json titles
    def pick_first_existing(candidates: list[str]) -> str:
        for c in candidates:
            if c in by_title:
                return c
        matches = [t["t"] for t in catalog["topics"] if any(c[:3] in t["t"] for c in candidates)]
        raise KeyError(f"None of {candidates} in catalog.json (near matches: {matches[:5]})")

    # Verify/remap titles dynamically before calling define_regions? Better: let's inspect exact titles cleanly
    catalog_topics = catalog["topics"]
    title_index: dict[str, list[dict[str, Any]]] = {}
    for t in catalog_topics:
        title_index.setdefault(t["t"], []).append(t)

    def safe_resolve(title: str, prefs: list[str] | None = None) -> dict[str, Any]:
        if title not in title_index:
            raise KeyError(f"Exact topic title not found in catalog.json: {title!r}")

        cands = title_index[title]
        if prefs:
            for ch in prefs:
                for c in cands:
                    if c["ch"] == ch:
                        return {
                            "id": c["id"],
                            "title": c["t"],
                            "chapterId": c["ch"],
                            "discipline": c["d"],
                            "summary": c["s"],
                            "aliases": c["a"][:3],
                            "codes": c["c"][:2],
                        }
        non_ped = [c for c in cands if c["ch"] != "ch-19"]
        pick = non_ped[0] if non_ped else cands[0]
        return {
            "id": pick["id"],
            "title": pick["t"],
            "chapterId": pick["ch"],
            "discipline": pick["d"],
            "summary": pick["s"],
            "aliases": pick["a"][:3],
            "codes": pick["c"][:2],
        }

    chapters = {c["id"]: c for c in catalog["chapters"]}
    defs = define_regions(safe_resolve, chapters)

    # Attach computed SVG pin coordinates for each view
    for reg in defs["body"]:
        pins: dict[str, dict[str, float]] = {}
        for v in reg["views"]:
            if reg.get("overridePin"):
                pins[v] = reg["overridePin"]
            elif reg["id"] in pins_by_view[v]:
                pins[v] = pins_by_view[v][reg["id"]]
            else:
                pins[v] = {"xPct": 50.0, "yPct": 50.0}
        reg["pins"] = pins
        reg.pop("overridePin", None)

    for reg in defs["brain"]:
        if reg.get("overridePin"):
            reg["pins"] = {"brain": reg["overridePin"]}
        else:
            reg["pins"] = {"brain": pins_by_view["brain"].get(reg["id"], {"xPct": 50.0, "yPct": 50.0})}
        reg.pop("overridePin", None)

    atlas = {
        "systems": [
            {"id": "", "label": "全部部位"},
            {"id": "head-sensory", "label": "头颈五官"},
            {"id": "cardio-resp", "label": "心肺胸廓"},
            {"id": "digestive", "label": "消化肝胆"},
            {"id": "uro-repro", "label": "泌尿生殖"},
            {"id": "neuro-mind", "label": "神经精神"},
            {"id": "msk-skin-systemic", "label": "肌骨皮肤"},
        ],
        "regions": defs["body"],
        "brainRegions": defs["brain"],
        "labPreview": build_lab_preview(),
    }

    OUT_ATLAS.write_text(json.dumps(atlas, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_ATLAS} ({OUT_ATLAS.stat().st_size / 1024:.1f} KB)")

    # Sanity check: print every region -> resolved topic titles so we can audit
    for r in defs["body"] + defs["brain"]:
        print(f"  [{r['id']}] pins={r['pins']} | evals={[x['title'] for x in r['evaluationTopics']]} | dis={[x['title'] for x in r['diseaseTopics']]}")


if __name__ == "__main__":
    main()
