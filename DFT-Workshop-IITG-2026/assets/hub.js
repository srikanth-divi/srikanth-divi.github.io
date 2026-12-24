// Opens an encrypted page of DFT Hub 2.0. The page file holds only cipher text (AES-256-GCM over gzip). The login back end
// gives the key to users who have this version; without it nothing on the page can be read.
(function () {
  var me = document.currentScript, V = me.getAttribute("data-version"), API = me.getAttribute("data-api");
  var AUTH = "ws2026-auth", SK = "ws2026-hubkey-" + V;
  var file = (location.pathname.split("/").pop() || "index.html") + location.hash;
  function say(t) { document.getElementById("hub-msg").textContent = t; }
  function get(s, k) { try { return JSON.parse(s.getItem(k) || "null"); } catch (e) { return null; } }
  function login() { location.replace("../login.html?next=" + encodeURIComponent("hub2/" + file)); }
  function bytes(b64) { var s = atob(b64), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  async function key(a, fresh) {
    var k = get(sessionStorage, SK);
    if (!fresh && k && k.u === a.user) return k.k;
    sessionStorage.removeItem(SK);                       // another user, or a key that no longer fits
    var r = await fetch(API, { method: "POST", body: JSON.stringify({ action: "hubkey", token: a.token, version: V }) }).then(function (x) { return x.json(); });
    if (r.auth === false) { localStorage.removeItem(AUTH); login(); return null; }
    if (!r.ok) throw new Error(r.error === "Unknown action." ? "DFT Hub " + V + " is not switched on yet: the login back end needs its update." : r.error);
    sessionStorage.setItem(SK, JSON.stringify({ u: a.user, k: r.key }));
    return r.key;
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
    } catch (e) { say(e instanceof TypeError ? "Cannot reach the login server. Check your connection and reload." : (e.message || "This page could not be opened.")); document.getElementById("hub-back").hidden = false; }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
