// Inline icons. The markup is constant, so nothing user-made reaches innerHTML.
const P = {
  warm: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  cool: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
  raise: '<path d="M3 19h18M6 19l5-8 3 4 2-2 3 6M12 7V2M9.5 4.5 12 2l2.5 2.5"/>',
  flood: '<path d="M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0M12 2v7M9.5 6.5 12 9l2.5-2.5"/>',
  wall: '<path d="M2 20 8.5 7l4 7 2.5-4 7 10zM7 10.5l1.5 1.5L10 10"/>',
  bloom: '<path d="M12 21v-9M12 12c0-4 2.500-7 7-8 0 5-2.500 8-7 8zM12 15c0-3-2-5.500-6.500-6 0 4 2.500 6 6.500 6z"/>',
  volcano: '<path d="M3 21 9.500 10h5L21 21zM9.500 10l1.500 3 1-1.500 1.500 2 1-3.500M12 7V3M8.500 6.500 7 4M15.500 6.500 17 4"/>',
  asteroid: '<circle cx="8.500" cy="15.500" r="5"/><path d="M13 11l8-8M14.500 14.500 21 9M10 9l5-6M7 14h.01M10 17h.01"/>',
  actions: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17"/>',
  hold: '<path d="M9 6v12M15 6v12"/>', play: '<path d="M8 5.500v13L18.500 12z"/>', speed: '<path d="M4 6v12l8-6zM12 6v12l8-6z"/>',
  pin: '<path d="M12 21s-6.500-6-6.500-11a6.500 6.500 0 0 1 13 0c0 5-6.500 11-6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', layers: '<path d="m12 4 9 5-9 5-9-5zM3 14l9 5 9-5"/>', log: '<path d="M5 6h.01M5 12h.01M5 18h.01M9 6h11M9 12h11M9 18h11"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>', back: '<path d="M14.500 5 8 12l6.500 7"/>',
};
export function icon(name) {
  const el = document.createElement('span');
  el.className = 'icon'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round">${P[name]}</svg>`;
  return el;
}
