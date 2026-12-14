export function Journey() {
  return <svg className="journey" viewBox="0 0 288 121" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#e4e4ff" /><stop offset="1" stopColor="#fafaff" />
      </linearGradient>
      <linearGradient id="hill">
        <stop stopColor="#cbc5ff" /><stop offset="1" stopColor="#8f87ef" />
      </linearGradient>
      <clipPath id="base"><rect x="0" y="0" width="288" height="108" rx="18" /></clipPath>
    </defs>
    <g clipPath="url(#base)">
      <path d="M39 108a66 66 0 0 1 70-63 72 72 0 0 1 134 63" fill="url(#sky)" />
      <circle cx="178" cy="66" r="27" fill="#ffb559" />
      <path fill="#fff" d="M52 68q3-9 15-6 11-20 26-4 13-1 15 10M180 57q3-7 11-5 6-15 18-7 6 3 6 8 9-2 11 4"/>
      <path d="m31 108 54-30 15 5 37-33 52 47 27-23 34 34" fill="#b5adfb"/>
      <path d="m137 50-18 31 17-7 21 15z" fill="#d5d1ff"/>
      <path d="m117 68 20-18 21 19-14-6-5 4-8-5z" fill="white"/>
      <path d="M23 108q44-29 72-20c23 8 36 15 58 6s37-26 67-12l49 26" fill="url(#hill)" />
      <path d="M58 108q46-22 100-6c24 6 45-20 78-8l29 14" fill="#6d61dc" />
      <path d="M123 108q14-7 41-8c-14-3 4-8 24-10-23 5-17 7-10 9 10 3-24 4-31 9" fill="#f4f3ff" />
      {[[57,80,1],[72,87,.8],[93,92,.7],[204,86,.85],[217,73,1.3],[231,90,.7]].map(([x,y,s]) =>
        <path key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#433cac" d="m0 0-7 15h4l-6 9h8v8h2v-8h8l-6-9h4z"/>)}
    </g>
    <path d="M30 52C48 8 101 14 92 35c-6 14-37-5-4-10 29-4 45 23 99-4" stroke="#7569e7" strokeDasharray="4 5" strokeLinecap="round" strokeWidth="1.7"/>
    <path d="m188 14 4-2 8 3 6-4-14-8 5-2 20 5 12-5q8-2 6 3l-15 10-7 20-5 2 2-18-10 4-4 7-3 1 1-9z" fill="#5748d8"/>
    <path d="M41 108h206m-213 0H18m239 0h12M84 115h20m40 0h62" stroke="#a89ff7" strokeWidth="2" strokeLinecap="round"/>
  </svg>;
}
