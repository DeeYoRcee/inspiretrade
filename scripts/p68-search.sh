#!/bin/bash
# P68 search helper — strips SDK preamble, prints numbered results
QUERY="$1"
NUM="${2:-8}"
z-ai function -n web_search -a "{\"query\": \"$QUERY\", \"num\": $NUM}" 2>/dev/null \
| awk 'BEGIN{n=0} /^\[/{n=1} n' \
| python3 -c "
import json,sys
try:
    dec=json.JSONDecoder()
    d,_=dec.raw_decode(sys.stdin.read().lstrip())
except Exception as e:
    print('PARSE_ERR', e); sys.exit(0)
rs=d if isinstance(d,list) else d.get('results',[])
for i,r in enumerate(rs):
    print(f\"{i+1}. {r.get('name','')[:90]}\")
    print(f\"   {r.get('url','')[:120]}\")
    print(f\"   {r.get('snippet','')[:260]}\")
    print()
"