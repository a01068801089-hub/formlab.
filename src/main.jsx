import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import * as Icons from 'lucide-react';
import { Stage } from './Stage.js';
import ModelImport from './ModelImport.jsx';
import TransformEditor from './TransformEditor.jsx';
import { LoadControls, UpperModelControls, LoadStatus, LOAD_LABELS } from './LoadControls.jsx';
import { loadMassInfo } from './loadGeometry.js';
import { cleanTransform, getObjectTransform, setObjectTransform, objectTransformKey, withIndependentObjects, defaultLoadBlock, modelSpec, loadBlockSpec } from './transforms.js';
import { DEFAULTS, MATERIALS, FLOORS, TESTS, materialSettings } from './data.js';
import './style.css';

const EMPTY = { time: 0, lanes: [], finished: false };
const fmt = (v = 0, digits = 2) => Number(v).toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const Icon = ({ name, size = 18, ...props }) => { const C = Icons[name] || Icons.Box; return <C size={size} strokeWidth={1.7} {...props} />; };
function download(name, text, type = 'application/json') { const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function validateProject(p) {
  if (p?.format !== 'formlab-v1' || !p.config) throw new Error('폼랩 프로젝트 파일이 아닙니다.');
  const c = { ...DEFAULTS };
  const enums = { test: TESTS.map(t => t.id), material: Object.keys(MATERIALS), compareMaterial: Object.keys(MATERIALS), compareTest: ['friction', 'drop', 'slope', 'stability'], shape: ['cube', 'sphere', 'cylinder', 'custom'], floor: Object.keys(FLOORS), loadShape: ['plate','cube','sphere','cylinder','custom'], loadMassMode: ['manual','density'] };
  for (const [k, values] of Object.entries(enums)) if (values.includes(p.config[k])) c[k] = p.config[k];
  const ranges = { mass: [0.1, 20], size: [0.01, 3], friction: [0, 1.5], restitution: [0, 1], elasticity: [0.001, 100000], deformationScale: [1, 1000], force: [0, 150], dropHeight: [0.1, 8], angle: [0, 60], load: [0.01, 2000], gravity: [0.5, 20], duration: [2, 20] };
  for (const [k, [min, max]] of Object.entries(ranges)) if (Number.isFinite(p.config[k])) c[k] = Math.max(min, Math.min(max, p.config[k]));
  c.transform = cleanTransform(p.config.transform);
  for (const key of ['compareTransform','loadBlockTransform']) if (p.config[key]) c[key] = cleanTransform(p.config[key]);
  if (Number.isFinite(p.config.loadBlockSize)) c.loadBlockSize = Math.max(.01,Math.min(3,p.config.loadBlockSize));
  if (Number.isFinite(p.config.compareSeparation)) c.compareSeparation = Math.max(.01,Math.min(50,p.config.compareSeparation));
  if (MATERIALS[p.config.loadBlockMaterial]) c.loadBlockMaterial = p.config.loadBlockMaterial;
  if(Number.isFinite(p.config.loadFriction)) c.loadFriction=Math.max(0,Math.min(1.5,p.config.loadFriction));
  if(Number.isFinite(p.config.loadRestitution)) c.loadRestitution=Math.max(0,Math.min(1,p.config.loadRestitution));
  for (const key of ['compareFriction','compareRestitution','compareElasticity']) if (Number.isFinite(p.config[key])) c[key] = Math.max(key === 'compareElasticity' ? 0.001 : 0, Math.min(key === 'compareFriction' ? 1.5 : key === 'compareRestitution' ? 1 : 100000, p.config[key]));
  function validModel(m) {
    if(!m) return null;

    if (!Array.isArray(m.positions) || m.positions.length < 12 || m.positions.length % 9 || m.positions.length > 1800000 || m.positions.some(v => !Number.isFinite(v) || Math.abs(v) > 1) || !Array.isArray(m.vertices) || m.vertices.length > 90000 || m.vertices.length < 12 || m.vertices.length % 3 || m.vertices.some(v => !Number.isFinite(v) || Math.abs(v) > 1) || !Array.isArray(m.dimensions) || m.dimensions.length !== 3 || m.dimensions.some(v => !Number.isFinite(v) || v < 0.001 || v > 1.01)) throw new Error('프로젝트의 3D 모델 데이터가 올바르지 않습니다.');
    return { name: String(m.name).slice(0, 100), positions: m.positions, vertices: m.vertices, dimensions: m.dimensions, triangles: m.positions.length / 9, format: ['STL','OBJ','GLB','PLY'].includes(m.format) ? m.format : '', sourceUnit: ['mm','cm','m'].includes(m.sourceUnit) ? m.sourceUnit : 'm', upAxis: ['x','y','z'].includes(m.upAxis) ? m.upAxis : 'y', collisionSimplified: !!m.collisionSimplified };
  }
  const model=validModel(p.model);
  if(p.config.loadModel) c.loadModel=validModel(p.config.loadModel);
  if(c.loadShape==='custom' && !c.loadModel) c.loadShape='plate';
  if (c.shape === 'custom' && !model) c.shape = 'cube';
  return { config: withIndependentObjects(c,c.shape === 'custom' ? model : null), model, title: typeof p.title === 'string' ? p.title.slice(0, 80) : '새 프로토타입' };
}
function initialProject() { try { const p = localStorage.getItem('formlab-project'); if (p) return validateProject(JSON.parse(p)); } catch {} return { config: DEFAULTS, model: null, title: '새 프로토타입' }; }

function Range({ label, value, min, max, step = 1, unit, onChange, hint, suffix }) {
  const id = React.useId();
  return <div className="range-field"><div className="field-head"><label htmlFor={id}>{label}{hint && <span className="field-hint" title={hint}><Icon name="Info" size={13} /></span>}</label><div className="number-wrap"><input aria-label={`${label} 값`} type="number" min={min} max={max} step={step} value={value} onChange={e => { if (e.target.value !== '' && Number.isFinite(+e.target.value)) onChange(Math.max(min, Math.min(max, +e.target.value))); }} /><span>{unit}</span></div></div><input id={id} aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} style={{ '--fill': `${(value - min) / (max - min) * 100}%` }} /><div className="range-ends"><span>{min}{suffix}</span><span>{max}{suffix}</span></div></div>;
}

function Chart({ lanes = [], duration = 8 }) {
  const width = 540, height = 94, max = Math.max(1, ...lanes.flatMap(l => l.history?.map(p => p.speed) || []));
  return <svg className="speed-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="시간에 따른 속도 그래프"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3b73f5" stopOpacity=".16" /><stop offset="1" stopColor="#3b73f5" stopOpacity="0" /></linearGradient></defs>{[12, 43, 74].map(y => <line key={y} x1="25" y1={y} x2="535" y2={y} stroke="#e8ecf2" strokeDasharray="3 4" />)}<text x="0" y="16">{fmt(max, 1)}</text><text x="10" y="78">0</text>{[0, 0.25, 0.5, 0.75, 1].map(p => <text key={p} x={25 + p * 500} y="92">{fmt(duration * p, 0)}s</text>)}{lanes.map((l, i) => { const pts = l.history || []; if (!pts.length) return null; const d = pts.map((p, j) => `${j ? 'L' : 'M'} ${25 + p.t / duration * 500} ${74 - p.speed / max * 60}`).join(' '); return <g key={i}>{i === 0 && <path d={`${d} L ${25 + pts.at(-1).t / duration * 500} 74 L 25 74 Z`} fill="url(#chart-fill)" />}<path d={d} fill="none" stroke={i === 0 ? '#3976f2' : '#d69d54'} strokeWidth="2" strokeLinejoin="round" /></g>; })}</svg>;
}

function App() {
  const [initial] = useState(initialProject);
  const [config, setConfig] = useState(initial.config);
  const [model, setModel] = useState(initial.model);
  const [title, setTitle] = useState(initial.title);
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [running, setRunning] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [inspector, setInspector] = useState('object');
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [grid, setGrid] = useState(true);
  const [saved, setSaved] = useState(() => { try { return !!localStorage.getItem('formlab-project'); } catch { return false; } });
  const [importFile, setImportFile] = useState(null);
  const [uploadTarget,setUploadTarget]=useState('bottom');
  const [draggingFile, setDraggingFile] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const selectedRef = useRef(null); selectedRef.current = selectedIndex;
  const [editMode, setEditMode] = useState('translate');
  const [editPreview, setEditPreview] = useState(null);
  const [editHistory, setEditHistory] = useState({past:[],future:[]});
  const [history, setHistory] = useState(() => { try { return JSON.parse(localStorage.getItem('formlab-history') || '[]').slice(0, 20); } catch { return []; } });
  const container = useRef(), stage = useRef(), projectInput = useRef();
  const latest = useRef({ config, title, model }); latest.current = { config, title, model };
  const actualTest = config.test === 'compare' ? config.compareTest : config.test;
  const test = TESTS.find(t => t.id === config.test);
  const lane = snapshot.lanes[0] || {};
  const transform = cleanTransform(config.transform);
  const dims = (model && config.shape === 'custom' ? model.dimensions : [1,1,1]).map((v,i) => v * transform.scale[i]);
  const editingB = config.test === 'compare' && selectedIndex === 1;
  const editingLoadBlock = config.test === 'load' && selectedIndex === 1;
  const selectedTransform = getObjectTransform(config, selectedIndex ?? 0, config.shape === 'custom' ? model : null);
  const objectNames = config.test === 'load' ? ['아래 받침 모델','위 하중 모델'] : config.test === 'compare' ? ['기준 모델 A','비교 모델 B'] : ['제품 모델'];
  const selectedName = objectNames[selectedIndex ?? 0];
  const massInfo=actualTest==='load'?loadMassInfo(config):null;
  const resultObjects=actualTest==='load'?[lane,snapshot.upper].filter(l=>l?.material):snapshot.lanes;
  const activeMaterial = editingLoadBlock ? config.loadBlockMaterial || 'metal' : editingB ? config.compareMaterial : config.material;
  const activeFriction = editingLoadBlock ? config.loadFriction ?? MATERIALS[config.loadBlockMaterial||'metal'].friction : editingB ? config.compareFriction ?? MATERIALS[config.compareMaterial].friction : config.friction;
  const activeRestitution = editingLoadBlock ? config.loadRestitution ?? MATERIALS[config.loadBlockMaterial||'metal'].restitution : editingB ? config.compareRestitution ?? MATERIALS[config.compareMaterial].restitution : config.restitution;
    const changed = (key, value) => { setConfig(c => withIndependentObjects({ ...c, [key]: value, ...(key === 'shape' ? {transform:cleanTransform()} : {}) }, config.shape === 'custom' ? model : null)); setSaved(false); if (['shape','test'].includes(key)) { setEditHistory({past:[],future:[]}); setEditPreview(null); } };
  const changePhysical = (key,value) => changed(editingB ? ({friction:'compareFriction',restitution:'compareRestitution',elasticity:'compareElasticity'})[key] : key,value);
  function commitTransform(value) {
    if (!value) return; const current=latest.current.config, index=selectedRef.current ?? 0, next=cleanTransform(value), previous=getObjectTransform(current,index,latest.current.model);
    if (JSON.stringify(next) === JSON.stringify(previous)) { setEditPreview(null); return; }
    const key=objectTransformKey(current,index);
    setEditHistory(h=>({past:[...h.past,{key,index,value:previous}].slice(-50),future:[]}));
    setConfig(c=>setObjectTransform(c,index,next,c.shape === 'custom' ? latest.current.model : null)); setEditPreview(null); setSaved(false);
  }
  function undoEdit() { const entry=editHistory.past.at(-1); if (!entry) return; const current=getObjectTransform(config,entry.index,model); setEditHistory(h=>({past:h.past.slice(0,-1),future:[{...entry,value:current},...h.future]})); setConfig(c=>({...c,[entry.key]:entry.value})); stage.current?.select(entry.index); setEditPreview(null); setSaved(false); }
  function redoEdit() { const entry=editHistory.future[0]; if (!entry) return; const current=getObjectTransform(config,entry.index,model); setEditHistory(h=>({past:[...h.past,{...entry,value:current}],future:h.future.slice(1)})); setConfig(c=>({...c,[entry.key]:entry.value})); stage.current?.select(entry.index); setEditPreview(null); setSaved(false); }
  function selectModel(index=0) { stage.current?.select(index); }
  function exportEditedModel() { const data=stage.current?.exportEditedSTL(); if (!data) return; download((editingLoadBlock ? '하중-블록' : config.shape === 'custom' ? model?.name?.replace(/\.[^.]+$/,'') || '내-모델' : {cube:'큐브',sphere:'구',cylinder:'원기둥'}[config.shape])+'-편집.stl',data,'model/stl'); notify('이동·회전·형태 변형을 적용한 STL을 mm 단위로 내보냈습니다.'); }

  const notify = msg => setToast(msg);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3200); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement;
    const trap = e => {
      if (e.key !== 'Tab') return;
      const elements = [...document.querySelectorAll('.modal button:not(:disabled), .modal input, .modal select, .modal a')];
      const first = elements[0], last = elements.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.removeEventListener('keydown', trap); previous?.focus(); };
  }, [modal]);
  useEffect(() => {
    try {
      stage.current = new Stage(container.current, s => { setSnapshot(s); setReady(true); }, result => {
        setRunning(false);
        const p = latest.current;
        const entry = { id: Date.now(), date: new Date().toISOString(), title: TESTS.find(t => t.id === p.config.test)?.name, config: { ...p.config }, lanes: result.lanes.map(l => ({ ...l, history: l.history.slice() })), time: result.time };
        setHistory(h => { const next = [entry, ...h].slice(0, 20); try { localStorage.setItem('formlab-history', JSON.stringify(next)); } catch {} return next; });
      }, message => { setError(message); setRunning(false); setReady(false); }, {
        onSelect:index=>{ selectedRef.current=index; setSelectedIndex(index); setEditPreview(null); },
        onCommit:commitTransform, onPreview:setEditPreview, onPause:()=>setRunning(false),
        onReset:()=>notify('모델 편집을 위해 실험을 초기화했습니다.'),
      });
    } catch { setError('3D 화면을 시작할 수 없습니다. WebGL을 지원하는 브라우저에서 다시 열어 주세요.'); }
    return () => stage.current?.dispose();
  }, []);
  useEffect(() => { setRunning(false); setReady(false); setError(''); stage.current?.setExperiment(config, config.shape === 'custom' ? model : null); }, [config, model, resetKey]);
  useEffect(() => { stage.current?.setPlaying(running); }, [running]);
  useEffect(() => { stage.current?.setEditMode(editMode); }, [editMode]);
  useEffect(() => { if (stage.current) stage.current.speed = speed; }, [speed]);
  useEffect(() => { const h=e=>{
    if (e.key === 'Escape') { if (modal) setModal(null); else selectModel(null); }
    const mode={KeyW:'translate',KeyE:'rotate',KeyR:'scale'}[e.code];
    if (!modal && !['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName) && !e.ctrlKey && !e.metaKey && mode) { e.preventDefault(); setEditMode(mode); selectModel(selectedIndex ?? 0); }
    if (e.code === 'Space' && !['INPUT','SELECT','TEXTAREA','BUTTON'].includes(e.target.tagName) && !modal) { e.preventDefault(); togglePlay(); }
  }; window.addEventListener('keydown',h); return ()=>window.removeEventListener('keydown',h); });
  function togglePlay() { if (!ready) return; if (snapshot.finished) { stage.current?.setExperiment(config, config.shape === 'custom' ? model : null).then(() => setRunning(true)); } else setRunning(v => !v); }
  function chooseMaterial(id) { setConfig(c => c.test === 'load' && selectedRef.current === 1 ? {...c,loadBlockMaterial:id,loadFriction:undefined,loadRestitution:undefined} : c.test === 'compare' && selectedRef.current === 1 ? {...c,compareMaterial:id,compareFriction:MATERIALS[id].friction,compareRestitution:MATERIALS[id].restitution,compareElasticity:MATERIALS[id].elasticity} : materialSettings(c, id)); setSaved(false); }
  function saveProject() { try { localStorage.setItem('formlab-project', JSON.stringify({ format: 'formlab-v1', ...latest.current })); setSaved(true); notify('프로젝트를 이 브라우저에 저장했습니다.'); } catch { setModal('project'); notify('저장 공간이 부족합니다. 프로젝트 파일로 내보내 주세요.'); } }
  function openModelImport(file = null,target='bottom') { setUploadTarget(target); setRunning(false); setImportFile(file); setModal('upload'); }
  function applyModel(imported, size) {
    if(uploadTarget==='upper') {setConfig(c=>withIndependentObjects({...c,loadShape:'custom',loadModel:imported,loadBlockSize:size,loadBlockTransform:undefined},c.shape==='custom'?model:null));setEditHistory({past:[],future:[]});setSaved(false);setModal(null);setImportFile(null);notify('위 하중 모델을 불러왔습니다. 위 모델 선택에서 재질과 무게를 설정하세요.');return;}
    setModel(imported); setConfig(c => withIndependentObjects({ ...c, shape: 'custom', size, transform:cleanTransform(), compareTransform:undefined, compareSeparation:undefined, loadBlockTransform:undefined,loadBlockSize:size },imported)); setEditHistory({past:[],future:[]}); setSaved(false); setModal(null); setImportFile(null);
    notify(`${imported.name} 모델을 적용했습니다. 재질을 선택하고 실험을 시작해 보세요.`);
  }
  function dropModel(e) { e.preventDefault(); setDraggingFile(false); if (e.dataTransfer.files.length > 1) { notify('한 번에 모델 파일 하나를 놓아주세요.'); return; } if (e.dataTransfer.files[0]) openModelImport(e.dataTransfer.files[0]); }
  async function importProject(file) {
    if (!file) return;
    try { if (file.size > 60 * 1024 * 1024) throw new Error('60 MB 이하의 프로젝트를 선택해 주세요.'); const p = validateProject(JSON.parse(await file.text())); setConfig(p.config); setModel(p.model); setTitle(p.title); setSaved(false); setModal(null); notify('프로젝트를 불러왔습니다.'); } catch (e) { notify(e.message || '프로젝트를 열 수 없습니다.'); } finally { projectInput.current.value = ''; }
  }
  function placeUpper(eccentric=false) {
    setConfig(c=>{
      const lower=modelSpec(c,c.shape==='custom'?model:null), upper=loadBlockSpec(c,c.shape==='custom'?model:null);
      const t=getObjectTransform(c,1,c.shape==='custom'?model:null);
      t.position=[lower.transform.position[0]+(eccentric?lower.worldDimensions[0]*.6:0),lower.support(lower.quaternion)+lower.support(lower.quaternion,-1)+lower.transform.position[1]+c.size*.004+upper.support(upper.quaternion),lower.transform.position[2]];
      return setObjectTransform(c,1,t,c.shape==='custom'?model:null);
    });setSaved(false);setEditHistory({past:[],future:[]});
  }
  function changeUpperShape(shape) {setConfig(c=>withIndependentObjects({...c,loadShape:shape,loadBlockTransform:undefined},c.shape==='custom'?model:null));setSaved(false);setEditHistory({past:[],future:[]});}
  function exportResults() {
    const data=[['모델','재질','실험','시간(s)','질량(kg)','이동거리(m)','최고속도(m/s)','충돌횟수','최대기울기(도)','하중결과','순간전달력(N)'],...resultObjects.map((l,i)=>[actualTest==='load'?(i===0?'아래 받침':'위 하중'):(i===0?'모델 A':'모델 B'),MATERIALS[l.material].name,test.name,snapshot.time.toFixed(3),l.mass??config.mass,l.distance.toFixed(5),l.maxSpeed.toFixed(5),l.collisions,(l.maxTilt||0).toFixed(3),actualTest==='load'?LOAD_LABELS[snapshot.load?.status]:'',actualTest==='load'?snapshot.load?.force.toFixed(3):''])];
    download('폼랩-실험결과.csv', '\uFEFF' + data.map(row => row.join(',')).join('\r\n'), 'text/csv;charset=utf-8'); notify('현재 실험 결과를 내보냈습니다.');
  }
  function screenshotDownload() { const a = document.createElement('a'); a.download = '폼랩-3D-실험.png'; a.href = stage.current.renderer.domElement.toDataURL('image/png'); a.click(); notify('3D 화면을 이미지로 저장했습니다.'); }

  return <div className="app-shell">
    <input ref={projectInput} className="hidden" type="file" accept=".json" onChange={e => importProject(e.target.files[0])} />
    <header className="topbar">
      <a href="#" className="brand" aria-label="폼랩 홈" onClick={e => { e.preventDefault(); setModal('about'); }}><span className="brand-symbol"><Icon name="Box" size={23} /></span><span>formlab<span className="brand-dot">.</span></span></a>
      <span className="top-divider" /><div className="project-breadcrumb"><span>내 프로젝트</span><span className="slash">/</span><button onClick={() => setModal('project')}>{title}<Icon name="ChevronDown" size={14} /></button></div>
      <div className="top-actions"><span className={`save-state ${saved ? '' : 'unsaved'}`}><Icon name={saved ? 'CloudCheck' : 'Circle'} size={15} />{saved ? '저장됨' : '저장하지 않은 변경'}</span><button className="button secondary" onClick={saveProject}><Icon name="Save" size={16} />프로젝트 저장</button><button className="button primary" onClick={() => openModelImport()}><Icon name="Upload" size={17} />내 모델 불러오기</button><button className="avatar" title="스튜디오 정보" onClick={() => setModal('about')}>디</button></div>
    </header>

    <div className="workspace">
      <aside className="sidebar">
        <div className="workspace-label"><span className="workspace-symbol"><Icon name="FlaskConical" size={19} /></span><div><strong>프로토타이핑 스튜디오</strong><span>아이디어를 실험으로</span></div></div>
        <div className="section-label">테스트 라이브러리<span>6</span></div>
        <nav className="test-nav" aria-label="테스트 종류">{TESTS.map(t => <button key={t.id} className={config.test === t.id ? 'active' : ''} onClick={() => changed('test', t.id)} title={t.brief}><Icon name={t.icon} size={19} /><span>{t.name}</span>{t.id === 'load' ? <span className="tiny-tag">전도</span> : config.test === t.id && <span className="active-mark" />}</button>)}</nav>
        <div className="library-divider" />
        <div className="section-label material-label">재질 라이브러리<Icon name="SwatchBook" size={15} /></div>
        <div className="material-library">{Object.entries(MATERIALS).map(([id, m]) => <button key={id} className={`material-tile ${activeMaterial === id ? 'selected' : ''}`} onClick={() => chooseMaterial(id)} aria-pressed={activeMaterial === id}><div className={`material-preview ${id}`}><span className={`material-orb ${id}`} />{activeMaterial === id && <span className="selected-tick"><Icon name="Check" size={11} /></span>}</div><span>{m.name}</span></button>)}</div>
        <div className="library-note"><Icon name="Info" size={14} /><span>재질을 선택하면 물성이<br />자동으로 적용됩니다.</span></div>
        <div className="sidebar-bottom"><div className="help-card"><span className="help-icon"><Icon name="Lightbulb" size={18} /></span><strong>만들기 전에, 실험하세요.</strong><p>작은 실험이 더 나은<br />제품의 시작이 됩니다.</p><button onClick={() => setModal('help')}>시작 가이드 <Icon name="ExternalLink" size={13} /></button></div><button className="guide-link" onClick={() => setModal('help')}><Icon name="CircleHelp" size={17} />도움말 및 단축키</button></div>
      </aside>

      <main className="main-workspace">
        <div className="workspace-heading"><div><div className="eyebrow">가상 프로토타이핑</div><h1>{test.name}<span className="mode-badge">{actualTest === 'load' ? '하중 · 균형' : '실시간 물리'}</span></h1><p>{test.description}</p></div><div className="workspace-run-actions"><button className="header-play-button" disabled={!ready} onClick={togglePlay} aria-label={running ? '상단 시뮬레이션 일시정지' : '상단 시뮬레이션 시작'}><Icon name={running ? 'Pause' : snapshot.finished ? 'RotateCcw' : 'Play'} size={17} fill={snapshot.finished?'none':'currentColor'} />{running ? '일시정지' : snapshot.finished ? '다시 실험' : '시뮬레이션 시작'}</button><button className="history-button" aria-label="실험 기록" onClick={() => setModal('history')}><Icon name="History" size={17} /><span>실험 기록</span>{history.length > 0 && <b>{history.length}</b>}</button></div></div>
        <div className={`my-model-banner ${config.shape === 'custom' && model ? 'has-model' : ''}`} onDragOver={e => e.preventDefault()} onDrop={dropModel}>
          <span className="my-model-symbol"><Icon name={config.shape === 'custom' ? 'FileBox' : 'FolderOpen'} size={21} /></span>
          <div><strong>{config.shape === 'custom' && model ? model.name : '내가 만든 모델로 실험하기'}</strong><span>{config.shape === 'custom' && model ? `${model.format || '3D 모델'} · ${dims.map(v => fmt(v * config.size * 1000, 1)).join(' × ')} mm · ${model.triangles.toLocaleString()}개 삼각형` : 'STL · OBJ · GLB · PLY 파일을 선택하거나 이곳에 놓아주세요.'}</span></div>
          <button className="button secondary" onClick={() => openModelImport()}><Icon name="Upload" size={15} />{config.shape === 'custom' ? '모델 교체' : '파일 불러오기'}</button>
          {config.shape === 'custom' && <button className="remove-model" aria-label="기본 큐브로 돌아가기" title="기본 큐브로 돌아가기" onClick={() => changed('shape', 'cube')}><Icon name="X" size={17} /></button>}
        </div>
        <div className="experiment-card">
          <div className="viewport-toolbar"><div className="model-selector"><Icon name="Box" size={17} /><select aria-label="기본 모델" value={config.shape} onChange={e => changed('shape', e.target.value)}><option value="cube">큐브</option><option value="sphere">구</option><option value="cylinder">원기둥</option>{model && <option value="custom">{model.name}</option>}</select><span className="toolbar-divider" /><span className="model-dimension">{dims.map(v => fmt(v * config.size * 1000, 1)).join(' × ')} mm</span></div><div className="view-controls"><button className={grid ? 'toggled' : ''} title="격자 표시" aria-label="격자 표시" aria-pressed={grid} onClick={() => { setGrid(v => !v); if (stage.current) stage.current.grid.visible = !grid; }}><Icon name="Grid3X3" size={17} /></button><button title="카메라 초기화" aria-label="카메라 초기화" onClick={() => stage.current?.resetView()}><Icon name="Focus" size={18} /></button><button title="3D 화면 이미지 저장" aria-label="3D 화면 이미지 저장" onClick={screenshotDownload} disabled={!ready}><Icon name="Camera" size={17} /></button><button title="3D 화면 확대" aria-label="3D 화면 확대" onClick={() => { const el = container.current.parentElement; if (!el.requestFullscreen) notify("이 브라우저는 전체 화면을 지원하지 않습니다."); else el.requestFullscreen().catch(() => notify("전체 화면을 열 수 없습니다. 브라우저에서 다시 시도해 주세요.")); }}><Icon name="Maximize2" size={17} /></button></div></div>
          <div className="model-tools"><div className="gumball-modes">{[['select','MousePointer2','선택'],['translate','Move3D','이동'],['rotate','Rotate3D','회전'],['scale','Scaling','형태 변형']].map(([id,icon,label]) => <button key={id} className={editMode === id ? 'active' : ''} aria-label={{select:'모델 선택 도구',translate:'X Y Z 이동 검볼',rotate:'X Y Z 회전 검볼',scale:'X Y Z 형태 변형 검볼'}[id]} aria-pressed={editMode === id} onClick={()=>{setEditMode(id); selectModel(selectedIndex ?? 0);}}><Icon name={icon} size={15} />{{select:'선택',translate:'이동',rotate:'회전',scale:'크기 조절'}[id]}{id !== 'select' && <kbd>{{translate:'W',rotate:'E',scale:'R'}[id]}</kbd>}</button>)}</div><div className="object-picker"><select aria-label="편집할 모델 선택" value={selectedIndex === null ? '' : selectedIndex} onChange={e=>selectModel(e.target.value === '' ? null : +e.target.value)}><option value="">모델 선택</option>{objectNames.map((name,index)=><option key={index} value={index}>{name}</option>)}</select></div></div>
          {objectNames.length > 1 && <div className="model-object-list" aria-label="선택 가능한 물체">{objectNames.map((name,index)=><button key={index} aria-label={`${name} 선택`} aria-pressed={selectedIndex === index} className={selectedIndex === index ? 'active' : ''} onClick={()=>selectModel(index)}><Icon name={config.test === 'load' && index === 1 ? 'Layers' : 'Box'} size={14} />{name}<span>독립 편집</span></button>)}</div>}
          <div className={`viewport ${draggingFile ? 'file-dragging' : ''}`} onDragOver={e => { e.preventDefault(); if (e.dataTransfer.types.includes('Files')) setDraggingFile(true); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDraggingFile(false); }} onDrop={dropModel}>
            <div ref={container} className="three-container" />{draggingFile && <div className="viewport-drop-hint"><Icon name="Upload" size={33} /><strong>놓아서 내 모델 불러오기</strong><span>STL · OBJ · GLB · PLY</span></div>}
            {selectedIndex !== null && <div className="selection-materials"><div><Icon name="MousePointer2" size={13} /><strong>{selectedName}</strong><span>{MATERIALS[activeMaterial].name}</span><button aria-label="모델 선택 해제" onClick={()=>selectModel(null)}><Icon name="X" size={13} /></button></div><div className="quick-materials">{Object.entries(MATERIALS).map(([id,m])=><button key={id} className={activeMaterial === id ? 'active' : ''} aria-label={`선택 모델 재질: ${m.name}`} aria-pressed={activeMaterial === id} onClick={()=>chooseMaterial(id)} title={m.name}><span className={`material-orb ${id}`} /><small>{m.name}</small></button>)}</div></div>}
            <div className={`editor-hint ${actualTest === 'load' ? 'load-editor-hint' : ''}`}>{selectedIndex === null ? '모델을 클릭해 재질과 형태를 편집하세요' : editMode === 'translate' ? '색상 축을 드래그해 이동 · X / Y / Z' : editMode === 'rotate' ? '색상 링을 드래그해 회전' : editMode === 'scale' ? 'R키 · 축 끝 사각형 = 축별 크기 / 가운데 흰 사각형 = 전체 크기' : '모델 선택 · 빈 공간 클릭으로 해제'}</div>
            <div className="viewport-state"><span className={running ? 'live-dot' : 'ready-dot'} /><span>{error ? '초기화 오류' : !ready ? '실험 준비 중' : running ? '시뮬레이션 중' : snapshot.finished ? '실험 완료' : snapshot.time > 0 ? '일시정지' : '실험 준비 완료'}</span></div>
            <div className={`viewport-caption ${selectedIndex !== null ? 'selection-open' : ''}`}><strong>{MATERIALS[config.material].name}</strong><span>{MATERIALS[config.material].tag} · {fmt(config.mass, 1)} kg</span>{config.test === 'compare' && <><span className="vs-line">비교</span><strong>{MATERIALS[config.compareMaterial].name}</strong></>}</div>
            {actualTest === 'friction' && snapshot.time < 0.5 && <div className="force-legend"><span />미는 힘 <strong>{config.force} N</strong><small>0.25초 동안 적용</small></div>}
            {actualTest === 'drop' && <div className="force-legend"><Icon name="ArrowDownToLine" size={16} />낙하 높이 <strong>{config.dropHeight} m</strong></div>}
            {actualTest === 'slope' && <div className="force-legend"><Icon name="Triangle" size={16} />경사각 <strong>{config.angle}°</strong></div>}
            {actualTest === 'stability' && <div className="force-legend"><Icon name="MoveHorizontal" size={16} />상단 외력 <strong>{config.force} N</strong></div>}
            {actualTest === 'load' && <LoadStatus load={snapshot.load} time={snapshot.time}/>}
            <div className="view-cube"><button onClick={() => stage.current?.resetView('top')} title="위에서 보기">상단</button><button onClick={() => stage.current?.resetView('front')} title="정면에서 보기">정면</button><button onClick={() => stage.current?.resetView()} title="입체로 보기">입체</button></div>
            <div className="viewport-bottom"><div className="mouse-hint"><Icon name="Mouse" size={14} /><span>드래그로 회전 <i /> 휠로 확대</span></div><div className="axis"><span className="axis-y">Y</span><span className="axis-z">Z</span><span className="axis-x">X</span><svg viewBox="0 0 50 45"><path d="M25 27V6M25 27L5 36M25 27L45 36" fill="none" strokeWidth="1.5" stroke="#96a4ba" /></svg></div></div>
            {!ready && !error && <div className="viewport-message"><Icon name="LoaderCircle" size={24} className="spin" /><span>3D 실험을 준비하고 있어요</span></div>}
            {error && <div className="viewport-message error"><Icon name="TriangleAlert" size={25} /><p>{error}</p><button className="button secondary" onClick={() => setResetKey(k => k + 1)}>다시 시도</button></div>}
          </div>
          <div className="playback"><button className="play-button" onClick={togglePlay} disabled={!ready} aria-label={running ? '일시정지' : '시뮬레이션 시작'}><Icon name={running ? 'Pause' : snapshot.finished ? 'RotateCcw' : 'Play'} size={18} fill={snapshot.finished?'none':'currentColor'} />{running ? '일시정지' : snapshot.finished ? '다시 실험' : '시뮬레이션 시작'}</button><button className="reset-button" title="시뮬레이션 초기화" aria-label="시뮬레이션 초기화" onClick={() => setResetKey(k => k + 1)}><Icon name="RotateCcw" size={18} /></button><span className="play-divider" /><div className="timeline"><div className="timeline-label"><span>경과 시간</span><strong>{fmt(snapshot.time, 2)} <small>/ {config.duration.toFixed(1)} s</small></strong></div><div className="time-track" role="progressbar" aria-label="실험 진행률" aria-valuenow={snapshot.time} aria-valuemin={0} aria-valuemax={config.duration}><span style={{ width: `${snapshot.time / config.duration * 100}%` }} /><i style={{ left: `${snapshot.time / config.duration * 100}%` }} /></div></div><span className="play-divider" /><div className="speed-control"><Icon name="Gauge" size={16} /><select aria-label="시뮬레이션 속도" value={speed} onChange={e => setSpeed(+e.target.value)}>{[0.25, 0.5, 1, 2, 4].map(s => <option key={s} value={s}>{s}× 속도</option>)}</select></div></div>
        </div>

        <section className="results-panel"><div className="results-heading"><h2><Icon name="ChartNoAxesCombined" size={17} />실험 결과<span>실시간</span></h2><button onClick={() => setModal('results')}>상세 결과 <Icon name="PanelTopOpen" size={14} /></button></div><div className="results-grid"><div className="metric"><span><Icon name="MoveHorizontal" size={15} />{actualTest==='load'?'받침 최대 기울기':'이동 거리'}</span><strong>{fmt(actualTest==='load'?lane.maxTilt:lane.distance)}<small>{actualTest==='load'?'°':'m'}</small></strong><div>{actualTest==='load'?'초기 자세에서 회전한 각도':'수평 이동 경로'}</div></div><div className="metric"><span><Icon name="Gauge" size={15} />{actualTest==='load'?'순간 전달력':'최고 속도'}</span><strong>{fmt(actualTest==='load'?snapshot.load?.force:lane.maxSpeed)}<small>{actualTest==='load'?'N':'m/s'}</small></strong><div>{actualTest==='load'?'위 모델 → 아래 받침':'실험 중 최대 속도'}</div></div><div className="metric"><span><Icon name={actualTest === 'load' ? 'Layers' : actualTest === 'stability' ? 'Scale' : 'Zap'} size={15} />{actualTest === 'load' ? '하중 균형 상태' : actualTest === 'stability' ? '균형 상태' : '충돌 횟수'}</span><strong className={['load','stability'].includes(actualTest) ? 'text-metric' : ''}>{actualTest === 'load' ? LOAD_LABELS[snapshot.load?.status||'ready'] : actualTest === 'stability' ? lane.tilted ? '기울어짐' : '균형 유지' : lane.collisions || 0}<small>{actualTest === 'load' ? '' : actualTest === 'stability' ? '' : '회'}</small></strong><div>{actualTest === 'stability' ? '45° 이상 회전 시 기울어짐' : actualTest === 'load' ? '관찰 시간 내 전도·낙하 이력' : '접촉 시작 이벤트 기준'}</div></div><div className="chart-card"><div><span>속도 변화 <small>m/s</small></span><span className="chart-legend"><i />{MATERIALS[config.material].name}{config.test === 'compare' && <><i className="second" />{MATERIALS[config.compareMaterial].name}</>}</span></div><Chart lanes={snapshot.lanes} duration={config.duration} /></div></div></section>
        <footer className="workspace-footer"><span><Icon name="ShieldCheck" size={12} />설계의 가능성을 탐색하는 가상 실험 도구</span><span>중력 {config.gravity} m/s² <i /> SI 단위계</span></footer>
      </main>

      <aside className="inspector"><div className="inspector-heading"><h2>실험 설정</h2><button title="현재 설정 초기화" aria-label="현재 설정 초기화" onClick={() => { setConfig({ ...DEFAULTS, test: config.test, shape: config.shape }); setSaved(false); notify('실험 설정을 기본값으로 초기화했습니다.'); }}><Icon name="SlidersHorizontal" size={17} /></button></div><div className="inspector-tabs"><button className={inspector === 'object' ? 'active' : ''} onClick={() => setInspector('object')}><Icon name="Box" size={15} />오브젝트</button><button className={inspector === 'environment' ? 'active' : ''} onClick={() => setInspector('environment')}><Icon name="Trees" size={15} />환경</button></div>
        <div className="inspector-scroll">{inspector === 'object' ? <>
          {actualTest==='load' && <LoadControls config={config} info={massInfo} Range={Range} onChange={changed} onPlace={placeUpper} onSelect={selectModel} selected={selectedIndex}/>}
          <TransformEditor value={selectedTransform} preview={editPreview} selected={selectedIndex} onChange={commitTransform} onSelect={()=>selectModel(0)} onUndo={undoEdit} onRedo={redoEdit} canUndo={!!editHistory.past.length} canRedo={!!editHistory.future.length} onExport={exportEditedModel} selectedName={selectedName} worldPosition={editingLoadBlock} onReset={()=>commitTransform(editingLoadBlock ? defaultLoadBlock(config,config.shape === 'custom' ? model : null).transform : cleanTransform())} />
          <div className="property-section"><div className="property-title">재질 설정<span className="small-label">{MATERIALS[activeMaterial].tag}</span></div><div className="selected-material"><div className={`small-material ${activeMaterial}`}><span className={`material-orb ${activeMaterial}`} /></div><div><select aria-label="오브젝트 재질" value={activeMaterial} onChange={e => chooseMaterial(e.target.value)}>{Object.entries(MATERIALS).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}</select><span>{MATERIALS[activeMaterial].detail}</span></div></div></div>
          {config.test === 'compare' && <div className="property-section"><div className="property-title">비교 조건</div><label className="select-label">실험 종류<select value={config.compareTest} aria-label="비교 실험 종류" onChange={e => changed('compareTest', e.target.value)}>{TESTS.filter(t => ['friction', 'drop', 'slope', 'stability'].includes(t.id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label className="select-label">비교할 재질<select value={config.compareMaterial} aria-label="비교할 재질" onChange={e => { const value=e.target.value; setConfig(c=>({...c,compareMaterial:value,compareFriction:null,compareRestitution:null,compareElasticity:null})); setSaved(false); }}>{Object.entries(MATERIALS).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}</select></label><p className="property-note">모델 A·B를 선택해 재질과 물성을 바꿀 수 있습니다. 각 모델의 이동·회전·크기를 독립적으로 편집합니다. 질량·외력·바닥은 공통 조건입니다.</p></div>}
          {!editingLoadBlock && <>
          <div className="property-section"><div className="property-title">기본 물성<Icon name="Settings2" size={15} /></div><Range label="질량" value={config.mass} min={0.1} max={20} step={0.1} unit="kg" onChange={v => changed('mass', v)} hint="질량이 클수록 같은 힘으로 가속하기 어렵습니다." /><Range label="모델 크기" value={Math.round(config.size * Math.max(...(model && config.shape === 'custom' ? model.dimensions : [1,1,1]).map((d,i)=>d*selectedTransform.scale[i])) * 1000)} min={10} max={15000} step={1} unit="mm" onChange={v => { const current=config.size*Math.max(...(model && config.shape === 'custom' ? model.dimensions : [1,1,1]).map((d,i)=>d*selectedTransform.scale[i]))*1000; commitTransform({...selectedTransform,scale:selectedTransform.scale.map(s=>s*v/current)}); }} hint="가장 긴 변의 길이입니다. 불러오기에서 확인한 실제 크기를 사용합니다." /><Range label="마찰계수" value={activeFriction} min={0} max={1.5} step={0.01} unit="μ" onChange={v => changePhysical('friction', v)} hint="오브젝트와 바닥 계수의 평균을 접촉 마찰로 사용합니다." /><Range label="반발계수" value={activeRestitution} min={0} max={1} step={0.01} unit="e" onChange={v => changePhysical('restitution', v)} hint="0은 튀지 않음, 1은 이상적인 탄성 충돌입니다." /></div>
          {actualTest!=='load' && (<div className="property-section"><div className="property-title">{actualTest === 'friction' ? '외력 설정' : actualTest === 'drop' ? '낙하 설정' : actualTest === 'slope' ? '경사면 설정' : actualTest === 'stability' ? '안정성 설정' : '하중 설정'}<Icon name="Move3D" size={16} /></div>{['friction', 'stability'].includes(actualTest) && <><Range label={actualTest === 'stability' ? '상단에 가하는 힘' : '미는 힘'} value={config.force} min={0} max={150} step={1} unit="N" onChange={v => changed('force', v)} /><div className="info-strip"><Icon name="Info" size={14} /><span>{actualTest === 'stability' ? '물체 상단의 98% 높이에' : '물체의 중심 높이에'}<br />0.25초 동안 힘을 가합니다.</span></div></>}{actualTest === 'drop' && <Range label="낙하 높이" value={config.dropHeight} min={0.1} max={8} step={0.1} unit="m" onChange={v => changed('dropHeight', v)} />}{actualTest === 'slope' && <><Range label="경사각" value={config.angle} min={0} max={60} step={1} unit="°" onChange={v => changed('angle', v)} /><div className="info-strip"><Icon name="Info" size={14} /><span>물체는 경사면 위에서<br />추가 외력 없이 출발합니다.</span></div></>}</div>)}
          </>}
          {editingLoadBlock && <UpperModelControls config={config} Range={Range} onChange={changed} onShape={changeUpperShape} onUpload={()=>openModelImport(null,'upper')} onPlace={placeUpper}/>}
          {config.shape === 'custom' && !editingLoadBlock && <div className="info-strip upload-info"><Icon name="Box" size={16} /><span>{model?.name}<br />{model?.triangles.toLocaleString()}개 삼각형 · {actualTest==='load'?(lane.collisionMode||'복합 입체 근사 충돌'):'볼록 껍질 충돌'}<br />{actualTest==='load'?'닫힌 메시를 권장합니다. 얇은 구조는 단순화됩니다.':'오목한 부분과 내부 구조는 단순화됩니다.'}</span></div>}
        </> : <>
          <div className="property-section"><div className="property-title">바닥 재질</div><div className="floor-grid">{Object.entries(FLOORS).map(([id, f]) => <button key={id} className={config.floor === id ? 'selected' : ''} onClick={() => changed('floor', id)}><span className={`floor-swatch ${id}`}>{config.floor === id && <Icon name="Check" size={14} />}</span>{f.name}<small>μ {f.friction}</small></button>)}</div><p className="property-note">접촉 마찰계수 = (오브젝트 마찰계수 + 바닥 마찰계수) ÷ 2</p></div><div className="property-section"><div className="property-title">실험 환경</div><Range label="중력 가속도" value={config.gravity} min={0.5} max={20} step={0.01} unit="m/s²" onChange={v => changed('gravity', v)} /><Range label="실험 시간" value={config.duration} min={2} max={20} step={1} unit="s" onChange={v => changed('duration', v)} /><button className="button secondary full" onClick={() => { setConfig(c => ({ ...c, gravity: 9.81 })); setSaved(false); }}>지구 중력으로 설정</button></div><div className="info-strip"><Icon name="Info" size={15} /><span>모든 실험은 SI 단위계로 계산됩니다. 공기 저항과 온도는 모델링하지 않습니다.</span></div>
        </>}</div>
        <div className="environment-summary"><div><Icon name="Layers" size={16} /><span>현재 바닥</span><button onClick={() => setInspector('environment')}>{FLOORS[config.floor].name}<Icon name="ChevronDown" size={13} /></button></div><div className="surface-line"><span className={`surface-thumb ${config.floor}`} /><span>접촉 마찰계수</span><strong>{fmt((activeFriction + FLOORS[config.floor].friction) / 2, 3)}</strong></div></div>
      </aside>
    </div>
    {toast && <div className="toast" role="status"><Icon name="CircleCheck" size={18} />{toast}<button aria-label="알림 닫기" onClick={() => setToast('')}><Icon name="X" size={15} /></button></div>}

    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}><section className={`modal ${['results', 'history', 'upload'].includes(modal) ? 'wide-modal' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-heading"><div className="modal-heading"><h2 id="modal-heading">{({ upload: uploadTarget==='upper'?'위 하중 모델 불러오기':'아래 제품 모델 불러오기', project: '프로젝트 관리', help: '첫 번째 가상 실험', about: '폼랩 스튜디오', results: '실험 상세 결과', history: '실험 기록' })[modal]}</h2><button autoFocus aria-label="창 닫기" onClick={() => setModal(null)}><Icon name="X" size={20} /></button></div>
      {modal === 'upload' && <ModelImport initialFile={importFile} onApply={applyModel} loadTest={actualTest==='load'} />}
      {modal === 'project' && <><p className="modal-intro">아이디어와 실험 조건을 저장하고 이어서 작업하세요.</p><label className="select-label">프로젝트 이름<input value={title} maxLength={80} onChange={e => { setTitle(e.target.value); setSaved(false); }} /></label><div className="project-options"><button onClick={() => { saveProject(); setModal(null); }}><Icon name="Save" size={22} /><strong>브라우저에 저장</strong><span>이 기기에서 다시 이어서 작업</span></button><button onClick={() => { download(`${title || '폼랩'}-프로젝트.json`, JSON.stringify({ format: 'formlab-v1', ...latest.current })); notify('모델과 설정이 포함된 프로젝트를 내보냈습니다.'); }}><Icon name="Download" size={22} /><strong>파일로 내보내기</strong><span>모델과 모든 실험 설정 포함</span></button><button onClick={() => projectInput.current.click()}><Icon name="FolderOpen" size={22} /><strong>프로젝트 열기</strong><span>저장한 .json 파일 불러오기</span></button></div></>}
      {modal === 'help' && <><p className="modal-intro">만들기 전에, 움직임부터 확인하세요.</p><div className="guide-steps"><div><Icon name="Box" size={24} /><div><h3>모델을 준비하세요</h3><p>상단의 내 모델 불러오기에서 STL·OBJ·GLB·PLY를 선택하거나 실험 화면에 파일을 놓아주세요. 미리보기에서 원본 단위와 방향, 실제 크기를 확인하고 적용합니다.</p></div></div><div><Icon name="SwatchBook" size={24} /><div><h3>화면에서 모델을 편집하세요</h3><p>모델을 클릭하면 재질 바로 선택과 검볼이 나타납니다. 이동(W)·회전(E)·크기 조절(R) 도구에서 X·Y·Z 축을 드래그하거나 오른쪽 수치를 입력하세요. 축별 변형은 늘이기·줄이기이며 충돌 형상에도 적용됩니다.</p></div></div><div><Icon name="Play" size={24} /><div><h3>재생하고 비교하세요</h3><p>스페이스로 재생·일시정지, 드래그로 회전, 휠로 확대합니다. 실험을 완료하면 기록에 자동으로 남습니다.</p></div></div></div><div className="notice"><Icon name="Info" size={18} /><p>재질 물성은 탐색용 대표값입니다. 마찰·충돌·전도는 강체 모델로, 하중 실험에서는 두 강체가 서로 누르는 접촉과 전도를 계산합니다. 재료의 휨·파손은 계산하지 않습니다. 정밀 구조 해석, 파손 예측, 제품의 안전 인증을 제공하지 않습니다. 실제 시제품의 결과와 차이가 있을 수 있습니다.</p></div><button className="button primary full" onClick={() => setModal(null)}>실험 시작하기</button></>}
      {modal === 'about' && <><div className="about-brand"><span className="brand-symbol"><Icon name="Box" size={30} /></span><h3>formlab.</h3></div><p className="modal-intro">제품디자이너를 위한 가상 프로토타이핑 스튜디오.<br />작은 실험으로 제품의 가능성을 발견하세요.</p><div className="notice"><Icon name="Info" size={18} /><p>대표 물성을 사용한 강체 물리 실험 도구입니다. 업로드 모델은 볼록 껍질로 충돌을 근사하며, 하중 실험은 강체의 균형과 전도를 관찰하며 휨·파손·허용 하중은 계산하지 않습니다. 구조 해석과 안전성 검증에는 전문 도구 및 실제 시험이 필요합니다.</p></div><button className="button secondary full" onClick={() => setModal('help')}>사용 가이드 보기</button></>}
      {modal === 'results' && <><p className="modal-intro">{test.name} · {fmt(snapshot.time)}초 {snapshot.finished ? '· 실험 완료' : '· 현재 시점'}<br />{MATERIALS[config.material].name} / 질량 {config.mass} kg / 바닥 {FLOORS[config.floor].name}</p><div className="results-table-wrap"><table><thead><tr><th>측정 항목</th>{resultObjects.map((l, i) => <th key={i}>{actualTest==='load'?(i===0?'아래 받침':'위 하중'):MATERIALS[l.material].name}{actualTest==='load'?'':i===0?' · A':' · B'}</th>)}</tr></thead><tbody>{[['질량','mass','kg'], ['최대 기울기','maxTilt','°'], ['수평 이동 거리', 'distance', 'm'], ['현재 속도', 'speed', 'm/s'], ['최고 속도', 'maxSpeed', 'm/s'], ['충돌 횟수', 'collisions', '회'], ['최대 충돌 수직 속도', 'maxImpact', 'm/s'], ...(actualTest === 'drop' ? [['최대 반발 높이', 'peakBounce', 'm']] : [])].map(([label, key, unit]) => <tr key={key}><td>{label}</td>{resultObjects.map((l, i) => <td key={i}>{fmt(l[key], key === 'collisions' ? 0 : 3)} <small>{unit}</small></td>)}</tr>)}{actualTest === 'stability' && <tr><td>45° 이상 기울어짐</td>{resultObjects.map((l, i) => <td key={i}>{l.tilted ? '있음' : '없음'}</td>)}</tr>}{actualTest==='load' && <><tr><td>하중 균형 결과</td><td colSpan={2}>{LOAD_LABELS[snapshot.load?.status||'ready']}</td></tr><tr><td>순간 / 최대 전달력</td><td colSpan={2}>{fmt(snapshot.load?.force)} / {fmt(snapshot.load?.peakForce)} N</td></tr></>}</tbody></table></div><Chart lanes={snapshot.lanes} duration={config.duration} /><p className="property-note">충돌은 접촉 시작 이벤트를 집계합니다. 최대 충돌 속도는 접촉 직전 수직 속도입니다. 이 결과는 설계 탐색용이며 공학적 검증을 대신하지 않습니다.</p><button className="button primary" onClick={exportResults} disabled={!snapshot.lanes.length}><Icon name="Download" size={16} />결과 CSV 내보내기</button></>}
      {modal === 'history' && <>{history.length ? <><p className="modal-intro">완료한 실험 {history.length}개 · 이 브라우저에 최근 20개까지 저장됩니다.</p><div className="history-list">{history.map(h => <div key={h.id}><span className="history-icon"><Icon name={TESTS.find(t => t.id === h.config.test)?.icon} size={20} /></span><div><strong>{h.title}</strong><span>{MATERIALS[h.config.material]?.name} · {h.config.mass} kg · {new Date(h.date).toLocaleString('ko-KR')}</span></div><div className="history-result"><strong>{fmt(h.lanes[0]?.distance)} m</strong><span>최고 {fmt(h.lanes[0]?.maxSpeed)} m/s</span></div><button className="button secondary" onClick={() => { const next = { ...DEFAULTS, ...h.config }; if (next.shape === 'custom' && !model) { next.shape = 'cube'; notify('원본 모델이 없어 큐브로 조건을 불러왔습니다.'); } else notify('실험 조건을 불러왔습니다.'); setConfig(next); setSaved(false); setModal(null); }}>조건 불러오기</button></div>)}</div></> : <div className="empty-history"><Icon name="FlaskConical" size={40} /><h3>아직 완료한 실험이 없어요</h3><p>시뮬레이션이 끝나면 측정 결과와<br />실험 조건이 자동으로 저장됩니다.</p><button className="button primary" onClick={() => setModal(null)}>첫 실험 시작하기</button></div>}</>}
    </section></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
