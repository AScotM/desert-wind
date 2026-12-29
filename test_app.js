/* SPDX-License-Identifier: GPL-3.0-or-later */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const art = require("./app.js");

test("random sequence is deterministic and bounded", () => {
  const a = art.randomSource(42), b = art.randomSource(42);
  for (let i=0; i<200; i++) {
    const value = a();
    assert.equal(value,b());
    assert.ok(value >= 0 && value < 1);
  }
});

test("dune splines interpolate their anchors", () => {
  for (const ridge of art.RIDGES) {
    for (const [x,y] of ridge.points)
      assert.ok(Math.abs(art.spline(ridge.points,x)-y)<1e-10);
    for (let x=-.15; x<=1.15; x+=.01)
      assert.ok(Number.isFinite(art.crest(ridge,x)));
  }
});

test("portrait layout crops rather than compressing the landscape", () => {
  assert.equal(art.sceneX(0,1440,900),0);
  assert.equal(art.sceneX(1440,1440,900),1);
  assert.ok(art.sceneX(0,390,844)>0);
  assert.ok(art.sceneX(390,390,844)<1);
  assert.equal(art.sceneX(195,390,844),.5);
});

test("particle count and bounds are controlled", () => {
  assert.equal(art.sandParticles(10,10).length,600);
  assert.equal(art.sandParticles(10000,10000).length,3000);
  const a=art.sandParticles(1440,900), b=art.sandParticles(1440,900);
  assert.deepEqual(a,b);
  for (const p of a) {
    assert.ok(p.x>=-.2 && p.x<=1.2);
    assert.ok(p.depth>=0 && p.depth<=1);
    assert.ok(p.threshold>=0 && p.threshold<=1);
  }
});

test("particles are still in calm air and advance as wind increases", () => {
  const calm={x:0,speed:1}, breeze={x:0,speed:1}, gust={x:0,speed:1};
  art.advanceParticle(calm,1,0);
  art.advanceParticle(breeze,1,.35);
  art.advanceParticle(gust,1,1);
  assert.equal(calm.x,0);
  assert.ok(gust.x>breeze.x && breeze.x>0);
});

test("particles wrap around instead of leaving the scene", () => {
  const p={x:1.149,speed:1};
  art.advanceParticle(p,1,1);
  assert.ok(p.x<.4 && p.x>=-.2);
});

test("canvas pixel ratio is bounded on large and high-DPI displays", () => {
  assert.equal(art.pixelRatio(2,1440,900),1.5);
  assert.equal(art.pixelRatio(1,390,844),1);
  const ratio=art.pixelRatio(3,4000,3000);
  assert.ok(4000*3000*ratio*ratio<=4000000.1);
  assert.ok(Number.isFinite(art.pixelRatio(NaN)));
});

test("every palette contains colors for each dune", () => {
  for (const palette of Object.values(art.PALETTES)) {
    assert.equal(palette.dunes.length,art.RIDGES.length);
    assert.equal(palette.sky.length,4);
    for (const colors of palette.dunes) assert.equal(colors.length,3);
  }
});

test("gusts fluctuate continuously but vanish in calm air", () => {
  const values = [];
  for (let t=0;t<45;t+=.1) {
    assert.equal(art.gustStrength(t,0),0);
    const v=art.gustStrength(t,.8);
    assert.ok(v>=.8*.56 && v<=.8*1.35);
    values.push(v);
  }
  assert.ok(Math.max(...values)-Math.min(...values)>.3);
});

test("sand drifts significantly faster at storm strength", () => {
  const calm={x:0,depth:1,speed:1};
  const storm={...calm};
  const breeze={...calm};
  art.advanceParticle(calm,.5,0);
  art.advanceParticle(storm,.5,1);
  art.advanceParticle(breeze,.5,.35);
  assert.equal(calm.x,0);
  assert.ok(storm.x>.3);
  assert.ok(storm.x>breeze.x*4);
});

test("both portrait and landscape sand follow the desert horizon", () => {
  for (const [w,h] of [[1440,900],[390,844],[320,680]]) {
    const horizon=art.makeHorizon(w,h);
    assert.equal(horizon.length,129);
    for (const p of art.sandParticles(w,h)) {
      const y=art.sandY(p,horizon,7,.8);
      assert.ok(Number.isFinite(y) && y>.25 && y<1.2);
    }
    assert.equal(art.horizonAt(horizon,-1),horizon[0]);
    assert.equal(art.horizonAt(horizon,2),horizon.at(-1));
  }
});

test("dust sheets have reproducible multi-depth motion parameters", () => {
  const a=art.dustStreams(), b=art.dustStreams();
  assert.equal(a.length,46);
  assert.deepEqual(a,b);
  for (const s of a) {
    assert.ok(s.depth>0 && s.depth<1);
    assert.ok(s.speed>0 && s.length>0 && s.opacity>0);
  }
});
