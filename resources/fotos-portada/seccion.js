(() => {
  const section = document.getElementById('fotos-invitados');
  const reveal = section.closest('.photo-reveal');
  const openings = section.querySelectorAll('[data-photo-opening]');
  const clip = reveal.querySelector('.photo-reveal__clip');
  const notice = document.getElementById('photo-opening-status');
  const retry = document.getElementById('photo-opening-retry');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const initialCheck = photoUploadAvailability.check(API_URL);

  function scrollToPhotos(availability) {
    if (reducedMotion.matches) return;

    const interruption = new AbortController();
    const listenerOptions = { passive: true, signal: interruption.signal };
    const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab', 'Escape'];
    let frame;
    let startDelay;

    function stop() {
      clearTimeout(startDelay);
      cancelAnimationFrame(frame);
      interruption.abort();
    }

    function startScroll() {
      const startY = window.scrollY;
      const distance = reveal.getBoundingClientRect().top;
      if (distance <= 0) {
        stop();
        return;
      }

      const duration = Math.min(10_000, Math.max(2_800, distance / 1.45));
      const startTime = performance.now();

      function advance(now) {
        if (reducedMotion.matches) {
          stop();
          return;
        }

        const progress = Math.min((now - startTime) / duration, 1);
        const eased = progress * progress * (3 - 2 * progress);
        if (progress < 1) {
          window.scrollTo({ top: startY + distance * eased, behavior: 'instant' });
          frame = requestAnimationFrame(advance);
        } else {
          reveal.scrollIntoView({ block: 'start', behavior: 'instant' });
          stop();
        }
      }

      frame = requestAnimationFrame(advance);
    }

    for (const event of ['wheel', 'touchstart', 'pointerdown', 'pagehide']) {
      window.addEventListener(event, stop, listenerOptions);
    }
    window.addEventListener('keydown', (event) => {
      if (scrollKeys.includes(event.key)) stop();
    }, listenerOptions);

    availability.then((state) => {
      if (interruption.signal.aborted) return;
      if (state?.phase === 'open') startDelay = setTimeout(startScroll, 1_100);
      else stop();
    });
  }

  scrollToPhotos(initialCheck);

  function photoTimestamp(url) {
    // R2 organiza las claves por nombre. Las subidas de esta API llevan la fecha al final.
    return Number(url.pathname.match(/-(\d{13})\.[^/]+$/)?.[1] ?? 0);
  }

  async function loadPreview() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 80_000);
    try {
      const response = await fetch(`${API_URL}/media`, { signal: controller.signal });
      if (!response.ok) return;
      const entries = await response.json();
      if (!Array.isArray(entries)) return;

      const urls = [...new Set(entries)].flatMap((entry) => {
        if (typeof entry !== 'string') return [];
        try {
          const url = new URL(entry);
          return url.protocol === 'https:' || url.origin === API_URL ? [url] : [];
        } catch {
          return [];
        }
      });
      urls.sort((first, second) => photoTimestamp(second) - photoTimestamp(first));

      for (const [index, url] of urls.slice(0, openings.length).entries()) {
        const image = new Image();
        image.alt = 'Foto compartida por los invitados';
        image.decoding = 'async';
        image.onload = () => openings[index].replaceChildren(image);
        image.src = url.href;
      }
    } catch {
      // Las imágenes incluidas en la portada permanecen visibles si R2 o la API no responden.
    } finally {
      clearTimeout(timeout);
    }
  }

  const canObserve = 'IntersectionObserver' in window;
  let visible = !canObserve;
  let availability;
  let opening = false;
  let revealed = false;
  let playbackTimeout;

  function showPhotos() {
    if (revealed) return;
    revealed = true;
    clearTimeout(playbackTimeout);
    if (!clip.paused) clip.pause();
    reveal.classList.remove('is-locked');
    loadPreview();
  }

  function openLock() {
    if (!visible || opening) return;
    if (availability?.phase !== 'open' && availability?.phase !== 'closed') return;
    opening = true;
    observer?.disconnect();

    if (availability.phase === 'closed') {
      document.getElementById('photo-upload-link').hidden = true;
      document.getElementById('photo-gallery-link').hidden = false;
      showPhotos();
      return;
    }

    notice.hidden = true;
    if (reducedMotion.matches || clip.canPlayType('video/mp4') === '') {
      showPhotos();
      return;
    }
    // Always reveal the photos if playback is blocked or stalls.
    playbackTimeout = setTimeout(showPhotos, 6_000);
    clip.addEventListener('ended', showPhotos, { once: true });
    clip.addEventListener('error', showPhotos, { once: true });
    clip.src = clip.dataset.src;
    clip.muted = true;
    clip.play().catch(showPhotos);
  }

  function applyAvailability(state) {
    availability = state;
    retry.hidden = Boolean(state && state.phase !== 'unavailable');
    if (state?.phase === 'scheduled') {
      notice.textContent = photoUploadAvailability.openingMessage(state.opensAt);
    } else if (!state || state.phase === 'unavailable') {
      notice.textContent = 'No se pudo consultar cuándo abren las fotos.';
    } else {
      openLock();
    }
  }

  function refreshAvailability() {
    retry.hidden = true;
    notice.textContent = 'Consultando la apertura de las fotos…';
    photoUploadAvailability.check(API_URL, true).then(applyAvailability);
  }

  const observer = canObserve ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= .35;
    openLock();
  }, { threshold: .35 }) : null;
  observer?.observe(clip);
  retry.addEventListener('click', refreshAvailability);
  initialCheck.then((state) => {
    applyAvailability(state);
    photoUploadAvailability.atOpening(state, refreshAvailability);
  });
})();
