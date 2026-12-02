import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { MATERIALS, FLOORS } from './data.js';
import { modelSpec, getObjectTransform, withIndependentObjects, loadBlockSpec } from './transforms.js';
import { solidBoxes, loadMassInfo } from './loadGeometry.js';

let ready;
export function initPhysics() { return ready ||= RAPIER.init(); }
export const STEP = 1 / 120;

export class Experiment {
  constructor(config, model = null) {
    config = withIndependentObjects(config, model);
    this.config = { ...config }; this.model = model;
    this.test = config.test === 'compare' ? config.compareTest : config.test;
    this.time = 0;
    this.world = new RAPIER.World({ x: 0, y: -config.gravity, z: 0 });
    this.world.timestep = STEP;
    this.world.numSolverIterations = this.test === 'load' ? 20 : 8;
    this.world.integrationParameters.lengthUnit = config.size;
    this.queue = new RAPIER.EventQueue(true);
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.15, 0));
    this.groundCollider=this.world.createCollider(RAPIER.ColliderDesc.cuboid(50000, 0.15, 50000).setFriction(FLOORS[config.floor].friction).setRestitution(0).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max), ground);
    const ids = config.test === 'compare' ? [config.material, config.compareMaterial] : [config.material];
    this.specs = ids.map((_, index) => modelSpec({ ...config, transform: getObjectTransform(config, index, model) }, model));
    this.spec = this.specs[0]; this.dimensions = this.spec.dimensions; this.lanes = [];
    if (this.test === 'slope') {
      const angle = config.angle * Math.PI / 180;
      const q = { x: 0, y: 0, z: -Math.sin(angle / 2), w: Math.cos(angle / 2) };
      this.rampRotation = q;
      this.rampY = (3.5 * Math.sin(angle) + 0.22) * config.size;
      this.rampWidth = Math.max(6.8 * config.size, ...this.specs.map(s => s.worldDimensions[2] * (config.test === 'compare' ? 3 : 1.5) + config.size));
      const ramp = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, this.rampY, 0).setRotation(q));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(4 * config.size, 0.1 * config.size, this.rampWidth / 2).setFriction(FLOORS[config.floor].friction), ramp);
    }
    ids.forEach((id, index) => {
      const spec=this.specs[index], preset=MATERIALS[id], primary=index===0;
      const friction=primary ? config.friction : config.compareFriction ?? preset.friction;
      const restitution=primary ? config.restitution : config.compareRestitution ?? preset.restitution;
      const separation=config.compareSeparation || Math.max(2.5*config.size,spec.worldDimensions[2]*1.4);
      const z=ids.length>1 ? (index===0?-.5:.5)*separation : 0;
      const edit=spec.transform, support=spec.support(spec.quaternion);
      let pos={x:this.test==='friction'?-1.3*config.size:0,y:support+.004*config.size,z};
      let rotation=spec.quaternion.clone();
      if(this.test==='drop') pos.y+=config.dropHeight;
      if(this.test==='slope') {
        const a=config.angle*Math.PI/180, normalOffset=support+.105*config.size;
        pos={x:-2.5*config.size*Math.cos(a)+normalOffset*Math.sin(a),y:this.rampY+2.5*config.size*Math.sin(a)+normalOffset*Math.cos(a),z};
        rotation=spec.quaternion.clone().copy(this.rampRotation).multiply(spec.quaternion);
      }
      pos.x+=edit.position[0];pos.y+=edit.position[1];pos.z+=edit.position[2];
      this.lanes.push(this.createObject({spec,id,pos,rotation,mass:config.mass,friction,restitution,shape:config.shape,model}));
    });
    if(this.test==='load') {
      this.massInfo=loadMassInfo(config);
      const spec=loadBlockSpec(config,model), id=config.loadBlockMaterial || 'metal', m=MATERIALS[id];
      const [x,y,z]=spec.transform.position;
      this.upper=this.createObject({spec,id,pos:{x,y,z},rotation:spec.quaternion,mass:this.massInfo.mass,friction:config.loadFriction ?? m.friction,restitution:config.loadRestitution ?? m.restitution,shape:config.loadShape || 'plate',model:config.loadShape==='custom'?config.loadModel:null});
      this.loadPeakForce=0;this.loadFallen=false;this.loadEverContact=false;
    }
    this.objects=this.upper?[...this.lanes,this.upper]:this.lanes;
  }
  createObject({spec,id,pos,rotation,mass,friction,restitution,shape,model}) {
    const object={material:id,spec,start:{...pos},mass,maxSpeed:0,maxImpact:0,collisions:0,distance:0,peakBounce:0,contact:false,history:[],tilted:false,maxTilt:0};
    object.initialUp=new THREE.Vector3(0,1,0).applyQuaternion(rotation);
    const desc=RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation(rotation).setCcdEnabled(true).setCanSleep(this.test!=='load').setLinearDamping(.015).setAngularDamping(.04);
    object.body=this.world.createRigidBody(desc);
    const parts=[];
    const solid=this.test==='load' && model ? solidBoxes(model) : null;
    if(solid) {
      const scale=spec.transform.scale.map(v=>v*spec.size);
      const volume=solid.volume*scale.reduce((a,b)=>a*b,1);
      for(const box of solid.boxes) {
        const d=box.dimensions.map((v,i)=>v*scale[i]);
        parts.push({shape:RAPIER.ColliderDesc.cuboid(...d.map(v=>v/2)).setTranslation(...box.center.map((v,i)=>v*scale[i])),mass:mass*d.reduce((a,b)=>a*b,1)/volume});
      }
      object.collisionMode='복합 입체 근사';
    } else {
      let collider;const s=spec.transform.scale;
      const hull=model || (shape==='sphere' && (s[0]!==s[1] || s[1]!==s[2])) || (shape==='cylinder' && s[0]!==s[2]);
      if(hull) {
        collider=RAPIER.ColliderDesc.convexHull(spec.vertices);
        if(!collider) {this.queue.free();this.world.free();throw new Error('입체를 구성할 수 없습니다. 닫힌 3D 모델을 업로드해 주세요.');}
      } else if(shape==='sphere') collider=RAPIER.ColliderDesc.ball(spec.dimensions[0]/2);
      else if(shape==='cylinder') collider=RAPIER.ColliderDesc.cylinder(spec.dimensions[1]/2,spec.dimensions[0]/2);
      else collider=RAPIER.ColliderDesc.cuboid(...spec.dimensions.map(v=>v/2));
      parts.push({shape:collider,mass});object.collisionMode=model?'볼록 껍질 근사':'기본 입체';
    }
    object.colliders=parts.map(part=>this.world.createCollider(part.shape.setMass(part.mass).setFriction(friction).setRestitution(restitution).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Average).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),object.body));
    object.collider=object.colliders[0];object.handles=new Set(object.colliders.map(c=>c.handle));
    return object;
  }
  contactBetween(a,b) {
    let contact=false,verticalForce=0;
    for(const ca of a.colliders) for(const cb of b.colliders) this.world.contactPair(ca,cb,m=>{
      if(m.numSolverContacts()===0) return;
      contact=true;
      for(let i=0;i<m.numContacts();i++) verticalForce+=Math.abs(m.normal().y)*m.contactImpulse(i)/STEP;
    });
    return {contact,verticalForce};
  }
  step() {
    const c=this.config;
    for(const lane of this.objects) {
      lane.before=lane.body.translation();lane.vBefore=lane.body.linvel();
      if(this.test==='friction' || this.test==='stability') {
        lane.body.resetForces(false);lane.body.resetTorques(false);
        if(this.time>=.25 && this.time<.5) {
          if(this.test==='stability') {const p=lane.body.translation();lane.body.addForceAtPoint({x:c.force,y:0,z:0},{x:p.x,y:p.y+lane.spec.support(lane.body.rotation(),-1)*.96,z:p.z},true);}
          else lane.body.addForce({x:c.force,y:0,z:0},true);
        }
      }
    }
    this.world.step(this.queue);this.time=Math.min(c.duration,this.time+STEP);
    this.queue.drainCollisionEvents((a,b,started)=>{
      if(!started) return;
      for(const lane of this.objects) if(lane.handles.has(a)||lane.handles.has(b)) {
        lane.collisions++;lane.maxImpact=Math.max(lane.maxImpact,Math.abs(lane.vBefore.y));
        if(this.test==='drop') lane.contact=true;
      }
    });
    for(const lane of this.objects) {
      const p=lane.body.translation(),v=lane.body.linvel(),q=lane.body.rotation();
      lane.distance+=Math.hypot(p.x-lane.before.x,p.z-lane.before.z);
      lane.speed=Math.hypot(v.x,v.y,v.z);lane.maxSpeed=Math.max(lane.maxSpeed,lane.speed);
      const up=new THREE.Vector3(0,1,0).applyQuaternion(q);
      lane.tilt=Math.acos(Math.max(-1,Math.min(1,up.dot(lane.initialUp))))*180/Math.PI;
      lane.maxTilt=Math.max(lane.maxTilt,lane.tilt);
      lane.tilted ||= this.test==='load' ? lane.tilt>45 : up.y<Math.cos(Math.PI/4);
      if(lane.contact) lane.peakBounce=Math.max(lane.peakBounce,Math.max(0,p.y-lane.spec.support(q)));
      if(Math.round(this.time/STEP)%12===0) lane.history.push({t:this.time,speed:lane.speed,distance:lane.distance,height:p.y});
    }
    if(this.upper) {
      const pair=this.contactBetween(this.lanes[0],this.upper);
      this.loadPair=pair;this.loadPeakForce=Math.max(this.loadPeakForce,pair.verticalForce);this.loadEverContact ||= pair.contact;
      const ground=this.contactBetween(this.upper,{colliders:[this.groundCollider]});
      this.loadFallen ||= ground.contact;
    }
    return this.snapshot();
  }
  objectSnapshot(l) {
    return {material:l.material,position:l.body.translation(),rotation:l.body.rotation(),speed:l.speed||0,maxSpeed:l.maxSpeed,distance:l.distance,collisions:l.collisions,maxImpact:l.maxImpact,peakBounce:l.peakBounce,tilted:l.tilted,tilt:l.tilt||0,maxTilt:l.maxTilt,history:l.history,compression:0,mass:l.mass,collisionMode:l.collisionMode};
  }
  snapshot() {
    const finished=this.time>=this.config.duration-STEP/2;
    let load=null;
    if(this.upper) {
      const bottom=this.lanes[0],pair=this.loadPair || {contact:false,verticalForce:0};
      const av=bottom.body.angvel(), uv=this.upper.body.angvel();
      const moving=(bottom.speed||0)>.03 || (this.upper.speed||0)>.03 || Math.hypot(av.x,av.y,av.z,uv.x,uv.y,uv.z)>.15;
      const status=bottom.tilted?'toppled':this.loadFallen?'dropped':this.time===0?'ready':finished ? pair.contact&&!moving&&bottom.tilt<10?'stable':'unsettled' : 'observing';
      load={...this.massInfo,contact:pair.contact,force:pair.verticalForce,peakForce:this.loadPeakForce,appliedLoad:pair.verticalForce/this.config.gravity,status,bottomTilt:bottom.tilt||0,maxTilt:bottom.maxTilt,fallen:this.loadFallen,everContact:this.loadEverContact};
    }
    return {time:this.time,test:this.test,load,upper:this.upper?this.objectSnapshot(this.upper):null,finished,lanes:this.lanes.map(l=>this.objectSnapshot(l))};
  }
  free() {this.queue.free();this.world.free();}
}
