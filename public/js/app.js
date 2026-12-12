/* NtandoMods CCTV Gateway — front-end application
   Made by Ntandomods. Vanilla ES2020, hash router, no build step. */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ state */
  const state = {
    token: localStorage.getItem('nm_token') || '',
    user: null, config: null, cameras: [], plan: null,
    route: '', adminTab: 'approvals', admin: null, adminUsers: [], adminCameras: [],
    player: null, timers: [], hls: null, navOpen: false, loading: false,
  };

  /* ---------------------------------------------------------------- helpers */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c]));
  const money = (n) => (n === 0 ? 'Free' : `$${Number(n).toFixed(2)}`);
  const bytes = (n) => {
    if (!n) return '0 MB';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0; let v = Number(n);
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i += 1; }
    return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
  };
  const when = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso); const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 45) return 'just now';
    if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.round(diff / 86400)}d ago`;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
  const ago = (sec) => {
    if (sec == null) return '—';
    if (sec < 60) return `${Math.round(sec)}s`;
    if (sec < 3600) return `${Math.round(sec / 60)}m`;
    return `${(sec / 3600).toFixed(1)}h`;
  };

  const I = {
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h8A2.5 2.5 0 0 1 16 8.5v7A2.5 2.5 0 0 1 13.5 18h-8A2.5 2.5 0 0 1 3 15.5z"/><path d="M16 10.5l5-2.5v8l-5-2.5"/><circle cx="9.5" cy="12" r="2.2"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
    film: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 2.9-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M16.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.2.6 3.5 2.2 3.5 4.4"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="12.5" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4.5 13.5H11l-1 8.5 8.5-11.5H12z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18h9.5a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 6.6 9.4 4.3 4.3 0 0 0 7 18z"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M10 8l-4 4 4 4M6 12h9"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 10.5L12 15l4.5-4.5M4 20h16"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H1a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 2.6 7a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 7 2.6h.1A1.6 1.6 0 0 0 8.2 1V1a2 2 0 1 1 4 0v.1A1.6 1.6 0 0 0 15 2.6a1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.1a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.3 1.2z"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/></svg>',
    wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8.5a15 15 0 0 1 20 0M5 12a10.5 10.5 0 0 1 14 0M8.5 15.5a6 6 0 0 1 7 0"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5L21.5 20H2.5z"/><path d="M12 9.5v4.5M12 17.2v.1"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 6.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1.5"/></svg>',
  };

  /* -------------------------------------------------------------------- api */
  async function api(path, opts = {}) {
    const headers = { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    let res;
    try {
      res = await fetch(`/api${path}`, { ...opts, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    } catch {
      throw Object.assign(new Error('Network unreachable. Check your connection.'), { status: 0 });
    }
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status; err.data = data; throw err;
    }
    return data;
  }

  /* ------------------------------------------------------------------ toast */
  function toast(msg, kind = 'ok') {
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `${kind === 'err' ? I.alert : I.check}<span>${esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(16px)'; el.style.transition = '.25s'; }, 3600);
    setTimeout(() => el.remove(), 3950);
  }

  /* ----------------------------------------------------------------- timers */
  function clearTimers() { state.timers.forEach((t) => clearInterval(t)); state.timers = []; }
  function every(fn, ms) { const t = setInterval(fn, ms); state.timers.push(t); return t; }

  /* ------------------------------------------------------------------- icons */
  const logo = (size = 26) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}"><defs><linearGradient id="lg${size}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f8cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs><rect x="2" y="6" width="19" height="14" rx="4" fill="url(#lg${size})"/><circle cx="11.5" cy="13" r="4" fill="#05080f"/><circle cx="11.5" cy="13" r="1.7" fill="#7dd3fc"/><path d="M22 11.5l6-3v11l-6-3z" fill="url(#lg${size})" opacity=".85"/></svg>`;

  /* -------------------------------------------------------------------- nav */
  function renderNav() {
    const links = $('#nav-links');
    const actions = $('#nav-actions');
    const authed = Boolean(state.user);
    const r = state.route;

    links.innerHTML = authed
      ? `<a href="#/app" class="${r.startsWith('#/app') && !r.includes('/admin') ? 'active' : ''}">Dashboard</a>
         <a href="#/app/alerts">Alerts</a>
         <a href="#/app/recordings">Recordings</a>
         <a href="#/app/billing">Plans</a>
         ${state.user.role === 'admin' ? `<a href="#/app/admin" class="${r.includes('/admin') ? 'active' : ''}">Admin</a>` : ''}`
      : `<a href="#/#features">Features</a>
         <a href="#/#pricing">Pricing</a>`;

    actions.innerHTML = authed
      ? `<div class="row" style="gap:8px">
           <div class="brand-text" style="text-align:right;line-height:1.2">
             <strong style="font-size:12.5px">${esc(state.user.name || state.user.email)}</strong>
             <small style="font-size:9.5px">${esc(state.user.planName)} plan</small>
           </div>
           <button class="btn-icon" id="nav-logout" title="Sign out" aria-label="Sign out">${I.logout}</button>
         </div>`
      : `<a class="btn btn-quiet btn-sm" href="#/login">Sign in</a>
         <a class="btn btn-primary btn-sm" href="#/register">Get started</a>`;

    $('#nav-burger').onclick = () => { state.navOpen = !state.navOpen; links.classList.toggle('open', state.navOpen); };
    const lo = $('#nav-logout');
    if (lo) lo.onclick = logout;
  }

  /* ----------------------------------------------------------------- router */
  const routes = () => {
    const raw = (location.hash || '#/').replace(/^#/, '') || '/';
    const [pathPart, anchor] = raw.split('#');
    const parts = pathPart.split('/').filter(Boolean);
    return { path: pathPart, parts, anchor };
  };

  async function router() {
    clearTimers();
    destroyPlayer();
    state.navOpen = false;
    $('#nav-links')?.classList.remove('open');
    const { path, parts, anchor } = routes();
    state.route = `#${path}`;
    renderNav();
    const view = $('#view');

    // public routes
    if (path === '/' || path === '') {
      renderLanding(view);
      if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      return;
    }
    if (path === '/login') return renderAuth(view, 'login');
    if (path === '/register') return renderAuth(view, 'register');

    // everything under /app requires a session
    if (parts[0] === 'app') {
      if (!state.token) { location.hash = '#/login'; return; }
      if (!state.user) {
        view.innerHTML = `<div class="wrap section"><div class="empty"><div class="skeleton" style="width:44px;height:44px;border-radius:50%"></div><h3>Loading your gateway…</h3></div></div>`;
        const ok = await bootstrapSession();
        if (!ok) { location.hash = '#/login'; return; }
        renderNav();
      }
      if (parts[1] === 'admin') return renderAdmin(view);
      if (parts[1] === 'cam' && parts[2]) return renderPlayer(view, parts[2]);
      if (parts[1] === 'alerts') return renderAlerts(view);
      if (parts[1] === 'recordings') return renderRecordings(view);
      if (parts[1] === 'billing') return renderBilling(view);
      if (parts[1] === 'settings') return renderSettings(view);
      return renderDashboard(view);
    }
    view.innerHTML = `<div class="wrap section center"><h1>404</h1><p class="lead">That page does not exist.</p><p style="margin-top:16px"><a class="btn btn-primary" href="#/">Back home</a></p></div>`;
  }

  async function bootstrapSession() {
    try {
      const { user } = await api('/auth/me');
      state.user = user;
      return true;
    } catch (err) {
      if (err.status === 401) { state.token = ''; localStorage.removeItem('nm_token'); }
      else if (err.data?.pending) { location.hash = '#/login'; }
      return false;
    }
  }

  function logout() {
    state.token = ''; state.user = null; state.cameras = []; state.plan = null;
    localStorage.removeItem('nm_token');
    destroyPlayer(); clearTimers();
    toast('Signed out');
    location.hash = '#/';
    router();
  }

  /* ---------------------------------------------------------------- landing */
  function planCard(p, { cta = true, current = null } = {}) {
    const isCurrent = current === p.id;
    return `<article class="plan ${p.highlighted ? 'featured' : ''}">
      ${p.highlighted ? '<span class="plan-flag">Most popular</span>' : ''}
      <div class="plan-name">${esc(p.name)}</div>
      <div class="plan-tag">${esc(p.tagline)}</div>
      <div class="plan-price"><strong>${p.price === 0 ? '$0' : `$${p.price}`}</strong><span>${p.price === 0 ? '' : `/${p.interval}`}</span></div>
      <div class="plan-annual">${p.price === 0 ? 'Free for 7 days - no card needed' : `or $${p.annual}/year · save ${Math.round((1 - p.annual / (p.price * 12)) * 100)}%`}</div>
      <ul class="plan-features">
        ${p.features.map((f) => `<li>${I.check}<span>${esc(f)}</span></li>`).join('')}
      </ul>
      ${cta ? (isCurrent
        ? `<button class="btn btn-ghost btn-block" disabled>Your current plan</button>`
        : `<a class="btn ${p.highlighted ? 'btn-primary' : 'btn-ghost'} btn-block" href="#/register">Choose ${esc(p.name)}</a>`) : ''}
    </article>`;
  }

  function renderLanding(view) {
    const plans = state.config?.plans || [];
    view.innerHTML = `
    <section class="hero">
      <div class="wrap hero-grid">
        <div class="hero-copy">
          <span class="eyebrow">${I.wifi} Works with any IP camera</span>
          <h1><span>Your cameras.</span><span class="grad-text">Every screen.</span></h1>
          <p class="lead">Paste one RTSP or HTTP stream URL and NtandoMods turns it into a live, low-latency feed that plays natively on Android, iPhone, iPad and any desktop browser. No NVR, no port forwarding, no apps to install.</p>
          <div class="hero-cta">
            <a class="btn btn-primary" href="#/register">${I.bolt} Link your first camera</a>
            <a class="btn btn-ghost" href="#/login">${I.play} Open the dashboard</a>
          </div>
          <div class="hero-stats">
            <div><strong>HLS</strong><span>Universal playback</span></div>
            <div><strong><2s</strong><span>Glass-to-glass</span></div>
            <div><strong>4</strong><span>Plans from free</span></div>
            <div><strong>AES-256</strong><span>Credential vault</span></div>
          </div>
        </div>
        <div class="device-stage">
          <div class="phone">
            <div class="phone-notch"></div>
            <div class="phone-screen">
              <div class="phone-bar"><span>9:41</span><span>NtandoCCTV</span><span>${I.wifi}</span></div>
              <div class="phone-feed">
                <img src="/img/hero.jpg" alt="Live camera feed on a phone" />
                <span class="feed-badge"><i class="pulse"></i> Live</span>
                <div class="phone-tiles"><div></div><div></div></div>
              </div>
            </div>
          </div>
          <div class="tablet">
            <div class="tablet-screen">
              <img src="/img/hero.jpg" alt="Camera wall on a desktop" />
              <span class="feed-badge"><i class="pulse"></i> Front gate · 1080p</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="features">
      <div class="wrap">
        <div class="section-head">
          <span class="eyebrow">Built for real cameras</span>
          <h2>One gateway between your camera and every device</h2>
          <p class="lead">Most IP cameras speak RTSP — a protocol browsers refuse to play. We transcode each stream to HLS on the server, so the same camera works on a Roku-thin Android browser, an iPhone on Safari, and a Windows desktop without a plugin.</p>
        </div>
        <div class="feature-grid">
          ${[
            [I.camera, 'Any RTSP or HTTP source', 'Hikvision, Dahua, Reolink, Amcrest, Tapo, generic ONVIF paths — if it exposes a stream URL, we can ingest it. Credentials are encrypted with AES-256-GCM at rest.'],
            [I.phone, 'Native on Android, iOS & PC', 'HLS plays natively in Safari on iPhone and iPad, and via hls.js everywhere else. Install it as a PWA and it behaves like a real app with an icon on the home screen.'],
            [I.bolt, 'Low-latency transcoding', 'ffmpeg with zerolatency tuning, 1-second segments and a 6-segment window keeps glass-to-glass delay around a second or two on a decent connection.'],
            [I.bell, 'Motion alerts with snapshots', 'A lightweight frame-differencing detector watches each camera, fires an event when pixels change, and stores a JPEG so you can see what triggered it.'],
            [I.film, 'Continuous recording', 'Rolling MP4 segments written to disk, browsable and downloadable from the dashboard, with retention that matches your plan.'],
            [I.shield, 'Admin approval workflow', 'Every new account waits for the administrator. Ntando reviews sign-ups, assigns a plan, suspends abuse, and every action lands in an audit log.'],
            [I.lock, 'Signed media tokens', 'Video elements cannot send auth headers, so every playlist and segment URL carries a short-lived HMAC token scoped to one camera and one user.'],
          ].map(([ico, title, body]) => `<article class="feature"><div class="feature-ico">${ico}</div><h3>${title}</h3><p>${body}</p></article>`).join('')}
        </div>
      </div>
    </section>

    <section class="section" style="padding-top:0">
      <div class="wrap">
        <div class="section-head">
          <span class="eyebrow">Three steps</span>
          <h2>Live in under two minutes</h2>
        </div>
        <div class="steps">
          <article class="step"><span class="step-num">STEP 01</span><h3>Create your account</h3><p>Sign up with an email and password. The administrator approves you and assigns the plan that matches how many cameras you run.</p></article>
          <article class="step"><span class="step-num">STEP 02</span><h3>Paste the stream URL</h3><p>Copy the RTSP address from your camera's app — something like <span class="mono">rtsp://admin:pass@192.168.1.64:554/Streaming/Channels/101</span> — and save it.</p></article>
          <article class="step"><span class="step-num">STEP 03</span><h3>Watch anywhere</h3><p>Open the dashboard on your phone, tablet or PC. Tap a camera for full-screen live video, snapshots, recordings and motion events.</p></article>
        </div>
      </div>
    </section>

    <section class="section" id="why" style="padding-top:0">
      <div class="wrap">
        <div class="section-head">
          <span class="eyebrow">Why choose us</span>
          <h2>Simple, private and made for real cameras</h2>
        </div>
        <div class="feature-grid">
          ${[
            [I.camera, 'Works with the cameras you own', 'Hikvision, Dahua, Reolink, Tapo and any RTSP or HTTP stream. No special hardware or apps.'],
            [I.bolt, 'Live in two minutes', 'Paste one stream URL and watch on Android, iPhone or PC. No NVR and nothing to install.'],
            [I.lock, 'Your footage stays private', 'Camera passwords are encrypted and every video link is signed and expires. Free plan never records.'],
            [I.shield, 'Personal approval and support', 'Every account is reviewed by a real person, who sets up your plan and helps when something breaks.'],
            [I.film, 'Fair, flat pricing', 'Free 7-day trial, then $15/month for 2 cameras with recording. No hidden fees, cancel any time.'],
          ].map(([ico, title, body]) => `<article class="feature"><div class="feature-ico">${ico}</div><h3>${title}</h3><p>${body}</p></article>`).join('')}
        </div>
      </div>
    </section>

    <section class="section" id="pricing" style="padding-top:0">
      <div class="wrap">
        <div class="section-head">
          <span class="eyebrow">Plans & pricing</span>
          <h2>Pay for the cameras you actually have</h2>
          <p class="lead">Try one camera free for 7 days (live view only, no recording). Upgrade for recording and more cameras — the administrator applies the change after approval, so nothing is charged automatically.</p>
        </div>
        <div class="pricing-grid">${plans.map((p) => planCard(p)).join('')}</div>
        <p class="pricing-note">Prices in USD. Annual billing saves roughly two months. Every plan includes the Android, iOS and desktop apps because it is the same web gateway.</p>
      </div>
    </section>

    <section class="section" style="padding-top:0">
      <div class="wrap">
        <div class="cta-band">
          <span class="eyebrow">${I.shield} Admin-approved access</span>
          <h2>Point your cameras at something better</h2>
          <p class="lead center">Create an account, wait for approval, and your whole camera estate lives behind one login.</p>
          <div class="btn-row">
            <a class="btn btn-primary" href="#/register">Create free account</a>
            <a class="btn btn-ghost" href="#/login">I already have one</a>
          </div>
        </div>
      </div>
    </section>`;
  }

  /* ------------------------------------------------------------------- auth */
  function renderAuth(view, mode) {
    if (state.user) { location.hash = '#/app'; return; }
    const plans = state.config?.plans || [];
    const isReg = mode === 'register';
    view.innerHTML = `
    <div class="auth-wrap">
      <aside class="auth-side">
        <span class="eyebrow">${I.shield} NtandoMods gateway</span>
        <h2>${isReg ? 'One login for every camera you own' : 'Welcome back to your camera wall'}</h2>
        <ul class="auth-points">
          <li>${I.check}<span>Live HLS playback on Android, iOS and desktop — no plugins.</span></li>
          <li>${I.check}<span>Encrypted credential vault for your camera passwords.</span></li>
          <li>${I.check}<span>Motion alerts, snapshots and rolling recordings.</span></li>
          <li>${I.check}<span>Administrator approval keeps your gateway private.</span></li>
        </ul>
        <div class="panel" style="position:relative;z-index:2;background:rgba(5,8,15,.5)">
          <h4>Administrator</h4>
          <div class="kv"><span>Username</span><strong class="mono">Ntando</strong></div>
          <div class="kv"><span>Access</span><strong>Approves every account</strong></div>
        </div>
      </aside>
      <main class="auth-main">
        <form class="auth-card" id="auth-form" novalidate>
          <div>
            <h1>${isReg ? 'Create your account' : 'Sign in'}</h1>
            <p class="sub">${isReg ? 'Your request goes to the administrator for approval before you can add cameras.' : 'Use your email address or username.'}</p>
          </div>
          <div id="auth-error" class="form-error hidden"></div>
          <div id="auth-note" class="form-note hidden"></div>
          ${isReg ? `
            <div class="form-row">
              <div class="field"><label for="name">Full name</label><input class="input" id="name" name="name" placeholder="Thabo Mokoena" autocomplete="name" /></div>
              <div class="field"><label for="username">Username</label><input class="input" id="username" name="username" placeholder="thabo" autocomplete="username" /></div>
            </div>
            <div class="field"><label for="email">Email</label><input class="input" id="email" name="email" type="email" placeholder="you@example.com" autocomplete="email" required /></div>
          ` : `
            <div class="field"><label for="login">Email or username</label><input class="input" id="login" name="login" placeholder="you@example.com or Ntando" autocomplete="username" required /></div>
          `}
          <div class="field"><label for="password">Password</label><input class="input" id="password" name="password" type="password" placeholder="${isReg ? 'At least 8 characters' : '••••••••'}" autocomplete="${isReg ? 'new-password' : 'current-password'}" required /></div>
          ${isReg ? `
            <div class="field">
              <label>Choose a plan</label>
              <div class="plan-picker" id="plan-picker">
                ${plans.map((p, i) => `<button type="button" class="plan-pick ${i === 0 ? 'sel' : ''}" data-plan="${p.id}"><strong>${esc(p.name)}</strong><span>${p.price === 0 ? 'Free' : `$${p.price}/mo`} · ${p.cameras} cam${p.cameras > 1 ? 's' : ''}</span></button>`).join('')}
              </div>
              <p class="help">The administrator can adjust this during approval.</p>
            </div>
          ` : ''}
          <button class="btn btn-primary btn-block" type="submit" id="auth-submit">${isReg ? 'Request access' : 'Sign in'}</button>
          <p class="auth-switch">${isReg ? `Already approved? <a href="#/login">Sign in</a>` : `No account yet? <a href="#/register">Create one</a>`}</p>
        </form>
      </main>
    </div>`;

    let selectedPlan = plans[0]?.id || 'starter';
    $$('#plan-picker .plan-pick').forEach((btn) => {
      btn.onclick = () => {
        $$('#plan-picker .plan-pick').forEach((b) => b.classList.remove('sel'));
        btn.classList.add('sel');
        selectedPlan = btn.dataset.plan;
      };
    });

    $('#auth-form').onsubmit = async (e) => {
      e.preventDefault();
      const errEl = $('#auth-error'); const noteEl = $('#auth-note'); const submit = $('#auth-submit');
      errEl.classList.add('hidden'); noteEl.classList.add('hidden');
      submit.disabled = true; submit.textContent = isReg ? 'Sending request…' : 'Signing in…';
      try {
        if (isReg) {
          const body = {
            name: $('#name').value.trim(), username: $('#username').value.trim(),
            email: $('#email').value.trim(), password: $('#password').value, plan: selectedPlan,
          };
          const data = await api('/auth/register', { method: 'POST', body });
          if (data.pending) {
            noteEl.innerHTML = `<strong>Request received.</strong> ${esc(data.message)} You will be able to sign in once <strong>Ntando</strong> approves your account.`;
            noteEl.classList.remove('hidden');
            $('#auth-form').querySelectorAll('input').forEach((i) => { i.value = ''; });
          } else if (data.token) {
            state.token = data.token; state.user = data.user;
            localStorage.setItem('nm_token', data.token);
            toast(`Welcome, ${data.user.name}`);
            location.hash = '#/app';
          }
        } else {
          const data = await api('/auth/login', { method: 'POST', body: { login: $('#login').value.trim(), password: $('#password').value } });
          state.token = data.token; state.user = data.user;
          localStorage.setItem('nm_token', data.token);
          toast(`Signed in as ${data.user.name}`);
          location.hash = '#/app';
        }
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
        if (err.data?.pending) {
          noteEl.innerHTML = 'Your account is still awaiting administrator approval.';
          noteEl.classList.remove('hidden');
        }
      } finally {
        submit.disabled = false;
        submit.textContent = isReg ? 'Request access' : 'Sign in';
      }
    };
  }

  /* -------------------------------------------------------------- dashboard */
  function shell(content, active) {
    const u = state.user;
    const navItem = (href, icon, label, key, badge = '') =>
      `<a class="side-link ${active === key ? 'active' : ''}" href="${href}">${icon}<span>${label}</span>${badge ? `<span class="badge">${badge}</span>` : ''}</a>`;
    return `<div class="app-shell">
      <aside class="sidebar">
        <span class="side-label">Monitoring</span>
        ${navItem('#/app', I.grid, 'Cameras', 'cameras')}
        ${navItem('#/app/alerts', I.bell, 'Alerts', 'alerts')}
        ${navItem('#/app/recordings', I.film, 'Recordings', 'recordings')}
        <span class="side-label">Account</span>
        ${navItem('#/app/billing', I.card, 'Plans & billing', 'billing')}
        ${navItem('#/app/settings', I.settings, 'Settings', 'settings')}
        ${u.role === 'admin' ? `<span class="side-label">Administration</span>${navItem('#/app/admin', I.shield, 'Admin console', 'admin')}` : ''}
        <div class="side-foot">
          <strong>${esc(u.name)}</strong>
          <span>${esc(u.email)}</span>
          <span style="color:var(--brand-2);font-weight:600">${esc(u.planName)} plan · ${u.cameraLimit} camera${u.cameraLimit > 1 ? 's' : ''}</span>
        </div>
      </aside>
      <main class="app-main">${content}</main>
    </div>`;
  }

  async function loadCameras() {
    const data = await api('/cameras');
    state.cameras = data.cameras;
    state.plan = data.plan;
    return data;
  }

  function statusTag(cam) {
    if (cam.stream?.live) return '<span class="cam-tag live"><i class="pulse"></i> Live</span>';
    if (cam.stream?.running) return '<span class="cam-tag warn"><i class="pulse" style="background:#fbbf24"></i> Starting</span>';
    return '<span class="cam-tag off">Offline</span>';
  }

  function camCard(cam) {
    const thumb = cam.stream?.live
      ? `<div class="ph" data-ph="${cam.id}">${I.camera}</div><img data-snap="${cam.id}" alt="${esc(cam.name)}" style="position:absolute;inset:0;opacity:0;transition:.35s" onerror="this.remove()" />`
      : `<div class="ph">${I.camera}</div>`;
    return `<article class="cam-card" data-id="${cam.id}">
      <div class="cam-thumb" data-open="${cam.id}">
        ${thumb}
        <div class="cam-overlay"></div>
        ${statusTag(cam)}
        <div class="cam-play"><span>${I.play}</span></div>
      </div>
      <div class="cam-body">
        <div class="cam-title">
          <div><h4>${esc(cam.name)}</h4><p>${esc(cam.location || cam.source.toUpperCase())}</p></div>
        </div>
        <div class="cam-meta">
          <span class="chip">${esc(cam.source)}</span>
          ${cam.motionEnabled ? '<span class="chip on">Motion</span>' : ''}
          ${cam.recorder?.active ? '<span class="chip rec">REC</span>' : ''}
          ${cam.stream?.live ? `<span class="chip on">${esc(cam.stream.resolution || 'HD')}</span>` : ''}
        </div>
        <div class="cam-actions">
          <button class="btn btn-ghost btn-sm" data-open="${cam.id}">${I.play} Watch</button>
          <button class="btn-icon" data-menu="${cam.id}" title="Camera options">${I.settings}</button>
        </div>
      </div>
    </article>`;
  }

  async function renderDashboard(view) {
    view.innerHTML = shell(`<div class="app-head"><div><h1>Camera wall</h1><p>Loading your cameras…</p></div></div><div class="cam-grid">${'<div class="skeleton" style="height:230px"></div>'.repeat(3)}</div>`, 'cameras');
    try {
      const data = await loadCameras();
      const plan = data.plan;
      const live = data.cameras.filter((c) => c.stream?.live).length;
      const recording = data.cameras.filter((c) => c.recorder?.active).length;
      const motion = data.cameras.filter((c) => c.motionEnabled).length;
      view.innerHTML = shell(`
        <div class="app-head">
          <div><h1>Camera wall</h1><p>${data.cameras.length} of ${plan.cameraLimit} cameras used · ${esc(plan.name)} plan</p></div>
          <div class="app-head-actions">
            <button class="btn btn-ghost btn-sm" id="refresh-cams">${I.refresh} Refresh</button>
            <button class="btn btn-primary btn-sm" id="add-cam">${I.plus} Add camera</button>
          </div>
        </div>
        <div class="stat-grid">
          <div class="stat"><span>Cameras</span><strong>${data.cameras.length}<small style="font-size:14px;color:var(--dim)">/${plan.cameraLimit}</small></strong><small>${plan.cameraLimit - data.cameras.length} slots free</small></div>
          <div class="stat"><span>Live now</span><strong style="color:var(--green)">${live}</strong><small>streaming to HLS</small></div>
          <div class="stat"><span>Recording</span><strong style="color:var(--red)">${recording}</strong><small>continuous capture</small></div>
          <div class="stat"><span>Motion watch</span><strong>${motion}</strong><small>detectors running</small></div>
        </div>
        ${data.cameras.length
          ? `<div class="cam-grid" id="cam-grid">${data.cameras.map(camCard).join('')}</div>`
          : `<div class="empty">${I.camera}<h3>No cameras linked yet</h3><p>Add your first camera by pasting its RTSP or HTTP stream URL. If you just want to see how it looks, create a demo feed instead.</p><button class="btn btn-primary" id="add-cam-empty">${I.plus} Add your first camera</button></div>`}
      `, 'cameras');

      const openAdd = () => openCameraModal();
      $('#add-cam')?.addEventListener('click', openAdd);
      $('#add-cam-empty')?.addEventListener('click', openAdd);
      $('#refresh-cams')?.addEventListener('click', async () => { await renderDashboard(view); toast('Camera list refreshed'); });
      $$('[data-open]').forEach((el) => { el.addEventListener('click', () => { location.hash = `#/app/cam/${el.dataset.open}`; }); });
      $$('[data-menu]').forEach((el) => { el.addEventListener('click', (e) => { e.stopPropagation(); openCameraMenu(el.dataset.menu); }); });

      // thumbnails need a signed media token because <img> cannot send auth headers
      const loadThumbs = async () => {
        const liveCams = state.cameras.filter((c) => c.stream?.live);
        await Promise.all(liveCams.map(async (c) => {
          const img = document.querySelector(`img[data-snap="${c.id}"]`);
          if (!img || img.dataset.done === '1') return;
          try {
            const s = await api(`/cameras/${c.id}/stream`);
            img.onload = () => {
              img.style.opacity = '0.92';
              const ph = document.querySelector(`[data-ph="${c.id}"]`);
              if (ph) ph.style.display = 'none';
            };
            img.src = s.snapshotUrl;
            img.dataset.done = '1';
          } catch { /* leave placeholder */ }
        }));
      };
      loadThumbs();
      every(loadThumbs, 30000);

      // keep statuses fresh without a full re-render
      every(async () => {
        if (state.route !== '#/app') return;
        try {
          const d = await api('/cameras');
          state.cameras = d.cameras;
          d.cameras.forEach((c) => {
            const card = document.querySelector(`.cam-card[data-id="${c.id}"]`);
            if (!card) return;
            const tag = card.querySelector('.cam-tag');
            if (tag) {
              tag.outerHTML = statusTag(c);
            }
          });
        } catch { /* silent */ }
      }, 12000);
    } catch (err) {
      view.innerHTML = shell(`<div class="empty">${I.alert}<h3>Could not load cameras</h3><p>${esc(err.message)}</p><button class="btn btn-ghost" onclick="location.reload()">Retry</button></div>`, 'cameras');
    }
  }

  /* --------------------------------------------------------- camera modal */
  function closeModal() { $('#modal-root').innerHTML = ''; }

  function openModal(title, bodyHtml, { wide = false } = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="backdrop"><div class="modal" role="dialog" aria-modal="true" ${wide ? 'style="max-width:760px"' : ''}>
      <div class="modal-head"><div><h3>${esc(title)}</h3></div><button class="modal-x" id="modal-close" aria-label="Close">${I.x}</button></div>
      <div class="modal-body">${bodyHtml}</div>
    </div></div>`;
    $('#modal-close').onclick = closeModal;
    $('#backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') closeModal(); });
  }

  function openCameraModal(cam = null) {
    const editing = Boolean(cam);
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="backdrop"><div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div><h3>${editing ? 'Edit camera' : 'Add a camera'}</h3><p>${editing ? 'Update the connection details for this feed.' : 'Paste the stream URL from your camera app or NVR.'}</p></div>
        <button class="modal-x" id="modal-close" aria-label="Close">${I.x}</button>
      </div>
      <form id="cam-form">
        <div class="modal-body">
          <div id="cam-error" class="form-error hidden"></div>
          <div class="form-row">
            <div class="field"><label for="c-name">Camera name</label><input class="input" id="c-name" placeholder="Front gate" required value="${editing ? esc(cam.name) : ''}" /></div>
            <div class="field"><label for="c-loc">Location</label><input class="input" id="c-loc" placeholder="Main entrance" value="${editing ? esc(cam.location || '') : ''}" /></div>
          </div>
          <div class="field">
            <label for="c-source">Stream type</label>
            <select class="input" id="c-source" ${editing ? 'disabled' : ''}>
              <option value="push" ${editing && cam.source === 'push' ? 'selected' : ''}>Push agent - car, robot or camera with no public IP</option>
              <option value="rtsp" ${editing && cam.source === 'rtsp' ? 'selected' : ''}>RTSP — most IP cameras & NVRs</option>
              <option value="http" ${editing && cam.source === 'http' ? 'selected' : ''}>HTTP — MJPEG or HLS stream URL</option>
              <option value="demo" ${editing && cam.source === 'demo' ? 'selected' : ''}>Demo feed — test without a camera</option>
            </select>
          </div>
          <div class="field" id="url-field">
            <label for="c-url">Stream URL</label>
            <input class="input mono" id="c-url" placeholder="rtsp://admin:password@192.168.1.64:554/Streaming/Channels/101" value="${editing ? esc(cam.url) : ''}" />
            <p class="help">Common paths: Hikvision <code>/Streaming/Channels/101</code> · Dahua <code>/cam/realmonitor?channel=1&subtype=0</code> · Reolink <code>/h264Preview_01_main</code> · Tapo <code>/stream1</code>. If your URL already contains the username and password you can leave the fields below empty.</p>
          </div>
          <div class="form-row" id="cred-fields">
            <div class="field"><label for="c-user">Camera username</label><input class="input" id="c-user" placeholder="admin" autocomplete="off" value="${editing ? esc(cam.username || '') : ''}" /></div>
            <div class="field"><label for="c-pass">Camera password</label><input class="input" id="c-pass" type="password" placeholder="${editing && cam.hasPassword ? 'Saved — leave blank to keep' : '••••••••'}" autocomplete="new-password" /></div>
          </div>
          <div class="form-row">
            <div class="field"><label for="c-transport">RTSP transport</label><select class="input" id="c-transport"><option value="tcp" ${!editing || cam.transport === 'tcp' ? 'selected' : ''}>TCP — reliable</option><option value="udp" ${editing && cam.transport === 'udp' ? 'selected' : ''}>UDP — lower latency</option></select></div>
            <div class="field"><label for="c-bitrate">Bitrate</label><select class="input" id="c-bitrate">${['900k', '1200k', '1800k', '2500k', '4000k'].map((b) => `<option value="${b}" ${editing && cam.bitrate === b ? 'selected' : (!editing && b === '1800k' ? 'selected' : '')}>${b.replace('k', ' kbps')}</option>`).join('')}</select></div>
          </div>
          <div class="switch-row">
            <div><strong>Motion detection</strong><span>Fires an alert when the picture changes</span></div>
            <div class="switch ${editing && cam.motionEnabled ? 'on' : ''}" id="sw-motion" role="switch" tabindex="0"></div>
          </div>
          <div class="switch-row">
            <div><strong>Capture audio</strong><span>Include the camera microphone in the stream</span></div>
            <div class="switch ${!editing || cam.audio ? 'on' : ''}" id="sw-audio" role="switch" tabindex="0"></div>
          </div>
        </div>
        <div class="modal-foot">
          ${editing ? `<button type="button" class="btn btn-danger btn-sm" id="cam-delete">${I.trash} Delete</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" id="cam-test">${I.bolt} Test connection</button>
          <button type="submit" class="btn btn-primary btn-sm" id="cam-save">${editing ? 'Save changes' : 'Add camera'}</button>
        </div>
      </form>
    </div></div>`;

    const close = () => closeModal();
    $('#modal-close').onclick = close;
    $('#backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') close(); });
    document.addEventListener('keydown', function esc2(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc2); } });

    const sourceSel = $('#c-source');
    const syncSource = () => {
      const demo = ['demo', 'push'].includes(sourceSel.value);
      $('#url-field').classList.toggle('hidden', demo);
      $('#cred-fields').classList.toggle('hidden', demo);
    };
    sourceSel.onchange = syncSource; syncSource();

    const toggles = [$('#sw-motion'), $('#sw-audio')];
    toggles.forEach((t) => {
      const flip = () => t.classList.toggle('on');
      t.onclick = flip;
      t.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } };
    });

    const payload = () => ({
      name: $('#c-name').value.trim(),
      location: $('#c-loc').value.trim(),
      source: sourceSel.value,
      url: $('#c-url').value.trim(),
      username: $('#c-user').value.trim(),
      password: $('#c-pass').value,
      transport: $('#c-transport').value,
      bitrate: $('#c-bitrate').value,
      motionEnabled: $('#sw-motion').classList.contains('on'),
      audio: $('#sw-audio').classList.contains('on'),
    });

    $('#cam-test').onclick = async (e) => {
      const btn = e.currentTarget; const errEl = $('#cam-error');
      errEl.classList.add('hidden');
      btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = `${I.refresh} Testing…`;
      try {
        if (editing) {
          const res = await api(`/cameras/${cam.id}/test`, { method: 'POST' });
          if (res.ok) toast(`Connected — ${res.video?.codec || 'video'} ${res.video?.width || ''}x${res.video?.height || ''}`);
          else toast(res.error || 'Could not reach that stream', 'err');
        } else {
          const p = payload();
          if (p.source === 'demo') { toast('Demo feeds always connect'); }
          else {
            // save-then-test is destructive; instead validate the URL shape here
            if (!/^(rtsp|rtsps|http|https):\/\//i.test(p.url)) throw new Error('URL must start with rtsp://, rtsps://, http:// or https://');
            toast('URL looks valid. Save the camera to run a full probe.');
          }
        }
      } catch (err) { errEl.textContent = err.message; errEl.classList.remove('hidden'); }
      finally { btn.disabled = false; btn.innerHTML = old; }
    };

    if (editing) {
      $('#cam-delete').onclick = async () => {
        if (!confirm(`Delete “${cam.name}”? Recordings and events for this camera are removed.`)) return;
        try {
          await api(`/cameras/${cam.id}`, { method: 'DELETE' });
          close(); toast('Camera deleted'); location.hash = '#/app'; renderDashboard($('#view'));
        } catch (err) { toast(err.message, 'err'); }
      };
    }

    $('#cam-form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#cam-save'); const errEl = $('#cam-error');
      errEl.classList.add('hidden'); btn.disabled = true;
      const old = btn.innerHTML; btn.innerHTML = `${I.refresh} Saving…`;
      try {
        const body = payload();
        if (editing) {
          if (!body.password) delete body.password;
          await api(`/cameras/${cam.id}`, { method: 'PATCH', body });
          toast('Camera updated');
        } else {
          const created = await api('/cameras', { method: 'POST', body });
          if (created.agentCommand) prompt('Run this on the car/robot (script: /agent/ntando-agent.sh on this site). Set SOURCE to your camera, e.g. /dev/video0 or rtsp://192.168.1.10/stream:', created.agentCommand);
          if (created.warning) toast(created.warning, 'err');
          else toast('Camera added — stream is warming up');
        }
        close();
        if (state.route.startsWith('#/app/cam/')) location.hash = '#/app';
        else renderDashboard($('#view'));
      } catch (err) {
        errEl.textContent = err.message;
        if (err.data?.upgrade) errEl.innerHTML += ` <a href="#/app/billing" style="color:#93b8ff;text-decoration:underline">See plans</a>`;
        errEl.classList.remove('hidden');
      } finally { btn.disabled = false; btn.innerHTML = old; }
    };
  }

  async function openCameraMenu(id) {
    const cam = state.cameras.find((c) => c.id === id);
    if (!cam) return;
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="backdrop"><div class="modal" style="width:min(420px,100%)">
      <div class="modal-head"><div><h3>${esc(cam.name)}</h3><p>${esc(cam.url || 'Demo feed')}</p></div><button class="modal-x" id="modal-close">${I.x}</button></div>
      <div class="modal-body">
        <div class="kv"><span>Status</span><strong>${cam.stream?.live ? 'Live' : cam.stream?.running ? 'Starting' : 'Stopped'}</strong></div>
        <div class="kv"><span>Source</span><strong>${esc(cam.source.toUpperCase())}</strong></div>
        <div class="kv"><span>Motion</span><strong>${cam.motionEnabled ? `On (${cam.motionSensitivity}/10)` : 'Off'}</strong></div>
        <div class="kv"><span>Recording</span><strong>${cam.recorder?.active ? 'Active' : 'Idle'}</strong></div>
        <div class="stack" style="gap:8px">
          <button class="btn btn-ghost btn-block btn-sm" id="m-watch">${I.play} Open live view</button>
          <button class="btn btn-ghost btn-block btn-sm" id="m-edit">${I.settings} Edit connection</button>
          <button class="btn btn-ghost btn-block btn-sm" id="m-motion">${I.bell} ${cam.motionEnabled ? 'Disable' : 'Enable'} motion alerts</button>
          <button class="btn btn-ghost btn-block btn-sm" id="m-rec">${I.film} ${cam.recorder?.active ? 'Stop recording' : 'Start recording'}</button>
          <button class="btn btn-ghost btn-block btn-sm" id="m-restart">${I.refresh} Restart stream</button>
        </div>
      </div>
    </div></div>`;
    const close = () => closeModal();
    $('#modal-close').onclick = close;
    $('#backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') close(); });
    $('#m-watch').onclick = () => { close(); location.hash = `#/app/cam/${cam.id}`; };
    $('#m-edit').onclick = () => { close(); openCameraModal(cam); };
    $('#m-restart').onclick = async () => {
      try { await api(`/cameras/${cam.id}/stop`, { method: 'POST' }); await api(`/cameras/${cam.id}/start`, { method: 'POST' }); close(); toast('Stream restarting'); renderDashboard($('#view')); }
      catch (err) { toast(err.message, 'err'); }
    };
    $('#m-motion').onclick = async () => {
      try {
        await api(`/cameras/${cam.id}/motion`, { method: 'POST', body: { enabled: !cam.motionEnabled, sensitivity: cam.motionSensitivity } });
        close(); toast(cam.motionEnabled ? 'Motion alerts off' : 'Motion alerts on'); renderDashboard($('#view'));
      } catch (err) { toast(err.message, 'err'); }
    };
    $('#m-rec').onclick = async () => {
      try {
        const on = !cam.recorder?.active;
        await api(`/cameras/${cam.id}/recordings/${on ? 'start' : 'stop'}`, { method: 'POST' });
        close(); toast(on ? 'Recording started' : 'Recording stopped'); renderDashboard($('#view'));
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  /* ---------------------------------------------------------------- player */
  function destroyPlayer() {
    if (state.hls) { try { state.hls.destroy(); } catch {} state.hls = null; }
    const v = $('#live-video');
    if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} }
    state.player = null;
  }

  async function renderPlayer(view, id) {
    const cam = state.cameras.find((c) => c.id === id) || (await loadCameras().then(() => state.cameras.find((c) => c.id === id)));
    if (!cam) {
      view.innerHTML = shell(`<div class="empty">${I.alert}<h3>Camera not found</h3><p>It may have been deleted.</p><a class="btn btn-ghost" href="#/app">Back to cameras</a></div>`, 'cameras');
      return;
    }
    view.innerHTML = shell(`
      <div class="app-head">
        <div><h1>${esc(cam.name)}</h1><p>${esc(cam.location || 'No location set')} · ${esc(cam.source.toUpperCase())} · ${esc(cam.bitrate)}</p></div>
        <div class="app-head-actions">
          <a class="btn btn-ghost btn-sm" href="#/app">← Back</a>
          <button class="btn btn-ghost btn-sm" id="p-snap">${I.download} Snapshot</button>
          <button class="btn btn-ghost btn-sm" id="p-edit">${I.settings} Settings</button>
        </div>
      </div>
      <div class="player-wrap">
        <div>
          <div class="player-stage" id="stage">
            <video id="live-video" controls autoplay muted playsinline></video>
            <div class="ph" id="player-ph">${I.camera}<span>Connecting to the stream…</span></div>
          </div>
          <div class="player-bar">
            <button class="btn btn-primary btn-sm" id="p-play">${I.play} Play</button>
            <button class="btn btn-ghost btn-sm" id="p-stop">${I.stop} Stop</button>
            <button class="btn btn-ghost btn-sm" id="p-full">${I.expand} Fullscreen</button>
            <span class="spacer"></span>
            <span class="chip ${cam.stream?.live ? 'on' : ''}" id="p-status">${cam.stream?.live ? 'LIVE' : 'OFFLINE'}</span>
            <span class="chip" id="p-latency">—</span>
          </div>
          <div class="panel" style="margin-top:14px">
            <h4>Motion events</h4>
            <div id="p-events" class="stack" style="gap:8px"><p class="muted" style="font-size:13px">Loading events…</p></div>
          </div>
        </div>
        <aside class="player-side">
          <div class="panel">
            <h4>Stream details</h4>
            <div class="kv"><span>Status</span><strong id="d-status">${cam.stream?.live ? 'Live' : cam.stream?.running ? 'Starting' : 'Stopped'}</strong></div>
            <div class="kv"><span>Resolution</span><strong id="d-res">${esc(cam.stream?.resolution || '—')}</strong></div>
            <div class="kv"><span>Uptime</span><strong id="d-up">${cam.stream?.uptime != null ? ago(cam.stream.uptime) : '—'}</strong></div>
            <div class="kv"><span>Restarts</span><strong id="d-restarts">${cam.stream?.restarts ?? 0}</strong></div>
            <div class="kv"><span>Motion</span><strong>${cam.motionEnabled ? 'Armed' : 'Off'}</strong></div>
            <div class="kv"><span>Recording</span><strong>${cam.recorder?.active ? 'Active' : 'Idle'}</strong></div>
          </div>
          <div class="panel">
            <h4>Controls</h4>
            <div class="stack" style="gap:7px">
              <button class="btn btn-ghost btn-block btn-sm" id="c-motion">${I.bell} ${cam.motionEnabled ? 'Disarm motion' : 'Arm motion'}</button>
              <button class="btn btn-ghost btn-block btn-sm" id="c-rec">${I.film} ${cam.recorder?.active ? 'Stop recording' : 'Start recording'}</button>
              <button class="btn btn-ghost btn-block btn-sm" id="c-restart">${I.refresh} Restart stream</button>
            </div>
          </div>
          <div class="panel">
            <h4>Stream log</h4>
            <div class="log" id="p-log"></div>
          </div>
        </aside>
      </div>
    `, 'cameras');

    const log = (msg) => {
      const el = $('#p-log'); if (!el) return;
      const row = document.createElement('div');
      row.innerHTML = `<time>${clock(new Date().toISOString())}</time><span>${esc(msg)}</span>`;
      el.prepend(row);
      while (el.children.length > 40) el.lastChild.remove();
    };

    const video = $('#live-video');
    const ph = $('#player-ph');

    async function attach() {
      try {
        log('Requesting stream token…');
        const s = await api(`/cameras/${cam.id}/stream`);
        log(`Token issued, ${s.status?.live ? 'playlist live' : 'waiting for first segment'}`);
        $('#p-latency').textContent = s.status?.live ? 'HLS' : 'warming up';
        const src = s.hlsUrl;
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = src;
          log('Native HLS playback (Safari/iOS)');
          video.play().catch(() => log('Autoplay blocked — press Play'));
        } else if (window.Hls && window.Hls.isSupported()) {
          if (state.hls) { try { state.hls.destroy(); } catch {} }
          const hls = new window.Hls({ lowLatencyMode: true, liveSyncDurationCount: 2, liveMaxLatencyDurationCount: 4, maxLiveSyncPlaybackRate: 1.5, maxBufferLength: 6, enableWorker: true });
          state.hls = hls;
          hls.loadSource(src);
          hls.attachMedia(video);
          hls.on(window.Hls.Events.MANIFEST_PARSED, () => { log('Manifest parsed — playing'); video.play().catch(() => {}); });
          hls.on(window.Hls.Events.LEVEL_LOADED, (_, d) => { if (d.details?.live) $('#p-latency').textContent = `${(d.details.targetduration || 1).toFixed(0)}s segments`; });
          hls.on(window.Hls.Events.ERROR, (_, d) => {
            if (!d.fatal) return;
            log(`Playback error: ${d.details}`);
            if (d.type === window.Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
            else if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
            else { log('Reloading in 4s…'); setTimeout(attach, 4000); }
          });
        } else {
          log('This browser cannot play HLS. Try Chrome, Edge or Safari.');
        }
        video.onplaying = () => { ph.style.display = 'none'; $('#p-status').textContent = 'LIVE'; $('#p-status').classList.add('on'); log('Video playing'); };
        video.onwaiting = () => log('Buffering…');
        video.onerror = () => log('Video element error');
      } catch (err) {
        log(`Failed: ${err.message}`);
        ph.innerHTML = `${I.alert}<span>${esc(err.message)}</span><button class="btn btn-ghost btn-sm" onclick="location.reload()">Retry</button>`;
      }
    }
    attach();

    $('#p-play').onclick = () => { video.play().catch(() => toast('Tap the video to start playback', 'err')); };
    $('#p-stop').onclick = async () => {
      try { await api(`/cameras/${cam.id}/stop`, { method: 'POST' }); toast('Stream stopped'); log('Stream stopped by user'); renderPlayer(view, id); }
      catch (err) { toast(err.message, 'err'); }
    };
    $('#p-full').onclick = () => { const st = $('#stage'); if (st.requestFullscreen) st.requestFullscreen(); };
    $('#p-edit').onclick = () => openCameraModal(cam);
    $('#p-snap').onclick = async () => {
      try {
        const res = await fetch(`/api/cameras/${cam.id}/snapshot`, { method: 'POST', headers: { Authorization: `Bearer ${state.token}` } });
        if (!res.ok) throw new Error('Snapshot failed');
        const blob = await res.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${cam.name.replace(/\s+/g, '-').toLowerCase()}-${Date.now()}.jpg`;
        a.click(); URL.revokeObjectURL(a.href);
        toast('Snapshot downloaded');
      } catch (err) { toast(err.message, 'err'); }
    };
    $('#c-motion').onclick = async () => {
      try {
        await api(`/cameras/${cam.id}/motion`, { method: 'POST', body: { enabled: !cam.motionEnabled, sensitivity: cam.motionSensitivity } });
        toast(cam.motionEnabled ? 'Motion disarmed' : 'Motion armed');
        await loadCameras(); renderPlayer(view, id);
      } catch (err) { toast(err.message, 'err'); }
    };
    $('#c-rec').onclick = async () => {
      try {
        const on = !cam.recorder?.active;
        await api(`/cameras/${cam.id}/recordings/${on ? 'start' : 'stop'}`, { method: 'POST' });
        toast(on ? 'Recording started' : 'Recording stopped');
        await loadCameras(); renderPlayer(view, id);
      } catch (err) { toast(err.message, 'err'); }
    };
    $('#c-restart').onclick = async () => {
      try { await api(`/cameras/${cam.id}/stop`, { method: 'POST' }); await api(`/cameras/${cam.id}/start`, { method: 'POST' }); log('Restart requested'); toast('Restarting stream'); setTimeout(() => renderPlayer(view, id), 1800); }
      catch (err) { toast(err.message, 'err'); }
    };

    const loadEvents = async () => {
      try {
        const { events } = await api(`/cameras/${cam.id}/events`);
        const el = $('#p-events'); if (!el) return;
        el.innerHTML = events.length
          ? events.slice(0, 8).map((e) => `<div class="row" style="justify-content:space-between;padding:8px 10px;border-radius:9px;background:rgba(8,13,24,.7);border:1px solid var(--line)">
              <div class="row" style="gap:9px"><span class="pill wait">${esc(e.type || 'motion')}</span><span style="font-size:12.5px">${esc(e.detail || 'Motion detected')}</span></div>
              <span class="dim" style="font-size:11.5px">${when(e.at)}</span>
            </div>`).join('')
          : '<p class="muted" style="font-size:13px">No motion events recorded yet. Arm motion detection to start logging.</p>';
      } catch {}
    };
    loadEvents();
    every(loadEvents, 15000);
    every(async () => {
      try {
        const { camera } = await api(`/cameras/${cam.id}`);
        $('#d-status').textContent = camera.stream?.live ? 'Live' : camera.stream?.running ? 'Starting' : 'Stopped';
        $('#d-res').textContent = camera.stream?.resolution || '—';
        $('#d-up').textContent = camera.stream?.uptime != null ? ago(camera.stream.uptime) : '—';
        $('#d-restarts').textContent = camera.stream?.restarts ?? 0;
      } catch {}
    }, 8000);
  }

  /* ---------------------------------------------------------------- alerts */
  async function renderAlerts(view) {
    view.innerHTML = shell(`<div class="app-head"><div><h1>Alerts</h1><p>Motion events across every camera</p></div></div><div class="skeleton" style="height:180px"></div>`, 'alerts');
    try {
      const { cameras } = await api('/cameras');
      const all = [];
      await Promise.all(cameras.map(async (c) => {
        try { const { events } = await api(`/cameras/${c.id}/events`); events.forEach((e) => all.push({ ...e, cameraName: c.name, cameraId: c.id })); } catch {}
      }));
      all.sort((a, b) => new Date(b.at) - new Date(a.at));
      const today = all.filter((e) => Date.now() - new Date(e.at).getTime() < 86400000).length;
      view.innerHTML = shell(`
        <div class="app-head">
          <div><h1>Alerts</h1><p>${all.length} motion events · ${today} in the last 24 hours</p></div>
          <div class="app-head-actions"><button class="btn btn-ghost btn-sm" id="a-refresh">${I.refresh} Refresh</button></div>
        </div>
        <div class="stat-grid">
          <div class="stat"><span>Total events</span><strong>${all.length}</strong><small>all time</small></div>
          <div class="stat"><span>Last 24h</span><strong style="color:var(--amber)">${today}</strong><small>recent activity</small></div>
          <div class="stat"><span>Armed cameras</span><strong>${cameras.filter((c) => c.motionEnabled).length}</strong><small>of ${cameras.length}</small></div>
        </div>
        ${all.length ? `<div class="table-wrap"><table>
          <thead><tr><th>When</th><th>Camera</th><th>Type</th><th>Detail</th><th></th></tr></thead>
          <tbody>${all.slice(0, 120).map((e) => `<tr>
            <td><div style="font-weight:600">${when(e.at)}</div><div class="dim" style="font-size:11px">${new Date(e.at).toLocaleString()}</div></td>
            <td>${esc(e.cameraName)}</td>
            <td><span class="pill wait">${esc(e.type || 'motion')}</span></td>
            <td class="muted">${esc(e.detail || 'Motion detected')}</td>
            <td><a class="btn btn-ghost btn-sm" href="#/app/cam/${e.cameraId}">View</a></td>
          </tr>`).join('')}</tbody>
        </table></div>`
        : `<div class="empty">${I.bell}<h3>No alerts yet</h3><p>Arm motion detection on a camera and events will appear here with a timestamp and snapshot.</p><a class="btn btn-primary" href="#/app">Go to cameras</a></div>`}
      `, 'alerts');
      $('#a-refresh').onclick = () => renderAlerts(view);
    } catch (err) {
      view.innerHTML = shell(`<div class="empty">${I.alert}<h3>Could not load alerts</h3><p>${esc(err.message)}</p></div>`, 'alerts');
    }
  }

  /* ------------------------------------------------------------ recordings */
  async function renderRecordings(view) {
    view.innerHTML = shell(`<div class="app-head"><div><h1>Recordings</h1><p>Rolling MP4 segments from your cameras</p></div></div><div class="skeleton" style="height:180px"></div>`, 'recordings');
    try {
      const { cameras, plan } = await api('/cameras');
      const groups = [];
      for (const c of cameras) {
        try { const r = await api(`/cameras/${c.id}/recordings`); groups.push({ camera: c, recordings: r.recordings || [], status: r.status }); } catch { groups.push({ camera: c, recordings: [], status: null }); }
      }
      const total = groups.reduce((n, g) => n + g.recordings.length, 0);
      const size = groups.reduce((n, g) => n + g.recordings.reduce((s, r) => s + (r.size || 0), 0), 0);
      view.innerHTML = shell(`
        <div class="app-head">
          <div><h1>Recordings</h1><p>${total} clips · ${bytes(size)} stored · ${esc(plan.name)} plan retention</p></div>
        </div>
        ${!plan.recording ? `<div class="panel" style="border-color:rgba(251,191,36,.35);margin-bottom:18px">
          <h4 style="color:var(--amber)">Recording is not included in your plan</h4>
          <p class="muted" style="font-size:13.5px;margin-bottom:12px">The ${esc(plan.name)} plan streams live video only. Upgrade to Home or higher for continuous recording with retention.</p>
          <a class="btn btn-primary btn-sm" href="#/app/billing">See plans</a>
        </div>` : ''}
        ${groups.map((g) => `<div class="panel" style="margin-bottom:16px">
          <div class="row" style="justify-content:space-between;margin-bottom:12px">
            <div><h4 style="margin:0">${esc(g.camera.name)}</h4><span class="dim" style="font-size:11.5px">${esc(g.camera.location || g.camera.source.toUpperCase())}</span></div>
            <div class="row" style="gap:6px">
              <span class="chip ${g.status?.active ? 'rec' : ''}">${g.status?.active ? 'RECORDING' : 'IDLE'}</span>
              <button class="btn btn-ghost btn-sm" data-rec-toggle="${g.camera.id}" data-on="${g.status?.active ? '1' : '0'}">${g.status?.active ? `${I.stop} Stop` : `${I.film} Record`}</button>
            </div>
          </div>
          ${g.recordings.length ? `<div class="table-wrap"><table style="min-width:520px">
            <thead><tr><th>File</th><th>Started</th><th>Size</th><th></th></tr></thead>
            <tbody>${g.recordings.slice(0, 30).map((r) => `<tr>
              <td class="mono" style="font-size:11.5px">${esc(r.name)}</td>
              <td class="muted">${when(r.createdAt)}</td>
              <td class="muted">${bytes(r.size)}</td>
              <td><div class="t-actions">
                <button class="btn btn-ghost btn-sm" data-play-rec="${g.camera.id}" data-file="${esc(r.name)}">${I.play} Play</button>
                <button class="btn-icon" data-del-rec="${g.camera.id}" data-file="${esc(r.name)}" title="Delete">${I.trash}</button>
              </div></td>
            </tr>`).join('')}</tbody>
          </table></div>` : `<p class="muted" style="font-size:13px">No clips yet.${plan.recording ? ' Start recording to capture this camera continuously.' : ''}</p>`}
        </div>`).join('') || `<div class="empty">${I.film}<h3>No cameras</h3><p>Add a camera before you can record.</p><a class="btn btn-primary" href="#/app">Go to cameras</a></div>`}
      `, 'recordings');

      $$('[data-rec-toggle]').forEach((b) => {
        b.onclick = async () => {
          const on = b.dataset.on !== '1';
          try { await api(`/cameras/${b.dataset.recToggle}/recordings/${on ? 'start' : 'stop'}`, { method: 'POST' }); toast(on ? 'Recording started' : 'Recording stopped'); renderRecordings(view); }
          catch (err) { toast(err.message, 'err'); }
        };
      });
      $$('[data-del-rec]').forEach((b) => {
        b.onclick = async () => {
          if (!confirm('Delete this recording?')) return;
          try { await api(`/cameras/${b.dataset.delRec}/recordings/${b.dataset.file}`, { method: 'DELETE' }); toast('Recording deleted'); renderRecordings(view); }
          catch (err) { toast(err.message, 'err'); }
        };
      });
      $$('[data-play-rec]').forEach((b) => {
        b.onclick = async () => {
          try {
            const s = await api(`/cameras/${b.dataset.playRec}/stream`);
            const url = `/api/media/recordings/${b.dataset.playRec}/${b.dataset.file}?token=${s.token}`;
            const root = $('#modal-root');
            root.innerHTML = `<div class="modal-backdrop" id="backdrop"><div class="modal" style="width:min(880px,100%)">
              <div class="modal-head"><div><h3>${esc(b.dataset.file)}</h3><p>Recorded clip</p></div><button class="modal-x" id="modal-close">${I.x}</button></div>
              <div class="modal-body"><video src="${url}" controls autoplay style="width:100%;border-radius:10px;background:#000"></video></div>
            </div></div>`;
            $('#modal-close').onclick = closeModal;
            $('#backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') closeModal(); });
          } catch (err) { toast(err.message, 'err'); }
        };
      });
    } catch (err) {
      view.innerHTML = shell(`<div class="empty">${I.alert}<h3>Could not load recordings</h3><p>${esc(err.message)}</p></div>`, 'recordings');
    }
  }

  /* ---------------------------------------------------------------- billing */
  async function renderBilling(view) {
    const plans = state.config?.plans || [];
    const u = state.user;
    view.innerHTML = shell(`
      <div class="app-head"><div><h1>Plans & billing</h1><p>Your plan is applied by the administrator after approval</p></div></div>
      <div class="panel" style="margin-bottom:22px">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div>
            <h4 style="margin-bottom:6px">Current plan</h4>
            <div class="row" style="gap:10px"><span class="pill info">${esc(u.planName)}</span><span class="muted" style="font-size:13px">${u.cameraLimit} camera${u.cameraLimit > 1 ? 's' : ''} · ${esc(u.status)}</span></div>
            ${u.requestedPlan ? `<p class="help" style="margin-top:10px">You requested <strong>${esc(plans.find((p) => p.id === u.requestedPlan)?.name || u.requestedPlan)}</strong> — waiting for administrator approval.</p>` : ''}
          </div>
          <span class="pill ok">${esc(u.status)}</span>
        </div>
      </div>
      <div class="pricing-grid">${plans.map((p) => planCard(p, { cta: false })).map((html, i) => {
        const p = plans[i];
        const current = p.id === u.plan;
        const requested = p.id === u.requestedPlan;
        return html.replace(/<\/article>$/, `<button class="btn ${current ? 'btn-ghost' : p.highlighted ? 'btn-primary' : 'btn-ghost'} btn-block" data-plan="${p.id}" ${current ? 'disabled' : ''}>${current ? 'Current plan' : requested ? 'Awaiting approval' : `Request ${esc(p.name)}`}</button></article>`);
      }).join('')}</div>
      <p class="pricing-note">Plan changes are not charged automatically. Ntando reviews each request, applies the plan, and contacts you about payment.</p>
    `, 'billing');

    $$('[data-plan]').forEach((b) => {
      b.onclick = async () => {
        try {
          const res = await api('/auth/request-plan', { method: 'POST', body: { plan: b.dataset.plan } });
          state.user = res.user;
          toast(res.message);
          renderBilling(view); renderNav();
        } catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  /* --------------------------------------------------------------- settings */
  function renderSettings(view) {
    const u = state.user;
    view.innerHTML = shell(`
      <div class="app-head"><div><h1>Settings</h1><p>Your profile, password and device install</p></div></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start">
        <form class="panel" id="profile-form">
          <h4>Profile</h4>
          <div class="stack" style="gap:12px">
            <div class="field"><label for="s-name">Display name</label><input class="input" id="s-name" value="${esc(u.name)}" /></div>
            <div class="field"><label for="s-email">Email</label><input class="input" id="s-email" value="${esc(u.email)}" disabled /></div>
            <div class="field"><label for="s-user">Username</label><input class="input" id="s-user" value="${esc(u.username || '—')}" disabled /></div>
            <button class="btn btn-primary btn-sm" type="submit">Save profile</button>
          </div>
        </form>
        <form class="panel" id="pass-form">
          <h4>Password</h4>
          <div class="stack" style="gap:12px">
            <div class="field"><label for="s-cur">Current password</label><input class="input" id="s-cur" type="password" autocomplete="current-password" /></div>
            <div class="field"><label for="s-new">New password</label><input class="input" id="s-new" type="password" autocomplete="new-password" placeholder="At least 8 characters" /></div>
            <button class="btn btn-primary btn-sm" type="submit">Change password</button>
          </div>
        </form>
        <div class="panel">
          <h4>Install on your devices</h4>
          <div class="stack" style="gap:14px">
            <div><strong style="font-size:13px">Android</strong><p class="help">Open this site in Chrome → menu → “Add to Home screen”. It installs as a standalone app with its own icon.</p></div>
            <div><strong style="font-size:13px">iPhone & iPad</strong><p class="help">Open in Safari → Share → “Add to Home Screen”. HLS plays natively, no extra app needed.</p></div>
            <div><strong style="font-size:13px">Windows / macOS / Linux</strong><p class="help">In Chrome or Edge, click the install icon in the address bar. On desktop it opens in its own window.</p></div>
          </div>
        </div>
        <div class="panel">
          <h4>Account</h4>
          <div class="kv"><span>Plan</span><strong>${esc(u.planName)}</strong></div>
          <div class="kv"><span>Camera limit</span><strong>${u.cameraLimit}</strong></div>
          <div class="kv"><span>Status</span><strong>${esc(u.status)}</strong></div>
          <div class="kv"><span>Member since</span><strong>${when(u.createdAt)}</strong></div>
          <div class="kv"><span>Last sign-in</span><strong>${when(u.lastLoginAt)}</strong></div>
          <button class="btn btn-danger btn-sm btn-block" id="s-logout" style="margin-top:14px">${I.logout} Sign out</button>
        </div>
      </div>
    `, 'settings');

    $('#profile-form').onsubmit = async (e) => {
      e.preventDefault();
      try { const { user } = await api('/auth/me', { method: 'PATCH', body: { name: $('#s-name').value.trim() } }); state.user = user; toast('Profile updated'); renderNav(); }
      catch (err) { toast(err.message, 'err'); }
    };
    $('#pass-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/auth/me', { method: 'PATCH', body: { currentPassword: $('#s-cur').value, password: $('#s-new').value } });
        toast('Password changed'); $('#s-cur').value = ''; $('#s-new').value = '';
      } catch (err) { toast(err.message, 'err'); }
    };
    $('#s-logout').onclick = logout;
  }

  /* ----------------------------------------------------------------- admin */
  async function renderAdmin(view) {
    if (state.user?.role !== 'admin') {
      view.innerHTML = shell(`<div class="empty">${I.lock}<h3>Administrator access required</h3><p>This area is restricted to the gateway owner.</p><a class="btn btn-ghost" href="#/app">Back to cameras</a></div>`, 'admin');
      return;
    }
    view.innerHTML = shell(`<div class="app-head"><div><h1>Admin console</h1><p>Loading gateway state…</p></div></div><div class="skeleton" style="height:220px"></div>`, 'admin');
    try {
      const ov = await api('/admin/overview');
      state.admin = ov;
      const s = ov.stats;
      view.innerHTML = shell(`
        <div class="app-head">
          <div><h1>Admin console</h1><p>Signed in as ${esc(state.user.name)} · gateway owner</p></div>
          <div class="app-head-actions">
            <button class="btn btn-ghost btn-sm" id="ad-backup" title="Download db.json">${I.download} Backup</button>
            <button class="btn btn-ghost btn-sm" id="ad-snapshot" title="Copy DB_SNAPSHOT value">${I.copy} Snapshot</button>
            <button class="btn btn-ghost btn-sm" id="ad-refresh">${I.refresh} Refresh</button>
          </div>
        </div>
        <div class="stat-grid">
          <div class="stat"><span>Users</span><strong>${s.users}</strong><small>${s.pending} awaiting approval</small></div>
          <div class="stat"><span>Cameras</span><strong>${s.cameras}</strong><small>${s.liveStreams} live streams</small></div>
          <div class="stat"><span>Events</span><strong>${s.events}</strong><small>motion records</small></div>
          <div class="stat"><span>Storage</span><strong>${bytes(s.storage?.bytes ?? s.storage ?? 0)}</strong><small>${s.storage?.files ?? 0} clips on disk</small></div>
          <div class="stat"><span>MRR</span><strong style="color:var(--green)">$${s.mrr.toFixed(2)}</strong><small>approved plans</small></div>
        </div>
        <div class="tabs">
          <button class="tab ${state.adminTab === 'approvals' ? 'active' : ''}" data-tab="approvals">Approvals ${s.pending ? `<span class="badge">${s.pending}</span>` : ''}</button>
          <button class="tab ${state.adminTab === 'users' ? 'active' : ''}" data-tab="users">Users</button>
          <button class="tab ${state.adminTab === 'cameras' ? 'active' : ''}" data-tab="cameras">Cameras</button>
          <button class="tab ${state.adminTab === 'audit' ? 'active' : ''}" data-tab="audit">Audit log</button>
        </div>
        <div id="admin-body"></div>
      `, 'admin');

      $('#ad-refresh').onclick = () => renderAdmin(view);
      $('#ad-backup').onclick = async () => {
        try {
          const res = await fetch('/api/admin/backup', { headers: { authorization: `Bearer ${state.token}` } });
          if (!res.ok) throw new Error('Backup failed');
          const blob = await res.blob();
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `ntandomods-backup-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(a.href);
          toast('Backup downloaded');
        } catch (err) { toast(err.message, 'err'); }
      };
      $('#ad-snapshot').onclick = async () => {
        try {
          const snap = await api('/admin/snapshot');
          openModal('Free-tier snapshot', `
            <p class="muted" style="font-size:13.5px;margin-bottom:12px">
              Free hosting has no disk, so accounts and cameras reset on every redeploy.
              Paste this value into the <span class="mono">${esc(snap.envVar)}</span> environment variable
              to restore ${snap.counts.users} users and ${snap.counts.cameras} cameras on the next boot.
            </p>
            <textarea class="input mono" id="snap-val" rows="8" style="font-size:11px;resize:vertical" readonly>${esc(snap.base64)}</textarea>
            <div class="row" style="gap:8px;margin-top:12px">
              <button class="btn btn-primary btn-sm" id="snap-copy">${I.copy} Copy value</button>
              <span class="dim" style="font-size:11.5px">${bytes(snap.bytes)} of base64</span>
            </div>
            <p class="dim" style="font-size:11.5px;margin-top:12px">${esc(snap.instructions)}</p>
          `);
          $('#snap-copy').onclick = async () => {
            const el = $('#snap-val');
            el.select();
            try { await navigator.clipboard.writeText(el.value); toast('Snapshot copied'); }
            catch { document.execCommand('copy'); toast('Snapshot copied'); }
          };
        } catch (err) { toast(err.message, 'err'); }
      };
      $$('.tab').forEach((t) => { t.onclick = () => { state.adminTab = t.dataset.tab; renderAdmin(view); }; });
      renderAdminBody();
    } catch (err) {
      view.innerHTML = shell(`<div class="empty">${I.alert}<h3>Could not load admin data</h3><p>${esc(err.message)}</p></div>`, 'admin');
    }
  }

  function renderAdminBody() {
    const body = $('#admin-body');
    if (!body || !state.admin) return;
    const ov = state.admin;
    const plans = ov.plans || [];

    if (state.adminTab === 'approvals') {
      body.innerHTML = ov.pending.length ? `<div class="stack">${ov.pending.map((u) => `
        <div class="panel" style="display:flex;flex-wrap:wrap;gap:14px;justify-content:space-between;align-items:center">
          <div>
            <div class="row" style="gap:8px"><strong style="font-size:14.5px">${esc(u.name)}</strong><span class="pill wait">pending</span></div>
            <div class="dim" style="font-size:12px">${esc(u.email)}${u.username ? ` · @${esc(u.username)}` : ''} · requested ${esc(u.requestedPlan ? plans.find((p) => p.id === u.requestedPlan)?.name || u.requestedPlan : u.planName)}</div>
            <div class="dim" style="font-size:11.5px;margin-top:2px">Signed up ${when(u.createdAt)}</div>
          </div>
          <div class="row" style="gap:7px">
            <select class="input" style="width:auto;padding:7px 32px 7px 11px;font-size:12.5px" data-plan-select="${u.id}">
              ${plans.map((p) => `<option value="${p.id}" ${(u.requestedPlan || u.plan) === p.id ? 'selected' : ''}>${esc(p.name)} — ${p.price === 0 ? 'Free' : `$${p.price}/mo`}</option>`).join('')}
            </select>
            <button class="btn btn-primary btn-sm" data-approve="${u.id}">${I.check} Approve</button>
            <button class="btn btn-danger btn-sm" data-reject="${u.id}">${I.x} Reject</button>
          </div>
        </div>`).join('')}</div>`
        : `<div class="empty">${I.check}<h3>Nothing waiting</h3><p>Every account has been reviewed. New sign-ups will appear here for approval.</p></div>`;
      $$('[data-approve]').forEach((b) => {
        b.onclick = async () => {
          const plan = $(`[data-plan-select="${b.dataset.approve}"]`)?.value;
          try { await api(`/admin/users/${b.dataset.approve}/approve`, { method: 'POST', body: { plan } }); toast('User approved'); renderAdmin($('#view')); }
          catch (err) { toast(err.message, 'err'); }
        };
      });
      $$('[data-reject]').forEach((b) => {
        b.onclick = async () => {
          if (!confirm('Reject and delete this request?')) return;
          try { await api(`/admin/users/${b.dataset.reject}`, { method: 'DELETE' }); toast('Request rejected'); renderAdmin($('#view')); }
          catch (err) { toast(err.message, 'err'); }
        };
      });
      return;
    }

    if (state.adminTab === 'users') {
      api('/admin/users').then(({ users }) => {
        body.innerHTML = `<div style="margin-bottom:12px"><button class="btn btn-primary btn-sm" id="add-user">${I.plus} Add user</button></div><div class="table-wrap"><table>
          <thead><tr><th>User</th><th>Plan</th><th>Cameras</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
          <tbody>${users.map((u) => `<tr>
            <td><div style="font-weight:600">${esc(u.name)}${u.role === 'admin' ? ' <span class="pill info">admin</span>' : ''}</div><div class="dim" style="font-size:11.5px">${esc(u.email)}</div></td>
            <td><select class="input" style="width:auto;padding:5px 28px 5px 9px;font-size:12px" data-uplan="${u.id}">${plans.map((p) => `<option value="${p.id}" ${u.plan === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></td>
            <td class="muted">${u.cameraCount}</td>
            <td><span class="pill ${u.status === 'approved' ? 'ok' : u.status === 'pending' ? 'wait' : 'bad'}">${esc(u.status)}</span></td>
            <td class="muted">${when(u.createdAt)}</td>
            <td><div class="t-actions">
              ${u.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-uapprove="${u.id}">Approve</button>` : ''}
              ${u.status === 'suspended' ? `<button class="btn btn-ghost btn-sm" data-ureinstate="${u.id}">Reinstate</button>` : (u.id !== state.user.id ? `<button class="btn btn-ghost btn-sm" data-ususpend="${u.id}">Suspend</button>` : '')}
              ${u.id !== state.user.id ? `<button class="btn-icon" data-udel="${u.id}" title="Delete user">${I.trash}</button>` : ''}
            </div></td>
          </tr>`).join('')}</tbody>
        </table></div>`;
        $$('[data-uplan]').forEach((sel) => {
          sel.onchange = async () => {
            try { await api(`/admin/users/${sel.dataset.uplan}/plan`, { method: 'POST', body: { plan: sel.value } }); toast('Plan updated'); renderAdmin($('#view')); }
            catch (err) { toast(err.message, 'err'); }
          };
        });
        $$('[data-uapprove]').forEach((b) => { b.onclick = async () => { try { await api(`/admin/users/${b.dataset.uapprove}/approve`, { method: 'POST', body: {} }); toast('Approved'); renderAdmin($('#view')); } catch (e) { toast(e.message, 'err'); } }; });
        $$('[data-ususpend]').forEach((b) => { b.onclick = async () => { try { await api(`/admin/users/${b.dataset.ususpend}/suspend`, { method: 'POST' }); toast('User suspended'); renderAdmin($('#view')); } catch (e) { toast(e.message, 'err'); } }; });
        $$('[data-ureinstate]').forEach((b) => { b.onclick = async () => { try { await api(`/admin/users/${b.dataset.ureinstate}/reinstate`, { method: 'POST' }); toast('User reinstated'); renderAdmin($('#view')); } catch (e) { toast(e.message, 'err'); } }; });
        $('#add-user').onclick = async () => {
          const username = (prompt('Username for the new user (3-24 letters/numbers):') || '').trim(); if (!username) return;
          const password = prompt('Password for them (min 8 characters):') || ''; if (!password) return;
          const email = (prompt('Email (optional, leave blank to skip):') || '').trim();
          const plan = (prompt('Plan: starter, home, pro or business', 'starter') || 'starter').trim().toLowerCase();
          try { await api('/admin/users', { method: 'POST', body: { username, password, email, plan } }); alert(`User created.\n\nGive them this login:\nUsername: ${username}\nPassword: ${password}`); renderAdmin($('#view')); }
          catch (e) { toast(e.message, 'err'); }
        };
        $$('[data-udel]').forEach((b) => { b.onclick = async () => { if (!confirm('Delete this user and all their cameras?')) return; try { await api(`/admin/users/${b.dataset.udel}`, { method: 'DELETE' }); toast('User deleted'); renderAdmin($('#view')); } catch (e) { toast(e.message, 'err'); } }; });
      }).catch((err) => { body.innerHTML = `<div class="empty">${I.alert}<p>${esc(err.message)}</p></div>`; });
      return;
    }

    if (state.adminTab === 'cameras') {
      api('/admin/cameras').then(({ cameras }) => {
        body.innerHTML = cameras.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Camera</th><th>Owner</th><th>Source</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${cameras.map((c) => `<tr>
            <td><div style="font-weight:600">${esc(c.name)}</div><div class="dim" style="font-size:11.5px">${esc(c.location || '—')}</div></td>
            <td class="muted">${esc(c.ownerName || c.ownerEmail || '—')}</td>
            <td><span class="chip">${esc(c.source)}</span></td>
            <td><span class="pill ${c.stream?.live ? 'ok' : 'mute'}">${c.stream?.live ? 'live' : c.stream?.running ? 'starting' : 'offline'}</span></td>
            <td><button class="btn btn-ghost btn-sm" data-camstop="${c.id}" ${c.stream?.running ? '' : 'disabled'}>Stop stream</button></td>
          </tr>`).join('')}</tbody>
        </table></div>` : `<div class="empty">${I.camera}<h3>No cameras on this gateway</h3></div>`;
        $$('[data-camstop]').forEach((b) => { b.onclick = async () => { try { await api(`/admin/cameras/${b.dataset.camstop}/stop`, { method: 'POST' }); toast('Stream stopped'); renderAdmin($('#view')); } catch (e) { toast(e.message, 'err'); } }; });
      }).catch((err) => { body.innerHTML = `<div class="empty">${I.alert}<p>${esc(err.message)}</p></div>`; });
      return;
    }

    body.innerHTML = `<div class="table-wrap"><table style="min-width:560px">
      <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
      <tbody>${ov.audit.map((a) => `<tr>
        <td class="muted" style="white-space:nowrap">${when(a.at)}</td>
        <td class="mono" style="font-size:11.5px">${esc(a.actor || 'system')}</td>
        <td><span class="pill info">${esc(a.action)}</span></td>
        <td class="muted">${esc(a.detail || '')}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="muted">No audit entries yet.</td></tr>'}</tbody>
    </table></div>`;
  }

  /* ------------------------------------------------------------------ boot */
  async function boot() {
    $('#year').textContent = new Date().getFullYear();
    try { state.config = await api('/auth/config'); } catch { state.config = { plans: [], brand: 'NtandoMods' }; }
    if (state.token) await bootstrapSession();
    window.addEventListener('hashchange', router);
    router();
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
    }
  }

  boot();
})();
