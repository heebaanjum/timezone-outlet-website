// Hero scene: a cluster of circular "watch dials" — the centerpiece plays
// the main showcase video, smaller circles around it are accents (two are
// placeholders, ready for more product videos later). Everything scales
// and pulls toward center on narrow screens via fitScale, so the whole
// cluster always stays fully inside the frame.
(function () {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas || !window.THREE) return;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const key = new THREE.DirectionalLight(0xd4af6a, 1.4);
  key.position.set(5, 6, 8);
  scene.add(key);
  const rim = new THREE.PointLight(0xffffff, 0.6);
  rim.position.set(-6, -4, 4);
  scene.add(rim);

  const gold = new THREE.MeshStandardMaterial({ color: 0xd4af6a, metalness: 0.85, roughness: 0.25 });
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
  const particleMat = new THREE.PointsMaterial({ color: 0xd4af6a, size: 0.03, transparent: true, opacity: 0.5 });
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // ---- Responsive fit: every circle below registers its base (desktop)
  // position/radius here, and fitScale (recomputed on resize) shrinks +
  // pulls the whole cluster toward center so nothing spills off narrow
  // screens. All circles share one scale so proportions stay consistent. ----
  const circleGroup = new THREE.Group();
  scene.add(circleGroup);
  const circles = []; // { group, baseX, baseY, baseZ, radius, bob }
  let fitScale = 1;

  function computeFitScale() {
    const aspect = window.innerWidth / window.innerHeight;
    const vFovHalf = (camera.fov * Math.PI) / 180 / 2;
    const horizHalfTan = Math.tan(vFovHalf) * aspect;
    const margin = 0.94; // small breathing gap from the edge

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

  // ---- Reusable circle builder: a video (or empty) face + gold bezel ----
  function buildCircleMesh(radius, texture) {
    const group = new THREE.Group();
    const material = texture
      ? new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
      : emptySlotMat;
    const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 56), material);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.03, 0.07, 22, 100), gold);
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

  // ---- Centerpiece: the main showcase video as a large circular "dial" ----
  const DIAL_RADIUS = 2.3;
  function buildDial(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    cropTextureToSquare(texture, videoEl.videoWidth || 16, videoEl.videoHeight || 9);

    const group = buildCircleMesh(DIAL_RADIUS, texture);

    // A slim inner ring for a two-tier watch-case look.
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(DIAL_RADIUS - 0.18, 0.025, 16, 120),
      new THREE.MeshStandardMaterial({ color: 0xd4af6a, metalness: 0.7, roughness: 0.3, transparent: true, opacity: 0.6 })
    );
    innerRing.position.z = 0.02;
    group.add(innerRing);

    // Hour markers around the bezel.
    const markerGeo = new THREE.BoxGeometry(0.05, 0.22, 0.05);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const marker = new THREE.Mesh(markerGeo, gold);
      marker.position.set(Math.cos(angle) * (DIAL_RADIUS + 0.3), Math.sin(angle) * (DIAL_RADIUS + 0.3), 0);
      marker.rotation.z = angle;
      group.add(marker);
    }

    // Crown at 3 o'clock, like a real case.
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 16), gold);
    crown.rotation.z = Math.PI / 2;
    crown.position.set(DIAL_RADIUS + 0.22, 0, 0);
    group.add(crown);

    registerCircle(group, { baseX: 2.1, baseY: 0, baseZ: -1.2, radius: DIAL_RADIUS, bob: 0 });
    videoEl.play().catch(() => {});
  }

  const dialVideo = document.getElementById('product-video-2');
  if (dialVideo) {
    if (dialVideo.readyState >= 1) buildDial(dialVideo);
    else dialVideo.addEventListener('loadedmetadata', () => buildDial(dialVideo), { once: true });
  }

  // ---- Accent 1: the first clip, a smaller circular dial, lower-left ----
  const ACCENT_RADIUS = 1.25;
  function buildAccent(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    cropTextureToSquare(texture, videoEl.videoWidth || 16, videoEl.videoHeight || 9);

    const group = buildCircleMesh(ACCENT_RADIUS, texture);
    registerCircle(group, { baseX: -3.6, baseY: -1.85, baseZ: -1.1, radius: ACCENT_RADIUS, bob: 0.6 });
    videoEl.play().catch(() => {});
  }

  const accentVideo = document.getElementById('product-video');
  if (accentVideo) {
    if (accentVideo.readyState >= 1) buildAccent(accentVideo);
    else accentVideo.addEventListener('loadedmetadata', () => buildAccent(accentVideo), { once: true });
  }

  // ---- Slot A (upper-left): now plays the third clip ----
  const SLOT_A_RADIUS = 1.0;
  function buildSlotA(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    cropTextureToSquare(texture, videoEl.videoWidth || 16, videoEl.videoHeight || 9);

    const group = buildCircleMesh(SLOT_A_RADIUS, texture);
    registerCircle(group, { baseX: -3.3, baseY: 0.5, baseZ: -1.3, radius: SLOT_A_RADIUS, bob: 0.5 });
    videoEl.play().catch(() => {});
  }

  const slotAVideo = document.getElementById('product-video-3');
  if (slotAVideo) {
    if (slotAVideo.readyState >= 1) buildSlotA(slotAVideo);
    else slotAVideo.addEventListener('loadedmetadata', () => buildSlotA(slotAVideo), { once: true });
  }

  // ---- Slot B (lower-right) — still empty, reserved for a future video.
  // Swap a <video> element + build call in the same way once footage is ready. ----
  const slotB = buildCircleMesh(0.6, null);
  registerCircle(slotB, { baseX: 0.9, baseY: -2.8, baseZ: -0.8, radius: 0.6, bob: 0.7 });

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

    // Every circle stays flat-on to the camera — no spin, so whatever's
    // playing inside it is always fully, clearly visible. fitScale shrinks
    // + pulls the whole cluster toward center on narrow screens.
    circles.forEach((c, i) => {
      c.group.scale.setScalar(fitScale);
      c.group.position.set(
        c.baseX * fitScale,
        c.baseY + Math.sin(t * 0.6 + i * 1.3) * 0.1 * c.bob - scrollT * 3,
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
