/* Avanza Sports — Journal helpers: a small, safe Markdown renderer (DOM only, never innerHTML)
   plus the shared post utilities used by the public pages and the CMS. */
(function (w) {
  'use strict';
  var d = document;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function safeHref(u) {
    u = String(u || '').trim();
    if (/^https:\/\/[^\s"'<>]+$/i.test(u) || /^mailto:[^\s"'<>]+$/i.test(u)) return u;
    if (/^[a-z0-9-]+\.html(#[a-z0-9-]*)?$/i.test(u)) return u; // pages of this site
    if (/^\/[a-z0-9\/_-]*$/i.test(u)) return u.slice(1) || './';
    return null;
  }
  function safeSrc(u) {
    u = String(u || '').trim();
    if (/^\/_blob\/[A-Za-z0-9_-]{8,64}$/.test(u) || (/^assets\/[A-Za-z0-9._\/-]+\.(jpe?g|png|webp|gif)$/i.test(u) && u.indexOf('..') < 0)) return u;
    return null;
  }
  function isAsset(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id); }
  function cover(p) {
    if (p && isAsset(p.coverAsset)) return '/_blob/' + p.coverAsset;
    return (p && safeSrc(p.coverPath)) || 'assets/og-image.jpg';
  }

  /* inline: **bold**, *italic*, [text](url) */
  function inline(text, parent) {
    var re = /(\*\*([^*]+?)\*\*)|(\*([^*\s][^*]*?)\*)|(\[([^\]]+)\]\(([^)\s]+)\))/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parent.appendChild(d.createTextNode(text.slice(last, m.index)));
      if (m[1]) { var b = d.createElement('strong'); inline(m[2], b); parent.appendChild(b); }
      else if (m[3]) { var i = d.createElement('em'); inline(m[4], i); parent.appendChild(i); }
      else {
        var href = safeHref(m[7]);
        if (href) {
          var a = d.createElement('a'); a.href = href;
          if (/^https:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; }
          inline(m[6], a); parent.appendChild(a);
        } else parent.appendChild(d.createTextNode(m[6]));
      }
      last = re.lastIndex;
    }
    if (last < text.length) parent.appendChild(d.createTextNode(text.slice(last)));
  }

  /* blocks: ## / ### headings, paragraphs, - and 1. lists, > quotes, ![alt](src) images, --- rules */
  function render(src, host) {
    host.textContent = '';
    var lines = String(src || '').replace(/\r\n?/g, '\n').split('\n'), i = 0, para = [];
    function flush() { if (para.length) { var p = d.createElement('p'); inline(para.join(' '), p); host.appendChild(p); para = []; } }
    while (i < lines.length) {
      var t = lines[i].trim(), m;
      if (!t) { flush(); i++; continue; }
      if ((m = /^(#{2,4})\s+(.+)$/.exec(t))) { flush(); var h = d.createElement('h' + Math.min(m[1].length, 4)); inline(m[2], h); host.appendChild(h); i++; continue; }
      if ((m = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(t))) {
        flush(); var s = safeSrc(m[2]);
        if (s) {
          var fig = d.createElement('figure'), im = d.createElement('img'); im.src = s; im.alt = m[1]; im.loading = 'lazy'; im.decoding = 'async'; fig.appendChild(im);
          if (m[1]) { var fc = d.createElement('figcaption'); fc.textContent = m[1]; fig.appendChild(fc); }
          host.appendChild(fig);
        }
        i++; continue;
      }
      if (/^>/.test(t)) {
        flush(); var bq = d.createElement('blockquote'), buf = [];
        while (i < lines.length && /^>/.test(lines[i].trim())) { buf.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        var qp = d.createElement('p'); inline(buf.join(' '), qp); bq.appendChild(qp); host.appendChild(bq); continue;
      }
      if (/^[-*]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) {
        flush(); var ordered = /^\d/.test(t), rx = ordered ? /^\d+[.)]\s+/ : /^[-*]\s+/, list = d.createElement(ordered ? 'ol' : 'ul');
        while (i < lines.length && rx.test(lines[i].trim())) { var li = d.createElement('li'); inline(lines[i].trim().replace(rx, ''), li); list.appendChild(li); i++; }
        host.appendChild(list); continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); host.appendChild(d.createElement('hr')); i++; continue; }
      para.push(t); i++;
    }
    flush();
  }

  function plain(src) {
    return String(src || '').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#>*_`]/g, '').replace(/\s+/g, ' ').trim();
  }
  function words(src) { var t = plain(src); return t ? t.split(' ').length : 0; }
  function readMins(src) { return Math.max(1, Math.round(words(src) / 220)); }
  function fmtDate(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!p) return '';
    return MONTHS[+p[2] - 1] + ' ' + p[3] + ', ' + p[1];
  }
  function slugify(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
  }
  function validSlug(s) { return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s || '') && s.length <= 80; }
  function postPath(p) {
    var c = (p && p.canonical) || '';
    if (/^https:\/\/avanzasports\.com\/[a-z0-9\/_-]+$/i.test(c)) return c.replace(/^https:\/\/avanzasports\.com\//i, '');
    var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((p && p.date) || '');
    return d ? d[1] + '/' + d[2] + '/' + d[3] + '/' + p.slug + '/' : 'journals/';
  }
  function sortPosts(list) {
    return list.slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''); });
  }

  w.AvzMD = { render: render, plain: plain, words: words, readMins: readMins, fmtDate: fmtDate, slugify: slugify, validSlug: validSlug,
              safeSrc: safeSrc, safeHref: safeHref, isAsset: isAsset, cover: cover, sortPosts: sortPosts, postPath: postPath };
})(window);
