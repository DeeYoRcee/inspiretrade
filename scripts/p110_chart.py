import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

# English-only labels — DejaVu Sans is fine, no CJK needed
loops = [
    ("Forex chart poll (per M1 chart)", 30.0),
    ("Server quote poll (per symbol)", 20.0),
    ("Quotes snapshot fan-out (14 req/45s)", 18.7),
    ("Heartbeat evaluate+accounts (2/10s)", 12.0),
    ("Journal history sync (CHALLENGE)", 4.0),
    ("Spot recorder flush (1 code)", 3.0),
    ("Metals spot-history resync (per chart)", 2.0),
    ("News polling (global)", 1.33),
]
labels = [x[0] for x in loops][::-1]
vals = [x[1] for x in loops][::-1]

fig, ax = plt.subplots(figsize=(10, 6), constrained_layout=True)
bars = ax.barh(labels, vals, color="#1B6B7A", height=0.62)
bars[-1].set_color("#C0392B")  # the 2s forex poll — top item, emphasized
ax.set_xlabel("Vercel API requests per minute (tab visible, ESTIMATE from code intervals)")
ax.set_title("Client-initiated Vercel API load by polling loop — active terminal user")
ax.grid(True, axis="x", alpha=0.3)
ax.set_axisbelow(True)
for b, v in zip(bars, vals):
    ax.text(b.get_width() + 0.4, b.get_y() + b.get_height() / 2, f"{v:g}",
            va="center", fontsize=9, color="#333333")
ax.set_xlim(0, 34)
fig.savefig("/home/z/my-project/scripts/assets/p110_req_min.png", dpi=200)
print("saved")
