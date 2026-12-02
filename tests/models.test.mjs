import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readModel, prepareModel } from '../src/models.js';
import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
for (const extension of ['stl','obj','glb']) {
  test(`${extension.toUpperCase()} 형상을 파싱하고 크기와 충돌 정점을 만든다`, async () => {
    const bytes = await fs.readFile(new URL(`./fixtures/prototype.${extension}`, import.meta.url));
    const file = new File([bytes], `prototype.${extension}`);
    const m = await readModel(file);
    assert.equal(m.triangles, 4);
    assert.deepEqual(m.dimensions, [1,1,1]);
    assert.equal(m.vertices.length, 12);
    assert.equal(m.positions.length, 36);
  });
}
test('지원하지 않는 형식을 알기 쉬운 오류로 처리한다', async () => {
  await assert.rejects(() => readModel(new File(['x'],'model.txt')), /STL, OBJ, GLB 또는 PLY/);
});
test('30MB보다 큰 모델을 파싱 전에 거절한다', async () => {
  await assert.rejects(() => readModel({size:31*1024*1024}), /30 MB/);
});
test('평면 모델을 3D 물체로 오인하지 않는다', async () => {
  await assert.rejects(() => readModel(new File(['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3'],'flat.obj')), /입체|형상/);
});
test('바이너리 STL의 원본 mm 크기를 유지하고 Z축을 위로 바꾼다', async () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(80,50,100));
  const binary = new STLExporter().parse(mesh, {binary:true});
  const raw = await readModel(new File([binary], '제품-시제품.STL'));
  assert.deepEqual(raw.sourceDimensions, [80,50,100]);
  const p = prepareModel(raw, {unit:'mm',upAxis:'z'});
  assert.equal(p.size, 0.1);
  assert.deepEqual(p.model.dimensions, [0.8,1,0.5]);
  assert.equal(p.model.upAxis,'z');
  assert.deepEqual(raw.dimensions, [0.8,0.5,1], '원본 데이터는 변경하지 않는다');
  mesh.geometry.dispose(); mesh.material.dispose();
});
test('단위 변환과 수동 크기 설정을 미터 단위 계산에 반영한다', () => {
  const raw = {positions:[.5,.2,.1],vertices:[.5,.2,.1],dimensions:[1,.4,.2],sourceDimensions:[80,32,16]};
  assert.equal(prepareModel(raw,{unit:'cm'}).size,0.8);
  assert.equal(prepareModel(raw,{unit:'m',longestMm:150}).size,0.15);
  assert.deepEqual(prepareModel(raw,{upAxis:'x',longestMm:100}).model.positions,[-.2,.5,.1]);
  assert.throws(()=>prepareModel(raw,{longestMm:0}), /10~3,000/);
});
test('고밀도 STL은 원본 메시를 유지하고 충돌 정점만 줄인다', async () => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(50,256,128));
  const raw = await readModel(new File([new STLExporter().parse(mesh,{binary:true})], '정밀-모델.stl'));
  assert.ok(raw.uniqueVertices > 30000);
  assert.ok(raw.vertices.length / 3 <= 4000);
  assert.equal(raw.positions.length / 9, raw.triangles);
  assert.equal(raw.collisionSimplified,true);
  mesh.geometry.dispose(); mesh.material.dispose();
});
test('PLY 삼각형 메시를 불러온다', async () => {
  const ply = 'ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nelement face 4\nproperty list uchar int vertex_indices\nend_header\n-1 -1 -1\n1 -1 -1\n0 1 0\n0 -1 1\n3 0 2 1\n3 0 1 3\n3 1 2 3\n3 2 0 3\n';
  const raw = await readModel(new File([ply],'model.ply'));
  assert.equal(raw.format,'PLY'); assert.equal(raw.triangles,4);
});
