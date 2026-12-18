/* Avanza Sports — Journal CMS
   Data lives in this artifact's store:  posts/<slug> (published, readable by everyone)
                                         drafts/<slug> (editors only)
                                         site/settings (home film video)
   Images and video go to the artifact's asset storage; posts keep only the asset id. */
(function () {
  'use strict';
  var d = document, w = window, MD = w.AvzMD;
  var $ = function (s, c) { return (c || d).querySelector(s); };
  var $$ = function (s, c) { return [].slice.call((c || d).querySelectorAll(s)); };

  var S = {
    db: null, assets: null, user: null, me: null,
    posts: {}, drafts: {}, got: { posts: false, drafts: false },
    settings: null, settingsReady: false,
    filter: 'all', q: '', view: 'list',
    edit: null, orig: null, slugTouched: false, dirty: false, busy: false, mode: 'write'
  };

  /* ---------------------------------------------------------------- helpers */
  function h(tag, attrs, kids) {
    var e = d.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c == null || c === false) return; e.appendChild(typeof c === 'string' ? d.createTextNode(c) : c); });
    return e;
  }
  function toast(msg, kind) {
    var t = h('div', { class: kind || '', text: msg }); $('#toast').appendChild(t);
    setTimeout(function () { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 450); }, kind === 'err' ? 6000 : 3200);
  }
  function ask(title, text, okLabel, danger) {
    return new Promise(function (res) {
      var m = $('#modal'), ok = $('#modal-ok'), no = $('#modal-no');
      $('#modal-t').textContent = title; $('#modal-p').textContent = text; ok.textContent = okLabel || 'Confirmar';
      ok.className = 'btn ' + (danger ? 'btn-red' : 'btn-red'); m.hidden = false; ok.focus();
      var done = function (v) { m.hidden = true; ok.onclick = no.onclick = null; d.removeEventListener('keydown', esc); res(v); };
      var esc = function (e) { if (e.key === 'Escape') done(false); };
      ok.onclick = function () { done(true); }; no.onclick = function () { done(false); }; d.addEventListener('keydown', esc);
    });
  }
  function errMsg(e) {
    var c = e && e.code;
    if (c === 'quota_exceeded' || c === 'quota_or_state') return 'Se ha llenado el espacio de almacenamiento.';
    if (c === 'too_large') return 'El archivo supera el máximo de 32 MB.';
    if (c === 'unsupported_type') return (e && e.message) || 'Tipo de archivo no admitido.';
    if (c === 'rate_limited' || c === 'resource_exhausted') return 'Demasiadas operaciones seguidas. Espera unos segundos.';
    if (c === 'revoked' || c === 'not_granted') return 'Has perdido el acceso de editor en esta sesión. Recarga la página.';
    if (c === 'invalid_argument') return 'No tienes permiso para guardar o el contenido no es válido.';
    if (c === 'upstream_auth') return 'Tu sesión de GitHub ha caducado. Vuelve a entrar con un token nuevo.';
    if (c === 'conflict') return 'Otra persona guardó a la vez. Vuelve a intentarlo.';
    return 'No se ha podido completar. Inténtalo de nuevo.';
  }
  function retryOnce(fn) { return fn().catch(function (e) { if (e && (e.code === 'unavailable' || e.code === 'store_unavailable' || e.code === 'conflict')) return new Promise(function (r) { setTimeout(r, 600 + Math.random() * 600); }).then(fn); throw e; }); }
  function today() { var t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  function ago(iso) {
    if (!iso) return ''; var s = (Date.now() - Date.parse(iso)) / 1000; if (isNaN(s)) return '';
    if (s < 60) return 'hace un momento'; if (s < 3600) return 'hace ' + Math.round(s / 60) + ' min'; if (s < 86400) return 'hace ' + Math.round(s / 3600) + ' h';
    return 'hace ' + Math.round(s / 86400) + ' d';
  }
  function copyDoc(snap) { var o = {}, src = snap.data() || {}; Object.keys(src).forEach(function (k) { o[k] = src[k]; }); return o; }
  function media(src) { return S.gh ? S.gh.media(src) : src; }
  function coverSrc(p) { return media(MD.cover(p)); }
  function postUrl(p, col) { if ((col || p._col) !== 'posts') return null; return S.gh ? MD.postPath({ canonical: p.canonical, date: p.date, slug: p._id || p.slug }) : 'post.html#' + (p._id || p.slug); }
  function filmPath(s) { var v = s && s.filmVideo; if (MD.isAsset(v)) return '/_blob/' + v; if (typeof v === 'string' && /^assets\/[A-Za-z0-9._\/-]+\.(mp4|webm)$/.test(v) && v.indexOf('..') < 0) return media(v); return null; }
  function bytes(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; }

  /* ---------------------------------------------------------------- gate / boot */
  function gate(title, text, link) {
    $('#gate').hidden = false; $('#app').hidden = true;
    $('#gate-t').textContent = title; $('#gate-p').textContent = text;
    $('#gate-spin').hidden = !!link; $('#gate-a').hidden = !link;
  }
  var GH = null, TOKEN_KEY = 'avz-journal-token';
  function ghBoot() {
    var repo = d.body.getAttribute('data-repo'), branch = d.body.getAttribute('data-branch') || 'main';
    var form = $('#gh-login'), input = $('#gh-token');
    var stored = null; try { stored = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY); } catch (e) {}
    function ask(msg) {
      gate('Entrar al panel', 'Conecta tu cuenta de GitHub para publicar en la web. Solo las personas con acceso al repositorio ' + repo + ' pueden entrar.', false);
      $('#gate-spin').hidden = true; $('#gate-a').hidden = true; form.hidden = false;
      var old = $('.gh-err', form); if (old) old.remove();
      if (msg) form.insertBefore(h('p', { class: 'gh-err', text: msg }), form.firstChild);
      setTimeout(function () { input.focus(); }, 50);
    }
    function go(token, remember) {
      form.hidden = true; gate('Conectando…', 'Comprobando tu acceso al repositorio.', false);
      GH = w.AvzGitHub.create({ repo: repo, branch: branch, token: token, onCommit: trackDeploy });
      GH.connect().then(function (api) {
        try { (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token); (remember ? sessionStorage : localStorage).removeItem(TOKEN_KEY); } catch (e) {}
        S.db = api.db; S.user = api.user; S.assets = api.assets; S.gh = GH;
        var tip = $('.cms-tip p'); if (tip) tip.textContent = 'Al publicar, la web se actualiza sola en aproximadamente 1 minuto: Journal, home (las 4 últimas) y la página de la noticia. Los borradores no salen en la web.';
        return api.user.me().then(function (me) { S.me = me; $('#me-role').textContent = 'GitHub · @' + (me.id || ''); $('#gh-out').hidden = false; start(); });
      }).catch(function (e) {
        try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (x) {}
        ask(e && e.message ? e.message : 'No se ha podido conectar con GitHub.');
      });
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); var t = input.value.trim(); input.value = ''; if (t) go(t, $('#gh-remember').checked); });
    if (stored) go(stored, !!(function () { try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } })()); else ask();
  }
  function trackDeploy(sha) {
    var box = $('#deploy'), t = $('#deploy-t'); if (!box) return;
    box.hidden = false; box.className = 'cms-deploy'; t.textContent = 'Publicando cambios en la web…';
    var tries = 0, my = (trackDeploy.n = (trackDeploy.n || 0) + 1);
    (function poll() {
      if (my !== trackDeploy.n) return;
      setTimeout(function () {
        if (my !== trackDeploy.n || !S.gh) return;
        S.gh.deployStatus(sha).then(function (st) {
          if (my !== trackDeploy.n) return;
          if (st === 'done') { box.className = 'cms-deploy done'; t.textContent = 'Web actualizada'; setTimeout(function () { if (my === trackDeploy.n) box.hidden = true; }, 8000); }
          else if (st === 'failed') { box.className = 'cms-deploy failed'; t.textContent = 'La publicación ha fallado. Vuelve a guardar.'; }
          else if (st === 'unknown') { t.textContent = 'Visible en la web en ~1 minuto'; setTimeout(function () { if (my === trackDeploy.n) box.hidden = true; }, 60000); }
          else if (++tries < 40) poll();
        });
      }, tries ? 5000 : 8000);
    })();
  }
  function boot() {
    if (!w.claude || typeof w.claude.use !== 'function') { if (w.AvzGitHub && d.body.getAttribute('data-repo')) ghBoot(); else gate('Solo en claude.ai', 'Este panel necesita una conexión de publicación.', true); return; }
    var slow = setTimeout(function () { $('#gate-p').textContent = 'Está tardando más de lo normal. Seguimos intentándolo…'; }, 12000);
    Promise.all([w.claude.use('db'), w.claude.use('user')]).then(function (r) {
      var db = r[0], user = r[1];
      if (!db) { clearTimeout(slow); gate('Inicia sesión', 'Para gestionar el Journal tienes que abrir este enlace con tu sesión de claude.ai iniciada.', true); return; }
      return (user ? user.canEdit() : Promise.resolve(false)).then(function (ok) {
        clearTimeout(slow);
        if (!ok) { gate('Acceso solo para editores', 'Solo el propietario y los editores de este artifact pueden publicar en el Journal. Pide acceso de editor a Sergi.', true); return; }
        S.db = db; S.user = user;
        return Promise.all([w.claude.use('assets'), user.me()]).then(function (r2) { S.assets = r2[0]; S.me = r2[1]; start(); });
      });
    }).catch(function () { clearTimeout(slow); gate('Sin conexión', 'No se ha podido conectar con el almacenamiento del Journal. Recarga la página.', true); });
  }

  function start() {
    $('#gate').hidden = true; $('#app').hidden = false;
    $('#me-name').textContent = (S.me && S.me.name) || 'Editor';
    if (S.me && S.me.avatarUrl) $('#me-av').src = S.me.avatarUrl;
    if (!S.assets) { $('#vid-up').disabled = true; }
    wire();
    renderList();
    var slow = setTimeout(function () { if (!S.got.posts) toast('Los datos están tardando en llegar. Revisa tu conexión.', 'warn'); }, 10000);
    S.db.collection('posts').onSnapshot(function (snap) {
      if (snap.metadata.fromCache && snap.empty && !S.got.posts) return;
      var m = {}; snap.docs.forEach(function (x) { if (x.exists) { var o = copyDoc(x); o._id = x.id; o._col = 'posts'; m[x.id] = o; } });
      S.posts = m; S.got.posts = true; clearTimeout(slow); onData('posts');
    }, function (e) { clearTimeout(slow); toast('Error leyendo entradas: ' + errMsg(e), 'err'); });
    S.db.collection('drafts').onSnapshot(function (snap) {
      if (snap.metadata.fromCache && snap.empty && !S.got.drafts) return;
      var m = {}; snap.docs.forEach(function (x) { if (x.exists) { var o = copyDoc(x); o._id = x.id; o._col = 'drafts'; m[x.id] = o; } });
      S.drafts = m; S.got.drafts = true; onData('drafts');
    }, function (e) { toast('Error leyendo borradores: ' + errMsg(e), 'err'); });
    S.db.doc('site/settings').onSnapshot(function (snap) {
      S.settings = snap.exists ? copyDoc(snap) : null; if (!snap.metadata.fromCache) S.settingsReady = true; renderVideo();
    }, function () {});
  }

  function all() {
    var list = [];
    Object.keys(S.posts).forEach(function (k) { list.push(S.posts[k]); });
    Object.keys(S.drafts).forEach(function (k) { list.push(S.drafts[k]); });
    return MD.sortPosts(list);
  }
  function onData() {
    renderList();
    if (S.view === 'edit' && S.orig && !S.busy) {
      var cur = (S.orig._col === 'posts' ? S.posts : S.drafts)[S.orig._id];
      if (cur && cur.updatedAt !== S.orig.updatedAt && cur.updatedBy !== (S.me && S.me.id)) $('#ed-conflict').hidden = false;
    }
  }

  /* ---------------------------------------------------------------- views */
  function show(view) {
    S.view = view;
    $$('.cms-view').forEach(function (v) { v.hidden = v.id !== 'v-' + view; });
    $$('.cms-nav button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-view') === view || (view === 'edit' && b.getAttribute('data-view') === 'list')); });
    w.scrollTo(0, 0);
  }
  function leaveEditor() {
    if (!S.dirty) return Promise.resolve(true);
    return ask('¿Descartar cambios?', 'Hay cambios sin guardar en esta entrada. Si sales ahora se perderán.', 'Descartar', true);
  }

  /* ---------------------------------------------------------------- list */
  function renderList() {
    var list = all(), pub = list.filter(function (p) { return p._col === 'posts'; }).length, dra = list.length - pub;
    $('#nav-count').textContent = list.length;
    $('[data-c="all"]').textContent = list.length; $('[data-c="published"]').textContent = pub; $('[data-c="draft"]').textContent = dra;
    var ready = S.got.posts && S.got.drafts;
    $('#list-sub').textContent = ready ? (pub + (pub === 1 ? ' publicada' : ' publicadas') + ' · ' + dra + (dra === 1 ? ' borrador' : ' borradores')) : 'Cargando…';
    var host = $('#list'); host.textContent = '';
    if (!ready && !list.length) { for (var i = 0; i < 4; i++) host.appendChild(h('div', { class: 'skel' })); return; }
    var q = S.q.trim().toLowerCase();
    var rows = list.filter(function (p) {
      if (S.filter === 'published' && p._col !== 'posts') return false;
      if (S.filter === 'draft' && p._col !== 'drafts') return false;
      return !q || ((p.title || '') + ' ' + (p.category || '') + ' ' + (p._id || '')).toLowerCase().indexOf(q) > -1;
    });
    if (!rows.length) {
      host.appendChild(h('div', { class: 'cms-empty' }, [h('b', { text: list.length ? 'Sin resultados' : 'Aún no hay entradas' }), h('p', { text: list.length ? 'Prueba con otra búsqueda o filtro.' : 'Crea la primera noticia del Journal con «Nueva entrada».' })]));
      return;
    }
    var ids = rows.map(function (p) { return p.updatedBy; }).filter(Boolean);
    var names = {};
    rows.forEach(function (p) {
      var isPub = p._col === 'posts';
      var open = function () { openEditor(p); };
      var who = h('i', { text: p.updatedAt ? 'Editado ' + ago(p.updatedAt) : '' });
      if (p.updatedBy) names[p.updatedBy] = (names[p.updatedBy] || []).concat(who);
      host.appendChild(h('div', { class: 'row' }, [
        h('div', { class: 'th' }, [h('img', { src: coverSrc(p), alt: '', loading: 'lazy' })]),
        h('div', { class: 'tt' }, [h('b', { text: p.title || 'Sin título', onclick: open, role: 'button', tabindex: '0', onkeydown: function (e) { if (e.key === 'Enter') open(); } }),
          h('small', null, [h('span', { class: 'badge ' + (isPub ? 'pub' : 'dra'), text: isPub ? 'Publicada' : 'Borrador' }), p.featured ? h('span', { class: 'badge star', text: 'Destacada' }) : null, '  ·  /' + (p._id || '')])]),
        h('span', { class: 'cat', text: p.category || '—' }),
        h('div', { class: 'dt' }, [MD.fmtDate(p.date) || '—', who]),
        h('div', { class: 'act' }, [
          h('button', { type: 'button', text: 'Editar', onclick: open }),
          postUrl(p) ? h('a', { href: postUrl(p), text: 'Ver' }) : (S.gh ? null : h('a', { href: 'post.html#' + p._id, text: 'Ver' })),
          h('button', { type: 'button', class: 'rm', text: 'Eliminar', 'aria-label': 'Eliminar ' + (p.title || ''), onclick: function () { removePost(p); } })
        ])
      ]));
    });
    if (ids.length && S.user && S.user.profiles) S.user.profiles(ids).then(function (ps) {
      Object.keys(names).forEach(function (id) { var nm = ps[id] && ps[id].name; if (!nm) return; names[id].forEach(function (el) { el.textContent += ' · ' + nm; }); });
    }).catch(function () {});
  }

  /* ---------------------------------------------------------------- editor */
  var F = {};
  function bindFields() {
    ['title', 'slug', 'excerpt', 'body', 'date', 'author', 'featured', 'alt', 'cat', 'mt', 'md'].forEach(function (k) { F[k] = $('#f-' + k); });
  }
  function blank() {
    return { title: '', slug: '', category: 'News', date: today(), author: 'Avanza Sports', excerpt: '', body: '', coverAsset: null, coverPath: '', coverAlt: '', metaTitle: '', metaDescription: '', featured: false, status: 'draft' };
  }
  function openEditor(p) {
    (S.view === 'edit' ? leaveEditor() : Promise.resolve(true)).then(function (ok) {
      if (!ok) return;
      S.orig = p ? JSON.parse(JSON.stringify(p)) : null;
      var e = p ? JSON.parse(JSON.stringify(p)) : blank();
      e.status = p ? (p._col === 'posts' ? 'published' : 'draft') : 'draft';
      e.slug = p ? p._id : '';
      S.edit = e; S.slugTouched = !!p; S.dirty = false; $('#ed-conflict').hidden = true;
      F.title.value = e.title || ''; F.slug.value = e.slug; F.excerpt.value = e.excerpt || ''; F.body.value = e.body || '';
      F.date.value = e.date || today(); F.author.value = e.author || ''; F.featured.checked = !!e.featured;
      F.alt.value = e.coverAlt || ''; F.cat.value = e.category || ''; F.mt.value = e.metaTitle || ''; F.md.value = e.metaDescription || '';
      setMode('write'); paintCover(); paintMeta(); show('edit'); autosize(F.title); if (!p) F.title.focus();
    });
  }
  function readFields() {
    var e = S.edit;
    e.title = F.title.value.replace(/\s*\n\s*/g, ' ').trim(); e.slug = F.slug.value.trim(); e.excerpt = F.excerpt.value.trim(); e.body = F.body.value;
    e.date = F.date.value; e.author = F.author.value.trim() || 'Avanza Sports'; e.featured = F.featured.checked;
    e.coverAlt = F.alt.value.trim(); e.category = F.cat.value.trim() || 'News'; e.metaTitle = F.mt.value.trim(); e.metaDescription = F.md.value.trim();
  }
  function counter(el, n, good, max) { el.textContent = n + ' / ' + max; el.className = n === 0 ? '' : n <= good ? 'good' : n <= max ? 'warn' : 'bad'; }
  function paintMeta() {
    var e = S.edit, pub = e.status === 'published';
    var isNew = !S.orig;
    $('#ed-status').className = 'ed-status' + (pub ? ' pub' : ''); $('#ed-status b').textContent = pub ? 'Publicada' : 'Borrador';
    $('#ed-pub').textContent = pub ? 'Actualizar' : 'Publicar';
    $('#ed-draft').textContent = pub ? 'Pasar a borrador' : 'Guardar borrador';
    $('#ed-del').hidden = isNew;
    var v = $('#ed-view'), vu = isNew ? null : (S.gh ? postUrl(S.orig) : 'post.html#' + S.orig._id); v.hidden = !vu; if (vu) v.href = vu;
    var st = $('#ed-state');
    if (S.dirty) { st.textContent = 'Cambios sin guardar'; st.className = 'ed-state dirty'; }
    else if (isNew) { st.textContent = 'Nueva entrada'; st.className = 'ed-state'; }
    else { st.textContent = 'Guardado ' + ago(S.orig.updatedAt); st.className = 'ed-state ok'; }
    var ex = F.excerpt.value.trim().length; counter($('#c-excerpt'), ex, 220, 300);
    var mt = (F.mt.value.trim() || (F.title.value.trim() + ' | Avanza Sports')).length; counter($('#c-mt'), F.mt.value.trim() ? mt : 0, 60, 70);
    var md = F.md.value.trim().length; counter($('#c-md'), md, 160, 200);
    $('#serp-t').textContent = F.mt.value.trim() || ((F.title.value.trim() || 'Título de la entrada') + ' | Avanza Sports');
    $('#serp-d').textContent = F.md.value.trim() || F.excerpt.value.trim() || 'La meta description aparece aquí. Si la dejas vacía se usa la entradilla.';
    $('#serp-s').textContent = F.slug.value.trim() || 'url';
    F.mt.placeholder = (F.title.value.trim() || 'Título') + ' | Avanza Sports';
    F.md.placeholder = F.excerpt.value.trim() || 'Resumen para Google y buscadores IA (120–160 caracteres)';
    var wc = MD.words(F.body.value); $('#c-words').textContent = wc + (wc === 1 ? ' palabra' : ' palabras') + ' · ' + MD.readMins(F.body.value) + ' min de lectura';
    $('.ed-slug').classList.toggle('bad', !!F.slug.value && !MD.validSlug(F.slug.value.trim()));
    $$('#cat-chips button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-cat') === F.cat.value.trim()); });
  }
  function paintCover() {
    var e = S.edit, im = $('#cover-img'), has = MD.isAsset(e.coverAsset) || !!MD.safeSrc(e.coverPath);
    $('#cover-drop').classList.toggle('has', has); im.hidden = !has; if (has) im.src = coverSrc(e); else im.removeAttribute('src');
  }
  function markDirty() { S.dirty = true; paintMeta(); }
  var pv = 0;
  function setMode(m) {
    S.mode = m;
    $$('.ed-modes button').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-mode') === m ? 'true' : 'false'); });
    F.body.hidden = m !== 'write'; $('#toolbar').hidden = m !== 'write'; $('#preview').hidden = m !== 'preview';
    if (m === 'preview') { var host = $('#preview'); MD.render(F.body.value || '*Aún no hay contenido.*', host); if (S.gh) $$('img', host).forEach(function (im) { im.src = media(im.getAttribute('src')); }); }
  }
  function autosize(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }

  function wrapSel(before, after, placeholder) {
    var t = F.body, s = t.selectionStart, e = t.selectionEnd, v = t.value, sel = v.slice(s, e) || placeholder;
    t.setRangeText(before + sel + after, s, e, 'end');
    if (!v.slice(s, e)) { t.selectionStart = s + before.length; t.selectionEnd = s + before.length + sel.length; }
    t.focus(); t.dispatchEvent(new Event('input'));
  }
  function linePrefix(prefix, placeholder) {
    var t = F.body, s = t.selectionStart, e = t.selectionEnd, v = t.value;
    var ls = v.lastIndexOf('\n', s - 1) + 1, le = v.indexOf('\n', e); if (le < 0) le = v.length;
    var block = v.slice(ls, le) || placeholder, n = 0;
    var out = block.split('\n').map(function (l) { n++; var p = typeof prefix === 'function' ? prefix(n) : prefix; return p + l.replace(/^(#{1,4}\s+|>\s?|[-*]\s+|\d+[.)]\s+)/, ''); }).join('\n');
    var pre = ls > 0 && v[ls - 1] === '\n' && ls > 1 && v[ls - 2] !== '\n' ? '\n' : '';
    t.setRangeText(pre + out, ls, le, 'end'); t.focus(); t.dispatchEvent(new Event('input'));
  }
  function toolbar(k) {
    if (k === 'h2') linePrefix('## ', 'Título de sección');
    else if (k === 'h3') linePrefix('### ', 'Subtítulo');
    else if (k === 'b') wrapSel('**', '**', 'texto en negrita');
    else if (k === 'i') wrapSel('*', '*', 'texto en cursiva');
    else if (k === 'ul') linePrefix('- ', 'Elemento de la lista');
    else if (k === 'ol') linePrefix(function (n) { return n + '. '; }, 'Elemento de la lista');
    else if (k === 'quote') linePrefix('> ', 'Frase destacada');
    else if (k === 'hr') { var t = F.body; t.setRangeText('\n\n---\n\n', t.selectionStart, t.selectionEnd, 'end'); t.focus(); t.dispatchEvent(new Event('input')); }
    else if (k === 'link') {
      var u = w.prompt('Dirección del enlace (https://…)', 'https://');
      if (!u) return; if (!MD.safeHref(u)) { toast('El enlace debe empezar por https://', 'warn'); return; }
      wrapSel('[', '](' + u.trim() + ')', 'texto del enlace');
    } else if (k === 'image') pickFile('image/jpeg,image/png,image/webp,image/gif', function (f) { uploadImage(f).then(function (id) { if (!id) return; var t = F.body; t.setRangeText('\n\n![Describe la imagen](' + (MD.isAsset(id) ? '/_blob/' + id : id) + ')\n\n', t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input')); toast('Imagen insertada en el texto.'); }); });
  }
  function pickFile(accept, cb) { var i = h('input', { type: 'file', accept: accept }); i.addEventListener('change', function () { if (i.files && i.files[0]) cb(i.files[0]); }); i.click(); }

  /* images: downscale big photos before upload (max 2400px wide, JPEG/WebP kept light) */
  function shrink(file) {
    return new Promise(function (res) {
      if (file.type === 'image/gif' || file.size < 900 * 1024) { res({ blob: file, type: file.type }); return; }
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = 2400, sc = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        var c = d.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        var x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        c.toBlob(function (b) { res(b && b.size < file.size ? { blob: b, type: type } : { blob: file, type: file.type }); }, type, 0.86);
      };
      im.onerror = function () { URL.revokeObjectURL(url); res({ blob: file, type: file.type }); };
      im.src = url;
    });
  }
  function uploadImage(file) {
    if (!S.assets) { toast('Tu cuenta no puede subir archivos en este artifact.', 'err'); return Promise.resolve(null); }
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { toast('Usa una imagen JPG, PNG, WebP o GIF.', 'warn'); return Promise.resolve(null); }
    return shrink(file).then(function (r) { return S.assets.upload(r.blob, { type: r.type }); }).then(function (res) { return res.path || res.id; })
      .catch(function (e) { toast(errMsg(e), 'err'); return null; });
  }
  function setCover(file) {
    var busy = $('#cover-drop .ed-busy'); busy.hidden = false;
    uploadImage(file).then(function (id) {
      busy.hidden = true; if (!id) return;
      if (MD.isAsset(id)) { S.edit.coverAsset = id; S.edit.coverPath = ''; } else { S.edit.coverAsset = null; S.edit.coverPath = id; } paintCover(); markDirty();
      if (!F.alt.value.trim()) F.alt.focus();
    });
  }

  function validate(e) {
    if (!e.title) return 'Añade un título.';
    if (!MD.validSlug(e.slug)) return 'La URL solo puede tener minúsculas, números y guiones.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return 'Elige una fecha.';
    var clash = (S.posts[e.slug] || S.drafts[e.slug]);
    if (clash && !(S.orig && S.orig._id === e.slug)) return 'Ya existe otra entrada con esa URL.';
    if (JSON.stringify(e).length > 240000) return 'La entrada es demasiado larga.';
    return null;
  }
  function save(status) {
    if (S.busy) return;
    if (!F.slug.value.trim() && F.title.value.trim()) F.slug.value = MD.slugify(F.title.value);
    readFields();
    var e = S.edit, err = validate(e); if (err) { toast(err, 'warn'); return; }
    var col = status === 'published' ? 'posts' : 'drafts', now = new Date().toISOString();
    var doc = {
      slug: e.slug, title: e.title, category: e.category, date: e.date, author: e.author, excerpt: e.excerpt, body: e.body,
      coverAsset: MD.isAsset(e.coverAsset) ? e.coverAsset : null, coverPath: MD.safeSrc(e.coverPath) ? e.coverPath : '', coverAlt: e.coverAlt,
      metaTitle: e.metaTitle, metaDescription: e.metaDescription, featured: !!e.featured, status: status,
      canonical: (S.orig && S.orig.canonical) || (status === 'published' ? 'https://avanzasports.com/' + MD.postPath({ date: e.date, slug: e.slug }) : null),
      createdAt: (S.orig && S.orig.createdAt) || now, updatedAt: now, updatedBy: (S.me && S.me.id) || null
    };
    S.busy = true; $('#ed-pub').disabled = $('#ed-draft').disabled = true;
    var orig = S.orig;
    retryOnce(function () { return S.db.collection(col).doc(e.slug).set(doc); })
      .then(function () { if (orig && (orig._col !== col || orig._id !== e.slug)) return retryOnce(function () { return S.db.collection(orig._col).doc(orig._id).delete(); }); })
      .then(function () {
        if (!doc.featured || col !== 'posts') return;
        var others = Object.keys(S.posts).filter(function (k) { return k !== e.slug && S.posts[k].featured; });
        return others.reduce(function (p, k) { return p.then(function () { return S.db.collection('posts').doc(k).update({ featured: false }); }); }, Promise.resolve());
      })
      .then(function () {
        S.orig = JSON.parse(JSON.stringify(doc)); S.orig._id = e.slug; S.orig._col = col; S.edit.status = status; S.dirty = false; S.slugTouched = true;
        $('#ed-conflict').hidden = true; paintMeta();
        toast(status === 'published' ? (S.gh ? 'Guardada. En ~1 minuto estará en el Journal y en la home.' : (orig && orig._col === 'posts' ? 'Entrada actualizada. Ya está en el Journal.' : '¡Publicada! Ya aparece en el Journal y en la home.')) : 'Borrador guardado.');
      })
      .catch(function (er) { toast(errMsg(er), 'err'); })
      .then(function () { S.busy = false; $('#ed-pub').disabled = $('#ed-draft').disabled = false; });
  }
  function removePost(p) {
    ask('¿Eliminar entrada?', '«' + (p.title || p._id) + '» se borrará del Journal para siempre. Esta acción no se puede deshacer.', 'Eliminar', true).then(function (ok) {
      if (!ok) return;
      retryOnce(function () { return S.db.collection(p._col).doc(p._id).delete(); }).then(function () {
        toast('Entrada eliminada.');
        if (S.view === 'edit' && S.orig && S.orig._id === p._id) { S.dirty = false; show('list'); }
      }).catch(function (e) { toast(errMsg(e), 'err'); });
    });
  }

  /* ---------------------------------------------------------------- film video */
  function renderVideo() {
    var s = S.settings, src = filmPath(s), id = src, v = $('#vid-prev');
    $('#vid-empty').hidden = !!id; v.hidden = !id;
    if (id) { if (v.getAttribute('src') !== src) { v.src = src; var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } } else v.removeAttribute('src');
    var meta = $('#vid-meta'); meta.textContent = '';
    var row = function (k, val) { meta.appendChild(h('div', null, [h('dt', { text: k }), h('dd', { text: val })])); };
    if (id) {
      row('Estado', 'Activo en la home'); if (s.filmVideoName) row('Archivo', String(s.filmVideoName));
      if (s.filmVideoSize) row('Tamaño', bytes(+s.filmVideoSize)); if (s.filmUpdatedAt) row('Subido', ago(s.filmUpdatedAt));
    } else row('Estado', S.settingsReady || s ? 'Sin vídeo' : 'Cargando…');
    $('#vid-up').lastChild.textContent = id ? 'Reemplazar vídeo' : 'Subir vídeo';
    $('#vid-del').hidden = !id;
  }
  function writeSettings(patch) {
    return S.db.doc('site/settings').get().then(function (snap) {
      if (!snap.exists && snap.metadata.fromCache) throw { code: 'unavailable' };
      var base = snap.exists ? copyDoc(snap) : { journalLive: true };
      Object.keys(patch).forEach(function (k) { base[k] = patch[k]; });
      return S.db.doc('site/settings').set(base);
    });
  }
  function uploadVideo(file) {
    if (!S.assets) { toast('Tu cuenta no puede subir archivos en este artifact.', 'err'); return; }
    var type = file.type || (/\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4');
    if (!/^video\/(mp4|webm)$/.test(type)) { toast('Usa un vídeo MP4 o WebM.', 'warn'); return; }
    var maxMb = S.gh ? 45 : 32; if (file.size > maxMb * 1048576) { toast('El vídeo pesa ' + bytes(file.size) + '. El máximo es ' + maxMb + ' MB: expórtalo más ligero.', 'warn'); return; }
    var busy = $('#vid-busy'); busy.hidden = false; $('#vid-up').disabled = true;
    var prev = S.settings && S.settings.filmVideo;
    S.assets.upload(file, { type: type }).then(function (res) {
      return retryOnce(function () { return writeSettings({ filmVideo: res.id, filmVideoType: type, filmVideoSize: res.sizeBytes || file.size, filmVideoName: file.name.slice(0, 120), filmUpdatedAt: new Date().toISOString() }); })
        .then(function () { if (prev && prev !== res.id && (MD.isAsset(prev) || S.gh)) return S.assets.delete(prev).catch(function () {}); });
    }).then(function () { toast(S.gh ? 'Vídeo subido. Estará en la home en cuanto se publique (~1 min).' : 'Vídeo activo: ya se reproduce en la home.'); })
      .catch(function (e) { toast(errMsg(e), 'err'); })
      .then(function () { busy.hidden = true; $('#vid-up').disabled = false; });
  }
  function removeVideo() {
    var id = S.settings && S.settings.filmVideo; if (!id) return;
    ask('¿Quitar el vídeo?', 'La home volverá a mostrar la imagen fija en el bloque del film. El archivo se borrará del almacenamiento.', 'Quitar', true).then(function (ok) {
      if (!ok) return;
      retryOnce(function () { return writeSettings({ filmVideo: null, filmVideoName: null, filmVideoSize: null, filmVideoType: null, filmUpdatedAt: new Date().toISOString() }); })
        .then(function () { return S.assets ? S.assets.delete(id).catch(function () {}) : null; })
        .then(function () { toast('Vídeo quitado.'); }).catch(function (e) { toast(errMsg(e), 'err'); });
    });
  }

  /* ---------------------------------------------------------------- wiring */
  function wire() {
    bindFields();
    $$('.cms-nav button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-view');
        (S.view === 'edit' ? leaveEditor() : Promise.resolve(true)).then(function (ok) { if (ok) { S.dirty = false; show(v); } });
      });
    });
    $$('[data-filter]').forEach(function (b) {
      b.addEventListener('click', function () { S.filter = b.getAttribute('data-filter'); $$('[data-filter]').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); }); renderList(); });
    });
    $('#q').addEventListener('input', function (e) { S.q = e.target.value; renderList(); });
    $('#new-post').addEventListener('click', function () { openEditor(null); });
    $('#ed-back').addEventListener('click', function () { leaveEditor().then(function (ok) { if (ok) { S.dirty = false; show('list'); } }); });
    $('#ed-pub').addEventListener('click', function () { save('published'); });
    $('#ed-draft').addEventListener('click', function () { save('draft'); });
    $('#ed-del').addEventListener('click', function () { if (S.orig) removePost(S.orig); });
    $('#ed-reload').addEventListener('click', function () { var cur = S.orig && (S.orig._col === 'posts' ? S.posts : S.drafts)[S.orig._id]; S.dirty = false; if (cur) openEditor(cur); });
    $('#ed-view').addEventListener('click', function (e) { if (S.dirty) { e.preventDefault(); leaveEditor().then(function (ok) { if (ok) { S.dirty = false; location.href = $('#ed-view').getAttribute('href'); } }); } });

    F.title.addEventListener('input', function () {
      autosize(F.title);
      if (!S.slugTouched) F.slug.value = MD.slugify(F.title.value);
      markDirty();
    });
    F.slug.addEventListener('input', function () { S.slugTouched = true; markDirty(); });
    F.slug.addEventListener('blur', function () { F.slug.value = MD.slugify(F.slug.value); paintMeta(); });
    [F.excerpt, F.body, F.date, F.author, F.alt, F.cat, F.mt, F.md].forEach(function (el) { el.addEventListener('input', markDirty); });
    F.featured.addEventListener('change', markDirty);
    $$('#cat-chips button').forEach(function (b) { b.addEventListener('click', function () { F.cat.value = b.getAttribute('data-cat'); markDirty(); }); });
    $$('.ed-modes button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
    $$('#toolbar button').forEach(function (b) { b.addEventListener('mousedown', function (e) { e.preventDefault(); }); b.addEventListener('click', function () { toolbar(b.getAttribute('data-md')); }); });

    var drop = $('#cover-drop'), cf = $('#cover-file');
    drop.addEventListener('click', function () { cf.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cf.click(); } });
    cf.addEventListener('change', function () { if (cf.files[0]) setCover(cf.files[0]); cf.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) setCover(f); });

    var vf = $('#vid-file');
    $('#vid-up').addEventListener('click', function () { vf.click(); });
    vf.addEventListener('change', function () { if (vf.files[0]) uploadVideo(vf.files[0]); vf.value = ''; });
    $('#vid-del').addEventListener('click', removeVideo);
    var stage = $('#vid-stage');
    ['dragenter', 'dragover'].forEach(function (ev) { stage.addEventListener(ev, function (e) { e.preventDefault(); }); });
    stage.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) uploadVideo(f); });

    d.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && S.view === 'edit') { e.preventDefault(); save(S.edit.status === 'published' ? 'published' : 'draft'); }
    });
    w.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
    var out = $('#gh-out'); if (out) out.addEventListener('click', function () { try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} location.reload(); });
    setInterval(function () { if (S.view === 'list') renderList(); else if (S.view === 'edit' && !S.dirty) paintMeta(); }, 60000);
  }

  boot();
})();
