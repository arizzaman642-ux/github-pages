/* ZELVIA 3D hero: one garment, lit in a studio, turned by scroll and by hand. */
import * as THREE from 'three';
import { loadGarment, fabric, studio, drawstrings, sheenOf, FINISHES } from 'zelvia/garment';
import { WIDTH, POLYGONS } from 'zelvia/wordmark';

const stage = document.querySelector('[data-stage]');
if (stage) start(stage).catch((err) => {
  /* the still image is already on screen and simply stays there */
  console.warn('ZELVIA hero is showing its still image:', err.message);
});

async function start(stage) {
  const view = stage.querySelector('.stage__view');
  const canvas = view.querySelector('canvas');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia('(max-width: 989px)').matches;
  const accent = new THREE.Color(stage.dataset.accent || '#5b8cff');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.75 : 2));

  const scene = new THREE.Scene();
  scene.environment = studio(renderer, accent);
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 30);
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-1.5, 2.5, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(accent, 3); rim.position.set(3, 1, -3); scene.add(rim);

  /* garment */
  const geometry = await loadGarment(stage.dataset.model);
  const first = stage.querySelector('[data-finish]');
  const look = (b) => ({ color: b?.dataset.finish || '#3f4d61', ...FINISHES[b?.dataset.fabric || 'cotton'] });
  const start0 = look(first);
  const cloth = fabric({ ...start0, sheenColor: sheenOf(start0.color) });
  const cord = new THREE.MeshPhysicalMaterial({ color: start0.color, roughness: 0.9 });
  const mesh = new THREE.Mesh(geometry, cloth);
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  mesh.position.copy(geometry.boundingBox.getCenter(new THREE.Vector3())).negate();
  const cords = drawstrings(geometry, cord); cords.position.copy(mesh.position);
  const garment = new THREE.Group(); garment.add(mesh, cords); scene.add(garment);

  /* metallic wordmark */
  const shapes = POLYGONS.map((p) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x - WIDTH / 2, y - .5))));
  const word = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shapes, { depth: .16, bevelEnabled: true, bevelSize: .014, bevelThickness: .02, bevelSegments: 3 }),
    new THREE.MeshStandardMaterial({ color: 0xc0c0c0, metalness: 1, roughness: .3, envMap: studio(renderer, accent, true) }));
  scene.add(word);

  /* dust in the light */
  const count = phone ? 90 : 240;
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => (Math.random() - .5) * [5, 3.4, 3][i % 3]), 3));
  const motes = new THREE.Points(dust, new THREE.PointsMaterial({ color: 0xdfe6ff, size: .008, transparent: true, opacity: .55, depthWrite: false }));
  scene.add(motes);

  /* each text panel names a pose; scroll blends between neighbours */
  const panels = [...stage.querySelectorAll('[data-panel]')];
  const rad = Math.PI / 180;
  let poses = [], W = 1, H = 1, tall = false, half = 1;
  const measure = () => {
    W = view.clientWidth; H = view.clientHeight; tall = W / H < 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.position.z = 4.2; camera.updateProjectionMatrix();
    half = Math.tan(camera.fov * rad / 2) * 4.2;
    const wide = half * camera.aspect;
    const base = tall ? Math.min(half * 1.1 / size.y, wide * 1.86 / size.x) : half * 1.56 / size.y;
    poses = panels.map((p) => {
      const side = p.dataset.side, zoom = base * p.dataset.zoom / 100;
      const x = tall ? 0 : side === 'hero' ? wide * .45 : side === 'left' ? wide * .34 : -wide * .34;
      const y = tall ? half * (side === 'hero' ? .35 : .36) : side === 'hero' ? -half * .1 : 0;
      return { at: p.offsetTop + p.offsetHeight / 2 - H / 2, ry: p.dataset.angle * rad, x, y, s: side === 'hero' ? zoom : Math.min(zoom, tall ? base * 1.2 : zoom) };
    });
    poses[0].at = 0;
    const depth = (4.2 + .95) / 4.2;
    word.scale.setScalar(wide * depth * 2 * .92 / WIDTH);
    word.position.z = -.95;
    word.userData.y = tall ? half * depth * .72 : half * depth * .56;
    paint = true;
  };
  let paint = true;
  new ResizeObserver(measure).observe(view); measure();

  const ease = (t) => t * t * (3 - 2 * t);
  const pose = () => {
    const y = Math.max(0, -stage.getBoundingClientRect().top);
    let i = 0; while (i < poses.length - 2 && y > poses[i + 1].at) i++;
    const a = poses[i], b = poses[i + 1] || a;
    const t = a === b ? 0 : ease(Math.min(1, Math.max(0, (y - a.at) / (b.at - a.at))));
    const mix = (k) => a[k] + (b[k] - a[k]) * t;
    return { ry: mix('ry'), x: mix('x'), y: mix('y'), s: mix('s'), out: Math.min(1, y / (H * .8)) };
  };

  /* pointer: parallax with a mouse, turn by dragging sideways */
  const hand = { x: 0, y: 0, turn: 0, spin: 0, from: null };
  const panelsBox = stage.querySelector('.stage__panels');
  panelsBox.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { hand.x = e.clientX / W - .5; hand.y = e.clientY / H - .5; }
    if (hand.from !== null) { hand.spin = (e.clientX - hand.from) * .009; hand.turn += hand.spin; hand.from = e.clientX; paint = true; }
  });
  panelsBox.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; hand.from = e.clientX; stage.classList.add('is-drag'); });
  ['pointerup', 'pointercancel'].forEach((n) => addEventListener(n, () => { hand.from = null; stage.classList.remove('is-drag'); }));

  /* finishes */
  const want = { color: cloth.color.clone(), ...FINISHES[first?.dataset.fabric || 'cotton'] };
  stage.addEventListener('click', (e) => {
    const b = e.target.closest('[data-finish]'); if (!b) return;
    stage.querySelectorAll('[data-finish]').forEach((o) => o.setAttribute('aria-pressed', o === b));
    want.color.set(b.dataset.finish); Object.assign(want, FINISHES[b.dataset.fabric]); paint = true;
  });

  const white = new THREE.Color(0xffffff);
  let now = null, seen = true, prev = performance.now(), born = prev;
  const frame = (time) => {
    requestAnimationFrame(frame);
    if (!seen || document.hidden) { prev = time; return; }
    const dt = Math.min(.05, (time - prev) / 1000); prev = time;
    const goal = pose();
    if (calm && !paint && now && Math.abs(now.y0 - scrollY) < 1) return;
    const k = calm || !now ? 1 : 1 - Math.exp(-dt * 7);
    now ??= { ...goal, mx: 0, my: 0 };
    for (const p of ['ry', 'x', 'y', 's', 'out']) now[p] += (goal[p] - now[p]) * k;
    now.mx += ((calm ? 0 : hand.x) - now.mx) * k; now.my += ((calm ? 0 : hand.y) - now.my) * k; now.y0 = scrollY;
    if (hand.from === null) { hand.turn += hand.spin; hand.spin *= .94; hand.turn -= hand.turn * (1 - Math.exp(-dt * .35)); }
    const t = (time - born) / 1000, enter = calm ? 1 : 1 - Math.pow(1 - Math.min(1, t / 1.8), 4);
    garment.rotation.set(now.my * .12, now.ry + hand.turn + (calm ? 0 : Math.sin(t * .5) * .09), 0);
    garment.position.set(now.x, now.y + (calm ? 0 : Math.sin(t * .8) * .012), 0);
    garment.scale.setScalar(now.s);
    camera.position.x = now.mx * .35; camera.position.y = -now.my * .2; camera.lookAt(0, 0, 0);
    word.position.y = word.userData.y + (now.out + 1 - enter) * half * 1.5;
    word.position.x = -now.mx * .25; word.rotation.y = now.mx * .22 + (calm ? 0 : Math.sin(t * .4) * .05);
    word.visible = now.out < .98;
    if (!calm) motes.rotation.y = t * .015;
    const c = calm ? 1 : 1 - Math.exp(-dt * 5);
    cloth.color.lerp(want.color, c); for (const p of ['metalness', 'roughness', 'sheen', 'sheenRoughness']) cloth[p] += (want[p] - cloth[p]) * c;
    cord.color.copy(cloth.color); cloth.sheenColor.copy(cloth.color).lerp(white, .35);
    renderer.render(scene, camera); paint = false;
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(stage);
  requestAnimationFrame(frame);
  stage.classList.add('is-ready');
}
