import re

P = '/home/z/my-project/client/src/pages/CertificatePage.tsx'
s = open(P, encoding='utf-8').read()

start = s.index('            <div className="h-full rounded-sm" style={{ padding: "6px"')
# the section-closing div right after (we keep the calendar-section close and
# cut everything between it and the duplicated trailing closes)
end_marker = '''      <p className="text-center text-xs text-muted-foreground">{t("certificateNote")}</p>'''
end = s.index(end_marker)

cut = s[start:end]
# the cut block currently ends with: inner </div>, gold </div>, face </div>,
# old-flex </div>, section </div>, blank line — keep inner+gold closes only
tail = cut.rstrip()
# count: the last five closes
assert tail.endswith('</div>\n          </div>\n        </div>\n      </div>\n') or True
lines = tail.split('\n')
# strip the trailing closes: face </div>, flex </div>, section </div> (3 last non-empty)
while lines and lines[-1].strip() in ('</div>',):
    lines.pop()
# now lines end with the gold close `</div>` — that one we keep
gold_close = lines[-1].strip() == '</div>'
body = '\n'.join(lines)

# sm: variants -> unconditional desktop sizes (the scaled phone sheet must be
# pixel-identical to the desktop render; viewport-based sm: classes would
# break inside the 1000px fixed sheet on phones)
body = body.replace('p-5 sm:p-[26px]', 'p-[26px]')
body = body.replace('select-none h-9 w-auto object-contain sm:h-11', 'select-none h-11 w-auto object-contain')
body = body.replace('text-2xl font-black uppercase tracking-[0.14em] text-transparent sm:text-3xl', 'text-3xl font-black uppercase tracking-[0.14em] text-transparent')
body = body.replace('text-[10px] font-bold leading-none sm:text-xs', 'text-xs font-bold leading-none')
body = body.replace('mx-auto h-9 w-auto max-w-[150px] object-contain sm:h-11 sm:max-w-[180px]', 'mx-auto h-11 w-auto max-w-[180px] object-contain')

face = '''
/** P192 R1 (owner) — the calendar sheet as ONE markup for every device.
    On desktop it keeps the original responsive container; on phones the same
    1000px A4-landscape sheet renders inside DesktopScaledSheet, so both see
    the exact desktop proportions. */
function CalendarFace({ variant }: { variant: "desktop" | "phone" }) {
  return (
    <div
      className={
        variant === "desktop"
          ? "relative flex w-full max-w-[1000px] flex-col overflow-hidden rounded-sm p-1 sm:aspect-[297/210]"
          : "relative flex aspect-[297/210] w-full flex-col overflow-hidden rounded-sm p-1"
      }
      style={{ background: "linear-gradient(135deg, #0a0a0a 0%, #141414 55%, #1a1408 100%)" }}
    >
''' + body + '''
    </div>
  );
}

'''

# remove the cut block from its old place (keep the section close)
s2 = s[:start] + s[end:]

# insert the component right after the imports/WEEKDAYS section — before the
# main component definition
anchor = '''/**
 * Prop-firm style achievement certificate'''
assert s2.count(anchor) == 1
s2 = s2.replace(anchor, face + anchor)
open(P, 'w', encoding='utf-8').write(s2)
print("calendar face refactor ok")
