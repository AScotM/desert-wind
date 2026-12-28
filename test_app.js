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
  assert.equal(art.sandParticles(10,10).length,120);
  assert.equal(art.sandParticles(10000,10000).length,420);
  const a=art.sandParticles(1440,900), b=art.sandParticles(1440,900);
  assert.deepEqual(a,b);
  for (const p of a) {
    assert.ok(p.x>=-.13 && p.x<=1.12);
    assert.ok(p.y>=.49 && p.y<=1.04);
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
  assert.ok(p.x<.2 && p.x>-.2);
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
