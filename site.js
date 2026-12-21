/* Avanza Sports — interactions v2 (vanilla, no dependencies) */
(function () {
  var d = document, w = window, root = d.documentElement;
  root.classList.remove('no-js');
  var reduce = w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = w.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (s, c) { return (c || d).querySelector(s); };
  var $$ = function (s, c) { return [].slice.call((c || d).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---------- preloader (home) ---------- */
  var loader = $('.loader');
  if (loader && root.classList.contains('no-loader')) { loader.parentNode.removeChild(loader); loader = null; }
  try { sessionStorage.setItem('avz-l', '1'); } catch (e) {}
  if (loader) {
    var n = $('.count b', loader), bar = $('.bar i', loader), v = 0, done = false;
    var finish = function () { if (done) return; done = true; n.textContent = '100'; bar.style.width = '100%'; setTimeout(function () { loader.classList.add('done'); d.body.classList.add('loaded'); kick(); }, 250); };
    var tick = function () { if (done) return; v = Math.min(v + Math.random() * 9 + 2, 96); n.textContent = String(Math.floor(v)).padStart(2, '0'); bar.style.width = v + '%'; if (v < 96) setTimeout(tick, 70); };
    tick(); w.addEventListener('load', function () { setTimeout(finish, 350); }); setTimeout(finish, 2400);
  } else { d.body.classList.add('loaded'); }

  /* ---------- split headings into masked words ---------- */
  $$('.split').forEach(function (el) {
    var walk = function (node) {
      [].slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) {
          var frag = d.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach(function (t) {
            if (!t) return; if (/^\s+$/.test(t)) { frag.appendChild(d.createTextNode(t)); return; }
            var o = d.createElement('span'); o.className = 'w'; var i = d.createElement('span'); i.textContent = t; o.appendChild(i); frag.appendChild(o);
          });
          node.replaceChild(frag, c);
        } else if (c.nodeType === 1 && !c.classList.contains('w')) walk(c);
      });
    };
    walk(el);
    $$('.w > span', el).forEach(function (s, i) { s.style.transitionDelay = (i * 0.055) + 's'; });
  });

  /* ---------- reveal on scroll ---------- */
  var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
  function kick() { $$('.rv,.split,.rv-img,.bars,.map-wrap,[data-flap]').forEach(function (el) { io.observe(el); }); }
  if (!loader) kick();

  /* ---------- header + progress ---------- */
  var head = $('.site-head'), prog = $('.progress'), lastY = 0;
  var onScroll = function () {
    var y = w.scrollY, h = root.scrollHeight - w.innerHeight;
    if (prog) prog.style.transform = 'scaleX(' + (h > 0 ? y / h : 0) + ')';
    if (head) { head.classList.toggle('scrolled', y > 40); head.classList.toggle('hide', y > 500 && y > lastY && !d.body.classList.contains('menu-open')); }
    lastY = y;
  };
  w.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- mobile menu ---------- */
  var burger = $('.burger'), menu = $('.menu');
  var setMenu = function (o) {
    d.body.classList.toggle('menu-open', o); root.classList.toggle('menu-lock', o);
    if (burger) { burger.setAttribute('aria-expanded', o ? 'true' : 'false'); burger.setAttribute('aria-label', o ? 'Close menu' : 'Open menu'); }
    if (menu) menu.setAttribute('aria-hidden', o ? 'false' : 'true');
  };
  if (burger) burger.addEventListener('click', function () { setMenu(!d.body.classList.contains('menu-open')); });
  $$('.menu a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && d.body.classList.contains('menu-open')) { setMenu(false); if (burger) burger.focus(); } });
  w.addEventListener('pageshow', function () { setMenu(false); });

  /* ---------- swipe carousels (phones): page dots that follow the finger ---------- */
  var phone = w.matchMedia('(max-width: 760px)');
  $$('.hscroll .cards,.steps4,.partners2,.feats,.pillars,.svc-grid,.duo,.posts[data-journal="home"],.posts-3').forEach(function (sc) {
    var items = [].slice.call(sc.children); if (items.length < 2) return;
    var dots = d.createElement('div'); dots.className = 'swipe-dots'; dots.setAttribute('aria-hidden', 'true');
    items.forEach(function () { dots.appendChild(d.createElement('i')); });
    sc.parentNode.insertBefore(dots, sc.nextSibling);
    var set = function () {
      if (!phone.matches) return;
      var first = items[0].getBoundingClientRect().left, step = items.length > 1 ? (items[1].getBoundingClientRect().left - first) : 1;
      var k = Math.round((sc.scrollLeft) / Math.max(step, 1)); if (sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 4) k = items.length - 1;
      [].forEach.call(dots.children, function (dt, j) { dt.classList.toggle('on', j === k); });
    };
    var raf2 = 0; sc.addEventListener('scroll', function () { if (!raf2) raf2 = requestAnimationFrame(function () { raf2 = 0; set(); }); }, { passive: true });
    set(); w.addEventListener('resize', set);
  });

  /* ---------- custom cursor + magnetic buttons ---------- */
  if (fine && !reduce) {
    var c1 = d.createElement('div'), c2 = d.createElement('div'); c1.className = 'cursor'; c2.className = 'cursor-dot'; d.body.appendChild(c1); d.body.appendChild(c2);
    var mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
    w.addEventListener('pointermove', function (e) { mx = e.clientX; my = e.clientY; c2.style.transform = 'translate(' + mx + 'px,' + my + 'px) translate(-50%,-50%)'; }, { passive: true });
    (function loop() { cx += (mx - cx) * 0.18; cy += (my - cy) * 0.18; c1.style.transform = 'translate(' + cx + 'px,' + cy + 'px) translate(-50%,-50%)'; requestAnimationFrame(loop); })();
    d.addEventListener('pointerover', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-cursor]') : null;
      if (t) { c1.classList.add('big'); c1.setAttribute('data-label', t.getAttribute('data-cursor')); } else c1.classList.remove('big');
    }, { passive: true });
    $$('.btn').forEach(function (b) {
      b.addEventListener('pointermove', function (e) { var r = b.getBoundingClientRect(); b.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * 0.18) + 'px,' + ((e.clientY - r.top - r.height / 2) * 0.28) + 'px)'; });
      b.addEventListener('pointerleave', function () { b.style.transform = ''; });
    });
  }

  /* ---------- split-flap scoreboard ---------- */
  $$('[data-flap]').forEach(function (el) {
    var target = el.getAttribute('data-flap'); el.innerHTML = '';
    target.split('').forEach(function (ch, i) {
      if (/\d/.test(ch)) {
        var dg = d.createElement('span'); dg.className = 'd'; var col = d.createElement('span'); col.className = 'col';
        for (var k = 0; k <= 20; k++) { var b = d.createElement('b'); b.textContent = k % 10; col.appendChild(b); }
        dg.appendChild(col); el.appendChild(dg);
        var stop = 10 + (+ch); col.dataset.stop = stop; col.style.transitionDelay = (i * 0.09) + 's';
      } else { var s = d.createElement('span'); s.className = 's'; s.textContent = ch; el.appendChild(s); }
    });
    var obs = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { $$('.col', el).forEach(function (col) { col.style.transform = 'translateY(' + (-col.dataset.stop * 1.18) + 'em)'; }); obs.disconnect(); } }); }, { threshold: 0.4 });
    obs.observe(el);
  });

  /* ---------- scroll-driven pieces (one rAF loop) ---------- */
  var manif = $('.manifesto p.big'), words = [];
  if (manif) {
    var txt = manif.innerHTML; var tmp = d.createElement('div'); tmp.innerHTML = txt; var out = [];
    [].slice.call(tmp.childNodes).forEach(function (nd) {
      var hl = nd.nodeType === 1; var t = nd.textContent;
      t.split(/(\s+)/).forEach(function (p) { if (!p) return; if (/^\s+$/.test(p)) out.push(' '); else out.push('<span class="wd' + (hl ? ' hl' : '') + '">' + p + '</span>'); });
    });
    manif.innerHTML = out.join(''); words = $$('.wd', manif);
  }
  var hs = $('.hscroll'), track = hs && $('.track', hs), hbar = hs && $('.hint .bar i', hs);
  var sizeH = function () { if (!hs) return; if (innerWidth <= 900) { hs.style.height = ''; return; } hs.style.height = (track.scrollWidth - innerWidth + innerHeight * 1.05) + 'px'; };
  sizeH(); w.addEventListener('resize', sizeH); w.addEventListener('load', sizeH);
  var path = $('.pathway svg.line path.fg');
  if (path) { var L = path.getTotalLength(); path.style.strokeDasharray = L; path.style.strokeDashoffset = L; path.dataset.len = L; }
  var chapters = $$('.chapter');
  var parallax = $$('[data-parallax]');
  var raf = function () {
    var vh = innerHeight;
    if (words.length) {
      var r = manif.getBoundingClientRect(); var p = clamp((vh * 0.82 - r.top) / (r.height + vh * 0.35), 0, 1); var nOn = Math.floor(p * words.length * 1.05);
      for (var i = 0; i < words.length; i++) words[i].classList.toggle('on', i < nOn);
    }
    if (hs && innerWidth > 900) {
      var r2 = hs.getBoundingClientRect(); var total = hs.offsetHeight - vh; var p2 = clamp(-r2.top / total, 0, 1);
      track.style.transform = 'translate3d(' + (-(track.scrollWidth - innerWidth) * p2) + 'px,0,0)'; if (hbar) hbar.style.transform = 'scaleX(' + p2 + ')';
    }
    if (path) { var r3 = path.closest('.pathway').getBoundingClientRect(); var p3 = clamp((vh * 0.9 - r3.top) / (r3.height + vh * 0.2), 0, 1); path.style.strokeDashoffset = path.dataset.len * (1 - p3); }
    chapters.forEach(function (ch) {
      var r4 = ch.getBoundingClientRect(); var p4 = clamp(-r4.top / (ch.offsetHeight - vh), 0, 1); ch._p = p4;
      var panels = $$('.panel', ch), rails = $$('.rail span', ch), k = Math.min(panels.length - 1, Math.floor(p4 * panels.length * 0.999));
      panels.forEach(function (pn, j) { pn.classList.toggle('on', j === k); }); rails.forEach(function (rl, j) { rl.classList.toggle('on', j === k); });
      if (ch._stage) ch._stage.setProgress(p4);
    });
    parallax.forEach(function (el) { var r5 = el.parentElement.getBoundingClientRect(); var f = parseFloat(el.getAttribute('data-parallax')) || 0.15; el.style.transform = 'translate3d(0,' + (-r5.top * f) + 'px,0)'; });
    if (hero && hero._stage) { var rh = hero.getBoundingClientRect(); hero._stage.setProgress(clamp(-rh.top / rh.height, 0, 1)); }
    requestAnimationFrame(raf);
  };
  var hero = $('.hero');
  if (!reduce) requestAnimationFrame(raf); else { words.forEach(function (x) { x.classList.add('on'); }); $$('.chapter .panel').forEach(function (p, i) { if (i === 0) p.classList.add('on'); }); }

  /* ---------- live 3D stages (lazy, paused off-screen) ---------- */
  var gl = (function () { try { var c = d.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  var stages = $$('canvas[data-stage]');
  if (gl && !reduce && stages.length) {
    import('./js/balls.js').then(function (mod) {
      stages.forEach(function (cv) {
        var make = cv.getAttribute('data-stage') === 'tennis' ? mod.tennisHero : mod.footballDrop;
        var boot = function () {
          if (cv._stage) return; var st = make(cv, { maxDpr: innerWidth < 760 ? 1.5 : 1.75 }); cv._stage = st; var host = cv.closest('.hero,.chapter'); host._stage = st;
          st.frame(0.016); cv.classList.add('ready');
          var vis = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) st.start(); else st.stop(); }); }, { threshold: 0 }); vis.observe(host);
          d.addEventListener('visibilitychange', function () { if (d.hidden) st.stop(); });
          st.onGiveUp = function () { cv.classList.remove('ready'); vis.disconnect(); };
        };
        if (cv.getAttribute('data-stage') === 'tennis') boot();
        else { var pre = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { pre.disconnect(); setTimeout(boot, 50); } }, { rootMargin: '600px 0px' }); pre.observe(cv); }
      });
    }).catch(function (e) { console.warn('3D disabled', e); });
  }

  /* ---------- film: always-on muted loop ---------- */
  var fm = $('.film-media');
  function playFilm(v) {
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    var go = function () { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); };
    v.addEventListener('playing', function () { fm.classList.add('is-playing'); });
    v.addEventListener('pause', function () { if (!d.hidden) setTimeout(go, 400); });
    d.addEventListener('visibilitychange', function () { if (!d.hidden) go(); });
    if (v.readyState >= 2) go(); else v.addEventListener('canplay', go, { once: true });
    go();
  }
  function mountFilm(src) {
    if (!fm) return;
    var old = $('video', fm); if (old && old.getAttribute('src') === src) return;
    if (old) old.remove();
    var v = d.createElement('video'); v.className = 'film-video'; v.preload = 'auto'; v.autoplay = true; v.tabIndex = -1; v.setAttribute('aria-hidden', 'true'); v.src = src;
    fm.appendChild(v); playFilm(v);
  }
  if (fm && $('video', fm)) playFilm($('video', fm));
  else if (fm && fm.hasAttribute('data-youtube') && !/claude|anthropic|usercontent|localhost|127\.0\.0\.1/.test(location.hostname)) {
    var yid = fm.getAttribute('data-youtube'), f = d.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + yid + '?autoplay=1&mute=1&loop=1&playlist=' + yid + '&controls=0&rel=0&playsinline=1&modestbranding=1&disablekb=1';
    f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.title = 'Avanza Sports film'; f.setAttribute('tabindex', '-1'); f.setAttribute('aria-hidden', 'true'); fm.appendChild(f);
  }

  /* ---------- Journal: live posts from the CMS when served inside claude.ai, static HTML everywhere else ---------- */
  var J = w.AvzMD, jHome = $('[data-journal="home"]'), jBlog = $('[data-journal="blog"]'), jMore = $('[data-journal="more"]'), jPost = $('[data-post]:not([data-static])');
  var arrTpl = $('.btn .arr');
  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function card(p) {
    var art = el('article', 'rv in'), a = el('a', 'post'); a.href = 'post.html#' + p.slug; a.setAttribute('data-cursor', 'Read');
    var fig = el('figure'), im = el('img'); im.src = J.cover(p); im.alt = p.coverAlt || ''; im.loading = 'lazy'; im.decoding = 'async'; fig.appendChild(im);
    var meta = el('div', 'meta'); meta.appendChild(el('span', null, p.category || 'News'));
    var t = el('time', null, J.fmtDate(p.date)); t.dateTime = p.date || ''; meta.appendChild(t);
    a.appendChild(fig); a.appendChild(meta); a.appendChild(el('h3', null, p.title || 'Untitled')); art.appendChild(a); return art;
  }
  function grid(list, cls) { var g = el('div', cls); list.forEach(function (p) { g.appendChild(card(p)); }); return g; }
  function renderHome(list) { if (!jHome) return; jHome.textContent = ''; list.slice(0, 4).forEach(function (p) { jHome.appendChild(card(p)); }); }
  function renderBlog(list) {
    if (!jBlog) return;
    jBlog.textContent = '';
    if (!list.length) { jBlog.appendChild(el('p', 'lead', 'New stories are on their way. Check back soon.')); return; }
    var feat = list.filter(function (p) { return p.featured; })[0] || list[0], rest = list.filter(function (p) { return p !== feat; });
    var fa = el('a', 'feature-post rv in'); fa.href = 'post.html#' + feat.slug; fa.setAttribute('data-cursor', 'Read');
    var fig = el('figure'), im = el('img'); im.src = J.cover(feat); im.alt = feat.coverAlt || ''; im.decoding = 'async'; fig.appendChild(im);
    var box = el('div'), eb = el('span', 'eyebrow', (feat.category || 'News') + ' \u00b7 ' + J.fmtDate(feat.date));
    var btn = el('span', 'btn btn-dark', 'Read article '); btn.style.marginTop = '28px'; if (arrTpl) btn.appendChild(arrTpl.cloneNode(true));
    box.appendChild(eb); box.appendChild(el('h2', null, feat.title || 'Untitled')); if (feat.excerpt) box.appendChild(el('p', 'lead', feat.excerpt)); box.appendChild(btn);
    fa.appendChild(fig); fa.appendChild(box); jBlog.appendChild(fa);
    if (rest.length) jBlog.appendChild(grid(rest, 'posts posts-auto'));
  }
  function renderMore(list, slug) { if (!jMore) return; jMore.textContent = ''; list.filter(function (p) { return p.slug !== slug; }).slice(0, 3).forEach(function (p) { jMore.appendChild(card(p)); }); }

  /* single story (post.html#slug) */
  var seed = [];
  try { var sj = $('#journal-seed'); if (sj) seed = JSON.parse(sj.textContent) || []; } catch (e) { seed = []; }
  var live = null, store = null, canEditP = null;
  function setMeta(name, val) { var m = d.querySelector('meta[name="' + name + '"]'); if (m) m.setAttribute('content', val); }
  function shareUrl(p) { return p.canonical && /^https:\/\//.test(p.canonical) ? p.canonical : 'https://avanzasports.com/blog/' + p.slug + '/'; }
  function fill(p, isDraft) {
    var f = function (k) { return jPost.querySelector('[data-f="' + k + '"]'); };
    jPost.classList.remove('is-missing');
    f('crumb').textContent = p.title; f('category').textContent = p.category || 'Journal';
    f('date').textContent = J.fmtDate(p.date); f('date').dateTime = p.date || '';
    f('read').textContent = J.readMins(p.body) + ' min read';
    f('title').textContent = p.title || 'Untitled'; f('excerpt').textContent = p.excerpt || ''; f('author').textContent = p.author || 'Avanza Sports';
    var c = f('cover'); c.src = J.cover(p); c.alt = p.coverAlt || '';
    J.render(p.body, f('body'));
    var fp = f('body').firstElementChild; f('body').classList.toggle('has-drop', !!fp && fp.tagName === 'P' && fp.textContent.length > 140);
    var dr = $('.art-draft'); if (dr) dr.hidden = !isDraft;
    d.title = (p.metaTitle || (p.title + ' | Avanza Sports Journal'));
    setMeta('description', p.metaDescription || p.excerpt || '');
    var u = encodeURIComponent(shareUrl(p)), tt = encodeURIComponent(p.title || '');
    $$('[data-share]', jPost).forEach(function (a) {
      var k = a.getAttribute('data-share');
      if (k === 'in') a.href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + u;
      if (k === 'x') a.href = 'https://x.com/intent/post?url=' + u + '&text=' + tt;
      if (k === 'wa') a.href = 'https://wa.me/?text=' + tt + '%20' + u;
      if (k === 'mail') a.href = 'mailto:?subject=' + tt + '&body=' + u;
    });
  }
  function missing() {
    var f = function (k) { return jPost.querySelector('[data-f="' + k + '"]'); };
    jPost.classList.add('is-missing');
    f('crumb').textContent = 'Not found'; f('category').textContent = 'Journal'; f('date').textContent = ''; f('read').textContent = '';
    f('title').textContent = 'This story is not available'; f('excerpt').textContent = 'It may have been moved or unpublished. Browse the latest news from the field instead.';
    f('body').textContent = ''; var dr = $('.art-draft'); if (dr) dr.hidden = true;
  }
  function slugNow() { return decodeURIComponent((location.hash || '').replace(/^#/, '')).toLowerCase(); }
  function showPost() {
    if (!jPost) return;
    var slug = slugNow(), list = live || seed, p = null;
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) p = list[i];
    if (!slug && list.length) p = list[0];
    if (p) { fill(p, false); renderMore(list, p.slug); w.scrollTo(0, 0); return; }
    renderMore(list, slug);
    if (store && canEditP && J.validSlug(slug)) {
      store.doc('drafts/' + slug).get().then(function (s) { if (s.exists && slugNow() === slug) { var dp = s.data(); fill(dp, true); } else if (slugNow() === slug) missing(); }).catch(function () { missing(); });
      return;
    }
    if (live || !w.claude) missing(); else jPost.querySelector('[data-f="title"]').textContent = 'Loading story\u2026';
  }
  if (jPost) {
    showPost(); w.addEventListener('hashchange', showPost);
    var cp = $('[data-share="copy"]', jPost);
    if (cp) cp.addEventListener('click', function () {
      var p = null, slug = slugNow(); (live || seed).forEach(function (x) { if (x.slug === slug) p = x; });
      var u = p ? shareUrl(p) : location.href, lab = $('em', cp);
      var ok = function () { lab.textContent = 'Copied!'; setTimeout(function () { lab.textContent = 'Copy link'; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(ok, function () { lab.textContent = u; }); else lab.textContent = u;
    });
  }
  if (jMore && !jPost) renderMore(seed, '');
  $$('[data-post][data-static] [data-share="copy"]').forEach(function (b) {
    b.addEventListener('click', function () {
      var u = b.getAttribute('data-url') || location.href, lab = $('em', b);
      var ok = function () { lab.textContent = 'Copied!'; setTimeout(function () { lab.textContent = 'Copy link'; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(ok, function () { lab.textContent = u; }); else lab.textContent = u;
    });
  });

  /* connect to the CMS store (only exists inside claude.ai) */
  var cl = w.claude && typeof w.claude.use === 'function' ? w.claude : null;
  if (cl && (jHome || jBlog || jPost || fm)) {
    cl.use('user').then(function (u) {
      if (!u) return false; return u.canEdit();
    }).then(function (ok) {
      canEditP = !!ok;
      if (ok && !$('.cms-pill')) { var pill = el('a', 'cms-pill', 'Gestionar Journal'); pill.href = 'admin.html'; d.body.appendChild(pill); }
      if (ok && jPost && !live) showPost();
    }).catch(function () {});
    cl.use('db').then(function (db) {
      if (!db) { if (jPost && !seed.some(function (x) { return x.slug === slugNow(); })) missing(); return; }
      store = db;
      var settings = null, posts = null;
      var apply = function () {
        if (!posts) return;
        if (!posts.length && !(settings && settings.journalLive)) return; // empty store: keep the static stories
        live = posts; renderHome(live); renderBlog(live); if (jPost) showPost();
      };
      if (fm || jHome || jBlog) db.doc('site/settings').onSnapshot(function (s) {
        settings = s.exists ? s.data() : null;
        if (settings && J.isAsset(settings.filmVideo)) mountFilm('/_blob/' + settings.filmVideo);
        apply();
      }, function () {});
      db.collection('posts').orderBy('date', 'desc').onSnapshot(function (snap) {
        if (snap.metadata.fromCache && snap.empty) return;
        posts = J.sortPosts(snap.docs.map(function (x) { var o = {}, src = x.data(); for (var k in src) o[k] = src[k]; o.slug = o.slug || x.id; return o; }));
        apply();
      }, function () { if (jPost && !live) showPost(); });
    }).catch(function () {});
  }

  /* ---------- forms: delivered by email (FormSubmit) on the live site; preview-only inside claude.ai ---------- */
  var sandbox = /claude|anthropic|usercontent/.test(location.hostname);
  function sendForm(f, data, subject) {
    var to = f.getAttribute('data-to');
    if (sandbox || !to) return Promise.resolve(true);
    data._subject = subject; data._template = 'table'; data._captcha = 'false';
    return fetch('https://formsubmit.co/ajax/' + encodeURIComponent(to), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (j) { if (j && (j.success === false || j.success === 'false')) throw new Error(); return true; });
  }
  $$('form.news').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var em = $('input[type=email]', f), bt = $('button', f), ok = f.parentNode.querySelector('.news-ok');
      bt.disabled = true;
      sendForm(f, { email: em.value, source: 'Newsletter · ' + location.pathname }, 'Newsletter signup · avanzasports.com').then(function () {
        if (ok) { ok.textContent = 'Thanks! You\u2019re on the list.'; ok.style.display = 'block'; } f.reset();
      }).catch(function () { if (ok) { ok.textContent = 'Could not subscribe right now. Please try again later.'; ok.style.display = 'block'; } })
        .then(function () { bt.disabled = false; });
    });
  });
  var cf = $('form.cform');
  if (cf) cf.addEventListener('submit', function (e) {
    e.preventDefault();
    var hp = cf.querySelector('[name=_honey]'); if (hp && hp.value) return;
    var data = {}, bt = $('button[type=submit]', cf), ok = $('.ok', cf), er = $('.err', cf);
    ['name', 'email', 'phone', 'country', 'message'].forEach(function (k) { var i = cf.querySelector('[name=' + k + ']'); if (i) data[k] = i.value.trim(); });
    data.interest = $$('[name=interest]:checked', cf).map(function (x) { return x.value; }).join(', ') || '\u2014';
    data._replyto = data.email;
    bt.disabled = true; ok.style.display = 'none'; if (er) er.style.display = 'none';
    sendForm(cf, data, 'New enquiry from ' + (data.name || 'the website') + ' · avanzasports.com')
      .then(function () { ok.style.display = 'block'; cf.reset(); })
      .catch(function () { if (er) er.style.display = 'block'; })
      .then(function () { bt.disabled = false; });
  });

  /* ---------- team filter ---------- */
  var tf = $('.filter');
  if (tf) tf.addEventListener('click', function (e) { var bt = e.target.closest('button'); if (!bt) return; $$('button', tf).forEach(function (x) { x.classList.toggle('on', x === bt); x.setAttribute('aria-pressed', x === bt ? 'true' : 'false'); }); var g = bt.getAttribute('data-g'); $$('.member').forEach(function (m) { m.hidden = !(g === 'all' || m.getAttribute('data-g').indexOf(g) > -1); }); });

  /* ---------- FAQ: one open at a time ---------- */
  $$('.qa').forEach(function (q) { $$('details', q).forEach(function (dt) { dt.addEventListener('toggle', function () { if (dt.open) $$('details', q).forEach(function (o) { if (o !== dt) o.open = false; }); }); }); });
})();
