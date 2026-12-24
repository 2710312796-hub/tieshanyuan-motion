import * as T from 'three';
import {GLTFLoader} from './lib/GLTFLoader.js';
import {OrbitControls} from './lib/OrbitControls.js';
import {readPose,makeClip,until} from './capture.js';
const $=id=>document.getElementById(id),stage=$('stage'),v=$('vid'),dots=$('dots'),ctx=dots.getContext('2d');
const people={Anon:['千早爱音','爱音','ANON CHIHAYA'],Tomori:['高松灯','灯','TOMORI TAKAMATSU'],Raana:['要乐奈','乐奈','RAANA KANAME'],Soyo:['长崎爽世','爽世','SOYO NAGASAKI'],Taki:['椎名立希','立希','TAKI SHIINA']};
let toastTimer;
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5100)}
function error(e){console.error(e);toast(e.message)}
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(2,devicePixelRatio));stage.append(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(31,1,.02,90),controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.minDistance=.56;controls.maxDistance=7;controls.maxPolarAngle=Math.PI*.51;
const grid=new T.GridHelper(50,220,0x75a4b2,0x758fb3);grid.material.transparent=true;grid.material.opacity=.19;grid.position.y=-.035;scene.add(grid);
const paper=document.createElement('canvas');paper.width=paper.height=512;
const brush=paper.getContext('2d'),wash=brush.createLinearGradient(90,0,390,512);
for(const [u,c] of [[0,'#b0d5ee'],[.51,'#e2f0fb'],[1,'#bec8e5']])wash.addColorStop(u,c);
brush.fillStyle=wash;brush.fillRect(0,0,512,512);
const texture=new T.CanvasTexture(paper);texture.colorSpace=T.SRGBColorSpace;scene.background=texture;
scene.fog=new T.FogExp2(0xe8f4ff,.095);
function disk(radius,y,color,alpha,inside=0){
 const o=new T.Mesh(new T.RingGeometry(inside,radius,128),new T.MeshBasicMaterial({color,transparent:true,opacity:alpha,side:T.DoubleSide,depthWrite:false}));
 o.rotation.x=-Math.PI/2;o.position.y=y;o.renderOrder=1+y;scene.add(o);return o;
}
disk(.99,-.03,0x6f8fb1,.31);disk(.98,-.022,0xffffff,.88);disk(.92,-.018,0x96afcf,.7,.916);disk(.86,-.016,0x9fc9de,.6,.857);
const shade=document.createElement('canvas');shade.width=shade.height=256;
const s=shade.getContext('2d'),g=s.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,'rgba(34,55,85,.32)');g.addColorStop(1,'rgba(34,55,85,0)');s.fillStyle=g;s.fillRect(0,0,256,256);
const shadow=disk(.64,-.009,0xffffff,.94);shadow.material.map=new T.CanvasTexture(shade);shadow.scale.y=.63;
const hemi=new T.HemisphereLight(0xfffcff,0xe7efff,2.28),sun=new T.DirectionalLight(0xfff9f0,1.11),rim=new T.DirectionalLight(0xc8e7ff,1.17);
sun.position.set(2,3,5);rim.position.set(-3,3,-3);scene.add(hemi,sun,rim);
let angle=0;
function home(a=0){
 angle=a;const d=3.71;camera.position.set(Math.sin(a*Math.PI/2)*d,1.28,Math.cos(a*Math.PI/2)*d);
 controls.target.set(0,.82,0);controls.update();$('angle').textContent=['正面','右侧','背面','左侧'][a];
}
new ResizeObserver(()=>{const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}).observe(stage);
home();$('angle').onclick=()=>home((angle+1)%4);$('reset').onclick=()=>home();
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():stage.requestFullscreen();
$('grid').onchange=()=>grid.visible=$('grid').checked;
const rig=await fetch('assets/rig.json').then(r=>r.json()),loader=new GLTFLoader(),cache={};
let character,active,mixer,act,mode=1,time=0,duration=1,play=true,captured,sequence=0,loading=false,aborter,recording,lock=false;
async function load(name){
 if(!cache[name])cache[name]=loader.loadAsync('assets/'+name+'.glb').then(gl=>{
  const root=gl.scene,bones=[];
  root.traverse(o=>{
   if(o.isSkinnedMesh){o.frustumCulled=false; o.material.fog=false;o.material.side=T.DoubleSide;o.material.roughness=1;o.material.color.setScalar(.925)}
   if(o.isBone)bones[o.name==='Root'?0:+o.name.slice(1)]=o;
  });
  root.rotation.y=Math.PI;root.updateMatrixWorld();
  return {root,bones,clips:gl.animations,rig:rig[name]};
 });
 return cache[name]
}
const lines=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x004677,depthTest:false,depthWrite:false}));
lines.renderOrder=20;lines.frustumCulled=false;
const joints=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:0x0acfb2,size:.029,depthTest:false,depthWrite:false}));
joints.renderOrder=21;joints.frustumCulled=false;scene.add(lines,joints);
let pairs=[];
function setRig(){
 const [u,t,h,l,e,r,f]=active.rig.body;
 pairs=[[2,u],[u,t],[t,h],[t,l],[t,r],[l,e],[e,e+3],[r,f],[f,f+3],[2,3],[3,4],[4,5],[5,6],[2,7],[7,8],[8,9],[9,10]].flat();
 for(const o of [lines,joints])o.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(pairs.length*3),3));
}
function drawRig(){
 lines.visible=joints.visible=$('bones').checked;
 if(!lines.visible)return;
 const vector=new T.Vector3();active.root.updateMatrixWorld();
 for(const o of [lines,joints]){
  const a=o.geometry.attributes.position;
  pairs.forEach((id,i)=>{vector.setFromMatrixPosition(active.bones[id].matrixWorld);a.setXYZ(i,vector.x,vector.y,vector.z)});
  a.needsUpdate=true;
 }
}
async function change(name){
 if(lock)return;
 const ticket=++sequence;$('loading').hidden=false;
 try{
  const item=await load(name);if(sequence!==ticket)return;
  mixer?.stopAllAction();if(active)scene.remove(active.root);
  character=name;active=item;scene.add(item.root);setRig();mixer=new T.AnimationMixer(item.root);
  document.querySelector('h1').textContent=people[name][0];$('en').textContent=people[name][2];
  document.querySelector('.plate small').textContent='0'+(Object.keys(people).indexOf(name)+1)+'　/　CHARACTER';
  for(const b of $('cast').children)b.classList.toggle('on',b.dataset.id===name);
  select(mode);$('loading').hidden=true;
 }catch(e){$('loading').textContent='角色载入失败，请刷新后重试';error(e)}
}
for(const [name,labels] of Object.entries(people)){
 const button=document.createElement('button');button.dataset.id=name;button.title=labels[0];
 button.innerHTML='<img alt="" src="assets/'+name+'.jpg">'+labels[1];button.onclick=()=>change(name);$('cast').append(button);
}
function select(id){
 if(!active||lock)return;
 if(id===2&&!captured){$('file').click();return}
 mixer.stopAllAction();mode=id;
 const clip=id===2?makeClip(captured,active.rig,active.bones):active.clips[id];
 act=mixer.clipAction(clip);act.setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.reset().play();
 duration=clip.duration;time=0;play=true;
 $('cliptag').textContent=['IDLE　/　待机','UE5　/　行走','POSE　/　动捕'][mode];
 $('note').textContent=['模型原有的待机动作。可切换角色或拖动时间轴。','行走来自 UE5 采样，包含裙摆与头发的物理动画。','视频识别驱动身体和四肢，裙摆使用近似碰撞。未识别帧沿用相邻姿势。'][mode];
 for(const b of $('modes').children)b.classList.toggle('on',+b.dataset.m===mode);
 syncRef();seek(0);
}
function syncRef(){
 $('monitor').hidden=mode!==2||!$('ref').checked||loading;
 if(!$('monitor').hidden){
  const r=v.getBoundingClientRect();dots.style.height=Math.min(r.height,r.width*v.videoHeight/v.videoWidth)+'px';dots.style.margin='auto';
 }
}
$('ref').onchange=syncRef;
new ResizeObserver(syncRef).observe(v);
for(const b of $('modes').children)b.onclick=()=>select(+b.dataset.m);
const links=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[27,31],[24,26],[26,28],[28,30]];
function overlay(i){
 const p=captured.overlay[i];ctx.clearRect(0,0,dots.width,dots.height);if(!p)return;
 ctx.strokeStyle='#00ffe0';ctx.lineWidth=Math.max(3,dots.height/170);
 for(const [a,b]of links){if(p[a][2]<.25||p[b][2]<.25)continue;ctx.beginPath();ctx.moveTo(p[a][0]*dots.width,p[a][1]*dots.height);ctx.lineTo(p[b][0]*dots.width,p[b][1]*dots.height);ctx.stroke()}
}
function seek(x){
 time=Math.min(duration,Math.max(0,x));act.paused=false;act.enabled=true;act.time=time;mixer.update(0);
 const fps=mode===2?24:30,i=Math.round(time*fps);
 $('seek').value=time/duration*1000;$('time').textContent=time.toFixed(2)+' / '+duration.toFixed(2)+' s';$('frames').textContent=i+' F';
 if(mode===2&&!loading&&!$('monitor').hidden){if(!v.seeking&&Math.abs(v.currentTime-time)>.02)v.currentTime=time;overlay(i)}
}
$('play').onclick=()=>{if(!lock)play=!play};
$('seek').oninput=()=>{if(!act||lock)return;play=false;seek(+$('seek').value*duration/1000)};
function step(n){if(!act||lock)return;play=false;seek(time+n/(mode===2?24:30))}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
window.onkeydown=e=>{if($('dialog').open||['INPUT','SELECT','BUTTON'].includes(e.target.tagName))return;
 if(e.code==='Space'){e.preventDefault();$('play').click()}if(e.code==='ArrowLeft')step(-1);if(e.code==='ArrowRight')step(1)};
let prev=performance.now();
function render(now){
 const dt=Math.min(.1,(now-prev)/1000);prev=now;
 if(act&&play){
  let x=time+dt*+$('speed').value;
  if(x>=duration&&recording){recording.stop();recording=null;play=false;x=duration}
  seek(x>duration?x%duration:x);
 }
 $('play').textContent=play?'Ⅱ':'▶';
 if(active)drawRig();controls.update();renderer.render(scene,camera);requestAnimationFrame(render);
}
requestAnimationFrame(render);

let localURL;
async function capture(file){
 if(loading||lock||!active)return;
 let src;
 aborter=new AbortController();loading=true;play=false;syncRef();
 $('task').hidden=false;$('pick').hidden=true;$('name').textContent=file?.name||'校园行走 · 示例';$('prog').value=0;
 $('status').textContent='正在加载识别模型';$('sample').disabled=true;
 const temp=document.createElement('video');temp.muted=true;temp.playsInline=true;
 try{
  // Use a seekable blob even on a static host without byte-range responses.
  src=URL.createObjectURL(file||await fetch('assets/sample.mp4').then(r=>r.blob()));
  const wait=until(temp,'loadeddata');temp.src=src;temp.load();await wait;
  const data=await readPose(temp,x=>{$('prog').value=x;$('status').textContent='识别中 '+Math.round(x*100)+'%'},aborter.signal);
  if(aborter.signal.aborted)throw Error('已取消识别');
  if(localURL)URL.revokeObjectURL(localURL);localURL=src;
  const ready=until(v,'loadeddata');v.src=src;v.load();await ready;dots.width=v.videoWidth;dots.height=v.videoHeight;
  captured=data;$('status').textContent='识别 '+data.hits+' / '+data.count+' 帧'+(data.rejected?' · 补间 '+data.rejected:'');select(2);
 }catch(e){if(src)URL.revokeObjectURL(src);$('status').textContent='未导入新动作';error(e)}
 finally{temp.removeAttribute('src');temp.load();loading=false;$('pick').hidden=false;$('task').hidden=true;$('sample').disabled=false;syncRef()}
}
$('file').onchange=()=>{const f=$('file').files[0];if(f)capture(f);$('file').value=''};
$('pick').onclick=()=>$('file').click();$('sample').onclick=()=>capture();$('cancel').onclick=()=>aborter?.abort();
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};
$('drop').ondragleave=()=>$('drop').classList.remove('over');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');if(e.dataTransfer.files[0])capture(e.dataTransfer.files[0])};
function dialog(save){if(lock||loading||!act)return;$('formats').hidden=!save;$('explain').hidden=save;$('dialog').showModal()}
$('help').onclick=()=>dialog(false);$('save').onclick=()=>dialog(true);
function download(blob,ext){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=character+'_'+act.getClip().name+'.'+ext;
 a.click();setTimeout(()=>URL.revokeObjectURL(url),45000);
}
$('glb').onclick=async()=>{
 $('dialog').close();lock=true;const was=play;play=false;const old=time;
 try{
  const {GLTFExporter}=await import('./lib/GLTFExporter.js');
  const clip=act.getClip();act.stop();active.root.updateMatrixWorld(true);
  const bytes=await new GLTFExporter().parseAsync(active.root,{binary:true,animations:[clip],trs:true,maxTextureSize:2048});
  download(new Blob([bytes],{type:'model/gltf-binary'}),'glb');
 }catch(e){error(e)}finally{act.reset().play();seek(old);play=was;lock=false}
};
$('record').onclick=()=>{
 $('dialog').close();
 try{
  if(!window.MediaRecorder||!MediaRecorder.isTypeSupported('video/webm'))throw Error('请在支持 WebM 的 Edge 或 Chrome 中使用');
  const stream=renderer.domElement.captureStream(30),chunks=[];
  const rec=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:10000000});
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());lock=false;$('speed').disabled=false;$('save').textContent='导出作品 ↗';download(new Blob(chunks,{type:'video/webm'}),'webm')};
  seek(0);rec.start();recording=rec;lock=true;play=true;$('speed').disabled=true;$('save').textContent='正在录制…';
 }catch(e){error(e)}
};
await change('Anon');

