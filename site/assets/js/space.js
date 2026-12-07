// Space background with three.js (night theme). Static and paused when the sky theme is on,
// when the tab is hidden, or when the reader prefers reduced motion.
const canvas = document.getElementById('space');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function start() {
  let THREE;
  try {
    THREE = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js');
  } catch (e) {
    canvas.remove();               // no network: the CSS gradient remains
    return;
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  camera.position.z = 420;

  // stars: three layers for depth
  const layers = [];
  for (const [count, size, spread, color] of [[2200, 1.2, 1400, 0xbfd4ff], [900, 2.0, 1000, 0x7cf3ff], [250, 3.0, 700, 0xffe7b0]]) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) p[i] = (Math.random() - 0.5) * spread * 2;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.PointsMaterial({ size, color, transparent: true, opacity: 0.85, depthWrite: false });
    const pts = new THREE.Points(g, m);
    scene.add(pts); layers.push(pts);
  }

  // a small glowing planet with a tilted ring: the GB10 chip in orbit
  const planet = new THREE.Mesh(new THREE.SphereGeometry(38, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0x24307a }));
  const glow = new THREE.Mesh(new THREE.SphereGeometry(46, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0x7cf3ff, transparent: true, opacity: 0.08 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(70, 1.1, 8, 120),
    new THREE.MeshBasicMaterial({ color: 0xb48cff, transparent: true, opacity: 0.55 }));
  ring.rotation.x = 1.2; ring.rotation.y = 0.35;
  const moon = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffd36e }));
  const system = new THREE.Group();
  system.add(planet, glow, ring, moon);
  system.position.set(260, 150, -200);
  scene.add(system);

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let t = 0, scrollY0 = 0;
  addEventListener('scroll', () => { scrollY0 = scrollY; }, { passive: true });
  const isSky = () => document.documentElement.classList.contains('light');

  function frame() {
    if (!document.hidden && !isSky()) {
      t += 0.0016;
      layers.forEach((l, i) => { l.rotation.y = t * (0.25 + i * 0.12); l.rotation.x = t * 0.05; });
      layers.forEach((l, i) => { l.position.y = scrollY0 * (0.04 + i * 0.03); });
      system.rotation.y = t * 0.8;
      moon.position.set(Math.cos(t * 6) * 70, Math.sin(t * 6) * 22, Math.sin(t * 6) * 40);
      renderer.render(scene, camera);
    }
    canvas.style.opacity = isSky() ? '0' : '1';
    if (!reduce) requestAnimationFrame(frame);
  }
  frame();
  if (reduce) { renderer.render(scene, camera); new MutationObserver(() => { canvas.style.opacity = isSky() ? '0' : '1'; }).observe(document.documentElement, { attributes: true }); }
}
start();
