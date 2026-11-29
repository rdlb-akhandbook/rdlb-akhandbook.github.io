// the bar in x-bar.css can be pressed and dragged; its height stands for the whole page
(() => {
  const root = document.documentElement, W = 8;
  const go = e => scrollTo(0, (root.scrollHeight - innerHeight) * Math.min(1, Math.max(0, e.clientY / innerHeight)));
  let held = false;
  addEventListener('pointerdown', e => {
    if (e.clientX < innerWidth - W) return;
    held = true; root.setPointerCapture(e.pointerId); e.preventDefault(); go(e);
  });
  addEventListener('pointermove', e => { if (held) go(e); });
  addEventListener('pointerup', () => { held = false; });
  addEventListener('pointercancel', () => { held = false; });
})();

// A role clicked in the header jumps there at once (author, 2026-11-27: "when i click on stall, it waits on shift while
// good UX would jump to stall but playing the loading screen", "the loading screen thats not on the header"): the browser
// keeps showing this page until the next one has arrived, so this page itself turns its header to the clicked role and
// covers the cards with the loader. The next page reads 'x-jump' and starts with its loader already up (the template),
// so the loader never blinks between the two. Coming back with the browser's Back puts this page as it was.
// The clicked role's own page and branch rows are drawn at once too (author, 2026-11-27: "this looks weird since it
// initially loads no sub roles"): the pages from the header's TAGS, the branches from roles/x-branches.js (the build
// keeps it), so the header and the loader stand where the next page will have them.
(() => {
  let undo = null;
  if (document.getElementById('sh-tags') && !window.X_BRANCHES) {
    const s = document.createElement('script'); s.src = 'x-branches.js'; s.async = true; document.head.append(s);
  }
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);
  const tagsOf = () => { try { return TAGS; } catch (err) { return null; } };
  const labelOf = (href, fallback) => { for (const [, ps] of tagsOf() || []) for (const [lab, f] of ps) if (f === href) return lab; return fallback; };
  // the loader over the cards, as the page's own (.ld in the template), shown at once
  const cover = name => {
    const list = $('list'), ld = document.createElement('div');
    ld.className = 'ld on f jump'; ld.setAttribute('aria-hidden', 'true');
    ld.innerHTML = '<div class="box"><div class="bar"><i></i></div><div class="row"><span>LOADING // <span></span></span><b><span>0</span> %</b></div></div>';
    ld.querySelector('.row span span').textContent = name.toUpperCase();
    const l = list.getBoundingClientRect(), h = Math.max(240, innerHeight - l.top, l.height);
    Object.assign(ld.style, { left: l.left + scrollX + 'px', top: l.top + scrollY + 'px', width: l.width + 'px', height: h + 'px',
      visibility: 'visible', animation: 'none', opacity: 1, pointerEvents: 'auto' });
    document.body.append(ld);
    const b = ld.firstElementChild; b.style.marginTop = Math.max(0, (Math.max(240, innerHeight - l.top) - b.offsetHeight) / 2) + 'px';
    if (l.top < 0) scrollTo(0, Math.max(0, l.top + scrollY - 120));   // scrolled down the cards: bring the loader into view
    return ld;
  };

  // ---- the role swap in place (author, 2026-11-28: "swaps content in place ... is this on the table", "500 is
  // unfortunately unacceptable"): a role page built from the same template as this one (X_SWAP in roles/x-branches.js,
  // the build keeps it) is not loaded as a new page. Its data file replaces this role's data, this role's code run ends
  // (X_RUN: its page-wide listeners and observers stop) and the same code runs again on the new data. The browser keeps
  // one page, so the roles walked through never pile up as pages waiting to be swept (AUTHOR-DECISIONS #32). The address
  // bar and Back work as with pages; a page from another template (NUKE, AFK, SP, eHP) still loads as a page.
  const CODE = (document.querySelector('script[src^="x-card."]') || { getAttribute: () => null }).getAttribute('src');
  let cur = (() => { try { return PAGE; } catch (err) { return null; } })(), token = 0, swapLd = null, goal = null;
  window.X_CUR = cur;   // the role on screen, for clip-popup.js's AIDS (x.html#role and a swapped role keep x.html or the first page in the address)
  // one page for every role, x.html#<role> (author, 2026-11-28: "do it, one x.html with #role"; roles/build_x_one.py): a
  // swapped role's address is x.html#<role>. Opened from disk a page's own address cannot change (pushState refuses
  // file:// in Chromium) but its # can, so there the swap runs in x.html only, and a role page sends its role clicks there.
  const ONE = !!window.X_ONE, DISK = location.protocol === 'file:';
  const addr = href => 'x.html#' + href.replace(/^x-|\.html$/g, '');
  const roleAt = () => /(^|\/)x\.html$/.test(location.pathname) ? 'x-' + decodeURIComponent(location.hash.slice(1)) + '.html'
    : decodeURIComponent(location.pathname.split('/').pop());
  const sameKind = href => {
    const S = window.X_SWAP, a = S && S[cur], b = S && S[href];
    return !!(cur && CODE && a && b && a[0] === b[0] && a[2] === CODE && b[2] === CODE);
  };
  const canSwap = href => !!((ONE || !DISK) && window.X_PAGE && window.X_RUN && sameKind(href));
  // the roles x.html shows: the template and card code most role pages share (as build_x_one.py picks them)
  const toOne = href => {
    const S = window.X_SWAP || {}, n = {}, b = S[href];
    for (const v of Object.values(S)) n[v[0] + ' ' + v[2]] = (n[v[0] + ' ' + v[2]] || 0) + 1;
    return !!b && b[0] + ' ' + b[2] === Object.keys(n).sort((x, y) => n[y] - n[x])[0];
  };
  // the header for a role, drawn as the page's own header script draws it
  const drawHead = href => {
    const T = tagsOf(); if (!T) return;
    const n = T.findIndex(t => t[1].some(p => p[1] === href)) + 1, tag = T[n - 1], two = x => String(x).padStart(2, '0');
    if (!tag) return;
    document.querySelectorAll('#sh-tags a').forEach(x => x.textContent === tag[0]
      ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
    $('sh-tag').textContent = tag[0]; $('sh-idx').textContent = `${two(n)} // ${two(T.length)}`;
    $('subpages').style.visibility = ''; $('subpages').hidden = false;
    $('subpages').innerHTML = tag[1].map(([lab, f]) => `<a href="${esc(f)}"${f === href ? ' aria-current="page"' : ''}>${esc(lab)}</a>`).join('');
    const br = (window.X_BRANCHES || {})[href] || [];
    $('branches').style.visibility = '';
    $('branches').innerHTML = ['', ...br].map(b => `<button type="button" data-b="${esc(b)}" aria-pressed="${b === ''}">${esc(b || 'ALL')}</button>`).join('');
    const c = (window.X_COUNTS || {})[href];
    if (c != null) $('count').textContent = `${c} / ${c} SHOWN`;
  };
  const swap = async (href, push) => {
    const my = ++token; goal = href;
    if (swapLd) swapLd.remove();
    const ld = swapLd = cover(labelOf(href, href));
    const bar = ld.querySelector('.bar i'), pct = ld.querySelector('.row b span');
    const at = p => { bar.style.width = p + '%'; pct.textContent = Math.round(p); };
    drawHead(href); at(10);
    // the new role's data, as plain JSON (x_split.py <page>.data.json): read, then let go of with the role, where the
    // browser keeps a script file for the whole visit (measured 2026-11-28: 94 MB of data scripts kept after 32 roles)
    let data = null;
    if (!DISK) try { const r = await fetch(href.replace(/\.html$/, '.data.json')); if (r.ok) data = await r.json(); } catch (err) {}
    else {   // from disk fetch is refused: the role's data script, as the page loads it (kept by the browser for the visit)
      const prev = window.X_DATA; window.X_DATA = null;
      await new Promise(r => { const s = document.createElement('script'); s.src = href.replace(/\.html$/, '.data-1.js');
        s.onload = s.onerror = () => { s.remove(); r(); }; document.head.append(s); });
      data = window.X_DATA; window.X_DATA = prev;
    }
    if (my !== token) return;
    if (!data) { location.href = ONE ? href : addr(href); return; }   // no data file: load the role as a page
    // the enemy panel's figures (<page>.en.js) before the cards are built, if the reader left the panel set
    let set = null;
    try { set = JSON.parse(sessionStorage.getItem('x-enemy') || 'null'); } catch (err) {}
    window.X_EN_ST = null;
    if (set && (set.d || set.r || set.dr) && data.ENEMY && data.ENEMY.some(Boolean)) {
      const es = document.createElement('script'); es.src = href.replace(/\.html$/, '.en.js');
      await new Promise(r => { es.onload = es.onerror = r; document.head.append(es); });
      es.remove();
      if (my !== token) return;
    }
    window.X_DATA = data;
    if (push) {
      try { history.pushState({ x: href }, '', addr(href)); } catch (err) { location.href = addr(href); return; }
    }
    history.scrollRestoration = 'manual';   // the role's cards are built anew; Back starts at the top, as a page load
    at(35);
    // this role's run ends; the parts its code filled go back to how the page has them before its code runs
    window.X_RUN.abort();
    const enp = $('enp');
    // animations made in script (the panel's KEEPING ring, endless) stay on the page's timeline after their element has
    // left, and would keep the old role's panel and, through it, its cards and code (seen in a heap snapshot): ended first
    for (const el of [enp, $('list')]) if (el && el.getAnimations) el.getAnimations({ subtree: true }).forEach(an => an.cancel());
    if (enp && !enp.hidden) {   // the bubble stays up until the new role's own is built (as across a page load)
      const g = document.createElement('div'); g.innerHTML = enp.outerHTML.replace(/ id="(?!enp-ring-path")[^"]*"/g, '');
      const a = g.firstElementChild; a.hidden = false; a.id = 'enp-ghost'; a.setAttribute('aria-hidden', 'true'); a.inert = true; a.style.pointerEvents = 'none';
      $('enp-ghost')?.remove(); enp.before(a);
    }
    if (enp && window.X_ENP0) enp.replaceWith(window.X_ENP0.cloneNode(true));
    const list = $('list'); list.replaceChildren(); list.removeAttribute('style');
    $('empty').hidden = true;
    for (const id of ['ctl', 'branches']) { const el = $(id); if (el) el.replaceWith(el.cloneNode(true)); }   // without the old run's listeners
    $('q').value = ''; $('sort').innerHTML = '<option value="0">Sheet order</option>';
    window.X_CARD_STAGE = [];
    const T = tagsOf(), PAGE_TAG = ((T || []).find(t => t[1].some(p => p[1] === href)) || [null])[0];
    document.title = ((window.X_SWAP || {})[href] || [])[1] || document.title;
    cur = window.X_CUR = href; scrollTo(0, 0);
    try {
      window.X_RUN = new AbortController();
      X_PAGE(window.X_RUN.signal, { PAGE: href, PAGE_TAG, BRANCHES: (window.X_BRANCHES || {})[href] || [] });
    } catch (err) { console.error(err); location.reload(); return; }
    at(70);
    // ready as the page's own loader is: fonts, then the pictures on the first screen (let go after 4s)
    await document.fonts.ready;
    const shown = [...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0; });
    await Promise.race([new Promise(res => { const t = () => shown.every(i => i.complete || !i.isConnected) ? res() : setTimeout(t, 50); t(); }),
      new Promise(r => setTimeout(r, 4000))]);
    if (my !== token) return;
    at(100); ld.remove(); swapLd = null;
  };
  if (cur && window.X_PAGE) try { history.replaceState(Object.assign({}, history.state, { x: cur }), ''); } catch (err) {}
  addEventListener('popstate', e => {
    const to = (e.state && e.state.x) || roleAt();   // a # typed into x.html's address comes here too
    if (!cur || to === cur || to === goal) return;
    if (canSwap(to)) swap(to, false); else location.reload();
  });

  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('#sh-tags a, #subpages a');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank') return;
    const list = $('list'), href = a.getAttribute('href');
    // the role already shown (or on its way): nothing to do. Its link used to load the page again, and 50 quick clicks
    // on DUEL's own tag took the tab to 834 MB (author, 2026-11-28; 827 MB measured: 50 page loads in 12s)
    if (href && href === (goal || cur || roleAt())) { e.preventDefault(); return; }
    if (a.getAttribute('aria-current') === 'page') return;   // a sub page's own tag: the browser takes it to the tag's page
    if (!list && href && !ONE && toOne(href)) { e.preventDefault(); location.href = addr(href); return; }   // AFK, SP: no cards to cover
    if (!list || !href) return;
    if (canSwap(href)){ e.preventDefault(); swap(href, true); return; }
    if (undo) return;
    const viaOne = !ONE && toOne(href);   // from NUKE, or a role page opened from disk: the role opens in x.html, where the next ones swap
    const saved = [];
    const keep = (el, k) => saved.push([el, k, el[k]]);
    const keepAttr = el => saved.push([el, 'aria', el.getAttribute('aria-current')]);
    // the header: the clicked role marked, its name and number, its page row and branch row
    if (a.closest('#sh-tags')) {
      const tags = [...document.querySelectorAll('#sh-tags a')], n = tags.indexOf(a) + 1, two = x => String(x).padStart(2, '0');
      tags.forEach(t => { keepAttr(t); t.removeAttribute('aria-current'); });
      a.setAttribute('aria-current', 'page');
      if ($('sh-tag')) { keep($('sh-tag'), 'textContent'); $('sh-tag').textContent = a.textContent; }
      if ($('sh-idx')) { keep($('sh-idx'), 'textContent'); $('sh-idx').textContent = `${two(n)} // ${two(tags.length)}`; }
      let pages = null;
      try { pages = (TAGS.find(t => t[0] === a.textContent) || [])[1]; } catch (err) {}
      if ($('subpages')) {
        keep($('subpages'), 'innerHTML'); keep($('subpages').style, 'visibility');
        if (pages) $('subpages').innerHTML = pages.map(([lab, f]) => `<a href="${esc(f)}"${f === href ? ' aria-current="page"' : ''}>${esc(lab)}</a>`).join('');
        else $('subpages').style.visibility = 'hidden';
      }
    } else {
      document.querySelectorAll('#subpages a').forEach(t => { keepAttr(t); t.removeAttribute('aria-current'); });
      a.setAttribute('aria-current', 'page');
    }
    if ($('branches')) {
      const br = (window.X_BRANCHES || {})[href];
      keep($('branches'), 'innerHTML'); keep($('branches').style, 'visibility');
      if (br) $('branches').innerHTML = ['', ...br].map(b => `<button type="button" data-b="${esc(b)}" aria-pressed="${b === ''}">${esc(b || 'ALL')}</button>`).join('');
      else $('branches').style.visibility = 'hidden';
    }
    const n = (window.X_COUNTS || {})[href];   // the next page's opening count; the bar itself stays
    if ($('count') && n != null) { keep($('count'), 'textContent'); $('count').textContent = `${n} / ${n} SHOWN`; }
    // the loader over the cards, as the page's own (.ld in the template), shown at once
    let name = a.textContent;
    try { for (const [, ps] of TAGS) for (const [lab, f] of ps) if (f === href) name = lab; } catch (err) {}
    const ld = document.createElement('div');
    ld.className = 'ld on f jump'; ld.setAttribute('aria-hidden', 'true');
    ld.innerHTML = '<div class="box"><div class="bar"><i></i></div><div class="row"><span>LOADING // <span></span></span><b><span>0</span> %</b></div></div>';
    ld.querySelector('.row span span').textContent = name.toUpperCase();
    const l = list.getBoundingClientRect(), h = Math.max(240, innerHeight - l.top, l.height);
    Object.assign(ld.style, { left: l.left + scrollX + 'px', top: l.top + scrollY + 'px', width: l.width + 'px', height: h + 'px',
      visibility: 'visible', animation: 'none', opacity: 1, pointerEvents: 'auto' });
    document.body.append(ld);
    const b = ld.firstElementChild; b.style.marginTop = Math.max(0, (Math.max(240, innerHeight - l.top) - b.offsetHeight) / 2) + 'px';
    if (l.top < 0) scrollTo(0, Math.max(0, l.top + scrollY - 120));   // scrolled down the cards: bring the loader into view
    try { sessionStorage.setItem('x-jump', href); } catch (err) {}
    // the enemy bubble as it looks now, for the next page to show until its own is built (the template)
    const enp = document.getElementById('enp');
    try { if (enp && !enp.hidden) sessionStorage.setItem('x-enp-snap', JSON.stringify({to: href, html: enp.outerHTML})); } catch (err) {}
    if (viaOne) { e.preventDefault(); location.href = addr(href); }
    undo = () => { ld.remove(); for (const [el, k, v] of saved.reverse()) { if (k === 'aria') { v ? el.setAttribute('aria-current', v) : el.removeAttribute('aria-current'); } else el[k] = v; } undo = null; };
  }, true);
  addEventListener('pageshow', e => { if (e.persisted && undo) undo(); });
})();
