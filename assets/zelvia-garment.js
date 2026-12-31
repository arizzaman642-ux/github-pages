/* ZELVIA garment kit: loads a draped garment, builds its geometry and fabric, and lights it. */
import * as THREE from 'three';

export async function loadGarment(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Garment ${url}: ${res.status}`);
  return buildGeometry(await res.json());
}

/* Unpacks the compact format written by garment_codec.py: triangles arrive as references to recent
   edges and points, and each new point is stored as its distance from where the last triangle predicts it. */
export async function buildGeometry(d) {
  if (d.v !== 3) throw new Error('Unknown garment format');
  const packed = Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0));
  const raw = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  let at = 0;
  const take = (n) => raw.subarray(at, at += n);
  const codes = take(d.t), exLo = take(d.e), exHi = take(d.e);
  const lo = [], hi = [];
  for (let k = 0; k < 7; k++) { lo.push(take(d.n)); if (k < 3) hi.push(take(d.n)); }

  const q = new Int32Array(d.n * 3), pos = new Float32Array(d.n * 3), rib = new Int8Array(d.n * 2), ao = new Uint8Array(d.n);
  const index = new Uint16Array(d.t * 3);
  const unzig = (v) => (v & 1 ? -(v + 1) / 2 : v / 2);
  const unit = d.size / (2 ** d.bits - 1);
  const edges = [], verts = [];
  let next = 0, ex = 0;
  const vertex = (px, py, pz, near) => {
    const v = next++, p = [px, py, pz];
    for (let k = 0; k < 3; k++) { q[v * 3 + k] = p[k] + unzig(lo[k][v] | hi[k][v] << 8); pos[v * 3 + k] = q[v * 3 + k] * unit + d.min[k]; }
    for (let k = 0; k < 2; k++) rib[v * 2 + k] = (near < 0 ? 0 : rib[near * 2 + k]) + unzig(lo[3 + k][v]);
    ao[v] = (near < 0 ? 0 : ao[near]) + unzig(lo[5][v]);
    verts.unshift(v); if (verts.length > 14) verts.pop();
    return v;
  };
  const extra = () => { const v = exLo[ex] | exHi[ex] << 8; ex++; return v; };
  for (let t = 0; t < d.t; t++) {
    const code = codes[t];
    let a, b, c;
    if (code === 0xf0) {
      [a, b, c] = [0, 0, 0].map(() => {
        const back = extra();
        if (back) return next - back;
        const p = next - 1;
        return p < 0 ? vertex(0, 0, 0, -1) : vertex(q[p * 3], q[p * 3 + 1], q[p * 3 + 2], p);
      });
    } else {
      let o; [a, b, o] = edges[code >> 4];
      const ref = code & 15;
      if (ref === 0) c = vertex(q[a * 3] + q[b * 3] - q[o * 3], q[a * 3 + 1] + q[b * 3 + 1] - q[o * 3 + 1], q[a * 3 + 2] + q[b * 3 + 2] - q[o * 3 + 2], a);
      else c = ref === 15 ? next - 1 - extra() : verts[ref - 1];
    }
    index[t * 3] = a; index[t * 3 + 1] = b; index[t * 3 + 2] = c;
    edges.unshift([a, c, b], [c, b, a], [b, a, c]);
    if (edges.length > 15) edges.length = 15;
  }
  for (let i = 0; i < rib.length; i++) rib[i] *= 4;
  for (let i = 0; i < ao.length; i++) ao[i] *= 4;

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRib', new THREE.BufferAttribute(rib, 2, true));
  g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.userData.piece = lo[6];
  return g;
}

/* Splits a garment into its sewn pieces. They share one set of points, so this costs almost no memory. */
export const PIECES = ['body', 'hood', 'sleeveL', 'sleeveR', 'cuffL', 'cuffR', 'hem', 'pocket'];
export function pieces(geometry, material) {
  const idx = geometry.index.array, of = geometry.userData.piece, lists = PIECES.map(() => []);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], k = of[b] === of[c] ? of[b] : of[a];
    lists[k].push(a, b, c);
    if (k === 7) lists[0].push(a, b, c); /* the body stays whole behind the pocket */
  }
  return Object.fromEntries(PIECES.map((name, k) => {
    const g = new THREE.BufferGeometry();
    for (const n in geometry.attributes) g.setAttribute(n, geometry.attributes[n]);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(lists[k]), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.25, 0), 1);
    return [name, new THREE.Mesh(g, material)];
  }));
}

/* Metal wordmark that sits on the chest. */
export function emblem(geometry, polygons, width) {
  const p = geometry.attributes.position, y = 1.17, w = 0.175;
  let z = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < w / 2 && Math.abs(p.getY(i) - y) < 0.02) z = Math.max(z, p.getZ(i));
  const shapes = polygons.map((q) => new THREE.Shape(q.map(([a, b]) => new THREE.Vector2(a - width / 2, b - 0.5))));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shapes, { depth: 0.16, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.03, bevelSegments: 2 }),
    new THREE.MeshStandardMaterial({ color: 0xf2f3f6, metalness: 0.55, roughness: 0.28, emissive: 0x9fa6b5, emissiveIntensity: 0.35 }));
  m.scale.setScalar(w / width); m.position.set(0, y, z - 0.004); m.rotation.x = -0.1;
  return new THREE.Group().add(m);
}

/* Physical fabric with baked fold shading, knitted rib at cuffs and hem, and a dark interior. */
export function fabric(opts = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xb9bcc2, metalness: 0.78, roughness: 0.36, side: THREE.DoubleSide, ...opts,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aRib;attribute float aAo;varying vec2 vRib;varying float vAo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRib=aRib;vAo=aAo;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRib;varying float vAo;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ribMask=smoothstep(.55,.95,length(vRib));
        float ribWave=sin(atan(vRib.y,vRib.x)*64.);
        diffuseColor.rgb*=mix(1.,.62+.38*smoothstep(-.7,.5,ribWave),ribMask);
        diffuseColor.rgb*=vAo;
        if(!gl_FrontFacing)diffuseColor.rgb*=.07;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.75,ribMask*.7);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float shade=vAo*vAo*(gl_FrontFacing?1.:.05);
        reflectedLight.indirectDiffuse*=shade;reflectedLight.indirectSpecular*=shade;
        reflectedLight.directSpecular*=gl_FrontFacing?vAo:.05;`);
  };
  return m;
}

/* Finishes: brushed cotton, waxed cotton and foil satin. */
export const FINISHES = {
  cotton: { metalness: 0, roughness: 0.82, sheen: 0.55, sheenRoughness: 0.45 },
  waxed: { metalness: 0.12, roughness: 0.5, sheen: 0.4, sheenRoughness: 0.5 },
  foil: { metalness: 0.78, roughness: 0.36, sheen: 0, sheenRoughness: 1 },
};
export const sheenOf = (color) => new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35);

/* Two cords that hang from the hood opening and lie on the chest of the hoodie. */
export function drawstrings(geometry, material) {
  const p = geometry.attributes.position, set = new THREE.Group();
  const front = (x, y) => {
    let z = -1;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.011 && Math.abs(p.getY(i) - y) < 0.011) z = Math.max(z, p.getZ(i));
    return z;
  };
  [[-0.036, 0.265, 1.52], [0.04, 0.225, 1.502]].forEach(([x0, length, top], k) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, x = x0 * (1 + t * 0.35) + Math.sin(t * 5 + k * 2) * 0.004, y = top - length * t;
      const z = front(x, y);
      if (z > 0) pts.push(new THREE.Vector3(x, y, z + 0.004));
    }
    if (pts.length < 4) return;
    set.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0046, 8), material));
    const end = pts.at(-1), tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, 0.022, 4, 10), new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 1, roughness: 0.25 }));
    tip.position.set(end.x, end.y - 0.012, end.z); set.add(tip);
  });
  return set;
}

/* A photographic studio made of softboxes, used only for reflections. */
export function studio(renderer, accent = 0x5b8cff, front = false) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x020203);
  const box = (w, h, x, y, z, color, power) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p);
  };
  box(3, 7, -6, 2.5, 3, 0xffffff, 7);
  box(1.2, 8, 6.5, 1, 1.5, 0xffffff, 9);
  box(7, 2.2, 0, 7, 0.5, 0xffffff, 5);
  box(2.2, 6, 5, 0, -5, accent, 9);
  box(1.6, 6, -5.5, 0, -4.5, accent, 5);
  box(6, 1, 0, -5, 4, 0x9aa4b8, 0.8);
  /* flat faces such as the wordmark need something bright in front of them to mirror */
  if (front) { box(16, 1.6, 0, 1.4, 6, 0xffffff, 1.5); box(16, 1.2, 0, -.6, 6, 0x8d9ab5, .7); box(3, 9, -3, 0, 5.5, 0xffffff, 1.6); }
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(room, 0.015).texture;
  pm.dispose();
  return env;
}
