// Login, session locks, "finished" buttons, the time-aware front page and the instructor view.
// The back end (a Google Apps Script web app) checks passwords and keeps progress; this file only asks it.
// WS_CONFIG (assets/config.js, written by build_site.py) holds the back-end URL and the Workshop Schedule.
(function () {
  var C = window.WS_CONFIG || {};
  var KEY = "ws2026-auth";
  var root = document.documentElement;
  var page = root.getAttribute("data-page") || "";
  var file = (location.pathname.split("/").pop() || "index.html") + location.hash;

  function get() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function put(a) { localStorage.setItem(KEY, JSON.stringify(a)); }
  function dropKeys() { try { ["2.0"].forEach(function (v) { sessionStorage.removeItem("ws2026-hubkey-" + v); }); } catch (e) {} }   // keys of encrypted versions
  function forget() { localStorage.removeItem(KEY); dropKeys(); }
  function reveal() { root.classList.remove("ws-guard"); }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ------------------------------------------------------------ talking to the back end
  var loaded = null;
  function script(src) {
    return new Promise(function (ok, bad) { var s = el("script", { src: src }); s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  }
  function call(action, body) {
    body = Object.assign({ action: action }, body || {});
    if (C.backend === "emulator") {
      loaded = loaded || script("assets/dev/gas_emulator.js").then(function () { return script("assets/dev/Code.gs.js"); });
      return loaded.then(function () { return JSON.parse(window.doPost({ postData: { contents: JSON.stringify(body) } }).getContent()); });
    }
    // text/plain keeps this a "simple" request, which Apps Script web apps accept from another site
    var ctl = window.AbortController ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, 60000);
    return fetch(C.backend, { method: "POST", body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); return r.json(); }, function (e) { clearTimeout(t); throw e; });
  }

  // ------------------------------------------------------------ sessions
  var S = C.sessions || [];
  function slotOf(p) { for (var i = 0; i < S.length; i++) if (S[i].pages.indexOf(p) >= 0) return i; return -1; }
  function tgt(s) { return s.target || s.pages; }          // the pages a session needs; the rest are bonus
  function nDone(list, done) { return list.filter(function (p) { return done.indexOf(p) >= 0; }).length; }
  function blocker(p, done) {           // the first earlier session of the same kind whose targets are unfinished, or null
    var idx = slotOf(p);
    for (var i = 0; i < idx; i++) {
      if (S[i].kind !== S[idx].kind) continue;   // preparation pages never hold a tutorial back
      var t = tgt(S[i]);
      for (var j = 0; j < t.length; j++) if (done.indexOf(t[j]) < 0) return S[i];
    }
    return null;
  }
  var admin = false;                     // the instructor account: every page open, no locks
  var TIMED = C.timed || [], OPEN = C.tutorialsOpen || "";
  function notYet(p) {                   // a tutorial page before the first hands-on session starts (IST)
    if (admin || !OPEN || TIMED.indexOf(p) < 0) return false;
    var n = istNow();
    return n.date + "T" + n.time < OPEN;
  }
  function openText() {
    var d = new Date(OPEN + ":00+05:30");
    return OPEN.slice(11, 16) + " IST on " + d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  }
  function lockOf(p, done) {             // why p is closed for this user, or null
    if (admin) return null;
    if (notYet(p)) return { time: true };
    return blocker(p, done);
  }
  function nextPage(done) {             // the next unfinished target; once every target is done, the next bonus page
    for (var i = 0; i < S.length; i++) { var t = tgt(S[i]); for (var j = 0; j < t.length; j++) if (done.indexOf(t[j]) < 0) return t[j]; }
    for (i = 0; i < S.length; i++) for (j = 0; j < S[i].pages.length; j++) if (done.indexOf(S[i].pages[j]) < 0) return S[i].pages[j];
    return null;
  }
  // ------------------------------------------------------------ release: menu tabs the instructor has not released yet
  // The back end sends the hidden list with every progress answer; until it arrives the build's default list holds.
  // The page design is the instructor's choice for everyone (Review > Design); the back end sends it with every answer.
  function design(d) { if (d && window.wsSetDesign) window.wsSetDesign(d); }
  function hiddenList(a) {
    if ((C.hub || "1.0") !== "1.0") return ((a && a.hubHidden) || {})[C.hub] || [];      // an encrypted version has its own list; its pages need a key anyway
    var h = Array.isArray(a && a.hidden) ? a.hidden : (C.hiddenDefault || []);
    var known = (a && Array.isArray(a.releasable)) ? a.releasable : [];       // pages the back end can release
    var wait = (C.needsServer || []).filter(function (p) { return known.indexOf(p) < 0 && h.indexOf(p) < 0; });
    return h.concat(wait);                                                   // a new page stays hidden until the back end knows it
  }
  function pidOf(href) { var m = /^([\w.\-]+)\.html(?:[#?].*)?$/.exec(href || ""); return m ? m[1] : null; }
  function release(a) {
    var only = C.instructorOnly || [], hid = hiddenList(a).concat(only);    // instructor-only pages: never in a participant's menu
    document.querySelectorAll("header nav a[href]").forEach(function (lnk) {
      var off = hid.indexOf(pidOf(lnk.getAttribute("href"))) >= 0;
      lnk.classList.toggle("ws-hid", admin && off);
      lnk.hidden = !admin && off;
      if (admin) lnk.title = !off ? "" : only.indexOf(pidOf(lnk.getAttribute("href"))) >= 0 ? "Instructor only: participants never see this link"
                                    : "Hidden from participants: release it in the Release tab of the instructor page";
    });
    document.querySelectorAll("header nav .dd").forEach(function (dd) {
      var vis = Array.prototype.filter.call(dd.querySelectorAll(".dd-menu a"), function (l) { return !l.hidden; }).length;
      dd.hidden = !admin && vis === 0;
    });
    document.querySelectorAll("main a[href]").forEach(function (lnk) {      // links inside a page that lead to a hidden page
      if (lnk.closest("#ws-unrel")) return;
      var off = !admin && hid.indexOf(pidOf(lnk.getAttribute("href"))) >= 0;
      lnk.classList.toggle("ws-off", off);
      if (off) { lnk.setAttribute("aria-disabled", "true"); lnk.title = "Not released yet"; }
      else if (lnk.hasAttribute("aria-disabled")) { lnk.removeAttribute("aria-disabled"); lnk.title = ""; }
    });
    var off = hid.indexOf(page) >= 0, main = document.querySelector("main"), old = document.getElementById("ws-unrel");
    if (old) old.remove();
    if (off && !admin) dropKeys();                       // hidden again: this browser must ask for the keys afresh
    main.classList.toggle("ws-unreleased", off && !admin);
    if (off) {
      main.insertBefore(el("div", { id: "ws-unrel", class: admin ? "callout have ws-ribbon" : "callout need" }, admin ?
        '<p><b>Hidden from participants.</b> Only the instructor account sees this page. Release it in the ' +
        '<a href="instructor.html#review-release' + ((C.hub || "1.0") !== "1.0" ? "-" + C.hub : "") + '">Release tab</a> of the instructor page.</p>' :
        "<p><b>&#128274; Not released yet.</b> The instructor opens this page during the workshop.</p>" +
        '<p><a href="roadmap.html">Workshop Roadmap</a> · <a href="index.html">Back to the Workshop Schedule</a></p>'), main.children[1] || null);
    }
  }
  document.addEventListener("click", function (e) {
    var l = e.target.closest && e.target.closest("a.ws-off");
    if (l) e.preventDefault();
  });

  // ------------------------------------------------------------ Workshop Roadmap: grey (not seen), yellow (seen), green (done)
  // Kept in this browser: which steps were opened and which were marked done, and every page id ever opened here.
  var RMK = "ws2026-roadmap";
  function rmGet() { try { return JSON.parse(localStorage.getItem(RMK)) || {}; } catch (e) { return {}; } }
  function rmPut(m) { try { localStorage.setItem(RMK, JSON.stringify(m)); } catch (e) {} }
  (function () {                                   // every page visit counts as "seen" for the steps that point at it
    var m = rmGet(); m.pages = m.pages || {};
    if (page && !m.pages[page]) { m.pages[page] = 1; rmPut(m); }
  })();
  function roadmap(a) {
    var list = document.querySelectorAll(".rm-step");
    if (!list.length) return;
    var hid = hiddenList(a);
    function paint() {
      var m = rmGet(), done = m.done || {}, seen = m.seen || {}, pg = m.pages || {}, n = 0;
      list.forEach(function (li) {
        var id = li.getAttribute("data-step");
        var pages = (li.getAttribute("data-pages") || "").split(" ").filter(function (p) { return p && hid.indexOf(p) < 0; });
        var st = done[id] ? "done" : (seen[id] || pages.some(function (p) { return pg[p]; })) ? "seen" : "new";
        if (st === "done") n++;
        li.className = "rm-step rm-" + st;
        li.querySelector(".rm-state").textContent = st === "done" ? "done" : st === "seen" ? "seen, not finished" : "not seen yet";
        var b = li.querySelector(".rm-done");
        b.textContent = st === "done" ? "Done: mark as not finished" : b.getAttribute("data-label");
        b.classList.toggle("alt", st === "done");
      });
      var bar = document.querySelector(".rm-bar");
      if (bar) {
        bar.setAttribute("aria-valuenow", n);
        bar.querySelector(".rm-fill").style.width = (100 * n / list.length) + "%";
        document.querySelector(".rm-count").textContent = n + " of " + list.length + " steps done" + (n === list.length ? ". You are ready for the tutorials." : "");
      }
    }
    list.forEach(function (li) {
      var id = li.getAttribute("data-step"), d = li.querySelector("details"), b = li.querySelector(".rm-done");
      b.setAttribute("data-label", b.textContent);
      d.addEventListener("toggle", function () {
        if (!d.open) return;
        var m = rmGet(); m.seen = m.seen || {}; m.seen[id] = 1; rmPut(m); paint();
      });
      b.addEventListener("click", function () {
        var m = rmGet(); m.done = m.done || {}; m.seen = m.seen || {};
        if (m.done[id]) delete m.done[id]; else { m.done[id] = 1; m.seen[id] = 1; }
        rmPut(m); paint();
        if (m.done[id]) {                              // open the next step that is not done yet
          var nx = li.nextElementSibling;
          while (nx && /rm-done/.test(nx.className)) nx = nx.nextElementSibling;
          d.open = false;
          if (nx) { nx.querySelector("details").open = true; nx.scrollIntoView({ behavior: "smooth", block: "start" }); }
        }
      });
    });
    var h = /^#step-([\w-]+)$/.exec(location.hash);    // links such as roadmap.html#step-first-run open that step
    if (h) { var t = document.getElementById("step-" + h[1]); if (t) { t.querySelector("details").open = true; setTimeout(function () { t.scrollIntoView(); }, 50); } }
    paint();
  }

  function hrefOf(p) { return VIEW === "single" && TIMED.indexOf(p) >= 0 ? "tutorials.html#" + p : C.href[p]; }
  function link(p) { return '<a href="' + esc(hrefOf(p)) + '">' + esc(C.titles[p]) + "</a>"; }

  // ------------------------------------------------------------ website view: "classic" or "single" (one tutorial at a time)
  // The instructor chooses it for everyone (kept by the back end); the instructor can also look at either view without changing it.
  var VIEW = "classic", LOOK = "ws2026-look";
  var VNAME = { classic: "the classic list", single: "one tutorial at a time" };
  function setView(v) {
    VIEW = v === "single" ? "single" : "classic";
    if (window.wsSetView) window.wsSetView(VIEW); else root.setAttribute("data-view", VIEW);
    if (page !== "tutorials") document.querySelectorAll("a[data-ws-page]").forEach(function (lnk) {
      lnk.setAttribute("href", hrefOf(lnk.getAttribute("data-ws-page")));
    });
  }
  function chosenView(a) {
    var look = null;
    try { look = admin ? sessionStorage.getItem(LOOK) : null; } catch (e) {}
    return look || a.view || "classic";
  }
  function viewBar(a) {
    if (!admin) return;
    document.querySelectorAll(".ws-viewbar").forEach(function (bar) {
      bar.hidden = false;
      var msg = bar.querySelector(".vb-msg");
      function show() {
        bar.querySelector(".vb-cur").textContent = VNAME[a.view || "classic"];
        bar.querySelectorAll("button[data-view]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-view") === (a.view || "classic")); });
      }
      show();
      viewBar.refresh = show;
      bar.querySelectorAll("button[data-view]").forEach(function (b) {
        b.addEventListener("click", function () {
          var v = b.getAttribute("data-view");
          msg.textContent = "Saving…";
          call("setview", { token: a.token, view: v }).then(function (r) {
            if (!r.ok) {
              msg.textContent = r.error === "Unknown action." ? "The back end does not know this yet: paste the new Code.gs into Apps Script and deploy it (Manage deployments → edit → new version)." : (r.error || "Could not save.");
              return;
            }
            a.view = r.view; put(a); show();
            try { sessionStorage.removeItem(LOOK); } catch (e) {}
            setView(r.view);
            msg.textContent = "Saved. Participants get " + VNAME[r.view] + " the next time a page loads.";
          }, function () { msg.textContent = "Cannot reach the server. Try again."; });
        });
      });
      bar.querySelectorAll("a[data-look]").forEach(function (l) {
        l.addEventListener("click", function (ev) {
          var v = l.getAttribute("data-look");
          try { sessionStorage.setItem(LOOK, v); } catch (e) {}
          if (page === "tutorials") { ev.preventDefault(); setView(v); }
        });
      });
    });
  }

  // ------------------------------------------------------------ applying progress to the page
  function apply(a) {
    var done = a.done || [];
    // 1. this page locked?
    var main = document.querySelector("main");
    var b = lockOf(page, done);
    var old = document.getElementById("ws-locked");
    if (old) old.remove();
    main.classList.toggle("ws-is-locked", !!b);
    if (b) {
      var nxt = nextPage(done);
      var why = b.time ? "The tutorials open at " + esc(openText()) + ", when the first hands-on session starts." :
        "It opens when you have finished the session <i>" + esc(b.title) + "</i>.";
      var box = el("div", { id: "ws-locked", class: "callout need" },
        "<p><b>&#128274; Not open yet.</b> This page belongs to the session <i>" + esc(S[slotOf(page)].title) + "</i>. " + why + "</p>" +
        (nxt && !b.time ? "<p>Your next page: " + link(nxt) + "</p>" : "") +
        '<p><a href="tutorials.html">See all tutorials</a> · <a href="index.html">Back to the Workshop Schedule</a></p>');
      main.insertBefore(box, main.children[1] || null);
    }
    // 2. the "finished" box at the end of a page
    document.querySelectorAll(".ws-done").forEach(function (box) {
      var p = box.getAttribute("data-page"), btn = box.querySelector("button"), msg = box.querySelector(".ws-msg");
      if (admin) {
        btn.hidden = true;
        msg.textContent = "Instructor view: every page is open; progress is recorded for participants only.";
      } else if (done.indexOf(p) >= 0) {
        var nxt = nextPage(done);
        box.classList.add("is-done");
        btn.hidden = true;
        msg.innerHTML = "&#10003; Finished. " + (nxt ? "Next: " + link(nxt) : "You have finished every tutorial, bonus ones included. Well done!");
      } else {
        box.classList.remove("is-done");
        btn.hidden = false;
        gateButton(box);
      }
    });
    // 3. Workshop Schedule marks (front page)
    document.querySelectorAll("[data-ws-page]").forEach(function (lnk) {
      var p = lnk.getAttribute("data-ws-page");
      lnk.classList.toggle("ws-done-p", done.indexOf(p) >= 0);
      lnk.classList.toggle("ws-locked-p", !!lockOf(p, done));
    });
    document.querySelectorAll("[data-ws-slot]").forEach(function (row) {
      var s = S.filter(function (x) { return x.id === row.getAttribute("data-ws-slot"); })[0];
      if (!s || !s.pages.length) return;
      var t = tgt(s), n = nDone(t, done), nb = nDone(s.pages, done) - n, nbon = s.pages.length - t.length;
      var badge = row.querySelector(".ws-badge");
      var lk = lockOf(s.pages[0], done), fin = n === t.length;
      badge.textContent = admin ? "open (instructor)" : fin ? (s.kind === "tutorial" ? "targets done" : "finished") + (nbon ? " · bonus " + nb + "/" + nbon : "") :
        lk ? (lk.time && TIMED.indexOf(s.pages[0]) === 0 ? "opens " + OPEN.slice(11, 16) + " on 18 Dec" : "locked") :
        n + " of " + t.length + (s.kind === "tutorial" ? " targets done" : " done");
      badge.className = "ws-badge " + (admin ? "b-open" : fin ? "b-done" : lk ? "b-locked" : "b-open");
    });
    document.querySelectorAll("[data-ws-slot-badge]").forEach(function (badge) {
      var s = S.filter(function (x) { return x.id === badge.getAttribute("data-ws-slot-badge"); })[0];
      if (!s) return;
      var t = tgt(s), n = nDone(t, done), nb = nDone(s.pages, done) - n, nbon = s.pages.length - t.length, lk = lockOf(s.pages[0], done);
      var first = S.filter(function (x) { return TIMED.indexOf(x.pages[0]) >= 0; })[0], fin = n === t.length;
      badge.textContent = admin ? "open (instructor)" : fin ? "targets done" + (nbon ? " · bonus " + nb + "/" + nbon : "") :
        lk ? (lk.time && s === first ? "opens at " + openText() : "opens after the session before") : n + " of " + t.length + " targets done";
      badge.className = "ws-badge " + (admin ? "b-open" : fin ? "b-done" : lk ? "b-locked" : "b-open");
    });
    var to = document.getElementById("ws-tut-open");
    if (to && OPEN) to.innerHTML = admin ? "<b>Instructor view:</b> every tutorial is open to you now. Participants see them from " + esc(openText()) + "." :
      notYet(TIMED[0]) ? "<b>&#128274; The tutorials open at " + esc(openText()) + ".</b> Until then you can look through them here; the preparation pages under <i>HPC Skills</i> are open now." :
      "<b>The tutorials are open.</b> They unlock session by session: finish the <i>target</i> tutorials of a hands-on session and the next one opens. <i>Bonus</i> tutorials are optional and stay open.";
    var you = document.getElementById("ws-you");
    if (you) {
      var nxt = nextPage(done);
      var allT = [], allB = [];
      S.forEach(function (s) { tgt(s).forEach(function (p) { allT.push(p); }); s.pages.forEach(function (p) { if (tgt(s).indexOf(p) < 0) allB.push(p); }); });
      you.innerHTML = "<b>Your progress:</b> " + nDone(allT, done) + " of " + allT.length + " target pages and " + nDone(allB, done) + " of " +
        allB.length + " bonus tutorials finished. " + (nxt ? "Your next page: " + link(nxt) + "." : "Everything finished.");
    }
  }

  // pages with a level ladder: the button opens only when every checklist box on the page is ticked
  function gateButton(box) {
    var btn = box.querySelector("button");
    var boxes = document.querySelectorAll("input.ready");
    var all = Array.prototype.every.call(boxes, function (x) { return x.checked; });
    btn.disabled = boxes.length > 0 && !all;
    box.querySelector(".ws-hint").hidden = !btn.disabled;
  }
  document.addEventListener("change", function (e) {
    if (e.target.matches && e.target.matches("input.ready")) document.querySelectorAll(".ws-done:not(.is-done)").forEach(gateButton);
  });

  // ------------------------------------------------------------ the front page: where are we in the Workshop Schedule?
  function istNow() {
    var q = new URLSearchParams(location.search).get("now");       // e.g. ?now=2026-12-18T14:40 for a rehearsal
    if (q) return { date: q.slice(0, 10), time: q.slice(11, 16) };
    var z = new Date(Date.now() + 5.5 * 3600e3).toISOString();
    return { date: z.slice(0, 10), time: z.slice(11, 16) };
  }
  function fmtDay(d) { return d.label + " (" + d.title + ")"; }
  function renderNow(a) {
    var box = document.getElementById("ws-now");
    if (!box) return;
    var n = istNow(), days = (C.days || []).filter(function (d) { return d.date; });
    var html = "", hiDay = null, hiSlot = null;
    if (!days.length) return;
    if (n.date < days[0].date) {
      html = "<b>The workshop starts on " + esc(days[0].label) + " at " + esc(days[0].slots[0].start) + " (IST).</b> Until then, " +
        "work through the preparation sessions below: they open one after another.";
      hiDay = 0;
    } else if (n.date > days[days.length - 1].date) {
      html = "<b>The workshop is over.</b> Every page you finished stays open for revision.";
    } else {
      var today = days.filter(function (d) { return d.date === n.date; })[0];
      if (!today) {
        var next = days.filter(function (d) { return d.date > n.date; })[0];
        html = "<b>No sessions today.</b> Next: " + esc(fmtDay(next)) + " at " + esc(next.slots[0].start) + ".";
        hiDay = next.n;
      } else {
        hiDay = today.n;
        var cur = today.slots.filter(function (s) { return s.start <= n.time && n.time < s.end; })[0];
        var first = today.slots[0], last = today.slots[today.slots.length - 1];
        if (cur) {
          hiSlot = cur.id;
          var what = cur.kind === "break" ? "Back at " + esc(cur.end) + "." :
            cur.kind === "lecture" ? "Lecture in the room." :
            (cur.pages && cur.pages.length ? "Hands-on: " + cur.pages.map(link).join(", ") + "." : esc(cur.note || ""));
          html = "<b>Now (" + esc(cur.start) + "–" + esc(cur.end) + "): " + esc(cur.title) + ".</b> " + what;
        } else if (n.time < first.start) {
          html = "<b>Today, " + esc(fmtDay(today)) + ", starts at " + esc(first.start) + "</b> with " + esc(first.title) + ".";
          hiSlot = first.id;
        } else if (n.time >= last.end) {
          var tmr = days.filter(function (d) { return d.date > n.date; })[0];
          html = "<b>" + esc(today.title) + " is over.</b> " + (tmr ? "Next: " + esc(fmtDay(tmr)) + " at " + esc(tmr.slots[0].start) + "." : "That was the last day.");
          if (tmr) hiDay = tmr.n;
        }
      }
    }
    box.innerHTML = html;
    document.querySelectorAll("details.day").forEach(function (d) {
      var isDay = Number(d.getAttribute("data-day")) === hiDay;
      d.classList.toggle("today", isDay);
      if (hiDay !== null) d.open = isDay || d.getAttribute("data-day") === "0";
    });
    document.querySelectorAll("tr[data-slot]").forEach(function (r) { r.classList.toggle("now", r.getAttribute("data-slot") === hiSlot); });
  }

  // ------------------------------------------------------------ login page
  function loginUrl() {                  // back to this page after login, keeping a rehearsal time (?now=)
    var n = new URLSearchParams(location.search).get("now");
    return "login.html?next=" + encodeURIComponent(file) + (NOW_RE.test(n || "") ? "&now=" + encodeURIComponent(n) : "");
  }
  var NOW_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
  function loginPage() {
    reveal();
    var f = document.getElementById("ws-login"), msg = document.getElementById("ws-login-msg");
    if (!C.backend) { msg.textContent = "Login is not switched on in this copy of the site."; return; }
    var a = get();
    function goOn(role) {
      var next = new URLSearchParams(location.search).get("next") || "";
      var now = new URLSearchParams(location.search).get("now") || "";
      location.href = (/^(hub2\/)?[\w.\-]+\.html(#[\w.\-]*)?$/.test(next) && next !== "login.html" ? next : (role === "admin" ? "instructor.html" : "index.html")) +
        (NOW_RE.test(now) ? "?now=" + encodeURIComponent(now) : "");
    }
    // first login: the registration form, shown once, before any other page
    function askDetails(a) {
      var g = document.getElementById("ws-reg"), gm = document.getElementById("ws-reg-msg");
      f.hidden = true;
      var note = document.getElementById("ws-login-note"); if (note) note.hidden = true;
      g.hidden = false;
      msg.textContent = "";
      var other = document.getElementById("ws-reg-other");
      g.designation.addEventListener("change", function () {
        other.hidden = g.designation.value !== "Others";
        g.designation_other.required = !other.hidden;
      });
      g.addEventListener("submit", function (e) {
        e.preventDefault();
        var d = {};
        ["name", "designation", "designation_other", "department", "institute", "email", "phone", "topic", "experience", "expectations"]
          .forEach(function (k) { d[k] = g[k].value; });
        if (d.designation !== "Others") d.designation_other = "";
        gm.textContent = "Saving…";
        call("register", { token: a.token, details: d }).then(function (r) {
          if (r.auth === false) { forget(); location.reload(); return; }
          if (!r.ok) { gm.textContent = r.error || "Could not save. Try again."; return; }
          a.registered = true; put(a); goOn(a.role);
        }, function () { gm.textContent = "Cannot reach the server. Check your internet connection and try again."; });
      });
      g.name.focus();
    }
    if (a && a.exp > Date.now()) {
      if (a.registered === false && a.role !== "admin") return askDetails(a);
      msg.innerHTML = "You are logged in as <b>" + esc(a.user) + "</b>. <a href=\"index.html\">Go to the Workshop Schedule</a>.";
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.textContent = "Checking…";
      call("login", { user: f.user.value, password: f.password.value }).then(function (r) {
        if (!r.ok) { msg.textContent = r.error || "Login failed."; return; }
        var a2 = { user: r.user, role: r.role, token: r.token, exp: r.exp, done: r.done, registered: r.registered, view: r.view, design: r.design, versions: r.versions, hidden: r.hidden, hubHidden: r.hub_hidden };
        design(r.design);
        put(a2);
        if (r.registered === false && r.role !== "admin") return askDetails(a2);    // older back ends send no flag: no form
        goOn(r.role);
      }, function () { msg.textContent = "Cannot reach the login server. Check your internet connection and try again."; });
    });
  }

  // ------------------------------------------------------------ instructor page
  function feedbackTable(r) {          // per page: participants who opened it, median and total minutes, thumbs, comments
    var fb = r.feedback || [], tm = r.time || {}, users = (r.rows || []).map(function (u) { return u.user; });
    var pages = [];
    S.forEach(function (s) { s.pages.forEach(function (p) { pages.push(p); }); });
    Object.keys(EXTRA).forEach(function (p) { pages.push(p); });
    function title(p) { return (C.titles || {})[p] || EXTRA[p] || p; }
    var rows = pages.map(function (p) {
      var secs = users.map(function (u) { return (tm[u] || {})[p] || 0; }).filter(function (x) { return x > 0; }).sort(function (x, y) { return x - y; });
      var med = secs.length ? secs[Math.floor(secs.length / 2)] : 0, tot = secs.reduce(function (x, y) { return x + y; }, 0);
      var mine = fb.filter(function (f) { return f.page === p; });
      var up = mine.filter(function (f) { return f.vote === "up"; }).length, dn = mine.filter(function (f) { return f.vote === "down"; }).length;
      var com = mine.filter(function (f) { return f.comment; }).map(function (f) {
        return "<li><b>" + esc(f.user) + "</b> " + (f.vote === "up" ? "&#128077;" : f.vote === "down" ? "&#128078;" : "") + " " + esc(f.comment.replace(/^'/, "")) +
          ' <span class="fnote">' + esc(f.time) + "</span></li>";
      }).join("");
      if (!secs.length && !mine.length) return "";
      return "<tr><td>" + esc(title(p)) + "</td><td>" + secs.length + "</td><td>" + Math.round(med / 60) + "</td><td>" + Math.round(tot / 60) +
        "</td><td>" + up + "</td><td>" + dn + "</td><td>" + (com ? "<ul class=fbc>" + com + "</ul>" : "–") + "</td></tr>";
    }).join("");
    var per = users.map(function (u) {
      return "<tr><td><b>" + esc(u) + "</b></td>" + pages.map(function (p) { var m = Math.round(((tm[u] || {})[p] || 0) / 60); return "<td>" + (m || "") + "</td>"; }).join("") + "</tr>";
    }).join("");
    return '<h2>Feedback and time per tutorial</h2><p class="fnote">Time counts only while the page is in front and the participant was active in ' +
      "the last 5 minutes. Median over participants who opened the page. The same data are the <i>Time</i> and <i>Feedback</i> sheets.</p>" +
      (rows ? '<div class="scroll"><table class="simple dash"><tr><th>Tutorial</th><th>Opened by</th><th>Median min</th><th>Total min</th>' +
        "<th>&#128077;</th><th>&#128078;</th><th>Comments</th></tr>" + rows + "</table></div>" : "<p>No time or feedback recorded yet.</p>") +
      '<details><summary>Minutes per participant and page</summary><div class="scroll"><table class="simple dash"><tr><th>User</th>' +
      pages.map(function (p) { return '<th title="' + esc(title(p)) + '">' + esc(p) + "</th>"; }).join("") + "</tr>" + per + "</table></div></details>";
  }

  function instructorPage(a) {
    var out = document.getElementById("ws-dash");
    if (a.role !== "admin") { out.innerHTML = "<p>This page is for the instructor account.</p>"; return; }
    function load() {
      out.innerHTML = "<p>Loading…</p>";
      call("dashboard", { token: a.token }).then(function (r) {
        if (!r.ok) { out.innerHTML = "<p>" + esc(r.error) + "</p>"; return; }
        var T = function (p) { return C.titles && C.titles[p] ? C.titles[p] : (C.extra && C.extra[p]) || p; };
        var head = "<tr><th>User</th><th>Name</th><th>Institute</th><th>Last login</th><th>Targets</th><th>Bonus</th><th>All targets?</th>" +
          "<th>Everything?</th><th>Minutes</th><th>Working on (session)</th><th>Page open last</th>" +
          r.slots.map(function (s) { return '<th title="' + esc(s.title) + ' (targets, +bonus)">' + esc(s.id) + "</th>"; }).join("") + "</tr>";
        var nAll = 0, nT = 0;
        var rows = r.rows.map(function (u) {
          if (u.all_done) nAll++;
          if (u.all_targets) nT++;
          var yes = function (v) { return '<td class="' + (v ? "c-done" : "c-none") + '">' + (v ? "&#10003; yes" : "no") + "</td>"; };
          return "<tr><td><b>" + esc(u.user) + "</b></td><td>" + esc(u.name || "not registered") + "</td><td>" + esc(u.institute || "") +
            "</td><td>" + esc(u.last_login || "never") + "</td><td>" + esc(u.targets || "") + "</td><td>" + esc(u.bonus || "") + "</td>" +
            yes(u.all_targets) + yes(u.all_done) + "<td>" + (u.minutes || 0) + "</td><td>" + esc(u.current) + "</td><td>" +
            (u.on_page ? esc(T(u.on_page)) + '<br><span class="fnote">' + esc(u.on_page_time || "") + "</span>" : "–") + "</td>" +
            u.per_slot.map(function (c) {
              var m = /^(\d+)\/(\d+)/.exec(c) || [0, "0", "1"], cls = m[1] === m[2] ? "c-done" : m[1] === "0" ? "c-none" : "c-part";
              return '<td class="' + cls + '" title="targets done/targets, +bonus done/bonus">' + esc(c) + "</td>";
            }).join("") + "</tr>";
        }).join("");
        var key = r.slots.map(function (s) {
          var t = s.target || s.pages, b = s.pages.filter(function (p) { return t.indexOf(p) < 0; });
          return "<b>" + esc(s.id) + "</b> " + esc(s.title) + " – targets: " + t.map(function (p) { return esc(T(p)); }).join(", ") +
            (b.length ? "; bonus: " + b.map(function (p) { return esc(T(p)); }).join(", ") : "");
        }).join("<br>");
        var progress = '<p class="callout have"><b>' + nT + " of " + r.rows.length + "</b> participants have finished every target tutorial; <b>" +
          nAll + "</b> have finished everything, bonus included.</p>" +
          '<p class="fnote">Updated ' + new Date().toLocaleTimeString() + '. Refreshes every minute. ' +
          'Session cells read <i>targets done/targets +bonus done/bonus</i>; green = the session\'s targets are done. ' +
          '<i>Page open last</i> is the page where the participant last spent time. ' +
          'The same table is the <i>Summary</i> sheet of the Google Sheet.</p><div class="scroll"><table class="simple dash">' + head + rows +
          '</table></div><p class="fnote">' + key + "</p>" + feedbackTable(r);
        if (Array.isArray(r.hidden)) { a.hidden = r.hidden; put(a); release(a); }
        if (Array.isArray(r.hubs)) { a.versions = r.hubs; put(a); hubLinks(a); }
        if (r.design) design(r.design);
        reviewTabs(out, r, progress, T, a);
      });
    }
    load();
    setInterval(function () { var f = document.activeElement; if (!(f && out.contains(f) && /INPUT|SELECT|TEXTAREA/.test(f.tagName))) load(); }, 60000);
  }

  // ------------------------------------------------------------ instructor page: the Review tab (progress, comments, registrations)
  var RV = { hub: "1.0", tab: "progress", page: "", vote: "", q: "", rq: "" };
  (function () { var m = /^#review-(progress|comments|registrations|release|versions|design)(?:-([\d.]+))?$/.exec(location.hash); if (m) RV.tab = m[1]; if (m && m[2]) RV.hub = m[2]; })();
  function releasePanel(box, r, a, count) {    // one switch per page: released to participants or hidden; each version has its own list
    var hubs = r.hub_pages || {}, V = hubs[RV.hub] ? RV.hub : "1.0", one = V === "1.0";
    var menu = one ? C.menu || [] : hubs[V];
    if (!Array.isArray(r.hidden)) {
      box.innerHTML = '<p class="callout need">The back end in use is older than this page and keeps no release list. ' +
        "Paste the new Code.gs into the Apps Script editor and deploy it again (Deploy → Manage deployments → Edit → New version).</p>";
      return;
    }
    var hid = (one ? r.hidden : (r.hub_hidden || {})[V] || []).slice(), many = Object.keys(hubs);
    function draw(msg) {
      var all = [];
      menu.forEach(function (g) { g[1].forEach(function (x) { all.push(x[0]); }); });
      box.innerHTML = (many.length ? '<div class="rv-tools" role="group" aria-label="Version">' + ["1.0"].concat(many).map(function (h) {
          return '<button type="button" class="btn ' + (h === V ? "" : "alt") + '" data-hub="' + esc(h) + '" aria-pressed="' + (h === V) + '">DFT Hub ' + esc(h) + "</button>";
        }).join("") + "</div>" : "") + (!one ? '<p class="fnote">Every page of DFT Hub ' + esc(V) + ' starts hidden, except its front page. Hidden pages are locked: a participant\'s browser gets the key ' +
        "to a page only after you release it. Release works together with the <i>Versions</i> tab: a participant needs DFT Hub " + esc(V) + " there <b>and</b> the page released here. " +
        "If you hide a page again, a browser that already opened it can keep its copy until that tab is closed.</p>" : '<p class="fnote">A hidden tab disappears from the menus of every participant, and its page shows ' +
        "<i>Not released yet</i>. You still see it, marked <span class=\"ws-hid-key\">hidden</span>. Changes reach participants the next time " +
        "a page of theirs loads (within a minute on an open page). The Workshop Schedule is always open.</p>") +
        '<div class="rv-tools"><button type="button" class="btn" data-all="1">Release everything</button>' +
        '<button type="button" class="btn alt" data-all="0">Hide everything</button><span class="rl-msg fnote">' + esc(msg || "") + "</span></div>" +
        menu.map(function (g, gi) {
          return '<div class="rv-group"><h3>' + esc(g[0]) + "</h3>" + (g[1].length > 1 ? '<div class="rv-tools"><button type="button" class="btn" data-group="' + gi + '" data-to="1">Release this group</button>' +
            '<button type="button" class="btn alt" data-group="' + gi + '" data-to="0">Hide this group</button></div>' : "") + '<table class="simple rl"><tr><th>Tab</th><th>Page</th><th>Participants see it?</th><th></th></tr>' +
            g[1].map(function (x) {
              var off = hid.indexOf(x[0]) >= 0;
              return '<tr class="' + (off ? "rl-off" : "rl-on") + '"><td><a href="' + (one ? "" : "hub" + parseInt(V, 10) + "/") + esc(x[0]) + '.html">' + esc(x[1]) + "</a></td><td><code>" + esc(x[0]) +
                '.html</code></td><td class="' + (off ? "c-none" : "c-done") + '">' + (off ? "hidden" : "&#10003; released") + "</td>" +
                '<td><button type="button" class="btn ' + (off ? "" : "alt") + '" data-page="' + esc(x[0]) + '" data-to="' + (off ? "1" : "0") + '">' +
                (off ? "Release" : "Hide") + "</button></td></tr>";
            }).join("") + "</table></div>";
        }).join("");
      if (count) count.textContent = r.hidden.length + " hidden" + many.map(function (h) { return "; " + h + ": " + r.hub_hidden[h].length + " hidden"; }).join("");
      box.querySelectorAll("button[data-hub]").forEach(function (b) { b.addEventListener("click", function () { RV.hub = b.getAttribute("data-hub"); releasePanel(box, r, a, count); }); });
      box.querySelectorAll("button[data-page],button[data-all],button[data-group]").forEach(function (b) {
        b.addEventListener("click", function () {
          var g = b.getAttribute("data-group"), pages = b.hasAttribute("data-all") ? all : g !== null ? menu[+g][1].map(function (x) { return x[0]; }) : [b.getAttribute("data-page")];
          var to = (b.getAttribute("data-to") || b.getAttribute("data-all")) === "1";
          if (b.hasAttribute("data-all") && !confirm((to ? "Release" : "Hide") + " every page of DFT Hub " + V + " for all participants who have it?")) return;
          box.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
          box.querySelector(".rl-msg").textContent = "Saving…";
          call("setrelease", { token: a.token, pages: pages, released: to, version: V }).then(function (res) {
            if (!res.ok) { draw(res.error); return; }
            hid = res.hidden;
            if (one) { r.hidden = hid; a.hidden = hid; } else { r.hub_hidden[V] = hid; a.hubHidden = r.hub_hidden; }
            put(a); release(a);
            draw("Saved: " + (to ? "released " : "hidden ") + (pages.length > 1 ? pages.length + " pages" : pages[0] + ".html") + " in DFT Hub " + V + ".");
          }, function () { draw("Could not reach the server. Try again."); });
        });
      });
    }
    draw("");
  }
  function versionsPanel(box, r, a, count) {   // which version of the site each participant may open
    if (!r.access) {
      box.innerHTML = '<p class="callout need">The back end in use does not know about versions yet. Paste the new Code.gs into the Apps Script ' +
        "editor and deploy it again (Deploy → Manage deployments → Edit → New version).</p>";
      return;
    }
    var hubs = r.hubs || ["1.0"], acc = r.access, sel = {};
    var nameOf = {}; (r.registrations || []).forEach(function (g) { nameOf[g.user] = g.name; });
    function draw(msg) {
      var us = Object.keys(acc);
      box.innerHTML = '<p class="fnote">Tick the versions each participant may open. Their user name and password stay the same for every version. ' +
        "Your instructor account always has every version. A participant sees the change the next time a page loads.</p>" +
        '<div class="rv-tools">' + hubs.map(function (h) {
          return '<button type="button" class="btn" data-h="' + esc(h) + '" data-on="1">Give ' + esc(h) + ' to selected</button><button type="button" class="btn alt" data-h="' + esc(h) + '" data-on="0">Remove ' + esc(h) + "</button>";
        }).join("") + '<span class="rl-msg fnote" role="status">' + esc(msg || "") + "</span></div>" +
        '<div class="scroll"><table class="simple rl"><tr><th><label><input type="checkbox" class="vs-all"> Select all</label></th><th>Name</th>' +
        hubs.map(function (h) { return "<th>DFT Hub " + esc(h) + "</th>"; }).join("") + "</tr>" + us.map(function (u) {
          return '<tr><td><label><input type="checkbox" class="vs-u" value="' + esc(u) + '"' + (sel[u] ? " checked" : "") + "> " + esc(u) + "</label></td><td>" + esc(nameOf[u] || "") + "</td>" +
            hubs.map(function (h) { return '<td><input type="checkbox" class="vs-c" data-u="' + esc(u) + '" data-h="' + esc(h) + '" aria-label="' + esc(u + ", DFT Hub " + h) + '"' + (acc[u].indexOf(h) >= 0 ? " checked" : "") + "></td>"; }).join("") + "</tr>";
        }).join("") + "</table></div>";
      if (count) count.textContent = us.filter(function (u) { return acc[u].indexOf("2.0") >= 0; }).length + " have 2.0";
      function save(users, h, on) {
        if (!users.length) { draw("Select at least one participant first."); return; }
        box.querySelectorAll("button,input").forEach(function (x) { x.disabled = true; });
        box.querySelector(".rl-msg").textContent = "Saving…";
        call("setaccess", { token: a.token, users: users, version: h, on: on }).then(function (res) {
          if (!res.ok) { draw(res.error); return; }
          acc = res.access; r.access = acc;
          draw("Saved: DFT Hub " + h + (on ? " given to " : " removed from ") + (users.length > 1 ? users.length + " participants" : users[0]) + ".");
        }, function () { draw("Could not reach the server. Try again."); });
      }
      box.querySelector(".vs-all").addEventListener("change", function (e) { us.forEach(function (u) { sel[u] = e.target.checked; }); box.querySelectorAll(".vs-u").forEach(function (x) { x.checked = e.target.checked; }); });
      box.querySelectorAll(".vs-u").forEach(function (x) { x.addEventListener("change", function () { sel[x.value] = x.checked; }); });
      box.querySelectorAll(".vs-c").forEach(function (x) { x.addEventListener("change", function () { save([x.getAttribute("data-u")], x.getAttribute("data-h"), x.checked); }); });
      box.querySelectorAll("button[data-h]").forEach(function (b) { b.addEventListener("click", function () { save(us.filter(function (u) { return sel[u]; }), b.getAttribute("data-h"), b.getAttribute("data-on") === "1"); }); });
    }
    draw("");
  }
  var DESIGNS = [["classic", "Classic", "Clean sans-serif, navy header, blue links.", ["#102236", "#ffffff", "#1f6fb4", "#d9631e"]],
                 ["notebook", "Lab notebook", "Warm paper, serif headings, teal ink.", ["#fbfaf6", "#f3f0e7", "#0d6b61", "#b4531a"]],
                 ["copper", "Copper & graphite", "Graphite header, copper accents, serif headings.", ["#23272a", "#f6f4f1", "#8e5524", "#2f5d62"]],
                 ["dark", "Dark spectrum", "Dark background, bright cyan and amber; easy on a projector in a dark room.", ["#090d12", "#0e1319", "#62c6ff", "#ffb454"]]];
  function designName(d) { var x = DESIGNS.filter(function (y) { return y[0] === d; })[0]; return x ? x[1] : "Classic"; }
  function cssDesign() { return root.getAttribute("data-theme") || "classic"; }
  function designPanel(box, r, a, count) {     // the page design every participant sees, chosen here by the instructor
    var cur = r.design || cssDesign(), old = !r.design;
    function draw(msg) {
      box.innerHTML = '<p class="fnote">Colours and fonts of every page, for everyone. A change reaches participants the next time a page ' +
        "of theirs loads (within a minute on an open page).</p>" +
        (old ? '<p class="callout need">The back end in use is older than this page and keeps no design. Paste the new Code.gs into the Apps Script ' +
          "editor and deploy it again (Deploy → Manage deployments → Edit → New version). Until then a choice here changes only this browser.</p>" : "") +
        '<div class="dz-grid">' + DESIGNS.map(function (d) {
          var on = d[0] === cur;
          return '<button type="button" class="dz' + (on ? " dz-on" : "") + '" data-design="' + d[0] + '" aria-pressed="' + on + '">' +
            '<span class="dz-sw">' + d[3].map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + "</span>" +
            "<b>" + esc(d[1]) + (on ? " &#10003;" : "") + "</b><span>" + esc(d[2]) + "</span></button>";
        }).join("") + '</div><p class="rl-msg fnote">' + esc(msg || "") + "</p>";
      if (count) count.textContent = designName(cur);
      box.querySelectorAll("button[data-design]").forEach(function (b) {
        b.addEventListener("click", function () {
          var d = b.getAttribute("data-design");
          if (d === cur) return;
          if (old) { cur = d; design(d); draw("Changed in this browser only."); return; }
          box.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
          box.querySelector(".rl-msg").textContent = "Saving…";
          call("setdesign", { token: a.token, design: d }).then(function (res) {
            if (!res.ok) { draw(res.error); return; }
            cur = res.design; r.design = cur; a.design = cur; put(a); design(cur);
            draw("Saved: every participant now sees " + designName(cur) + ".");
          }, function () { draw("Could not reach the server. Try again."); });
        });
      });
    }
    draw("");
  }
  function csvDownload(name, rows) {
    var text = rows.map(function (r) { return r.map(function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
    var a = el("a", { href: URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" })), download: name });
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function reviewTabs(out, r, progressHtml, T, a) {
    var fb = (r.feedback || []).slice().sort(function (x, y) { return String(y.time).localeCompare(String(x.time)); });
    var regs = r.registrations, haveRegs = Array.isArray(regs);
    var nameOf = {};
    (haveRegs ? regs : []).forEach(function (g) { nameOf[g.user] = g.name; });
    (r.rows || []).forEach(function (u) { if (!nameOf[u.user] && u.name && u.name !== "not registered") nameOf[u.user] = u.name; });
    var withText = fb.filter(function (f) { return f.comment; }).length;
    var nReg = haveRegs ? regs.length : (r.rows || []).filter(function (u) { return u.name && u.name !== "not registered"; }).length;
    var tabs = [["progress", "Progress", r.rows.length + " participants"], ["comments", "Comments", fb.length + " responses, " + withText + " with text"],
                ["registrations", "Registrations", nReg + " registered"],
                ["release", "Release", hiddenList(r).length + " hidden"],
                ["versions", "Versions", ""],
                ["design", "Design", designName(r.design || cssDesign())]];
    out.innerHTML = '<h2 class="rv-h">Review</h2><p class="fnote">Everything participants send: their progress, their feedback on every tutorial page, ' +
      "and the details they gave at their first login. Only the instructor account sees this tab.</p>" +
      '<div class="rv-tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" role="tab" id="rvt-' + t[0] + '" aria-controls="rv-' + t[0] + '" data-tab="' + t[0] + '">' + t[1] +
          ' <span class="rv-n">' + esc(t[2]) + "</span></button>";
      }).join("") + "</div>" +
      '<section class="rv-panel" role="tabpanel" id="rv-progress" aria-labelledby="rvt-progress">' + progressHtml + "</section>" +
      '<section class="rv-panel" role="tabpanel" id="rv-comments" aria-labelledby="rvt-comments"></section>' +
      '<section class="rv-panel" role="tabpanel" id="rv-registrations" aria-labelledby="rvt-registrations"></section>' +
      '<section class="rv-panel" role="tabpanel" id="rv-release" aria-labelledby="rvt-release"></section>' +
      '<section class="rv-panel" role="tabpanel" id="rv-versions" aria-labelledby="rvt-versions"></section>' +
      '<section class="rv-panel" role="tabpanel" id="rv-design" aria-labelledby="rvt-design"></section>';
    commentsPanel(out.querySelector("#rv-comments"), fb, nameOf, T);
    regPanel(out.querySelector("#rv-registrations"), r, haveRegs);
    releasePanel(out.querySelector("#rv-release"), r, a, out.querySelector("#rvt-release .rv-n"));
    versionsPanel(out.querySelector("#rv-versions"), r, a, out.querySelector("#rvt-versions .rv-n"));
    designPanel(out.querySelector("#rv-design"), r, a, out.querySelector("#rvt-design .rv-n"));
    function show(tab) {
      RV.tab = tab;
      out.querySelectorAll(".rv-tabs button").forEach(function (b) { var on = b.getAttribute("data-tab") === tab; b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; });
      out.querySelectorAll(".rv-panel").forEach(function (p) { p.hidden = p.id !== "rv-" + tab; });
      try { history.replaceState(null, "", "#review-" + tab); } catch (e) {}
    }
    var btns = Array.prototype.slice.call(out.querySelectorAll(".rv-tabs button"));
    btns.forEach(function (b, i) {
      b.addEventListener("click", function () { show(b.getAttribute("data-tab")); });
      b.addEventListener("keydown", function (e) {
        var j = e.key === "ArrowRight" ? (i + 1) % btns.length : e.key === "ArrowLeft" ? (i + btns.length - 1) % btns.length : -1;
        if (j >= 0) { e.preventDefault(); btns[j].focus(); show(btns[j].getAttribute("data-tab")); }
      });
    });
    show(RV.tab);
  }
  function commentsPanel(box, fb, nameOf, T) {
    var pages = [];
    fb.forEach(function (f) { if (pages.indexOf(f.page) < 0) pages.push(f.page); });
    pages.sort(function (x, y) { return String(T(x)).localeCompare(String(T(y)), undefined, { numeric: true }); });
    box.innerHTML = '<div class="rv-tools"><label>Page <select class="rv-page"><option value="">All pages</option>' +
      pages.map(function (p) { return '<option value="' + esc(p) + '">' + esc(T(p)) + "</option>"; }).join("") + "</select></label> " +
      '<label>Vote <select class="rv-vote"><option value="">Any</option><option value="up">&#128077; Useful</option><option value="down">&#128078; Not useful</option>' +
      '<option value="text">With a comment</option></select></label> ' +
      '<label>Search <input type="search" class="rv-q" placeholder="word, user or name"></label> ' +
      '<button type="button" class="btn alt rv-csv">Download CSV</button></div><div class="rv-list"></div>';
    var sp = box.querySelector(".rv-page"), sv = box.querySelector(".rv-vote"), sq = box.querySelector(".rv-q"), list = box.querySelector(".rv-list");
    sp.value = pages.indexOf(RV.page) >= 0 ? RV.page : ""; sv.value = RV.vote; sq.value = RV.q;
    function pick() {
      var q = RV.q.toLowerCase();
      return fb.filter(function (f) {
        if (RV.page && f.page !== RV.page) return false;
        if (RV.vote === "text" ? !f.comment : RV.vote && f.vote !== RV.vote) return false;
        return !q || [f.comment, f.user, nameOf[f.user], T(f.page)].join(" ").toLowerCase().indexOf(q) >= 0;
      });
    }
    function draw() {
      var sel = pick();
      if (!fb.length) { list.innerHTML = "<p>No feedback yet. It appears here as soon as a participant presses a thumb or sends a comment.</p>"; return; }
      if (!sel.length) { list.innerHTML = "<p>No feedback matches these filters.</p>"; return; }
      var groups = {};
      sel.forEach(function (f) { (groups[f.page] = groups[f.page] || []).push(f); });
      list.innerHTML = pages.filter(function (p) { return groups[p]; }).map(function (p) {
        var g = groups[p], up = g.filter(function (f) { return f.vote === "up"; }).length, dn = g.filter(function (f) { return f.vote === "down"; }).length;
        return '<div class="rv-group"><h3><a href="' + esc(/^au-/.test(p) ? "au.html#" + p : /~/.test(p) ? p.split("~")[0] + ".html#fb-" + p.replace(/[^\w.\-]/g, "-") : p + ".html") + '">' + esc(T(p)) + '</a> <span class="rv-n">&#128077; ' + up +
          " &middot; &#128078; " + dn + " &middot; " + g.length + " response" + (g.length === 1 ? "" : "s") + "</span></h3>" +
          g.map(function (f) {
            return '<div class="rv-c rv-' + esc(f.vote || "none") + '"><div class="rv-who"><b>' + esc(nameOf[f.user] || f.user) + "</b> " +
              (nameOf[f.user] ? '<span class="fnote">' + esc(f.user) + "</span> " : "") +
              (f.vote === "up" ? "&#128077;" : f.vote === "down" ? "&#128078;" : "") + ' <span class="fnote">' + esc(String(f.time).replace("T", " ").slice(0, 16)) + "</span></div>" +
              (f.comment ? '<p>' + esc(f.comment.replace(/^'/, "")) + "</p>" : '<p class="fnote">(thumb only, no comment)</p>') + "</div>";
          }).join("") + "</div>";
      }).join("");
    }
    sp.addEventListener("change", function () { RV.page = sp.value; draw(); });
    sv.addEventListener("change", function () { RV.vote = sv.value; draw(); });
    sq.addEventListener("input", function () { RV.q = sq.value; draw(); });
    box.querySelector(".rv-csv").addEventListener("click", function () {
      csvDownload("feedback.csv", [["time", "user", "name", "page", "title", "vote", "comment"]].concat(pick().map(function (f) {
        return [f.time, f.user, nameOf[f.user] || "", f.page, T(f.page), f.vote, String(f.comment || "").replace(/^'/, "")];
      })));
    });
    draw();
  }
  function regPanel(box, r, haveRegs) {
    var fields = r.reg_fields || [["name", "name"], ["institute", "institute"]];
    var regs = haveRegs ? r.registrations : (r.rows || []).filter(function (u) { return u.name && u.name !== "not registered"; })
      .map(function (u) { return { user: u.user, name: u.name, institute: u.institute }; });
    var seen = {};
    regs.forEach(function (g) { seen[g.user] = 1; });
    var missing = (r.rows || []).filter(function (u) { return !seen[u.user]; }).map(function (u) { return u.user + (u.last_login && u.last_login !== "never" ? "" : " (never logged in)"); });
    function count(k) {
      var c = {};
      regs.forEach(function (g) { var v = g[k] === "Others" && g.designation_other ? "Others: " + g.designation_other : g[k]; if (v) c[v] = (c[v] || 0) + 1; });
      return Object.keys(c).sort(function (x, y) { return c[y] - c[x]; }).map(function (v) { return esc(v) + " <b>" + c[v] + "</b>"; }).join(" &middot; ");
    }
    var cols = fields.filter(function (f) { return f[0] !== "designation_other"; });
    box.innerHTML = (haveRegs ? "" : '<p class="callout need">The Google Sheet still runs the older Apps Script code, so only name and institute are shown. ' +
        "Paste the new <code>backend/private/Code.gs</code> and redeploy (Deploy &rarr; Manage deployments &rarr; edit &rarr; New version) to see every field.</p>") +
      '<div class="rv-sum"><b>' + regs.length + "</b> of " + (r.rows || []).length + " accounts have registered." +
      (missing.length ? '<details class="fnote"><summary>' + missing.length + " not registered yet</summary>" + esc(missing.join(", ")) + ".</details>" : "") + "</div>" +
      (haveRegs ? '<p class="fnote">Designation: ' + (count("designation") || "–") + "<br>DFT/VASP experience: " + (count("experience") || "–") + "</p>" : "") +
      '<div class="rv-tools"><label>Search <input type="search" class="rv-rq" placeholder="name, institute, topic…"></label> ' +
      '<button type="button" class="btn alt rv-rcsv">Download CSV</button> <span class="fnote">Personal details: keep this file private.</span></div>' +
      '<div class="scroll"><table class="simple rv-reg"><thead><tr><th>User</th>' + cols.map(function (f) { return "<th>" + esc(f[1]) + "</th>"; }).join("") +
      (haveRegs ? "<th>registered</th>" : "") + "</tr></thead><tbody></tbody></table></div>";
    var q = box.querySelector(".rv-rq"), tb = box.querySelector("tbody");
    q.value = RV.rq;
    function cell(g, k) { return k === "designation" && g[k] === "Others" && g.designation_other ? "Others: " + g.designation_other : g[k] || ""; }
    function pick() {
      var s = RV.rq.toLowerCase();
      return regs.filter(function (g) { return !s || Object.keys(g).map(function (k) { return g[k]; }).join(" ").toLowerCase().indexOf(s) >= 0; })
        .sort(function (x, y) { return String(x.user).localeCompare(String(y.user), undefined, { numeric: true }); });
    }
    function draw() {
      var sel = pick();
      tb.innerHTML = sel.length ? sel.map(function (g) {
        return "<tr><td><b>" + esc(g.user) + "</b></td>" + cols.map(function (f) {
          var v = cell(g, f[0]);
          return f[0] === "email" && v ? '<td><a href="mailto:' + esc(v) + '">' + esc(v) + "</a></td>" : "<td>" + esc(v) + "</td>";
        }).join("") + (haveRegs ? '<td class="fnote">' + esc(String(g.time || "").replace("T", " ").slice(0, 16)) + "</td>" : "") + "</tr>";
      }).join("") : '<tr><td colspan="' + (cols.length + 2) + '">' + (regs.length ? "No registration matches this search." : "No registrations yet.") + "</td></tr>";
    }
    q.addEventListener("input", function () { RV.rq = q.value; draw(); });
    box.querySelector(".rv-rcsv").addEventListener("click", function () {
      csvDownload("registrations.csv", [["user"].concat(cols.map(function (f) { return f[1]; })).concat(haveRegs ? ["registered"] : [])].concat(pick().map(function (g) {
        return [g.user].concat(cols.map(function (f) { return cell(g, f[0]); })).concat(haveRegs ? [g.time] : []);
      })));
    });
    draw();
  }


  // ------------------------------------------------------------ time on page and end-of-tutorial feedback
  // Time counts only while the page is in front and the participant has scrolled, typed or moved the mouse in the last 5 minutes.
  var EXTRA = C.extra || {};
  function trackable(p) { return slotOf(p) >= 0 || EXTRA.hasOwnProperty(p); }
  function fmtMin(s) { s = Math.round((s || 0) / 60); return s < 1 ? "under a minute" : s + " min"; }
  function showTime(a) {
    var t = (a.time || {})[page] || 0;
    document.querySelectorAll(".ws-fb .fb-time").forEach(function (x) {
      x.textContent = "Time on this page so far: " + fmtMin(t + pendingSec) + " (counted while the page is in front and you are active).";
    });
  }
  var pendingSec = 0;
  function startTimer(a) {
    if (admin || !trackable(page)) return;
    var last = Date.now(), seen = Date.now();
    ["mousemove", "keydown", "scroll", "click", "touchstart", "wheel"].forEach(function (ev) {
      document.addEventListener(ev, function () { seen = Date.now(); }, { passive: true });
    });
    setInterval(function () {
      var now = Date.now();
      var shut = TIMED.indexOf(page) >= 0 && lockOf(page, a.done || []);     // no time is counted on a page that is still closed
      if (!shut && document.visibilityState === "visible" && now - seen < 300000) pendingSec += Math.min(now - last, 10000) / 1000;
      last = now;
      showTime(a);
    }, 5000);
    function flush(leaving) {
      var s = Math.round(pendingSec);
      if (s < 5) return;
      pendingSec -= s;
      a.time = a.time || {};
      a.time[page] = (a.time[page] || 0) + s;
      put(a);
      var body = { token: a.token, page: page, seconds: s };
      if (leaving && C.backend !== "emulator") {      // the page is going away: fire and forget
        try { fetch(C.backend, { method: "POST", body: JSON.stringify(Object.assign({ action: "time" }, body)), keepalive: true }); } catch (e) {}
        return;
      }
      call("time", body).then(function (r) { if (r && r.ok) { a.time[page] = r.seconds; put(a); } },
        function () { pendingSec += s; a.time[page] -= s; });
    }
    setInterval(function () { flush(false); }, 120000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(true); });
    window.addEventListener("pagehide", function () { flush(true); });
  }
  function feedbackBoxes(a) {
    document.querySelectorAll(".ws-fb").forEach(function (box) {
      var p = box.getAttribute("data-page"), msg = box.querySelector(".fb-msg"), ta = box.querySelector("textarea");
      box.hidden = false;
      if (admin && box.classList.contains("fb-sec")) { box.hidden = true; return; }   // the instructor sees one note per page, not one per section
      if (admin) {
        box.querySelector(".fb-form").hidden = true;
        msg.textContent = "";
        box.querySelector(".fb-time").textContent = "Instructor view: participants' thumbs, comments and time on this page appear in the Review tab of the instructor page (instructor.html#review-comments).";
        return;
      }
      var mine = (a.feedback || {})[p] || {};
      if (box.getAttribute("data-wired") !== "1") {
        box.setAttribute("data-wired", "1");
        ta.addEventListener("input", function () { box.setAttribute("data-touched", "1"); });
        box.querySelectorAll("button.fb-v").forEach(function (b) {
          b.addEventListener("click", function () {
            var v = b.getAttribute("data-vote");
            box.setAttribute("data-touched", "1");
            box.setAttribute("data-vote", box.getAttribute("data-vote") === v ? "" : v);
            mark();
          });
        });
        box.querySelector(".fb-send").addEventListener("click", function () {
          var btn = this, v = box.getAttribute("data-vote");
          btn.disabled = true; msg.textContent = "Saving…";
          call("feedback", { token: a.token, page: p, vote: v, comment: ta.value }).then(function (r) {
            btn.disabled = false;
            if (!r.ok) { msg.textContent = r.error; return; }
            a.feedback = a.feedback || {}; a.feedback[p] = { vote: v, comment: ta.value }; put(a);
            msg.textContent = "Thank you, saved. You can change it any time.";
          }, function () { btn.disabled = false; msg.textContent = "Could not reach the server. Try again."; });
        });
      }
      if (box.getAttribute("data-touched") !== "1") {   // not edited yet on this visit: show what was saved before
        box.setAttribute("data-vote", mine.vote || "");
        ta.value = mine.comment || "";
      }
      function mark() {
        var v = box.getAttribute("data-vote");
        box.querySelectorAll("button.fb-v").forEach(function (b) {
          var on = b.getAttribute("data-vote") === v;
          b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
        });
      }
      mark();
      if (mine.vote || mine.comment) msg.textContent = "Your earlier feedback is shown; send again to change it.";
    });
    showTime(a);
  }

  // ------------------------------------------------------------ start
  function logoutLink(a) {
    var nav = document.querySelector("header nav");
    if (!nav) return;
    nav.appendChild(el("span", { class: "ws-user" }, esc(a.user)));
    var out = el("a", { href: "login.html" }, "Log out");
    out.addEventListener("click", function () { forget(); });
    nav.appendChild(out);
  }

  // ------------------------------------------------------------ versions: DFT Hub 1.0 (this folder) and DFT Hub 2.0 (hub2/, encrypted)
  var HUB = C.hub || "1.0";
  function hubLinks(a) {                 // false when this account may not use the version it is looking at
    var v = a.versions, nav = document.querySelector("header nav");
    var title = document.querySelector(".b-title");      // the version name of the first site is for the instructor only
    if (admin && HUB === "1.0" && title && !title.querySelector(".b-hub")) title.appendChild(el("span", { class: "b-hub" }, "DFT Hub 1.0"));
    if (!Array.isArray(v)) return true;                   // older back end: only 1.0 exists
    if (nav) nav.querySelectorAll(".ws-hub").forEach(function (x) { x.remove(); });
    ["1.0", "2.0"].forEach(function (h) {
      if (nav && h !== HUB && v.indexOf(h) >= 0) nav.appendChild(el("a", { class: "ws-hub", href: (h === "2.0" ? "hub2/" : "../") + "index.html" }, "Go to DFT Hub " + h));
    });
    if (v.indexOf(HUB) >= 0) return true;
    dropKeys();
    if (HUB === "1.0" && v.indexOf("2.0") >= 0) { location.replace("hub2/index.html"); return false; }
    document.querySelector("main").innerHTML = "<p>This page is not open for your account. Ask the instructor.</p>";
    return false;
  }

  function start() {
    if (page === "login") return loginPage();
    if (!C.backend) { reveal(); renderNow({ done: [] }); return; }      // open copy: no login, no locks, classic view
    var a = get();
    if (!a || !(a.exp > Date.now())) { location.replace(loginUrl()); return; }
    if (a.registered === false && a.role !== "admin") { location.replace(loginUrl()); return; }
    logoutLink(a);
    admin = a.role === "admin";
    var look = new URLSearchParams(location.search).get("look");
    if (admin && (look === "classic" || look === "single")) { try { sessionStorage.setItem(LOOK, look); } catch (e) {} }
    if (!hubLinks(a)) { reveal(); return; }
    viewBar(a);
    if (page === "instructor") { release(a); reveal(); return instructorPage(a); }
    if (page === "slides") {               // lecture slides: assets/slides.js draws them once it has the login
      release(a); reveal();
      window.WSAPI = { call: call, auth: a };
      document.dispatchEvent(new Event("ws-api-ready"));
      return;
    }
    if ((C.instructorOnly || []).indexOf(page) >= 0) {          // instructor-only pages: nothing for other accounts
      if (!admin) document.querySelector("main").innerHTML = "<p>This page is for the instructor account.</p>";
      release(a); reveal(); return;
    }
    setView(chosenView(a));
    apply(a); release(a); roadmap(a); renderNow(a); feedbackBoxes(a); startTimer(a); reveal();
    setInterval(function () { apply(a); }, 60000);     // a page left open opens by itself at the start time
    call("progress", { token: a.token }).then(function (r) {
      if (r.auth === false) { forget(); location.replace(loginUrl()); return; }
      if (r.ok) {
        a.done = r.done;
        if (r.registered === false && a.role !== "admin") { a.registered = false; put(a); location.replace(loginUrl()); return; }
        if (r.registered === true) a.registered = true;
        if (r.view) a.view = r.view;
        if (Array.isArray(r.hidden)) a.hidden = r.hidden;
        if (r.hub_hidden) a.hubHidden = r.hub_hidden;
        if (r.design) { a.design = r.design; design(r.design); }
        if (r.feedback) a.feedback = r.feedback;
        if (r.time) a.time = r.time;
        if (Array.isArray(r.versions)) { a.versions = r.versions; if (!hubLinks(a)) { put(a); return; } }
        put(a); feedbackBoxes(a); setView(chosenView(a)); viewBar.refresh && viewBar.refresh(); apply(a); release(a);
      }
    }, function () {});
    document.querySelectorAll(".ws-done button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var box = btn.closest(".ws-done"), msg = box.querySelector(".ws-msg");
        btn.disabled = true; msg.textContent = "Saving…";
        call("complete", { token: a.token, page: box.getAttribute("data-page") }).then(function (r) {
          if (!r.ok) { msg.textContent = r.error; btn.disabled = false; return; }
          a.done = r.done; put(a); apply(a);
        }, function () { msg.textContent = "Could not reach the server. Try again."; btn.disabled = false; });
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
