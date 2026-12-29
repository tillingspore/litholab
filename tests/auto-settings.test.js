'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../mesh.js');
const base={width:100,height:100,border:2,pitch:.45,minThick:.8,maxThick:3,curveDeg:0,doubleImage:false,foldMode:'count',foldCount:17,foldPitch:6,foldAngle:45,separator:.4,supports:false,supportHeight:75,supportNeck:.6};
function repaired(input,edited){const r=M.autoSettings({...base,...input},edited);assert.equal(r.warning,'');M.settings(r.options);assert.equal(r.options[edited],input[edited]??base[edited]);return r.options;}
test('thickness repair preserves the edited end of the interval',()=>{
  assert.equal(repaired({minThick:3},'minThick').maxThick,3.1);
  assert.equal(repaired({maxThick:1,minThick:2},'maxThick').minThick,.9);
});
test('enabling structural features adds a border; a conflicting border edit is explained',()=>{
  assert.equal(repaired({supports:true,border:0},'supports').border,2);
  const r=M.autoSettings({...base,doubleImage:true,border:0},'border');
  assert.match(r.warning,/borda/);assert.equal(r.options.border,0);assert.equal(r.changes.length,0);
});
test('fold count is preserved by enlarging the panel and proportional height',()=>{
  const r=repaired({doubleImage:true,width:20,height:10,heightRatio:.5,foldCount:20},'foldCount');
  assert.equal(r.width,182);assert.equal(r.height,91);
});
test('resizing reduces folds; separator edits instead reduce fold count',()=>{
  assert.equal(repaired({doubleImage:true,width:20,foldCount:80},'width').foldCount,2);
  const r=repaired({doubleImage:true,foldCount:40,separator:1.2},'separator');
  assert.equal(r.foldCount,11);
});
test('large mesh adapts resolution and does not mutate the source',()=>{
  const input={...base,width:200,height:400,pitch:.25};
  const r=M.autoSettings(input,'width');assert.equal(input.pitch,.25);assert.ok(r.options.pitch>.25);M.settings(r.options);
  const conflict=M.autoSettings(input,'pitch');assert.ok(conflict.warning);assert.deepEqual(conflict.options,input);
});
test('short supports repair bridge clearance',()=>{
  const r=repaired({height:16,supports:true,supportHeight:40,supportNeck:1.2,pitch:1.2},'supportNeck');
  assert.ok(r.supportHeight>40);
});
test('valid outputs are stable across repeated adaptation and parameter combinations',()=>{
  for(const width of [20,60,200])for(const height of [16,100,400])for(const foldCount of [2,17,80])for(const separator of [.2,.4,1.2]) {
    const input={...base,width,height,foldCount,separator,doubleImage:true,supports:true};
    const r=M.autoSettings(input,'width');assert.equal(r.options.width,width);
    if(r.warning){assert.deepEqual(r.options,input);continue;}
    M.settings(r.options);assert.deepEqual(M.autoSettings(r.options,'width').changes,[]);
  }
});

test('an impossible edited fold count is rejected without silently changing it',()=>{
  const o={...base,doubleImage:true,foldCount:80};const r=M.autoSettings(o,'foldCount');
  assert.ok(r.warning);assert.deepEqual(r.options,o);assert.deepEqual(r.changes,[]);
});
test('width mode widens cycles to keep the V open and preserves edited thickness',()=>{
  const r=repaired({doubleImage:true,foldMode:'width',foldPitch:6,maxThick:3},'maxThick');
  assert.ok(r.foldPitch>6);
  assert.ok(M.settings(r).totalWidth/M.settings(r).folds>=M.minimumFoldPeriod(3,45));
});

test('sphere resolution adjustment accounts for circumference and latitude',()=>{
 const r=repaired({shape:'sphere',width:100,height:100,pitch:.25},'width');
 assert.ok(r.pitch>.25);assert.ok(M.settings(r).samples<=155000);assert.equal(r.width,100);
});
