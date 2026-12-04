import { onPageLoad } from './page-lifecycle';
import type { TrainingEvent } from './training';

const containerId = 'GTM-M75GZ5DM';
const consentKey = 'matura:analytics-consent:v1';
const consentLifetime = 180 * 24 * 60 * 60 * 1000;
const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_term', 'utm_content'];

type Choice = 'granted' | 'denied';
type Consent = { choice: Choice; expires: number };
type PageContext = { page_location: string; page_referrer: string; page_title: string };
type AnalyticsWindow = Window & { dataLayer?: unknown[] };

function readConsent(): Consent | undefined {
  try {
    const consent = JSON.parse(localStorage.getItem(consentKey) ?? 'null');
    if ((consent?.choice === 'granted' || consent?.choice === 'denied') &&
        typeof consent.expires === 'number' && consent.expires > Date.now()) {
      return consent;
    }
  } catch {
    // Browsers can block storage, or the saved preference can be invalid.
  }
}

function pageLocation(landingCampaign?: URLSearchParams) {
  const current = new URL(location.href);
  const clean = new URL(current.origin);
  clean.pathname = current.pathname;
  for (const key of campaignKeys) {
    const value = current.searchParams.get(key) ?? landingCampaign?.get(key);
    if (value && /^[\p{L}\p{N} _.,+~-]{1,100}$/u.test(value)) clean.searchParams.set(key, value);
  }
  return clean.href;
}

function cleanReferrer(url: string) {
  if (!url) return '';
  const referrer = new URL(url);
  return referrer.origin === location.origin ? referrer.origin + referrer.pathname : referrer.origin + '/';
}

function clearCookies(measurementId: string) {
  for (const name of ['_ga', `_ga_${measurementId.slice(2)}`]) {
    const expired = `${name}=; Max-Age=0; Path=/`;
    document.cookie = expired;
    document.cookie = `${expired}; Domain=${location.hostname}`;
  }
}

function trackAnalytics() {
  if (!document.querySelector('[data-analytics-consent]')) return;
  const analyticsWindow = window as AnalyticsWindow;
  const referrer = cleanReferrer(document.referrer);
  const landingCampaign = new URL(pageLocation()).searchParams;
  let consent = readConsent();
  let measurementId: string | undefined;
  let loaded = false;
  let lastPath: string | undefined;
  let context: PageContext | undefined;

  function push(fields: Record<string, unknown>) {
    (analyticsWindow.dataLayer ??= []).push(fields);
  }

  function loadContainer() {
    loaded = true;
    const dataLayer = (analyticsWindow.dataLayer ??= []);
    dataLayer.push({ matura_analytics_allowed: true, ...context });
    function gtag(..._args: unknown[]) {
      // The GTM bootstrap expects the gtag command as an arguments object.
      dataLayer.push(arguments);
    }
    gtag('js', new Date());

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${containerId}`;
    // This script starts on insertion and survives Astro's client-side swaps.
    script.dataset.astroExec = '';
    document.querySelector('[data-analytics-loader]')?.append(script);
  }

  function canMeasure() {
    return measurementId && consent?.choice === 'granted' && consent.expires > Date.now();
  }

  function measurePage() {
    if (!canMeasure() || lastPath === location.pathname) return;
    lastPath = location.pathname;
    context = {
      page_location: pageLocation(context ? undefined : landingCampaign),
      page_referrer: context ? cleanReferrer(context.page_location) : referrer,
      page_title: document.title,
    };
    if (!loaded) loadContainer();
    push({ event: 'matura_page_view', ...context });
  }

  function measureClick(link: HTMLAnchorElement) {
    if (!canMeasure() || !context) return;
    const target = new URL(link.href, location.href);
    if (target.protocol === 'mailto:' || target.protocol === 'tel:') {
      push({ event: 'matura_contact_click', ...context, contact_method: target.protocol === 'mailto:' ? 'email' : 'phone' });
    } else if (target.origin === location.origin && link.hasAttribute('download')) {
      push({
        event: 'matura_file_download',
        ...context,
        file_path: target.pathname,
        file_extension: target.pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? 'other',
      });
    } else if (target.origin === location.origin && target.pathname === '/' && target.hash === '#rezerwacja') {
      push({ event: 'matura_booking_click', ...context, booking_destination: 'section' });
    } else if (target.origin === 'https://calendar.google.com' && link.closest('.booking-calendar-alternatives')) {
      push({ event: 'matura_booking_click', ...context, booking_destination: 'google_calendar' });
    }
  }

  function stopMeasurement() {
    if (!loaded || !measurementId) return;
    Object.assign(window, { [`ga-disable-${measurementId}`]: true });
    clearCookies(measurementId);
    location.reload();
  }

  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (link) measureClick(link);
  }, { capture: true });

  document.addEventListener('matura:training', event => {
    if (!canMeasure() || !context || !(event instanceof CustomEvent) || !(event.target instanceof HTMLElement)) return;
    const { id, action, task } = event.detail as TrainingEvent;
    if (event.target.dataset.training !== id) return;
    push({
      event: 'matura_training',
      ...context,
      training_action: action,
      training_id: id,
      training_task: task,
    });
    event.preventDefault();
  });

  onPageLoad(signal => {
    const panel = document.querySelector<HTMLElement>('[data-analytics-consent]');
    if (!panel) return;
    measurementId = panel.dataset.analyticsConsent;
    const settings = document.querySelector<HTMLButtonElement>('[data-analytics-settings]')!;
    const title = panel.querySelector<HTMLElement>('h2')!;
    const status = panel.querySelector<HTMLElement>('[data-analytics-consent-status]')!;
    const close = panel.querySelector<HTMLButtonElement>('[data-analytics-close]')!;
    let openedFromSettings = false;

    function render() {
      settings.hidden = false;
      panel!.hidden = Boolean(consent) && !openedFromSettings;
      settings.setAttribute('aria-expanded', String(!panel!.hidden));
      status.hidden = !consent;
      status.textContent = consent?.choice === 'granted' ? 'Analityka jest włączona.' : 'Analityka jest wyłączona.';
      close.hidden = !openedFromSettings;
    }

    function closeSettings() {
      openedFromSettings = false;
      render();
      settings.focus();
    }

    settings.addEventListener('click', () => {
      if (openedFromSettings) {
        closeSettings();
        return;
      }
      openedFromSettings = true;
      render();
      title.focus();
    }, { signal });
    close.addEventListener('click', closeSettings, { signal });
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape' && openedFromSettings) closeSettings();
    }, { signal });
    panel.querySelectorAll<HTMLButtonElement>('[data-analytics-choice]').forEach(button => {
      button.addEventListener('click', () => {
        const choice: Choice = button.dataset.analyticsChoice === 'granted' ? 'granted' : 'denied';
        consent = { choice, expires: Date.now() + consentLifetime };
        try {
          localStorage.setItem(consentKey, JSON.stringify(consent));
        } catch {
          // The choice still applies to the current document.
        }
        if (openedFromSettings) closeSettings();
        else render();
        if (choice === 'granted') measurePage();
        else stopMeasurement();
      }, { signal });
    });

    function syncConsent(event: Event) {
      if (event instanceof StorageEvent && event.key !== consentKey && event.key !== null) return;
      consent = readConsent();
      if (loaded && !canMeasure()) {
        stopMeasurement();
        return;
      }
      if (event instanceof PageTransitionEvent && event.persisted) lastPath = undefined;
      render();
      measurePage();
    }

    window.addEventListener('storage', syncConsent, { signal });
    window.addEventListener('pageshow', event => {
      if (event.persisted) syncConsent(event);
    }, { signal });
    if (consent && consent.expires <= Date.now()) consent = undefined;
    if (loaded && !canMeasure()) {
      stopMeasurement();
      return;
    }
    render();
    measurePage();
  });
}

trackAnalytics();
