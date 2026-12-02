import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Upload, FileBox, FileCheck2, LoaderCircle, Rotate3D, TriangleAlert, ShieldCheck, FolderOpen, RefreshCw, Check, Info } from 'lucide-react';
import { MODEL_ACCEPT, UNIT_SCALE, readModel, prepareModel } from './models.js';

function Preview({ model }) {
  const host = useRef();
  useEffect(() => {
    if (!model) return;
    let renderer, observer, controls, frame;
    try {
      const scene = new THREE.Scene(); scene.background = new THREE.Color('#f1f5fb');
      const camera = new THREE.PerspectiveCamera(37, 1, 0.01, 100); camera.position.set(2.3, 1.6, 2.5);
      renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); host.current.appendChild(renderer.domElement);
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(model.positions, 3)); geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#7c9fda', roughness: 0.5, side: THREE.DoubleSide })); scene.add(mesh);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x7a8ca8, 2.7));
      const light = new THREE.DirectionalLight(0xffffff, 2.5); light.position.set(3, 4, 5); scene.add(light);
      const grid = new THREE.GridHelper(5, 25, '#b9c9e4', '#dce4f0'); grid.position.y = -model.dimensions[1] / 2 - 0.003; scene.add(grid);
      controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.minDistance = 1.2; controls.maxDistance = 6;
      observer = new ResizeObserver(() => { if (!host.current) return; const { clientWidth: w, clientHeight: h } = host.current; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }); observer.observe(host.current);
      const loop = () => { controls.update(); renderer.render(scene, camera); frame = requestAnimationFrame(loop); }; loop();
      return () => { cancelAnimationFrame(frame); observer.disconnect(); controls.dispose(); geometry.dispose(); mesh.material.dispose(); grid.geometry.dispose(); grid.material.dispose(); renderer.dispose(); renderer.domElement.remove(); };
    } catch { if (renderer) { renderer.dispose(); renderer.domElement.remove(); } }
  }, [model]);
  return <div className="model-import-preview" ref={host} aria-label="불러올 모델 3D 미리보기"><span><Rotate3D size={14} />드래그해서 모델을 회전해 보세요</span></div>;
}

export default function ModelImport({ initialFile, onApply, loadTest=false }) {
  const input = useRef(); const request = useRef(0);
  const [raw, setRaw] = useState(null), [loading, setLoading] = useState(false), [error, setError] = useState(''), [progress, setProgress] = useState(''), [dragging, setDragging] = useState(false);
  const [unit, setUnit] = useState('mm'), [upAxis, setUpAxis] = useState('z'), [longestMm, setLongestMm] = useState(100);
  useEffect(() => () => { request.current++; }, []);
  async function load(file) {
    if (!file) return;
    const current = ++request.current; setLoading(true); setError(''); setRaw(null);
    try {
      await new Promise(resolve => setTimeout(resolve, 30));
      const result = await readModel(file, text => { if (current === request.current) setProgress(text); });
      if (current !== request.current) return;
      const nativeUnit = result.format === 'GLB' ? 'm' : 'mm';
      setRaw(result); setUnit(nativeUnit); setUpAxis(result.format === 'STL' ? 'z' : 'y');
      setLongestMm(Math.round(Math.max(10, Math.min(3000, Math.max(...result.sourceDimensions) * UNIT_SCALE[nativeUnit] * 1000)) * 100) / 100);
    } catch (e) { if (current === request.current) setError(e.message || '모델을 불러올 수 없습니다. 다른 파일을 선택해 주세요.'); }
    finally { if (current === request.current) setLoading(false); if (input.current) input.current.value = ''; }
  }
  useEffect(() => { if (initialFile) load(initialFile); }, [initialFile]);
  const oriented = useMemo(() => raw ? prepareModel(raw, { unit: 'm', upAxis, longestMm: 1000 }).model : null, [raw, upAxis]);
  const prepared = useMemo(() => {
    const size = Number(longestMm) / 1000;
    return oriented && Number.isFinite(size) && size >= 0.01 && size <= 3 ? { model: { ...oriented, sourceUnit: unit }, size } : null;
  }, [oriented, unit, longestMm]);
  function changeUnit(value) { setUnit(value); setLongestMm(Math.round(Math.max(10, Math.min(3000, Math.max(...raw.sourceDimensions) * UNIT_SCALE[value] * 1000)) * 100) / 100); }
  const handleDrop = e => { e.preventDefault(); setDragging(false); const files = e.dataTransfer.files; if (files.length > 1) { setError('한 번에 모델 파일 하나를 선택해 주세요.'); return; } load(files[0]); };
  return <div className="model-import">
    <input ref={input} type="file" accept={MODEL_ACCEPT} className="hidden" aria-label="3D 모델 파일" onChange={e => load(e.target.files[0])} />
    <p className="import-intro">직접 만든 모델로 재질과 움직임을 실험해 보세요.</p>
    {!raw && <div className={`import-dropzone ${dragging ? 'dragging' : ''}`} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={handleDrop}>
      <div className="import-upload-symbol">{loading ? <LoaderCircle size={31} className="spin" /> : <Upload size={31} />}</div>
      <h3>{loading ? '모델을 불러오고 있어요' : '여기에 3D 파일을 놓아주세요'}</h3>
      <p>{loading ? progress : 'STL · OBJ · GLB · PLY / 최대 30 MB'}</p>
      <button className="button primary" onClick={() => input.current.click()} disabled={loading}><FolderOpen size={17} />내 컴퓨터에서 파일 선택</button>
      <span>STL은 바이너리·텍스트 형식을 모두 지원합니다.</span>
    </div>}
    {error && <div className="import-error" role="alert"><TriangleAlert size={18} /><div><strong>파일을 확인해 주세요</strong><p>{error}</p></div></div>}
    {raw && <>
      <div className="import-file-row"><span className="import-file-icon"><FileCheck2 size={24} /></span><div><strong>{raw.name}</strong><span>{raw.format} · {(raw.fileSize / 1024 / 1024).toFixed(2)} MB · {raw.triangles.toLocaleString()}개 삼각형</span></div><button className="button secondary" onClick={() => input.current.click()} disabled={loading}><RefreshCw size={15} />다른 파일</button></div>
      <div className="import-ready-layout"><div><Preview model={oriented} /><div className="import-preview-caption"><Check size={14} />원본 메시를 미리보고 있어요</div></div>
        <div className="import-options"><h3>크기와 방향 확인</h3><label className="select-label">원본 파일 단위<select aria-label="원본 파일 단위" value={unit} onChange={e => changeUnit(e.target.value)}><option value="mm">밀리미터 (mm)</option><option value="cm">센티미터 (cm)</option><option value="m">미터 (m)</option></select></label><label className="select-label">위쪽 방향<select aria-label="모델 위쪽 방향" value={upAxis} onChange={e => setUpAxis(e.target.value)}><option value="z">Z축 · 일반적인 CAD / STL</option><option value="y">Y축 · 일반적인 3D / GLB</option><option value="x">X축</option></select></label><label className="select-label">가장 긴 길이 (mm)<input aria-label="불러올 모델의 가장 긴 길이" type="number" min="10" max="3000" step="0.1" value={longestMm} onChange={e => setLongestMm(e.target.value === '' ? '' : +e.target.value)} /></label><p className="import-dimensions">{prepared ? prepared.model.dimensions.map(v => (v * prepared.size * 1000).toLocaleString('ko-KR', {maximumFractionDigits:1})).join(' × ') + ' mm' : '10~3,000 mm 사이의 길이를 입력해 주세요.'}</p><p className="import-unit-note">STL·OBJ·PLY는 단위 정보가 없어 직접 확인해야 합니다. 원본에서 사용한 단위를 선택하세요.</p></div>
      </div>
      <div className="import-collision-note"><Info size={17} /><span>화면에는 원본 형상을 표시하고, 충돌은 {loadTest?'닫힌 메시를 복합 입체로 근사합니다. 다리 사이 공간을 유지하며 얇은 구조는 단순화됩니다. 복합 입체를 만들 수 없으면 볼록 껍질로 대체합니다.':`${raw.collisionSimplified?'샘플링한 정점의 ':''}볼록 껍질로 근사합니다. 오목한 부분·구멍·내부 구조는 단순화됩니다.`}</span></div>
      <div className="import-apply"><span><ShieldCheck size={15} />파일은 내 컴퓨터에서 처리됩니다.</span><button className="button primary" disabled={!prepared || loading} onClick={() => onApply(prepared.model, prepared.size)}><FileBox size={18} />이 모델로 실험하기</button></div>
    </>}
    {!raw && <div className="import-bottom-note"><ShieldCheck size={16} /><span>서버 업로드 없이 브라우저에서 처리합니다.<br />GLB는 텍스처를 포함한 비압축 파일을 사용해 주세요.</span></div>}
  </div>;
}
