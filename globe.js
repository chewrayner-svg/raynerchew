// globe.js: the dotted globe in the hero.
// Land is drawn as dots (sampled from images/land.png), with arcs linking the
// places in the story: Singapore → Oxford → Hong Kong.
// Purely decorative: if WebGL or the CDN is unavailable, the hero simply has no globe.

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const PLACES = [
  { name: 'Singapore', lat: 1.35, lon: 103.82 },
  { name: 'Oxford', lat: 51.75, lon: -1.26 },
  { name: 'Hong Kong', lat: 22.32, lon: 114.17 },
];
const ROUTES = [[0, 1], [1, 2]];           // indexes into PLACES
const HOME = { lon: 66, lat: 18 };         // the view the globe rests on (Europe to Asia)

const host = document.querySelector('.hero-globe');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

function toVec(lat, lon, r = 1) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

function cssColor(name) {
  return new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
}

async function loadLandDots() {
  const img = new Image();
  img.src = new URL('images/land.png', document.baseURI).href;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const isLand = (lat, lon) => {
    const x = Math.min(c.width - 1, Math.floor((lon + 180) / 360 * c.width));
    const y = Math.min(c.height - 1, Math.floor((90 - lat) / 180 * c.height));
    return data[(y * c.width + x) * 4] > 127;
  };
  // Evenly spread points over the sphere (Fibonacci lattice), keep the ones on land
  const N = 16000, golden = Math.PI * (3 - Math.sqrt(5)), land = [], sea = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const lat = THREE.MathUtils.radToDeg(Math.asin(y));
    const lon = ((THREE.MathUtils.radToDeg(golden * i) % 360) + 540) % 360 - 180;
    if (isLand(lat, lon)) land.push(toVec(lat, lon));
    else if (i % 3 === 0) sea.push(toVec(lat, lon));   // sparse, faint dots so the sphere keeps its shape
  }
  return { land, sea };
}

function arcPoints(a, b, segments = 64) {
  const va = toVec(a.lat, a.lon), vb = toVec(b.lat, b.lon);
  const angle = va.angleTo(vb), pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = va.clone().multiplyScalar(Math.sin((1 - t) * angle))
      .add(vb.clone().multiplyScalar(Math.sin(t * angle)))
      .divideScalar(Math.sin(angle));
    pts.push(p.multiplyScalar(1 + Math.sin(t * Math.PI) * angle * 0.18)); // lift the middle
  }
  return pts;
}

// Round, depth-faded points: dots on the far side of the globe fade out
const dotMaterial = (color, size, opacity = 1) => new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uColor: { value: color }, uSize: { value: size }, uOpacity: { value: opacity } },
  vertexShader: `
    uniform float uSize;
    varying float vFacing;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFacing = dot(normalize(normalMatrix * position), normalize(-mv.xyz));
      gl_PointSize = uSize;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vFacing;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float d = length(c);
      if (d > 0.5) discard;
      float edge = smoothstep(0.5, 0.35, d);
      float depth = smoothstep(0.0, 0.55, vFacing) * 0.9 + 0.1;   // fade dots towards the edge of the globe
      gl_FragColor = vec4(uColor, edge * depth * uOpacity);
    }`,
});

// The travelling light and its tail: each point carries a fade (1 at the head),
// which shrinks it and lowers its opacity
const trailMaterial = (color, size) => new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uColor: { value: color }, uSize: { value: size } },
  vertexShader: `
    uniform float uSize;
    attribute float aFade;
    varying float vFacing;
    varying float vFade;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFacing = dot(normalize(normalMatrix * position), normalize(-mv.xyz));
      vFade = aFade;
      gl_PointSize = uSize * (0.45 + 0.55 * aFade);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    varying float vFacing;
    varying float vFade;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float edge = smoothstep(0.5, 0.35, d);
      float depth = smoothstep(0.0, 0.55, vFacing) * 0.9 + 0.1;
      gl_FragColor = vec4(uColor, edge * depth * vFade);
    }`,
});

// A soft ring that swells out from each city marker and fades, on a loop
const RING_PERIOD = 2.4;   // seconds
const ringMaterial = (color, size) => new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uColor: { value: color }, uSize: { value: size }, uTime: { value: 0 } },
  vertexShader: `
    uniform float uSize;
    uniform float uTime;
    attribute float aOffset;
    varying float vFacing;
    varying float vLife;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFacing = dot(normalize(normalMatrix * position), normalize(-mv.xyz));
      vLife = fract(uTime / ${RING_PERIOD.toFixed(1)} + aOffset);
      float grow = 1.0 - pow(1.0 - vLife, 3.0);              // ease-out: quick swell, slow finish
      gl_PointSize = uSize * (1.0 + 1.5 * grow);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    varying float vFacing;
    varying float vLife;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float ring = smoothstep(0.5, 0.44, d) * smoothstep(0.28, 0.42, d);
      float depth = smoothstep(0.15, 0.6, vFacing);
      float fade = pow(1.0 - vLife, 1.6) * 0.75;
      gl_FragColor = vec4(uColor, ring * depth * fade);
    }`,
});

async function init() {
  if (!host) return;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch { return; }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  host.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0, 4.6);

  const globe = new THREE.Group();
  scene.add(globe);

  // Land dots
  const { land, sea } = await loadLandDots();
  const landMat = dotMaterial(cssColor('--muted'), 2.4 * dpr, 0.9);
  globe.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(land), landMat));
  const seaMat = dotMaterial(cssColor('--muted'), 1.6 * dpr, 0.22);
  globe.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(sea), seaMat));

  // A page-coloured sphere just inside the dots hides the far side of the globe
  const disc = new THREE.Mesh(new THREE.SphereGeometry(0.985, 64, 48),
    new THREE.MeshBasicMaterial({ color: cssColor('--bg') }));
  disc.renderOrder = -1;
  globe.add(disc);

  // Arcs, each drawn in on load
  const TAIL = [1, 0.62, 0.38, 0.2, 0.09];   // head first, then the tail
  const TAIL_GAP = 1.8;                       // arc segments between tail points
  const arcs = ROUTES.map(([a, b]) => {
    const pts = arcPoints(PLACES[a], PLACES[b]);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: cssColor('--brass'), transparent: true, opacity: 0.95 }));
    geo.setDrawRange(0, 0);
    globe.add(line);
    // a small travelling light along the arc, with a short fading tail behind it
    const pulseGeo = new THREE.BufferGeometry().setFromPoints(TAIL.map(() => pts[0]));
    pulseGeo.setAttribute('aFade', new THREE.Float32BufferAttribute(TAIL, 1));
    const pulse = new THREE.Points(pulseGeo, trailMaterial(cssColor('--brass'), 5 * dpr));
    globe.add(pulse);
    return { pts, geo, line, pulse };
  });

  // City markers
  const markerPts = PLACES.map(p => toVec(p.lat, p.lon, 1.005));
  const markerMat = dotMaterial(cssColor('--accent'), 7 * dpr);
  // rings go in first so they draw beneath the markers; staggered so they don't pulse in unison
  const ringGeo = new THREE.BufferGeometry().setFromPoints(markerPts);
  ringGeo.setAttribute('aOffset', new THREE.Float32BufferAttribute(PLACES.map((_, i) => -i / PLACES.length), 1));
  const ringMat = ringMaterial(cssColor('--accent'), 7 * dpr);
  const rings = new THREE.Points(ringGeo, ringMat);
  rings.visible = false;
  globe.add(rings);
  globe.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(markerPts), markerMat));

  // HTML labels that follow the markers
  const labels = PLACES.map(p => {
    const el = document.createElement('span');
    el.className = 'globe-label label';
    el.textContent = p.name;
    host.appendChild(el);
    return el;
  });

  function applyTheme() {
    landMat.uniforms.uColor.value = cssColor('--muted');
    seaMat.uniforms.uColor.value = cssColor('--muted');
    markerMat.uniforms.uColor.value = cssColor('--accent');
    ringMat.uniforms.uColor.value = cssColor('--accent');
    disc.material.color = cssColor('--bg');
    arcs.forEach(a => { a.line.material.color = cssColor('--brass'); a.pulse.material.uniforms.uColor.value = cssColor('--brass'); });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); requestRender(); });
  // ...and when the visitor flips the light/dark toggle in the header (it sets data-theme on <html>)
  new MutationObserver(() => { applyTheme(); requestRender(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Size
  let size = 1;
  function resize() {
    size = host.clientWidth;
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    requestRender();
  }
  new ResizeObserver(resize).observe(host);

  // Rotation state: a gentle sway around HOME, plus whatever the visitor drags in
  const base = { y: -THREE.MathUtils.degToRad(HOME.lon) - Math.PI / 2, x: THREE.MathUtils.degToRad(HOME.lat) };
  const drag = { x: 0, y: 0, vx: 0, vy: 0, active: false, lastX: 0, lastY: 0, lastT: 0 };
  const tilt = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 };   // spring toward the mouse
  let t = 0;

  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', e => {
    if (drag.active) return;                // ignore a second finger
    drag.active = true; drag.lastX = e.clientX; drag.lastY = e.clientY; drag.lastT = performance.now();
    drag.vx = drag.vy = 0;
    canvas.setPointerCapture(e.pointerId);
    host.classList.add('is-dragging');
    requestRender();
  });
  canvas.addEventListener('pointermove', e => {
    if (finePointer.matches && !drag.active) {
      const r = host.getBoundingClientRect();
      tilt.ty = ((e.clientX - r.left) / r.width - 0.5) * 0.25;
      tilt.tx = ((e.clientY - r.top) / r.height - 0.5) * 0.18;
      requestRender();
    }
    if (!drag.active) return;
    const now = performance.now(), dt = Math.max(1, now - drag.lastT);
    const dx = (e.clientX - drag.lastX) / size * 3.2, dy = (e.clientY - drag.lastY) / size * 3.2;
    drag.y += dx; drag.x = THREE.MathUtils.clamp(drag.x + dy, -0.7, 0.7);
    drag.vx = dy / dt * 16; drag.vy = dx / dt * 16;
    drag.lastX = e.clientX; drag.lastY = e.clientY; drag.lastT = now;
  });
  const endDrag = () => { drag.active = false; host.classList.remove('is-dragging'); };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { tilt.tx = 0; tilt.ty = 0; });

  // Render loop: only runs while the globe is on screen and the tab is visible
  let visible = true, running = false, last = 0, intro = 0;
  const v = new THREE.Vector3(), camDir = new THREE.Vector3(), tmp = new THREE.Vector3();
  const ease = x => 1 - Math.pow(1 - x, 3);

  function frame(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const still = reduceMotion.matches;
    if (!still) t += dt;
    intro = still ? 1 : Math.min(1, intro + dt / 1.6);

    // inertia after release, with friction
    if (!drag.active) {
      drag.y += drag.vy * dt * 4; drag.x = THREE.MathUtils.clamp(drag.x + drag.vx * dt * 4, -0.7, 0.7);
      drag.vy *= Math.pow(0.04, dt); drag.vx *= Math.pow(0.04, dt);
      // pitch drifts back to level over time; spin stays where the visitor left it
      drag.x *= Math.pow(0.35, dt);
    }
    // spring the hover tilt (stiffness 60, damping 12)
    for (const k of ['x', 'y']) {
      const vk = 'v' + k, target = tilt['t' + k];
      tilt[vk] += ((target - tilt[k]) * 60 - tilt[vk] * 12) * dt;
      tilt[k] += tilt[vk] * dt;
    }

    const sway = still ? 0 : Math.sin(t * 0.18) * 0.32;
    globe.rotation.y = base.y + sway + drag.y + tilt.y;
    globe.rotation.x = base.x + drag.x + tilt.x;

    // draw the arcs in, then send a light along each, staggered
    arcs.forEach((a, i) => {
      const local = THREE.MathUtils.clamp(intro * 1.6 - i * 0.45, 0, 1);
      const n = Math.round(ease(local) * a.pts.length);
      a.geo.setDrawRange(0, n);
      const phase = ((t * 0.22 + i * 0.5) % 1);
      const head = phase * (a.pts.length - 1), pos = a.pulse.geometry.attributes.position;
      TAIL.forEach((_, k) => {
        // interpolate between arc points so the light glides rather than steps;
        // tail points not yet emitted hide under the head instead of piling up on the city
        const back = head - k * TAIL_GAP, f = back < 0 ? head : back, j = Math.floor(f);
        tmp.copy(a.pts[j]).lerp(a.pts[Math.min(j + 1, a.pts.length - 1)], f - j);
        pos.setXYZ(k, tmp.x, tmp.y, tmp.z);
      });
      pos.needsUpdate = true;
      a.pulse.visible = !still && local >= 1;
    });

    // marker rings: swell in once the intro has settled; never under reduced motion
    ringMat.uniforms.uTime.value = t;
    rings.visible = !still && intro >= 1;

    renderer.render(scene, camera);

    // place labels over their markers; hide the ones on the far side
    globe.updateMatrixWorld();
    camera.getWorldDirection(camDir);
    markerPts.forEach((m, i) => {
      v.copy(m).applyMatrix4(globe.matrixWorld);
      const facing = -v.clone().normalize().dot(camDir);
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * size, y = (-v.y * 0.5 + 0.5) * size;
      const el = labels[i];
      // labels on the right half sit to the left of their dot, so they never run off the edge
      const flip = x > size * 0.6 ? ' translateX(calc(-100% - 1.4rem))' : '';
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${flip}`;
      el.classList.toggle('is-hidden', facing < 0.25 || intro < 0.6);
    });

    const settling = drag.active || Math.abs(drag.vx) + Math.abs(drag.vy) > 1e-4 || Math.abs(tilt.vx) + Math.abs(tilt.vy) > 1e-4 || intro < 1;
    if (visible && (!still || settling)) requestAnimationFrame(frame);
    else running = false;
  }
  function requestRender() {
    if (running || !visible) return;
    running = true; last = 0;
    requestAnimationFrame(frame);
  }

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting && !document.hidden; requestRender(); }).observe(host);
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; requestRender(); });
  reduceMotion.addEventListener('change', requestRender);

  resize();
  host.classList.add('is-ready');
  requestRender();
}

init().catch(() => host && host.classList.add('is-off'));
