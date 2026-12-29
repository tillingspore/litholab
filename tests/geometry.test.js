'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const meshLib = require('../mesh.js');
const params = {
  width: 40, height: 20, border: 0, pitch: 2,
  minThick: 0.8, maxThick: 3, curveDeg: 0
};
const approx = (value, expected, error = 1e-3) => assert.ok(Math.abs(value - expected) < error, `expected ${value} ≈ ${expected}`);

function checkManifold(mesh) {
  const edges = new Map();
  const f = mesh.indices;
  for (let k=0;k<f.length;k+=3) {
    for(const [a,b] of [[f[k],f[k+1]],[f[k+1],f[k+2]],[f[k+2],f[k]]]){
      const key = Math.min(a,b)+':'+Math.max(a,b);
      const e=edges.get(key)||{number:0,winding:0};
      e.number++;e.winding+=a<b?1:-1;edges.set(key,e);
    }
  }
  for (const [key,e] of edges) {
    assert.equal(e.number,2,`edge ${key} used ${e.number} times`);
    assert.equal(e.winding,0,`edge ${key} has inconsistent winding`);
  }
  return edges.size;
}

test('uniform planar lithophane: exact volume, watertight solid, correct bounds',()=>{
  const o={...params,minThick:2,maxThick:4};
  const mesh=meshLib.buildMesh(o,()=>1);
  assert.equal(mesh.width,40);assert.equal(mesh.height,20);
  approx(mesh.volumeMm3,40*20*2,0.02);
  const e=checkManifold(mesh);
  assert.equal(mesh.positions.length/3-e+mesh.triangles,2,'Euler characteristic should be 2');
  assert.ok(mesh.estimatedGrams>0);
});

test('dark pixels produce thicker sections; inversion and mirroring work',()=>{
  const m=meshLib.buildMesh(params,(u)=>u);
  approx(m.thicknesses[0],3);
  approx(m.thicknesses[params.width/params.pitch],.8);
  const inv=meshLib.buildMesh({...params,invert:true},(u)=>u);
  approx(inv.thicknesses[0],.8);
  const mirror=meshLib.buildMesh({...params,flip:true},(u)=>u);
  approx(mirror.thicknesses[0],.8);
});

test('border is completely opaque at maximum thickness and joins surfaces',()=>{
  const m=meshLib.buildMesh({...params,border:2},()=>1);
  const {nx,ny}=m.opts;
  assert.equal(m.thicknesses[0],3);
  approx(m.thicknesses[Math.floor(ny/2)*nx+Math.floor(nx/2)],.8);
  checkManifold(m);
});

test('curved lithophanes produce a closed annular sector with correct volume',()=>{
  for (const degree of [20,90,140,180]) {
    const m=meshLib.buildMesh({...params,minThick:2,maxThick:4,curveDeg:degree},()=>1);
    const angle=degree*Math.PI/180, radius=params.width/angle;
    const expected=params.height*angle*((radius+2)**2-radius**2)/2;
    assert.ok(Math.abs(m.volumeMm3-expected)/expected<0.01);
    checkManifold(m);
  }
});

test('binary STL contains all triangles, valid normals, and correct file length',async()=>{
  const m=meshLib.buildMesh(params,()=>0.5);
  const blob=meshLib.exportBinarySTL(m);
  const buffer=await blob.arrayBuffer();
  const dv=new DataView(buffer);
  assert.equal(buffer.byteLength,84+m.triangles*50);
  assert.equal(dv.getUint32(80,true),m.triangles);
  const nx=dv.getFloat32(84,true), ny=dv.getFloat32(88,true), nz=dv.getFloat32(92,true);
  approx(Math.hypot(nx,ny,nz),1,1e-6);
  assert.ok(Number.isFinite(dv.getFloat32(96,true)));
});

test('invalid parameters and excessive grids cannot create a mesh',()=>{
  assert.throws(()=>meshLib.buildMesh({...params,maxThick:0.8},()=>.5),/Espessuras/);
  assert.throws(()=>meshLib.buildMesh({...params,width:200,height:200,pitch:0.25},()=>.5),/Malha muito detalhada/);
  assert.throws(()=>meshLib.buildMesh({...params,curveDeg:200},()=>.5),/Curvatura/);
});

const studio = require('../studio-core.js');
test('calibration validates monotonic readings and interpolates measured thickness',()=>{
  const calibration=studio.calibration('0.8 220\n2 80\n3 25');
  const m=meshLib.buildMesh({...params,calibration},()=>55/195);
  approx(m.thicknesses[0],2);
  assert.throws(()=>studio.calibration('0.8 20\n3 200'),/crescente/);
  assert.throws(()=>studio.calibration('0.8 220\n2 220'),/crescente/);
  assert.throws(()=>studio.calibration('NaN 20\n2 30'),/Calibração/);
});
test('crop preserves requested aspect and pans within original bounds',()=>{
  assert.deepEqual(studio.crop(1200,800,1,1,0,0),[0,0,800,800]);
  assert.deepEqual(studio.crop(1200,800,1,2,1,1),[800,400,400,400]);
  assert.deepEqual(studio.crop(1200,800,2,1,.5,.5),[0,100,1200,600]);
});
test('accessories have watertight, consistently wound boundaries and positive volume',async()=>{
  for(const kind of ['frame','base']) {
    const m=studio.accessory(kind,104,154,3,.4,10);
    checkManifold(m);
    let volume=0;
    for(let i=0;i<m.indices.length;i+=3){
      const [a,b,c]=[0,1,2].map(j=>Array.from(m.positions.slice(m.indices[i+j]*3,m.indices[i+j]*3+3)));
      volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
    }
    assert.ok(volume>0);
    assert.equal((await meshLib.exportBinarySTL(m).arrayBuffer()).byteLength,84+m.triangles*50);
  }
});
test('worker engine is self-contained and produces the same mesh',()=>{
  const vm=require('node:vm');
  const context={};vm.createContext(context);
  vm.runInContext(meshLib.workerSource+'\n'+studio.workerSource+'\n globalThis.result=M.buildMesh('+JSON.stringify(params)+', S.sampler(new Float32Array([0,1,0,1]),2,2));',context);
  const expected=meshLib.buildMesh(params,studio.sampler(new Float32Array([0,1,0,1]),2,2));
  assert.deepEqual(Array.from(context.result.positions),Array.from(expected.positions));
});

test('calibrated lighting interpolates measured brightness and clamps endpoints',()=>{
  const points=studio.calibration('0.8 220\n2 80\n3 25');
  approx(studio.transmission(2.5,points),52.5/255);
  approx(studio.transmission(0.4,points),220/255);
  approx(studio.transmission(4,points),25/255);
});

test('side feet form two closed solids with centered frame clearance and bilateral support',async()=>{
  for(const [thickness,clearance,depth] of [[7.4,.4,80],[4.5,.1,40],[14,2,160]]) {
    const m=studio.sideFeet(thickness,clearance,depth);
    checkManifold(m);
    const neighbors=new Map();
    let volume=0;
    for(let i=0;i<m.indices.length;i+=3){
      const ids=Array.from(m.indices.slice(i,i+3));
      for(const a of ids){if(!neighbors.has(a))neighbors.set(a,new Set());for(const b of ids)neighbors.get(a).add(b);}
      const [a,b,c]=ids.map(n=>Array.from(m.positions.slice(n*3,n*3+3)));
      volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
    }
    const seen=new Set();let components=0;
    for(const id of neighbors.keys())if(!seen.has(id)){
      components++;const queue=[id];seen.add(id);
      while(queue.length)for(const n of neighbors.get(queue.pop()))if(!seen.has(n)){seen.add(n);queue.push(n);}
    }
    assert.equal(components,2,'one solid per foot, no connecting bridge');
    approx(volume,2*(20*depth*4+20*8*10),.1);
    const ys=new Set();
    for(let i=0;i<m.positions.length;i+=3){if(m.positions[i+2]===14)ys.add(m.positions[i+1]);}
    const edges=[...ys].sort((a,b)=>a-b);
    approx(edges[2]-edges[1],thickness+clearance);
    approx(edges[1],depth-edges[2]);
    assert.equal((await meshLib.exportBinarySTL(m).arrayBuffer()).byteLength,84+50*m.triangles);
  }
});
test('side feet reject invalid or unsafe dimensions',()=>{
  for(const args of [[7.4,.4,0],[7.4,.4,161],[NaN,.4,80],[7.4,-.1,80],[7.4,3,80],[15,.4,80]])assert.throws(()=>studio.sideFeet(...args),/Dimensões dos pés/);
});

test('filament colors decode RGB channels and reject malformed project colors',()=>{
  assert.deepEqual(studio.colorRGB('#FF8000'),[1,128/255,0]);
  assert.deepEqual(studio.colorRGB('#ffffff'),[1,1,1]);
  for(const value of ['red','#fff','#zzzzzz','',null])assert.throws(()=>studio.colorRGB(value),/Cor inválida/);
});

test('assembled preview seats the panel inside the frame and feet, without changing export geometry',()=>{
  const panel=meshLib.buildMesh({...params,border:2},()=>.5);
  const before=Array.from(panel.positions),c=.4;
  const frame=studio.accessory('frame',panel.width,panel.height,3,c,10);
  const feet=studio.sideFeet(7.4,c,80);
  const scene=studio.assemblyPreview(panel,c,80);
  checkManifold(scene);
  assert.equal(scene.indices.length,panel.indices.length+frame.indices.length+feet.indices.length);
  assert.deepEqual(Array.from(panel.positions),before);
  for(let i=0;i<panel.positions.length;i+=3){
    approx(scene.positions[i],panel.positions[i]);approx(scene.positions[i+1],panel.positions[i+1]);approx(scene.positions[i+2],panel.positions[i+2]+7);
  }
  const frameOffset=panel.positions.length, feetOffset=frameOffset+frame.positions.length;
  const bounds=(start,end)=>[0,1,2].map(axis=>{
    let min=Infinity,max=-Infinity;for(let i=start+axis;i<end;i+=3){min=Math.min(min,scene.positions[i]);max=Math.max(max,scene.positions[i]);}return [min,max];
  });
  const fb=bounds(frameOffset,feetOffset),pb=bounds(0,frameOffset),base=bounds(feetOffset,scene.positions.length);
  approx(fb[2][0],4);approx(pb[2][0]-fb[2][0],3);approx(base[2][0],0);
  approx(fb[1][1]-fb[1][0],7.4);
  approx(base[1][1]-base[1][0],80);
  approx((base[1][0]+base[1][1])/2,(fb[1][0]+fb[1][1])/2);
  approx(scene.center[2],scene.height/2);
  assert.ok(scene.normals.every(Number.isFinite));
  for(let i=0;i<scene.normals.length;i+=3)approx(Math.hypot(...scene.normals.slice(i,i+3)),1,.001);
  assert.throws(()=>studio.assemblyPreview({...panel,opts:{...panel.opts,curveDeg:90}},c,80),/planos/);
  assert.throws(()=>studio.assemblyPreview({...panel,opts:{...panel.opts,border:0}},c,80),/borda/);
});

test('breakaway triangular gussets are stitched into one closed printable solid',async()=>{
  for(const pitch of [.25,.45,1.2,2]){
    const options={...params,border:2,pitch,supports:true,supportHeight:75,supportReach:25,supportWall:1.2,supportNeck:.6,supportGap:3};
    const panel=meshLib.buildMesh({...options,supports:false},()=>.5),m=meshLib.buildMesh(options,()=>.5);
    checkManifold(m);
    assert.equal(m.width,44+2*4.2);assert.equal(m.depth,53);assert.equal(m.height,24);
    assert.ok(m.volumeMm3>panel.volumeMm3);
    const expectedWings=2*1.2*m.supportInfo.height*(3+25);
    const step=24/(m.opts.ny-1),rows=Math.ceil(.6/step);
    const expectedBridges=2*3*3*(3*rows*step);
    approx(m.volumeMm3-panel.volumeMm3,expectedWings+expectedBridges,.03);
    assert.ok(m.supportInfo.neckHeight>=.6);
    const neighbors=new Map();
    for(let i=0;i<m.indices.length;i+=3){const ids=Array.from(m.indices.slice(i,i+3));for(const a of ids){if(!neighbors.has(a))neighbors.set(a,new Set());for(const b of ids)neighbors.get(a).add(b);}}
    const seen=new Set([0]),queue=[0];while(queue.length)for(const n of neighbors.get(queue.pop()))if(!seen.has(n)){seen.add(n);queue.push(n);}
    assert.equal(seen.size,m.positions.length/3,'all supports connect to panel');
    const bytes=await meshLib.exportBinarySTL(m).arrayBuffer();assert.equal(bytes.byteLength,84+50*m.triangles);
  }
});

test('breakaway settings reject curves, weak edges, invalid dimensions and unresolved contacts',()=>{
  const options={...params,border:2,pitch:.45,supports:true};
  for(const changes of [{curveDeg:90},{border:0},{supportGap:0},{supportNeck:NaN},{supportHeight:100},{supportWall:.1},{pitch:2,supportHeight:40}])assert.throws(()=>meshLib.buildMesh({...options,...changes},()=>1));
});
test('worker factory includes the connected triangular support geometry',()=>{
  const vm=require('node:vm'),context={};vm.createContext(context);
  const options={...params,border:2,pitch:.45,supports:true};
  vm.runInContext(meshLib.workerSource+'\n globalThis.mesh=M.buildMesh('+JSON.stringify(options)+',()=>.5);',context);
  checkManifold(context.mesh);assert.ok(context.mesh.supportInfo);assert.equal(context.mesh.depth,53);
});

test('keyring loop has an open hole and is welded to either top corner',async()=>{
  for(const corner of ['left','right'])for(const supports of [false,true]){
    const options={...params,border:2,pitch:.45,keyring:true,keyringCorner:corner,keyringHole:5,keyringRim:2,supports};
    const m=meshLib.buildMesh(options,()=>.5),edges=checkManifold(m);
    assert.equal(m.keyringInfo.corner,corner);assert.ok(m.keyringInfo.width>=9);
    assert.equal(m.keyringInfo.centerX<0,corner==='left');
    approx(m.height,24+m.keyringInfo.height);
    if(!supports)assert.equal(m.positions.length/3-edges+m.triangles,0,'one through hole');
    const x=m.keyringInfo.centerX,z=m.keyringInfo.centerZ;
    // No front-facing triangle may cover the center of the ring hole.
    for(let i=0;i<m.indices.length;i+=3){
      const p=Array.from(m.indices.slice(i,i+3),n=>Array.from(m.positions.slice(n*3,n*3+3)));
      if(!p.every(v=>Math.abs(v[1]+3)<1e-5))continue;
      const crosses=p.map((a,j)=>{const b=p[(j+1)%3];return (b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]);});
      assert.ok(!(crosses.every(n=>n>=0)||crosses.every(n=>n<=0)),'hole center is unobstructed');
    }
    const blob=meshLib.exportBinarySTL(m);assert.equal((await blob.arrayBuffer()).byteLength,84+m.triangles*50);
  }
});

test('keyring respects diameter, bounds and nondegenerate geometry at coarse and fine spacing',()=>{
  for(const [pitch,hole,rim] of [[.25,3,1.2],[2,12,4],[1.2,5,2]]){
    const options={...params,border:2,pitch,keyring:true,keyringHole:hole,keyringRim:rim};
    const m=meshLib.buildMesh(options,()=>.5),plain=meshLib.buildMesh({...options,keyring:false},()=>.5);
    checkManifold(m);
    let maxZ=0;
    for(let i=2;i<m.positions.length;i+=3)maxZ=Math.max(maxZ,m.positions[i]);
    approx(maxZ,m.height);
    const r=m.keyringInfo.width/2,estimate=((2+Math.PI/2)*r*r-Math.PI*(hole/2)**2)*3;
    assert.ok(Math.abs((m.volumeMm3-plain.volumeMm3)-estimate)/estimate<.005);
    for(let i=0;i<m.indices.length;i+=3){
      const [a,b,c]=Array.from(m.indices.slice(i,i+3),n=>Array.from(m.positions.slice(n*3,n*3+3)));
      const u=b.map((x,j)=>x-a[j]),v=c.map((x,j)=>x-a[j]);
      assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-8);
    }
  }
  for(const change of [{curveDeg:90},{border:0},{keyringHole:0},{keyringCorner:'bottom'},{keyringRim:NaN},{width:10,border:2,keyringHole:12,keyringRim:4}])assert.throws(()=>meshLib.buildMesh({...params,border:2,keyring:true,...change},()=>1));
});
test('worker exports a loop and assembly leaves it above the original frame',()=>{
  const vm=require('node:vm'),context={};vm.createContext(context);
  const options={...params,border:2,pitch:.45,keyring:true};
  vm.runInContext(meshLib.workerSource+'\n globalThis.mesh=M.buildMesh('+JSON.stringify(options)+',()=>.5);',context);
  const panel=context.mesh;checkManifold(panel);assert.ok(panel.keyringInfo);
  const assembly=studio.assemblyPreview(panel,.4,80);
  const frame=studio.accessory('frame',panel.opts.totalWidth,panel.opts.totalHeight,3,.4,10);
  let frameTop=0;
  for(let i=panel.positions.length+2;i<panel.positions.length+frame.positions.length;i+=3)frameTop=Math.max(frameTop,assembly.positions[i]);
  approx(frameTop,panel.opts.totalHeight+.4+7);
  assert.ok(assembly.height>frameTop);
});

test('double image maps each photo to opposite facets with a folded rear surface',()=>{
  const options={...params,border:2,pitch:.45,doubleImage:true,foldPitch:16};
  const m=meshLib.buildMesh(options,()=>0,()=>1),o=m.opts;
  assert.equal((o.nx-1)%(2*o.folds),0);assert.ok(o.facetSteps>=4);
  const tooth=Math.floor(o.folds/2),n=o.facetSteps,row=Math.floor(o.ny/2);
  const ia=row*o.nx+tooth*2*n+Math.floor(n/2),ib=ia+n;
  approx(m.thicknesses[ia],3);approx(m.thicknesses[ib],.8);
  const count=o.nx*o.ny;
  assert.ok(m.positions[(ia+count)*3+1]<0,'rear surface follows folds');
  approx(m.positions[(ia+count)*3+1]-m.positions[ia*3+1],3*Math.SQRT2);
  const swapped=meshLib.buildMesh(options,()=>1,()=>0);
  approx(swapped.thicknesses[ia],.8);approx(swapped.thicknesses[ib],3);
  assert.ok(m.depth>3);assert.ok(m.center.every(Number.isFinite));
});
test('double image sheet stays watertight with removable supports',async()=>{
  for(const extras of [{},{supports:true}]){
    const m=meshLib.buildMesh({...params,border:2,pitch:.6,doubleImage:true,foldPitch:16,...extras},(u,v)=>u*v,(u,v)=>1-u*v);
    checkManifold(m);
    const bounds=[0,1,2].map(axis=>{
      let lo=Infinity,hi=-Infinity;for(let i=axis;i<m.positions.length;i+=3){lo=Math.min(lo,m.positions[i]);hi=Math.max(hi,m.positions[i]);}return [lo,hi];
    });
    approx(m.width,bounds[0][1]-bounds[0][0]);approx(m.depth,bounds[1][1]-bounds[1][0]);approx(m.height,bounds[2][1]-bounds[2][0]);
    assert.ok(m.volumeMm3>0);assert.ok(m.normals.every(Number.isFinite));
    assert.equal((await meshLib.exportBinarySTL(m).arrayBuffer()).byteLength,84+50*m.triangles);
  }
});
test('double-image validation and worker require a second sampler and reject incompatible geometry',()=>{
  const options={...params,border:2,pitch:.45,doubleImage:true};
  assert.throws(()=>meshLib.buildMesh(options,()=>1),/segunda imagem/);
  for(const change of [{foldPitch:0},{foldPitch:NaN},{curveDeg:90},{border:0}])assert.throws(()=>meshLib.buildMesh({...options,...change},()=>0,()=>1));
  const vm=require('node:vm'),context={};vm.createContext(context);
  vm.runInContext(meshLib.workerSource+'\n globalThis.mesh=M.buildMesh('+JSON.stringify(options)+',()=>0,()=>1);',context);
  const expected=meshLib.buildMesh(options,()=>0,()=>1);
  assert.deepEqual(Array.from(context.mesh.positions),Array.from(expected.positions));checkManifold(context.mesh);
});

test('dual photos change only the rear surface; visible facets keep their selected slope',()=>{
  for(const angle of [30,45,65]){
    const options={...params,border:2,pitch:.45,doubleImage:true,foldAngle:angle,separator:.4};
    const a=meshLib.buildMesh(options,(u,v)=>u*v,(u,v)=>1-u*v);
    const b=meshLib.buildMesh(options,(u,v)=>1-u*v,(u,v)=>u*v);
    const o=a.opts,count=o.nx*o.ny;
    assert.deepEqual(Array.from(a.positions.slice(0,count*3)),Array.from(b.positions.slice(0,count*3)),'photos cannot deform front');
    assert.notDeepEqual(Array.from(a.positions.slice(count*3)),Array.from(b.positions.slice(count*3)));
    const row=Math.floor(o.ny/2),tooth=Math.floor(o.folds/2),n=o.facetSteps;
    for(const side of [0,1]){
      const i=tooth*2*n+side*n+2,p=(row*o.nx+i)*3;
      const slope=(a.positions[p+4]-a.positions[p+1])/(a.positions[p+3]-a.positions[p]);
      approx(slope,(side?1:-1)*Math.tan(angle*Math.PI/180),.0001);
      approx(a.positions[p+1],a.positions[p+o.nx*3+1]);
    }
    checkManifold(a);
  }
});
test('separators have exact requested width, fixed thickness and no cross-image sampling',()=>{
  for(const pitch of [.25,.45,1.2]){
    const o=meshLib.settings({...params,border:2,pitch,doubleImage:true,separator:.5});
    const n=o.facetSteps,tooth=Math.floor(o.folds/2),origin=tooth*2*n,z=o.totalHeight/2;
    let callsA=0,callsB=0;
    const a=()=>{callsA++;return 0;},b=()=>{callsB++;return 1;};
    for(const i of [origin,origin+1,origin+n-1,origin+n,origin+n+1]){
      const p=meshLib.doublePoint(i,z,o,a,b);assert.equal(p.channel,0);assert.equal(p.thick,3);
    }
    assert.equal(callsA,0);assert.equal(callsB,0);
    approx(meshLib.columnX(origin+n+1,o)-meshLib.columnX(origin+n-1,o),.5);
    const pa=meshLib.doublePoint(origin+2,z,o,a,b);assert.equal(pa.channel,1);assert.equal(callsB,0);
    const pb=meshLib.doublePoint(origin+n+2,z,o,a,b);assert.equal(pb.channel,2);assert.equal(callsA,1);
    approx(pa.thick,3);approx(pb.thick,.8);
  }
});
test('manual fold count and validation reject unusable geometry',()=>{
  const options={...params,border:2,pitch:.45,doubleImage:true,foldMode:'count',foldCount:3};
  const m=meshLib.buildMesh(options,()=>0,()=>1);assert.equal(m.doubleInfo.folds,3);approx(m.doubleInfo.period,44/3);
  for(const change of [{foldCount:2.5},{foldCount:31},{foldCount:30},{foldMode:'other'},{foldAngle:NaN},{foldAngle:29},{foldAngle:66},{separator:0},{separator:2},{foldCount:16,separator:1.2}])assert.throws(()=>meshLib.settings({...options,...change}));
});
test('nonuniform dual columns preserve support attachments; flat keyrings are rejected',()=>{
  for(const corner of ['left','right']){
    const m=meshLib.buildMesh({...params,border:2,pitch:.6,doubleImage:true,foldMode:'count',foldCount:3,foldAngle:55,separator:.3,keyring:false,keyringCorner:corner,supports:true},u=>u,u=>1-u);
    checkManifold(m);assert.equal(m.keyringInfo,null);assert.ok(m.channels.includes(0)&&m.channels.includes(1)&&m.channels.includes(2));
    assert.ok(m.channels.length===m.opts.samples);assert.ok(m.supportInfo);
  }
});
test('complementary coupons preserve experimental settings and invert only image assignment',()=>{
  const input={...params,border:2,pitch:.6,doubleImage:true,foldMode:'count',foldCount:3,foldAngle:55,separator:.5,contrast:2,brightness:30,gamma:2,invert:true,flip:true,supports:true,keyring:false};
  const a=meshLib.buildDoubleCoupon(input),b=meshLib.buildDoubleCoupon(input,true);
  for(const m of [a,b]){
    checkManifold(m);assert.equal(m.opts.supports,false);assert.equal(m.opts.keyring,false);assert.equal(m.opts.contrast,1);assert.equal(m.opts.calibration,null);
    approx(m.doubleInfo.period,44/3);assert.equal(m.doubleInfo.angle,55);assert.equal(m.doubleInfo.separator,.5);
  }
  assert.equal(a.testPattern,'A-clara-B-escura');assert.equal(b.testPattern,'A-escura-B-clara');
  const count=a.opts.samples;
  assert.deepEqual(Array.from(a.positions.slice(0,count*3)),Array.from(b.positions.slice(0,count*3)));
  for(let i=0;i<count;i++){
    if(a.channels[i]===0){approx(a.thicknesses[i],3);approx(b.thicknesses[i],3);}
    else approx(a.thicknesses[i]+b.thicknesses[i],3.8);
  }
});


test('accordion channels stay open through the top and bottom, even with darkest images',()=>{
  for(const angle of [30,45,65]) {
    const m=meshLib.buildMesh({...params,border:2,pitch:.45,doubleImage:true,foldPitch:16,foldAngle:angle},()=>0,()=>0);
    checkManifold(m);
    const o=m.opts,n=o.nx*o.ny,tooth=Math.floor(o.folds/2),peak=(2*tooth+1)*o.facetSteps,valley=2*tooth*o.facetSteps;
    for(const row of [0,Math.floor(o.ny/2),o.ny-1]) {
      const p=row*o.nx+peak,v=row*o.nx+valley;
      const valleyFront=m.positions[v*3+1],peakBack=m.positions[(p+n)*3+1];
      assert.ok(valleyFront-peakBack>=.4-1e-5,'there must be an open depth interval between adjacent folds');
      for(const i of [peak,valley])assert.equal(m.positions[(row*o.nx+i)*3+1],m.positions[i*3+1],'no flattening at either end');
    }
  }
});
test('fold clearance rejects a solid core, accepts its boundary and rejects a flat keyring',()=>{
  const o={...params,width:100,border:2,pitch:.45,doubleImage:true,foldMode:'count',foldCount:40};
  assert.throws(()=>meshLib.settings(o),/espaço do V/);
  const period=meshLib.minimumFoldPeriod(3,45);
  const valid={...o,foldCount:10,width:period*10-4};
  meshLib.settings(valid);
  assert.throws(()=>meshLib.settings({...valid,width:valid.width-.01}),/espaço do V/);
  assert.throws(()=>meshLib.settings({...valid,keyring:true}),/alça/);
});

test('heart, circular plate and open sphere are closed solids with usable STL geometry',async()=>{
  for(const shape of ['heart','circle','sphere']) {
    const m=meshLib.buildMesh({...params,shape,border:2,pitch:.8},(u,v)=>u*v);
    checkManifold(m);assert.ok(m.volumeMm3>0);assert.ok(m.positions.every(Number.isFinite));
    for(let k=0;k<m.indices.length;k+=3){
      const [a,b,c]=Array.from(m.indices.slice(k,k+3)).map(i=>Array.from(m.positions.slice(i*3,i*3+3)));
      const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
      assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-10,`${shape}: degenerate face`);
    }
    assert.equal((await meshLib.exportBinarySTL(m).arrayBuffer()).byteLength,m.sizeBytes);
    assert.ok(m.center.every(Number.isFinite));
  }
});
test('sphere is a hollow variable-thickness shell with an open lower ring',()=>{
  const o={...params,shape:'sphere',border:2,pitch:.6},m=meshLib.buildMesh(o,()=>0),r=22,n=m.opts.samples;
  for(let i=0;i<n;i++){
    const outer=Math.hypot(m.positions[i*3],m.positions[i*3+1],m.positions[i*3+2]-r);
    const inner=Math.hypot(m.positions[(i+n)*3],m.positions[(i+n)*3+1],m.positions[(i+n)*3+2]-r);
    approx(outer,r,.0001);approx(outer-inner,3,.0001);
  }
  const expected=4*Math.PI/3*(r**3-(r-3)**3)*(1-Math.cos(160*Math.PI/180))/2;
  assert.ok(Math.abs(m.volumeMm3/expected-1)<.01);
  assert.ok(m.positions[2]>0,'lower opening does not include the south pole');
  const light=meshLib.buildMesh(o,()=>1);assert.ok(light.volumeMm3<m.volumeMm3*.6);
});
test('new shapes reject planar attachments and double mode, and work inside geometry workers',()=>{
  for(const shape of ['heart','circle','sphere']) {
    for(const option of [{supports:true},{keyring:true},{doubleImage:true}])assert.throws(()=>meshLib.settings({...params,shape,...option}),/formato/);
    const vm=require('node:vm'),context={};vm.createContext(context);
    vm.runInContext(meshLib.workerSource+';globalThis.m=M.buildMesh('+JSON.stringify({...params,shape})+',()=>.5);',context);
    checkManifold(context.m);assert.equal(context.m.opts.shape,shape);
  }
});

test('rounded heart stays symmetric with smooth lower tip and upper cleft',()=>{
 for(let i=0;i<=100;i++){
  const angle=Math.PI*i/100,[bx,bz]=meshLib.heartOutline(angle),opposite=meshLib.heartOutline(-angle);
  assert.ok(Number.isFinite(bx)&&Number.isFinite(bz));
  approx(opposite[0],-bx);approx(opposite[1],bz);
 }
 // At both central extremities, a small horizontal offset must produce
 // negligible vertical change: a rounded tangent rather than a sharp cusp.
 for(const angle of [0,Math.PI]){
  const p=meshLib.heartOutline(angle),q=meshLib.heartOutline(angle+.001);
  assert.ok(Math.abs((q[1]-p[1])/(q[0]-p[0]))<.02);
 }
 approx(meshLib.heartOutline(Math.PI)[1]*1.75-.75,-2.5);
});

test('heart stand is watertight, leaves a fitting channel and assembles without altering the panel',()=>{
 const S=require('../studio-core.js'),L=require('../mesh-light.js');
 for(const width of [20,100]){
  const panel=meshLib.buildMesh({...params,shape:'heart',width,border:2,pitch:1},()=>.5);
  const before=panel.positions.slice(),stand=S.heartStand(panel,.4,80);
  checkManifold(stand);assert.equal(stand.standInfo.slot,3.4);
  const ray=L.tracer(stand.positions,stand.indices);
  approx(ray.path([.01,-100,5],[0,1,0]),6,.01); // Two 3 mm lips, air in between.
  const scene=S.heartAssembly(panel,.4,80);checkManifold(scene);
  assert.deepEqual(panel.positions,before);assert.ok(scene.positions.length>panel.positions.length);
  assert.ok(scene.normals.every(Number.isFinite));assert.ok(scene.height>panel.height);
  approx(scene.positions[2]-panel.positions[2],stand.standInfo.rise);
 }
 assert.throws(()=>S.heartStand(meshLib.buildMesh(params,()=>.5),.4,80),/Coração/);
});
