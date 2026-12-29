'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../mesh.js'),L=require('../mesh-light.js'),vm=require('node:vm');
const options={width:40,height:20,border:0,pitch:1,minThick:.6,maxThick:3};
const approx=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
function panels(offset){
 const a=M.buildMesh(options,()=>0),p=new Float32Array(a.positions.length*2),ids=new Uint32Array(a.indices.length*2);
 p.set(a.positions);p.set(a.positions,a.positions.length);for(let i=a.positions.length+1;i<p.length;i+=3)p[i]+=offset;
 ids.set(a.indices);ids.set(a.indices.map(n=>n+a.positions.length/3),a.indices.length);return {positions:p,indices:ids};
}
test('rays use real solid thickness, angle and illuminated side',()=>{
 const mesh=M.buildMesh(options,()=>0),r=L.tracer(mesh.positions,mesh.indices);
 approx(r.path([.23,-3,10.17],[0,1,0]),3);
 approx(r.path([.23,-3,10.17],[1,1,0]),3*Math.SQRT2);
 approx(r.path([.23,-3,10.17],[0,-1,0]),0);
 approx(r.path([.23,4,10.17],[0,-1,0]),3);
});
test('multiple walls accumulate material without counting air between them',()=>{
 const mesh=panels(8),r=L.tracer(mesh.positions,mesh.indices);
 approx(r.path([.23,-3,10.17],[0,1,0]),6);
 approx(r.path([.23,2,10.17],[0,1,0]),3);
});
test('overlapping assembly solids count occupied intervals only once',()=>{
 const mesh=panels(1),r=L.tracer(mesh.positions,mesh.indices);
 approx(r.path([.23,-5,10.17],[0,1,0]),4);
});
test('triangle seams do not double the optical thickness',()=>{
 const mesh=M.buildMesh(options,()=>0),r=L.tracer(mesh.positions,mesh.indices);
 for(const x of [0,.5,1])approx(r.path([x,-3,10],[0,1,0]),3);
});
test('worker computes the same ray paths without photograph or nominal thickness inputs',()=>{
 const mesh=M.buildMesh({...options,width:10,height:10,pitch:2},()=>.5),context={};vm.createContext(context);
 context.p=mesh.positions;context.i=mesh.indices;
 vm.runInContext(L.workerSource+';globalThis.result=L.vertexPaths(p,i,[0,1,.1]);',context);
 assert.deepEqual(Array.from(context.result),Array.from(L.vertexPaths(mesh.positions,mesh.indices,[0,1,.1])));
 assert.ok(context.result.every(n=>Number.isFinite(n)&&n>=0));
});

test('sphere light crosses two shell walls and excludes its hollow cavity',()=>{
 const m=M.buildMesh({...options,shape:'sphere',width:40,pitch:.5},()=>0);
 const r=L.tracer(m.positions,m.indices);
 const length=r.path([.13,-21,20.17],[0,1,0]);
 assert.ok(Math.abs(length-6)<.04,`expected two 3 mm walls, got ${length}`);
});
