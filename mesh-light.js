/* Directional transmission through the actual closed triangle mesh. Offline worker. */
(function(root,factory){const api=factory();api.workerSource=`const L=(${factory.toString()})();`;if(typeof module==='object'&&module.exports)module.exports=api;else root.LithoLight=api;})(globalThis,function(){
  'use strict';
  function tracer(positions,indices) {
    const triangles=[];
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      const lo=[0,1,2].map(k=>Math.min(positions[a+k],positions[b+k],positions[c+k]));
      const hi=[0,1,2].map(k=>Math.max(positions[a+k],positions[b+k],positions[c+k]));
      triangles.push({a,b,c,lo,hi});
    }
    function build(ts){
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(const t of ts)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],t.lo[k]);hi[k]=Math.max(hi[k],t.hi[k]);}
      if(ts.length<=12)return {lo,hi,ts};
      let axis=0;for(let k=1;k<3;k++)if(hi[k]-lo[k]>hi[axis]-lo[axis])axis=k;
      ts.sort((a,b)=>(a.lo[axis]+a.hi[axis])-(b.lo[axis]+b.hi[axis]));const middle=ts.length>>1;
      return {lo,hi,left:build(ts.slice(0,middle)),right:build(ts.slice(middle))};
    }
    const tree=build(triangles),epsilon=1e-5;
    function path(origin,direction){
      const length=Math.hypot(...direction);if(!length)throw Error('Direção de luz inválida.');
      const d=direction.map(v=>v/length),o=origin.map((v,k)=>v+d[k]*epsilon),hits=[];
      function visit(node){
        let near=0,far=Infinity;
        for(let k=0;k<3;k++){
          if(Math.abs(d[k])<1e-12){if(o[k]<node.lo[k]-epsilon||o[k]>node.hi[k]+epsilon)return;continue;}
          const a=(node.lo[k]-epsilon-o[k])/d[k],b=(node.hi[k]+epsilon-o[k])/d[k];
          near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));if(far<near)return;
        }
        if(!node.ts){visit(node.left);visit(node.right);return;}
        for(const t of node.ts){
          const ax=positions[t.a],ay=positions[t.a+1],az=positions[t.a+2];
          const ex=positions[t.b]-ax,ey=positions[t.b+1]-ay,ez=positions[t.b+2]-az;
          const fx=positions[t.c]-ax,fy=positions[t.c+1]-ay,fz=positions[t.c+2]-az;
          const px=d[1]*fz-d[2]*fy,py=d[2]*fx-d[0]*fz,pz=d[0]*fy-d[1]*fx;
          const det=ex*px+ey*py+ez*pz;if(Math.abs(det)<1e-12)continue;
          const tx=o[0]-ax,ty=o[1]-ay,tz=o[2]-az;
          const u=(tx*px+ty*py+tz*pz)/det;if(u< -1e-7||u>1+1e-7)continue;
          const qx=ty*ez-tz*ey,qy=tz*ex-tx*ez,qz=tx*ey-ty*ex;
          const v=(d[0]*qx+d[1]*qy+d[2]*qz)/det;if(v< -1e-7||u+v>1+1e-7)continue;
          const distance=(fx*qx+fy*qy+fz*qz)/det;
          if(distance>epsilon)hits.push({distance,sign:det<0?1:-1});
        }
      }
      visit(tree);hits.sort((a,b)=>b.distance-a.distance);
      let depth=0,last=hits.length?hits[0].distance:0,total=0;
      for(let i=0;i<hits.length;){
        const distance=hits[i].distance; if(depth>0)total+=last-distance;
        let enter=false,leave=false;
        do {if(hits[i].sign>0)leave=true;else enter=true;i++;}while(i<hits.length&&Math.abs(hits[i].distance-distance)<epsilon*4);
        // Shared triangle edges count once; tangent contacts cancel.
        depth+=(leave?1:0)-(enter?1:0);last=distance;
      }
      if(depth>0)total+=last;
      return Math.max(0,total);
    }
    return {path};
  }
  function vertexPaths(positions,indices,direction){
    const ray=tracer(positions,indices),result=new Float32Array(positions.length/3);
    for(let i=0;i<result.length;i++)result[i]=ray.path([positions[i*3],positions[i*3+1],positions[i*3+2]],direction);
    return result;
  }
  return {tracer,vertexPaths};
});
