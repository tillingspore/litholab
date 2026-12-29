/* Shared pure functions for browser, worker and tests. */
(function(root, factory) {
  const api = factory();
  api.workerSource = `const S = (${factory.toString()})();`;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LithoStudio = api;
})(globalThis, function() {
  'use strict';
  function calibration(text) {
    if (!text.trim()) return null;
    const rows = text.trim().split(/\n/).map(line => line.trim().split(/[;\s]+/).map(Number));
    if (rows.length < 2 || rows.some(r => r.length !== 2 || !r.every(Number.isFinite) || r[0] < .4 || r[0] > 8 || r[1] < 0 || r[1] > 255)) throw Error('Calibração: informe espessura (0.4–8 mm) e brilho (0–255), separados por espaço, em pelo menos duas linhas. Use ponto decimal.');
    rows.sort((a,b) => a[1]-b[1]);
    for (let i=1;i<rows.length;i++) if (rows[i][1] <= rows[i-1][1] || rows[i][0] >= rows[i-1][0]) throw Error('A calibração precisa ter brilho crescente conforme a espessura diminui.');
    return rows;
  }
  function colorRGB(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Cor inválida: use #RRGGBB.');
    return hex.slice(1).match(/../g).map(channel=>parseInt(channel,16)/255);
  }
  function transmission(thickness, points) {
    if (!points || points.length < 2) return Math.exp(-.9 * thickness);
    if (thickness >= points[0][0]) return points[0][1]/255;
    for(let i=1;i<points.length;i++) if(thickness >= points[i][0]) {
      const t=(thickness-points[i][0])/(points[i-1][0]-points[i][0]);
      return (points[i][1]*(1-t)+points[i-1][1]*t)/255;
    }
    return points[points.length-1][1]/255;
  }
  function sampler(pixels, w, h) {
    return (u,v) => {
      const x=Math.max(0,Math.min(1,u))*(w-1), y=Math.max(0,Math.min(1,v))*(h-1);
      const ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy;
      const bx=Math.min(w-1,ix+1), by=Math.min(h-1,iy+1);
      return (pixels[iy*w+ix]*(1-fx)+pixels[iy*w+bx]*fx)*(1-fy)+(pixels[by*w+ix]*(1-fx)+pixels[by*w+bx]*fx)*fy;
    };
  }
  function crop(w,h,ratio,zoom,panX,panY) {
    let cw=w, ch=w/ratio;
    if (ch>h) {ch=h;cw=h*ratio;}
    cw/=zoom;ch/=zoom;
    return [(w-cw)*panX,(h-ch)*panY,cw,ch];
  }
  // Boundary of a union of aligned cells; shared vertices preserve closed seams.
  function solid(xs,ys,zs,occupied) {
    const positions=[], indices=[], vertices=new Map();
    const has=(i,j,k)=>i>=0&&j>=0&&k>=0&&i<xs.length-1&&j<ys.length-1&&k<zs.length-1&&occupied(i,j,k);
    function face(corners) {
      const ids=corners.map(([i,j,k])=>{
        const key=`${i},${j},${k}`;
        if (!vertices.has(key)) {vertices.set(key,positions.length/3);positions.push(xs[i],ys[j],zs[k]);}
        return vertices.get(key);
      });
      indices.push(ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]);
    }
    for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++)for(let k=0;k<zs.length-1;k++) {
      if(!has(i,j,k))continue;
      if(!has(i-1,j,k))face([[i,j,k],[i,j,k+1],[i,j+1,k+1],[i,j+1,k]]);
      if(!has(i+1,j,k))face([[i+1,j,k],[i+1,j+1,k],[i+1,j+1,k+1],[i+1,j,k+1]]);
      if(!has(i,j-1,k))face([[i,j,k],[i+1,j,k],[i+1,j,k+1],[i,j,k+1]]);
      if(!has(i,j+1,k))face([[i,j+1,k],[i,j+1,k+1],[i+1,j+1,k+1],[i+1,j+1,k]]);
      if(!has(i,j,k-1))face([[i,j,k],[i,j+1,k],[i+1,j+1,k],[i+1,j,k]]);
      if(!has(i,j,k+1))face([[i,j,k+1],[i+1,j,k+1],[i+1,j+1,k+1],[i,j+1,k+1]]);
    }
    return {positions:new Float32Array(positions),indices:new Uint32Array(indices),triangles:indices.length/3};
  }
  function sideFeet(frameThickness, clearance, depth) {
    if (![frameThickness,clearance,depth].every(Number.isFinite) || frameThickness<4 || frameThickness>14 || clearance<.1 || clearance>2 || depth<40 || depth>160) throw Error('Dimensões dos pés inválidas: profundidade de 40 a 160 mm e folga de 0,1 a 2 mm.');
    const slot=frameThickness+clearance, center=depth/2;
    // Two identical, separate feet, laid flat for printing. The frame sits
    // in a central open-ended channel; both ends extend equally for support.
    return solid([0,20,26,46],
      [0,center-slot/2-4,center-slot/2,center+slot/2,center+slot/2+4,depth],
      [0,4,14],(i,j,k)=>i!==1 && (k===0 || j===1 || j===3));
  }
  function accessory(kind,width,height,thickness,clearance,ledWidth) {
    if (![width,height,thickness,clearance,ledWidth].every(Number.isFinite) || width<10 || height<10 || thickness<.4 || thickness>8 || clearance<.1 || clearance>2 || ledWidth<3 || ledWidth>20) throw Error('Dimensões de encaixe inválidas.');
    const slot=thickness+clearance;
    if(kind==='base') {
      // Two continuous slots: panel and a removable lighting support.
      return solid([0,width+6],[0,5,5+slot,10+slot,10+slot+ledWidth,15+slot+ledWidth],[0,3,11],(i,j,k)=>k===0 || (j!==1&&j!==3));
    }
    // Open-top sleeve: front and rear lips retain a panel slid in from above.
    const xs=[0,3,5,5+width+clearance-4,5+width+clearance-2,8+width+clearance];
    const zs=[0,3,5,height+clearance+3];
    return solid(xs,[0,2,2+slot,4+slot],zs,(i,j,k)=>i===0||i===4||k===0||((j===0||j===2)&&(i===1||i===3||k===1)));
  }
  function heartStand(panel,clearance,depth) {
    if(panel.opts.shape!=='heart')throw Error('Selecione o formato Coração para gerar esta base.');
    if(![clearance,depth].every(Number.isFinite)||clearance<.1||clearance>2||depth<40||depth>160)throw Error('Use folga de 0,1 a 2 mm e profundidade de 40 a 160 mm.');
    const {nx,ny,maxThick:T,totalWidth:W}=panel.opts,p=panel.positions,edge=[];
    for(let i=0;i<nx;i++)edge.push(i);
    for(let j=1;j<ny;j++)edge.push(j*nx+nx-1);
    for(let i=nx-2;i>=0;i--)edge.push((ny-1)*nx+i);
    for(let j=ny-2;j>0;j--)edge.push(j*nx);
    const segments=edge.map((a,i)=>[a,edge[(i+1)%edge.length]].map(n=>[p[n*3],p[n*3+2]]));
    const half=Math.min(W*.28,Math.max(10,W*.24)),steps=Math.max(16,Math.ceil(half*2/.8));
    const xs=Array.from({length:steps+1},(_,i)=>-half+2*half*i/steps);
    let bottom=Infinity;for(const [a] of segments)bottom=Math.min(bottom,a[1]);
    const rise=4-bottom+clearance/2;
    const floors=xs.slice(1).map((right,i)=>{
      const left=xs[i];let low=Infinity;
      for(const [a,b] of segments){
        const lo=Math.max(left,Math.min(a[0],b[0])),hi=Math.min(right,Math.max(a[0],b[0]));
        if(lo>hi)continue;
        if(Math.abs(a[0]-b[0])<1e-9)low=Math.min(low,a[1],b[1]);
        else for(const x of [lo,hi])low=Math.min(low,a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
      }
      if(!Number.isFinite(low))throw Error('Não foi possível ajustar a base ao contorno do coração.');
      // Stay below every boundary segment in this cell, allowing insertion from above.
      return Math.max(4,Math.floor((low-bottom+4)*20)/20);
    });
    const lip=Math.min(6,Math.max(3,W*.045));
    const zs=[...new Set([0,4,...floors,...floors.map(z=>z+lip)])].sort((a,b)=>a-b);
    const ys=[-T/2-depth/2,-T-clearance/2-3,-T-clearance/2,clearance/2,clearance/2+3,-T/2+depth/2];
    const mesh=solid(xs,ys,zs,(i,j,k)=>zs[k+1]<=4||((j===1||j===3)&&zs[k+1]<=floors[i]+lip+1e-8)||(j===2&&zs[k+1]<=floors[i]+1e-8));
    return {...mesh,standInfo:{rise,clearance,depth,width:half*2,lip,slot:T+clearance}};
  }
  function heartAssembly(panel,clearance,depth) {
    const stand=heartStand(panel,clearance,depth);
    return combineParts(panel,[{mesh:panel,transform:(x,y,z)=>[x,y,z+stand.standInfo.rise]},{mesh:stand,transform:(x,y,z)=>[x,y,z]}]);
  }
  function assemblyPreview(panel, clearance, feetDepth) {
    if(panel.opts.doubleImage)throw Error('Os acessórios planos não se aplicam ao modo imagem dupla.');
    if(panel.opts.supports)throw Error('Remova as escoras antes de montar a moldura e os pés.');
    if(panel.opts.curveDeg || panel.opts.border<2) throw Error('A moldura e os pés são para painéis planos com borda de pelo menos 2 mm.');
    const width=panel.opts.totalWidth,height=panel.opts.totalHeight,thickness=panel.opts.maxThick;
    const frame=accessory('frame',width,height,thickness,clearance,10);
    const frameDepth=thickness+clearance+4;
    const feet=sideFeet(frameDepth,clearance,feetDepth);
    const frameLeft=-width/2-3-clearance/2;
    const frameRight=frameLeft+width+clearance+8;
    const parts=[
      {mesh:panel, transform:(x,y,z)=>[x,y,z+7]},
      {mesh:frame, transform:(x,y,z)=>[x+frameLeft,y-thickness-2-clearance/2,z+4]},
      {mesh:feet, transform:(x,y,z)=>[x<23?x+frameLeft-8.5:x-26+frameRight-12.5,y-feetDepth/2-thickness/2,z]}
    ];
    return combineParts(panel,parts);
  }
  function combineParts(panel,parts) {
    const positions=new Float32Array(parts.reduce((sum,p)=>sum+p.mesh.positions.length,0));
    const normals=new Float32Array(positions.length);
    const indices=new Uint32Array(parts.reduce((sum,p)=>sum+p.mesh.indices.length,0));
    let offset=0,indexOffset=0;
    for(const part of parts){
      const mesh=part.mesh;
      for(let i=0;i<mesh.positions.length;i+=3)positions.set(part.transform(mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]),offset+i);
      for(let i=0;i<mesh.indices.length;i++)indices[indexOffset+i]=mesh.indices[i]+offset/3;
      if(mesh.normals)normals.set(mesh.normals,offset);
      else {
        for(let i=0;i<mesh.indices.length;i+=3){
          const a=offset+mesh.indices[i]*3,b=offset+mesh.indices[i+1]*3,c=offset+mesh.indices[i+2]*3;
          const u=[0,1,2].map(j=>positions[b+j]-positions[a+j]);
          const v=[0,1,2].map(j=>positions[c+j]-positions[a+j]);
          const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
          for(const at of [a,b,c])for(let j=0;j<3;j++)normals[at+j]+=n[j];
        }
        for(let i=offset;i<offset+mesh.positions.length;i+=3){
          const length=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
          for(let j=0;j<3;j++)normals[i+j]/=length;
        }
      }
      offset+=mesh.positions.length;indexOffset+=mesh.indices.length;
    }
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<positions.length;i+=3)for(let j=0;j<3;j++){min[j]=Math.min(min[j],positions[i+j]);max[j]=Math.max(max[j],positions[i+j]);}
    return {positions,normals,indices,thicknesses:panel.thicknesses,opts:panel.opts,width:max[0]-min[0],depth:max[1]-min[1],height:max[2]-min[2],center:min.map((n,i)=>(n+max[i])/2),triangles:indices.length/3};
  }
  return {calibration,colorRGB,transmission,sampler,crop,solid,accessory,sideFeet,assemblyPreview,heartStand,heartAssembly};
});
