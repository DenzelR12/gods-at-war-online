// The loading picture as a real place: the street is a box of walls, road and sky with its own depth, the gods stand in it at their own distances,
// and the eye moves. What lies behind slides and turns against what stands in front, like looking through a window.
// It runs in a worker, so it keeps moving while the page is busy starting the game.
"use strict";
var VERT = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
var FRAG = [
"precision highp float;varying vec2 v;uniform sampler2D cover,street,layers,round,clash;uniform vec2 fit,shift;uniform vec3 eye;uniform float t;",
"const vec2 van=vec2(.6885,.2817);const float high=.5583;", // where the street ends in the picture; height over width
"const float ZC=1.95;", // this distance stays put on the glass: the two giants
"const float L=1.90,R=.93,F=.157,Z=15.;", // left wall, right wall, road, sky
"vec2 pic(vec3 w){return van+vec2(w.x,w.y/high)/w.z;}", // a place in the street -> where the painter saw it
"vec2 fold(vec2 u){return vec2(1.-abs(1.-abs(u.x)),u.y>1.?2.-u.y:max(u.y,.001));}",
"vec3 dir;vec3 c;",
"void god(float z,vec4 box,vec3 pick,float fat){", // someone standing at that distance, rounder than a cut-out
" vec3 w=eye+dir*(z-eye.z);vec2 u=pic(w);if(u.x<box.x||u.x>box.z||u.y<box.y||u.y>box.w)return;",
" for(int i=0;i<3;i++){float b=texture2D(round,clamp(u,0.,1.)).r;w=eye+dir*(z-fat*b-eye.z);vec2 n=van+vec2(w.x,w.y/high)/(z-fat*b);u=mix(u,n,.8);}",
" float a=dot(texture2D(layers,u).rgb,pick);c=mix(c,texture2D(cover,u).rgb,smoothstep(.25,.8,a));}",
"float under(vec3 w,vec2 at,vec2 r){vec2 d=(w.xz-at)/r;return 1.-.55*exp(-dot(d,d));}", // the shade someone throws on the road
"void main(){",
" vec2 u=(v-.5)*fit+.5+shift;vec2 q=(u-van)*vec2(1.,high);dir=vec3(q*ZC,ZC)-eye;dir/=dir.z;", // from the eye through this spot of the glass
" float zl=dir.x<0.?(-L-eye.x)/dir.x:1e4,zr=dir.x>0.?(R-eye.x)/dir.x:1e4,zf=dir.y<0.?(-F-eye.y)/dir.y:1e4;",
" float d=min(min(zl,zr),min(zf,Z-eye.z));vec3 w=eye+dir*d;c=texture2D(street,fold(pic(w))).rgb;",
" if(zf<=d+.001){c*=under(w,vec2(-.18,1.80),vec2(.24,.16));c*=under(w,vec2(.24,2.12),vec2(.22,.16));c*=under(w,vec2(-.70,2.45),vec2(.20,.2));c*=under(w,vec2(-.52,1.72),vec2(.11,.08));}",
" god(3.1,vec4(.485,.655,.625,.97),vec3(1.,0.,0.),.10);",
" god(2.55,vec4(.358,.170,.508,.465),vec3(1.,0.,0.),.16);",
" god(2.45,vec4(.765,.610,.965,.975),vec3(0.,1.,0.),.10);",
" vec3 b=eye+dir*(2.0-eye.z);vec2 k=(pic(b)-vec2(.6911,.4543))*vec2(1920./440.,1072./440.)+.5;",
" if(k.x>0.&&k.x<1.&&k.y>0.&&k.y<1.)c+=texture2D(clash,k).rgb*vec3(1.,.93,.72)*(1.+.10*sin(t*7.)*sin(t*3.1));",
" god(2.12,vec4(.690,.140,.967,.662),vec3(0.,0.,1.),.17);",
" god(1.86,vec4(.468,.115,.697,.642),vec3(0.,1.,0.),.17);",
" god(1.70,vec4(.362,.110,.480,.228),vec3(0.,0.,1.),.08);",
" god(1.62,vec4(.843,.001,.9985,.160),vec3(1.,0.,0.),.10);",
" c*=1.-.5*dot(v-.5,v-.5);gl_FragColor=vec4(c,1.);}"].join("\n");
var gl, U = {}, aim = [0, 0], look = [0, 0], size = [1280, 720], held = 0, calm = false, began = 0, last = 0, over = false;
function fail(e) { over = true; postMessage({ no: String(e) }); }
function shader(kind, src) { var s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function picture(name, at) {
  return fetch(name).then(function (r) { if (!r.ok) throw new Error(name); return r.blob(); }).then(function (b) { return createImageBitmap(b, { imageOrientation: "flipY", colorSpaceConversion: "none", premultiplyAlpha: "none" }); }).then(function (i) {
    gl.activeTexture(gl.TEXTURE0 + at); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, i); i.close();
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
  });
}
function draw(now) {
  if (over) return; next(); if (now - last < 31) return; // thirty a second is plenty, and leaves the machine to the game
  var dt = Math.min(.1, (now - last) / 1000); last = now; if (!began) began = now; var t = (now - began) / 1000;
  var idle = Math.min(1, Math.max(0, 1 - Math.max(0, held - t))); // left alone, the eye wanders by itself
  var x = calm ? 0 : Math.sin(t * .55) * .8, y = calm ? 0 : Math.sin(t * .37 + 1) * .5, k = 1 - Math.exp(-dt * 4);
  if (calm) idle = 0; look[0] += (aim[0] * (1 - idle) + x * idle - look[0]) * k; look[1] += (aim[1] * (1 - idle) + y * idle - look[1]) * k;
  var w = size[0], h = size[1], pic = 1920 / 1072, scr = w / h, fx = Math.min(1, scr / pic), fy = Math.min(1, pic / scr), z = .92; // a little closer, so there is room to look around
  gl.viewport(0, 0, w, h); gl.uniform2f(U.fit, fx * z, fy * z); gl.uniform2f(U.shift, (1 - fx) * .36, (1 - fy) * .3 + .004);
  gl.uniform3f(U.eye, look[0] * .27, look[1] * .085, (1 - Math.abs(look[0])) * .10 - .05); gl.uniform1f(U.t, t); gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (!draw.told) { draw.told = true; postMessage({ on: true }); }
}
function next() { if (self.requestAnimationFrame) requestAnimationFrame(draw); else setTimeout(function () { draw(performance.now()); }, 33); }
onmessage = function (e) {
  var m = e.data; if (m.size) { size = m.size; if (gl) { gl.canvas.width = size[0]; gl.canvas.height = size[1]; } }
  if (m.aim) { aim = m.aim; held = (began ? (performance.now() - began) / 1000 : 0) + 3; }
  if (!m.canvas) return; calm = !!m.calm; // whoever asked their device for less movement gets it only when they move themselves
  try {
    m.canvas.width = size[0]; m.canvas.height = size[1]; gl = m.canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" }); if (!gl) throw new Error("no webgl");
    var p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); var at = gl.getAttribLocation(p, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); ["fit", "shift", "eye", "t"].forEach(function (n) { U[n] = gl.getUniformLocation(p, n); }); ["cover", "street", "layers", "round", "clash"].forEach(function (n, i) { gl.uniform1i(gl.getUniformLocation(p, n), i); });
    Promise.all([picture("cover.jpg", 0), picture("street.jpg", 1), picture("layers.png", 2), picture("round.jpg", 3), picture("clash.jpg", 4)]).then(next).catch(fail);
  } catch (x) { fail(x); }
};
