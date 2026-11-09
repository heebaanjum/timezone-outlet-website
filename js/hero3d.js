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

  // ---- Responsive fit: every circle below registers its base (desktop)
  // position/radius here, and fitScale (recomputed on resize) shrinks +
  // pulls the whole cluster toward center so nothing spills off narrow
  // screens. All circles share one scale so proportions stay consistent. ----
  const circleGroup = new THREE.Group();
  scene.add(circleGroup);
  const circles = []; // { group, baseX, baseY, baseZ, radius, bob }
  let fitScale = 1;
  let slotACircle = null; // set once slotA registers; declared early so registerCircle (called by the very first circle, synchronously if its video is already cached) can safely reference it

  function computeFitScale() {
    const aspect = window.innerWidth / window.innerHeight;
    const vFovHalf = (camera.fov * Math.PI) / 180 / 2;
    const horizHalfTan = Math.tan(vFovHalf) * aspect;
    const margin = 0.94; // small breathing gap from the edge

    let scale = 1;
    circles.forEach((c) => {
      if (c.anchored) return; // position is DOM-derived each resize, not a fixed world offset
      const dist = camera.position.z - c.baseZ;
      const halfW = dist * horizHalfTan * margin;
      const needed = Math.abs(c.baseX) + c.radius * 1.08;
      scale = Math.min(scale, halfW / needed);
    });
    fitScale = Math.min(1, scale);
  }

  function registerCircle(group, { baseX, baseY, baseZ, radius, bob = 0, anchored = false }) {
    circleGroup.add(group);
    const entry = { group, baseX, baseY, baseZ, radius, bob, anchored };
    circles.push(entry);
    computeFitScale();
    updateSlotAAnchor(); // other circles loading later can shift fitScale; keep slotA in sync
    return entry;
  }

  // Converts a CSS pixel coordinate into the world-space point lying on the
  // z = targetZ plane, using the camera's actual current fov/aspect. This
  // lets a circle be pinned to a real measured DOM box (e.g. "just below the
  // headline") so it can never overlap it, at any window size or aspect —
  // unlike a fixed world offset, which drifts in screen space as the
  // viewport dimensions change.
  function screenToWorldAtZ(px, py, targetZ) {
    // This can run outside the render loop (on resize, or right after a
    // circle registers), when the renderer hasn't had a frame to refresh
    // the camera's world/projection matrices itself — update them
    // explicitly so unproject() always reflects the current camera state.
    camera.updateMatrixWorld(true);
    const ndcX = (px / window.innerWidth) * 2 - 1;
    const ndcY = -(py / window.innerHeight) * 2 + 1;
    const dir = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
    const t = (targetZ - camera.position.z) / dir.z;
    return camera.position.clone().addScaledVector(dir, t);
  }

  // ---- Reusable circle builder: a video (or empty) face + silver bezel ----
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
      new THREE.MeshStandardMaterial({ color: 0xe7e7ea, metalness: 0.6, roughness: 0.25, transparent: true, opacity: 0.6 })
    );
    innerRing.position.z = 0.02;
    group.add(innerRing);

    // Hour markers around the bezel.
    const markerGeo = new THREE.BoxGeometry(0.05, 0.22, 0.05);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const marker = new THREE.Mesh(markerGeo, silver);
      marker.position.set(Math.cos(angle) * (DIAL_RADIUS + 0.3), Math.sin(angle) * (DIAL_RADIUS + 0.3), 0);
      marker.rotation.z = angle;
      group.add(marker);
    }

    // Crown at 3 o'clock, like a real case.
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 16), silver);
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
    registerCircle(group, { baseX: -3.9, baseY: -2.15, baseZ: -1.1, radius: ACCENT_RADIUS, bob: 0.6 });
    videoEl.play().catch(() => {});
  }

  const accentVideo = document.getElementById('product-video');
  if (accentVideo) {
    if (accentVideo.readyState >= 1) buildAccent(accentVideo);
    else accentVideo.addEventListener('loadedmetadata', () => buildAccent(accentVideo), { once: true });
  }

  // ---- Slot A (upper-left): plays the third clip. Pinned to the measured
  // bottom-left corner of the headline text (DOM-anchored, see
  // screenToWorldAtZ) instead of a fixed world offset, so it can never
  // drift into the text on wide/tall screens the way a static position did. ----
  const SLOT_A_RADIUS = 1.0;
  const SLOT_A_BASE_Z = -1.3;

  function updateSlotAAnchor() {
    if (!slotACircle) return;
    const heroTop = document.querySelector('.hero__top');
    if (!heroTop) return;
    const rect = heroTop.getBoundingClientRect();

    const dist = camera.position.z - SLOT_A_BASE_Z;
    const vFovHalf = (camera.fov * Math.PI) / 180 / 2;
    const worldPerPixelY = (2 * dist * Math.tan(vFovHalf)) / window.innerHeight;
    const radiusPx = (SLOT_A_RADIUS * fitScale) / worldPerPixelY;
    const marginPx = 22;

    const targetPx = rect.left + radiusPx * 0.85;
    const targetPy = rect.bottom + marginPx + radiusPx;
    const world = screenToWorldAtZ(targetPx, targetPy, SLOT_A_BASE_Z);
    slotACircle.baseX = world.x;
    slotACircle.baseY = world.y;
  }

  function buildSlotA(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    cropTextureToSquare(texture, videoEl.videoWidth || 16, videoEl.videoHeight || 9);

    const group = buildCircleMesh(SLOT_A_RADIUS, texture);
    slotACircle = registerCircle(group, { baseX: -3.3, baseY: 0.5, baseZ: SLOT_A_BASE_Z, radius: SLOT_A_RADIUS, bob: 0.5, anchored: true });
    updateSlotAAnchor();
    videoEl.play().catch(() => {});
  }

  const slotAVideo = document.getElementById('product-video-3');
  if (slotAVideo) {
    if (slotAVideo.readyState >= 1) buildSlotA(slotAVideo);
    else slotAVideo.addEventListener('loadedmetadata', () => buildSlotA(slotAVideo), { once: true });
  }

  // ---- Slot B (lower-right): plays the fourth clip ----
  const SLOT_B_RADIUS = 0.6;
  function buildSlotB(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    cropTextureToSquare(texture, videoEl.videoWidth || 16, videoEl.videoHeight || 9);

    const group = buildCircleMesh(SLOT_B_RADIUS, texture);
    registerCircle(group, { baseX: 0.9, baseY: -2.8, baseZ: -0.8, radius: SLOT_B_RADIUS, bob: 0.7 });
    videoEl.play().catch(() => {});
  }

  const slotBVideo = document.getElementById('product-video-4');
  if (slotBVideo) {
    if (slotBVideo.readyState >= 1) buildSlotB(slotBVideo);
    else slotBVideo.addEventListener('loadedmetadata', () => buildSlotB(slotBVideo), { once: true });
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
    updateSlotAAnchor();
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
    // fitScale already shrinks + pulls circles toward center horizontally
    // on narrow screens; apply it to Y too (uniform zoom of the whole
    // cluster toward its center), so a tall narrow phone gets a genuinely
    // tighter group instead of one that's merely smaller but still spread
    // across the full height.
    circles.forEach((c, i) => {
      c.group.scale.setScalar(fitScale);
      c.group.position.set(
        c.anchored ? c.baseX : c.baseX * fitScale,
        (c.anchored ? c.baseY : c.baseY * fitScale) + Math.sin(t * 0.6 + i * 1.3) * 0.1 * c.bob - scrollT * 3,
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
