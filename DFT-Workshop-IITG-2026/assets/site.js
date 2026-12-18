// Copy buttons on terminal panels and file blocks.
document.addEventListener("DOMContentLoaded", function () {
  document.querySelectorAll(".term .copy, .file .fcopy").forEach(function (b) {
    b.addEventListener("click", function () {
      var pre = b.classList.contains("fcopy") && b.closest(".file").querySelector("pre");
      var t = pre ? pre.textContent : b.getAttribute("data-copy");
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(
        function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1200); },
        function () { b.textContent = "Select the text"; });
    });
  });
});

// 3D structure viewers. 3Dmol.js (pinned version, checked against its sha384) is fetched only on pages that have a
// viewer, and each viewer is built only when it scrolls into view or its click-to-show box is opened.
(function () {
  var SRC = "https://cdn.jsdelivr.net/npm/3dmol@2.5.5/build/3Dmol-min.js";
  var SRI = "sha384-OsczYbldvrHgslr9fFp/i4GiLSeuw9l+QIlv99ITw8soOwXcoGeflFMLg+CU/X1d";
  var lib = null;
  function load() {
    lib = lib || new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = SRC; s.integrity = SRI; s.crossOrigin = "anonymous";
      s.onload = ok; s.onerror = bad; document.head.appendChild(s);
    });
    return lib;
  }
  function build(el) {
    if (el.getAttribute("data-built")) return;
    el.setAttribute("data-built", "1");
    var xyz = el.querySelector("script.xyz").textContent;
    var cell = JSON.parse(el.getAttribute("data-cell"));
    el.querySelector(".fallback").remove();
    var v = $3Dmol.createViewer(el, { backgroundColor: "white" });
    var m = v.addModel(xyz, "xyz");
    var ball = { sphere: { scale: 0.32 }, stick: { radius: 0.12 } };
    var stick = { stick: { radius: 0.18 } };
    var slab = el.getAttribute("data-view") === "slab";
    var fill = { sphere: { scale: 0.9 } };              // slabs: touching spheres, so the surface reads as a solid block
    if (slab) ball = fill;
    function paint(st) {          // copper drawn copper-coloured (3Dmol's default Cu is a dark red)
      v.setStyle({}, st);
      var cu = JSON.parse(JSON.stringify(st));
      if (cu.sphere) cu.sphere.color = "#c87533";
      if (cu.stick) cu.stick.color = "#c87533";
      v.setStyle({ elem: "Cu" }, cu);
    }
    var cur = ball; paint(cur);
    var a = cell[0], b = cell[1], c = cell[2], o = [0, 0, 0];
    function add(p, q) { return [p[0] + q[0], p[1] + q[1], p[2] + q[2]]; }
    function pt(p) { return { x: p[0], y: p[1], z: p[2] }; }
    var corners = [o, a, b, c, add(a, b), add(a, c), add(b, c), add(add(a, b), c)];
    [[0,1],[0,2],[0,3],[1,4],[1,5],[2,4],[2,6],[3,5],[3,6],[4,7],[5,7],[6,7]].forEach(function (e) {
      v.addLine({ start: pt(corners[e[0]]), end: pt(corners[e[1]]), color: "#555", dashed: false });
    });
    var side = el.getAttribute("data-view") === "side";
    // zoomTo fits the atoms only; when the box is mostly empty (a slab's vacuum), zoom out so the whole box shows
    var zs = m.selectedAtoms({}).map(function (at) { return at.z; });
    var cellZ = Math.abs(a[2]) + Math.abs(b[2]) + Math.abs(c[2]);
    var out = cellZ > 0 ? Math.max(0.5, Math.min(1, 1.3 * (Math.max.apply(null, zs) - Math.min.apply(null, zs)) / cellZ)) : 1;
    function home() {
      if (slab) { v.rotate(-58, "x"); v.zoomTo(); v.zoom(0.9); v.render(); return; }   // tilted, from above the surface
      if (side) { v.rotate(-90, "x"); } v.zoomTo(); if (out < 1) { v.zoom(out); } v.render();
    }
    home();
    var spinning = false;
    el.parentNode.querySelectorAll(".molbtns button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-act");
        if (act === "reset") { v.setView([0, 0, 0, 0, 0, 0, 0, 1]); home(); }
        if (act === "spin") { spinning = !spinning; v.spin(spinning ? "y" : false); }
        if (act === "style") { cur = cur === ball ? stick : ball; paint(cur); v.render(); }
      });
    });
  }
  // used by assets/cu-steps.js to open a POSCAR/CONTCAR from the file browser in a viewer
  window.ws3D = { load: load, build: build };
  document.addEventListener("DOMContentLoaded", function () {
    var els = Array.prototype.slice.call(document.querySelectorAll(".mol3d"));
    if (!els.length) return;
    function want(el) { load().then(function () { if (typeof $3Dmol !== "undefined") build(el); }, function () {}); }
    if (!window.IntersectionObserver) { els.forEach(want); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); want(e.target); } });
    }, { rootMargin: "200px" });
    els.forEach(function (el) { io.observe(el); });
  });
})();

// Beginner levels on hpc-basics.html: a level opens when every box of the level before it is ticked.
// Ticks are kept in this browser (localStorage); "Show it anyway" opens a level without them.
document.addEventListener("DOMContentLoaded", function () {
  var levels = Array.prototype.slice.call(document.querySelectorAll("section.level"));
  if (!levels.length) return;
  var KEY = "ws2026-hpc-levels";
  var st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { st = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  function done(lv) {
    var boxes = lv.querySelectorAll("input.ready");
    return boxes.length > 0 && Array.prototype.every.call(boxes, function (b) { return b.checked; });
  }
  function update() {
    var open = true;
    levels.forEach(function (lv) {
      var n = lv.getAttribute("data-level");
      var unlocked = open || st["skip" + n];
      lv.classList.toggle("locked", !unlocked);
      lv.classList.toggle("complete", done(lv));
      open = unlocked && done(lv);
    });
  }
  levels.forEach(function (lv) {
    var n = lv.getAttribute("data-level");
    lv.querySelectorAll("input.ready").forEach(function (b, i) {
      b.checked = !!st["l" + n + "_" + i];
      b.addEventListener("change", function () { st["l" + n + "_" + i] = b.checked; save(); update(); });
    });
    var skip = lv.querySelector(".lvl-skip");
    if (skip) skip.addEventListener("click", function () { st["skip" + n] = true; save(); update(); });
  });
  var reset = document.getElementById("lvl-reset");
  if (reset) reset.addEventListener("click", function () {
    st = {}; save();
    document.querySelectorAll("input.ready").forEach(function (b) { b.checked = false; });
    update();
  });
  update();
});

// VASP glossary: the header height sets the sticky offset; the rails highlight the file you are reading.
document.addEventListener("DOMContentLoaded", function () {
  var vg = document.querySelector(".vg");
  if (!vg) return;
  var hdr = document.querySelector("header");
  function setHdr() { document.documentElement.style.setProperty("--hdr", (hdr ? hdr.offsetHeight : 100) + "px"); }
  setHdr(); window.addEventListener("resize", setHdr);
  var links = Array.prototype.slice.call(vg.querySelectorAll(".vg-rail a"));
  var secs = Array.prototype.slice.call(vg.querySelectorAll(".vg-sec[id], .vg-main h3[id^='incar-']"));
  function spy() {
    var top = (hdr ? hdr.offsetHeight : 100) + 40, cur = null, curSec = null;
    secs.forEach(function (s) { if (s.getBoundingClientRect().top <= top) { cur = s.id; if (s.tagName === "SECTION") curSec = s.id; } });
    links.forEach(function (a) {
      var id = a.getAttribute("href").slice(1);
      a.classList.toggle("on", id === cur || (id === curSec && !a.classList.contains("sub")));
    });
  }
  window.addEventListener("scroll", spy, { passive: true }); spy();
});

// Expand all / Collapse all, on every page with more than one click-to-show box.
document.addEventListener("DOMContentLoaded", function () {
  var main = document.querySelector("main");
  if (!main) return;
  var boxes = main.querySelectorAll("details");
  if (boxes.length < 2) return;
  var bar = document.createElement("div");
  bar.className = "xbar";
  [["Expand all", true], ["Collapse all", false]].forEach(function (b) {
    var btn = document.createElement("button");
    btn.type = "button"; btn.textContent = b[0];
    btn.addEventListener("click", function () { main.querySelectorAll("details").forEach(function (d) { d.open = b[1]; }); });
    bar.appendChild(btn);
  });
  var h1 = main.querySelector("h1");
  (h1 && h1.nextSibling) ? main.insertBefore(bar, h1.nextSibling) : main.prepend(bar);
});

// A link to #id inside a closed box opens that box.
function wsOpenHash() {
  var el = location.hash && document.getElementById(location.hash.slice(1));
  for (var e = el; e; e = e.parentElement) { if (e.tagName === "DETAILS") e.open = true; }
  if (el) el.scrollIntoView();
}
document.addEventListener("DOMContentLoaded", wsOpenHash);
window.addEventListener("hashchange", wsOpenHash);

// Inside the one-at-a-time view a page is shown in a frame (?embed=1): no header or footer; a gold page shows only the
// section asked for (&only=au-t3); links to another tutorial switch the frame, other links open in the whole window.
document.addEventListener("DOMContentLoaded", function () {
  var root = document.documentElement;
  if (!root.classList.contains("embed")) return;
  var main = document.querySelector("main");
  var only = new URLSearchParams(location.search).get("only");
  var sec = only && document.getElementById(only);
  if (sec && main) {
    for (var e = sec; e && e !== main; e = e.parentElement) {
      Array.prototype.forEach.call(e.parentElement.children, function (sib) { if (sib !== e) sib.hidden = true; });
      if (e.tagName === "DETAILS") e.open = true;
    }
  }
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href");
    if (href.charAt(0) === "#") return;
    var m = /^([\w.\-]+)\.html(?:#([\w.\-]+))?$/.exec(href), key = m && (m[1] === "au" || m[1] === "tutorials" ? m[2] : m[1]);
    var one = window.parent && window.parent.wsOne;
    if (one && key && one.has(key)) { ev.preventDefault(); one.show(key); return; }
    a.target = "_top";
  });
});

// The tutorials page in the one-at-a-time view: every tutorial listed in three columns plus the gold track;
// the one picked opens below (in a frame, with all its boxes, 3D viewers and buttons), replacing the one before.
(function () {
  var sec, frame, keys = [], cur = null;
  function src(k) { return /^au-/.test(k) ? "au.html?embed=1&only=" + k : k + ".html?embed=1"; }
  function full(k) { return /^au-/.test(k) ? "au.html#" + k : k + ".html"; }
  function fit() {
    try {
      var d = frame.contentDocument;
      if (d && d.body) frame.style.height = Math.max(400, d.documentElement.scrollHeight) + "px";
    } catch (e) {}
  }
  function show(k) {
    if (keys.indexOf(k) < 0) return;
    cur = k;
    sec.querySelectorAll("a[data-one]").forEach(function (a) { a.classList.toggle("one-on", a.getAttribute("data-one") === k); });
    var a = sec.querySelector('a[data-one="' + k + '"]');
    sec.querySelector(".one-cur").innerHTML = a ? a.innerHTML : k;
    sec.querySelector(".one-full").href = full(k);
    sec.querySelector(".one-bar").hidden = false;
    sec.querySelector(".one-empty").hidden = true;
    var i = keys.indexOf(k);
    sec.querySelector(".one-prev").disabled = i === 0;
    sec.querySelector(".one-next").disabled = i === keys.length - 1;
    frame.hidden = false;
    frame.style.height = "600px";
    frame.src = src(k);
    if (history.replaceState) history.replaceState(null, "", "#" + k);
  }
  function init() {
    sec = document.getElementById("ws-one");
    if (!sec || frame) return;
    frame = sec.querySelector(".one-frame");
    sec.querySelectorAll("a[data-one]").forEach(function (a) {
      keys.push(a.getAttribute("data-one"));
      a.addEventListener("click", function (ev) { ev.preventDefault(); show(a.getAttribute("data-one")); });
    });
    frame.addEventListener("load", function () {
      fit();
      try {
        var d = frame.contentDocument;
        if (window.ResizeObserver) new ResizeObserver(fit).observe(d.body);
        d.addEventListener("toggle", fit, true);
      } catch (e) {}
    });
    sec.querySelector(".one-prev").addEventListener("click", function () { var i = keys.indexOf(cur); if (i > 0) show(keys[i - 1]); });
    sec.querySelector(".one-next").addEventListener("click", function () { var i = keys.indexOf(cur); if (i < keys.length - 1) show(keys[i + 1]); });
    var hide = sec.querySelector(".one-hide");
    hide.addEventListener("click", function () {
      var p = sec.querySelector(".one-pick");
      p.hidden = !p.hidden;
      hide.textContent = p.hidden ? "Show the list" : "Hide the list";
    });
    window.wsOne = { has: function (k) { return keys.indexOf(k) >= 0; }, show: show };
  }
  // view = "classic" or "single"; set by auth.js from the instructor's choice (the open copy of the site stays classic)
  window.wsSetView = function (v) {
    document.documentElement.setAttribute("data-view", v);
    var one = document.getElementById("ws-one"), classic = document.getElementById("ws-classic");
    if (!one || !classic) return;
    var single = v === "single";
    one.hidden = !single; classic.hidden = single;
    if (single) {
      init();
      var h = location.hash.slice(1);
      if (h && keys.indexOf(h) >= 0 && h !== cur) show(h);
    }
  };
  document.addEventListener("DOMContentLoaded", function () {
    var v = document.documentElement.getAttribute("data-view");
    if (v) window.wsSetView(v);
  });
})();

// Sortable tables (structures glossary): click a heading; numeric cells carry data-v.
document.addEventListener("DOMContentLoaded", function () {
  document.querySelectorAll("table.sortable").forEach(function (t) {
    t.querySelectorAll("thead th").forEach(function (th, col) {
      th.addEventListener("click", function () {
        var asc = !th.classList.contains("asc");
        t.querySelectorAll("thead th").forEach(function (h) { h.classList.remove("asc", "desc"); });
        th.classList.add(asc ? "asc" : "desc");
        var tb = t.tBodies[0], rows = Array.prototype.slice.call(tb.rows);
        function key(r) { var c = r.cells[col]; var v = c.getAttribute("data-v"); return v !== null ? parseFloat(v) : c.textContent.trim().toLowerCase(); }
        rows.sort(function (a, b) { var x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1); });
        rows.forEach(function (r) { tb.appendChild(r); });
      });
    });
  });
  // crystal-system filter for structure cards
  var bar = document.querySelector(".sgfilter");
  if (!bar) return;
  bar.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    bar.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
    var s = b.getAttribute("data-sys");
    document.querySelectorAll("article.proto").forEach(function (a) { a.style.display = (!s || a.getAttribute("data-sys") === s) ? "" : "none"; });
  });
});

// Page design (Classic, Lab notebook, Copper & graphite, Dark spectrum). The instructor chooses it for everyone in
// Review > Design on the instructor page; auth.js calls wsSetDesign when the back end reports it. It is kept in this
// browser too, so the <head> applies it before the page draws and there is no flash of the wrong design.
window.wsSetDesign = function (t) {
  if (["classic", "notebook", "copper", "dark"].indexOf(t) < 0) t = "classic";
  var set = function (d) { t === "classic" ? d.removeAttribute("data-theme") : d.setAttribute("data-theme", t); };
  set(document.documentElement);
  try { localStorage.setItem("ws2026-theme", t); } catch (e) {}
  // pages shown inside the one-at-a-time frame follow the new design too
  document.querySelectorAll("iframe.one-frame").forEach(function (f) { try { set(f.contentDocument.documentElement); } catch (e) {} });
};

// Header menus: aria-expanded follows the menu; a click opens or closes it (touch screens), Escape closes it.
document.addEventListener("DOMContentLoaded", function () {
  var dds = document.querySelectorAll("header .dd");
  function set(dd, open) { dd.classList.toggle("open", open); var b = dd.querySelector("button"); if (b) b.setAttribute("aria-expanded", open ? "true" : "false"); }
  dds.forEach(function (dd) {
    var b = dd.querySelector("button");
    dd.addEventListener("mouseenter", function () { set(dd, true); });
    dd.addEventListener("mouseleave", function () { if (!dd.contains(document.activeElement)) set(dd, false); });
    dd.addEventListener("focusin", function () { set(dd, true); });
    dd.addEventListener("focusout", function (e) { if (!dd.contains(e.relatedTarget)) set(dd, false); });
    if (b) b.addEventListener("click", function () { set(dd, !dd.classList.contains("open")); });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    dds.forEach(function (dd) { if (dd.classList.contains("open")) { set(dd, false); var b = dd.querySelector("button"); if (dd.contains(document.activeElement) && b) b.focus(); } });
  });
  document.addEventListener("click", function (e) { dds.forEach(function (dd) { if (!dd.contains(e.target)) set(dd, false); }); });

  // wide tables scroll sideways inside the page instead of pushing it wider
  document.querySelectorAll("main table").forEach(function (t) {
    if (t.closest(".tbl-scroll, .file, .proto, .rv-wrap")) return;
    var w = document.createElement("div"); w.className = "tbl-scroll"; t.parentNode.insertBefore(w, t); w.appendChild(t);
  });
});
