// Small DOM helpers. Text always goes in as text, never as HTML.
import { RENDER } from '../config.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const button = (label, onclick, cls = '', extra = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...extra }, label);
export const $ = (sel, root = document) => root.querySelector(sel);

export const pixelRatio = () => Math.min(RENDER.maxPixelRatio, window.devicePixelRatio || 1);

// Matches a canvas to its CSS box. Returns its size in CSS pixels, or null while hidden.
export function fitCanvas(canvas) {
  const w = canvas.clientWidth, hgt = canvas.clientHeight, dpr = pixelRatio();
  if (!w || !hgt) return null;
  const W = Math.round(w * dpr), H = Math.round(hgt * dpr);
  const changed = canvas.width !== W || canvas.height !== H;
  if (changed) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h: hgt, dpr, changed };
}

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
export const stillness = { forced: false };
export const calm = () => reduced.matches || stillness.forced;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
