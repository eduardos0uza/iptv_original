document.addEventListener('DOMContentLoaded', () => {
  // Mobile nav toggle
  const navToggle = document.querySelector('.nav__toggle');
  const navMenu = document.querySelector('.nav__menu');

  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const isExpanded = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', !isExpanded);
      navMenu.classList.toggle('nav__menu--open');
      if (!isExpanded) {
        if (!document.querySelector('.nav__backdrop')) {
          const b = document.createElement('div');
          b.className = 'nav__backdrop';
          b.addEventListener('click', () => closeNav());
          document.body.appendChild(b);
        }
      } else {
        const b = document.querySelector('.nav__backdrop');
        if (b) b.remove();
      }
    });

    navToggle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const isExpanded = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', !isExpanded);
      navMenu.classList.toggle('nav__menu--open');
      if (!isExpanded) {
        if (!document.querySelector('.nav__backdrop')) {
          const b = document.createElement('div');
          b.className = 'nav__backdrop';
          b.addEventListener('click', () => closeNav());
          document.body.appendChild(b);
        }
      } else {
        const b = document.querySelector('.nav__backdrop');
        if (b) b.remove();
      }
      }
    });
  }

  const closeNav = () => {
    navToggle.setAttribute('aria-expanded', 'false');
    navMenu.classList.remove('nav__menu--open');
    const b = document.querySelector('.nav__backdrop');
    if (b) b.remove();
  };
  const navLinks = Array.from(navMenu.querySelectorAll('a'));
  navLinks.forEach(link => { link.addEventListener('click', () => closeNav()) });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && navMenu.classList.contains('nav__menu--open')) closeNav() });

  const sections = Array.from(document.querySelectorAll('section[id]'));
  const linkMap = new Map();
  navLinks.forEach(link => {
    const hash = link.getAttribute('href');
    if (hash && hash.startsWith('#')) {
      const id = hash.slice(1);
      const section = document.getElementById(id);
      if (section) linkMap.set(section, link);
    }
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      const link = linkMap.get(entry.target);
      if (!link) return;
      if (entry.isIntersecting && entry.intersectionRatio > 0.4) {
        navLinks.forEach(l => l.removeAttribute('aria-current'));
        link.setAttribute('aria-current', 'page');
      }
    });
  }, { threshold: [0.3, 0.5, 0.7] });

  sections.forEach(section => observer.observe(section));

  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  const emailLink = document.querySelector('.contact__email');
  if (emailLink) {
    emailLink.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await navigator.clipboard.writeText('contato@hideniptv.com');
        showToast('E-mail copiado: contato@hideniptv.com');
      } catch (err) {
        showToast('contato@hideniptv.com');
      }
    });
  }

  function showToast(message) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = message;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('is-show'));
    setTimeout(() => {
      t.classList.remove('is-show');
      t.remove();
    }, 2500);
  }

  const progressEl = document.querySelector('.article-progress');
  if (progressEl) {
    const onScroll = () => {
      const s = window.scrollY;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const v = h > 0 ? s / h : 0;
      progressEl.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`;
    };
    onScroll();
    window.addEventListener('scroll', onScroll);
  }

  const shareCopy = document.querySelector('[data-share="copy"]');
  if (shareCopy) {
    shareCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        showToast('Link copiado');
      } catch (e) {
        showToast(location.href);
      }
    });
  }

  const shareNative = document.querySelector('[data-share="native"]');
  if (shareNative) {
    shareNative.addEventListener('click', async () => {
      if (navigator.share) {
        try {
          await navigator.share({ title: document.title, url: location.href });
        } catch (e) {}
      } else {
        try {
          await navigator.clipboard.writeText(location.href);
          showToast('Link copiado');
        } catch (e) {
          showToast(location.href);
        }
      }
    });
  }
  const header = document.querySelector('.header--modern');
  if (header) {
    const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    updateHeader();
    window.addEventListener('scroll', updateHeader, { passive: true });
  }
  const tiltify = (el, opts = {}) => {
    const max = opts.max == null ? 6 : opts.max;
    const lift = opts.lift == null ? -3 : opts.lift;
    const img = opts.imgSel ? el.querySelector(opts.imgSel) : null;
    const icon = opts.iconSel ? el.querySelector(opts.iconSel) : null;
    const target = opts.transformEl || el;
    let rx = 0, ry = 0, kx = 0, ky = 0, raf = 0;
    const step = () => {
      rx += (kx - rx) * 0.18;
      ry += (ky - ry) * 0.18;
      target.style.transform = `translateY(${lift}px) rotateY(${rx}deg) rotateX(${-ry}deg)`;
      if (img) img.style.transform = `scale(1.05) translate(${rx*1.6}px, ${ry*1.6}px)`;
      if (icon) icon.style.transform = `translate(${rx}px, ${ry}px)`;
      if (Math.abs(kx - rx) + Math.abs(ky - ry) > 0.05) raf = requestAnimationFrame(step); else { cancelAnimationFrame(raf); raf = 0; }
    };
    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      kx = nx * max;
      ky = ny * max;
      if (!raf) raf = requestAnimationFrame(step);
    };
    const onLeave = () => {
      kx = 0; ky = 0;
      if (!raf) raf = requestAnimationFrame(step);
      setTimeout(() => {
        target.style.transform = '';
        if (img) img.style.transform = '';
        if (icon) icon.style.transform = '';
      }, 140);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
  };

  const heroContainers = Array.from(document.querySelectorAll('.hero__image-container'));
  heroContainers.forEach(el => tiltify(el, { max: 6, lift: -4, imgSel: 'img', transformEl: el.parentElement }));
  const magnetBtns = Array.from(document.querySelectorAll('.btn--glow'));
  const magnetize = (btn, max = 10) => {
    let tx = 0, ty = 0, kx = 0, ky = 0, raf = 0;
    const icon = btn.querySelector('.btn__icon');
    const hasPrimary = btn.classList.contains('btn--primary');
    const step = () => {
      tx += (kx - tx) * 0.2;
      ty += (ky - ty) * 0.2;
      btn.style.transform = `translate(${tx}px, ${ty}px)`;
      if (icon) icon.style.transform = `translate(${tx*0.4}px, ${ty*0.4}px)`;
      if (hasPrimary) btn.style.backgroundPosition = `${50 + tx*1.2}% ${50 + ty*1.2}%`;
      if (Math.abs(kx - tx) + Math.abs(ky - ty) > 0.05) raf = requestAnimationFrame(step);
      else { cancelAnimationFrame(raf); raf = 0; }
    };
    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const r = btn.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      kx = nx * max;
      ky = ny * max;
      if (!raf) raf = requestAnimationFrame(step);
    };
    const onLeave = () => {
      kx = 0; ky = 0;
      if (!raf) raf = requestAnimationFrame(step);
      setTimeout(() => {
        btn.style.transform = '';
        if (icon) icon.style.transform = '';
        if (hasPrimary) btn.style.backgroundPosition = '';
      }, 160);
    };
    btn.addEventListener('pointermove', onMove);
    btn.addEventListener('pointerleave', onLeave);
  };
  magnetBtns.forEach(btn => magnetize(btn, 10));
  const tiltTargets = Array.from(document.querySelectorAll('.card, .device-card, .testimonial-card'));
  tiltTargets.forEach(el => {
    const isCard = el.classList.contains('card');
    const isDevice = el.classList.contains('device-card');
    const opts = { max: isCard ? 6 : 8, lift: isCard ? -3 : -4 };
    if (isDevice) opts.imgSel = '.device-card__image img';
    if (isCard) opts.iconSel = '.card__icon';
    tiltify(el, opts);
  });

  const deviceLinks = Array.from(document.querySelectorAll('.device-card'));
  deviceLinks.forEach(a => {
    const t = a.querySelector('.device-card__title')?.textContent?.trim();
    const aria = a.getAttribute('aria-label')?.trim();
    const label = aria || (t ? `Instalação: ${t}` : null);
    if (label) a.title = `${label} — clique para abrir`;
  });

  const hash = (s) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i) | 0;
    return Math.abs(h);
  };
  const toHsl = (hue, sat = 72, light = 52) => `hsl(${hue}, ${sat}%, ${light}%)`;
  const makeAvatar = (name, size = 64) => {
    const h = hash(name);
    const hue1 = h % 360;
    const hue2 = (h * 37) % 360;
    const c1 = toHsl(hue1, 70, 50);
    const c2 = toHsl(hue2, 85, 55);
    const initials = name
      .replace(/\s+/g, ' ')?.trim()
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0]?.toUpperCase())
      .join('') || 'CL';

    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">` +
      `<defs>` +
      `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0%" stop-color="${c1}"/>` +
      `<stop offset="100%" stop-color="${c2}"/>` +
      `</linearGradient>` +
      `<radialGradient id="ring" cx="50%" cy="50%" r="50%">` +
      `<stop offset="70%" stop-color="#ffffff" stop-opacity="0.18"/>` +
      `<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>` +
      `</radialGradient>` +
      `</defs>` +
      `<rect x="2" y="2" width="60" height="60" rx="30" fill="url(#g)"/>` +
      `<circle cx="32" cy="32" r="28" fill="url(#ring)"/>` +
      `<text x="32" y="40" text-anchor="middle" font-family="Inter,Segoe UI,Arial" font-size="28" font-weight="800" fill="#ffffff">${initials}</text>` +
      `</svg>`;
    const enc = encodeURIComponent(svg)
      .replace(/'/g, '%27')
      .replace(/\(/g, '%28')
      .replace(/\)/g, '%29');
    return `data:image/svg+xml;charset=utf-8,${enc}`;
  };

  const avatarImgs = Array.from(document.querySelectorAll('.testimonial-card__avatar'));
  avatarImgs.forEach(img => {
    const card = img.closest('.testimonial-card');
    const nameEl = card ? card.querySelector('.testimonial-card__name') : null;
    const name = (nameEl?.textContent || 'Cliente').trim();
    const apply = () => {
      img.src = makeAvatar(name, 64);
      img.alt = `Avatar ilustrativo de ${name}`;
      img.setAttribute('data-generated', 'true');
    };
    img.addEventListener('error', () => apply(), { once: true });
    setTimeout(() => { if (!img.complete || img.naturalWidth === 0) apply(); }, 1000);
  });
  
  const VISITOR_KEY = 'visitor_id'
  const getVisitorId = () => {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36)
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  }
  const visitorId = getVisitorId()
  const pageUrl = location.pathname
  const ua = navigator.userAgent
  const vp = () => ({ w: window.innerWidth, h: window.innerHeight })
  const ref = document.referrer

  const track = (action, payload = {}) => {
    try {
      const body = {
        button_id: payload.button_id || null,
        page_url: pageUrl,
        campaign: payload.campaign || null,
        action_code: action,
        clicked_user_id: visitorId,
        ts: new Date().toISOString(),
        ua,
        viewport_w: vp().w,
        viewport_h: vp().h,
        language: navigator.language,
        referrer: ref,
        visitor_id: visitorId,
        ...payload
      }
      fetch('/api/events/track', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true
      }).catch(() => {})
    } catch {}
  }
  track('view_start')
  const sendBeacon = (url, data) => {
    try { const blob = new Blob([JSON.stringify(data)], { type: 'application/json' }); navigator.sendBeacon(url, blob) } catch {}
  }
  const onHide = () => {
    const v=vp()
    const data = { page_url: pageUrl, action_code: 'view_end', clicked_user_id: visitorId, visitor_id: visitorId, ts: new Date().toISOString(), ua, viewport_w: v.w, viewport_h: v.h, language: navigator.language, referrer: ref }
    sendBeacon('/api/events/track', data)
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') onHide() })
  window.addEventListener('beforeunload', onHide)

  document.querySelectorAll('[data-track-id]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-track-id') || el.textContent?.trim() || 'cta'
      track('click', { button_id: id })
    })
  })
  document.addEventListener('click', (e) => {
    const t = e.target; if (!t) return
    const tag = t.tagName
    const txt = (t.textContent || '').trim().slice(0, 40)
    track('click_any', { button_id: `tag:${tag}`, text: txt })
  }, { capture: true })

  const marks = new Set()
  const onScrollDepth = () => {
    const s = window.scrollY
    const h = document.documentElement.scrollHeight - window.innerHeight
    const v = h > 0 ? Math.round((s / h) * 100) : 0
    const steps = [25, 50, 75, 100]
    steps.forEach(k => { if (v >= k && !marks.has(k)) { marks.add(k); track('scroll_depth', { depth_pct: k }) } })
  }
  window.addEventListener('scroll', onScrollDepth, { passive: true })
  onScrollDepth()

  const viewables = Array.from(document.querySelectorAll('.device-card, .post, .pricing-card'))
  if (viewables.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (en.isIntersecting && en.intersectionRatio > 0.6) {
          const el = en.target
          const id = el.getAttribute('data-track-id') || el.querySelector('h3')?.textContent?.trim() || el.className
          track('content_view', { button_id: `view:${id}` })
        }
      })
    }, { threshold: [0.6] })
    viewables.forEach(el => io.observe(el))
  }

  try {
    const es = new EventSource('/live')
    es.addEventListener('control', (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        const { action, selector, value, attrs } = msg
        const nodes = Array.from(document.querySelectorAll(selector))
        if (!nodes.length) return
        if (action === 'update_text') { nodes.forEach(n => { n.textContent = value ?? '' }) }
        else if (action === 'toggle_visibility') { nodes.forEach(n => { n.style.display = (value ? '' : 'none') }) }
        else if (action === 'set_attr' && attrs) { nodes.forEach(n => { Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)) }) }
      } catch {}
    })
  } catch {}
});
