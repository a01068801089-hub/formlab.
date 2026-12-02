import test from 'node:test';
import assert from 'node:assert/strict';
import { Experiment, initPhysics, STEP } from '../src/physics.js';
import { DEFAULTS, materialSettings, compressionRatio } from '../src/data.js';
await initPhysics();
function run(settings = {}, model = null) {
  const exp = new Experiment({ ...DEFAULTS, ...settings }, model);
  let snap;
  for (let i = 0; i < Math.round(exp.config.duration / STEP); i++) snap = exp.step();
  exp.free();
  return snap;
}
test('같은 힘에서 낮은 마찰은 더 긴 이동 거리를 만든다', () => {
  const low = run({ friction: 0.05, force: 25 });
  const high = run({ friction: 1.4, force: 25 });
  assert.ok(low.lanes[0].distance > high.lanes[0].distance * 1.5);
  console.log('마찰 거리 (m):', low.lanes[0].distance, high.lanes[0].distance);
});
test('같은 힘에서 더 큰 질량은 이동 거리를 줄인다', () => {
  assert.ok(run({ mass: 1, force: 30 }).lanes[0].distance > run({ mass: 8, force: 30 }).lanes[0].distance);
});
test('낙하: 반발계수를 높이면 반발 높이가 증가한다', () => {
  const low = run({ test: 'drop', restitution: 0.05, dropHeight: 2 }).lanes[0];
  const high = run({ test: 'drop', restitution: 0.85, dropHeight: 2 }).lanes[0];
  assert.ok(high.peakBounce > low.peakBounce + 0.5);
  assert.ok(high.collisions >= 1 && high.maxImpact > 5);
  console.log('반발 높이 (m):', low.peakBounce, high.peakBounce);
});
test('경사면: 수평에서는 정지하고 큰 각도에서는 미끄러진다', () => {
  const flat = run({ test: 'slope', angle: 0, friction: 0.2 });
  const inclined = run({ test: 'slope', angle: 40, friction: 0.2 });
  assert.ok(flat.lanes[0].distance < 0.03);
  assert.ok(inclined.lanes[0].distance > 2);
});
test('안정성: 외력이 없으면 균형을 유지하고 큰 상단 외력으로 기울어진다', () => {
  const still = run({ test: 'stability', force: 0, friction: 1.5 });
  const pushed = run({ test: 'stability', force: 90, friction: 1.5 });
  assert.equal(still.lanes[0].tilted, false);
  assert.equal(pushed.lanes[0].tilted, true);
  assert.ok(pushed.lanes[0].position.y > 0.1, '큰 외력에서도 바닥 밖으로 떨어지지 않아야 한다');
});
test('비교: 동일 조건의 두 재질을 동시에 계산한다', () => {
  const s = run({ ...materialSettings(DEFAULTS, 'metal'), test: 'compare', compareMaterial: 'rubber', force: 25 });
  assert.equal(s.lanes.length, 2);
  assert.ok(s.lanes[0].distance > s.lanes[1].distance);
  assert.ok(s.finished);
});
test('구와 원기둥의 낙하 계산 결과가 유한하다', () => {
  for (const shape of ['sphere', 'cylinder']) {
    const l = run({ test: 'drop', shape }).lanes[0];
    assert.ok(l.collisions > 0 && Number.isFinite(l.position.y));
  }
});
test('업로드 모델의 볼록 껍질 충돌이 작동한다', () => {
  const vertices = [-0.5,-0.5,-0.5,0.5,-0.5,-0.5,0,0.5,0,0,-0.5,0.5];
  const s = run({ shape: 'custom', test: 'drop' }, { vertices, dimensions: [1,1,1] });
  assert.ok(s.lanes[0].collisions > 0);
});
test('10 mm 및 100 mm 모델도 바닥을 뚫지 않고 충돌한다', () => {
  const vertices = [-.5,-.5,-.5,.5,-.5,-.5,0,.5,0,0,-.5,.5];
  for (const size of [0.01,0.1]) {
    const s = run({shape:'custom',test:'drop',size,dropHeight:0.1,restitution:0.1}, {vertices,dimensions:[1,1,1]});
    assert.ok(s.lanes[0].collisions > 0);
    assert.ok(s.lanes[0].position.y > 0);
    assert.ok(Number.isFinite(s.lanes[0].maxSpeed));
  }
});
test('압축 근사는 물리 단위를 사용하고 하중·탄성계수에 반응한다', () => {
  assert.equal(compressionRatio({ ...DEFAULTS, load: 0 }, 2), 0);
  const soft = compressionRatio({ ...DEFAULTS, elasticity: 0.01 }, 2);
  const hard = compressionRatio({ ...DEFAULTS, elasticity: 1000 }, 2);
  assert.ok(soft > hard * 1000);
  assert.equal(compressionRatio({ ...DEFAULTS, elasticity: 0.001, load: 200 }, 2), 0.55);
});
test('초기화는 결과를 0으로 되돌리고 120 Hz 고정 시간으로 종료한다', () => {
  const s = run(); assert.ok(s.time > 7.99 && s.time <= 8);
  const exp = new Experiment(DEFAULTS); const initial = exp.snapshot();
  assert.equal(initial.time, 0); assert.equal(initial.lanes[0].distance, 0); exp.free();
});
