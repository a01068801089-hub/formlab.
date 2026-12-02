import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';

export const MODEL_ACCEPT = '.stl,.obj,.glb,.ply';
export const UNIT_SCALE = { mm: 0.001, cm: 0.01, m: 1 };

export function prepareModel(model, { upAxis = 'y', unit = 'mm', longestMm } = {}) {
  if (!['x', 'y', 'z'].includes(upAxis) || !UNIT_SCALE[unit]) throw new Error('모델의 단위와 위쪽 방향을 확인해 주세요.');
  const rotate = source => {
    const result = [];
    for (let i = 0; i < source.length; i += 3) {
      const [x, y, z] = source.slice(i, i + 3);
      result.push(...(upAxis === 'z' ? [x, z, -y] : upAxis === 'x' ? [-y, x, z] : [x, y, z]));
    }
    return result;
  };
  const d = model.dimensions;
  const nativeSize = Math.max(...(model.sourceDimensions || d)) * UNIT_SCALE[unit];
  const size = longestMm == null ? nativeSize : Number(longestMm) / 1000;
  if (!Number.isFinite(size) || size < 0.01 || size > 3) throw new Error('가장 긴 길이를 10~3,000 mm 사이로 설정해 주세요.');
  return { model: { ...model, positions: rotate(model.positions), vertices: rotate(model.vertices), dimensions: upAxis === 'z' ? [d[0], d[2], d[1]] : upAxis === 'x' ? [d[1], d[0], d[2]] : [...d], sourceUnit: unit, upAxis }, size };
}

function collisionPoints(points, max = 4000) {
  if (points.length <= max) return points.flat();
  // Keep each axis extremum, then sample the full surface deterministically.
  // The original triangle mesh is retained for display.
  const extrema = Array.from({ length: 6 }, () => points[0]);
  for (const p of points) for (let a = 0; a < 3; a++) {
    if (p[a] < extrema[a * 2][a]) extrema[a * 2] = p;
    if (p[a] > extrema[a * 2 + 1][a]) extrema[a * 2 + 1] = p;
  }
  const stride = Math.ceil(points.length / (max - 6));
  return [...extrema, ...points.filter((_, i) => i % stride === 0)].flat();
}

export async function readModel(file, onProgress = () => {}) {
  if (file.size > 30 * 1024 * 1024) throw new Error('파일 크기는 30 MB 이하로 선택해 주세요.');
  const ext = file.name.split('.').pop().toLowerCase();
  let root;
  if (!['stl', 'obj', 'glb', 'ply'].includes(ext)) throw new Error('STL, OBJ, GLB 또는 PLY 파일을 선택해 주세요.');
  onProgress('파일을 읽고 있어요');
  try {
    if (ext === 'stl') root = new THREE.Mesh(new STLLoader().parse(await file.arrayBuffer()));
    else if (ext === 'obj') root = new OBJLoader().parse(await file.text());
    else if (ext === 'ply') root = new THREE.Mesh(new PLYLoader().parse(await file.arrayBuffer()));
    else {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(url => { if (/^(data:|blob:)/i.test(url)) return url; throw new Error('external-resource'); });
      root = (await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '')).scene;
    }
  } catch {
    throw new Error(ext === 'glb' ? 'GLB를 해석할 수 없습니다. 텍스처·형상을 내장하고 Draco 압축을 해제한 파일을 사용해 주세요.' : `${ext.toUpperCase()} 파일에서 3D 형상을 읽을 수 없습니다. 모델링 프로그램에서 삼각형 메시로 다시 내보내 주세요.`);
  }
  root.updateMatrixWorld(true);
  onProgress('모델 형상과 크기를 확인하고 있어요');
  const points = [];
  let triangles = 0;
  root.traverse(node => {
    if (!node.isMesh) return;
    const g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry;
    const p = g.getAttribute('position');
    if (!p) return;
    triangles += p.count / 3;
    if (triangles > 200000) throw new Error('20만 개 이하의 삼각형으로 단순화한 모델을 사용해 주세요.');
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(node.matrixWorld); points.push(v.x, v.y, v.z); }
    if (g !== node.geometry) g.dispose();
  });
  if (points.length < 12 || points.some(v => !Number.isFinite(v))) throw new Error('유효한 3D 형상을 찾을 수 없습니다.');
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geom.computeBoundingBox();
  const box = geom.boundingBox, center = box.getCenter(new THREE.Vector3()), dims = box.getSize(new THREE.Vector3()), longest = Math.max(dims.x, dims.y, dims.z);
  if (longest < 1e-9 || Math.min(dims.x, dims.y, dims.z) / longest < 0.001) throw new Error('두께가 있는 입체 모델을 사용해 주세요.');
  const normalized = points.map((v, i) => (v - center.getComponent(i % 3)) / longest);
  const unique = new Map();
  for (let i = 0; i < normalized.length; i += 3) { const p = normalized.slice(i, i + 3); unique.set(p.map(v => v.toFixed(5)).join(','), p); }
  const vertices = collisionPoints([...unique.values()]);
  root.traverse(n => { if (n.isMesh) { n.geometry.dispose(); const ms = Array.isArray(n.material) ? n.material : [n.material]; ms.forEach(m => { for (const v of Object.values(m || {})) if (v?.isTexture) v.dispose(); m?.dispose(); }); } });
  geom.dispose();
  return { name: file.name, format: ext.toUpperCase(), fileSize: file.size, sourceDimensions: [dims.x, dims.y, dims.z], positions: normalized, vertices, dimensions: [dims.x / longest, dims.y / longest, dims.z / longest], triangles: Math.round(triangles), uniqueVertices: unique.size, collisionSimplified: vertices.length / 3 < unique.size };
}
