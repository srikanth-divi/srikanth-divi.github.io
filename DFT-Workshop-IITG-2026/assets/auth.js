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
  function blocker(p, done) {           // the first unfinished earlier session of the same kind (preparation or hands-on), or null
    var idx = slotOf(p);
    for (var i = 0; i < idx; i++) {
      if (S[i].kind !== S[idx].kind) continue;   // preparation pages never hold a tutorial back
      for (var j = 0; j < S[i].pages.length; j++) if (done.indexOf(S[i].pages[j]) < 0) return S[i];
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
  function nextPage(done) {
    for (var i = 0; i < S.length; i++) for (var j = 0; j < S[i].pages.length; j++) if (done.indexOf(S[i].pages[j]) < 0) return S[i].pages[j];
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
        msg.innerHTML = "&#10003; Finished. " + (nxt ? "Next: " + link(nxt) : "You have finished every session. Well done!");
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
      var n = s.pages.filter(function (p) { return done.indexOf(p) >= 0; }).length;
      var badge = row.querySelector(".ws-badge");
      var lk = lockOf(s.pages[0], done);
      badge.textContent = admin ? "open (instructor)" : n === s.pages.length ? "finished" : lk ? (lk.time && TIMED.indexOf(s.pages[0]) === 0 ? "opens " + OPEN.slice(11, 16) + " on 18 Dec" : "locked") : n + " of " + s.pages.length + " done";
      badge.className = "ws-badge " + (admin ? "b-open" : n === s.pages.length ? "b-done" : lk ? "b-locked" : "b-open");
    });
    document.querySelectorAll("[data-ws-slot-badge]").forEach(function (badge) {
      var s = S.filter(function (x) { return x.id === badge.getAttribute("data-ws-slot-badge"); })[0];
      if (!s) return;
      var n = s.pages.filter(function (p) { return done.indexOf(p) >= 0; }).length, lk = lockOf(s.pages[0], done);
      var first = S.filter(function (x) { return TIMED.indexOf(x.pages[0]) >= 0; })[0];
      badge.textContent = admin ? "open (instructor)" : n === s.pages.length ? "finished" :
        lk ? (lk.time && s === first ? "opens at " + openText() : "opens after the session before") : n + " of " + s.pages.length + " done";
      badge.className = "ws-badge " + (admin ? "b-open" : n === s.pages.length ? "b-done" : lk ? "b-locked" : "b-open");
    });
    var to = document.getElementById("ws-tut-open");
    if (to && OPEN) to.innerHTML = admin ? "<b>Instructor view:</b> every tutorial is open to you now. Participants see them from " + esc(openText()) + "." :
      notYet(TIMED[0]) ? "<b>&#128274; The tutorials open at " + esc(openText()) + ".</b> Until then you can look through them here; the preparation pages under <i>HPC Skills</i> are open now." :
      "<b>The tutorials are open.</b> They unlock session by session: finish every page of one hands-on session and the next one opens.";
    var you = document.getElementById("ws-you");
    if (you) {
      var nxt = nextPage(done);
      you.innerHTML = "<b>Your progress:</b> " + done.length + " of " + C.totalPages + " pages finished. " +
        (nxt ? "Your next page: " + link(nxt) + "." : "Everything finished.");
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
  function instructorPage(a) {
    var out = document.getElementById("ws-dash");
    if (a.role !== "admin") { out.innerHTML = "<p>This page is for the instructor account.</p>"; return; }
    function load() {
      out.innerHTML = "<p>Loading…</p>";
      call("dashboard", { token: a.token }).then(function (r) {
        if (!r.ok) { out.innerHTML = "<p>" + esc(r.error) + "</p>"; return; }
        var head = "<tr><th>User</th><th>Name</th><th>Institute</th><th>Last login</th><th>Last page finished</th><th>Pages</th><th>Working on</th>" +
          r.slots.map(function (s) { return '<th title="' + esc(s.title) + '">' + esc(s.id) + "</th>"; }).join("") + "</tr>";
        var rows = r.rows.map(function (u) {
          return "<tr><td><b>" + esc(u.user) + "</b></td><td>" + esc(u.name || "not registered") + "</td><td>" + esc(u.institute || "") +
            "</td><td>" + esc(u.last_login || "never") + "</td><td>" + esc(u.last_finish || "–") +
            "</td><td>" + u.pages_done + "</td><td>" + esc(u.current) + "</td>" +
            u.per_slot.map(function (c) {
              var p = c.split("/"), cls = p[0] === p[1] ? "c-done" : p[0] === "0" ? "c-none" : "c-part";
              return '<td class="' + cls + '">' + esc(c) + "</td>";
            }).join("") + "</tr>";
        }).join("");
        var key = r.slots.map(function (s) { return "<b>" + esc(s.id) + "</b> " + esc(s.title); }).join(" · ");
        out.innerHTML = '<p class="fnote">Updated ' + new Date().toLocaleTimeString() + '. Refreshes every minute. ' +
          'The same table is the <i>Summary</i> sheet of the Google Sheet.</p><div class="scroll"><table class="simple dash">' + head + rows +
          '</table></div><p class="fnote">' + key + "</p>";
      });
    }
    load();
    setInterval(load, 60000);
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
    apply(a); renderNow(a); reveal();
    setInterval(function () { apply(a); }, 60000);     // a page left open opens by itself at the start time
    call("progress", { token: a.token }).then(function (r) {
      if (r.auth === false) { localStorage.removeItem(KEY); location.replace(loginUrl()); return; }
      if (r.ok) {
        a.done = r.done;
        if (r.registered === false && a.role !== "admin") { a.registered = false; put(a); location.replace(loginUrl()); return; }
        if (r.registered === true) a.registered = true;
        if (r.view) a.view = r.view;
        put(a); setView(chosenView(a)); viewBar.refresh && viewBar.refresh(); apply(a);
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
