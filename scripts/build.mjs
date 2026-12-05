// Builds every image in assets/.
//
// Text is drawn as outlines from scripts/glyphs/*.json (Bricolage Grotesque + Space Mono, OFL):
// GitHub's image proxy blocks web fonts, so this is the only way custom type looks the same everywhere.
// Animations are CSS + SMIL inside the SVGs (no scripts, which GitHub would strip anyway).
//
//   node scripts/build.mjs                      live stats from GitHub (needs GITHUB_TOKEN)
//   DATA_FILE=data.json node scripts/build.mjs  offline, from a saved GraphQL response
//
// Without data, the static art is rebuilt and the live cards keep their last version.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'assets');
const LOGIN = process.env.GH_LOGIN || 'yashx420';

const C = {
  bg: '#0B0B12', card: '#10101A', line: '#26263B', ink: '#F5F2EA', dim: '#9090AB', faint: '#4A4A66',
  lime: '#D4FF3A', pink: '#FF5CC8', violet: '#8B6CFF', cyan: '#45E6FF', orange: '#FF8A3D', dark: '#0B0B12',
};

// Projects worth a card. Descriptions are hand-written; stars, language and homepage come from the API.
const FEATURED = [
  { repo: 'palmbeat', title: 'palmbeat', accent: C.lime,
    desc: 'wave at your webcam, get a beat. hand tracking drives melody, bass & drums. runs in the browser, offline.' },
  { repo: 'Sentinel', title: 'Sentinel', accent: C.pink, live: false,
    desc: 'news-bias radar. a fine-tuned transformer reads headlines and calls them left, center or right.' },
  { repo: 'lead-engine', title: 'lead-engine', accent: C.cyan,
    desc: "lead intel for US law firms: finds firms, qualifies them, verifies the decision-maker's email." },
  { repo: 'solace-ai', title: 'solace-ai', accent: C.violet,
    desc: 'emotion-aware companion chatbot with crisis-safety checks. fastapi + openai, react front.' },
  { repo: 'reachinbox-email-scheduler', title: 'reachinbox-scheduler', accent: C.orange,
    desc: "email job scheduler that doesn't flake: express + bullmq + postgres, next.js dashboard." },
  { repo: 'Universe', title: 'UniVerse', accent: C.lime,
    desc: 'ai-powered campus hub: inter-campus feeds, events, forums and ai mentor matching.' },
];

// ---------------------------------------------------------------- text as outlines
const loadFont = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'glyphs', `${n}.json`), 'utf8'));
const FONTS = { D: loadFont('display'), M: loadFont('mono'), B: loadFont('mono-bold'), S: loadFont('sans'), T: loadFont('sans-semi'), F: loadFont('serif'), I: loadFont('serif-it'),
  // CloneCount's own faces, for its feature card: signboard, bill typewriter, Anek in four cuts, dot-matrix, and two shaped words
  cs: loadFont('cc-sign'), ct: loadFont('cc-type'), cT: loadFont('cc-type-bold'), cu: loadFont('cc-ui'), cU: loadFont('cc-ui-bold'),
  cw: loadFont('cc-ui-wide'), cn: loadFont('cc-ui-cond'), cd: loadFont('cc-dot'), ck: loadFont('cc-kannada'), ch: loadFont('cc-hindi') };
const n2 = (v) => +(+v).toFixed(2);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SPARK = 'M0 -1C.08 -.22 .22 -.08 1 0C.22 .08 .08 .22 0 1C-.08 .22 -.22 .08 -1 0C-.22 -.08 -.08 -.22 0 -1Z';
const star5 = (cx, cy, r) => {
  const p = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    p.push(`${n2(cx + rr * Math.cos(a))},${n2(cy + rr * Math.sin(a))}`);
  }
  return p.join(' ');
};

class Svg {
  constructor(w, h, title) { Object.assign(this, { w, h, title, glyphs: new Map(), defs: [], css: [], body: [], uid: 0 }); }
  id(p = 'i') { return `${p}${++this.uid}`; }
  add(...parts) { this.body.push(...parts); return this; }

  // Pen position after each character, in px (index 0 = start). Includes kerning.
  stops(f, str, size, ls = 0) {
    const F = FONTS[f], s = size / F.upm, out = [0];
    if (F.phrases && F.phrases[str]) return [0, F.phrases[str].w * s]; // a pre-shaped word (see make_atlas.py)
    let pen = 0, prev = null;
    for (const ch of str) {
      const g = F.glyphs[ch] || F.glyphs['?'];
      if (prev) pen += (F.kern[prev + ch] || 0) * s;
      pen += g.w * s; out.push(pen); pen += ls; prev = ch;
    }
    return out;
  }
  measure(f, str, size, ls = 0) { return this.stops(f, str, size, ls).at(-1); }

  // Bare <use> elements, one per glyph (valid inside <clipPath>, which can't hold a <g>).
  run(f, str, x, y, size, { anchor = 'start', ls = 0 } = {}) {
    const F = FONTS[f], s = size / F.upm, sc = +s.toFixed(6);
    const w = this.measure(f, str, size, ls);
    const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    const P = F.phrases && F.phrases[str];
    if (P) {
      const id = `${f}w${Object.keys(F.phrases).indexOf(str)}`; // 'w' is not a hex digit, so this can't clash with a glyph id
      this.glyphs.set(id, P.d);
      return `<use xlink:href="#${id}" transform="matrix(${sc} 0 0 ${-sc} ${n2(x0)} ${n2(y)})"/>`;
    }
    let pen = 0, prev = null;
    const out = [];
    for (const ch of str) {
      const g = F.glyphs[ch] || F.glyphs['?'];
      if (prev) pen += (F.kern[prev + ch] || 0) * s;
      if (g.d) {
        const id = f + ch.codePointAt(0).toString(16);
        this.glyphs.set(id, g.d);
        out.push(`<use xlink:href="#${id}" transform="matrix(${sc} 0 0 ${-sc} ${n2(x0 + pen)} ${n2(y)})"/>`);
      }
      pen += g.w * s + ls; prev = ch;
    }
    return out.join('');
  }
  text(f, str, x, y, size, o = {}) {
    const attrs = [`fill="${o.fill || C.ink}"`];
    if (o.cls) attrs.push(`class="${o.cls}"`);
    if (o.style) attrs.push(`style="${o.style}"`);
    if (o.opacity != null) attrs.push(`opacity="${o.opacity}"`);
    return `<g ${attrs.join(' ')}>${this.run(f, str, x, y, size, o)}</g>`;
  }
  // Several coloured pieces on one line: [[text, colour], ...]
  parts(f, pieces, x, y, size) {
    let off = 0;
    return pieces.map(([t, fill]) => { const g = this.text(f, t, x + off, y, size, { fill }); off += this.measure(f, t, size); return g; }).join('');
  }
  toString() {
    const glyphs = [...this.glyphs].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.title)}">`
      + `<title>${esc(this.title)}</title><style>${this.css.join('')}</style><defs>${glyphs}${this.defs.join('')}</defs>${this.body.join('')}</svg>\n`;
  }
}

// SMIL value track that jumps between values: events = [[seconds, value], ...]
function discrete(attr, events, dur, extra = '') {
  const ev = [...events].sort((a, b) => a[0] - b[0]);
  if (!ev.length || ev[0][0] > 0) ev.unshift([0, ev.length ? ev[0][1] : 0]);
  const keep = [];
  for (const e of ev) {
    const k = +(e[0] / dur).toFixed(4);
    if (keep.length && keep.at(-1)[0] >= k) keep[keep.length - 1] = [keep.at(-1)[0], e[1]];
    else keep.push([k, e[1]]);
  }
  return `<animate attributeName="${attr}" dur="${n2(dur)}s" calcMode="discrete" values="${keep.map((e) => n2(e[1])).join(';')}" keyTimes="${keep.map((e) => e[0]).join(';')}" ${extra}/>`;
}

const COMMON_CSS = `
.tw{transform-box:fill-box;transform-origin:center;animation:tw 2.6s ease-in-out infinite}
@keyframes tw{0%,100%{transform:scale(.35) rotate(0deg);opacity:.35}50%{transform:scale(1) rotate(90deg);opacity:1}}
.spin{transform-box:fill-box;transform-origin:center;animation:spin 10s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.float{animation:float 4.2s ease-in-out infinite}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.bob{animation:bob 3.2s ease-in-out infinite}
@keyframes bob{0%,100%{transform:translateY(0) rotate(0deg)}50%{transform:translateY(-12px) rotate(-1.5deg)}}
.shadow{transform-box:fill-box;transform-origin:center;animation:shadow 3.2s ease-in-out infinite}
@keyframes shadow{0%,100%{transform:scaleX(1);opacity:.16}50%{transform:scaleX(.75);opacity:.07}}
.eyes{transform-box:fill-box;transform-origin:center;animation:blink 4.6s infinite}
@keyframes blink{0%,44%,52%,100%{transform:scaleY(1)}48%{transform:scaleY(.08)}}
.pupils{animation:look 7s ease-in-out infinite}
@keyframes look{0%,16%{transform:translate(0,0)}22%,40%{transform:translate(-7px,3px)}46%,64%{transform:translate(7px,-2px)}70%,88%{transform:translate(2px,6px)}94%,100%{transform:translate(0,0)}}
.glow{transform-box:fill-box;transform-origin:center;animation:glow 1.6s ease-in-out infinite}
@keyframes glow{0%,100%{transform:scale(1)}50%{transform:scale(1.3)}}
.cur{animation:cur 1s steps(1) infinite}
@keyframes cur{50%{opacity:0}}
`;

const spark = (x, y, r, fill, cls = 'tw', delay = 0) =>
  `<g transform="translate(${x} ${y}) scale(${r})"><path class="${cls}" d="${SPARK}" fill="${fill}" style="animation-delay:-${delay}s"/></g>`;

// The mascot: a lime blob with googly eyes. Local box about 0..210 x 0..240.
function mascot({ x, y, scale = 1, wave = true }) {
  const body = 'M100 34C153 34 186 67 186 120C186 174 151 204 100 204C49 204 14 174 14 120C14 67 47 34 100 34Z';
  const armR = 'M176 130L206 92', armL = 'M26 140L6 170';
  const armWave = wave
    ? `<animateTransform attributeName="transform" type="rotate" values="0 176 130;-32 176 130;6 176 130;-26 176 130;0 176 130;0 176 130" keyTimes="0;.08;.16;.24;.32;1" dur="4s" repeatCount="indefinite"/>`
    : '';
  const limb = (d, w1, w2, w3) => `<path d="${d}" stroke="#fff" stroke-width="${w1}" stroke-linecap="round"/>`;
  return `<g transform="translate(${x} ${y}) scale(${scale})">`
    + `<ellipse class="shadow" cx="100" cy="224" rx="58" ry="8" fill="${C.lime}"/>`
    + `<g class="bob">`
    // white sticker outline first, so everything after sits on top of it
    + `<g>${armWave}${limb(armR, 40)}</g>${limb(armL, 40)}`
    + `<path d="M100 36Q94 16 110 4" stroke="#fff" stroke-width="18" stroke-linecap="round" fill="none"/>`
    + `<path d="${body}" stroke="#fff" stroke-width="16" fill="#fff"/>`
    + `<g>${armWave}<path d="${armR}" stroke="${C.dark}" stroke-width="28" stroke-linecap="round"/><path d="${armR}" stroke="${C.lime}" stroke-width="16" stroke-linecap="round"/></g>`
    + `<path d="${armL}" stroke="${C.dark}" stroke-width="28" stroke-linecap="round"/><path d="${armL}" stroke="${C.lime}" stroke-width="16" stroke-linecap="round"/>`
    + `<path d="M100 36Q94 16 110 4" stroke="${C.dark}" stroke-width="6" stroke-linecap="round" fill="none"/>`
    + `<circle class="glow" cx="110" cy="4" r="10" fill="${C.pink}" stroke="${C.dark}" stroke-width="5"/>`
    + `<path d="${body}" fill="${C.lime}" stroke="${C.dark}" stroke-width="6"/>`
    + `<ellipse cx="58" cy="68" rx="15" ry="8" fill="#fff" opacity=".55" transform="rotate(-32 58 68)"/>`
    + `<ellipse cx="46" cy="146" rx="12" ry="7" fill="${C.pink}" opacity=".85"/><ellipse cx="154" cy="146" rx="12" ry="7" fill="${C.pink}" opacity=".85"/>`
    + `<g class="eyes"><ellipse cx="72" cy="112" rx="21" ry="25" fill="#fff" stroke="${C.dark}" stroke-width="6"/><ellipse cx="128" cy="112" rx="21" ry="25" fill="#fff" stroke="${C.dark}" stroke-width="6"/>`
    + `<g class="pupils"><circle cx="74" cy="115" r="9.5" fill="${C.dark}"/><circle cx="130" cy="115" r="9.5" fill="${C.dark}"/><circle cx="77.5" cy="111" r="3" fill="#fff"/><circle cx="133.5" cy="111" r="3" fill="#fff"/></g></g>`
    + `<path d="M82 152Q100 172 118 152" stroke="${C.dark}" stroke-width="6" stroke-linecap="round" fill="none"/>`
    + `</g></g>`;
}

// A tilted pill sticker that floats a little.
function sticker(s, { x, y, rot, label, bg, fg = C.dark, delay = 0, size = 17 }) {
  const w = s.measure('B', label, size) + 40;
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><g class="float" style="animation-delay:-${delay}s">`
    + `<rect x="${n2(-w / 2 - 5)}" y="-27" width="${n2(w + 10)}" height="54" rx="27" fill="#fff"/>`
    + `<rect x="${n2(-w / 2)}" y="-22" width="${n2(w)}" height="44" rx="22" fill="${bg}" stroke="${C.dark}" stroke-width="3"/>`
    + s.text('B', label, 0, 6, size, { fill: fg, anchor: 'middle' })
    + `</g></g>`;
}

// ---------------------------------------------------------------- hero
function hero() {
  const W = 1200, H = 500;
  const s = new Svg(W, H, "Hi, I'm Yash: full-stack dev who ships web, mobile and AI things");
  s.css.push(COMMON_CSS, `
.orb{animation:drift 16s ease-in-out infinite alternate}
.o2{animation-duration:20s;animation-delay:-7s}.o3{animation-duration:13s;animation-delay:-3s}
@keyframes drift{0%{transform:translate(0,0)}50%{transform:translate(-70px,40px)}100%{transform:translate(50px,-30px)}}
.pulse{transform-box:fill-box;transform-origin:center;animation:pulse 1.8s ease-out infinite}
@keyframes pulse{0%{transform:scale(1);opacity:.8}100%{transform:scale(3.4);opacity:0}}
.glA,.glB{animation:glA 5.5s steps(1) infinite;opacity:0}.glB{animation-name:glB}
@keyframes glA{0%,86%,100%{transform:translate(0,0);opacity:0}87%{transform:translate(-7px,2px);opacity:.95}89%{transform:translate(4px,-3px);opacity:.95}91%{transform:translate(-2px,1px);opacity:.95}93%{opacity:0}}
@keyframes glB{0%,86%,100%{transform:translate(0,0);opacity:0}87%{transform:translate(6px,-2px);opacity:.95}89%{transform:translate(-5px,3px);opacity:.95}91%{transform:translate(3px,0);opacity:.95}93%{opacity:0}}
.say{opacity:0;animation:say 12.5s infinite}.first{opacity:1}
@keyframes say{0%{opacity:0;transform:translateY(5px)}2%,17%{opacity:1;transform:translateY(0)}19%,100%{opacity:0;transform:translateY(0)}}
`);
  s.defs.push(
    `<clipPath id="card"><rect width="${W}" height="${H}" rx="28"/></clipPath>`,
    `<pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="#fff" fill-opacity=".07"/></pattern>`,
    `<filter id="blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="72"/></filter>`,
    `<linearGradient id="ng" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="680" y2="0" spreadMethod="reflect"><stop offset="0" stop-color="${C.lime}"/><stop offset=".5" stop-color="${C.cyan}"/><stop offset="1" stop-color="${C.violet}"/><animateTransform attributeName="gradientTransform" type="translate" values="0 0;1280 0" dur="12s" repeatCount="indefinite"/></linearGradient>`,
  );
  s.add(`<g clip-path="url(#card)">`,
    `<rect width="${W}" height="${H}" fill="${C.bg}"/>`,
    `<circle class="orb" cx="1060" cy="70" r="210" fill="${C.violet}" opacity=".34" filter="url(#blur)"/>`,
    `<circle class="orb o2" cx="700" cy="540" r="170" fill="${C.pink}" opacity=".26" filter="url(#blur)"/>`,
    `<circle class="orb o3" cx="130" cy="-30" r="160" fill="${C.cyan}" opacity=".2" filter="url(#blur)"/>`,
    `<rect width="${W}" height="${H}" fill="url(#dots)"/>`);

  // status pill
  const status = 'growth & marketing manager @ Quarq Labs · building Auréa';
  const sw = s.measure('M', status, 15);
  s.add(`<rect x="52" y="38" width="${n2(sw + 62)}" height="40" rx="20" fill="#fff" fill-opacity=".05" stroke="#fff" stroke-opacity=".12"/>`,
    `<circle class="pulse" cx="76" cy="58" r="5" fill="${C.lime}"/><circle cx="76" cy="58" r="5" fill="${C.lime}"/>`,
    s.text('M', status, 94, 63, 15, { fill: C.dim }),
    s.text('M', 'player 1 since 2020', 1158, 63, 14, { fill: C.dim, anchor: 'end', opacity: 0.6 }));

  // name: glitch copies behind a gradient-filled clip of the same glyphs
  const NX = 50, NY = 326, NS = 236;
  const name = s.run('D', 'yash', NX, NY, NS);
  const nameW = s.measure('D', 'yash', NS);
  s.defs.push(`<clipPath id="nameclip">${name}</clipPath>`);
  s.add(s.text('M', "hi, i'm", 60, 142, 24, { fill: C.dim }),
    `<g class="glA" fill="${C.pink}">${name}</g><g class="glB" fill="${C.cyan}">${name}</g>`,
    `<rect x="0" y="90" width="${n2(NX + nameW + 40)}" height="320" fill="url(#ng)" clip-path="url(#nameclip)"/>`,
    spark(n2(NX + nameW + 34), 168, 30, C.pink, 'spin'));

  // typing taglines
  const lines = [
    'growth marketer who ships code',
    'professional button-maker',
    'turns caffeine into commits',
    'ships web, mobile & AI things',
    'deploys on fridays. on purpose.',
    'will debug for snacks',
  ];
  const TY = 444, TS = 26, PX = 58;
  const promptW = s.measure('B', '~$ ', TS);
  const X0 = PX + promptW;
  const TC = 0.055, HOLD = 2.1, DC = 0.022, GAP = 0.45;
  let t = 0.3;
  const spans = lines.map((str) => {
    const st = s.stops('M', str, TS), n = str.length, start = t;
    const typedEnd = start + n * TC, delStart = typedEnd + HOLD, end = delStart + n * DC;
    t = end + GAP;
    return { str, st, n, start, typedEnd, delStart, end };
  });
  const T = t;
  const cursor = [[0, X0]];
  s.add(s.text('B', '~$', PX, TY, TS, { fill: C.lime }));
  spans.forEach((sp, i) => {
    const ev = [[0, 0]];
    for (let k = 1; k <= sp.n; k++) { ev.push([sp.start + k * TC, sp.st[k]]); cursor.push([sp.start + k * TC, X0 + sp.st[k]]); }
    for (let k = 1; k <= sp.n; k++) { ev.push([sp.delStart + k * DC, sp.st[sp.n - k]]); cursor.push([sp.delStart + k * DC, X0 + sp.st[sp.n - k]]); }
    const cid = `tl${i}`;
    const rest = i === 0 ? n2(sp.st[sp.n] + 4) : 0; // resting state (no animation): first tagline shown
    s.defs.push(`<clipPath id="${cid}"><rect x="${n2(X0 - 2)}" y="${TY - 34}" width="${rest}" height="48">${discrete('width', ev, T, 'repeatCount="indefinite"')}</rect></clipPath>`);
    s.add(`<g clip-path="url(#${cid})">${s.text('M', sp.str, X0, TY, TS)}</g>`);
  });
  s.add(`<rect class="cur" x="${n2(X0 + spans[0].st[spans[0].n] + 6)}" y="${TY - 23}" width="13" height="28" fill="${C.lime}">${discrete('x', cursor, T, 'repeatCount="indefinite"')}</rect>`);

  // mascot + speech bubble + stickers
  const MX = 912, MY = 112, MS = 1.2;
  s.add(mascot({ x: MX, y: MY, scale: MS }));
  const says = ['gm, world!', 'ship it!!', 'brb, debugging', 'it works?!', 'snack o’clock'];
  const BX = 700, BY = 58, BW = 252, BH = 62;
  s.add(`<g class="float" style="animation-duration:5s">`,
    `<path d="M${BX + BW - 80} ${BY + BH - 6}L${BX + BW - 38} ${BY + BH - 6}L${BX + BW - 20} ${BY + BH + 26}Z" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>`,
    `<rect x="${BX - 5}" y="${BY - 5}" width="${BW + 10}" height="${BH + 10}" rx="${BH / 2 + 5}" fill="#fff"/>`,
    `<rect x="${BX}" y="${BY}" width="${BW}" height="${BH}" rx="${BH / 2}" fill="${C.ink}" stroke="${C.dark}" stroke-width="3"/>`,
    `<path d="M${BX + BW - 76} ${BY + BH - 1.5}L${BX + BW - 40} ${BY + BH - 1.5}L${BX + BW - 24} ${BY + BH + 20}Z" fill="${C.ink}"/>`,
    `<path d="M${BX + BW - 40} ${BY + BH}L${BX + BW - 24} ${BY + BH + 20}L${BX + BW - 76} ${BY + BH}" fill="none" stroke="${C.dark}" stroke-width="3" stroke-linejoin="round"/>`,
    ...says.map((w, i) => s.text('B', w, BX + BW / 2, BY + 38, 21, { fill: C.dark, anchor: 'middle', cls: i ? 'say' : 'say first', style: `animation-delay:${n2(i * 2.5)}s` })),
    `</g>`);
  s.add(sticker(s, { x: 772, y: 446, rot: -6, label: 'full-stack goblin', bg: C.lime, delay: 1 }),
    sticker(s, { x: 1052, y: 452, rot: 5, label: 'prompt whisperer', bg: C.pink, delay: 2.4 }));

  s.add(spark(664, 184, 15, C.violet, 'tw', 0.4), spark(1170, 238, 11, C.lime, 'tw', 1.3), spark(642, 98, 9, C.cyan, 'tw', 2),
    spark(1176, 140, 8, C.cyan, 'tw', 0.9), spark(902, 484, 9, C.pink, 'tw', 1.7));
  s.add(`</g>`, `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="27.5" fill="none" stroke="#fff" stroke-opacity=".09"/>`);
  return s;
}

// ---------------------------------------------------------------- about (terminal)
function about() {
  const prompt = [['yash', C.lime], [':', C.dim], ['~', C.cyan], ['$ ', C.ink]];
  const L = [
    { cmd: 'whoami' },
    { out: [['yash', C.ink], [' · growth & marketing manager @ ', C.dim], ['Quarq Labs Inc.', C.violet]] },
    { cmd: 'cat ~/.plot-twist' },
    { out: [['also writes the code', C.lime], [': web, mobile & AI things. yes, really.', C.dim]] },
    { cmd: 'cat now.txt' },
    { out: [['building Auréa', C.lime], [' + ', C.dim], ['growing Bro', '#45E4A9'], [': experience gifting & an AI friend for Bengaluru', C.dim]] },
    { cmd: 'cat ~/.fuel' },
    { out: [['deadlines, lo-fi and an unreasonable number of open tabs', C.dim]] },
    { cmd: 'sudo make it-pop' },
    { out: [['[sudo] password for yash: ********', C.pink]] },
    { out: [['ok. adding 12% more pizzazz... done.', C.ink]] },
    { cmd: 'cat ~/.socials' },
    { out: [['linkedin.com/in/yashx420', C.cyan], ['  ·  ', C.faint], ['instagram.com/askbro.io', C.pink]] },
    { cmd: '' },
  ];
  const W = 1200, TOP = 104, LH = 38, FS = 20, X = 44;
  const H = TOP + (L.length - 1) * LH + 46;
  const s = new Svg(W, H, 'about me, as a terminal session');
  s.css.push(COMMON_CSS);
  s.defs.push(`<clipPath id="win"><rect width="${W}" height="${H}" rx="24"/></clipPath>`);
  s.add(`<g clip-path="url(#win)"><rect width="${W}" height="${H}" fill="#0D0D16"/>`,
    `<rect width="${W}" height="56" fill="#15151F"/><rect y="56" width="${W}" height="1" fill="#fff" fill-opacity=".07"/>`,
    `<circle cx="34" cy="28" r="7.5" fill="#FF5F57"/><circle cx="60" cy="28" r="7.5" fill="#FEBC2E"/><circle cx="86" cy="28" r="7.5" fill="#28C840"/>`,
    s.text('M', 'yash@internet: ~/about-me', W / 2, 33, 15, { fill: C.dim, anchor: 'middle' }),
    s.text('M', 'zsh', W - 34, 33, 14, { fill: C.faint, anchor: 'end' }));
  const pw = prompt.reduce((a, [t]) => a + s.measure('M', t, FS), 0);
  const CH = 0.06;
  let t = 0.8;
  const cursor = [];
  L.forEach((ln, i) => {
    const y = TOP + i * LH;
    if (ln.cmd != null) {
      const typeAt = t + 0.35, n = ln.cmd.length, st = s.stops('M', ln.cmd, FS);
      cursor.push([t, X + pw, y]);
      let g = `<g><set attributeName="opacity" to="0" dur="${n2(t)}s"/>${s.parts('M', prompt, X, y, FS)}`;
      if (n) {
        const cid = s.id('c');
        const dur = typeAt + n * CH;
        const vals = [0, ...st.slice(1)].map(n2).join(';');
        const keys = [0, ...st.slice(1).map((_, k) => +((typeAt + k * CH) / dur).toFixed(4))].join(';');
        s.defs.push(`<clipPath id="${cid}"><rect x="${n2(X + pw - 1)}" y="${y - 26}" width="${n2(st[n] + 4)}" height="36"><animate attributeName="width" dur="${n2(dur)}s" calcMode="discrete" values="${vals}" keyTimes="${keys}" fill="freeze"/></rect></clipPath>`);
        g += `<g clip-path="url(#${cid})">${s.text('M', ln.cmd, X + pw, y, FS)}</g>`;
        for (let k = 1; k <= n; k++) cursor.push([typeAt + (k - 1) * CH, X + pw + st[k], y]);
        t = typeAt + n * CH + 0.3;
      }
      s.add(g + '</g>');
    } else {
      cursor.push([t, -40, -40]);
      s.add(`<g><set attributeName="opacity" to="0" dur="${n2(t)}s"/>${s.parts('M', ln.out, X, y, FS)}</g>`);
      t += 0.14;
      if (L[i + 1] && L[i + 1].cmd != null) t += 0.4;
    }
  });
  const D = t + 0.01;
  const [, fx, fy] = cursor.at(-1);
  s.add(`<g><set attributeName="opacity" to="0" dur="0.8s"/><rect class="cur" x="${n2(fx)}" y="${n2(fy - 19)}" width="12" height="24" fill="${C.lime}">`
    + discrete('x', cursor.map(([tt, x]) => [tt, x]), D, 'fill="freeze"')
    + discrete('y', cursor.map(([tt, , y]) => [tt, y - 19]), D, 'fill="freeze"')
    + `</rect></g>`);
  s.add(`</g>`, `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="23.5" fill="none" stroke="#fff" stroke-opacity=".1"/>`);
  return s;
}

// ---------------------------------------------------------------- stack (two crossing tapes)
function stack() {
  const W = 1200, H = 250;
  const s = new Svg(W, H, 'stack: TypeScript, React, React Native, Expo, Next.js, Node, Python, PHP, WordPress, LLMs and friends');
  const tapes = [
    { y: 152, rot: 3, bg: C.violet, fg: C.ink, dur: 34, dir: 1, items: ['LLMs', 'AGENTS', 'BERT', 'STREAMLIT', 'BULLMQ', 'SQLITE', 'RAZORPAY', 'WOOCOMMERCE', 'EAS', 'CLOUDFLARE', 'PLAYWRIGHT', 'TAILWIND'] },
    { y: 96, rot: -4, bg: C.lime, fg: C.dark, dur: 30, dir: -1, items: ['TYPESCRIPT', 'REACT', 'REACT NATIVE', 'EXPO', 'NEXT.JS', 'NODE', 'EXPRESS', 'PYTHON', 'FASTAPI', 'PHP', 'WORDPRESS', 'POSTGRES', 'OPENAI'] },
  ];
  s.defs.push(`<filter id="sh" x="-10%" y="-60%" width="120%" height="220%"><feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#000" flood-opacity=".35"/></filter>`);
  tapes.forEach((tp, ti) => {
    const FS = 23, GAP = 26, SR = 9, TH = 62;
    let seq = '', x = 0;
    for (const it of tp.items) {
      seq += s.text('B', it, x, 8, FS, { fill: tp.fg });
      x += s.measure('B', it, FS) + GAP;
      seq += `<g transform="translate(${n2(x)} 0) scale(${SR})"><path d="${SPARK}" fill="${tp.fg}"/></g>`;
      x += GAP;
    }
    const Lw = n2(x), reps = Math.ceil(1700 / Lw) + 1;
    s.css.push(`.m${ti}{animation:m${ti} ${tp.dur}s linear infinite}@keyframes m${ti}{from{transform:translateX(${tp.dir < 0 ? 0 : -Lw}px)}to{transform:translateX(${tp.dir < 0 ? -Lw : 0}px)}}`);
    let row = '';
    for (let r = 0; r < reps; r++) row += `<g transform="translate(${n2(r * Lw)} 0)">${seq}</g>`;
    s.add(`<g transform="translate(${W / 2} ${tp.y}) rotate(${tp.rot})" filter="url(#sh)">`,
      `<rect x="-900" y="${-TH / 2}" width="1800" height="${TH}" fill="${tp.bg}"/>`,
      `<rect x="-900" y="${-TH / 2 + 5}" width="1800" height="1.5" fill="${tp.fg}" opacity=".35"/><rect x="-900" y="${TH / 2 - 6.5}" width="1800" height="1.5" fill="${tp.fg}" opacity=".35"/>`,
      `<g transform="translate(-860 0)"><g class="m${ti}">${row}</g></g>`,
      `</g>`);
  });
  return s;
}

// ---------------------------------------------------------------- section header sticker
function header(label, bg, fg = C.dark) {
  const W = 1200, H = 84;
  const s = new Svg(W, H, label);
  s.css.push(COMMON_CSS);
  const FS = 22, w = s.measure('B', label, FS) + 56, x = (W - w) / 2;
  s.add(`<rect x="${n2(x - 5)}" y="12" width="${n2(w + 10)}" height="60" rx="30" fill="#fff"/>`,
    `<rect x="${n2(x)}" y="17" width="${n2(w)}" height="50" rx="25" fill="${bg}" stroke="${C.dark}" stroke-width="3"/>`,
    s.text('B', label, W / 2, 50, FS, { fill: fg, anchor: 'middle' }),
    spark(n2(x - 34), 42, 13, bg, 'spin'), spark(n2(x + w + 34), 42, 13, bg, 'spin'));
  return s;
}

// ---------------------------------------------------------------- project card
function card(p, i, info) {
  const W = 600, H = 270;
  const s = new Svg(W, H, `${p.title}: ${p.desc}`);
  const per = n2(2 * (W - 2 + H - 2) - 8 * 22 + 2 * Math.PI * 22);
  s.css.push(`.comet{animation:comet 7s linear infinite}@keyframes comet{from{stroke-dashoffset:0}to{stroke-dashoffset:-${per}px}}
.nudge{animation:nudge 2.2s ease-in-out infinite}@keyframes nudge{0%,100%{transform:translate(0,0)}50%{transform:translate(4px,-4px)}}`);
  s.defs.push(`<clipPath id="cc"><rect width="${W}" height="${H}" rx="22"/></clipPath>`,
    `<filter id="cg" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>`);
  const idx = String(i + 1).padStart(2, '0');
  const live = p.live !== false && info.homepage;
  // title shrinks to fit
  let TS = 44;
  while (s.measure('D', p.title, TS) > W - 80 && TS > 26) TS -= 1;
  const words = p.desc.split(' '), lines = [];
  for (const w of words) {
    const cur = lines.at(-1);
    if (cur && s.measure('M', `${cur} ${w}`, 18) <= W - 72) lines[lines.length - 1] = `${cur} ${w}`;
    else lines.push(w);
  }
  s.add(`<g clip-path="url(#cc)"><rect width="${W}" height="${H}" fill="${C.card}"/>`,
    `<circle cx="${W - 40}" cy="40" r="140" fill="${p.accent}" opacity=".07"/>`,
    `<g opacity=".16" fill="none" stroke="${p.accent}" stroke-width="${n2(1.6 / (200 / FONTS.D.upm))}">${s.run('D', idx, W - 18, H + 38, 200, { anchor: 'end' })}</g>`,
    s.text('B', `${idx} /`, 36, 50, 16, { fill: p.accent }),
    s.text('D', p.title, 36, 104, TS),
    ...lines.slice(0, 3).map((ln, k) => s.text('M', ln, 36, 146 + k * 27, 18, { fill: C.dim })),
    `<circle cx="44" cy="${H - 37}" r="7" fill="${info.langColor || C.dim}"/>`,
    s.text('M', info.lang || 'code', 60, H - 31, 16, { fill: C.dim }));
  const lx = 60 + s.measure('M', info.lang || 'code', 16) + 26;
  s.add(`<polygon points="${star5(lx + 8, H - 37, 9)}" fill="${C.ink}" opacity=".8"/>`,
    s.text('M', String(info.stars ?? 0), lx + 24, H - 31, 16, { fill: C.dim }));
  const pill = live ? 'live ↗' : 'repo →';
  const pw = s.measure('B', pill, 15) + 30;
  s.add(`<g class="nudge"><rect x="${n2(W - 32 - pw)}" y="28" width="${n2(pw)}" height="32" rx="16" fill="${live ? p.accent : 'none'}" stroke="${p.accent}" stroke-width="2"/>`,
    s.text('B', pill, W - 32 - pw / 2, 49, 15, { fill: live ? C.dark : p.accent, anchor: 'middle' }), `</g>`);
  s.add(`</g>`,
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="22" fill="none" stroke="${C.line}" stroke-width="1.5"/>`,
    `<rect class="comet" x="1" y="1" width="${W - 2}" height="${H - 2}" rx="22" fill="none" stroke="${p.accent}" stroke-width="5" stroke-dasharray="150 ${n2(per - 150)}" filter="url(#cg)" style="animation-delay:-${n2(i * 1.3)}s"/>`,
    `<rect class="comet" x="1" y="1" width="${W - 2}" height="${H - 2}" rx="22" fill="none" stroke="${p.accent}" stroke-width="2" stroke-dasharray="150 ${n2(per - 150)}" stroke-linecap="round" style="animation-delay:-${n2(i * 1.3)}s"/>`);
  return s;
}

// ---------------------------------------------------------------- stats
function odometer(s, value, x, y, size, delay) {
  const F = 'D', str = String(value);
  const digitW = Math.max(...'0123456789'.split('').map((d) => s.measure(F, d, size)));
  const LH = Math.round(size * 1.05);
  let out = '', cx = x;
  [...str].forEach((ch, i) => {
    if (!/\d/.test(ch)) { out += s.text(F, ch, cx, y, size); cx += s.measure(F, ch, size); return; }
    const cid = s.id('od');
    s.defs.push(`<clipPath id="${cid}"><rect x="${n2(cx - 2)}" y="${n2(y - size * 0.82)}" width="${n2(digitW + 4)}" height="${n2(size * 0.98)}"/></clipPath>`);
    let col = '';
    for (let r = 0; r < 20; r++) col += s.run(F, String(r % 10), cx + digitW / 2, y + r * LH, size, { anchor: 'middle' });
    out += `<g clip-path="url(#${cid})"><g class="od od${ch}" fill="${C.ink}" style="animation-delay:${n2(delay + i * 0.12)}s">${col}</g></g>`;
    cx += digitW;
  });
  s.odLH = LH;
  return { svg: out, width: cx - x };
}

function stats(d) {
  const W = 1200, H = 410;
  const days = d.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  const total = d.contributionsCollection.contributionCalendar.totalContributions;
  let longest = 0, run = 0;
  for (const x of days) { run = x.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) current++;
    else if (i === days.length - 1) continue; // today isn't over yet
    else break;
  }
  const repos = d.repositories.nodes;
  const stars = repos.reduce((a, r) => a + r.stargazerCount, 0);
  const SKIP = new Set(['HTML', 'CSS', 'SCSS', 'Shell', 'Batchfile', 'PowerShell', 'Dockerfile', 'Makefile', 'Procfile']);
  const bytes = new Map(), colors = new Map();
  for (const r of repos) for (const e of r.languages.edges) {
    if (SKIP.has(e.node.name)) continue;
    bytes.set(e.node.name, (bytes.get(e.node.name) || 0) + e.size); colors.set(e.node.name, e.node.color);
  }
  const sum = [...bytes.values()].reduce((a, b) => a + b, 0) || 1;
  let langs = [...bytes].sort((a, b) => b[1] - a[1]).map(([n, b]) => ({ n, p: (b / sum) * 100, c: colors.get(n) || C.dim }));
  if (langs.length > 4) langs = [...langs.slice(0, 3), { n: 'other', p: langs.slice(3).reduce((a, l) => a + l.p, 0), c: C.faint }];

  const s = new Svg(W, H, `stats: ${total} contributions in the last year, ${d.repositories.totalCount} public repos, ${stars} stars`);
  s.css.push(COMMON_CSS, [...Array(10).keys()].map((k) => `.od${k}{animation-name:od${k};transform:translateY(-${(10 + k) * Math.round(54 * 1.05)}px)}@keyframes od${k}{from{transform:translateY(0)}to{transform:translateY(-${(10 + k) * Math.round(54 * 1.05)}px)}}`).join(''),
    `.od{animation-duration:2s;animation-timing-function:cubic-bezier(.16,.9,.24,1);animation-fill-mode:backwards}
.grow{transform-box:fill-box;transform-origin:left center;animation:grow 1.6s cubic-bezier(.2,.8,.2,1) .4s backwards}@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.fade{animation:fade 1s ease 2s backwards}@keyframes fade{from{opacity:0}to{opacity:1}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 1.8s ease-out 2.6s infinite both}@keyframes ping{0%{transform:scale(1);opacity:.8}100%{transform:scale(3.2);opacity:0}}`);
  s.defs.push(`<clipPath id="sc"><rect width="${W}" height="${H}" rx="26"/></clipPath>`,
    `<linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.lime}" stop-opacity=".35"/><stop offset="1" stop-color="${C.lime}" stop-opacity="0"/></linearGradient>`);
  s.add(`<g clip-path="url(#sc)"><rect width="${W}" height="${H}" fill="${C.card}"/>`,
    `<circle cx="80" cy="420" r="220" fill="${C.violet}" opacity=".08"/>`,
    s.text('D', 'the numbers', 48, 80, 40),
    spark(n2(48 + s.measure('D', 'the numbers', 40) + 26), 58, 13, C.lime, 'spin'));
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  s.add(s.text('M', `refreshed daily by a very diligent robot · ${date}`, W - 48, 74, 15, { fill: C.faint, anchor: 'end' }));

  const tiles = [
    { v: total, label: 'contributions, last year', accent: C.lime },
    { v: longest, label: current ? `best streak (days) · now ${current}` : 'best streak (days)', accent: C.pink },
    { v: d.repositories.totalCount, label: 'public repos (+ secret ones)', accent: C.cyan },
    { v: stars, label: stars ? 'stars. legends, all of you' : 'stars. be the first!', accent: C.orange },
  ];
  tiles.forEach((tl, i) => {
    const x = 48 + (i % 2) * 316, y = 118 + Math.floor(i / 2) * 140, w = 300, h = 122;
    const od = odometer(s, tl.v, x + 24, y + 70, 54, 0.3 + i * 0.25);
    s.add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="#fff" fill-opacity=".035" stroke="#fff" stroke-opacity=".08"/>`,
      `<rect x="${x}" y="${y + 22}" width="4" height="40" rx="2" fill="${tl.accent}"/>`,
      od.svg, s.text('M', tl.label, x + 24, y + 102, 15, { fill: C.dim }));
  });

  // language mix
  const LX = 704, LW = 448;
  s.add(s.text('B', 'language mix', LX, 140, 16, { fill: C.ink }),
    s.text('M', '(public repos, markup excluded)', LX + s.measure('B', 'language mix ', 16), 140, 14, { fill: C.faint }));
  s.defs.push(`<clipPath id="bar"><rect x="${LX}" y="156" width="${LW}" height="18" rx="9"/></clipPath>`);
  let bx = LX, bar = '';
  langs.forEach((l, i) => {
    const w = (l.p / 100) * LW;
    bar += `<rect x="${n2(bx)}" y="156" width="${n2(Math.max(w, 0.5) + (i < langs.length - 1 ? 2 : 0))}" height="18" fill="${l.c}"/>`;
    bx += w;
  });
  s.add(`<g clip-path="url(#bar)"><g class="grow">${bar}</g></g>`);
  langs.forEach((l, i) => {
    const x = LX + (i % 2) * 230, y = 204 + Math.floor(i / 2) * 26;
    s.add(`<circle cx="${x + 6}" cy="${y - 5}" r="6" fill="${l.c}"/>`,
      s.text('M', l.n, x + 20, y, 15, { fill: C.ink }),
      s.text('M', `${l.p.toFixed(1)}%`, x + 20 + s.measure('M', `${l.n} `, 15), y, 15, { fill: C.faint }));
  });

  // 52-week sparkline
  const weeks = d.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays.reduce((a, x) => a + x.contributionCount, 0)).slice(-52);
  const GX = LX, GY = 290, GW = LW, GH = 82, max = Math.max(1, ...weeks);
  s.add(s.text('B', 'activity', GX, GY - 8, 16), s.text('M', '(weekly, last 52 weeks)', GX + s.measure('B', 'activity ', 16), GY - 8, 14, { fill: C.faint }));
  const pts = weeks.map((v, i) => [GX + (i / (weeks.length - 1)) * GW, GY + 14 + GH - (v / max) * GH]);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${n2(p[0])} ${n2(p[1])}`).join('');
  const peak = weeks.indexOf(max), pp = pts[peak];
  s.css.push(`.draw{animation:draw 2.4s cubic-bezier(.3,.7,.2,1) .6s backwards}@keyframes draw{from{stroke-dashoffset:${n2(len + 2)}px}to{stroke-dashoffset:0}}`);
  s.add(`<path class="fade" d="${line}L${GX + GW} ${GY + 14 + GH}L${GX} ${GY + 14 + GH}Z" fill="url(#area)"/>`,
    `<path class="draw" d="${line}" stroke="${C.lime}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none" stroke-dasharray="${n2(len + 2)}"/>`,
    `<circle class="ping" cx="${n2(pp[0])}" cy="${n2(pp[1])}" r="5" fill="${C.pink}"/><circle class="fade" cx="${n2(pp[0])}" cy="${n2(pp[1])}" r="5" fill="${C.pink}" stroke="${C.card}" stroke-width="2"/>`,
    `<g class="fade">${s.text('M', `peak: ${max}`, n2(Math.min(pp[0] + 12, GX + GW - 70)), n2(Math.max(pp[1] - 4, GY + 8)), 13, { fill: C.pink })}</g>`);
  s.add(`</g>`, `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="25.5" fill="none" stroke="#fff" stroke-opacity=".09"/>`);
  return s;
}

// ---------------------------------------------------------------- social ticket
const SOCIALS = [
  { file: 'social-linkedin', kind: 'LINKEDIN', handle: 'in/yashx420', line: 'the professional me. wears a collar.',
    cta: 'connect ↗', accent: '#4AA3FF', logo: 'linkedin' },
  { file: 'social-askbro', kind: 'INSTAGRAM', handle: '@askbro.io', line: 'Bro runs your 5 to 9 in Bengaluru',
    cta: 'follow ↗', accent: C.pink, logo: 'instagram' },
];

function social(x, i) {
  const W = 600, H = 170, STUB = 150;
  const s = new Svg(W, H, `${x.kind.toLowerCase()}: ${x.handle}`);
  s.css.push(`
.shine{animation:shine 5s ease-in-out infinite}@keyframes shine{0%,55%{transform:translateX(-260px)}85%,100%{transform:translateX(820px)}}
.logo{transform-box:fill-box;transform-origin:center;animation:logo 3.4s ease-in-out infinite}
@keyframes logo{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-6px) rotate(4deg)}}
.nudge{animation:nudge 2.2s ease-in-out infinite}@keyframes nudge{0%,100%{transform:translate(0,0)}50%{transform:translate(4px,-4px)}}
.ring{transform-box:fill-box;transform-origin:center;animation:ring 2.4s ease-out infinite}@keyframes ring{0%{transform:scale(1);opacity:.55}100%{transform:scale(1.5);opacity:0}}`);
  // ticket shape: notches punched out where the stub tears off (a mask, so the page shows through)
  s.defs.push(`<mask id="tk"><rect width="${W}" height="${H}" rx="22" fill="#fff"/><circle cx="${STUB}" cy="0" r="14" fill="#000"/><circle cx="${STUB}" cy="${H}" r="14" fill="#000"/></mask>`,
    `<linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FEDA75"/><stop offset=".28" stop-color="#FA7E1E"/><stop offset=".55" stop-color="#D62976"/><stop offset=".8" stop-color="#962FBF"/><stop offset="1" stop-color="#4F5BD5"/></linearGradient>`,
    `<linearGradient id="sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  const L = 92, lx = (STUB - L) / 2, ly = (H - L) / 2;
  const logo = x.logo === 'linkedin'
    ? `<rect x="${lx}" y="${ly}" width="${L}" height="${L}" rx="20" fill="#0A66C2"/>` + s.text('D', 'in', STUB / 2 + 2, ly + 70, 66, { fill: '#fff', anchor: 'middle' })
    : `<rect x="${lx}" y="${ly}" width="${L}" height="${L}" rx="26" fill="url(#ig)"/>`
      + `<rect x="${lx + 20}" y="${ly + 20}" width="${L - 40}" height="${L - 40}" rx="15" fill="none" stroke="#fff" stroke-width="6.5"/>`
      + `<circle cx="${STUB / 2}" cy="${H / 2}" r="12" fill="none" stroke="#fff" stroke-width="6.5"/>`
      + `<circle cx="${lx + L - 30}" cy="${ly + 30}" r="4.2" fill="#fff"/>`;
  const cta = s.measure('B', x.cta, 16) + 34;
  s.add(`<g mask="url(#tk)">`,
    `<rect width="${W}" height="${H}" fill="${C.card}"/>`,
    `<circle cx="${W - 30}" cy="${H + 20}" r="150" fill="${x.accent}" opacity=".08"/>`,
    `<rect width="${STUB}" height="${H}" fill="#fff" fill-opacity=".025"/>`,
    `<g class="shine" style="animation-delay:-${i * 2.5}s"><rect x="0" y="-40" width="180" height="${H + 80}" fill="url(#sh)" transform="skewX(-20)"/></g>`,
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="21" fill="none" stroke="${x.accent}" stroke-opacity=".35" stroke-width="2"/>`,
    `</g>`,
    `<line x1="${STUB}" y1="20" x2="${STUB}" y2="${H - 20}" stroke="#fff" stroke-opacity=".18" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round"/>`,
    `<rect class="ring" x="${lx}" y="${ly}" width="${L}" height="${L}" rx="24" fill="none" stroke="${x.accent}" stroke-width="2"/>`,
    `<g class="logo">${logo}</g>`,
    s.text('B', x.kind, STUB + 28, 52, 14, { fill: x.accent, ls: 2.5 }),
    s.text('D', x.handle, STUB + 26, 98, 36),
    s.text('M', x.line, STUB + 28, 134, 16, { fill: C.dim }),
    `<g class="nudge"><rect x="${n2(W - 28 - cta)}" y="30" width="${n2(cta)}" height="34" rx="17" fill="${x.accent}"/>`,
    s.text('B', x.cta, W - 28 - cta / 2, 52, 16, { fill: C.dark, anchor: 'middle' }), `</g>`);
  return s;
}

// ---------------------------------------------------------------- app lock screens
// Each app as a phone lock screen that tells you my role: the Dynamic Island expands into a Live Activity
// ("built by yash"), the clock is the role in giant type, and two notifications carry the details.
const art = (f) => `data:image/webp;base64,${fs.readFileSync(path.join(ROOT, 'scripts', 'art', f)).toString('base64')}`;

const APPS = [
  {
    file: 'app-aurea', name: 'Auréa', kind: 'AURÉA · EXPERIENCE GIFTING', icon: 'aurea-icon.webp',
    pal: { base: '#13060A', glowA: '#A23848', glowB: '#E3BF76', accent: '#E9C982', ink: '#FCF4EA', dim: '#CDB3AB' },
    by: 'built by yash', metric: { value: '280+', unit: 'commits' },
    big: 'built it.', sub: 'app · site · backend · growth',
    notes: [
      { when: 'now', title: 'Built end to end', body: 'Android app, website and backend, including payments and WhatsApp.' },
      { when: '1h ago', title: 'Growth', body: 'WhatsApp campaigns, partner pages and content, plus the Meta pixel and ads setup.' },
    ],
    swipe: 'swipe up to get it on android',
  },
  {
    file: 'app-bro', name: 'Bro', kind: 'BRO · AI SHOPPING AGENT', icon: 'bro-icon.webp',
    pal: { base: '#03100C', glowA: '#18A877', glowB: '#7CF5C8', accent: '#5CF0B6', ink: '#EFFFF8', dim: '#A8CFC0' },
    by: 'marketing & growth by yash', metric: null,
    big: 'growth.', sub: 'content · ads · analytics · push · socials',
    notes: [
      { when: 'now', title: 'Marketing & growth, end to end', body: 'Content, Meta ads, PostHog analytics, OneSignal push, X and Instagram.' },
      { when: '1h ago', title: 'Go-to-market', body: "Strategy, positioning and Bro's voice. Led the askbro.io revamp and built bro radar." },
    ],
    swipe: 'swipe up to get the app',
  },
];

function wrap(s, f, str, size, maxW) {
  const lines = [];
  for (const w of str.split(' ')) {
    const cur = lines.at(-1);
    if (cur && s.measure(f, `${cur} ${w}`, size) <= maxW) lines[lines.length - 1] = `${cur} ${w}`;
    else lines.push(w);
  }
  return lines;
}

function lockCard(a, i) {
  const W = 600, H = 780, B = 9, P = a.pal, cx = W / 2;
  const s = new Svg(W, H, `${a.name} lock screen: ${a.by}. ${a.notes.map((n) => `${n.title}: ${n.body}`).join(' ')}`);
  s.css.push(`
.drift{animation:drift 18s ease-in-out infinite alternate}.d2{animation-duration:23s;animation-delay:-9s}
@keyframes drift{0%{transform:translate(0,0)}50%{transform:translate(60px,50px)}100%{transform:translate(-40px,20px)}}
.la{animation:fadeup .6s ease 1.05s backwards}
@keyframes fadeup{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.rise{animation:rise .7s cubic-bezier(.2,.9,.25,1) backwards}
@keyframes rise{from{opacity:0;transform:translateY(34px)}to{opacity:1;transform:translateY(0)}}
.sub{animation:fadeup .6s ease .9s backwards}
.nt{animation:nt .7s cubic-bezier(.2,.9,.25,1) backwards}
@keyframes nt{from{opacity:0;transform:translateY(28px) scale(.96)}to{opacity:1;transform:translateY(0) scale(1)}}
.live{transform-box:fill-box;transform-origin:center;animation:live 1.6s ease-out infinite}
@keyframes live{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.8);opacity:0}}
.draw{animation:draw 1.4s cubic-bezier(.3,.7,.2,1) 1.3s backwards}
@keyframes draw{from{stroke-dashoffset:150}to{stroke-dashoffset:0}}
.shim{animation:shim 3.2s linear infinite}
@keyframes shim{from{transform:translateX(-260px)}to{transform:translateX(${W}px)}}`);
  s.defs.push(
    `<clipPath id="scr"><rect x="${B}" y="${B}" width="${W - 2 * B}" height="${H - 2 * B}" rx="52"/></clipPath>`,
    `<filter id="blur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="80"/></filter>`,
    `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 0"/></filter>`,
    `<radialGradient id="vig" cx=".5" cy=".42" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`,
    `<linearGradient id="bigg" gradientUnits="userSpaceOnUse" x1="0" y1="760" x2="0" y2="-40"><stop offset="0" stop-color="${P.ink}"/><stop offset="1" stop-color="${P.accent}"/></linearGradient>`,
    `<linearGradient id="shg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${P.ink}" stop-opacity="0"/><stop offset=".5" stop-color="${P.ink}" stop-opacity="1"/><stop offset="1" stop-color="${P.ink}" stop-opacity="0"/></linearGradient>`,
    `<clipPath id="ic1"><rect x="46" y="42" width="60" height="60" rx="15"/></clipPath>`,
  );

  // bezel + wallpaper
  s.add(`<rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="60" fill="#0C0C10" stroke="#fff" stroke-opacity=".12" stroke-width="1.5"/>`,
    `<g clip-path="url(#scr)"><rect width="${W}" height="${H}" fill="${P.base}"/>`,
    `<circle class="drift" cx="150" cy="180" r="250" fill="${P.glowA}" opacity=".6" filter="url(#blur)"/>`,
    `<circle class="drift d2" cx="500" cy="640" r="220" fill="${P.glowB}" opacity=".2" filter="url(#blur)"/>`,
    `<circle class="drift d2" cx="560" cy="150" r="150" fill="${P.glowA}" opacity=".3" filter="url(#blur)"/>`,
    `<rect width="${W}" height="${H}" fill="url(#vig)"/>`,
    `<rect width="${W}" height="${H}" filter="url(#grain)" opacity=".07"/>`);

  // Dynamic Island -> Live Activity (resting state is expanded; SMIL plays the morph once)
  const C0 = { x: 237, y: 24, width: 126, height: 36, rx: 18 }, O = { x: 22, y: 17, width: 556, height: 110, rx: 46 }, E = { x: 28, y: 20, width: 544, height: 104, rx: 44 };
  const morph = Object.keys(E).map((k) => `<animate attributeName="${k}" dur="1.3s" fill="freeze" calcMode="spline" keyTimes="0;.4;.75;1" keySplines="0 0 1 1;.3 0 .2 1;.4 0 .6 1" values="${C0[k]};${C0[k]};${O[k]};${E[k]}"/>`).join('');
  s.add(`<rect x="${E.x}" y="${E.y}" width="${E.width}" height="${E.height}" rx="${E.rx}" fill="#000">${morph}</rect>`);
  let right;
  if (a.metric) {
    right = s.text('D', a.metric.value, 550, 80, 34, { fill: P.accent, anchor: 'end' }) + s.text('M', a.metric.unit, 550, 103, 13, { fill: P.dim, anchor: 'end' });
  } else {
    const pts = [[462, 86], [474, 80], [486, 83], [498, 70], [510, 74], [522, 60], [534, 52], [548, 40]];
    const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0]} ${p[1]}`).join('');
    right = `<path class="draw" d="${d}" stroke="${P.accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-dasharray="150"/>`
      + `<circle class="live" cx="548" cy="40" r="4.5" fill="${P.accent}"/><circle cx="548" cy="40" r="4.5" fill="${P.accent}"/>`
      + s.text('M', 'growth', 550, 106, 13, { fill: P.dim, anchor: 'end' });
  }
  s.add(`<g class="la"><image xlink:href="${art(a.icon)}" x="46" y="42" width="60" height="60" clip-path="url(#ic1)"/>`,
    s.text('D', a.name, 122, 73, 27, { fill: '#fff' }),
    `<circle class="live" cx="127" cy="94" r="4" fill="${P.accent}"/><circle cx="127" cy="94" r="4" fill="${P.accent}"/>`,
    s.text('S', a.by, 140, 99.5, 16, { fill: P.dim }), right, `</g>`);

  // the "clock": role in giant type, letters rising in
  s.add(s.text('B', a.kind, cx, 206, 13, { fill: P.accent, anchor: 'middle', ls: 3.5, cls: 'sub' }));
  let BS = 140;
  while (s.measure('D', a.big, BS) > 500) BS -= 2;
  let k = 0;
  const big = s.run('D', a.big, cx, 334, BS, { anchor: 'middle' }).replace(/<use [^>]*\/>/g, (u) => `<g class="rise" style="animation-delay:${n2(0.25 + 0.06 * k++)}s">${u}</g>`); // CSS transforms would replace a <use>'s own matrix, so animate a wrapper
  s.add(`<g fill="url(#bigg)">${big}</g>`,
    s.text('M', a.sub, cx, 378, 17, { fill: P.dim, anchor: 'middle', cls: 'sub' }));

  // notifications
  // iOS-style: icon, semibold title + time, regular body (Inter, not the mono)
  a.notes.forEach((n, j) => {
    const y = 420 + j * 116, lines = wrap(s, 'S', n.body, 15, 448).slice(0, 2), cid = `ni${j}`;
    s.defs.push(`<clipPath id="${cid}"><rect x="46" y="${y + 18}" width="40" height="40" rx="10"/></clipPath>`);
    s.add(`<g class="nt" style="animation-delay:${n2(1.5 + j * 0.45)}s">`,
      `<rect x="28" y="${y}" width="544" height="104" rx="26" fill="#fff" fill-opacity=".1" stroke="#fff" stroke-opacity=".12"/>`,
      `<image xlink:href="${art(a.icon)}" x="46" y="${y + 18}" width="40" height="40" clip-path="url(#${cid})"/>`,
      s.text('T', n.title, 102, y + 36, 16.5, { fill: P.ink }),
      s.text('S', n.when, 552, y + 36, 13.5, { fill: P.dim, anchor: 'end' }),
      ...lines.map((ln, q) => s.text('S', ln, 102, y + 60 + q * 20, 15, { fill: P.ink, opacity: 0.78 })),
      `</g>`);
  });

  // slide-to-unlock shimmer + home indicator
  const sw = s.run('M', a.swipe, cx, 716, 15, { anchor: 'middle' });
  s.defs.push(`<clipPath id="swc">${sw}</clipPath>`);
  s.add(`<g fill="${P.ink}" opacity=".38">${sw}</g>`,
    `<g clip-path="url(#swc)"><g class="shim" style="animation-delay:-${i * 1.4}s"><rect x="0" y="690" width="240" height="40" fill="url(#shg)"/></g></g>`,
    `<rect x="${cx - 70}" y="742" width="140" height="5" rx="2.5" fill="${P.ink}" opacity=".75"/>`,
    `</g>`,
    `<rect x="${B + 0.5}" y="${B + 0.5}" width="${W - 2 * B - 1}" height="${H - 2 * B - 1}" rx="51.5" fill="none" stroke="#fff" stroke-opacity=".08"/>`);
  return s;
}

// ---------------------------------------------------------------- Auréa feature (top of "things i've built")
// The brand idea in motion: it looks like a gift (ivory box, satin ribbon, bow), but what comes out is an
// experience pass, not a thing. Fraunces is Auréa's own brand serif.
function aureaFeature() {
  const W = 1200, H = 620;
  const G = { gold: '#E3BF76', deep: '#A97E36', cream: '#FBF3E6', maroon: '#5A1A24', ivory1: '#FCF6EA', ivory2: '#E7D8BE' };
  const s = new Svg(W, H, "Auréa: gift the moment, not the mug. Experience gifting I built end to end.");
  s.css.push(COMMON_CSS, `
.lid{transform-box:fill-box;transform-origin:0% 100%;transform:translate(-30px,-262px) rotate(-8deg);animation:lid .95s cubic-bezier(.3,1.45,.5,1) .6s backwards}
@keyframes lid{from{transform:translate(0,0) rotate(0deg)}}
.lidbob{animation:float 4.4s ease-in-out 1.6s infinite}
.pass{animation:pass 1.1s cubic-bezier(.2,1.25,.35,1) 1s backwards}
@keyframes pass{from{transform:translateY(250px)}}
.ex{opacity:0;animation:ex 9s infinite}.ex.first{opacity:1}
@keyframes ex{0%{opacity:0;transform:translateY(6px)}4%,31%{opacity:1;transform:translateY(0)}35%,100%{opacity:0;transform:translateY(-4px)}}
.fw{transform-box:fill-box;transform-origin:center;opacity:0;animation:fw 3.6s ease-out infinite}
@keyframes fw{0%{transform:scale(.2);opacity:0}6%{opacity:1}34%{transform:scale(1.25);opacity:0}100%{opacity:0}}
.in{animation:in .7s cubic-bezier(.2,.9,.25,1) backwards}
@keyframes in{from{opacity:0;transform:translateY(14px)}}
.swoosh{animation:swoosh .9s ease-out 1.4s backwards}@keyframes swoosh{from{stroke-dashoffset:260}}`);
  s.defs.push(
    `<clipPath id="fc"><rect width="${W}" height="${H}" rx="28"/></clipPath>`,
    `<linearGradient id="bgA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A0E19"/><stop offset=".55" stop-color="#1C0810"/><stop offset="1" stop-color="#110509"/></linearGradient>`,
    `<radialGradient id="halo"><stop offset="0" stop-color="${G.gold}" stop-opacity=".26"/><stop offset="1" stop-color="${G.gold}" stop-opacity="0"/></radialGradient>`,
    `<linearGradient id="ivory" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${G.ivory1}"/><stop offset="1" stop-color="${G.ivory2}"/></linearGradient>`,
    `<linearGradient id="side" x1="0" y1="0" x2="1" y2="0"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient>`,
    `<linearGradient id="satin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#C99A4A"/><stop offset=".45" stop-color="#F4D795"/><stop offset="1" stop-color="#B0843B"/></linearGradient>`,
    `<linearGradient id="satinV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4D795"/><stop offset="1" stop-color="#B0843B"/></linearGradient>`,
    `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>`,
    `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 0"/></filter>`,
    `<filter id="psh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#000" flood-opacity=".4"/></filter>`,
    `<clipPath id="passclip"><rect x="0" y="0" width="560" height="392"/><rect x="160" y="392" width="220" height="168"/></clipPath>`,
    `<mask id="tick"><rect x="-180" y="-96" width="360" height="192" rx="16" fill="#fff"/><circle cx="-108" cy="-96" r="11" fill="#000"/><circle cx="-108" cy="96" r="11" fill="#000"/></mask>`,
  );
  s.add(`<g clip-path="url(#fc)"><rect width="${W}" height="${H}" fill="url(#bgA)"/>`,
    `<circle cx="270" cy="300" r="330" fill="url(#halo)"/>`,
    `<rect width="${W}" height="${H}" filter="url(#grain)" opacity=".06"/>`);

  // --- the pass (behind the box; rises out of it)
  const names = ['Starry Night Combo', 'Couple Wheel Pottery', 'In My City Combo'];
  let pass = `<g mask="url(#tick)"><rect x="-180" y="-96" width="360" height="192" fill="${G.cream}"/>`
    + `<rect x="-180" y="-96" width="72" height="192" fill="${G.gold}" opacity=".22"/></g>`
    + `<line x1="-108" y1="-80" x2="-108" y2="80" stroke="${G.deep}" stroke-opacity=".55" stroke-width="2" stroke-dasharray="4 6"/>`
    + `<g transform="translate(-144 -42) scale(15)"><path class="spin" d="${SPARK}" fill="${G.deep}"/></g>`
    + `<g transform="translate(-138 64) rotate(-90)">${s.text('B', 'GIFTED', 0, 0, 13, { fill: G.maroon, ls: 3 })}</g>`
    + s.text('B', 'AURÉA · EXPERIENCE PASS', -86, -52, 12, { fill: G.deep, ls: 2.4 });
  names.forEach((n, k) => {
    let fs = 27;
    while (s.measure('F', n, fs) > 250 && fs > 18) fs -= 1;
    pass += s.text('F', n, -86, -8, fs, { fill: G.maroon, cls: k ? 'ex' : 'ex first', style: `animation-delay:${k * 3}s` });
  });
  pass += s.text('S', 'valid 90 days · they pick the date', -86, 22, 13.5, { fill: G.maroon, opacity: 0.72 });
  let bars = '', bx = 50;
  for (let k = 0; k < 26; k++) { const w = [2, 1, 3, 1, 2][k % 5]; bars += `<rect x="${bx}" y="44" width="${w}" height="30" fill="${G.maroon}" opacity=".75"/>`; bx += w + 2.2; }
  pass += bars + s.text('M', 'No. 0001', -86, 70, 12, { fill: G.maroon, opacity: 0.55 });
  s.add(`<g clip-path="url(#passclip)"><g transform="translate(270 286) rotate(-5)"><g class="pass" filter="url(#psh)">${pass}</g></g></g>`);

  // --- fireworks around the pass
  const burst = (x, y, r, color, delay) => {
    let g = '';
    for (let k = 0; k < 12; k++) {
      const a = (k * 30) * Math.PI / 180, r1 = r * 0.45, r2 = r;
      g += `<line x1="${n2(Math.cos(a) * r1)}" y1="${n2(Math.sin(a) * r1)}" x2="${n2(Math.cos(a) * r2)}" y2="${n2(Math.sin(a) * r2)}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
    }
    return `<g transform="translate(${x} ${y})"><g class="fw" style="animation-delay:${delay}s">${g}<circle r="4" fill="${G.cream}"/></g></g>`;
  };
  s.add(burst(78, 196, 42, G.gold, 1.9), burst(476, 150, 32, G.cream, 2.4), burst(488, 360, 24, G.gold, 2.9), burst(56, 420, 20, G.cream, 3.3),
    spark(140, 470, 9, G.gold, 'tw', 0.6), spark(498, 452, 7, G.cream, 'tw', 1.5), spark(46, 230, 6, G.gold, 'tw', 2.2));

  // --- the gift box: shadow, body, ribbon; the lid pops open (resting state: open)
  s.add(`<ellipse cx="270" cy="574" rx="150" ry="14" fill="#000" opacity=".45" filter="url(#soft)"/>`,
    `<rect x="160" y="390" width="220" height="170" rx="10" fill="url(#ivory)"/><rect x="160" y="390" width="220" height="170" rx="10" fill="url(#side)"/>`,
    `<rect x="256" y="390" width="28" height="170" fill="url(#satin)"/>`,
    `<rect x="160" y="390" width="220" height="10" fill="#000" opacity=".08"/>`);
  const bow = `<path d="M270 346C242 302 198 310 214 338C224 354 252 351 270 346Z" fill="url(#satinV)" stroke="${G.deep}" stroke-width="2"/>`
    + `<path d="M270 346C298 302 342 310 326 338C316 354 288 351 270 346Z" fill="url(#satinV)" stroke="${G.deep}" stroke-width="2"/>`
    + `<path d="M226 326C236 318 250 322 258 334" stroke="#fff" stroke-opacity=".55" stroke-width="3" fill="none" stroke-linecap="round"/>`
    + `<ellipse cx="270" cy="345" rx="13" ry="11" fill="url(#satinV)" stroke="${G.deep}" stroke-width="2"/>`;
  const tag = `<path d="M282 350Q330 356 352 382" stroke="${G.deep}" stroke-width="1.5" fill="none"/>`
    + `<g transform="translate(352 382) rotate(14)"><rect x="-4" y="-2" width="46" height="30" rx="7" fill="${G.cream}" stroke="${G.deep}" stroke-width="1.5"/><circle cx="3" cy="13" r="2.6" fill="${G.deep}"/>`
    + `<g transform="translate(25 13) scale(9)"><path d="${SPARK}" fill="${G.deep}"/></g></g>`;
  s.add(`<g class="lid"><g class="lidbob">`,
    `<rect x="146" y="346" width="248" height="48" rx="10" fill="url(#ivory)"/><rect x="146" y="346" width="248" height="48" rx="10" fill="url(#side)"/>`,
    `<rect x="256" y="346" width="28" height="48" fill="url(#satin)"/>`, bow, tag, `</g></g>`);

  // --- the manifesto
  const X = 612;
  s.add(`<g class="in" style="animation-delay:.3s">${s.text('B', 'AURÉA · GIFTED MOMENTS', X, 100, 14, { fill: G.gold, ls: 4 })}</g>`);
  const w1 = s.measure('F', 'Gift the ', 62), w2 = s.measure('I', 'moment,', 62);
  s.add(`<g class="in" style="animation-delay:.55s">`, s.text('F', 'Gift the ', X - 3, 178, 62, { fill: G.cream }),
    s.text('I', 'moment,', X - 3 + w1, 178, 62, { fill: G.gold }), `</g>`,
    `<path class="swoosh" d="M${n2(X + w1)} 198Q${n2(X + w1 + w2 / 2)} 188 ${n2(X + w1 + w2 - 6)} 196" stroke="${G.gold}" stroke-width="4" stroke-linecap="round" fill="none" stroke-dasharray="260"/>`,
    `<g class="in" style="animation-delay:.8s">${s.text('F', 'not the mug.', X - 3, 252, 62, { fill: G.cream })}</g>`);
  const lines = [
    'Stuff collects dust. Moments collect stories.',
    'Still wrapped like a gift: ribbon, bow, the full drama.',
    'They pick the date. You still get all the credit.',
    'Spa, dining, adventure, gaming, from partners we trust.',
  ];
  lines.forEach((ln, k) => {
    const y = 322 + k * 44;
    s.add(`<g class="in" style="animation-delay:${n2(1.15 + k * 0.22)}s">`,
      s.text('B', `0${k + 1}`, X, y, 13, { fill: G.gold }),
      s.text('S', ln, X + 40, y + 1, 18.5, { fill: G.cream, opacity: 0.86 }), `</g>`);
  });
  const cta = 'aureagifts.com ↗', cw = s.measure('T', cta, 16) + 40;
  s.add(`<g class="in" style="animation-delay:2.1s">`,
    `<rect x="${X}" y="520" width="${n2(cw)}" height="42" rx="21" fill="${G.gold}"/>`,
    s.text('T', cta, n2(X + cw / 2), 546.5, 16, { fill: '#2A0A12', anchor: 'middle' }),
    s.text('M', 'built end to end by yash', n2(X + cw + 22), 546, 14, { fill: G.cream, opacity: 0.6 }), `</g>`);

  s.add(`</g>`, `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="27.5" fill="none" stroke="${G.gold}" stroke-opacity=".28"/>`);
  return s;
}

// ---------------------------------------------------------------- CloneCount feature (top of "things i've built")
// CloneCount in its own clothes: the cutting mat, the photocopy shop's signboard and a bill feeding out of the printer,
// set in the site's typefaces. Like the site's specimen bill, the customer is made up and the counts are real
// (GitHub repo-name counts from December 2026).
const CC = {
  mat: '#1C6A4D', onMatDim: '#BCD8C9', paper: '#F7F8F3', ink: '#17191C', ink2: '#474B51', ink3: '#777B82', rule: '#C4C8BE',
  sign: '#F7C600', red: '#D1261C', blue: '#1B3E9B', signInk: '#16130A', violet: '#5A39C6', stampRed: '#C5241B', green: '#157A3C',
};
const CC_BILL = [
  { name: 'LearnSphere-LMS', what: 'StudyNotion, renamed', qty: 3919, tag: 'TRUE COPY', ink: CC.violet },
  { name: 'todo-app', what: 'starter project', qty: 416903, tag: 'DUPLICATE', ink: CC.stampRed },
  { name: 'Library-Management-System', what: 'final-year staple', qty: 96586, tag: 'DUPLICATE', ink: CC.stampRed },
  { name: 'bus-bunching-blr', what: 'matches nothing on file', qty: null, tag: 'NO MATCH', ink: CC.green },
];

function clonecountFeature() {
  const W = 1200, H = 620, K = CC, inr = (n) => n.toLocaleString('en-IN');
  const s = new Svg(W, H, 'CloneCount: get your GitHub photocopied. Paste a GitHub username and a photocopy-shop bill says how many times each of its projects already exists on GitHub. Open source, built by yash.');
  // timeline (s): the bill feeds out, each line gets its tag while the total runs up, then the big stamp lands (and lands again every 7s)
  const FEED0 = 0.35, FEED = 1.1, TAG0 = 1.5, TAGD = 0.2, SLAM = TAG0 + CC_BILL.length * TAGD + 0.3;
  s.css.push(COMMON_CSS, `
.feed{animation:ccfeed ${FEED}s cubic-bezier(.2,.75,.2,1) ${FEED0}s backwards}@keyframes ccfeed{from{transform:translateY(-450px)}}
.thump{transform-box:fill-box;transform-origin:center;animation:ccthump .34s cubic-bezier(.3,1.7,.55,1) backwards}@keyframes ccthump{from{transform:scale(1.9);opacity:0}}
.slam{transform-box:fill-box;transform-origin:center;animation:ccslam 7s cubic-bezier(.3,1.35,.5,1) ${n2(SLAM)}s infinite backwards}
@keyframes ccslam{0%{transform:scale(1.55) rotate(5deg);opacity:0}4%{transform:scale(.97) rotate(0deg);opacity:1}6%,90%{transform:scale(1) rotate(0deg);opacity:1}96%,100%{transform:scale(1.2) rotate(-3deg);opacity:0}}
.jolt{animation:ccjolt 7s linear ${n2(SLAM)}s infinite}@keyframes ccjolt{0%,3.4%{transform:translate(0,0)}4.3%{transform:translate(0,3px)}6.5%,100%{transform:translate(0,0)}}
.flash{animation:ccflash .5s steps(2,start) infinite}@keyframes ccflash{50%{opacity:.2}}
.led{transform-box:fill-box;transform-origin:center;animation:ccping 2.2s ease-out infinite}@keyframes ccping{0%{transform:scale(1);opacity:.7}100%{transform:scale(3.2);opacity:0}}`);
  s.defs.push(
    `<clipPath id="kc"><rect width="${W}" height="${H}" rx="28"/></clipPath>`,
    // cutting mat: fine lines every 20px, heavier every 100px, angle guides in the corner
    `<pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse"><g fill="#fff" fill-opacity=".11">${[20, 40, 60, 80].map((v) => `<rect x="${v}" width="1" height="100"/><rect y="${v}" width="100" height="1"/>`).join('')}</g><g fill="#fff" fill-opacity=".2"><rect width="1.5" height="100"/><rect width="100" height="1.5"/></g></pattern>`,
    `<linearGradient id="gfade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="560" y2="560"><stop offset=".15" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    `<mask id="guides"><rect width="760" height="760" fill="url(#gfade)"/></mask>`,
    `<filter id="psh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="12" stdDeviation="10" flood-color="#000" flood-opacity=".32"/></filter>`,
    // the site's rubber-stamp ink: roughened edges, worn patches
    `<filter id="ink" x="-5%" y="-10%" width="110%" height="120%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="grain"/><feDisplacementMap in="SourceGraphic" in2="grain" scale="1.8" xChannelSelector="R" yChannelSelector="G" result="rough"/><feTurbulence type="fractalNoise" baseFrequency="0.03 0.05" numOctaves="3" seed="11" result="blotch"/><feColorMatrix in="blotch" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.3 2.65" result="wear"/><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 4.1" result="pin"/><feComposite in="wear" in2="pin" operator="in" result="mask"/><feComposite in="rough" in2="mask" operator="in"/></filter>`,
    `<radialGradient id="pin" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#FF8D7C"/><stop offset=".55" stop-color="${K.red}"/><stop offset="1" stop-color="#7D130C"/></radialGradient>`,
    `<radialGradient id="bolt" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset=".62" stop-color="#5A4A00"/></radialGradient>`,
    `<linearGradient id="billshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".06"/><stop offset=".08" stop-color="#000" stop-opacity="0"/><stop offset=".9" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".04"/></linearGradient>`,
  );
  s.add(`<g clip-path="url(#kc)"><rect width="${W}" height="${H}" fill="${K.mat}"/><rect width="${W}" height="${H}" fill="url(#grid)"/>`,
    `<g mask="url(#guides)" fill="none" stroke="#fff"><path d="M0 0L760 760" stroke-width="2" stroke-opacity=".2"/><path d="M0 0L760 439" stroke-width="1.5" stroke-opacity=".11"/><path d="M0 0L439 760" stroke-width="1.5" stroke-opacity=".11"/></g>`);
  for (let k = 1; k < 12; k++) s.add(s.text('cU', String(k), k * 100 + 5, 17, 11, { fill: '#fff', opacity: 0.38 }));

  // ---- the printer slot and the bill
  const SX = 60, SW = 484, SY = 74;
  const BX = 84, BW = 436, BB = 602, ZZ = 9, LX = BX + 22, RX = BX + BW - 22, CX = BX + BW / 2;
  s.defs.push(`<clipPath id="slotclip"><rect x="0" y="${SY + 8}" width="${W / 2 + 40}" height="${H}"/></clipPath>`);
  const teeth = Math.round(BW / (2 * ZZ)), tw = BW / teeth;
  let zig = '';
  for (let i = 0; i < teeth; i++) zig += `L${n2(BX + BW - (i + 0.5) * tw)} ${BB}L${n2(BX + BW - (i + 1) * tw)} ${BB - ZZ}`;
  const paper = `M${BX} ${SY}H${BX + BW}V${BB - ZZ}${zig}Z`;
  const dash = (y) => `<line x1="${LX}" y1="${y}" x2="${RX}" y2="${y}" stroke="${K.ink2}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  let bill = `<path d="${paper}" fill="${K.paper}" filter="url(#psh)"/><path d="${paper}" fill="url(#billshade)"/>`
    + s.text('cT', 'CLONECOUNT', CX + 2.4, 126, 24, { fill: K.ink, anchor: 'middle', ls: 4.8 })
    + s.text('ct', 'PHOTOCOPY & PROJECT REPORTS', CX + 0.4, 148, 13, { fill: K.ink, anchor: 'middle', ls: 0.8 })
    + s.text('ct', 'Shop No. 404, Opp. College Gate', CX, 166, 13, { fill: K.ink, anchor: 'middle' })
    + dash(180)
    + s.text('ct', 'BILL No. 240259', LX, 200, 13.5, { fill: K.ink })
    + s.text('ct', 'SPECIMEN', RX, 200, 13.5, { fill: K.ink, anchor: 'end' })
    + s.text('ct', 'CUSTOMER ', LX, 220, 14, { fill: K.ink })
    + s.text('cT', '@specimen_student', LX + s.measure('ct', 'CUSTOMER ', 14), 220, 14, { fill: K.ink })
    + dash(232);
  const counted = CC_BILL.length, seen = CC_BILL.filter((it) => it.qty).length, copies = CC_BILL.filter((it) => it.ink === K.violet).length;
  const total = CC_BILL.reduce((a, it) => a + (it.qty || 0), 0);
  bill += s.text('cU', `${seen} of ${counted} projects have been built before,`, LX, 258, 16.5, { fill: K.ink })
    + s.text('cU', `${inr(total)} times between them.`, LX, 280, 16.5, { fill: K.ink })
    + s.text('cT', 'PARTICULARS', LX, 306, 11.5, { fill: K.ink2, ls: 1.2 })
    + s.text('cT', 'COPIES', RX + 1.2, 306, 11.5, { fill: K.ink2, anchor: 'end', ls: 1.2 })
    + `<rect x="${LX}" y="312" width="${RX - LX}" height="1.5" fill="${K.ink}"/>`;
  const IY = 313, IH = 40, plus = s.measure('ct', '+ ', 15);
  let running = 0;
  const frames = [[0, '0']];
  CC_BILL.forEach((it, k) => {
    const y = IY + k * IH, at = TAG0 + k * TAGD;
    bill += s.text('ct', '+ ', LX, y + 19, 15, { fill: K.ink3 })
      + s.text('cT', it.name, LX + plus, y + 19, 15, { fill: K.ink })
      + s.text('cT', it.qty ? inr(it.qty) : '—', RX, y + 19, 15, { fill: K.ink, anchor: 'end' })
      + s.text('ct', it.what, LX + plus, y + 35, 12.5, { fill: K.ink2 });
    const tw2 = s.measure('cn', it.tag, 10.5, 1) + 11;
    bill += `<g class="thump" style="animation-delay:${n2(at)}s"><rect x="${n2(RX - tw2)}" y="${y + 24}" width="${n2(tw2)}" height="15" rx="3" fill="none" stroke="${it.ink}" stroke-width="1.5"/>`
      + s.text('cn', it.tag, RX - tw2 / 2 + 0.5, y + 35.5, 10.5, { fill: it.ink, anchor: 'middle', ls: 1 }) + `</g>`;
    if (k < CC_BILL.length - 1) bill += `<line x1="${LX}" y1="${y + IH}" x2="${RX}" y2="${y + IH}" stroke="${K.rule}" stroke-dasharray="3 3"/>`;
    if (it.qty) { running += it.qty; frames.push([at, inr(running)]); }
  });
  // the total runs up as each line is stamped (SMIL; the resting state is the final number)
  const TY = IY + CC_BILL.length * IH + 8;
  bill += dash(TY) + s.text('cT', 'COPIES IN CIRCULATION', RX + 1.5, TY + 24, 12, { fill: K.ink, anchor: 'end', ls: 1.5 })
    + s.text('ct', 'E. & O.E.', RX + 1.2, TY + 100, 12, { fill: K.ink3, anchor: 'end', ls: 1.2 });
  frames.forEach(([at, v], k) => {
    const next = frames[k + 1];
    const num = s.text('cd', v, RX, TY + 68, 38, { fill: K.ink, anchor: 'end' });
    bill += next
      ? `<g opacity="0"><set attributeName="opacity" to="1" begin="${n2(at)}s" dur="${n2(next[0] - at)}s"/>${num}</g>`
      : `<g><set attributeName="opacity" to="0" dur="${n2(at)}s"/>${num}</g>`;
  });
  // the big stamp, as the site prints it under a bill
  const lines = [`${seen} OF ${counted}`, 'SEEN BEFORE'], sub = `${copies} CERTIFIED TRUE ${copies === 1 ? 'COPY' : 'COPIES'}`;
  const sw = 291, sh = 116;
  let st = `<rect x="4" y="4" width="${sw - 8}" height="${sh - 8}" rx="9" fill="none" stroke="${K.violet}" stroke-width="5"/>`
    + `<rect x="12" y="12" width="${sw - 24}" height="${sh - 24}" rx="4" fill="none" stroke="${K.violet}" stroke-width="1.6"/>`;
  lines.forEach((l, i) => {
    const target = Math.min(sw - 40, l.length * 19.5), ls = (target - s.measure('cn', l, 31)) / l.length;
    st += s.text('cn', l, sw / 2 + ls / 2, 24 + (i + 1) * 34 - 8, 31, { fill: K.violet, anchor: 'middle', ls });
  });
  st += s.text('cn', sub, sw / 2 + 0.6, sh - 14, 13.5, { fill: K.violet, anchor: 'middle', ls: 1.2 });
  // in the free corner beside the total, where the site prints it too
  bill += `<g transform="translate(${LX + 104} ${TY + 54}) rotate(-7) scale(.68)"><g class="slam" style="mix-blend-mode:multiply"><g filter="url(#ink)" transform="translate(${-sw / 2} ${-sh / 2})">${st}</g></g></g>`;
  s.add(`<g clip-path="url(#slotclip)"><g class="feed"><g class="jolt">${bill}</g></g></g>`);
  // slot on top of the paper, with a status light that says PRINTING, then READY
  s.add(s.text('cU', 'BILLS PRINT HERE', SX + 4, SY - 11, 11, { fill: K.onMatDim, ls: 1.8 }),
    `<rect x="${SX}" y="${SY}" width="${SW}" height="16" rx="8" fill="#0B0D0C"/><rect x="${SX + 10}" y="${SY + 7}" width="${SW - 20}" height="2" rx="1" fill="#2C3A34"/>`,
    `<g><set attributeName="opacity" to="0" dur="${n2(FEED0 + FEED)}s"/><circle class="led" cx="${SX + SW - 70}" cy="${SY - 15}" r="4" fill="#4BE08A"/><circle cx="${SX + SW - 70}" cy="${SY - 15}" r="4" fill="#4BE08A"/>`
    + s.text('cU', 'READY', SX + SW - 60, SY - 11, 11, { fill: K.onMatDim, ls: 1.8 }) + `</g>`,
    `<g opacity="0"><set attributeName="opacity" to="1" dur="${n2(FEED0 + FEED)}s"/><circle class="flash" cx="${SX + SW - 92}" cy="${SY - 15}" r="4" fill="#FFB13B"/>`
    + s.text('cU', 'PRINTING', SX + SW - 82, SY - 11, 11, { fill: K.onMatDim, ls: 1.8 }) + `</g>`);

  // ---- the signboard
  const GX = 620, GW = 540, GY = 40, GH = 206, YH = 170, mx = GX + GW / 2;
  s.defs.push(`<clipPath id="board"><rect x="${GX}" y="${GY}" width="${GW}" height="${GH}" rx="9"/></clipPath>`);
  s.add(`<rect x="${GX}" y="${GY + 6}" width="${GW}" height="${GH}" rx="9" fill="#000" opacity=".5" filter="url(#psh)"/>`,
    `<rect x="${GX}" y="${GY + 4}" width="${GW}" height="${GH}" rx="9" fill="#8D6F00"/>`,
    `<g clip-path="url(#board)"><rect x="${GX}" y="${GY}" width="${GW}" height="${GH}" fill="${K.sign}"/>`,
    `<rect x="${GX + 6}" y="${GY + 6}" width="${GW - 12}" height="${YH}" rx="4" fill="none" stroke="${K.signInk}" stroke-width="2"/>`,
    `<rect x="${GX}" y="${GY + YH}" width="${GW}" height="${GH - YH}" fill="${K.red}"/><rect x="${GX}" y="${GY + YH}" width="${GW}" height="3" fill="${K.signInk}"/></g>`,
    `<rect x="${GX}" y="${GY}" width="${GW}" height="${GH}" rx="9" fill="none" stroke="${K.signInk}" stroke-width="3"/>`,
    `<circle cx="${GX + 17}" cy="${GY + 17}" r="4.5" fill="url(#bolt)"/><circle cx="${GX + GW - 17}" cy="${GY + 17}" r="4.5" fill="url(#bolt)"/>`);
  // "copy" in Kannada, English and Hindi
  const SY2 = GY + 44, kn = s.measure('ck', 'ನಕಲು', 23), cp = s.measure('cw', 'COPY', 21, 2.9) - 2.9, hi = s.measure('ch', 'नकल', 23), gap = 13;
  let sx = mx - (kn + cp + hi + 4 * gap + 10) / 2;
  s.add(s.text('ck', 'ನಕಲು', sx, SY2, 23, { fill: K.blue }));
  sx += kn + gap;
  s.add(`<circle cx="${n2(sx + 2.5)}" cy="${SY2 - 8}" r="3.4" fill="${K.red}"/>`);
  sx += 5 + gap;
  s.add(s.text('cw', 'COPY', sx, SY2, 21, { fill: K.blue, ls: 2.9 }));
  sx += cp + gap;
  s.add(`<circle cx="${n2(sx + 2.5)}" cy="${SY2 - 8}" r="3.4" fill="${K.red}"/>`);
  sx += 5 + gap;
  s.add(s.text('ch', 'नकल', sx, SY2, 23, { fill: K.blue }));
  // the name: red, a sliver of board, then a blue shadow
  const MS = Math.min(96, (GW - 100) / s.measure('cs', 'CloneCount', 1)), MY = GY + 124;
  const mark = s.run('cs', 'CloneCount', mx - MS * 0.03, MY, MS, { anchor: 'middle', ls: -0.005 * MS });
  const off = (k) => `translate(${n2(k * MS)} ${n2(k * MS)})`;
  s.add(`<g fill="${K.blue}"><g transform="${off(0.068)}">${mark}</g><g transform="${off(0.056)}">${mark}</g></g>`,
    `<g fill="${K.sign}" transform="${off(0.026)}">${mark}</g>`, `<g fill="${K.red}">${mark}</g>`);
  const tag = 'COPIES COUNTED WHILE YOU WAIT', tfs = 12.5, tls = tfs * 0.2, tW = s.measure('cw', tag, tfs, tls) - tls, ty = GY + 156;
  s.add(s.text('cw', tag, mx - tW / 2, ty, tfs, { fill: K.signInk, ls: tls }),
    `<rect x="${n2(mx - tW / 2 - 12 - 50)}" y="${n2(ty - 6)}" width="50" height="3" rx="1.5" fill="${K.signInk}"/>`,
    `<rect x="${n2(mx + tW / 2 + 12)}" y="${n2(ty - 6)}" width="50" height="3" rx="1.5" fill="${K.signInk}"/>`);
  // the strip of services; what doesn't fit goes, least relevant first (project reports stay: that's the joke)
  let words = ['PHOTOCOPY', 'PRINTOUT', 'SPIRAL BINDING', 'PROJECT REPORTS', 'LAMINATION'];
  const sfs = 12, sls = sfs * 0.17, DIA = 26, drop = ['LAMINATION', 'SPIRAL BINDING', 'PRINTOUT'];
  const stripW = (ws) => ws.reduce((a, w) => a + s.measure('cw', w, sfs, sls) - sls, 0) + (ws.length - 1) * DIA;
  while (stripW(words) > GW - 40 && drop.length) { const d = drop.shift(); words = words.filter((w) => w !== d); }
  let wx = mx - stripW(words) / 2;
  const wy = GY + YH + 24;
  words.forEach((w, k) => {
    s.add(s.text('cw', w, wx, wy, sfs, { fill: '#fff', ls: sls }));
    wx += s.measure('cw', w, sfs, sls) - sls;
    if (k < words.length - 1) s.add(`<rect x="${n2(wx + DIA / 2 - 3)}" y="${wy - 7.5}" width="6" height="6" fill="${K.sign}" transform="rotate(45 ${n2(wx + DIA / 2)} ${wy - 4.5})"/>`);
    wx += DIA;
  });
  // the "₹0 per copy" roundel, stuck on the corner
  s.add(`<g transform="translate(${GX + GW - 12} ${GY + 14}) rotate(-9)"><g class="float" style="animation-delay:-1.3s">`,
    `<circle r="41" cy="5" fill="#000" opacity=".28"/><circle r="40" fill="${K.red}" stroke="${K.signInk}" stroke-width="3"/><circle r="33.5" fill="none" stroke="#fff" stroke-width="2"/>`,
    s.text('cs', '₹0', 0, 7, 29, { fill: '#fff', anchor: 'middle' }),
    s.text('cw', 'PER COPY', 0.6, 22, 7.5, { fill: '#fff', anchor: 'middle', ls: 1.2 }),
    `</g></g>`);

  // ---- the note, pinned to the mat
  const NX = 628, NY = 278, NW = 528, NH = 246;
  s.defs.push(`<pattern id="ruled" x="0" y="${NY + 14}" width="${NW}" height="32" patternUnits="userSpaceOnUse"><rect y="31" width="${NW}" height="1" fill="#CFE0EA"/></pattern>`);
  s.add(`<g transform="rotate(.7 ${NX + NW / 2} ${NY + NH / 2})">`,
    `<rect x="${NX}" y="${NY}" width="${NW}" height="${NH}" fill="${K.paper}" filter="url(#psh)"/><rect x="${NX}" y="${NY}" width="${NW}" height="${NH}" fill="url(#ruled)"/>`,
    s.text('cs', 'Get your GitHub', NX + 26, NY + 56, 33, { fill: K.blue }),
    s.text('cs', 'photocopied.', NX + 24, NY + 94, 33, { fill: K.blue }));
  [['Name check', ' against 204 projects everyone builds'], ['File check', ' that catches a renamed StudyNotion'], ['A fix list', ' for every match, a stamp for the rest']].forEach(([b, r], k) => {
    const y = NY + 135 + k * 32, x = NX + 26;
    s.add(`<circle cx="${x + 10}" cy="${y - 5.5}" r="10.5" fill="none" stroke="${K.red}" stroke-width="2"/>`,
      s.text('cT', String(k + 1), x + 10, y - 1, 12.5, { fill: K.red, anchor: 'middle' }),
      s.text('cU', b, x + 32, y, 16.5, { fill: K.ink }),
      s.text('cu', r, x + 32 + s.measure('cU', b, 16.5), y, 16.5, { fill: K.ink }));
  });
  s.add(s.text('ct', 'Free. No login. No AI. Runs in your browser.', NX + 26, NY + 231, 13.5, { fill: K.ink2 }), `</g>`,
    `<circle cx="${NX + NW / 2}" cy="${NY + 6}" r="10" fill="#000" opacity=".3"/><circle cx="${NX + NW / 2}" cy="${NY + 1}" r="10" fill="url(#pin)"/>`);

  // ---- where to get it
  const cta = 'yashx420.github.io/clonecount', CY = 550, cwid = s.measure('cU', cta, 16.5) + 64;
  s.add(`<rect x="${NX}" y="${CY}" width="${n2(cwid)}" height="42" rx="21" fill="${K.sign}" stroke="${K.signInk}" stroke-width="2.5"/>`,
    s.text('cU', cta, NX + 22, CY + 27, 16.5, { fill: K.signInk }),
    s.text('T', '↗', NX + 28 + s.measure('cU', cta, 16.5), CY + 27, 16, { fill: K.signInk }),
    s.text('cu', 'open source · built by yash', NX + cwid + 20, CY + 27, 15, { fill: K.onMatDim }));

  s.add(spark(574, 124, 11, K.sign, 'tw', 0.3), spark(568, 470, 8, '#fff', 'tw', 1.4), spark(34, 392, 7, K.sign, 'tw', 2.1));
  s.add(`</g>`, `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="27.5" fill="none" stroke="#fff" stroke-opacity=".12"/>`);
  return s;
}

// ---------------------------------------------------------------- footer
function footer() {
  const W = 1200, H = 230;
  const s = new Svg(W, H, 'thanks for scrolling');
  s.css.push(COMMON_CSS);
  s.defs.push(`<clipPath id="fc"><rect width="${W}" height="${H}" rx="26"/></clipPath>`);
  s.add(`<g clip-path="url(#fc)"><rect width="${W}" height="${H}" fill="${C.bg}"/>`,
    `<circle cx="1100" cy="250" r="200" fill="${C.pink}" opacity=".1"/>`,
    mascot({ x: 70, y: 18, scale: 0.82 }),
    s.text('D', 'thanks for scrolling', 300, 112, 54),
    s.text('M', 'now go drink some water. then maybe star something.', 302, 156, 19, { fill: C.dim }),
    s.text('M', 'made with way too much svg', W - 40, H - 30, 13, { fill: C.faint, anchor: 'end' }),
    spark(1110, 70, 16, C.lime, 'tw', 0.2), spark(1050, 140, 9, C.violet, 'tw', 1.1), spark(1150, 150, 7, C.cyan, 'tw', 1.8),
    `</g>`, `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="25.5" fill="none" stroke="#fff" stroke-opacity=".09"/>`);
  return s;
}

// ---------------------------------------------------------------- data + write
async function getData() {
  const query = fs.readFileSync(path.join(ROOT, 'scripts', 'query.graphql'), 'utf8');
  if (process.env.DATA_FILE) return JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8')).data.user;
  const token = process.env.GITHUB_TOKEN;
  if (!token) { console.warn('no GITHUB_TOKEN: keeping the last stats and cards'); return null; }
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': `${LOGIN}-profile` },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.data || !j.data.user) { console.warn('GraphQL failed, keeping the last stats and cards:', JSON.stringify(j).slice(0, 300)); return null; }
  return j.data.user;
}

const write = (name, svg) => {
  const file = path.join(ASSETS, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, svg.toString());
  console.log(`${name.padEnd(28)} ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
};

const data = await getData();
write('hero.svg', hero());
write('about.svg', about());
write('stack.svg', stack());
write('built.svg', header("things i've built (and mostly didn't break)", C.lime));
write('clonecount-feature.svg', clonecountFeature());
write('aurea-feature.svg', aureaFeature());
write('wild.svg', header("sites i've released into the wild", C.pink));
write('snake-title.svg', header('a snake is eating my contribution graph. as one does.', C.violet, C.ink));
write('footer.svg', footer());
SOCIALS.forEach((x, i) => write(`${x.file}.svg`, social(x, i)));
write('apps.svg', header('apps in your pocket (partly my fault)', C.cyan));
APPS.forEach((a, i) => write(`${a.file}.svg`, lockCard(a, i)));
if (data) {
  const byName = new Map(data.repositories.nodes.map((r) => [r.name.toLowerCase(), r]));
  FEATURED.forEach((p, i) => {
    const r = byName.get(p.repo.toLowerCase()) || {};
    write(`cards/${p.repo.toLowerCase()}.svg`, card(p, i, {
      stars: r.stargazerCount, homepage: r.homepageUrl,
      lang: r.primaryLanguage && r.primaryLanguage.name, langColor: r.primaryLanguage && r.primaryLanguage.color,
    }));
  });
  write('stats.svg', stats(data));
}
