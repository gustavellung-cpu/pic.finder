// Local illustration for the empty Android library. No remote or sample images.
const sky = Array.from({length: 100}, (_, i) => ({
  x: (i * 1597 + i * i * 27 + 45) % 760, y: (i * 613 + i * i * 61 + 42) % 230,
  radius: i % 11 ? 0.6 + (i % 5) * .14 : 1.65,
}));
const pine = (x: number, y: number, h: number) => {
  const size = (n: number) => (h * n).toFixed(1);
  return 'M' + x + ' ' + y + 'l-' + size(.20) + ' 0 ' + size(.11) + ' -' + size(.27) +
    ' -' + size(.06) + ' 0 ' + size(.10) + ' -' + size(.27) + ' -' + size(.05) + ' 0 ' + size(.1) + ' -' + size(.46) +
    ' ' + size(.1) + ' ' + size(.46) + ' -' + size(.05) + ' 0 ' + size(.10) + ' ' + size(.27) + ' -' + size(.06) + ' 0 ' +
    size(.11) + ' ' + size(.27) + 'Z';
};
const trees = Array.from({length: 82}, (_, i) => {
  const x = i < 53 ? i * 5 - 16 : 628 + (i - 53) * 5;
  const edge = Math.max(0, Math.abs(x - 414) - 145);
  return pine(x, Math.round(284 - edge * .116), (12 + edge * .28) * (.4 + (i * 53 % 30) / 36));
}).join('');
const ripples = Array.from({length: 54}, (_, i) => {
  const x = (i * 283 + 47) % 720;
  return 'M' + x + ' ' + (287 + i * 13 % 76) + 'h' + (i * 71 % 93 + 16);
}).join('');
const focus = 'M45 79V58Q45 44 59 44H81 M679 44H701Q715 44 715 58V79 M45 285V306Q45 320 59 320H81 M679 320H701Q715 320 715 306V285';

export function AuroraPhoto() {
  return <div className="pf-night" aria-hidden="true">
    <svg viewBox="0 0 760 376" fill="none" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="nt-sky" x2="0" y2="1">
          <stop stopColor="#0b1337"/><stop offset=".4" stopColor="#363d99"/>
          <stop offset=".64" stopColor="#aa76de"/><stop offset="1" stopColor="#ffb28e"/>
        </linearGradient>
        <linearGradient id="nt-water" x2="0" y2="1">
          <stop stopColor="#a783e4"/><stop offset=".25" stopColor="#6057b4"/><stop offset=".68" stopColor="#2b377f"/><stop offset="1" stopColor="#101b42"/>
        </linearGradient>
        <linearGradient id="nt-glow" x1="0" y1=".5" x2="1" y2=".14">
          <stop stopColor="#5c70ff" stopOpacity="0"/><stop offset=".45" stopColor="#79daff"/>
          <stop offset=".62" stopColor="#cfa9ff"/><stop offset=".85" stopColor="#ac69ff"/><stop offset="1" stopColor="#8861ff" stopOpacity="0"/>
        </linearGradient>
        <linearGradient id="nt-snow" x2=".28" y2="1">
          <stop stopColor="#fff5ee"/><stop offset=".4" stopColor="#c4b8ff"/><stop offset="1" stopColor="#6672ed" stopOpacity=".4"/>
        </linearGradient>
        <radialGradient id="nt-sun">
          <stop stopColor="#fff6f5"/><stop offset=".22" stopColor="#f8cbe9" stopOpacity=".65"/>
          <stop offset=".68" stopColor="#ffb4e1" stopOpacity=".22"/><stop offset="1" stopColor="#fabdff" stopOpacity="0"/>
        </radialGradient>
        <filter id="nt-blur" x="-35%" y="-90%" width="170%" height="290%"><feGaussianBlur stdDeviation="17"/></filter>
        <path id="nt-ridge" d="M0 207L64 169L118 191L162 154L187 166L212 145L253 120L277 144L290 143L333 178L369 194L408 224L460 183L497 188L516 167L536 162L590 102L612 125L625 127L657 161L690 175L722 164L760 184V291H0Z"/>
        <path id="nt-twinkle" d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12Z"/>
      </defs>
      <rect width="760" height="376" fill="url(#nt-sky)"/>
      <g className="pf-curtain">
        <path d="M-25 10Q103 20 191 86T391 98Q471 34 600 18T800-12" stroke="url(#nt-glow)" strokeWidth="73" opacity=".58" filter="url(#nt-blur)"/>
        <path d="M-26 83Q176 162 288 105Q414 30 463 47Q522 65 583 40L756-23" stroke="url(#nt-glow)" strokeWidth="32" opacity=".86" filter="url(#nt-blur)"/>
        <path d="M-26 85Q151 164 289 104T485 61Q586 81 755-32" stroke="url(#nt-glow)" strokeWidth="1.5" opacity=".44"/>
      </g>
      <g fill="#fff">{sky.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.radius} opacity={.45 + .1 * (i % 6)}/>)}</g>
      <circle cx="395" cy="142" r="115" fill="url(#nt-sun)"/>
      <circle cx="395" cy="142" r="30" fill="#fff5fa"/>
      <g className="pf-night-stars" fill="#fff">
        <use href="#nt-twinkle" transform="translate(152 77) scale(.8)"/>
        <use href="#nt-twinkle" transform="translate(324 51) scale(.55)"/>
        <use href="#nt-twinkle" transform="translate(661 108) scale(.7)"/>
      </g>
      <path d="M0 231L145 188L261 232L324 181L370 213L438 179L467 202L539 182L765 246V287H0" fill="#876dbb"/>
      <use href="#nt-ridge" fill="#42478f"/>
      <path d="M119 191L162 154L187 166L212 145L253 120L277 144L290 143L333 178L369 194L408 224L301 176L285 167L290 187L268 164L265 186L249 142L219 180L233 146L203 181L189 177L167 167L174 183L159 171Z
        M457 187L496 188L516 167L536 162L590 102L612 125L625 127L657 161L688 176L622 143L611 151L612 132L592 121L585 167L578 151L529 204L548 171L522 186L518 176L499 196Z" fill="url(#nt-snow)"/>
      <path d="M0 175L109 216L177 191L204 203L245 181L300 208L317 207L351 226L412 250L469 229L511 211L531 215L560 197L590 188L650 209L704 161L760 149V290H0" fill="#313776"/>
      <path d="M0 274V193L98 210L218 244L254 242L346 271L388 282L467 261L528 257L560 238L642 228L692 209L760 200V288H0Z" fill="#18285d"/>
      <rect y="280" width="760" height="96" fill="url(#nt-water)"/>
      <path d="M394 280L355 373H437L400 280Z" opacity=".26" fill="#ffbfe0" filter="url(#nt-blur)"/>
      <path d={ripples} stroke="#b8cdff" opacity=".33" strokeWidth="1.6" strokeLinecap="round"/>
      <path d="M375 283H417M385 288H410M365 296H408M388 302H424M375 312H420M352 318H387M370 330H408M395 338H431M356 344H401" stroke="#ffe0ef" strokeWidth="2" opacity=".8" strokeLinecap="round"/>
      <g fill="#0b1742"><path d={trees}/><path d="M0 244L121 257L241 278L286 283L270 292L178 300L155 312L109 321L0 342ZM760 236L615 275L533 282L488 283L553 290L632 300L658 316L760 354Z"/></g>
      <g transform="translate(558 248)">
        <path d="M0 16L20 0L42 15V37H0Z" fill="#382756"/>
        <path d="M19 0H55L78 15V37H42V16Z" fill="#241845"/>
        <path d="M-4 17L20-3H56L82 17H40L20 2L0 19Z" fill="#bcb8fd"/>
        <path d="M7 19H17V30H7ZM23 19H33V30H23ZM48 19H59V30H48ZM65 19H73V30H65Z" fill="#ffd491"/>
        <ellipse cx="35" cy="24" rx="50" ry="33" fill="url(#nt-sun)" opacity=".42"/>
        <path d="M-5 41H48M20 45H66M34 50H74M5 53H29M45 57H75" stroke="#ffc98e" strokeWidth="2.5" opacity=".68"/>
      </g>
      <path d="M0 307L48 303L142 332L240 365L306 376H0ZM760 295L690 307L637 347L531 376H760Z" fill="#091130"/>
      <path d={focus} stroke="#eff4ff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  </div>;
}
