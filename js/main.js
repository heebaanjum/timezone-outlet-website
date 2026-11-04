// GSAP scroll reveals + 3D tilt-on-hover for product cards + nav/footer bits.
document.getElementById('year').textContent = new Date().getFullYear();

// Mobile nav: burger toggles the links dropdown; close on link click or
// on resize back to desktop width.
(function () {
  const burger = document.getElementById('nav-burger');
  const links = document.getElementById('nav-links');
  if (!burger || !links) return;

  function closeMenu() {
    links.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
  }
  function toggleMenu() {
    const open = links.classList.toggle('is-open');
    burger.setAttribute('aria-expanded', String(open));
  }

  burger.addEventListener('click', toggleMenu);
  links.querySelectorAll('a').forEach((a) => a.addEventListener('click', closeMenu));
  window.addEventListener('resize', () => {
    if (window.innerWidth > 640) closeMenu();
  });
})();

// Safety net: some browsers pause autoplay video under certain conditions
// (tab backgrounding, power saving). Resume on first interaction so the
// hero video panels never get stuck on a blank frame.
function ensureVideosPlaying() {
  document.querySelectorAll('video').forEach((v) => {
    if (v.paused) v.play().catch(() => {});
  });
}
ensureVideosPlaying();
setTimeout(ensureVideosPlaying, 1000);
['click', 'touchstart', 'scroll', 'visibilitychange'].forEach((evt) => {
  window.addEventListener(evt, ensureVideosPlaying, { passive: true });
});

if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);

  gsap.from('.hero__wordmark, .hero__title, .hero__actions', {
    opacity: 0,
    y: 24,
    duration: 0.9,
    stagger: 0.12,
    ease: 'power2.out',
    delay: 0.2,
  });

  gsap.utils.toArray('.section__head, .contact__inner').forEach((el) => {
    gsap.fromTo(
      el,
      { opacity: 0, y: 30 },
      {
        opacity: 1,
        y: 0,
        duration: 0.8,
        ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 85%' },
      }
    );
  });
}

function revealCards() {
  const cards = document.querySelectorAll('.card.reveal');
  if (window.gsap && window.ScrollTrigger) {
    gsap.fromTo(
      cards,
      { opacity: 0, y: 30 },
      {
        opacity: 1,
        y: 0,
        duration: 0.6,
        stagger: 0.06,
        ease: 'power2.out',
        overwrite: true,
      }
    );
  } else {
    cards.forEach((c) => c.classList.add('is-visible'));
  }
  attachTilt(cards);
}

function attachTilt(cards) {
  const MAX_TILT = 10;
  cards.forEach((card) => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.transform = `rotateX(${(-py * MAX_TILT).toFixed(2)}deg) rotateY(${(px * MAX_TILT).toFixed(2)}deg) translateZ(10px)`;
    });
    card.addEventListener('mouseleave', () => {
      card.style.transform = 'rotateX(0deg) rotateY(0deg) translateZ(0px)';
    });
  });
}

window.addEventListener('catalogue:rendered', revealCards);
