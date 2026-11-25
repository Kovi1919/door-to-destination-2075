"""Comparison chart, 2026 against 2075 (needs matplotlib; everything else runs without it).

Palette and layout follow the entry's paper chart (papers/charts/journeys_chart.py):
copper for 2026, cyan for 2075, navy text, 11 pt minimum for every label.
"""

import timing_model as tm

C26, C75, C75_LIGHT = "#b5732e", "#0a8fb8", "#9fd3e6"
INK, MUTED, GRID, NAVY = "#1a2433", "#5b6676", "#e3e7ec", "#0b1f3a"
MIN_PT = 11


def _font(fm, wanted):
    names = {f.name for f in fm.fontManager.ttflist}
    for w in wanted:
        if w in names:
            return w
    return "DejaVu Sans"


def make_chart(results, path):
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from matplotlib import font_manager as fm
        from matplotlib.patches import Patch
    except ImportError:
        return False

    body = _font(fm, ["Calibri", "Carlito", "Segoe UI", "DejaVu Sans"])
    head = _font(fm, ["Bahnschrift", "DIN Alternate", "Calibri", "DejaVu Sans"])

    rows = sorted(results, key=lambda r: r.pair.total_2026_min)   # longest at the top
    fig, ax = plt.subplots(figsize=(7.6, 7.0), dpi=300)
    fig.patch.set_facecolor("white")
    bh = 0.36
    xmax = 58
    for i, r in enumerate(rows):
        a = r.pair.total_2026_min / 60
        b = r.fastest.minutes / 60
        ax.barh(i + bh / 2 + 0.02, a, height=bh, color=C26, edgecolor="white", linewidth=0.6)
        ax.barh(i - bh / 2 - 0.02, b, height=bh, color=C75, edgecolor="white", linewidth=0.6)
        label75 = tm.hm(r.fastest.minutes)
        if r.default is not r.fastest:
            d = r.default.minutes / 60
            ax.barh(i - bh / 2 - 0.02, d - b, left=b, height=bh, color=C75_LIGHT,
                    edgecolor="white", linewidth=0.6)
            label75 += f"  (default {tm.hm(r.default.minutes)})"
            b = d
        ax.text(a + 0.5, i + bh / 2 + 0.02, tm.hm(r.pair.total_2026_min), va="center", ha="left",
                fontsize=MIN_PT, color=MUTED, family=body)
        ax.text(b + 0.5, i - bh / 2 - 0.02, label75, va="center", ha="left",
                fontsize=MIN_PT, color=INK, family=body, fontweight="bold")
        ax.text(xmax, i, f"{r.pair.total_2026_min / r.fastest.minutes:.0f}× faster", va="center",
                ha="right", fontsize=MIN_PT, color=NAVY, family=body, fontweight="bold")
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels([r.pair.label for r in rows], fontsize=MIN_PT, family=body, color=INK)
    ax.set_xlim(0, xmax)
    ticks = list(range(0, 41, 8))
    ax.set_xticks(ticks)
    ax.set_xticklabels([f"{t} h" for t in ticks], fontsize=MIN_PT, family=body, color=MUTED)
    ax.grid(axis="x", color=GRID, linewidth=0.6)
    ax.set_axisbelow(True)
    for s in ["top", "right", "left"]:
        ax.spines[s].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    ax.tick_params(length=0)
    ax.set_ylim(-0.7, len(rows) - 0.3)
    handles = [Patch(color=C26, label="2026: fastest real itinerary"),
               Patch(color=C75, label="2075: fastest chain"),
               Patch(color=C75_LIGHT, label="2075: energy-rule default, if slower")]
    ax.legend(handles=handles, loc="lower center", bbox_to_anchor=(0.32, 1.0), ncol=2,
              frameon=False, prop={"family": body, "size": MIN_PT}, handlelength=1.2)
    med26 = tm.median([r.pair.total_2026_min for r in results])
    med75 = tm.median([r.fastest.minutes for r in results])
    fig.text(0.015, 0.985, "Door to door, across the planet: 2026 against 2075", ha="left", va="top",
             fontsize=15, family=head, color=NAVY, fontweight="bold")
    fig.text(0.015, 0.015, f"Timing-model output. Median {tm.hm(med26)} in 2026, {tm.hm(med75)} in 2075. "
             "Schedules assume a booking timed to the departure.",
             ha="left", va="bottom", fontsize=MIN_PT, family=body, color=MUTED)
    plt.subplots_adjust(left=0.37, right=0.985, top=0.84, bottom=0.1)
    fig.savefig(path, dpi=300)
    plt.close(fig)
    return True
