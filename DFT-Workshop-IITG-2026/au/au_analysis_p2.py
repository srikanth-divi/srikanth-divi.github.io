"""Surface, functional, interface and DOS/band analysis for the fcc Au workshop runs (phase 2).

python -I au_analysis_p2.py RESULTS.tsv A0.json OUTDIR [DOSDIR]

RESULTS.tsv : from tools/collect.sh (path, NIONS, E0, F, volume, elapsed, ranks, SCF iterations, host[, ionic steps])
A0.json     : fitted lattice constants {"LDA":..., "PBE":..., ..., "Cu_PBE":...} (Å), the ones the slabs were built with
DOSDIR      : optional folder with au_dos/02_dos/{DOSCAR,OUTCAR} and au_dos/03_bands/{EIGENVAL,OUTCAR}

Surface energy (oriented-bulk reference, same in-plane cell and k-mesh):
    gamma = (E_slab - N * e_bulk) / (2 A),  e_bulk = E(oriented bulk) / N_bulk
Cross-check (linear fit): E_slab(N) = N * e_fit + 2 A gamma_fit, fitted over N >= 7.
Interface (coherent p(1x1) Au(111)/Cu(111), in-plane cell fixed):
    W_adh  = (E_Au6 + E_Cu6 - E_Au6Cu6) / A            (work of adhesion, two free surfaces -> one interface)
    g_int  = (E_superlattice - 6 e_Au - 6 e_Cu) / (2 A)  (interface energy, two interfaces per cell)
All energies use the E0 (sigma -> 0) column. 1 eV/Å^2 = 16.0218 J/m^2.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

J = 16.0218
FUNCS = ["LDA", "PBE", "PBEsol", "r2SCAN", "PBE-D3BJ"]
AREA = {"111": lambda a: math.sqrt(3) / 4 * a * a, "100": lambda a: a * a / 2, "110": lambda a: a * a / math.sqrt(2)}
COL = {"111": "#d95f02", "100": "#1b9e77", "110": "#7570b3"}


def load(path):
    R = {}
    for line in Path(path).read_text().splitlines():
        p = line.split("\t")
        if len(p) >= 9:
            R[p[0]] = dict(n=int(p[1]), e0=float(p[2]), t=float(p[5]), np=p[6], it=int(p[7]), host=p[8],
                           ionic=int(p[9]) if len(p) > 9 and p[9] else None)
    return R


def gamma(R, slab, bulk, area):
    s, b = R.get(slab), R.get(bulk)
    if not s or not b:
        return None
    return (s["e0"] - s["n"] * b["e0"] / b["n"]) / (2 * area) * J


def main(res, a0f, out, dosdir=None):
    out.mkdir(parents=True, exist_ok=True)
    R = load(res)
    A0 = json.loads(Path(a0f).read_text())
    aP = A0["PBE"]
    S = {"units": "surface and interface energies in J/m^2", "notes": [
        "Ideal (1x1) unreconstructed surfaces; real Au(110) is (1x2) missing-row, Au(100) and Au(111) reconstruct.",
        "Scalar-relativistic PAW, no spin-orbit coupling, no zero-point energy.",
        "Interface: coherent p(1x1) cell with 6-13 % in-plane strain; a model of bonding across the interface, not real Au/Cu."]}

    # ---- session run: Au(111) 5 layers ----
    S["session_au111_N5"] = gamma(R, "au_surf_session/au111_N5", "au_surf_session/bulk_oriented_111", AREA["111"](aP))

    # ---- functional comparison: Au(111) 7 layers at each functional's own a0 ----
    S["functional_gamma111_N7"] = {f: gamma(R, f"au_func/{f}/au111_N7", f"au_func/{f}/bulk_oriented_111", AREA["111"](A0[f]))
                                   for f in FUNCS}

    # ---- layer and vacuum convergence, relaxation ----
    fig, axs = plt.subplots(1, 2, figsize=(9.4, 3.6))
    for fa in ("111", "100", "110"):
        A = AREA[fa](aP)
        bulk = f"au_surf_case/{fa}/bulk_oriented"
        Ns = sorted(int(k[-2:]) for k in R if k.startswith(f"au_surf_case/{fa}/layers/N"))
        g = {n: gamma(R, f"au_surf_case/{fa}/layers/N{n:02d}", bulk, A) for n in Ns}
        S.setdefault("layers", {})[fa] = g
        if g:
            axs[0].plot(list(g), list(g.values()), "o-", color=COL[fa], label=f"Au({fa})")
        # linear fit over N >= 7
        pts = [(n, R[f"au_surf_case/{fa}/layers/N{n:02d}"]["e0"]) for n in Ns if n >= 7]
        if len(pts) >= 3:
            n, e = map(np.array, zip(*pts))
            slope, icpt = np.polyfit(n, e, 1)
            S.setdefault("linear_fit", {})[fa] = dict(e_bulk_fit=float(slope), gamma=float(icpt / (2 * A) * J),
                                                      e_bulk_ref=R[bulk]["e0"] / R[bulk]["n"] if bulk in R else None)
        Vs = sorted(int(k[-2:]) for k in R if k.startswith(f"au_surf_case/{fa}/vacuum/V"))
        gv = {v: gamma(R, f"au_surf_case/{fa}/vacuum/V{v:02d}", bulk, A) for v in Vs}
        S.setdefault("vacuum", {})[fa] = gv
        if gv:
            axs[1].plot(list(gv), list(gv.values()), "s-", color=COL[fa], label=f"Au({fa}), 7 layers")
        rel = gamma(R, f"au_surf_case/{fa}/relaxed/N07", bulk, A)
        S.setdefault("relaxed_N07", {})[fa] = dict(relaxed=rel, unrelaxed=g.get(7),
                                                    delta=None if rel is None or g.get(7) is None else rel - g[7])
    axs[0].set_xlabel("number of layers N")
    axs[0].set_ylabel("γ (J/m$^2$), unrelaxed")
    axs[0].set_title("Layer convergence (15 Å vacuum)")
    axs[1].set_xlabel("vacuum thickness (Å)")
    axs[1].set_title("Vacuum convergence")
    for ax in axs:
        ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(out / "au_surface_layers_vacuum.png", dpi=150)
    plt.close(fig)

    # ---- k-points for Au(111) 7L with matching bulk mesh ----
    ks = sorted(int(k[-2:]) for k in R if k.startswith("au_surf_case/111/kpoints/K"))
    gk = {k: gamma(R, f"au_surf_case/111/kpoints/K{k:02d}", f"au_surf_case/111/kpoints/bulk_K{k:02d}", AREA["111"](aP))
          for k in ks}
    S["kpoints_111"] = gk
    # ---- EDIFF (static) and EDIFFG (relaxation) ----
    ed = {k.split("_")[-1]: R[k] for k in R if k.startswith("au_surf_case/111/ediff/")}
    bulk111 = "au_surf_case/111/bulk_oriented"
    S["ediff_111"] = {e: dict(gamma=gamma(R, f"au_surf_case/111/ediff/EDIFF_{e}", bulk111, AREA["111"](aP)),
                              scf_iterations=r["it"], time_s=r["t"]) for e, r in sorted(ed.items(), key=lambda x: -float(x[0]))}
    eg = {k.split("_")[-1]: R[k] for k in R if k.startswith("au_surf_case/111/ediffg/")}
    S["ediffg_111"] = {e: dict(gamma=gamma(R, f"au_surf_case/111/ediffg/EDIFFG_{e}", bulk111, AREA["111"](aP)),
                               ionic_steps=r["ionic"], scf_iterations=r["it"], time_s=r["t"])
                       for e, r in sorted(eg.items(), key=lambda x: -abs(float(x[0])))}
    fig, axs = plt.subplots(1, 3, figsize=(11, 3.3))
    if gk:
        axs[0].plot(list(gk), list(gk.values()), "o-", color=COL["111"])
    axs[0].set_xlabel("in-plane k mesh n (n×n×1)")
    axs[0].set_ylabel("γ(111) (J/m$^2$)")
    axs[0].set_title("k-points (bulk mesh matched)")
    if S["ediff_111"]:
        x = [float(e) for e in S["ediff_111"]]
        y = [v["gamma"] for v in S["ediff_111"].values()]
        axs[1].semilogx(x, y, "o-", color=COL["111"])
        for xi, v in zip(x, S["ediff_111"].values()):
            axs[1].annotate(f"{v['scf_iterations']} SCF", (xi, v["gamma"]), fontsize=7, xytext=(3, 4), textcoords="offset points")
    axs[1].set_xlabel("EDIFF (eV)")
    axs[1].set_title("EDIFF, static 7 layers")
    if S["ediffg_111"]:
        x = [abs(float(e)) for e in S["ediffg_111"]]
        y = [v["gamma"] for v in S["ediffg_111"].values()]
        axs[2].semilogx(x, y, "s-", color=COL["111"])
        for xi, v in zip(x, S["ediffg_111"].values()):
            axs[2].annotate(f"{v['ionic_steps']} steps", (xi, v["gamma"]), fontsize=7, xytext=(3, 4), textcoords="offset points")
        axs[2].invert_xaxis()
    axs[2].set_xlabel("|EDIFFG| (eV/Å), force criterion")
    axs[2].set_title("EDIFFG, relaxed 7 layers")
    fig.tight_layout()
    fig.savefig(out / "au111_k_ediff_ediffg.png", dpi=150)
    plt.close(fig)

    # ---- functional bar chart ----
    fg = {f: v for f, v in S["functional_gamma111_N7"].items() if v is not None}
    if fg:
        fig, ax = plt.subplots(figsize=(5.2, 3.4))
        ax.bar(list(fg), list(fg.values()), color=["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e"][:len(fg)])
        for i, v in enumerate(fg.values()):
            ax.text(i, v, f"{v:.3f}", ha="center", va="bottom", fontsize=8)
        ax.set_ylabel("γ Au(111) (J/m$^2$), 7 layers")
        ax.set_title("Surface energy depends on the functional")
        fig.tight_layout()
        fig.savefig(out / "au111_gamma_functionals.png", dpi=150)
        plt.close(fig)

    # ---- interface ----
    aCu = A0["Cu_PBE"]
    for tag, a_ip in (("avg", (aP + aCu) / 2), ("Cu_matched", aCu)):
        b = f"au_cu_iface/{tag}"
        A = AREA["111"](a_ip)
        need = [f"{b}/{x}" for x in ("slab_Au6", "slab_Cu6", "slab_Au6Cu6", "bulk_Au_strained", "bulk_Cu_strained")]
        if not all(k in R for k in need):     # the superlattice is optional: without it gamma_int is left empty
            S.setdefault("interface", {})[tag] = None
            continue
        e = {k.split("/")[-1]: R[k] for k in need + [f"{b}/superlattice_6Au6Cu"] if k in R}
        eAu, eCu = e["bulk_Au_strained"]["e0"] / 3, e["bulk_Cu_strained"]["e0"] / 3
        S.setdefault("interface", {})[tag] = dict(
            a_inplane_conv=a_ip, strain_Au_pct=100 * (a_ip / aP - 1), strain_Cu_pct=100 * (a_ip / aCu - 1),
            W_adh=(e["slab_Au6"]["e0"] + e["slab_Cu6"]["e0"] - e["slab_Au6Cu6"]["e0"]) / A * J,
            gamma_int=(e["superlattice_6Au6Cu"]["e0"] - 6 * eAu - 6 * eCu) / (2 * A) * J if "superlattice_6Au6Cu" in e else None,
            gamma_Au_strained=(e["slab_Au6"]["e0"] - 6 * eAu) / (2 * A) * J,
            gamma_Cu_strained=(e["slab_Cu6"]["e0"] - 6 * eCu) / (2 * A) * J)

    # ---- timings ----
    S["timing"] = {k: dict(s=r["t"], ranks=r["np"], host=r["host"]) for k, r in sorted(R.items())
                   if not k.startswith(("au_eos", "au_conv", "au_atom"))}

    if dosdir:
        dos_bands(Path(dosdir), out, S)

    (out / "au_summary_p2.json").write_text(json.dumps(S, indent=1))
    print(json.dumps({k: v for k, v in S.items() if k not in ("timing", "notes")}, indent=1))


def dos_bands(D, out, S):
    """Total and s/d-projected DOS (LORBIT=11, non-spin) and the band structure along G-X-W-L-G-K."""
    oc = (D / "au_dos/02_dos/OUTCAR").read_text(errors="ignore")
    ef = float([l for l in oc.splitlines() if "E-fermi" in l][-1].split()[2])
    L = (D / "au_dos/02_dos/DOSCAR").read_text().splitlines()
    nedos = int(L[5].split()[2])
    tot = np.array([list(map(float, l.split()[:3])) for l in L[6:6 + nedos]])
    p = np.array([list(map(float, l.split())) for l in L[7 + nedos:7 + 2 * nedos]])
    e = tot[:, 0] - ef
    s_, d_ = p[:, 1], p[:, 5:10].sum(1)
    fig, ax = plt.subplots(figsize=(5.4, 3.6))
    ax.plot(e, tot[:, 1], color="k", lw=1, label="total")
    ax.fill_between(e, d_, color="#d95f02", alpha=0.4, label="Au 5d")
    ax.plot(e, s_ * 5, color="#1b9e77", lw=1, label="Au 6s (×5)")
    ax.axvline(0, color="#888", ls="--", lw=0.8)
    ax.set_xlim(-9, 4)
    ax.set_ylim(0, None)
    ax.set_xlabel("E − E$_F$ (eV)")
    ax.set_ylabel("states/eV/atom")
    ax.set_title("fcc Au density of states (PBE)")
    ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(out / "au_dos.png", dpi=150)
    plt.close(fig)
    m = (e > -12) & (e < 0)
    ed = float(np.trapezoid(e[m] * d_[m], e[m]) / np.trapezoid(d_[m], e[m]))
    S["dos"] = dict(E_fermi=ef, d_band_centre_eV=ed)
    # bands
    ev = (D / "au_dos/03_bands/EIGENVAL").read_text().split("\n")
    nk, nb = map(int, ev[5].split()[1:3])
    kpts, bands, i = [], [], 7
    for _ in range(nk):
        kpts.append(list(map(float, ev[i].split()[:3])))
        bands.append([float(ev[i + 1 + j].split()[1]) for j in range(nb)])
        i += nb + 2
    kpts, bands = np.array(kpts), np.array(bands)
    efb = float([l for l in (D / "au_dos/03_bands/OUTCAR").read_text(errors="ignore").splitlines() if "E-fermi" in l][-1].split()[2])
    a = S.get("a0_PBE", 4.1564)
    B = 2 * math.pi / a * np.array([[-1, 1, 1], [1, -1, 1], [1, 1, -1]])
    x = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(kpts @ B, axis=0), axis=1))])
    fig, ax = plt.subplots(figsize=(5.4, 3.8))
    for b_ in bands.T:
        ax.plot(x, b_ - ef, color="#333", lw=0.9)
    labels = ["Γ", "X", "W", "L", "Γ", "K"]
    ticks = [x[0]] + [x[i] for i in range(39, nk, 40)]
    for t in ticks:
        ax.axvline(t, color="#bbb", lw=0.6)
    ax.axhline(0, color="#d95f02", ls="--", lw=0.8)
    ax.set_xticks(ticks[:len(labels)])
    ax.set_xticklabels(labels[:len(ticks)])
    ax.set_xlim(x[0], x[-1])
    ax.set_ylim(-9, 5)
    ax.set_ylabel("E − E$_F$ (eV)")
    ax.set_title("fcc Au band structure (PBE)")
    fig.tight_layout()
    fig.savefig(out / "au_bands.png", dpi=150)
    plt.close(fig)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4] if len(sys.argv) > 4 else None)
