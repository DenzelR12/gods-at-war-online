// "Invite friends" in the waiting room: the device's own share menu where there is one, and otherwise a sheet with every way to send the invitation:
// copying, a text, mail, chat apps, and a square code for a camera. Nothing is sent by itself: each way only opens with the invitation filled in.
// The sheet works with a controller too. Browsers let a controller do less than a click or a key, and then it says so.
(function (root) {
  "use strict";
  // ---- the square code (QR, one block, lowest error correction, up to 106 letters)
  var DATA = [0, 19, 34, 55, 80, 108], FIX = [0, 7, 10, 15, 20, 26];
  function mul(a, b) { var r = 0; while (b) { if (b & 1) r ^= a; a <<= 1; if (a & 256) a ^= 285; b >>= 1; } return r; }
  function qr(text) {
    var bytes = [], i, j, v = 1; text = unescape(encodeURIComponent(text)); for (i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i)); while (v < 6 && DATA[v] < bytes.length + 2) v++; if (v > 5) return null;
    var bits = []; function put(n, k) { while (k--) bits.push(n >> k & 1); } put(4, 4); put(bytes.length, 8); bytes.forEach(function (b) { put(b, 8); }); put(0, Math.min(4, DATA[v] * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    var d = []; for (i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(""), 2)); for (i = 0; d.length < DATA[v]; i++) d.push(i % 2 ? 17 : 236);
    var g = [1], f = 1; for (i = 0; i < FIX[v]; i++) { var h = g.concat([0]); for (j = 0; j < g.length; j++) h[j + 1] ^= mul(g[j], f); g = h; f = mul(f, 2); }
    var rest = d.concat(g.slice(1).map(function () { return 0; })); for (i = 0; i < d.length; i++) { var top = rest[i]; if (top) for (j = 0; j < g.length; j++) rest[i + j] ^= mul(g[j], top); } var all = d.concat(rest.slice(d.length));
    var n = 17 + 4 * v, m = [], held = []; for (i = 0; i < n; i++) { m.push(new Array(n).fill(0)); held.push(new Array(n).fill(false)); }
    function set(y, x, on) { if (y >= 0 && x >= 0 && y < n && x < n) { m[y][x] = on ? 1 : 0; held[y][x] = true; } }
    [[3, 3], [3, n - 4], [n - 4, 3]].forEach(function (c) { for (var y = -4; y < 5; y++) for (var x = -4; x < 5; x++) { var r = Math.max(Math.abs(x), Math.abs(y)); set(c[0] + y, c[1] + x, r !== 2 && r < 4); } });
    if (v > 1) for (i = -2; i < 3; i++) for (j = -2; j < 3; j++) set(n - 7 + i, n - 7 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1); for (i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    var form = 1 << 3, w = form << 10; for (i = 14; i > 9; i--) if (w >> i & 1) w ^= 1335 << i - 10; w = (form << 10 | w) ^ 21522; // lowest correction, first mask
    for (i = 0; i < 15; i++) { var on = w >> i & 1; if (i < 6) set(i, 8, on); else if (i < 8) set(i + 1, 8, on); else if (i === 8) set(8, 7, on); else set(8, 14 - i, on); if (i < 8) set(8, n - 1 - i, on); else set(n - 15 + i, 8, on); } set(n - 8, 8, 1);
    var at = 0, up = true; for (var x = n - 1; x > 0; x -= 2) { if (x === 6) x--; for (i = 0; i < n; i++) { var y = up ? n - 1 - i : i; for (j = 0; j < 2; j++) if (!held[y][x - j]) { var bit = at < all.length * 8 ? all[at >> 3] >> 7 - (at & 7) & 1 : 0; at++; m[y][x - j] = bit ^ ((y + x - j) % 2 === 0 ? 1 : 0); } } up = !up; } return m;
  }
  if (typeof module !== "undefined") module.exports = qr; if (!root.document || !root.GawNet) return;

  // ---- the sheet
  var N = root.GawNet, box = document.getElementById("party"), way = document.getElementById("pways"), note = document.getElementById("pnote"), cur = 0, shut = 0, was = null, open = false, stepAt = 0; N.inviting = false;
  function el(id) { return document.getElementById(id); } function code() { return N.code.length === 6 ? N.code.slice(0, 3) + " " + N.code.slice(3) : N.code; } function words() { return "Play Gods at War with me! Session code: " + code(); }
  function live() { return !navigator.userActivation || navigator.userActivation.isActive; } function say(s) { note.textContent = s; }
  var ONLY = "Your browser wants a click, a tap or the Enter key for that. Friends can also type the code or scan the square.";
  function copy(s, what) { if (!navigator.clipboard) { say("This page may not copy. Tell your friends the code."); return; } navigator.clipboard.writeText(s).then(function () { say(what + " copied. Paste it anywhere."); }, function () { say(ONLY); }); }
  function go(url) { if (!live()) { say(ONLY); return; } var a = document.createElement("a"); a.href = url; a.rel = "noopener noreferrer"; if (/^https/.test(url)) a.target = "_blank"; a.click(); say("Pick who gets it there, then come back here."); }
  function q(s) { return encodeURIComponent(s); }
  function native() { return navigator.share({ title: "Gods at War", text: words(), url: N.link() }); }
  var WAYS = [["Share menu", function () { if (!live()) { say(ONLY); return; } native().then(function () { say("Shared."); }, function (e) { if (e && e.name !== "AbortError") say("The share menu did not open. Try one of the others."); }); }, function () { return !!navigator.share; }],
    ["Copy invitation", function () { copy(words() + "\n" + N.link(), "Invitation"); }], ["Copy link", function () { copy(N.link(), "Link"); }], ["Copy code", function () { copy(N.code, "Code"); }],
    ["Text message", function () { go("sms:?&body=" + q(words() + " " + N.link())); }], ["Email", function () { go("mailto:?subject=" + q("Play Gods at War with me") + "&body=" + q(words() + "\n\n" + N.link())); }],
    ["WhatsApp", function () { go("https://wa.me/?text=" + q(words() + " " + N.link())); }], ["Telegram", function () { go("https://t.me/share/url?url=" + q(N.link()) + "&text=" + q(words())); }],
    ["Facebook", function () { go("https://www.facebook.com/sharer/sharer.php?u=" + q(N.link())); }], ["X", function () { go("https://x.com/intent/post?text=" + q(words()) + "&url=" + q(N.link())); }]];
  var keys = []; WAYS.forEach(function (w) { if (w[2] && !w[2]()) return; var b = document.createElement("button"); b.textContent = w[0]; b.tabIndex = -1; b.onclick = function () { mark(keys.indexOf(b)); w[1](); }; b.onmouseenter = function () { mark(keys.indexOf(b)); }; way.appendChild(b); keys.push(b); });
  var done = el("pdone"); done.onclick = close; done.onmouseenter = function () { mark(keys.length - 1); }; keys.push(done);
  function mark(i) { keys[cur].className = ""; cur = i; keys[cur].className = "on"; }
  function draw() {
    var c = el("pqr"), m = qr(N.link()); c.style.display = m ? "block" : "none"; if (!m) return; var n = m.length + 8, k = 8; c.width = c.height = n * k; var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, n * k, n * k); x.fillStyle = "#000"; m.forEach(function (r, i) { r.forEach(function (on, j) { if (on) x.fillRect((j + 4) * k, (i + 4) * k, k, k); }); });
  }
  function sheet() { if (N.state !== 2) return; clearTimeout(shut); open = N.inviting = true; el("pcode").textContent = code(); el("plink").textContent = N.link().replace(/^https?:\/\//, ""); say(N.open ? "Anyone with this can join." : "Only people with the code or the link can join."); draw(); box.style.display = "flex"; mark(0); was = pads(); requestAnimationFrame(look); }
  // the press that closes it must not also do something in the game, so the game looks away a moment longer
  function close() { if (!open) return; open = false; box.style.display = "none"; shut = setTimeout(function () { N.inviting = false; }, 260); var c = el("c"); if (c) c.focus(); }
  N.invite = function () { if (N.state !== 2 || open) return; if (navigator.share && live()) native().then(function () { }, sheet); else sheet(); };

  function pads() {
    var s = { a: false, b: false, x: 0, y: 0 }, l = []; try { l = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { }
    for (var i = 0; i < l.length; i++) { var p = l[i]; if (!p || p.connected === false) continue; var d = function (n) { return p.mapping === "standard" && p.buttons[n] && p.buttons[n].pressed; }; s.a = s.a || !!(p.buttons[0] && p.buttons[0].pressed); s.b = s.b || !!(p.buttons[1] && p.buttons[1].pressed); var x = d(14) ? -1 : d(15) ? 1 : p.axes[0] || 0, y = d(12) ? -1 : d(13) ? 1 : p.axes[1] || 0; if (Math.abs(x) > 0.5 && Math.abs(x) >= Math.abs(y)) s.x = x > 0 ? 1 : -1; else if (Math.abs(y) > 0.5) s.y = y > 0 ? 1 : -1; } return s;
  }
  function move(x, y) {
    var from = keys[cur].getBoundingClientRect(), best = cur, least = 1e9; keys.forEach(function (k, i) { var r = k.getBoundingClientRect(), dx = r.left + r.width / 2 - from.left - from.width / 2, dy = r.top + r.height / 2 - from.top - from.height / 2, ahead = x ? dx * x : dy * y, aside = Math.abs(x ? dy : dx); if (ahead > 8 && !(x && aside > 8) && ahead + aside * 0.3 < least) { least = ahead + aside * 0.3; best = i; } }); mark(best);
  }
  function look() {
    if (!open) return; if (N.state !== 2) { close(); return; } var s = pads(), t = performance.now(); if (s.b && !was.b) { close(); return; } if (s.a && !was.a) keys[cur].click();
    if (s.x || s.y) { if (s.x !== was.x || s.y !== was.y || t > stepAt) { stepAt = t + (s.x !== was.x || s.y !== was.y ? 380 : 160); move(s.x, s.y); } } was = s; if (open) requestAnimationFrame(look);
  }
  addEventListener("keydown", function (e) { // before the game hears it
    if (!open) return; e.stopImmediatePropagation(); if (e.metaKey || e.ctrlKey) return; e.preventDefault(); var k = e.key; if (k === "Escape" || k === "Backspace") close(); else if (k === "Enter" || k === " ") { if (!e.repeat) keys[cur].click(); } else if (k === "ArrowLeft") move(-1, 0); else if (k === "ArrowRight" || k === "Tab") move(1, 0); else if (k === "ArrowUp") move(0, -1); else if (k === "ArrowDown") move(0, 1);
  }, true);
})(typeof window !== "undefined" ? window : globalThis);
