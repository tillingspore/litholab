/* LithoLab geometry engine - no dependencies, usable in browsers and Node.js. */
(function (root, factory) {
  const api = factory();
  api.workerSource = `const M = (${factory.toString()})();`;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LithoMesh = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // Rounded variant of the reference: smooth, horizontal tangents at the
  // lower tip and upper cleft instead of the original square-root cusps.
  function heartOutline(angle) {
    const dx=2*Math.sin(angle),dy=1.75*Math.cos(angle);
    let lo=0,hi=3;
    for(let i=0;i<36;i++) {
      const r=(lo+hi)/2,x=Math.abs(dx*r),y=-.75+dy*r;
      const upperX=.18+1.82*(Math.hypot(x,.25)-.25)/(Math.hypot(2,.25)-.25);
      const lowerX=(Math.hypot(x,.45)-.45)/(Math.hypot(2,.45)-.45);
      const inside=x<=2&&y<=Math.sqrt(Math.max(0,1-(upperX-1)**2))&&y>=-2.5*Math.sqrt(Math.max(0,1-lowerX));
      if(inside)lo=r;else hi=r;
    }
    return [dx*lo/2,dy*lo/1.75];
  }

  function minimumFoldPeriod(thickness,angle) {
    const radians=angle*Math.PI/180;
    // 0.4 mm open depth beyond the worst-case wall thickness. This is a
    // geometric clearance, not an optical or printer-resolution guarantee.
    return 2*(thickness/Math.cos(radians)+.4)/Math.tan(radians);
  }

  // Constraint repair, not an optical optimizer. Never override the edited field.
  // Commit only a fully validated result, so a failed repair cannot leave half a preset.
  function autoSettings(input, edited) {
    const o={...input};
    const set=(key,value)=>{
      value=typeof value==='number'?Math.round(value*1e6)/1e6:value;
      if(o[key]===value)return;
      if(key===edited)throw Error('A escolha atual entra em conflito com os limites dos outros controles.');
      o[key]=value;
      if(key==='width'&&o.heightRatio)o.height=value*o.heightRatio;
    };
    try {
      if(o.maxThick<=o.minThick) {
        if(edited==='maxThick')set('minThick',Math.max(.4,Math.round((o.maxThick-.1)*10)/10));
        else set('maxThick',Math.min(8,Math.round((o.minThick+.1)*10)/10));
      }
      if((o.doubleImage||o.supports||o.keyring)&&o.border<2) {
        if(edited==='border')throw Error('Imagem dupla, escoras e alça precisam de borda de pelo menos 2 mm. Aumente a borda ou desative esses recursos.');
        set('border',2);
      }
      if(o.height<10||o.height>400)set('height',clamp(o.height,10,400));
      if(o.supports&&o.height+2*o.border<20)set('height',20-2*o.border);
      if(o.doubleImage) {
        const W=o.width+2*o.border;
        if(o.foldMode==='count'&&W/o.foldCount<2.5) {
          if(edited==='foldCount')set('width',Math.ceil(o.foldCount*2.5-2*o.border));
          else set('foldCount',Math.max(2,Math.floor(W/2.5)));
        }
        const width=o.width+2*o.border;
        let count=o.foldMode==='count'?o.foldCount:Math.max(2,Math.round(width/o.foldPitch));
        if(o.separator>width/count/4) {
          if(edited==='separator') {
            const maxCount=Math.floor(width/(4*o.separator));
            if(o.foldMode==='count')set('foldCount',Math.max(2,maxCount));
            else {
              let cycle=o.foldPitch;
              while(Math.round(width/cycle)>maxCount&&cycle<40)cycle=Math.round((cycle+.5)*2)/2;
              set('foldPitch',cycle);
            }
          } else set('separator',Math.max(.2,Math.floor((width/count/4+1e-9)*10)/10));
        }
      }
      if(o.doubleImage) {
        if(o.keyring)throw Error('A alça plana não é compatível com a lâmina sanfonada aberta. Desative a alça.');
        const period=minimumFoldPeriod(o.maxThick,o.foldAngle),W=o.width+2*o.border;
        const count=o.foldMode==='count'?o.foldCount:Math.max(2,Math.round(W/o.foldPitch));
        if(W/count<period) {
          if(o.foldMode==='count') {
            if(edited==='foldCount')set('width',Math.ceil(count*period-2*o.border));
            else set('foldCount',Math.max(2,Math.floor(W/period)));
          } else if(edited==='foldPitch')throw Error('Ciclo pequeno demais para manter o V aberto. Aumente o ciclo ou reduza a espessura máxima.');
          else {
            let cycle=o.foldPitch;
            while(W/Math.max(2,Math.round(W/cycle))<period&&cycle<40)cycle=Math.round((cycle+.5)*2)/2;
            set('foldPitch',cycle);
          }
        }
      }
      // Use the exact mesh equations, including extra separator columns.
      const samples=p=>{
        const W=o.width+2*o.border,H=o.height+2*o.border;
        if(o.shape==='sphere')return (Math.ceil(Math.PI*W/p)+1)*(Math.ceil(Math.PI*W*160/360/p)+1);
        const folds=o.foldMode==='count'?o.foldCount:Math.max(2,Math.round(W/o.foldPitch));
        const nx=o.doubleImage?folds*2*(Math.max(3,Math.ceil((W/folds/2-o.separator)/p))+2)+1:Math.ceil(W/p)+1;
        return nx*(Math.ceil(H/p)+1);
      };
      if(samples(o.pitch)>155000) {
        let pitch=o.pitch;
        while(samples(pitch)>155000&&pitch<1.2)pitch=Math.round((pitch+.05)*20)/20;
        set('pitch',pitch);
      }
      if(o.supports) {
        const H=o.height+2*o.border,n=Math.ceil(H/o.pitch),rows=Math.ceil(o.supportNeck/(H/n));
        if(Math.floor(n*o.supportHeight/100)<3*rows+4) {
          const needed=5*Math.ceil(100*(3*rows+4)/n/5);
          if(needed<=90&&edited!=='supportHeight')set('supportHeight',needed);
          else if(edited!=='supportNeck'&&Math.floor(n*o.supportHeight/100)>=3*Math.ceil(.3/(H/n))+4)set('supportNeck',.3);
          else throw Error('As pontes das escoras não cabem nesta altura. Aumente a altura do painel ou reduza a altura das pontes.');
        }
      }
      if(o.width>200||o.pitch>1.2)throw Error('Não foi possível conciliar a escolha com os limites da interface.');
      settings(o);
      // Collapse repeated updates, keeping a stable summary of the final state.
      return {options:o,changes:Object.keys(o).filter(k=>o[k]!==input[k]).map(key=>({key,before:input[key],after:o[key]})),warning:''};
    } catch(error) {return {options:{...input},changes:[],warning:error.message};}
  }

  function settings(input) {
    const shape=input.shape??(input.curveDeg?'curved':'flat');
    if(!['flat','curved','heart','circle','sphere'].includes(shape))throw Error('Formato de litofania inválido.');
    if(!['flat','curved'].includes(shape)&&(input.doubleImage||input.supports||input.keyring||input.curveDeg))throw Error('Este formato usa imagem única, sem escoras ou alça plana.');
    const width = Number(input.width);
    const height = shape==='sphere'?width:shape==='heart'?width*7/8:Number(input.height);
    const border = Number(input.border || 0);
    const pitch = Number(input.pitch);
    const minThick = Number(input.minThick);
    const maxThick = Number(input.maxThick);
    const curveDeg = Number(input.curveDeg || 0);
    for (const [name, value] of Object.entries({ width, height, border, pitch, minThick, maxThick, curveDeg })) {
      if (!Number.isFinite(value)) throw new Error(`Valor inválido: ${name}`);
    }
    if (width < 10 || height < 10 || width > 400 || height > 400) throw new Error('Dimensões da imagem fora dos limites (10 a 400 mm).');
    if (border < 0 || border > 12) throw new Error('A borda deve estar entre 0 e 12 mm.');
    if (pitch < 0.2 || pitch > 2) throw new Error('A resolução deve estar entre 0,2 e 2 mm.');
    if (minThick < 0.4 || maxThick > 8 || maxThick <= minThick) throw new Error('Espessuras incompatíveis.');
    if (curveDeg < 0 || curveDeg > 180) throw new Error('Curvatura deve estar entre 0° e 180°.');
    const totalWidth = width + 2 * border;
    if(shape==='sphere'&&totalWidth/2<=maxThick+1)throw Error('A esfera precisa de diâmetro maior para acomodar a espessura.');
    const totalHeight = height + 2 * border;
    const doubleImage=input.doubleImage===true,foldPitch=Number(input.foldPitch ?? 16);
    const foldMode=input.foldMode ?? 'width',foldCount=Number(input.foldCount ?? 17);
    const foldAngle=Number(input.foldAngle ?? 45),separator=Number(input.separator ?? .4);
    if(doubleImage){
      if(curveDeg || border<2)throw Error('Imagem dupla requer painel plano com borda de pelo menos 2 mm.');
      if(!['width','count'].includes(foldMode))throw Error('Selecione largura ou quantidade de dobras.');
      if(foldMode==='width'&&(!Number.isFinite(foldPitch)||foldPitch<3||foldPitch>40))throw Error('O ciclo do zigue-zague deve estar entre 3 e 40 mm.');
      if(foldMode==='count'&&(!Number.isInteger(foldCount)||foldCount<2||foldCount>80))throw Error('Use de 2 a 80 dobras inteiras.');
      if(!Number.isFinite(foldAngle)||foldAngle<30||foldAngle>65)throw Error('A inclinação deve estar entre 30° e 65°.');
      if(!Number.isFinite(separator)||separator<.2||separator>1.2)throw Error('A faixa de separação deve estar entre 0,2 e 1,2 mm.');
    }
    const folds=doubleImage?(foldMode==='count'?foldCount:Math.max(2,Math.round(totalWidth/foldPitch))):0;
    const halfPeriod=doubleImage?totalWidth/folds/2:0;
    if(doubleImage&&foldMode==='count'&&halfPeriod<1.25)throw Error('Dobras estreitas demais: reduza a quantidade para obter ciclos de pelo menos 2,5 mm.');
    if(doubleImage&&separator>halfPeriod/2)throw Error('Faixa separadora larga demais para essas dobras. Reduza a faixa ou aumente a largura do ciclo.');
    if(doubleImage && totalWidth/folds+1e-9<minimumFoldPeriod(maxThick,foldAngle))
      throw Error('As paredes fechariam o espaço do V. Reduza as dobras, aumente o ciclo/largura ou reduza a espessura máxima.');
    if(doubleImage && input.keyring)throw Error('Desative a alça plana para usar a lâmina sanfonada aberta.');
    // Explicit columns at the edges of each separator keep its physical width
    // independent of the photo mesh resolution, without oversampling the whole panel.
    const facetOffsets=[];
    if(doubleImage){
      const interior=Math.max(3,Math.ceil((halfPeriod-separator)/pitch));
      facetOffsets.push(0);
      for(let k=0;k<=interior;k++)facetOffsets.push(separator/2+(halfPeriod-separator)*k/interior);
      facetOffsets.push(halfPeriod);
    }
    const facetSteps=doubleImage?facetOffsets.length-1:0;
    const nx = shape==='sphere'?Math.ceil(Math.PI*totalWidth/pitch)+1:doubleImage?folds*2*facetSteps+1:Math.ceil(totalWidth / pitch) + 1;
    const ny = Math.ceil((shape==='sphere'?Math.PI*totalHeight*160/360:totalHeight) / pitch) + 1;
    const samples = nx * ny;
    if (samples > 155000) throw new Error(`Malha muito detalhada (${samples.toLocaleString('pt-BR')} pontos). ${doubleImage?'Aumente o espaçamento da malha/ciclo ou reduza o tamanho do painel.':'Aumente o espaçamento da malha.'}`);
    const keyring=input.keyring===true,keyringCorner=input.keyringCorner ?? 'right';
    const keyringHole=Number(input.keyringHole ?? 5),keyringRim=Number(input.keyringRim ?? 2);
    if(keyring){
      if(curveDeg || border<2)throw Error('A alça de chaveiro requer painel plano com borda de pelo menos 2 mm.');
      if(!['left','right'].includes(keyringCorner)||!Number.isFinite(keyringHole)||!Number.isFinite(keyringRim)||keyringHole<3||keyringHole>12||keyringRim<1.2||keyringRim>4)throw Error('Dimensões inválidas da alça: furo de 3 a 12 mm e parede de 1,2 a 4 mm.');
      if(keyringHole/Math.cos(Math.PI/64)+2*keyringRim>totalWidth)throw Error('A alça é maior que a largura do painel. Reduza o furo ou a parede.');
    }
    const supports = input.supports === true;
    const supportHeight=Number(input.supportHeight ?? 75),supportReach=Number(input.supportReach ?? 25);
    const supportWall=Number(input.supportWall ?? 1.2),supportNeck=Number(input.supportNeck ?? .6),supportGap=Number(input.supportGap ?? 3);
    if(supports){
      if(curveDeg || border<2 || totalHeight<20)throw Error('Escoras destacáveis requerem painel plano, borda mínima de 2 mm e altura externa mínima de 20 mm.');
      if(![supportHeight,supportReach,supportWall,supportNeck,supportGap].every(Number.isFinite) || supportHeight<40 || supportHeight>90 || supportReach<10 || supportReach>60 || supportWall<.8 || supportWall>3 || supportNeck<.3 || supportNeck>1.2 || supportGap<2 || supportGap>6)throw Error('Dimensões inválidas das escoras destacáveis.');
      const step=totalHeight/(ny-1),top=Math.floor((ny-1)*supportHeight/100),rows=Math.ceil(supportNeck/step);
      if(top<3*rows+4)throw Error('Escora baixa demais para três pontes separadas nesta malha. Aumente a altura das escoras ou reduza o espaçamento da malha/altura das pontes.');
    }
    return { ...input, shape, width, height, border, pitch, minThick, maxThick, curveDeg, totalWidth, totalHeight, nx, ny, samples, doubleImage, foldPitch, foldMode, foldCount, foldAngle, separator, folds, halfPeriod, facetOffsets, facetSteps, keyring, keyringCorner, keyringHole, keyringRim, supports, supportHeight, supportReach, supportWall, supportNeck, supportGap };
  }

  function correctedGray(value, opts) {
    let g = clamp(value, 0, 1);
    const contrast = Number(opts.contrast ?? 1);
    const brightness = Number(opts.brightness ?? 0);
    const gamma = Number(opts.gamma ?? 1);
    g = clamp((g - 0.5) * contrast + 0.5 + brightness / 100, 0, 1);
    g = Math.pow(g, gamma);
    return opts.invert ? 1 - g : g;
  }

  function thicknessAt(x, z, opts, sampler) {
    const u = (x + opts.width / 2) / opts.width;
    const v = (z - opts.border) / opts.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) return opts.maxThick;
    const sampleU = opts.flip ? 1 - u : u;
    const gray = correctedGray(sampler(sampleU, 1 - v), opts);
    if (opts.calibration && opts.calibration.length >= 2) {
      const points = opts.calibration;
      const target = points[0][1] + gray * (points[points.length - 1][1] - points[0][1]);
      for (let i = 1; i < points.length; i++) {
        if (target <= points[i][1]) {
          const t = (target - points[i - 1][1]) / (points[i][1] - points[i - 1][1]);
          return clamp(points[i - 1][0] + t * (points[i][0] - points[i - 1][0]), opts.minThick, opts.maxThick);
        }
      }
    }
    return opts.minThick + (1 - gray) * (opts.maxThick - opts.minThick);
  }

  function columnX(i,opts){
    if(!opts.doubleImage)return opts.totalWidth*i/(opts.nx-1)-opts.totalWidth/2;
    return Math.floor(i/opts.facetSteps)*opts.halfPeriod+opts.facetOffsets[i%opts.facetSteps]-opts.totalWidth/2;
  }
  function keyringRange(opts){
    const needed=opts.keyringHole/Math.cos(Math.PI/64)+2*opts.keyringRim;
    let start=0,end=opts.nx-1;
    if(opts.keyringCorner==='left'){
      end=1;while(end<opts.nx-1&&columnX(end,opts)-columnX(0,opts)<needed)end++;
    } else {
      start=opts.nx-2;while(start>0&&columnX(opts.nx-1,opts)-columnX(start,opts)<needed)start--;
    }
    return {start,end};
  }
  // Keep the visible zig-zag independent of the photographs. Each photo varies
  // only the rear surface. Ridges/valleys have neutral max-thickness bands;
  // no vertex averages samples from A and B. Only lateral edges flatten for
  // supports. Top/bottom follow the folds: no end caps across the V channels.
  function doublePoint(i,z,opts,samplerA,samplerB) {
    const {totalHeight:H,facetSteps:n,folds,halfPeriod,facetOffsets,separator}=opts;
    const x=columnX(i,opts),facet=Math.floor(i/n),local=facetOffsets[i%n];
    const ramp=Math.min(2,opts.width/8,opts.height/8);
    const envelope=Math.min(clamp((x+opts.width/2)/ramp,0,1),clamp((opts.width/2-x)/ramp,0,1));
    if(envelope===0)return {thick:opts.maxThick,offset:0,factor:1,channel:0};
    const angle=opts.foldAngle*Math.PI/180;
    const offset=(facet%2?halfPeriod-local:local)*Math.tan(angle)*envelope;
    const factor=1+(1/Math.cos(angle)-1)*envelope;
    if(z<=opts.border || z>=H-opts.border)return {thick:opts.maxThick,offset,factor,channel:0};
    if(local<=separator/2+1e-9 || local>=halfPeriod-separator/2-1e-9)return {thick:opts.maxThick,offset,factor,channel:0};
    const u=(local-separator/2)/(halfPeriod-separator),tooth=Math.floor(facet/2);
    const channel=facet%2?2:1;
    const mappedX=opts.totalWidth*(tooth+u)/folds-opts.totalWidth/2;
    if(mappedX < -opts.width/2 || mappedX > opts.width/2)return {thick:opts.maxThick,offset,factor,channel:0};
    return {thick:thicknessAt(mappedX,z,opts,channel===1?samplerA:samplerB),offset,factor,channel};
  }

  // Stitch sacrificial gussets into the panel side walls: no overlapping shells.
  // Three short bridges per side leave room for cutters between panel and gusset.
  function breakawaySides(opts, original, triangle) {
    const {nx,ny,totalWidth:W,totalHeight:H,maxThick:T}=opts;
    const count=nx*ny, points=Array.from(original), dz=H/(ny-1);
    const top=Math.floor((ny-1)*opts.supportHeight/100);
    const rows=Math.max(1,Math.ceil(opts.supportNeck/dz));
    const attached=new Set();
    let previous=-rows;
    for(const [index,fraction] of [.15,.5,.85].entries()){
      const start=clamp(Math.round(top*fraction),previous+rows+1,top-(3-index)*rows-(3-index));
      previous=start;
      for(let j=start;j<start+rows;j++)attached.add(j);
    }
    function face(a,b,c,d,normal){
      for(const ids of [[a,b,c],[a,c,d]]){
        if(new Set(ids).size<3)continue;
        const [p,q,r]=ids.map(i=>points.slice(i*3,i*3+3));
        const u=q.map((v,i)=>v-p[i]),v=r.map((v,i)=>v-p[i]);
        const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        const dot=n.reduce((sum,x,i)=>sum+x*normal[i],0);
        if(dot===0)continue;
        if(dot<0)triangle(ids[0],ids[2],ids[1]);else triangle(...ids);
      }
    }
    for(const side of [-1,1]){
      const column=side<0?0:nx-1, edge=original[column*3];
      const vertices=new Map();
      function wing(layer,j,k){
        const x=edge+side*(opts.supportGap+layer*opts.supportWall);
        const extension=opts.supportReach*(1-j/top);
        const y=[-T-extension,-T,0,extension][k];
        const z=original[(j*nx+column)*3+2];
        const key=[x,y,z].join(',');
        if(!vertices.has(key)){vertices.set(key,points.length/3);points.push(x,y,z);}
        return vertices.get(key);
      }
      for(let j=0;j<ny-1;j++){
        const a=j*nx+column,b=a+nx;
        if(!attached.has(j))face(a,a+count,b+count,b,[side,0,0]);
        else {
          const f0=wing(0,j,1),f1=wing(0,j+1,1),b0=wing(0,j,2),b1=wing(0,j+1,2);
          face(a,f0,f1,b,[0,-1,0]);
          face(a+count,b+count,b1,b0,[0,1,0]);
          if(!attached.has(j-1))face(a,a+count,b0,f0,[0,0,-1]);
          if(!attached.has(j+1))face(b,f1,b1,b+count,[0,0,1]);
        }
      }
      for(let j=0;j<top;j++){
        for(let k=0;k<3;k++){
          if(k!==1||!attached.has(j))face(wing(0,j,k),wing(0,j,k+1),wing(0,j+1,k+1),wing(0,j+1,k),[-side,0,0]);
          face(wing(1,j,k),wing(1,j,k+1),wing(1,j+1,k+1),wing(1,j+1,k),[side,0,0]);
        }
        face(wing(0,j,0),wing(1,j,0),wing(1,j+1,0),wing(0,j+1,0),[0,-1,0]);
        face(wing(0,j,3),wing(0,j+1,3),wing(1,j+1,3),wing(1,j,3),[0,1,0]);
      }
      for(let k=0;k<3;k++){
        face(wing(0,0,k),wing(0,0,k+1),wing(1,0,k+1),wing(1,0,k),[0,0,-1]);
        face(wing(0,top,k),wing(1,top,k),wing(1,top,k+1),wing(0,top,k+1),[0,0,1]);
      }
    }
    return {positions:new Float32Array(points),supportInfo:{height:top*dz,neckHeight:rows*dz,gap:opts.supportGap,reach:opts.supportReach,wall:opts.supportWall}};
  }

  // Annular tab stitched to an open span of the panel's top perimeter.
  function addKeyring(opts, original, triangle) {
    const {nx,ny,totalWidth:W,totalHeight:H,maxThick:T}=opts;
    const points=Array.from(original),count=nx*ny;
    const holeRadius=opts.keyringHole/2/Math.cos(Math.PI/64);
    const {start,end}=keyringRange(opts),cells=end-start;
    const left=original[((ny-1)*nx+start)*3],right=original[((ny-1)*nx+end)*3];
    const radius=(right-left)/2,cx=(right+left)/2,cz=H+radius;
    const outer=[];
    function vertex(x,y,z){const id=points.length/3;points.push(x,y,z);return id;}
    function boundary(x,z,baseIndex=null){
      outer.push({x,z,front:baseIndex ?? vertex(x,-T,z),back:baseIndex===null?vertex(x,0,z):baseIndex+count});
    }
    for(let i=start;i<=end;i++){const id=(ny-1)*nx+i;boundary(original[id*3],H,id);}
    for(let i=1;i<=8;i++)boundary(right,H+radius*i/8);
    for(let i=1;i<=32;i++){const a=Math.PI*i/32;boundary(cx+radius*Math.cos(a),cz+radius*Math.sin(a));}
    for(let i=1;i<8;i++)boundary(left,cz-radius*i/8);
    const firstAngle=Math.atan2(outer[0].z-cz,outer[0].x-cx);
    for(const p of outer){p.angle=Math.atan2(p.z-cz,p.x-cx);if(p.angle<firstAngle-1e-10)p.angle+=2*Math.PI;}
    const inner=[];
    function innerPoint(angle){
      const x=cx+holeRadius*Math.cos(angle),z=cz+holeRadius*Math.sin(angle);
      const p={x,z,front:vertex(x,-T,z),back:vertex(x,0,z)};inner.push(p);return p;
    }
    function face(a,b,c,normal){
      const p=points.slice(a*3,a*3+3),q=points.slice(b*3,b*3+3),r=points.slice(c*3,c*3+3);
      const u=q.map((v,i)=>v-p[i]),v=r.map((v,i)=>v-p[i]);
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      if(n.reduce((s,x,i)=>s+x*normal[i],0)<0)triangle(a,c,b);else triangle(a,b,c);
    }
    let current=innerPoint(firstAngle);const first=current;
    for(let i=0;i<outer.length;i++){
      const a=outer[i],b=outer[(i+1)%outer.length];
      const endAngle=i+1===outer.length?firstAngle+2*Math.PI:b.angle;
      const steps=Math.max(1,Math.ceil((endAngle-a.angle)/(2*Math.PI/64)));
      for(let step=1;step<=steps;step++){
        const next=i+1===outer.length&&step===steps?first:innerPoint(a.angle+(endAngle-a.angle)*step/steps);
        face(a.front,next.front,current.front,[0,-1,0]);
        face(a.back,current.back,next.back,[0,1,0]);
        const normal=[current.z-next.z,0,next.x-current.x];
        face(current.front,next.front,next.back,normal);face(current.front,next.back,current.back,normal);
        current=next;
      }
      face(a.front,b.front,current.front,[0,-1,0]);face(a.back,current.back,b.back,[0,1,0]);
      if(i>=cells){ // The base is welded to the panel, not capped internally.
        const normal=[b.z-a.z,0,a.x-b.x];
        face(a.front,a.back,b.back,normal);face(a.front,b.back,b.front,normal);
      }
    }
    return {positions:new Float32Array(points),keyringInfo:{corner:opts.keyringCorner,hole:opts.keyringHole,width:2*radius,height:2*radius,centerX:cx,centerZ:cz}};
  }

  function buildMesh(input, sampler, samplerB) {
    if (typeof sampler !== 'function') throw new Error('É necessário fornecer uma função de amostragem.');
    const opts = settings(input);
    if(opts.doubleImage && typeof samplerB!=='function')throw Error('Envie a segunda imagem para gerar o modo duplo.');
    const { nx, ny, totalWidth: W, totalHeight: H, curveDeg } = opts;
    const count = nx * ny;
    let positions = new Float32Array(count * 2 * 3);
    let supportInfo = null, keyringInfo = null;
    const thicknesses = new Float32Array(count);
    const channels = opts.doubleImage?new Uint8Array(count):null;
    const angle = curveDeg * Math.PI / 180;
    const R = angle > 0 ? W / angle : 0;

    function setPoint(index, x, y, z) {
      const at = index * 3;
      positions[at] = x; positions[at + 1] = y; positions[at + 2] = z;
    }
    for (let j = 0; j < ny; j++) {
      const z = H * j / (ny - 1);
      for (let i = 0; i < nx; i++) {
        const x = columnX(i,opts);
        const p = j * nx + i;
        const folded=opts.doubleImage?doublePoint(i,z,opts,sampler,samplerB):null;
        let thick = folded?folded.thick:thicknessAt(x, z, opts, sampler);
        if(opts.shape==='circle'||opts.shape==='heart') {
          const u=2*i/(nx-1)-1,v=2*j/(ny-1)-1,r=Math.max(Math.abs(u),Math.abs(v)),t=Math.atan2(u,v);
          let bx=Math.sin(t),bz=Math.cos(t);
          if(opts.shape==='heart') {
            [bx,bz]=heartOutline(t);
          }
          const px=r*bx*W/2,pz=H/2+r*bz*H/2;
          thick=r>=1-2*opts.border/Math.min(W,H)?opts.maxThick:thicknessAt(px,pz,opts,sampler);
          thicknesses[p]=thick;setPoint(p,px,-thick,pz);setPoint(p+count,px,0,pz);continue;
        }
        if(opts.shape==='sphere') {
          const theta=(1-j/(ny-1))*160*Math.PI/180,phi=2*Math.PI*i/(nx-1),radius=W/2;
          // Equal seam and pole thicknesses allow exact welding of both shells.
          if(i===0||i===nx-1)thick=(thicknessAt(-opts.width/2,z,opts,sampler)+thicknessAt(opts.width/2,z,opts,sampler))/2;
          if(j===ny-1||j===0)thick=opts.maxThick;
          thicknesses[p]=thick;
          const dx=Math.sin(theta)*Math.sin(phi),dy=-Math.sin(theta)*Math.cos(phi),dz=Math.cos(theta);
          // Outer surface and inner cavity share the welded seam and pole.
          setPoint(p,dx*radius,dy*radius,radius+dz*radius);
          setPoint(p+count,dx*(radius-thick),dy*(radius-thick),radius+dz*(radius-thick));continue;
        }
        thicknesses[p] = thick;
        if(channels)channels[p]=folded.channel;
        if (angle > 0) {
          const phi = x / R;
          setPoint(p, (R + thick) * Math.sin(phi), R - (R + thick) * Math.cos(phi), z);
          setPoint(p + count, R * Math.sin(phi), R * (1 - Math.cos(phi)), z);
        } else {
          setPoint(p, x, folded?-folded.offset-opts.maxThick*folded.factor:-thick, z);
          setPoint(p + count, x, folded?-folded.offset-(opts.maxThick-thick)*folded.factor:0, z);
        }
      }
    }

    const faces = [];
    function triangle(a, b, c) { faces.push(a, b, c); }
    // Front is oriented toward negative Y; back is positive Y.
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        triangle(a, b, c); triangle(b, d, c);
        triangle(a + count, c + count, b + count);
        triangle(b + count, c + count, d + count);
      }
    }
    // Join perimeter, producing a closed solid instead of an open height field.
    const keyringSpan=opts.keyring?keyringRange(opts):{start:0,end:0};
    const keyringStart=keyringSpan.start,keyringCells=keyringSpan.end-keyringSpan.start;
    for (let i = 0; i < nx - 1; i++) {
      const a = i, b = a + 1;
      triangle(a, a + count, b); triangle(b, a + count, b + count); // bottom
      const top = (ny - 1) * nx;
      const c = top + i, d = c + 1;
      if(!opts.keyring || i<keyringStart || i>=keyringStart+keyringCells){triangle(c, d, c + count); triangle(d, d + count, c + count);} // top
    }
    if (!opts.supports && opts.shape!=='sphere') for (let j = 0; j < ny - 1; j++) {
      const a = j * nx, b = a + nx;
      triangle(a, b, a + count); triangle(b, b + count, a + count); // left
      const c = j * nx + nx - 1, d = c + nx;
      triangle(c, c + count, d); triangle(d, c + count, d + count); // right
    }

    if(opts.supports){
      const result=breakawaySides(opts,positions,triangle);
      positions=result.positions;supportInfo=result.supportInfo;
    }
    if(opts.keyring){
      const result=addKeyring(opts,positions,triangle);
      positions=result.positions;keyringInfo=result.keyringInfo;
    }
    const normalSums = new Float32Array(positions.length);
    let finalFaces=faces;
    if(opts.shape==='sphere') {
      const weld=index=>{const side=index>=count?count:0,n=index-side,row=Math.floor(n/nx),col=n%nx;return side+row*nx+(row===ny-1?0:col===nx-1?0:col);};
      finalFaces=[];
      for(let k=0;k<faces.length;k+=3){const a=weld(faces[k]),b=weld(faces[k+1]),c=weld(faces[k+2]);if(a!==b&&b!==c&&a!==c)finalFaces.push(a,b,c);}
    }
    const indices = new Uint32Array(finalFaces);
    let signedVolume = 0;
    for (let k = 0; k < indices.length; k += 3) {
      const ai = indices[k] * 3, bi = indices[k + 1] * 3, ci = indices[k + 2] * 3;
      const ax = positions[ai], ay = positions[ai + 1], az = positions[ai + 2];
      const bx = positions[bi], by = positions[bi + 1], bz = positions[bi + 2];
      const cx = positions[ci], cy = positions[ci + 1], cz = positions[ci + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      for (const offset of [ai, bi, ci]) {
        normalSums[offset] += fx;
        normalSums[offset + 1] += fy;
        normalSums[offset + 2] += fz;
      }
      signedVolume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    }
    for (let at = 0; at < normalSums.length; at += 3) {
      const x = normalSums[at], y = normalSums[at + 1], z = normalSums[at + 2];
      const mag = Math.hypot(x, y, z) || 1;
      normalSums[at] = x / mag; normalSums[at + 1] = y / mag; normalSums[at + 2] = z / mag;
    }
    const xExtent = angle ? 2 * (R + opts.maxThick) * Math.sin(angle / 2) : W+(opts.supports?2*(opts.supportGap+opts.supportWall):0);
    const depthExtent = angle ? R * (1 - Math.cos(angle / 2)) + opts.maxThick : opts.maxThick+(opts.supports?2*opts.supportReach:0);
    let bounds=null;
    if(opts.doubleImage||['heart','circle','sphere'].includes(opts.shape)){
      const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<positions.length;i+=3)for(let j=0;j<3;j++){min[j]=Math.min(min[j],positions[i+j]);max[j]=Math.max(max[j],positions[i+j]);}
      bounds={width:max[0]-min[0],depth:max[1]-min[1],height:max[2]-min[2],center:min.map((n,i)=>(n+max[i])/2)};
    }
    return {
      positions, normals: normalSums, indices, thicknesses, channels, opts, supportInfo, keyringInfo,
      width: xExtent, depth: depthExtent, height: H+(keyringInfo?keyringInfo.height:0),
      ...(bounds||{}),
      doubleInfo:opts.doubleImage?{folds:opts.folds,period:W/opts.folds,angle:opts.foldAngle,separator:opts.separator,usableFraction:1-opts.separator/opts.halfPeriod,viewAngle:90-opts.foldAngle+8}:null,
      volumeMm3: Math.abs(signedVolume),
      estimatedGrams: Math.abs(signedVolume) / 1000 * 1.24,
      triangles: indices.length / 3,
      sizeBytes: 84 + indices.length / 3 * 50
    };
  }

  function buildDoubleCoupon(input, swapped=false){
    const opts=settings({...input,doubleImage:true,supports:false,keyring:false});
    const period=opts.totalWidth/opts.folds;
    const folds=clamp(Math.round(48/period),2,12),width=folds*period-4;
    const coupon={...opts,width,height:28,border:2,foldMode:'count',foldCount:folds,
      contrast:1,brightness:0,gamma:1,invert:false,flip:false,calibration:null};
    const mesh=buildMesh(coupon,()=>swapped?0:1,()=>swapped?1:0);
    mesh.testPattern=swapped?'A-escura-B-clara':'A-clara-B-escura';
    return mesh;
  }

  function exportBinarySTL(mesh) {
    const { positions, indices } = mesh;
    const numTriangles = indices.length / 3;
    const data = new ArrayBuffer(84 + numTriangles * 50);
    const bytes = new Uint8Array(data);
    const title = 'LithoLab STL - dimensions in millimeters';
    for (let k = 0; k < title.length; k++) bytes[k] = title.charCodeAt(k);
    const view = new DataView(data);
    view.setUint32(80, numTriangles, true);
    let offset = 84;
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k] * 3, b = indices[k + 1] * 3, c = indices[k + 2] * 3;
      const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const norm = Math.hypot(nx, ny, nz) || 1;
      for (const x of [nx / norm, ny / norm, nz / norm]) { view.setFloat32(offset, x, true); offset += 4; }
      for (const p of [a, b, c]) {
        for (let j = 0; j < 3; j++) { view.setFloat32(offset, positions[p + j], true); offset += 4; }
      }
      view.setUint16(offset, 0, true); offset += 2;
    }
    return new Blob([data], { type: 'model/stl' });
  }

  return { clamp, heartOutline, settings, autoSettings, minimumFoldPeriod, correctedGray, thicknessAt, columnX, doublePoint, buildMesh, buildDoubleCoupon, exportBinarySTL };
});
