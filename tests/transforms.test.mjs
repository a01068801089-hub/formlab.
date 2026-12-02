import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../src/data.js';
import { cleanTransform, modelSpec, exportTransformedSTL } from '../src/transforms.js';
import { Experiment, initPhysics } from '../src/physics.js';
import { readModel } from '../src/models.js';
import { BoxGeometry } from 'three';
await initPhysics();

test('이전 프로젝트의 변형 정보가 없어도 기본 위치·회전·배율을 복원한다', () => {
  assert.deepEqual(cleanTransform(),{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]});
  assert.deepEqual(cleanTransform({position:[Infinity,-1,2],scale:[0,8,NaN]}),{position:[0,0,2],rotation:[0,0,0],scale:[0.1,5,1]});
});
test('독립 X·Y·Z 배율이 실제 충돌 크기에 반영된다', () => {
  const config={...DEFAULTS,size:0.1,transform:{scale:[2,3,0.5]}};
  const e=new Experiment(config);
  assert.deepEqual(e.dimensions,[0.2,0.30000000000000004,0.05]);
  const h=e.lanes[0].collider.shape.halfExtents;
  assert.ok(Math.abs(h.x-.1)<1e-6 && Math.abs(h.y-.15)<1e-6 && Math.abs(h.z-.025)<1e-6);
  assert.ok(Math.abs(e.lanes[0].body.mass()-config.mass)<1e-6);
  e.free();
});
test('세 축의 이동이 시뮬레이션 시작 위치에 반영된다', () => {
  const base=new Experiment(DEFAULTS), moved=new Experiment({...DEFAULTS,transform:{position:[1.2,0.5,-0.7]}});
  const a=base.snapshot().lanes[0].position,b=moved.snapshot().lanes[0].position;
  for (const [key,delta] of [['x',1.2],['y',.5],['z',-.7]]) assert.ok(Math.abs(b[key]-a[key]-delta)<1e-5);
  base.free();moved.free();
});
test('90° 회전한 긴 물체가 바닥에 파묻히지 않게 시작 높이를 계산한다', () => {
  const config={...DEFAULTS,size:1,transform:{scale:[1,2,1],rotation:[0,0,90]}};
  const e=new Experiment(config);
  assert.ok(Math.abs(e.snapshot().lanes[0].position.y - .504)<1e-5);
  const q=e.snapshot().lanes[0].rotation;
  assert.ok(Math.abs(q.z - Math.SQRT1_2)<1e-5);
  e.free();
});
test('구와 원기둥도 비균등 변형한 충돌 형상으로 낙하한다', () => {
  for (const shape of ['sphere','cylinder']) {
    const e=new Experiment({...DEFAULTS,shape,test:'drop',dropHeight:.2,transform:{scale:[2,1,.5]}});
    for(let i=0;i<960;i++) e.step();
    const s=e.snapshot().lanes[0];assert.ok(s.collisions>0);assert.ok(s.position.y>0);assert.ok(Number.isFinite(s.maxSpeed));e.free();
  }
});
test('업로드 모델의 정점에도 X·Y·Z 배율과 회전을 적용한다', () => {
  const model={dimensions:[1,.5,.8],vertices:[-.5,-.25,-.4,.5,-.25,-.4,0,.25,0,0,-.25,.4]};
  const c={...DEFAULTS,size:.1,shape:'custom',transform:{scale:[2,3,4],rotation:[90,0,0]}};
  const spec=modelSpec(c,model);assert.ok(Math.abs(spec.vertices[0]+.1)<1e-6);assert.ok(Math.abs(spec.vertices[1]+.075)<1e-6);assert.ok(Math.abs(spec.vertices[2]+.16)<1e-6);
  const e=new Experiment(c,model);for(let i=0;i<120;i++)e.step();assert.ok(e.snapshot().lanes[0].position.y>0);e.free();
});
test('비교 모델은 동일한 변형을 사용하고 선택한 재질의 마찰을 독립 조절한다', () => {
  const e=new Experiment({...DEFAULTS,test:'compare',force:25,material:'plastic',compareMaterial:'plastic',friction:0.1,compareFriction:1.5,transform:{scale:[1.2,.8,1],position:[.2,.1,.3]}});
  assert.equal(e.lanes[0].collider.friction(),Math.fround(.1));assert.equal(e.lanes[1].collider.friction(),1.5);
  for(let i=0;i<960;i++)e.step();const s=e.snapshot();assert.ok(s.lanes[0].distance>s.lanes[1].distance);e.free();
});
test('크고 회전한 비교 모델은 서로 겹치지 않게 배치된다', () => {
  const e=new Experiment({...DEFAULTS,test:'compare',compareTest:'slope',transform:{scale:[5,1,2],rotation:[0,90,0]}});
  const [a,b]=e.snapshot().lanes;
  assert.ok(b.position.z-a.position.z > e.spec.worldDimensions[2]);
  assert.ok(e.rampWidth/2 > b.position.z + e.spec.worldDimensions[2]/2);
  e.free();
});
test('편집 STL은 변형·회전을 mm로 저장하고 원본 형상을 변경하지 않는다', async () => {
  const geometry=new BoxGeometry(.1,.2,.3);
  const binary=exportTransformedSTL(geometry,{scale:[2,.5,1],rotation:[0,0,90],position:[1,.2,.3]});
  const model=await readModel(new File([binary],'edited.stl'));
  for(const [i,expected] of [100,200,300].entries()) assert.ok(Math.abs(model.sourceDimensions[i]-expected)<.001);
  geometry.computeBoundingBox();assert.ok(Math.abs(geometry.boundingBox.max.x-.05)<1e-6);geometry.dispose();
});
