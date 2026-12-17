"""Write the Au (fcc) workshop run folders (inputs only; POTCAR is assembled on the run machine from POTCAR.spec).

python -I make_au_runs.py OUTDIR phase1                  bulk EOS for 5 functionals, PBE ENCUT/k scans, isolated atoms
python -I make_au_runs.py OUTDIR phase2 A0.json          slabs, DOS/bands, case studies, Au/Cu interface (needs fitted a0)

Folder = OUTDIR/calc/<group>/<run>/ with INCAR KPOINTS POSCAR POTCAR.spec deps.env.
"""
import json
import math
import sys
from pathlib import Path

FUNC = {  # name: (INCAR lines, POTCAR library, a0 guess for the EOS window)
    "LDA": (["GGA = CA        ! LDA (Ceperley-Alder), with LDA PAW datasets"], "potpaw_LDA.64", 4.06),
    "PBE": (["GGA = PE"], "potpaw_PBE.64", 4.16),
    "PBEsol": (["GGA = PS"], "potpaw_PBE.64", 4.08),
    "r2SCAN": (["METAGGA = R2SCAN", "LMIXTAU = .TRUE.   ! mix the kinetic-energy density too (meta-GGA)"], "potpaw_PBE.64", 4.10),
    "PBE-D3BJ": (["GGA = PE", "IVDW = 12       ! DFT-D3 with Becke-Johnson damping"], "potpaw_PBE.64", 4.12),
}
COMMON = ["PREC = Accurate", "ENCUT = 400", "EDIFF = 1E-6", "ALGO = Normal", "LREAL = .FALSE.", "LASPH = .TRUE.",
          "LWAVE = .FALSE.", "LCHARG = .FALSE."]
METAL = ["ISMEAR = 1", "SIGMA = 0.1"]
STATIC = ["IBRION = -1", "NSW = 0"]


def incar(sysname, func, extra, common=None):
    lines = [f"SYSTEM = {sysname}"] + FUNC[func][0] + (common if common is not None else COMMON) + extra
    return "\n".join(lines) + "\n"


def write(root, rel, INCAR, KPOINTS, POSCAR, func, elems, depends="", contcar="", chgcar=""):
    d = Path(root, "calc", rel)
    d.mkdir(parents=True, exist_ok=True)
    (d / "INCAR").write_text(INCAR, newline="\n")
    (d / "KPOINTS").write_text(KPOINTS, newline="\n")
    (d / "POSCAR").write_text(POSCAR, newline="\n")
    (d / "POTCAR.spec").write_text(f"library: {FUNC[func][1]}\ndatasets: {' '.join(elems)}\n", newline="\n")
    (d / "deps.env").write_text(f'DEPENDS="{depends}"\nCONTCAR_FROM="{contcar}"\nCHGCAR_FROM="{chgcar}"\nIMAGES_FROM=""\nIMAGES=0\n', newline="\n")
    return rel


def kgamma(n1, n2, n3):
    return f"Gamma-centred mesh\n0\nGamma\n{n1} {n2} {n3}\n0 0 0\n"


GAMMA_ONLY = "Gamma point only\n0\nGamma\n1 1 1\n0 0 0\n"


def fcc_prim(a, el="Au"):
    return f"fcc {el}\n{a:.6f}\n0.0 0.5 0.5\n0.5 0.0 0.5\n0.5 0.5 0.0\n{el}\n1\nCartesian\n0 0 0\n"


# ---------- slab geometry (pure python) ----------
FACET = {  # in-plane vectors (units of a), layer spacing (units of a), in-plane shifts per layer (fractional), stacking period
    "111": ((1 / math.sqrt(2), 0.0), (1 / (2 * math.sqrt(2)), math.sqrt(3) / (2 * math.sqrt(2))), 1 / math.sqrt(3),
            [(0, 0), (1 / 3, 1 / 3), (2 / 3, 2 / 3)], 3),
    "100": ((1 / math.sqrt(2), 0.0), (0.0, 1 / math.sqrt(2)), 0.5, [(0, 0), (0.5, 0.5)], 2),
    "110": ((1 / math.sqrt(2), 0.0), (0.0, 1.0), 1 / (2 * math.sqrt(2)), [(0, 0), (0.5, 0.5)], 2),
}
KIN = {"111": (15, 15), "100": (15, 15), "110": (15, 11)}


def layers_poscar(title, facet, a_inplane, layers, vacuum=None, fix_middle=False):
    """layers: list of (element, spacing_above_previous_A or None for first). a_inplane: the lattice constant that sets the
    in-plane cell. vacuum=None -> periodic oriented bulk (c = sum of spacings incl. the wrap-around one, given as last+1)."""
    v1, v2, _, shifts, _ = FACET[facet]
    A1 = (v1[0] * a_inplane, v1[1] * a_inplane, 0.0)
    A2 = (v2[0] * a_inplane, v2[1] * a_inplane, 0.0)
    z, zs = 0.0, []
    for i, (_, dz) in enumerate(layers):
        if i:
            z += dz
        zs.append(z)
    if vacuum is None:
        c = z + layers[0][1]          # periodic: spacing from last layer back to the first
        z0 = 0.0
    else:
        c = z + vacuum
        z0 = vacuum / 2
    els = []
    for el, _ in layers:
        if el not in els:
            els.append(el)
    order = sorted(range(len(layers)), key=lambda i: (els.index(layers[i][0]), i))
    mid = len(layers) // 2
    out = [title, "1.0"] + [f"  {x:.8f} {y:.8f} {w:.8f}" for x, y, w in (A1, A2, (0.0, 0.0, c))]
    out += ["  " + " ".join(els), "  " + " ".join(str(sum(1 for e, _ in layers if e == el)) for el in els)]
    if fix_middle:
        out.append("Selective dynamics")
    out.append("Cartesian")
    for i in order:
        f1, f2 = shifts[i % len(shifts)]
        x = f1 * A1[0] + f2 * A2[0]
        y = f1 * A1[1] + f2 * A2[1]
        line = f"  {x:.8f} {y:.8f} {zs[i] + z0:.8f}"
        if fix_middle:
            line += "  F F F" if (len(layers) % 2 == 1 and i == mid) else "  T T T"
        out.append(line)
    return "\n".join(out) + "\n"


def au_slab(facet, a, n, vacuum, fix_middle=False):
    d = FACET[facet][2] * a
    return layers_poscar(f"Au({facet}) {n} layers, {vacuum} A vacuum, a={a:.4f}", facet, a,
                         [("Au", d)] * n, vacuum, fix_middle)


def au_oriented_bulk(facet, a):
    d = FACET[facet][2] * a
    n = FACET[facet][4]
    return layers_poscar(f"Au bulk oriented along ({facet}), {n} layers, a={a:.4f}", facet, a, [("Au", d)] * n)


def zcentre(poscar):
    """mean fractional z of all atoms in a Cartesian POSCAR written by layers_poscar (for DIPOL)"""
    L = poscar.splitlines()
    c = float(L[4].split()[2])
    i = L.index("Cartesian") + 1
    zs = [float(l.split()[2]) for l in L[i:] if l.strip()]
    return sum(zs) / len(zs) / c


def kslab(facet):
    k1, k2 = KIN[facet]
    return kgamma(k1, k2, 1)


def kbulk_oriented(facet, a):
    d = FACET[facet][2] * a
    c = FACET[facet][4] * d
    k1 = KIN[facet][0]
    a1 = FACET[facet][0][0] * a
    return kgamma(KIN[facet][0], KIN[facet][1], max(1, round(k1 * a1 / c)))


# ---------- phase 1 ----------
def phase1(root):
    runs = []
    for f, (_, _, a0) in FUNC.items():
        for s in [0.95 + 0.01 * i for i in range(11)]:
            runs.append(write(root, f"au_eos/{f}/a_{a0 * s:.4f}", incar(f"Au fcc EOS {f}", f, METAL + STATIC),
                              kgamma(17, 17, 17), fcc_prim(a0 * s), f, ["Au"]))
    for e in (250, 300, 350, 400, 450, 500, 550):
        runs.append(write(root, f"au_conv/encut/E_{e}",
                          incar("Au ENCUT test", "PBE", METAL + STATIC, [c if not c.startswith("ENCUT") else f"ENCUT = {e}" for c in COMMON]),
                          kgamma(17, 17, 17), fcc_prim(4.16), "PBE", ["Au"]))
    for k in (7, 9, 11, 13, 15, 17, 19, 21, 23):
        runs.append(write(root, f"au_conv/kpoints/k_{k}", incar("Au k-point test", "PBE", METAL + STATIC),
                          kgamma(k, k, k), fcc_prim(4.16), "PBE", ["Au"]))
    atom_box = "Au atom in a box\n1.0\n 12.0 0 0\n 0 12.5 0\n 0 0 13.0\nAu\n1\nCartesian\n0 0 0\n"
    for f in FUNC:
        runs.append(write(root, f"au_atom/{f}",
                          incar(f"isolated Au atom {f}", f, ["ISPIN = 2", "MAGMOM = 1", "NUPDOWN = 1", "ISMEAR = 0",
                                                              "SIGMA = 0.01", "ISYM = 0", "NELM = 200"] + STATIC),
                          GAMMA_ONLY, atom_box, f, ["Au"]))
    return runs


# ---------- phase 2 ----------
def phase2(root, a0s):
    aP = a0s["PBE"]
    runs = {"cpu": [], "gpu": [], "iface": []}
    # in-session PBE tutorials (4 CPU cores)
    scf = write(root, "au_dos/01_scf", incar("Au SCF for DOS/bands", "PBE", METAL + STATIC + ["LCHARG = .TRUE."],
                                             [c for c in COMMON if not c.startswith("LCHARG")]),
                kgamma(17, 17, 17), fcc_prim(aP), "PBE", ["Au"])
    dos = write(root, "au_dos/02_dos", incar("Au DOS", "PBE", ["ISMEAR = -5", "ICHARG = 11", "LORBIT = 11", "NEDOS = 3001"] + STATIC),
                kgamma(25, 25, 25), fcc_prim(aP), "PBE", ["Au"], depends="../01_scf", chgcar="../01_scf")
    path = ("k-path G-X-W-L-G-K (fcc primitive)\n40\nLine-mode\nReciprocal\n"
            "0 0 0 G\n0.5 0 0.5 X\n\n0.5 0 0.5 X\n0.5 0.25 0.75 W\n\n0.5 0.25 0.75 W\n0.5 0.5 0.5 L\n\n"
            "0.5 0.5 0.5 L\n0 0 0 G\n\n0 0 0 G\n0.375 0.375 0.75 K\n")
    bands = write(root, "au_dos/03_bands", incar("Au bands", "PBE", ["ISMEAR = 0", "SIGMA = 0.05", "ICHARG = 11", "LORBIT = 11"] + STATIC),
                  path, fcc_prim(aP), "PBE", ["Au"], depends="../01_scf", chgcar="../01_scf")
    runs["cpu"] += [scf, dos, bands]
    runs["cpu"].append(write(root, "au_surf_session/bulk_oriented_111", incar("Au bulk (111)-oriented", "PBE", METAL + STATIC),
                             kbulk_oriented("111", aP), au_oriented_bulk("111", aP), "PBE", ["Au"]))
    runs["cpu"].append(write(root, "au_surf_session/au111_N5", incar("Au(111) 5 layers", "PBE", METAL + STATIC),
                             kslab("111"), au_slab("111", aP, 5, 15.0), "PBE", ["Au"]))

    # functional comparison: Au(111) 7 layers + oriented bulk at each functional's own a0
    for f in FUNC:
        a = a0s[f]
        runs["gpu"].append(write(root, f"au_func/{f}/bulk_oriented_111", incar(f"Au bulk (111)-oriented {f}", f, METAL + STATIC),
                                 kbulk_oriented("111", a), au_oriented_bulk("111", a), f, ["Au"]))
        runs["gpu"].append(write(root, f"au_func/{f}/au111_N7", incar(f"Au(111) 7 layers {f}", f, METAL + STATIC),
                                 kslab("111"), au_slab("111", a, 7, 15.0), f, ["Au"]))

    # surface case study (PBE)
    for fa in ("111", "100", "110"):
        runs["gpu"].append(write(root, f"au_surf_case/{fa}/bulk_oriented", incar(f"Au bulk ({fa})-oriented", "PBE", METAL + STATIC),
                                 kbulk_oriented(fa, aP), au_oriented_bulk(fa, aP), "PBE", ["Au"]))
        for n in (3, 5, 7, 9, 11, 13):
            runs["gpu"].append(write(root, f"au_surf_case/{fa}/layers/N{n:02d}", incar(f"Au({fa}) {n} layers", "PBE", METAL + STATIC),
                                     kslab(fa), au_slab(fa, aP, n, 15.0), "PBE", ["Au"]))
        for v in (6, 8, 10, 12, 15, 20):
            runs["gpu"].append(write(root, f"au_surf_case/{fa}/vacuum/V{v:02d}", incar(f"Au({fa}) 7 layers vac {v}", "PBE", METAL + STATIC),
                                     kslab(fa), au_slab(fa, aP, 7, float(v)), "PBE", ["Au"]))
        runs["gpu"].append(write(root, f"au_surf_case/{fa}/relaxed/N07", incar(f"Au({fa}) 7 layers relaxed", "PBE",
                                 METAL + ["IBRION = 2", "ISIF = 2", "NSW = 60", "EDIFFG = -0.02"]),
                                 kslab(fa), au_slab(fa, aP, 7, 15.0, fix_middle=True), "PBE", ["Au"]))
    for k in (9, 12, 15, 18, 21):
        runs["gpu"].append(write(root, f"au_surf_case/111/kpoints/K{k:02d}", incar(f"Au(111) 7 layers k {k}", "PBE", METAL + STATIC),
                                 kgamma(k, k, 1), au_slab("111", aP, 7, 15.0), "PBE", ["Au"]))
        runs["gpu"].append(write(root, f"au_surf_case/111/kpoints/bulk_K{k:02d}", incar(f"Au bulk (111) k {k}", "PBE", METAL + STATIC),
                                 kgamma(k, k, max(1, round(k * 0.4))), au_oriented_bulk("111", aP), "PBE", ["Au"]))
    for e in ("1E-4", "1E-5", "1E-6", "1E-7"):
        runs["gpu"].append(write(root, f"au_surf_case/111/ediff/EDIFF_{e}", incar(f"Au(111) 7L EDIFF {e}", "PBE", METAL + STATIC,
                                 [c if not c.startswith("EDIFF") else f"EDIFF = {e}" for c in COMMON]),
                                 kslab("111"), au_slab("111", aP, 7, 15.0), "PBE", ["Au"]))
    for g in ("-0.10", "-0.05", "-0.02", "-0.01"):
        runs["gpu"].append(write(root, f"au_surf_case/111/ediffg/EDIFFG_{g}", incar(f"Au(111) 7L relax EDIFFG {g}", "PBE",
                                 METAL + ["IBRION = 2", "ISIF = 2", "NSW = 80", f"EDIFFG = {g}"]),
                                 kslab("111"), au_slab("111", aP, 7, 15.0, fix_middle=True), "PBE", ["Au"]))

    # Au/Cu(111) interface, two in-plane lattices
    aCu = a0s["Cu_PBE"]
    for tag, a_ip in (("avg", (aP + aCu) / 2), ("Cu_matched", aCu)):
        dAu, dCu = aP / math.sqrt(3), aCu / math.sqrt(3)
        dI = (dAu + dCu) / 2
        relax = METAL + ["IBRION = 2", "NSW = 80", "EDIFFG = -0.02"]
        cell_relax = relax + ["ISIF = 3", "LATTICE_CONSTRAINTS = .FALSE. .FALSE. .TRUE.   ! relax c only, in-plane fixed"]
        base = f"au_cu_iface/{tag}"
        kk = kgamma(15, 15, 1)
        runs["iface"].append(write(root, f"{base}/bulk_Au_strained", incar("strained Au bulk (111)", "PBE", cell_relax),
                                   kgamma(15, 15, 6), layers_poscar("Au strained", "111", a_ip, [("Au", dAu)] * 3), "PBE", ["Au"]))
        runs["iface"].append(write(root, f"{base}/bulk_Cu_strained", incar("strained Cu bulk (111)", "PBE", cell_relax),
                                   kgamma(15, 15, 7), layers_poscar("Cu strained", "111", a_ip, [("Cu", dCu)] * 3), "PBE", ["Cu"]))
        sl = [("Au", dI)] + [("Au", dAu)] * 5 + [("Cu", dI)] + [("Cu", dCu)] * 5
        runs["iface"].append(write(root, f"{base}/superlattice_6Au6Cu", incar("Au6/Cu6 superlattice", "PBE", cell_relax),
                                   kgamma(15, 15, 2), layers_poscar("Au6Cu6 superlattice", "111", a_ip, sl), "PBE", ["Au", "Cu"]))
        runs["iface"].append(write(root, f"{base}/slab_Au6", incar("Au6 slab", "PBE", relax + ["ISIF = 2"]),
                                   kk, layers_poscar("Au6 slab", "111", a_ip, [("Au", dAu)] * 6, 15.0), "PBE", ["Au"]))
        runs["iface"].append(write(root, f"{base}/slab_Cu6", incar("Cu6 slab", "PBE", relax + ["ISIF = 2"]),
                                   kk, layers_poscar("Cu6 slab", "111", a_ip, [("Cu", dCu)] * 6, 15.0), "PBE", ["Cu"]))
        sw = [("Au", None)] + [("Au", dAu)] * 5 + [("Cu", dI)] + [("Cu", dCu)] * 5
        sw[0] = ("Au", dAu)
        pos = layers_poscar("Au6Cu6 slab", "111", a_ip, sw, 15.0)
        runs["iface"].append(write(root, f"{base}/slab_Au6Cu6", incar("Au6/Cu6 bilayer slab", "PBE", relax + ["ISIF = 2",
                                   "IDIPOL = 3", "LDIPOL = .TRUE.   ! Au and Cu faces differ: correct the dipole across the vacuum",
                                   f"DIPOL = 0.5 0.5 {zcentre(pos):.4f}"]), kk, pos, "PBE", ["Au", "Cu"]))
    return runs


if __name__ == "__main__":
    root = Path(sys.argv[1])
    if sys.argv[2] == "phase1":
        r = phase1(root)
        (root / "phase1.txt").write_text("\n".join(r) + "\n")
        print(len(r), "phase-1 folders")
    else:
        r = phase2(root, json.loads(Path(sys.argv[3]).read_text()))
        for k, v in r.items():
            (root / f"phase2_{k}.txt").write_text("\n".join(v) + "\n")
            print(k, len(v))
