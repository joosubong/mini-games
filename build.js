// 미니게임 사이트 빌드 스크립트 (Node 기본 모듈만 사용)
// 사용법: node build.js  ->  docs/ 폴더에 사이트 전체를 만든다
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'docs');
const STATUS_CLASS = { '진행 중': '', '실험 중': 'try', '접은 아이디어': 'old' };
const STATUS_ORDER = Object.keys(STATUS_CLASS);

// ---------- 읽기, 검사 ----------
const readJson = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const config = readJson('config.json');
const allGames = readJson('games.json');
// hidden: true 는 사이트에 안 보이는 항목 (예: 앱 랭킹용). 서버만 쓴다
const games = allGames.filter(g => !g.hidden);
const hiddenGames = allGames.filter(g => g.hidden);
const siteUrl = config.siteUrl.endsWith('/') ? config.siteUrl : config.siteUrl + '/';

const categories = config.categories || [];
const errors = [];
for (const c of categories) {
  if (!c || !/^[a-z0-9-]+$/.test(c.key || '') || !c.name) errors.push('config.json categories: [{ key(영문 소문자, 숫자, -), name }] 목록');
}
const tools = config.tools || [];
for (const t of tools) {
  if (!t || !/^[a-z0-9-]+$/.test(t.slug || '') || !t.name || !t.summary) errors.push('config.json tools: [{ slug(영문 소문자, 숫자, -), name, summary }] 목록');
  else if (!fs.existsSync(path.join(ROOT, 'tools', t.slug, 'index.html'))) errors.push(`config.json tools "${t.slug}": tools/${t.slug}/index.html 없음`);
}
const seen = new Set();
for (const g of games) {
  const where = `games.json "${g.slug || g.title || '?'}"`;
  for (const k of ['slug', 'title', 'status', 'category', 'summary', 'date']) {
    if (!g[k]) errors.push(`${where}: ${k} 가 비어 있음`);
  }
  if (g.slug && !/^[a-zA-Z0-9-]+$/.test(g.slug)) errors.push(`${where}: slug 는 영문, 숫자, - 만 가능`);
  if (seen.has(g.slug)) errors.push(`${where}: slug 중복`);
  if (['about', 'privacy', 'terms', 'index', 'sitemap', 'robots', 'games', 'category'].includes(g.slug)) errors.push(`${where}: 쓸 수 없는 slug`);
  seen.add(g.slug);
  if (g.category && !categories.some(c => c.key === g.category)) errors.push(`${where}: category 는 config.json categories 의 key 중 하나`);
  if (g.status && !(g.status in STATUS_CLASS)) errors.push(`${where}: status 는 ${Object.keys(STATUS_CLASS).join(', ')} 중 하나`);
  if (g.slug && !fs.existsSync(path.join(ROOT, 'games', g.slug, 'game.html'))) errors.push(`${where}: games/${g.slug}/game.html 없음`);
  if ('ranking' in g && typeof g.ranking !== 'boolean') errors.push(`${where}: ranking 은 true 또는 false`);
  if ('maxScore' in g && !(Number.isSafeInteger(g.maxScore) && g.maxScore > 0)) errors.push(`${where}: maxScore 는 0보다 큰 정수`);
  if ('rankingModes' in g && !(Array.isArray(g.rankingModes) && g.rankingModes.length &&
    g.rankingModes.every(m => m && /^[a-z0-9-]+$/.test(m.key || '') && m.name))) errors.push(`${where}: rankingModes 는 [{ key(영문 소문자, 숫자, -), name }] 목록`);
}
for (const g of hiddenGames) {
  const where = `games.json "${g.slug || g.title || '?'}" (숨김)`;
  if (g.hidden !== true) errors.push(`${where}: hidden 은 true`);
  if (!g.slug || !/^[a-zA-Z0-9-]+$/.test(g.slug)) errors.push(`${where}: slug 는 영문, 숫자, - 만 가능`);
  if (seen.has(g.slug)) errors.push(`${where}: slug 중복`);
  seen.add(g.slug);
  if ('ranking' in g && typeof g.ranking !== 'boolean') errors.push(`${where}: ranking 은 true 또는 false`);
  if ('maxScore' in g && !(Number.isSafeInteger(g.maxScore) && g.maxScore > 0)) errors.push(`${where}: maxScore 는 0보다 큰 정수`);
}
if (errors.length) {
  console.error('빌드 중단:\n- ' + errors.join('\n- '));
  process.exit(1);
}

// ---------- 도우미 ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = v => (Array.isArray(v) ? v : String(v ?? '').split('\n')).filter(s => s !== '');
const write = (rel, text) => {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const adsOn = !!(config.adsEnabled && config.adsenseClient);

// summary 한 줄 안의 {사과:#색} 을 사과 아이콘으로 바꾼다
const APPLE_RE = /\{사과:(#[0-9a-fA-F]{3,8})\}/g;
const hasApple = s => s.includes('{사과:');
function summaryLine(s) {
  const html = esc(s).replace(APPLE_RE, (_, c) => `<svg class="ap" viewBox="0 0 20 20" aria-hidden="true"><use href="#apple" style="color:${c}"/></svg>`);
  return hasApple(s) ? `<span class="ln">${html}</span>` : html;
}
// 여러 줄 summary 를 합침 (사과 줄은 자체로 줄바꿈되므로 그 뒤에는 <br> 안 넣음)
const summaryHtml = g => lines(g.summary).map((s, i, a) => (i && !hasApple(a[i - 1]) ? '<br>' : '') + summaryLine(s)).join('');
const plain = s => String(s).replace(APPLE_RE, '사과 ');
const summaryText = g => lines(g.summary).map(plain).join(', ');

// ---------- 공통 조각 ----------
const APPLE_SYMBOL = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><symbol id="apple" viewBox="0 0 20 20"><ellipse cx="7.3" cy="11.5" rx="5.4" ry="6" fill="currentColor"/><ellipse cx="12.7" cy="11.5" rx="5.4" ry="6" fill="currentColor"/><ellipse cx="7" cy="9.5" rx="1.4" ry="2.1" fill="#fff" opacity=".45" transform="rotate(20 7 9.5)"/><path d="M10 6 L10.8 2.6" stroke="#6b4a2e" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="13" cy="3.6" rx="2.4" ry="1.1" fill="#4fa33a" transform="rotate(-25 13 3.6)"/></symbol></defs></svg>';

const CSS = `:root{color-scheme:light dark;--bg:light-dark(#fdf3e1,#2a2018);--ink:light-dark(#4a3426,#f6e7d0);--card:light-dark(#fffaf0,#3a2c20);--line:light-dark(#e4cfae,#5a4430);--sub:light-dark(#7a6250,#cbb79f)}
*{box-sizing:border-box;margin:0;padding:0}
html{touch-action:manipulation;-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
main{max-width:640px;margin:0 auto;padding:32px 16px 48px}
.homebtn{float:right;display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:0 0 8px 12px;background:var(--card);color:var(--ink);border-radius:14px;box-shadow:0 3px 0 var(--line)}
.homebtn svg{width:26px;height:26px}
.homebtn:hover{color:#e2553f}
.homebtn:focus-visible{outline:3px solid #e2553f;outline-offset:3px}
a{color:inherit}
h1{font-family:"Jua",sans-serif;font-size:34px;line-height:1.1;margin-bottom:8px}
h2{font-family:"Jua",sans-serif;font-size:24px;line-height:1.2;margin:28px 0 8px}
.lead{color:var(--sub);margin-bottom:24px}
h2.tools{font-size:28px;margin:40px 0 14px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:14px}
.grid.three{grid-template-columns:repeat(3,minmax(0,1fr))}
.three a.sq{aspect-ratio:auto;min-height:150px}
.list{display:grid;gap:14px;margin-bottom:14px}
a.card{display:block;text-decoration:none;color:inherit;background:var(--card);border-radius:16px;padding:16px 18px;box-shadow:0 3px 0 var(--line);transition:transform .15s}
a.card:hover{transform:translateY(-2px)}
a.card:focus-visible{outline:3px solid #e2553f;outline-offset:3px}
a.sq{aspect-ratio:5/4;min-height:max-content;display:flex;flex-direction:column;justify-content:space-between;padding:14px}
.top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px}
.name{font-family:"Jua",sans-serif;font-size:22px;line-height:1.2}
.sq .name{font-size:20px}
.sub{display:block;font-family:"Jua",sans-serif;font-size:14px;line-height:1.35;color:var(--sub);margin-top:4px}
.ln{display:flex;align-items:center;gap:4px;white-space:nowrap}
.ap{width:18px;height:18px;flex:none}
.tag{font-size:13px;padding:2px 10px;border-radius:999px;white-space:nowrap;background:#e2553f;color:#fff;align-self:flex-start}
.tag.try{background:#8b6b4a}
.tag.old{background:#b3a593}
.desc{color:var(--sub);font-size:15px}
.home{display:inline-block;font-family:"Jua",sans-serif;font-size:17px;color:var(--sub);text-decoration:none;margin-bottom:18px}
.home:hover{color:var(--ink)}
.head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.head h1{margin:0}
.meta{color:var(--sub);font-size:14px;margin-bottom:16px}
.btns{display:flex;gap:10px;margin:4px 0 8px}
.btn{flex:1;display:flex;align-items:center;justify-content:center;min-height:58px;font-family:"Jua",sans-serif;font-size:22px;background:#e2553f;color:#fff;text-decoration:none;border-radius:16px;box-shadow:0 4px 0 #a83727}
.btn.sub2{background:#8b6b4a;box-shadow:0 4px 0 #5e4630}
.btn:active{transform:translateY(2px);box-shadow:0 2px 0 #a83727}
.btn:focus-visible{outline:3px solid #7cc36a;outline-offset:3px}
.howto{background:var(--card);border-radius:16px;padding:4px 18px 8px;margin-top:14px;box-shadow:0 3px 0 var(--line)}
.howto h2{margin-top:12px}
.prose p{margin-bottom:10px}
.prose ul{margin:0 0 10px 20px}
.back{display:inline-block;margin-top:28px;font-family:"Jua",sans-serif;font-size:18px}
.ranking{margin-top:28px;min-height:60px}
.ad{margin:20px 0;min-height:100px;text-align:center}
footer{margin-top:28px;font-size:13px;color:var(--sub)}
footer a{color:var(--sub)}
.cats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}
a.cat{grid-column:span 2;aspect-ratio:1;display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px;text-align:center}
.cats a.cat:last-child:nth-child(odd){grid-column:2/span 2}
.cat .name{font-size:24px}
.cat svg{flex:1;width:100%;min-height:0}
.cnt{font-size:14px;color:var(--sub);margin-top:-4px}
.head svg{width:44px;height:44px;flex:none}
@media (max-width:480px){.cat .name{font-size:19px}a.cat{padding:10px;gap:4px}.cnt{font-size:12px}}
@media (max-width:480px){.sq .name{font-size:17px}.sub{font-size:12px}a.sq{padding:12px}.tag{font-size:12px;padding:2px 8px}}
@media (prefers-reduced-motion:reduce){a.card{transition:none}}`;

// 메인 화면에만 넣는 CSS: 701px 부터 카드를 한 줄에 4개씩, 마지막 줄은 가운데 (휴대폰은 위 CSS 그대로 2개씩)
const INDEX_CSS = `@media (min-width:701px){
main{max-width:1260px}
.cats{grid-template-columns:repeat(8,minmax(0,1fr))}
.cats a.cat:last-child:nth-child(odd){grid-column:span 2}
.cats a.cat:last-child:nth-child(4n+1){grid-column:4/span 2}
.cats a.cat:nth-last-child(2):nth-child(4n+1){grid-column:3/span 2}
.cats a.cat:nth-last-child(3):nth-child(4n+1){grid-column:2/span 2}
}`;

// 아이폰 사파리는 user-scalable=no 를 무시해서, 두 손가락 확대를 직접 막는다 (두 번 톡 확대는 CSS touch-action 으로 막음)
const NO_ZOOM = `(function(){var p=function(e){e.preventDefault()};['gesturestart','gesturechange','gestureend'].forEach(function(t){document.addEventListener(t,p,{passive:false})});` +
  `document.addEventListener('touchmove',function(e){if(e.touches.length>1)e.preventDefault()},{passive:false});})();`;

// 페이지 머리 (base: 사이트 루트까지의 상대 경로)
function head({ title, desc, canonical, css }) {
  const parts = [
    '<!DOCTYPE html>',
    '<html lang="ko">',
    '<head>',
    '<meta charset="UTF-8">',
    // 폰에서 확대, 축소 막기 (아이폰은 아래 스크립트로 한 번 더 막음)
    '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">',
    `<script>${NO_ZOOM}</script>`,
    `<title>${esc(title)}</title>`,
    desc ? `<meta name="description" content="${esc(desc)}">` : '',
    canonical ? `<link rel="canonical" href="${esc(canonical)}">` : '',
    `<meta property="og:title" content="${esc(title)}">`,
    desc ? `<meta property="og:description" content="${esc(desc)}">` : '',
    canonical ? `<meta property="og:url" content="${esc(canonical)}">` : '',
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">',
    // 광고: adsEnabled 가 true 이고 adsenseClient 가 있을 때만
    adsOn ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(config.adsenseClient)}" crossorigin="anonymous"></script>` : '',
    `<style>\n${CSS}${css ? '\n' + css : ''}\n</style>`,
    '</head>',
  ];
  return parts.filter(Boolean).join('\n');
}

// 광고 자리 (꺼져 있으면 아무것도 안 넣음)
function adSlot() {
  if (!adsOn) return '';
  const slot = config.adsenseSlot ? ` data-ad-slot="${esc(config.adsenseSlot)}"` : '';
  return `<div class="ad"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(config.adsenseClient)}"${slot} data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
}

// 통계: analyticsToken 이 있을 때만
function analytics() {
  if (!config.analyticsToken) return '';
  return `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${esc(config.analyticsToken)}"}'></script>`;
}

// 문의 메일: 주소를 HTML 에 그대로 쓰지 않고, 글자 코드를 섞어 두었다가 자바스크립트로 조합한다
const MAIL_SHIFT = 7;
const mailOn = !!config.contactEmail;
// label 이 있으면 그 글자를 보여주고, 없으면 메일 주소를 보여준다
function mailLink(label) {
  if (!mailOn) return '';
  return `<a class="mail" href="#"${label ? ' data-keep' : ''}>${label ? esc(label) : '메일 주소 보기'}</a><noscript> (메일 주소는 자바스크립트를 켜면 보여요)</noscript>`;
}
function mailScript() {
  if (!mailOn) return '';
  const codes = [...config.contactEmail].map(c => c.charCodeAt(0) + MAIL_SHIFT).reverse();
  return `<script>(function(){var m=String.fromCharCode.apply(null,[${codes.join(',')}].reverse().map(function(n){return n-${MAIL_SHIFT}}));` +
    `document.querySelectorAll('a.mail').forEach(function(a){a.href='mai'+'lto:'+m;if(!a.hasAttribute('data-keep'))a.textContent=m;});})();</script>`;
}

function footer(base) {
  const mail = mailOn ? ` · ${mailLink('문의')}` : '';
  return `<footer>만든 사람: ${esc(config.author)} · <a href="${base}about.html">소개</a> · <a href="${base}privacy.html">개인정보처리방침</a> · <a href="${base}terms.html">이용약관</a>${mail}</footer>`;
}

// 공통 머리말 (목록 페이지 말고 나머지 페이지 맨 위)
const topLink = base => `<a class="home" href="${base}">${esc(config.siteName)}</a>`;

// 오른쪽 위 집 모양 홈 버튼 (메인 말고 모든 내용 페이지)
const homeBtn = base => `<a class="homebtn" href="${base || './'}" aria-label="처음으로" title="처음으로"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 10v9.5h5v-5h3v5h5V10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg></a>`;

function page({ title, desc, canonical, base, body, mainClass, css, home = true }) {
  return `${head({ title, desc, canonical, css })}
<body>
<main${mainClass ? ` class="${mainClass}"` : ''}>
${home ? homeBtn(base) : ''}
${body}
${footer(base)}
</main>
${mailScript()}
${analytics()}
</body>
</html>
`.replace(/\n{2,}/g, '\n');
}

// ---------- 분류 그림 (인라인 SVG) ----------
const CAT_ICON = {
  // 빨간 사과 + 초록 애벌레
  nyamnyam: `<ellipse cx="38" cy="50" rx="21" ry="24" fill="#e8453c"/><ellipse cx="58" cy="50" rx="21" ry="24" fill="#e8453c"/>
<ellipse cx="36" cy="42" rx="5" ry="8" fill="#fff" opacity=".4" transform="rotate(20 36 42)"/>
<path d="M48 28 L51 14" stroke="#6b4a2e" stroke-width="4" stroke-linecap="round"/>
<ellipse cx="61" cy="17" rx="10" ry="5" fill="#4fa33a" transform="rotate(-25 61 17)"/>
<circle cx="24" cy="84" r="8" fill="#5db04a"/><circle cx="38" cy="83" r="9.5" fill="#7cc36a"/><circle cx="54" cy="82" r="10" fill="#5db04a"/>
<path d="M70 66 L66 56 M80 66 L84 56" stroke="#4a3426" stroke-width="2.5" stroke-linecap="round"/>
<circle cx="75" cy="77" r="13" fill="#7cc36a"/>
<circle cx="70" cy="74" r="3.6" fill="#fff"/><circle cx="80" cy="74" r="3.6" fill="#fff"/>
<circle cx="70.6" cy="74.6" r="1.8" fill="#2a2018"/><circle cx="80.6" cy="74.6" r="1.8" fill="#2a2018"/>
<path d="M70 81 Q75 86 80 81" stroke="#2a2018" stroke-width="2" fill="none" stroke-linecap="round"/>
<circle cx="66" cy="80" r="2.4" fill="#ff9fb0" opacity=".8"/><circle cx="84" cy="80" r="2.4" fill="#ff9fb0" opacity=".8"/>`,
  // 색깔 블록 위에 큰 숫자 10
  'push-to-10': `${[['#ff9a8a', '#ffd166', '#8fd18a'], ['#7cc3ee', '#c9a0f0', '#ff9a8a'], ['#ffd166', '#8fd18a', '#7cc3ee']]
    .map((row, r) => row.map((c, i) => `<rect x="${6 + i * 30}" y="${6 + r * 30}" width="27" height="27" rx="7" fill="${c}"/>`).join('')).join('\n')}
<text x="50" y="68" text-anchor="middle" font-family="Jua,sans-serif" font-size="54" fill="#fff" stroke="#4a3426" stroke-width="6" paint-order="stroke" stroke-linejoin="round">10</text>`,
  // 빨간 기둥형 우체통
  'post-office': `<rect x="28" y="86" width="44" height="10" rx="4" fill="#7a1a14"/>
<rect x="33" y="34" width="34" height="54" fill="#e2312b"/>
<path d="M31 36 Q31 12 50 12 Q69 12 69 36 Z" fill="#e2312b"/>
<circle cx="50" cy="10" r="3.5" fill="#b8231e"/>
<rect x="29" y="33" width="42" height="7" rx="3.5" fill="#b8231e"/>
<rect x="39" y="46" width="22" height="6" rx="3" fill="#3a1a14"/>
<rect x="41" y="60" width="18" height="14" rx="3" fill="#fdf3e1"/>
<path d="M44 65 H56 M44 69 H53" stroke="#b8231e" stroke-width="1.8" stroke-linecap="round"/>
<rect x="36" y="38" width="4" height="46" rx="2" fill="#fff" opacity=".3"/>`,
  // 색깔 상자 4개를 2x2로
  tetrispang: [['#e8262b', 12, 12], ['#f5d61b', 52, 12], ['#2fcf3a', 12, 52], ['#1f4fd8', 52, 52]]
    .map(([c, x, y]) => `<rect x="${x - 2}" y="${y - 2}" width="40" height="40" rx="10" fill="#fff"/><rect x="${x}" y="${y}" width="36" height="36" rx="8" fill="${c}"/>` +
      `<rect x="${x + 4}" y="${y + 3}" width="28" height="9" rx="4" fill="#fff" opacity=".35"/>` +
      `<path d="M${x + 11} ${y + 13} L${x + 25} ${y + 27} M${x + 25} ${y + 13} L${x + 11} ${y + 27}" stroke="#000" stroke-opacity=".28" stroke-width="5" stroke-linecap="round"/>`).join('\n'),
  // 복셀 앵무새 + 바닥의 하얀 똥
  'parrot-poop': `<rect x="30" y="66" width="10" height="8" fill="#5a5f66"/><rect x="46" y="66" width="10" height="8" fill="#5a5f66"/>
<rect x="34" y="82" width="12" height="12" fill="#1e7502"/><rect x="34" y="76" width="12" height="8" fill="#33b00b"/>
<rect x="24" y="32" width="40" height="36" fill="#33b00b"/><rect x="24" y="44" width="8" height="24" fill="#1e7502"/><rect x="56" y="44" width="8" height="24" fill="#1e7502"/>
<rect x="28" y="56" width="32" height="12" fill="#80dc0e"/>
<rect x="26" y="10" width="36" height="24" fill="#ed7106"/><rect x="26" y="10" width="36" height="8" fill="#d16202"/>
<rect x="32" y="20" width="6" height="6" fill="#141419"/><rect x="50" y="20" width="6" height="6" fill="#141419"/>
<rect x="38" y="26" width="12" height="6" fill="#e01500"/><rect x="40" y="32" width="8" height="5" fill="#e01500"/>
<ellipse cx="76" cy="90" rx="13" ry="5" fill="#e8e2d0"/><ellipse cx="76" cy="86" rx="9" ry="4.5" fill="#fbfbf5"/><ellipse cx="76" cy="82" rx="5" ry="3.5" fill="#fbfbf5"/>
<circle cx="77" cy="80" r="1.6" fill="#7a6a50"/>
<path d="M66 72 Q68 68 66 64 M76 70 Q78 66 76 62 M86 72 Q88 68 86 64" stroke="#b8a37a" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  // 식빵 한 덩이 + 김
  'bread-shop': `<path d="M34 24 Q30 18 34 12 M50 22 Q46 16 50 10 M66 24 Q62 18 66 12" stroke="#b8a37a" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M20 58 Q8 54 10 44 Q13 32 30 32 H70 Q87 32 90 44 Q92 54 80 58 V84 Q80 90 74 90 H26 Q20 90 20 84 Z" fill="#c98a3c"/>
<path d="M27 54 Q17 51 18 45 Q20 39 31 39 H69 Q80 39 82 45 Q83 51 73 54 V80 Q73 83 70 83 H30 Q27 83 27 80 Z" fill="#f6dfb8"/>
<circle cx="41" cy="60" r="3" fill="#4a3426"/><circle cx="59" cy="60" r="3" fill="#4a3426"/>
<path d="M44 67 Q47 71 50 67 Q53 71 56 67" stroke="#4a3426" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
  // 벼랑 끝에서 알통 자랑하는 새싹
  'cliff-sprout': `<path d="M34 70 H94 V96 H50 Q48 84 40 80 Q34 77 34 70 Z" fill="#b07a4a"/>
<path d="M32 66 H94 V75 H38 Q32 75 32 66 Z" fill="#7cc36a"/>
<path d="M54 68 V44" stroke="#4fa33a" stroke-width="8" stroke-linecap="round"/>
<path d="M54 56 Q40 62 34 52 L32 40 M54 56 Q68 62 74 52 L76 40" stroke="#5db04a" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="40" cy="52" r="6" fill="#5db04a"/><circle cx="68" cy="52" r="6" fill="#5db04a"/>
<ellipse cx="44" cy="13" rx="10" ry="5" fill="#4fa33a" transform="rotate(25 44 13)"/><ellipse cx="64" cy="13" rx="10" ry="5" fill="#4fa33a" transform="rotate(-25 64 13)"/>
<circle cx="54" cy="31" r="15" fill="#8fd18a"/>
<circle cx="49" cy="30" r="2.4" fill="#2a2018"/><circle cx="59" cy="30" r="2.4" fill="#2a2018"/>
<path d="M49 37 Q54 41 59 37" stroke="#2a2018" stroke-width="2.2" fill="none" stroke-linecap="round"/>
<path d="M8 28 H22 M4 42 H20 M10 56 H24" stroke="#7cc3ee" stroke-width="4" stroke-linecap="round"/>`,
  // 알갱이가 뭉친 볼 + 날아오는 두 개짜리 세포
  'cell-ball': `<g stroke="#332c40" stroke-width="3.5"><circle cx="29" cy="46" r="9" fill="#fb1414"/><circle cx="47" cy="46" r="9" fill="#ffcb05"/><circle cx="20" cy="61.5" r="9" fill="#5cab06"/><circle cx="38" cy="61.5" r="9" fill="#1c60d2"/><circle cx="56" cy="61.5" r="9" fill="#fb1414"/><circle cx="29" cy="77" r="9" fill="#ffcb05"/><circle cx="47" cy="77" r="9" fill="#5cab06"/>
<circle cx="70" cy="29" r="9" fill="#1c60d2"/><circle cx="84" cy="18" r="9" fill="#fb1414"/></g>
<path d="M80 40 L90 32 M64 15 L73 8" stroke="#b8a37a" stroke-width="3.5" stroke-linecap="round"/>`,
};
const catIcon = key => CAT_ICON[key] ? `<svg viewBox="0 0 100 100" aria-hidden="true">${CAT_ICON[key]}</svg>` : '';
// 편집 유틸 그림
const TOOL_ICON = {
  // 표 + 연필
  'csv-editor': `<rect x="10" y="14" width="70" height="66" rx="9" fill="#fff" stroke="#4a3426" stroke-width="4"/>
<path d="M12 34 V23 Q12 16 19 16 H71 Q78 16 78 23 V34 Z" fill="#7cc36a"/>
<rect x="35" y="36" width="20" height="19" fill="#ffd166"/>
<path d="M12 35 H78 M12 56 H78 M34 35 V78 M56 35 V78" stroke="#4a3426" stroke-width="3"/>
<path d="M18 46 H28 M18 67 H28 M40 67 H50 M62 46 H72" stroke="#b3a593" stroke-width="4" stroke-linecap="round"/>
<g transform="rotate(45 72 70)"><rect x="65" y="38" width="14" height="10" rx="4" fill="#ff9fb0"/><rect x="65" y="46" width="14" height="34" fill="#f5a623"/><rect x="65" y="46" width="5" height="34" fill="#ffd166"/><path d="M65 80 H79 L72 94 Z" fill="#f6dfb8"/><path d="M69.5 89 H74.5 L72 94 Z" fill="#4a3426"/></g>`,
  // 소리 물결 + 가위
  'sound-cutter': `<rect x="6" y="10" width="88" height="46" rx="10" fill="#4a3426"/>
<rect x="50" y="10" width="26" height="46" fill="#ffb547" opacity=".35"/>
<path d="M16 29 V37 M25 23 V43 M34 17 V49 M43 26 V40 M59 19 V47 M68 24 V42 M84 28 V38" stroke="#8fd18a" stroke-width="5" stroke-linecap="round"/>
<path d="M50 6 V60" stroke="#ffb547" stroke-width="3" stroke-dasharray="5 4"/>
<path d="M39 78 L59 36 M61 78 L41 36" stroke="#8b96a3" stroke-width="7" stroke-linecap="round"/>
<circle cx="50" cy="56" r="3" fill="#4a3426"/>
<circle cx="35" cy="84" r="9" fill="none" stroke="#e2553f" stroke-width="6"/><circle cx="65" cy="84" r="9" fill="none" stroke="#e2553f" stroke-width="6"/>`,
};
const toolPath = t => `tools/${t.slug}/`;
const catPath = key => `category/${key}/`;
const catOf = g => categories.find(c => c.key === g.category);

// ---------- 목록 페이지 ----------
function card(g, layout, base = '') {
  const tag = `<span class="tag${STATUS_CLASS[g.status] ? ' ' + STATUS_CLASS[g.status] : ''}">${esc(g.status)}</span>`;
  const href = `${base}games/${g.slug}/`;
  if (layout === 'list') {
    return `    <a class="card" href="${href}">
      <div class="top"><span class="name">${esc(g.title)}</span>${tag}</div>
      <p class="desc">${summaryHtml(g)}</p>
    </a>`;
  }
  return `    <a class="card sq" href="${href}">
      <span class="name">${esc(g.title)}<span class="sub">${summaryHtml(g)}</span></span>
      ${tag}
    </a>`;
}

// 메인: 큰 분류 카드 PC 4개씩, 휴대폰 2개씩 (위에 이름, 아래에 그림). 마지막 줄이 모자라면 가운데
function buildIndex() {
  const cards = categories.map(c => {
    const n = games.filter(g => g.category === c.key).length;
    return `    <a class="card cat" href="${catPath(c.key)}">
      <span class="name">${esc(c.name)}</span>
      ${catIcon(c.key)}
      <span class="cnt">${n}개</span>
    </a>`;
  });
  const body = `  <h1>${esc(config.siteName)}</h1>
  <p class="lead">${esc(config.lead)}</p>
  <div class="cats">
${cards.join('\n')}
  </div>
${toolsHtml()}
${adSlot()}`;
  write('index.html', page({ title: config.siteName, desc: config.lead, canonical: siteUrl, base: '', body, css: INDEX_CSS, home: false }));
}

// 메인 아래쪽: 편집 유틸 카드 (분류 카드와 같은 모양)
function toolsHtml() {
  if (!tools.length) return '';
  return `  <h2 class="tools">${esc(config.toolsTitle || '편집 유틸')}</h2>
  <div class="cats">
${tools.map(t => `    <a class="card cat" href="${toolPath(t)}">
      <span class="name">${esc(t.name)}</span>
      ${TOOL_ICON[t.slug] ? `<svg viewBox="0 0 100 100" aria-hidden="true">${TOOL_ICON[t.slug]}</svg>` : ''}
      <span class="cnt">${esc(t.summary)}</span>
    </a>`).join('\n')}
  </div>`;
}

// 도구 페이지: 원본에 설명, 대표 주소, 나가기 버튼, 통계만 더한다
function buildTool(t) {
  const src = fs.readFileSync(path.join(ROOT, 'tools', t.slug, 'index.html'), 'utf8');
  const end = src.lastIndexOf('</body>');
  const headEnd = src.indexOf('</head>');
  if (headEnd < 0 || end < headEnd) throw new Error(`tools/${t.slug}/index.html 에 </head> 나 </body> 가 없음`);
  const meta = `<meta name="description" content="${esc(t.name)}: ${esc(t.summary)}">
<link rel="canonical" href="${esc(siteUrl + toolPath(t))}">
<style>body{padding-bottom:56px}.site-exit{position:fixed;z-index:10;left:8px;bottom:8px;font:15px/1 system-ui,"Malgun Gothic",sans-serif;color:#fff;background:#8b6b4a;text-decoration:none;padding:10px 14px;border-radius:999px}.site-exit:focus-visible{outline:3px solid #e2553f;outline-offset:2px}</style>
`;
  write(`${toolPath(t)}index.html`, src.slice(0, headEnd) + meta + src.slice(headEnd, end) +
    `<a class="site-exit" href="../../">나가기</a>\n${analytics()}\n` + src.slice(end));
}

// 분류 페이지: 진행 중, 실험 중, 접은 아이디어 순으로 묶음
function buildCategory(c) {
  const base = '../../';
  const blocks = [];
  for (const st of STATUS_ORDER) {
    const list = games.filter(g => g.category === c.key && g.status === st);
    if (!list.length) continue;
    const layout = st === '접은 아이디어' ? 'list' : 'grid2';
    blocks.push(`<h2>${esc(st)}</h2>
  <div class="${layout === 'list' ? 'list' : 'grid'}" aria-label="${esc(st)}">
${list.map(g => card(g, layout, base)).join('\n')}
  </div>`);
  }
  const names = games.filter(g => g.category === c.key).map(g => g.title);
  const body = `${APPLE_SYMBOL}
${topLink(base)}
<div class="head">${catIcon(c.key)}<h1>${esc(c.name)}</h1></div>
${blocks.join('\n')}
${adSlot()}
<a class="back" href="${base}">← 처음으로</a>`;
  write(`${catPath(c.key)}index.html`, page({
    title: `${c.name} | ${config.siteName}`,
    desc: `${c.name}: ${[...new Set(names)].join(', ')}`,
    canonical: `${siteUrl}${catPath(c.key)}`,
    base,
    body,
  }));
}

// ---------- 게임 페이지 ----------
// 랭킹 TOP 10 칸. rankingModes 가 있으면 모드마다 하나씩 ('<slug>:<모드>')
function rankingHtml(g, base) {
  const boards = g.rankingModes
    ? g.rankingModes.map(m => ({ id: `ranking-${m.key}`, game: `${g.slug}:${m.key}`, title: `${m.name} 모드 랭킹 TOP 10` }))
    : [{ id: 'ranking', game: g.slug }];
  return `${boards.map(b => `<div class="ranking" id="${b.id}"></div>`).join('\n')}
<script src="${base}ranking.js"></script>
<script>${boards.map(b => `Ranking.board(document.getElementById(${JSON.stringify(b.id)}), ${JSON.stringify(b.game)}${b.title ? ', ' + JSON.stringify(b.title) : ''});`).join('\n')}</script>`;
}

function paragraphs(text) {
  return lines(text).map(p => `<p>${esc(p)}</p>`).join('\n');
}

function buildGame(g) {
  const base = '../../';
  const tagCls = STATUS_CLASS[g.status] ? ' ' + STATUS_CLASS[g.status] : '';
  // 소개 페이지: 게임은 넣지 않고 [게임하기] [하는 법] 버튼으로 시작
  const howTo = g.howTo ? `<a class="btn sub2" href="#howto" id="howtoBtn" aria-controls="howto" aria-expanded="false">하는 법</a>` : '';
  const body = `<div class="head"><h1>${esc(g.title)}</h1><span class="tag${tagCls}">${esc(g.status)}</span></div>
<p class="meta">${esc(summaryText(g))}</p>
<div class="btns"><a class="btn" href="play.html">게임하기</a>${howTo}</div>
${g.howTo ? `<section class="howto prose" id="howto" hidden><h2>하는 법</h2>
${paragraphs(g.howTo)}</section>
<noscript><style>#howto[hidden]{display:block}</style></noscript>
<script>(function(){var b=document.getElementById('howtoBtn'),s=document.getElementById('howto');
function set(o){s.hidden=!o;b.setAttribute('aria-expanded',o)}
if(location.hash==='#howto')set(true);
b.addEventListener('click',function(e){e.preventDefault();set(s.hidden);if(!s.hidden)s.scrollIntoView({behavior:'smooth',block:'nearest'})});})();</script>` : ''}
${g.ranking ? rankingHtml(g, base) : ''}
${adSlot()}
${g.story ? `<h2>만든 이야기</h2>
<div class="prose">${paragraphs(g.story)}</div>` : ''}
<a class="back" href="${base}${catPath(g.category)}">← ${esc(catOf(g).name)} 목록으로</a>`;
  write(`games/${g.slug}/index.html`, page({
    title: `${g.title} | ${config.siteName}`,
    desc: summaryText(g),
    canonical: `${siteUrl}games/${g.slug}/`,
    base,
    body,
  }));
  buildPlay(g);
  // 게임 파일은 그대로 복사. 랭킹이 켜진 게임만 </head> 앞에 랭킹 스크립트 한 줄을 넣는다
  let html = fs.readFileSync(path.join(ROOT, 'games', g.slug, 'game.html'), 'utf8');
  if (g.ranking) {
    if (!html.includes('</head>')) throw new Error(`games/${g.slug}/game.html 에 </head> 가 없어 랭킹 스크립트를 넣을 수 없음`);
    html = html.replace('</head>', `<script src="${base}ranking.js"></script>\n</head>`);
  }
  write(`games/${g.slug}/game.html`, html);
  // game.html 옆의 다른 파일 (폰트, 라이선스 등) 도 그대로 복사
  const dir = path.join(ROOT, 'games', g.slug);
  for (const f of fs.readdirSync(dir)) {
    if (f === 'game.html' || f.endsWith('.md') || !fs.statSync(path.join(dir, f)).isFile()) continue;
    fs.copyFileSync(path.join(dir, f), path.join(OUT, 'games', g.slug, f));
  }
}

// 게임하기 페이지: 게임만 화면에 꽉 차게, 구석에 [나가기] 하나
// 게임은 game.html 을 화면 전체 크기 iframe 으로 열어서, 따로 열었을 때와 크기가 같다
const PLAY_CSS = `:root{color-scheme:light dark;--bg:light-dark(#fdf3e1,#2a2018)}
html,body{margin:0;padding:0;height:100%;overflow:hidden;overscroll-behavior:none;touch-action:none;background:var(--bg);-webkit-text-size-adjust:100%;text-size-adjust:100%}
iframe{position:fixed;top:0;left:0;display:block;width:100%;height:100%;height:100dvh;border:0;background:var(--bg)}
.exit{position:fixed;z-index:10;left:calc(8px + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom));font:15px/1 "Jua",system-ui,sans-serif;color:#fff;background:rgba(74,52,38,.6);text-decoration:none;padding:8px 12px;border-radius:999px;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.exit:focus-visible{outline:3px solid #e2553f;outline-offset:2px}`;

function buildPlay(g) {
  write(`games/${g.slug}/play.html`, `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<script>${NO_ZOOM}</script>
<title>${esc(g.title)} 게임하기 | ${esc(config.siteName)}</title>
<link rel="canonical" href="${esc(siteUrl)}games/${g.slug}/">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">
<style>
${PLAY_CSS}
</style>
</head>
<body>
<iframe src="game.html" title="${esc(g.title)} 게임" allow="fullscreen" loading="eager"></iframe>
<a class="exit" href="./">나가기</a>
<script>document.querySelector('iframe').addEventListener('load',function(){try{this.contentWindow.focus()}catch(e){}});</script>
${analytics()}
</body>
</html>
`);
}

// 예전 주소 (루트의 <slug>.html) 에서 새 게임 페이지로 이동
function buildRedirect(g) {
  const to = `games/${g.slug}/`;
  write(`${g.slug}.html`, `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<title>${esc(g.title)}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${siteUrl}${to}">
<meta http-equiv="refresh" content="0; url=${to}">
<script>location.replace(${JSON.stringify(to)} + location.search + location.hash);</script>
</head>
<body><p><a href="${to}">${esc(g.title)} 으로 이동</a></p></body>
</html>
`);
}

// ---------- 소개, 개인정보처리방침, 이용약관 ----------
// 원본 안의 <!-- if:ads --> ... <!-- endif --> 와 <!-- if:analytics --> ... <!-- endif --> 는 설정이 켜졌을 때만 남긴다
function applyIf(html) {
  const flags = { ads: adsOn, analytics: !!config.analyticsToken };
  return html.replace(/<!-- if:(\w+) -->([\s\S]*?)<!-- endif -->/g, (_, k, inner) => (flags[k] ? inner : ''));
}

function buildPage(name, title) {
  // <!-- mail --> 자리에 문의 메일 링크를 넣는다
  const src = applyIf(fs.readFileSync(path.join(ROOT, 'pages', name), 'utf8')).replace(/<!-- mail -->/g, () => mailLink()).trim();
  write(name, page({
    title: `${title} | ${config.siteName}`,
    desc: `${config.siteName} ${title}`,
    canonical: `${siteUrl}${name}`,
    base: '',
    body: `${topLink('./')}\n<div class="prose">\n${src}\n</div>`,
  }));
}

// ---------- sitemap, robots ----------
function buildSeo() {
  const today = new Date().toISOString().slice(0, 10);
  const latest = games.map(g => g.date).sort().pop() || today;
  const urls = [
    { loc: siteUrl, lastmod: latest },
    ...categories.map(c => ({ loc: `${siteUrl}${catPath(c.key)}`, lastmod: games.filter(g => g.category === c.key).map(g => g.date).sort().pop() })),
    ...games.map(g => ({ loc: `${siteUrl}games/${g.slug}/`, lastmod: g.date })),
    ...tools.map(t => ({ loc: `${siteUrl}${toolPath(t)}` })),
    { loc: `${siteUrl}about.html` },
    { loc: `${siteUrl}privacy.html` },
    { loc: `${siteUrl}terms.html` },
  ];
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n`);
}

// ---------- 실행 ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
write('.nojekyll', ''); // GitHub Pages 가 파일을 그대로 쓰게
fs.copyFileSync(path.join(ROOT, 'assets', 'ranking.js'), path.join(OUT, 'ranking.js'));
buildIndex();
categories.forEach(buildCategory);
games.forEach(buildGame);
games.forEach(buildRedirect);
tools.forEach(buildTool);
buildPage('about.html', '소개');
buildPage('privacy.html', '개인정보처리방침');
buildPage('terms.html', '이용약관');
buildSeo();
console.log(`완료: 게임 ${games.length}개 -> docs/`);
