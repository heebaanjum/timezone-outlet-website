// Hero scene: the product video floats freely as a plain rounded panel —
// no watch-dial bezel, ring, or hour markers boxing it in. It drifts and
// tilts gently on its own, and nudges with the cursor, while auto-cycling
// through every clip in the playlist like a showreel.
(function () {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas || !window.THREE) return;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Ambient particle field for depth.
  const particleCount = 220;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 16;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMat = new THREE.PointsMaterial({ color: 0xe7e7ea, size: 0.03, transparent: true, opacity: 0.5 });
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  function roundedRectShape(w, h, r) {
    const shape = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    shape.moveTo(x + r, y);
    shape.lineTo(x + w - r, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + r);
    shape.lineTo(x + w, y + h - r);
    shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    shape.lineTo(x + r, y + h);
    shape.quadraticCurveTo(x, y + h, x, y + h - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    return shape;
  }

  // ---- The reel: one floating panel, playlist advanced on 'ended' ----
  const PLAYLIST = [
    'videos/watch-showcase.mp4',
    'videos/watch-showcase-2.mp4',
    'videos/watch-showcase-3.mp4',
    'videos/watch-showcase-4.mp4',
  ];
  const PANEL_HEIGHT = 3.6;
  const PANEL_BASE = { x: 1.9, y: 0, z: -1.2 };

  const videoEl = document.getElementById('hero-reel');
  const panelGroup = new THREE.Group();
  panelGroup.position.set(PANEL_BASE.x, PANEL_BASE.y, PANEL_BASE.z);
  scene.add(panelGroup);

  let texture = null;
  let panelMesh = null;
  let halfW = PANEL_HEIGHT * 0.5, halfH = PANEL_HEIGHT * 0.5;
  let fitScale = 1;
  let playlistIndex = 0;
  const floatPhase = Math.random() * Math.PI * 2;

  function computeFitScale() {
    const aspect = window.innerWidth / window.innerHeight;
    const vFovHalf = (camera.fov * Math.PI) / 180 / 2;
    const horizHalfTan = Math.tan(vFovHalf) * aspect;
    const margin = 0.94;
    const dist = camera.position.z - PANEL_BASE.z;

    const availW = dist * horizHalfTan * margin;
    const availH = dist * Math.tan(vFovHalf) * margin;
    const neededW = Math.abs(PANEL_BASE.x) + halfW * 1.08;
    const neededH = Math.abs(PANEL_BASE.y) + halfH * 1.08;

    fitScale = Math.min(1, availW / neededW, availH / neededH);
  }

  // THREE.ShapeGeometry's auto-generated UVs are the raw shape-local
  // coordinates, not normalized to [0,1] — remap them to the shape's
  // bounding box or the texture clamps to edge pixels outside that range.
  function normalizeUVs(geometry, w, h) {
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / h + 0.5);
    }
    uv.needsUpdate = true;
  }

  function rebuildPanelGeometry(aspect) {
    halfH = PANEL_HEIGHT / 2;
    const width = PANEL_HEIGHT * aspect;
    halfW = width / 2;
    const geometry = new THREE.ShapeGeometry(roundedRectShape(width, PANEL_HEIGHT, 0.18), 24);
    normalizeUVs(geometry, width, PANEL_HEIGHT);

    if (panelMesh) {
      panelMesh.geometry.dispose();
      panelMesh.geometry = geometry;
    } else {
      const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, transparent: true });
      panelMesh = new THREE.Mesh(geometry, material);
      panelGroup.add(panelMesh);
    }
    computeFitScale();
  }

  function playTrack(i) {
    playlistIndex = i % PLAYLIST.length;
    videoEl.src = PLAYLIST[playlistIndex];
    videoEl.load();
    videoEl.play().catch(() => {});
  }

  videoEl.addEventListener('loadedmetadata', () => {
    const aspect = (videoEl.videoWidth || 16) / (videoEl.videoHeight || 9);
    rebuildPanelGeometry(aspect);
  });
  videoEl.addEventListener('ended', () => playTrack(playlistIndex + 1));

  if (videoEl) {
    texture = new THREE.VideoTexture(videoEl);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    rebuildPanelGeometry(16 / 9);
    playTrack(0);
  }

  let mouseX = 0, mouseY = 0;
  window.addEventListener('mousemove', (e) => {
    mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
    mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
  });

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    computeFitScale();
  }
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  let scrollT = 0;
  window.addEventListener('scroll', () => {
    scrollT = Math.min(window.scrollY / window.innerHeight, 1.2);
  });

  function animate() {
    const t = clock.getElapsedTime();

    const bobX = Math.cos(t * 0.4 + floatPhase) * 0.1;
    const bobY = Math.sin(t * 0.6 + floatPhase) * 0.18;

    panelGroup.scale.setScalar(fitScale);
    panelGroup.position.set(
      PANEL_BASE.x * fitScale + bobX,
      PANEL_BASE.y - scrollT * 3 + bobY,
      PANEL_BASE.z - scrollT * 2
    );
    panelGroup.rotation.y = Math.sin(t * 0.35 + floatPhase * 1.3) * 0.06 + mouseX * 0.08;
    panelGroup.rotation.x = Math.sin(t * 0.5 + floatPhase) * 0.04 - mouseY * 0.05;

    particles.rotation.y = t * 0.02;
    camera.position.x = 1.5 * scrollT;

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();
})();
