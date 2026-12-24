import * as T from 'three';
let detector;
export async function initPose(){
 if(detector)return detector;
 const {FilesetResolver,PoseLandmarker}=await import('./lib/vision_bundle.mjs');
 const wasm=await FilesetResolver.forVisionTasks(new URL('./lib/wasm',import.meta.url).href);
 detector=await PoseLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:new URL('./lib/pose.task',import.meta.url).href,delegate:'CPU'},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.4,minTrackingConfidence:.42,minPosePresenceConfidence:.4});
 return detector;
}
export function until(v,event){
 return new Promise((resolve,reject)=>{
  const finish=e=>{clearTimeout(id);v.removeEventListener(event,finish);v.removeEventListener('error',finish);e?.type===event?resolve():reject(Error('无法解码视频，请尝试 H.264 MP4'))};
  const id=setTimeout(finish,12000);v.addEventListener(event,finish);v.addEventListener('error',finish);
 });
}
let stamp=0;
export async function readPose(v,progress,signal){
 const net=await initPose();
 const end=Math.min(30,v.duration),fps=24,count=Math.floor(end*fps);
 if(!Number.isFinite(count)||count<6)throw Error('请使用至少 0.25 秒的视频');
 const frames=[];let hits=0;
 stamp+=2000;
 const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
 const scale=Math.min(1,1000/Math.max(v.videoWidth,v.videoHeight));c.width=Math.round(v.videoWidth*scale);c.height=Math.round(v.videoHeight*scale);
 for(let i=0;i<count;i++){
  if(signal.aborted)throw Error('已取消识别');
  const p=until(v,'seeked');v.currentTime=(i+.3)/fps;await p;
  ctx.drawImage(v,0,0,c.width,c.height);
  const r=net.detectForVideo(c,stamp+=1000/fps);
  if(r.worldLandmarks[0]){
   hits++;frames.push({world:r.worldLandmarks[0].map(p=>[-p.x,-p.y,p.z,p.visibility]),uv:r.landmarks[0].map(p=>[p.x,p.y,p.visibility])});
  }else frames.push(null);
  progress((i+1)/count);
 }
 if(hits<Math.max(4,count*.24))throw Error('没有找到连续的人体动作，请选用清晰的单人全身视频');
 // Reject brief left/right swaps from a near-frontal view. A real turn
 // passes through a side view. Preserve those gradual heading changes.
 const across=f=>f.world[12][0]-f.world[11][0];
 let rejected=0;
 const sign=frames.reduce((n,f)=>n+(f?Math.sign(across(f)):0),0)>=0?1:-1;
 for(let i=0;i<count;){
  if(!frames[i]||sign*across(frames[i])>.045){i++;continue}
  let j=i;
  while(j<count&&(!frames[j]||sign*across(frames[j])<=.045))j++;
  if(j-i<=fps*.5&&i>0&&j<count&&frames[i-1]&&frames.slice(i,j).some(f=>f&&sign*across(f)<-.11)){
   const left=frames[i-1],right=frames[j];
   for(let k=i;k<j;k++){
    const w=(k-i+1)/(j-i+1);
    frames[k]={world:left.world.map((pt,h)=>pt.map((x,l)=>x*(1-w)+right.world[h][l]*w)),uv:null};rejected++;
   }
  }
  i=j;
 }
 // Hold tracking gaps and reduce noise with a confidence-weighted centred filter.
 let last=frames.find(Boolean);
 const filled=frames.map(f=>last=f||last);
 const smoothed=filled.map((f,i)=>f.world.map((p,k)=>{
  let sum=0,v=new T.Vector3();
  for(let j=-2;j<=2;j++){
   const a=filled[Math.min(count-1,Math.max(0,i+j))].world[k];
   const w=(a[3]+.03)*[1,3,5,3,1][j+2];v.addScaledVector(new T.Vector3(...a),w);sum+=w;
  }
  return v.divideScalar(sum);
 }));
 return {points:smoothed,overlay:frames.map(f=>f?.uv),hits,count,fps,rejected};
}
const V=T.Vector3,Q=T.Quaternion,up=new V(0,1,0),front=new V(0,0,-1);
const mix=(a,b)=>a.clone().lerp(b,.5),sub=(a,b)=>a.clone().sub(b),unit=(a,b)=>sub(a,b).normalize();
export function makeClip(data,rig,bones){
 const [spine,chest,head,la,le,ra,re]=rig.body;
 const [grid,cols,rows]=rig.grid;
 const keys=new Map(),times=data.points.map((_,i)=>i/data.fps);
 function key(i,prop,v){
  const path=bones[i].name+'.'+prop;
  if(!keys.has(path))keys.set(path,[]);
  const values=keys.get(path);
  if(prop==='quaternion'&&values.length&&v.dot(new Q().fromArray(values,values.length-4))<0)v.set(-v.x,-v.y,-v.z,-v.w);
  values.push(...v.toArray());
 }
 const rot=(i,q)=>key(i,'quaternion',q);
 const align=(a,b)=>new Q().setFromUnitVectors(a.clone().normalize(),b.clone().normalize());
 const start=mix(data.points[0][23],data.points[0][24]);
 const skirt=Array.from({length:cols*rows},()=>new V());
 for(const a of data.points){
  const hips=mix(a[23],a[24]),shoulders=mix(a[11],a[12]);
  const sway=sub(hips,start);sway.z=0;sway.clampLength(0,.14);
  const torso=align(up,sub(shoulders,hips));
  const across=unit(a[12],a[11]);
  const twist=new Q().setFromAxisAngle(up,T.MathUtils.clamp(-Math.atan2(across.z,across.x),-1.45,1.45));
  torso.multiply(twist);
  const pelvis=new Q().slerp(twist,.48);rot(2,pelvis);
  const half=new Q().slerp(pelvis.clone().invert().multiply(torso),.5);rot(spine,half);rot(chest,half);
  const gaze=align(front,unit(a[0],mix(a[7],a[8])));
  rot(head,new Q().slerp(torso.clone().invert().multiply(gaze),.62));
  const legs=[];let floor=-2;
  for(const id of rig.fingers)rot(id,new Q().setFromAxisAngle(up,id<ra?-.18:.18));
  for(let s=0;s<2;s++){
   const arm=s?ra:la,elbow=s?re:le;
   const d1=unit(a[13+s],a[11+s]),d2=unit(a[15+s],a[13+s]);
   // Keep low hands clear of the waist without restricting overhead gestures.
   const out=s?1:-1,low=T.MathUtils.smoothstep(-d1.y,.55,.96),near=T.MathUtils.smoothstep(-d2.y,.45,.95);
   d1.x=out*T.MathUtils.lerp(out*d1.x,Math.max(.225,out*d1.x),low);d1.normalize();
   d2.x=out*T.MathUtils.lerp(out*d2.x,Math.max(.012,out*d2.x),low*near);d2.normalize();
   const upper=align(bones[elbow].position,d1);
   rot(arm,torso.clone().invert().multiply(upper));
   rot(elbow,align(bones[elbow+3].position,d2.applyQuaternion(upper.clone().invert())));
   const wrist=elbow+3;
   rot(wrist,new Q().setFromAxisAngle(front,out*.12));
   const leg=s?7:3;
   const thigh=align(bones[leg+1].position,sub(a[25+s],a[23+s]));
   const shin=align(bones[leg+2].position,sub(a[27+s],a[25+s]));
   rot(leg,pelvis.clone().invert().multiply(thigh));rot(leg+1,thigh.clone().invert().multiply(shin));
   const foot=unit(a[31+s],a[29+s]);foot.y*=.35;
   rot(leg+2,shin.clone().invert().multiply(align(front,foot)));
   const h=bones[leg].position.clone().applyQuaternion(pelvis),k=h.clone().add(bones[leg+1].position.clone().applyQuaternion(thigh)),f=k.clone().add(bones[leg+2].position.clone().applyQuaternion(shin));
   floor=Math.max(floor,-f.y+.089);legs.push([h,k,f].map(p=>p.clone().applyQuaternion(pelvis.clone().invert())));
  }
  key(1,'position',new V(sway.x,floor-bones[2].position.y,0));
  // Approximate thigh and shin contact for captured poses only.
  for(let i=0;i<skirt.length;i++){
   const rest=bones[grid+i].position,p=rest.clone().add(bones[11].position),depth=(i%rows)/(rows-1);
   const aim=new V(0,0,0),rad=new V(p.x,0,p.z).normalize();
   for(const leg of legs)for(let j=0;j<2;j++){
    const top=leg[j],end=leg[j+1],t=T.MathUtils.clamp((top.y-p.y)/Math.max(.02,top.y-end.y),0,1);
    const center=top.clone().lerp(end,t),r=(.106-.023*(j+t));
    const lateral=Math.abs(p.x-center.x),side=Math.sign(p.z);
    const gap=Math.max(0,side*(center.z-p.z)+r)*T.MathUtils.smoothstep(Math.abs(rad.z),0,.55)*(1-T.MathUtils.smoothstep(lateral,.07,.19))*(1-T.MathUtils.smoothstep(Math.abs(center.y-p.y),.025,.14));
    if(gap>Math.abs(aim.z))aim.z=gap*side;
    const sep=sub(p,center);if(sep.length()<r)aim.x+=rad.x*(r-sep.length());
   }
   aim.multiplyScalar(T.MathUtils.smoothstep(depth,0,.38));aim.y=Math.min(.085,aim.z*aim.z*.73);
   const offset=skirt[i];offset.lerp(aim,Math.abs(aim.z)>Math.abs(offset.z)?.91:.34);
   if(i%rows)key(grid+i,'position',rest.clone().add(offset));
  }
 }
 const tracks=[...keys].map(([k,v])=>new (k.endsWith('position')?T.VectorKeyframeTrack:T.QuaternionKeyframeTrack)(k,times,v));
 return new T.AnimationClip('MotionCapture',-1,tracks);
}
