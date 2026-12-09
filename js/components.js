// Render helpers: pure functions from the YAML content to HTML strings.
// Loaded as a plain <script> before js/pages.js. build.mjs runs the same code at deploy time
// to prerender every page, so nothing here may touch the DOM.

// ─── Basics ──────────────────────────────────────────────────────────────────

// Escape text before interpolating it into HTML (guards against `<`, `&`, `"` in YAML values).
function esc(s){
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
const EXT = 'target="_blank" rel="noopener"';
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// "[text](url)" becomes a link and "\n" a line break; everything else is escaped.
function parseMarkdownLinks(text){
  return esc(text).replace(/\[([^\]]+)\]\(([^)]+)\)/g, `<a ${EXT} href="$2">$1</a>`).replace(/\n/g, '<br>');
}
// "**text**" becomes highlighted text.
const inlineBold = text => esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

// YAML reads an unquoted 2026-04-07 as a Date: normalise either form to "YYYY-MM-DD" ('' if invalid).
function ymd(v){
  if (typeof v === 'string') return v.slice(0, 10);
  const d = new Date(v);
  return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}
function fmtDate(v, opts = { year:'numeric', month:'short', day:'numeric' }){
  const k = ymd(v);
  return k ? new Date(k + 'T00:00:00').toLocaleDateString('en-US', opts) : '';
}

const ICONS = {
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  close:'<path d="M18 6 6 18M6 6l12 12"/>',
};
const icon = name => `<svg class="ic-${name}" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// Deterministic pseudo-random numbers, so the prerendered page and the live one draw the same diagrams.
const seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647;

// ─── Header / footer ─────────────────────────────────────────────────────────

const NAV = [['Research','research','index.html#research'], ['Publications','publications','publications.html'], ['News','news','news.html'],
  ['Projects','projects','projects.html'], ['Teaching','teaching','teaching.html'], ['Talks','talks','talks.html'], ['Contact','contact','index.html#contact']];

function headerHTML(p, page){
  const links = NAV.map(([label, key, href]) =>
    `<a href="${page === 'home' ? href.replace('index.html', '') : href}"${key === page ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<div class="wrap">
    <a class="brand" href="${page === 'home' ? '#top' : 'index.html'}"><i></i>${esc(p.name)}</a>
    <nav class="nav" aria-label="Main">${links}</nav>
    <button class="icon-btn" id="theme-toggle" type="button" aria-label="Switch to dark theme">${icon('moon')}${icon('sun')}</button>
    <a class="btn sm" href="${esc(p.cv)}" ${EXT}>CV ↗</a>
    <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="menu">${icon('menu')}${icon('close')}</button>
  </div>
  <nav class="menu" id="menu" aria-label="Main">${links}</nav>`;
}

const affiliationShort = p => String(p.affiliation || '').replace(' Department', '');   // "DIMES, University of Calabria"

function footerHTML(p, page){
  // GitHub Pages sends Last-Modified for each page, so this is the date of the last deploy.
  const updated = new Date(document.lastModified).toLocaleDateString('en-US', { month:'long', year:'numeric' });
  return `<div class="wrap"><span>© ${new Date().getFullYear()} ${esc(p.name)} · ${esc(affiliationShort(p))}</span>
    <span>Updated ${updated}${page === 'notfound' ? '' : ' · <a href="#">Back to top ↑</a>'}</span></div>`;
}

// ─── Home: hero ──────────────────────────────────────────────────────────────

// Portrait + name. One span per letter: --i staggers the intro, --f (set on hover) widens letters near the pointer.
function identityHTML(p){
  let i = 0;
  const [first, ...rest] = p.name.split(' ');
  const lines = [first, rest.join(' ')].map(line =>
    `<span class="line">${[...line].map(c => c === ' ' ? ' ' : `<span class="l" style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
  return `<img class="portrait" src="${esc(p.photo)}" alt="Portrait of ${esc(p.name)}" width="172" height="172" fetchpriority="high">
    <h1 class="name" id="name" aria-label="${esc(p.name)}"><span aria-hidden="true">${lines}</span></h1>`;
}
const roleText = p => `${p.role} · ${affiliationShort(p)}`;
const ctaHTML = p => `<a class="btn primary" href="${esc(p.cv)}" ${EXT}>CV ↗</a><a class="btn" href="${esc(p.scholar)}" ${EXT}>Scholar ↗</a><a class="btn" href="mailto:${esc(p.email)}">Email</a>`;

// ─── Home: steerable bio ─────────────────────────────────────────────────────
// profile.yaml `steer`: per concept, rewrites of the bio for slider positions -2..2 (0 is the bio itself).

const STEER_POS = ['-2', '-1', '1', '2'];
const steerSegHTML = steer => steer.map((c, i) => `<button type="button" role="radio" data-c="${i}" aria-checked="${i === 0}">${esc(c.concept)}</button>`).join('');

// All versions sit in one grid cell (only the current one is visible), so the panel never changes height.
function steerBioHTML(p){
  return `<p class="bio-v on" data-k="0">${esc(p.bio.join(' '))}</p>` + (p.steer || []).flatMap((c, i) =>
    STEER_POS.filter(a => c[a]).map(a => `<p class="bio-v" data-k="${i}:${a}" aria-hidden="true">${esc(c[a])}</p>`)).join('');
}

// Illustrative activations along the concept direction: 24 values in -1..1, fixed per concept.
function actValues(concept, alpha){
  const r = seeded(concept * 7919 + 13);
  return Array.from({ length:24 }, () => { const w = r() * 2 - 1, c = r() * .9 - .45; return Math.tanh(alpha * w * .9 + c); });
}
const actsHTML = (concept, alpha) => actValues(concept, alpha).map(v => `<i style="--v:${v.toFixed(3)}"></i>`).join('');
const detectorLevel = pm => pm < .3 ? 'ok' : pm < .6 ? 'mid' : 'hot';
const verdictText = pm => `P(machine) = ${pm.toFixed(2)} · ${{ ok:'reads as human', mid:'uncertain', hot:'flagged: likely steered' }[detectorLevel(pm)]}`;
const gaugeHTML = pm => `<i style="--pm:${pm}" data-level="${detectorLevel(pm)}"></i>`;

// ─── Home: research tiles, each with a small CSS-animated diagram ───────────

const VIZ = {
  fingerprint: r => `<div class="viz viz-mgt" aria-hidden="true">${Array.from({ length:22 }, () => { const p = r(); return `<i${p > .8 ? ' class="hot"' : ''} style="--p:${p.toFixed(2)}"></i>`; }).join('')}</div>`,
  aperture: r => `<div class="viz viz-int" aria-hidden="true">${Array.from({ length:16 * 7 }, () => `<i style="--o:${r().toFixed(2)};--d:${(r() * 2.2).toFixed(2)}s"></i>`).join('')}</div>`,
  compass: () => `<div class="viz viz-rep" aria-hidden="true"><svg viewBox="-100 -56 200 112">${[-22, 40, 95, 150, -150, -95, 120, -60].map((a, k) =>
    `<g class="arr${k ? '' : ' main'}" style="--a:${a}deg"><line x1="0" y1="0" x2="72" y2="0"/><path d="M78 0 l-10 -5 v10z"/></g>`).join('')}<circle r="4"/></svg></div>`,
};
function tilesHTML(research){
  const r = seeded(42), kinds = Object.values(VIZ);
  return research.map((t, i) => `<article class="tile">${(VIZ[t.icon] || kinds[i % kinds.length])(r)}<h3>${esc(t.title)}</h3><p>${esc(t.description)}</p></article>`).join('');
}

// ─── Publications ────────────────────────────────────────────────────────────

// `doi` may be bare or a full https://doi.org/ URL.
const bareDoi = p => String(p.doi).replace(/^https?:\/\/doi\.org\//,'');

// "La Cava, Lucio and Tagarelli, Andrea" (BibTeX order) → "Lucio La Cava, Andrea Tagarelli".
function formatAuthors(s){
  return String(s||'').split(/\s+and\s+/).map(a => a.trim().replace(/^([^,]+),\s*(.+)$/, '$2 $1')).join(', ');
}

// Entry type is guessed from the venue (override with `bibtype` in YAML):
// arXiv → @misc, proceedings / findings / workshops → @inproceedings, else → @article.
function buildBibtex(p){
  const venue = p.venue || 'Preprint';
  const type = p.bibtype || (/arxiv/i.test(venue) ? 'misc'
    : /proceedings|conference|findings|workshop|symposium|ijcai/i.test(venue) ? 'inproceedings' : 'article');
  const field = { misc:'howpublished', inproceedings:'booktitle' }[type] || 'journal';
  const doi = p.doi ? `,\n  doi={${bareDoi(p)}}` : '';
  return `@${type}{${p.key},\n  title={${p.title}},\n  author={${p.authors||''}},\n  ${field}={${venue}},\n  year={${p.year||''}}${doi}\n}`;
}

const byYear = (a, b) => (b.year || 0) - (a.year || 0);
const authorsHTML = p => esc(formatAuthors(p.authors)).replace(/Lucio La Cava/g, '<b>$&</b>');
const pubLinks = p => [['DOI', p.doi && `https://doi.org/${bareDoi(p)}`], ['arXiv', p.arxiv], ['PDF', p.pdf], ['Code', p.code]].filter(([, h]) => h);
function titleHTML(p){
  const first = pubLinks(p)[0];   // the title opens the DOI, else arXiv, else the PDF
  return first ? `<a href="${esc(first[1])}" ${EXT}>${esc(p.title)}</a>` : esc(p.title);
}
function topicCounts(pubs){ return pubs.reduce((m, p) => (p.tag && (m[p.tag] = (m[p.tag] || 0) + 1), m), {}); }
const topicsByCount = counts => Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));

// Homepage: compact row.
function paperRowHTML(p){
  return `<article class="paper"><span class="y">${esc(p.year)}</span>
    <div><h3>${titleHTML(p)}</h3><p class="au">${authorsHTML(p)}</p><p class="v">${esc(p.venue)}</p></div>${p.tag ? `<span class="tg">${esc(p.tag)}</span>` : ''}</article>`;
}
// Homepage: the most common topics, as bars that open the filtered publications page.
function topicsHTML(pubs){
  const counts = topicCounts(pubs), max = Math.max(...Object.values(counts));
  return topicsByCount(counts).slice(0, 6).map(t =>
    `<a class="topic" href="publications.html?tag=${encodeURIComponent(t)}" style="--w:${(counts[t] / max).toFixed(3)}">${esc(t)} <small>${counts[t]}</small></a>`).join('');
}

// Publications page: full entry with Abstract / BibTeX toggles, links and Copy.
function pubCardHTML(p){
  const toggle = (act, label) => `<button type="button" class="act" data-act="${act}" aria-expanded="false">${label}</button>`;
  return `<article class="pub">${p.tag ? `<span class="tg">${esc(p.tag)}</span>` : ''}
    <h3>${titleHTML(p)}</h3><p class="au">${authorsHTML(p)}</p><p class="v">${esc(p.venue)}</p>
    <div class="pacts">${p.abstract ? toggle('abs', 'Abstract') : ''}${toggle('bib', 'BibTeX')}${pubLinks(p).map(([l, h]) => `<a class="act" href="${esc(h)}" ${EXT}>${l} ↗</a>`).join('')}</div>
    ${p.abstract ? `<div class="abs"><p>${esc(p.abstract)}</p></div>` : ''}
    <div class="bib"><pre>${esc(buildBibtex(p))}</pre><button type="button" class="act copy" data-act="copy">Copy</button></div></article>`;
}
const groupHead = (label, sub) => `<div class="yl"><h2>${esc(label)}</h2><span>${sub}</span></div>`;
function pubGroupsHTML(pubs){
  const g = Object.groupBy(pubs, p => p.year);
  return Object.keys(g).sort((a, b) => b - a).map(y => `<section class="group">${groupHead(y, plural(g[y].length, 'paper'))}<div>${g[y].map(pubCardHTML).join('')}</div></section>`).join('');
}

// Filter chips (publication topics, news categories), "All" first.
function chipsHTML(items, active, counts, total){
  return ['All', ...items].map(t => `<button type="button" class="fchip" data-v="${esc(t)}" aria-pressed="${t === active}">${esc(t)} <small>${t === 'All' ? total : counts[t]}</small></button>`).join('');
}

// ─── News ────────────────────────────────────────────────────────────────────
// An explicit `category` wins; otherwise the first keyword rule that matches the text decides.

const NEWS_CATEGORIES = ['Publication', 'Talk', 'Award', 'Project', 'Travel', 'Update'];
const NEWS_RULES = [
  ['Publication', /accept|publish|paper/],
  ['Talk',        /talk|present|conference|keynote/],
  ['Award',       /award|honor|grant|prize/],
  ['Project',     /release|launch|code/],
  ['Travel',      /visit|travel/],
];
function newsCategory(item){
  const cat = String(item.category || '').toLowerCase();
  return NEWS_CATEGORIES.find(k => k.toLowerCase() === cat)
    || (NEWS_RULES.find(([, re]) => re.test(String(item.content || '').toLowerCase())) || ['Update'])[0];
}
const sortNews = news => [...news].sort((a, b) => ymd(b.date).localeCompare(ymd(a.date)));   // newest first, undated last

const catHTML = n => `<span class="cat">${newsCategory(n)}</span>`;
const newsRowHTML = (n, opts) => `<li><time datetime="${ymd(n.date)}">${fmtDate(n.date, opts)}</time>${catHTML(n)}<span>${parseMarkdownLinks(n.content)}</span></li>`;
const featHTML = n => `<div class="when"><time class="k" datetime="${ymd(n.date)}">${fmtDate(n.date)}</time>${catHTML(n)}</div><p>${parseMarkdownLinks(n.content)}</p>`;
function newsGroupsHTML(news){
  const g = Object.groupBy(news, n => ymd(n.date).slice(0, 4) || 'Undated');
  return Object.keys(g).sort((a, b) => b.localeCompare(a)).map(y => `<section class="group">${groupHead(y, plural(g[y].length, 'update'))}
    <ul class="log">${g[y].map(n => newsRowHTML(n, { month:'short', day:'numeric' })).join('')}</ul></section>`).join('');
}

// ─── Contact ─────────────────────────────────────────────────────────────────

const emailHTML = p => `<a class="email" href="mailto:${esc(p.email)}">${esc(p.email)}</a>`;
const contactCtaHTML = p => `<a class="btn primary" href="${esc(p.cv)}" ${EXT}>Download CV ↗</a><a class="btn" href="${esc(p.scholar)}" ${EXT}>Google Scholar ↗</a>`;
// "P(next action | visitor)": email first, then every profile link, with softmax-style decaying weights.
function distHTML(p){
  const rows = [['Email', 'mailto:' + p.email], ...p.links.map(l => [l.label, l.href, l.rel])];
  const w = rows.map((_, i) => Math.exp(-.42 * i)), sum = w.reduce((a, b) => a + b, 0);
  return rows.map(([label, href, rel], i) => `<a href="${esc(href)}"${href.startsWith('mailto:') ? '' : ` target="_blank" rel="${rel ? esc(rel) + ' ' : ''}noopener"`}>
    <span>${esc(label)}</span><span class="b"><i style="--w:${(w[i] / w[0]).toFixed(3)}"></i></span><span>${(w[i] / sum).toFixed(2)}</span></a>`).join('');
}

// ─── Projects, teaching, talks ───────────────────────────────────────────────

function projectsHTML(projects){
  return projects.map((p, i) => `<article class="project">
    ${p.image ? `<div class="pimg"><img src="${esc(p.image)}" alt="${esc(p.title)}" loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async"></div>` : ''}
    <div class="pbody"><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p>
      <div class="pacts">${p.github ? `<a class="act" href="${esc(p.github)}" ${EXT}>GitHub ↗</a>` : ''}${p.demo ? `<a class="act" href="${esc(p.demo)}" ${EXT}>Demo ↗</a>` : ''}</div></div></article>`).join('');
}

const linked = (title, href) => href ? `<a href="${esc(href)}" ${EXT}>${esc(title)}</a>` : esc(title);

// Grouped by academic year, newest first; T = teaching, TA = teaching assistant.
function teachingHTML(teaching){
  const g = Object.groupBy(teaching, t => t.academicYear);
  return Object.keys(g).sort().reverse().map(y => `<section class="group compact">${groupHead(y, plural(g[y].length, 'course'))}<ul class="items">${g[y].map(t => {
    const role = t.category === 'Teaching' ? 'T' : 'TA';
    return `<li class="item"><span class="badge" data-role="${role}">${role}</span><div>
      <h3>${linked(t.title, t.link)}${t.level ? `<span class="lvl">${esc(t.level)}</span>` : ''}</h3>
      <p>${esc(t.degree)}${t.department ? ` @${esc(t.department)},` : ''} ${esc(t.institution)}</p></div></li>`;
  }).join('')}</ul></section>`).join('');
}

// Grouped by type in a fixed order (unknown types last), newest first within each group.
const TALK_TYPES = { Talk:'Invited talks', Tutorial:'Tutorials', Course:'Courses', Service:'Academic service' };
function talksHTML(talks){
  const g = Object.groupBy(talks, t => t.type), order = Object.keys(TALK_TYPES);
  const types = Object.keys(g).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  return types.map(ty => `<section class="group compact">${groupHead(TALK_TYPES[ty] || ty, plural(g[ty].length, 'entry', 'entries'))}<ul class="items dated">${
    [...g[ty]].sort((a, b) => String(b.year).localeCompare(String(a.year))).map(t => {
      const sub = [t.venue, t.location].filter(Boolean).join(' · ');
      return `<li class="item"><span class="badge">${esc(t.year)}</span><div><h3>${linked(t.title, t.link)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div></li>`;
    }).join('')}</ul></section>`).join('');
}
