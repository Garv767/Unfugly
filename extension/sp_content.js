// sp_content.js
// Content script for Student Portal (sp.srmist.edu.in) to add inline attendance margin

function injectAttendanceMargin() {
    // Find the COURSE WISE ATTENDANCE table more strictly
    const cardHeaders = document.querySelectorAll('.card-header');
    let targetTable = null;
    
    for (const header of cardHeaders) {
        if (header.textContent.includes('COURSE WISE ATTENDANCE')) {
            const card = header.closest('.card');
            if (card) {
                targetTable = card.querySelector('table');
                break;
            }
        }
    }

    if (!targetTable) return;

    // Check if we've already injected
    if (targetTable.dataset.unfuglyMarginInjected) return;
    targetTable.dataset.unfuglyMarginInjected = 'true';

    // Inject header
    const theadTr = targetTable.querySelector('thead tr');
    if (theadTr) {
        const marginTh = document.createElement('th');
        marginTh.scope = 'col';
        marginTh.textContent = 'Margin';
        marginTh.style.cssText = 'width: 15%;';
        theadTr.appendChild(marginTh);
    }

    // Inject body rows
    const tbodyTrs = targetTable.querySelectorAll('tbody tr');
    tbodyTrs.forEach(tr => {
        const tds = tr.querySelectorAll('td');
        if (tds.length >= 6) {
            // Columns: 0:Code, 1:Description, 2:Max. hours, 3:Att. hours, 4:Absent hours, 5:Total Percentage
            const maxHoursRaw = tds[2].textContent.trim();
            const attHoursRaw = tds[3].textContent.trim();
            const percentageRaw = tds[5].textContent.trim();

            const totalClasses = parseInt(maxHoursRaw);
            const attendedClasses = parseInt(attHoursRaw);
            const currentPercentage = parseFloat(percentageRaw);

            let marginHtml = '<span style="color:#888;">N/A</span>';

            if (!isNaN(totalClasses) && !isNaN(attendedClasses) && totalClasses > 0) {
                if (currentPercentage >= 75) {
                    let classesToSkip = Math.floor((attendedClasses / 0.75) - totalClasses);
                    if (classesToSkip < 0) classesToSkip = 0;
                    marginHtml = `<span style="color:#4caf50; font-weight:600;">Can skip ${classesToSkip}</span>`;
                } else {
                    let classesToAttend = Math.ceil((0.75 * totalClasses - attendedClasses) / 0.25);
                    if (classesToAttend < 0) classesToAttend = 0;
                    marginHtml = `<span style="color:#f44336; font-weight:600;">Need ${classesToAttend}</span>`;
                }
            }

            const marginTd = document.createElement('td');
            marginTd.innerHTML = marginHtml;
            tr.appendChild(marginTd);
        }
    });
}

// Observe DOM for dynamic rendering (SP might use AJAX to load the table)
const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
        if (mutation.addedNodes.length) {
            injectAttendanceMargin();
        }
    }
});

// Run once and also observe
injectAttendanceMargin();
observer.observe(document.body, { childList: true, subtree: true });

// =====================================================================
// Sidebar Scroll Preservation
// Fixes portal bug where clicking any navigation link reloads HRDSystem.jsp
// and resets .sidenav-menu scrollTop to 0.
// =====================================================================
function setupSidebarScrollPreservation() {
    const SIDEBAR_SELECTOR = '.sidenav-menu';

    function restoreScroll() {
        const menu = document.querySelector(SIDEBAR_SELECTOR);
        const savedScroll = sessionStorage.getItem('unfugly_sp_sidebar_scroll');
        if (menu && savedScroll !== null) {
            menu.scrollTop = parseInt(savedScroll, 10);
        }
    }

    function saveScroll() {
        const menu = document.querySelector(SIDEBAR_SELECTOR);
        if (menu) {
            sessionStorage.setItem('unfugly_sp_sidebar_scroll', menu.scrollTop.toString());
        }
    }

    // Save scroll before page reload or navigation clicks
    window.addEventListener('beforeunload', saveScroll);
    document.addEventListener('click', (e) => {
        if (e.target.closest('.navmenu') || e.target.closest('#accordionSidenav a')) {
            saveScroll();
        }
    }, true);

    // Save on scroll
    let scrollTimeout;
    document.addEventListener('scroll', (e) => {
        if (e.target && e.target.classList && e.target.classList.contains('sidenav-menu')) {
            clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(saveScroll, 100);
        }
    }, true);

    // Restore immediately and after layout paint
    restoreScroll();
    requestAnimationFrame(restoreScroll);
    setTimeout(restoreScroll, 100);
    setTimeout(restoreScroll, 300);
}

setupSidebarScrollPreservation();

// =====================================================================
// Pinned Important Sidebar Tabs with DodgerBlue Boundary
// Allows students to pin high-frequency tabs to the top inside a
// single cohesive dodgerblue boundary, reorder tabs, and move tabs
// in and out of the pinned section.
// =====================================================================
function setupPinnedSidebar() {
  const ACCORDION_SELECTOR = '#accordionSidenav';
  const accordion = document.querySelector(ACCORDION_SELECTOR);
  if (!accordion || accordion.dataset.unfuglyPinnedInit) return;
  accordion.dataset.unfuglyPinnedInit = 'true';

  const DEFAULT_PINNED_IDS = [
    'listId1',    // Dashboard
    'listId9',    // Attendance Details
    'listId10',   // Timetable
    'listId13',   // Internal Mark Details
    'listId126',  // Exam Time Table
    'listId42',   // Exam HallTicket
    'listId8',    // Grade / Mark & Credit
    'listId129'   // Academic Calender/Planner
  ];

  function injectPinnedStyles() {
    if (document.getElementById('unfugly-pinned-sidebar-styles')) return;
    const style = document.createElement('style');
    style.id = 'unfugly-pinned-sidebar-styles';
    style.textContent = `
      .unfugly-pinned-wrapper {
        border: 2px solid #1e90ff !important;
        box-shadow: 0 0 12px rgba(30, 144, 255, 0.3) !important;
        border-radius: 9px !important;
        margin: 8px 6px 12px 6px !important;
        padding: 6px 0 6px 0 !important;
        background: rgba(30, 144, 255, 0.03) !important;
        transition: all 0.25s ease !important;
      }
      .unfugly-pinned-wrapper.drag-over-zone {
        border-color: #00E676 !important;
        box-shadow: 0 0 14px rgba(0, 230, 118, 0.4) !important;
        background: rgba(0, 230, 118, 0.04) !important;
      }
      .unfugly-pinned-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 2px 10px 6px 10px;
        border-bottom: 1px dashed rgba(30, 144, 255, 0.32);
        margin-bottom: 4px;
        user-select: none;
      }
      .unfugly-pinned-badge {
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 1.2px;
        color: #1e90ff;
        text-transform: uppercase;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
      .unfugly-pinned-actions {
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .unfugly-header-btn {
        background: rgba(30, 144, 255, 0.08);
        border: 1px solid rgba(30, 144, 255, 0.35);
        color: #1e90ff;
        border-radius: 4px;
        font-size: 10px;
        font-weight: 600;
        padding: 2px 7px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: all 0.15s ease;
      }
      .unfugly-header-btn:hover {
        background: rgba(30, 144, 255, 0.2);
        border-color: #1e90ff;
        transform: translateY(-1px);
      }
      .unfugly-header-btn.active {
        background: #1e90ff;
        color: #ffffff;
        border-color: #1e90ff;
      }
      .unfugly-other-wrapper {
        margin: 6px 0;
        padding-top: 4px;
      }
      .unfugly-other-header {
        font-size: 10px;
        font-weight: 700;
        color: #94a3b8;
        letter-spacing: 1px;
        text-transform: uppercase;
        padding: 4px 14px 4px 14px;
        margin-bottom: 2px;
        user-select: none;
      }
      .unfugly-nav-item-wrapper {
        display: flex;
        align-items: center;
        position: relative;
        transition: background 0.15s ease;
      }
      .unfugly-nav-item-wrapper.is-dragging {
        opacity: 0.45;
        background: rgba(30, 144, 255, 0.15);
      }
      .unfugly-nav-item-wrapper .nav-link {
        flex: 1;
        padding-right: 54px !important;
      }
      .unfugly-item-controls {
        position: absolute;
        right: 8px;
        display: flex;
        align-items: center;
        gap: 3px;
        z-index: 2;
      }
      .unfugly-pin-toggle-btn {
        background: transparent;
        border: none;
        cursor: pointer;
        font-size: 11px;
        padding: 2px 4px;
        border-radius: 4px;
        opacity: 0.35;
        transition: all 0.15s ease;
        line-height: 1;
      }
      .unfugly-nav-item-wrapper:hover .unfugly-pin-toggle-btn,
      .unfugly-pin-toggle-btn.is-pinned {
        opacity: 1;
      }
      .unfugly-pin-toggle-btn.is-pinned {
        filter: drop-shadow(0 0 3px rgba(30, 144, 255, 0.7));
      }
      .unfugly-pin-toggle-btn:hover {
        transform: scale(1.2);
        opacity: 1 !important;
      }
      .unfugly-reorder-btn {
        display: none;
        background: rgba(0, 0, 0, 0.06);
        border: 1px solid rgba(0, 0, 0, 0.12);
        color: #475569;
        cursor: pointer;
        font-size: 9px;
        padding: 1px 4px;
        border-radius: 3px;
        line-height: 1;
        transition: all 0.12s ease;
      }
      .unfugly-reorder-mode .unfugly-reorder-btn {
        display: inline-flex;
      }
      .unfugly-reorder-btn:hover {
        background: #1e90ff;
        color: #ffffff;
        border-color: #1e90ff;
      }
      .unfugly-drop-placeholder {
        height: 3px;
        background: #1e90ff;
        border-radius: 2px;
        margin: 2px 8px;
        box-shadow: 0 0 6px rgba(30, 144, 255, 0.8);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  injectPinnedStyles();

  // Load stored state
  chrome.storage.local.get(['unfuglySpPinnedTabs', 'unfuglySpSidebarOrder'], (data) => {
    let pinnedIds = data.unfuglySpPinnedTabs;
    if (!Array.isArray(pinnedIds)) {
      pinnedIds = [...DEFAULT_PINNED_IDS];
    }

    let customOrder = data.unfuglySpSidebarOrder;
    if (!Array.isArray(customOrder)) {
      customOrder = [];
    }

    renderSidebarSections(pinnedIds, customOrder);
  });

  function renderSidebarSections(pinnedIds, customOrder) {
    // Collect all nav link elements (id="listId...")
    const allLinks = Array.from(accordion.querySelectorAll('a[id^="listId"]'));
    if (!allLinks.length) return;

    // Create container elements if not present
    let pinnedWrapper = document.getElementById('unfugly-pinned-wrapper');
    if (!pinnedWrapper) {
      pinnedWrapper = document.createElement('div');
      pinnedWrapper.id = 'unfugly-pinned-wrapper';
      pinnedWrapper.className = 'unfugly-pinned-wrapper';
      pinnedWrapper.innerHTML = `
        <div class="unfugly-pinned-header">
          <div class="unfugly-pinned-title">
            <span class="unfugly-pinned-badge">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 4v3.5l2 2V11h-5.5v7.5l-1 1-1-1V11H5V9.5l2-2V4h9m1-2H7a1 1 0 0 0-1 1v2.5a1 1 0 0 0 .29.71L8 8v1a1 1 0 0 0 1 1h1.5v6.59l1.29 1.29a1 1 0 0 0 1.42 0L14.5 16.59V10H16a1 1 0 0 0 1-1V8l1.71-1.79A1 1 0 0 0 19 5.5V3a1 1 0 0 0-1-1z"/>
              </svg>
              PINNED SHORTCUTS
            </span>
          </div>
          <div class="unfugly-pinned-actions">
            <button type="button" class="unfugly-header-btn" id="unfugly-btn-reorder" title="Toggle Reorder Controls">
              <span>⚙️</span> Customize
            </button>
            <button type="button" class="unfugly-header-btn" id="unfugly-btn-reset" title="Reset to default pinned tabs">
              ↺ Reset
            </button>
          </div>
        </div>
        <div class="unfugly-pinned-list" id="unfugly-pinned-list"></div>
      `;
    }

    let otherWrapper = document.getElementById('unfugly-other-wrapper');
    if (!otherWrapper) {
      otherWrapper = document.createElement('div');
      otherWrapper.id = 'unfugly-other-wrapper';
      otherWrapper.className = 'unfugly-other-wrapper';
      otherWrapper.innerHTML = `
        <div class="unfugly-other-header">All Portal Services</div>
        <div class="unfugly-other-list" id="unfugly-other-list"></div>
      `;
    }

    // Place containers at the top of accordion
    if (accordion.firstElementChild !== pinnedWrapper) {
      accordion.insertBefore(pinnedWrapper, accordion.firstChild);
    }
    if (pinnedWrapper.nextElementSibling !== otherWrapper) {
      accordion.insertBefore(otherWrapper, pinnedWrapper.nextSibling);
    }

    const pinnedList = document.getElementById('unfugly-pinned-list');
    const otherList = document.getElementById('unfugly-other-list');

    // Create a map of items by ID
    const itemMap = new Map();
    allLinks.forEach((link) => {
      let wrapper = link.closest('.unfugly-nav-item-wrapper');
      if (!wrapper) {
        wrapper = document.createElement('div');
        wrapper.className = 'unfugly-nav-item-wrapper';
        wrapper.dataset.listId = link.id;
        link.parentNode.insertBefore(wrapper, link);
        wrapper.appendChild(link);

        // Add control buttons
        const controls = document.createElement('div');
        controls.className = 'unfugly-item-controls';

        // Up & Down buttons
        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'unfugly-reorder-btn';
        upBtn.innerHTML = '▲';
        upBtn.title = 'Move Up';
        upBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          moveItem(wrapper, -1);
        };

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'unfugly-reorder-btn';
        downBtn.innerHTML = '▼';
        downBtn.title = 'Move Down';
        downBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          moveItem(wrapper, 1);
        };

        // Pin/Unpin Toggle
        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'unfugly-pin-toggle-btn';
        pinBtn.innerHTML = '📌';
        pinBtn.title = 'Pin / Unpin Tab';
        pinBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          togglePinTab(link.id);
        };

        controls.appendChild(upBtn);
        controls.appendChild(downBtn);
        controls.appendChild(pinBtn);
        wrapper.appendChild(controls);

        // Drag & drop support
        setupDragAndDrop(wrapper);
      }
      itemMap.set(link.id, wrapper);
    });

    // Determine ordering
    const sortedIds = [];
    if (customOrder && customOrder.length) {
      customOrder.forEach((id) => {
        if (itemMap.has(id)) sortedIds.push(id);
      });
    }
    // Append any unlisted items in original appearance order
    allLinks.forEach((link) => {
      if (!sortedIds.includes(link.id)) {
        sortedIds.push(link.id);
      }
    });

    // Render into appropriate container
    sortedIds.forEach((id) => {
      const wrapper = itemMap.get(id);
      if (!wrapper) return;

      const isPinned = pinnedIds.includes(id);
      const pinBtn = wrapper.querySelector('.unfugly-pin-toggle-btn');
      if (pinBtn) {
        if (isPinned) {
          pinBtn.classList.add('is-pinned');
          pinBtn.title = 'Unpin from Top';
        } else {
          pinBtn.classList.remove('is-pinned');
          pinBtn.title = 'Pin to DodgerBlue Top Box';
        }
      }

      if (isPinned) {
        pinnedList.appendChild(wrapper);
      } else {
        otherList.appendChild(wrapper);
      }
    });

    // Hook Header Actions
    const reorderBtn = document.getElementById('unfugly-btn-reorder');
    if (reorderBtn) {
      reorderBtn.onclick = (e) => {
        e.preventDefault();
        const isEditing = accordion.classList.toggle('unfugly-reorder-mode');
        reorderBtn.classList.toggle('active', isEditing);
        reorderBtn.innerHTML = isEditing ? '✓ Done' : '<span>⚙️</span> Customize';
      };
    }

    const resetBtn = document.getElementById('unfugly-btn-reset');
    if (resetBtn) {
      resetBtn.onclick = (e) => {
        e.preventDefault();
        chrome.storage.local.set(
          {
            unfuglySpPinnedTabs: [...DEFAULT_PINNED_IDS],
            unfuglySpSidebarOrder: []
          },
          () => {
            renderSidebarSections([...DEFAULT_PINNED_IDS], []);
          }
        );
      };
    }
  }

  function togglePinTab(targetId) {
    chrome.storage.local.get(['unfuglySpPinnedTabs', 'unfuglySpSidebarOrder'], (data) => {
      let pinnedIds = data.unfuglySpPinnedTabs;
      if (!Array.isArray(pinnedIds)) pinnedIds = [...DEFAULT_PINNED_IDS];

      if (pinnedIds.includes(targetId)) {
        pinnedIds = pinnedIds.filter((id) => id !== targetId);
      } else {
        pinnedIds.push(targetId);
      }

      chrome.storage.local.set({ unfuglySpPinnedTabs: pinnedIds }, () => {
        renderSidebarSections(pinnedIds, data.unfuglySpSidebarOrder || []);
      });
    });
  }

  function moveItem(wrapper, direction) {
    const parent = wrapper.parentElement;
    if (!parent) return;

    if (direction === -1 && wrapper.previousElementSibling) {
      parent.insertBefore(wrapper, wrapper.previousElementSibling);
      saveCurrentOrder();
    } else if (direction === 1 && wrapper.nextElementSibling) {
      parent.insertBefore(wrapper.nextElementSibling, wrapper);
      saveCurrentOrder();
    }
  }

  function saveCurrentOrder() {
    const allWrappers = Array.from(accordion.querySelectorAll('.unfugly-nav-item-wrapper'));
    const order = allWrappers.map((w) => w.dataset.listId).filter(Boolean);

    const pinnedList = document.getElementById('unfugly-pinned-list');
    const pinnedWrappers = pinnedList ? Array.from(pinnedList.querySelectorAll('.unfugly-nav-item-wrapper')) : [];
    const pinnedIds = pinnedWrappers.map((w) => w.dataset.listId).filter(Boolean);

    chrome.storage.local.set({
      unfuglySpSidebarOrder: order,
      unfuglySpPinnedTabs: pinnedIds
    });
  }

  let draggedItem = null;

  function setupDragAndDrop(wrapper) {
    wrapper.draggable = true;

    wrapper.addEventListener('dragstart', (e) => {
      draggedItem = wrapper;
      wrapper.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', wrapper.dataset.listId);
    });

    wrapper.addEventListener('dragend', () => {
      wrapper.classList.remove('is-dragging');
      draggedItem = null;
      document.querySelectorAll('.unfugly-pinned-wrapper').forEach((el) => el.classList.remove('drag-over-zone'));
      saveCurrentOrder();
    });

    wrapper.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!draggedItem || draggedItem === wrapper) return;

      const rect = wrapper.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const parent = wrapper.parentElement;

      if (e.clientY < midY) {
        parent.insertBefore(draggedItem, wrapper);
      } else {
        parent.insertBefore(draggedItem, wrapper.nextSibling);
      }
    });
  }
}

// Initialize pinned sidebar
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupPinnedSidebar);
} else {
  setupPinnedSidebar();
}

// =====================================================================
// Automated 100% Local ONNX Captcha Solver for Student Portal (SP)
// Solves and auto-fills the captcha on page load, reflects the solved
// value on the UI, includes background idle session auto-recovery to
// eliminate dead submits, and applies refined Unfugly signature styling.
// =====================================================================
function setupSpCaptchaSolver() {
  const CAPTCHA_INPUT_SELECTORS = [
    '#captcha',
    'input[name="captcha"]',
    'input[placeholder*="captcha" i]'
  ];
  const CAPTCHA_IMG_SELECTORS = [
    '#secure_captcha',
    '#captchaImg',
    'img[data-src*="SCaptchaServlet"]',
    'img[src*="SCaptchaServlet"]'
  ];

  const PAGE_LOAD_TIME = Date.now();
  // SP Tomcat server guest session inactivity timeout is ~3-5 mins.
  // After 3 minutes and 20 seconds idle, session is stale and will fail on submit.
  const STALE_SESSION_MS = 200 * 1000;

  let isSolving = false;
  let solvedBlobUrl = '';
  let retryCount = 0;
  let hasHandledStaleSession = false;

  // Restore cached username if page was auto-reloaded from a stale background session
  try {
    const cachedUser = sessionStorage.getItem('unfugly_cached_login_user');
    if (cachedUser) {
      sessionStorage.removeItem('unfugly_cached_login_user');
      setTimeout(() => {
        const uInput = document.getElementById('username');
        if (uInput && !uInput.value) {
          setNativeInputValue(uInput, cachedUser);
        }
      }, 50);
    }
  } catch (_) {}

  // Check if current page session is stale after being open in background
  function handleStaleSessionReload() {
    if (hasHandledStaleSession) return true;
    if (Date.now() - PAGE_LOAD_TIME > STALE_SESSION_MS) {
      hasHandledStaleSession = true;
      try {
        const uInput = document.getElementById('username');
        if (uInput && uInput.value) {
          sessionStorage.setItem('unfugly_cached_login_user', uInput.value);
        }
      } catch (_) {}
      window.location.reload();
      return true;
    }
    return false;
  }

  // Detect student returning to a tab that sat idle in the background
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      handleStaleSessionReload();
    }
  });
  window.addEventListener('focus', () => {
    handleStaleSessionReload();
  });

  function findCaptchaElements() {
    let input = null;
    let img = null;

    for (const sel of CAPTCHA_INPUT_SELECTORS) {
      const el = document.querySelector(sel);
      if (el && el.offsetParent !== null) {
        input = el;
        break;
      }
    }

    for (const sel of CAPTCHA_IMG_SELECTORS) {
      const el = document.querySelector(sel);
      if (el) {
        img = el;
        break;
      }
    }

    return { input, img };
  }

  function injectUnfuglyStyles() {
    if (document.getElementById('unfugly-sp-captcha-styles')) return;
    const style = document.createElement('style');
    style.id = 'unfugly-sp-captcha-styles';
    style.textContent = `
      .unfugly-solved-input {
        border: 2px solid #00E676 !important;
        box-shadow: 0 0 0 3px rgba(0, 230, 118, 0.22) !important;
        outline: none !important;
        transition: all 0.25s ease-in-out !important;
      }
      .unfugly-solving-input {
        border: 2px solid rgba(0, 230, 118, 0.5) !important;
        box-shadow: 0 0 0 3px rgba(0, 230, 118, 0.12) !important;
        animation: unfuglyPulseGlow 1.4s infinite alternate ease-in-out !important;
      }
      @keyframes unfuglyPulseGlow {
        from { box-shadow: 0 0 0 2px rgba(0, 230, 118, 0.1); }
        to { box-shadow: 0 0 0 4px rgba(0, 230, 118, 0.35); }
      }
      .unfugly-captcha-badge-container {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 7px;
        margin-bottom: 5px;
        font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
      }
      .unfugly-captcha-badge {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(0, 230, 118, 0.45);
        border-radius: 8px;
        padding: 5px 10px;
        font-size: 11.5px;
        font-weight: 600;
        color: #00E676;
        cursor: default;
        user-select: none;
        backdrop-filter: blur(8px);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35), 0 0 10px rgba(0, 230, 118, 0.18);
        transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      }
      .unfugly-captcha-badge:hover {
        border-color: #00E676;
        box-shadow: 0 4px 18px rgba(0, 230, 118, 0.32);
        transform: translateY(-1px);
      }
      .unfugly-badge-label {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: #00E676;
        letter-spacing: 0.3px;
      }
      .unfugly-badge-value {
        font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace;
        font-weight: 700;
        font-size: 13px;
        letter-spacing: 2px;
        color: #ffffff;
        background: rgba(0, 230, 118, 0.16);
        padding: 2px 7px;
        border-radius: 5px;
        border: 1px solid rgba(0, 230, 118, 0.35);
      }
      .unfugly-retry-btn {
        background: transparent;
        border: none;
        color: #94a3b8;
        cursor: pointer;
        padding: 4px 6px;
        border-radius: 5px;
        display: inline-flex;
        align-items: center;
        transition: all 0.2s ease;
      }
      .unfugly-retry-btn:hover {
        color: #00E676;
        background: rgba(0, 230, 118, 0.12);
        transform: rotate(35deg);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function renderUiReflection(input, solvedText, duration) {
    let container = document.getElementById('unfugly-captcha-reflection');
    if (!container) {
      container = document.createElement('div');
      container.id = 'unfugly-captcha-reflection';
      container.className = 'unfugly-captcha-badge-container';

      const parentFormGroup = input.closest('.form-group') || input.parentElement;
      if (parentFormGroup) {
        parentFormGroup.appendChild(container);
      } else {
        input.insertAdjacentElement('afterend', container);
      }
    }

    container.innerHTML = `
      <div class="unfugly-captcha-badge" title="Solved by Unfugly (sub-50ms offline ONNX)">
        <span class="unfugly-badge-label">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#00E676" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          Solved by Unfugly:
        </span>
        <span class="unfugly-badge-value">${solvedText}</span>
      </div>
      <button type="button" class="unfugly-retry-btn" id="unfugly-captcha-re-solve" title="Re-solve captcha">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
        </svg>
      </button>
    `;

    const retryBtn = document.getElementById('unfugly-captcha-re-solve');
    if (retryBtn) {
      retryBtn.onclick = (e) => {
        e.preventDefault();
        solvedBlobUrl = '';
        triggerSolve(true);
      };
    }
  }

  function extractImageBase64(img) {
    return new Promise((resolve, reject) => {
      try {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height || width < 20 || height < 10) {
          return reject(new Error('Image has not decoded visual dimensions yet'));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl && dataUrl.length > 200) {
          resolve(dataUrl);
        } else {
          reject(new Error('Canvas generated empty data'));
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  function setNativeInputValue(input, val) {
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (nativeSetter) {
      nativeSetter.call(input, val);
    } else {
      input.value = val;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function triggerSolve(force = false) {
    if (isSolving) return;

    const { input, img } = findCaptchaElements();
    if (!input || !img) return;

    // CRITICAL: The real captcha from SCaptchaServlet is loaded as a blob URL by guardlogin.js:
    // img.src = "blob:https://sp.srmist.edu.in/..."
    // If img.src is empty or not loaded yet, guardlogin.js is still fetching. DO NOT TOUCH IT YET!
    const src = img.src || '';
    if (!src || !src.startsWith('blob:') || !img.complete || img.naturalWidth === 0) {
      return;
    }

    // Skip if this exact blob image has already been solved
    if (!force && src === solvedBlobUrl) {
      return;
    }

    isSolving = true;
    injectUnfuglyStyles();

    input.classList.add('unfugly-solving-input');
    input.title = 'Solving captcha via offline ONNX…';

    try {
      const imageBase64 = await extractImageBase64(img);
      solvedBlobUrl = src;

      chrome.runtime.sendMessage(
        { action: 'solve_sp_captcha', imageBase64 },
        (response) => {
          isSolving = false;
          input.classList.remove('unfugly-solving-input');

          if (response && response.success && response.text) {
            const cleanText = response.text.trim();
            setNativeInputValue(input, cleanText);

            // Unfugly signature colour border
            input.classList.add('unfugly-solved-input');

            // On hover tooltip: "Solved by Unfugly"
            input.title = 'Solved by Unfugly';

            // Reflect on UI for visual verification
            renderUiReflection(input, cleanText, response.duration);
            retryCount = 0;
          } else {
            input.classList.remove('unfugly-solved-input');
            input.title = 'Captcha solver failed — please enter manually';
            if (retryCount < 2) {
              retryCount++;
              setTimeout(() => {
                solvedBlobUrl = '';
                triggerSolve(true);
              }, 1200);
            }
          }
        }
      );
    } catch (_) {
      isSolving = false;
      input.classList.remove('unfugly-solving-input');
    }
  }

  // Hook image load directly (fires when guardlogin.js sets img.src = URL.createObjectURL)
  function attachImageListener() {
    const { img } = findCaptchaElements();
    if (img) {
      img.addEventListener('load', () => {
        // Small 80ms breathing room to ensure rendering pipeline finished
        setTimeout(() => triggerSolve(), 80);
      });

      // If user clicks the captcha image to refresh it
      img.addEventListener('click', () => {
        solvedBlobUrl = '';
      });
    }

    // Also attach to refresh button
    const refreshBtn = document.getElementById('btnRefresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        solvedBlobUrl = '';
      });
    }

    // Guard login form submission & Enter key
    const loginForm = document.getElementById('login_form');
    if (loginForm) {
      // Pre-submit stale session check
      loginForm.addEventListener(
        'submit',
        (e) => {
          if (handleStaleSessionReload()) {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }

          // Clean up duplicate appended token inputs from previous attempts
          const dtokens = loginForm.querySelectorAll('input[name^="dtoken_"]');
          for (let i = 1; i < dtokens.length; i++) {
            dtokens[i].remove();
          }
          const cptokens = loginForm.querySelectorAll('input[name^="cptoken_"]');
          for (let i = 1; i < cptokens.length; i++) {
            cptokens[i].remove();
          }
        },
        true
      );
    }

    // Allow Enter key to trigger submit without getting swallowed
    ['#username', '#password', '#captcha'].forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            if (handleStaleSessionReload()) {
              e.preventDefault();
              e.stopImmediatePropagation();
              return;
            }
          }
        });
      }
    });
  }

  // Initial setup
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      attachImageListener();
      triggerSolve();
    });
  } else {
    attachImageListener();
    triggerSolve();
  }

  // MutationObserver strictly watching img src changes
  const targetImg = document.querySelector(CAPTCHA_IMG_SELECTORS.join(','));
  if (targetImg) {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.attributeName === 'src') {
          if (targetImg.src && targetImg.src.startsWith('blob:') && targetImg.src !== solvedBlobUrl) {
            setTimeout(() => triggerSolve(), 80);
          }
        }
      }
    });
    observer.observe(targetImg, { attributes: true, attributeFilter: ['src'] });
  }
}

setupSpCaptchaSolver();

