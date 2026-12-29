/* SPDX-License-Identifier: GPL-3.0-or-later */
/*
 * Desert wind — original procedural Canvas 2D landscape.
 * The terrain is cached; multi-depth sand, saltation and rolling
 * dust sheets are animated. No network requests or image assets.
 */
"use strict";

const PALETTES = {
  dawn: {
    sky: ["#393b57", "#8d6474", "#e7a47c", "#f7cea0"],
    glow: "rgba(255, 197, 138, .48)", sun: "#fff2cc",
    halo: "rgba(255, 221, 175, .38)", dust: "#ffe0bb",
    haze: "rgba(241, 181, 143, .20)", star: false,
    dunes: [
      ["#c59b98", "#af8388", "#886575"],
      ["#d0a08a", "#b57f79", "#8b5e67"],
      ["#d8a080", "#bc806d", "#8c5a5d"],
      ["#dcaa83", "#b77e69", "#895652"],
      ["#d5a182", "#ab6b60", "#704649"],
      ["#c59176", "#9d6158", "#603d46"],
      ["#b17f71", "#805052", "#513641"],
    ],
  },
  gold: {
    sky: ["#28323f", "#77605c", "#d19160", "#f0c08c"],
    glow: "rgba(255, 187, 105, .52)", sun: "#fff1bd",
    halo: "rgba(255, 216, 145, .46)", dust: "#ffd7a0",
    haze: "rgba(238, 178, 116, .19)", star: false,
    dunes: [
      ["#bb917b", "#a57a66", "#8a6558"],
      ["#cf9b6e", "#b27f5d", "#935b45"],
      ["#dca363", "#bc784b", "#8a4c34"],
      ["#e0ad6c", "#bf7d46", "#8b4d34"],
      ["#d5a063", "#aa6b3f", "#70412e"],
      ["#c89154", "#956038", "#57352a"],
      ["#ac784d", "#7d4c35", "#452b29"],
    ],
  },
  twilight: {
    sky: ["#151d38", "#3b3e60", "#88677a", "#bb8985"],
    glow: "rgba(198, 155, 181, .28)", sun: "#e5d7cf",
    halo: "rgba(226, 205, 217, .21)", dust: "#d8bac2",
    haze: "rgba(181, 143, 166, .16)", star: true,
    dunes: [
      ["#8b7b91", "#70677e", "#59566f"],
      ["#a58a96", "#846f85", "#60566f"],
      ["#b08e92", "#8f6e7c", "#655165"],
      ["#b28e8f", "#856879", "#5a4b60"],
      ["#977984", "#6f576a", "#473e55"],
      ["#886c7a", "#5e4d63", "#3b334e"],
      ["#6e586b", "#4d4057", "#2c2840"],
    ],
  },
};

// Relative screen-space ridgelines (x, y). The deliberately asymmetric
// profiles overlap at different depths and create distinct dune crests.
const RIDGES = [
  {points: [[-.2,.55],[.02,.52],[.18,.48],[.34,.54],[.52,.51],[.67,.54],[.82,.48],[1.02,.53],[1.2,.51]], depth:.045, grain:20, seed:11},
  {points: [[-.2,.61],[.06,.57],[.24,.53],[.44,.59],[.62,.56],[.77,.54],[.97,.59],[1.2,.55]], depth:.062, grain:24, seed:22},
  {points: [[-.2,.68],[.01,.60],[.17,.54],[.29,.56],[.43,.64],[.58,.68],[.76,.63],[.94,.61],[1.2,.65]], depth:.10, grain:32, seed:33},
  {points: [[-.2,.79],[.04,.76],[.24,.72],[.43,.67],[.64,.58],[.76,.59],[.92,.66],[1.2,.71]], depth:.13, grain:38, seed:44},
  {points: [[-.2,.80],[.02,.72],[.18,.66],[.31,.68],[.48,.76],[.67,.86],[.86,.91],[1.2,.86]], depth:.17, grain:52, seed:55},
  {points: [[-.2,1.02],[.03,.96],[.26,.91],[.44,.84],[.65,.76],[.83,.72],[.99,.74],[1.2,.78]], depth:.21, grain:62, seed:66},
  {points: [[-.2,.96],[.03,.92],[.21,.88],[.38,.90],[.57,.96],[.76,1.03],[1.02,1.07],[1.2,1.01]], depth:.14, grain:66, seed:77},
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Repeatable pseudo-random numbers keep a landscape stable across resizes.
function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function spline(points, x) {
  if (x <= points[0][0]) return points[0][1];
  if (x >= points[points.length - 1][0]) return points[points.length - 1][1];
  let i = 0;
  while (points[i + 1][0] < x) i++;
  const a = points[i];
  const b = points[i + 1];
  const prev = points[Math.max(0, i - 1)];
  const next = points[Math.min(points.length - 1, i + 2)];
  const span = b[0] - a[0];
  const t = (x - a[0]) / span;
  const m0 = (b[1] - prev[1]) / (b[0] - prev[0]);
  const m1 = (next[1] - a[1]) / (next[0] - a[0]);
  const t2 = t*t, t3 = t2*t;
  return (2*t3 - 3*t2 + 1)*a[1] + (t3 - 2*t2 + t)*span*m0
       + (-2*t3 + 3*t2)*b[1] + (t3 - t2)*span*m1;
}

function crest(layer, x) {
  // Very small natural irregularity, not a repeating sawtooth outline.
  const wave = Math.sin(x * 31 + layer.seed) * .0014
             + Math.sin(x * 65 + layer.seed * .4) * .0005;
  return spline(layer.points, x) + wave;
}

function pixelRatio(actual, width = 1, height = 1) {
  // Avoid allocating an excessive canvas on high-DPI or very large displays.
  const preferred = clamp(Number.isFinite(actual) ? actual : 1, 1, 1.5);
  return Math.min(preferred, Math.sqrt(4000000 / Math.max(1, width*height)));
}

function sceneX(x, width, height) {
  // Portrait displays look through a narrower window onto the dunes, instead
  // of squeezing a whole wide landscape into a tall, mountain-like shape.
  const coverage = Math.min(1, width/(height*1.2));
  return .5 + (x/width-.5)*coverage;
}

function makeGrainTile() {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 192;
  const c = tile.getContext("2d");
  const data = c.createImageData(tile.width, tile.height);
  const rand = randomSource(1987);
  for (let i = 0; i < data.data.length; i += 4) {
    const tone = rand() > .5 ? 255 : 0;
    data.data[i] = data.data[i+1] = data.data[i+2] = tone;
    data.data[i+3] = Math.floor(rand() * 28);
  }
  c.putImageData(data, 0, 0);
  return tile;
}

function sky(ctx, width, height, margin, palette) {
  const left = -margin, right = width + margin;
  const grad = ctx.createLinearGradient(0, 0, 0, height * .64);
  grad.addColorStop(0, palette.sky[0]);
  grad.addColorStop(.49, palette.sky[1]);
  grad.addColorStop(.79, palette.sky[2]);
  grad.addColorStop(1, palette.sky[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(left, 0, right - left, height);

  const mobile = width / height < .8;
  const sx = width * (mobile ? .70 : .73);
  const sy = height * (palette.star ? .31 : .405);
  const radius = Math.min(width, height) * (palette.star ? .036 : .052);
  const glow = ctx.createRadialGradient(sx, sy, radius*.22, sx, sy, Math.max(width*.42, height*.42));
  glow.addColorStop(0, palette.glow);
  glow.addColorStop(.42, palette.halo);
  glow.addColorStop(1, "rgba(220,153,100,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(left, 0, right - left, height);

  // Thin, diffuse atmospheric bands toward the horizon.
  for (let i = 0; i < 7; i++) {
    const y = height * (.20 + i*.047);
    const haze = ctx.createRadialGradient(width*.70, y, 0, width*.70, y, width*.7);
    haze.addColorStop(0, palette.haze);
    haze.addColorStop(1, "rgba(220,160,130,0)");
    ctx.save();
    ctx.globalAlpha = .14 + i*.027;
    ctx.translate(0, y);
    ctx.scale(1, .045 + i*.005);
    ctx.translate(0, -y);
    ctx.fillStyle = haze;
    ctx.fillRect(left, y-width*.8, right-left, width*1.6);
    ctx.restore();
  }

  if (palette.star) {
    const rand = randomSource(3921);
    ctx.fillStyle = "#fff2df";
    for (let i = 0; i < 86; i++) {
      const x = rand()*width;
      const y = rand()*height*.35;
      ctx.globalAlpha = .10 + rand()*.32;
      ctx.beginPath();
      ctx.arc(x, y, .35 + rand()*.65, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  const halo = ctx.createRadialGradient(sx, sy, radius*.87, sx, sy, radius*2.7);
  halo.addColorStop(0, palette.halo);
  halo.addColorStop(1, "rgba(255,224,180,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(sx-radius*3, sy-radius*3, radius*6, radius*6);

  const disc = ctx.createRadialGradient(sx-radius*.30, sy-radius*.30, 0, sx, sy, radius);
  disc.addColorStop(0, palette.sun);
  disc.addColorStop(.77, palette.sun);
  disc.addColorStop(1, palette.star ? "#b9a7b2" : "#f1be83");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI*2);
  ctx.fill();
}

function trace(ctx, width, height, margin, layer, dy = 0, variation = 0, reverse = false, connect = false) {
  const left = -margin;
  const right = width + margin;
  const step = Math.max(2, Math.min(7, width / 180));
  const count = Math.ceil((right-left) / step);
  for (let i = 0; i <= count; i++) {
    const n = reverse ? count-i : i;
    const x = left + (right-left)*n/count;
    const nx = sceneX(x, width, height);
    const offset = dy + variation * Math.sin(nx*7.7 + layer.seed*.09 + dy*22)
                         * (.62 + .38*Math.cos(nx*2.2));
    const y = height * (crest(layer, nx) + offset);
    if (i === 0 && !connect) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function paintDune(ctx, width, height, margin, layer, colors, index, palette) {
  const [light, sand, shade] = colors;
  const xStart = -margin, xEnd = width + margin;
  // Dune body: an illuminated upper slope and a cooler, darker foot.
  ctx.beginPath();
  trace(ctx, width, height, margin, layer);
  ctx.lineTo(xEnd, height+2);
  ctx.lineTo(xStart, height+2);
  ctx.closePath();
  const surface = ctx.createLinearGradient(width*.79, height*.48, width*.18, height*1.06);
  surface.addColorStop(0, light);
  surface.addColorStop(.48, sand);
  surface.addColorStop(1, shade);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.save();
  ctx.clip();

  // Long, soft shadows across the leeward slope.
  const shadow = ctx.createLinearGradient(0, height*(.52 + index*.023), 0, height*(.74 + index*.042));
  shadow.addColorStop(0, shade);
  shadow.addColorStop(.65, sand);
  shadow.addColorStop(1, light);
  ctx.globalAlpha = .32 + index*.017;
  ctx.beginPath();
  trace(ctx, width, height, margin, layer);
  trace(ctx, width, height, margin, layer, layer.depth, layer.depth*.25, true, true);
  ctx.closePath();
  ctx.fillStyle = shadow;
  ctx.fill();
  ctx.globalAlpha = 1;

  const reflected = ctx.createRadialGradient(width*.77, height*.48, 0, width*.77, height*.48, Math.max(width, height)*.75);
  reflected.addColorStop(0, palette.glow);
  reflected.addColorStop(1, "rgba(240,190,130,0)");
  ctx.globalAlpha = index < 3 ? .20 : .13;
  ctx.fillStyle = reflected;
  ctx.fillRect(xStart, 0, xEnd-xStart, height);
  ctx.globalAlpha = 1;

  // Fine, perspective-compressed ripple lines follow the overall slopes.
  // They grow farther apart toward the foreground, like windblown sand.
  const rand = randomSource(layer.seed * 131);
  const count = layer.grain;
  for (let i = 0; i < count; i++) {
    const depth = .007 + Math.pow((i+1)/count, 1.5) * (.22 + index*.027);
    const variation = .0008 + depth*.024 + rand()*.0012;
    ctx.beginPath();
    trace(ctx, width, height, margin, layer, depth, variation);
    ctx.strokeStyle = i % 2 === 0 ? shade : light;
    ctx.lineWidth = .40 + (index*.06) + depth*.8;
    ctx.globalAlpha = (.035 + rand()*.075) * (index < 2 ? .54 : 1);
    ctx.stroke();
  }

  // A subtle windward crest catches the light.
  ctx.beginPath();
  trace(ctx, width, height, margin, layer, .0011, 0);
  ctx.strokeStyle = light;
  ctx.lineWidth = index > 2 ? 1.2 : .8;
  ctx.globalAlpha = .54;
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
}

function makeScene(width, height, dpr, margin, palette, grain) {
  const canvas = document.createElement("canvas");
  const sceneWidth = width + margin*2;
  canvas.width = Math.ceil(sceneWidth*dpr);
  canvas.height = Math.ceil(height*dpr);
  const ctx = canvas.getContext("2d", {alpha: false});
  ctx.setTransform(dpr, 0, 0, dpr, margin*dpr, 0);

  sky(ctx, width, height, margin, palette);
  for (let i = 0; i < RIDGES.length; i++) {
    paintDune(ctx, width, height, margin, RIDGES[i], palette.dunes[i], i, palette);
  }

  // Low-contrast haze over the far ridges blends the separate depths.
  const atmosphere = ctx.createLinearGradient(0, height*.41, 0, height*.72);
  atmosphere.addColorStop(0, "rgba(220,170,130,0)");
  atmosphere.addColorStop(.37, palette.haze);
  atmosphere.addColorStop(1, "rgba(220,170,130,0)");
  ctx.globalAlpha = .42;
  ctx.fillStyle = atmosphere;
  ctx.fillRect(-margin, height*.41, sceneWidth, height*.31);
  ctx.globalAlpha = 1;

  // A fine paper-like sand grain across sky and land; no image files.
  ctx.save();
  ctx.setTransform(1,0,0,1,0,0);
  ctx.globalAlpha = .45;
  ctx.fillStyle = ctx.createPattern(grain, "repeat");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  return canvas;
}

function sandParticles(width, height) {
  const rand = randomSource(72391);
  const count = clamp(Math.round(width * height / 530), 600, 3000);
  return Array.from({length: count}, () => ({
    x: rand() * 1.4 - .2,
    depth: Math.pow(rand(), .8),
    airborne: rand() < .18,
    phase: rand()*Math.PI*2,
    speed: .62 + rand()*.9,
    alpha: .2 + rand()*.7,
    length: .20 + Math.pow(rand(),1.7)*1.5,
    threshold: rand(),
  }));
}

function gustStrength(time, wind) {
  if (wind <= 0) return 0;
  const pulse = .94 + .24*Math.sin(time*.66) +
                .12*Math.sin(time*1.29 + .8) +
                .06*Math.sin(time*2.7 + 2.4);
  return wind * clamp(pulse, .56, 1.35);
}

function advanceParticle(p, dt, wind) {
  const depth = p.depth ?? .6;
  p.x += dt * (.035 + .47 * wind) * p.speed * wind * (.48 + depth*.95);
  if (p.x > 1.2) p.x = ((p.x + .2) % 1.4) - .2;
  return p;
}

function makeHorizon(width, height) {
  const count = 129;
  return Array.from({length:count}, (_, i) => {
    const x = sceneX(width*i/(count-1), width, height);
    return Math.min(...RIDGES.map(r => crest(r, x)));
  });
}

function horizonAt(horizon, x) {
  const position = clamp(x, 0, 1)*(horizon.length-1);
  const i = Math.floor(position);
  const j = Math.min(i+1, horizon.length-1);
  return horizon[i] + (horizon[j]-horizon[i])*(position-i);
}

function sandY(p, horizon, time, wind) {
  const ridge = horizonAt(horizon, p.x);
  const depth = p.depth;
  const wave = Math.sin(p.phase + p.x*15 + time*2.6);
  const eddy = Math.sin(p.x*11 - time*1.6 + depth*9);
  const hop = Math.abs(Math.sin(p.phase + time*(3.5 + depth*3)));
  if (p.airborne) {
    return ridge - (.015 + depth*.105)*wind +
           wave*(.004 + .013*wind);
  }
  return ridge + (.025 + depth*.56)*(1-ridge)/.52 +
         wave*(.002 + depth*.006) + eddy*.009*wind -
         hop*hop*(.003 + depth*.018)*wind;
}

function makeDustTexture(palette) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 80;
  const c = canvas.getContext("2d");
  const rand = randomSource(12217);
  for (let i=0; i<28; i++) {
    const x = 35 + rand()*186;
    const y = 31 + rand()*18;
    const rx = 22 + rand()*43, ry = 5 + rand()*15;
    c.save();
    c.translate(x,y);
    c.scale(rx,ry);
    const g = c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,palette.dust);
    g.addColorStop(.36,palette.dust);
    g.addColorStop(1,"rgba(255,230,200,0)");
    c.fillStyle = g;
    c.globalAlpha = .105 + rand()*.11;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }
  return canvas;
}

function dustStreams() {
  const rand = randomSource(12148);
  return Array.from({length:46}, (_,i) => ({
    x: rand()*2.2,
    depth: (i+.35)/46,
    speed: .24 + rand()*.25,
    length: .24 + rand()*.3,
    height: .6 + rand()*.8,
    phase: rand()*Math.PI*2,
    opacity: .35 + rand()*.65,
  }));
}

function drawDust(ctx, width, height, streams, texture, horizon, time, driftTime, wind, gust) {
  const opacity = Math.pow(wind, 1.25);
  for (const stream of streams) {
    const depth = stream.depth;
    const x = (stream.x + driftTime*stream.speed*(.5 + depth*1.2)) % 2.2 - .7;
    const base = horizonAt(horizon, x+.2);
    const swell = Math.sin(time*1.5 + stream.phase);
    const y = height*(base + depth*.52 - .025*wind + swell*.012*wind);
    const length = width*stream.length*(.70 + depth*.6 + wind*.3);
    const thickness = height*(.021 + depth*.09)*stream.height*(.65 + wind*.7);
    ctx.globalAlpha = (.18 + depth*.49)*stream.opacity*opacity*(.66 + .34*gust);
    ctx.drawImage(texture, x*width, y-thickness*.5, length, thickness);
  }
  ctx.globalAlpha = 1;
}

function drawSand(ctx, width, height, particles, time, driftTime, wind, palette, horizon, streams, texture, gust) {
  if (wind <= .001) return;
  ctx.save();
  drawDust(ctx,width,height,streams,texture,horizon,time,driftTime,wind,gust);

  const groups = Array.from({length:15}, () => []);
  const density = .12 + .88*wind;
  const scale = clamp(Math.min(width,height)/650,.65,1.45);
  for (const p of particles) {
    if (p.threshold > density) continue;
    const depth = p.airborne ? .12 + p.depth*.28 : p.depth;
    const x = p.x*width;
    const y = sandY(p,horizon,time,wind)*height;
    if (x < -65 || x > width+10 || y < 0 || y > height+10) continue;
    const turbulence = Math.sin(time*2.8 + p.phase + p.x*9);
    const length = (1.0 + depth*22)*p.length*(.24 + gust*1.32)*scale;
    const band = .82 + .18*Math.sin(p.x*14 - driftTime*3.1 + p.depth*25);
    const alpha = p.alpha*(.2 + depth*.67)*Math.pow(wind,.8)*band;
    const stroke = clamp(Math.floor(depth*3),0,2);
    const level = clamp(Math.floor(alpha*7),0,4);
    groups[stroke*5+level].push([x,y,length, length*(.055 + turbulence*.10)]);
  }

  ctx.lineCap = "round";
  ctx.strokeStyle = palette.dust;
  for (let i=0;i<groups.length;i++) {
    if (!groups[i].length) continue;
    ctx.globalAlpha = (.035 + (i%5)*.117)*Math.min(1,wind*2);
    ctx.lineWidth = (.55 + Math.floor(i/5)*.48)*scale;
    ctx.beginPath();
    for (const [x,y,length,lift] of groups[i]) {
      ctx.moveTo(x,y);
      ctx.lineTo(x+length,y-lift);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function startExperience() {
  const canvas = document.getElementById("landscape");
  const host = document.querySelector(".experience");
  const ctx = canvas.getContext("2d", {alpha:false});
  if (!ctx) {
    document.getElementById("fallback").hidden = false;
    document.getElementById("controls").hidden = true;
    return;
  }
  const windInput = document.getElementById("wind");
  const windValue = document.getElementById("wind-value");
  const pauseButton = document.getElementById("pause");
  const pauseLabel = document.getElementById("pause-label");
  const pauseIcon = document.getElementById("pause-icon");
  const fullButton = document.getElementById("fullscreen");
  const fullLabel = document.getElementById("fullscreen-label");
  const hideButton = document.getElementById("hide");
  const restoreButton = document.getElementById("restore");
  const lightButtons = [...document.querySelectorAll("[data-light]")];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const grain = makeGrainTile();

  const state = {
    width: 0, height: 0, dpr: 1, margin: 30,
    light: "gold", wind: Number(windInput.value)/100,
    paused: reduced.matches, immersive: false,
    time: 0, driftTime: 0, particles: [],
    horizon: [], streams: dustStreams(), dustTexture: makeDustTexture(PALETTES.gold),
    scene: null, previous: null, transition: 1,
    frame: 0, lastDraw: 0, resizeFrame: 0,
  };

  function updatePause() {
    pauseButton.setAttribute("aria-pressed", String(state.paused));
    pauseLabel.textContent = state.paused ? "Play" : "Pause";
    pauseIcon.classList.toggle("play", state.paused);
  }

  function paint() {
    if (!state.scene) return;
    const {width:w, height:h, dpr, margin} = state;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const pan = Math.sin(state.driftTime*.065)*9;
    const sceneWidth = w+margin*2;
    const draw = scene => ctx.drawImage(scene, -margin+pan, 0, sceneWidth, h);
    ctx.globalAlpha = 1;
    if (state.previous && state.transition < 1) {
      draw(state.previous);
      ctx.globalAlpha = state.transition;
      draw(state.scene);
      ctx.globalAlpha = 1;
    } else {
      draw(state.scene);
    }
    drawSand(ctx, w, h, state.particles, state.time, state.driftTime, state.wind,
      PALETTES[state.light], state.horizon, state.streams, state.dustTexture,
      gustStrength(state.time,state.wind));
  }

  function frame(now) {
    state.frame = 0;
    if (state.paused || document.hidden || (state.wind === 0 && state.transition >= 1)) return;
    const delta = now-state.lastDraw;
    if (!state.lastDraw || delta >= 1000/30 - 1) {
      const dt = state.lastDraw ? clamp(delta/1000, 0, .08) : 0;
      state.lastDraw = now;
      state.time += dt;
      const gust = gustStrength(state.time,state.wind);
      state.driftTime += dt * gust;
      state.transition = Math.min(1, state.transition + dt*1.3);
      if (state.transition === 1) state.previous = null;
      for (const p of state.particles) advanceParticle(p, dt, gust);
      paint();
    }
    if (state.wind > 0 || state.transition < 1) state.frame = requestAnimationFrame(frame);
  }

  function resume() {
    if (!state.frame && !state.paused && !document.hidden && (state.wind > 0 || state.transition < 1)) {
      state.lastDraw = 0;
      state.frame = requestAnimationFrame(frame);
    }
  }

  function stop() {
    if (state.frame) cancelAnimationFrame(state.frame);
    state.frame = 0;
  }

  function resize() {
    state.resizeFrame = 0;
    const box = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    const dpr = pixelRatio(window.devicePixelRatio,width,height);
    if (width === state.width && height === state.height && dpr === state.dpr && state.scene) return;
    state.width = width;
    state.height = height;
    state.dpr = dpr;
    state.margin = Math.max(22, Math.min(40, width*.08));
    canvas.width = Math.round(width*dpr);
    canvas.height = Math.round(height*dpr);
    state.particles = sandParticles(width,height);
    state.horizon = makeHorizon(width,height);
    state.scene = makeScene(width,height,dpr,state.margin,PALETTES[state.light],grain);
    state.previous = null;
    state.transition = 1;
    paint();
  }

  function requestResize() {
    if (!state.resizeFrame) state.resizeFrame = requestAnimationFrame(resize);
  }

  function selectLight(name) {
    if (!(name in PALETTES) || name === state.light) return;
    state.light = name;
    state.dustTexture = makeDustTexture(PALETTES[name]);
    canvas.setAttribute("aria-label", (name === "twilight" ? "Moonlit" : "Sunlit") + " desert dunes with sand drifting in the wind");
    for (const b of lightButtons) b.setAttribute("aria-pressed", String(b.dataset.light === name));
    state.previous = state.paused || reduced.matches ? null : state.scene;
    state.transition = state.previous ? 0 : 1;
    state.scene = makeScene(state.width,state.height,state.dpr,state.margin,PALETTES[name],grain);
    paint();
    resume();
  }

  function togglePause() {
    state.paused = !state.paused;
    updatePause();
    if (state.paused) {
      stop();
      state.previous = null;
      state.transition = 1;
      paint();
    } else resume();
  }

  function toggleInterface() {
    state.immersive = !state.immersive;
    host.classList.toggle("immersive", state.immersive);
    hideButton.setAttribute("aria-pressed", String(state.immersive));
    restoreButton.hidden = !state.immersive;
    if (state.immersive) restoreButton.focus();
    else hideButton.focus();
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await host.requestFullscreen();
    } catch (error) {
      fullLabel.textContent = "Unavailable";
      fullButton.title = "Fullscreen is not available in this browser context";
    }
  }

  windInput.addEventListener("input", () => {
    state.wind = Number(windInput.value)/100;
    windValue.value = windInput.value + "%";
    windInput.style.setProperty("--wind-fill", windInput.value + "%");
    paint();
    if (state.wind === 0 && state.transition >= 1) stop(); else resume();
  });
  for (const button of lightButtons) button.addEventListener("click", () => selectLight(button.dataset.light));
  pauseButton.addEventListener("click", togglePause);
  hideButton.addEventListener("click", toggleInterface);
  restoreButton.addEventListener("click", toggleInterface);
  fullButton.hidden = !document.fullscreenEnabled || !host.requestFullscreen;
  fullButton.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    fullButton.setAttribute("aria-pressed", String(active));
    fullLabel.textContent = active ? "Exit fullscreen" : "Fullscreen";
    requestResize();
  });
  window.addEventListener("resize", requestResize);
  document.addEventListener("visibilitychange", () => document.hidden ? stop() : resume());
  reduced.addEventListener("change", e => {
    if (e.matches && !state.paused) {
      state.paused = true;
      state.previous = null;
      state.transition = 1;
      stop();
      paint();
      updatePause();
    }
  });
  document.addEventListener("keydown", e => {
    if ((e.target instanceof Element && e.target.closest("button, input, select, textarea")) || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.code === "Space") {
      e.preventDefault();
      togglePause();
    } else if (e.key.toLowerCase() === "h") {
      toggleInterface();
    } else if (e.key.toLowerCase() === "f" && !fullButton.hidden) {
      toggleFullscreen();
    }
  });
  updatePause();
  resize();
  resume();
}

// Browser script; Node can import pure numerical helpers for offline tests.
if (typeof document !== "undefined") startExperience();
if (typeof module !== "undefined" && module.exports) {
  module.exports = {clamp, randomSource, spline, crest, pixelRatio, sceneX,
                    sandParticles, advanceParticle, gustStrength, makeHorizon, horizonAt, sandY,
                    dustStreams, makeDustTexture, drawSand, makeScene, makeGrainTile, RIDGES, PALETTES};
}
