/* LithoLab web interface; image pixels never leave the browser. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const M = window.LithoMesh;
  const S = window.LithoStudio;
  const pretty = n => Number(n).toLocaleString('pt-BR');
  const mm = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const defaults = {
    width: 100, border: 2, curve: 90, minThickness: 0.8, maxThickness: 3,
    pitch: 0.45, contrast: 1, brightness: 0, gamma: 1, invert: false, flip: false
  };
  let imageName = 'demonstracao', imageW = 960, imageH = 640, pixels = null, pxW = 0, pxH = 0;
  const shapes=['flat','curved','heart','circle','sphere'];
  let currentMesh = null, shape = 'flat', renderTimer = null, objectUrl = null;
  let webgl = null, sourceImage = null, croppedCanvas = null, revision = 0, worker = null, finalSTL = null;
  let imageLoad = 0, imageLoadB = 0, sourceImageB = null, imageNameB = '', objectUrlB = null;
  let pixelsB = null, pxWB = 0, pxHB = 0, pendingA = 0, pendingB = 0;
  const extraSelectors = ['target-height','rotation','crop-zoom','pan-x','pan-y','calibration','bed-x','bed-y','bed-z','breakaway','support-height','support-reach','support-wall','support-neck','support-gap','keyring','keyring-corner','keyring-hole','keyring-rim','double-image','fold-pitch','fold-mode','fold-count','fold-angle','fold-separator','rotation-b','crop-zoom-b','pan-x-b','pan-y-b'];
  const selectors = ['width', 'border', 'curve', 'pitch', 'contrast', 'brightness', 'gamma', 'invert', 'flip', 'min-thickness', 'max-thickness'];

  function showError(message, warning = false) {
    $('alert').textContent = message;
    $('alert').className = 'alert' + (warning ? ' warning' : '');
  }
  function clearError() { $('alert').className = 'alert hidden'; }
  function setStatus(message, ready = true) {
    $('status-label').textContent = message;
    document.querySelector('.status').style.opacity = ready ? '1' : '0.75';
  }
  function getOptions() {
    const width = +$('width').value;
    return {
      shape, width, height: shape==='sphere'?width:shape==='heart'?width*7/8:(+$('target-height').value || width * imageH / imageW),
      calibration: S.calibration($('calibration').value),
      doubleImage: $('double-image').checked,
      foldPitch: +$('fold-pitch').value,
      foldMode: $('fold-mode').value,foldCount: +$('fold-count').value,
      foldAngle: +$('fold-angle').value,separator: +$('fold-separator').value,
      keyring: $('keyring').checked && shape==='flat',
      keyringCorner: $('keyring-corner').value,
      keyringHole: +$('keyring-hole').value,
      keyringRim: +$('keyring-rim').value,
      supports: $('breakaway').checked && shape==='flat',
      supportHeight: +$('support-height').value,
      supportReach: +$('support-reach').value,
      supportWall: +$('support-wall').value,
      supportNeck: +$('support-neck').value,
      supportGap: +$('support-gap').value,
      border: +$('border').value,
      pitch: +$('pitch').value,
      minThick: +$('min-thickness').value,
      maxThick: +$('max-thickness').value,
      curveDeg: shape === 'curved' ? +$('curve').value : 0,
      contrast: +$('contrast').value,
      brightness: +$('brightness').value,
      gamma: +$('gamma').value,
      invert: $('invert').checked,
      flip: $('flip').checked
    };
  }
  function updateNumbers() {
    const option = {height: shape==='sphere'?+$('width').value:shape==='heart'?+$('width').value*7/8:(+$('target-height').value || +$('width').value * imageH / imageW), curveDeg: +$('curve').value, pitch: +$('pitch').value, contrast: +$('contrast').value, brightness: +$('brightness').value, gamma: +$('gamma').value};
    $('auto-height').textContent = `${mm(option.height)} mm`;
    $('curve-out').textContent = `${option.curveDeg || +$('curve').value}°`;
    $('pitch-out').textContent = `${mm(option.pitch)} mm`;
    $('contrast-out').textContent = `${option.contrast.toFixed(2).replace('.', ',')}×`;
    $('brightness-out').textContent = `${option.brightness > 0 ? '+' : ''}${option.brightness}`;
    $('gamma-out').textContent = option.gamma.toFixed(2).replace('.', ',');
    $('dual-wall-status').textContent=`Parede nominal: ${mm(+$('min-thickness').value)}–${mm(+$('max-thickness').value)} mm. Sem inversão de tons, o preto usa a espessura máxima; não é um fundo vazio.`;
  }
  function setShape(next) {
    if($('double-image').checked)next='flat';
    shape = next;
    for(const name of shapes){$(name+'-button').classList.toggle('active',next===name);$(name+'-button').setAttribute('aria-pressed',String(next===name));}
    $('curve-row').classList.toggle('hidden', next !== 'curved');
    $('breakaway').disabled=next!=='flat';$('keyring').disabled=next!=='flat';
    $('target-height').disabled=next==='sphere'||next==='heart';
    $('shape-note').textContent=next==='sphere'?'Esfera oca: largura + bordas define o diâmetro externo. Abertura inferior para luz, com cerca de 34% do diâmetro. Foto distribuída ao redor da esfera (recorte 2:1).':next==='heart'?'Coração arredondado: altura proporcional a 87,5% da largura para preservar o contorno. Ajuste o recorte da foto sem esticar o coração.':next==='circle'?'Placa circular ou oval: use largura e altura iguais para um círculo.':'Medidas da imagem em milímetros. A borda é adicionada ao redor.';
    scheduleRender();
  }
  const autoFields={width:'width',height:'target-height',border:'border',pitch:'pitch',minThick:'min-thickness',maxThick:'max-thickness',doubleImage:'double-image',foldMode:'fold-mode',foldCount:'fold-count',foldPitch:'fold-pitch',foldAngle:'fold-angle',separator:'fold-separator',supports:'breakaway',supportHeight:'support-height',supportNeck:'support-neck',keyring:'keyring'};
  const autoNames={width:'largura',height:'altura',border:'borda',pitch:'espaçamento da malha',minThick:'espessura mínima',maxThick:'espessura máxima',foldCount:'quantidade de dobras',foldPitch:'ciclo do zigue-zague',separator:'faixa separadora',supportHeight:'altura das escoras',supportNeck:'altura das pontes'};
  function adjustSettings(id) {
    const status=$('auto-adjust-status');
    if(!$('auto-adjust').checked){status.textContent='Ajuste automático desligado. As configurações serão validadas ao gerar o modelo.';return;}
    // Do not repair incomplete numbers while the user is still typing.
    for(const field of [...selectors,...extraSelectors]) {
      const el=$(field);
      if(!el.disabled&&(!el.checkValidity()||(el.type==='number'&&el.value===''))) {
        status.textContent='Conclua os campos numéricos para ajustar as configurações.';return;
      }
    }
    try {
      const o=getOptions();
      const rotated=+$('rotation').value%180!==0;
      const w=sourceImage?.naturalWidth||960,h=sourceImage?.naturalHeight||640;
      o.height=shape==='sphere'?o.width:shape==='heart'?o.width*7/8:(+$('target-height').value||o.width*(rotated?w/h:h/w));
      if(['heart','sphere'].includes(shape)||+$('target-height').value===0)o.heightRatio=o.height/o.width;
      // Enabling double mode also selects the flat geometry in setShape.
      if(o.doubleImage)o.curveDeg=0;
      const edited=Object.keys(autoFields).find(key=>autoFields[key]===id);
      const result=M.autoSettings(o,edited);
      for(const change of result.changes) {
        if(change.key==='height'&&o.heightRatio&&Math.abs(change.after-result.options.width*o.heightRatio)<.00001)continue;
        const el=$(autoFields[change.key]);
        if(el)el.value=String(change.after);
      }
      status.textContent=result.warning?'Não foi possível ajustar automaticamente: '+result.warning:
        result.changes.length?'Ajustado: '+result.changes.map(c=>`${autoNames[c.key]||c.key} de ${mm(c.before)} para ${mm(c.after)}`).join('; ')+'.':
        'Configurações geométricas compatíveis. Cores e tratamento das imagens continuam sob seu controle.';
    } catch(e) {status.textContent='Ajuste pendente: '+e.message;}
  }
  function scheduleRender(event) {
    $('fold-section').classList.toggle('hidden',true);
    syncDoubleControls();
    if(event?.target?.id)adjustSettings(event.target.id);
    revision++;
    if (worker) { worker.terminate(); worker = null; }
    currentMesh = null; finalSTL = null;
    $('download').disabled = true;
    setStatus('Atualizando modelo…', false);
    updateNumbers();
    clearTimeout(renderTimer);
    renderTimer = setTimeout(generate, 170);
  }

  function setImage(img, name) {
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('Não foi possível ler a imagem.');
    sourceImage = img;
    imageW = img.naturalWidth;
    imageH = img.naturalHeight;
    imageName = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'fotografia';
    $('source-thumb').src = img.src;
    $('file-name').textContent = name;
    $('image-dim').textContent = `${pretty(imageW)} × ${pretty(imageH)} px`;
    scheduleRender();
  }
  function syncDoubleControls() {
    const enabled=$('double-image').checked;
    for(const id of ['double-controls','double-camera','double-previews'])$(id).classList.toggle('hidden',!enabled);
    for(const name of shapes)if(name!=='flat')$(name+'-button').disabled=enabled;
    for(const id of ['file-b','fold-pitch','rotation-b','crop-zoom-b','pan-x-b','pan-y-b','remove-image-b'])$(id).disabled=!enabled;
    const countMode=$('fold-mode').value==='count';
    $('fold-count-row').classList.toggle('hidden',!countMode);$('fold-pitch-row').classList.toggle('hidden',countMode);
    $('fold-pitch').disabled=!enabled||countMode;$('fold-count').disabled=!enabled||!countMode;
    for(const id of ['fold-mode','fold-angle','fold-separator','dual-test-a','dual-test-b'])$(id).disabled=!enabled;
    $('light-caption').textContent=enabled?'Faixas combinadas · luz aproximada':'Com luz';
  }
  function setImageB(img,name='') {
    if(img && (!img.naturalWidth||!img.naturalHeight))throw Error('Não foi possível ler a segunda imagem.');
    sourceImageB=img;imageNameB=name;
    $('source-thumb-b').classList.toggle('hidden',!img);
    if(img)$('source-thumb-b').src=img.src;
    $('file-name-b').textContent=img?name:'Nenhuma segunda imagem';
    $('image-dim-b').textContent=img?`${pretty(img.naturalWidth)} × ${pretty(img.naturalHeight)} px`:'Envie uma foto para gerar o STL duplo.';
    pixelsB=null;
    scheduleRender();
  }
  function prepareSource(img,suffix,ratio) {
    const rotation=+$('rotation'+suffix).value,angle=rotation*Math.PI/180;
    const w=rotation%180?img.naturalHeight:img.naturalWidth,h=rotation%180?img.naturalWidth:img.naturalHeight;
    const scale=Math.min(1,1200/Math.max(w,h));
    const rotated=document.createElement('canvas');rotated.width=Math.max(2,Math.round(w*scale));rotated.height=Math.max(2,Math.round(h*scale));
    const ctx=rotated.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,rotated.width,rotated.height);
    ctx.translate(rotated.width/2,rotated.height/2);ctx.rotate(angle);
    ctx.drawImage(img,-img.naturalWidth*scale/2,-img.naturalHeight*scale/2,img.naturalWidth*scale,img.naturalHeight*scale);
    const box=S.crop(rotated.width,rotated.height,ratio,+$('crop-zoom'+suffix).value,+$('pan-x'+suffix).value,+$('pan-y'+suffix).value);
    const canvas=document.createElement('canvas');canvas.width=Math.max(2,Math.round(box[2]));canvas.height=Math.max(2,Math.round(box[3]));
    const dest=canvas.getContext('2d');dest.drawImage(rotated,...box,0,0,canvas.width,canvas.height);
    const rgb=dest.getImageData(0,0,canvas.width,canvas.height).data,pixels=new Float32Array(canvas.width*canvas.height);
    for(let i=0;i<pixels.length;i++)pixels[i]=(rgb[i*4]*.2126+rgb[i*4+1]*.7152+rgb[i*4+2]*.0722)/255;
    return {canvas,pixels,w:canvas.width,h:canvas.height};
  }
  function prepareImage() {
    const swap=+$('rotation').value%180!==0;
    imageW=swap?sourceImage.naturalHeight:sourceImage.naturalWidth;imageH=swap?sourceImage.naturalWidth:sourceImage.naturalHeight;
    const opts=getOptions();
    if(opts.doubleImage&&!sourceImageB)throw Error('Envie a imagem B para gerar o modo imagem dupla.');
    const a=prepareSource(sourceImage,'',shape==='sphere'?2:opts.width/opts.height);
    croppedCanvas=a.canvas;pixels=a.pixels;pxW=a.w;pxH=a.h;
    if(opts.doubleImage){const b=prepareSource(sourceImageB,'-b',opts.width/opts.height);pixelsB=b.pixels;pxWB=b.w;pxHB=b.h;}
    else pixelsB=null;
    updateNumbers();
  }
  function drawFoldSection(mesh) {
    $('fold-section').classList.toggle('hidden',!mesh.opts.doubleImage);
    if(!mesh.opts.doubleImage)return;
    const canvas=$('fold-section-canvas'),ctx=canvas.getContext('2d');
    const {nx,ny}=mesh.opts,count=nx*ny,row=Math.floor(ny/2),points=[];
    for(let i=0;i<nx;i++){const p=(row*nx+i)*3;points.push([mesh.positions[p],mesh.positions[p+1]]);}
    for(let i=nx-1;i>=0;i--){const p=(count+row*nx+i)*3;points.push([mesh.positions[p],mesh.positions[p+1]]);}
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const scale=Math.min(960/(maxX-minX),160/(maxY-minY));
    canvas.width=1000;canvas.height=200;
    ctx.fillStyle='#0b141c';ctx.fillRect(0,0,1000,200);ctx.beginPath();
    points.forEach(([x,y],i)=>{const px=500+(x-(minX+maxX)/2)*scale,py=100+(y-(minY+maxY)/2)*scale;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);});
    ctx.closePath();ctx.fillStyle='#bbefb5';ctx.fill();
  }
  function refreshAssembly(mesh=currentMesh) {
    if(!mesh)return;
    drawFoldSection(mesh);
    let displayed=mesh;
    let message='Exibindo somente o painel. As medidas e o STL principal correspondem ao painel.';
    $('show-supports').disabled=!!(mesh.opts.supports||mesh.opts.doubleImage||!['flat','curved','heart'].includes(mesh.opts.shape));
    if(mesh.opts.supports){
      message=`Escoras triangulares incluídas no STL: altura ${mm(mesh.supportInfo.height)} mm; três pontes por lateral, com ${mm(mesh.supportInfo.neckHeight)} mm de altura e ${mm(mesh.opts.maxThick)} mm de espessura. Corte as pontes no espaço de ${mm(mesh.supportInfo.gap)} mm. Medidas e massa incluem as escoras.`;
    } else if(mesh.opts.shape==='heart'&&$('show-supports').checked){
      try {
        displayed=S.heartAssembly(mesh,+$('clearance').value,+$('feet-depth').value);
        message='Coração com base de encaixe ajustada ao contorno inferior. O coração e a base são exportados separadamente. Baixe a base em Impressora e acessórios; teste a folga em uma amostra.';
      } catch(e){message='Exibindo somente o coração: '+e.message;}
    } else if($('show-supports').checked&&!mesh.opts.doubleImage&&['flat','curved'].includes(mesh.opts.shape)){
      try {
        displayed=S.assemblyPreview(mesh,+$('clearance').value,+$('feet-depth').value);
        message='Conjunto montado: painel, moldura e dois pés. Medidas e STL principal: somente painel. Baixe os acessórios separadamente em Impressora e acessórios.';
      } catch(e) {message='Exibindo somente o painel: '+e.message;}
    }
    if(mesh.doubleInfo)message+=` Imagem dupla experimental: ${mesh.doubleInfo.folds} ciclos de ${mm(mesh.doubleInfo.period)} mm. A à esquerda, B à direita; faces a ${mm(mesh.doubleInfo.angle)}°, faixa sem imagem de ${mm(mesh.doubleInfo.separator)} mm e vista de inspeção a ±${mm(mesh.doubleInfo.viewAngle)}°. Frente fixa; tons no verso. O STL é uma lâmina sanfonada, com canais abertos no topo e na base. Os acessórios planos não se aplicam a este modo.`;
    if(mesh.keyringInfo)message+=` Alça na quina superior ${mesh.keyringInfo.corner==='left'?'esquerda':'direita'}, com furo de ${mm(mesh.keyringInfo.hole)} mm, incluída no STL. Medidas e massa incluem a alça.`;
    $('assembly-status').textContent=message;
    if(webgl)webgl.upload(displayed);
  }
  function acceptMesh(mesh, final, blob) {
    refreshAssembly(mesh);
    previewLighting(mesh);
    if(!final)return;
    currentMesh=mesh;finalSTL=blob;
    $('measure').textContent=`${mm(mesh.width)} × ${mm(mesh.depth)} × ${mm(mesh.height)} mm`;
    $('triangles').textContent=pretty(mesh.triangles);
    $('grams').textContent=`${mm(mesh.estimatedGrams)} g`;
    $('filesize').textContent=`${mm(mesh.sizeBytes/1048576)} MB`;
    if(mesh.width>+$('bed-x').value||mesh.depth>+$('bed-y').value||mesh.height>+$('bed-z').value)showError('A peça ultrapassa o volume útil configurado. Reduza as dimensões ou ajuste a impressora.',true);
    $('download').disabled=false;setStatus('Pronto para exportar');
  }
  function generationError(error) {
    currentMesh=null;finalSTL=null;$('download').disabled=true;
    for(const id of ['measure','triangles','grams','filesize'])$(id).textContent='—';
    showError(error.message || String(error));setStatus('Verifique os ajustes',false);
  }
  function imagePending(){return (pendingA&&pendingA===imageLoad)||($('double-image').checked&&pendingB&&pendingB===imageLoadB);}
  function generate() {
    if(imagePending()){setStatus('Carregando imagem…',false);return;}
    if(!sourceImage)return;
    const job=revision;
    clearError();
    try {
      for(const id of [...selectors,...extraSelectors])if(!$(id).checkValidity())throw Error('Revise o campo: '+($(id).labels?.[0]?.textContent||id));
      prepareImage();const opts=getOptions();M.settings(opts);
      const fallback=()=>{
        if(job!==revision)return;
        try {const mesh=M.buildMesh(opts,S.sampler(pixels,pxW,pxH),pixelsB?S.sampler(pixelsB,pxWB,pxHB):undefined);acceptMesh(mesh,true,M.exportBinarySTL(mesh));}
        catch(e){generationError(e);}
      };
      try {
        const code=M.workerSource+'\n'+S.workerSource+`\nonmessage = ({data}) => {
          try {
            const sample=S.sampler(data.pixels,data.w,data.h);
            const sampleB=data.pixelsB?S.sampler(data.pixelsB,data.wB,data.hB):undefined;
            const coarseOptions={...data.opts,pitch:Math.max(1.2,data.opts.pitch)};
            try { M.settings(coarseOptions); } catch(e) { coarseOptions.pitch=data.opts.pitch; }
            const coarse=M.buildMesh(coarseOptions,sample,sampleB);
            postMessage({mesh:coarse,final:false});
            const mesh=M.buildMesh(data.opts,sample,sampleB);
            const blob=M.exportBinarySTL(mesh);
            postMessage({mesh,final:true,blob},[mesh.positions.buffer,mesh.normals.buffer,mesh.indices.buffer,mesh.thicknesses.buffer,...(mesh.channels?[mesh.channels.buffer]:[])]);
          } catch(e) {postMessage({error:e.message});}
        };`;
        const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
        try {worker=new Worker(url);} finally {URL.revokeObjectURL(url);}
        const active=worker;
        active.onmessage=({data})=>{
          if(job!==revision)return;
          if(data.error)generationError(new Error(data.error));else acceptMesh(data.mesh,data.final,data.blob);
          if(data.final||data.error){active.terminate();if(worker===active)worker=null;}
        };
        active.onerror=()=>{active.terminate();if(worker===active)worker=null;fallback();};
        active.postMessage({opts,pixels,w:pxW,h:pxH,pixelsB,wB:pxWB,hB:pxHB});
      } catch(e) {fallback();}
    } catch(e) {generationError(e);}
  }
  function previewLighting(mesh) {
    const canvas = $('light-preview');
    const { nx, ny } = mesh.opts;
    const filament = S.colorRGB($('filament-color').value);
    const color = S.colorRGB($('light-color').value).map((channel,i)=>channel*filament[i]);
    canvas.width = nx; canvas.height = ny;
    const ctx = canvas.getContext('2d');
    const data = ctx.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const thick = mesh.thicknesses[(ny - 1 - j) * nx + i];
        const brightness = S.transmission(thick, mesh.opts.calibration) * +$('light-intensity').value;
        const idx = 4 * (j * nx + i);
        const light = 255 * brightness;
        data.data[idx] = Math.round(light * color[0]);
        data.data[idx + 1] = Math.round(light * color[1]);
        data.data[idx + 2] = Math.round(light * color[2]);
        data.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
    const original=$('original-preview');original.width=nx;original.height=ny;
    const oc=original.getContext('2d');oc.fillStyle='#fff';oc.fillRect(0,0,nx,ny);
    const o=mesh.opts;
    const x=o.border/o.totalWidth*nx,y=o.border/o.totalHeight*ny,w=o.width/o.totalWidth*nx,h=o.height/o.totalHeight*ny;
    oc.save();if(o.flip){oc.translate(nx,0);oc.scale(-1,1);}oc.drawImage(croppedCanvas,x,y,w,h);oc.restore();
    const treated=$('treated-preview');treated.width=nx;treated.height=ny;
    const tc=treated.getContext('2d');const td=tc.createImageData(nx,ny);
    const sample=S.sampler(pixels,pxW,pxH);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      let u=(i-x)/w,v=(j-y)/h;
      const gray=u<0||u>1||v<0||v>1?0:M.correctedGray(sample(o.flip?1-u:u,v),o);
      const n=4*(j*nx+i);td.data[n]=td.data[n+1]=td.data[n+2]=gray*255;td.data[n+3]=255;
    }
    tc.putImageData(td,0,0);
    if(o.doubleImage && pixelsB){
      for(const [id,reader] of [['double-preview-a',sample],['double-preview-b',S.sampler(pixelsB,pxWB,pxHB)]]){
        const target=$(id);target.width=nx;target.height=ny;const context=target.getContext('2d'),rgba=context.createImageData(nx,ny);
        for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
          const thick=M.thicknessAt(o.totalWidth*i/(nx-1)-o.totalWidth/2,o.totalHeight*(ny-1-j)/(ny-1),o,reader);
          const light=255*S.transmission(thick,o.calibration)*+$('light-intensity').value,at=4*(j*nx+i);
          for(let c=0;c<3;c++)rgba.data[at+c]=light*color[c];rgba.data[at+3]=255;
        }
        context.putImageData(rgba,0,0);
      }
    }
  }

  function loadBlob(file,secondary=false) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showError('Formato não suportado. Escolha uma imagem JPG, PNG ou WebP.'); return;
    }
    if (file.size > 25 * 1048576) { showError('Imagem maior que 25 MB. Reduza o tamanho do arquivo.'); return; }
    const loadId=secondary?++imageLoadB:++imageLoad;
    if(secondary)pendingB=loadId;else pendingA=loadId;
    scheduleRender();clearTimeout(renderTimer);setStatus('Carregando imagem…',false);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if(loadId!==(secondary?imageLoadB:imageLoad)){URL.revokeObjectURL(url);return;}
      if(secondary)pendingB=0;else pendingA=0;
      try { if(secondary)setImageB(img,file.name);else setImage(img, file.name); }
      catch (e) { showError(e.message || 'Erro na leitura da imagem.'); }
      const previous=secondary?objectUrlB:objectUrl;if(previous)URL.revokeObjectURL(previous);
      if(secondary)objectUrlB=url;else objectUrl=url;
    };
    img.onerror = () => { URL.revokeObjectURL(url);if(loadId===(secondary?imageLoadB:imageLoad)){if(secondary)pendingB=0;else pendingA=0;generationError(new Error('Falha ao abrir a imagem. Selecione o arquivo novamente.'));} };
    img.src = url;
  }
  function downloadSTL() {
    if (!currentMesh || !finalSTL || $('download').disabled) return;
    try {
      const blob = finalSTL;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = `${imageName}-litofania${currentMesh.opts.doubleImage?'-dupla':!['flat','curved'].includes(currentMesh.opts.shape)?'-'+currentMesh.opts.shape:''}-${Math.round(currentMesh.opts.width)}mm.stl`;
      a.href = url; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (e) { showError('Não foi possível preparar o arquivo STL: ' + e.message); }
  }

  function demoImage() {
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 640;
    const ctx = canvas.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 640);
    sky.addColorStop(0, '#243b54'); sky.addColorStop(0.55, '#b88a83'); sky.addColorStop(0.84, '#ffe7aa'); sky.addColorStop(1, '#453b50');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, 960, 640);
    const halo = ctx.createRadialGradient(655, 260, 10, 655, 260, 240);
    halo.addColorStop(0, '#fff8cf'); halo.addColorStop(0.25, '#f9d8ae'); halo.addColorStop(1, '#e9c1a100');
    ctx.fillStyle = halo; ctx.fillRect(350, 0, 610, 530);
    ctx.beginPath(); ctx.arc(655, 263, 83, 0, Math.PI * 2);ctx.fillStyle = '#fff5c1';ctx.fill();
    function ridge(color, coords) {
      ctx.beginPath();ctx.moveTo(0,640);
      for (const [x,y] of coords) ctx.lineTo(x,y);
      ctx.lineTo(960,640);ctx.closePath();ctx.fillStyle=color;ctx.fill();
    }
    ridge('#7c7284', [[0,390],[115,272],[210,359],[360,195],[474,375],[592,285],[705,368],[845,265],[960,405]]);
    ridge('#576374', [[0,445],[164,337],[284,424],[470,320],[628,435],[758,362],[960,450]]);
    ridge('#3b535b', [[0,528],[174,430],[267,460],[406,398],[565,495],[723,416],[960,520]]);
    ridge('#233d44', [[0,555],[100,494],[239,534],[375,492],[534,567],[687,482],[800,538],[960,496]]);
    function tree(x, y, h) {
      ctx.fillStyle = '#1b3439';ctx.fillRect(x-2.5,y-h,5,h+2);
      for (let i=0;i<4;i++){const t=i/4;const yy=y-h+i*h*.20;
        ctx.beginPath();ctx.moveTo(x,yy-12);ctx.lineTo(x-22*(1-t*.55),yy+22);ctx.lineTo(x+22*(1-t*.55),yy+22);ctx.closePath();ctx.fill();}
    }
    for (let i=0;i<26;i++){const x=i*45+(i%3)*11;const y=540+((i*37)%85);tree(x,y,50+((i*29)%78));}
    const url=canvas.toDataURL('image/png');const img = new Image();
    img.onload=()=>setImage(img,'Paisagem de demonstração'); img.src=url;
  }

  // WebGL2 mesh renderer with a tiny dependency-free orbit camera.
  function matMultiply(a,b) {
    const r=new Float32Array(16);
    for(let c=0;c<4;c++)for(let row=0;row<4;row++){
      let sum=0;for(let k=0;k<4;k++)sum+=a[k*4+row]*b[c*4+k];r[c*4+row]=sum;
    } return r;
  }
  function perspective(fov, aspect, near, far) {
    const f=1/Math.tan(fov/2),r=new Float32Array(16);
    r[0]=f/aspect;r[5]=f;r[10]=(far+near)/(near-far);r[11]=-1;r[14]=2*far*near/(near-far);return r;
  }
  function normalize(v) {const l=Math.hypot(...v)||1;return v.map(x=>x/l);}
  function subtract(a,b){return a.map((x,i)=>x-b[i]);}
  function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
  function lookAt(eye,target,up){
    const z=normalize(subtract(eye,target)),x=normalize(cross(up,z)),y=cross(z,x);
    return new Float32Array([
      x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
      -x.reduce((s,a,i)=>s+a*eye[i],0),-y.reduce((s,a,i)=>s+a*eye[i],0),-z.reduce((s,a,i)=>s+a*eye[i],0),1
    ]);
  }
  function createGL() {
    const canvas=$('glcanvas');
    const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
    if(!gl){$('viewer-fallback').classList.remove('hidden');return null;}
    const vertex=`#version 300 es
      layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;layout(location=2) in float aTransmission;layout(location=3) in float aChannel;
      uniform mat4 uMVP; out vec3 vNormal;out vec3 vPosition;out float vTransmission;out float vChannel; void main(){gl_Position=uMVP*vec4(aPos,1.0);vNormal=aNormal;vChannel=aChannel;vPosition=aPos;vTransmission=aTransmission;}`;
    const fragment=`#version 300 es
      precision highp float; in vec3 vNormal;in vec3 vPosition;in float vTransmission;uniform float uLit;uniform float uInspection;uniform float uTranslucency;uniform vec3 uLightDirection;uniform vec3 uLightColor;uniform float uIntensity;out vec4 color; uniform vec3 uFilamentColor;in float vChannel;uniform float uDiagnostic;
      void main(){ vec3 n=normalize(vNormal);vec3 l=normalize(vec3(-0.35,-0.78,0.52));
        float diffuse=max(dot(n,l),0.0);float fill=max(dot(n,normalize(vec3(0.2,0.8,0.35))),0.0);
        vec3 stone=uFilamentColor;float shade=0.44+0.50*diffuse+0.12*fill;
        vec3 diagnostic=vChannel<0.5?vec3(0.35):vChannel<1.5?vec3(0.12,0.62,0.95):vec3(1.0,0.42,0.08);
        vec3 appearance=stone*shade*uInspection;
        vec3 lightDirection=normalize(uLightDirection);
        float incidence=max(dot(-n,lightDirection),0.0);
        float transmitted=pow(clamp(vTransmission,0.0,1.0),1.0/max(uTranslucency,0.05));
        // Transmission comes from ray intersections with the mesh, not photo pixels.
        // Retain surface lighting so relief is still visible when backlit.
        float direct=max(dot(n,lightDirection),0.0);
        vec3 backlit=stone*shade*0.8*uInspection+stone*uLightColor*transmitted*uIntensity*(0.85*incidence+0.3*direct);
        appearance=mix(appearance,backlit,uLit);
        color=vec4(mix(appearance,diagnostic*(0.7+0.3*diffuse),uDiagnostic),1.0);}`;
    function compile(type, src) {const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
    let program;
    try {program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));}
    catch(err){$('viewer-fallback').classList.remove('hidden');console.error(err);return null;}
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    const posbuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,posbuf);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(0);
    const normbuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,normbuf);gl.vertexAttribPointer(1,3,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(1);
    const transmissionBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,transmissionBuffer);gl.vertexAttribPointer(2,1,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(2);
    const channelbuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,channelbuf);gl.vertexAttribPointer(3,1,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(3);
    const indexbuf=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexbuf);gl.bindVertexArray(null);
    let mesh=null,azimuth=-0.31,elevation=0.17,zoom=1,dragging=false,startX=0,startY=0;
    const loc=gl.getUniformLocation(program,'uMVP');
    const colorLoc=gl.getUniformLocation(program,'uFilamentColor');
    const diagnosticLoc=gl.getUniformLocation(program,'uDiagnostic');
    const lightUniforms=Object.fromEntries(['uLit','uInspection','uTranslucency','uLightDirection','uLightColor','uIntensity'].map(name=>[name,gl.getUniformLocation(program,name)]));
    let lightingWorker=null,lightingURL=null,lightingTimer=null,lightingAngle=null,lightingReady=false;
    function cancelLighting(){
      clearTimeout(lightingTimer);
      if(lightingWorker)lightingWorker.terminate();lightingWorker=null;
      if(lightingURL)URL.revokeObjectURL(lightingURL);lightingURL=null;
    }
    function requestLighting(angle){
      cancelLighting();lightingAngle=angle;lightingReady=false;
      const target=mesh;
      $('geometry-light-status').textContent='Calculando o caminho da luz na malha… Sem iluminação de inspeção, a peça fica escura enquanto aguarda.';
      lightingTimer=setTimeout(()=>{
        try {
          const source=window.LithoLight.workerSource+`\nonmessage=e=>{try{const paths=L.vertexPaths(e.data.positions,e.data.indices,e.data.direction);postMessage({paths},[paths.buffer]);}catch(error){postMessage({error:error.message});}};`;
          lightingURL=URL.createObjectURL(new Blob([source],{type:'application/javascript'}));
          const task=new Worker(lightingURL);lightingWorker=task;
          const fail=()=>{if(lightingWorker!==task)return;cancelLighting();$('geometry-light-status').textContent='Não foi possível calcular a luz. Ative a iluminação de inspeção para visualizar a peça.';};
          task.onerror=fail;
          task.onmessage=e=>{
            if(mesh!==target||lightingWorker!==task)return;
            if(e.data.error){fail();return;}
            const transmission=new Float32Array(e.data.paths.length);
            for(let i=0;i<transmission.length;i++)transmission[i]=e.data.paths[i]<.0001?1:S.transmission(e.data.paths[i],target.opts.calibration);
            gl.bindBuffer(gl.ARRAY_BUFFER,transmissionBuffer);gl.bufferData(gl.ARRAY_BUFFER,transmission,gl.STATIC_DRAW);
            cancelLighting();lightingReady=true;
            $('geometry-light-status').textContent='Luz calculada na geometria real. Girar a câmera não muda a posição da luz.';
            draw();
          };
          task.postMessage({positions:target.positions,indices:target.indices,direction:[-Math.sin(angle),Math.cos(angle),.125]});
        } catch(error){cancelLighting();$('geometry-light-status').textContent='Luz indisponível neste navegador. Ative a iluminação de inspeção para visualizar a peça.';}
      },160);
    }
    function draw() {
      const dpi=Math.min(window.devicePixelRatio||1,2);
      const w=Math.max(1,Math.round(canvas.clientWidth*dpi)),h=Math.max(1,Math.round(canvas.clientHeight*dpi));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clearColor(0.061,0.097,0.135,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      if(!mesh)return;
      const size=Math.max(mesh.width,mesh.depth,mesh.height);
      const center=mesh.center || [0,(mesh.opts.curveDeg?mesh.depth*.2:0)-mesh.opts.maxThick/2,mesh.height/2];
      const dist=size*1.92*zoom/Math.min(1,w/h);
      const eye=[center[0]+Math.sin(azimuth)*Math.cos(elevation)*dist, center[1]-Math.cos(azimuth)*Math.cos(elevation)*dist, center[2]+Math.sin(elevation)*dist];
      const proj=perspective(Math.PI/4,w/h,Math.max(0.01,dist/100),dist*10);
      const view=lookAt(eye,center,[0,0,1]);
      gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
      gl.useProgram(program);gl.uniform1f(diagnosticLoc,mesh.opts.doubleImage&&$('dual-diagnostic').checked&&$('inspection-light').checked?1:0);gl.uniform3fv(colorLoc,S.colorRGB($('filament-color').value));gl.uniformMatrix4fv(loc,false,matMultiply(proj,view));gl.bindVertexArray(vao);
      const lightAngle=(+$('light-angle').value)*Math.PI/180;
      if($('light-3d').checked&&lightingAngle!==lightAngle)requestLighting(lightAngle);
      gl.uniform1f(lightUniforms.uLit,$('light-3d').checked&&lightingReady?1:0);
      gl.uniform1f(lightUniforms.uInspection,$('inspection-light').checked?1:0);
      gl.uniform1f(lightUniforms.uTranslucency,+$('translucency').value);
      gl.uniform3fv(lightUniforms.uLightDirection,[-Math.sin(lightAngle),Math.cos(lightAngle),.125]);
      gl.uniform3fv(lightUniforms.uLightColor,S.colorRGB($('light-color').value));
      gl.uniform1f(lightUniforms.uIntensity,+$('light-intensity').value);
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_INT,0);gl.bindVertexArray(null);
    }
    function upload(next) {
      cancelLighting();lightingAngle=null;lightingReady=false;
      if(!!next.opts.doubleImage!==!!mesh?.opts.doubleImage){azimuth=next.opts.doubleImage?Math.PI-.31:-.31;elevation=.17;zoom=1;}
      mesh=next;gl.bindBuffer(gl.ARRAY_BUFFER,posbuf);gl.bufferData(gl.ARRAY_BUFFER,mesh.positions,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER,normbuf);gl.bufferData(gl.ARRAY_BUFFER,mesh.normals,gl.STATIC_DRAW);
      const transmissions=new Float32Array(mesh.positions.length/3);
      gl.bindBuffer(gl.ARRAY_BUFFER,transmissionBuffer);gl.bufferData(gl.ARRAY_BUFFER,transmissions,gl.STATIC_DRAW);
      const channelValues=new Float32Array(mesh.positions.length/3);
      if(mesh.channels){channelValues.set(mesh.channels);channelValues.set(mesh.channels,mesh.channels.length);}
      gl.bindBuffer(gl.ARRAY_BUFFER,channelbuf);gl.bufferData(gl.ARRAY_BUFFER,channelValues,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexbuf);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);draw();
    }
    canvas.addEventListener('pointerdown',ev=>{dragging=true;startX=ev.clientX;startY=ev.clientY;canvas.setPointerCapture(ev.pointerId);});
    canvas.addEventListener('pointermove',ev=>{if(!dragging)return;const dx=ev.clientX-startX,dy=ev.clientY-startY;startX=ev.clientX;startY=ev.clientY;azimuth+=dx*.009;elevation=M.clamp(elevation+dy*.007,-1.32,1.32);draw();});
    canvas.addEventListener('pointerup',()=>{dragging=false;});
    canvas.addEventListener('pointercancel',()=>{dragging=false;});
    canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=M.clamp(zoom*Math.exp(e.deltaY*.001),.55,4);draw();},{passive:false});
    $('recenter').addEventListener('click',()=>{azimuth=mesh?.opts.doubleImage?Math.PI-.31:-.31;elevation=.17;zoom=1;draw();});
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(draw).observe(canvas);
    window.addEventListener('resize',draw);
    function view(angle){azimuth=angle;elevation=.08;zoom=1;draw();}
    draw();return {upload,draw,view};
  }

  function saveBlob(blob,name) {
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  const materialIds=['min-thickness','max-thickness','calibration','filament-color'];
  const projectIds=[...selectors,...extraSelectors,'auto-adjust','light-3d','inspection-light','translucency','light-angle','clearance','led-width','feet-depth','light-intensity','light-color','filament-color','preview-zoom','show-supports'];
  function values(ids) {return Object.fromEntries(ids.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));}
  function applyValues(data,ids) {
    for(const id of ids) {
      if(!(id in data))continue;
      const el=$(id);
      if(el.type==='color')S.colorRGB(data[id]);
      if(el.type==='checkbox') {if(typeof data[id]!=='boolean')throw Error('Valor inválido: '+id);el.checked=data[id];}
      else {if(typeof data[id]!=='string'||data[id].length>10000)throw Error('Valor inválido: '+id);el.value=data[id];}
    }
    syncDoubleControls();
    for(const id of ids){const el=$(id);if(!el.disabled&&(!el.checkValidity()||(el.tagName==='SELECT'&&!el.value)))throw Error('Valor inválido: '+id);}
    S.calibration($('calibration').value);
  }
  function initStudio() {
    const guarded=fn=>async()=>{try{await fn();}catch(e){showError(e.message||String(e));}};
    syncDoubleControls();
    $('auto-adjust').onchange=()=>{adjustSettings('auto-adjust');scheduleRender();};
    const thinWalls=()=>{
      $('min-thickness').value='0.6';$('max-thickness').value='1.2';
    };
    $('double-image').onchange=()=>{
      if($('double-image').checked&&$('auto-adjust').checked&&+$('min-thickness').value===defaults.minThickness&&+$('max-thickness').value===defaults.maxThickness)thinWalls();
      setShape(shape);scheduleRender({target:{id:'double-image'}});
    };
    $('dual-thin-walls').onclick=()=>{
      if(!$('double-image').checked)return;
      thinWalls();scheduleRender({target:{id:'max-thickness'}});
    };
    $('file-b').onchange=e=>{loadBlob(e.target.files[0],true);e.target.value='';};
    $('remove-image-b').onclick=()=>{imageLoadB++;if(objectUrlB)URL.revokeObjectURL(objectUrlB);objectUrlB=null;setImageB(null);};
    const viewAngle=()=>((currentMesh?.doubleInfo?.viewAngle)??(98-+$('fold-angle').value))*Math.PI/180;
    $('view-left').onclick=()=>{if(webgl)webgl.view(-viewAngle());};
    $('view-right').onclick=()=>{if(webgl)webgl.view(viewAngle());};
    $('view-relief').onclick=()=>{if(webgl)webgl.view(Math.PI-.31);};
    for(const id of ['light-3d','inspection-light','translucency','light-angle'])$(id).oninput=()=>{if(webgl)webgl.draw();};
    $('dual-diagnostic').onchange=()=>{if(webgl)webgl.draw();};
    $('preview-zoom').oninput=()=>document.querySelectorAll('.comparison canvas').forEach(c=>c.style.transform=`scale(${$('preview-zoom').value})`);
    for(const id of ['light-intensity','light-color'])$(id).oninput=()=>{if(currentMesh)previewLighting(currentMesh);if(webgl)webgl.draw();};
    const filamentPresets=['#ffffff','#f3e4c8','#d83b35','#ed8b23','#f5d547','#36945d','#3879d5','#9258b2','#ed91b4','#888888','#202020'];
    const syncFilament=()=>{
      const color=$('filament-color').value.toLowerCase();
      $('filament-preset').value=filamentPresets.includes(color)?color:'';
    };
    $('filament-color').oninput=()=>{
      syncFilament();
      if(webgl)webgl.draw();
      if(currentMesh)previewLighting(currentMesh);
    };
    $('filament-preset').onchange=()=>{
      if(!$('filament-preset').value)return;
      $('filament-color').value=$('filament-preset').value;
      $('filament-color').oninput();
    };
    syncFilament();
    $('show-supports').onchange=()=>refreshAssembly();
    for(const id of ['clearance','feet-depth'])$(id).addEventListener('input',()=>refreshAssembly());
    const encodeImage=img=>{
      if(!img)return null;
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      canvas.getContext('2d').drawImage(img,0,0);return canvas.toDataURL('image/png');
    };
    $('project-save').onclick=guarded(()=>{
      if(imagePending())throw Error('Aguarde o carregamento da imagem antes de salvar.');
      if(!sourceImage)throw Error('Selecione uma imagem primeiro.');
      if($('double-image').checked&&!sourceImageB)throw Error('Envie a imagem B antes de salvar o projeto duplo.');
      const data={format:'litholab',version:3,name:imageName,shape,controls:values(projectIds),image:encodeImage(sourceImage),imageB:encodeImage(sourceImageB),nameB:imageNameB};
      const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
      if(blob.size>80*1048576)throw Error('Projeto maior que 80 MB. Reduza as imagens antes de salvar.');
      saveBlob(blob,imageName+'.litholab.json');
    });
    $('project-open').onclick=()=>$('project-file').click();
    $('project-file').onchange=guarded(async()=>{
      const file=$('project-file').files[0];$('project-file').value='';if(!file)return;
      if(file.size>80*1048576)throw Error('Projeto maior que 80 MB.');
      const data=JSON.parse(await file.text());
      const isPng=value=>typeof value==='string'&&/^data:image\/png;base64,/.test(value);
      if(data.format!=='litholab'||![1,2,3].includes(data.version)||!shapes.includes(data.shape)||typeof data.name!=='string'||!data.controls||!isPng(data.image))throw Error('Projeto inválido ou versão não suportada.');
      if(data.imageB!=null&&(!isPng(data.imageB)||typeof data.nameB!=='string'))throw Error('Segunda imagem do projeto inválida.');
      if(data.controls['double-image']&&(!data.imageB||data.shape!=='flat'))throw Error('O projeto duplo precisa de duas imagens e formato plano.');
      const id=++imageLoad,idB=++imageLoadB;
      const decode=src=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Imagem do projeto inválida.'));img.src=src;});
      const [img,imgB]=await Promise.all([decode(data.image),data.imageB?decode(data.imageB):Promise.resolve(null)]);
      if(id!==imageLoad||idB!==imageLoadB)return;
      const before=values(projectIds);
      try {applyValues({'inspection-light':true,'light-3d':true,'translucency':'1','light-angle':'0','filament-color':'#ffffff','show-supports':true,'breakaway':false,'keyring':false,'double-image':false,'fold-mode':'width','fold-count':'17','fold-angle':'45','fold-separator':'0.4',...data.controls},projectIds);}catch(e){applyValues(before,projectIds);throw e;}
      setImage(img,data.name);setImageB(imgB,imgB?data.nameB:'');setShape(data.shape);$('preview-zoom').oninput();syncFilament();
      if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}if(objectUrlB){URL.revokeObjectURL(objectUrlB);objectUrlB=null;}
    });
    for(const swapped of [false,true])$(swapped?'dual-test-b':'dual-test-a').onclick=guarded(()=>{
      const mesh=M.buildDoubleCoupon(getOptions(),swapped);
      if(mesh.width>+$('bed-x').value||mesh.depth>+$('bed-y').value||mesh.height>+$('bed-z').value)throw Error('O padrão de teste não cabe no volume útil configurado. Reduza o ciclo ou ajuste a impressora.');
      const info=mesh.doubleInfo;
      saveBlob(M.exportBinarySTL(mesh),`teste-duplo-${mesh.testPattern}-${info.angle}graus-${info.period.toFixed(2)}mm-faixa${info.separator.toFixed(1)}mm.stl`);
      $('dual-test-status').textContent=`${mesh.testPattern}: ${mm(mesh.width)} × ${mm(mesh.depth)} × ${mm(mesh.height)} mm, ${info.folds} dobras. Compare as vistas a ±${mm(info.viewAngle)}°. Padrão sem correção de tons nem calibração; compare com exposição fixa. A remoção de interferência não é garantida.`;
    });
    const refreshPresets=()=>{
      const presets=JSON.parse(localStorage.getItem('litholab-materials')||'{}');
      $('preset-list').replaceChildren(new Option('Selecione',''));
      for(const name of Object.keys(presets))$('preset-list').add(new Option(name,name));
      return presets;
    };
    try{refreshPresets();}catch(e){$('preset-status').textContent='Armazenamento local indisponível; use Salvar projeto.';}
    $('preset-save').onclick=guarded(()=>{
      S.calibration($('calibration').value);M.settings(getOptions());
      const name=$('preset-name').value.trim();if(!name)throw Error('Informe um nome para o perfil.');
      const presets=refreshPresets();Object.defineProperty(presets,name,{value:values(materialIds),enumerable:true,configurable:true,writable:true});
      localStorage.setItem('litholab-materials',JSON.stringify(presets));refreshPresets();$('preset-list').value=name;$('preset-status').textContent='Perfil salvo neste navegador.';
    });
    $('preset-load').onclick=guarded(()=>{
      const name=$('preset-list').value;if(!name)throw Error('Selecione um perfil.');
      const presets=JSON.parse(localStorage.getItem('litholab-materials')||'{}'),before=values(materialIds);
      try{applyValues({'inspection-light':true,'light-3d':true,'translucency':'1','light-angle':'0','filament-color':'#ffffff',...presets[name]},materialIds);M.settings(getOptions());}catch(e){applyValues(before,materialIds);throw e;}
      $('preset-name').value=name;syncFilament();scheduleRender();
    });
    function steps() {
      const min=+$('min-thickness').value,max=+$('max-thickness').value;
      if(!Number.isFinite(min)||!Number.isFinite(max)||min<.4||max>8||max<=min)throw Error('Revise as espessuras da escala.');
      return Array.from({length:8},(_,i)=>min+(max-min)*i/7);
    }
    function labels(){try{$('calibration-labels').textContent='Da esquerda para a direita: '+steps().map(x=>x.toFixed(3)).join(' · ')+' mm. Escala: 80 × 20 mm, vista pela face em relevo.';}catch(e){$('calibration-labels').textContent=e.message;}}
    for(const id of materialIds.slice(0,2))$(id).addEventListener('input',labels);labels();
    $('calibration-download').onclick=guarded(()=>{
      const list=steps();labels();
      const opts={width:80,height:20,border:0,pitch:.5,minThick:list[0],maxThick:list[7],curveDeg:0};
      const mesh=M.buildMesh(opts,u=>1-Math.min(7,Math.floor(u*8))/7);
      saveBlob(M.exportBinarySTL(mesh),`calibracao-${list[0]}-${list[7]}mm.stl`);
    });
    for(const kind of ['frame','base','feet','heart-stand'])$(kind+'-download').onclick=guarded(()=>{
      if(!currentMesh)throw Error('Aguarde a atualização do modelo.');
      if(currentMesh.opts.doubleImage)throw Error('Os acessórios planos não se aplicam ao modo imagem dupla.');
      if(kind!=='heart-stand'&&(shape!=='flat'||currentMesh.opts.border<2))throw Error('Use um painel plano com borda de pelo menos 2 mm para estes acessórios.');
      if(kind==='feet' && !$('feet-depth').checkValidity())throw Error('A profundidade dos pés deve estar entre 40 e 160 mm.');
      const mesh=kind==='heart-stand'?S.heartStand(currentMesh,+$('clearance').value,+$('feet-depth').value):kind==='feet'
        ? S.sideFeet(currentMesh.opts.maxThick + +$('clearance').value + 4,+$('clearance').value,+$('feet-depth').value)
        : S.accessory(kind,currentMesh.opts.totalWidth,currentMesh.opts.totalHeight,currentMesh.opts.maxThick,+$('clearance').value,+$('led-width').value);
      const extents=[0,1,2].map(axis=>{
        let lo=Infinity,hi=-Infinity;for(let i=axis;i<mesh.positions.length;i+=3){lo=Math.min(lo,mesh.positions[i]);hi=Math.max(hi,mesh.positions[i]);}return hi-lo;
      });
      if(extents.some((n,i)=>n>+$( ['bed-x','bed-y','bed-z'][i]).value))throw Error('O acessório ultrapassa o volume útil configurado. Reduza as dimensões do painel ou do acessório.');
      saveBlob(M.exportBinarySTL(mesh),`${imageName}-${kind==='heart-stand'?'base-coracao':kind==='frame'?'moldura':kind==='feet'?'pes-laterais-par':'base'}.stl`);
    });
  }

  function init() {
    initStudio();
    for(const id of [...selectors,...extraSelectors]) $(id).addEventListener('input',scheduleRender);
    for(const name of shapes)$(name+'-button').addEventListener('click',()=>{setShape(name);scheduleRender({target:{id:'shape'}});});
    $('download').addEventListener('click',downloadSTL);
    $('reset').addEventListener('click',()=>{
      for(const [name,val] of Object.entries(defaults)){
        const el=$(name==='minThickness'?'min-thickness':name==='maxThickness'?'max-thickness':name);
        if(el.type==='checkbox')el.checked=val;else el.value=val;
      }
      for(const id of extraSelectors) {if($(id).type==='checkbox')$(id).checked=$(id).defaultChecked;else if($(id).tagName==='SELECT')$(id).value=$(id).options[0].value;else $(id).value=$(id).defaultValue;}
      setShape('flat');
      $('auto-adjust').checked=true;
      scheduleRender({target:{id:'auto-adjust'}});
    });
    $('dropzone').addEventListener('click',()=>$('file').click());
    $('dropzone').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('file').click();}});
    $('file').addEventListener('change',e=>{loadBlob(e.target.files[0]);e.target.value='';});
    ['dragenter','dragover'].forEach(type=>$('dropzone').addEventListener(type,e=>{e.preventDefault();e.stopPropagation();$('dropzone').classList.add('over');}));
    ['dragleave','drop'].forEach(type=>$('dropzone').addEventListener(type,e=>{e.preventDefault();e.stopPropagation();$('dropzone').classList.remove('over');}));
    $('dropzone').addEventListener('drop',e=>loadBlob(e.dataTransfer.files[0]));
    $('download').disabled=true;
    webgl=createGL();demoImage();
  }
  init();
})();
