#!/usr/bin/env python3
"""P40-C — Rewards: the three fragment collections (5k/10k/25k) become tabs,
matching the Inventory page layout, instead of one long vertical stack."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            print(f"FAIL[{path}]: anchor missing:\n{old[:200]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

P = "client/src/pages/RewardsPage.tsx"
patch(P, [
    # Tabs import (after the Card import line)
    ('import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";',
     'import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";\nimport { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";'),
    # open tabs + first content
    ("""      {/* Inventory — 5k$ set */}
      <Card className="glass-panel border-border/50">""",
     """      {/* Fragment collections — tabbed like the Inventory page (P40) */}
      <Tabs defaultValue="inspire" className="space-y-4">
        <TabsList className="grid w-full max-w-md grid-cols-3 rounded-full">
          <TabsTrigger value="inspire" className="rounded-full">5k$</TabsTrigger>
          <TabsTrigger value="gold" className="rounded-full">10k$</TabsTrigger>
          <TabsTrigger value="trading" className="rounded-full">25k$</TabsTrigger>
        </TabsList>
      <TabsContent value="inspire" className="mt-4">
      <Card className="glass-panel border-border/50">"""),
    # close first / open second
    ("""      {/* Inventory — 10k$ gold set */}
      <Card className="glass-panel border-amber-500/25">""",
     """      </TabsContent>
      <TabsContent value="gold" className="mt-4">
      <Card className="glass-panel border-amber-500/25">"""),
    # close second / open third
    ("""      {/* Inventory — 25k$ trading set (Phase 32) */}
      <Card className="glass-panel border-emerald-500/25">""",
     """      </TabsContent>
      <TabsContent value="trading" className="mt-4">
      <Card className="glass-panel border-emerald-500/25">"""),
    # close third + tabs before the Claims section
    ("""        </CardContent>
      </Card>

      {/* Claims */}""",
     """        </CardContent>
      </Card>
      </TabsContent>
      </Tabs>

      {/* Claims */}"""),
], "tabs")
