/* ZELVIA storefront behaviour. Cart, variants and stock always come from Shopify. */
(() => {
  const figuresUrl = new URL(document.currentScript.dataset.figures, document.baseURI).href;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desk = matchMedia('(min-width: 990px) and (pointer: fine)');
  const root = window.Shopify?.routes?.root || '/';

  /* line figures for the empty cart and empty saved list, loaded the first time one is on screen */
  const drawFigures = async () => {
    const empty = $$('dialog[open] [data-figure]').filter((f) => !f.childElementCount && f.checkVisibility?.() !== false);
    if (!empty.length) return;
    try { const figures = await import(figuresUrl); empty.forEach((f) => { if (!f.childElementCount) figures[f.dataset.figure](f, { theme: 'light', intensity: .7 }); }); } catch { /* the message below still shows */ }
  };

  /* messages and dialogs */
  let timer;
  const toast = (text) => { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 3500); };
  window.zelviaToast = toast;
  /* success state: the button says what happened, then goes back */
  const done = (btn, text) => {
    if (btn.classList.contains('is-done')) return;
    const was = btn.textContent; btn.textContent = text; btn.classList.add('is-done');
    setTimeout(() => { btn.textContent = was; btn.classList.remove('is-done'); }, 1800);
  };
  window.zelviaDone = done;
  document.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    if (open) { document.getElementById(open.dataset.open).showModal(); drawFigures(); }
    if (e.target.closest('[data-close]') || (/^(cart|wish)$/.test(e.target.id) && e.clientX < e.target.getBoundingClientRect().left)) e.target.closest('dialog').close();
    const cartLink = e.target.closest('[data-cart-open]');
    if (cartLink && !$('[data-cart-page]')) { e.preventDefault(); $('#cart').showModal(); drawFigures(); }
    $$('.header details[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  });

  /* colour pairs: the shop takes the opposite of the chosen hoodie colour. Values live in zelvia-system.css */
  const html = document.documentElement;
  const pair = (name) => { html.dataset.pair = name; try { sessionStorage.setItem('zelvia-pair', name); } catch { /* lasts for this page only */ } };
  if (!$('[data-stage]')) { try { const p = sessionStorage.getItem('zelvia-pair'); if (p) html.dataset.pair = p; } catch { /* default pair */ } }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pair]');
    if (!b || b.dataset.pair === (html.dataset.pair || 'cobalt')) return;
    pair(b.dataset.pair);
    if (calm) return;
    const r = b.getBoundingClientRect(), ring = document.createElement('i');
    ring.className = 'wave'; ring.style.left = `${r.left + r.width / 2}px`; ring.style.top = `${r.top + r.height / 2}px`;
    ring.addEventListener('animationend', () => ring.remove());
    document.body.append(ring);
  });

  /* header hides going down, returns going up */
  const header = $('[data-header]');
  let last = 0;
  addEventListener('scroll', () => {
    const y = scrollY;
    header.classList.toggle('is-solid', y > innerHeight * .6 && !document.querySelector('[data-stage]') || y > ($('[data-stage]')?.offsetHeight ?? 40) - 80);
    if (Math.abs(y - last) > 6) { header.classList.toggle('is-away', y > last && y > 200); last = y; }
  }, { passive: true });

  /* cart */
  const cartCall = async (path, body) => {
    const res = await fetch(`${root}cart/${path}.js`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...body, sections: ['cart-drawer'] }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.description || data.message || 'The cart did not update. Try again.');
    const fresh = new DOMParser().parseFromString(data.sections['cart-drawer'], 'text/html').querySelector('#cart');
    const drawer = $('#cart');
    drawer.innerHTML = fresh.innerHTML;
    drawFigures();
    $$('[data-count]:not(dialog)').forEach((b) => { b.textContent = fresh.dataset.count; b.hidden = fresh.dataset.count === '0'; });
  };
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-add]');
    if (!form) return;
    e.preventDefault();
    const btn = form.querySelector('button:not([type=button])');
    btn.disabled = true;
    try {
      const f = new FormData(form);
      await cartCall('add', { items: [{ id: Number(f.get('id')), quantity: Number(f.get('quantity') || 1) }] });
      done(btn, 'Added');
      $('#cart').showModal();
    } catch (err) { toast(err.message); } finally { btn.disabled = false; }
  });
  const change = async (el, quantity) => {
    const box = el.closest('.lines'); box.classList.add('is-busy');
    try { await cartCall('change', { line: Number(el.dataset.line), quantity }); if ($('[data-cart-page]')) location.reload(); }
    catch (err) { toast(err.message); } finally { box.classList.remove('is-busy'); }
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-line][data-qty]'); if (b) { e.preventDefault(); change(b, Number(b.dataset.qty)); } });
  document.addEventListener('change', (e) => { if (e.target.matches('input[data-line]')) change(e.target, Number(e.target.value)); });

  /* wishlist: handles are kept in this browser, everything shown comes fresh from Shopify */
  const KEY = 'zelvia-saved';
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* storage is off: it lasts until the page closes */ }
  const paintHearts = () => {
    $$('[data-wish]').forEach((b) => b.setAttribute('aria-pressed', saved.includes(b.dataset.wish)));
    const n = $('[data-wish-count]'); n.textContent = saved.length; n.hidden = !saved.length;
    $('[data-wish-empty]').hidden = saved.length > 0; drawFigures();
  };
  const listWishes = async () => {
    const list = $('[data-wish-list]');
    const cards = await Promise.all(saved.map(async (h) => {
      const old = list.querySelector(`[data-wish="${CSS.escape(h)}"]`)?.closest('.card');
      if (old) return old;
      try {
        const res = await fetch(`${root}products/${encodeURIComponent(h)}?section_id=wish-card`);
        return res.ok ? new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('.card') : null;
      } catch { return null; }
    }));
    list.replaceChildren(...cards.filter(Boolean)); paintHearts();
  };
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open=wish]')) listWishes();
    const b = e.target.closest('[data-wish]');
    if (!b) return;
    const h = b.dataset.wish, on = !saved.includes(h);
    saved = on ? [h, ...saved] : saved.filter((x) => x !== h);
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* kept for this visit only */ }
    paintHearts();
    if (on) { b.classList.add('is-pop'); setTimeout(() => b.classList.remove('is-pop'), 400); }
    toast(on ? 'Saved' : 'Removed from saved');
    if ($('#wish').open) listWishes();
  });
  paintHearts();

  /* product photos lean towards the cursor; phones and reduced motion keep a still photo */
  if (desk.matches && !calm) $$('.rail .card').forEach((card) => {
    const pic = $('.card__media', card);
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      pic.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 10}deg`);
      pic.style.setProperty('--rx', `${Math.max(-5, (.5 - (e.clientY - r.top) / r.height) * 10)}deg`);
    });
    card.addEventListener('pointerleave', () => { pic.style.removeProperty('--rx'); pic.style.removeProperty('--ry'); });
  });

  /* product options */
  const pdp = $('[data-product]');
  if (pdp) {
    const variants = JSON.parse($('[data-variants]', pdp).textContent);
    pdp.addEventListener('click', (e) => { const s = e.target.closest('[data-step]'); if (s) { const i = $('[name=quantity]', pdp); i.value = Math.max(1, Number(i.value) + Number(s.dataset.step)); } });
    let turn = 0;
    pdp.addEventListener('change', async (e) => {
      if (!e.target.matches('.opts input')) return;
      e.target.closest('.opts').querySelector('[data-picked]').textContent = e.target.value;
      const picked = $$('.opts input:checked', pdp).map((i) => i.value);
      const v = variants.find((x) => x.options.every((o, i) => o === picked[i]));
      const buy = $('[data-live=buy] .btn', pdp);
      if (!v) { buy.disabled = true; buy.textContent = 'Not made in this combination'; return; }
      $('[name=id]', pdp).value = v.id;
      const mine = ++turn, url = `${pdp.dataset.url}?variant=${v.id}`;
      history.replaceState({}, '', url);
      if (v.media) document.getElementById(`media-${v.media}`)?.scrollIntoView({ block: 'nearest', inline: 'start', behavior: calm ? 'auto' : 'smooth' });
      try {
        const html = await (await fetch(`${url}&section_id=${pdp.dataset.section}`)).text();
        if (mine !== turn) return;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        $$('[data-live]', pdp).forEach((n) => { const f = doc.querySelector(`[data-live=${n.dataset.live}]`); if (f) n.innerHTML = f.innerHTML; });
      } catch { toast('The price did not refresh. Reload the page to check it.'); }
    });
  }
  $('[data-filters]')?.addEventListener('change', (e) => { if (e.target.name === 'sort_by') e.currentTarget.submit(); });

  /* scroll system */
  const { gsap, ScrollTrigger, Lenis } = window;
  if (gsap) gsap.registerPlugin(ScrollTrigger);
  if (gsap && !calm) {
    if (Lenis && desk.matches) {
      const lenis = new Lenis({ lerp: .11, prevent: (n) => !!n.closest?.('dialog') });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
    }
    $$('[data-stretch]').forEach((el) => {
      const own = parseFloat(getComputedStyle(el).fontStretch) || 115;
      const proxy = { w: 50 };
      gsap.to(proxy, { w: own, ease: 'none', onUpdate: () => { el.style.fontStretch = `${proxy.w}%`; }, scrollTrigger: { trigger: el, start: 'top 98%', end: 'top 45%', scrub: .4 } });
    });
    $$('[data-depth] img').forEach((el) => gsap.fromTo(el, { yPercent: -10, scale: 1.12 }, { yPercent: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: el.parentNode, start: 'top bottom', end: 'bottom top', scrub: true } }));
  }
  $$('[data-rail]').forEach((rail, i) => {
    const track = $('[data-track]', rail);
    const step = (d) => track.scrollBy({ left: d * (track.firstElementChild.offsetWidth + 20), behavior: calm ? 'auto' : 'smooth' });
    $('[data-prev]', rail).onclick = () => step(-1);
    $('[data-next]', rail).onclick = () => step(1);
    track.addEventListener('keydown', (e) => { if (e.target === track && /Arrow(Left|Right)/.test(e.key)) { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); } });
    /* The first rail travels sideways with the page on desktop. It is a plain swipe rail everywhere else. */
    if (!gsap || calm || i > 0) return;
    gsap.matchMedia().add('(min-width: 990px) and (pointer: fine)', () => {
      const far = () => track.scrollWidth - track.clientWidth;
      if (far() < 200) return undefined;
      rail.classList.add('is-pinned');
      const st = ScrollTrigger.create({ trigger: rail, start: 'center center', end: () => `+=${far()}`, pin: true, invalidateOnRefresh: true, onUpdate: (s) => { track.scrollLeft = s.progress * far(); } });
      const jump = (d) => scrollTo({ top: Math.min(st.end, Math.max(st.start, scrollY + d * 440)), behavior: 'smooth' });
      $('[data-prev]', rail).onclick = () => jump(-1); $('[data-next]', rail).onclick = () => jump(1);
      return () => rail.classList.remove('is-pinned');
    });
  });
})();
