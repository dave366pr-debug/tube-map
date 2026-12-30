'use strict';
/* ---------- menu and user manual ---------- */
function openMenu() {
  typed = false; cancelLocate(); closeResults();
  const saved = document.documentElement.dataset.offline === 'ready';
  $('menuver').replaceChildren(el('b', '', saved ? 'Saved on this phone' : 'Not fully saved yet'), el('span', '', saved ? 'Works with no signal' : 'Stay on Wi-Fi with the app open'), el('span', '', 'App version ' + APP_VERSION));
  $('menu').hidden = false;
  $('menu').querySelector('h2').focus({ preventScroll: true });
}
function closeMenu() { $('menu').hidden = true; }
function openManual() {
  closeMenu(); hideCard();
  $('manual').hidden = false;
  $('manual').querySelector('.scroll').scrollTop = 0;
  $('mtitle').focus({ preventScroll: true });
}
function closeManual() { $('manual').hidden = true; }
async function sendApp() {
  const url = new URL('./', location.href).href;
  if (navigator.share) return navigator.share({ title: 'Tube Map', url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it in a message.'); } catch { toast(url, 8000); }
}
$('menuopen').addEventListener('click', openMenu);
$('menuclose').addEventListener('click', closeMenu);
$('menu').addEventListener('click', e => { if (e.target === $('menu')) closeMenu(); });
$('menumanual').addEventListener('click', openManual);
$('menuplaces').addEventListener('click', () => { closeMenu(); openPlaces(readPlaces().some(p => p.name.toLowerCase() === 'home') ? '' : 'Home'); });
$('menutoilets').addEventListener('click', () => { closeMenu(); locate(() => openToilets(lastFix.lat, lastFix.lon)); });
$('mclose').addEventListener('click', closeManual);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('menu').hidden) closeMenu(); else if (!$('manual').hidden) closeManual(); } });

// show the same little pictures as the real buttons
for (const b of document.querySelectorAll('.tap[data-icon]')) b.prepend($(b.dataset.icon).querySelector('svg').cloneNode(true));
// the big buttons do the thing straight away
for (const b of document.querySelectorAll('[data-do]')) b.addEventListener('click', () => {
  if (b.dataset.do === 'share') return sendApp();
  closeManual();
  $(b.dataset.do).click();
});
// one question open at a time, so nobody gets lost scrolling
const asks = [...document.querySelectorAll('#manual details')];
for (const d of asks) d.addEventListener('toggle', () => {
  if (!d.open) return;
  for (const x of asks) if (x !== d) x.open = false;
  d.scrollIntoView({ block: 'nearest' });
  if (d.getBoundingClientRect().height > d.parentElement.clientHeight) d.scrollIntoView({ block: 'start' });
});
if (!appleWalk(0, 0, '').startsWith('maps:')) for (const x of document.querySelectorAll('#manual li')) x.innerHTML = x.innerHTML.replace(/(<b class="tap">)?Apple Maps(<\/b>)? or (?=(<b class="tap">)?Google Maps)/g, '').replace(/Apple Maps/g, 'Google Maps');
