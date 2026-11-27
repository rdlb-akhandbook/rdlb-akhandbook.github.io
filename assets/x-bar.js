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
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('#sh-tags a, #subpages a');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.getAttribute('aria-current') === 'page' || a.target === '_blank') return;
    const list = document.getElementById('list'), href = a.getAttribute('href');
    if (!list || !href || undo) return;
    const $ = id => document.getElementById(id), saved = [];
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
    undo = () => { ld.remove(); for (const [el, k, v] of saved.reverse()) { if (k === 'aria') { v ? el.setAttribute('aria-current', v) : el.removeAttribute('aria-current'); } else el[k] = v; } undo = null; };
  }, true);
  addEventListener('pageshow', e => { if (e.persisted && undo) undo(); });
})();
