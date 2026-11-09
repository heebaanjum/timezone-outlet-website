// Hero visuals: an ambient particle field in a WebGL canvas behind the
// text, plus the product video playing as a plain <video> element — no
// WebGL texture, no bezel, no panel, no mask of any kind — so it renders
// at full native quality and just overlaps the black hero background.
// A small JS-driven float keeps it drifting instead of sitting static.
(function () {
  const canvas = document.getElementById('hero-canvas');
  if (canvas && window.THREE) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 9);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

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

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const clock = new THREE.Clock();
    (function animateParticles() {
      particles.rotation.y = clock.getElapsedTime() * 0.02;
      renderer.render(scene, camera);
      requestAnimationFrame(animateParticles);
    })();
  }

  // ---- The reel: plain video element, playlist advanced on 'ended' ----
  const PLAYLIST = [
    'videos/watch-showcase.mp4',
    'videos/watch-showcase-2.mp4',
    'videos/watch-showcase-3.mp4',
    'videos/watch-showcase-4.mp4',
  ];
  const videoEl = document.getElementById('hero-reel');
  if (!videoEl) return;

  let playlistIndex = 0;
  function playTrack(i) {
    playlistIndex = i % PLAYLIST.length;
    videoEl.src = PLAYLIST[playlistIndex];
    videoEl.load();
    videoEl.play().catch(() => {});
  }
  videoEl.addEventListener('ended', () => playTrack(playlistIndex + 1));
  playTrack(0);

  // Gentle freeform drift + a light cursor parallax, applied as a plain
  // CSS transform directly on the video element.
  let mouseX = 0, mouseY = 0;
  window.addEventListener('mousemove', (e) => {
    mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
    mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
  });

  let scrollT = 0;
  window.addEventListener('scroll', () => {
    scrollT = Math.min(window.scrollY / window.innerHeight, 1.2);
  });

  const floatPhase = Math.random() * Math.PI * 2;
  const floatClock = (window.performance && performance.now) ? performance : Date;
  function animateReel() {
    const t = floatClock.now() / 1000;
    const bobX = Math.cos(t * 0.4 + floatPhase) * 10 + mouseX * 14;
    const bobY = Math.sin(t * 0.6 + floatPhase) * 16 - mouseY * 10 - scrollT * 90;
    const tilt = Math.sin(t * 0.3 + floatPhase) * 1.4;
    const opacity = Math.max(0, 1 - scrollT * 0.9);
    videoEl.style.transform = `translate3d(${bobX}px, ${bobY}px, 0) rotate(${tilt}deg)`;
    videoEl.style.opacity = opacity;
    requestAnimationFrame(animateReel);
  }
  animateReel();
})();
