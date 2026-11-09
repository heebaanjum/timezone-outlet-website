// Hero scene: ONE large circular "watch dial" that auto-cycles through all
// the product clips, one after another, like a showreel — instead of
// several small circles playing at once. Scales/pulls toward center on
// narrow screens so it always stays fully inside the frame.
(function () {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas || !window.THREE) return;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(5, 6, 8);
  scene.add(key);
  const rim = new THREE.PointLight(0xffffff, 0.6);
  rim.position.set(-6, -4, 4);
  scene.add(rim);

  const silver = new THREE.MeshStandardMaterial({ color: 0xe7e7ea, metalness: 0.75, roughness: 0.22 });
  const emptySlotMat = new THREE.MeshStandardMaterial({ color: 0x17171a, metalness: 0.3, roughness: 0.7 });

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

  // ---- Responsive fit ----
  const circleGroup = new THREE.Group();
  scene.add(circleGroup);
  const circles = []; // { group, baseX, baseY, baseZ, radius, bob }
  let fitScale = 1;

  function computeFitScale() {
    const aspect = window.innerWidth / window.innerHeight;
    const vFovHalf = (camera.fov * Math.PI) / 180 / 2;
    const horizHalfTan = Math.tan(vFovHalf) * aspect;
    const margin = 0.94;

    let scale = 1;
    circles.forEach((c) => {
      const dist = camera.position.z - c.baseZ;
      const halfW = dist * horizHalfTan * margin;
      const needed = Math.abs(c.baseX) + c.radius * 1.08;
      scale = Math.min(scale, halfW / needed);
    });
    fitScale = Math.min(1, scale);
  }

  function registerCircle(group, { baseX, baseY, baseZ, radius, bob = 0 }) {
    circleGroup.add(group);
    circles.push({ group, baseX, baseY, baseZ, radius, bob });
    computeFitScale();
  }

  function buildCircleMesh(radius, texture) {
    const group = new THREE.Group();
    const material = texture
      ? new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
      : emptySlotMat;
    const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 56), material);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.03, 0.07, 22, 100), silver);
    group.add(face, bezel);
    return group;
  }

  function cropTextureToSquare(texture, vw, vh) {
    if (vw > vh) {
      texture.repeat.set(vh / vw, 1);
      texture.offset.set((1 - vh / vw) / 2, 0);
    } else {
      texture.repeat.set(1, vw / vh);
      texture.offset.set(0, (1 - vw / vh) / 2);
    }
  }

  // ---- The reel: one video element, playlist advanced on 'ended' ----
  const PLAYLIST = [
    'videos/watch-showcase.mp4',
    'videos/watch-showcase-2.mp4',
    'videos/watch-showcase-3.mp4',
    'videos/watch-showcase-4.mp4',
  ];
  const REEL_RADIUS = 2.6;
  const videoEl = document.getElementById('hero-reel');
  let reelGroup = null;
  let texture = null;
  let playlistIndex = 0;

  function playTrack(i) {
    playlistIndex = i % PLAYLIST.length;
    videoEl.src = PLAYLIST[playlistIndex];
    videoEl.load();
    videoEl.play().catch(() => {});
  }

  videoEl.addEventListener('loadedmetadata', () => {
    if (texture) cropTextureToSquare(texture, videoEl.videoWidth || 16, videoEl.videoHeight || 9);
  });
  videoEl.addEventListener('ended', () => playTrack(playlistIndex + 1));

  function buildReel() {
    texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;

    reelGroup = buildCircleMesh(REEL_RADIUS, texture);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(REEL_RADIUS - 0.2, 0.025, 16, 120),
      new THREE.MeshStandardMaterial({ color: 0xe7e7ea, metalness: 0.6, roughness: 0.25, transparent: true, opacity: 0.6 })
    );
    innerRing.position.z = 0.02;
    reelGroup.add(innerRing);

    const markerGeo = new THREE.BoxGeometry(0.05, 0.22, 0.05);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const marker = new THREE.Mesh(markerGeo, silver);
      marker.position.set(Math.cos(angle) * (REEL_RADIUS + 0.3), Math.sin(angle) * (REEL_RADIUS + 0.3), 0);
      marker.rotation.z = angle;
      reelGroup.add(marker);
    }

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 16), silver);
    crown.rotation.z = Math.PI / 2;
    crown.position.set(REEL_RADIUS + 0.22, 0, 0);
    reelGroup.add(crown);

    registerCircle(reelGroup, { baseX: 1.9, baseY: 0, baseZ: -1.2, radius: REEL_RADIUS, bob: 0 });
  }

  if (videoEl) {
    buildReel();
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

    // Flat-on to the camera — no spin, so the clip is always fully visible.
    circles.forEach((c) => {
      c.group.scale.setScalar(fitScale);
      c.group.position.set(
        c.baseX * fitScale,
        c.baseY - scrollT * 3,
        c.baseZ - scrollT * 2
      );
    });

    particles.rotation.y = t * 0.02;
    camera.position.x = 1.5 * scrollT;

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();
})();
