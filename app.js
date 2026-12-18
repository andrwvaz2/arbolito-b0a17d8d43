import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
// ?hoy=YYYY-MM-DD only moves the client-side gate for testing; Firestore rules are the real lock.
const OPEN_DATE = new Date(2026, 11, 24);
const NOW = () => (qs.get('hoy') ? new Date(qs.get('hoy') + 'T12:00:00') : new Date());
const isOpen = () => NOW() >= OPEN_DATE;

const COLORES = { rojo: '#c8323a', dorado: '#e0b030', azul: '#2e6fd6', morado: '#8e44ad', rosa: '#e86a9a', plata: '#dfe3ea' };
const RIBBON = { rojo: '#f2d36b', dorado: '#c8323a', azul: '#f2d36b', morado: '#f2d36b', rosa: '#ffffff', plata: '#c8323a' };

/* ---------- greeting ---------- */
const para = (qs.get('para') || '').trim().slice(0, 40);
if (para) { $('saludo').textContent = `¡Feliz Navidad, ${para}! 🎄`; $('saludo').hidden = false; }

/* ---------- data layer: Firebase or demo ---------- */
async function loadConfig() {
  try {
    const m = await import('./config.js');
    const c = m.default || m.firebaseConfig || m.config || window.FIREBASE_CONFIG || window.firebaseConfig;
    return c && c.apiKey && c.projectId ? c : null;
  } catch { return null; } // missing/empty config.js -> demo
}

async function makeStore() {
  const cfg = await loadConfig();
  if (!cfg) return demoStore();
  const V = '10.14.1';
  const [{ initializeApp }, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const db = fs.getFirestore(initializeApp(cfg));
  const ms = (f) => (f && f.toMillis ? f.toMillis() : Infinity); // pending serverTimestamp -> last
  return {
    demo: false,
    subscribe(cb, onErr) {
      fs.onSnapshot(fs.collection(db, 'regalos'), (s) => {
        cb(s.docs.map((d) => ({ id: d.id, nombre: d.data().nombre, color: d.data().color, t: ms(d.data().fecha) }))
          .sort((a, b) => a.t - b.t));
      }, onErr);
    },
    async add({ nombre, color, texto, foto }) {
      const ref = fs.doc(fs.collection(db, 'regalos')); // same id in both collections
      const b = fs.writeBatch(db);
      b.set(ref, { nombre, color, fecha: fs.serverTimestamp() });
      b.set(fs.doc(db, 'mensajes', ref.id), foto ? { texto, foto } : { texto });
      await b.commit();
    },
    async texto(id) {
      try {
        const s = await fs.getDoc(fs.doc(db, 'mensajes', id));
        return s.exists() ? { texto: s.data().texto, foto: s.data().foto } : {};
      } catch (e) {
        if (e.code === 'permission-denied') throw 'locked';
        throw e;
      }
    },
  };
}

function demoStore() {
  let list = [
    ['Abuela Lupe', 'rojo', 'Que Dios bendiga a toda la familia. Los quiero mucho. 💕'],
    ['Tío Beto', 'azul', '¡Feliz Navidad! Este año sí llevo el ponche.'],
    ['Sofi', 'rosa', 'Gracias por ser la mejor familia del mundo.'],
    ['Papá', 'dorado', 'Orgulloso de cada uno de ustedes. ¡Salud!'],
    ['Mamá', 'morado', 'Mi mejor regalo es verlos a todos juntos en la mesa.'],
  ].map(([nombre, color, texto], i) => ({ id: 'demo' + i, nombre, color, texto, t: i }));
  let cb;
  return {
    demo: true,
    subscribe(f) { cb = f; f(list); },
    async add(g) { list = [...list, { ...g, id: 'demo' + list.length, t: list.length }]; cb(list); },
    async texto(id) { const g = list.find((x) => x.id === id); return { texto: g.texto, foto: g.foto }; },
  };
}

/* ---------- audio: musica.mp3 on loop, starts on first tap ---------- */
let muted = localStorage.getItem('mute') === '1';
const music = new Audio('musica.mp3');
music.loop = true; music.volume = .5; music.muted = muted;
music.preload = 'auto';
// Android Chrome does not count a touch `pointerdown` as a user gesture (pointerup/touchend/click do),
// so listen to all of them and keep retrying until the 'playing' event actually fires.
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
const startAudio = () => { if (music.paused) music.play().catch(() => {}); };
GESTURES.forEach((e) => addEventListener(e, startAudio, true));
music.addEventListener('playing', () => GESTURES.forEach((e) => removeEventListener(e, startAudio, true)), { once: true });
let wasPlaying = false; // pause in background; resume only if it was really playing before
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { wasPlaying = !music.paused; music.pause(); }
  else if (wasPlaying) { wasPlaying = false; music.play().catch(() => {}); }
});
const muteBtn = $('mute');
function paintMute() {
  muteBtn.textContent = muted ? '🔕' : '🔔';
  muteBtn.setAttribute('aria-label', muted ? 'Activar música' : 'Silenciar música');
}
paintMute();
muteBtn.onclick = () => {
  muted = !muted;
  localStorage.setItem('mute', muted ? '1' : '0');
  music.muted = muted;
  paintMute();
};

/* ---------- scene ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch {
  document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;top:40%;width:100%;text-align:center">Tu navegador no puede mostrar el arbolito en 3D 😢</p>');
  throw new Error('no webgl');
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, .1, 60);
camera.position.set(0, 5, innerWidth < innerHeight ? 15.5 : 11);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, minDistance: 4, maxDistance: 20, maxPolarAngle: Math.PI / 2 - .05, minPolarAngle: .2, autoRotate: true, autoRotateSpeed: .6 });
controls.target.set(0, 2.6, 0);
controls.addEventListener('start', () => { controls.autoRotate = false; $('hint').style.opacity = 0; });

scene.add(new THREE.HemisphereLight(0xfff0d8, 0x1b3a28, 1.1));
const sun = new THREE.DirectionalLight(0xffe2b0, 1.2);
sun.position.set(4, 8, 6);
scene.add(sun);
const starLight = new THREE.PointLight(0xffd36a, 12, 9);
starLight.position.set(0, 5.6, 0);
scene.add(starLight);

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(.4, '#fffa'); r.addColorStop(1, '#fff0');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const dot = dotTexture();

// ground fades out into the background
const gc = document.createElement('canvas'); gc.width = gc.height = 64; // alphaMap reads the green channel
const gg = gc.getContext('2d'), gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
gr.addColorStop(0, '#fff'); gr.addColorStop(.55, '#ddd'); gr.addColorStop(1, '#000');
gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64);
const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: 0xdfe9e2, alphaMap: new THREE.CanvasTexture(gc), transparent: true }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const tree = new THREE.Group();
scene.add(tree);
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.35, .45, 1.2, 12), new THREE.MeshLambertMaterial({ color: 0x6b4226 }));
trunk.position.y = .6;
tree.add(trunk);
const LAYERS = [[2.4, 2.0, 1.9], [1.9, 1.8, 2.9], [1.45, 1.6, 3.9], [1.0, 1.4, 4.7]]; // radius, height, center y
const leaf = new THREE.MeshLambertMaterial({ color: 0x1f7a3d, flatShading: true });
LAYERS.forEach(([r, h, y]) => {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 20), leaf);
  m.position.y = y; tree.add(m);
});

// star
const sh = new THREE.Shape();
for (let i = 0; i < 10; i++) {
  const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .17 : .4;
  sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
}
const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .12, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: 0xffd84a }));
star.position.set(0, 5.75, -.06);
const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xffd36a, blending: THREE.AdditiveBlending, depthWrite: false }));
glow.scale.setScalar(2.2); glow.position.set(0, 5.75, 0);
tree.add(star, glow);

// seeded rng so the tree looks the same every visit
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ornaments
const orn = [0xd62839, 0xf5c542, 0x3a86ff, 0xc77dff, 0xf8f8f8, 0xff8c42];
const ornGeo = new THREE.SphereGeometry(1, 10, 8);
const ornMats = orn.map((c) => new THREE.MeshPhongMaterial({ color: c, shininess: 90, specular: 0xffffff }));
for (let i = 0; i < 64; i++) {
  const [R, H, Y] = LAYERS[rnd() * 4 | 0];
  const t = .25 + rnd() * .7, a = rnd() * 6.283, rr = R * t + .05;
  const m = new THREE.Mesh(ornGeo, ornMats[i % orn.length]);
  m.scale.setScalar(.09 + rnd() * .05);
  m.position.set(Math.cos(a) * rr, Y + H / 2 - t * H, Math.sin(a) * rr);
  tree.add(m);
}

// family photo: golden frame hanging by a V-string from a branch on the front rim of layer 3
const FW = .85, FH = 1.13, FB = .07, STR = .35; // portrait: the photo is 1200x1610 after EXIF rotation
const photo = new THREE.Group();
photo.position.set(0, 3.0, 2.25); // in front of the lowest rim, clear of foliage and lights
const gold = new THREE.MeshPhongMaterial({ color: 0xe0b030, shininess: 120, specular: 0xfff0a0 });
const fy = -STR - (FH + 2 * FB) / 2;
const frameMesh = new THREE.Mesh(boxGeoUnit(), gold);
frameMesh.scale.set(FW + 2 * FB, FH + 2 * FB, .05); frameMesh.position.y = fy;
// <img> honours EXIF rotation (WebGL upload may not); the canvas also shrinks it for phones
const pc = document.createElement('canvas'); pc.width = 480; pc.height = 640;
const tex = new THREE.CanvasTexture(pc);
tex.colorSpace = THREE.SRGBColorSpace;
const img = new Image();
img.onload = () => { pc.getContext('2d').drawImage(img, 0, 0, 480, 640); tex.needsUpdate = true; };
img.src = 'foto-familia.jpg';
const pic = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), new THREE.MeshBasicMaterial({ map: tex }));
pic.position.set(0, fy, .026);
const hit = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.6), new THREE.MeshBasicMaterial({ visible: false })); // bigger tap target
hit.position.set(0, fy - .1, .05);
photo.add(frameMesh, pic, hit);
[-1, 1].forEach((sx) => {
  const dx = sx * (FW / 2 - .04), L = Math.hypot(dx, STR);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, L, 4), new THREE.MeshBasicMaterial({ color: 0xf5e6a8 }));
  str.position.set(dx / 2, -STR / 2, 0); str.rotation.z = Math.atan2(dx, STR) * -1;
  photo.add(str);
});
photo.traverse((o) => { o.userData.photo = true; });
const stub = new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, 1.35, 6), leaf); // the branch
stub.rotation.x = Math.PI / 2; stub.position.set(0, 3.0, 1.575);
const hook = new THREE.Mesh(ornGeo, gold); hook.scale.setScalar(.04); hook.position.copy(photo.position);
tree.add(stub, hook, photo);
function boxGeoUnit() { return new THREE.BoxGeometry(1, 1, 1); }

// string lights: 3 Points groups twinkling out of phase
const lightGroups = [0xff4d4d, 0xffe066, 0x66d9ff].map((col, k) => {
  const pos = [];
  for (let i = k; i < 120; i += 3) {
    const s = i / 120, a = s * 43, r = (1 - s) * 2.4 + .08;
    pos.push(Math.cos(a) * r, .9 + s * 4.4, Math.sin(a) * r);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: .32, map: dot, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  tree.add(p);
  return p;
});

// snow
const N = 600, snowPos = new Float32Array(N * 3), snowV = new Float32Array(N);
for (let i = 0; i < N; i++) {
  snowPos.set([(rnd() - .5) * 20, rnd() * 11, (rnd() - .5) * 20], i * 3);
  snowV[i] = .4 + rnd() * .6;
}
const snowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
scene.add(new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: .14, map: dot, transparent: true, depthWrite: false })));

/* ---------- gifts ---------- */
const gifts = new Map(); // id -> group
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const matCache = {};
const mat = (hex) => (matCache[hex] ||= new THREE.MeshLambertMaterial({ color: hex }));

function buildGift(g, i) {
  const col = COLORES[g.color] ? g.color : 'rojo';
  const size = .5 + (i * 37 % 10) / 40, h = size * .8;
  const grp = new THREE.Group();
  const add = (parent, sx, sy, sz, x, y, z, hex) => {
    const m = new THREE.Mesh(boxGeo, mat(hex)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m;
  };
  const rb = RIBBON[col], w = size * .16;
  add(grp, size, h, size, 0, h / 2, 0, COLORES[col]);
  add(grp, w, h + .01, size + .01, 0, h / 2, 0, rb);
  add(grp, size + .01, h + .01, w, 0, h / 2, 0, rb);
  const lid = new THREE.Group(); // pivots at the back-top edge so it can swing open
  lid.position.set(0, h, -size / 2);
  const lh = size * .22;
  add(lid, size * 1.06, lh, size * 1.06, 0, lh / 2, size / 2, COLORES[col]);
  add(lid, w, lh + .01, size * 1.07, 0, lh / 2, size / 2, rb);
  add(lid, size * 1.07, lh + .01, w, 0, lh / 2, size / 2, rb);
  [-1, 1].forEach((s) => { // bow
    const b = add(lid, size * .22, size * .12, size * .1, s * size * .12, lh + size * .05, size / 2, rb);
    b.rotation.z = -s * .6;
  });
  grp.add(lid);
  const a = i * 2.39996 + 1.2, r = 2.6 + .4 * Math.sqrt(i); // golden-angle spiral outwards from the trunk
  grp.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  grp.rotation.y = -a + (i % 3) * .3;
  grp.userData = { id: g.id, lid, size, nombre: g.nombre, texto: g.texto };
  grp.traverse((o) => { o.userData.gift = grp; });
  return grp;
}

function syncGifts(list) {
  const ids = new Set(list.map((g) => g.id));
  gifts.forEach((grp, id) => { if (!ids.has(id)) { scene.remove(grp); gifts.delete(id); } });
  list.slice(0, 80).forEach((g, i) => {
    const old = gifts.get(g.id);
    if (old) { old.userData.nombre = g.nombre; return; }
    const grp = buildGift(g, i);
    grp.scale.setScalar(.01);
    anim(500, (e) => grp.scale.setScalar(.01 + .99 * e));
    scene.add(grp); gifts.set(g.id, grp);
  });
}

/* ---------- tiny tween list ---------- */
const anims = [];
const ease = (t) => 1 - (1 - t) ** 3;
function anim(dur, fn, done) { anims.push({ t0: performance.now(), dur, fn, done }); }

/* ---------- open a gift ---------- */
let store, busy = false;
const dlg = $('regalo');
function showMsg(titulo, de, texto, foto) {
  $('r-titulo').textContent = titulo; $('r-de').textContent = de; $('r-texto').textContent = texto;
  const img = $('r-foto'); // only ever our own jpeg data URL: the doc is untrusted input
  img.hidden = !(typeof foto === 'string' && foto.startsWith('data:image/jpeg;base64,'));
  img.src = img.hidden ? '' : foto;
  dlg.showModal();
}
async function openGift(grp) {
  if (busy) return;
  const { id, nombre, lid } = grp.userData, de = `De: ${nombre}`;
  if (!isOpen()) {
    anim(350, (e) => { grp.rotation.z = Math.sin(e * Math.PI * 4) * .08 * (1 - e); }); // shake: locked
    return showMsg('🎁 Todavía no', de, 'Este regalo se abre el 24 de diciembre');
  }
  busy = true;
  try {
    const { texto, foto } = await store.texto(id);
    anim(700, (e) => { lid.rotation.x = -ease(e) * 1.9; lid.position.y = grp.userData.size * .8 + Math.sin(e * Math.PI) * .15; }, () => {
      showMsg('🎄 ¡Feliz Navidad!', de, texto || '(Sin mensaje)', foto);
    });
  } catch (e) {
    showMsg('🎁 Todavía no', de, e === 'locked' ? 'Este regalo todavía no se abre.' : 'No se pudo abrir el regalo. Intenta de nuevo.');
    busy = false;
  }
}
dlg.addEventListener('close', () => { // close the lid again
  busy = false;
  gifts.forEach(({ userData: u }) => { if (u.lid.rotation.x) anim(400, (e) => { u.lid.rotation.x *= 1 - e; }, () => { u.lid.rotation.x = 0; u.lid.position.y = u.size * .8; }); });
});

// tap vs drag
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 500) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects([photo, ...gifts.values()], true)[0];
  if (!h) return;
  if (h.object.userData.photo) $('foto').showModal(); else openGift(h.object.userData.gift);
});

/* ---------- form ---------- */
const form = $('form'), nuevo = $('nuevo');
$('colores').innerHTML = Object.entries(COLORES).map(([k, hex], i) =>
  `<label><input type="radio" name="color" value="${k}" ${i ? '' : 'checked'} aria-label="${k}"><span style="background:${hex}"></span></label>`).join('');
const fotoIn = $('foto-in'), prev = $('foto-prev');
let fotoData = '';
const FOTO_MAX = 600000; // chars of base64; the Firestore rules allow 700k, the doc stays far below 1MB
function quitarFoto() { fotoData = ''; fotoIn.value = ''; prev.hidden = true; }
async function comprimir(file) { // longest side <= 800px, JPEG q.7; shrinks further if still over the cap
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } // honours EXIF rotation
  catch { src = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
  const w = src.width, h = src.height, c = document.createElement('canvas'), x = c.getContext('2d');
  for (let scale = 1, q = .7; scale > .3; scale *= .8, q = Math.max(.4, q - .1)) {
    const k = Math.min(1, 800 / Math.max(w, h)) * scale;
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); // PNG transparency -> white, not black
    x.drawImage(src, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if (url.length <= FOTO_MAX) return url;
  }
  throw new Error('foto demasiado grande');
}
fotoIn.onchange = async () => {
  const file = fotoIn.files[0], btn = $('enviar');
  fotoData = ''; prev.hidden = true; $('f-error').textContent = '';
  if (!file) return;
  btn.disabled = true;
  try { fotoData = await comprimir(file); prev.querySelector('img').src = fotoData; prev.hidden = false; }
  catch { quitarFoto(); $('f-error').textContent = 'No se pudo usar esa foto. Prueba con otra.'; }
  btn.disabled = false;
};
$('foto-quitar').onclick = quitarFoto;
$('dejar').onclick = () => { $('f-error').textContent = ''; nuevo.showModal(); };
$('cancelar').onclick = () => nuevo.close();
$('gracias-x').onclick = () => $('gracias').close();
form.onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(form), btn = $('enviar');
  const g = { nombre: f.get('nombre').trim().slice(0, 30), texto: f.get('texto').trim().slice(0, 500), color: f.get('color') };
  if (fotoData) g.foto = fotoData;
  if (!g.nombre || !g.texto) return;
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    await store.add(g);
    nuevo.close(); form.reset(); quitarFoto();
    $('tarjeta').href = 'https://andrwvaz2.github.io/navidad-be7f8fa422/?para=' + encodeURIComponent(g.nombre);
    $('gracias').showModal();
  } catch (err) {
    console.error(err);
    $('f-error').textContent = 'No se pudo guardar el regalo. Revisa tu conexión e intenta de nuevo.';
  }
  btn.disabled = false; btn.textContent = 'Dejar regalo';
};
let toastT;
function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3000); }

/* ---------- loop ---------- */
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.position.multiplyScalar(1); // keep
  camera.fov = camera.aspect < 1 ? 60 : 45; // portrait phones need a wider view
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, .1); last = now;
  const p = snowGeo.attributes.position.array;
  for (let i = 0; i < N; i++) {
    if ((p[i * 3 + 1] -= snowV[i] * dt) < 0) p[i * 3 + 1] = 11;
    p[i * 3] += Math.sin(now / 1500 + i) * .2 * dt;
  }
  snowGeo.attributes.position.needsUpdate = true;
  lightGroups.forEach((l, k) => { l.material.opacity = .65 + .35 * Math.sin(now / 400 + k * 2.1); });
  star.rotation.y = now / 1500;
  photo.rotation.z = Math.sin(now / 1100) * .07; photo.rotation.x = Math.sin(now / 1700) * .04;
  for (let i = anims.length; i--;) {
    const a = anims[i], e = Math.min((now - a.t0) / a.dur, 1);
    a.fn(e);
    if (e === 1) { anims.splice(i, 1); a.done?.(); }
  }
  controls.update();
  renderer.render(scene, camera);
});

/* ---------- go ---------- */
store = await makeStore();
if (store.demo) $('demo').hidden = false;
store.subscribe(syncGifts, (e) => { console.error(e); toast('No se pudieron cargar los regalos.'); });
