import React, { useEffect, useState } from 'react';
import { Move3D, Rotate3D, Scaling, Undo2, Redo2, RotateCcw, Download } from 'lucide-react';
import { cleanTransform } from './transforms.js';

function AxisNumber({ value, label, min, max, step, onChange }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(Math.round(value * 1000) / 1000)), [value]);
  function commit() { const n = Number(text); if (text.trim() && Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n))); else setText(String(value)); }
  return <input aria-label={label} type="number" min={min} max={max} step={step} value={text} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(String(value)); e.currentTarget.blur(); } }} />;
}
export default function TransformEditor({ value, preview, selected, onChange, onSelect, onUndo, onRedo, canUndo, canRedo, onExport, selectedName, worldPosition, onReset }) {
  const t = cleanTransform(preview || value);
  function update(key, axis, n) { const next = cleanTransform(value); next[key][axis] = key === 'position' ? n / 1000 : n; onChange(next); }
  const groups = [
    { key: 'position', title: worldPosition ? '위 모델 위치' : '시작 위치에서 이동', unit: 'mm', icon: Move3D, label: '이동', min: -10000, max: 10000, step: 1 },
    { key: 'rotation', title: '축별 회전', unit: '°', icon: Rotate3D, label: '회전', min: -360, max: 360, step: 1 },
    { key: 'scale', title: '크기 조절 · 축별 배율', unit: '×', icon: Scaling, label: '배율', min: 0.1, max: 5, step: 0.1 },
  ];
  return <section className="transform-editor"><div className="property-title">검볼 편집<div className="edit-history"><button aria-label="편집 되돌리기" title="편집 되돌리기" onClick={onUndo} disabled={!canUndo}><Undo2 size={15} /></button><button aria-label="편집 다시 실행" title="편집 다시 실행" onClick={onRedo} disabled={!canRedo}><Redo2 size={15} /></button></div></div>
    {selected === null ? <button className="select-model-prompt" onClick={onSelect}><Move3D size={21} /><span>화면의 모델을 클릭하거나<br /><strong>여기를 눌러 모델 선택</strong></span></button> : <>
      <div className="selected-object-label"><span />{selectedName || '모델 선택됨'} · 독립 편집</div>
      <div className="scale-guide"><kbd>R</kbd><span>크기 조절: 축 끝 사각형을 드래그<br /><strong>가운데 흰 사각형은 전체 크기</strong></span></div>
      <div className="uniform-size-buttons"><button aria-label="선택 모델 10퍼센트 작게" onClick={()=>onChange({...cleanTransform(value),scale:cleanTransform(value).scale.map(v=>v*.9)})}>− 10% 작게</button><button aria-label="선택 모델 10퍼센트 크게" onClick={()=>onChange({...cleanTransform(value),scale:cleanTransform(value).scale.map(v=>v*1.1)})}>+ 10% 크게</button></div>
      {groups.map(g => <div className="transform-group" key={g.key}><label><g.icon size={14} />{g.title}<span>{g.unit}</span></label><div className="axis-numbers">{['X','Y','Z'].map((axis, i) => <div key={axis} className={`axis-number axis-${axis.toLowerCase()}`}><span>{axis}</span><AxisNumber label={`${axis}축 ${g.label}`} value={t[g.key][i] * (g.key === 'position' ? 1000 : 1)} min={g.key === 'position' && i === 1 ? 0 : g.min} max={g.max} step={g.step} onChange={v => update(g.key, i, v)} /></div>)}</div></div>)}
      <div className="transform-actions"><button onClick={onReset}><RotateCcw size={14} />선택 모델 초기화</button><button onClick={onExport}><Download size={14} />편집 모델 STL</button></div>
      <p className="transform-note">선택한 물체만 편집합니다. 다른 물체의 위치·회전·크기는 유지됩니다. 질량은 물성 설정을 따르며, 편집 시 실험을 초기화합니다.</p>
    </>}
  </section>;
}
