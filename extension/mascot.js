// KIKO mascot: a small rigged SVG character. Classic script (content script, popup, motion lab).
//   KikoMascot.svg(state, size, { face, static })  -> SVG string
//   KikoMascot.states -> ['idle','hello','happy','curious','scanning','worried','panic','no','tip','speaking','celebrating']
//   KikoMascot.expressions is kept as an alias for older callers.
//
// Rig (each animated part is its own group, so CSS transforms never fight SVG attributes):
//   .k-root > .k-body (.k-armL .k-armR) + .k-head (.k-eyes, brows, mouth) + .k-props
// Motion principles: anticipation -> action -> overshoot -> settle. Eyes act (look, widen, blink).
(function (root) {
  const INK = '#14213d', BLUE = '#2f6bff', EDGE = '#c9d6f5', SHIELD = '#4f8bff', MOUTH = '#7a1f2b';

  const CSS = `
  .k-root,.k-body,.k-head,.k-eyes,.k-armL,.k-armR,.k-prop,.k-eye,.k-mouth,.k-shadow,.k-ear{transform-box:view-box}
  /* always-on life: breathing, blinking, ears */
  .k-body{transform-origin:60px 112px;animation:kBreathe 3.4s ease-in-out infinite}
  .k-head{transform-origin:60px 82px;animation:kBob 3.4s ease-in-out infinite}
  .k-eye{animation:kBlink 4.2s infinite}
  .k-eye.r{animation-delay:.02s}
  .k-ear{animation:kEar 7s ease-in-out infinite}
  @keyframes kBreathe{50%{transform:scale(1.02,.975)}}
  @keyframes kBob{50%{transform:translateY(1.6px)}}
  @keyframes kBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
  @keyframes kEar{0%,86%,100%{transform:rotate(0)}91%{transform:rotate(-7deg)}95%{transform:rotate(3deg)}}

  /* idle: now and then glance around and wave */
  .k-idle .k-eyes{animation:kGlance 9s ease-in-out infinite}
  .k-idle .k-armR{transform-origin:84px 90px;animation:kWaveIdle 13s ease-in-out infinite}
  @keyframes kGlance{0%,40%,100%{transform:translate(0,0)}46%,54%{transform:translate(-4px,0)}60%,68%{transform:translate(4px,-1px)}74%{transform:translate(0,0)}}
  @keyframes kWaveIdle{0%,90%,100%{transform:rotate(0)}93%{transform:rotate(-125deg)}95%{transform:rotate(-95deg)}97%{transform:rotate(-125deg)}99%{transform:rotate(-100deg)}}

  /* hello: drop in, squash & stretch landing, wave */
  .k-hello .k-root{transform-origin:60px 112px;animation:kHello 1.1s cubic-bezier(.3,1.4,.5,1) both}
  .k-hello .k-armR{transform-origin:84px 90px;animation:kWave .5s .75s ease-in-out 4 alternate both}
  @keyframes kHello{0%{transform:translateY(-70px) scale(.8,1.25);opacity:0}30%{opacity:1}52%{transform:translateY(0) scale(1.22,.76)}68%{transform:translateY(-14px) scale(.92,1.1)}84%{transform:translateY(0) scale(1.06,.94)}100%{transform:none}}
  @keyframes kWave{0%{transform:rotate(-105deg)}100%{transform:rotate(-140deg)}}

  /* happy */
  .k-happy .k-root{transform-origin:60px 112px;animation:kBounce 1.6s ease-in-out infinite}
  @keyframes kBounce{0%,100%{transform:none}25%{transform:translateY(-5px) scale(.98,1.03)}50%{transform:scale(1.03,.97)}}

  /* curious: tilt, look at the thing, ? bobs */
  .k-curious .k-head{animation:kTilt 3.4s ease-in-out infinite}
  .k-curious .k-eyes{animation:kLookUp 3s ease-in-out infinite}
  .k-curious .k-q{transform-origin:94px 20px;animation:kQ 1.6s ease-in-out infinite}
  @keyframes kTilt{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(-4deg) translateY(1px)}}
  @keyframes kLookUp{0%,100%{transform:translate(3px,-2px)}50%{transform:translate(5px,-3px)}}
  @keyframes kQ{0%,100%{transform:translateY(0) rotate(0) scale(1)}50%{transform:translateY(-5px) rotate(10deg) scale(1.1)}}

  /* scanning: eyes dart, magnifier sweeps, body leans in */
  .k-scanning .k-body{animation:kLean 2.4s ease-in-out infinite}
  .k-scanning .k-eyes{animation:kDart 2.4s ease-in-out infinite}
  .k-scanning .k-head{animation:kScanHead 2.4s ease-in-out infinite}
  .k-scanning .k-lens{transform-origin:84px 74px;animation:kSweep 2.4s ease-in-out infinite}
  .k-scanning .k-dot{animation:kDots 1.2s infinite}
  .k-scanning .k-dot:nth-child(2){animation-delay:.2s}.k-scanning .k-dot:nth-child(3){animation-delay:.4s}
  @keyframes kLean{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
  @keyframes kDart{0%{transform:translate(-5px,0)}20%{transform:translate(-5px,0)}30%{transform:translate(5px,-1px)}55%{transform:translate(5px,-1px)}65%{transform:translate(0,3px)}85%{transform:translate(-3px,3px)}100%{transform:translate(-5px,0)}}
  @keyframes kScanHead{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
  @keyframes kSweep{0%,100%{transform:translate(-22px,4px) rotate(-12deg)}50%{transform:translate(10px,-2px) rotate(12deg)}}
  @keyframes kDots{0%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}

  /* worried: shiver, lowered gaze, slow sweat */
  .k-worried .k-head{animation:kShiver 2.6s ease-in-out infinite}
  .k-worried .k-eyes{transform:translateY(2px)}
  @keyframes kShiver{0%,100%{transform:rotate(0)}10%{transform:translateX(-1.2px)}20%{transform:translateX(1.2px)}30%{transform:translateX(-1px)}40%{transform:translateX(0)}}
  .k-sweat{animation:kSweat 1.8s ease-in infinite}.k-sweat.b{animation-delay:.7s}.k-sweat.c{animation-delay:1.2s}
  @keyframes kSweat{0%{opacity:0;transform:translateY(-3px) scale(.6)}25%{opacity:1;transform:translateY(0) scale(1)}100%{opacity:0;transform:translateY(12px) scale(.7)}}

  /* panic: gasp (jump back), then trembling bursts with flailing arms */
  .k-panic .k-root{transform-origin:60px 112px;animation:kGasp .6s cubic-bezier(.3,1.5,.5,1) both}
  .k-panic .k-head{animation:kTremble 3s ease-in-out infinite}
  .k-panic .k-armL{transform-origin:36px 90px;animation:kFlailL 3s ease-in-out infinite}
  .k-panic .k-armR{transform-origin:84px 90px;animation:kFlailR 3s ease-in-out infinite}
  .k-panic .k-bang{transform-origin:90px 18px;animation:kBang .5s ease-in-out infinite alternate}
  @keyframes kGasp{0%{transform:scale(1)}22%{transform:scale(1.18,.84)}55%{transform:translateY(-16px) scale(.9,1.14)}78%{transform:translateY(0) scale(1.08,.92)}100%{transform:none}}
  @keyframes kTremble{0%,50%,100%{transform:none}4%{transform:translate(-1.5px,0) rotate(-3deg)}8%{transform:translate(1.5px,0) rotate(3deg)}12%{transform:translate(-1.5px,0) rotate(-3deg)}16%{transform:translate(1.5px,0) rotate(3deg)}20%{transform:translate(-1px,0) rotate(-2deg)}24%{transform:translate(1px,0) rotate(2deg)}30%{transform:none}}
  @keyframes kFlailL{0%,50%,100%{transform:rotate(0)}6%{transform:rotate(-16deg)}12%{transform:rotate(12deg)}18%{transform:rotate(-14deg)}24%{transform:rotate(8deg)}32%{transform:rotate(0)}}
  @keyframes kFlailR{0%,50%,100%{transform:rotate(0)}6%{transform:rotate(16deg)}12%{transform:rotate(-12deg)}18%{transform:rotate(14deg)}24%{transform:rotate(-8deg)}32%{transform:rotate(0)}}
  @keyframes kBang{to{transform:scale(1.25) rotate(6deg);fill:#ff4d4f}}

  /* no: firm head shake, stop-hand held up */
  .k-no .k-head{animation:kNo 2.8s ease-in-out infinite}
  .k-no .k-armR{transform-origin:84px 90px;animation:kStop 2.8s ease-in-out infinite}
  @keyframes kNo{0%,60%,100%{transform:rotate(0)}8%{transform:rotate(-11deg)}20%{transform:rotate(11deg)}32%{transform:rotate(-9deg)}44%{transform:rotate(8deg)}54%{transform:rotate(0)}}
  @keyframes kStop{0%,100%{transform:rotate(0)}12%,70%{transform:rotate(-8deg)}20%{transform:rotate(4deg)}28%{transform:rotate(-8deg)}}

  /* tip: lightbulb pops on, KIKO looks up then nods */
  .k-tip .k-eyes{animation:kLookBulb 3.2s ease-in-out infinite}
  .k-tip .k-head{animation:kNod 3.2s ease-in-out infinite}
  .k-tip .k-bulb{transform-origin:92px 30px;animation:kBulb .7s .15s cubic-bezier(.3,1.6,.5,1) both}
  .k-tip .k-ray{transform-origin:92px 24px;animation:kRay 1.4s ease-in-out infinite}
  @keyframes kLookBulb{0%{transform:translate(0,0)}18%,45%{transform:translate(4px,-3px)}60%,100%{transform:translate(0,0)}}
  @keyframes kNod{0%,50%,100%{transform:none}58%{transform:translateY(3px) rotate(2deg)}68%{transform:translateY(-1px)}78%{transform:translateY(3px) rotate(2deg)}88%{transform:none}}
  @keyframes kBulb{0%{transform:scale(0) rotate(-30deg);opacity:0}60%{transform:scale(1.35) rotate(8deg);opacity:1}100%{transform:scale(1) rotate(0)}}
  @keyframes kRay{0%,100%{opacity:.25;transform:scale(.9)}50%{opacity:1;transform:scale(1.15)}}

  /* speaking: mouth chatter + tiny nods */
  .k-speaking .k-mouth{transform-origin:60px 66px;animation:kTalk .34s ease-in-out infinite alternate}
  .k-speaking .k-head{animation:kTalkNod 1.6s ease-in-out infinite}
  @keyframes kTalk{0%{transform:scale(.8,.35)}100%{transform:scale(1.25,1.4)}}
  @keyframes kTalkNod{0%,100%{transform:none}30%{transform:translateY(1.5px) rotate(-1.5deg)}60%{transform:translateY(-.5px) rotate(1deg)}}

  /* celebrating: crouch, jump, land, confetti burst */
  .k-celebrating .k-root{transform-origin:60px 112px;animation:kJump 1.5s cubic-bezier(.3,1.2,.5,1) infinite}
  .k-celebrating .k-armL{transform-origin:36px 90px;animation:kCheerL .75s ease-in-out infinite alternate}
  .k-celebrating .k-armR{transform-origin:84px 90px;animation:kCheerR .75s ease-in-out infinite alternate}
  .k-conf{animation:kConf 1.5s ease-out infinite;transform-origin:60px 40px}
  .k-covering .k-cover{animation:kCoverUp .55s cubic-bezier(.3,1.5,.5,1) both}
  .k-covering .k-head{transform-origin:60px 82px;animation:kShy 1.8s .6s ease-in-out infinite}
  .k-covering .k-peek{animation:kPeek 3.2s 1.2s ease-in-out infinite;opacity:0}
  @keyframes kCoverUp{0%{opacity:0;transform:translateY(34px) scale(.8)}100%{opacity:1;transform:none}}
  @keyframes kShy{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
  @keyframes kPeek{0%,70%,100%{opacity:0}78%,92%{opacity:1}}
  @keyframes kJump{0%{transform:none}12%{transform:scale(1.12,.84)}34%{transform:translateY(-26px) scale(.92,1.14)}56%{transform:translateY(0) scale(1.12,.86)}70%{transform:translateY(-6px) scale(.98,1.03)}82%,100%{transform:none}}
  @keyframes kCheerL{to{transform:rotate(14deg)}}@keyframes kCheerR{to{transform:rotate(-14deg)}}
  @keyframes kConf{0%{transform:translate(0,30px) scale(.3);opacity:0}15%{opacity:1}70%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) rotate(var(--r)) scale(1);opacity:0}}

  @media (prefers-reduced-motion:reduce){.k *{animation:none!important}}
  `;

  // parts
  const eyeEl = (x, rx = 5, ry = 7, cls = '') => `<ellipse class="k-eye ${cls}" style="transform-origin:${x}px 50px" cx="${x}" cy="50" rx="${rx}" ry="${ry}" fill="${INK}"/>`;
  const eyes = (rx, ry, rx2, ry2) => `<g class="k-eyes">${eyeEl(46, rx, ry)}${eyeEl(74, rx2 || rx, ry2 || ry, 'r')}<path d="M52 50 H68" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></g>`;
  const arc = (x, up) => `<path d="M${x - 6} ${up ? 53 : 48} Q${x} ${up ? 44 : 57} ${x + 6} ${up ? 53 : 48}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`;
  const brow = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  const mouth = (d, fill = 'none', cls = '') => `<path class="k-mouth ${cls}" d="${d}" fill="${fill}" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  const chevrons = `<g class="k-eyes"><path d="M38 43 L54 50 L38 57" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M82 43 L66 50 L82 57" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  const drop = (x, y, c = '') => `<path class="k-sweat ${c}" d="M${x} ${y} q4 6 0 9 q-4 -3 0 -9z" fill="#6cb6ff"/>`;
  const text = (cls, x, y, t, size, fill) => `<text class="${cls}" x="${x}" y="${y}" font-size="${size}" font-weight="800" fill="${fill}" font-family="system-ui,sans-serif">${t}</text>`;

  // Face (inside the head group) and props (outside, so the head's tilt never moves them) per state.
  const FACE = {
    idle: () => eyes(5, 7),
    hello: () => `<g class="k-eyes">${arc(46, true)}${arc(74, true)}</g>${mouth('M54 61 Q60 68 66 61')}`,
    happy: () => `<g class="k-eyes">${arc(46, true)}${arc(74, true)}</g>${mouth('M54 62 Q60 68 66 62')}`,
    curious: () => eyes(5, 8, 4, 6) + brow(66, 38, 82, 36),
    scanning: () => eyes(5, 6.5) + brow(38, 39, 54, 40) + brow(66, 40, 82, 39),
    worried: () => eyes(5, 7) + brow(38, 40, 52, 36) + brow(82, 40, 68, 36) + mouth('M52 66 Q56 62 60 66 Q64 70 68 66'),
    panic: () => chevrons + `<ellipse class="k-mouth" cx="60" cy="67" rx="6" ry="5" fill="${MOUTH}" stroke="${INK}" stroke-width="2"/>`,
    no: () => eyes(5, 6) + brow(36, 36, 54, 42) + brow(84, 36, 66, 42) + mouth('M52 66 H68'),
    tip: () => eyes(5, 7) + mouth('M55 63 Q60 67 65 63'),
    speaking: () => eyes(5, 7) + `<ellipse class="k-mouth" cx="60" cy="66" rx="5" ry="3.5" fill="${MOUTH}" stroke="${INK}" stroke-width="2"/>`,
    celebrating: () => `<g class="k-eyes">${arc(46, true)}${arc(74, true)}</g>` + mouth('M52 60 Q60 72 68 60 Z', MOUTH),
    covering: () => `<ellipse cx="34" cy="62" rx="6" ry="3.2" fill="#ffb3c1" opacity=".85"/><ellipse cx="86" cy="62" rx="6" ry="3.2" fill="#ffb3c1" opacity=".85"/>` + mouth('M53 65 Q60 71 67 65')
  };
  const CONF = [[-46, -34, 40, '#f79009'], [44, -40, -30, '#d92d20'], [-30, -52, 80, '#12b76a'], [32, -54, -60, BLUE], [-56, -14, 20, '#d92d20'], [54, -16, 50, '#f79009'], [0, -62, 15, '#12b76a'], [-14, -44, -45, BLUE]];
  // Hands over the eyes (forearms from the shoulders). The right hand leaves a gap and one eye peeks through.
  const hand = (cx, cy) => `<ellipse cx="${cx}" cy="${cy}" rx="12" ry="9.5" fill="#fff" stroke="${EDGE}" stroke-width="2"/>`;
  const forearm = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${EDGE}" stroke-width="15" stroke-linecap="round"/><path d="M${x1} ${y1} L${x2} ${y2}" stroke="#fff" stroke-width="11" stroke-linecap="round"/>`;
  const PROPS = {
    covering: () => `<g class="k-cover k-prop">${forearm(38, 92, 45, 62)}${forearm(82, 92, 75, 62)}${hand(46, 51)}<g class="k-handR">${hand(74, 51)}<path d="M66 48 L82 48 M67 55 L81 55" stroke="${EDGE}" stroke-width="1.6" stroke-linecap="round"/><ellipse class="k-peek" cx="74" cy="51.5" rx="6.5" ry="2.6" fill="${INK}"/><circle class="k-peek" cx="76" cy="51" r="1.1" fill="#fff"/></g></g>`,
    curious: () => text('k-q k-prop', 90, 24, '?', 22, BLUE),
    scanning: () => `<g class="k-prop k-lens"><circle cx="84" cy="74" r="13" fill="#eaf3ff" fill-opacity=".55" stroke="${BLUE}" stroke-width="4"/><path d="M93 84 L104 96" stroke="${BLUE}" stroke-width="5" stroke-linecap="round"/><path d="M77 70 Q80 66 85 66" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></g>
      <g><circle class="k-dot" cx="52" cy="10" r="2.6" fill="${BLUE}"/><circle class="k-dot" cx="60" cy="10" r="2.6" fill="${BLUE}"/><circle class="k-dot" cx="68" cy="10" r="2.6" fill="${BLUE}"/></g>`,
    worried: () => drop(90, 34) + drop(28, 40, 'b'),
    panic: () => drop(22, 30) + drop(98, 28, 'b') + drop(102, 46, 'c') + text('k-bang k-prop', 86, 22, '!!', 20, '#d92d20'),
    tip: () => `<g class="k-prop k-bulb"><g class="k-ray" stroke="#f79009" stroke-width="2.4" stroke-linecap="round"><path d="M92 10 V4"/><path d="M104 16 L109 11"/><path d="M80 16 L75 11"/><path d="M108 28 H114"/></g>
      <circle cx="92" cy="28" r="9" fill="#ffd54a" stroke="#f79009" stroke-width="2"/><rect x="87" y="37" width="10" height="6" rx="2" fill="#c9d6f5" stroke="#9fb0d9" stroke-width="1.5"/><path d="M89 27 Q92 23 95 27" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>`,
    celebrating: () => CONF.map(([dx, dy, r, c], i) => `<rect class="k-conf k-prop" style="--dx:${dx}px;--dy:${dy}px;--r:${r * 4}deg;animation-delay:${(i % 4) * 0.05}s" x="58" y="38" width="${i % 2 ? 5 : 4}" height="${i % 2 ? 4 : 7}" rx="1" fill="${c}"/>`).join('')
  };
  // Static fallbacks (toolbar PNGs / reduced motion): props drawn without animation classes are fine since CSS is omitted.

  // Arm poses: [cx, cy, rotation] for left/right. Shoulders are at (36,90) and (84,90).
  const POSE = {
    down: [[30, 100, 10], [90, 100, -10]],
    up: [[22, 86, -35], [98, 86, 35]],
    stop: [[30, 100, 10], [100, 76, 15]],
    point: [[30, 100, 10], [94, 78, 25]],
    look: [[30, 100, 10], [96, 82, 30]],
    none: [null, null]
  };
  const ARMS = { idle: 'down', hello: 'down', happy: 'down', curious: 'down', scanning: 'look', worried: 'down', panic: 'up', no: 'stop', tip: 'point', speaking: 'down', celebrating: 'up', covering: 'none' };

  function body(state) {
    const [l, r] = POSE[ARMS[state] || 'down'];
    const arm = (side, [cx, cy, rot], px) => `<g class="k-arm${side}" style="transform-origin:${px}px 90px"><ellipse cx="${cx}" cy="${cy}" rx="7" ry="${ARMS[state] === 'down' || side === 'L' && ARMS[state] !== 'up' ? 12 : 11}" transform="rotate(${rot} ${cx} ${cy})" fill="#fff" stroke="${EDGE}" stroke-width="2"/></g>`;
    return `<g class="k-body" style="transform-origin:60px 112px">
      <g class="k-shadow"><ellipse cx="60" cy="113" rx="26" ry="4" fill="#dde6fb"/></g>
      <path d="M36 92 Q36 80 60 80 Q84 80 84 92 L84 108 Q84 113 78 113 H42 Q36 113 36 108 Z" fill="#fff" stroke="${EDGE}" stroke-width="2"/>
      ${l ? arm('L', l, 36) + arm('R', r, 84) : ''}
      <path d="M60 88 l9 3 v7 q0 6 -9 9 q-9 -3 -9 -9 v-7z" fill="${SHIELD}"/>
      <path d="M56 98 l3 3 l6 -7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`;
  }
  function head(state) {
    return `<g class="k-head" style="transform-origin:60px 82px">
      <ellipse class="k-ear" style="transform-origin:21px 52px" cx="21" cy="52" rx="7" ry="13" fill="${BLUE}"/><ellipse class="k-ear" style="transform-origin:99px 52px" cx="99" cy="52" rx="7" ry="13" fill="${BLUE}"/>
      <ellipse cx="60" cy="50" rx="39" ry="34" fill="#fff" stroke="${EDGE}" stroke-width="2"/>
      <ellipse cx="42" cy="32" rx="9" ry="4" fill="#eef3ff" transform="rotate(-25 42 32)"/>
      ${(FACE[state] || FACE.idle)()}
    </g>`;
  }

  function svg(state, size, opts) {
    const st = FACE[state] ? state : 'idle';
    const o = opts || {};
    const vb = o.face ? '8 8 104 84' : '-6 -4 132 124';
    const w = size || 96, hgt = o.face ? Math.round(w * 84 / 104) : Math.round(w * 124 / 132);
    const style = o.static ? '' : `<style>${CSS}</style>`;
    const props = (PROPS[st] || (() => ''))();
    return `<svg xmlns="http://www.w3.org/2000/svg" class="k k-${st}" viewBox="${vb}" width="${w}" height="${hgt}" role="img" aria-label="KIKO, ${st}" overflow="visible">${style}<g class="k-root">${o.face ? '' : body(st)}${head(st)}${props}</g></svg>`;
  }

  const states = Object.keys(FACE);
  root.KikoMascot = { svg, states, expressions: states };
})(typeof globalThis !== 'undefined' ? globalThis : window);
