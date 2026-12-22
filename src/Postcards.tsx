// Original, self-contained gallery illustration. No sample photos are imported.
export function Postcards(){
  return <div className="pf-deck" aria-hidden="true">
    <div className="pf-card pf-aurora">
      <svg viewBox="0 0 160 184" fill="none">
        <defs>
          <linearGradient id="north" x2="0.7" y2="1">
            <stop stopColor="#041644"/><stop offset=".48" stopColor="#317ada"/><stop offset=".78" stopColor="#5befed"/><stop offset="1" stopColor="#273f8c"/>
          </linearGradient>
          <linearGradient id="aqua" x2="0.3" y2="1"><stop stopColor="#32fff0" stopOpacity="0"/><stop offset="1" stopColor="#89ffe5"/></linearGradient>
        </defs>
        <rect width="160" height="184" fill="url(#north)"/>
        <path d="M-5 4H160V65Q98 109 57 73T-5 102Z" fill="url(#aqua)" opacity=".84"/>
        <path d="M-2 0H120L102 45Q60 90 45 67T-2 89Z" fill="url(#aqua)" opacity=".75"/>
        <g fill="#eaffff">
          <circle cx="23" cy="33" r="1.3"/><circle cx="42" cy="21" r="1"/><circle cx="16" cy="43" r=".7"/>
          <path d="M53 28A12 12 0 1 1 37 41A13 13 0 0 0 53 28"/>
        </g>
        <path d="M0 121L17 102L25 106L47 77L77 112L98 94L160 123V184H0Z" fill="#115593"/>
        <path d="M5 118L17 102L25 106L47 77L37 103L33 100L19 121L18 112Z" fill="#b9f4ff"/>
        <path d="M0 133L40 117L70 128L160 91V184H0Z" fill="#0b366e"/>
        <path d="M0 143Q40 144 96 128L160 184H0Z" fill="#091e49"/>
      </svg>
    </div>
    <div className="pf-card pf-bloom">
      <svg viewBox="0 0 160 184" fill="none">
        <defs>
          <linearGradient id="rose" x2=".28" y2="1"><stop stopColor="#935cff"/><stop offset="1" stopColor="#421158"/></linearGradient>
          <linearGradient id="petal" x2=".2" y2="1"><stop stopColor="#ffdeea"/><stop offset=".48" stopColor="#ff6cae"/><stop offset="1" stopColor="#9b1257"/></linearGradient>
        </defs>
        <rect width="160" height="184" fill="url(#rose)"/>
        {[0,1].map(layer=><g key={layer} transform={layer?'translate(92 107) rotate(16) scale(.66)':'translate(92 107)'}>
          {Array.from({length:11},(_,i)=><path key={i} d="M0 0C-48 -60 -26 -92 -4 -89Q29 -93 20 -48Q17 -22 0 0" transform={'rotate('+i*360/11+')'} fill="url(#petal)" stroke="#ffdef455"/>)}
        </g>)}
        <circle cx="92" cy="107" r="19" fill="#ffb63f"/>
      </svg>
    </div>
    <div className="pf-card pf-dusk">
      <svg viewBox="0 0 160 184" fill="none">
        <defs>
          <linearGradient id="dusk" x2=".12" y2="1">
            <stop stopColor="#3237aa"/><stop offset=".27" stopColor="#a768e4"/><stop offset=".45" stopColor="#fa859b"/>
            <stop offset=".62" stopColor="#ffcc78"/><stop offset="1" stopColor="#e45588"/>
          </linearGradient>
          <linearGradient id="lake" x2="0" y2="1"><stop stopColor="#ffcca0"/><stop offset=".25" stopColor="#ff87a2"/><stop offset=".65" stopColor="#7757ba"/><stop offset="1" stopColor="#18215b"/></linearGradient>
          <radialGradient id="glow"><stop stopColor="#fff392"/><stop offset="1" stopColor="#ffb652" stopOpacity="0"/></radialGradient>
          <path id="fir" d="M0 0L-4 12L-2 11L-6 20L-3 18L-8 26L-4 25L-9 33H9L4 25L8 26L3 18L6 20L2 11L4 12Z"/>
        </defs>
        <rect width="160" height="184" fill="url(#dusk)"/>
        <circle cx="94" cy="84" r="44" fill="url(#glow)"/>
        <circle cx="94" cy="84" r="17" fill="#fff5c3"/>
        <path d="M-5 57L36 56L48 54L81 54L54 56L64 57L26 58ZM116 65L160 61V64L146 63L125 66Z" fill="#ffe4ce" opacity=".51"/>
        <path d="M0 80L20 77L30 86L39 84L60 99L77 93L91 101L110 94L125 82L140 85L160 72V127H0Z" fill="#ba5687"/>
        <path d="M0 68L23 92L41 95L54 106L83 116L91 109L110 105L147 81L162 86V128H0Z" fill="#69347f"/>
        <path d="M0 92L37 108L64 112L80 119L105 111L126 109L160 92V136H0Z" fill="#422c79"/>
        <path d="M0 118H160V184H0Z" fill="url(#lake)"/>
        <path d="M86 119H101L95 122H106L89 124H98L81 126L90 122H83ZM83 129H98L103 131L77 132L95 130ZM87 134H103L91 136H81ZM80 140H100L85 141Z" fill="#ffebad"/>
        <path d="M2 126H51M109 129H156M47 135H72M82 146H113M59 155H124" stroke="#fff1d2" strokeOpacity=".55" strokeWidth=".7"/>
        <g fill="#151845">
          <path d="M0 96L23 114L44 124L68 129L0 132ZM160 105L144 113L129 126L107 132L160 130ZM0 141Q54 144 74 168L113 158L160 138V184H0Z"/>
          {Array.from({length:18},(_,i)=><use key={i} href="#fir" transform={'translate('+(i<10?i*5:160-(i-10)*5)+' '+(i<10?126:128)+') scale('+(1.6-(i%10)*.128+(i%3)*.14)+') translate(0 -32)'}/>)}
        </g>
        <g fill="#fff6e2"><circle cx="30" cy="24" r="1.2"/><circle cx="81" cy="17" r=".75"/><circle cx="118" cy="34" r=".85"/><circle cx="137" cy="21" r="1.05"/><circle cx="17" cy="49" r=".75"/></g>
        <path d="M55 39Q60 34 65 39Q70 32 76 35M38 43Q42 40 46 43Q49 38 53 40" stroke="#402662" strokeWidth="1.4" strokeLinecap="round"/>
      </svg>
    </div>
    <span><img src="./stars.svg" alt=""/></span>
  </div>
}
