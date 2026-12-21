/* Avanza Sports — Journal CMS, GitHub backend (live site on GitHub Pages / final domain).
   Exposes the same small interface the CMS uses inside claude.ai (db / assets / user), stored in the repository:
     content/posts.json   every story (status "published" | "draft")
     content/site.json    home settings (film video)
     assets/uploads/…     images and video uploaded from the CMS
   Each save is one commit; GitHub Actions rebuilds and redeploys the site (~1 min). */
(function (w) {
  'use strict';
  var API = 'https://api.github.com';

  function b64encodeBytes(u8) { var s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function b64text(str) { return b64encodeBytes(new TextEncoder().encode(str)); }
  function textFromB64(b64) { var bin = atob(String(b64 || '').replace(/\s/g, '')), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new TextDecoder().decode(u8); }
  function blobB64(blob) { return blob.arrayBuffer().then(function (buf) { return b64encodeBytes(new Uint8Array(buf)); }); }
  function rand() { return Math.random().toString(36).slice(2, 8); }
  function err(code, message, status) { var e = new Error(message || code); e.code = code; e.status = status; return e; }

  function create(cfg) {
    var repo = cfg.repo, branch = cfg.branch || 'main', token = cfg.token;
    var S = { posts: [], postsSha: null, site: {}, siteSha: null, login: null, name: '', avatar: '', listeners: [], local: {}, lastCommit: null, onCommit: cfg.onCommit || function () {} };

    function gh(path, opt) {
      opt = opt || {};
      var headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', Authorization: 'Bearer ' + token };
      if (opt.body) headers['Content-Type'] = 'application/json';
      return fetch(API + path, { method: opt.method || 'GET', headers: headers, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store' })
        .then(function (r) {
          if (r.status === 204) return null;
          return r.json().catch(function () { return null; }).then(function (j) {
            if (r.ok) return j;
            var m = (j && j.message) || ('HTTP ' + r.status);
            if (r.status === 401) throw err('upstream_auth', 'El token no es válido o ha caducado.', 401);
            if (r.status === 403 && /rate limit/i.test(m)) throw err('rate_limited', m, 403);
            if (r.status === 403 || (r.status === 404 && opt.method && opt.method !== 'GET')) throw err('not_granted', 'El token no tiene permiso de escritura en ' + repo + '.', r.status);
            if (r.status === 409 || r.status === 422 && /sha/i.test(m)) throw err('conflict', m, r.status);
            if (r.status === 404) throw err('not_found', m, 404);
            if (r.status === 413 || /too large/i.test(m)) throw err('too_large', m, r.status);
            throw err('upstream_error', m, r.status);
          });
        });
    }
    function getFile(path) {
      return gh('/repos/' + repo + '/contents/' + path + '?ref=' + encodeURIComponent(branch)).then(function (j) { return { sha: j.sha, text: j.content ? textFromB64(j.content) : '' }; })
        .catch(function (e) { if (e.code === 'not_found') return { sha: null, text: '' }; throw e; });
    }
    function putFile(path, contentB64, sha, message) {
      var body = { message: message, content: contentB64, branch: branch };
      if (sha) body.sha = sha;
      if (S.name || S.login) body.committer = undefined;
      return gh('/repos/' + repo + '/contents/' + path, { method: 'PUT', body: body }).then(function (j) {
        S.lastCommit = j && j.commit ? j.commit.sha : null; if (S.lastCommit) S.onCommit(S.lastCommit); return j;
      });
    }
    function deleteFile(path, message) {
      return gh('/repos/' + repo + '/contents/' + path + '?ref=' + encodeURIComponent(branch)).then(function (j) {
        return gh('/repos/' + repo + '/contents/' + path, { method: 'DELETE', body: { message: message, sha: j.sha, branch: branch } });
      }).then(function (j) { S.lastCommit = j && j.commit ? j.commit.sha : null; if (S.lastCommit) S.onCommit(S.lastCommit); return true; })
        .catch(function (e) { if (e.code === 'not_found') return false; throw e; });
    }

    function parsePosts(t) { try { var a = JSON.parse(t || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    function parseSite(t) { try { var o = JSON.parse(t || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
    function load() {
      return Promise.all([getFile('content/posts.json'), getFile('content/site.json')]).then(function (r) {
        S.posts = parsePosts(r[0].text); S.postsSha = r[0].sha; S.site = parseSite(r[1].text); S.siteSha = r[1].sha; notify();
      });
    }

    /* ---- snapshots in the shape the CMS expects ---- */
    function snap(id, data) { var d = data ? JSON.parse(JSON.stringify(data)) : undefined; return { id: id, exists: !!data, data: function () { return d; }, metadata: { fromCache: false, hasPendingWrites: false } }; }
    function colSnap(col) {
      var st = col === 'posts' ? 'published' : 'draft';
      var docs = S.posts.filter(function (p) { return (p.status || 'published') === st; }).map(function (p) { return snap(p.slug, p); });
      return { docs: docs, size: docs.length, empty: !docs.length, docChanges: function () { return []; }, metadata: { fromCache: false, hasPendingWrites: false } };
    }
    function notify() {
      S.listeners.forEach(function (l) {
        try { if (l.kind === 'col') l.cb(colSnap(l.col)); else l.cb(snap('settings', S.site)); } catch (e) { /* listener errors stay local */ }
      });
    }

    /* ---- writes: mutations within ~250 ms go out as ONE commit, applied to the latest file ---- */
    var queue = [], timer = null, chain = Promise.resolve();
    function enqueue(m) {
      return new Promise(function (res, rej) {
        m.res = res; m.rej = rej; queue.push(m);
        clearTimeout(timer); timer = setTimeout(flush, 250);
      });
    }
    function apply(list, m) {
      var st = m.col === 'posts' ? 'published' : 'draft';
      var idx = -1; list.forEach(function (p, i) { if (p.slug === m.id) idx = i; });
      if (m.op === 'set') { var d = JSON.parse(JSON.stringify(m.data)); d.slug = m.id; d.status = st; if (idx > -1) list[idx] = d; else list.push(d); }
      else if (m.op === 'update') { if (idx < 0 || (list[idx].status || 'published') !== st) throw err('invalid_argument', 'No existe'); Object.keys(m.data).forEach(function (k) { list[idx][k] = m.data[k]; }); }
      else if (m.op === 'delete') { if (idx > -1 && (list[idx].status || 'published') === st) list.splice(idx, 1); }
    }
    function describe(batch) {
      var s = batch.filter(function (m) { return m.op === 'set'; })[0];
      if (s) return (s.col === 'posts' ? 'Journal: publica «' : 'Journal: borrador «') + (s.data.title || s.id) + '»';
      var d = batch.filter(function (m) { return m.op === 'delete'; })[0];
      if (d) return 'Journal: elimina «' + d.id + '»';
      return 'Journal: actualiza entradas';
    }
    function flush() {
      var batch = queue.splice(0); if (!batch.length) return;
      chain = chain.then(function () {
        var attempt = function (n) {
          return getFile('content/posts.json').then(function (f) {
            var list = parsePosts(f.text);
            batch.forEach(function (m) { apply(list, m); });
            list.sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
            return putFile('content/posts.json', b64text(JSON.stringify(list, null, 1) + '\n'), f.sha, describe(batch)).then(function (j) {
              S.posts = list; S.postsSha = j.content.sha; notify();
            });
          }).catch(function (e) { if (e.code === 'conflict' && n < 2) return attempt(n + 1); throw e; });
        };
        return attempt(0).then(function () { batch.forEach(function (m) { m.res(); }); }, function (e) { batch.forEach(function (m) { m.rej(e); }); });
      });
    }
    function saveSite(obj) {
      chain = chain.then(function () {
        var attempt = function (n) {
          return getFile('content/site.json').then(function (f) {
            return putFile('content/site.json', b64text(JSON.stringify(obj, null, 1) + '\n'), f.sha, 'Home: actualiza el vídeo del film').then(function (j) { S.site = obj; S.siteSha = j.content.sha; notify(); });
          }).catch(function (e) { if (e.code === 'conflict' && n < 2) return attempt(n + 1); throw e; });
        };
        return attempt(0);
      });
      return chain;
    }

    function docRef(col, id) {
      if (col === 'site' && id === 'settings') return {
        id: id,
        get: function () { return Promise.resolve(snap('settings', S.site)); },
        set: function (data) { return saveSite(JSON.parse(JSON.stringify(data))); },
        onSnapshot: function (cb) { S.listeners.push({ kind: 'doc', cb: cb }); setTimeout(function () { cb(snap('settings', S.site)); }, 0); return function () {}; }
      };
      return {
        id: id,
        get: function () { var p = S.posts.filter(function (x) { return x.slug === id && (x.status || 'published') === (col === 'posts' ? 'published' : 'draft'); })[0]; return Promise.resolve(snap(id, p)); },
        set: function (data) { return enqueue({ op: 'set', col: col, id: id, data: data }); },
        update: function (data) { return enqueue({ op: 'update', col: col, id: id, data: data }); },
        delete: function () { return enqueue({ op: 'delete', col: col, id: id }); }
      };
    }
    function colRef(col) {
      return {
        orderBy: function () { return colRef(col); },
        doc: function (id) { return docRef(col, id); },
        onSnapshot: function (cb) { S.listeners.push({ kind: 'col', col: col, cb: cb }); setTimeout(function () { cb(colSnap(col)); }, 0); return function () {}; }
      };
    }
    var db = {
      collection: function (c) { return colRef(c); },
      doc: function (path) { var p = path.split('/'); return docRef(p[0], p[1]); }
    };

    var assets = {
      upload: function (blob, opt) {
        var type = (opt && opt.type) || blob.type || '';
        var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm' }[type];
        if (!ext) return Promise.reject(err('unsupported_type', 'Tipo de archivo no admitido.'));
        if (blob.size > 45 * 1048576) return Promise.reject(err('too_large', 'Máximo 45 MB.'));
        var now = new Date(), dir = /^video/.test(type) ? 'assets/uploads/video' : 'assets/uploads/' + now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
        var path = dir + '/' + now.getTime().toString(36) + '-' + rand() + '.' + ext;
        return blobB64(blob).then(function (c) { return putFile(path, c, null, 'Journal: sube ' + path.split('/').pop()); }).then(function () {
          var url = URL.createObjectURL(blob); S.local[path] = url;
          return { id: path, path: path, url: url, sizeBytes: blob.size, contentType: type };
        });
      },
      delete: function (path) {
        if (!/^assets\/uploads\/[A-Za-z0-9._\/-]+$/.test(path || '') || path.indexOf('..') > -1) return Promise.resolve({ deleted: false });
        return deleteFile(path, 'Journal: elimina ' + path.split('/').pop()).then(function (ok) { return { deleted: ok }; });
      },
      list: function () { return Promise.resolve({ assets: [], usage: {} }); }
    };

    var user = {
      canEdit: function () { return Promise.resolve(true); }, isOwner: function () { return Promise.resolve(false); }, can: function () { return Promise.resolve(null); },
      id: function () { return Promise.resolve(S.login); },
      me: function () { return Promise.resolve({ id: S.login, name: S.name || S.login || '', avatarUrl: S.avatar || 'assets/brand/avanza-symbol-white.png', color: '#D52727', email: null, isOwner: false, canEdit: true }); },
      profiles: function (ids) { var o = {}; [].concat(ids).forEach(function (i) { o[i] = { id: i, name: i || '', avatarUrl: '', color: '#888', email: null, isMe: i === S.login, guest: false, roles: null }; }); return Promise.resolve(o); }
    };

    function connect() {
      return gh('/user').then(function (u) {
        S.login = u.login; S.name = u.name || u.login; S.avatar = u.avatar_url && /^https:\/\/avatars\.githubusercontent\.com\//.test(u.avatar_url) ? u.avatar_url : '';
        return gh('/repos/' + repo);
      }).then(function (r) {
        if (!r.permissions || !r.permissions.push) throw err('not_granted', 'Tu usuario de GitHub no puede publicar en ' + repo + '.');
        return load();
      }).then(function () { return { db: db, assets: assets, user: user }; });
    }

    /* deployment status of the last commit (needs "Actions: read" on the token; otherwise unknown) */
    function deployStatus(sha) {
      return gh('/repos/' + repo + '/actions/runs?per_page=5&head_sha=' + encodeURIComponent(sha)).then(function (j) {
        var run = j && j.workflow_runs && j.workflow_runs[0]; if (!run) return 'queued';
        if (run.status !== 'completed') return 'running';
        return run.conclusion === 'success' ? 'done' : (run.conclusion === 'cancelled' ? 'superseded' : 'failed');
      }).catch(function () { return 'unknown'; });
    }
    function media(path) { return S.local[path] || path; }

    return { connect: connect, deployStatus: deployStatus, media: media, reload: load, repo: repo };
  }

  w.AvzGitHub = { create: create };
})(window);
