/* CampusRide Pre-Loader Startup Intro Controller
 * Executes synchronously at the top of <body> BEFORE the #app loading screen renders,
 * selects portrait (9:16) vs desktop (16:9) role video, and plays once per session.
 */
(function () {
  if (window.__crIntroBooted) return;
  window.__crIntroBooted = true;

  const VERSION_TAG = '2026-12-14-8';
  const callbacks = [];
  let finished = false;
  let active = false;

  function isDownloadPortalPath() {
    try {
      const p = window.location.pathname || '/';
      return (
        p === '/apk-9f4k2m7q8w3x5r1n6v' || p === '/apk-9f4k2m7q8w3x5r1n6v/' ||
        p === '/exe-7h3p8z2c9t4b6m1y5d' || p === '/exe-7h3p8z2c9t4b6m1y5d/' ||
        p.startsWith('/downloads/')
      );
    } catch {
      return false;
    }
  }

  function detectAppRole() {
    if (window.CAMPUSRIDE_LOCKED_ROLE) return String(window.CAMPUSRIDE_LOCKED_ROLE).toLowerCase();
    try {
      const host = (window.location.hostname || '').toLowerCase();
      const path = (window.location.pathname || '').toLowerCase();
      const hash = (window.location.hash || '').toLowerCase();
      const qsRole = (new URLSearchParams(window.location.search || '').get('role') || '').toLowerCase();
      if (host.startsWith('driver.') || host.includes('-driver') || path.includes('/driver') || hash.includes('/driver')) return 'driver';
      if (host.startsWith('parent.') || host.includes('-parent') || path.includes('/parent') || hash.includes('/parent')) return 'parent';
      if (host.startsWith('staff.') || host.includes('-staff') || path.includes('/staff') || hash.includes('/staff')) return 'staff';
      if (host.startsWith('admin.') || host.includes('-admin') || path.includes('/admin') || hash.includes('/admin')) return 'admin';
      if (qsRole === 'driver' || qsRole === 'parent' || qsRole === 'staff' || qsRole === 'admin') return qsRole;
      const savedRole = (localStorage.getItem('campusride_app_role') || '').toLowerCase();
      if (savedRole === 'driver' || savedRole === 'parent' || savedRole === 'staff' || savedRole === 'admin') return savedRole;
    } catch {}
    return '';
  }

  function isPhonePortrait() {
    try {
      const vw = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
      const vh = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0);
      if (vh > vw) return true;
      if (window.CAMPUSRIDE_MOBILE_MODE && vw < 768) return true;
    } catch {}
    return false;
  }

  function flushCallbacks() {
    while (callbacks.length > 0) {
      const fn = callbacks.shift();
      try { if (typeof fn === 'function') fn(); } catch {}
    }
  }

  window.CampusRideIntro = {
    isActive: () => active && !finished,
    onDone: (cb) => {
      if (typeof cb !== 'function') return;
      if (!active || finished) {
        cb();
      } else {
        callbacks.push(cb);
      }
    }
  };

  if (isDownloadPortalPath()) {
    finished = true;
    return;
  }

  try {
    if (sessionStorage.getItem('campusride_intro_played') === '1') {
      finished = true;
      return;
    }
    sessionStorage.setItem('campusride_intro_played', '1');
  } catch {}

  if (!document.body || document.getElementById('cr-startup-intro-overlay')) {
    finished = true;
    return;
  }

  active = true;
  const role = detectAppRole() || 'campus';
  const portrait = isPhonePortrait();
  const suffix = portrait ? '-mobile' : '';
  const videoSrc = `/assets/intro-${role}${suffix}.mp4?v=${VERSION_TAG}`;
  const soundPromptText = portrait ? '🔇 Tap Anywhere for Sound' : '🔇 Click Anywhere for Sound';

  const overlay = document.createElement('div');
  overlay.id = 'cr-startup-intro-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;background:#03070d;display:flex;align-items:center;justify-content:center;overflow:hidden;margin:0;padding:0;transition:opacity 0.36s ease;';
  overlay.innerHTML = `
    <video
      id="cr-startup-intro-video"
      src="${videoSrc}"
      poster="data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs="
      autoplay
      playsinline
      webkit-playsinline
      preload="auto"
      style="width:100%;height:100%;object-fit:cover;object-position:center center;background:#03070d;pointer-events:none;display:block;margin:0;padding:0;opacity:0;transition:opacity 0.16s ease;"
    ></video>
    <button
      type="button"
      id="cr-intro-sound-btn"
      style="display:none;position:fixed;top:18px;right:18px;z-index:100000;padding:7px 13px;border-radius:999px;background:rgba(15,23,42,0.78);color:#e2e8f0;border:1px solid rgba(148,163,184,0.35);font-size:12px;font-weight:700;font-family:Inter,sans-serif;cursor:pointer;backdrop-filter:blur(8px);"
    >${soundPromptText}</button>
    <button
      type="button"
      id="cr-intro-skip-btn"
      style="position:fixed;bottom:22px;right:22px;z-index:100000;padding:7px 14px;border-radius:999px;background:rgba(15,23,42,0.72);color:#cbd5e1;border:1px solid rgba(148,163,184,0.28);font-size:12px;font-weight:700;font-family:Inter,sans-serif;cursor:pointer;backdrop-filter:blur(8px);"
    >Skip ›</button>
  `;

  document.body.appendChild(overlay);

  const video = document.getElementById('cr-startup-intro-video');
  const soundBtn = document.getElementById('cr-intro-sound-btn');
  const skipBtn = document.getElementById('cr-intro-skip-btn');

  let loadFailSafe = null;
  let playFailSafe = null;

  const enableSound = () => {
    try {
      if (video) {
        video.defaultMuted = false;
        video.muted = false;
        video.volume = 1.0;
        if (video.paused) {
          const r = video.play();
          if (r && typeof r.catch === 'function') r.catch(() => {});
        }
      }
      if (soundBtn) soundBtn.style.display = 'none';
    } catch {}
  };

  const removeGestureUnlock = () => {
    document.removeEventListener('pointerdown', enableSound, true);
    document.removeEventListener('click', enableSound, true);
    document.removeEventListener('touchstart', enableSound, true);
    document.removeEventListener('keydown', enableSound, true);
  };

  const finishIntro = () => {
    if (finished) return;
    finished = true;
    active = false;
    removeGestureUnlock();
    if (loadFailSafe) clearTimeout(loadFailSafe);
    if (playFailSafe) clearTimeout(playFailSafe);
    try { if (video) video.pause(); } catch {}
    overlay.style.opacity = '0';
    setTimeout(() => {
      try { overlay.remove(); } catch {}
      flushCallbacks();
    }, 340);
  };

  if (skipBtn) skipBtn.onclick = (e) => { e.stopPropagation(); finishIntro(); };
  if (soundBtn) soundBtn.onclick = (e) => { e.stopPropagation(); enableSound(); };

  loadFailSafe = setTimeout(finishIntro, 4800);

  if (!video) {
    finishIntro();
    return;
  }

  const revealVideo = () => {
    try { if (video) video.style.opacity = '1'; } catch {}
  };

  video.addEventListener('playing', () => {
    revealVideo();
    if (loadFailSafe) { clearTimeout(loadFailSafe); loadFailSafe = null; }
    if (!playFailSafe) {
      playFailSafe = setTimeout(finishIntro, 5200);
    }
  }, { once: true });

  video.addEventListener('timeupdate', () => {
    if (video.currentTime > 0) revealVideo();
  });

  video.addEventListener('ended', finishIntro, { once: true });
  video.addEventListener('error', finishIntro, { once: true });

  const tryPlayUnmuted = (allowRetry) => {
    try {
      video.defaultMuted = false;
      video.muted = false;
      video.volume = 1.0;
      const p = video.play();
      if (p && typeof p.then === 'function') {
        p.catch((err) => {
          const isPolicyBlock = err && err.name === 'NotAllowedError';
          if (!isPolicyBlock && allowRetry) {
            video.addEventListener('canplay', () => tryPlayUnmuted(false), { once: true });
            return;
          }
          // Browser tab autoplay policy blocked unmuted playback before user interaction:
          // run silently and unmute immediately on any click/tap/key.
          video.muted = true;
          if (soundBtn) soundBtn.style.display = 'inline-flex';
          document.addEventListener('pointerdown', enableSound, { once: true, capture: true });
          document.addEventListener('click', enableSound, { once: true, capture: true });
          document.addEventListener('touchstart', enableSound, { once: true, capture: true });
          document.addEventListener('keydown', enableSound, { once: true, capture: true });
          const p2 = video.play();
          if (p2 && typeof p2.catch === 'function') {
            p2.catch(() => finishIntro());
          }
        });
      }
    } catch {
      finishIntro();
    }
  };

  tryPlayUnmuted(true);
})();
