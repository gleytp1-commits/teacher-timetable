export function Campus() {
  return (
    <svg viewBox="0 0 560 220" aria-hidden="true" className="campus-art">
      <circle cx="413" cy="98" r="82" fill="#ffb17e"/>
      <path fill="#fff6dc" d="M61 82h131a29 29 0 0 0-35-16 37 37 0 0 0-68 3A24 24 0 0 0 61 82M453 62h108V40a30 30 0 0 0-28 3 32 32 0 0 0-55 9 23 23 0 0 0-25 10"/>
      <path fill="#bfafd8" d="M0 220Q156 85 247 152T560 98V220Z"/>
      <path fill="#8674a6" d="M65 220Q157 113 351 178T560 120V220Z"/>
      <path d="M170 43q12-3 18 6 7-10 18-11M208 27q7-1 12 4 6-7 13-7" stroke="#503f67" strokeWidth="3" fill="none" strokeLinecap="round"/>
      <g>
        <path fill="#ffefcf" d="M145 118h320v95H145z"/>
        <path fill="#de7659" d="M132 124l27-33h293l27 33z"/>
        <path fill="#493755" d="M132 124h347v6H132z"/>
        {[160,192,224,368,400,432].map(x => <g key={x} fill="#51476b">
          <path d={`M${x} 140h17v24h-17z M${x} 174h17v24h-17z`}/>
          <path stroke="#ffcc9c" strokeWidth="2" d={`M${x} 148h17m-17 34h17`}/>
        </g>)}
        <path fill="#f4b28b" d="M250 114l54-46 54 46v98H250z"/>
        <path fill="#ffebc7" d="M261 110l43-37 43 37v102h-86z"/>
        <path d="M304 70V18" stroke="#433454" strokeWidth="3"/>
        <path d="M305 18l47 10-47 12" fill="#ed7352"/>
        <path d="M242 114l62-53 62 53" stroke="#433454" strokeWidth="10" strokeLinejoin="round" fill="none"/>
        <circle cx="304" cy="112" r="20" fill="#fff9ef" stroke="#58476d" strokeWidth="4"/>
        <path d="M304 99v14l10 5" stroke="#58476d" strokeLinecap="round" strokeWidth="3" fill="none"/>
        <path fill="#514368" d="M282 211v-39a22 22 0 0 1 44 0v39z"/>
        <path stroke="#fff1d6" strokeWidth="2" d="M304 174v36m-22-37h44"/>
        <path fill="#473454" d="M266 203h76v7h10v10h-96v-10h10z"/>
      </g>
      {[108,485,527].map((x,i)=><g key={x} transform={`translate(${x} ${i===1?15:0})`}>
        <ellipse cy="146" rx="23" ry="55" fill={i===1?'#52736a':'#35545a'}/>
        <path stroke="#28273f" strokeWidth="4" d="M0 129v86m0-50 13-17m-13 34-12-15" fill="none"/>
      </g>)}
      <path fill="#577b70" d="M10 220q42-57 96-25 37-26 88 2 27-8 62 23M356 220q41-44 93-28 42-45 111-12v40"/>
      <path fill="#30283f" d="M0 220q71-26 111-10 56-23 108 10m161 0q76-42 115-13 40-18 65-15v28"/>
    </svg>
  );
}
