/* Waseem PDF Studio: optional, consent-first GA4 page measurement. */
(function () {
  'use strict';
  const ID = 'G-61WV46D9P8';
  const HOST = 'waseemtechworld.pythonanywhere.com';
  const KEY = 'wps_analytics_consent_v1';
  const DISABLE = 'ga-disable-' + ID;
  const valid = ['/', '/privacy.html', '/tools/blur-to-hd/', '/tools/cdr-older-version/', '/tools/compress-pdf/', '/tools/edit-pdf/', '/tools/excel-to-pdf/', '/tools/excel-to-word/', '/tools/image-editor/', '/tools/inpage-older-version/', '/tools/inpage-to-word/', '/tools/jpg-to-pdf/', '/tools/merge-pdf/', '/tools/pdf-to-excel/', '/tools/pdf-to-jpg/', '/tools/pdf-to-powerpoint/', '/tools/pdf-to-word/', '/tools/powerpoint-to-pdf/', '/tools/rotate-pdf/', '/tools/sign-pdf/', '/tools/split-pdf/', '/tools/watermark-pdf/', '/tools/word-to-pdf/'];
  if (location.hostname !== HOST || location.protocol !== 'https:' || !valid.includes(location.pathname)) return;
  if (window.__wpsConsentInitialized) return;
  window.__wpsConsentInitialized = true;
  window[DISABLE] = true;
  let started = false;
  const pageTitle = document.title;
  const pageLocation = location.origin + location.pathname;
  let referrer = '';
  try { if (document.referrer) referrer = new URL(document.referrer).origin + '/'; } catch (_) {}
  function read() {
    try { return localStorage.getItem(KEY); } catch (_) { return null; }
  }
  function save(value) {
    try { localStorage.setItem(KEY, value); } catch (_) {}
  }
  function clearCookies() {
    ['_ga', '_ga_' + ID.slice(2)].forEach(function (name) {
      document.cookie = name + '=; Max-Age=0; Path=/; SameSite=Lax; Secure';
      document.cookie = name + '=; Max-Age=0; Path=/; Domain=' + HOST + '; SameSite=Lax; Secure';
    });
  }
  function enable() {
    if (started) return;
    started = true;
    window[DISABLE] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'});
    window.gtag('consent', 'update', {analytics_storage:'granted', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'});
    window.gtag('js', new Date());
    window.gtag('config', ID, {send_page_view:false, allow_google_signals:false, allow_ad_personalization_signals:false, cookie_domain:'none', cookie_flags:'SameSite=Lax;Secure', page_location:pageLocation, page_referrer:referrer, page_title:pageTitle});
    window.gtag('event', 'page_view', {send_to:ID, page_location:pageLocation, page_referrer:referrer, page_title:pageTitle});
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.appendChild(script);
  }
  function stop() {
    window[DISABLE] = true;
    clearCookies();
    if (started) location.reload();
  }
  function button(label, action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.style.cssText = 'font:inherit;cursor:pointer;padding:8px 15px;border:1px solid #163e32;border-radius:6px;background:#fff;color:#163e32;margin:4px;';
    b.addEventListener('click', action);
    return b;
  }
  function init() {
    const footer = document.createElement('div');
    footer.style.cssText = 'text-align:center;padding:12px;font:14px system-ui,sans-serif;';
    const privacy = document.createElement('a'); privacy.href = '/privacy.html'; privacy.textContent = 'Privacy Policy';
    footer.appendChild(privacy);
    const panel = document.createElement('section');
    panel.setAttribute('aria-label', 'Analytics cookie preferences');
    panel.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;max-width:620px;margin:auto;z-index:10000;background:#fff;color:#172e26;border:1px solid #163e32;border-radius:12px;padding:16px;box-shadow:0 4px 20px #0003;font:15px/1.5 system-ui,sans-serif;box-sizing:border-box;';
    panel.hidden = true;
    const title = document.createElement('strong'); title.textContent = 'Analytics Preferences';
    const desc = document.createElement('p'); desc.textContent = 'Optional analytics cookies help us understand website traffic. Accept or reject analytics. All PDF tools remain available either way.';
    const more = document.createElement('a'); more.href = '/privacy.html'; more.textContent = 'Privacy Policy';
    panel.append(title, desc, more, document.createElement('br'));
    const accept = button('Accept analytics', function () { save('accepted'); panel.hidden = true; enable(); });
    const reject = button('Reject analytics', function () { save('rejected'); panel.hidden = true; stop(); });
    panel.append(reject, accept);
    footer.appendChild(button('Analytics Preferences', function () { panel.hidden = !panel.hidden; if (!panel.hidden) reject.focus(); }));
    document.body.append(footer, panel);
    const preference = read();
    if (preference === 'accepted') enable();
    else if (preference === 'rejected') clearCookies();
    else { clearCookies(); panel.hidden = false; }
    window.addEventListener('storage', function (event) {
      if (event.key !== KEY && event.key !== null) return;
      if (read() !== 'accepted') { panel.hidden = read() === 'rejected'; stop(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
