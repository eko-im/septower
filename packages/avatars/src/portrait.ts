// Retrato do bonequinho em SVG (texto puro, sem DOM nem Babylon): o celular mostra no card de escolha.
// Mesmo spec do 3D (spec.ts): cor, cabelo e acessorios batem com o boneco da arena.
import type { CharacterId } from '@septower/shared/view';
import { AVATARS, KNIT_STRIPES, type AvatarSpec, type HairStyle, type PropId } from './spec.js';

const HEAD = { cx: 50, cy: 42, r: 25 };

function hairSvg(style: HairStyle, c: string, skin: string): string {
  const { cx, cy, r } = HEAD;
  // Careca: sem touca, so o brilho no alto da cabeca.
  if (style === 'bald') return `<ellipse data-hair="bald" cx="${cx - 8}" cy="${cy - r + 7}" rx="7" ry="3.5" fill="#fff" opacity="0.35"/>`;
  // Cabeca de robo: tampa de metal, parafusos nas orelhas e antena com luz (o rosto fica a mostra).
  if (style === 'robot') return `<g data-hair="robot" fill="${c}"><rect x="${cx - r + 2}" y="${cy - r - 4}" width="${2 * r - 4}" height="10" rx="3"/><rect x="${cx - r - 5}" y="${cy - 6}" width="7" height="12" rx="2"/><rect x="${cx + r - 2}" y="${cy - 6}" width="7" height="12" rx="2"/><rect x="${cx - 1.2}" y="${cy - r - 12}" width="2.4" height="9"/><circle cx="${cx}" cy="${cy - r - 13}" r="3" fill="#ff5c5c"/></g>`;
  // Touca: meio circulo no alto da cabeca.
  let out = `<path d="M${cx - r - 1} ${cy - 2} A${r + 1} ${r + 1} 0 0 1 ${cx + r + 1} ${cy - 2} Q${cx} ${cy - 14} ${cx - r - 1} ${cy - 2}Z" fill="${c}"/>`;
  if (style === 'bun') out += `<circle data-hair="bun" cx="${cx}" cy="${cy - r - 4}" r="8" fill="${c}"/>`;
  if (style === 'spiky') for (let i = 0; i < 5; i++) { const x = cx - 18 + i * 9; out += `<path d="M${x - 5} ${cy - r + 8} L${x} ${cy - r - 8} L${x + 5} ${cy - r + 8}Z" fill="${c}"/>`; }
  if (style === 'swoop') out += `<path d="M${cx - 10} ${cy - r + 2} Q${cx + 22} ${cy - r - 4} ${cx + 24} ${cy - 6} Q${cx + 8} ${cy - 16} ${cx - 10} ${cy - r + 2}Z" fill="${c}"/>`;
  if (style === 'curly-bob') {
    for (let i = 0; i < 6; i++) out += `<circle data-hair="curly-bob" cx="${cx - 22 + i * 8.8}" cy="${cy - r + 4 - (i % 2) * 4}" r="6" fill="${c}"/>`;
    for (const sg of [-1, 1]) for (let i = 0; i < 4; i++) out += `<circle data-hair="curly-bob" cx="${cx + sg * (r + 1 - (i % 2) * 2)}" cy="${cy - 10 + i * 9}" r="6.5" fill="${c}"/>`;
  }
  if (style === 'long-curls') {
    // Cachos longos: alto da cabeca e cascata dos lados descendo abaixo do ombro.
    for (let i = 0; i < 6; i++) out += `<circle data-hair="long-curls" cx="${cx - 22 + i * 8.8}" cy="${cy - r + 4 - (i % 2) * 4}" r="6" fill="${c}"/>`;
    for (const sg of [-1, 1]) for (let i = 0; i < 7; i++) out += `<circle data-hair="long-curls" cx="${cx + sg * (r + 2 - (i % 2) * 3)}" cy="${cy - 10 + i * 9}" r="6.5" fill="${c}"/>`;
  }
  if (style === 'curly') for (let i = 0; i < 6; i++) out += `<circle cx="${cx - 22 + i * 8.8}" cy="${cy - r + 4 - (i % 2) * 4}" r="6" fill="${c}"/>`;
  // Cabelo volumoso: cachos grandes em arco por cima e dos lados (nao cobrem os olhos).
  if (style === 'afro') for (let i = 0; i < 9; i++) { const a = Math.PI * (1.05 + i * 0.1125); out += `<circle data-hair="afro" cx="${(cx + (r + 3) * Math.cos(a)).toFixed(1)}" cy="${(cy - 4 + (r + 3) * Math.sin(a)).toFixed(1)}" r="9" fill="${c}"/>`; }
  // Dreads longos: mechas compridas descendo dos dois lados ate abaixo do ombro.
  if (style === 'dreads') for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) out += `<rect data-hair="dreads" x="${cx + sg * (r - 2 + i * 3.5) - 2.2}" y="${cy - 8 + i * 2}" width="4.4" height="${50 - i * 4}" rx="2.2" fill="${c}"/>`;
  // Entradas: a pele aparece nos dois cantos da testa.
  if (style === 'receding') for (const sg of [-1, 1]) out += `<ellipse cx="${cx + sg * 10}" cy="${cy - r + 6}" rx="6" ry="5" fill="${skin}"/>`;
  if (style === 'slick') out += `<path d="M${cx - r} ${cy - 8} Q${cx - 6} ${cy - r - 8} ${cx + 12} ${cy - r + 2}" stroke="${c}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  return out;
}

function faceSvg(): string {
  const { cx, cy } = HEAD;
  let out = '';
  for (const s of [-1, 1]) out += `<ellipse cx="${cx + s * 9}" cy="${cy + 1}" rx="3.6" ry="4.4" fill="#1a1420"/><circle cx="${cx + s * 9 + 1.3}" cy="${cy - 1}" r="1.2" fill="#fff"/>`;
  for (const s of [-1, 1]) out += `<ellipse cx="${cx + s * 15}" cy="${cy + 8}" rx="4" ry="2.4" fill="#ff8fa0" opacity="0.8"/>`;
  out += `<path d="M${cx - 4} ${cy + 9} Q${cx} ${cy + 13} ${cx + 4} ${cy + 9}" stroke="#5a2630" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
  return out;
}

/** Cor da barba: o campo `beard` ou, sem ele, a do cabelo. */
function beard(s: AvatarSpec): string {
  return s.beard ?? s.hair;
}

/** Bigode entre o nariz e o sorriso. */
function mustacheSvg(): string {
  const { cx, cy } = HEAD;
  return `<path d="M${cx - 9} ${cy + 8.5} Q${cx - 4} ${cy + 3} ${cx} ${cy + 6} Q${cx + 4} ${cy + 3} ${cx + 9} ${cy + 8.5} Q${cx} ${cy + 7} ${cx - 9} ${cy + 8.5}Z"/>`;
}

/** Sorriso redesenhado por cima da barba (em tom de pele), para a boca nao sumir. */
function smileOnBeard(s: AvatarSpec): string {
  const { cx, cy } = HEAD;
  return `<path d="M${cx - 4.5} ${cy + 10} Q${cx} ${cy + 14.5} ${cx + 4.5} ${cy + 10}" stroke="${s.skin}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
}

/** Desenho de cada acessorio no retrato. Switch exaustivo: PropId novo sem desenho quebra o tsc. */
function propSvg(id: PropId, s: AvatarSpec): string {
  const { cx, cy, r } = HEAD;
  switch (id) {
    case 'suit': return `<path d="M44 70 L50 84 L56 70Z" fill="#f4f1ea"/><path d="M48.5 72 L51.5 72 L52 84 L48 84Z" fill="${s.accent}"/>`;
    case 'kpi-aura': return `<circle cx="50" cy="56" r="44" fill="none" stroke="${s.glow}" stroke-width="2.5" opacity="0.9"/><rect x="74" y="10" width="4" height="7" fill="${s.glow}"/><rect x="80" y="6" width="4" height="11" fill="${s.glow}"/><rect x="86" y="2" width="4" height="15" fill="${s.glow}"/>`;
    case 'espresso': return `<g data-prop="espresso"><rect x="76" y="76" width="10" height="9" rx="2" fill="#fbfbf7"/><ellipse cx="81" cy="86" rx="8" ry="2" fill="#fbfbf7"/><path d="M79 73 q2 -3 0 -6 M83 73 q2 -3 0 -6" stroke="#bbb" stroke-width="1" fill="none"/></g>`;
    case 'chevron-knit': return `<g data-prop="chevron-knit"><path d="M33.5 79 L50 86 L66.5 79 V83 L50 90 L33.5 83Z" fill="${KNIT_STRIPES.mustard}"/><path d="M33.5 87 L50 94 L66.5 87 V91 L50 98 L33.5 91Z" fill="${KNIT_STRIPES.cream}"/></g>`;
    case 'headset-left': return `<path d="M${cx - r - 2} ${cy} A${r + 2} ${r + 2} 0 0 1 ${cx + r + 2} ${cy}" stroke="#2a2f3a" stroke-width="3" fill="none"/><rect x="${cx - r - 6}" y="${cy - 6}" width="7" height="13" rx="3" fill="${s.accent}"/><path d="M${cx - r - 2} ${cy + 6} Q${cx - 16} ${cy + 16} ${cx - 7} ${cy + 12}" stroke="#2a2f3a" stroke-width="1.6" fill="none"/><circle cx="${cx - 7}" cy="${cy + 12}" r="1.8" fill="${s.glow}"/>`;
    case 'headset-right': return `<path d="M${cx - r - 4} ${cy - 4} A${r + 4} ${r + 4} 0 0 1 ${cx + r + 4} ${cy - 4}" stroke="#2a2f3a" stroke-width="3" fill="none"/><rect x="${cx + r - 1}" y="${cy - 6}" width="7" height="13" rx="3" fill="${s.accent}"/>`;
    case 'holo-tablet': return `<rect x="8" y="64" width="22" height="16" rx="2" fill="${s.glow}" opacity="0.75" transform="rotate(-12 19 72)"/><path d="M12 74 l4 -4 4 3 5 -6" stroke="#fff" stroke-width="1.2" fill="none" transform="rotate(-12 19 72)"/>`;
    case 'thin-glasses': return `<g data-prop="thin-glasses" fill="none" stroke="#2a2622" stroke-width="1.4"><rect x="${cx - 15}" y="${cy - 4}" width="12" height="9" rx="2"/><rect x="${cx + 3}" y="${cy - 4}" width="12" height="9" rx="2"/><path d="M${cx - 3} ${cy} H${cx + 3} M${cx - 15} ${cy - 1} H${cx - r} M${cx + 15} ${cy - 1} H${cx + r}"/></g>`;
    case 'goatee': return `<g data-prop="goatee" fill="${beard(s)}"><rect x="${cx - 6}" y="${cy + 6}" width="12" height="2.4" rx="1.2"/><ellipse cx="${cx}" cy="${cy + 17}" rx="6" ry="4.5"/></g>`;
    case 'grey-temples': return `<g data-prop="grey-temples" fill="#9a958f"><ellipse cx="${cx - r + 1}" cy="${cy - 6}" rx="2.6" ry="6"/><ellipse cx="${cx + r - 1}" cy="${cy - 6}" rx="2.6" ry="6"/></g>`;
    case 'hoodie': return `<g data-prop="hoodie"><path d="M36 74 Q50 66 64 74" stroke="${s.top}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M46 72 v10 M54 72 v10" stroke="#f4efe6" stroke-width="1.6"/><rect x="40" y="90" width="20" height="7" rx="2" fill="#b5821f"/></g>`;
    case 'plaid-shirt': return `<g data-prop="plaid-shirt" stroke="#7a2234" stroke-width="2"><path d="M55 74 V100 M61 76 V100 M67 79 V100 M51 84 H68 M51 92 H68"/></g>`;
    case 'wired-earbuds': return `<g data-prop="wired-earbuds" fill="#1b1b1f"><circle cx="${cx - r}" cy="${cy + 2}" r="3"/><circle cx="${cx + r}" cy="${cy + 2}" r="3"/><path d="M${cx + r} ${cy + 4} Q${cx + 18} ${cy + 24} ${cx + 6} ${cy + 36}" stroke="#1b1b1f" stroke-width="1.2" fill="none"/></g>`;
    case 'stubble': return `<g data-prop="stubble"><path d="M${cx - 19} ${cy + 6} Q${cx} ${cy + 34} ${cx + 19} ${cy + 6} Q${cx} ${cy + 22} ${cx - 19} ${cy + 6}Z" fill="#a08064" opacity="0.7"/></g>`;
    case 'thick-glasses': return `<g data-prop="thick-glasses" fill="none" stroke="#111" stroke-width="3.2"><rect x="${cx - 17}" y="${cy - 5}" width="14" height="11" rx="2.5"/><rect x="${cx + 3}" y="${cy - 5}" width="14" height="11" rx="2.5"/><path d="M${cx - 3} ${cy} H${cx + 3} M${cx - 17} ${cy - 1} H${cx - r} M${cx + 17} ${cy - 1} H${cx + r}"/></g>`;
    case 'round-glasses': return `<g data-prop="round-glasses" fill="none" stroke="#2a2622" stroke-width="1.6"><circle cx="${cx - 9}" cy="${cy + 1}" r="6.5"/><circle cx="${cx + 9}" cy="${cy + 1}" r="6.5"/><path d="M${cx - 2.5} ${cy} H${cx + 2.5} M${cx - 15.5} ${cy} H${cx - r} M${cx + 15.5} ${cy} H${cx + r}"/></g>`;
    case 'short-beard': return `<g data-prop="short-beard" fill="${beard(s)}"><path d="M${cx - 21} ${cy + 4} Q${cx} ${cy + 36} ${cx + 21} ${cy + 4} Q${cx} ${cy + 22} ${cx - 21} ${cy + 4}Z"/>${mustacheSvg()}${smileOnBeard(s)}</g>`;
    case 'full-beard': return `<g data-prop="full-beard" fill="${beard(s)}"><path d="M${cx - 24} ${cy - 2} Q${cx} ${cy + 46} ${cx + 24} ${cy - 2} Q${cx} ${cy + 28} ${cx - 24} ${cy - 2}Z"/>${mustacheSvg()}${smileOnBeard(s)}</g>`;
    case 'mustache': return `<g data-prop="mustache" fill="${beard(s)}">${mustacheSvg()}</g>`;
    case 'grey-flecks': return `<g data-prop="grey-flecks" fill="#d4cfc8">${[[-13, 14], [-6, 20], [3, 22], [10, 17], [15, 11], [-16, 8], [0, 7]].map(([x, y]) => `<circle cx="${cx + x!}" cy="${cy + y!}" r="1"/>`).join('')}</g>`;
    case 'earring': return `<g data-prop="earring"><circle cx="${cx + r + 0.5}" cy="${cy + 8}" r="2.2" fill="none" stroke="#e6c35a" stroke-width="1.4"/></g>`;
    case 'muscles': { const w = 18 * s.build.width; return `<g data-prop="muscles" fill="${s.top}"><ellipse cx="${50 - w - 2}" cy="86" rx="7" ry="10"/><ellipse cx="${50 + w + 2}" cy="86" rx="7" ry="10"/></g>`; }
    case 'shirt-collar': return `<g data-prop="shirt-collar" fill="#fbfaf6" stroke="#b9b4a6" stroke-width="0.8"><path d="M41 67 L50 76 L45 64Z"/><path d="M59 67 L50 76 L55 64Z"/></g>`;
    // PC à esquerda; a xícara e o pires ficam livres à direita.
    case 'retro-pc': return `<g data-prop="retro-pc"><rect x="6" y="72" width="22" height="18" rx="2" fill="#d8cfb4"/><rect x="9" y="75" width="16" height="11" fill="#7fe39a"/><rect x="4" y="92" width="26" height="4" rx="1" fill="#cfc6aa"/></g>`;
    case 'drone-scout': return `<circle cx="14" cy="16" r="5" fill="#c9d2dc"/><circle cx="14" cy="16" r="8" fill="none" stroke="#c58bff" stroke-width="1.6"/>`;
    case 'drone-builder': return `<circle cx="86" cy="22" r="5" fill="#c9d2dc"/><circle cx="86" cy="22" r="8" fill="none" stroke="#ff9a3c" stroke-width="1.6"/>`;
    case 'drone-critic': return `<circle cx="50" cy="6" r="4.5" fill="#c9d2dc"/><circle cx="50" cy="6" r="7" fill="none" stroke="#5fd8ff" stroke-width="1.6"/>`;
    case 'half-blazer': return `<path d="M26 100 L28 72 Q38 66 50 68 L50 100Z" fill="#2d3a5c"/><path d="M44 69 L50 82 L46 69Z" fill="#22304f"/>`;
    case 'architect-helmet': return `<path d="M${cx} ${cy - r - 2} A${r + 2} ${r + 2} 0 0 1 ${cx + r + 2} ${cy - 6} L${cx + r + 8} ${cy - 4} L${cx} ${cy - 8}Z" fill="${s.accent}"/><rect x="${cx + 8}" y="${cy - r - 1}" width="3" height="16" fill="#fff" transform="rotate(30 ${cx + 9} ${cy - r + 7})"/>`;
    case 'turtleneck': return `<rect x="40" y="64" width="20" height="8" rx="3" fill="#18181c"/>`;
    case 'neon-ruler': return `<g transform="rotate(25 82 74)"><rect x="79" y="54" width="6" height="40" fill="${s.glow}"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="79" y="${57 + i * 6}" width="3" height="1" fill="#1a1406"/>`).join('')}</g>`;
    case 'rgb-glasses': return `<g data-prop="rgb-glasses"><circle cx="${cx - 9}" cy="${cy + 1}" r="6.5" fill="none" stroke="#ff3048" stroke-width="2.2"/><circle cx="${cx + 9}" cy="${cy + 1}" r="6.5" fill="none" stroke="#3060ff" stroke-width="2.2"/><rect x="${cx - 3}" y="${cy}" width="6" height="2" fill="#30ff70"/></g>`;
    case 'hoverboard': return `<rect x="16" y="93" width="68" height="6" rx="3" fill="#262a33"/><rect x="22" y="98" width="56" height="2" fill="${s.glow}"/>`;
    case 'silicon-armor': return `<rect x="34" y="70" width="32" height="20" rx="4" fill="#8a97a8"/><ellipse cx="28" cy="72" rx="9" ry="6" fill="#9aa7b8"/><ellipse cx="72" cy="72" rx="9" ry="6" fill="#9aa7b8"/><rect x="40" y="78" width="20" height="1.6" fill="${s.glow}"/><rect x="42" y="83" width="16" height="1.6" fill="${s.glow}"/>`;
    case 'db-shield': return `<circle cx="16" cy="80" r="14" fill="#4a6a8a"/><circle cx="16" cy="80" r="10" fill="none" stroke="#f2f5f8" stroke-width="2"/><text x="16" y="84" font-size="10" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#f2f5f8">DB</text>`;
    case 'hammer': return `<rect x="82" y="62" width="3.5" height="34" fill="#7a5230"/><rect x="74" y="56" width="20" height="10" rx="1.5" fill="#b8c2cc"/>`;
    case 'utility-belt': return `<rect x="31" y="86" width="38" height="5" fill="#5a3e22"/><rect x="47" y="85" width="6" height="7" fill="#e0b040"/><rect x="33" y="88" width="6" height="7" fill="#6e5232"/><rect x="61" y="88" width="6" height="7" fill="#6e5232"/>`;
    case 'ui-badge': return `<path d="M38 72 l6 -2 6 2 -1 9 -5 3 -5 -3Z" fill="#3a8fd0"/><rect x="41" y="74" width="6" height="4" rx="0.8" fill="#fff"/>`;
    case 'sql-badge': return `<g fill="${s.glow}"><ellipse cx="60" cy="72" rx="5" ry="2"/><rect x="55" y="72" width="10" height="7"/><ellipse cx="60" cy="79" rx="5" ry="2"/></g><text x="60" y="78" font-size="4.5" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#0d3b37">SQL</text>`;
    case 'holo-stopwatch': return `<circle cx="16" cy="72" r="10" fill="none" stroke="${s.glow}" stroke-width="2.2"/><rect x="15" y="58" width="2.5" height="4" fill="${s.glow}"/><path d="M16 72 L16 65 M16 72 L21 74" stroke="${s.glow}" stroke-width="1.6"/>`;
    case 'blueprint-clipboard': return `<rect x="72" y="62" width="20" height="28" rx="2" fill="#5b4026"/><rect x="74" y="66" width="16" height="22" fill="#1f5fbf"/><rect x="78" y="60" width="8" height="4" fill="#b8c2cc"/><path d="M76 72 h12 M76 77 h9 M76 82 h11" stroke="#cfe6ff" stroke-width="1"/>`;
    case 'cyber-magnifier': return `<rect x="80" y="76" width="4" height="18" rx="2" fill="#2a2a30" transform="rotate(-30 82 85)"/><circle cx="78" cy="68" r="10" fill="#7fe3ff" opacity="0.55" stroke="#c7d0da" stroke-width="3"/>`;
    case 'reopened-stamp': return `<rect x="4" y="84" width="40" height="10" rx="1.5" fill="none" stroke="#d92b2b" stroke-width="1.6" transform="rotate(-8 24 89)"/><text x="24" y="92" font-size="6.5" font-family="sans-serif" font-weight="800" text-anchor="middle" fill="#d92b2b" transform="rotate(-8 24 89)">REOPENED</text>`;
    case 'cap': return `<g data-prop="cap" fill="#22252b"><path d="M${cx - r - 1} ${cy - 6} A${r + 1} ${r + 1} 0 0 1 ${cx + r + 1} ${cy - 6}Z"/><ellipse cx="${cx + 10}" cy="${cy - 6}" rx="20" ry="3.2"/></g>`;
    case 'pendant': return `<g data-prop="pendant"><path d="M43 66 Q50 76 57 66" stroke="#c9ccd2" stroke-width="0.9" fill="none"/><circle cx="50" cy="75" r="1.8" fill="#c9ccd2"/></g>`;
    case 'cable-reel': return `<g data-prop="cable-reel" fill="none" stroke="#2f7fd0" stroke-width="1.8"><circle cx="84" cy="80" r="8"/><circle cx="85" cy="81" r="5.5"/><path d="M90 86 Q94 94 88 98"/></g>`;
    case 'sunglasses': return `<g data-prop="sunglasses" fill="#101014"><rect x="${cx - 16}" y="${cy - 4}" width="13" height="9" rx="3.5"/><rect x="${cx + 3}" y="${cy - 4}" width="13" height="9" rx="3.5"/><path d="M${cx - 3} ${cy - 1} H${cx + 3} M${cx - 16} ${cy - 1} H${cx - r} M${cx + 16} ${cy - 1} H${cx + r}" stroke="#101014" stroke-width="1.4"/></g>`;
    case 'red-lipstick': return `<g data-prop="red-lipstick"><path d="M${cx - 4} ${cy + 9} Q${cx} ${cy + 13.5} ${cx + 4} ${cy + 9}" stroke="#d0182a" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>`;
    case 'gold-necklaces': return `<g data-prop="gold-necklaces" fill="none" stroke="#e6c35a" stroke-width="1.4"><path d="M42 66 Q50 74 58 66"/><path d="M40 68 Q50 80 60 68"/></g>`;
    case 'gold-rings': return `<g data-prop="gold-rings"><circle cx="20" cy="90" r="4.5" fill="${s.skin}"/><circle cx="18" cy="88.5" r="1.6" fill="none" stroke="#e6c35a" stroke-width="1.1"/><circle cx="22" cy="88.5" r="1.6" fill="none" stroke="#e6c35a" stroke-width="1.1"/></g>`;
    case 'solution-diagram': return `<g data-prop="solution-diagram" fill="${s.glow}"><rect x="72" y="60" width="9" height="6" rx="1"/><rect x="88" y="60" width="9" height="6" rx="1"/><rect x="80" y="76" width="9" height="6" rx="1"/><path d="M81 63 H88 M77 66 L83 76 M92 66 L86 76" stroke="${s.glow}" stroke-width="1.3" fill="none"/></g>`;
    case 'req-scroll': return `<g data-prop="req-scroll"><rect x="8" y="66" width="18" height="30" fill="#fbf8ef" stroke="#cfc6aa" stroke-width="0.8"/><rect x="6" y="63" width="22" height="5" rx="2.5" fill="#f4efe2"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${11 + (i % 2) * 2}" y="${71 + i * 5}" width="${12 - (i % 2) * 4}" height="1.4" fill="${s.accent}"/>`).join('')}</g>`;
    case 'headset': return `<g data-prop="headset"><path d="M${cx - r - 3} ${cy + 2} A${r + 3} ${r + 3} 0 0 1 ${cx + r + 3} ${cy + 2}" fill="none" stroke="#2a2d34" stroke-width="3"/><rect x="${cx - r - 7}" y="${cy - 6}" width="8" height="14" rx="3" fill="#2a2d34"/><rect x="${cx + r - 1}" y="${cy - 6}" width="8" height="14" rx="3" fill="#2a2d34"/><path d="M${cx - r - 3} ${cy + 6} Q${cx - 14} ${cy + 22} ${cx - 6} ${cy + 18}" fill="none" stroke="#2a2d34" stroke-width="2"/><circle cx="${cx - 5}" cy="${cy + 18}" r="2.6" fill="${s.accent}"/></g>`;
    case 'support-ticket': return `<g data-prop="support-ticket"><rect x="74" y="68" width="18" height="24" rx="2" fill="#ffffff" stroke="#c9ccd2" stroke-width="0.8"/><rect x="74" y="68" width="18" height="5" rx="1.5" fill="${s.accent}"/><path d="M78 82 L82 86 L89 77" stroke="${s.accent}" stroke-width="2" fill="none" stroke-linecap="round"/></g>`;
    case 'chest-panel': return `<g data-prop="chest-panel"><rect x="40" y="82" width="20" height="9" rx="2" fill="#2a2f3a"/>${[0, 1, 2].map((i) => `<circle cx="${44 + i * 6}" cy="86.5" r="1.8" fill="${s.accent}"/>`).join('')}</g>`;
    case 'typing-bubble': return `<g data-prop="typing-bubble"><rect x="72" y="8" width="24" height="15" rx="6" fill="${s.glow}"/><path d="M76 22 L74 28 L82 22Z" fill="${s.glow}"/>${[0, 1, 2].map((i) => `<circle cx="${78 + i * 6}" cy="15.5" r="1.8" fill="#1a1420"/>`).join('')}</g>`;
    case 'folder-stack': return `<g data-prop="folder-stack">${[0, 1, 2].map((i) => `<rect x="${6 + i}" y="${80 - i * 6}" width="24" height="7" rx="1.5" fill="${i === 1 ? '#d9b26a' : '#e8c27a'}" stroke="#a8844a" stroke-width="0.6"/><rect x="${22 + i}" y="${78 - i * 6}" width="6" height="3" rx="1" fill="${s.accent}"/>`).join('')}</g>`;
    case 'calculator': return `<g data-prop="calculator"><rect x="74" y="66" width="18" height="26" rx="2.5" fill="#33363d"/><rect x="76.5" y="69" width="13" height="5" rx="1" fill="${s.accent}"/>${[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => `<rect x="${76.5 + j * 4.6}" y="${77 + i * 4.6}" width="3.4" height="3.2" rx="0.8" fill="#e6e8ec"/>`)).join('')}</g>`;
    case 'ear-pencil': return `<g data-prop="ear-pencil" transform="rotate(-25 ${cx + r + 3} ${cy - 10})"><rect x="${cx + r - 6}" y="${cy - 11.5}" width="16" height="3.2" fill="#f2c230"/><rect x="${cx + r + 10}" y="${cy - 11.5}" width="3" height="3.2" fill="#f48fb1"/><path d="M${cx + r - 6} ${cy - 11.5} L${cx + r - 10} ${cy - 9.9} L${cx + r - 6} ${cy - 8.3}Z" fill="#3a3a3a"/></g>`;
    case 'ledger-book': return `<g data-prop="ledger-book"><rect x="6" y="66" width="22" height="28" rx="2" fill="${s.accent}"/><rect x="9" y="68" width="18" height="24" fill="#f6efd8"/>${[0, 1, 2, 3].map((i) => `<rect x="11" y="${72 + i * 5}" width="14" height="1.2" fill="#9e9e9e"/>`).join('')}<rect x="12" y="90" width="2.5" height="7" fill="#c62828"/></g>`;
    case 'barcode-slip': return `<g data-prop="barcode-slip"><rect x="2" y="74" width="30" height="17" rx="1.5" fill="#ffffff" stroke="#c9ccd2" stroke-width="0.8"/><rect x="2" y="74" width="30" height="4" rx="1.5" fill="${s.accent}"/>${Array.from({ length: 11 }, (_, i) => `<rect x="${5 + i * 2.4}" y="81" width="${i % 3 === 0 ? 1.4 : 0.7}" height="7" fill="#111"/>`).join('')}</g>`;
    case 'law-code': return `<g data-prop="law-code"><rect x="4" y="63" width="25" height="31" rx="2" fill="${s.accent}"/><rect x="8" y="65" width="19" height="27" fill="#f6efd8"/><rect x="4" y="69" width="25" height="2.5" fill="#e6c35a"/><rect x="4" y="85" width="25" height="2.5" fill="#e6c35a"/></g>`;
    case 'scales-pin': return `<g data-prop="scales-pin"><path d="M42 80 V88 M38 81.5 H46" stroke="#e6c35a" stroke-width="1.1" fill="none"/><path d="M36.5 82 L38 85 L39.5 82Z M44.5 82 L46 85 L47.5 82Z" fill="#e6c35a"/></g>`;
    case 'id-lanyard': return `<g data-prop="id-lanyard"><path d="M42 66 L47 80 M58 66 L53 80" stroke="${s.accent}" stroke-width="1.4" fill="none"/><rect x="44" y="79" width="12" height="15" rx="1.5" fill="#ffffff" stroke="#c9ccd2" stroke-width="0.6"/><rect x="44" y="79" width="12" height="3.5" rx="1.5" fill="${s.accent}"/><rect x="46" y="84.5" width="4" height="5" fill="#90a4ae"/></g>`;
    case 'survey-board': return `<g data-prop="survey-board"><rect x="72" y="64" width="20" height="28" rx="2" fill="#8d6e4a"/><rect x="74" y="67" width="16" height="23" fill="#ffffff"/><rect x="78" y="62" width="8" height="4" rx="1" fill="#c9ccd2"/>${['#43a047', '#fdd835', s.accent].map((c, i) => `<circle cx="78" cy="${71 + i * 7}" r="2.4" fill="${c}"/><rect x="82" y="${70 + i * 7}" width="6" height="1.2" fill="#9e9e9e"/>`).join('')}</g>`;
    case 'necktie': return `<g data-prop="necktie" fill="${s.accent}"><path d="M47 68 H53 L52 72 H48Z"/><path d="M48 72 H52 L54 90 L50 95 L46 90Z"/><rect x="47.4" y="78" width="5.2" height="1.6" fill="${s.glow}"/></g>`;
    case 'smartphone': return `<g data-prop="smartphone"><rect x="76" y="70" width="12" height="21" rx="2" fill="#15171c"/><rect x="77.5" y="72.5" width="9" height="15" rx="1" fill="${s.glow}"/></g>`;
    case 'sample-case': return `<g data-prop="sample-case"><rect x="3" y="74" width="28" height="20" rx="3" fill="${s.accent}"/><path d="M12 74 V69 H22 V74" stroke="#3e2723" stroke-width="2" fill="none"/><rect x="3" y="80" width="28" height="2" fill="#3e2723"/><rect x="7" y="78" width="3" height="4" fill="#e6c35a"/><rect x="24" y="78" width="3" height="4" fill="#e6c35a"/></g>`;
    default: {
      const never: never = id;
      return never;
    }
  }
}

/** SVG 100x100 do personagem. So constantes do codigo entram no texto (nada vem do usuario). */
export function portraitSvg(id: CharacterId): string {
  const s = AVATARS[id];
  const w = 18 * s.build.width;
  const body = `<path d="M${50 - w} 100 L${50 - w} 78 Q50 62 ${50 + w} 78 L${50 + w} 100Z" fill="${s.top}"/>`;
  const head = `<circle cx="${HEAD.cx}" cy="${HEAD.cy}" r="${HEAD.r}" fill="${s.skin}"/>`;
  const front = s.props.map((p) => propSvg(p, s)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" data-character="${id}">`
    + `<circle cx="50" cy="50" r="50" fill="${s.accent}" opacity="0.28"/>`
    + body + head + hairSvg(s.hairStyle, s.hair, s.skin) + faceSvg() + front + '</svg>';
}

/** data: URL para <img src>. */
export function portraitUrl(id: CharacterId): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(portraitSvg(id))}`;
}
