// Online play: finds the other players and carries messages between their browsers. One player's browser (the host) runs the match;
// everyone else is connected straight to it. The game itself decides what the messages mean.
// Finding each other goes through a small message service named in online.json ({"url":..,"key":..}). "?net=local" uses this browser alone, for tests.
(function (root) {
  "use strict";
  var VERSION = 1, SEATS = 6, LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var ICE = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
  function id(n) { var a = new Uint8Array(n), s = ""; crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += LETTERS[a[i] % LETTERS.length]; return s; }

  // Words from a stranger's browser are never shown: only these.
  var SAYS = ["That session runs a different version. Reload the page", "That session is full"];
  function known(s) { return SAYS.indexOf(s) >= 0 ? s : "Could not join that session"; }
  // A guest has little to say, a host a lot. Far more than that is an attempt to choke the match: it is left out, and whoever goes on is put out.
  var MOST = 120, SPARE = 600, LONGEST = 64;
  var ASKING = 4; // asks to join that the host sets up at the same time

  // ---- the message service: many people, one named channel
  function localChannel(name, hear) {
    var c = new BroadcastChannel("gaw-" + name), open = true; c.onmessage = function (e) { if (open) hear(e.data); };
    return { ready: Promise.resolve(), dead: function () { return false; }, send: function (m) { if (open) c.postMessage(m); }, close: function () { open = false; c.close(); } };
  }
  var line = null; // one connection for every channel
  function service(cfg) {
    if (line && !line.dead) return line;
    var ws = new WebSocket(cfg.url.replace(/^http/, "ws").replace(/\/$/, "") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(cfg.key) + "&vsn=1.0.0"), ref = 1, rooms = {}, wait = [];
    var l = line = { dead: false, use: 0 }, beat = setInterval(function () { say({ topic: "phoenix", event: "heartbeat", payload: {} }); }, 25000);
    function say(m) { m.ref = String(ref++); if (ws.readyState === 1) ws.send(JSON.stringify(m)); else if (ws.readyState === 0) wait.push(m); return m.ref; }
    function die() { if (l.dead) return; l.dead = true; clearInterval(beat); for (var t in rooms) rooms[t].fail(new Error("line lost")); }
    ws.onopen = function () { wait.splice(0).forEach(function (m) { ws.send(JSON.stringify(m)); }); }; ws.onclose = ws.onerror = die;
    ws.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; } var r = m && rooms[m.topic]; if (!r) return;
      if (m.event === "phx_reply" && m.ref === r.ref) { if (m.payload.status === "ok") r.ok(); else r.fail(new Error("refused")); }
      else if (m.event === "broadcast" && m.payload && m.payload.event === "s") r.hear(m.payload.payload);
      else if (m.event === "phx_error" || m.event === "phx_close") r.fail(new Error("closed"));
    };
    l.join = function (name, hear) {
      var topic = "realtime:gaw-" + name, r = rooms[topic] = { hear: hear }; l.use++;
      var ready = new Promise(function (ok, no) { r.ok = ok; r.fail = no; setTimeout(function () { no(new Error("no answer")); }, 9000); });
      r.ref = say({ topic: topic, event: "phx_join", payload: { config: { broadcast: { self: false, ack: false }, presence: { key: "" } } } });
      return {
        ready: ready, dead: function () { return l.dead; }, send: function (m) { say({ topic: topic, event: "broadcast", payload: { type: "broadcast", event: "s", payload: m } }); },
        close: function () { if (rooms[topic] !== r) return; say({ topic: topic, event: "phx_leave", payload: {} }); delete rooms[topic]; if (--l.use <= 0) { setTimeout(function () { if (l.use <= 0) { l.dead = true; clearInterval(beat); ws.close(); if (line === l) line = null; } }, 400); } }
      };
    };
    return l;
  }

  var cfg = null, N = root.GawNet = { state: 0, code: "", host: false, open: false, why: "", version: VERSION }; // state: 0 alone, 1 connecting, 2 in a party
  var me = id(8), room = null, finder = null, peers = {}, next = 1, inbox = [], seats = SEATS, timers = [], turn = 0, playing = false;
  function later(f, ms) { var mine = turn, t = setTimeout(function () { if (mine === turn) f(); }, ms); timers.push(t); return t; }
  function every(f, ms) { var mine = turn, t = setInterval(function () { if (mine === turn) f(); else clearInterval(t); }, ms); timers.push(t); return t; }
  function channel(name, hear) { return cfg.local ? localChannel(name, hear) : service(cfg).join(name, hear); }
  N.setup = function () {
    if (cfg) return Promise.resolve(true); if (/[?&]net=local\b/.test(location.search)) { cfg = { local: true }; return Promise.resolve(true); }
    return fetch("online.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) { if (c && c.url && c.key) cfg = c; return !!cfg; }).catch(function () { return false; });
  };
  N.ready = function () { return !!cfg && !!root.RTCPeerConnection; };
  function count() { var n = 1; for (var k in peers) if (peers[k].up) n++; return n; }
  N.count = count;

  function stop(why) {
    turn++; timers.splice(0).forEach(function (t) { clearTimeout(t); clearInterval(t); }); for (var k in peers) drop(peers[k], true); peers = {}; inbox = []; if (room) room.close(); if (finder) finder.close(); room = finder = null;
    N.state = 0; N.host = N.open = false; N.code = ""; N.why = why || ""; playing = false;
  }
  N.leave = function () { for (var k in peers) raw(peers[k], new Uint8Array([255]), true); var mine = turn; N.state = 0; setTimeout(function () { if (mine === turn) stop(""); }, 60); };

  function drop(p, quiet) { if (p.gone) return; p.gone = true; var was = p.up; p.up = false; try { p.pc.close(); } catch (e) { } delete peers[p.n]; if (quiet) return; if (was) inbox.push([p.n, new Uint8Array([254])]); if (!N.host && N.state) stop(was ? "The host has left" : "Could not connect to that session"); }

  function fair(p, b) {
    var t = Date.now(); p.left = Math.min(SPARE, (p.left === undefined ? SPARE : p.left) + (t - (p.last || t)) * MOST / 1000); p.last = t;
    if (p.left >= 1 && b.length <= LONGEST) { p.left--; return true; } p.over = (p.over || 0) + 1; if (p.over > 2000) N.kick(p.n); return false;
  }

  function peer(n, them, starts) {
    var pc = new RTCPeerConnection({ iceServers: cfg.local ? [] : ICE }), p = peers[n] = { n: n, them: them, pc: pc, up: false, out: [], since: Date.now() }, held = [], timer = 0;
    function flush() { timer = 0; if (held.length && room) room.send({ t: "ice", to: them, from: me, ice: held.splice(0) }); }
    pc.onicecandidate = function (e) { if (e.candidate) { held.push(e.candidate.toJSON ? e.candidate.toJSON() : e.candidate); if (!timer) timer = setTimeout(flush, 180); } };
    pc.onconnectionstatechange = function () { var s = pc.connectionState; if (s === "failed" || s === "closed") drop(p); else if (s === "disconnected") setTimeout(function () { if (pc.connectionState !== "connected") drop(p); }, 6000); };
    function wire(c, sure) {
      c.binaryType = "arraybuffer"; if (sure) p.sure = c; else p.fast = c;
      c.onopen = function () { if (p.sure && p.fast && p.sure.readyState === "open" && p.fast.readyState === "open" && !p.up && !p.gone) { p.up = true; inbox.push([n, new Uint8Array([253])]); if (!N.host) { N.state = 2; if (room) { room.close(); room = null; } } } };
      c.onclose = function () { drop(p); }; c.onmessage = function (e) { var b = new Uint8Array(e.data); if (b[0] === 255) { drop(p); return; } if (b[0] >= 253) return; if (N.host && !fair(p, b)) return; if (b.length > 16380) return; if (inbox.length < 4000) inbox.push([n, b]); };
    }
    if (starts) { wire(pc.createDataChannel("sure"), true); wire(pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }), false); }
    else pc.ondatachannel = function (e) { wire(e.channel, e.channel.label === "sure"); };
    p.early = []; p.ice = function (list) { list.forEach(function (c) { if (p.told) pc.addIceCandidate(c).catch(function () { }); else p.early.push(c); }); }; p.said = function () { p.told = true; p.ice(p.early.splice(0)); };
    return p;
  }

  // ---- the host
  function hostHears(m) {
    if (!m || m.to && m.to !== me) return; var p, k; for (k in peers) if (peers[k].them === m.from) p = peers[k];
    if (m.t === "hi") {
      if (p || typeof m.from !== "string" || m.from.length > 16) return; if (m.v !== VERSION) { room.send({ t: "no", to: m.from, why: "That session runs a different version. Reload the page" }); return; }
      // Only players who are really connected fill a seat. Anyone can ask to join, and a stranger could ask again and again and never connect,
      // so asks still being set up never make the session look full: past a few of them, the oldest one that has not answered makes room.
      var all = 1, asking = []; for (k in peers) { if (peers[k].up) all++; else asking.push(peers[k]); }
      if (all >= seats) { room.send({ t: "no", to: m.from, why: "That session is full" }); return; }
      if (asking.length >= ASKING) { var quiet = asking.filter(function (a) { return !a.told; }), pool = quiet.length ? quiet : asking; pool.sort(function (a, b) { return a.since - b.since; }); drop(pool[0], true); }
      p = peer(next++, m.from, true); var q = p; p.pc.createOffer().then(function (o) { return q.pc.setLocalDescription(o); }).then(function () { if (room && !q.gone) room.send({ t: "offer", to: m.from, from: me, sdp: q.pc.localDescription.sdp }); }).catch(function () { drop(q); }); later(function () { if (!q.up) drop(q); }, 20000);
    }
    else if (m.t === "answer" && p && !p.told) { q = p; p.pc.setRemoteDescription({ type: "answer", sdp: m.sdp }).then(function () { q.said(); }).catch(function () { drop(q); }); }
    else if (m.t === "ice" && p) p.ice(m.ice);
  }
  function hostRoom(code, isOpen) {
    stop(""); N.state = 1; N.host = true; N.open = !!isOpen; N.code = code; var mine = turn; room = channel("room-" + code, hostHears);
    return room.ready.then(function () { if (mine !== turn) return false; N.state = 2; if (isOpen) advertise(); keep(code); return true; }).catch(function () { if (mine === turn) stop("Online play cannot be reached right now"); return false; });
  }
  // the message service may drop out during a long match: come back to it, so that friends can still join
  function keep(code) { every(function () { if (room && room.dead()) { room = channel("room-" + code, hostHears); room.ready.catch(function () { }); if (N.open && finder) { finder.close(); finder = channel("find", found); finder.ready.catch(function () { }); } } }, 8000); }
  N.hostParty = function () { return hostRoom(id(6), false); }; // short enough to say out loud; close to 900 million of them

  // ---- a guest
  N.join = function (code, quiet, typed) {
    code = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); if (!code) return Promise.resolve(false); stop(""); N.state = 1; N.code = code; var mine = turn, p = null;
    return new Promise(function (done) {
      function lost(why) { if (mine === turn) stop(why); done(false); }
      room = channel("room-" + code, function (m) {
        if (mine !== turn || !m || m.to !== me) return; if (m.t === "no") { lost(known(m.why)); return; }
        if (m.t === "offer" && !p) {
          p = peer(1, m.from, false); p.pc.setRemoteDescription({ type: "offer", sdp: m.sdp }).then(function () { p.said(); return p.pc.createAnswer(); }).then(function (a) { return p.pc.setLocalDescription(a); }).then(function () { if (room) room.send({ t: "answer", to: m.from, from: me, sdp: p.pc.localDescription.sdp }); }).catch(function () { lost("Could not connect to that session"); });
        }
        else if (m.t === "ice" && p) p.ice(m.ice);
      });
      room.ready.then(function () { var tries = 0; (function ask() { if (mine !== turn || p || N.state !== 1) return; if (tries++ > (quiet ? 2 : 4)) { lost(typed ? "No session with that code" : "Nobody is in that session any more"); return; } room.send({ t: "hi", from: me, v: VERSION }); later(ask, quiet ? 700 : 1500); })(); }).catch(function () { lost("Online play cannot be reached right now"); });
      var watch = every(function () { if (N.state === 2) { clearInterval(watch); done(true); } }, 100); later(function () { if (N.state === 1) lost("Could not connect. Some networks block direct play"); }, 22000);
    });
  };

  // ---- strangers: open parties answer "who is there?"
  function advertise() {
    finder = channel("find", found); finder.ready.catch(function () { }); seek();
  }
  // Anyone can answer on the finder channel, so an answer can name a party that isn't there. A code that didn't answer is never tried again,
  // and after any failed try this browser waits half a minute before it follows another answer by itself.
  var dud = {}, restUntil = 0;
  function trust(code) { return typeof code === "string" && /^[A-Z0-9]{6}$/.test(code) && !dud[code]; }
  function found(m) {
      if (!m || m.v !== VERSION || !N.host || !N.open || N.state !== 2) return; var n = count(); if (m.t === "who" && m.from !== me && n < seats) later(function () { if (finder) finder.send({ t: "here", to: m.from, code: N.code, n: n, v: VERSION }); }, Math.random() * 250);
      // two people who started looking at the same moment: the one whose code comes later joins the other
      var to = m.t === "who" && m.code && m.n === 1 && m.code < N.code ? m.code : m.t === "here" && m.to === me && m.n > 1 ? m.code : ""; // still alone, and there is a party with people in it
      if (to && (!trust(to) || Date.now() < restUntil)) to = "";
      if (to && n === 1 && !busy() && !playing) N.join(to, true).then(function (ok) { if (ok) N.open = true; else { dud[to] = 1; restUntil = Date.now() + 30000; if (!N.state) hostRoom(id(6), true); } });
  }
  function seek() {
    var asks = 0, t = every(function () { if (count() > 1 || asks++ > 200) return; finder.send({ t: "who", from: me, code: N.code, n: 1, v: VERSION }); }, 4000 + Math.random() * 1500);
  }
  function busy() { for (var k in peers) return true; return false; }
  N.find = function () {
    stop(""); N.state = 1; var mine = turn, seen = [];
    var look = channel("find", function (m) { if (m && m.t === "here" && m.to === me && m.v === VERSION) seen.push(m); });
    return look.ready.then(function () { look.send({ t: "who", from: me, n: 0, v: VERSION }); return new Promise(function (r) { setTimeout(r, 1300); }); }).then(function () {
      look.close(); if (mine !== turn) return false; var codes = {};
      seen = seen.filter(function (s) { if (!trust(s.code) || codes[s.code] || !(s.n >= 1 && s.n < seats)) return false; codes[s.code] = 1; return true; });
      seen.sort(function (a, b) { return b.n - a.n; });
      function attempt(i) { if (i >= seen.length || i > 2) return hostRoom(id(6), true); return N.join(seen[i].code, true).then(function (ok) { if (ok) { N.open = true; return true; } dud[seen[i].code] = 1; return N.state ? false : attempt(i + 1); }); }
      return attempt(0);
    }).catch(function () { if (mine === turn) stop("Online play cannot be reached right now"); return false; });
  };

  // ---- carrying messages
  function raw(p, bytes, sure) { if (!p.up) return; var c = sure ? p.sure : p.fast; try { if (c.readyState === "open" && (sure || c.bufferedAmount < 24000)) c.send(bytes); } catch (e) { } }
  N.send = function (to, bytes, sure) { if (to) { if (peers[to]) raw(peers[to], bytes, sure); return; } for (var k in peers) raw(peers[k], bytes, sure); };
  N.next = function () { return inbox.length ? inbox.shift() : null; };
  N.kick = function (n) { if (peers[n]) { raw(peers[n], new Uint8Array([255]), true); var p = peers[n]; setTimeout(function () { drop(p); }, 80); } };
  N.playing = function (on) { playing = !!on; };

  // ---- the link to send to friends (invite.js shows it)
  N.link = function () { return location.origin + location.pathname.replace(/index\.html$/, "") + "?party=" + N.code + (cfg && cfg.local ? "&net=local" : ""); };

  // ---- a match goes on while its page is hidden: browsers stop drawing hidden pages, and the host's page is everybody's match
  if (root.document && root.requestAnimationFrame) {
    var real = root.requestAnimationFrame.bind(root), waiting = {}, serial = 1, tick = null;
    root.requestAnimationFrame = function (f) { var k = serial++; waiting[k] = f; real(function (t) { var g = waiting[k]; if (g) { delete waiting[k]; g(t); } }); return k; };
    root.cancelAnimationFrame = function (k) { delete waiting[k]; };
    var pump = function () { if (!document.hidden || !N.state) return; var now = waiting, t = performance.now(); waiting = {}; for (var k in now) now[k](t); };
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && N.state) { if (!tick) { tick = new Worker(URL.createObjectURL(new Blob(["setInterval(function(){postMessage(0)},40)"], { type: "text/javascript" }))); tick.onmessage = pump; } }
      else if (tick) { tick.terminate(); tick = null; }
    });
  }
  addEventListener("pagehide", function () { for (var k in peers) raw(peers[k], new Uint8Array([255]), true); });
  N.setup().then(function (ok) { var m = /[?&]party=([A-Za-z0-9]+)/.exec(location.search); N.invited = ok && m ? m[1] : ""; });
})(typeof window !== "undefined" ? window : globalThis);
