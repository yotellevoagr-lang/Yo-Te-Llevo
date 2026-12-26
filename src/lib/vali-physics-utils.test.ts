import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAuthScrollStageOffset,
  computeRegisterFormProgress,
  computeRespectfulFollowTarget,
  computeTypingLookVector,
  getSectionWaypoint,
  getValiPetQuip,
  stepValiKinematics,
  type ValiKinematicState,
} from './vali-physics-utils';

const BASE_STATE: ValiKinematicState = {
  x: 100,
  y: 700,
  vx: 0,
  vy: 0,
  wheelAngle: 0,
  leanDeg: 0,
  squashX: 1,
  squashY: 1,
  lookX: 0,
  lookY: 0,
  isMoving: false,
  facingDir: 1,
};

describe('vali-physics-utils: cursor-following & rolling kinematics', () => {
  it('computes a respectful offset from the pointer and holds still when pointer approaches Vali to click', () => {
    const farTarget = computeRespectfulFollowTarget({
      pointer: { x: 800, y: 400 },
      current: { x: 100, y: 700 },
      viewport: { width: 1440, height: 900 },
    });
    assert.ok(Math.hypot(farTarget.x - 800, farTarget.y - 400) >= 85);

    const closeTarget = computeRespectfulFollowTarget({
      pointer: { x: 120, y: 710 },
      current: { x: 100, y: 700 },
      viewport: { width: 1440, height: 900 },
    });
    assert.equal(closeTarget.x, 100);
    assert.equal(closeTarget.y, 700);
  });

  it('rolls smoothly toward target, spins wheels proportionally to velocity, leans, and aims 2.5D face at cursor', () => {
    let s = BASE_STATE;
    for (let i = 0; i < 20; i++) {
      s = stepValiKinematics({
        state: s,
        target: { x: 520, y: 500 },
        lookTarget: { x: 640, y: 450 },
        bounds: { width: 1440, height: 900 },
        dtSec: 0.016,
      });
    }
    assert.ok(s.x > BASE_STATE.x + 40, 'Vali should roll right toward target');
    assert.ok(s.y < BASE_STATE.y - 20, 'Vali should roll up toward target');
    assert.notEqual(s.wheelAngle, 0, 'Wheels should rotate while rolling');
    assert.ok(s.leanDeg > 0, 'Body should lean forward into rightward motion');
    assert.ok(s.lookX > 0.2, '2.5D face should look toward cursor');
    assert.equal(s.isMoving, true);
  });

  it('keeps Vali stationary when parked while still smoothly tracking cursor with 2.5D face', () => {
    let s = BASE_STATE;
    for (let i = 0; i < 15; i++) {
      s = stepValiKinematics({
        state: s,
        target: { x: 900, y: 200 },
        lookTarget: { x: 900, y: 200 },
        bounds: { width: 1440, height: 900 },
        dtSec: 0.016,
        parked: true,
      });
    }
    assert.equal(s.x, BASE_STATE.x);
    assert.equal(s.y, BASE_STATE.y);
    assert.ok(s.lookX > 0.5, 'Face should still look right toward cursor while parked');
    assert.ok(s.lookY < -0.5, 'Face should still look up toward cursor while parked');
  });

  it('sweeps typing look vector from left to right as characters increase and cycles petting quips', () => {
    const start = computeTypingLookVector(0);
    const mid = computeTypingLookVector(13);
    const end = computeTypingLookVector(26);
    assert.ok(start.x < -0.5);
    assert.ok(Math.abs(mid.x) < 0.15);
    assert.ok(end.x > 0.5);
    assert.ok(start.y > 0.4);

    assert.notEqual(getValiPetQuip(0), getValiPetQuip(1));
    const wp = getSectionWaypoint('categories', { width: 1440, height: 900 });
    assert.ok(wp.x > 0 && wp.y > 0);
  });

  it('computes scroll-linked vertical glide and wheel rotation for sticky side Vali and register completion progress', () => {
    const top = computeAuthScrollStageOffset({ scrollY: 0, maxScroll: 400, maxOffsetPx: 60 });
    const mid = computeAuthScrollStageOffset({ scrollY: 200, maxScroll: 400, maxOffsetPx: 60 });
    const bottom = computeAuthScrollStageOffset({ scrollY: 400, maxScroll: 400, maxOffsetPx: 60 });

    assert.equal(top.progress, 0);
    assert.equal(top.translateY, 0);
    assert.equal(mid.translateY, 30);
    assert.equal(bottom.progress, 1);
    assert.equal(bottom.translateY, 60);
    assert.ok(bottom.wheelAngle > top.wheelAngle);

    const partial = computeRegisterFormProgress({
      username: 'viajero26',
      firstName: 'Juan',
      lastName: '',
      dni: '38123456',
      email: 'invalido',
      passwordValid: false,
    });
    assert.equal(partial.completed, 3);
    assert.equal(partial.total, 6);
    assert.equal(partial.percent, 50);

    const complete = computeRegisterFormProgress({
      username: 'viajero26',
      firstName: 'Juan',
      lastName: 'Pérez',
      dni: '38123456',
      email: 'juan@yotellevo.com',
      passwordValid: true,
    });
    assert.equal(complete.completed, 6);
    assert.equal(complete.percent, 100);
  });
});
