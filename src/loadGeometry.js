import { MATERIALS } from './data.js';
import { loadBlockSpec } from './transforms.js';

const cache = new WeakMap();

// Coarse solid occupancy, merged into non-overlapping boxes. Unlike a single
// convex hull, this preserves the gaps between feet and under a tabletop.
// Closed, consistently oriented triangle meshes give the best approximation.
export function solidBoxes(model, resolution = 24) {
  if (!model?.positions?.length) return null;
  if (cache.has(model)) return cache.get(model);
  const dims = model.dimensions, n = resolution;
  const cell = dims.map(d => d / n), low = dims.map(d => -d / 2);
  const columns = Array.from({ length: n * n }, () => []);
  const p = model.positions;
  for (let i = 0; i < p.length; i += 9) {
    const ax=p[i], ay=p[i+1], az=p[i+2], bx=p[i+3], by=p[i+4], bz=p[i+5], cx=p[i+6], cy=p[i+7], cz=p[i+8];
    const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax);
    if (Math.abs(det)<1e-12) continue;
    const ix0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-low[0])/cell[0]));
    const ix1=Math.min(n-1,Math.floor((Math.max(ax,bx,cx)-low[0])/cell[0]));
    const iz0=Math.max(0,Math.floor((Math.min(az,bz,cz)-low[2])/cell[2]));
    const iz1=Math.min(n-1,Math.floor((Math.max(az,bz,cz)-low[2])/cell[2]));
    for(let x=ix0;x<=ix1;x++) for(let z=iz0;z<=iz1;z++) {
      const px=low[0]+(x+.50013)*cell[0]-ax, pz=low[2]+(z+.50027)*cell[2]-az;
      const u=(px*(cz-az)-pz*(cx-ax))/det, v=((bx-ax)*pz-(bz-az)*px)/det;
      if(u>=-1e-8 && v>=-1e-8 && u+v<=1+1e-8) columns[x*n+z].push({y:ay+u*(by-ay)+v*(cy-ay),sign:Math.sign(det)});
    }
  }
  const cells=new Uint8Array(n*n*n), at=(x,y,z)=>(x*n+y)*n+z;
  let occupied=0;
  for(let x=0;x<n;x++) for(let z=0;z<n;z++) {
    const hits=columns[x*n+z].sort((a,b)=>a.y-b.y);
    let winding=0, previous=0;
    for(const hit of hits) {
      if(winding!==0) for(let y=0;y<n;y++) {
        const center=low[1]+(y+.5)*cell[1];
        if(center>=previous-1e-8 && center<=hit.y+1e-8 && !cells[at(x,y,z)]) {cells[at(x,y,z)]=1;occupied++;}
      }
      winding+=hit.sign; previous=hit.y;
    }
  }
  if(!occupied) { cache.set(model,null); return null; }
  const boxes=[];
  for(let x=0;x<n;x++) for(let y=0;y<n;y++) for(let z=0;z<n;z++) {
    if(!cells[at(x,y,z)]) continue;
    let nx=1,nz=1,ny=1;
    while(x+nx<n && cells[at(x+nx,y,z)]) nx++;
    zLoop: while(z+nz<n) {for(let a=0;a<nx;a++) if(!cells[at(x+a,y,z+nz)]) break zLoop; nz++;}
    yLoop: while(y+ny<n) {for(let a=0;a<nx;a++) for(let b=0;b<nz;b++) if(!cells[at(x+a,y+ny,z+b)]) break yLoop; ny++;}
    for(let a=0;a<nx;a++) for(let b=0;b<ny;b++) for(let c=0;c<nz;c++) cells[at(x+a,y+b,z+c)]=0;
    const counts=[nx,ny,nz], origin=[x,y,z];
    boxes.push({center:origin.map((v,a)=>low[a]+(v+counts[a]/2)*cell[a]),dimensions:counts.map((v,a)=>v*cell[a])});
  }
  const result=boxes.length<=768 ? {boxes,volume:occupied*cell[0]*cell[1]*cell[2]} : null;
  cache.set(model,result); return result;
}

export function shapeVolume(spec, shape, model) {
  const [x,y,z]=spec.dimensions;
  if(model) {
    const solid=solidBoxes(model);
    if(solid) return {volume:solid.volume * spec.transform.scale.reduce((a,b)=>a*b,1) * spec.size**3, approximate:true};
    return {volume:x*y*z,approximate:true};
  }
  return {volume:x*y*z*(shape==='sphere'?Math.PI/6:shape==='cylinder'?Math.PI/4:1),approximate:false};
}

export function loadMassInfo(config) {
  const spec=loadBlockSpec(config), material=MATERIALS[config.loadBlockMaterial || 'metal'];
  const {volume,approximate}=shapeVolume(spec,config.loadShape || 'plate',config.loadShape==='custom'?config.loadModel:null);
  const automatic=config.loadMassMode==='density';
  return {mass:automatic?Math.max(.001,volume*material.density):Math.max(.001,Number(config.load)||.001),volume,density:material.density,automatic,approximate};
}
