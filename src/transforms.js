import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

export const IDENTITY_TRANSFORM = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
export function cleanTransform(value) {
  const vector = (key, min, max) => [0, 1, 2].map(i => {
    const n = value?.[key]?.[i];
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : IDENTITY_TRANSFORM[key][i];
  });
  const position = vector('position', -10, 10); position[1] = Math.max(0, position[1]);
  return { position, rotation: vector('rotation', -360, 360), scale: vector('scale', 0.1, 5) };
}
export function editQuaternion(transform) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(...cleanTransform(transform).rotation.map(v => THREE.MathUtils.degToRad(v)), 'XYZ'));
}
export function shapeVertices(config, model) {
  if (model) return model.vertices;
  const result = [];
  if (config.shape === 'cube') {
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) result.push(x, y, z);
  } else if (config.shape === 'cylinder') {
    for (const y of [-0.5, 0.5]) for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; result.push(Math.cos(a) / 2, y, Math.sin(a) / 2); }
  } else {
    for (let j = 0; j <= 16; j++) for (let i = 0; i < 32; i++) { const p = j / 16 * Math.PI, a = i / 32 * Math.PI * 2; result.push(Math.sin(p) * Math.cos(a) / 2, Math.cos(p) / 2, Math.sin(p) * Math.sin(a) / 2); }
  }
  return result;
}
export function modelSpec(config, model = null) {
  const transform = cleanTransform(config.transform), size = config.size;
  const dimensions = (model?.dimensions || [1, 1, 1]).map((d, i) => d * size * transform.scale[i]);
  const source = shapeVertices(config, model);
  const vertices = new Float32Array(source.map((v, i) => v * size * transform.scale[i % 3]));
  const quaternion = editQuaternion(transform);
  // Exact support for the sampled collision hull, used to keep the edited model above a surface.
  const support = (rotation, direction = 1) => {
    let bottom = Infinity;
    const p = new THREE.Vector3();
    for (let i = 0; i < vertices.length; i += 3) { p.set(vertices[i], vertices[i + 1], vertices[i + 2]).applyQuaternion(rotation); bottom = Math.min(bottom, p.y * direction); }
    return -bottom;
  };
  const worldBox = new THREE.Box3();
  const point = new THREE.Vector3();
  for (let i = 0; i < vertices.length; i += 3) worldBox.expandByPoint(point.set(vertices[i], vertices[i + 1], vertices[i + 2]).applyQuaternion(quaternion));
  const worldDimensions = worldBox.getSize(new THREE.Vector3()).toArray();
  return { size, transform, dimensions, vertices, quaternion, support, worldDimensions, extent: Math.max(...worldDimensions) };
}

export function exportTransformedSTL(sourceGeometry, transform) {
  const t = cleanTransform(transform), geometry = sourceGeometry.clone();
  geometry.scale(...t.scale); geometry.applyQuaternion(editQuaternion(t)); geometry.translate(...t.position); geometry.scale(1000, 1000, 1000);
  const mesh = new THREE.Mesh(geometry);
  const data = new STLExporter().parse(mesh, {binary:true});
  geometry.dispose(); mesh.material.dispose();
  return data;
}

export function objectTransformKey(config, index = 0) {
  return index === 1 ? config.test === 'load' ? 'loadBlockTransform' : config.test === 'compare' ? 'compareTransform' : 'transform' : 'transform';
}
export function defaultLoadBlock(config, model = null) {
  const size = config.loadBlockSize || config.size;
  const spec = modelSpec(config, model);
  const t = spec.transform;
  return { size, transform: cleanTransform({ position: [t.position[0], spec.support(spec.quaternion) + spec.support(spec.quaternion, -1) + t.position[1] + config.size * 0.004 + loadShapeSpec(config, cleanTransform()).support(loadShapeSpec(config, cleanTransform()).quaternion), t.position[2]] }) };
}
export function withIndependentObjects(config, model = null) {
  const next = { ...config };
  if (next.test === 'compare') {
    next.compareTransform = cleanTransform(next.compareTransform ?? next.transform);
    if (!Number.isFinite(next.compareSeparation)) {
      const a = modelSpec(next, model), b = modelSpec({ ...next, transform: next.compareTransform }, model);
      next.compareSeparation = Math.max(2.5 * next.size, (a.worldDimensions[2] + b.worldDimensions[2]) * 0.7);
    }
  }
  if (next.test === 'load') {
    const defaults = defaultLoadBlock(next, model);
    next.loadBlockSize ||= defaults.size;
    next.loadBlockTransform = cleanTransform(next.loadBlockTransform || defaults.transform);
  }
  return next;
}
export function getObjectTransform(config, index = 0, model = null) {
  const key = objectTransformKey(config, index);
  if (key === 'loadBlockTransform') return cleanTransform(config[key] || defaultLoadBlock(config, model).transform);
  if (key === 'compareTransform') return cleanTransform(config[key] ?? config.transform);
  return cleanTransform(config.transform);
}
export function setObjectTransform(config, index, value, model = null) {
  const next = withIndependentObjects(config, model);
  next[objectTransformKey(next, index)] = cleanTransform(value);
  return next;
}
export function loadShapeSpec(config, transform) {
  const size=config.loadBlockSize || config.size, shape=config.loadShape || 'plate';
  if(shape==='custom' && config.loadModel) return modelSpec({...config,size,transform},config.loadModel);
  if(shape!=='plate') return modelSpec({...config,size,shape,transform});
  return modelSpec({...config,size,shape:'cube',transform},{dimensions:[.9,.18,.9],vertices:[-.45,-.09,-.45,.45,-.09,-.45,-.45,.09,-.45,.45,.09,-.45,-.45,-.09,.45,.45,-.09,.45,-.45,.09,.45,.45,.09,.45]});
}
export function loadBlockSpec(config, model = null) {
  return loadShapeSpec(config,getObjectTransform(config,1,model));
}
