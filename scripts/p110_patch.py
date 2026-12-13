#!/usr/bin/env python3
"""P110 post-processing: patch footer PAGE fields with \\* arabic switch and
remove empty <w:pgNumType/> elements (WPS compatibility, per docx skill toc.md)."""
import re, shutil, zipfile, sys

SRC = "/home/z/my-project/download/PHASE110-CPU-Forensic-Audit.docx"
TMP = "/tmp/p110-docx-patch"

shutil.rmtree(TMP, ignore_errors=True)
with zipfile.ZipFile(SRC) as z:
    z.extractall(TMP)

# 1) footer PAGE fields → explicit arabic format switch
import glob
for fp in glob.glob(f"{TMP}/word/footer*.xml"):
    with open(fp, encoding="utf-8") as f:
        xml = f.read()
    new = re.sub(r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
                 r"\1 PAGE \\* arabic \\* MERGEFORMAT \2", xml)
    if new != xml:
        with open(fp, "w", encoding="utf-8") as f:
            f.write(new)
        print("patched footer:", fp.split("/")[-1])

# 2) remove empty pgNumType (cover/front sections)
docp = f"{TMP}/word/document.xml"
with open(docp, encoding="utf-8") as f:
    doc = f.read()
n = doc.count("<w:pgNumType/>")
doc = doc.replace("<w:pgNumType/>", "")
print("removed empty pgNumType:", n)

# 3) strip dirty flag from the TOC field begin (LibreOffice re-render artifact)
pat_dirty = re.compile(r'(<w:fldChar w:fldCharType="begin") w:dirty="true"(/>\s*<w:r>?\s*<w:instrText[^>]*>\s*TOC )')
doc, nd = pat_dirty.subn(r"\1\2", doc)
print("TOC dirty flags removed:", nd)

# 4) remove the stray hyperlink entry inside the field-begin paragraph
# (docx-js sample entry + injected placeholders duplicated heading #1)
pat_stray = re.compile(r'(<w:fldChar w:fldCharType="separate"/></w:r>)<w:hyperlink[^>]*>.*?</w:hyperlink>', re.S)
doc, ns = pat_stray.subn(r"\1", doc, count=1)
print("stray TOC entry removed:", ns)

with open(docp, "w", encoding="utf-8") as f:
    f.write(doc)

# rezip
import os
out = SRC
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(TMP):
        for name in files:
            full = os.path.join(root, name)
            z.write(full, os.path.relpath(full, TMP))
print("rezipped:", out, os.path.getsize(out), "bytes")
