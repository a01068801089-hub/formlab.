import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { Experiment, initPhysics, STEP } from './physics.js';
import { MATERIALS, FLOORS } from './data.js';
import { cleanTransform, exportTransformedSTL, getObjectTransform, withIndependentObjects, loadBlockSpec } from './transforms.js';

function woodTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#c7a277'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 130; i++) {
    const y = i * 2; ctx.strokeStyle = `rgba(83,49,19,${0.04 + (i % 7) * 0.015})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(80, y + Math.sin(i) * 12, 170, y - 6, 256, y + 2); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export class Stage {
  constructor(container, onSample, onFinish, onError, editor = {}) {
    this.container = container; this.onSample = onSample; this.onFinish = onFinish; this.onError = onError;
    this.editor = editor; this.selectedIndex = null; this.editMode = 'translate';
    this.running = false; this.speed = 1; this.disposed = false; this.serial = 0; this.acc = 0;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1;
    container.appendChild(this.renderer.domElement); this.renderer.domElement.setAttribute('aria-label', '실시간 3D 실험 화면. 마우스로 회전하고 휠로 확대할 수 있습니다.');
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#f1f3f6'); this.scene.fog = new THREE.Fog('#f1f3f6', 18, 55);
    this.camera = new THREE.PerspectiveCamera(37, 1, 0.05, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI / 2 - 0.025; this.controls.minDistance = 2; this.controls.maxDistance = 40;
    this.scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x929ba9, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 3.5); sun.position.set(-3, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -12; sun.shadow.camera.right = 12; sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12; sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0001; sun.shadow.radius = 4; this.scene.add(sun); this.scene.add(sun.target); this.sun = sun;
    const fill = new THREE.DirectionalLight(0xd2e2ff, 2); fill.position.set(5, 3, -4); this.scene.add(fill);
    const pmrem = new THREE.PMREMGenerator(this.renderer); const room = new RoomEnvironment(); this.env = pmrem.fromScene(room); this.scene.environment = this.env.texture; room.dispose(); pmrem.dispose();
    this.wood = woodTexture();
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(100000, 100000), new THREE.MeshStandardMaterial({ color: '#e8eaee', roughness: 0.85 })); this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.scene.add(this.ground);
    this.grid = new THREE.GridHelper(120, 120, '#c9cfd9', '#d9dee6'); this.grid.position.y = 0.002; this.grid.material.transparent = true; this.grid.material.opacity = 0.6; this.scene.add(this.grid);
    this.content = new THREE.Group(); this.scene.add(this.content);
    this.transform = new TransformControls(this.camera, this.renderer.domElement); this.transform.setSize(0.85); this.transform.setSpace('world'); this.scene.add(this.transform.getHelper());
    this.selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x4c83ed); this.selectionBox.visible = false; this.selectionBox.material.depthTest = false; this.selectionBox.material.transparent = true; this.selectionBox.material.opacity = 0.7; this.selectionBox.renderOrder = 999; this.scene.add(this.selectionBox);
    this.transform.addEventListener('dragging-changed', e => { this.controls.enabled = !e.value; });
    this.transform.addEventListener('mouseDown', () => { this.gizmoEngaged = true; this.running = false; this.editor.onPause?.(); });
    this.transform.addEventListener('objectChange', () => { if (this.transform.dragging) { const t = this.readTransform(); this.editor.onPreview?.(t); } });
    this.transform.addEventListener('mouseUp', () => { const t = this.readTransform(); if (t) this.editor.onCommit?.(t); });
    this.pointerDown = e => { this.pointerStart = [e.clientX, e.clientY]; };
    this.pointerUp = e => {
      if (this.gizmoEngaged) { this.gizmoEngaged = false; return; }
      if (!this.pointerStart || Math.hypot(e.clientX - this.pointerStart[0], e.clientY - this.pointerStart[1]) > 5 || e.button !== 0) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), this.camera);
      const hit = ray.intersectObjects(this.selectables || [], false)[0];
      this.select(hit ? this.selectables.indexOf(hit.object) : null);
    };
    this.renderer.domElement.addEventListener('pointerdown', this.pointerDown); this.renderer.domElement.addEventListener('pointerup', this.pointerUp);
    this.resize = new ResizeObserver(() => { const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }); this.resize.observe(container);
    this.resetView(); this.last = performance.now(); this.loop = this.loop.bind(this); this.frame = requestAnimationFrame(this.loop);
  }
  select(index) {
    this.selectedIndex = Number.isInteger(index) && this.selectables?.[index] ? index : null;
    this.editor.onSelect?.(this.selectedIndex);
    if (this.selectedIndex !== null) {
      this.running = false; this.editor.onPause?.();
      if (this.exp?.time > 0) { this.editor.onReset?.(); this.setExperiment(this.config, this.model, { preserveCamera: true }); return; }
    }
    this.attachGumball();
  }
  setEditMode(mode) { this.editMode = mode; this.transform.setMode(mode === 'select' ? 'translate' : mode); this.transform.setSpace(mode === 'scale' ? 'local' : 'world'); this.attachGumball(); }
  setPlaying(running) { this.running = running; this.attachGumball(); }
  attachGumball() {
    this.transform.detach();
    const selected = this.selectedIndex !== null ? this.selectables?.[this.selectedIndex] : null;
    if (selected && !this.running && this.exp?.time === 0 && this.editMode !== 'select') this.transform.attach(selected);
    this.selectionBox.visible = !!selected;
    if (selected) this.selectionBox.setFromObject(selected);
  }
  readTransform() {
    const mesh = this.selectables?.[this.selectedIndex], lane = this.exp?.lanes[this.selectedIndex];
    if (!mesh) return null;
    const block = this.exp?.test === 'load' && this.selectedIndex === 1;
    if (!block && !lane) return null;
    const old = getObjectTransform(this.config, this.selectedIndex, this.model);
    const q = !block && this.exp.test === 'slope' ? new THREE.Quaternion().copy(this.exp.rampRotation).invert().multiply(mesh.quaternion) : mesh.quaternion.clone();
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    const round = v => Math.round(v * 1e6) / 1e6;
    return cleanTransform({ position: (block ? mesh.position.toArray() : [old.position[0] + mesh.position.x - lane.start.x, old.position[1] + mesh.position.y - lane.start.y, old.position[2] + mesh.position.z - lane.start.z]).map(round), rotation: [e.x, e.y, e.z].map(v => round(THREE.MathUtils.radToDeg(v))), scale: mesh.scale.toArray().map(v => round(Math.abs(v))) });
  }
  exportEditedSTL() {
    const index = this.selectedIndex ?? 0, mesh = this.selectables?.[index]; if (!mesh) return null;
    return exportTransformedSTL(mesh.geometry, getObjectTransform(this.config,index,this.model));
  }
  resetView(mode = 'perspective') {
    const slope = this.exp?.test === 'slope', compare = this.config?.test === 'compare';
    let size = this.exp?.spec.extent || this.config?.size || 1;
    const modelHeight = this.exp?.dimensions[1] || size;
    const p = this.exp?.test === 'load' && this.selectedIndex === 1 ? this.weight?.position : this.exp?.snapshot().lanes[this.selectedIndex ?? 0]?.position;
    const target = new THREE.Vector3(p?.x || 0, slope ? this.exp.rampY : this.exp?.test === 'drop' ? (this.config.dropHeight + modelHeight) / 2 + (this.config.transform?.position?.[1] || 0) : p?.y || modelHeight * 0.45, this.config?.transform?.position?.[2] || 0);
    if(this.exp?.test==='load' && this.weight) {const bounds=new THREE.Box3().setFromObject(this.meshes[0]);bounds.union(new THREE.Box3().setFromObject(this.weight));bounds.getCenter(target);size=Math.max(size,...bounds.getSize(new THREE.Vector3()).toArray());}
    this.controls.target.copy(target);
    const d = (compare ? 1.25 : 1) * Math.max(size, this.exp?.test === 'drop' ? (this.config.dropHeight + modelHeight) / 3 : 0.01);
    this.camera.near = Math.max(0.0001, size * 0.02);
    this.controls.minDistance = size * 1.2; this.controls.maxDistance = Math.max(40, size * 40);
    if (mode === 'top') this.camera.position.copy(target).add(new THREE.Vector3(0.01, 9 * d, 0.01));
    else if (mode === 'front') this.camera.position.copy(target).add(new THREE.Vector3(0, 1.2 * d, 8 * d));
    else this.camera.position.copy(target).add(new THREE.Vector3(5.5 * d, 3.8 * d, 6.2 * d));
    this.camera.zoom = this.exp?.test==='load' ? 2.3 : slope ? 1 : this.exp?.test === 'drop' ? 1.2 : compare ? 1.25 : 1.75;
    this.camera.updateProjectionMatrix(); this.camera.lookAt(target); this.controls.update();
  }
  clearContent() {
    this.content.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) { const ms = Array.isArray(n.material) ? n.material : [n.material]; ms.forEach(m => m.dispose()); } });
    this.content.clear();
  }
  async setExperiment(config, model, options = {}) {
    config = withIndependentObjects(config, model);
    const resetCamera = !this.exp || this.config?.shape !== config.shape || this.config?.size !== config.size || this.config?.test !== config.test || this.model !== model || (config.test==='load' && (this.config?.loadBlockSize!==config.loadBlockSize || this.config?.loadShape!==config.loadShape || this.config?.loadModel!==config.loadModel));
    const oldPosition = cleanTransform(this.config?.transform).position;
    const newPosition = cleanTransform(config.transform).position;
    const cameraShift = new THREE.Vector3(...newPosition.map((v, i) => v - oldPosition[i]));
    const request = ++this.serial; this.running = false; this.config = config; this.model = model; this.transform.detach();
    try {
      await initPhysics(); if (this.disposed || request !== this.serial) return;
      this.exp?.free(); this.exp = null; this.exp = new Experiment(config, model); this.clearContent(); this.acc = 0;
      this.grid.scale.setScalar(config.size); this.grid.position.set(0, 0.002 * config.size, 0);
      this.ground.material.color.set(FLOORS[config.floor].color).lerp(new THREE.Color('#eff1f5'), 0.62);
      this.ground.material.roughness = config.floor === 'glass' ? 0.12 : config.floor === 'metal' ? 0.3 : 0.9;
      this.ground.material.metalness = config.floor === 'metal' ? 0.5 : 0;
      this.ground.material.map = config.floor === 'wood' ? this.wood : null; this.ground.material.needsUpdate = true;
      this.meshes = this.exp.lanes.map(lane => {
        let geometry;
        if (model) { geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(model.positions, 3)); geometry.computeVertexNormals(); geometry.scale(config.size, config.size, config.size); }
        else if (config.shape === 'sphere') geometry = new THREE.SphereGeometry(config.size / 2, 48, 32);
        else if (config.shape === 'cylinder') geometry = new THREE.CylinderGeometry(config.size / 2, config.size / 2, config.size, 48);
        else geometry = new RoundedBoxGeometry(config.size, config.size, config.size, 3, config.size * 0.018);
        const m = MATERIALS[lane.material];
        const mat = new THREE.MeshStandardMaterial({ color: m.color, roughness: m.roughness, metalness: m.metalness, map: lane.material === 'wood' ? this.wood : null });
        const mesh = new THREE.Mesh(geometry, mat); mesh.castShadow = true; mesh.receiveShadow = true; this.content.add(mesh);
        if (!model && config.shape === 'cube') { const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(config.size * 1.002, config.size * 1.002, config.size * 1.002)), new THREE.LineBasicMaterial({ color: '#8babe4', transparent: true, opacity: 0.55 })); mesh.add(edges); }
        return mesh;
      });
      if (this.exp.test === 'slope') {
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(8 * config.size, 0.2 * config.size, this.exp.rampWidth), new THREE.MeshStandardMaterial({ color: FLOORS[config.floor].color, roughness: 0.7, map: config.floor === 'wood' ? this.wood : null }));
        ramp.position.set(0, this.exp.rampY, 0); ramp.quaternion.copy(this.exp.rampRotation); ramp.receiveShadow = true; ramp.castShadow = true; this.content.add(ramp);
        const outline = new THREE.LineSegments(new THREE.EdgesGeometry(ramp.geometry), new THREE.LineBasicMaterial({ color: '#a8b5c8' })); ramp.add(outline);
      }
      if (this.exp.test === 'friction' || this.exp.test === 'stability') {
        this.arrows = this.exp.lanes.map(l => { const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(l.start.x - config.size * 1.7, l.start.y + (this.exp.test === 'stability' ? this.exp.dimensions[1] * 0.48 : 0), l.start.z), config.size, 0x3573f2, config.size * 0.22, config.size * 0.12); this.content.add(a); return a; });
      } else this.arrows = [];
      if (this.exp.test === 'load') {
        const size=config.loadBlockSize || config.size, m=MATERIALS[config.loadBlockMaterial || 'metal'];
        let geometry;
        if(config.loadShape==='custom' && config.loadModel) {geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(config.loadModel.positions,3));geometry.computeVertexNormals();geometry.scale(size,size,size);}
        else if(config.loadShape==='sphere') geometry=new THREE.SphereGeometry(size/2,48,32);
        else if(config.loadShape==='cylinder') geometry=new THREE.CylinderGeometry(size/2,size/2,size,48);
        else geometry=new THREE.BoxGeometry(...(config.loadShape==='cube'?[size,size,size]:[size*.9,size*.18,size*.9]));
        this.weight=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:m.color,metalness:m.metalness,roughness:m.roughness,map:config.loadBlockMaterial==='wood'?this.wood:null}));
        this.weight.name='위 하중 모델';this.weight.castShadow=true;this.weight.receiveShadow=true;this.content.add(this.weight);
      } else this.weight = null;
      this.selectables = this.weight ? [...this.meshes, this.weight] : this.meshes;
      this.trails = this.exp.lanes.map((l, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(600), 3)); g.setDrawRange(0, 0); const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: i === 0 ? '#3b78f3' : '#ce9755', transparent: true, opacity: 0.6 })); this.content.add(line); return { line, points: [] }; });
      if (this.selectedIndex !== null && !this.selectables[this.selectedIndex]) { this.selectedIndex = null; this.editor.onSelect?.(null); }
      const snap = this.exp.snapshot(); this.sync(snap); this.onSample(snap); this.attachGumball(); if (resetCamera && !options.preserveCamera) this.resetView(); else if (!['load','compare'].includes(config.test) && cameraShift.length() > this.exp.spec.extent * 0.5) { this.controls.target.add(cameraShift); this.camera.position.add(cameraShift); }
    } catch (e) { this.onError(e.message || '3D 실험을 초기화하지 못했습니다.'); }
  }
  sync(snap) {
    snap.lanes.forEach((l, i) => {
      const mesh = this.meshes[i]; mesh.position.copy(l.position); mesh.quaternion.copy(l.rotation);
      const visualStrain = Math.min(0.55, l.compression * this.config.deformationScale);
      const scale = getObjectTransform(this.config, i, this.model).scale;
      mesh.scale.set(scale[0], scale[1] * (1 - visualStrain), scale[2]); if (visualStrain) mesh.position.y -= this.exp.dimensions[1] * visualStrain / 2;
      const trail = this.trails[i];
      if (snap.time > 0 && Math.round(snap.time / STEP) % 12 === 0 && trail.points.length < 600) { trail.points.push(l.position.x, this.config.size * 0.012, l.position.z); trail.line.geometry.attributes.position.array.set(trail.points); trail.line.geometry.attributes.position.needsUpdate = true; trail.line.geometry.setDrawRange(0, trail.points.length / 3); }
    });
    if (this.weight) {
      const spec = loadBlockSpec(this.config,this.model);
      if(snap.upper) {this.weight.position.copy(snap.upper.position);this.weight.quaternion.copy(snap.upper.rotation);} else {this.weight.position.fromArray(spec.transform.position);this.weight.quaternion.copy(spec.quaternion);} this.weight.scale.fromArray(spec.transform.scale);
    }
    this.arrows?.forEach(a => { a.visible = snap.time < 0.5; });
    if (snap.time > 0) {
      const x = snap.lanes.reduce((sum, l) => sum + l.position.x, 0) / snap.lanes.length;
      if (Math.abs(x - this.controls.target.x) > 2.4 * this.config.size) {
        const delta = (x - this.controls.target.x) * 0.025;
        this.controls.target.x += delta; this.camera.position.x += delta;
      }
      this.grid.position.x = Math.round(x / (20 * this.config.size)) * 20 * this.config.size;
      this.sun.position.x = x - 3; this.sun.target.position.x = x;
    }
  }
  loop(now) {
    if (this.disposed) return;
    const dt = Math.min((now - this.last) / 1000, 0.06); this.last = now;
    if (this.exp && this.running) {
      this.acc += dt * this.speed;
      while (this.acc >= STEP) {
        const s = this.exp.step(); this.sync(s); this.acc -= STEP;
        if (s.finished) { this.running = false; this.acc = 0; this.onSample(s); this.onFinish(s); break; }
      }
      if (!this.lastSample || now - this.lastSample > 80) { this.onSample(this.exp.snapshot()); this.lastSample = now; }
    }
    if (this.selectedIndex !== null && this.selectables?.[this.selectedIndex]) this.selectionBox.setFromObject(this.selectables[this.selectedIndex]);
    this.controls.update(); this.renderer.render(this.scene, this.camera); this.frame = requestAnimationFrame(this.loop);
  }
  dispose() { this.disposed = true; this.serial++; cancelAnimationFrame(this.frame); this.resize.disconnect(); this.renderer.domElement.removeEventListener('pointerdown', this.pointerDown); this.renderer.domElement.removeEventListener('pointerup', this.pointerUp); this.transform.dispose(); this.selectionBox.geometry.dispose(); this.selectionBox.material.dispose(); this.controls.dispose(); this.exp?.free(); this.clearContent(); this.ground.geometry.dispose(); this.ground.material.dispose(); this.grid.geometry.dispose(); this.grid.material.dispose(); this.env.dispose(); this.wood.dispose(); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
