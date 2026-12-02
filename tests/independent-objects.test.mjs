import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULTS } from '../src/data.js';
import { Experiment, initPhysics } from '../src/physics.js';
import { Stage } from '../src/Stage.js';
import { withIndependentObjects, getObjectTransform, setObjectTransform, loadBlockSpec } from '../src/transforms.js';
await initPhysics();

function visiblePoses(config) {
  const c=withIndependentObjects(config), exp=new Experiment(c);
  const meshes=exp.lanes.map(()=>new THREE.Mesh(new THREE.BoxGeometry(1,1,1)));
  const weight=c.test==='load' ? new THREE.Mesh(new THREE.BoxGeometry(.9,.18,.9)) : null;
  const ctx={config:c,exp,model:null,meshes,weight,trails:meshes.map(()=>({points:[]})),arrows:[]};
  Stage.prototype.sync.call(ctx,exp.snapshot());
  const result=[...meshes,...(weight?[weight]:[])].map(m=>({position:m.position.toArray(),scale:m.scale.toArray(),rotation:m.quaternion.toArray()}));
  for(const m of [...meshes,...(weight?[weight]:[])]){m.geometry.dispose();m.material.dispose();}exp.free();return result;
}
test('하중 블록을 옮겨도 제품 모델의 실제 표시 위치·배율은 유지된다',()=>{
  const c=withIndependentObjects({...DEFAULTS,test:'load'}), before=visiblePoses(c);
  const block=getObjectTransform(c,1);block.position[0]=2;block.scale=[2,1,.5];
  const after=visiblePoses(setObjectTransform(c,1,block));
  assert.deepEqual(after[0],before[0]);assert.notDeepEqual(after[1],before[1]);
});
test('제품 모델을 옮기고 크기를 바꿔도 하중 블록의 실제 표시 위치·배율은 유지된다',()=>{
  const c=withIndependentObjects({...DEFAULTS,test:'load'}), before=visiblePoses(c);
  const after=visiblePoses(setObjectTransform(c,0,{position:[1,.2,.3],scale:[2,.7,1.1]}));
  assert.deepEqual(after[1],before[1]);assert.notDeepEqual(after[0],before[0]);
});
test('비교 모델 A·B는 각각의 시작 위치·회전·배율을 사용한다',()=>{
  const c=withIndependentObjects({...DEFAULTS,test:'compare'}), before=visiblePoses(c);
  const a=visiblePoses(setObjectTransform(c,0,{position:[1,.2,.3],rotation:[10,20,30],scale:[2,1,.5]}));
  assert.deepEqual(a[1],before[1]);
  const b=visiblePoses(setObjectTransform(c,1,{position:[-1,.4,-.3],rotation:[0,45,0],scale:[1,2,1]}));
  assert.deepEqual(b[0],before[0]);
});
test('이전 프로젝트의 공통 변형은 처음에 복사하고 이후 편집은 공유하지 않는다',()=>{
  const c={...DEFAULTS,test:'compare',transform:{position:[.1,0,0],scale:[2,1,1]}};
  const changed=setObjectTransform(c,0,{position:[1,0,0],scale:[3,1,1]});
  assert.deepEqual(getObjectTransform(changed,1),getObjectTransform(c,1));
  assert.deepEqual(changed.transform.position,[1,0,0]);assert.notEqual(changed.transform,changed.compareTransform);
});
test('상부 모델을 옆으로 옮기면 실제 접촉과 전달력이 사라진다',()=>{
  const c=withIndependentObjects({...DEFAULTS,test:'load'});
  const contact=new Experiment(c);for(let i=0;i<240;i++)contact.step();
  assert.equal(contact.snapshot().load.contact,true);assert.ok(contact.snapshot().load.force>0);contact.free();
  const moved=setObjectTransform(c,1,{position:[2,1,0]});const e=new Experiment(moved);for(let i=0;i<240;i++)e.step();
  assert.equal(e.snapshot().load.contact,false);assert.equal(e.snapshot().load.force,0);e.free();
});
test('하중 블록은 별도의 크기·회전과 월드 좌표를 가진다',()=>{
  const c=withIndependentObjects({...DEFAULTS,test:'load',size:.1});
  const b=loadBlockSpec(c);assert.ok(Math.abs(b.dimensions[0]-.09)<1e-6);
  const moved=setObjectTransform(c,1,{position:[.4,.5,.6],rotation:[0,90,0],scale:[2,1,1]});
  assert.deepEqual(loadBlockSpec(moved).transform.position,[.4,.5,.6]);assert.deepEqual(getObjectTransform(moved,0).position,[0,0,0]);
});
