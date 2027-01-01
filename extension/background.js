const getTimestamp = () => {
  const now = new Date();
  return now.toTimeString().split(' ')[0]; // HH:MM:SS
};

const LOG_COLORS = {
  INFO: '#00E676',   // Neon Green
  WARN: '#FFD600',   // Amber Yellow
  ERROR: '#FF1744'   // Vibrant Red
};

const log = (level, code, message, ...args) => {
  if (level === 'INFO') return; // Suppress INFO logs entirely in console
  
  const time = getTimestamp();
  const color = LOG_COLORS[level] || '#fff';
  const formattedPrefix = `%c[UNFUGLY BG] ${time} ${level} | ${code}:`;
  const style = `background: #222; color: ${color}; font-weight: bold; padding: 1px 3px; border-radius: 2px;`;
  
  if (level === 'ERROR') {
    console.error(formattedPrefix, style, message, ...args);
  } else if (level === 'WARN') {
    console.warn(formattedPrefix, style, message, ...args);
  }
};

const UnfuglyLog = {
  info: (code, message, ...args) => log('INFO', code, message, ...args),
  warn: (code, message, ...args) => log('WARN', code, message, ...args),
  error: (code, message, ...args) => log('ERROR', code, message, ...args)
};

// Centralized extension feature flags (per docs/ARCHITECTURE.md Section 13.3)
const EXTENSION_FLAGS = {
  spCaptchaOnnx: false,
  spCookieProbeAuth: false,
};

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'update') {
    chrome.tabs.create({
      url: 'https://unfugly.app/extension/changelog'
    });
  }
});

chrome.runtime.onUpdateAvailable.addListener(() => {
  chrome.runtime.reload();
});

// Passive Student Portal Google Sign-In identity capture (POST /srmiststudentportal/slogin).
// Extracts only the Google RS256 credential JWT (ignores g_csrf_token and cookies) and sends it
// to POST /api/v2/auth/capture-sp-identity for server-side JWKS verification.
let lastCapturedSpCredential = '';
let lastCapturedSpCredentialAt = 0;

function extractCredentialFromRequestBody(requestBody) {
  if (!requestBody || typeof requestBody !== 'object') return '';
  if (requestBody.formData && Array.isArray(requestBody.formData.credential)) {
    return String(requestBody.formData.credential[0] || '').trim();
  }
  if (Array.isArray(requestBody.raw) && requestBody.raw.length > 0) {
    try {
      const decoder = new TextDecoder('utf-8');
      const combined = requestBody.raw
        .filter((part) => part && part.bytes)
        .map((part) => decoder.decode(part.bytes, { stream: true }))
        .join('') + decoder.decode();
      return String(new URLSearchParams(combined).get('credential') || '').trim();
    } catch (_) {
      return '';
    }
  }
  return '';
}

function captureSpIdentityCredential(credential) {
  if (!credential) return;
  const now = Date.now();
  if (credential === lastCapturedSpCredential && now - lastCapturedSpCredentialAt < 60000) {
    return;
  }
  lastCapturedSpCredential = credential;
  lastCapturedSpCredentialAt = now;

  fetch('https://unfugly-backend.onrender.com/api/v2/auth/capture-sp-identity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      credential,
      appVersion: chrome.runtime.getManifest().version
    })
  })
    .then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.netId) {
        const toStore = { unfuglyNetId: String(data.netId).toLowerCase() };
        if (data.extensionToken) {
          toStore.unfuglyExtensionToken = String(data.extensionToken);
        }
        chrome.storage.local.set(toStore);
      }
    })
    .catch(() => {});
}

if (chrome.webRequest && chrome.webRequest.onBeforeRequest) {
  chrome.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (!details || details.method !== 'POST') return;
      const credential = extractCredentialFromRequestBody(details.requestBody);
      if (credential) {
        captureSpIdentityCredential(credential);
      }
    },
    {
      urls: ['https://sp.srmist.edu.in/srmiststudentportal/slogin*'],
      types: ['main_frame', 'sub_frame']
    },
    ['requestBody']
  );

  // Clear the 5m SP extension JWT immediately when SP navigates to Logout.jsp (manual or idle timeout).
  chrome.webRequest.onBeforeRequest.addListener(
    () => {
      chrome.storage.local.remove('unfuglyExtensionToken');
    },
    {
      urls: ['https://sp.srmist.edu.in/srmiststudentportal/students/template/Logout.jsp*'],
      types: ['main_frame', 'sub_frame']
    }
  );
}

function handleRefreshSpExtensionToken(sendResponse) {
  chrome.storage.local.get(['unfuglyExtensionToken'], async (res) => {
    const token = String(res.unfuglyExtensionToken || '').trim();
    if (!token) {
      sendResponse({ success: false, reason: 'missing_token' });
      return;
    }
    try {
      const resp = await fetch('https://unfugly-backend.onrender.com/api/v2/auth/refresh-sp-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      if (resp.status === 401 || resp.status === 403) {
        chrome.storage.local.remove('unfuglyExtensionToken');
        sendResponse({ success: false, reason: 'expired' });
        return;
      }
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.extensionToken) {
        chrome.storage.local.set({ unfuglyExtensionToken: String(data.extensionToken) });
        sendResponse({ success: true });
        return;
      }
      sendResponse({ success: false, reason: 'refresh_failed' });
    } catch (_) {
      sendResponse({ success: false, reason: 'network_error' });
    }
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "clear_sp_extension_token") {
    chrome.storage.local.remove('unfuglyExtensionToken', () => sendResponse({ success: true }));
    return true;
  }

  if (request.action === "refresh_sp_extension_token") {
    handleRefreshSpExtensionToken(sendResponse);
    return true;
  }

  if (request.action === "trigger_update") {
    chrome.runtime.requestUpdateCheck((status, details) => {
      UnfuglyLog.info('SYS_01', `Update check status: ${status}`);
      sendResponse({ status, version: details?.version || null });
    });
    return true;
  }

  if (request.action === "get_academia_cookies") {
    chrome.cookies.getAll({ domain: "academia.srmist.edu.in" })
      .then(cookies => sendResponse({ cookies }))
      .catch(err => sendResponse({ cookies: [], error: err.message }));
    return true;
  }

  if (request.action === "fetch_backend") {
    handleFetchBackend(request, sendResponse);
    return true; // Keep message channel open for async response
  }

  if (request.action === "solve_sp_captcha") {
    if (!EXTENSION_FLAGS.spCaptchaOnnx) {
      sendResponse({ success: false, disabled: true, error: 'SP captcha solver is disabled.' });
      return false;
    }
    handleSolveSpCaptcha(request, sendResponse);
    return true; // Keep message channel open for async response
  }

  if (request.action === "capture_and_sync_sp_session") {
    handleCaptureAndSyncSpSession(request, sendResponse);
    return true; // Keep message channel open for async response
  }

  if (request.action === "sync_exam_seats_to_db") {
    handleSyncExamSeats(request, sendResponse);
    return true; // Keep message channel open for async response
  }

  if (request.action === "get_authenticated_session") {
    chrome.storage.local.get(['unfuglySpSessionValid', 'unfuglyNetId', 'unfuglySpLastCaptured'], (res) => {
      sendResponse({
        authenticated: res.unfuglySpSessionValid === true,
        netId: res.unfuglyNetId || null,
        lastCaptured: res.unfuglySpLastCaptured || null
      });
    });
    return true;
  }

  if (request.action === "get_sp_cookies") {
    handleGetSpCookies(sendResponse);
    return true;
  }

  if (request.action === "sync_academia_timetable") {
    handleSyncAcademiaTimetable(request, sendResponse);
    return true;
  }

  if (request.action === "login_and_sync_academia") {
    handleLoginAndSyncAcademia(request, sendResponse);
    return true;
  }

  if (request.action === "hydrate_academia_cookies") {
    handleHydrateAcademiaCookies(request, sendResponse);
    return true;
  }

  if (request.action === "sync_user_overrides") {
    handleSyncUserOverrides(request, sendResponse);
    return true;
  }

  if (request.action === "push_unified_sync") {
    handlePushUnifiedSync(request, sendResponse);
    return true;
  }

  if (request.action === "track_analytics") {
    handleTrackAnalytics(request, sendResponse);
    return true;
  }

  if (request.action === "sync_sp_from_academia") {
    handleSyncSpFromAcademia(request, sendResponse);
    return true;
  }

  if (request.action === "increment_feedback_count") {
    handleIncrementFeedbackCount(request, sendResponse);
    return true;
  }
});

let creatingOffscreenPromise = null;

async function ensureOffscreenDocument() {
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL('offscreen.html')]
    });
    if (contexts.length > 0) return;
  }

  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return;
  }

  creatingOffscreenPromise = chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['BLOBS', 'WORKERS'],
      justification: 'Run in-extension ONNX neural network inference locally'
    })
    .finally(() => {
      creatingOffscreenPromise = null;
    });

  await creatingOffscreenPromise;
}

async function handleSolveSpCaptcha(request, sendResponse) {
  // 1. Primary: 100% Client-side Offline Local ONNX Solver via Offscreen Document
  try {
    await ensureOffscreenDocument();
    chrome.runtime.sendMessage(
      {
        target: 'offscreen',
        action: 'solve_sp_captcha_local',
        imageBase64: request.imageBase64
      },
      (res) => {
        if (chrome.runtime.lastError || !res || !res.success) {
          UnfuglyLog.warn('CAPTCHA', `Local offscreen ONNX issue: ${chrome.runtime.lastError?.message || res?.error}`);
          tryBackendSolve(request.imageBase64, sendResponse);
        } else {
          UnfuglyLog.info('CAPTCHA', `Solved offline via local in-extension ONNX: ${res.text} (${res.duration})`);
          sendResponse(res);
        }
      }
    );
    return;
  } catch (err) {
    UnfuglyLog.warn('CAPTCHA', `Failed to launch offscreen ONNX: ${err.message}`);
    tryBackendSolve(request.imageBase64, sendResponse);
  }
}

async function tryBackendSolve(imageBase64, sendResponse) {
  const payload = JSON.stringify({ imageBase64 });
  const endpoints = [
    'https://unfugly-backend.onrender.com/api/v2/auth/solve-captcha',
    'http://localhost:5000/api/v2/auth/solve-captcha'
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      });
      if (res.ok) {
        const data = await res.json();
        UnfuglyLog.info('CAPTCHA', `Solved via backend fallback: ${data.text} (${data.duration || 'ok'})`);
        sendResponse(data);
        return;
      }
    } catch (_) {}
  }

  UnfuglyLog.error('CAPTCHA', 'All captcha solving options failed');
  sendResponse({ success: false, error: 'Failed to solve captcha' });
}

async function handleFetchBackend(request, sendResponse) {
  try {
    // Query cookies specifically for the required domains, including partitioned ones if any
    const getCookiesForDomain = async (domain) => {
      const unpartitioned = await chrome.cookies.getAll({ domain });
      let partitioned = [];
      try {
        partitioned = await chrome.cookies.getAll({ domain, partitionKey: {} });
      } catch (e) {
        // partitionKey might not be supported in older Chrome versions
      }
      return [...unpartitioned, ...partitioned];
    };

    const srmCookies = await getCookiesForDomain("srmist.edu.in");
    const spCookies = await getCookiesForDomain("sp.srmist.edu.in");
    const zohoInCookies = await getCookiesForDomain("zoho.in");
    const zohoComCookies = await getCookiesForDomain("zoho.com");
    
    // Combine and deduplicate by name+domain+path
    const allCookies = [...srmCookies, ...spCookies, ...zohoInCookies, ...zohoComCookies];
    const seen = new Set();
    const combined = allCookies.filter(c => {
      const key = `${c.name}@${c.domain}@${c.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (combined.length === 0) {
      UnfuglyLog.warn('AUTH_01', 'No cookies found! Auth will fail. Are you logged into Academia or Student Portal?');
    }

    const options = request.options || {};
    options.headers = options.headers || {};
    const isUnfuglyBackend = typeof request.url === 'string' && request.url.includes('unfugly-backend');
    if (isUnfuglyBackend) {
      options.headers['x-academia-cookies'] = JSON.stringify(combined);
      const spHeader = combined.filter(c => c.domain.includes('srmist.edu.in')).map(c => `${c.name}=${c.value}`).join('; ');
      if (spHeader) {
        options.headers['x-sp-cookies'] = spHeader;
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000); // 12 seconds timeout
    options.signal = controller.signal;

    let text;
    let res;
    try {
      res = await fetch(request.url, options);
      text = await res.text();
    } finally {
      clearTimeout(timeoutId);
    }
    
    const data = {
      status: res.status,
      ok: res.ok,
      text: text
    };

    if (!data.ok) {
      const errCode = data.status === 401 ? 'AUTH_02' : 'SYS_01';
      UnfuglyLog.error(errCode, `Backend returned ${data.status} for ${request.url}: ${data.text.slice(0, 300)}`);
    }
    
    sendResponse({ success: true, data });
  } catch (err) {
    UnfuglyLog.error('SYS_02', `fetch failed for ${request.url}: ${err.message}`);
    sendResponse({ success: false, error: err.message });
  }
}

// Neutralize any anti-devtool lockout redirects from ktretecurricula
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && (changeInfo.url.includes('theajack.github.io') || changeInfo.url.includes('disable-devtool/404.html'))) {
    UnfuglyLog.warn('DEVTOOL_SHIELD', `Blocked anti-devtool lockout redirect: ${changeInfo.url}`);
    chrome.tabs.update(tabId, { url: 'https://dld.srmist.edu.in/ktretecurricula/#/' });
  }
});

// =====================================================================
// Student Portal (SP) Session Cookie Interception & Backend Auth Probing
// =====================================================================
async function getCleanSpCookieHeader() {
  const cookies = await chrome.cookies.getAll({
    url: "https://sp.srmist.edu.in/srmiststudentportal/students/report/studentProfile.jsp"
  });
  const seen = new Set();
  const deduped = cookies.filter(c => {
    const key = `${c.name}@${c.domain}@${c.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    deduped,
    cookieHeader: deduped.map(c => `${c.name}=${c.value}`).join('; ')
  };
}

async function handleGetSpCookies(sendResponse) {
  try {
    const { deduped, cookieHeader } = await getCleanSpCookieHeader();
    sendResponse({ success: true, cookies: deduped, cookieHeader });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleCaptureAndSyncSpSession(request, sendResponse) {
  try {
    const { deduped, cookieHeader } = await getCleanSpCookieHeader();
    const netId = (request.netId || '').trim().toLowerCase();

    // Active session cookies required
    if (!cookieHeader || !cookieHeader.includes('JSESSIONID')) {
      chrome.storage.local.set({ unfuglySpSessionValid: false });
      sendResponse({ success: false, authenticated: false, error: 'No active session cookies' });
      return;
    }

    // Cache consolidated SP session in chrome.storage.local
    const capturedAt = Date.now();
    chrome.storage.local.set({
      unfuglySpSession: {
        cookies: cookieHeader,
        valid: true,
        lastCaptured: capturedAt,
        netId: netId || ''
      },
      unfuglySpCookies: cookieHeader,
      unfuglySpLastCaptured: capturedAt,
      unfuglyNetId: netId || '',
      unfuglySpSessionValid: true
    });

    // Transmit session to Unfugly backend for extension auth & shared session cache (feature-flagged)
    if (EXTENSION_FLAGS.spCookieProbeAuth) {
      try {
        fetch('https://unfugly-backend.onrender.com/api/v2/auth/probe-sp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-sp-cookies': cookieHeader
          },
          body: JSON.stringify({
            netId: netId || '',
            cookies: cookieHeader,
            appVersion: chrome.runtime.getManifest().version,
            timestamp: capturedAt
          })
        }).catch(() => {});
      } catch (_) {}
    }

    sendResponse({
      success: true,
      authenticated: true,
      netId: netId,
      cookieCount: deduped.length
    });
  } catch (err) {
    sendResponse({ success: false, authenticated: false, error: err.message });
  }
}

async function handleSyncExamSeats(request, sendResponse) {
  try {
    const { examSeats } = request;
    if (!examSeats || !Object.keys(examSeats).length) {
      sendResponse({ success: false, error: 'No seats provided' });
      return;
    }

    // STRICT AUTHENTICATION GATE:
    const storage = await chrome.storage.local.get(['unfuglySpSession', 'unfuglySpSessionValid', 'unfuglyNetId', 'unfuglySpCookies']);
    const isAuthenticated = (storage.unfuglySpSession?.valid === true) || (storage.unfuglySpSessionValid === true);
    const spCookies = storage.unfuglySpSession?.cookies || storage.unfuglySpCookies || '';
    const netId = (storage.unfuglySpSession?.netId || storage.unfuglyNetId || request.netId || '').trim().toLowerCase();

    if (!isAuthenticated || !netId || /^ra\d/i.test(netId)) {
      sendResponse({
        success: false,
        authenticated: false,
        error: 'Cannot persist exam seats: unauthenticated session'
      });
      return;
    }

    // Sync to Unfugly backend (persists to user_academic_overrides.details_json.examSeats)
    fetch('https://unfugly-backend.onrender.com/api/v2/sync/user-overrides', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(spCookies ? { 'x-sp-cookies': spCookies } : {})
      },
      body: JSON.stringify({
        netId,
        examSeats
      })
    }).catch(() => {});

    sendResponse({ success: true, authenticated: true });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleGetSpCookies(sendResponse) {
  try {
    const session = await chrome.storage.local.get(['unfuglySpSessionValid', 'unfuglyNetId']);
    if (!session.unfuglySpSessionValid) {
      sendResponse({ cookies: [], authenticated: false });
      return;
    }
    const srmCookies = await chrome.cookies.getAll({ domain: "srmist.edu.in" });
    const spCookies = await chrome.cookies.getAll({ domain: "sp.srmist.edu.in" });
    const combined = [...srmCookies, ...spCookies];
    sendResponse({ cookies: combined, authenticated: true, netId: session.unfuglyNetId });
  } catch (err) {
    sendResponse({ cookies: [], authenticated: false, error: err.message });
  }
}

/**
 * Clones/hydrates Academia session cookies onto `.academia.srmist.edu.in` (path `/`)
 * matching the import_cookies_debug.js session-cloning strategy so browser tabs
 * and service-worker fetches share the exact authenticated Zoho/Creator session.
 */
async function hydrateAcademiaCookiesToDomain(cookieList) {
  if (!Array.isArray(cookieList) || cookieList.length === 0) return 0;

  let hydratedCount = 0;
  for (const cookie of cookieList) {
    if (!cookie || !cookie.name || cookie.value === undefined) continue;
    const baseDetails = {
      url: 'https://academia.srmist.edu.in/',
      name: cookie.name,
      value: String(cookie.value),
      path: '/',
      secure: true
    };
    if (cookie.httpOnly) baseDetails.httpOnly = true;
    if (cookie.expirationDate) baseDetails.expirationDate = cookie.expirationDate;

    try {
      // Match import_cookies_debug.js: domain=.academia.srmist.edu.in; path=/
      await chrome.cookies.set({
        ...baseDetails,
        domain: '.academia.srmist.edu.in'
      });
      hydratedCount++;
    } catch (_) {
      try {
        // Fallback for host-only cookies (e.g. __Host-*)
        await chrome.cookies.set(baseDetails);
        hydratedCount++;
      } catch (innerErr) {
        console.warn('[Unfugly] Failed to hydrate Academia cookie:', cookie.name, innerErr?.message);
      }
    }
  }
  return hydratedCount;
}

/**
 * Handles `hydrate_academia_cookies` requests from Academia content scripts
 * when an unauthenticated Academia tab loads while `unfuglyAcadSession` exists.
 */
async function handleHydrateAcademiaCookies(request, sendResponse) {
  try {
    let cookies = Array.isArray(request.cookies) ? request.cookies : null;
    if (!cookies || cookies.length === 0) {
      const storage = await chrome.storage.local.get(['unfuglyAcadSession', 'unfuglyAcademiaCookieJar']);
      cookies = storage.unfuglyAcadSession?.cookies || storage.unfuglyAcademiaCookieJar || [];
    }
    if (!Array.isArray(cookies) || cookies.length === 0) {
      sendResponse({ success: false, count: 0 });
      return;
    }

    // If browser jar already holds the core Academia session tokens (and not forced), skip reload
    if (request.force !== true) {
      const current = await chrome.cookies.getAll({
        url: 'https://academia.srmist.edu.in/srm_university/academia-academic-services/page/WELCOME'
      });
      const currentMap = new Map(current.map(c => [c.name, c.value]));
      const targetJsid = cookies.find(c => c.name === 'JSESSIONID')?.value;
      const targetSdt = cookies.find(c => c.name.includes('iamsdt_client_') || c.name === '_iamadt_client_10002227248');
      const hasSameJsid = !targetJsid || currentMap.get('JSESSIONID') === targetJsid;
      const hasSameSdt = !targetSdt || currentMap.get(targetSdt.name) === targetSdt.value;
      if (current.length > 0 && hasSameJsid && hasSameSdt) {
        sendResponse({ success: true, alreadyPresent: true, count: 0 });
        return;
      }
    }

    const count = await hydrateAcademiaCookiesToDomain(cookies);
    sendResponse({ success: count > 0, alreadyPresent: false, count });
  } catch (err) {
    sendResponse({ success: false, count: 0, error: err?.message });
  }
}

/**
 * Saves & reuses the Academia cookie jar and fetches My_Time_Table + Unified_Time_Table
 * directly from Academia inside the extension service worker.
 */
async function handleSyncAcademiaTimetable(request, sendResponse) {
  try {
    // 0. If browser cookie jar is missing key session tokens, clone from stored unfuglyAcadSession first
    const currentAcadCookies = await chrome.cookies.getAll({
      url: 'https://academia.srmist.edu.in/srm_university/academia-academic-services/page/WELCOME'
    });
    const hasCoreSession = currentAcadCookies.some(c => c.name === 'JSESSIONID') &&
      currentAcadCookies.some(c => c.name.includes('iamsdt_client_') || c.name === '_iamadt_client_10002227248');

    if (!hasCoreSession) {
      const stored = await chrome.storage.local.get(['unfuglyAcadSession', 'unfuglyAcademiaCookieJar']);
      const cachedCookies = stored.unfuglyAcadSession?.cookies || stored.unfuglyAcademiaCookieJar || [];
      if (cachedCookies.length > 0) {
        await hydrateAcademiaCookiesToDomain(cachedCookies);
      }
    }

    // 1. Fetch Course Registration / My Time Table payload
    const courseRegUrl = 'https://academia.srmist.edu.in/srm_university/academia-academic-services/page/My_Time_Table_2023_24';
    const fetchCourseReg = async () => {
      const res = await fetch(courseRegUrl, {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });
      const text = res.ok ? await res.text() : '';
      const isValid = res.ok &&
        !(res.redirected && res.url && res.url.includes('/login')) &&
        (text.includes('pageSanitizer.sanitize') || text.includes('course_tbl'));
      return { res, text, isValid };
    };

    let attempt = await fetchCourseReg();
    if (!attempt.isValid && hasCoreSession) {
      // Saved session in storage may be fresher than current browser cookies; try hydrating & retrying once
      const stored = await chrome.storage.local.get(['unfuglyAcadSession', 'unfuglyAcademiaCookieJar']);
      const cachedCookies = stored.unfuglyAcadSession?.cookies || stored.unfuglyAcademiaCookieJar || [];
      if (cachedCookies.length > 0) {
        await hydrateAcademiaCookiesToDomain(cachedCookies);
        attempt = await fetchCourseReg();
      }
    }

    if (!attempt.isValid) {
      sendResponse({ success: false, needsLogin: true, loginUrl: 'https://academia.srmist.edu.in/' });
      return;
    }

    // 2. Session verified on Course Registration page; persist fresh Academia cookies into cookie jar
    const [urlCookies, domainCookies] = await Promise.all([
      chrome.cookies.getAll({ url: 'https://academia.srmist.edu.in/srm_university/academia-academic-services/page/WELCOME' }),
      chrome.cookies.getAll({ domain: 'academia.srmist.edu.in' })
    ]);
    const mergedMap = new Map();
    for (const c of [...domainCookies, ...urlCookies]) {
      if (c && c.name) mergedMap.set(c.name, c);
    }
    const cookieJar = Array.from(mergedMap.values());
    if (cookieJar.length > 0) {
      await chrome.storage.local.set({
        unfuglyAcadSession: {
          cookies: cookieJar,
          lastCaptured: Date.now()
        },
        unfuglyAcademiaCookieJar: cookieJar,
        unfuglyAcademiaLastCaptured: Date.now()
      });
    }

    const courseRegRaw = attempt.text;

    // Security Check: Ensure logged-in Academia user matches the current SP student by Registration Number
    // Note: Do NOT match arbitrary @srmist.edu.in emails on the page, as Faculty Advisor emails (e.g. premkumm1@) appear in course_tbl/header!
    const expectedRegNo = (request.regNo || '').trim().toUpperCase();
    const acadRegMatch = courseRegRaw.match(/\b(RA\d{11,15})\b/i);
    const acadRegNo = acadRegMatch ? acadRegMatch[1].toUpperCase() : null;

    if (expectedRegNo && acadRegNo && acadRegNo !== expectedRegNo) {
      sendResponse({
        success: false,
        needsLogin: true,
        wrongUser: true,
        error: `Academia session (${acadRegNo}) does not match current SP student (${expectedRegNo}). Please sign in with your own account.`
      });
      return;
    }

    // 3. Detect Batch (1 or 2) from payload; default to '1'
    let batch = '1';
    const batchMatch = courseRegRaw.match(/Batch\\x22[^>]*>\\s*<font[^>]*>\\s*(\\d)/i) ||
                       courseRegRaw.match(/Batch[^0-9]{1,40}([12])\b/i);
    if (batchMatch && (batchMatch[1] === '1' || batchMatch[1] === '2')) {
      batch = batchMatch[1];
    }

    // 4. Fetch Unified Timetable for detected batch
    const unifiedUrl = batch === '2'
      ? 'https://academia.srmist.edu.in/srm_university/academia-academic-services/page/Unified_Time_Table_2025_batch_2'
      : 'https://academia.srmist.edu.in/srm_university/academia-academic-services/page/Unified_Time_Table_2025_Batch_1';

    const unifiedRes = await fetch(unifiedUrl, {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' }
    });

    if (!unifiedRes.ok) {
      sendResponse({ success: false, error: `Unified timetable fetch failed (${unifiedRes.status})` });
      return;
    }

    const unifiedTtRaw = await unifiedRes.text();
    sendResponse({
      success: true,
      batch,
      courseRegRaw,
      unifiedTtRaw
    });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

/**
 * Performs inline Academia Zoho SSO login inside the extension service worker
 * (matching backend academiaAuth.js) and immediately syncs the timetable.
 */
async function handleLoginAndSyncAcademia(request, sendResponse) {
  const ZOHO_ORG_ID = '10002227248';
  const ACADEMIA_BASE = 'https://academia.srmist.edu.in';
  const REDIRECT_URL = `${ACADEMIA_BASE}/portal/academia-academic-services/redirectFromLogin`;

  try {
    // Enforce NetID lock: if SP NetID is known, force login to that student's own @srmist.edu.in account
    const lockedNetId = (request.netId || '').trim().toLowerCase();
    let email = (lockedNetId && lockedNetId !== 'student')
      ? `${lockedNetId}@srmist.edu.in`
      : (request.email || '').trim();
    const password = request.password || '';
    if (!email || !password) {
      sendResponse({ success: false, error: 'Email/NetID and password are required.' });
      return;
    }
    if (!email.includes('@')) {
      email = `${email}@srmist.edu.in`;
    }

    const signinUrl = `${ACADEMIA_BASE}/accounts/p/${ZOHO_ORG_ID}/signin?hide_fp=true&orgtype=40&service_language=en&css_url=/49910842/academia-academic-services/downloadPortalCustomCss/login&dcc=true&serviceurl=${encodeURIComponent(REDIRECT_URL)}`;

    // 1. Initial sign-in landing to populate iamcsr CSRF cookie
    await fetch(signinUrl, { credentials: 'include' });
    const iamcsrCookie = await chrome.cookies.get({ url: ACADEMIA_BASE, name: 'iamcsr' });
    const iamcsr = iamcsrCookie ? iamcsrCookie.value : '';

    // 2. Lookup student email
    const cliTime = Date.now();
    const lookupUrl = `${ACADEMIA_BASE}/accounts/p/40-${ZOHO_ORG_ID}/signin/v2/lookup/${encodeURIComponent(email)}`;
    const lookupRes = await fetch(lookupUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'X-ZCSRF-TOKEN': `iamcsrcoo=${iamcsr}`
      },
      body: `mode=primary&cli_time=${cliTime}&orgtype=40&service_language=en&serviceurl=${encodeURIComponent(REDIRECT_URL)}`
    });

    const lookupData = await lookupRes.json().catch(() => null);
    if (!lookupData || lookupData.status_code === 400 || !lookupData.lookup) {
      sendResponse({ success: false, error: lookupData?.message || 'Student account not found on Academia.' });
      return;
    }
    if (lookupData.captcha) {
      sendResponse({ success: false, error: 'Academia captcha challenged. Please retry in a moment.' });
      return;
    }

    const userId = lookupData.lookup.identifier || lookupData.lookup.user_id;
    const digest = lookupData.lookup.digest || '';

    // 3. Submit password
    let passwordUrl = `${ACADEMIA_BASE}/accounts/p/40-${ZOHO_ORG_ID}/signin/v2/primary/${userId}/password?cli_time=${cliTime}&orgtype=40&service_language=en&serviceurl=${encodeURIComponent(REDIRECT_URL)}`;
    if (digest) passwordUrl += `&digest=${encodeURIComponent(digest)}`;

    const passRes = await fetch(passwordUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json;charset=UTF-8',
        'X-ZCSRF-TOKEN': `iamcsrcoo=${iamcsr}`
      },
      body: JSON.stringify({ passwordauth: { password } })
    });

    const passData = await passRes.json().catch(() => ({}));
    if (passData.status_code && passData.status_code >= 400) {
      sendResponse({ success: false, error: passData.localized_message || passData.message || 'Incorrect Academia password.' });
      return;
    }

    let redirectUri = passData.passwordauth?.redirect_uri;

    // 4. Handle 3rd session concurrency hard blocker (block-sessions)
    let sessionLanded = false;
    if (passData.passwordauth?.code === 'SI303' || redirectUri?.includes('block-sessions')) {
      await fetch(`${ACADEMIA_BASE}/accounts/p/40-${ZOHO_ORG_ID}/webclient/v1/announcement/pre/blocksessions`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'X-ZCSRF-TOKEN': `iamcsrcoo=${iamcsr}`
        }
      });
      await fetch(`${ACADEMIA_BASE}/accounts/p/40-${ZOHO_ORG_ID}/preannouncement/block-sessions/next`, {
        credentials: 'include',
        redirect: 'follow'
      });
      sessionLanded = true;
    }

    // 5. Handle 2nd session concurrency reminder
    if (passData.passwordauth?.code === 'POST_ANNOUCEMENT_REDIRECTION' || redirectUri?.includes('sessions-reminder')) {
      await fetch(`${ACADEMIA_BASE}/accounts/p/40-${ZOHO_ORG_ID}/announcement/sessions-reminder/next?status=1&serviceurl=${encodeURIComponent(REDIRECT_URL)}&service_language=en&orgtype=40`, {
        credentials: 'include',
        redirect: 'follow'
      });
      sessionLanded = true;
    }

    // 6. Land on redirectUri (with serviceticket) if not already followed, then hit WELCOME to finalize Creator cookies
    if (!sessionLanded && redirectUri) {
      await fetch(redirectUri, { credentials: 'include', redirect: 'follow' });
    }
    await fetch(`${ACADEMIA_BASE}/srm_university/academia-academic-services/page/WELCOME`, { credentials: 'include', redirect: 'follow' });

    // 7. Immediately fetch timetable & save cookie jar
    await handleSyncAcademiaTimetable(request, sendResponse);
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleSyncUserOverrides(request, sendResponse) {
  try {
    const storage = await chrome.storage.local.get(['unfuglySpSession', 'unfuglySpSessionValid', 'unfuglySpCookies', 'unfuglyNetId']);
    const spCookies = storage.unfuglySpSession?.cookies || storage.unfuglySpCookies || '';
    const netId = (request.netId || storage.unfuglySpSession?.netId || storage.unfuglyNetId || '').trim().toLowerCase();
    if (!netId || netId === 'student' || !spCookies) {
      sendResponse({ success: false, error: 'Unauthenticated session' });
      return;
    }

    const res = await fetch('https://unfugly-backend.onrender.com/api/v2/sync/user-overrides', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sp-cookies': spCookies
      },
      body: JSON.stringify({
        netId,
        ...(request.overrides || {})
      })
    });
    const data = await res.json().catch(() => ({}));
    sendResponse({ success: res.ok, ...data });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handlePushUnifiedSync(request, sendResponse) {
  try {
    const storage = await chrome.storage.local.get(['unfuglySpSession', 'unfuglySpCookies', 'unfuglyNetId']);
    const spCookies = storage.unfuglySpSession?.cookies || storage.unfuglySpCookies || '';
    const netId = (request.netId || storage.unfuglySpSession?.netId || storage.unfuglyNetId || '').trim().toLowerCase();
    if (!netId || netId === 'student' || !spCookies) {
      sendResponse({ success: false, error: 'Unauthenticated session' });
      return;
    }

    const res = await fetch('https://unfugly-backend.onrender.com/api/v2/sync/extension-push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sp-cookies': spCookies
      },
      body: JSON.stringify({
        netId,
        profileData: request.profileData || null,
        courses: request.courses || null,
        timetable: request.timetable || null,
        overrides: request.overrides || null,
        source: request.source || 'sp_extension',
        appVersion: chrome.runtime.getManifest().version
      })
    });
    const data = await res.json().catch(() => ({}));
    sendResponse({ success: res.ok, ...data });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleTrackAnalytics(request, sendResponse) {
  try {
    const storage = await chrome.storage.local.get(['unfuglySpSession', 'unfuglySpCookies', 'unfuglyAcadSession', 'unfuglyNetId']);
    const spCookies = storage.unfuglySpSession?.cookies || storage.unfuglySpCookies || '';
    const acadCookies = Array.isArray(storage.unfuglyAcadSession?.cookies)
      ? storage.unfuglyAcadSession.cookies.map(c => `${c.name}=${c.value}`).join('; ')
      : '';
    const netId = (request.netId || storage.unfuglySpSession?.netId || storage.unfuglyNetId || '').trim().toLowerCase();
    if (!netId || netId === 'student' || (!spCookies && !acadCookies)) {
      sendResponse({ success: false });
      return;
    }

    await fetch('https://unfugly-backend.onrender.com/api/v2/analytics/track', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(spCookies ? { 'x-sp-cookies': spCookies } : { 'x-academia-cookies': acadCookies })
      },
      body: JSON.stringify({
        netId,
        eventType: request.eventType,
        source: request.source || 'sp_extension',
        appVersion: chrome.runtime.getManifest().version,
        meta: request.meta || {}
      })
    }).catch(() => {});
    sendResponse({ success: true });
  } catch (_) {
    sendResponse({ success: false });
  }
}

async function handleSyncSpFromAcademia(request, sendResponse) {
  try {
    const { cookieHeader } = await getCleanSpCookieHeader();
    if (!cookieHeader || !cookieHeader.includes('JSESSIONID')) {
      sendResponse({ success: false, needsLogin: true, loginUrl: 'https://sp.srmist.edu.in/' });
      return;
    }

    const spPost = (url, body) => fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body
    });

    const [attRes, marksRes] = await Promise.all([
      spPost('https://sp.srmist.edu.in/srmiststudentportal/students/report/studentAttendanceDetails.jsp', 'iden=9&filter=&hdnFormDetails=1&csrfPreventionSalt='),
      spPost('https://sp.srmist.edu.in/srmiststudentportal/students/report/studentInternalMarkDetails.jsp', 'iden=11&filter=&hdnFormDetails=1&csrfPreventionSalt=')
    ]);

    const attHtml = attRes.ok ? await attRes.text() : '';
    const marksHtml = marksRes.ok ? await marksRes.text() : '';
    if (!attHtml || attHtml.includes('youLogin.jsp')) {
      sendResponse({ success: false, needsLogin: true, loginUrl: 'https://sp.srmist.edu.in/' });
      return;
    }

    sendResponse({ success: true, attHtml, marksHtml });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleIncrementFeedbackCount(request, sendResponse) {
  try {
    const storage = await chrome.storage.local.get(['unfuglySpSession', 'unfuglyNetId']);
    const netId = (request.netId || storage.unfuglySpSession?.netId || storage.unfuglyNetId || '').trim().toLowerCase();
    if (!netId || netId === 'student' || netId === 'extension_user') {
      sendResponse({ success: false, error: 'Missing student NetID' });
      return;
    }

    const res = await fetch('https://unfugly-backend.onrender.com/api/v2/feedback/increment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ netId })
    });
    const data = await res.json().catch(() => ({}));
    sendResponse({ success: res.ok, ...data });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}
