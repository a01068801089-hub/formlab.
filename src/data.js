export const MATERIALS = {
  plastic: { density: 1040, name: '플라스틱', detail: '가볍고 단단한', color: '#638ac8', friction: 0.35, restitution: 0.3, elasticity: 2200, roughness: 0.35, metalness: 0.05, tag: 'ABS' },
  silicone: { density: 1100, name: '실리콘', detail: '유연하고 부드러운', color: '#d9b9aa', friction: 0.85, restitution: 0.35, elasticity: 3, roughness: 0.65, metalness: 0, tag: '실리콘' },
  rubber: { density: 950, name: '고무', detail: '높은 마찰과 반발', color: '#414952', friction: 0.95, restitution: 0.8, elasticity: 8, roughness: 0.95, metalness: 0, tag: '고무' },
  metal: { density: 2700, name: '금속', detail: '묵직하고 견고한', color: '#9ca9b7', friction: 0.2, restitution: 0.15, elasticity: 69000, roughness: 0.23, metalness: 0.8, tag: '알루미늄' },
  wood: { density: 700, name: '목재', detail: '자연스러운 질감', color: '#b79067', friction: 0.5, restitution: 0.2, elasticity: 10000, roughness: 0.85, metalness: 0, tag: '오크' },
};
export const FLOORS = {
  wood: { name: '목재', friction: 0.5, color: '#ddd2c3' },
  glass: { name: '유리', friction: 0.12, color: '#e0eaf0' },
  metal: { name: '금속', friction: 0.25, color: '#cbd2da' },
  concrete: { name: '콘크리트', friction: 0.7, color: '#dedfe1' },
};
export const TESTS = [
  { id: 'friction', name: '마찰 테스트', icon: 'MoveHorizontal', description: '같은 힘, 다른 움직임. 표면 위에서 재질의 차이를 발견하세요.', brief: '표면 위 이동과 감속' },
  { id: 'drop', name: '낙하 테스트', icon: 'ArrowDownToLine', description: '떨어뜨리고, 관찰하세요. 충돌과 반발을 실시간으로 확인합니다.', brief: '충돌과 반발 관찰' },
  { id: 'slope', name: '경사면 테스트', icon: 'Triangle', description: '기울기를 바꿔 물체가 미끄러지기 시작하는 순간을 찾아보세요.', brief: '기울기에 따른 미끄러짐' },
  { id: 'stability', name: '안정성 테스트', icon: 'Scale', description: '옆에서 힘을 가해 균형을 유지하는지, 넘어지는지 확인하세요.', brief: '외력과 균형 확인' },
  { id: 'load', name: '하중 테스트', icon: 'Layers', description: '위 모델의 무게를 올려, 아래 모델이 버티는지 기울어져 쓰러지는지 확인하세요.', brief: '쌓인 모델의 균형과 전도' },
  { id: 'compare', name: '재질 비교', icon: 'Columns2', description: '같은 모델과 조건으로 두 재질의 움직임을 나란히 비교하세요.', brief: '두 재질 나란히 실험' },
];
export const DEFAULTS = { test: 'friction', material: 'plastic', compareMaterial: 'rubber', compareTest: 'friction', shape: 'cube', mass: 1, size: 1, friction: 0.35, restitution: 0.3, elasticity: 2200, deformationScale: 500, force: 15, dropHeight: 2, angle: 25, load: 50, loadShape: 'plate', loadMassMode: 'manual', loadBlockMaterial: 'metal', floor: 'concrete', gravity: 9.81, duration: 8 };
export function materialSettings(config, id) { const m = MATERIALS[id]; return { ...config, material: id, friction: m.friction, restitution: m.restitution, elasticity: m.elasticity }; }
export function compressionRatio(config, time) {
  // Uniform axial strain, epsilon = F / (A * E). Display-only educational approximation.
  const stress = config.load * config.gravity / (config.area || config.size * config.size);
  return Math.min(0.55, stress / (config.elasticity * 1e6)) * Math.min(time / 1.5, 1);
}
