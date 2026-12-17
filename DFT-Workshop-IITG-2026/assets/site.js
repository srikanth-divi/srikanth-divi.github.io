// Copy buttons on terminal panels, and 3D structure viewers (3Dmol.js from a CDN).
document.addEventListener("DOMContentLoaded", function () {
  document.querySelectorAll(".term .copy").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-copy");
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(
        function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1200); },
        function () { b.textContent = "Select the text"; });
    });
  });
  if (typeof $3Dmol === "undefined") return;              // offline: the fallback text stays visible
  document.querySelectorAll(".mol3d").forEach(function (el) {
    var xyz = el.querySelector("script.xyz").textContent;
    var cell = JSON.parse(el.getAttribute("data-cell"));
    el.querySelector(".fallback").remove();
    var v = $3Dmol.createViewer(el, { backgroundColor: "white" });
    var m = v.addModel(xyz, "xyz");
    var ball = { sphere: { scale: 0.32 }, stick: { radius: 0.12 } };
    var stick = { stick: { radius: 0.18 } };
    var cur = ball; v.setStyle({}, cur);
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
    function home() { if (side) { v.rotate(-90, "x"); } v.zoomTo(); if (out < 1) { v.zoom(out); } v.render(); }
    home();
    var spinning = false;
    el.parentNode.querySelectorAll(".molbtns button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-act");
        if (act === "reset") { v.setView([0, 0, 0, 0, 0, 0, 0, 1]); home(); }
        if (act === "spin") { spinning = !spinning; v.spin(spinning ? "y" : false); }
        if (act === "style") { cur = cur === ball ? stick : ball; v.setStyle({}, cur); v.render(); }
      });
    });
  });
});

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
