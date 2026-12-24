// updates.js
// Installing the app, and moving to a newer version without
// ever interrupting anyone.

let registration = null;
let switching = false;
let installEvent = null;
let changed = () => {};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Local copies (which have a port) skip the service worker, so an edited file
// is always what you see. Add ?sw to the address to try it anyway.
const isPublished = () => location.port === '' || new URLSearchParams(location.search).has('sw');

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Every browser on an iPhone or iPad adds to the home screen by hand.
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canInstall = () => !isInstalled() && (!!installEvent || isApple());

// onChange: an update is ready, or installing has become possible.
export async function startUpdates(onChange) {
  changed = onChange;
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installEvent = event; changed(); });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear what's saved
    changed();
  });
  if (!('serviceWorker' in navigator) || !isPublished()) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (switching) location.reload(); });
  try {
    registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch (err) {
    return; // private windows may refuse: everything still works online
  }
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', () => changed());
  });
  changed();
}

// The first ever visit has nothing to update from.
export const updateReady = () => !!registration?.waiting && !!navigator.serviceWorker.controller;

export const lookForUpdate = () => registration?.update().catch(() => {});

// Reloads the page into the new version. False if another tab is in the way.
export async function switchToUpdate() {
  const { waiting } = registration;
  const channel = new MessageChannel();
  const answer = new Promise((resolve) => { channel.port1.onmessage = (event) => resolve(event.data); });
  switching = true;
  waiting.postMessage('switch', [channel.port2]);
  const agreed = await Promise.race([answer, wait(2000)]);
  if (!agreed) switching = false;
  return !!agreed;
}

// Is there something newer? Gives up after a few seconds, so a slow network
// never holds anyone up.
export async function findUpdate(limit = 4000) {
  if (!registration) return false;
  const search = (async () => {
    await registration.update();
    const next = registration.installing;
    if (next) await new Promise((resolve) => { next.addEventListener('statechange', () => { if (next.state !== 'installing') resolve(); }); });
  })().catch(() => {});
  await Promise.race([search, wait(limit)]);
  return updateReady();
}

export async function install() {
  const event = installEvent;
  if (!event) return;
  installEvent = null; // it can only be used once
  event.prompt();
  await event.userChoice;
  changed();
}
