/* ZELVIA 3D hero. A small photographic scene: big type behind, one garment on a lit floor, blurred trims in front.
   Scroll turns the garment, takes it apart into its sewn pieces and puts it back together. */
import * as THREE from 'three';
import { loadGarment, fabric, studio, drawstrings, emblem, pieces, sheenOf, FINISHES } from 'zelvia/garment';
import { WIDTH, POLYGONS } from 'zelvia/wordmark';

const stage = document.querySelector('[data-stage]');
if (stage) {
  fitHeadline(stage);
  start(stage).catch((err) => {
    /* the still image is already on screen and simply stays there */
    console.warn('ZELVIA hero is showing its still image:', err.message);
  });
}

/* The CSS sizes fit the default words. If the owner types other words, scale each row to the same width. */
function fitHeadline(stage) {
  const h1 = stage.querySelector('h1');
  document.fonts.ready.then(() => h1.querySelectorAll('.row').forEach((row) => {
    const want = h1.clientWidth, now = [...row.children].reduce((w, s) => Math.max(w, s.offsetLeft + s.offsetWidth), 0) - row.offsetLeft;
    const wide = getComputedStyle(row).display === 'flex' ? row.scrollWidth : now;
    if (wide && Math.abs(want / wide - 1) > .06) row.style.fontSize = `${(want / wide).toFixed(3)}em`;
  }));
}

async function start(stage) {
  const view = stage.querySelector('.stage__view');
  const canvas = view.querySelector('canvas');
  const still = view.querySelector('.stage__poster');
  const h1 = view.querySelector('h1');
  const bits = [...view.querySelectorAll('[data-near]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia('(max-width: 989px)').matches;
  const accent = new THREE.Color(stage.dataset.accent || '#5b8cff');
  const white = new THREE.Color(0xffffff);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.75 : 2));
  const scene = new THREE.Scene();
  scene.environment = studio(renderer, accent);
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 30);
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-1.5, 2.5, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(accent, 3); rim.position.set(3, 1, -3); scene.add(rim);

  /* garment, cut into the pieces it is sewn from */
  const geometry = await loadGarment(stage.dataset.model);
  const first = stage.querySelector('[data-finish]');
  const begin = { color: first?.dataset.finish || '#1c3bc4', ...FINISHES[first?.dataset.fabric || 'cotton'] };
  const cloth = fabric({ ...begin, sheenColor: sheenOf(begin.color) });
  const cord = new THREE.MeshPhysicalMaterial({ color: 0xe9ebf0, roughness: .9 });
  const part = pieces(geometry, cloth);
  part.cords = drawstrings(geometry, cord);
  part.logo = emblem(geometry, POLYGONS, WIDTH);
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  const middle = geometry.boundingBox.getCenter(new THREE.Vector3());
  const inner = new THREE.Group(); inner.position.copy(middle).negate(); inner.add(...Object.values(part));
  const garment = new THREE.Group(); garment.add(inner); scene.add(garment);

  /* where each piece goes when the hoodie is taken apart, in metres */
  const away = phone
    ? { hood: [0, .26, 0], cords: [0, .10, .22], sleeveL: [-.10, .02, 0], sleeveR: [.10, .02, 0], cuffL: [-.13, -.13, 0], cuffR: [.13, -.13, 0], hem: [0, -.19, 0], pocket: [0, -.03, .24], logo: [0, .02, .3] }
    : { hood: [0, .24, 0], cords: [0, .10, .24], sleeveL: [-.24, .03, 0], sleeveR: [.24, .03, 0], cuffL: [-.32, -.13, 0], cuffR: [.32, -.13, 0], hem: [0, -.17, 0], pocket: [0, -.03, .3], logo: [0, .02, .36] };
  /* label anchors on the garment, before the pieces move */
  const tags = [...view.querySelectorAll('[data-tag]')].map((el) => {
    const at = { hood: [.13, 1.72, 0], cords: [-.05, 1.42, .1], logo: [.1, 1.335, .12], sleeve: [.31, 1.30, 0], cuff: [-.44, .76, .05], pocket: [-.06, .80, .13], hem: [.19, .74, 0] }[el.dataset.tag];
    return { el, at: new THREE.Vector3(...at), of: { sleeve: 'sleeveR', cuff: 'cuffL' }[el.dataset.tag] || el.dataset.tag, line: el.querySelector('i'), text: el.querySelector('b'), way: el.dataset.way };
  });

  /* floor: a pool of light, a contact shadow and a faint reflection */
  const mirror = new THREE.Mesh(geometry, cloth); mirror.position.copy(inner.position);
  const under = new THREE.Group(); under.add(mirror); scene.add(under);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tint: { value: new THREE.Color() }, show: { value: 1 }, spread: { value: 1 } },
    vertexShader: 'varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform vec3 tint;uniform float show,spread;varying vec2 p;
      void main(){float d=p.x*p.x/(spread*spread),z=p.y*p.y;
        float pool=exp(-(d*.9+z*1.4)),near=exp(-(d*9.+z*26.));
        vec3 c=vec3(.024,.026,.034)+vec3(.13,.145,.185)*pool+tint*.16*pool;c*=1.-.8*near;
        float a=.87*show*smoothstep(-1.75,-1.35,p.y);
        gl_FragColor=vec4(pow(c,vec3(1./2.2))*.62,a);}`,
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = .8; floor.renderOrder = 2; scene.add(floor);

  /* dust in the beam */
  const count = phone ? 90 : 240;
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => (Math.random() - .5) * [5, 3.4, 3][i % 3]), 3));
  const motes = new THREE.Points(dust, new THREE.PointsMaterial({ color: 0xdfe6ff, size: .008, transparent: true, opacity: .55, depthWrite: false }));
  motes.renderOrder = 3; scene.add(motes);

  /* each text panel names a pose; scroll blends between neighbours */
  const panels = [...stage.querySelectorAll('[data-panel]')];
  const rad = Math.PI / 180;
  let poses = [], W = 1, H = 1, tall = false, half = 1, ground = 0, paint = true;
  const measure = () => {
    W = view.clientWidth; H = view.clientHeight; tall = W / H < 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.position.z = 4.2; camera.updateProjectionMatrix();
    half = Math.tan(camera.fov * rad / 2) * 4.2;
    const wide = half * camera.aspect, unit = 2 * half / H;
    const base = tall ? Math.min(half * 1.1 / size.y, wide * 1.86 / size.x) : half * 1.56 / size.y;
    /* the still picture's box decides where the garment stands, so the two always line up */
    const box = { h: still.offsetHeight, mid: still.offsetTop + still.offsetHeight / 2 };
    poses = panels.map((p) => {
      const { side } = p.dataset, zoom = p.dataset.zoom / 100, at = p.offsetTop + p.offsetHeight / 2 - H / 2, ry = p.dataset.angle * rad;
      if (side === 'hero') return { at: 0, ry, x: 0, y: (H / 2 - box.mid) * unit, s: box.h * unit / size.y, e: 0 };
      if (side === 'apart') {
        const w = size.x + Math.abs(away.cuffR[0]) * 2, h = size.y + away.hood[1] - away.hem[1];
        return { at, ry, x: tall ? 0 : wide * .3, y: tall ? half * .27 : 0, s: Math.min(half * (tall ? 1.08 : 1.62) / h, wide * (tall ? 1.8 : 1.22) / w), e: 1 };
      }
      return { at, ry, x: tall ? 0 : side === 'left' ? wide * .34 : -wide * .34, y: tall ? half * .36 : 0, s: Math.min(base * zoom, tall ? base * 1.2 : 9), e: 0 };
    });
    ground = poses[0].y - size.y * poses[0].s / 2 - .035;
    floor.position.y = ground; floor.material.uniforms.spread.value = Math.max(.8, poses[0].s);
    paint = true;
  };
  new ResizeObserver(measure).observe(view); measure();
  document.fonts.ready.then(measure);

  const ease = (t) => t * t * (3 - 2 * t);
  const pose = () => {
    const y = Math.max(0, -stage.getBoundingClientRect().top);
    let i = 0; while (i < poses.length - 2 && y > poses[i + 1].at) i++;
    const a = poses[i], b = poses[i + 1] || a;
    /* hold each pose for a moment around its panel */
    const raw = a === b ? 0 : Math.min(1, Math.max(0, (y - a.at) / (b.at - a.at)));
    const t = ease(Math.min(1, Math.max(0, (raw - .1) / .8)));
    const mix = (k) => a[k] + (b[k] - a[k]) * t;
    return { ry: mix('ry'), x: mix('x'), y: mix('y'), s: mix('s'), e: mix('e'), out: Math.min(1, y / (H * .7)) };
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
    stage.querySelectorAll('[data-finish]').forEach((o) => o.setAttribute('aria-pressed', o.dataset.finish === b.dataset.finish));
    want.color.set(b.dataset.finish); Object.assign(want, FINISHES[b.dataset.fabric]); paint = true;
  });

  /* labels follow their piece on screen */
  const spot = new THREE.Vector3();
  const label = (open) => {
    view.classList.toggle('is-open', open > .72);
    if (open < .3) return;
    for (const g of tags) {
      spot.copy(g.at).add(part[g.of].position).applyMatrix4(inner.matrixWorld).project(camera);
      const x = (spot.x + 1) / 2 * W, y = (1 - spot.y) / 2 * H, long = g.el.dataset.tag === 'pocket' ? (tall ? 22 : 118) : tall ? 22 : 58;
      const w = g.text.offsetWidth, h = g.text.offsetHeight, edge = 14;
      let tx, ty, lx, ly, lw, lh;
      if (g.way === 'right' || g.way === 'left') {
        const d = g.way === 'right' ? 1 : -1; let end = x + d * long;
        end = d > 0 ? Math.min(end, W - edge - w - 6) : Math.max(end, edge + w + 6);
        tx = d > 0 ? end + 6 : end - 6 - w; ty = y - h / 2; lx = Math.min(x, end); ly = y; lw = Math.abs(end - x); lh = 1.5;
      } else {
        const d = g.way === 'down' ? 1 : -1, end = y + d * long * .8;
        tx = Math.min(W - edge - w, Math.max(edge, x - w / 2)); ty = d > 0 ? end + 3 : end - 3 - h; lx = x; ly = Math.min(y, end); lw = 1.5; lh = Math.abs(end - y);
      }
      g.text.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px)`;
      g.line.style.cssText = `width:${lw.toFixed(1)}px;height:${lh.toFixed(1)}px;transform:translate(${lx.toFixed(1)}px,${ly.toFixed(1)}px)`;
    }
  };

  let now = null, seen = true, prev = performance.now();
  const born = prev;
  const frame = (time) => {
    requestAnimationFrame(frame);
    if (!seen || document.hidden) { prev = time; return; }
    const dt = Math.min(.05, (time - prev) / 1000); prev = time;
    const goal = pose();
    if (calm && !paint && now && Math.abs(now.y0 - scrollY) < 1) return;
    const k = calm || !now ? 1 : 1 - Math.exp(-dt * 7);
    now ??= { ...goal, mx: 0, my: 0 };
    for (const p of ['ry', 'x', 'y', 's', 'e', 'out']) now[p] += (goal[p] - now[p]) * k;
    now.mx += ((calm ? 0 : hand.x) - now.mx) * k; now.my += ((calm ? 0 : hand.y) - now.my) * k; now.y0 = scrollY;
    if (hand.from === null) { hand.turn += hand.spin; hand.spin *= .94; hand.turn -= hand.turn * (1 - Math.exp(-dt * .35)); }
    const t = (time - born) / 1000, sway = calm ? 0 : 1, open = now.e < .002 ? 0 : now.e;
    garment.rotation.set(now.my * .1, now.ry + hand.turn + sway * Math.sin(t * .5) * .08 * (1 - open * .7), 0);
    garment.position.set(now.x, now.y + sway * Math.sin(t * .8) * .01, 0);
    garment.scale.setScalar(now.s);
    for (const n in away) part[n].position.set(...away[n]).multiplyScalar(open);
    part.sleeveL.rotation.z = part.cuffL.rotation.z = 0;
    part.pocket.visible = open > .01;
    under.visible = floor.visible = now.out < .99;
    under.rotation.y = garment.rotation.y; under.position.set(garment.position.x, 2 * ground - garment.position.y, 0); under.scale.set(now.s, -now.s, now.s);
    floor.material.uniforms.show.value = 1 - now.out; under.visible &&= now.out < .5 && open === 0;
    floor.material.uniforms.tint.value.copy(cloth.color);
    camera.position.x = now.mx * .3; camera.position.y = -now.my * .16; camera.lookAt(0, 0, 0);
    /* type sits behind the garment, trims drift in front of the lens */
    h1.style.transform = `translate3d(${(-now.mx * W * .022).toFixed(1)}px,${(-now.out * H * .34).toFixed(1)}px,0)`;
    h1.style.opacity = Math.max(0, 1 - now.out * 1.5).toFixed(3);
    for (const b of bits) {
      const depth = Number(b.dataset.near);
      b.style.transform = `translate3d(${(now.mx * W * .09 * depth).toFixed(1)}px,${(-now.out * H * .75 * depth + now.my * H * .06 * depth + sway * Math.sin(t * .6 + depth * 9) * 7).toFixed(1)}px,0) rotate(${(sway * Math.sin(t * .35 + depth * 5) * 7 + now.out * 50 * depth).toFixed(1)}deg)`;
    }
    if (!calm) motes.rotation.y = t * .015;
    const c = calm ? 1 : 1 - Math.exp(-dt * 5);
    cloth.color.lerp(want.color, c);
    for (const p of ['metalness', 'roughness', 'sheen', 'sheenRoughness']) cloth[p] += (want[p] - cloth[p]) * c;
    cloth.sheenColor.copy(cloth.color).lerp(white, .35);
    renderer.render(scene, camera); label(open); paint = false;
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(stage);
  requestAnimationFrame(frame);
  stage.classList.add('is-ready');
}
