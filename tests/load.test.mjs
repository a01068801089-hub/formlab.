import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry } from 'three';
import { Experiment, initPhysics } from '../src/physics.js';
import { DEFAULTS } from '../src/data.js';
import { withIndependentObjects, setObjectTransform, getObjectTransform } from '../src/transforms.js';
import { solidBoxes, loadMassInfo } from '../src/loadGeometry.js';
await initPhysics();

export function supportModel() {
  const positions=[];
  for(const [dims,y] of [[[.16,.9,.35],-.05],[[1,.1,.6],.45]]) {
    const source=new BoxGeometry(...dims),g=source.toNonIndexed();g.translate(0,y,0);
    positions.push(...g.attributes.position.array);g.dispose();source.dispose();
  }
  return {name:'T형-받침.stl',positions,vertices:positions,dimensions:[1,1,.6],triangles:24,format:'STL'};
}
function setup(overrides={}) {
  const model=supportModel();
  const config=withIndependentObjects({...DEFAULTS,test:'load',shape:'custom',mass:5,load:20,loadBlockSize:.3,loadBlockMaterial:'wood',loadRestitution:0,...overrides},model);
  return {config,model};
}
function run(config,model) {
  const e=new Experiment(config,model);let s;
  for(let i=0;i<960;i++) s=e.step();e.free();return s;
}

test('중앙에 놓인 큰 하중은 두 물체가 접촉하며 균형을 유지한다',()=>{
  const {config,model}=setup({load:50});const s=run(config,model);
  assert.equal(s.load.status,'stable');assert.equal(s.lanes[0].tilted,false);
  assert.ok(s.load.contact);assert.ok(s.lanes[0].maxTilt<1);
  assert.ok(Math.abs(s.load.force-50*config.gravity)<50*config.gravity*.1);
});
test('같은 받침의 편심 하중은 가벼우면 유지되고 무거우면 받침을 전도시킨다',()=>{
  const {config,model}=setup();config.loadBlockTransform.position[0]=.3;
  const light=run({...config,load:.1},model),heavy=run({...config,load:20},model);
  assert.equal(light.load.status,'stable');assert.equal(light.lanes[0].tilted,false);
  assert.equal(heavy.load.status,'toppled');assert.ok(heavy.lanes[0].maxTilt>45);
  assert.ok(heavy.upper.position.y<light.upper.position.y*.5);
});
test('위 모델도 실제 동적 강체이며, 높이에서 떨어뜨리면 중력으로 낙하한다',()=>{
  const {config,model}=setup();config.loadBlockTransform.position=[2,3,0];
  const e=new Experiment(config,model),before=e.snapshot();
  assert.ok(e.upper.body.isDynamic());assert.equal(before.load.contact,false);
  for(let i=0;i<12;i++)e.step();const falling=e.snapshot();
  assert.ok(falling.upper.position.y<before.upper.position.y-.02);
  assert.equal(falling.load.force,0);
  for(let i=12;i<960;i++)e.step();const end=e.snapshot();
  assert.equal(end.load.status,'dropped');assert.equal(end.load.contact,false);
  assert.equal(end.lanes[0].tilted,false);e.free();
});
test('위 모델 재질과 축별 크기가 부피·밀도 계산 무게에 반영된다',()=>{
  const config={...DEFAULTS,test:'load',loadMassMode:'density',loadBlockSize:.1};
  const wood=loadMassInfo({...config,loadBlockMaterial:'wood'}),metal=loadMassInfo({...config,loadBlockMaterial:'metal'});
  assert.ok(metal.mass>wood.mass*3);assert.ok(Math.abs(metal.mass-.39366)<1e-6);
  const scaled=loadMassInfo({...config,loadBlockTransform:{scale:[2,1,3]}});
  assert.ok(Math.abs(scaled.mass-metal.mass*6)<1e-6);
  const manual=loadMassInfo({...config,loadMassMode:'manual',load:17,loadBlockTransform:{scale:[2,3,4]}});
  assert.equal(manual.mass,17);
});
test('복합 충돌은 받침 다리 사이 빈 공간과 실제 질량 중심을 유지한다',()=>{
  const {config,model}=setup(),solid=solidBoxes(model);
  assert.equal(solid.boxes.length,2);assert.ok(solid.volume<.15);
  const e=new Experiment(config,model);
  assert.equal(e.lanes[0].colliders.length,2);
  assert.ok(Math.abs(e.lanes[0].body.mass()-5)<1e-5);
  assert.ok(e.lanes[0].body.localCom().y>.1);e.free();
});
test('위 모델 파일은 아래 모델과 독립된 형상·크기·무게를 사용한다',()=>{
  const {config,model}=setup({loadShape:'custom',loadModel:supportModel(),loadMassMode:'density'});
  const moved=setObjectTransform(config,1,{position:[.2,2,.1],scale:[2,1,.5]},model);
  const e=new Experiment(moved,model);
  assert.equal(e.upper.colliders.length,2);assert.notEqual(e.upper.spec.extent,e.spec.extent);
  assert.deepEqual(getObjectTransform(moved,0),getObjectTransform(config,0));
  assert.ok(Math.abs(e.upper.body.mass()-loadMassInfo(moved).mass)<1e-5);e.free();
});
