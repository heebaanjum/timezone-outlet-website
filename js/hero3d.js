// Hero scene: the product video's own dark backdrop is keyed out in a
// shader (not cropped to any shape) so only the watch itself is visible —
// it sits directly against the page's black background with no frame,
// no float, no drift. Just the watch, floating in place like a 3D object.
(function () {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas || !window.THREE) return;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Ambient particle field for depth. Fixed pixel size (sizeAttenuation
  // off) so a particle that happens to land close to the camera can't
  // balloon into a big stray "sparkle" — every dot stays the same tiny size.
  const particleCount = 220;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 16;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMat = new THREE.PointsMaterial({
    color: 0xe7e7ea,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.4,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // ---- The reel: one static, keyed-out watch. No panel, no bezel. ----
  const PLAYLIST = [
    'videos/watch-showcase-2.mp4',
    'videos/watch-showcase-3.mp4',
    'videos/watch-showcase-4.mp4',
    'videos/watch-showcase.mp4',
  ];
  const PANEL_HEIGHT = 4.2;
  const PANEL_BASE = { x: 0, y: -0.35, z: -1 };

  const videoEl = document.getElementById('hero-reel');
  const reelGroup = new THREE.Group();
  scene.add(reelGroup);

  let texture = null;
  let mesh = null;
  let halfW = PANEL_HEIGHT * 0.5, halfH = PANEL_HEIGHT * 0.5;
  let fitScale = 1;
  let playlistIndex = 0;

  const vertexShader = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  // Keys out the video's own dark backdrop: pixels darker than
  // "threshold" become transparent, with a soft feather so the cutout
  // edge isn't jagged — leaves just the watch itself. A radial vignette
  // on top also clears the frame's outer border regardless of brightness,
  // since some clips have a bright lens-flare/glint near a corner of their
  // background that the luma key alone wouldn't catch (only dark pixels
  // get keyed; a bright background highlight would otherwise survive).
  const fragmentShader = `
    uniform sampler2D map;
    uniform float threshold;
    uniform float feather;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(map, vUv);
      float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
      float alpha = smoothstep(threshold, threshold + feather, luma);

      vec2 edgeDist = abs(vUv - 0.5) * 2.0;
      float edge = max(edgeDist.x, edgeDist.y);
      float vignette = 1.0 - smoothstep(0.58, 0.88, edge);
      alpha *= vignette;

      if (alpha < 0.01) discard;
      gl_FragColor = vec4(tex.rgb, alpha);
    }
  `;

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
    reelGroup.scale.setScalar(fitScale);
    reelGroup.position.set(PANEL_BASE.x * fitScale, PANEL_BASE.y * fitScale, PANEL_BASE.z);
  }

  function rebuildGeometry(aspect) {
    halfH = PANEL_HEIGHT / 2;
    const width = PANEL_HEIGHT * aspect;
    halfW = width / 2;
    const geometry = new THREE.PlaneGeometry(width, PANEL_HEIGHT);

    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    } else {
      const material = new THREE.ShaderMaterial({
        uniforms: { map: { value: texture }, threshold: { value: 0.22 }, feather: { value: 0.2 } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      });
      mesh = new THREE.Mesh(geometry, material);
      reelGroup.add(mesh);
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
    rebuildGeometry(aspect);
  });
  videoEl.addEventListener('ended', () => playTrack(playlistIndex + 1));

  if (videoEl) {
    texture = new THREE.VideoTexture(videoEl);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    rebuildGeometry(16 / 9);
    playTrack(0);
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    computeFitScale();
  }
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  function animate() {
    particles.rotation.y = clock.getElapsedTime() * 0.02;
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();
})();
