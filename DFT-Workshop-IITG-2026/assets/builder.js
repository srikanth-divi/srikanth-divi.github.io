// Structure Builder (builder.html): runs the participant's ASE code in this browser through Pyodide and shows the
// structure left in `atoms` in the 3D viewer of site.js (window.ws3D). Nothing is sent to any server of ours.
(function () {
  "use strict";
  var PYO = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
  var PYO_SRI = "sha384-90so5tCKvl0xs9agU29IMKlAVzhfzFX7QO//YxQkRhJG58bBZrFN+2ZTRB026X5X";
  var ASE = "ase==3.30.0";
  var MAX_ATOMS = 2000;
  // helper defined once in Python: checks `atoms` and returns everything the page shows, as JSON
  var HELPER = [
    "import io, json",
    "from ase import Atoms",
    "from ase.io import write as _ws_write",
    "from ase.neighborlist import neighbor_list as _ws_nl",
    "def _ws_report(a):",
    "    if not isinstance(a, Atoms):",
    "        raise TypeError('Your code must leave an ASE Atoms object in the variable atoms (for example atoms = bulk(\"Cu\")).')",
    "    n = len(a)",
    "    if n == 0: raise ValueError('atoms is empty: there is nothing to show.')",
    "    if n > " + MAX_ATOMS + ": raise ValueError(f'{n} atoms is more than this page shows (" + MAX_ATOMS + "). Use a smaller repeat.')",
    "    try:",
    "        d = _ws_nl('d', a, 6.0); dmin = float(d.min()) if len(d) else None",
    "    except Exception: dmin = None",
    "    def w(fmt, **kw):",
    "        try:",
    "            b = a.copy(); b.info = {}; b.wrap()",
    "            if fmt == 'cif':                       # the CIF writer needs a byte buffer",
    "                f = io.BytesIO(); _ws_write(f, b, format=fmt, **kw); return f.getvalue().decode()",
    "            f = io.StringIO(); _ws_write(f, b, format=fmt, **kw); return f.getvalue()",
    "        except Exception as e: return None",
    "    xyz = f'{n}\\n{a.get_chemical_formula()}\\n' + ''.join(f'{s} {p[0]:.5f} {p[1]:.5f} {p[2]:.5f}\\n' for s, p in zip(a.get_chemical_symbols(), a.positions))",
    "    per = [bool(x) for x in a.pbc]",
    "    vol = float(a.get_volume()) if all(per) and a.cell.rank == 3 else None",
    "    return json.dumps({'n': n, 'formula': a.get_chemical_formula(), 'cell': a.cell.tolist(), 'pbc': per,",
    "        'lengths': [float(x) for x in a.cell.lengths()], 'angles': [float(x) for x in a.cell.angles()], 'vol': vol, 'dmin': dmin,",
    "        'xyz': xyz, 'poscar': w('vasp', direct=True, sort=True), 'exyz': w('extxyz'), 'cif': w('cif')})"
  ].join("\n");

  var box, code, out, status, runBtn, view, info, dl, py = null, starting = null, urls = [];
  function $(s) { return document.querySelector(s); }
  function say(t) { status.textContent = t; }

  function loadScript() {
    return new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = PYO + "pyodide.js"; s.integrity = PYO_SRI; s.crossOrigin = "anonymous";
      s.onload = ok; s.onerror = function () { bad(new Error("Could not download Python (Pyodide). Check your internet connection.")); };
      document.head.appendChild(s);
    });
  }
  function start() {
    if (starting) return starting;
    var t0 = Date.now();
    say("Downloading Python… (first time only, 10–20 s)");
    starting = loadScript().then(function () { return window.loadPyodide({ indexURL: PYO }); })
      .then(function (p) { py = p; say("Installing ASE…"); return py.loadPackage("micropip"); })
      .then(function () { return py.pyimport("micropip").install(ASE); })
      .then(function () { return py.runPythonAsync(HELPER); })
      .then(function () { say("Python and ASE ready (" + Math.round((Date.now() - t0) / 1000) + " s)."); },
            function (e) { starting = null; throw e; });
    return starting;
  }

  function pyError(e) {
    var m = String(e && e.message || e);
    var i = m.lastIndexOf('File "<exec>"');           // keep only the part of the traceback about the user's code
    return i >= 0 ? "Python error in your code:\n  " + m.slice(i) : m;
  }

  function run() {
    var src = code.value;
    runBtn.disabled = true; out.textContent = ""; out.classList.remove("bad");
    start().then(function () {
      say("Running…");
      var buf = [];
      py.setStdout({ batched: function (s) { buf.push(s); } });
      py.setStderr({ batched: function (s) { buf.push(s); } });
      var ns = py.toPy({});                            // a fresh namespace for every run
      ns.set("_ws_report", py.globals.get("_ws_report"));
      return py.runPythonAsync(src, { globals: ns }).then(function () {
        if (!ns.has("atoms")) throw new Error("Your code ran, but there is no variable called atoms. End with atoms = ... so the page knows what to show.");
        var rep = JSON.parse(py.globals.get("_ws_report")(ns.get("atoms")));
        out.textContent = buf.join("\n");
        show(rep);
        say("Done: " + rep.formula + ", " + rep.n + " atoms.");
      }).finally(function () { ns.destroy(); });
    }).catch(function (e) {
      out.textContent = (out.textContent ? out.textContent + "\n" : "") + pyError(e);
      out.classList.add("bad");
      say("Stopped with an error (see below the code box).");
    }).finally(function () { runBtn.disabled = false; });
  }

  function f3(x) { return x.toFixed(3); }
  function show(r) {
    var host = view.parentNode;
    var el = document.createElement("div");           // a new viewer element for each run: ws3D builds an element once
    el.className = "mol3d bx-view";
    el.setAttribute("data-cell", JSON.stringify(r.cell));
    if (r.pbc[0] && r.pbc[1] && !r.pbc[2] || (r.lengths[2] > 2 * Math.max(r.lengths[0], r.lengths[1]))) el.setAttribute("data-view", "side");
    var s = document.createElement("script"); s.type = "text/plain"; s.className = "xyz"; s.textContent = r.xyz;
    var fb = document.createElement("p"); fb.className = "fallback"; fb.textContent = "Loading the 3D viewer…";
    el.appendChild(s); el.appendChild(fb);
    host.replaceChild(el, view); view = el;
    var btns = host.querySelector(".molbtns");
    btns.innerHTML = '<button type="button" data-act="reset">Reset view</button><button type="button" data-act="spin">Spin</button>' +
                     '<button type="button" data-act="style">Ball / stick</button>';
    window.ws3D.load().then(function () { window.ws3D.build(el); },
      function () { fb.textContent = "The 3D viewer needs internet (3Dmol.js). Your structure was built; you can still download it."; });
    var L = r.lengths, A = r.angles, warn = "";
    if (r.dmin !== null && r.dmin < 1.0) warn = '<br><b class="bx-warn">Two atoms are only ' + f3(r.dmin) + " Å apart: they overlap. Check the positions or the stacking distance.</b>";
    info.innerHTML = "<b>" + esc(r.formula) + "</b>, " + r.n + " atoms · cell " + L.map(f3).join(" × ") + " Å, angles " +
      A.map(function (x) { return x.toFixed(1); }).join(", ") + "°" + (r.vol ? " · volume " + r.vol.toFixed(2) + " Å³" : "") +
      " · periodic " + r.pbc.map(function (p) { return p ? "yes" : "no"; }).join("/") +
      "<br>Shortest distance between atoms (including periodic images): <b>" + (r.dmin === null ? "none within 6 Å" : f3(r.dmin) + " Å") + "</b>" + warn;
    urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = [];
    [["poscar", "poscar"], ["xyz", "exyz"], ["cif", "cif"]].forEach(function (k) {
      var a = dl.querySelector(".bx-dl-" + k[0]);
      if (r[k[1]]) { var u = URL.createObjectURL(new Blob([r[k[1]]], { type: "text/plain" })); urls.push(u); a.href = u; a.hidden = false; }
      else a.hidden = true;
    });
    dl.hidden = false;
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Quick build: turn the form into ASE code (values are checked, so they can go into the code as they are)
  function quick(ev) {
    ev.preventDefault();
    var f = ev.target, err = f.querySelector(".bx-ferr"); err.textContent = "";
    var kind = f.kind.value, el = f.el.value.trim(), num = /^\d+(\.\d+)?$/, int = /^[1-9]\d?$/;
    var two = kind === "rocksalt" || kind === "zincblende";
    if (!(two ? /^[A-Z][a-z]?[A-Z][a-z]?$/ : /^[A-Z][a-z]?$/).test(el))
      return (err.textContent = two ? "Give two element symbols, e.g. MgO." : "Give one element symbol, e.g. Cu.");
    if (!num.test(f.a.value.trim())) return (err.textContent = "a must be a number in Å, e.g. 3.615.");
    var c = f.c.value.trim();
    if (kind === "hcp" && c && !num.test(c)) return (err.textContent = "c must be a number in Å, or empty.");
    var rep = [f.n1.value, f.n2.value, f.n3.value].map(function (x) { return x.trim(); });
    if (!rep.every(function (x) { return int.test(x); })) return (err.textContent = "Repeats must be whole numbers from 1 to 99.");
    var cub = f.cubic.checked && kind !== "hcp";
    var args = '"' + el + '", "' + kind + '", a=' + f.a.value.trim() + (kind === "hcp" && c ? ", c=" + c : "") + (cub ? ", cubic=True" : "");
    var lines = ["from ase.build import bulk" + (f.surf.value ? ", surface" : ""), "", "atoms = bulk(" + args + ")"];
    if (f.surf.value) {
      if (!int.test(f.layers.value.trim()) || !num.test(f.vac.value.trim())) return (err.textContent = "Layers must be a whole number and vacuum a number in Å.");
      lines.push("atoms = surface(atoms, (" + f.surf.value.split(",").join(", ") + "), layers=" + f.layers.value.trim() + ", vacuum=" + f.vac.value.trim() + ")");
      rep[2] = "1";
    }
    if (rep.join() !== "1,1,1") lines.push("atoms = atoms * (" + rep.join(", ") + ")");
    lines.push('print(atoms.get_chemical_formula(), len(atoms), "atoms")');
    code.value = lines.join("\n");
    run();
  }

  document.addEventListener("DOMContentLoaded", function () {
    box = $(".bx-wrap"); if (!box) return;
    code = $(".bx-code-in"); out = $(".bx-out"); status = $(".bx-status"); runBtn = $(".bx-run");
    view = $(".bx-view"); info = $(".bx-info"); dl = $(".bx-dl");
    var first = document.querySelector(".bx-ex .bx-code");
    code.value = first ? first.textContent : "";
    runBtn.addEventListener("click", run);
    $(".bx-reset").addEventListener("click", function () { code.value = first ? first.textContent : ""; out.textContent = ""; });
    code.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
    });
    document.querySelectorAll(".bx-load").forEach(function (b) {
      b.addEventListener("click", function () {
        code.value = document.querySelector("#" + b.getAttribute("data-ex") + " .bx-code").textContent;
        document.getElementById("build").scrollIntoView({ behavior: "smooth" });
        code.focus({ preventScroll: true });
      });
    });
    var form = $(".bx-form");
    function hcp() { form.querySelector(".bx-hcp").hidden = form.kind.value !== "hcp"; }
    form.kind.addEventListener("change", hcp); hcp();
    form.addEventListener("submit", quick);
  });
})();
