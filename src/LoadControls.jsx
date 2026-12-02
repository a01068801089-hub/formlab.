import React from 'react';
import { Layers, Crosshair, MoveHorizontal, Upload, Weight, Info } from 'lucide-react';
import { MATERIALS } from './data.js';

export const LOAD_LABELS={ready:'실험 준비',observing:'하중 관찰 중',stable:'균형 유지',toppled:'받침 모델 전도',dropped:'위 모델 낙하',unsettled:'균형 미확정'};
const number=(v,d=2)=>Number(v||0).toLocaleString('ko-KR',{maximumFractionDigits:d});

export function LoadControls({config,info,Range,onChange,onPlace,onSelect,selected}) {
  return <section className="load-controls">
    <div className="load-controls-title"><Layers size={17}/><strong>위 모델의 하중</strong><span>중력 · 접촉</span></div>
    <p>위 모델을 올려놓고 아래 받침의 균형을 관찰하세요.</p>
    <div className="load-mass-modes" aria-label="위 모델 무게 계산 방식">
      <button aria-pressed={!info.automatic} onClick={()=>onChange('loadMassMode','manual')}>무게 직접 입력</button>
      <button aria-pressed={info.automatic} onClick={()=>onChange('loadMassMode','density')}>재질 · 부피로 계산</button>
    </div>
    <div className="load-mass-readout"><Weight size={19}/><div><strong>{number(info.mass,3)} <small>kg</small></strong><span>{MATERIALS[config.loadBlockMaterial||'metal'].name} · {number(info.volume*1e6,1)} cm³{info.approximate?' · 근사 부피':''}</span></div></div>
    {info.automatic ? <p className="load-density-note">대표 밀도 {number(info.density)} kg/m³ × 부피. 재질과 크기를 바꾸면 무게가 달라집니다.</p> : <Range label="위 모델 무게" value={config.load} min={0.01} max={2000} step={0.01} unit="kg" onChange={v=>onChange('load',v)}/>}
    <div className="load-place-buttons"><button onClick={()=>onPlace(false)}><Crosshair size={15}/>중앙에 올리기</button><button onClick={()=>onPlace(true)}><MoveHorizontal size={15}/>한쪽으로 치우치기</button></div>
    <div className="load-object-buttons"><button aria-pressed={selected===0} onClick={()=>onSelect(0)}>아래 받침 선택</button><button aria-pressed={selected===1} onClick={()=>onSelect(1)}>위 모델 선택</button></div>
    <div className="load-scope"><Info size={14}/><span>중력에 의한 전도·미끄러짐을 계산합니다. 재료의 휨·파손·허용 하중은 계산하지 않습니다.</span></div>
  </section>;
}

export function UpperModelControls({config,Range,onChange,onShape,onUpload,onPlace}) {
  return <section className="property-section upper-model-controls"><div className="property-title">위 하중 모델의 형상</div>
    <label className="select-label">모델 종류<select aria-label="위 하중 모델 종류" value={config.loadShape||'plate'} onChange={e=>onShape(e.target.value)}><option value="plate">하중 판</option><option value="cube">큐브</option><option value="sphere">구</option><option value="cylinder">원기둥</option>{config.loadModel&&<option value="custom">{config.loadModel.name}</option>}</select></label>
    <button className="button secondary full" onClick={onUpload}><Upload size={15}/>{config.loadShape==='custom'?'위 모델 파일 교체':'위 모델 파일 불러오기'}</button>
    <Range label="위 모델 기본 크기" value={Math.round((config.loadBlockSize||config.size)*1000)} min={10} max={3000} step={1} unit="mm" onChange={v=>onChange('loadBlockSize',v/1000)}/>
    <Range label="위 모델 마찰계수" value={config.loadFriction??MATERIALS[config.loadBlockMaterial||'metal'].friction} min={0} max={1.5} step={0.01} unit="μ" onChange={v=>onChange('loadFriction',v)}/>
    <Range label="위 모델 반발계수" value={config.loadRestitution??MATERIALS[config.loadBlockMaterial||'metal'].restitution} min={0} max={1} step={0.01} unit="e" onChange={v=>onChange('loadRestitution',v)}/>
    <button className="button secondary full" onClick={()=>onPlace(false)}><Crosshair size={15}/>아래 모델 위로 다시 배치</button>
    <p className="property-note">검볼로 위 모델만 이동·회전·크기 조절합니다. 무게 직접 입력 모드에서는 크기를 바꿔도 무게를 유지합니다.</p>
  </section>;
}

export function LoadStatus({load,time}) {
  if(!load) return null;
  return <div className={`load-status ${['toppled','dropped'].includes(load.status)?'failed':''}`} role="status">
    <Layers size={17}/><div><strong>{LOAD_LABELS[load.status]}<span>{number(load.mass,2)} kg · 받침 기울기 {number(load.bottomTilt,1)}°</span></strong>
    <small>{time===0?'시작하면 위 모델이 중력으로 아래 모델을 누릅니다.':load.contact?`모델 간 접촉 중 · 순간 전달력 ${number(load.force,1)} N`:load.fallen?'위 모델이 바닥에 닿았습니다. 모델 간 전달력 없음.':'모델 간 접촉 없음 · 하중이 전달되지 않습니다.'}</small></div>
  </div>;
}
