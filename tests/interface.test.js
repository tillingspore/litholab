'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
function app() {
  const elements={},workers=[],downloads=[],paints=[],sectionPaths=[],storage=new Map();
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const ctx={beginPath(){sectionPaths.push([]);},moveTo(x,y){sectionPaths.at(-1).push([x,y]);},lineTo(x,y){sectionPaths.at(-1).push([x,y]);},closePath(){},fill(){},fillRect(){},translate(){},rotate(){},drawImage(){},save(){},restore(){},putImageData(data){paints.push(data);},getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255)};},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};}};
  for(const match of html.matchAll(/<(input|select|textarea|canvas|[a-z]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const [,tag,attrs,id]=match;
    elements[id]={value:attrs.match(/\bvalue="([^"]*)"/)?.[1]||'',type:attrs.match(/\btype="([^"]*)"/)?.[1]||'',tagName:tag.toUpperCase(),checked:/\bchecked\b/.test(attrs),style:{},classList:{toggle(){},remove(){}},setAttribute(){},checkValidity(){return true;},getContext(){return ctx;},addEventListener(){},replaceChildren(){},add(){}};
  }
  elements.rotation.value='0';
  elements['rotation-b'].value='0';
  elements['fold-mode'].value='width';
  elements['keyring-corner'].value='right';
  elements.breakaway.checked=false; // Existing flows without sacrificial supports.
  const context={window:{LithoMesh:require('../mesh.js'),LithoStudio:require('../studio-core.js')},document:{getElementById:id=>elements[id],querySelector:()=>({style:{}}),querySelectorAll:()=>[],createElement:tag=>tag==='canvas'?{getContext:()=>ctx,toDataURL:()=> 'data:image/png;base64,AAAA'}:{click(){downloads.push(this.download);},remove(){}},body:{appendChild(){}}},console,Blob,Float32Array,Uint8ClampedArray,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout:()=>1,clearTimeout(){},Worker:class{constructor(){workers.push(this);}terminate(){this.terminated=true;}postMessage(data){this.data=data;}},Option:class{},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},Image:class{set src(v){this.naturalWidth=40;this.naturalHeight=20;this.onload();}}};
  vm.createContext(context);
  const source=fs.readFileSync(require.resolve('../app.js'),'utf8').replace('  init();','  globalThis.api={createGL,setImage,generate,scheduleRender,downloadSTL,initStudio,refreshAssembly,setImageB,loadBlob,setShape,setRenderer:renderer=>webgl=renderer};');
  vm.runInContext(source,context);
  return {...context,context,elements,workers,downloads,paints,sectionPaths};
}
test('changing a control immediately invalidates export and discards stale worker results',()=>{
  const a=app();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();
  const first=a.workers[0], mesh=a.window.LithoMesh.buildMesh(first.data.opts,()=>.5),blob=a.window.LithoMesh.exportBinarySTL(mesh);
  first.onmessage({data:{mesh,final:true,blob}});assert.equal(a.elements.download.disabled,false);
  a.elements.width.value='120';a.api.scheduleRender();assert.equal(a.elements.download.disabled,true);
  a.api.downloadSTL();assert.equal(a.downloads.length,0);
  first.onmessage({data:{mesh,final:true,blob}});assert.equal(a.elements.download.disabled,true);
  a.api.generate();const latest=a.workers[1];const next=a.window.LithoMesh.buildMesh(latest.data.opts,()=>.5);
  latest.onmessage({data:{mesh:next,final:false}});assert.equal(a.elements.download.disabled,true);
  latest.onmessage({data:{mesh:next,final:true,blob:a.window.LithoMesh.exportBinarySTL(next)}});
  a.api.downloadSTL();assert.deepEqual(a.downloads,['demo-litofania-120mm.stl']);
});
test('rotation and target height affect the generated physical dimensions',()=>{
  const a=app();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.elements.rotation.value='90';a.api.generate();
  assert.equal(a.workers[0].data.opts.height,200);
  a.elements['target-height'].value='150';a.api.scheduleRender();a.api.generate();assert.equal(a.workers[1].data.opts.height,150);
});
test('invalid calibration blocks export with actionable error',()=>{
  const a=app();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.elements.calibration.value='broken';a.api.generate();
  assert.equal(a.workers.length,0);assert.equal(a.elements.download.disabled,true);assert.match(a.elements.alert.textContent,/Calibração/);
});
test('project export includes source and settings; import restores them',async()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');
  let saved;a.URL.createObjectURL=blob=>{saved=blob;return 'blob:test';};
  a.elements.breakaway.checked=true;a.elements['target-height'].value='150';a.elements['filament-color'].value='#123abc';await a.elements['project-save'].onclick();
  const data=JSON.parse(await saved.text());assert.equal(data.controls['target-height'],'150');assert.equal(data.format,'litholab');assert.equal(data.controls['filament-color'],'#123abc');assert.equal(data.controls.breakaway,true);
  a.elements.breakaway.checked=false;a.elements['filament-color'].value='#ffffff';a.elements['target-height'].value='0';a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(data)}];
  await a.elements['project-file'].onchange();assert.equal(a.elements['target-height'].value,'150');assert.equal(a.elements['filament-color'].value,'#123abc');assert.equal(a.elements['filament-preset'].value,'');assert.equal(a.elements.breakaway.checked,true);
});

test('worker failure falls back to local generation and allows a valid export',()=>{
  const a=app();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();
  a.workers[0].onerror();assert.equal(a.elements.download.disabled,false);a.api.downloadSTL();assert.equal(a.downloads.length,1);
});

test('side feet export a pair fitted to the frame and respect printer bounds',async()=>{
  const a=app();a.api.initStudio();
  await a.elements['feet-download'].onclick();assert.equal(a.downloads.length,0);
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();a.workers[0].onerror();
  await a.elements['feet-download'].onclick();assert.deepEqual(a.downloads,['demo-pes-laterais-par.stl']);
  a.elements['bed-y'].value='50';await a.elements['feet-download'].onclick();assert.equal(a.downloads.length,1);assert.match(a.elements.alert.textContent,/volume útil/);
  a.elements['bed-y'].value='220';a.elements['feet-depth'].value='0';await a.elements['feet-download'].onclick();assert.equal(a.downloads.length,1);assert.match(a.elements.alert.textContent,/Dimensões dos pés/);
});

test('filament color tints lighting, redraws 3D, and preserves the final STL without regeneration',()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();a.workers[0].onerror();
  const before=Array.from(a.paints.at(-2).data.slice(0,4));
  let draws=0;a.api.setRenderer({draw(){draws++;}});
  a.elements['filament-color'].value='#ff0000';a.elements['filament-color'].oninput();
  const after=Array.from(a.paints.at(-2).data.slice(0,4));
  assert.ok(before[1]>0);assert.deepEqual(after,[before[0],0,0,255]);assert.equal(draws,1);
  assert.equal(a.workers.length,1);assert.equal(a.elements.download.disabled,false);
  assert.equal(a.elements['light-color'].value,'#fff7de');
  a.elements['filament-preset'].value='#3879d5';a.elements['filament-preset'].onchange();assert.equal(a.elements['filament-color'].value,'#3879d5');
  a.api.downloadSTL();assert.equal(a.downloads.length,1);
});
test('material profiles restore filament color and older projects default to white',async()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');
  a.elements['filament-color'].value='#9258b2';await a.elements['preset-save'].onclick();
  a.elements['filament-color'].value='#ffffff';await a.elements['preset-load'].onclick();
  assert.equal(a.elements['filament-color'].value,'#9258b2');assert.equal(a.elements['filament-preset'].value,'#9258b2');
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify({format:'litholab',version:1,name:'old',shape:'flat',controls:{},image:'data:image/png;base64,AAAA'})}];
  await a.elements['project-file'].onchange();assert.equal(a.elements['filament-color'].value,'#ffffff');
});

test('3D preview shows the assembly by default, toggles supports, and preserves panel STL',async()=>{
  const a=app(),uploads=[];a.api.initStudio();a.api.setRenderer({upload(mesh){uploads.push(mesh);},draw(){}});
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();
  const panel=a.window.LithoMesh.buildMesh(a.workers[0].data.opts,()=>.5),blob=a.window.LithoMesh.exportBinarySTL(panel);
  a.workers[0].onmessage({data:{mesh:panel,final:true,blob}});
  assert.ok(uploads.at(-1).indices.length>panel.indices.length);
  assert.match(a.elements['assembly-status'].textContent,/dois pés/);
  a.elements['show-supports'].checked=false;a.elements['show-supports'].onchange();assert.equal(uploads.at(-1),panel);
  a.elements['show-supports'].checked=true;a.elements['feet-depth'].value='120';a.api.refreshAssembly();assert.equal(uploads.at(-1).depth,120);
  let downloaded;a.URL.createObjectURL=value=>{downloaded=value;return 'blob:test';};a.api.downloadSTL();assert.equal(downloaded,blob);
  assert.equal(a.workers.length,1,'preview toggles do not regenerate panel geometry');
  a.elements['feet-depth'].value='0';a.api.refreshAssembly();assert.equal(uploads.at(-1),panel);assert.match(a.elements['assembly-status'].textContent,/Dimensões dos pés/);
  assert.equal(a.elements.download.disabled,false);
});

test('triangular supports appear in the main 3D and exported STL, not as separate feet',async()=>{
  const a=app(),uploads=[];a.api.initStudio();a.api.setRenderer({upload(mesh){uploads.push(mesh);},draw(){}});
  a.elements.breakaway.checked=true;
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();a.workers[0].onerror();
  const model=uploads.at(-1);assert.equal(model.opts.supports,true);assert.ok(model.supportInfo);
  assert.equal(a.elements['show-supports'].disabled,true);
  assert.match(a.elements['assembly-status'].textContent,/Escoras triangulares incluídas no STL/);
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};a.api.downloadSTL();
  const data=new DataView(await blob.arrayBuffer());assert.equal(data.getUint32(80,true),model.triangles);
  a.elements.breakaway.checked=false;a.api.scheduleRender();assert.equal(a.elements.download.disabled,true);
  a.api.generate();a.workers[1].onerror();assert.equal(a.elements['show-supports'].disabled,false);
});

test('keyring is exported, visible and restored with its selected corner in saved projects',async()=>{
  const a=app(),uploads=[];a.api.initStudio();a.api.setRenderer({upload(mesh){uploads.push(mesh);},draw(){}});
  a.elements.keyring.checked=true;a.elements['keyring-corner'].value='left';a.elements['show-supports'].checked=false;
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();a.workers[0].onerror();
  const mesh=uploads.at(-1);assert.equal(mesh.keyringInfo.corner,'left');assert.ok(mesh.height>mesh.opts.totalHeight);
  assert.match(a.elements['assembly-status'].textContent,/Alça na quina superior esquerda/);
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};a.api.downloadSTL();
  assert.equal(new DataView(await blob.arrayBuffer()).getUint32(80,true),mesh.triangles);
  await a.elements['project-save'].onclick();const saved=JSON.parse(await blob.text());
  assert.equal(saved.controls.keyring,true);assert.equal(saved.controls['keyring-corner'],'left');
  a.elements.keyring.checked=false;a.elements['keyring-corner'].value='right';
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(saved)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements.keyring.checked,true);assert.equal(a.elements['keyring-corner'].value,'left');
  delete saved.controls.keyring;a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(saved)}];
  await a.elements['project-file'].onchange();assert.equal(a.elements.keyring.checked,false);
});

test('double image requires B, sends both images to the worker and exports one folded STL',async()=>{
  const a=app(),uploads=[],views=[];a.api.initStudio();a.api.setRenderer({upload(mesh){uploads.push(mesh);},draw(){},view(angle){views.push(angle);}});
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.elements['double-image'].checked=true;a.elements['double-image'].onchange();a.api.generate();
  assert.match(a.elements.alert.textContent,/Envie a imagem B/);assert.equal(a.elements.download.disabled,true);assert.equal(a.workers.length,0);
  a.api.setImageB({naturalWidth:20,naturalHeight:40,src:'b'},'b');a.api.generate();
  assert.ok(a.workers[0].data.pixelsB);assert.equal(a.workers[0].data.opts.doubleImage,true);
  const sent=a.workers[0].data;assert.ok(Math.abs(sent.wB/sent.hB-2)<.15,'B cropped to A aspect');
  a.workers[0].onerror();assert.equal(uploads.at(-1).opts.doubleImage,true);assert.equal(a.elements.download.disabled,false);
  a.elements['view-left'].onclick();a.elements['view-right'].onclick();assert.ok(views[0]<0&&views[1]>0);
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};a.api.downloadSTL();
  assert.equal(a.downloads.at(-1),'a-litofania-dupla-100mm.stl');assert.equal(new DataView(await blob.arrayBuffer()).getUint32(80,true),uploads.at(-1).triangles);
  await a.elements['frame-download'].onclick();assert.match(a.elements.alert.textContent,/acessórios planos/);
  a.elements['remove-image-b'].onclick();assert.equal(a.elements.download.disabled,true);a.api.generate();assert.match(a.elements.alert.textContent,/imagem B/);
});
test('dual projects preserve both sources and B framing; old projects clear the second source',async()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.api.setImageB({naturalWidth:20,naturalHeight:40,src:'b'},'Foto B');
  a.elements['double-image'].checked=true;a.elements['rotation-b'].value='90';a.elements['crop-zoom-b'].value='1.5';
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};await a.elements['project-save'].onclick();
  const saved=JSON.parse(await blob.text());assert.equal(saved.version,3);assert.ok(saved.imageB);assert.equal(saved.nameB,'Foto B');
  a.elements['remove-image-b'].onclick();a.elements['rotation-b'].value='0';a.elements['crop-zoom-b'].value='1';
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(saved)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements['file-name-b'].textContent,'Foto B');assert.equal(a.elements['rotation-b'].value,'90');assert.equal(a.elements['crop-zoom-b'].value,'1.5');
  a.api.generate();assert.ok(a.workers.at(-1).data.pixelsB);
  const old={format:'litholab',version:1,name:'old',shape:'flat',image:saved.image,controls:{}};
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(old)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements['double-image'].checked,false);assert.equal(a.elements['file-name-b'].textContent,'Nenhuma segunda imagem');
  a.api.generate();assert.equal(a.workers.at(-1).data.pixelsB,null);
});

test('replacing B blocks stale exports until the latest image finishes loading',()=>{
  const a=app(),loads=[];a.api.initStudio();a.elements['double-image'].checked=true;
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'old'},'old');a.api.generate();a.workers[0].onerror();assert.equal(a.elements.download.disabled,false);
  a.context.Image=class{constructor(){this.naturalWidth=40;this.naturalHeight=20;}set src(value){loads.push(this);}};
  a.api.loadBlob({type:'image/png',size:100,name:'first'},true);assert.equal(a.elements.download.disabled,true);
  a.api.generate();assert.equal(a.workers.length,1);
  a.api.loadBlob({type:'image/png',size:100,name:'latest'},true);loads[0].onload();a.api.generate();assert.equal(a.workers.length,1);
  loads[1].onload();assert.equal(a.elements['file-name-b'].textContent,'latest');a.api.generate();assert.equal(a.workers.length,2);
});
test('actual generated worker script processes both images and exports its final mesh',async()=>{
  const a=app();a.api.initStudio();a.elements['double-image'].checked=true;
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'b'},'b');
  let source;a.URL.createObjectURL=blob=>{source=blob;return 'blob:test';};a.api.generate();
  const result=[],workerContext={Blob,postMessage:data=>result.push(data)};vm.createContext(workerContext);
  vm.runInContext(await source.text(),workerContext);workerContext.onmessage({data:a.workers[0].data});
  assert.equal(result.length,2);assert.equal(result[0].final,false);assert.equal(result[1].final,true);assert.equal(result[1].mesh.opts.doubleImage,true);
  assert.equal(new DataView(await result[1].blob.arrayBuffer()).getUint32(80,true),result[1].mesh.triangles);
});

test('experimental controls persist, camera follows inclination, and old dual projects receive defaults',async()=>{
  const a=app(),views=[];a.api.initStudio();a.api.setRenderer({upload(){},draw(){},view(angle){views.push(angle);}});
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'b'},'b');
  a.elements['double-image'].checked=true;a.elements['fold-mode'].value='count';a.elements['fold-count'].value='12';a.elements['fold-angle'].value='55';a.elements['fold-separator'].value='0.6';a.api.scheduleRender();
  assert.equal(a.elements['fold-pitch'].disabled,true);assert.equal(a.elements['fold-count'].disabled,false);
  a.api.generate();a.workers[0].onerror();a.elements['view-left'].onclick();const approxAngle=Math.abs(views[0]);
  assert.ok(Math.abs(approxAngle-43*Math.PI/180)<1e-9);
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};await a.elements['project-save'].onclick();
  const saved=JSON.parse(await blob.text());assert.equal(saved.version,3);assert.equal(saved.controls['fold-count'],'12');
  a.elements['fold-angle'].value='30';a.elements['fold-separator'].value='0.2';
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(saved)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements['fold-angle'].value,'55');assert.equal(a.elements['fold-separator'].value,'0.6');
  saved.version=2;for(const id of ['fold-mode','fold-count','fold-angle','fold-separator'])delete saved.controls[id];
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(saved)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements['fold-mode'].value,'width');assert.equal(a.elements['fold-angle'].value,'45');assert.equal(a.elements['fold-separator'].value,'0.4');
});
test('test coupon downloads preserve photos and primary STL and check printer bounds',async()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'b'},'b');
  a.elements['double-image'].checked=true;a.api.generate();a.workers[0].onerror();
  const names=[a.elements['file-name'].textContent,a.elements['file-name-b'].textContent];
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};a.api.downloadSTL();const original=blob;
  await a.elements['dual-test-a'].onclick();assert.match(a.downloads.at(-1),/A-clara-B-escura/);assert.ok(new DataView(await blob.arrayBuffer()).getUint32(80,true)>0);
  await a.elements['dual-test-b'].onclick();assert.match(a.downloads.at(-1),/A-escura-B-clara/);
  assert.deepEqual([a.elements['file-name'].textContent,a.elements['file-name-b'].textContent],names);
  a.api.downloadSTL();assert.equal(blob,original);
  const count=a.downloads.length;a.elements['bed-x'].value='10';await a.elements['dual-test-a'].onclick();assert.equal(a.downloads.length,count);assert.match(a.elements.alert.textContent,/não cabe/);
});
test('import validates the active fold control after switching dimensioning modes',async()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'a'},'a');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'b'},'b');
  a.elements['double-image'].checked=true;a.elements['fold-mode'].value='count';a.elements['fold-pitch'].value='';a.api.scheduleRender();
  let blob;a.URL.createObjectURL=value=>{blob=value;return 'blob:test';};await a.elements['project-save'].onclick();const saved=JSON.parse(await blob.text());
  a.elements['fold-mode'].value='width';a.elements['fold-pitch'].value='6';a.api.scheduleRender();
  a.elements['fold-pitch'].checkValidity=()=>a.elements['fold-pitch'].value!=='';
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(saved)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements['fold-mode'].value,'count');assert.equal(a.elements['fold-pitch'].disabled,true);assert.equal(a.elements['fold-pitch'].value,'');
});

test('automatic adjustment updates dependent controls and explains changes',()=>{
  const a=app();a.elements['min-thickness'].value='3';
  a.api.scheduleRender({target:{id:'min-thickness'}});
  assert.equal(a.elements['min-thickness'].value,'3');assert.equal(a.elements['max-thickness'].value,'3.1');
  assert.match(a.elements['auto-adjust-status'].textContent,/espessura máxima/);
});
test('manual mode preserves conflicting values and can be enabled again',()=>{
  const a=app();a.api.initStudio();a.elements['auto-adjust'].checked=false;a.elements['min-thickness'].value='3';
  a.api.scheduleRender({target:{id:'min-thickness'}});assert.equal(a.elements['max-thickness'].value,'3.0');
  a.elements['auto-adjust'].checked=true;a.elements['auto-adjust'].onchange();assert.equal(a.elements['max-thickness'].value,'3.1');
});
test('automatic fold repair keeps proportional sizing consistent with the generated mesh',()=>{
  const a=app();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'demo'},'b');
  a.elements['double-image'].checked=true;a.elements['fold-mode'].value='count';a.elements.width.value='20';a.elements['fold-count'].value='20';
  a.api.scheduleRender({target:{id:'fold-count'}});a.api.generate();
  assert.equal(a.elements.width.value,'182');assert.equal(a.elements['target-height'].value,'0');
  assert.equal(a.workers[0].data.opts.height,91);a.window.LithoMesh.settings(a.workers[0].data.opts);
});

test('dual section preview traces the actual front and rear mesh at mid-height',()=>{
  const a=app();
  const mesh=a.window.LithoMesh.buildMesh({width:100,height:50,border:2,pitch:.6,minThick:.8,maxThick:3,doubleImage:true,foldPitch:16},()=>1,()=>0);
  a.api.refreshAssembly(mesh);
  const path=a.sectionPaths.at(-1);assert.equal(path.length,2*mesh.opts.nx);
  assert.ok(path.flat().every(Number.isFinite));
  assert.equal(a.elements['fold-section-canvas'].width,1000);
  assert.ok(new Set(path.map(p=>p[1].toFixed(2))).size>10,'section contains folded walls, not a rectangular block');
});

test('3D light controls redraw without rebuilding or invalidating the STL and persist in projects',async()=>{
  const a=app();a.api.initStudio();let draws=0;
  a.api.setRenderer({upload(){},draw(){draws++;}});
  a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.generate();a.workers[0].onerror();
  const workers=a.workers.length;
  a.elements['light-3d'].checked=false;a.elements['light-3d'].oninput();
  a.elements['inspection-light'].checked=false;a.elements['inspection-light'].oninput();
  a.elements.translucency.value='1.5';a.elements.translucency.oninput();
  a.elements['light-angle'].value='45';a.elements['light-angle'].oninput();
  assert.equal(draws,4);assert.equal(a.workers.length,workers);assert.equal(a.elements.download.disabled,false);
  a.api.downloadSTL();assert.equal(a.downloads.length,1);
  let blob;a.URL.createObjectURL=b=>{blob=b;return 'blob:test';};await a.elements['project-save'].onclick();
  const data=JSON.parse(await blob.text());assert.equal(data.controls['light-3d'],false);assert.equal(data.controls['inspection-light'],false);assert.equal(data.controls.translucency,'1.5');assert.equal(data.controls['light-angle'],'45');
  a.elements['inspection-light'].checked=true;a.elements['light-3d'].checked=true;a.elements.translucency.value='1';a.elements['light-angle'].value='0';
  a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(data)}];await a.elements['project-file'].onchange();
  assert.equal(a.elements['inspection-light'].checked,false);assert.equal(a.elements['light-3d'].checked,false);assert.equal(a.elements.translucency.value,'1.5');assert.equal(a.elements['light-angle'].value,'45');
});

test('entering double mode uses thin walls only for automatic untouched defaults',()=>{
  const a=app();a.api.initStudio();a.elements['double-image'].checked=true;a.elements['double-image'].onchange();
  assert.equal(a.elements['min-thickness'].value,'0.6');assert.equal(a.elements['max-thickness'].value,'1.2');
  a.elements['max-thickness'].value='2';a.elements['double-image'].onchange();assert.equal(a.elements['max-thickness'].value,'2');
  a.elements['min-thickness'].value='0.8';a.elements['max-thickness'].value='3';a.elements['auto-adjust'].checked=false;
  a.elements['double-image'].onchange();assert.equal(a.elements['max-thickness'].value,'3');
});
test('thin wall action changes exported mesh thickness for black photos and invalidates previous export',()=>{
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.setImageB({naturalWidth:40,naturalHeight:20,src:'b'},'b');
  a.elements['double-image'].checked=true;a.api.generate();a.workers[0].onerror();assert.equal(a.elements.download.disabled,false);
  a.elements['dual-thin-walls'].onclick();assert.equal(a.elements.download.disabled,true);
  a.api.generate();const opts=a.workers.at(-1).data.opts;
  const mesh=a.window.LithoMesh.buildMesh(opts,()=>0,()=>0);
  assert.equal(opts.minThick,.6);assert.equal(opts.maxThick,1.2);
  assert.ok(mesh.thicknesses.every(t=>Math.abs(t-1.2)<1e-6));
  assert.match(a.elements['dual-wall-status'].textContent,/preto usa a espessura máxima/);
});

test('3D lighting worker uses mesh rays, keeps light fixed during camera orbit and discards stale results',()=>{
  const a=app(),uniforms={},timers=[];
  const gl=new Proxy({}, {get:(target,name)=>{
    if(name==='getShaderParameter'||name==='getProgramParameter')return ()=>true;
    if(name==='getUniformLocation')return (p,key)=>key;
    if(name==='uniform1f')return (key,value)=>{uniforms[key]=value;};
    if(/^[A-Z_]+$/.test(name))return 1;
    return ()=>({});
  }});
  a.elements.glcanvas.getContext=()=>gl;a.elements.glcanvas.clientWidth=800;a.elements.glcanvas.clientHeight=500;
  a.window.addEventListener=()=>{};a.window.LithoLight=require('../mesh-light.js');
  a.context.setTimeout=fn=>{timers.push(fn);return timers.length;};
  const renderer=a.api.createGL();
  const m=a.window.LithoMesh.buildMesh({width:10,height:10,border:0,pitch:2,minThick:.6,maxThick:1.2},()=>.5);
  renderer.upload(m);assert.equal(uniforms.uLit,0);timers.at(-1)();
  const first=a.workers[0];assert.ok(first.data.positions);assert.ok(first.data.indices);assert.equal(first.data.thicknesses,undefined);
  const paths=a.window.LithoLight.vertexPaths(first.data.positions,first.data.indices,first.data.direction);
  first.onmessage({data:{paths}});assert.equal(uniforms.uLit,1);
  renderer.view(1);assert.equal(a.workers.length,1);
  assert.equal(uniforms.uInspection,1);a.elements['inspection-light'].checked=false;renderer.draw();
  assert.equal(uniforms.uInspection,0);assert.equal(uniforms.uLit,1);assert.equal(a.workers.length,1);
  a.elements['light-3d'].checked=false;renderer.draw();assert.equal(uniforms.uLit,0);assert.equal(uniforms.uInspection,0);
  a.elements['light-3d'].checked=true;
  a.elements['light-angle'].value='90';renderer.draw();assert.equal(uniforms.uLit,0);timers.at(-1)();
  first.onmessage({data:{paths}});assert.equal(uniforms.uLit,0);
  const second=a.workers[1];second.onmessage({data:{paths}});assert.equal(uniforms.uLit,1);
});

test('new shapes generate, export and restore projects without planar accessories',async()=>{
 for(const shape of ['heart','circle','sphere']) {
  const a=app();a.api.initStudio();a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');
  a.elements.width.value='40';a.elements.pitch.value='1';a.elements.breakaway.checked=true;a.elements.keyring.checked=true;
  a.api.setShape(shape);a.api.generate();assert.equal(a.workers[0].data.opts.shape,shape);assert.equal(a.workers[0].data.opts.supports,false);assert.equal(a.workers[0].data.opts.keyring,false);
  a.workers[0].onerror();assert.equal(a.elements.download.disabled,false);a.api.downloadSTL();assert.match(a.downloads[0],new RegExp('-'+shape+'-40mm'));
  let blob;a.URL.createObjectURL=b=>{blob=b;return 'blob:test';};await a.elements['project-save'].onclick();const data=JSON.parse(await blob.text());assert.equal(data.shape,shape);
  a.api.setShape('flat');a.elements['project-file'].files=[{size:100,text:async()=>JSON.stringify(data)}];await a.elements['project-file'].onchange();a.api.generate();
  assert.equal(a.workers.at(-1).data.opts.shape,shape);assert.equal(a.elements['target-height'].disabled,shape==='sphere'||shape==='heart');
 }
});

test('heart base is visible in assembly, downloads separately and respects printer bounds',async()=>{
 const a=app(),uploads=[];a.api.initStudio();a.api.setRenderer({upload:m=>uploads.push(m),draw(){}});
 a.api.setImage({naturalWidth:40,naturalHeight:20,src:'demo'},'demo');a.api.setShape('heart');a.api.generate();a.workers[0].onerror();
 const assembled=uploads.at(-1);assert.match(a.elements['assembly-status'].textContent,/base de encaixe/);
 a.elements['show-supports'].checked=false;a.elements['show-supports'].onchange();assert.ok(uploads.at(-1).positions.length<assembled.positions.length);
 await a.elements['heart-stand-download'].onclick();assert.equal(a.downloads.at(-1),'demo-base-coracao.stl');
 a.elements['bed-y'].value='10';await a.elements['heart-stand-download'].onclick();assert.equal(a.downloads.length,1);assert.match(a.elements.alert.textContent,/volume útil/);
});
