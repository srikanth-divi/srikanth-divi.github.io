// Login, session locks, "finished" buttons, the time-aware front page and the instructor view.
// The back end (a Google Apps Script web app) checks passwords and keeps progress; this file only asks it.
// WS_CONFIG (assets/config.js, written by build_site.py) holds the back-end URL and the timetable.
(function () {
  var C = window.WS_CONFIG || {};
  var KEY = "ws2026-auth";
  var root = document.documentElement;
  var page = root.getAttribute("data-page") || "";
  var file = (location.pathname.split("/").pop() || "index.html") + location.hash;

  function get() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function put(a) { localStorage.setItem(KEY, JSON.stringify(a)); }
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
        '<p><a href="tutorials.html">See all tutorials</a> · <a href="index.html">Back to the timetable</a></p>');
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
    // 3. timetable marks (front page)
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
      "<b>The tutorials are open.</b> They unlock session by session: finish the two <i>target</i> tutorials of a hands-on session and the next one opens. <i>Bonus</i> tutorials are optional and stay open.";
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

  // ------------------------------------------------------------ the front page: where are we in the timetable?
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
      location.href = (/^[\w.\-]+\.html(#[\w.\-]*)?$/.test(next) && next !== "login.html" ? next : (role === "admin" ? "instructor.html" : "index.html")) +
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
          if (r.auth === false) { localStorage.removeItem(KEY); location.reload(); return; }
          if (!r.ok) { gm.textContent = r.error || "Could not save. Try again."; return; }
          a.registered = true; put(a); goOn(a.role);
        }, function () { gm.textContent = "Cannot reach the server. Check your internet connection and try again."; });
      });
      g.name.focus();
    }
    if (a && a.exp > Date.now()) {
      if (a.registered === false && a.role !== "admin") return askDetails(a);
      msg.innerHTML = "You are logged in as <b>" + esc(a.user) + "</b>. <a href=\"index.html\">Go to the timetable</a>.";
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.textContent = "Checking…";
      call("login", { user: f.user.value, password: f.password.value }).then(function (r) {
        if (!r.ok) { msg.textContent = r.error || "Login failed."; return; }
        var a2 = { user: r.user, role: r.role, token: r.token, exp: r.exp, done: r.done, registered: r.registered, view: r.view };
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
        out.innerHTML = '<p class="callout have"><b>' + nT + " of " + r.rows.length + "</b> participants have finished every target tutorial; <b>" +
          nAll + "</b> have finished everything, bonus included.</p>" +
          '<p class="fnote">Updated ' + new Date().toLocaleTimeString() + '. Refreshes every minute. ' +
          'Session cells read <i>targets done/targets +bonus done/bonus</i>; green = the session\'s targets are done. ' +
          '<i>Page open last</i> is the page where the participant last spent time. ' +
          'The same table is the <i>Summary</i> sheet of the Google Sheet.</p><div class="scroll"><table class="simple dash">' + head + rows +
          '</table></div><p class="fnote">' + key + "</p>" + feedbackTable(r);
      });
    }
    load();
    setInterval(load, 60000);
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
      if (admin) {
        box.querySelector(".fb-form").hidden = true;
        msg.textContent = "";
        box.querySelector(".fb-time").textContent = "Instructor view: participants' thumbs, comments and time appear on the instructor page.";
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
    out.addEventListener("click", function () { localStorage.removeItem(KEY); });
    nav.appendChild(out);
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
    viewBar(a);
    if (page === "instructor") { reveal(); return instructorPage(a); }
    setView(chosenView(a));
    apply(a); renderNow(a); feedbackBoxes(a); startTimer(a); reveal();
    setInterval(function () { apply(a); }, 60000);     // a page left open opens by itself at the start time
    call("progress", { token: a.token }).then(function (r) {
      if (r.auth === false) { localStorage.removeItem(KEY); location.replace(loginUrl()); return; }
      if (r.ok) {
        a.done = r.done;
        if (r.registered === false && a.role !== "admin") { a.registered = false; put(a); location.replace(loginUrl()); return; }
        if (r.registered === true) a.registered = true;
        if (r.view) a.view = r.view;
        if (r.feedback) a.feedback = r.feedback;
        if (r.time) a.time = r.time;
        put(a); feedbackBoxes(a); setView(chosenView(a)); viewBar.refresh && viewBar.refresh(); apply(a);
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
