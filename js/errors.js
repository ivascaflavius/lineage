// errors.js
// When something breaks, say so and offer a way on, instead of a frozen screen.
// A plain script, not a module, with its own words: it has to work when the
// rest of the app didn't arrive. index.html loads it first.
(() => {
  const WORDS = {
    en: { title: 'Something went wrong', text: 'Reload to carry on.', reload: 'Reload' },
  };
  const root = document.documentElement;
  let shown = false;

  function show(reason) {
    if (shown) return; // a broken loop reports the same thing sixty times a second
    shown = true;
    // main.js sets the version and the language together. Before that, ask the device.
    const language = root.dataset.version ? root.lang : navigator.language.slice(0, 2);
    const t = WORDS[language] || WORDS.en;
    const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const button = Object.assign(make('button', t.reload), { type: 'button', className: 'btn', onclick: () => location.reload() });
    // Something to quote when reporting it. main.js sets the version.
    const details = make('p', [root.dataset.version, reason].filter(Boolean).join(': ').slice(0, 300));
    details.className = 'soft';
    const box = document.createElement('div');
    box.className = 'broken';
    box.setAttribute('role', 'alert');
    box.append(make('h1', t.title), make('p', t.text), button, details);
    document.querySelectorAll('dialog[open]').forEach((el) => el.remove()); // they would cover the message
    for (const el of document.body.children) el.inert = true;
    document.body.append(box);
    button.focus();
    window.dispatchEvent(new Event('app-broken')); // stop loops and sound
  }

  // Capturing, because a script that fails to load reports only to itself.
  window.addEventListener('error', (e) => {
    if (e.target?.tagName === 'SCRIPT') { show('A file could not be loaded'); return; }
    // Pictures, browser extensions and a harmless notice about resizing.
    if (!(e instanceof ErrorEvent) || !e.filename?.startsWith(location.origin) || /ResizeObserver/.test(e.message)) return;
    show(e.message);
  }, true);

  // A refusal from the browser (no sound yet, sharing cancelled) isn't a fault.
  window.addEventListener('unhandledrejection', ({ reason }) => {
    if (!(reason instanceof Error) || reason instanceof DOMException || /-extension:/.test(reason.stack || '')) return;
    show(reason.message);
  });
})();
