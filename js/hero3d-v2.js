// V2 hero: instead of an abstract gold-ring "clock", the centerpiece IS a
// watch video — a circular display inside a gold bezel, like a real dial.
// A second clip sits as a smaller framed accent panel on the left.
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

  // Ambient particle field for depth (kept from v1 for consistency).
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

  // Base (desktop) layout — on narrow screens these get uniformly scaled
  // down and pulled toward center by fitScale (see computeFitScale) so both
  // circles always stay inside the frame instead of spilling off the edges.
  const DIAL_BASE_X = 2.1, DIAL_BASE_Z = -1.2, DIAL_RADIUS = 2.3;
  const ACCENT_BASE_X = -3.6, ACCENT_BASE_Y = -1.85, ACCENT_BASE_Z = -1.1, ACCENT_RADIUS = 1.25;
  let fitScale = 1;

  function computeFitScale() {
    const aspect = window.innerWidth / window.innerHeight;
    const vFovHalf = (camera.fov * Math.PI) / 180 / 2;
    const horizHalfTan = Math.tan(vFovHalf) * aspect;
    const margin = 0.94; // keep a small breathing gap from the edge

    const distDial = camera.position.z - DIAL_BASE_Z;
    const halfWDial = distDial * horizHalfTan * margin;
    const scaleDial = Math.min(1, halfWDial / (Math.abs(DIAL_BASE_X) + DIAL_RADIUS * 1.08));

    const distAccent = camera.position.z - ACCENT_BASE_Z;
    const halfWAccent = distAccent * horizHalfTan * margin;
    const scaleAccent = Math.min(1, halfWAccent / (Math.abs(ACCENT_BASE_X) + ACCENT_RADIUS * 1.08));

    fitScale = Math.min(scaleDial, scaleAccent);
  }
  computeFitScale();

  // ---- Centerpiece: circular "video dial" where the rings used to be ----
  const dialGroup = new THREE.Group();
  scene.add(dialGroup);

  let dialReady = false;
  function buildDial(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;

    const vw = videoEl.videoWidth || 16;
    const vh = videoEl.videoHeight || 9;
    if (vw > vh) {
      texture.repeat.set(vh / vw, 1);
      texture.offset.set((1 - vh / vw) / 2, 0);
    } else {
      texture.repeat.set(1, vw / vh);
      texture.offset.set(0, (1 - vw / vh) / 2);
    }

    const radius = DIAL_RADIUS;

    // The video, clipped to a circle — a real "dial" instead of a flat clock face.
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 64),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
    );
    dialGroup.add(face);

    // Gold bezel ring around the video.
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.03, 0.09, 24, 120), gold);
    dialGroup.add(bezel);

    // A slim inner ring for a two-tier watch-case look.
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius - 0.18, 0.025, 16, 120),
      new THREE.MeshStandardMaterial({ color: 0xd4af6a, metalness: 0.7, roughness: 0.3, transparent: true, opacity: 0.6 })
    );
    innerRing.position.z = 0.02;
    dialGroup.add(innerRing);

    // Hour markers around the bezel, same brand language as v1.
    const markerGeo = new THREE.BoxGeometry(0.05, 0.22, 0.05);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const marker = new THREE.Mesh(markerGeo, gold);
      marker.position.set(Math.cos(angle) * (radius + 0.3), Math.sin(angle) * (radius + 0.3), 0);
      marker.rotation.z = angle;
      dialGroup.add(marker);
    }

    // Crown at 3 o'clock, like a real case.
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 16), gold);
    crown.rotation.z = Math.PI / 2;
    crown.position.set(radius + 0.22, 0, 0);
    dialGroup.add(crown);

    videoEl.play().catch(() => {});
    dialReady = true;
  }

  const dialVideo = document.getElementById('product-video-2');
  if (dialVideo) {
    if (dialVideo.readyState >= 1) buildDial(dialVideo);
    else dialVideo.addEventListener('loadedmetadata', () => buildDial(dialVideo), { once: true });
  }

  // ---- Accent: the first clip, a smaller circular "dial" — same language
  // as the centerpiece, just scaled down, lower-left. ----
  const videoGroup = new THREE.Group();
  scene.add(videoGroup);
  let accentPanel = null;

  function buildAccentPanel(videoEl) {
    const texture = new THREE.VideoTexture(videoEl);
    texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;

    const vw = videoEl.videoWidth || 16;
    const vh = videoEl.videoHeight || 9;
    if (vw > vh) {
      texture.repeat.set(vh / vw, 1);
      texture.offset.set((1 - vh / vw) / 2, 0);
    } else {
      texture.repeat.set(1, vw / vh);
      texture.offset.set(0, (1 - vw / vh) / 2);
    }

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(ACCENT_RADIUS, 56),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
    );

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(ACCENT_RADIUS + 0.02, 0.06, 20, 100), gold);

    accentPanel = new THREE.Group();
    accentPanel.add(face, bezel);
    videoGroup.add(accentPanel);

    videoEl.play().catch(() => {});
  }

  const accentVideo = document.getElementById('product-video');
  if (accentVideo) {
    if (accentVideo.readyState >= 1) buildAccentPanel(accentVideo);
    else accentVideo.addEventListener('loadedmetadata', () => buildAccentPanel(accentVideo), { once: true });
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

    // Dial stays flat-on to the camera — no spin, so the video itself (and
    // whatever motion is in the footage) is always fully, clearly visible.
    // fitScale shrinks + pulls both circles toward center on narrow screens
    // so they never spill off the edge of the frame.
    dialGroup.scale.setScalar(fitScale);
    dialGroup.position.set(DIAL_BASE_X * fitScale, -scrollT * 3, DIAL_BASE_Z - scrollT * 2);

    particles.rotation.y = t * 0.02;
    camera.position.x = 1.5 * scrollT;

    if (accentPanel) {
      // Flat-on, like the main dial — no spin, so the clip stays fully visible.
      accentPanel.scale.setScalar(fitScale);
      accentPanel.position.set(
        ACCENT_BASE_X * fitScale,
        ACCENT_BASE_Y + Math.sin(t * 0.6) * 0.1,
        ACCENT_BASE_Z
      );
    }
    videoGroup.position.y = -scrollT * 3;
    videoGroup.position.z = -scrollT * 2;

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();
})();
