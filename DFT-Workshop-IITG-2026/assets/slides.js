// Lecture slides viewer (slides.html?s=<slot id>). Logged-in accounts only.
// The PDFs are NOT on this website: the back end (Apps Script) reads them from the instructor's private Google Drive
// and sends them, base64 in parts, only with a valid login token. They are drawn page by page on <canvas> with pdf.js
// (self-hosted, assets/pdf.min.mjs, Apache-2.0); there is no download or print button.
// This deters copying; it cannot stop a logged-in reader from capturing the bytes with browser developer tools.
import * as pdfjsLib from "./pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.mjs", import.meta.url).href;

const C = window.WS_CONFIG || {};
const SL = C.slides || {};
const box = document.getElementById("ws-slides");

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function say(html) { box.innerHTML = html; }

function picker(cur) {
  const ids = Object.keys(SL);
  return '<div class="sl-pick" role="navigation" aria-label="Lecture slides">' + ids.map((id) =>
    `<a href="slides.html?s=${encodeURIComponent(id)}"${id === cur ? ' aria-current="page"' : ""}>${esc(SL[id].title)}</a>`).join("") +
    '<a href="index.html">Back to the Workshop Schedule</a></div>';
}

function b64bytes(s) {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function fetchPdf(api, slot, status) {
  // part 0 tells how many parts there are; the rest are fetched at the same time
  const one = async (i) => {
    const r = await api.call("slides", { token: api.auth.token, slot, part: i });
    if (r.auth === false) { const e = new Error("auth"); e.auth = true; throw e; }
    if (!r.ok) throw new Error(r.error || "The server could not send the slides.");
    return r;
  };
  status("Loading the slides… this can take up to a minute.");
  const r0 = await one(0);
  const n = r0.parts, size = r0.size;
  let got = 1;
  if (n > 1) status(`Loading the slides… part 1 of ${n} received.`);
  const rest = await Promise.all(Array.from({ length: n - 1 }, (_, k) => one(k + 1).then((r) => {
    got++; status(`Loading the slides… part ${got} of ${n} received.`); return r;
  })));
  const all = new Uint8Array(size);
  let o = 0;
  for (const r of [r0, ...rest]) { const b = b64bytes(r.data); all.set(b, o); o += b.length; }
  return all;
}

async function show(api) {
  const slot = new URLSearchParams(location.search).get("s") || "";
  if (!SL[slot]) {
    say(picker("") + "<p>Choose the lecture whose slides you want to see.</p>");
    return;
  }
  const meta = SL[slot];
  say(picker(slot) + `<h2>${esc(meta.title)}</h2><p class="fnote sl-note">${meta.pages} slides.</p>` +
      "<p class=\"sl-status\" role=\"status\"></p><div class=\"sl-pages\"></div>");
  const st = box.querySelector(".sl-status"), host = box.querySelector(".sl-pages");
  const status = (t) => { st.textContent = t; };
  let bytes;
  try { bytes = await fetchPdf(api, slot, status); }
  catch (e) {
    if (e.auth) { localStorage.removeItem("ws2026-auth"); location.replace("login.html?next=" + encodeURIComponent("slides.html")); return; }
    status(e.message === "Failed to fetch" || e.name === "AbortError" ? "Cannot reach the server. Check your internet connection and reload." : e.message);
    return;
  }
  status("");
  const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
  const first = await doc.getPage(1);
  const vp1 = first.getViewport({ scale: 1 });
  const ratio = vp1.height / vp1.width;
  const holders = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const h = document.createElement("div");
    h.className = "sl-page";
    h.style.aspectRatio = `${vp1.width} / ${vp1.height}`;
    h.dataset.n = i;
    h.setAttribute("aria-label", `Slide ${i} of ${doc.numPages}`);
    host.appendChild(h);
    holders.push(h);
  }
  const drawn = new Set();
  async function draw(h) {
    const i = +h.dataset.n;
    if (drawn.has(i)) return;
    drawn.add(i);
    const page = await doc.getPage(i);
    const w = h.clientWidth || 900, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale: (w * dpr) / page.getViewport({ scale: 1 }).width });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height || vp.width * ratio);
    await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    h.appendChild(c);
  }
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { draw(en.target); io.unobserve(en.target); } }),
                                      { rootMargin: "600px 0px" });
  holders.forEach((h) => io.observe(h));
}

// no right-click menu, drag or selection on the slides (a deterrent, not protection)
["contextmenu", "dragstart", "selectstart"].forEach((t) => box && box.addEventListener(t, (e) => { if (e.target.closest(".sl-pages")) e.preventDefault(); }));

function start(api) { show(api).catch((e) => say(picker("") + `<p>Could not show the slides: ${esc(e.message || e)}</p>`)); }

if (!box) { /* not the slides page */ }
else if (!C.backend) say(picker("") + "<p>The lecture slides are shown only to logged-in participants of the workshop.</p>");
else if (window.WSAPI) start(window.WSAPI);
else document.addEventListener("ws-api-ready", () => start(window.WSAPI), { once: true });
