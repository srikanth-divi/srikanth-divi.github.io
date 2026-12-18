// 'Copper, Step by Step' (cu-steps.html): one stage shown at a time, the per-stage file browser, and a viewer for the
// participant's own .h5 files (read in this browser only; nothing is sent anywhere).
(function () {
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) { if (k === "class") e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (text != null) e.textContent = text;
    return e;
  }
  function kb(n) { return n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : n > 1e3 ? (n / 1e3).toFixed(0) + " kB" : n + " B"; }

  // ---------- one stage at a time ----------
  function stages() {
    var secs = $$("section.cs-sec"), chips = $$("#cs-bar a[data-s]"), all = $("#cs-all");
    if (!secs.length) return;
    document.documentElement.classList.add("cs-one");
    var ids = secs.map(function (s) { return s.id; });
    function show(id, scroll) {
      if (ids.indexOf(id) < 0) id = ids[0];
      secs.forEach(function (s) { s.classList.toggle("cs-on", s.id === id); });
      chips.forEach(function (c) {
        var on = c.getAttribute("data-s") === id;
        c.classList.toggle("sel", on);
        if (on) { c.setAttribute("aria-current", "step"); if (c.scrollIntoView) c.scrollIntoView({ block: "nearest", inline: "center" }); }
        else c.removeAttribute("aria-current");
      });
      var sec = document.getElementById(id);
      if (scroll && sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    function fromHash(scroll) {
      var h = decodeURIComponent(location.hash.replace(/^#/, ""));
      if (ids.indexOf(h) >= 0) { document.documentElement.classList.add("cs-one"); show(h, scroll); }
      else if (!h) show(ids[0], false);
    }
    window.addEventListener("hashchange", function () { fromHash(true); });
    fromHash(!!location.hash);
    if (all) all.addEventListener("click", function () {
      var one = document.documentElement.classList.toggle("cs-one");
      all.textContent = one ? "Show all stages" : "Show one stage at a time";
    });
  }

  // ---------- per-stage file browser ----------
  function browser(box) {
    var m = JSON.parse($("script.cs-man", box).textContent);
    var tabs = $(".cs-ftabs", box), list = $(".cs-flist", box), view = $(".cs-fview", box);
    var groups = { "in": [], "out": [] };
    m.files.forEach(function (f) { groups[f.k].push(f); });
    var cur = null;
    function tab(k) {
      $$("button", tabs).forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-k") === k); b.setAttribute("aria-selected", b.getAttribute("data-k") === k); });
      list.innerHTML = "";
      var last = null;
      groups[k].forEach(function (f) {
        var dir = f.p.indexOf("/") > 0 ? f.p.slice(0, f.p.lastIndexOf("/")) : "";
        if (dir !== last) { list.appendChild(el("li", { "class": "dir" }, dir ? dir + "/" : "(stage folder)")); last = dir; }
        var b = el("button", { type: "button", title: f.p }, f.p.slice(f.p.lastIndexOf("/") + 1));
        b.appendChild(el("span", { "class": "sz" }, kb(f.n)));
        b.addEventListener("click", function () { open(f, b); });
        var li = el("li"); li.appendChild(b); list.appendChild(li);
      });
      var first = $("button", list);
      if (first) first.click(); else view.innerHTML = '<p class="fnote">No files of this kind in this stage.</p>';
    }
    function open(f, b) {
      $$("button", list).forEach(function (x) { x.classList.remove("on"); });
      b.classList.add("on");
      cur = f;
      view.innerHTML = "";
      var head = el("div", { "class": "cs-fhead" });
      head.appendChild(el("b", null, f.p));
      head.appendChild(el("span", { "class": "fnote" }, " " + kb(f.n) + (f.t ? " · " + f.t : "")));
      view.appendChild(head);
      if (f.x) {
        var sb = el("button", { type: "button", "class": "cs-3dbtn" }, "Show as 3D structure");
        head.appendChild(sb);
        sb.addEventListener("click", function () { structure(f); });
      }
      if (f.img) { var im = el("img", { src: m.base + f.img, alt: f.p, loading: "lazy" }); im.className = "cs-fimg"; view.appendChild(im); return; }
      if (!f.v) { view.appendChild(el("p", { "class": "fnote" }, "Binary file: it is in the stage zip; open it with the stage's analysis script.")); return; }
      var pre = el("pre", { "class": "cs-ftext" }, "Loading …");
      view.appendChild(pre);
      fetch(m.base + f.v).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (t) { if (cur === f) pre.textContent = t; })
        .catch(function (e) {
          pre.textContent = "Could not load the preview (" + e.message + "). The file is in the stage zip, or ";
          var a = el("a", { href: m.base + f.v, target: "_blank", rel: "noopener" }, "open it in a new tab");
          pre.appendChild(a); pre.appendChild(document.createTextNode("."));
        });
      if (f.x && /CONTCAR|POSCAR/.test(f.p)) structure(f);
    }
    function structure(f) {
      if ($(".mol", view)) return;
      var fig = el("figure", { "class": "mol" });
      var d = el("div", { "class": "mol3d" });
      fig.appendChild(d);
      var btns = el("div", { "class": "molbtns" });
      [["reset", "Reset view"], ["spin", "Spin"], ["style", "Ball / stick"]].forEach(function (a) {
        btns.appendChild(el("button", { type: "button", "data-act": a[0] }, a[1]));
      });
      fig.appendChild(btns);
      fig.appendChild(el("figcaption", null, f.p + (f.rep ? " — shown repeated " + f.rep + " sideways so the surface is visible" : "") + "; drag to rotate, scroll to zoom; the thin box is the repeated cell."));
      var head = $(".cs-fhead", view);
      head.parentNode.insertBefore(fig, head.nextSibling);
      fetch(m.base + f.x).then(function (r) { return r.json(); }).then(function (j) {
        d.setAttribute("data-cell", JSON.stringify(j.cell));
        if (j.view) d.setAttribute("data-view", j.view);
        var s = el("script", { type: "text/plain", "class": "xyz" }); s.textContent = j.xyz; d.appendChild(s);
        d.appendChild(el("p", { "class": "fallback" }, "Loading the 3D viewer …"));
        if (!window.ws3D) return;
        window.ws3D.load().then(function () { if (typeof $3Dmol !== "undefined") window.ws3D.build(d); },
          function () { $(".fallback", d).textContent = "The 3D viewer needs internet (3Dmol.js)."; });
      });
    }
    $$("button", tabs).forEach(function (b) { b.addEventListener("click", function () { tab(b.getAttribute("data-k")); }); });
    var started = false;
    function start() { if (!started) { started = true; tab("in"); } }
    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); start(); } }); });
      io.observe(box);
    } else start();
  }

  // ---------- .h5 viewer (h5wasm, pinned version, checked against its sha384; the file stays in this browser) ----------
  var H5SRC = "https://cdn.jsdelivr.net/npm/h5wasm@0.11.1/dist/iife/h5wasm.js";
  var H5SRI = "sha384-3zqd15Oy+8tGTznLml3elSkIET1G20CdHHeh9zx+3mmp8RTb9I5VhG/keexXjetu";
  var h5lib = null;
  function loadH5() {
    h5lib = h5lib || new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = H5SRC; s.integrity = H5SRI; s.crossOrigin = "anonymous";
      s.onload = function () { var H = window.h5wasm && (window.h5wasm.default || window.h5wasm); H.ready.then(function (M) { ok({ H: H, FS: M.FS }); }, bad); };
      s.onerror = bad; document.head.appendChild(s);
    });
    return h5lib;
  }
  var VIRIDIS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  function cmap(t) {
    t = Math.max(0, Math.min(1, t)) * (VIRIDIS.length - 1);
    var i = Math.min(VIRIDIS.length - 2, Math.floor(t)), f = t - i, a = VIRIDIS[i], b = VIRIDIS[i + 1];
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])];
  }
  function range(v) {
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < v.length; i++) { var x = Number(v[i]); if (isFinite(x)) { if (x < lo) lo = x; if (x > hi) hi = x; } }
    if (lo === hi) { lo -= 1; hi += 1; }
    return [lo, hi];
  }
  var COLS = ["#0072B2", "#D55E00", "#009E73", "#CC79A7", "#E69F00", "#56B4E9", "#000000", "#F0E442"];
  function linePlot(series, xs, labels) {
    var W = 720, Hh = 320, L = 64, R = 12, T = 12, B = 34;
    var c = el("canvas", { width: W, height: Hh, "class": "cs-plot" }), g = c.getContext("2d");
    var all = []; series.forEach(function (s) { for (var i = 0; i < s.length; i++) all.push(s[i]); });
    var yr = range(all), xr = xs ? range(xs) : [0, Math.max(1, series[0].length - 1)];
    function X(x) { return L + (x - xr[0]) / (xr[1] - xr[0]) * (W - L - R); }
    function Y(y) { return T + (1 - (y - yr[0]) / (yr[1] - yr[0])) * (Hh - T - B); }
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, Hh);
    g.strokeStyle = "#999"; g.strokeRect(L, T, W - L - R, Hh - T - B);
    g.fillStyle = "#333"; g.font = "11px sans-serif";
    for (var k = 0; k <= 4; k++) {
      var yv = yr[0] + k / 4 * (yr[1] - yr[0]), xv = xr[0] + k / 4 * (xr[1] - xr[0]);
      g.fillText(Number(yv.toPrecision(4)).toString(), 4, Y(yv) + 4);
      g.fillText(Number(xv.toPrecision(4)).toString(), X(xv) - 14, Hh - 14);
    }
    series.forEach(function (s, j) {
      g.strokeStyle = COLS[j % COLS.length]; g.lineWidth = 1.4; g.beginPath();
      for (var i = 0; i < s.length; i++) { var px = X(xs ? xs[i] : i), py = Y(Number(s[i])); if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.stroke();
      if (labels) { g.fillStyle = COLS[j % COLS.length]; g.fillText(labels[j], W - R - 90, T + 14 + 13 * j); }
    });
    return c;
  }
  function heat(v, rows, cols, off) {
    off = off || 0;
    var c = el("canvas", { width: cols, height: rows, "class": "cs-heat" }), g = c.getContext("2d");
    var sub = v.subarray ? v.subarray(off, off + rows * cols) : v.slice(off, off + rows * cols);
    var r = range(sub), img = g.createImageData(cols, rows);
    for (var i = 0; i < rows * cols; i++) {
      var q = cmap((Number(sub[i]) - r[0]) / (r[1] - r[0]));
      img.data[4 * i] = q[0]; img.data[4 * i + 1] = q[1]; img.data[4 * i + 2] = q[2]; img.data[4 * i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    var w = el("div", { "class": "cs-heatwrap" });
    w.appendChild(c);
    w.appendChild(el("p", { "class": "fnote" }, "Colour scale (dark → yellow): " + Number(r[0].toPrecision(4)) + " → " + Number(r[1].toPrecision(4))));
    return w;
  }
  function rgbImage(v, h, w, ch) {
    var c = el("canvas", { width: w, height: h, "class": "cs-heat" }), g = c.getContext("2d"), img = g.createImageData(w, h);
    for (var i = 0; i < h * w; i++) {
      img.data[4 * i] = v[ch * i]; img.data[4 * i + 1] = v[ch * i + 1]; img.data[4 * i + 2] = v[ch * i + 2];
      img.data[4 * i + 3] = ch === 4 ? v[ch * i + 3] : 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function h5viewer(box) {
    var inp = $("input[type=file]", box), tree = $(".cs-h5tree", box), out = $(".cs-h5out", box), msg = $(".cs-h5msg", box);
    var n = 0;
    inp.addEventListener("change", function () {
      var file = inp.files[0]; if (!file) return;
      msg.textContent = "Loading the HDF5 reader (about 6 MB, once) …";
      tree.innerHTML = ""; out.innerHTML = "";
      loadH5().then(function (L) {
        msg.textContent = "Reading " + file.name + " (" + kb(file.size) + ") in this browser …";
        return file.arrayBuffer().then(function (buf) {
          var name = "/f" + (++n) + ".h5";
          L.FS.writeFile(name, new Uint8Array(buf));
          var f = new L.H.File(name, "r");
          msg.textContent = file.name + ": click a dataset to see it. The file never leaves this computer.";
          walk(L.H, f, "/", tree, 0);
        });
      }).catch(function (e) { msg.textContent = "Could not read the file: " + (e && e.message ? e.message : e) + ". Is it an HDF5 (.h5) file? The reader needs internet the first time."; });
    });
    function walk(H, g, path, ul, depth) {
      var keys = []; try { keys = g.keys(); } catch (e) { return; }
      keys.forEach(function (k) {
        var p = (path === "/" ? "" : path) + "/" + k, o;
        try { o = g.get(k); } catch (e) { return; }
        var li = el("li");
        if (o instanceof H.Group) {
          var d = el("details"); if (depth < 1) d.open = true;
          d.appendChild(el("summary", null, k + "/"));
          var sub = el("ul"); d.appendChild(sub); li.appendChild(d);
          walk(H, o, p, sub, depth + 1);
        } else if (o instanceof H.Dataset) {
          var b = el("button", { type: "button" }, k);
          b.appendChild(el("span", { "class": "sz" }, "[" + (o.shape || []).join("×") + "]"));
          b.addEventListener("click", function () {
            $$("button", tree).forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on");
            show(o, p);
          });
          li.appendChild(b);
        } else li.appendChild(el("span", null, k));
        ul.appendChild(li);
      });
    }
    function show(ds, p) {
      out.innerHTML = "";
      var shape = ds.shape || [], size = shape.reduce(function (a, b) { return a * b; }, 1);
      out.appendChild(el("p", null)).innerHTML = "<b></b>";
      $("b", out).textContent = p;
      out.appendChild(el("p", { "class": "fnote" }, "shape [" + shape.join(" × ") + "], type " + (ds.dtype || "?") + ", " + size + " values"));
      try {
        var at = ds.attrs || {}, ak = Object.keys(at);
        if (ak.length) out.appendChild(el("p", { "class": "fnote" }, "attributes: " + ak.map(function (k) { var v = at[k].value; return k + " = " + (v && v.length > 40 ? String(v).slice(0, 40) + "…" : v); }).join("; ")));
      } catch (e) {}
      var MAX = 4e6, v;
      try {
        if (size > MAX && shape.length) {
          var rows = Math.max(1, Math.floor(MAX / (size / shape[0])));
          v = ds.slice([[0, rows]]); shape = [rows].concat(shape.slice(1));
          out.appendChild(el("p", { "class": "fnote" }, "Large dataset: only the first " + rows + " entries along the first axis are shown."));
        } else v = ds.value;
      } catch (e) { out.appendChild(el("p", null, "Could not read this dataset: " + e.message)); return; }
      if (typeof v === "string" || typeof v === "number" || typeof v === "bigint" || typeof v === "boolean") { out.appendChild(el("pre", { "class": "cs-ftext" }, String(v))); return; }
      var num = v && (ArrayBuffer.isView(v) || (Array.isArray(v) && typeof v[0] === "number"));
      if (!num) { out.appendChild(el("pre", { "class": "cs-ftext" }, JSON.stringify(v, null, 1).slice(0, 200000))); return; }
      if (typeof v[0] === "bigint") v = Array.prototype.map.call(v, Number);
      var dims = shape.filter(function (d) { return d > 1; });
      if (dims.length <= 1) {
        out.appendChild(linePlot([v]));
      } else if (shape.length === 3 && (shape[2] === 3 || shape[2] === 4) && /int|uint8|<B|\|u1/i.test(String(ds.dtype))) {
        out.appendChild(rgbImage(v, shape[0], shape[1], shape[2]));
      } else {
        var nr = shape[shape.length - 2], nc = shape[shape.length - 1], per = nr * nc, nsl = Math.round(v.length / per);
        if (nc <= 8 && nr > nc) {
          var cols = [], labels = [];
          for (var j = 0; j < nc; j++) { var s = []; for (var i = 0; i < nr; i++) s.push(v[i * nc + j]); cols.push(s); labels.push("column " + j); }
          if (nc > 1) out.appendChild(el("p", { "class": "fnote" }, "Each column against the row number. If column 0 is an energy axis, the plot below uses it as x."));
          out.appendChild(linePlot(cols, null, labels));
          if (nc > 1) out.appendChild(linePlot(cols.slice(1), cols[0], labels.slice(1)));
        } else {
          var holder = el("div");
          var draw = function (k) { holder.innerHTML = ""; holder.appendChild(heat(v, nr, nc, k * per)); };
          if (nsl > 1) {
            var lab = el("label", { "class": "fnote" }, "slice along the first axes: ");
            var rng = el("input", { type: "range", min: 0, max: nsl - 1, value: 0 });
            var cnt = el("span", null, " 0 / " + (nsl - 1));
            rng.addEventListener("input", function () { cnt.textContent = " " + rng.value + " / " + (nsl - 1); draw(+rng.value); });
            lab.appendChild(rng); lab.appendChild(cnt); out.appendChild(lab);
          }
          out.appendChild(holder); draw(0);
        }
      }
      var first = Array.prototype.slice.call(v, 0, 60).map(function (x) { return Number(x).toPrecision(6); }).join("  ");
      out.appendChild(el("pre", { "class": "cs-ftext" }, "first values: " + first + (v.length > 60 ? "  …" : "")));
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    var hdr = document.querySelector("header");      // the stage bar sticks just below the site header
    function setHdr() { document.documentElement.style.setProperty("--hdr", (hdr ? hdr.offsetHeight : 0) + "px"); }
    setHdr(); window.addEventListener("resize", setHdr);
    stages();
    $$(".cs-files").forEach(browser);
    $$(".cs-h5").forEach(h5viewer);
  });
})();
