const $=id=>document.getElementById(id),T=THREE,V=T.Vector3,pi=Math.PI
const paths={cube:'M12 2 22 7.5V17L12 22 2 17V7.5Z M2 7.5 12 13 22 7.5M12 13V22',walk:'M15 3a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0 M5 12l2-4 5-2 4 5 4 1 M12 6l-2 8 5 3 1 5 M10 14l-2 5-5 2',layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.3Q12 12 12 14M12 17v.2',full:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',plus:'M5 12H19M12 5V19',minus:'M5 12H19',up:'M6 15l6-6 6 6',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',expand:'M14 3h7v7M21 3l-7 7M3 14v7h7M3 21l7-7'}
paths.logo=paths.cube+' M7 5l10 5v9M7 19v-9l10-5'
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
document.querySelectorAll('i').forEach(e=>e.outerHTML=icon(e.dataset.i))
const el=$('scene'),renderer=new T.WebGLRenderer({canvas:el,antialias:true}),perspective=new T.PerspectiveCamera(70,1,.04,800),room=new T.Scene(),cube=new T.Group(),focus=new V(),ray=new T.Raycaster()
const overhead=new T.OrthographicCamera(-1,1,1,-1,.01,900)
let camera=perspective
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0x202c35)
room.add(cube)
const axes=[[[0,0,1],[0,1,0],[-1,0,0]],[[1,0,0],[0,1,0],[0,0,1]],[[0,1,0],[-1,0,0],[0,0,1]],[[-1,0,0],[0,-1,0],[0,0,1]],[[0,-1,0],[1,0,0],[0,0,1]],[[0,0,-1],[0,1,0],[1,0,0]]]
// Local coordinates use forward, right, up
for(const [c,r,u] of axes){
 const g=new T.PlaneGeometry(2,2),p=g.attributes.position
 for(let i=0;i<4;i++){
  const a=c.map((v,j)=>v+r[j]*p.getX(i)+u[j]*p.getY(i))
  p.setXYZ(i,a[0],a[2],a[1])
 }
 cube.add(new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})))
}
let current=points[5],mode=false,yaw=0,pitch=.12,zoom=1,angle=.52,tilt=.82,radius=70,world,loaded,serial=0,highlight=0,markers=[],drag,dirty=true
const pos=s=>new V(s.p[0],s.p[2],-s.p[1]),group=()=>points.filter(s=>s.f===current.f)
const cap=(x,l,h)=>Math.max(l,Math.min(h,x))
function notice(t){$('notice').hidden=!t;$('notice').textContent=t}
const partJobs=new Map()
function loadParts(name){
 if(partJobs.has(name))return
 partJobs.set(name,[])
 for(let i=0;i<4;i++){
  const script=document.createElement('script')
  script.src=name+i+'.js'
  script.onload=()=>script.remove()
  script.onerror=()=>{notice('Could not load '+name+i);partJobs.delete(name)}
  document.body.append(script)
 }
}
async function scanPart(name,index,data){
 const parts=partJobs.get(name)
 if(!parts)return
 const bytes=atob(data),array=new Uint8Array(bytes.length)
 for(let j=0;j<bytes.length;j++)array[j]=bytes.charCodeAt(j)
 parts[index]=array
 if(parts.filter(Boolean).length!==4)return
 partJobs.delete(name)
 const blob=new Blob(parts,{type:'model/gltf-binary'})
 if(name==='assets/dense')return modelReady(0,await blob.arrayBuffer())
 const link=$('downloadModel')
 link.href=URL.createObjectURL(blob)
 link.textContent='Download all five floors ↓'
 link.click()
}
$('downloadModel').onclick=e=>{
 if(e.currentTarget.protocol==='blob:')return
 e.preventDefault()
 e.currentTarget.textContent='Preparing model…'
 loadParts('Models/combined')
}
function load(src){const s=document.createElement('script');s.src='assets/'+src+'.js';s.onerror=()=>src.startsWith("hd/")?load(src.replace("hd/","views/")):notice('Unable to open '+src);s.onload=()=>s.remove();document.body.append(s)}
function texture(url){
 return new Promise((resolve,reject)=>new T.TextureLoader().load(url,t=>{t.colorSpace=T.SRGBColorSpace;resolve(t)},undefined,reject))
}
let lastView=null,flight=null
function finishFlight(){
 if(!flight)return
 room.remove(flight.old)
 for(const mesh of flight.old.children){mesh.material.map.dispose();mesh.material.dispose()}
 for(const mesh of cube.children){mesh.material.transparent=false;mesh.material.opacity=1;mesh.material.depthTest=true;mesh.material.needsUpdate=true}
 cube.position.set(0,0,0)
 flight=null
 $('pins').style.opacity=1
}
function animateStep(){
 if(!flight)return
 const t=Math.min(1,(performance.now()-flight.start)/(playing?860:510)),ease=t*t*(3-2*t)
 flight.old.position.copy(flight.delta).multiplyScalar(-ease)
 if(playing&&stepIndex===1)flight.old.position.addScaledVector(flight.delta,-.44*(1-ease))
 cube.position.copy(flight.delta).multiplyScalar(1-ease)
 for(const mesh of cube.children)mesh.material.opacity=playing?cap((ease-.27)/.46,0,1):ease
 $('pins').style.opacity=Math.max(0,4*t-3)
 dirty=true
 if(t===1)finishFlight()
}
async function receive(id,images){
 const token=serial
 const maps=images?await Promise.all(images.map(b=>texture('data:image/jpeg;base64,'+b))):buffered.get(id)
 waiting.delete(id)
 if(!images)buffered.delete(id)
 if(mode||current.id!==id){
  if(playing&&route.slice(stepIndex+1,stepIndex+4).includes(id)&&!buffered.has(id)){
   maps.forEach(m=>renderer.initTexture(m));buffered.set(id,maps)
  }else maps.forEach(m=>m.dispose())
  return
 }
 if(lastView===current&&images&&playing&&readyAt)return maps.forEach(t=>t.dispose())
 finishFlight()
 if(lastView&&lastView.links.includes(id)&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const old=cube.clone()
  old.children.forEach(mesh=>mesh.material=mesh.material.clone())
  room.add(old)
  flight={old,delta:pos(current).sub(pos(lastView)).normalize().multiplyScalar(.27),start:performance.now()}
 }
 cube.children.forEach(({material:m},j)=>{
  if(!flight)m.map?.dispose()
  m.map=maps[j];m.transparent=!!flight;m.depthTest=!flight;m.needsUpdate=true
 })
 lastView=current
 const [x,y,z,w]=current.q
 cube.quaternion.set(x,z,-y,w).normalize()
 notice('');dirty=true
}
function fitDoll(){
 const right=new V(Math.cos(angle),0,-Math.sin(angle)),up=new V(-Math.sin(angle)*Math.sin(tilt),Math.cos(tilt),-Math.cos(angle)*Math.sin(tilt))
 const bounds=new T.Box2()
 for(const floor of world.children){
  for(const mesh of floor.children){
   const a=mesh.geometry.attributes.position
   for(let i=0;i<a.count;i+=10){
    const p=new V().fromBufferAttribute(a,i).add(floor.position)
    bounds.expandByPoint(new T.Vector2(p.dot(right),p.dot(up)))
   }
  }
 }
 const center=bounds.getCenter(new T.Vector2()),d=bounds.getSize(new T.Vector2())
 const top=innerWidth<801?180:74,bottom=70
 radius=Math.max(d.x/camera.aspect*1.035,d.y/Math.max(.4,1-(top+bottom)/innerHeight))
 focus.addScaledVector(right,center.x-focus.dot(right)).addScaledVector(up,center.y-focus.dot(up)+(top-bottom)*radius/innerHeight/2)
}

async function modelReady(f,b64){
 const b=b64 instanceof ArrayBuffer?b64:Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer,l=new DataView(b).getUint32(12,true),g=JSON.parse(new TextDecoder().decode(new Uint8Array(b,20,l)))
 const view=i=>{let v=g.bufferViews[i];return new Uint8Array(b,l+28+v.byteOffset,v.byteLength)}
 function attr(i,n){let a=view(g.accessors[i].bufferView);return new T.BufferAttribute(n===1?new Uint16Array(b,a.byteOffset,a.length/2):new Float32Array(b,a.byteOffset,a.length/4),n)}
 const scene=new T.Scene()
 await Promise.all(g.meshes[0].primitives.map(async m=>{
  let geo=new T.BufferGeometry(),url=URL.createObjectURL(new Blob([view(g.images[m.material].bufferView)],{type:'image/jpeg'}))
  geo.setAttribute('position',attr(m.attributes.POSITION,3));geo.setAttribute('uv',attr(m.attributes.TEXCOORD_0,2));geo.setIndex(attr(m.indices,1))
  let map=await texture(url);URL.revokeObjectURL(url);map.flipY=false;map.anisotropy=4
  scene.add(new T.Mesh(geo,new T.MeshBasicMaterial({map,side:T.DoubleSide})))
 }))

 floors3D[f]=scene
 scene.children.forEach(mesh=>mesh.userData.floor=f||1)
 assemble()
}
const floors3D={},pending=new Set()
function assemble(){
 if(!mode)return
 const required=mode===true?[offset(2)===0?0:1,2,3,4,5]:[current.f]
 for(const f of required)if(!pending.has(f)){pending.add(f);f===0?loadParts('assets/dense'):load('floor'+f)}
 if(required.some(f=>!floors3D[f])){loaded=null;notice('Loading scans…');dirty=true;return}
 renderer.setClearColor(mode===true?0x161718:0x202c35)
 world=new T.Scene()
 for(const f of required){
  const floor=floors3D[f]
  floor.position.y=offset(f||1)
  world.add(floor)
 }
 loaded=current.f;fit();notice('');dirty=true
}
function offset(f){return mode===true?(f-1)*Number($('gap').value):0}
$('gap').oninput=assemble
$('photo').onclick=()=>show(0,false,0)
function fit(){
 const bounds=new T.Box3().setFromObject(world)
 bounds.getCenter(focus)
 if(mode===true){fitDoll();return}
 const d=bounds.getSize(new V()),wide=Math.cos(angle)*d.x+Math.sin(angle)*d.z,deep=Math.sin(angle)*d.x+Math.cos(angle)*d.z
 if(mode==="plan"){radius=Math.max(d.x/camera.aspect,d.z)*1.44;return}
 radius=Math.max(wide/camera.aspect*1.08,deep*Math.sin(tilt)*1.18+d.y)+deep*Math.cos(tilt)*.42
}
function dispose(scene){scene?.children.forEach(o=>{o.geometry.dispose();o.material.map.dispose();o.material.dispose()})}
function show(id,model=false,heading){
 if(playing&&!autoMove)playback(false)
 finishFlight();cube.position.set(0,0,0);if(model)lastView=null;const step=lastView?.links.includes(id)&&heading===yaw;serial++;current=points[id];mode=model;zoom=1
 $('floors').hidden=true;$('mapBox').classList.remove('big')
 camera=mode?overhead:perspective;camera.aspect=innerWidth/innerHeight
 $('plan').classList.toggle('on',mode==='plan')
 $('walk').classList.toggle('on',!mode);$('model').classList.toggle('on',mode===true)
 $('level').textContent='Floor '+current.f
 $('pins').replaceChildren();markers=[]
 let k=stops.findIndex(s=>s[0]===id)
 highlight=k>=0?k:stops.reduce((a,s,i)=>points[s[0]].f===current.f&&(points[stops[a][0]].f!==current.f||pos(points[s[0]]).distanceTo(pos(current))<pos(points[stops[a][0]]).distanceTo(pos(current)))?i:a,0)
 $('spacing').hidden=mode!==true;$('photo').hidden=mode!==true
 $('mapBox').hidden=mode===true
 $('level').textContent=mode===true?'All floors':'Floor '+current.f
 $('title').textContent=mode===true?'Whole building':mode?'Floor '+current.f+' overview':k>=0?stops[k][2]:'Viewpoint '+String(id+1).padStart(3,'0')
 if(mode){
  let box=new T.Box3().setFromPoints(group().map(pos));box.getCenter(focus);let d=box.getSize(new V())
  radius=Math.max(14,d.z*.94,d.x/camera.aspect*1.08)+6;angle=.32;tilt=.99
  if(mode===true){angle=-.76;tilt=.52}
  assemble()
 }else{
  yaw=heading??current.r;pitch=step?pitch:id===0?.145:id===5?.13:-.035
  if(buffered.has(id))receive(id);else if(!waiting.has(id))load('hd/'+id)
  for(let i of current.links){
   let b=document.createElement('button');b.className='pin';b.title='Move to viewpoint '+(i+1);b.setAttribute("aria-label",b.title)
   b.onclick=()=>show(i,false,yaw);$('pins').append(b)
   let v=pos(points[i]).sub(pos(current));v.y=cap(v.y,-.6,.6)-1.45
   markers.push({b,v,i})
  }
 }
 syncRoute();dirty=true
}
function jump(k,model=false){let [id,j]=stops[(k+stops.length)%stops.length];show(id,model,points[id].r+(j-1)*pi/2)}
for(let f=1;f<=5;f++){
 let b=document.createElement('button');b.innerHTML='Floor '+f+'<small>'+points.filter(s=>s.f===f).length+' views</small>'
 b.onclick=()=>jump(stops.findIndex(s=>points[s[0]].f===f),mode===true?"plan":mode);$('floors').append(b)
}
$('floor').onclick=()=>{$('floors').hidden=!$('floors').hidden;Array.from($('floors').children).forEach((e,i)=>e.classList.toggle('selected',i+1===current.f))}
$('plan').onclick=()=>show(current.id,'plan')
$('model').onclick=()=>show(current.id,true);$('walk').onclick=()=>{if(mode)show(current.id,false,yaw)}
$('guide').onclick=()=>$('info').showModal();$('dismiss').onclick=()=>$('info').close()
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
const map=$('map'),box=$('mapBox'),ctx=map.getContext('2d'),maps=Array.from({length:5},(_,i)=>{let im=new Image();im.onload=()=>dirty=true;im.src='assets/map'+(i+1)+'.png';return im})
function drawMap(){
 const big=box.classList.contains('big'),im=maps[current.f-1]
 ctx.clearRect(0,0,1200,1200);ctx.globalAlpha=.36;if(im.naturalWidth)ctx.drawImage(im,35,35,1130,1130);ctx.globalAlpha=1
 function dot(s,r,color){let [x,y]=s.m;ctx.beginPath();ctx.arc(35+x*1130,35+y*1130,r,0,2*pi);ctx.fillStyle=color;ctx.fill()}
 for(let s of group())dot(s,big?8:10,'#e7f6fa')
 const [x,y]=current.m;ctx.save();ctx.translate(35+x*1130,35+y*1130);ctx.rotate(yaw)
 ctx.fillStyle='#74ffd7aa';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,big?82:192,-.62,.62);ctx.fill();ctx.restore()
 dot(current,big?18:44,'white');dot(current,big?13:32,'#00b688')
}
box.onclick=e=>{
 if(!box.classList.contains('big')){box.classList.add('big');dirty=true;return}
 if(e.target!==map){box.classList.remove('big');dirty=true;return}
 let r=map.getBoundingClientRect(),d=s=>Math.hypot((e.clientX-r.x)*1200/r.width-35-s.m[0]*1130,(e.clientY-r.y)*1200/r.height-35-s.m[1]*1130)
 show(group().sort((a,b)=>d(a)-d(b))[0].id)
}
box.onkeydown=e=>{if(e.key==='Enter'&&e.target===box)box.click()}
function frame(){
 requestAnimationFrame(frame);tick();if(!dirty)return;dirty=false
 camera.fov=mode?55:cap(2*Math.atan(.99/camera.aspect)*180/pi,59,90);camera.zoom=zoom;camera.updateProjectionMatrix()
 if(mode){
  {
   const a=radius/2
   camera.left=-a*camera.aspect;camera.right=-camera.left;camera.top=a;camera.bottom=-a
  }
  if(mode==="plan"){
   camera.position.copy(focus);camera.position.y+=150;camera.rotation.set(-pi/2,0,0)
   camera.updateProjectionMatrix()
  }else{
  camera.position.set(Math.sin(angle)*Math.cos(tilt),Math.sin(tilt),Math.cos(angle)*Math.cos(tilt)).multiplyScalar(220).add(focus);camera.lookAt(focus);camera.updateProjectionMatrix()}
  if(loaded===current.f)renderer.render(world,camera);else renderer.clear()
 }else{
  camera.position.set(0,0,0);camera.lookAt(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch));animateStep();renderer.render(room,camera)
  let used=[]
  for(let {b,v} of markers){
   let p=v.clone().project(camera),x=(p.x+1)*innerWidth/2,y=Math.min((1-p.y)*innerHeight/2,innerHeight*.74)
   b.hidden=p.y< -1.45||p.z>1||p.z<0||x<26||x>innerWidth-26||y>innerHeight-(innerWidth<=800?130:115)||used.some(q=>Math.abs(q.x-x)<51&&Math.abs(q.y-y)<32)
   if(!b.hidden){used.push({x,y});b.style.left=x+'px';b.style.top=y+'px'}
  }
 }
 drawMap();paintRoute()
}
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;if(mode&&loaded===current.f)fit();dirty=true}
window.onresize=resize
function magnify(n){zoom=cap(zoom*n,mode?.5:.8,mode?10:2.5);dirty=true}
$('plus').onclick=()=>magnify(1.2);$('minus').onclick=()=>magnify(1/1.2)
el.onwheel=e=>magnify(Math.exp(-cap(e.deltaY,-150,150)*.002))
el.oncontextmenu=e=>e.preventDefault()
el.onpointerdown=e=>{
 $('floors').hidden=true
 if(box.classList.contains('big')){box.classList.remove('big');dirty=true;return}
 el.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey,moved:0}
}
el.onpointermove=e=>{
 if(!drag)return
 let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;drag.moved+=Math.hypot(dx,dy)
 if(mode){
  if(drag.pan||mode==="plan")focus.add(new V(-dx,dy,0).applyQuaternion(camera.quaternion).multiplyScalar(radius/innerHeight/zoom))
  else{angle-=dx*.006;tilt=cap(tilt+dy*.006,.08,1.565)}
 }else{yaw-=dx*.003/zoom;pitch=cap(pitch+dy*.003/zoom,-1.03,1.03)}
 dirty=true
}
el.onpointercancel=()=>drag=null
el.onpointerup=e=>{
 let click=drag&&drag.moved<5&&!drag.pan;drag=null
 if(!click)return
 if(!mode){
  const candidates=markers.map(({v,b})=>{
   const p=v.clone().project(camera)
   return {b,dist:p.z>1?Infinity:Math.hypot((p.x+1)*innerWidth/2-e.clientX,Math.min((1-p.y)*innerHeight/2,innerHeight*.74)-e.clientY)}
  }).sort((a,b)=>a.dist-b.dist)
  if(candidates[0]?.dist<Math.max(100,innerWidth*.14))candidates[0].b.click()
  return
 }
 if(loaded!==current.f)return
 ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},camera)
 let hit=ray.intersectObjects(world.children,true).find(h=>!h.object.parent.isGroup||h.object.parent.visible)
 if(hit){let f=hit.object.userData.floor;hit.point.y-=offset(f);let d=s=>pos(s).distanceTo(hit.point);show(points.filter(s=>s.f===f).sort((a,b)=>d(a)-d(b))[0].id)}
}
window.onkeydown=e=>{
 if($('info').open)return
 if(e.key.toLowerCase()==='h')document.body.classList.toggle('clean')
 let key=e.key.toLowerCase()
 if(key==='escape'){box.classList.remove('big');$('floors').hidden=true}
 if(key==='+'||key==='=')magnify(1.2)
 if(key==='-')magnify(1/1.2)
 let h=(key==='arrowright')-(key==='arrowleft'),v=(key==='arrowup')-(key==='arrowdown')
 if(mode==="plan"){focus.x+=h*radius*.04/zoom;focus.z-=v*radius*.04/zoom}
 else if(mode){angle+=h*.1;tilt=cap(tilt+v*.1,.08,1.565)}
 else{
  yaw+=h*.1;pitch=cap(pitch+v*.1,-1.03,1.03)
  let i=['w','d','s','a'].indexOf(key)
  if(i>=0&&!e.repeat){
   let a=yaw+i*pi/2,d=id=>pos(points[id]).sub(pos(current)),score=id=>d(id).normalize().dot(new V(Math.cos(a),0,Math.sin(a)))-d(id).length()*.025
   let id=[...current.links].sort((a,b)=>score(b)-score(a))[0]
   if(score(id)>.1)show(id,false,yaw)
   else {yaw=a;pitch=0}
  }
 }
 dirty=true
}
const trace=document.createElement('canvas')
trace.style.cssText='position:fixed;inset:0;pointer-events:none'
$('pins').before(trace)
const ink=trace.getContext('2d')
let route=[],stepIndex=-1
for(const id of [172,235,285,342]){
 const stair=points[id]
 const below=points.filter(s=>s.f===stair.f-1).sort((a,b)=>pos(a).distanceTo(pos(stair))-pos(b).distanceTo(pos(stair)))[0]
 stair.links.push(below.id);below.links.push(id)
}
function shortest(a,b){
 const dist=points.map(()=>Infinity),prev=[],todo=new Set(points.map(s=>s.id))
 dist[a]=0
 while(todo.size){
  let u
  for(const i of todo)if(u===undefined||dist[i]<dist[u])u=i
  if(dist[u]===Infinity)break
  if(u===b){
   const path=[]
   for(let k=u;k!==undefined;k=prev[k])path.unshift(k)
   return path
  }
  todo.delete(u)
  for(const v of points[u].links){
   const d=pos(points[u]).distanceTo(pos(points[v]))
   const cost=dist[u]+d+.045*d*d
   if(cost<dist[v]){dist[v]=cost;prev[v]=u}
  }
 }
 return []
}
const names=new Map(stops.map(([id,j,n])=>[id,n]))
for(const id of [172,235,285,342])names.set(id,'Stair landing')
for(const id of new Set([...names.keys(),...points.map(p=>p.id)])){
 const s=points[id]
 for(const key of ['start','dest'])$(key).add(new Option('F'+s.f+' · '+(names.get(id)||'Viewpoint '+(id+1)),id))
}
$('directions').onclick=()=>{
 $('start').value=current.id;$('dest').value=current.id===351?0:351
 $('planner').showModal()
}
$('cancel').onclick=()=>$('planner').close()
$('edit').onclick=()=>$('planner').showModal()
$('swap').onclick=()=>{const a=$('start').value;$('start').value=$('dest').value;$('dest').value=a}
$('routeForm').onsubmit=e=>{
 e.preventDefault()
 const a=+$('start').value,b=+$('dest').value
 route=shortest(a,b);$('planner').close()
 if(!route.length){notice('No connected route');return}
 show(a,points[a].f===points[b].f?'plan':true)
}
function syncRoute(){
 const active=route.length>0
 document.body.classList.toggle('routing',active)
 $('launch').hidden=active;$('steps').hidden=!active;$('directions').hidden=active
 stepIndex=route.indexOf(current.id)
 for(const {b,i} of markers)b.classList.toggle('target',active&&i===route[stepIndex+1])
 if(!active)return
 const done=stepIndex===route.length-1,overview=!!mode||stepIndex<0
 $('back').disabled=overview||stepIndex<=0
 if(!playing)playback(false)
 $('forward').textContent=overview?'Start ›':done?'Finish':points[route[stepIndex+1]].f!==current.f?'F'+points[route[stepIndex+1]].f+' ›':'Next ›'
 $('progress').textContent=overview?'F'+points[route[0]].f+' → F'+points[route.at(-1)].f+' · '+route.length+' views':done?'Arrived':(stepIndex+1)+' / '+route.length+' · F'+current.f
}
function visit(k){
 const a=points[route[k]],b=points[route[k+1]]
 show(a.id,false,b?Math.atan2(a.p[1]-b.p[1],b.p[0]-a.p[0]):yaw)
}
$('forward').onclick=()=>{if(mode||stepIndex<0)visit(0);else if(stepIndex===route.length-1)$('end').click();else visit(stepIndex+1)}
$('back').onclick=()=>visit(stepIndex-1)
$('end').onclick=()=>{route=[];syncRoute();dirty=true}
function paintRoute(){
 if(trace.width!==innerWidth||trace.height!==innerHeight){trace.width=innerWidth;trace.height=innerHeight}
 ink.clearRect(0,0,innerWidth,innerHeight)
 if(!route.length)return
 function path(c,project,width){
  c.save();c.lineCap='round';c.lineJoin='round'
  c.beginPath()
  let pen=false,ends=[]
  for(const id of route){
   const p=project(points[id])
   if(!p){pen=false;continue}
   if(pen)c.lineTo(...p);else c.moveTo(...p)
   if(id===route[0]||id===route.at(-1))ends.push([p,id===route[0]])
   pen=true
  }
  c.lineWidth=width*1.7;c.strokeStyle='#052527';c.stroke()
  c.lineWidth=width;c.strokeStyle='#58ffcf';c.stroke()
  for(const [[x,y],start] of ends){
   c.beginPath();c.arc(x,y,width*2.6,0,Math.PI*2);c.fillStyle=start?'#83ffdf':'#ffd28a';c.fill()
   c.lineWidth=2;c.strokeStyle='#102830';c.stroke();c.fillStyle='#102830';c.font='bold '+width*3+'px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(start?'A':'B',x,y)
  }
  c.restore()
 }
 path(ctx,s=>s.f===current.f?s.m.map(v=>35+1130*v):null,box.classList.contains('big')?9:18)
 if(mode&&loaded===current.f)path(ink,s=>{
  if(mode!==true&&s.f!==current.f)return null
  const p=pos(s);p.y+=offset(s.f)-1.3;p.project(camera)
  return p.z>1?null:[(1+p.x)*innerWidth/2,(1-p.y)*innerHeight/2]
 },5)
}

let playing=false,autoMove=false,readyAt=0,turnFrom=0,turnBy=0
function playback(on){
 playing=on
 document.body.classList.toggle('cinema',on)
 if(!on){
  for(const maps of buffered.values())maps.forEach(m=>m.dispose())
  buffered.clear()
 }
 $('play').textContent=on?'Ⅱ Pause':stepIndex===route.length-1&&!mode?'▶ Replay':'▶ Play'
 $('play').setAttribute('aria-pressed',String(on))
}
const buffered=new Map(),waiting=new Set()
function warm(){
 for(const id of route.slice(stepIndex+1,stepIndex+4)){
  if(buffered.has(id)||waiting.has(id))continue
  waiting.add(id);load('hd/'+id)
 }
}
function glide(k){
 const a=points[route[k]],b=points[route[k+1]],c=points[route[k+2]]
 const bearing=(p,q)=>Math.atan2(p.p[1]-q.p[1],q.p[0]-p.p[0])
 const delta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from))
 const heading=b?bearing(a,b):yaw
 turnFrom=k?yaw:heading
 turnBy=delta(turnFrom,heading+(c ? .46*delta(heading,bearing(b,c)):0))
 duration=cap(pos(a).distanceTo(pos(points[route[k-1]??route[0]]))*400,1120,2200)+Math.abs(turnBy)*230
 autoMove=true;show(a.id,false,turnFrom);autoMove=false
 pitch=.015;readyAt=0;warm()
}
let duration=1500
function startPlaying(){
 playback(true)
 if(mode||stepIndex<0||stepIndex>=route.length-1)glide(0)
 else {turnFrom=yaw;turnBy=0;readyAt=performance.now();warm()}
}
function tick(){
 if(!playing||mode||current!==lastView||document.hidden)return
 const now=performance.now()
 if(!readyAt)readyAt=flight?.start||now
 const t=cap((now-readyAt)/duration,0,1)
 yaw=turnFrom+turnBy*t*t*(3-2*t)
 if(stepIndex===0&&!flight)cube.position.copy(pos(points[route[1]??route[0]]).sub(pos(current)).normalize()).multiplyScalar(-.12*t)
 dirty=true
 if(t>=1){
  if(stepIndex+1<route.length)glide(stepIndex+1)
  else playback(false)
 }
}
$('play').onclick=()=>playing?playback(false):startPlaying()
$('tour').onclick=()=>{
 route=shortest(0,351)
 $('start').value=0;$('dest').value=351
 stepIndex=-1;startPlaying()
}
document.addEventListener('pointerdown',e=>{
 if(playing&&!e.target.closest('#play,#full,#hide'))playback(false)
},true)
document.addEventListener('keydown',e=>{
 if(e.code==='Space'&&route.length&&!$('planner').open&&!$('info').open&&e.target===document.body){e.preventDefault();$('play').click()}
 else if(playing&&e.key!=='Tab')playback(false)
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)playback(false)})

resize();show(0,true);frame()

$('hide').onclick=()=>document.body.classList.toggle('clean')
