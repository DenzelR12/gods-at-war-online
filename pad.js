// A controller on the screen, laid out like a PlayStation pad: two sticks, the four face buttons, the arrows,
// L1 L2 R1 R2, Create and Options. The game sees it as one more controller, so it needs nothing new from the game.
// It also reads a DualSense or DualShock that a browser reports in its own order, and puts its buttons where the game expects them.
(function () {
  if (!navigator.getGamepads) return;
  var own = navigator.getGamepads.bind(navigator);

  // Buttons in the order browsers use for a "standard" controller, which is the order the game reads.
  var CROSS = 0, CIRCLE = 1, SQUARE = 2, TRIANGLE = 3, L1 = 4, R1 = 5, L2 = 6, R2 = 7, CREATE = 8, OPTIONS = 9, L3 = 10, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15, PS = 16;
  function button(v) { return { pressed: v > 0.5, touched: v > 0, value: v }; }

  // A PlayStation controller that a browser does not put in the standard order (Firefox on a Mac does this).
  // There it reports Square, Cross, Circle, Triangle first, the triggers also as axes 3 and 4, the right stick up and down as axis 5, and the arrows as one dial on axis 9.
  function fromPlayStation(p) {
    var b = p.buttons, x = p.axes, get = function (n) { return b[n] ? (b[n].pressed ? Math.max(0.6, b[n].value) : b[n].value) : 0; };
    var v = [get(1), get(2), get(0), get(3), get(4), get(5), get(6), get(7), get(8), get(9), get(10), get(11), 0, 0, 0, 0, get(12)];
    if (x.length > 4 && !b[6]) { v[L2] = (x[3] + 1) / 2; v[R2] = (x[4] + 1) / 2; }
    if (x.length > 9 && x[9] !== 0 && Math.abs(x[9]) <= 1.01) {
      var d = Math.round((x[9] + 1) * 3.5); // 0 is up, then clockwise in eighths
      if (d === 7 || d < 2) v[UP] = 1; if (d > 0 && d < 4) v[RIGHT] = 1; if (d > 2 && d < 6) v[DOWN] = 1; if (d > 4) v[LEFT] = 1;
    }
    return { id: p.id + " (set in order)", index: p.index, connected: true, mapping: "standard", timestamp: p.timestamp,
      buttons: v.map(button), axes: [x[0] || 0, x[1] || 0, x[2] || 0, x.length > 5 ? x[5] : (x[3] || 0)] };
  }
  // Sony pads call themselves "Wireless Controller" in some browsers, and so do Xbox pads, so that name only counts without an Xbox sign.
  function isPlayStation(id) { return /054c|dualsense|dualshock|playstation/i.test(id) || (/^wireless controller/i.test(id) && !/xbox|045e/i.test(id)); }

  // The controller on the screen.
  var held = [], axes = [0, 0, 0, 0], screenPad = null, on = false;
  for (var i = 0; i <= PS; i++) held[i] = 0;
  function snapshot(index) {
    return { id: "Screen controller (STANDARD GAMEPAD)", index: index, connected: true, mapping: "standard", timestamp: performance.now(),
      buttons: held.map(button), axes: axes.slice() };
  }

  navigator.getGamepads = function () {
    var list = [], got = own() || [];
    for (var i = 0; i < got.length; i++) {
      var p = got[i];
      list.push(p && p.connected !== false && p.mapping !== "standard" && isPlayStation(p.id) && p.buttons.length >= 13 ? fromPlayStation(p) : p);
    }
    if (on) list.push(snapshot(list.length));
    return list;
  };

  // Which kind of controller the player is using right now, so the game can show the right button names.
  // window.gawPadKind() gives "playstation", "xbox", "nintendo" or "" (none yet, or a kind it can't tell), and
  // a "gawpadkind" event goes out on window whenever it changes. The pad on the screen counts as a PlayStation pad.
  var kind = "", marks = {};
  function kindOf(p) {
    var id = p.id || "";
    if (/045e|xbox|xinput/i.test(id)) return "xbox";
    if (/^Screen controller/.test(id) || isPlayStation(id)) return "playstation";
    if (/057e|nintendo|pro controller|joy-con/i.test(id)) return "nintendo";
    return "";
  }
  function watch() {
    var l = []; try { l = navigator.getGamepads(); } catch (e) { }
    for (var i = 0; i < l.length; i++) {
      var p = l[i]; if (!p || p.connected === false) continue; var busy = false, k;
      for (k = 0; k < p.buttons.length; k++) if (p.buttons[k].pressed || p.buttons[k].value > 0.3) busy = true;
      for (k = 0; k < p.axes.length && k < 4; k++) if (Math.abs(p.axes[k]) > 0.3) busy = true;
      if (!busy) continue;
      var now = kindOf(p);
      if (now !== kind) { kind = now; try { dispatchEvent(new CustomEvent("gawpadkind", { detail: kind })); } catch (e) { } }
      break;
    }
    requestAnimationFrame(watch);
  }
  window.gawPadKind = function () { return kind; };
  if (window.requestAnimationFrame) requestAnimationFrame(watch);

  var finger = navigator.maxTouchPoints > 0 && matchMedia("(pointer:coarse)").matches;
  if (!finger) return;

  var css = document.createElement("style");
  css.textContent =
    "#pad{position:fixed;inset:0;z-index:4;pointer-events:none;display:none;--k:min(1vw,1.6vh);font:700 calc(var(--k)*2.2) system-ui,sans-serif;color:#ffffffd9}" +
    "#pad.show{display:block}#pad.off>*:not(#padswap){display:none}" +
    "#pad .b{position:absolute;display:flex;align-items:center;justify-content:center;box-sizing:border-box;border:1.5px solid #ffffff59;background:#ffffff1a;backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);pointer-events:auto;text-shadow:0 1px 3px #000a}" +
    "#pad .b.on{background:#ffffff59;border-color:#ffffffb3}" +
    "#pad .face{width:calc(var(--k)*8);height:calc(var(--k)*8);border-radius:50%;font-size:calc(var(--k)*4)}" +
    "#pad .arrow{width:calc(var(--k)*7);height:calc(var(--k)*7);border-radius:calc(var(--k)*1.4);font-size:calc(var(--k)*3)}" +
    "#pad .top{width:calc(var(--k)*13);height:calc(var(--k)*6.5);border-radius:calc(var(--k)*2)}" +
    "#pad .small{width:calc(var(--k)*9);height:calc(var(--k)*4.5);border-radius:calc(var(--k)*2.3);font-size:calc(var(--k)*1.8)}" +
    "#pad .stick{width:calc(var(--k)*20);height:calc(var(--k)*20);border-radius:50%}" +
    "#pad .knob{width:45%;height:45%;border-radius:50%;background:#ffffff40;border:1.5px solid #ffffff80;pointer-events:none;font-size:calc(var(--k)*1.8)}" +
    "#pad .stick.on .knob{background:#ffffff73}" +
    "#padswap{position:absolute;left:50%;top:calc(var(--k)*2 + env(safe-area-inset-top));transform:translateX(-50%);padding:0 calc(var(--k)*2);height:calc(var(--k)*4.5);border-radius:calc(var(--k)*2.3);font-size:calc(var(--k)*1.8)}";
  document.head.appendChild(css);

  // [label, button, class, where]. Where is left or right, then top or bottom, in units of --k from that edge.
  var S = "env(safe-area-inset-";
  function at(side, x, tb, y) { return side + ":calc(var(--k)*" + x + " + " + S + side + "));" + tb + ":calc(var(--k)*" + y + " + " + S + tb + "))"; }
  var parts = [
    ["L2", L2, "top", at("left", 3, "top", 3)], ["L1", L1, "top", at("left", 3, "top", 11)],
    ["R2", R2, "top", at("right", 3, "top", 3)], ["R1", R1, "top", at("right", 3, "top", 11)],
    ["Create", CREATE, "small", at("left", 19, "top", 4)], ["Options", OPTIONS, "small", at("right", 19, "top", 4)],
    ["\u25B2", UP, "arrow", at("left", 14, "bottom", 36)], ["\u25BC", DOWN, "arrow", at("left", 14, "bottom", 22)],
    ["\u25C0", LEFT, "arrow", at("left", 7, "bottom", 29)], ["\u25B6", RIGHT, "arrow", at("left", 21, "bottom", 29)],
    ["\u25B3", TRIANGLE, "face", at("right", 13, "bottom", 36)], ["\u2715", CROSS, "face", at("right", 13, "bottom", 20)],
    ["\u25A1", SQUARE, "face", at("right", 21, "bottom", 28)], ["\u25CB", CIRCLE, "face", at("right", 5, "bottom", 28)]
  ];
  var pad = document.createElement("div"), html = "";
  pad.id = "pad";
  parts.forEach(function (p) { html += '<div class="b ' + p[2] + '" data-b="' + p[1] + '" style="' + p[3] + '">' + p[0] + "</div>"; });
  html += '<div class="b stick" data-s="0" style="' + at("left", 26, "bottom", 3) + '"><div class="b knob">L3</div></div>';
  html += '<div class="b stick" data-s="1" style="' + at("right", 26, "bottom", 3) + '"><div class="b knob">R3</div></div>';
  html += '<div class="b" id="padswap">Use touch</div>';
  pad.innerHTML = html;

  var saved = "";
  try { saved = localStorage.getItem("gawPad") || ""; } catch (e) {}
  function setOn(v) {
    on = v; pad.classList.toggle("off", !v); pad.querySelector("#padswap").textContent = v ? "Use touch" : "Use controller";
    if (!v) { for (var i = 0; i <= PS; i++) held[i] = 0; axes = [0, 0, 0, 0]; }
    try { localStorage.setItem("gawPad", v ? "on" : "off"); } catch (e) {}
  }

  // The pad shows once the game has taken the loading page away.
  function ready() { if (document.getElementById("load")) return setTimeout(ready, 500); document.body.appendChild(pad); pad.classList.add("show"); setOn(saved !== "off"); }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", ready); else ready();

  // Which finger holds what. A stick remembers its middle and size; a quick tap on a stick clicks it (L3 or R3).
  var hold = {};
  function press(n, v) { held[n] = v; var el = pad.querySelector('[data-b="' + n + '"]'); if (el) el.classList.toggle("on", v > 0); }
  function aim(h, t) {
    var dx = (t.clientX - h.cx) / h.r, dy = (t.clientY - h.cy) / h.r, len = Math.sqrt(dx * dx + dy * dy);
    if (len > 1) { dx /= len; dy /= len; }
    h.far = Math.max(h.far, Math.min(len, 1));
    axes[h.s * 2] = dx; axes[h.s * 2 + 1] = dy;
    h.knob.style.transform = "translate(" + dx * h.r * 0.55 + "px," + dy * h.r * 0.55 + "px)";
  }
  function start(t) {
    var el = t.target && t.target.closest ? t.target.closest("#pad [data-b],#pad [data-s],#padswap") : null;
    if (!el) return;
    if (el.id === "padswap") { setOn(!on); return; }
    if (!on) return;
    if (el.hasAttribute("data-b")) { hold[t.identifier] = { b: +el.getAttribute("data-b") }; press(+el.getAttribute("data-b"), 1); return; }
    var r = el.getBoundingClientRect(), h = { s: +el.getAttribute("data-s"), el: el, knob: el.firstChild, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2, far: 0, when: performance.now() };
    hold[t.identifier] = h; el.classList.add("on"); aim(h, t);
  }
  function end(t) {
    var h = hold[t.identifier]; if (!h) return; delete hold[t.identifier];
    if (h.b !== undefined) { for (var k in hold) if (hold[k].b === h.b) return; press(h.b, 0); return; }
    axes[h.s * 2] = 0; axes[h.s * 2 + 1] = 0; h.knob.style.transform = ""; h.el.classList.remove("on");
    if (h.far < 0.25 && performance.now() - h.when < 220) { var n = h.s ? R3 : L3; press(n, 1); setTimeout(function () { press(n, 0); }, 120); }
  }

  // While the pad is in use, every finger belongs to it, so the game's own touch controls get nothing.
  // "Use touch" hands the screen back to the game. These listeners come before the game's own, so they are asked first.
  function see(e) {
    if (!pad.parentNode || (e.target && e.target.closest && e.target.closest("#party"))) return;
    var c = e.changedTouches, i, mine = false;
    for (i = 0; i < c.length; i++) {
      if (e.type === "touchstart") { start(c[i]); if (c[i].target && c[i].target.closest && c[i].target.closest("#padswap")) mine = true; }
      else if (e.type === "touchmove") { var h = hold[c[i].identifier]; if (h && h.s !== undefined) aim(h, c[i]); }
      else end(c[i]);
    }
    if (on || mine) { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); }
  }
  ["touchstart", "touchmove", "touchend", "touchcancel"].forEach(function (n) { addEventListener(n, see, { capture: true, passive: false }); });
  addEventListener("blur", function () { for (var k in hold) end({ identifier: k }); });
})();
