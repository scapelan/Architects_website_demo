/* Halden Architects: interactions. No dependencies. */
(() => {
  'use strict';

  const doc = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad = (n) => String(n).padStart(2, '0');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const desktop = matchMedia('(min-width: 900px)');

  let vw = innerWidth;
  let vh = innerHeight;

  /* ------------------------------------------------------------------
     Intro curtain and page-to-page transitions
  ------------------------------------------------------------------ */
  let seen = false;
  try {
    seen = sessionStorage.getItem('halden:seen') === '1';
    sessionStorage.setItem('halden:seen', '1');
  } catch (e) { /* storage unavailable: always play the full intro */ }
  doc.classList.add(seen ? 'is-return' : 'is-first');

  const curtain = $('.curtain');

  function leave(href) {
    if (reduce || !curtain) { location.href = href; return; }
    curtain.style.transition = 'none';
    curtain.style.transform = 'translateY(100%)';
    curtain.style.visibility = 'visible';
    void curtain.offsetHeight;
    curtain.style.transition = '';
    curtain.style.transform = '';
    curtain.style.visibility = '';
    doc.classList.remove('is-first');
    doc.classList.add('is-return', 'is-leaving');
    setTimeout(() => { location.href = href; }, 640);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    if (a.hasAttribute('data-top')) {
      e.preventDefault();
      scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    const raw = a.getAttribute('href');
    if (raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) return;
    if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;

    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;

    e.preventDefault();
    if (url.pathname === location.pathname) {
      setMenu(false);
      scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    leave(url.href);
  });

  // Restored from the back/forward cache: make sure the curtain is out of the way.
  addEventListener('pageshow', (e) => {
    if (e.persisted) {
      doc.classList.remove('is-leaving');
      doc.classList.add('is-loaded');
    }
  });

  /* ------------------------------------------------------------------
     Header and mobile menu
  ------------------------------------------------------------------ */
  const header = $('[data-header]');
  const toggle = $('.menu-toggle');
  const toggleLabel = $('.menu-toggle__label');
  const menu = $('#menu');
  let menuOpen = false;
  let lastY = scrollY;

  function setMenu(open) {
    if (!menu || open === menuOpen) return;
    menuOpen = open;
    toggle.setAttribute('aria-expanded', String(open));
    toggleLabel.textContent = open ? toggleLabel.dataset.open : toggleLabel.dataset.closed;
    menu.classList.toggle('is-open', open);
    menu.inert = !open;
    header.classList.toggle('is-open', open);
    doc.classList.toggle('is-locked', open);
    if (open) header.classList.remove('is-hidden');
  }

  if (toggle) toggle.addEventListener('click', () => setMenu(!menuOpen));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen) { setMenu(false); toggle.focus(); }
  });
  desktop.addEventListener('change', (e) => { if (e.matches) setMenu(false); });

  function onHeader() {
    const y = scrollY;
    header.classList.toggle('is-scrolled', y > 24);
    if (Math.abs(y - lastY) > 6) {
      if (!menuOpen) header.classList.toggle('is-hidden', y > lastY && y > 320);
      lastY = y;
    }
  }

  /* ------------------------------------------------------------------
     Text splitting: headings into masked words, statements into scrubbed words
  ------------------------------------------------------------------ */
  function split(el) {
    let i = 0;
    const walk = (node, out) => {
      node.childNodes.forEach((n) => {
        if (n.nodeType === Node.TEXT_NODE) {
          n.textContent.split(/(\s+)/).forEach((tok) => {
            if (!tok) return;
            if (/^\s+$/.test(tok)) { out.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span');
            const inner = document.createElement('span');
            w.className = 'w';
            inner.className = 'w__i';
            inner.style.setProperty('--i', i++);
            inner.textContent = tok;
            w.appendChild(inner);
            out.appendChild(w);
          });
        } else if (n.nodeType === Node.ELEMENT_NODE) {
          const clone = n.cloneNode(false);
          walk(n, clone);
          out.appendChild(clone);
        }
      });
    };
    const frag = document.createDocumentFragment();
    walk(el, frag);
    el.textContent = '';
    el.appendChild(frag);
  }
  $$('[data-split]').forEach(split);

  const scrubs = reduce ? [] : $$('[data-scrub]').map((el) => {
    const tokens = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    const words = tokens.map((t, i) => {
      const s = document.createElement('span');
      s.className = 'sw';
      s.textContent = t;
      s.style.opacity = '0.16';
      el.appendChild(s);
      if (i < tokens.length - 1) el.appendChild(document.createTextNode(' '));
      return s;
    });
    return { el, words, top: 0, h: 0, last: -1 };
  });

  /* ------------------------------------------------------------------
     Reveal on scroll
  ------------------------------------------------------------------ */
  // Clip reveals start fully clipped, which an observer reports as not
  // intersecting, so those are watched through their parent instead.
  const watched = new Map();
  const revealer = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      watched.get(en.target).forEach((el) => el.classList.add('is-in'));
      watched.delete(en.target);
      revealer.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });

  function initReveals() {
    $$('[data-reveal], [data-split]').forEach((el) => {
      const probe = el.dataset.reveal === 'clip' ? el.parentElement : el;
      if (!watched.has(probe)) watched.set(probe, []);
      watched.get(probe).push(el);
      revealer.observe(probe);
    });
  }

  /* ------------------------------------------------------------------
     Scroll engine: one eased scroll value drives every parallax layer
  ------------------------------------------------------------------ */
  const frames = $$('.px').map((frame) => ({ frame, img: $('img', frame), top: 0, h: 0 })).filter((f) => f.img);
  const drifts = $$('[data-speed]').map((el) => ({ el, speed: parseFloat(el.dataset.speed), top: 0, h: 0, off: false, on: false }));
  const heroLayers = $$('[data-scroll-y]').map((el) => ({ el, f: parseFloat(el.dataset.scrollY) }));
  const heroFades = $$('[data-scroll-fade]');
  const endEl = $('[data-end-y]');
  const endF = endEl ? parseFloat(endEl.dataset.endY) : 0;
  let endH = 0;
  let maxScroll = 0;

  // Pinned horizontal gallery
  const hs = $('[data-hscroll]');
  const hsTrack = hs && $('.hscroll__track', hs);
  const hsBar = hs && $('.hscroll__bar i', hs);
  const hsCount = hs && $('[data-hscroll-count]', hs);
  let hsCards = [];
  let hsDist = 0;
  let hsTop = 0;
  let hsPinned = false;

  function measureGallery() {
    if (!hs) return;
    hsPinned = desktop.matches;
    if (hsPinned) {
      hsDist = Math.max(0, hsTrack.offsetWidth - vw);
      hs.style.height = `${vh + hsDist}px`;
    } else {
      hs.style.height = '';
      hsTrack.style.transform = '';
      hsDist = Math.max(0, hsTrack.scrollWidth - hsTrack.clientWidth);
    }
    hsCards = $$('.card', hsTrack).map((el) => ({ el, img: $('img', el), left: el.offsetLeft, w: el.offsetWidth }));
  }

  function renderGallery(x) {
    const p = hsDist ? x / hsDist : 0;
    hsBar.style.transform = `scaleX(${p.toFixed(4)})`;
    let active = 0;
    hsCards.forEach((c, i) => {
      if (!c.img) return;
      const center = c.left + c.w / 2 - x;
      const o = clamp((center - vw / 2) / (vw / 2 + c.w / 2), -1, 1);
      if (!reduce) c.img.style.transform = `translate3d(${(o * -0.08 * c.w).toFixed(1)}px,0,0)`;
      if (c.left - x < vw * 0.55) active = i;
    });
    hsCount.textContent = pad(active + 1);
  }

  if (hsTrack) {
    let queued = false;
    hsTrack.addEventListener('scroll', () => {
      if (hsPinned || queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; renderGallery(hsTrack.scrollLeft); });
    }, { passive: true });
  }

  // Stacking cards
  const stack = $$('.pcard');
  const stackMq = matchMedia('(min-width: 760px)');

  function renderStack() {
    if (!stack.length) return;
    if (!stackMq.matches || reduce) {
      stack.forEach((c) => { c.firstElementChild.style.transform = ''; c.firstElementChild.style.filter = ''; });
      return;
    }
    const rects = stack.map((c) => c.getBoundingClientRect());
    if (rects[0].top > vh || rects[rects.length - 1].bottom < 0) return;
    stack.forEach((c, i) => {
      if (i === stack.length - 1) return;
      const inner = c.firstElementChild;
      const d = clamp(1 - (rects[i + 1].top - rects[i].top) / rects[i].height, 0, 1);
      inner.style.transform = `scale(${(1 - d * 0.06).toFixed(4)})`;
      inner.style.filter = d > 0.01 ? `brightness(${(1 - d * 0.3).toFixed(3)})` : '';
    });
  }

  let cur = scrollY;
  let target = scrollY;
  let ticking = false;

  function measure() {
    vw = innerWidth;
    vh = innerHeight;
    const sy = scrollY;

    measureGallery();

    // Clear drift transforms so positions are read from the untransformed layout.
    drifts.forEach((d) => { d.el.style.transform = ''; d.on = false; });
    frames.forEach((f) => {
      const r = f.frame.getBoundingClientRect();
      f.top = r.top + sy;
      f.h = r.height;
    });
    drifts.forEach((d) => {
      const r = d.el.getBoundingClientRect();
      d.top = r.top + sy;
      d.h = r.height;
      d.off = !!d.el.closest('.is-filtered');
    });
    scrubs.forEach((s) => {
      const r = s.el.getBoundingClientRect();
      s.top = r.top + sy;
      s.h = r.height;
      s.last = -1;
    });
    if (hs) hsTop = hs.getBoundingClientRect().top + sy;
    if (endEl) endH = endEl.offsetHeight;
    maxScroll = doc.scrollHeight - vh;

    update();
  }

  function update() {
    const y = cur;
    const mid = y + vh / 2;

    if (!reduce) {
      // Hero: image sinks slower than the page, copy fades out.
      if (y < vh * 1.3) {
        heroLayers.forEach((l) => { l.el.style.transform = `translate3d(0,${(y * l.f).toFixed(1)}px,0)`; });
        const o = clamp(1 - y / (vh * 0.75), 0, 1).toFixed(3);
        heroFades.forEach((el) => { el.style.opacity = o; });
      }

      // Images sliding inside their frames.
      for (const f of frames) {
        const p = (mid - (f.top + f.h / 2)) / (vh / 2 + f.h / 2);
        if (p < -1.25 || p > 1.25) continue;
        f.img.style.transform = `translate3d(0,${(clamp(p, -1, 1) * 0.12 * f.h).toFixed(1)}px,0)`;
      }

      // Whole elements drifting at their own speed (desktop only).
      const range = Math.min(vh * 0.5, 420);
      const driftOn = desktop.matches;
      for (const d of drifts) {
        if (!driftOn || d.off) {
          if (d.on) { d.el.style.transform = ''; d.on = false; }
          continue;
        }
        const p = clamp((mid - (d.top + d.h / 2)) / (vh / 2 + d.h / 2), -1.2, 1.2);
        d.el.style.transform = `translate3d(0,${(-p * d.speed * range).toFixed(1)}px,0)`;
        d.on = true;
      }

      // Statement text lights up word by word.
      for (const s of scrubs) {
        const q = clamp((y + vh * 0.84 - s.top) / (s.h + vh * 0.36), 0, 1);
        const n = s.words.length;
        const lit = q * (n + 6);
        const key = Math.round(lit * 8);
        if (key === s.last) continue;
        s.last = key;
        for (let i = 0; i < n; i++) {
          s.words[i].style.opacity = (0.16 + 0.84 * clamp((lit - i) / 6, 0, 1)).toFixed(2);
        }
      }

      // Footer wordmark rises as the page ends.
      if (endEl) {
        const rem = maxScroll - y;
        if (rem < vh * 1.5) endEl.style.transform = `translate3d(0,${clamp(rem * endF, 0, endH).toFixed(1)}px,0)`;
      }
    }

    if (hs && hsPinned) {
      const x = clamp(y - hsTop, 0, hsDist);
      hsTrack.style.transform = `translate3d(${(-x).toFixed(1)}px,0,0)`;
      renderGallery(x);
    }

    renderStack();
  }

  function loop() {
    cur += (target - cur) * (reduce ? 1 : 0.14);
    if (Math.abs(target - cur) < 0.1) cur = target;
    update();
    if (cur !== target) requestAnimationFrame(loop);
    else ticking = false;
  }

  addEventListener('scroll', () => {
    target = scrollY;
    onHeader();
    if (!ticking) { ticking = true; requestAnimationFrame(loop); }
  }, { passive: true });

  let measureQueued = false;
  function queueMeasure() {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => { measureQueued = false; measure(); });
  }
  addEventListener('resize', queueMeasure);
  addEventListener('load', queueMeasure);
  if ('ResizeObserver' in window) new ResizeObserver(queueMeasure).observe(document.body);

  /* ------------------------------------------------------------------
     Marquee: drifts on its own, accelerates and reverses with scroll
  ------------------------------------------------------------------ */
  $$('[data-marquee]').forEach((m) => {
    const track = m.firstElementChild;
    track.innerHTML += track.innerHTML;
    if (reduce) return;

    let x = 0;
    let dir = -1;
    let last = 0;
    let lastScroll = scrollY;
    let running = false;

    const step = (now) => {
      if (!running) return;
      const dt = Math.min(48, now - last);
      last = now;
      const dy = scrollY - lastScroll;
      lastScroll = scrollY;
      if (dy) dir = dy > 0 ? -1 : 1;
      const unit = track.scrollWidth / 2;
      x += dir * (vw * 0.00005 * dt + Math.abs(dy) * 0.6);
      if (x <= -unit) x += unit;
      if (x > 0) x -= unit;
      track.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
      requestAnimationFrame(step);
    };

    new IntersectionObserver(([en]) => {
      const was = running;
      running = en.isIntersecting;
      if (running && !was) {
        last = performance.now();
        lastScroll = scrollY;
        requestAnimationFrame(step);
      }
    }).observe(m);
  });

  /* ------------------------------------------------------------------
     Counters
  ------------------------------------------------------------------ */
  const counters = $$('[data-count]');
  if (counters.length && !reduce) {
    const cio = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        cio.unobserve(en.target);
        const el = en.target;
        const end = parseInt(el.dataset.count, 10);
        const t0 = performance.now();
        const dur = 1800;
        const tick = (now) => {
          const t = clamp((now - t0) / dur, 0, 1);
          el.textContent = Math.round(end * (1 - Math.pow(2, -10 * t)) / (1 - Math.pow(2, -10)));
          if (t < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.5 });
    counters.forEach((el) => { el.textContent = '0'; cio.observe(el); });
  }

  /* ------------------------------------------------------------------
     Office clocks
  ------------------------------------------------------------------ */
  const clocks = $$('[data-tz]').map((el) => {
    try {
      return { el, fmt: new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: el.dataset.tz }) };
    } catch (e) { return null; }
  }).filter(Boolean);
  const tickClocks = () => { const now = new Date(); clocks.forEach((c) => { c.el.textContent = c.fmt.format(now); }); };
  if (clocks.length) { tickClocks(); setInterval(tickClocks, 20000); }

  /* ------------------------------------------------------------------
     Pointer extras (mouse only): cursor label and expertise preview
  ------------------------------------------------------------------ */
  if (fine && !reduce) {
    const c = document.createElement('div');
    c.className = 'cursor';
    c.setAttribute('aria-hidden', 'true');
    c.innerHTML = '<div class="cursor__in"></div>';
    document.body.appendChild(c);
    const label = c.firstChild;
    let x = 0, y = 0, tx = 0, ty = 0, on = false, raf = 0;

    const tick = () => {
      x += (tx - x) * 0.22;
      y += (ty - y) * 0.22;
      c.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      raf = (on || Math.abs(tx - x) > 0.3 || Math.abs(ty - y) > 0.3) ? requestAnimationFrame(tick) : 0;
    };
    const set = (target) => {
      const t = target && target.closest ? target.closest('[data-cursor]') : null;
      if (t) {
        if (!on && !raf) { x = tx; y = ty; }
        label.textContent = t.dataset.cursor;
      }
      on = !!t;
      c.classList.toggle('is-on', on);
      if (!raf) raf = requestAnimationFrame(tick);
    };
    addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; set(e.target); }, { passive: true });
    addEventListener('scroll', () => { if (on) set(document.elementFromPoint(tx, ty)); }, { passive: true });
    document.addEventListener('pointerleave', () => set(null));
    addEventListener('blur', () => set(null));
  }

  const svc = $('[data-svc]');
  const preview = $('.svc-preview');
  if (svc && preview && fine && !reduce) {
    const imgs = $$('img', preview);
    let x = 0, y = 0, tx = 0, ty = 0, on = false, raf = 0;

    const tick = () => {
      x += (tx - x) * 0.13;
      y += (ty - y) * 0.13;
      preview.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      raf = (on || Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4) ? requestAnimationFrame(tick) : 0;
    };
    // Sits over the right-hand column (so title and description stay readable),
    // tracks the pointer vertically and only leans toward it horizontally.
    const aim = (e) => {
      const w = preview.offsetWidth, h = preview.offsetHeight;
      const right = svc.getBoundingClientRect().right;
      tx = clamp(right - w + (e.clientX - vw / 2) * 0.08, 12, vw - w - 12);
      ty = clamp(e.clientY - h / 2, 12, vh - h - 12);
    };
    svc.addEventListener('pointerenter', (e) => {
      aim(e);
      if (!raf) { x = tx; y = ty; }
      on = true;
      preview.classList.add('is-on');
      if (!raf) raf = requestAnimationFrame(tick);
    });
    svc.addEventListener('pointermove', aim, { passive: true });
    svc.addEventListener('pointerleave', () => { on = false; preview.classList.remove('is-on'); });
    $$('.svc__row', svc).forEach((row) => {
      row.addEventListener('pointerenter', () => {
        imgs.forEach((im) => im.classList.toggle('is-on', im.dataset.k === row.dataset.img));
      });
    });
  }

  /* ------------------------------------------------------------------
     Work page: filters and project sheet
  ------------------------------------------------------------------ */
  const grid = $('[data-works]');
  if (grid) {
    const works = $$('.work', grid);
    const chips = $$('[data-filter]');
    const status = $('[data-works-status]', grid);
    let visible = works.slice();

    chips.forEach((chip) => chip.addEventListener('click', () => {
      if (chip.classList.contains('is-active')) return;
      const f = chip.dataset.filter;
      chips.forEach((c) => {
        const active = c === chip;
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-pressed', String(active));
      });
      grid.classList.add('is-switching');
      setTimeout(() => {
        works.forEach((w) => { w.hidden = f !== 'all' && w.dataset.type !== f; });
        visible = works.filter((w) => !w.hidden);
        grid.classList.toggle('is-filtered', f !== 'all');
        status.textContent = `${visible.length} project${visible.length === 1 ? '' : 's'} shown`;
        measure();
        grid.classList.remove('is-switching');
      }, reduce ? 0 : 360);
    }));

    const sheet = $('#sheet');
    const slot = (k) => $(`[data-sheet="${k}"]`, sheet);
    let idx = 0;
    let opener = null;

    const fill = (i) => {
      idx = (i + visible.length) % visible.length;
      const w = visible[idx];
      const img = $('img', w);
      const field = (k) => $(`[data-f="${k}"]`, w).textContent;
      slot('title').textContent = $('.work__title', w).textContent;
      slot('type').textContent = field('type');
      slot('place').textContent = field('place');
      slot('year').textContent = field('year');
      slot('area').textContent = w.dataset.area;
      slot('client').textContent = w.dataset.client;
      slot('status').textContent = w.dataset.status;
      slot('desc').textContent = w.dataset.desc;
      slot('count').textContent = `${pad(idx + 1)} / ${pad(visible.length)}`;
      const big = slot('img');
      big.sizes = '(min-width: 900px) 55vw, 100vw';
      big.srcset = img.srcset;
      big.src = img.currentSrc || img.src;
      big.alt = img.alt;
      $('.sheet__scroll', sheet).scrollTop = 0;
    };

    const open = (i, trigger) => {
      opener = trigger;
      fill(i);
      sheet.showModal();
      doc.classList.add('is-locked');
      requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('is-open')));
    };
    const close = () => {
      if (!sheet.open) return;
      sheet.classList.remove('is-open');
      setTimeout(() => { if (sheet.open) sheet.close(); }, reduce ? 0 : 700);
    };
    const step = (dir) => {
      if (reduce) { fill(idx + dir); return; }
      sheet.classList.add('is-swapping');
      setTimeout(() => { fill(idx + dir); sheet.classList.remove('is-swapping'); }, 260);
    };

    works.forEach((w) => $('.work__btn', w).addEventListener('click', (e) => open(visible.indexOf(w), e.currentTarget)));
    $$('[data-sheet-close]', sheet).forEach((b) => b.addEventListener('click', close));
    $$('[data-sheet-step]', sheet).forEach((b) => b.addEventListener('click', () => step(parseInt(b.dataset.sheetStep, 10))));
    sheet.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    sheet.addEventListener('close', () => {
      sheet.classList.remove('is-open');
      doc.classList.remove('is-locked');
      if (opener && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
    });
    sheet.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    });
  }

  /* ------------------------------------------------------------------
     Contact form (front-end only)
  ------------------------------------------------------------------ */
  const form = $('[data-form]');
  if (form) {
    const done = $('.form__done', form);
    const btn = $('.submit', form);
    const btnLabel = $('span', btn);
    const required = ['name', 'email', 'message'].map((n) => form.elements[n]);

    const check = (el) => {
      const ok = el.checkValidity();
      const wrap = el.closest('.field');
      wrap.classList.toggle('is-invalid', !ok);
      el.setAttribute('aria-invalid', String(!ok));
      $('.field__err', wrap).hidden = ok;
      return ok;
    };

    required.forEach((el) => {
      el.addEventListener('blur', () => { if (el.value) check(el); });
      el.addEventListener('input', () => { if (el.closest('.field').classList.contains('is-invalid')) check(el); });
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = required.filter((el) => !check(el));
      if (bad.length) { bad[0].focus(); return; }

      btn.disabled = true;
      btnLabel.textContent = 'Sending';
      // Demo only: nothing leaves the browser. Swap this timeout for a
      // fetch() to your form endpoint and show the panel on success.
      setTimeout(() => {
        $('[data-form-name]', form).textContent = form.elements.name.value.trim().split(/\s+/)[0];
        btn.disabled = false;
        btnLabel.textContent = 'Send enquiry';
        form.classList.add('is-done');
        done.hidden = false;
        $('[data-form-reset]', form).focus({ preventScroll: true });
        done.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      }, 900);
    });

    $('[data-form-reset]', form).addEventListener('click', () => {
      form.reset();
      form.classList.remove('is-done');
      done.hidden = true;
      form.elements.name.focus();
    });
  }

  /* ------------------------------------------------------------------
     Start
  ------------------------------------------------------------------ */
  function start() {
    doc.classList.add('is-loaded');
    measure();
    onHeader();
    setTimeout(initReveals, reduce ? 0 : seen ? 260 : 420);
  }

  measure();
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fontsReady, wait(1500)])
    .then(() => wait(reduce ? 0 : seen ? 120 : 1300))
    .then(start);
})();
