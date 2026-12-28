import '../src/widgets.js'; import '../src/panel.js'; import { demoHass } from './mock.js';
const el = document.createElement('faraday-panel'); el.panel = { config: { version: '1.3.0 preview', assets: window.FD_ASSETS || '.', v: 'p' } };
const hash = () => '/' + (location.hash.slice(1) || '').replace(/^home$/, '').replace('--', '/');
el.route = { prefix: '', path: hash() };
const H = demoHass((h) => { el.hass = h; }); el.hass = H.get(); window.H = H; window.P = el; document.getElementById('app').append(el);
document.addEventListener('hass-more-info', () => el.toast('In a real home this opens Home Assistant’s full controls', 'info'));
document.addEventListener('hass-toggle-menu', () => el.toast('In a real home this opens the Home Assistant menu', 'info'));
document.addEventListener('hass-dock-sidebar', (e) => { H.dockedSidebar = e.detail.dock; H.emit(); });
addEventListener('hashchange', () => { el.route = { prefix: '', path: hash() }; });
