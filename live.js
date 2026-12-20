// Stay in Flow · Lustro (prototyp 3D)
// Kamera -> MediaPipe Pose (2D + 3D world landmarks) -> szkielet kurtki 3D (three.js) nałożony na obraz.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const vid = $('vid'), gl = $('gl');

/* ---------- Kolekcja ----------
   tex: obraz przodu kurtki (PNG). pts: punkty na obrazie (barki, mankiety, dół), jak w przymierzalni.
   glb: docelowo model 3D z Bomberka_3D (szkielet: Chest, UpperArm.L/R, ForeArm.L/R). */
const JACKETS = [
  {id:'alchemy3d', name:'ALCHEMY 3D', note:'Model 3D z pracowni', glb:'models/alchemy.glb', normal:'models/alchemy_n.jpg', base:'#1c2641', rib:'#0e080b', fit:1.0,
   rig:{shoulderY:1.40, halfWidth:0.20, cuffX:0.62, cuffY:0.80}},
  {id:'p1812', name:'Projekt 18.12', note:'Grafika z projektu, płasko', tex:'models/projekt-1812.png', base:'#3a1626', rib:'#2a0f1b',
   pts:{shA:[152,143],shB:[582,143],cuA:[104,743],cuB:[612,743],hem:[366,711]}},
  {id:'b001', draft:true, name:'Bomber 001', note:'Kolor roboczy', base:'#4d5d72', rib:'#252c37'},
  {id:'alchemy', draft:true, name:'ALCHEMY', note:'Kolor roboczy', base:'#1c2641', sleeve:'#5b1f2c', rib:'#121829'},
  {id:'panthera', draft:true, name:'BLACK PANTHERA', note:'Kolor roboczy', base:'#161616', rib:'#0a0a0a'},
  {id:'flow', draft:true, name:'DUAL FLOWLINE', note:'Kolor roboczy', base:'#e8e6df', rib:'#1e1e1e'},
];

// kolory robocze (bez modelu) widać tylko z ?robocze w adresie
if(!new URLSearchParams(location.search).has('robocze')) for(let i=JACKETS.length-1;i>=0;i--) if(JACKETS[i].draft) JACKETS.splice(i,1);

/* ---------- Renderer ---------- */
const renderer = new THREE.WebGLRenderer({canvas:gl, alpha:true, antialias:true, preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio||1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(0,1,0,-1,-5000,5000); cam.position.z = 1000;
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a30, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-0.4, 0.8, 1); scene.add(key); scene.add(key.target);
// cień własny kurtki (kołnierz na piersi, rękawy na tułowiu) i na szyi
key.castShadow = true; key.shadow.mapSize.set(1024,1024); key.shadow.bias = -0.0004; key.shadow.radius = 3;
const KEYDIR = new THREE.Vector3(-0.35, 0.75, 0.55).normalize();
/* Odbicia: neutralne studio, potem obraz z kamery (blaski pasują do pokoju) */
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.9;
const ec=document.createElement('canvas'); ec.width=128; ec.height=64; const ex=ec.getContext('2d');
const envTex=new THREE.CanvasTexture(ec); envTex.mapping=THREE.EquirectangularReflectionMapping; envTex.colorSpace=THREE.SRGBColorSpace;
let envRT=null, envN=0;
function senseEnv(src){
  if((envN++)%45) return;
  try{ ex.filter='blur(2px)'; ex.drawImage(src,0,0,128,64); envTex.needsUpdate=true; envRT=pmrem.fromEquirectangular(envTex,envRT); scene.environment=envRT.texture; }catch{}
}
const rim = new THREE.DirectionalLight(0xffffff, .5); rim.position.set(0.6, 0.2, -1); scene.add(rim);
const hemi = scene.children.find(o=>o.isHemisphereLight);
/* Zasłony: piszą tylko głębię, więc kurtka znika tam, gdzie powinna być za szyją i twarzą */
const occMat = new THREE.MeshBasicMaterial({colorWrite:false});
const occ = {neck:new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,24), occMat), head:new THREE.Mesh(new THREE.SphereGeometry(1,24,16), occMat),
  handR:new THREE.Mesh(new THREE.SphereGeometry(1,16,12), occMat), handL:new THREE.Mesh(new THREE.SphereGeometry(1,16,12), occMat)};
for(const m of Object.values(occ)){ m.renderOrder=-1; m.visible=false; scene.add(m); }
// łapacze cienia: szyja i twarz dostają cień od kołnierza
const shMat = new THREE.ShadowMaterial({opacity:.38});
const shCatch = {neck:new THREE.Mesh(occ.neck.geometry, shMat), head:new THREE.Mesh(occ.head.geometry, shMat)};
for(const k in shCatch){ shCatch[k].receiveShadow=true; shCatch[k].visible=false; scene.add(shCatch[k]); }
// zasłona ciała wewnątrz kurtki: ukrywa wnętrze i podszewkę widoczne przez kołnierz i dół (jak Body Occluder w Lens Studio)
function addBodyOccluder(root, b, UPl, FOl){
  const torso=new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,28), occMat); torso.scale.set(.40,1.5,.27); torso.position.set(0,-.72,.03); torso.renderOrder=-1; b.chest.add(torso);
  for(const sd of [b.R,b.L]){ if(!sd?.up) continue;
    const u=new THREE.Mesh(new THREE.CapsuleGeometry(.095,UPl*.8,4,12),occMat); u.position.y=-UPl*.5; u.renderOrder=-1; sd.up.add(u);
    const f=new THREE.Mesh(new THREE.CapsuleGeometry(.08,FOl*.8,4,12),occMat); f.position.y=-FOl*.5; f.renderOrder=-1; sd.fo.add(f); }
}
/* Światło z otoczenia: średnia jasność i barwa obrazu z kamery */
const lc=document.createElement('canvas'); lc.width=lc.height=8; const lx=lc.getContext('2d',{willReadFrequently:true});
let lightN=0;
function senseLight(src){
  if((lightN++)%12) return;
  try{ lx.drawImage(src,0,0,8,8); const d=lx.getImageData(0,0,8,8).data; let r=0,g=0,b=0; for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2]}
    const n=d.length/4; r/=n*255; g/=n*255; b/=n*255; const Y=.2126*r+.7152*g+.0722*b, f=Math.min(1.35,Math.max(.55,.6+Y*1.4));
    const tint=new THREE.Color(r,g,b).multiplyScalar(1/Math.max(.05,Math.max(r,g,b))).lerp(new THREE.Color(1,1,1),.6);
    hemi.color.copy(tint); key.color.copy(tint); hemi.intensity=1.6*f; key.intensity=1.6*f;
  }catch{}
}

/* ---------- Kurtka proceduralna ze szkieletem ----------
   Jednostka = szerokość barków. Początek układu = środek linii barków. */
const SH = 0.5, TORSO = 1.32, UP = 0.56, FORE = 0.52;
function makeBones(){
  const chest = new THREE.Bone(); chest.name='Chest';
  const mk=(name,x)=>{
    const up=new THREE.Bone(); up.name='UpperArm.'+name; up.position.set(x,-0.02,0); chest.add(up);
    const fo=new THREE.Bone(); fo.name='ForeArm.'+name; fo.position.set(0,-UP,0); up.add(fo);
    const end=new THREE.Bone(); end.name='Hand.'+name; end.position.set(0,-FORE,0); fo.add(end);
    return {up,fo,hand:end};
  };
  return {chest, R:mk('R',SH), L:mk('L',-SH)}; // R = prawa strona ekranu (+x)
}

function jacketTextures(j){
  // Z obrazu PNG wycina płaską teksturę tułowia i dwa pasy rękawów (wzdłuż linii bark-mankiet).
  if(!j.img) return null;
  const img=j.img, p=j.pts, A=P2(p.shA), B=P2(p.shB), H=P2(p.hem);
  const torso=document.createElement('canvas'); torso.width=512; torso.height=640;
  const sw=B.x-A.x, top=A.y-sw*.22, bot=H.y+sw*.04;
  const tc=torso.getContext('2d'); tc.fillStyle=j.base; tc.fillRect(0,0,512,640);
  tc.drawImage(img, A.x-sw*.08, top, sw*1.16, bot-top, 0,0,512,640);
  const sleeve=(S,C)=>{
    const c=document.createElement('canvas'); c.width=256; c.height=512; const x=c.getContext('2d');
    x.fillStyle=j.sleeve||j.base; x.fillRect(0,0,256,512);
    const d={x:C.x-S.x,y:C.y-S.y}, L=Math.hypot(d.x,d.y), w=sw*.36;
    x.save(); x.scale(256/w, 512/L); x.translate(w/2,0); x.rotate(-Math.atan2(d.x,d.y)); x.translate(-S.x,-S.y);
    x.drawImage(img,0,0); x.restore();
    return c;
  };
  return {torso, sR:sleeve(P2(p.shB),P2(p.cuB)), sL:sleeve(P2(p.shA),P2(p.cuA))};
}
const P2=a=>({x:a[0],y:a[1]});

function buildJacket(j){
  const b = makeBones();
  const root = new THREE.Group(); root.add(b.chest);
  const tx = jacketTextures(j);
  const tex = c => { const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; };
  const mat = (map,color)=> new THREE.MeshStandardMaterial({map:map||null, color:map?0xffffff:color, roughness:.62, metalness:.04, side:THREE.DoubleSide});

  // Tułów: eliptyczny walec, lekko bufiasty, zwężony w ściągaczu.
  const seg=40, rows=24, pos=[], uv=[], idx=[], skinI=[], skinW=[];
  for(let r=0;r<=rows;r++){
    const t=r/rows, y=0.06 - t*(TORSO+0.06);
    let rx=0.56+0.06*Math.sin(Math.PI*Math.min(1,t*1.15)), rz=0.30+0.04*Math.sin(Math.PI*t);
    if(t>0.9){const k=(t-.9)/.1; rx-=0.07*k; rz-=0.03*k}
    if(t<0.1){const k=1-t/.1; rx-=0.34*k*k; rz-=0.1*k*k}
    for(let s=0;s<=seg;s++){
      const a=s/seg*Math.PI*2, x=Math.sin(a)*rx, z=Math.cos(a)*rz;
      pos.push(x,y,z);
      uv.push(0.5+x/(2*0.62), 1-t); // rzut z przodu
      skinI.push(0,0,0,0); skinW.push(1,0,0,0);
    }
  }
  for(let r=0;r<rows;r++)for(let s=0;s<seg;s++){const a=r*(seg+1)+s,b2=a+seg+1;idx.push(a,b2,a+1,a+1,b2,b2+1)}
  const tg=new THREE.BufferGeometry();
  tg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  tg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  tg.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinI,4));
  tg.setAttribute('skinWeight',new THREE.Float32BufferAttribute(skinW,4));
  tg.setIndex(idx); tg.computeVertexNormals();

  // Rękaw: rura od barku do mankietu, ważona między ramieniem a przedramieniem.
  const sleeveGeo=(boneUp,boneFo,x0)=>{
    const seg2=24, rows2=28, p=[],u=[],ii=[],si=[],sw=[];
    const Ltot=UP+FORE+0.04;
    for(let r=0;r<=rows2;r++){
      const t=r/rows2, d=t*Ltot, rad=0.2-0.06*t + (t>0.9?-0.02:0) + 0.02*Math.sin(Math.PI*t);
      for(let s=0;s<=seg2;s++){
        const a=s/seg2*Math.PI*2; p.push(x0+Math.sin(a)*rad, -0.02-d, Math.cos(a)*rad*0.95);
        u.push(0.5+Math.sin(a)*0.5*Math.sign(Math.cos(a)||1), 1-t);
        let wu=0,wf=0,wh=0;
        if(d<UP){const k=Math.pow(d/UP,1.6); wf=k; wu=1-k}
        else {const k=Math.min(1,Math.pow((d-UP)/FORE,1.6)); wh=k; wf=1-k}
        si.push(boneUp,boneFo,boneFo+1,0); sw.push(wu,wf,wh,0);
      }
    }
    for(let r=0;r<rows2;r++)for(let s=0;s<seg2;s++){const a=r*(seg2+1)+s,b2=a+seg2+1;ii.push(a,b2,a+1,a+1,b2,b2+1)}
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(u,2));
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(si,4));
    g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(sw,4));
    g.setIndex(ii); g.computeVertexNormals(); return g;
  };
  const bones=[b.chest,b.R.up,b.R.fo,b.R.hand,b.L.up,b.L.fo,b.L.hand];
  const skel=new THREE.Skeleton(bones);
  const torso=new THREE.SkinnedMesh(tg, mat(tx&&tex(tx.torso), j.base));
  const sR=new THREE.SkinnedMesh(sleeveGeo(1,2,SH), mat(tx&&tex(tx.sR), j.sleeve||j.base));
  const sL=new THREE.SkinnedMesh(sleeveGeo(4,5,-SH), mat(tx&&tex(tx.sL), j.sleeve||j.base));
  // ściągacze
  const ribM=new THREE.MeshStandardMaterial({color:j.rib, roughness:.9});
  root.updateMatrixWorld(true); skel.calculateInverses();
  for(const m of [torso,sR,sL]){ root.add(m); m.updateMatrixWorld(true); m.bind(skel, m.matrixWorld); m.frustumCulled=false; }
  const collar=new THREE.Mesh(new THREE.TorusGeometry(0.2,0.05,12,40,Math.PI*1.4), ribM); collar.rotation.set(Math.PI/2,0,Math.PI*0.8); collar.position.set(0,0.06,0.01); collar.scale.set(1,0.62,1); b.chest.add(collar);
  const hem=new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.5,0.1,40,1,true), ribM); hem.scale.z=0.58; hem.position.y=-TORSO+0.02; b.chest.add(hem);
  for(const side of [b.R,b.L]){ const c=new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.13,0.1,20,1,true),ribM); c.position.y=0.02; side.hand.add(c); }
  root.userData={bones:b, j, UP, FORE, fit:1.12};
  return root;
}

const ntCache={};
function normalTex(url){ return ntCache[url] ||= new Promise(res=>new THREE.TextureLoader().load(url,t=>{t.flipY=false;t.colorSpace=THREE.NoColorSpace;t.anisotropy=4;res(t)},undefined,()=>res(null))); }
const HEM_PIVOT=.72;
async function loadGlb(j){
  // Model z Bomberka_3D (bez szkieletu): wierzchołki dostają wagi kości liczone z geometrii.
  let g;
  try{ g = await new GLTFLoader().loadAsync(j.glb); }
  catch{ // artefakt Claude nie podaje .glb: ten sam plik jako base64
    const t=(await (await fetch(j.glb+'.b64.txt')).text()).trim(), bin=atob(t), u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
    g = await new GLTFLoader().parseAsync(u8.buffer,''); }
  const R0=j.rig; // {shoulderY, halfWidth, cuffX, cuffY} w metrach, oś Y w górę, przód +z
  const k=0.5/R0.halfWidth;
  const d=new THREE.Vector2(R0.cuffX-R0.halfWidth, R0.cuffY-R0.shoulderY); const sleeveLen=d.length()*k; d.normalize();
  const UPg=sleeveLen*0.5, FOg=sleeveLen*0.5;
  const b={chest:new THREE.Bone()}; b.chest.name='Chest';
  for(const [side,sx] of [['R',1],['L',-1]]){
    const up=new THREE.Bone(), fo=new THREE.Bone(), hand=new THREE.Bone();
    up.position.set(0.5*sx,0,0); up.quaternion.setFromUnitVectors(DOWN,V(d.x*sx,d.y,0));
    fo.position.set(0,-UPg,0); hand.position.set(0,-FOg,0);
    b.chest.add(up); up.add(fo); fo.add(hand); b[side]={up,fo,hand};
  }
  b.hem=new THREE.Bone(); b.hem.name='Hem'; b.hem.position.set(0,-HEM_PIVOT,0); b.chest.add(b.hem);
  const root=new THREE.Group(); root.add(b.chest); root.updateMatrixWorld(true);
  const bones=[b.chest,b.R.up,b.R.fo,b.R.hand,b.L.up,b.L.fo,b.L.hand,b.hem];
  const skel=new THREE.Skeleton(bones);
  const sm=(a,b2,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b2-a)));return t*t*(3-2*t)};
  g.scene.updateMatrixWorld(true);
  const meshes=[]; g.scene.traverse(o=>{if(o.isMesh)meshes.push(o)});
  for(const m of meshes){
    const geo=m.geometry.clone(); geo.applyMatrix4(m.matrixWorld); geo.translate(0,-R0.shoulderY,0); geo.scale(k,k,k);
    geo.computeVertexNormals();
    const P=geo.attributes.position, n=P.count, si=new Uint16Array(n*4), sw=new Float32Array(n*4);
    const isCuff=/Mankiet/i.test(m.name);
    // Panele kroju = wyspy UV. Wyspy daleko od osi to rękawy; reszta to tułów.
    let sleeveS=null;
    if(geo.index && /Kurtka/i.test(m.name)){
      // Atlas UV ALCHEMY: rękawy leżą w dwóch obszarach (środek i prawa góra). Dla innych modeli podaj j.sleeveUV.
      const UVa=geo.attributes.uv, inUV=j.sleeveUV||((u,v)=>(u>=.13&&u<=.545&&v>=.2&&v<=.7&&(v>.385||u>.28))||(u>=.455&&u<=.89&&v<=.5));
      const isSl=new Uint8Array(n); for(let i=0;i<n;i++) isSl[i]=inUV(UVa.getX(i),UVa.getY(i))?1:0;
      // odległość wierzchołka rękawa od najbliższego wierzchołka tułowia (siatka przestrzenna)
      const cell=0.1, grid=new Map(), kk=(x,y,z)=>x+','+y+','+z;
      for(let i=0;i<n;i++) if(!isSl[i]){const g2=kk(Math.floor(P.getX(i)/cell),Math.floor(P.getY(i)/cell),Math.floor(P.getZ(i)/cell));(grid.get(g2)||grid.set(g2,[]).get(g2)).push(i)}
      sleeveS=new Float32Array(n);
      for(let i=0;i<n;i++){ if(!isSl[i]) continue;
        const x=P.getX(i),y=P.getY(i),z=P.getZ(i),cx=Math.floor(x/cell),cy=Math.floor(y/cell),cz=Math.floor(z/cell); let best=1;
        for(let dx=-4;dx<=4;dx++)for(let dy=-4;dy<=4;dy++)for(let dz=-4;dz<=4;dz++){const L2=grid.get(kk(cx+dx,cy+dy,cz+dz));if(L2)for(const j of L2){const dd=Math.hypot(P.getX(j)-x,P.getY(j)-y,P.getZ(j)-z);if(dd<best)best=dd}}
        sleeveS[i]=sm(0.0,0.35,best);
      }
    }
    for(let i=0;i<n;i++){
      const x=P.getX(i), y=P.getY(i), sx=x>=0?1:-1, base=sx>0?1:4;
      const px=x-0.5*sx, py=y, t=px*d.x*sx+py*d.y, rx=px-d.x*sx*t, ry=py-d.y*t, rad=Math.hypot(rx,ry,P.getZ(i)*0.6);
      let s= isCuff?1 : sleeveS? sleeveS[i] : 0;
      let wu=0,wf=0,wh=0;
      if(t<UPg){const q=Math.pow(Math.max(0,t)/UPg,1.6);wf=q;wu=1-q}else{const q=Math.min(1,Math.pow((t-UPg)/FOg,1.6));wh=q;wf=1-q}
      // dół kurtki (tylko tułów) na kości Hem: kołysze się przy obrocie i ruchu
      const hw=(1-s)*sm(-HEM_PIVOT+.05,-1.5,y);
      if(s<.5){ si.set([0,7,base,base+1],i*4); sw.set([1-s-hw,hw,s*wu,s*(wf+wh)],i*4); }
      else { si.set([0,base,base+1,base+2],i*4); sw.set([1-s,s*wu,s*wf,s*wh],i*4); }
    }
    geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(si,4));
    geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(sw,4));
    const mat=m.material.clone(); mat.side={front:THREE.FrontSide,back:THREE.BackSide}[new URLSearchParams(location.search).get('side')]??THREE.DoubleSide;
    if(mat.color && !mat.map && mat.color.r>.9 && mat.color.g>.9){ mat.color.set(j.rib||'#0e080b'); mat.roughness=1; mat.metalness=0; mat.envMapIntensity=0; }
    if(j.normal && /Kurtka|Patka/i.test(m.name)){ mat.normalMap=await normalTex(j.normal); mat.normalScale=new THREE.Vector2(1.4,1.4); }
    mat.side=THREE.FrontSide; mat.envMapIntensity=.85; mat.needsUpdate=true;
    const s2=new THREE.SkinnedMesh(geo,mat); s2.name=m.name; s2.frustumCulled=false; s2.castShadow=true; s2.receiveShadow=true;
    root.add(s2); s2.updateMatrixWorld(true); s2.bind(skel,s2.matrixWorld);
  }
  skel.calculateInverses();
  addBodyOccluder(root,b,UPg,FOg);
  root.userData={bones:b,j,UP:UPg,FORE:FOg,fit:j.fit||1.05};
  return root;
}

/* ---------- Stan ---------- */
const st = {i:0, facing:'user', mirror:true, mode:null, dbg:false};
let current=null; const cache={};
async function getJacket(i){
  const j=JACKETS[i];
  if(cache[j.id]) return cache[j.id];
  if(j.tex && !j.img){ try{ const b=await (await fetch(j.tex)).blob(); j.img=await createImageBitmap(b);}catch{} }
  const o = j.glb ? await loadGlb(j) : buildJacket(j);
  return cache[j.id]=o;
}
async function select(i, scroll){
  st.i=(i+JACKETS.length)%JACKETS.length;
  const J0=JACKETS[st.i]; $('name').textContent=J0.name;
  $('meta').textContent=`${String(st.i+1).padStart(2,'0')} / ${String(JACKETS.length).padStart(2,'0')} · ${J0.note||''}`;
  [...$('rail').children].forEach((b,k)=>b.setAttribute('aria-pressed',k===st.i));
  if(scroll) $('rail').children[st.i].scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});
  const o=await getJacket(st.i);
  if(current) scene.remove(current); current=o; scene.add(o); o.visible=false;
  photoDraw?.();
}
function rail(){
  // miniaturki: thumbs/<id>.png (renderowane z tych samych modeli); bez pliku zostaje kolor
  $('rail').innerHTML=JACKETS.map((j,k)=>`<button class="it" data-k="${k}" aria-label="${j.name}" style="--c:${j.base}"><img src="thumbs/${j.id}.png" alt="" onerror="this.remove()"></button>`).join('');
}
// przewijanie karuzeli = zmiana modelu, jak w filtrach
let railT=0;
$('rail').addEventListener('scroll',()=>{clearTimeout(railT);railT=setTimeout(()=>{const r=$('rail'),c=r.scrollLeft+r.clientWidth/2;let best=0,bd=1e9;[...r.children].forEach((b,k)=>{const d=Math.abs(b.offsetLeft+b.offsetWidth/2-c);if(d<bd){bd=d;best=k}});if(best!==st.i)select(best)},90)});
$('rail').onclick=e=>{const b=e.target.closest('.it');if(b)select(+b.dataset.k,true)};

/* ---------- Śledzenie ---------- */
let lm=null, mode=null, lmP=null;
function tracker(){ return lmP || (lmP = makeTracker().catch(e=>{lmP=null;throw e})); }
async function makeTracker(){
  const {PoseLandmarker}=await import('./mp/vision_bundle.mjs');
  const base=new URL('./mp/',location.href).href;
  const fs={wasmLoaderPath:base+'wasm/vision_wasm_internal.js',wasmBinaryPath:base+'wasm/vision_wasm_internal.wasm'};
  let buf;
  try{ const r=await fetch(base+'pose_landmarker_lite.task'); if(!r.ok) throw 0; buf=new Uint8Array(await r.arrayBuffer()); }
  catch{ // wersja w artefakcie Claude: model zapisany jako base64
    const t=(await (await fetch(base+'pose_model.b64.txt')).text()).trim(); const bin=atob(t); buf=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i); }
  const mk=d=>PoseLandmarker.createFromOptions(fs,{baseOptions:{modelAssetBuffer:buf,delegate:d},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.5,minTrackingConfidence:.5});
  const want=new URLSearchParams(location.search).has('cpu')?'CPU':'GPU';
  try{lm=await mk(want)}catch{lm=await mk('CPU')}
  mode='VIDEO'; return lm;
}
async function runMode(m){if(mode!==m){await lm.setOptions({runningMode:m});mode=m}}

/* ---------- Filtr One Euro (płynność bez opóźnienia) ---------- */
class OneEuro{constructor(mc=1.2,beta=.02,dc=1){this.mc=mc;this.b=beta;this.dc=dc;this.x=null;this.dx=0;this.t=0}
  a(c,dt){const r=2*Math.PI*c*dt;return r/(r+1)}
  f(x,t){if(this.x===null){this.x=x;this.t=t;return x}const dt=Math.max(1e-3,(t-this.t)/1000);this.t=t;const dx=(x-this.x)/dt;this.dx+=this.a(this.dc,dt)*(dx-this.dx);const c=this.mc+this.b*Math.abs(this.dx);this.x+=this.a(c,dt)*(x-this.x);return this.x}}
const filt={}; const F=(k,v,t)=>(filt[k]||(filt[k]=new OneEuro())).f(v,t);
function resetFilt(){for(const k in filt)delete filt[k]; resetSmooth?.()}

/* ---------- Dopasowanie szkieletu do ciała ---------- */
const IDX={no:0,lea:7,rea:8,ls:11,rs:12,le:13,re:14,lw:15,rw:16,lp:17,rp:18,li:19,ri:20,lh:23,rh:24};
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const ZK=.5, YAW=.7, SH_TORSO=.71, HEM=1.57;
let awayN=0;
const m3=new THREE.Matrix3(), qInv=new THREE.Quaternion(), tmpQ=new THREE.Quaternion(), DOWN=V(0,-1,0);
function fitBox(iw,ih,contain){const W=innerWidth,H=innerHeight,s=contain?Math.min(W/iw,H/ih):Math.max(W/iw,H/ih);return {s,dx:(W-iw*s)/2,dy:(H-ih*s)/2}}

// stan wygładzania i fizyki dołu kurtki
const sm8={q:new THREE.Quaternion(), p:new THREE.Vector3(), s:new THREE.Vector3(), ok:false, yaw:0, lastT:0};
const hem={tw:0,vtw:0,sx:0,vsx:0,sz:0,vsz:0, py:null, px:null, pp:new THREE.Vector3()};
function resetSmooth(){ sm8.ok=false; hem.tw=hem.vtw=hem.sx=hem.vsx=hem.sz=hem.vsz=0; hem.py=null; }
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a));

function pose(res, iw, ih, contain, t){
  const p=res?.landmarks?.[0], w=res?.worldLandmarks?.[0];
  if(!p||!w||(p[11].visibility??1)<.5||(p[12].visibility??1)<.5) return false;
  const f=fitBox(iw,ih,contain), mir=st.mirror;
  // 2D w pikselach ekranu (y w górę), głębokość z world landmarks (stłumiona, bo bywa przesadzona)
  const sx=x=>mir? innerWidth-(f.dx+x*iw*f.s) : f.dx+x*iw*f.s, sy=y=>-(f.dy+y*ih*f.s);
  const ws=Math.hypot(w[11].x-w[12].x, w[11].y-w[12].y)||.3, ps=Math.hypot((p[11].x-p[12].x)*iw*f.s,(p[11].y-p[12].y)*ih*f.s);
  const ppm=ps/ws;
  const J={};
  for(const k in IDX){const i=IDX[k];J[k]=V(F(k+'x',sx(p[i].x),t),F(k+'y',sy(p[i].y),t),F(k+'z',-w[i].z*ppm*ZK,t));J[k].v=p[i].visibility??1}
  // strona kurtki +x = prawa strona ekranu, gdy osoba stoi przodem
  const A={sh:J.rs,el:J.re,wr:J.rw,hp:J.rh,ha:[J.rw,J.ri,J.rp]}, B={sh:J.ls,el:J.le,wr:J.lw,hp:J.lh,ha:[J.lw,J.li,J.lp]};
  const R = mir? A : B, L = mir? B : A;
  awayN = (J.no.v<.3) ? awayN+1 : 0; const away=awayN>8;
  const S=R.sh.clone().add(L.sh).multiplyScalar(.5);
  const hipsOk=R.hp.v>.4&&L.hp.v>.4;
  const H=R.hp.clone().add(L.hp).multiplyScalar(.5), torso=Math.hypot(S.x-H.x,S.y-H.y);
  const d=R.sh.clone().sub(L.sh), w2=Math.hypot(d.x,d.y), w3=d.length();
  // oś pionowa tułowia z bioder (tylko w płaszczyźnie ekranu)
  let yA = hipsOk ? V(S.x-H.x,S.y-H.y,0).normalize() : V(-d.y,d.x,0).normalize();
  if(yA.y<0) yA.negate();
  const xP=V(yA.y,-yA.x,0); // w prawo, prostopadle do tułowia
  // obrót tułowia: wielkość z zawężenia barków względem tułowia, znak z głębi; przód/tył z kolejności barków
  const along=d.x*xP.x+d.y*xP.y;
  let yaw;
  if(hipsOk){ const c=Math.min(1,Math.abs(along)/(torso*SH_TORSO)); yaw=Math.atan2(Math.sign(d.z||1e-6)*Math.sqrt(1-c*c), Math.sign(along||1)*c); }
  else yaw=Math.atan2(d.z, along);
  if(!away){ yaw=Math.max(-1.35,Math.min(1.35, Math.abs(yaw)>Math.PI/2 ? Math.sign(yaw)*(Math.PI-Math.abs(yaw)) : yaw)); } // twarz widać: kurtka przodem
  // wygładzenie kąta (bez skoków przez ±180°)
  if(!sm8.ok) sm8.yaw=yaw; const dt=!sm8.ok?.1:Math.min(.1,Math.max(.001,(t-sm8.lastT)/1000)); sm8.lastT=t;
  const dyaw=wrapA(yaw-sm8.yaw); sm8.yaw=wrapA(sm8.yaw+dyaw*Math.min(1,dt*14));
  const xA=xP.clone().multiplyScalar(Math.cos(sm8.yaw)).add(V(0,0,Math.sin(sm8.yaw))).normalize();
  const zA=xA.clone().cross(yA).normalize();
  const m=new THREE.Matrix4().makeBasis(xA,yA,zA);
  const o=current, b=o.userData.bones;
  // skala z długości tułowia, bo szerokość barków maleje przy obrocie
  const width = hipsOk ? Math.max(torso*SH_TORSO, w2) : w3;
  const k=o.userData.fit||1.12, s0=width*k;
  const sY = hipsOk ? Math.min(1.15,Math.max(.82,(torso+.1*width)/(HEM*s0))) : 1;
  const tq=new THREE.Quaternion().setFromRotationMatrix(m), ts=V(s0,s0*sY,s0);
  if(!sm8.ok){ sm8.q.copy(tq); sm8.p.copy(S); sm8.s.copy(ts); sm8.ok=true; }
  const a=Math.min(1,dt*22); sm8.q.slerp(tq,a); sm8.p.lerp(S,Math.min(1,dt*28)); sm8.s.lerp(ts,Math.min(1,dt*10));
  o.position.copy(sm8.p); o.quaternion.copy(sm8.q); o.scale.copy(sm8.s);
  o.updateMatrixWorld(true);
  // fizyka dołu: sprężyna reaguje na obrót i przesunięcie tułowia, dół zostaje pionowo przy przechyle
  if(b.hem){
    const roll=Math.atan2(-yA.x,yA.y), vel=hem.py===null?0:(sm8.p.x-hem.px)/(s0*dt), dYaw=hem.py===null?0:wrapA(sm8.yaw-hem.py)/dt;
    hem.py=sm8.yaw; hem.px=sm8.p.x;
    const K=55, C=7;
    hem.vtw+=(-K*hem.tw-C*hem.vtw-dYaw*2.2)*dt; hem.tw+=hem.vtw*dt;
    hem.vsz+=(-K*(hem.sz-(-roll*.55))-C*hem.vsz+vel*1.6)*dt; hem.sz+=hem.vsz*dt;
    hem.vsx+=(-K*hem.sx-C*hem.vsx)*dt; hem.sx+=hem.vsx*dt;
    const cl=(v,m2)=>Math.max(-m2,Math.min(m2,v)); hem.tw=cl(hem.tw,.35); hem.sz=cl(hem.sz,.25);
    b.hem.rotation.set(hem.sx,hem.tw,hem.sz); b.hem.updateMatrixWorld(true);
  }
  const aim=(bone,from,to)=>{
    if(!bone) return;
    const dir=to.clone().sub(from); if(dir.lengthSq()<1) return; dir.normalize();
    m3.setFromMatrix4(bone.parent.matrixWorld).invert(); dir.applyMatrix3(m3).normalize();
    tmpQ.setFromUnitVectors(DOWN,dir); bone.quaternion.slerp(tmpQ,Math.min(1,dt*20)); bone.updateMatrixWorld(true);
  };
  for(const [side,src] of [[b.R,R],[b.L,L]]){
    const el = src.el.v>.3? src.el : src.sh.clone().add(V(0,-width*.6,0));
    const wr = src.wr.v>.3? src.wr : el.clone().add(V(0,-width*.55,0));
    const sc=o.scale.x, cl=v=>Math.min(1.4,Math.max(.8,v)), U0=o.userData.UP||UP, F0=o.userData.FORE||FORE;
    if(side.fo&&side.hand){ side.fo.position.y=-U0*cl(el.distanceTo(src.sh)/(sc*U0)); side.hand.position.y=-F0*cl(wr.distanceTo(el)/(sc*F0)); }
    aim(side.up,src.sh,el); aim(side.fo,el,wr);
  }
  // dłonie przed kurtką
  const s1=o.scale.x;
  for(const [oc,src] of [[occ.handR,R],[occ.handL,L]]){
    const ok=src.ha[0].v>.5; oc.visible=ok; if(!ok) continue;
    const c=src.ha[0].clone().add(src.ha[1]).add(src.ha[2]).multiplyScalar(1/3); c.z=Math.max(src.ha[0].z,c.z);
    oc.position.copy(c); oc.scale.setScalar(Math.max(.1*s1, src.ha[1].distanceTo(src.ha[0])*.9));
  }
  // głowa i szyja przed tylną częścią kołnierza; dostają cień kołnierza
  const nk0=S.clone().addScaledVector(yA,.04*s1).addScaledVector(zA,-.02*s1);
  const head=J.no.v>.3 ? V((J.lea.x+J.rea.x)/2*.5+J.no.x*.5,(J.lea.y+J.rea.y)/2*.5+J.no.y*.5,(J.lea.z+J.rea.z)/2) : S.clone().addScaledVector(yA,.75*s1);
  const nk1=head.clone(); nk1.z=nk0.z+(head.z-S.z)*.5;
  occ.neck.position.copy(nk0).add(nk1).multiplyScalar(.5);
  occ.neck.quaternion.setFromUnitVectors(V(0,1,0),nk1.clone().sub(nk0).normalize());
  occ.neck.scale.set(.17*s1, Math.max(1,nk1.distanceTo(nk0)), .17*s1);
  occ.head.position.copy(head); occ.head.scale.setScalar(.31*s1);
  occ.neck.visible=occ.head.visible=true;
  for(const k2 of ['neck','head']){ shCatch[k2].position.copy(occ[k2].position); shCatch[k2].quaternion.copy(occ[k2].quaternion); shCatch[k2].scale.copy(occ[k2].scale); shCatch[k2].visible=true; }
  // światło kluczowe i kamera cienia wokół kurtki
  key.target.position.copy(sm8.p); key.position.copy(sm8.p).addScaledVector(KEYDIR,3*s1);
  const sc2=key.shadow.camera, e=2.1*s1; sc2.left=-e; sc2.right=e; sc2.top=e; sc2.bottom=-e; sc2.near=.1; sc2.far=6*s1; sc2.updateProjectionMatrix();
  key.shadow.normalBias=.012*s1;
  o.visible=true;
  if(st.dbg) drawDbg(J);
  return true;
}
let dbgLines=null;
function drawDbg(J){
  if(!dbgLines){dbgLines=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xed1f24,depthTest:false}));dbgLines.renderOrder=9;scene.add(dbgLines)}
  const pairs=[['ls','rs'],['ls','le'],['le','lw'],['rs','re'],['re','rw'],['ls','lh'],['rs','rh'],['lh','rh']],a=[];
  for(const [x,y] of pairs)a.push(J[x].x,J[x].y,500,J[y].x,J[y].y,500);
  dbgLines.geometry.setAttribute('position',new THREE.Float32BufferAttribute(a,3)); dbgLines.visible=true;
}

/* ---------- Pętla ---------- */
function resize(){renderer.setSize(innerWidth,innerHeight,false);cam.left=0;cam.right=innerWidth;cam.top=0;cam.bottom=-innerHeight;cam.updateProjectionMatrix()}
addEventListener('resize',resize); resize();
let stream=null, raf=0, lastT=-1, frames=0, fpsT=0, lost=0;
let lastVT=-1, lastRes=null;
function loop(){
  raf=requestAnimationFrame(loop);
  if(vid.readyState<2) return;
  let t=performance.now(); if(t<=lastT) t=lastT+1; lastT=t;
  // śledzenie tylko na nowej klatce kamery; rysowanie co odświeżenie ekranu (płynność między klatkami)
  if(vid.currentTime!==lastVT){ lastVT=vid.currentTime; lastRes=lm.detectForVideo(vid,t); senseLight(vid); senseEnv(vid); }
  const res=lastRes;
  if(dbgLines) dbgLines.visible=false;
  const ok=current && pose(res,vid.videoWidth,vid.videoHeight,false,t);
  if(!ok){ if(current) current.visible=false; if(++lost>20){ resetFilt(); hint('Cofnij się, by kamera widziała ramiona i biodra'); } }
  else { lost=0; hint(''); }
  renderer.render(scene,cam);
  frames++; if(t-fpsT>1000){ if(st.dbg){$('fps').hidden=false;$('fps').textContent=frames+' kl./s'} frames=0; fpsT=t; }
}
function hint(s){$('hint').hidden=!s; if(s)$('hint').textContent=s}
function msg(s,small){$('msg').hidden=!s; if(s)$('msg').innerHTML=s+(small?`<small>${small}</small>`:'')}

async function start(facing){
  $('gate').hidden=true; st.mode='live'; st.facing=facing||st.facing; removePic();
  msg('Uruchamiam kamerę');
  stop();
  try{ stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:st.facing},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}},audio:false}); }
  catch(e){ msg('Brak dostępu do kamery','Zezwól na kamerę w ustawieniach przeglądarki albo użyj zdjęcia.'); $('gate').hidden=false; return; }
  vid.srcObject=stream; await vid.play().catch(()=>{});
  const fm=stream.getVideoTracks()[0].getSettings?.().facingMode;
  st.mirror = fm ? fm==='user' : st.facing==='user'; vid.classList.toggle('mirror',st.mirror);
  msg('Przygotowuję śledzenie ciała','Pierwsze uruchomienie pobiera około 15 MB.');
  await tracker(); await runMode('VIDEO'); resetFilt(); msg('');
  loop();
}
function stop(){cancelAnimationFrame(raf);if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}

/* ---------- Zdjęcie ---------- */
let pic=null;
function removePic(){if(pic){pic.remove();pic=null}}
async function photo(file){
  stop(); $('gate').hidden=true; st.mode='photo'; st.mirror=false; vid.classList.remove('mirror');
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>null); if(!bmp){msg('Nie udało się otworzyć zdjęcia');return}
  removePic(); pic=document.createElement('canvas'); pic.width=bmp.width; pic.height=bmp.height; pic.getContext('2d').drawImage(bmp,0,0);
  Object.assign(pic.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',background:'#000'}); $('stage').insertBefore(pic,gl);
  msg('Przygotowuję śledzenie ciała'); await tracker(); await runMode('IMAGE'); msg('');
  const res=lm.detect(bmp); resetFilt(); lightN=0; senseLight(bmp); envN=0; senseEnv(bmp);
  const draw=()=>{ if(st.mode!=='photo')return; if(dbgLines)dbgLines.visible=false; resetFilt(); const ok=current&&pose(res,bmp.width,bmp.height,true,performance.now()); if(!ok){current&&(current.visible=false);hint('Nie widzę sylwetki na zdjęciu')} else hint(''); renderer.render(scene,cam); };
  photoDraw=draw; draw();
}
let photoDraw=null;

/* ---------- Zapis zdjęcia ---------- */
async function snap(){
  const c=document.createElement('canvas'); c.width=gl.width; c.height=gl.height; const x=c.getContext('2d');
  const src = st.mode==='photo'? pic : vid; const iw=src.videoWidth||src.width, ih=src.videoHeight||src.height;
  const s=st.mode==='photo'? Math.min(c.width/iw,c.height/ih) : Math.max(c.width/iw,c.height/ih);
  x.fillStyle='#000'; x.fillRect(0,0,c.width,c.height);
  x.save(); if(st.mirror){x.translate(c.width,0);x.scale(-1,1)} x.drawImage(src,(c.width-iw*s)/2,(c.height-ih*s)/2,iw*s,ih*s); x.restore();
  x.drawImage(gl,0,0);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92)); const file=new File([blob],'stay-in-flow.jpg',{type:'image/jpeg'});
  if(navigator.canShare?.({files:[file]})){ try{await navigator.share({files:[file]});return}catch{} }
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='stay-in-flow.jpg'; a.click();
}

/* ---------- Miniaturki (tryb ?thumbs, do przygotowania plików) ---------- */
async function makeThumbs(){
  const W=320; renderer.setPixelRatio(1); renderer.setSize(W,W,false); cam.left=0;cam.right=W;cam.top=0;cam.bottom=-W;cam.updateProjectionMatrix();
  hemi.intensity=1.9; key.intensity=1.9;
  const out={};
  for(let k=0;k<JACKETS.length;k++){
    const o=await getJacket(k); scene.add(o); o.visible=true;
    const sc=W*.28; o.scale.setScalar(sc); o.quaternion.identity(); o.position.set(W/2,-(W-2.07*sc)/2-.43*sc,0);
    o.rotation.y=-.18; o.updateMatrixWorld(true);
    key.target.position.copy(o.position); key.position.copy(o.position).addScaledVector(KEYDIR,3*sc); const c2=key.shadow.camera; c2.left=c2.bottom=-2.1*sc; c2.right=c2.top=2.1*sc; c2.near=.1; c2.far=6*sc; c2.updateProjectionMatrix(); key.shadow.normalBias=.012*sc;
    renderer.setClearColor(0,0); renderer.render(scene,cam); out[JACKETS[k].id]=gl.toDataURL('image/png'); scene.remove(o);
  }
  window.__thumbs=out;
}

/* ---------- Przyciski ---------- */
$('goFront').onclick=()=>start('user');
$('goBack').onclick=()=>start('environment');
$('flip').onclick=()=>{ if(st.mode==='photo'){$('photo').click();return} start(st.facing==='user'?'environment':'user'); };
$('skel').onclick=e=>{st.dbg=!st.dbg;e.currentTarget.setAttribute('aria-pressed',st.dbg);$('fps').hidden=!st.dbg;photoDraw?.()};
$('photo').onchange=e=>{const f=e.target.files[0];if(f)photo(f);e.target.value=''};
$('shot').onclick=snap;
addEventListener('keydown',e=>{if(e.key==='ArrowRight')select(st.i+1,true);else if(e.key==='ArrowLeft')select(st.i-1,true);else if(e.key===' '){e.preventDefault();snap()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&st.mode==='live'){stop();$('gate').hidden=false}});

if(new URLSearchParams(location.search).has('thumbs')){ await makeThumbs(); throw 'thumbs'; }
rail(); await select(0);

tracker().catch(()=>{});
