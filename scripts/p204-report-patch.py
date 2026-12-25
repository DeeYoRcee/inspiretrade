#!/usr/bin/env python3
"""Post-process footers: explicit PAGE format switches + strip empty pgNumType."""
import zipfile, shutil, re, sys, os

SRC = "/home/z/my-project/download/P204-audit-hisoboti.docx"
tmp = "/tmp/p204docx"
if os.path.exists(tmp):
    shutil.rmtree(tmp)
os.makedirs(tmp)
with zipfile.ZipFile(SRC) as z:
    z.extractall(tmp)

# 1. remove empty pgNumType from document.xml (cover section)
doc_path = os.path.join(tmp, "word/document.xml")
doc = open(doc_path, encoding="utf-8").read()
doc = doc.replace("<w:pgNumType/>", "")
open(doc_path, "w", encoding="utf-8").write(doc)

# 2. patch footers: section2 (Roman) vs section3 (Arabic) — footerN.xml order
# find which footer is referenced by which section
sect_footers = re.findall(r'<w:footerReference w:type="default" r:id="(rId\d+)"/>', doc)
rels = open(os.path.join(tmp, "word/_rels/document.xml.rels"), encoding="utf-8").read()
id2file = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="(footer\d+\.xml)"', rels))
# first sect with footerReference = TOC section (Roman), second = body (Arabic)
fmts = ["ROMAN", "arabic"]
for i, rid in enumerate(sect_footers[:2]):
    fname = id2file.get(rid)
    if not fname:
        continue
    fpath = os.path.join(tmp, "word", fname)
    xml = open(fpath, encoding="utf-8").read()
    xml = re.sub(r'(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)',
                 rf'\1 PAGE \\* {fmts[i]} \\* MERGEFORMAT \2', xml)
    open(fpath, "w", encoding="utf-8").write(xml)
    print(f"patched {fname} -> {fmts[i]}")

# rezip
out = SRC
tmpzip = "/tmp/p204-report-patched.docx"
if os.path.exists(tmpzip):
    os.remove(tmpzip)
zf = zipfile.ZipFile(tmpzip, "w", zipfile.ZIP_DEFLATED)
for root, _, files in os.walk(tmp):
    for f in files:
        full = os.path.join(root, f)
        rel = os.path.relpath(full, tmp)
        zf.write(full, rel)
zf.close()
shutil.move(tmpzip, out)
print("patched:", out)
