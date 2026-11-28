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

chrome.runtime.onUpdateAvailable.addListener(() => {
  chrome.runtime.reload();
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "trigger_update") {
    chrome.runtime.requestUpdateCheck((status) => {
      UnfuglyLog.info('SYS_01', `Update check status: ${status}`);
    });
    return false;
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
    options.headers['x-academia-cookies'] = JSON.stringify(combined);
    const spHeader = combined.filter(c => c.domain.includes('srmist.edu.in')).map(c => `${c.name}=${c.value}`).join('; ');
    if (spHeader) {
      options.headers['x-sp-cookies'] = spHeader;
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
async function handleGetSpCookies(sendResponse) {
  try {
    const srmCookies = await chrome.cookies.getAll({ domain: "srmist.edu.in" });
    const spCookies = await chrome.cookies.getAll({ domain: "sp.srmist.edu.in" });
    const combined = [...srmCookies, ...spCookies];
    const seen = new Set();
    const deduped = combined.filter(c => {
      const key = `${c.name}@${c.domain}@${c.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const cookieHeader = deduped.map(c => `${c.name}=${c.value}`).join('; ');
    sendResponse({ success: true, cookies: deduped, cookieHeader });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleCaptureAndSyncSpSession(request, sendResponse) {
  try {
    const srmCookies = await chrome.cookies.getAll({ domain: "srmist.edu.in" });
    const spCookies = await chrome.cookies.getAll({ domain: "sp.srmist.edu.in" });
    const combined = [...srmCookies, ...spCookies];
    const seen = new Set();
    const deduped = combined.filter(c => {
      const key = `${c.name}@${c.domain}@${c.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const cookieHeader = deduped.map(c => `${c.name}=${c.value}`).join('; ');
    const netId = (request.netId || '').trim().toLowerCase();

    // Active session cookies required
    if (!cookieHeader || !cookieHeader.includes('JSESSIONID')) {
      chrome.storage.local.set({ unfuglySpSessionValid: false });
      sendResponse({ success: false, authenticated: false, error: 'No active session cookies' });
      return;
    }

    // Cache cookies in chrome.storage.local (exactly like Academia flow)
    chrome.storage.local.set({
      unfuglySpCookies: cookieHeader,
      unfuglySpLastCaptured: Date.now(),
      unfuglyNetId: netId || '',
      unfuglySpSessionValid: true
    });

    // Transmit session to Unfugly backend for extension auth & profile sync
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
          timestamp: Date.now()
        })
      }).catch(() => {});
    } catch (_) {}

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
    // Only persist data when authenticated!
    const storage = await chrome.storage.local.get(['unfuglySpSessionValid', 'unfuglyNetId']);
    const isAuthenticated = storage.unfuglySpSessionValid === true;
    const netId = (storage.unfuglyNetId || request.netId || '').trim().toLowerCase();

    if (!isAuthenticated || !netId || /^ra\d/i.test(netId)) {
      sendResponse({
        success: false,
        authenticated: false,
        error: 'Cannot persist exam seats: unauthenticated session'
      });
      return;
    }

    // 1. Update in chrome.storage.local
    chrome.storage.local.get(['unfuglyExamSeats'], (res) => {
      const current = res.unfuglyExamSeats || {};
      Object.assign(current, examSeats);
      chrome.storage.local.set({ unfuglyExamSeats: current });
    });

    // 2. Sync to Unfugly backend (appends to user_academic_overrides.exam_seats)
    fetch('https://unfugly-backend.onrender.com/api/v2/sync/user-overrides', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        netId: netId,
        exam_seats: examSeats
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
