const svg = (body: string, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const ICONS = {
  glow: svg('<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'),
  surge: svg('<path d="M4 15c3-1 4-5 8-5s5 4 8 3"/><path d="M4 9c3-1 4-5 8-5s5 4 8 3" opacity=".5"/><path d="M4 21c3-1 4-5 8-5s5 4 8 3" opacity=".5"/>'),
  sting: svg('<path d="M12 2v6M12 16v6M5 5l4 4M15 15l4 4M2 12h6M16 12h6M5 19l4-4M15 9l4-4"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'),
  /** An octopus jetting: mantle first, arms streaming, water driven out behind. */
  burst: svg('<path d="M12 1.8c3.5 0 5.4 2.7 5.4 5.6 0 2.3-1.1 3.7-2 5.2H8.6c-.9-1.5-2-2.9-2-5.2 0-2.9 1.9-5.6 5.4-5.6z" fill="currentColor" stroke="none"/><path d="M9 14.6c0 2-.9 3-1.5 4.4M12 14.6v6.6M15 14.6c0 2 .9 3 1.5 4.4" stroke-width="2.1"/><path d="M4.4 15.4c0 1.3-.4 2-.9 2.9M19.6 15.4c0 1.3.4 2 .9 2.9" stroke-width="1.6" opacity=".55"/>'),
  pause: svg('<path d="M9 5v14M15 5v14" stroke-width="3"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  check: svg('<path d="M20 6 9 17l-5-5" stroke-width="3"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  book: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 'width="13" height="13"'),
};
