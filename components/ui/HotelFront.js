// The Pulse Newtown from the street: three floors of five rooms, the door, and the clock tower from the logo. Flat shapes only
// (styles/login.css colours them). The windows answer the sign-in: nine light up one by one on arrival, the other six while
// signing in, all of them when it works, none after a wrong password.

const COLUMNS = [52, 98, 160, 222, 268]; // window centres; the middle bay stands a little forward
const FLOORS = [68, 112, 152]; // window tops: arched, hooded, plain
// Windows are numbered 0 to 14, left to right, top floor first. The nine that are on, in the order they come on.
const ARRIVAL = [11, 3, 5, 13, 7, 1, 8, 10, 4];
const REST = [12, 0, 9, 2, 14, 6]; // and the order the others follow while signing in

const shape = (floor, x, y) =>
  floor === 0
    ? `M${x - 11} ${y + 26}V${y + 11}a11 11 0 0 1 22 0V${y + 26}Z`
    : `M${x - 11} ${y}h22v26h-22Z`;

function Window({ n }) {
  const floor = Math.floor(n / 5);
  const x = COLUMNS[n % 5];
  const y = FLOORS[floor];
  const d = shape(floor, x, y);
  const first = ARRIVAL.indexOf(n);
  return (
    <g>
      {/* The surround: a frame one step out from the glass, an arch on top and a lintel or hood below it. */}
      {floor === 0 && <path className="hf-trim" d={`M${x - 14} ${y + 26}V${y + 11}a14 14 0 0 1 28 0V${y + 26}Z`} />}
      {floor === 1 && <path className="hf-trim" d={`M${x - 15} ${y - 2}L${x} ${y - 9}L${x + 15} ${y - 2}v2h-30Z`} />}
      {floor === 2 && <path className="hf-trim" d={`M${x - 14} ${y - 5}h28v4h-28Z`} />}
      <path className="hf-glass" d={d} />
      <path
        className={`hf-lit ${first >= 0 ? 'hf-on' : 'hf-rest'}`}
        d={d}
        style={{ '--d': `${100 + Math.max(first, 0) * 105}ms`, '--b': `${Math.max(REST.indexOf(n), 0) * 130}ms` }}
      />
      {/* Glazing bars, over the light so a lit window keeps its panes. */}
      <path className="hf-bar" d={`M${x} ${y}v26M${x - 11} ${y + 12}h22`} />
      <path className="hf-sill" d={`M${x - 14} ${y + 26}h28v3h-28Z`} />
    </g>
  );
}

export default function HotelFront({ phase, arriving, className }) {
  return (
    <svg className={`hf ${arriving ? 'hf-arriving' : ''} ${className ?? ''}`} data-phase={phase} viewBox="0 0 320 232" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      {/* Walls: the two wings, then the middle bay in front of them. */}
      <path className="hf-wall" d="M28 60h264v172H28Z" />
      <path className="hf-bay" d="M134 46h52v186h-52Z" />

      {/* Clock tower: shaft, cornice, pointed cap and finial. */}
      <path className="hf-bay" d="M144 22h32v28h-32Z" />
      <path className="hf-sill" d="M140 20h40v4h-40Z" />
      <path className="hf-gold" d="M143 20L160 4l17 16ZM159 0h2v6h-2Z" />
      <circle className="hf-clock" cx="160" cy="35" r="8" />
      <path className="hf-hand" d="M160 30v5h4" />

      {/* Roof line: a parapet and cornice on each wing, a gable over the bay. */}
      <path className="hf-trim" d="M32 52h102v4H32ZM186 52h102v4H186Z" />
      <path className="hf-sill" d="M22 56h112v6H22ZM186 56h112v6H186Z" />
      <path className="hf-sill" d="M130 46h60v5h-60Z" />
      {/* End posts on the parapet. */}
      <path className="hf-sill" d="M30 46h8v10h-8ZM282 46h8v10h-8Z" />

      {/* A thin course between the floors, and a heavier one over the ground storey. */}
      <path className="hf-trim" d="M28 100h264v2H28ZM28 143h264v2H28Z" />
      <path className="hf-sill" d="M24 184h272v5H24Z" />

      {ARRIVAL.concat(REST).map((n) => (
        <Window key={n} n={n} />
      ))}

      {/* Ground storey: two shop-front windows each side, the arched door under its canopy, two lamps and two planters. */}
      <path className="hf-glass" d="M40 198h24v26H40ZM86 198h24v26H86ZM210 198h24v26h-24ZM256 198h24v26h-24Z" />
      <path className="hf-sill" d="M51 198h2v26h-2ZM97 198h2v26h-2ZM221 198h2v26h-2ZM267 198h2v26h-2ZM37 224h30v3H37ZM83 224h30v3H83ZM207 224h30v3h-30ZM253 224h30v3h-30Z" />
      <path className="hf-trim" d="M143 232v-17a17 17 0 0 1 34 0v17Z" />
      {/* The doorway: warm light behind two leaves, which swing open (narrow to their hinges) when the sign-in works. */}
      <path className="hf-door" d="M147 232v-17a13 13 0 0 1 26 0v17Z" />
      <path className="hf-leaf-door hf-left" d="M147 232v-17a13 13 0 0 1 13-13v30Z" />
      <path className="hf-leaf-door hf-right" d="M160 202a13 13 0 0 1 13 13v17h-13Z" />
      <path className="hf-bar hf-split" d="M160 202v30" />
      <path className="hf-gold" d="M137 191h46l5 7h-56Z" />
      <path className="hf-gold" d="M125 202l3-3 3 3v9h-6ZM189 202l3-3 3 3v9h-6Z" />
      <path className="hf-leaf" d="M121 224a7 8 0 0 1 14 0ZM185 224a7 8 0 0 1 14 0Z" />
      <path className="hf-sill" d="M122 224h12l-2 8h-8ZM186 224h12l-2 8h-8Z" />
      <path className="hf-sill" d="M12 229h107v3H12ZM201 229h107v3H201Z" />
    </svg>
  );
}
