// Opens an encrypted page of DFT Hub 2.0. The page file holds only cipher text (AES-256-GCM over gzip). The login back end
// gives this page's key to users who have the version, once the instructor has released the page; without it nothing can be read.
(function () {
  var me = document.currentScript, V = me.getAttribute("data-version"), API = me.getAttribute("data-api");
  var AUTH = "ws2026-auth", SK = "ws2026-hubkey-" + V;
  var pid = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "");
  var file = (location.pathname.split("/").pop() || "index.html") + location.hash;
  function say(t) { document.getElementById("hub-msg").textContent = t; }
  function get(s, k) { try { return JSON.parse(s.getItem(k) || "null"); } catch (e) { return null; } }
  function login() { location.replace("../login.html?next=" + encodeURIComponent("hub2/" + file)); }
  function bytes(b64) { var s = atob(b64), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  async function key(a, fresh) {
    var k = get(sessionStorage, SK);
    if (!fresh && k && k.u === a.user && k.keys && k.keys[pid]) return k.keys[pid];
    sessionStorage.removeItem(SK);                       // another user, or a key that no longer fits
    var r = await fetch(API, { method: "POST", body: JSON.stringify({ action: "hubkey", token: a.token, version: V }) }).then(function (x) { return x.json(); });
    if (r.auth === false) { localStorage.removeItem(AUTH); login(); return null; }
    if (!r.ok && r.noaccess && a.role !== "admin") {      // no access: back to the workshop site, which asks the back end afresh what this account may open
      delete a.versions; localStorage.setItem(AUTH, JSON.stringify(a));
      location.replace("../index.html"); return null;
    }
    if (!r.ok) throw new Error(r.error === "Unknown action." ? "This page is not open yet." : r.error);
    sessionStorage.setItem(SK, JSON.stringify({ u: a.user, keys: r.keys }));
    if (!r.keys[pid]) { var e = new Error("Not released yet. The instructor opens this page when it is needed."); e.locked = true; throw e; }
    return r.keys[pid];
  }
  async function open(k) {
    var d = bytes(document.getElementById("hub-data").textContent.trim());
    var ck = await crypto.subtle.importKey("raw", bytes(k), "AES-GCM", false, ["decrypt"]);
    var z = await crypto.subtle.decrypt({ name: "AES-GCM", iv: d.slice(0, 12) }, ck, d.slice(12));
    return new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  async function start() {
    var a = get(localStorage, AUTH);
    if (!a || !(a.exp > Date.now())) return login();
    try {
      var k = await key(a, false), html;
      if (!k) return;
      try { html = await open(k); } catch (e) { k = await key(a, true); if (!k) return; html = await open(k); }
      document.open(); document.write(html); document.close();
    } catch (e) { say(e instanceof TypeError ? "Cannot reach the login server. Check your connection and reload." : (e.message || "This page could not be opened.")); var b = document.getElementById("hub-back"); b.hidden = false;
      if (e.locked) b.innerHTML = '<a href="index.html">Back to the start</a>'; }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
