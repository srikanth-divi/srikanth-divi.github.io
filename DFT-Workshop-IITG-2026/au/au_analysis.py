"""Analyse the fcc Au workshop runs from results.tsv (made by tools/collect.sh on the run machines).

python -I au_analysis.py RESULTS.tsv OUTDIR

Columns of results.tsv: run path, NIONS, E0 (energy sigma->0, eV), F (free energy TOTEN, eV), volume (A^3),
elapsed (s), MPI ranks, SCF iterations, host.  Every energy below uses the E0 column for both bulk and atom.
Writes OUTDIR/au_summary.json and PNG plots; prints the tables shown on the workshop pages.
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

EV_A3_TO_GPA = 160.21766
FUNCS = ["LDA", "PBE", "PBEsol", "r2SCAN", "PBE-D3BJ"]
COLOURS = dict(zip(FUNCS, ["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e"]))


def load(path):
    rows = {}
    for line in Path(path).read_text().splitlines():
        p = line.split("\t")
        if len(p) < 9:
            continue
        rows[p[0]] = dict(n=int(p[1]), e0=float(p[2]), f=float(p[3]), vol=float(p[4]), t=float(p[5]),
                          np=p[6], it=int(p[7]), host=p[8])
    return rows


def bm3(v, e0, v0, b0, bp):
    eta = (v0 / v) ** (2 / 3)
    return e0 + 9 * v0 * b0 / 16 * ((eta - 1) ** 3 * bp + (eta - 1) ** 2 * (6 - 4 * eta))


def fit_bm3(v, e):
    """Birch-Murnaghan 3rd order fitted as a cubic in V^(-2/3) (linear least squares, no starting guess)."""
    x = v ** (-2 / 3)
    c = np.polyfit(x, e, 3)
    d1, d2 = np.polyder(c), np.polyder(c, 2)
    roots = [r.real for r in np.roots(d1) if abs(r.imag) < 1e-12 and np.polyval(d2, r.real) > 0]
    x0 = min(roots, key=lambda r: abs(r - x.mean()))
    v0 = x0 ** (-3 / 2)
    # B = V d2E/dV2 at V0, from the chain rule with x = V^(-2/3)
    dxdv = -2 / 3 * v0 ** (-5 / 3)
    d2xdv2 = 10 / 9 * v0 ** (-8 / 3)
    e2 = np.polyval(d2, x0) * dxdv ** 2 + np.polyval(d1, x0) * d2xdv2
    b0 = v0 * e2
    e0 = np.polyval(c, x0)
    # B' from a numerical derivative of B(V) = V E''(V)
    def bulk(vv):
        xx = vv ** (-2 / 3)
        dx = -2 / 3 * vv ** (-5 / 3)
        ddx = 10 / 9 * vv ** (-8 / 3)
        return vv * (np.polyval(d2, xx) * dx ** 2 + np.polyval(d1, xx) * ddx)
    h = 1e-3 * v0
    p = lambda vv: -(np.polyval(d1, vv ** (-2 / 3)) * (-2 / 3) * vv ** (-5 / 3))
    bp = (bulk(v0 + h) - bulk(v0 - h)) / (p(v0 + h) - p(v0 - h))
    resid = e - np.polyval(c, x)
    return dict(e0=float(e0), v0=float(v0), a0=float((4 * v0) ** (1 / 3)), B_GPa=float(b0 * EV_A3_TO_GPA),
                Bp=float(bp), max_resid_meV=float(1000 * np.abs(resid).max()))


def main(res, out):
    out.mkdir(parents=True, exist_ok=True)
    R = load(res)
    S = {"energy_column": "E0 (energy sigma->0)", "eos": {}, "eos_inner7": {}, "ecoh_eV": {}, "timing": {}}

    # ---- EOS per functional ----
    fig, ax = plt.subplots(figsize=(6.2, 4.2))
    for f in FUNCS:
        pts = sorted((r["vol"], r["e0"]) for k, r in R.items() if k.startswith(f"au_eos/{f}/"))
        if len(pts) < 7:
            continue
        v, e = map(np.array, zip(*pts))
        fit = fit_bm3(v, e)
        S["eos"][f] = fit
        mid = np.argsort(np.abs(v - fit["v0"]))[:7]
        S["eos_inner7"][f] = fit_bm3(v[mid], e[mid])
        vv = np.linspace(v.min(), v.max(), 200)
        ax.plot(v, 1000 * (e - fit["e0"]), "o", color=COLOURS[f], ms=4)
        x = vv ** (-2 / 3)
        c = np.polyfit(v ** (-2 / 3), e, 3)
        ax.plot(vv, 1000 * (np.polyval(c, x) - fit["e0"]), "-", color=COLOURS[f],
                label=f"{f}: a0 = {fit['a0']:.3f} Å, B = {fit['B_GPa']:.0f} GPa")
    ax.set_xlabel("volume per atom (Å$^3$)")
    ax.set_ylabel("E − E$_0$ (meV/atom)")
    ax.set_title("fcc Au: energy–volume curves, five functionals")
    ax.legend(fontsize=7.5, frameon=False)
    fig.tight_layout()
    fig.savefig(out / "au_eos_functionals.png", dpi=150)
    plt.close(fig)

    # ---- convergence (PBE) ----
    for kind, key, lab, conv in (("encut", "E_", "ENCUT (eV)", int), ("kpoints", "k_", "k-mesh n (n×n×n, Γ-centred)", int)):
        pts = sorted((conv(k.rsplit(key, 1)[1]), r["e0"]) for k, r in R.items() if k.startswith(f"au_conv/{kind}/"))
        if not pts:
            continue
        x, e = map(np.array, zip(*pts))
        d = 1000 * (e - e[-1])
        S[f"conv_{kind}"] = {str(int(a)): round(float(b), 2) for a, b in zip(x, d)}
        fig, ax = plt.subplots(figsize=(4.8, 3.4))
        ax.plot(x, d, "o-", color="#d95f02")
        ax.axhspan(-1, 1, color="#999", alpha=0.2, label="±1 meV/atom")
        ax.set_xlabel(lab)
        ax.set_ylabel(f"E − E(last) (meV/atom)")
        ax.set_title(f"Au bulk (PBE): {kind} convergence")
        lim = max(5, min(50, np.abs(d).max() * 1.1))
        ax.set_ylim(-lim, lim)
        ax.legend(frameon=False, fontsize=8)
        fig.tight_layout()
        fig.savefig(out / f"au_conv_{kind}.png", dpi=150)
        plt.close(fig)

    # ---- cohesive energy: E_coh = E_atom - E_bulk(per atom, at the fitted minimum) ----
    for f in FUNCS:
        a = R.get(f"au_atom/{f}")
        if a and f in S["eos"]:
            S["ecoh_eV"][f] = round(a["e0"] - S["eos"][f]["e0"], 3)

    # ---- spin-orbit coupling (vasp_ncl, LSORBIT): same EOS points and atom, per functional ----
    S["soc"] = {}
    for f in FUNCS:
        pts = sorted((r["vol"], r["e0"]) for k, r in R.items() if k.startswith(f"au_soc/{f}/eos/"))
        a = R.get(f"au_soc/{f}/atom")
        if len(pts) >= 7:
            v, e = map(np.array, zip(*pts))
            fit = fit_bm3(v, e)
            if a:
                fit["E_coh"] = round(a["e0"] - fit["e0"], 3)
            S["soc"][f] = fit

    # ---- timings: one run of each kind, measured on the hardware it ran on ----
    by = defaultdict(list)
    for k, r in R.items():
        grp = "/".join(k.split("/")[:2]) if k.startswith(("au_eos", "au_conv")) else k
        by[grp].append((r["t"], r["np"], r["host"]))
    S["timing"] = {g: dict(n=len(v), mean_s=round(sum(t for t, _, _ in v) / len(v), 1),
                           ranks=v[0][1], host=v[0][2]) for g, v in sorted(by.items())}

    (out / "au_summary.json").write_text(json.dumps(S, indent=1))

    print(f"{'functional':10} {'a0 (Å)':>8} {'B (GPa)':>8} {'Bp':>6} {'Ecoh (eV)':>10} {'fit resid':>10} | inner-7: a0, B")
    for f in FUNCS:
        if f in S["eos"]:
            q, i = S["eos"][f], S["eos_inner7"][f]
            print(f"{f:10} {q['a0']:8.4f} {q['B_GPa']:8.1f} {q['Bp']:6.2f} {S['ecoh_eV'].get(f, float('nan')):10.3f} "
                  f"{q['max_resid_meV']:7.2f} meV | {i['a0']:.4f}, {i['B_GPa']:.1f}")
    for k in ("conv_encut", "conv_kpoints"):
        if k in S:
            print(k, S[k])
    print(json.dumps({f: round(S['eos'][f]['a0'], 4) for f in S['eos']}))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
