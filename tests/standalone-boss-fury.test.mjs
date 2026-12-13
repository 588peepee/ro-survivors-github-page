import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  activateBossFury, BOSS_FURY_MULTIPLIER, captureBossFury, restoreBossFury,
  FURY_SECONDS, limitFuryDamage, inFuryBurst,
} from "../ro-survivors-frontend-2026-12-02/standalone-boss-fury.js";

const stage = tier => ({itemTier:()=>tier, time:540, script:{}});
const boss = (kind="mini") => ({def:Object.freeze({boss:kind}), hp:1000, maxHp:1000, damage:91, speedMult:1.2});

test("lethal and multi-hit damage stops at 50% once per T4+ mini or MVP", () => {
  assert.equal(BOSS_FURY_MULTIPLIER, 2);
  assert.equal(FURY_SECONDS, .6);
  for (const tier of [4,5]) for (const kind of ["mini","mvp"]) {
    const game=stage(tier), enemy=boss(kind);
    enemy.hp=501;
    assert.equal(activateBossFury(game,enemy),false);
    assert.equal(limitFuryDamage(game,enemy,1e7),1);
    enemy.hp-=limitFuryDamage(game,enemy,1e7);
    assert.ok(activateBossFury(game,enemy));
    assert.deepEqual([enemy.damage,enemy.speedMult,enemy.hp,enemy.maxHp],[182,2.4,500,1000]);
    game.time+=.599;
    assert.equal(limitFuryDamage(game,enemy,1e7),0);
    game.time+=.001;
    assert.equal(limitFuryDamage(game,enemy,101),101);
    for (const value of [500,850,450,5]) {
      enemy.hp=value;
      assert.equal(activateBossFury(game,enemy),false);
      assert.equal(enemy.damage,182);
      assert.equal(enemy.speedMult,2.4);
    }
  }
});

test("poison stacks share one damage budget, including odd maximum HP", () => {
  const game=stage(4), enemy={...boss(),maxHp:1001};
  assert.equal(limitFuryDamage(game,enemy,300),300);
  assert.equal(limitFuryDamage(game,enemy,300,300),200);
  assert.equal(limitFuryDamage(game,enemy,1,500),0);
});

test("ordinary mobs, lower tiers and special modes keep their existing rules", () => {
  for (const game of [stage(1),stage(2),stage(3),{...stage(4),isStory:true},
    {...stage(4),endless:{}},{...stage(4),script:{arena:{}}}]) {
    const enemy=boss();
    assert.equal(limitFuryDamage(game,enemy,2500),2500);
    enemy.hp=150;
    assert.equal(activateBossFury(game,enemy),false);
    assert.equal(restoreBossFury(game,enemy,{tierFury:true,furyLeft:.6}),0);
    assert.equal(enemy.damage,91);
  }
  for (const patch of [{def:{}},{dead:true},{removed:true}]) {
    const enemy={...boss(),hp:100,...patch};
    assert.equal(activateBossFury(stage(4),enemy),false);
    assert.equal(enemy.damage,91);
  }
});

test("resume retains only the remaining fraction of a single burst and never heals old saves", () => {
  const game=stage(4), enemy={...boss(),hp:125,damage:114,t3Dmg:91};
  assert.ok(activateBossFury(game,enemy));
  assert.deepEqual([enemy.hp,enemy.damage,enemy.t3Dmg],[500,228,182]);
  game.time+=.4;
  const saved=captureBossFury(game,enemy);
  const restored={...boss(),hp:500};
  assert.ok(Math.abs(restoreBossFury(game,restored,saved)-.2)<1e-8);
  assert.equal(restored.damage,182);
  assert.equal(inFuryBurst(game,restored),true);
  game.time+=.2;
  assert.equal(inFuryBurst(game,restored),false);
  const healed={...boss(),hp:700};
  assert.equal(restoreBossFury(game,healed,captureBossFury(game,restored)),0);
  assert.equal(healed.hp,700);
  assert.equal(healed.damage,182);
  const legacy={...boss(),hp:120};
  assert.equal(restoreBossFury(game,legacy,{}),0);
  assert.deepEqual([legacy.hp,legacy.damage],[120,182]);
  assert.equal(restoreBossFury(game,boss(),{tierFury:true,furyLeft:500}),.6);
});

test("Monk Fury uses the supplied PC client textures and Monk sound", () => {
  const assets=new URL("../ro-survivors-frontend-2026-12-02/assets/",import.meta.url);
  const read=file=>readFileSync(new URL(file,assets));
  const report=JSON.parse(read("fxtex/monk-fury-sources.json"));
  const manifest=JSON.parse(read("manifest.json"));
  assert.equal(report.sources.find(entry=>entry.file.endsWith("mon_폭기.wav")).sha256,
    "44880bc81813e2e1f62f4b9cea170b84aba83722713be2f096ad901ade5e608d");
  assert.equal(report.outputs.length,8);
  for (const {file,sha256} of report.outputs) {
    assert.ok(file===manifest.sounds.monk_fury || Object.values(manifest.fxTextures).includes(file));
    assert.equal(createHash("sha256").update(read(file)).digest("hex"),sha256);
  }
});

test("the shared Bio Lab aura uses the original six frame sequence and 100 ms ACT delay", () => {
  const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/",import.meta.url);
  const read = file => readFileSync(new URL(file,assets));
  const manifest = JSON.parse(read("manifest.json"));
  const sheet = JSON.parse(read(manifest.sprites.fx_biolab_aura));
  const report = JSON.parse(read("sprites/biolab/import-provenance.json"));
  assert.deepEqual(report.frames,[149,150,151,152,153,154]);
  assert.deepEqual(report.verifiedAgainst,[146,147,148,149,150,151]);
  assert.deepEqual(report.sources.map(entry=>entry.file.split("/").pop()),
    ["seyren.spr","seyren.act","eremes.spr","eremes.act"]);
  assert.deepEqual(sheet.actions.a0.dirs,[[0,1,2,3,4,5]]);
  assert.equal(sheet.actions.a0.delay,100);
  assert.equal(sheet.frames.length,6);
  for (const {file,sha256} of report.outputs) {
    assert.equal(createHash("sha256").update(read(file)).digest("hex"),sha256);
  }
});
