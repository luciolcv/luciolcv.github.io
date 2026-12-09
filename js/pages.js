// Page bootstrap: load the YAML each page needs, render it, then wire up the interactions.
// bootPage(false) only renders: build.mjs calls it that way to prerender every page at deploy time.

const PAGE_FILES = {   // profile is always needed for the header and footer
  home:         ['profile','news','publications'],
  news:         ['profile','news'],
  publications: ['profile','publications'],
  projects:     ['profile','projects'],
  teaching:     ['profile','teaching'],
  talks:        ['profile','talks'],
  notfound:     ['profile'],
};

// Load the named YAML files (e.g. ['profile','news']) into { profile: …, news: … }.
// Requires global `jsyaml` (js/vendor/js-yaml.min.js).
async function loadContent(names){
  return Object.fromEntries(await Promise.all(names.map(async name => {
    const res = await fetch(`content/${name}.yaml`);   // matches the <link rel="preload"> in each page
    if(!res.ok) throw new Error(`${name}.yaml → HTTP ${res.status}`);
    return [name, jsyaml.load(await res.text())];
  })));
}

function fill(id, html){ const el = document.getElementById(id); if (el) el.innerHTML = html; }

// Deployed pages already carry their content: keep it, and explain the problem only where a container is empty.
function showLoadError(err){
  const msg = `<p class="error">Could not load content (${esc(err.message)}). If viewing locally, serve the folder over HTTP: <code>python3 -m http.server</code></p>`;
  ['tiles','papers','feat','pub-list','news-list','projects','teaching','talks'].forEach(id => {
    const el = document.getElementById(id); if (el && !el.firstElementChild) el.innerHTML = msg;
  });
  console.error('[loadContent]', err);
}

// ─── Rendering (also run by build.mjs) ────────────────────────────────────────

const PUB_DEFAULT = { q:'', year:'all', tag:'All' };

const RENDER = {
  home(d){
    const p = d.profile, news = sortNews(d.news), steer = p.steer || [];
    fill('role', esc(roleText(p)));
    fill('identity', identityHTML(p));
    fill('tagline', inlineBold(p.tagline || ''));
    fill('cta', ctaHTML(p));
    fill('seg', steerSegHTML(steer));
    fill('neg', esc(steer[0]?.from)); fill('pos', esc(steer[0]?.to));
    fill('bio', steerBioHTML(p));
    fill('acts', actsHTML(0, 0));
    const pm = steer[0]?.detector?.[2] ?? 0;
    fill('gauge', gaugeHTML(pm)); fill('verdict', verdictText(pm));
    fill('tiles', tilesHTML(p.research));
    fill('topics', topicsHTML(d.publications));
    fill('papers', d.publications.filter(x => x.selected).sort(byYear).map(paperRowHTML).join(''));
    fill('feat', featHTML(news[0]));
    fill('news-list', news.slice(1, 6).map(n => newsRowHTML(n)).join(''));
    fill('email', emailHTML(d.profile)); fill('contact-cta', contactCtaHTML(p)); fill('dist', distHTML(p));
  },
  publications(d){
    const years = [...new Set(d.publications.map(p => String(p.year)))].sort((a, b) => b - a);
    fill('pub-year', '<option value="all">All years</option>' + years.map(y => `<option>${y}</option>`).join(''));
    fill('pub-meta', `<a class="more" href="${esc(d.profile.scholar)}" ${EXT}>Google Scholar ↗</a>`);
    renderPublications(d.publications, PUB_DEFAULT);
  },
  news(d){ renderNews(d.news, 'All'); },
  projects(d){ fill('projects', projectsHTML(d.projects)); },
  teaching(d){ fill('teaching', teachingHTML(d.teaching)); },
  talks(d){ fill('talks', talksHTML(d.talks)); },
};

function renderPublications(all, s){
  const counts = topicCounts(all), q = s.q.trim().toLowerCase();
  const hits = all.filter(p => (!q || [p.title, formatAuthors(p.authors), p.venue].some(f => String(f || '').toLowerCase().includes(q)))
    && (s.year === 'all' || String(p.year) === s.year) && (s.tag === 'All' || p.tag === s.tag)).sort(byYear);
  fill('pub-tags', chipsHTML(topicsByCount(counts), s.tag, counts, all.length));
  fill('pub-count', `${hits.length} of ${all.length}`);
  fill('pub-list', hits.length ? pubGroupsHTML(hits)
    : '<p class="empty">No publications match these filters. <button type="button" class="act" data-act="reset">Clear filters</button></p>');
}

function renderNews(news, cat){
  const all = sortNews(news), counts = all.reduce((m, n) => (m[newsCategory(n)] = (m[newsCategory(n)] || 0) + 1, m), {});
  const hits = cat === 'All' ? all : all.filter(n => newsCategory(n) === cat);
  fill('news-cats', chipsHTML(Object.keys(counts).sort((a, b) => counts[b] - counts[a]), cat, counts, all.length));
  fill('news-count', `${hits.length} of ${plural(all.length, 'update')}`);
  fill('news-list', newsGroupsHTML(hits));
}

async function bootPage(interactive = true){
  const page = document.body.dataset.page;
  let d;
  try { d = await loadContent(PAGE_FILES[page]); }
  catch (err) { showLoadError(err); if (interactive) { setupTheme(); setupMenu(); } return; }
  fill('site-header', headerHTML(d.profile, page));
  fill('site-footer', footerHTML(d.profile, page));
  RENDER[page]?.(d);
  if (!interactive) return;
  setupTheme(); setupMenu();
  if (page === 'home') { setupRail(); setupName(); setupSteer(d.profile.steer || []); revealOnView('dist'); }
  if (page === 'publications') setupPublications(d.publications);
  if (page === 'news') setupNews(d.news);
}

// ─── Interactions (browser only) ──────────────────────────────────────────────

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Light is the default; the inline <head> script applies a saved "dark" before first paint.
function setupTheme(){
  const btn = $('#theme-toggle'), root = document.documentElement;
  if (!btn) return;
  const sync = () => {
    const dark = root.dataset.theme === 'dark';
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    const meta = $('meta[name="theme-color"]');   // mobile browser chrome
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  };
  btn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
    sync();
  });
  sync();
}

function setupMenu(){
  const btn = $('#menu-btn'), menu = $('#menu');
  if (!btn || !menu) return;
  const set = open => { menu.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); };
  btn.addEventListener('click', () => set(!menu.classList.contains('open')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
}

// Residual-stream rail: one tick per [data-l] section; scroll progress goes to --p on <html>.
function setupRail(){
  const secs = $$('[data-l]'), box = $('#ticks');
  const ticks = secs.map(s => {
    const [l, name] = s.dataset.l.split(' · '), a = document.createElement('a');
    a.className = 'tick'; a.href = '#' + s.id; a.innerHTML = `<b>${esc(l)}</b><span>${esc(name)}</span>`;
    box?.append(a); return a;
  });
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight, p = max > 0 ? Math.min(1, scrollY / max) : 0;
    document.documentElement.style.setProperty('--p', p.toFixed(4));
    let cur = 0; secs.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * .45) cur = i; });
    if (p > .985) cur = secs.length - 1;
    ticks.forEach((t, i) => t.classList.toggle('on', i === cur));
  };
  addEventListener('scroll', onScroll, { passive:true }); onScroll();
}

// The name's letters stretch in once fonts are ready, then widen around the pointer (--f = proximity 0..1).
function setupName(){
  const name = $('#name');
  if (!name) return;
  const letters = $$('#name .l');
  document.fonts.ready.then(() => requestAnimationFrame(() => name.classList.add('in')));
  setTimeout(() => name.classList.add('ready'), 1800);   // drop the intro stagger so hover reacts at once
  if (!matchMedia('(hover: hover)').matches || reduceMotion()) return;
  name.addEventListener('pointermove', e => letters.forEach(l => {
    const r = l.getBoundingClientRect();
    l.style.setProperty('--f', Math.max(0, 1 - Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY) / 220).toFixed(3));
  }));
  name.addEventListener('pointerleave', () => letters.forEach(l => l.style.setProperty('--f', 0)));
}

function setupSteer(steer){
  if (!steer.length) return;
  const bio = $('#bio'), bars = $$('#acts i'), gauge = $('#gauge i');
  let concept = 0, alpha = 0, shown = $('#bio .bio-v.on');
  const update = () => {
    const c = steer[concept], pm = c.detector?.[alpha + 2] ?? 0;
    const next = (alpha && bio.querySelector(`[data-k="${concept}:${alpha}"]`)) || bio.querySelector('[data-k="0"]');
    $$('#seg button').forEach(b => b.setAttribute('aria-checked', +b.dataset.c === concept));
    $('#neg').textContent = c.from; $('#pos').textContent = c.to; $('#aval').textContent = (alpha > 0 ? '+' : '') + alpha;
    if (next !== shown) { morph(shown, next); shown = next; }
    actValues(concept, alpha).forEach((v, k) => bars[k]?.style.setProperty('--v', v.toFixed(3)));
    gauge.style.setProperty('--pm', pm); gauge.dataset.level = detectorLevel(pm);
    $('#verdict').textContent = verdictText(pm);
  };
  $('#seg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { concept = +b.dataset.c; update(); } });
  $('#alpha').addEventListener('input', e => { alpha = +e.target.value; update(); });
}

// Show `to` instead of `from`: words that differ (word-level LCS diff) are highlighted and scramble in.
function morph(from, to){
  const a = (from.dataset.t ??= from.textContent).split(' '), b = (to.dataset.t ??= to.textContent).split(' ');
  const L = Array.from({ length:a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const keep = new Set();
  for (let i = 0, j = 0; i < a.length && j < b.length;) { if (a[i] === b[j]) { keep.add(j); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  to.innerHTML = b.map((w, k) => keep.has(k) ? esc(w) : `<span class="new" data-w="${esc(w)}">${esc(w)}</span>`).join(' ');
  from.classList.remove('on'); from.setAttribute('aria-hidden', 'true');
  to.classList.add('on'); to.removeAttribute('aria-hidden');
  if (!reduceMotion()) to.querySelectorAll('.new').forEach((el, k) => scramble(el, k * 16));
}
function scramble(el, delay){
  const final = [...el.dataset.w], glyphs = '▁▂▃▅▇█αβγδ∇∑01#%&';
  let start;
  const tick = now => {
    start ??= now;
    const p = Math.min(1, (now - start - delay) / 360);
    if (p >= 0) el.textContent = final.map((c, i) => i < p * final.length ? c : glyphs[Math.random() * glyphs.length | 0]).join('');
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function revealOnView(id){
  const el = document.getElementById(id);
  if (!el) return;
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); io.disconnect(); } }, { threshold:.3 });
  io.observe(el);
}

// Filters live in the URL, so a filtered view can be shared.
function setUrl(params){
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v && v !== 'all' && v !== 'All'));
  history.replaceState(null, '', location.pathname + (String(qs) ? '?' + qs : '') + location.hash);
}

function setupPublications(all){
  const q = $('#pub-q'), year = $('#pub-year'), params = new URLSearchParams(location.search);
  const s = { ...PUB_DEFAULT, q:params.get('q') || '' };
  if ([...year.options].some(o => o.value === params.get('year'))) s.year = params.get('year');
  if (topicCounts(all)[params.get('tag')]) s.tag = params.get('tag');
  q.value = s.q; year.value = s.year;
  const apply = () => { renderPublications(all, s); setUrl({ q:s.q.trim(), year:s.year, tag:s.tag }); };
  q.addEventListener('input', () => { s.q = q.value; apply(); });
  year.addEventListener('change', () => { s.year = year.value; apply(); });
  $('#pub-tags').addEventListener('click', e => { const b = e.target.closest('.fchip'); if (b) { s.tag = b.dataset.v; apply(); } });
  $('#pub-list').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, pub = b.closest('.pub');
    if (act === 'reset') { Object.assign(s, PUB_DEFAULT); q.value = ''; year.value = 'all'; apply(); return; }
    if (act === 'copy') {
      (navigator.clipboard ? navigator.clipboard.writeText(pub.querySelector('.bib pre').textContent) : Promise.reject())
        .then(() => toast('BibTeX copied'), () => toast('Copy failed: select the text instead'));
      return;
    }
    b.setAttribute('aria-expanded', pub.classList.toggle('show-' + act));
  });
  if (s.q || s.year !== 'all' || s.tag !== 'All') apply();
}

function setupNews(news){
  const cats = new Set(news.map(newsCategory)), wanted = new URLSearchParams(location.search).get('cat');
  let cat = cats.has(wanted) ? wanted : 'All';
  const apply = () => { renderNews(news, cat); setUrl({ cat }); };
  $('#news-cats').addEventListener('click', e => { const b = e.target.closest('.fchip'); if (b) { cat = b.dataset.v; apply(); } });
  if (cat !== 'All') apply();
}

function toast(msg){
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 1800);
}

document.addEventListener('DOMContentLoaded', () => bootPage());
