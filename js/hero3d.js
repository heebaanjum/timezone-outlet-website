// Abstract 3D "watch gear" hero scene — rotating gold rings + particles.
(function () {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas || !window.THREE) return;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Lighting
  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const key = new THREE.DirectionalLight(0xd4af6a, 1.4);
  key.position.set(5, 6, 8);
  scene.add(key);
  const rim = new THREE.PointLight(0xffffff, 0.6);
  rim.position.set(-6, -4, 4);
  scene.add(rim);

  const gold = new THREE.MeshStandardMaterial({
    color: 0xd4af6a,
    metalness: 0.85,
    roughness: 0.25,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x1c1c1e,
    metalness: 0.6,
    roughness: 0.4,
  });

  const group = new THREE.Group();
  scene.add(group);

  // Concentric "bezel" rings, like a watch face viewed edge-on
  const ringDefs = [
    { r: 2.6, tube: 0.07, mat: gold },
    { r: 2.1, tube: 0.045, mat: dark },
    { r: 1.6, tube: 0.05, mat: gold },
  ];
  const rings = ringDefs.map((def) => {
    const geo = new THREE.TorusGeometry(def.r, def.tube, 24, 120);
    const mesh = new THREE.Mesh(geo, def.mat);
    group.add(mesh);
    return mesh;
  });

  // Hour markers around the outer ring
  const markerGeo = new THREE.BoxGeometry(0.05, 0.22, 0.05);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const marker = new THREE.Mesh(markerGeo, gold);
    marker.position.set(Math.cos(angle) * 2.35, Math.sin(angle) * 2.35, 0);
    marker.rotation.z = angle;
    group.add(marker);
  }

  // Watch hands
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), gold);
  hourHand.position.y = 0.5;
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.5, 0.045), gold);
  minuteHand.position.y = 0.75;
  const handPivot = new THREE.Group();
  const handPivot2 = new THREE.Group();
  handPivot.add(hourHand);
  handPivot2.add(minuteHand);
  group.add(handPivot, handPivot2);

  // Fine particle field for depth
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

  group.rotation.x = 0.25;
  group.position.x = 1.8;

  // Floating 3D video panels — framed like gold-bezel display screens,
  // arranged asymmetrically (classic luxury-boutique composition) so they
  // never overlap each other or the watch rings.
  const videoGroup = new THREE.Group();
  scene.add(videoGroup);
  const videoPanels = []; // { mesh, basePos, baseRotY, phase, floatSpeed, floatAmp, mouseAmt }

  function makeVideoPanel(videoEl, opts) {
    if (!videoEl) return;
    const build = () => {
      const texture = new THREE.VideoTexture(videoEl);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;

      const vw = videoEl.videoWidth || 16;
      const vh = videoEl.videoHeight || 9;
      let panelWidth, panelHeight;

      if (opts.square) {
        // Center-crop the video to a 1:1 square via UV repeat/offset.
        panelWidth = panelHeight = opts.size;
        if (vw > vh) {
          texture.repeat.set(vh / vw, 1);
          texture.offset.set((1 - vh / vw) / 2, 0);
        } else {
          texture.repeat.set(1, vw / vh);
          texture.offset.set(0, (1 - vw / vh) / 2);
        }
      } else {
        panelHeight = opts.size;
        panelWidth = panelHeight * (vw / vh);
      }

      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(panelWidth + 0.14, panelHeight + 0.14, 0.08),
        gold
      );
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(panelWidth, panelHeight),
        new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
      );
      screen.position.z = 0.045;

      const mesh = new THREE.Group();
      mesh.add(frame, screen);
      mesh.position.set(...opts.position);
      mesh.rotation.y = opts.rotationY;
      videoGroup.add(mesh);

      videoPanels.push({
        mesh,
        baseY: opts.position[1],
        baseRotY: opts.rotationY,
        phase: opts.phase,
        floatSpeed: opts.floatSpeed,
        floatAmp: opts.floatAmp,
        mouseAmt: opts.mouseAmt,
      });

      videoEl.play().catch(() => {});
    };

    if (videoEl.readyState >= 1) build();
    else videoEl.addEventListener('loadedmetadata', build, { once: true });
  }

  // Primary panel: the original showcase clip, wide, lower-left, closest to camera.
  makeVideoPanel(document.getElementById('product-video'), {
    square: false,
    size: 2.0,
    position: [-3.8, -1.85, -1.4],
    rotationY: 0.45,
    phase: 0,
    floatSpeed: 0.6,
    floatAmp: 0.1,
    mouseAmt: 0.2,
  });

  // Secondary panel: new clip, cropped square, tucked in the top-right
  // corner — clear of the headline (top-left) and the ring's bulk.
  makeVideoPanel(document.getElementById('product-video-2'), {
    square: true,
    size: 1.7,
    position: [4.3, 2.2, 0.4],
    rotationY: -0.35,
    phase: 2.1,
    floatSpeed: 0.5,
    floatAmp: 0.09,
    mouseAmt: 0.14,
  });

  let mouseX = 0, mouseY = 0;
  window.addEventListener('mousemove', (e) => {
    mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
    mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
  });

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  let scrollT = 0;
  window.addEventListener('scroll', () => {
    scrollT = Math.min(window.scrollY / window.innerHeight, 1.2);
  });

  function animate() {
    const t = clock.getElapsedTime();
    group.rotation.y = t * 0.15 + mouseX * 0.3;
    group.rotation.x = 0.25 + mouseY * 0.15;
    rings[1].rotation.z = -t * 0.4;
    handPivot.rotation.z = -t * 0.25;
    handPivot2.rotation.z = -t * 0.6;
    particles.rotation.y = t * 0.02;

    // push the piece away / fade as user scrolls past hero
    group.position.y = -scrollT * 3;
    group.position.z = -scrollT * 2;
    camera.position.x = 1.5 * scrollT;

    videoPanels.forEach((p) => {
      p.mesh.rotation.y = p.baseRotY + Math.sin(t * p.floatSpeed + p.phase) * 0.12 + mouseX * p.mouseAmt;
      p.mesh.rotation.x = Math.sin(t * p.floatSpeed * 0.7 + p.phase) * 0.05 - mouseY * (p.mouseAmt * 0.4);
      p.mesh.position.y = p.baseY + Math.sin(t * p.floatSpeed * 1.5 + p.phase) * p.floatAmp;
    });
    videoGroup.position.y = -scrollT * 3;
    videoGroup.position.z = -scrollT * 2;

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();
})();
