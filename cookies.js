(function(){
'use strict';
if(window.CuboCookies) return;
const key='cubo-cookie-consent-v1';
let pref=null;
try {const p=JSON.parse(localStorage.getItem(key)); if(p&&typeof p.analytics==='boolean'&&typeof p.ads==='boolean') pref=p;} catch(e){}
function apply(p){
 const a=p&&p.analytics?'granted':'denied', d=p&&p.ads?'granted':'denied';
 if(typeof window.clarity==='function') window.clarity('consentv2',{analytics_Storage:a,ad_Storage:d});
 if(typeof window.gtag==='function') window.gtag('consent','update',{analytics_storage:a,ad_storage:d,ad_user_data:d,ad_personalization:d});
}
let newsletterTimer;
function holdNewsletter(){clearTimeout(newsletterTimer);document.documentElement.classList.add('cc-newsletter-hold');}
function releaseNewsletter(){clearTimeout(newsletterTimer);newsletterTimer=setTimeout(()=>document.documentElement.classList.remove('cc-newsletter-hold'),5000);}
if(!pref)holdNewsletter();
apply(pref);
function init(){
 const root=document.createElement('div');root.id='cubo-consent';
 root.innerHTML=`<button class="cc-open" type="button" aria-label="Preferencias de cookies">⚙ Cookies</button><section class="cc-panel" role="region" aria-label="Preferencias de privacidad" hidden><h2>Utilizamos cookies</h2><p>Usamos cookies necesarias y, con tu permiso, de análisis y publicidad. <a class="cc-privacy" hidden>Política de privacidad</a></p><div class="cc-actions"><button type="button" data-action="accept">Aceptar todas</button><button type="button" data-action="reject">Rechazar opcionales</button><button type="button" data-action="custom">Configurar</button></div><div class="cc-options" hidden><label><input type="checkbox" checked disabled> Necesarias (siempre activas)</label><label><input type="checkbox" name="analytics"> Análisis de navegación</label><label><input type="checkbox" name="ads"> Publicidad</label><button type="button" data-action="save">Guardar preferencias</button></div></section>`;
 const privacy=[...document.querySelectorAll('a[href]')].find(a=>/pol[ií]tica de privacidad/i.test(a.textContent));
 if(privacy){const link=root.querySelector('.cc-privacy');link.href=privacy.href;link.hidden=false;}
 document.body.appendChild(root);
 const panel=root.querySelector('.cc-panel'), opts=root.querySelector('.cc-options'), open=root.querySelector('.cc-open');
 function show(){holdNewsletter();panel.hidden=false;open.hidden=true;opts.hidden=true;root.querySelector('[name=analytics]').checked=!!(pref&&pref.analytics);root.querySelector('[name=ads]').checked=!!(pref&&pref.ads);panel.querySelector('button').focus();}
 function save(p){pref=p;try{localStorage.setItem(key,JSON.stringify(p));}catch(e){} apply(p);panel.hidden=true;open.hidden=false;releaseNewsletter();open.focus();}
 open.addEventListener('click',show);
 root.addEventListener('click',e=>{const action=e.target.dataset.action;if(action==='accept')save({analytics:true,ads:true});if(action==='reject')save({analytics:false,ads:false});if(action==='custom')opts.hidden=!opts.hidden;if(action==='save')save({analytics:root.querySelector('[name=analytics]').checked,ads:root.querySelector('[name=ads]').checked});});
 if(!pref)show();
}
window.CuboCookies={getPreferences:()=>pref,refresh:()=>apply(pref)};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

/* ── Extension de telemetria desacoplada (no altera el bloque anterior) ── */
(function () {
  'use strict';
  if (window.__ecmCollectorLoaded) return;
  window.__ecmCollectorLoaded = true;

  const COLLECTOR_ENDPOINT = 'https://poleaapp.com/api/collect';
  const SITE_NAME = 'elcubomagicomdf.com.ar';
  const CONSENT_KEY = 'cubo-cookie-consent-v1';

  const SID_KEY = 'ecm_sid_v1';
  const VID_KEY = 'ecm_vid_v1';
  const ATTR_KEY = 'ecm_attr_v1';
  const SEQ_KEY = 'ecm_seq_v1';

  let initialized = false;
  let queue = [];
  let flushTimer = null;
  let tickTimer = null;

  let sessionId = null;
  let visitorId = null;
  let attribution = null;
  let seq = 0;
  const sessionStartPerf = performance.now();
  let pageEnterPerf = performance.now();
  let activeMs = 0;
  let lastTickPerf = performance.now();
  let maxScrollPct = 0;
  const firedScrolls = new Set();

  function getConsent() {
    if (window.CuboCookies && typeof window.CuboCookies.getPreferences === 'function') {
      return window.CuboCookies.getPreferences();
    }
    try {
      return JSON.parse(localStorage.getItem(CONSENT_KEY));
    } catch (e) {
      return null;
    }
  }

  function canTrack() {
    const p = getConsent();
    return Boolean(p && p.analytics === true);
  }

  function getOrCreate(storage, key, factory) {
    try {
      let val = storage.getItem(key);
      if (!val) {
        val = factory();
        storage.setItem(key, val);
      }
      return val;
    } catch (e) {
      return factory();
    }
  }

  function extractAttribution() {
    const params = new URLSearchParams(location.search);
    const keys = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'gclid',
      'fbclid',
      'ttclid',
    ];
    const utms = {};
    for (const k of keys) {
      const v = params.get(k);
      if (v) utms[k] = v;
    }
    return {
      ...utms,
      landing_url: location.href,
      initial_referrer: document.referrer || null,
      captured_at: new Date().toISOString(),
    };
  }

  function nextSeq() {
    seq += 1;
    try {
      sessionStorage.setItem(SEQ_KEY, String(seq));
    } catch (e) {}
    return seq;
  }

  function getDeviceType() {
    const w = window.innerWidth || screen.width || 0;
    if (w <= 768) return 'mobile';
    if (w <= 1024) return 'tablet';
    return 'desktop';
  }

  function updateActiveTime() {
    const now = performance.now();
    if (document.visibilityState === 'visible') {
      activeMs += now - lastTickPerf;
    }
    lastTickPerf = now;
  }

  function track(eventType, props = {}) {
    if (!canTrack()) return;
    updateActiveTime();

    queue.push({
      event_id: crypto.randomUUID(),
      seq: nextSeq(),
      event_type: eventType,
      ts: new Date().toISOString(),
      elapsed_ms: Math.round(performance.now() - sessionStartPerf),
      url: location.href,
      path: location.pathname,
      referrer: document.referrer || null,
      session_id: sessionId,
      visitor_id: visitorId,
      device_type: getDeviceType(),
      attribution,
      props,
    });

    if (queue.length >= 20) flush();
  }

  function flush() {
    if (!canTrack() || !queue.length) return;
    updateActiveTime();

    const payload = JSON.stringify({
      site: SITE_NAME,
      sent_at: new Date().toISOString(),
      events: queue.splice(0, queue.length),
    });

    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      if (navigator.sendBeacon(COLLECTOR_ENDPOINT, blob)) return;
    }

    fetch(COLLECTOR_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }

  function onScroll() {
    if (!canTrack()) return;
    const doc = document.documentElement;
    if (doc.scrollHeight - window.innerHeight <= 0) return;

    const pct = Math.min(
      100,
      Math.round(((window.scrollY + window.innerHeight) / doc.scrollHeight) * 100)
    );
    if (pct > maxScrollPct) maxScrollPct = pct;

    for (const milestone of [25, 50, 75, 90]) {
      if (pct >= milestone && !firedScrolls.has(milestone)) {
        firedScrolls.add(milestone);
        track('scroll_milestone', { milestone, max_scroll_pct: maxScrollPct });
      }
    }
  }

  function onClick(e) {
    if (!canTrack()) return;
    const el = e.target.closest('a, button, [role="button"], [data-track]');
    if (!el) return;

    const text = (el.innerText || el.getAttribute('aria-label') || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 80);
    const href = el.getAttribute('href') || null;
    const lowerText = text.toLowerCase();
    const lowerHref = (href || '').toLowerCase();

    let funnelHint = null;
    if (
      lowerHref.includes('checkout') ||
      lowerText.includes('finalizar compra') ||
      lowerText.includes('iniciar compra')
    ) {
      funnelHint = 'begin_checkout';
    } else if (
      lowerText.includes('agregar') ||
      lowerText.includes('añadir') ||
      lowerText.includes('comprar')
    ) {
      funnelHint = 'add_or_buy_click';
    } else if (lowerHref.includes('wa.me') || lowerHref.includes('whatsapp')) {
      funnelHint = 'whatsapp_click';
    } else if (lowerHref.includes('mercadopago')) {
      funnelHint = 'mercadopago_click';
    }

    track('click', {
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      text,
      href,
      track: el.getAttribute('data-track') || null,
      funnel_hint: funnelHint,
    });

    if (funnelHint === 'begin_checkout') {
      track('begin_checkout', { source: 'click', href, text });
    }
  }

  function onSubmit(e) {
    if (!canTrack()) return;
    const form = e.target;
    if (!form || !(form instanceof HTMLFormElement)) return;
    track('form_submit', {
      form_id: form.id || null,
      action: form.getAttribute('action') || null,
      method: (form.getAttribute('method') || 'GET').toUpperCase(),
    });
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (canTrack()) {
        track('page_exit', {
          time_on_page_ms: Math.round(performance.now() - pageEnterPerf),
          active_ms: Math.round(activeMs),
          max_scroll_pct: maxScrollPct,
        });
        flush();
      }
    } else {
      pageEnterPerf = performance.now();
      activeMs = 0;
      lastTickPerf = performance.now();
    }
  }

  function syncState() {
    const p = getConsent();
    if (p && p.analytics === true) {
      if (!initialized) {
        const isNewSession = !sessionStorage.getItem(SID_KEY);
        sessionId = getOrCreate(sessionStorage, SID_KEY, () => crypto.randomUUID());
        visitorId = getOrCreate(localStorage, VID_KEY, () => crypto.randomUUID());
        attribution = JSON.parse(
          getOrCreate(sessionStorage, ATTR_KEY, () => JSON.stringify(extractAttribution()))
        );
        seq = Number(sessionStorage.getItem(SEQ_KEY) || '0');
        pageEnterPerf = performance.now();
        lastTickPerf = performance.now();

        window.addEventListener('scroll', onScroll, { passive: true });
        document.addEventListener('click', onClick, { passive: true });
        document.addEventListener('submit', onSubmit, { passive: true });
        document.addEventListener('visibilitychange', onVisibilityChange);

        tickTimer = setInterval(updateActiveTime, 1000);
        flushTimer = setInterval(flush, 3000);
        initialized = true;

        if (isNewSession) {
          track('session_start', {
            viewport_w: window.innerWidth,
            viewport_h: window.innerHeight,
            lang: navigator.language || null,
          });
        }
        track('page_view', {
          title: document.title,
          search: location.search || null,
        });
      }
    } else {
      queue = [];
      if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
      if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
      if (p && p.analytics === false) {
        try {
          localStorage.removeItem(VID_KEY);
          sessionStorage.removeItem(SID_KEY);
          sessionStorage.removeItem(ATTR_KEY);
          sessionStorage.removeItem(SEQ_KEY);
        } catch (e) {}
      }
    }
  }

  // Reacciona inmediatamente cuando el usuario toca Aceptar / Rechazar / Guardar en #cubo-consent
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest('#cubo-consent [data-action]')) {
      setTimeout(syncState, 0);
    }
  }, { passive: true });

  syncState();
})();