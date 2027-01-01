// sp_content.js
// Content script for Student Portal (sp.srmist.edu.in) to add inline attendance margin

// Feature flags (per docs/ARCHITECTURE.md Section 13.3)
const SP_FLAGS = {
    spCaptchaOnnx: false,
    spCookieProbeAuth: false,
};

/**
 * Displays an informational message as a toast notification (1:1 copy of Academia's displayInfoMessage).
 * @param {string} message The message to display.
 * @param {number} duration The duration in milliseconds for the message to be displayed.
 * @param {string} type The type of message ('info', 'success', 'error', 'critical').
 */
function displayInfoMessage(message, duration = 3000, type = 'info') {
    const parent = document.body || document.documentElement;
    if (!parent) return;

    const msgContainer = document.getElementById('unfugly-msg-container') || document.createElement('div');
    msgContainer.id = 'unfugly-msg-container';
    msgContainer.style.cssText = `
        position: fixed;
        display: flex;
        justify-content: center;
        width: auto;
        bottom: 50px;
        left: 50%;
        flex-direction: column;
        pointer-events: none;
        z-index: 999999;
    `;
    const infoBox = document.createElement('div');
    infoBox.className = 'unfugly-info-box';
    infoBox.style.cssText = `
        transform: translateX(-50%);
        padding: 15px 25px;
        border-radius: 8px;
        color: white;
        font-size: 16px;
        font-family: Arial, sans-serif;
        justify-content: center;
        text-align: center;
        pointer-events: auto;
        z-index: 1000;
        box-shadow: 0 4px 6px rgba(0,0,0,0.1);
        transition: opacity 0.3s ease-in-out, transform 0.3s ease-in-out;
        opacity: 0;
    `;

    switch (type) {
        case 'error':
            infoBox.style.backgroundColor = '#E57373';
            break;
        case 'success':
            infoBox.style.backgroundColor = '#81C784';
            break;
        case 'info':
        default:
            infoBox.style.backgroundColor = '#337ab7';
            break;
        case 'critical':
            infoBox.style.backgroundColor = '#FBC02D';
            break;
    }

    infoBox.textContent = message;
    if (!msgContainer.parentNode) {
        parent.appendChild(msgContainer);
    }
    msgContainer.appendChild(infoBox);

    setTimeout(() => {
        infoBox.style.opacity = '1';
        infoBox.style.transform = 'translate(-50%, -10px)';
    }, 10);

    setTimeout(() => {
        infoBox.style.opacity = '0';
        infoBox.style.transform = 'translate(-50%, 0)';
        setTimeout(() => {
            if (infoBox.parentNode) {
                infoBox.parentNode.removeChild(infoBox);
            }
        }, 500);
    }, duration);
}
window.displayInfoMessage = displayInfoMessage;

/**
 * Fetches the latest version number from remote and compares it with the extension's current version.
 * Triggers background update check and shows a toast if a newer version is available.
 */
async function checkVersion() {
    try {
        const currentVersion = chrome.runtime.getManifest().version;
        const response = await fetch('https://raw.githubusercontent.com/Garv767/Unfugly/refs/heads/main/version.txt');
        if (!response.ok) return;

        const latestVersion = (await response.text()).trim();
        const currentParts = currentVersion.split('.').map(Number);
        const latestParts = latestVersion.split('.').map(Number);
        const maxLength = Math.max(currentParts.length, latestParts.length);

        for (let i = 0; i < maxLength; i++) {
            const currentPart = currentParts[i] || 0;
            const latestPart = latestParts[i] || 0;
            if (currentPart < latestPart) {
                chrome.runtime.sendMessage({ action: 'trigger_update' }, (res) => {
                    const msg = (chrome.runtime.lastError || res?.status === 'update_available')
                        ? `Unfugly updated to v${latestVersion}. Please refresh the page.`
                        : `Unfugly v${latestVersion} available, updating...`;
                    displayInfoMessage(msg, 8000, 'critical');
                });
                return;
            }
            if (currentPart > latestPart) return;
        }
    } catch (_) {}
}
checkVersion();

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

    // Detect column indexes dynamically from the header
    let maxIdx = 2;
    let attIdx = 3;
    let pctIdx = -1;

    // Inject header
    const theadTr = targetTable.querySelector('thead tr');
    if (theadTr) {
        const ths = Array.from(theadTr.querySelectorAll('th, td'));
        ths.forEach((th, idx) => {
            const t = (th.textContent || '').trim().toLowerCase();
            if (t.includes('max') || t.includes('total hours')) maxIdx = idx;
            else if (t.includes('att') && !t.includes('percentage') && !t.includes('%')) attIdx = idx;
            else if (t.includes('total percentage') || t.includes('total %')) pctIdx = idx;
            else if (pctIdx === -1 && (t.includes('percentage') || t.includes('%'))) pctIdx = idx;
        });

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
        if (tds.length >= 5) {
            // Check if this row is the summary Total row
            const firstCellText = (tds[0]?.textContent || '').trim().toLowerCase();
            const rowText = (tr.textContent || '').trim().toLowerCase();
            const isTotalRow = firstCellText === 'total' || firstCellText.startsWith('total') || rowText.startsWith('total');

            if (isTotalRow) {
                // DO NOT add margin on total row! (Leave blank dash)
                const marginTd = document.createElement('td');
                marginTd.innerHTML = '<span style="color:#888;">-</span>';
                tr.appendChild(marginTd);
                return;
            }

            // Columns for <2030: Code, Description, Max. hours, Att. hours, Absent hours, Total Percentage (col 5)
            // Columns for >=2030: Code, Description, Max. hours, Att. hours, Absent hours, Average %, OD/ML Percentage, Total Percentage (col 7)
            const effectivePctIdx = pctIdx !== -1 ? pctIdx : (tds.length >= 8 ? 7 : 5);
            const maxHoursRaw = (tds[maxIdx]?.textContent || '').trim();
            const attHoursRaw = (tds[attIdx]?.textContent || '').trim();
            const percentageRaw = (tds[effectivePctIdx]?.textContent || '').trim();

            const totalClasses = parseInt(maxHoursRaw, 10);
            const attendedClasses = parseInt(attHoursRaw, 10);
            let currentPercentage = parseFloat(percentageRaw);
            if (isNaN(currentPercentage) && totalClasses > 0) {
                currentPercentage = (attendedClasses / totalClasses) * 100;
            }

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
// full-width dodgerblue boundary with pure drag-and-drop reordering,
// jiggle animations, attach/detach transitions, and zero layout shift.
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
    'listId24',   // Examination Results
    'listId69',   // Fee Payment
    'listId129'   // Academic Calender/Planner
  ];

  // Official portal sequence to strictly preserve unpinned items in natural order
  const OFFICIAL_PORTAL_ORDER = [
    'listId1',    // Dashboard
    'listId17',   // Personal Details
    'listId69',   // Fee Payment
    'listId8',    // Grade / Mark & Credit
    'listId84',   // Scholarship Renewal
    'listId27',   // Course List
    'listId24',   // Examination Results
    'listId9',    // Attendance Details
    'listId129',  // Academic Calender/Planner
    'listId142',  // Hostel Management
    'listId10',   // Timetable
    'listId14',   // Course Schedule
    'listId11',   // Course Plan
    'listId135',  // Faculty Feedback - Phase II
    'listId13',   // Internal Mark Details
    'listId12',   // Exam Revaluation Result
    'listId3',    // Circulars
    'listId5',    // Summer Term Registration
    'listId137',  // Student Feedback / Subject Registration (varies by batch)
    'listId119',  // Feedback
    'listId22',   // Online Elective Registration
    'listId42',   // Exam HallTicket
    'listId44',   // Application for Graduation
    'listId46',   // Student Transport Booking
    'listId49',   // Convocation Registration
    'listId54',   // Student ID Card
    'listId60',   // APAAR/ABC Registration
    'listId57',   // Change of Branch
    'listId58',   // Hostel Booking
    'listId59',   // Bio Data
    'listId61',   // Online Certificate Booking
    'listId66',   // ABC Details
    'listId74',   // Student Bonafide Online
    'listId83',   // Enrollment Form
    'listId94',   // Online Course Registration
    'listId95',   // Placement Insight Dashboard
    'listId99',   // Summer Course Details
    'listId100',  // Course Registration
    'listId114',  // NPTEL Credit Transfer
    'listId116',  // Hostel Onboarding
    'listId124',  // Fee Installment Booking
    'listId126',  // Exam Time Table
    'listId140',  // Course Registration - Choice Based
    'listId139',  // Course Drop
    'listId141',  // Course Registration - Fast Track
    'listId143'   // Credit Transfer for Higher Sem
  ];

  function injectPinnedStyles() {
    if (document.getElementById('unfugly-pinned-sidebar-styles')) return;
    const style = document.createElement('style');
    style.id = 'unfugly-pinned-sidebar-styles';
    style.textContent = `
      /* Eliminate sidebar hover layout shift with permanent stable scrollbar */
      .sidenav-menu {
        scrollbar-gutter: stable !important;
        overflow-y: scroll !important;
      }
      .sidenav-menu::-webkit-scrollbar {
        width: 5px !important;
      }
      .sidenav-menu::-webkit-scrollbar-track {
        background: transparent !important;
      }
      .sidenav-menu::-webkit-scrollbar-thumb {
        background: rgba(0, 0, 0, 0.12) !important;
        border-radius: 4px !important;
      }
      .sidenav-menu:hover::-webkit-scrollbar-thumb {
        background: rgba(0, 0, 0, 0.28) !important;
      }

      /* Consistent wrapping so full titles remain readable without truncation */
      .sidenav .nav-link,
      .unfugly-nav-item-wrapper .nav-link {
        white-space: normal !important;
        word-break: break-word !important;
        overflow-wrap: break-word !important;
        text-overflow: clip !important;
        line-height: 1.35 !important;
        padding-top: 7px !important;
        padding-bottom: 7px !important;
        padding-right: 32px !important;
      }

      /* Pinned Container: Neutral Dark Grey matching Unfuglied page */
      .unfugly-pinned-wrapper {
        background: #181818 !important;
        border: 1px solid rgba(255, 255, 255, 0.08) !important;
        border-radius: 8px !important;
        margin: 6px 8px 10px 8px !important;
        padding: 4px 4px 6px 4px !important;
        box-shadow: none !important;
        box-sizing: border-box !important;
        transition: all 0.2s ease !important;
      }
      .unfugly-pinned-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 10px 4px 12px;
        user-select: none;
      }
      .unfugly-pinned-title {
        display: inline-block;
        font-size: 11px;
        font-weight: 600;
        text-transform: none;
        letter-spacing: 0.3px;
        color: #9ca3af !important;
        background: transparent !important;
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        margin: 0 !important;
        font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
      }
      .unfugly-pinned-wrapper.drag-over-zone {
        background: #262626 !important;
        box-shadow: 0 0 12px rgba(255, 255, 255, 0.15) !important;
      }
      .unfugly-item-row.unfugly-active-tab {
        background: #2a2a2a !important;
        border-radius: 6px !important;
      }
      .unfugly-item-row.unfugly-active-tab .nav-link {
        color: #ffffff !important;
        font-weight: 600 !important;
      }
      .unfugly-pinned-wrapper .nav-link {
        color: #e2e8f0 !important;
        font-weight: 500 !important;
      }
      .unfugly-pinned-wrapper .nav-link:hover {
        color: #ffffff !important;
      }
      .unfugly-pinned-wrapper .unfugly-drag-handle {
        color: #64748b !important;
      }
      .unfugly-pinned-wrapper .unfugly-nav-item-wrapper:hover .unfugly-drag-handle {
        color: #60a5fa !important;
      }
      .unfugly-pinned-wrapper .unfugly-item-row:hover {
        background: rgba(255, 255, 255, 0.07) !important;
        border-radius: 6px !important;
      }
      .unfugly-pinned-wrapper .nav-link .nav-link-icon,
      .unfugly-pinned-wrapper .nav-link i,
      .unfugly-pinned-wrapper .nav-link svg {
        color: #94a3b8 !important;
        fill: currentColor !important;
      }
      .unfugly-pinned-wrapper .nav-link:hover .nav-link-icon,
      .unfugly-pinned-wrapper .nav-link:hover i,
      .unfugly-pinned-wrapper .nav-link:hover svg {
        color: #60a5fa !important;
      }
      .unfugly-pinned-wrapper .collapse .nav-link {
        color: #94a3b8 !important;
        opacity: 0.9 !important;
        padding-left: 28px !important;
      }
      .unfugly-pinned-wrapper .collapse .nav-link:hover {
        color: #ffffff !important;
        opacity: 1 !important;
        background: rgba(255, 255, 255, 0.07) !important;
      }
      .unfugly-other-wrapper {
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      .unfugly-pinned-list,
      .unfugly-other-list {
        min-height: 10px;
        width: 100%;
      }

      /* Navigation Item Wrapper & Drag Grip Affordance */
      .unfugly-nav-item-wrapper {
        display: block;
        position: relative;
        user-select: none;
        transition: transform 0.18s ease, opacity 0.18s ease, background-color 0.15s ease;
      }
      .unfugly-item-row {
        display: flex;
        align-items: center;
        width: 100%;
        cursor: grab;
      }
      .unfugly-item-row:active {
        cursor: grabbing;
      }
      .unfugly-item-row .nav-link {
        flex: 1;
      }
      .unfugly-drag-handle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0 4px 0 8px;
        color: #94a3b8;
        cursor: grab;
        opacity: 0.65;
        flex-shrink: 0;
        transition: opacity 0.15s ease, color 0.15s ease, transform 0.15s ease;
      }
      .unfugly-nav-item-wrapper:hover .unfugly-drag-handle {
        opacity: 1;
        color: #475569;
        transform: scale(1.1);
      }
      .unfugly-nav-item-wrapper.is-dragging {
        opacity: 0.35 !important;
      }

      /* Jiggle Animation during active drag */
      @keyframes unfuglyJiggle {
        0% { transform: rotate(0deg); }
        25% { transform: rotate(-0.55deg); }
        75% { transform: rotate(0.55deg); }
        100% { transform: rotate(0deg); }
      }
      .unfugly-dragging-active .unfugly-nav-item-wrapper:not(.is-dragging) {
        animation: unfuglyJiggle 0.2s infinite ease-in-out;
      }

      /* Drop indicator line */
      .unfugly-drop-indicator {
        height: 2px;
        background: #1E88E5;
        box-shadow: 0 0 8px rgba(30, 136, 229, 0.9);
        margin: 1px 0;
        pointer-events: none;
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
    try {
      const activeView = sessionStorage.getItem('unfugly_sp_active_view');
      const activeKey = sessionStorage.getItem('unfugly_sp_active_tab_key');
      if (activeView !== 'unfuglied') {
        document.querySelectorAll('#accordionSidenav .unfugly-item-row.unfugly-active-tab').forEach(r => r.classList.remove('unfugly-active-tab'));
        if (activeKey) {
          const matchWrapper = document.querySelector(`#accordionSidenav .unfugly-nav-item-wrapper[data-list-id="${activeKey}"] .unfugly-item-row`);
          if (matchWrapper) {
            matchWrapper.classList.add('unfugly-active-tab');
          } else {
            document.querySelectorAll('#accordionSidenav a:not(#unfugly-tab-unfuglied)').forEach(a => {
              if (a.id === activeKey || a.textContent.trim() === activeKey) {
                const row = a.closest('.unfugly-item-row');
                if (row) row.classList.add('unfugly-active-tab');
              }
            });
          }
        }
      }
      document.querySelectorAll('#accordionSidenav a:not(#unfugly-tab-unfuglied)').forEach((link) => {
        if (!link.dataset.unfuglyTabTrackBound) {
          link.dataset.unfuglyTabTrackBound = 'true';
          link.addEventListener('click', () => {
            try {
              sessionStorage.setItem('unfugly_sp_active_view', 'portal');
              const wrapper = link.closest('.unfugly-nav-item-wrapper');
              const tabKey = wrapper?.dataset?.listId || link.id || link.textContent.trim();
              sessionStorage.setItem('unfugly_sp_active_tab_key', tabKey);
            } catch (_) {}
          });
        }
      });
    } catch (_) {}
  });

  function createDragHandle() {
    const dragHandle = document.createElement('span');
    dragHandle.className = 'unfugly-drag-handle';
    dragHandle.title = 'Drag to reorder or pin/unpin';
    dragHandle.innerHTML = `
      <svg width="10" height="14" viewBox="0 0 10 16" fill="currentColor">
        <circle cx="2.5" cy="3" r="1.5"></circle>
        <circle cx="7.5" cy="3" r="1.5"></circle>
        <circle cx="2.5" cy="8" r="1.5"></circle>
        <circle cx="7.5" cy="8" r="1.5"></circle>
        <circle cx="2.5" cy="13" r="1.5"></circle>
        <circle cx="7.5" cy="13" r="1.5"></circle>
      </svg>
    `;
    return dragHandle;
  }

  function renderSidebarSections(pinnedIds, customOrder) {
    let pinnedWrapper = document.getElementById('unfugly-pinned-wrapper');
    if (!pinnedWrapper) {
      pinnedWrapper = document.createElement('div');
      pinnedWrapper.id = 'unfugly-pinned-wrapper';
      pinnedWrapper.className = 'unfugly-pinned-wrapper';
      pinnedWrapper.innerHTML = `
        <div class="unfugly-pinned-header" style="padding: 0; margin-bottom: 2px;">
          <div id="unfugly-tab-unfuglied-row" class="unfugly-item-row" style="cursor: pointer; display: flex; align-items: center; width: 100%; box-sizing: border-box; border-radius: 6px; transition: background 0.15s ease;">
            <span class="unfugly-drag-handle" style="visibility: hidden; pointer-events: none;" aria-hidden="true">
              <svg width="10" height="14" viewBox="0 0 10 16"></svg>
            </span>
            <a id="unfugly-tab-unfuglied" class="nav-link unfugly-unfuglied-tab-btn" href="javascript:void(0);" style="display:flex;align-items:center;flex:1;min-width:0;cursor:pointer;">
              <div class="nav-link-icon" style="display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">
                <img src="${chrome.runtime.getURL('images/icon128.png')}" style="width:16px;height:16px;object-fit:contain;border-radius:4px;border:1px solid rgba(128,128,128,0.3);display:block;" alt="Unfugly">
              </div>
              <span>Unfuglied</span>
            </a>
          </div>
        </div>
        <div class="unfugly-pinned-list" id="unfugly-pinned-list"></div>
      `;
    }

    const unfugliedTab = pinnedWrapper.querySelector('#unfugly-tab-unfuglied');
    if (unfugliedTab && !unfugliedTab.dataset.unfuglyBound) {
      unfugliedTab.dataset.unfuglyBound = 'true';
      unfugliedTab.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openUnfugliedSpPage();
      });
    }

    let otherWrapper = document.getElementById('unfugly-other-wrapper');
    if (!otherWrapper) {
      otherWrapper = document.createElement('div');
      otherWrapper.id = 'unfugly-other-wrapper';
      otherWrapper.className = 'unfugly-other-wrapper';
      otherWrapper.innerHTML = `<div class="unfugly-other-list" id="unfugly-other-list"></div>`;
    }

    const itemMap = new Map();

    // Scan ONLY top-level children of #accordionSidenav (exclude pinned/other wrappers and headings)
    // Any link nested inside a .collapse or .sidenav-menu-nested belongs to a dropdown group
    // and must NEVER be queried or flattened into a standalone item!
    const rawChildren = Array.from(accordion.children).filter(
      (el) => el !== pinnedWrapper && el !== otherWrapper && !el.classList.contains('sidenav-menu-heading')
    );

    let portalOrderIndex = 0;

    for (let i = 0; i < rawChildren.length; i++) {
      const el = rawChildren[i];

      // If already wrapped in unfugly wrapper, retain it
      if (el.classList.contains('unfugly-nav-item-wrapper')) {
        const id = el.dataset.listId;
        if (id) itemMap.set(id, el);
        continue;
      }

      // Check if this is a dropdown toggle (Hostel, SAP, etc.)
      const isDropdownToggle =
        el.matches('a[data-toggle="collapse"], a[data-bs-toggle="collapse"], a[data-target], a[href^="#collapse"]') ||
        (el.classList.contains('nav-link') && rawChildren[i + 1]?.classList.contains('collapse'));

      if (isDropdownToggle) {
        const toggleLink = el;
        // Group toggleLink with its collapse content container so sub-items stay intact
        let collapseDiv = rawChildren[i + 1]?.classList.contains('collapse')
          ? rawChildren[i + 1]
          : accordion.querySelector(toggleLink.dataset.target || toggleLink.getAttribute('href'));

        if (collapseDiv === rawChildren[i + 1]) {
          i++; // Skip collapseDiv in loop
        }

        const groupId =
          toggleLink.id ||
          (collapseDiv && collapseDiv.id) ||
          'group-' + toggleLink.textContent.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

        const wrapper = document.createElement('div');
        wrapper.className = 'unfugly-nav-item-wrapper unfugly-dropdown-group';
        wrapper.dataset.listId = groupId;
        wrapper.dataset.originalIndex = (portalOrderIndex++).toString();

        const row = document.createElement('div');
        row.className = 'unfugly-item-row';
        row.appendChild(createDragHandle());
        row.appendChild(toggleLink);
        wrapper.appendChild(row);

        if (collapseDiv) {
          wrapper.appendChild(collapseDiv);
        }

        setupDragAndDrop(wrapper);
        itemMap.set(groupId, wrapper);
      } else if (el.matches('a.nav-link') && !el.closest('.collapse, .sidenav-menu-nested')) {
        // Standalone top-level link
        const link = el;
        const linkId = link.id || 'link-' + portalOrderIndex;

        const wrapper = document.createElement('div');
        wrapper.className = 'unfugly-nav-item-wrapper';
        wrapper.dataset.listId = linkId;
        wrapper.dataset.originalIndex = (portalOrderIndex++).toString();

        const row = document.createElement('div');
        row.className = 'unfugly-item-row';
        row.appendChild(createDragHandle());
        row.appendChild(link);
        wrapper.appendChild(row);

        setupDragAndDrop(wrapper);
        itemMap.set(linkId, wrapper);
      }
    }

    if (!itemMap.size) return;

    // Place containers at the top of accordion
    if (accordion.firstElementChild !== pinnedWrapper) {
      accordion.insertBefore(pinnedWrapper, accordion.firstChild);
    }
    if (pinnedWrapper.nextElementSibling !== otherWrapper) {
      accordion.insertBefore(otherWrapper, pinnedWrapper.nextSibling);
    }

    const pinnedList = document.getElementById('unfugly-pinned-list');
    const otherList = document.getElementById('unfugly-other-list');

    // Make both lists direct drop targets
    pinnedList.ondragover = (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (draggedItem && draggedItem.parentElement !== pinnedList && pinnedList.children.length === 0) {
        pinnedList.appendChild(draggedItem);
      }
    };
    otherList.ondragover = (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (draggedItem && draggedItem.parentElement !== otherList && otherList.children.length === 0) {
        otherList.appendChild(draggedItem);
      }
    };

    // Determine pinned items in order
    const pinnedOrdered = [];
    if (customOrder && customOrder.length) {
      customOrder.forEach((id) => {
        if (pinnedIds.includes(id) && itemMap.has(id)) {
          pinnedOrdered.push(id);
        }
      });
    }
    pinnedIds.forEach((id) => {
      if (!pinnedOrdered.includes(id) && itemMap.has(id)) {
        pinnedOrdered.push(id);
      }
    });

    // Render pinned items
    pinnedOrdered.forEach((id) => {
      const wrapper = itemMap.get(id);
      if (wrapper) pinnedList.appendChild(wrapper);
    });

    // Render unpinned items strictly preserving official portal order
    const unpinnedWrappers = [];
    itemMap.forEach((wrapper, id) => {
      if (!pinnedOrdered.includes(id)) {
        unpinnedWrappers.push(wrapper);
      }
    });

    unpinnedWrappers.sort((a, b) => {
      const idA = a.dataset.listId || '';
      const idB = b.dataset.listId || '';
      const orderA = OFFICIAL_PORTAL_ORDER.indexOf(idA);
      const orderB = OFFICIAL_PORTAL_ORDER.indexOf(idB);
      const idxA = orderA !== -1 ? orderA : parseInt(a.dataset.originalIndex || '999', 10);
      const idxB = orderB !== -1 ? orderB : parseInt(b.dataset.originalIndex || '999', 10);
      return idxA - idxB;
    });

    unpinnedWrappers.forEach((wrapper) => {
      otherList.appendChild(wrapper);
    });
  }

  function saveCurrentOrder() {
    const pinnedList = document.getElementById('unfugly-pinned-list');
    const pinnedWrappers = pinnedList ? Array.from(pinnedList.querySelectorAll(':scope > .unfugly-nav-item-wrapper')) : [];
    const pinnedIds = pinnedWrappers.map((w) => w.dataset.listId).filter(Boolean);

    chrome.storage.local.set({
      unfuglySpSidebarOrder: pinnedIds,
      unfuglySpPinnedTabs: pinnedIds
    });
  }

  let draggedItem = null;

  function setupDragAndDrop(wrapper) {
    wrapper.draggable = true;

    wrapper.addEventListener('dragstart', (e) => {
      draggedItem = wrapper;
      wrapper.classList.add('is-dragging');
      document.body.classList.add('unfugly-dragging-active');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', wrapper.dataset.listId || '');
    });

    wrapper.addEventListener('dragend', () => {
      wrapper.classList.remove('is-dragging');
      document.body.classList.remove('unfugly-dragging-active');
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
        border: 1.5px solid #00E676 !important;
        box-shadow: none !important;
        outline: none !important;
        transition: border-color 0.2s ease !important;
      }
      .unfugly-solving-input {
        border: 1.5px solid rgba(0, 230, 118, 0.5) !important;
        box-shadow: none !important;
        outline: none !important;
      }
      .unfugly-captcha-badge-container {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 5px;
        margin-bottom: 5px;
        margin-left: 0 !important;
        padding-left: 0 !important;
        width: 100% !important;
        clear: both !important;
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
      }
      .unfugly-captcha-badge {
        display: inline-flex;
        align-items: center;
        background: rgba(0, 230, 118, 0.08);
        border: 1px solid rgba(0, 230, 118, 0.35);
        border-radius: 6px;
        padding: 4px 10px;
        font-size: 11.5px;
        font-weight: 600;
        color: #00A854;
        cursor: default;
        user-select: none;
        margin-left: 0 !important;
        transition: all 0.2s ease;
      }
      .unfugly-captcha-badge:hover {
        background: rgba(0, 230, 118, 0.14);
        border-color: #00E676;
        color: #008744;
      }
      .unfugly-retry-btn {
        background: transparent;
        border: none;
        color: #64748b;
        cursor: pointer;
        padding: 4px 6px;
        border-radius: 5px;
        display: inline-flex;
        align-items: center;
        transition: all 0.2s ease;
      }
      .unfugly-retry-btn:hover {
        color: #00A854;
        background: rgba(0, 230, 118, 0.12);
        transform: rotate(35deg);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function renderUiReflection(input, solvedText, duration) {
    let container = document.getElementById('unfugly-captcha-reflection');
    // Find the enclosing form row or form group so we place the badge on its own line beneath it
    const formRow = input.closest('.form-group, .row, .form-row') || input.parentElement;

    if (!container) {
      container = document.createElement('div');
      container.id = 'unfugly-captcha-reflection';
      container.className = 'unfugly-captcha-badge-container';

      // Insert AFTER the entire form row so the captcha image is never displaced
      formRow.insertAdjacentElement('afterend', container);
    } else if (container.previousElementSibling !== formRow) {
      formRow.insertAdjacentElement('afterend', container);
    }

    // Align padding/left edge to start exactly where input's border starts
    if (input && container) {
      const inputRect = input.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const diffX = Math.round(inputRect.left - containerRect.left);
      if (diffX > 0) {
        container.style.paddingLeft = `${diffX}px`;
      } else {
        container.style.paddingLeft = '0px';
      }
    }

    container.innerHTML = `
      <div class="unfugly-captcha-badge" title="Solved by Unfugly">
        Solved by Unfugly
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
    if (!SP_FLAGS.spCaptchaOnnx) return;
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


// =====================================================================
// SRM Staff Finder 1-Click Lookup Integration
// Automatically transforms static faculty columns and badges across
// Student Portal pages (Timetable, Course List, Marks, Attendance)
// into interactive 1-click links opening SRM Staff Finder.
// =====================================================================

function convertFacultyNameToUrl(facultyName) {
    if (!facultyName) return null;
    const trimmed = facultyName.trim();
    if (
        !trimmed || 
        trimmed === 'N/A' || 
        trimmed === 'TBA' || 
        trimmed === '—' || 
        trimmed === '-' || 
        trimmed.toLowerCase() === 'to be alloted' ||
        trimmed.toLowerCase() === 'to be allotted' ||
        trimmed.toLowerCase() === 'staff'
    ) {
        return null;
    }

    // 1. Remove trailing IDs and brackets (e.g. "Name (12345)" or "Name - 103241")
    let cleaned = trimmed.replace(/\s*[\(\[\-]?\s*\d+[\)\]]?.*$/, '').replace(/[\[\]\(\)]/g, '').trim();

    // 2. Separate glued camelCase names (e.g. "Manoj KumarRana" -> "Manoj Kumar Rana")
    cleaned = cleaned.replace(/([a-z])([A-Z])/g, '$1 $2');

    // 3. Remove common honorifics/titles at the beginning (case-insensitive)
    cleaned = cleaned.replace(/^(dr|mr|mrs|ms|prof)\.?\s*/i, '').trim();

    if (!cleaned) return null;

    return `https://www.srmist.edu.in/staff-finder/?unfugly_faculty=${encodeURIComponent(cleaned)}`;
}

function injectStaffFinderLinks() {
    const tables = document.querySelectorAll('table');
    tables.forEach(table => {
        const headerCells = table.querySelectorAll('thead th, thead td, tr:first-child th, tr:first-child td');
        const facultyColIndices = [];

        headerCells.forEach((cell, idx) => {
            const text = (cell.textContent || '').trim().toLowerCase();
            if (
                text.includes('faculty') || 
                text.includes('staff') || 
                text.includes('teacher') || 
                text.includes('instructor')
            ) {
                facultyColIndices.push(idx);
            }
        });

        if (facultyColIndices.length === 0) return;

        const rows = table.querySelectorAll('tbody tr, tr:not(:first-child)');
        rows.forEach(row => {
            const cells = row.querySelectorAll('td');
            facultyColIndices.forEach(colIdx => {
                if (cells.length > colIdx) {
                    const td = cells[colIdx];
                    if (td.dataset.unfuglyStaffLinked) return;
                    
                    const rawText = td.textContent.trim();
                    if (!rawText || td.querySelector('a')) return;

                    const url = convertFacultyNameToUrl(rawText);
                    if (url) {
                        td.dataset.unfuglyStaffLinked = 'true';
                        td.innerHTML = `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:#1e88e5;text-decoration:none;font-weight:600;display:inline-flex;align-items:center;gap:3px;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'" title="Look up ${rawText} on SRM Staff Finder">${rawText} <svg style="display:inline-block;vertical-align:middle;opacity:0.7;" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a>`;
                    }
                }
            });
        });
    });
}

function setupSpStaffFinder() {
    injectStaffFinderLinks();
    const observer = new MutationObserver((mutations) => {
        let hasNewNodes = false;
        for (const m of mutations) {
            if (m.addedNodes.length > 0) {
                hasNewNodes = true;
                break;
            }
        }
        if (hasNewNodes) {
            injectStaffFinderLinks();
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupSpStaffFinder);
} else {
    setupSpStaffFinder();
}

// =====================================================================
// Live Sidebar Footer Clock
// SRM's JSP prints a static server timestamp on page load (e.g. Sat 28-Nov-2026 21:29:31).
// This function detects the timestamp element in the footer and keeps it ticking live every second.
// =====================================================================
function setupLiveSidebarClock() {
    function tick() {
        const footer = document.querySelector('.sidenav-footer, footer, #layoutSidenav_nav');
        if (!footer) return;

        const timeRegex = /([A-Za-z]{3}\s+)?(\d{1,2}-[A-Za-z]{3}-\d{4})\s+(\d{2}:\d{2}:\d{2})/;
        const walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT, null, false);
        let node;
        while ((node = walker.nextNode())) {
            if (timeRegex.test(node.nodeValue)) {
                const now = new Date();
                const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                const dayName = days[now.getDay()];
                const dateNum = String(now.getDate()).padStart(2, '0');
                const monthName = months[now.getMonth()];
                const year = now.getFullYear();
                const hours = String(now.getHours()).padStart(2, '0');
                const minutes = String(now.getMinutes()).padStart(2, '0');
                const seconds = String(now.getSeconds()).padStart(2, '0');
                const formattedTime = `${dayName} ${dateNum}-${monthName}-${year} ${hours}:${minutes}:${seconds}`;
                node.nodeValue = node.nodeValue.replace(timeRegex, formattedTime);
                break;
            }
        }
    }

    tick();
    setInterval(tick, 1000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupLiveSidebarClock);
} else {
    setupLiveSidebarClock();
}

// =====================================================================
// Helper: Resolve Current Student NetID
// Priority 1: Direct extraction from institutional email on dashboard
// =====================================================================
function resolveCurrentStudentNetId() {
    // 1. Extract from email on dashboard DOM (e.g. mp6863@srmist.edu.in -> mp6863)
    try {
        const bodyText = document.body ? document.body.innerText : '';
        const emailMatch = bodyText.match(/([a-zA-Z0-9._%+-]+)@srmist\.edu\.in/i);
        if (emailMatch && emailMatch[1]) {
            const netId = emailMatch[1].toLowerCase();
            try {
                sessionStorage.setItem('unfugly_cached_netid', netId);
                localStorage.setItem('unfuglyActiveNetId', netId);
            } catch (_) {}
            return netId;
        }
    } catch (_) {}

    // 2. From cached storage
    try {
        const sessNetId = sessionStorage.getItem('unfugly_cached_netid');
        if (sessNetId && !/^ra\d/i.test(sessNetId)) return sessNetId.toLowerCase();
        const localNetId = localStorage.getItem('unfuglyActiveNetId') || localStorage.getItem('unfugly_student_netid');
        if (localNetId && !/^ra\d/i.test(localNetId)) return localNetId.toLowerCase();
    } catch (_) {}

    // 3. From cached login user if it is a NetID (not registration number)
    try {
        const cachedUser = sessionStorage.getItem('unfugly_cached_login_user');
        if (cachedUser && !/^ra\d/i.test(cachedUser)) {
            return cachedUser.trim().toLowerCase();
        }
    } catch (_) {}

    // 4. From localStorage unfuglyData_* keys if not 'calendar' and not 'ra...'
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i) || '';
            if (k.startsWith('unfuglyData_') && k !== 'unfuglyData_calendar') {
                const candidate = k.replace('unfuglyData_', '').toLowerCase();
                if (!candidate.startsWith('ra2') && !candidate.startsWith('ra')) {
                    return candidate;
                }
            }
        }
    } catch (_) {}

    return null;
}

// =====================================================================
// 1. Hall Ticket Direct 1-Click PDF Download
// Pairs with #cmddownload (70% width for official, 30% for Unfugly)
// and performs instant 1-click PDF download with zero fuzz/redirects.
// =====================================================================
function setupHallTicketDownload() {
    function injectStyles() {
        if (document.getElementById('unfugly-hallticket-styles')) return;
        const style = document.createElement('style');
        style.id = 'unfugly-hallticket-styles';
        style.textContent = `
            .unfugly-hallticket-btn-row {
                display: flex !important;
                flex-direction: row !important;
                align-items: center !important;
                width: 100% !important;
                gap: 12px !important;
                box-sizing: border-box !important;
                margin: 8px 0 !important;
            }
            .unfugly-hallticket-pdf-btn {
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 6px !important;
                background: #1E88E5 !important;
                color: #ffffff !important;
                border: none !important;
                border-radius: 6px !important;
                font-size: 12px !important;
                font-weight: 600 !important;
                line-height: 1.3 !important;
                cursor: pointer !important;
                white-space: nowrap !important;
                box-shadow: 0 2px 6px rgba(30, 136, 229, 0.35) !important;
                transition: background-color 0.15s ease, transform 0.1s ease !important;
                font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif !important;
                text-decoration: none !important;
                box-sizing: border-box !important;
            }
            .unfugly-hallticket-pdf-btn:hover {
                background: #1565C0 !important;
                color: #ffffff !important;
                transform: translateY(-1px) !important;
                box-shadow: 0 4px 12px rgba(30, 136, 229, 0.45) !important;
            }
            .unfugly-hallticket-pdf-btn:active {
                transform: translateY(0) !important;
            }
            .unfugly-hallticket-pdf-btn svg {
                pointer-events: none;
                flex-shrink: 0;
            }
            @media print {
                .unfugly-hallticket-pdf-btn,
                .unfugly-hallticket-btn-row {
                    display: none !important;
                }
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    injectStyles();

    function checkAndInjectButtons() {
        // Target official hall ticket download button or action link
        const targetElements = Array.from(document.querySelectorAll('#cmddownload, button[onclick*="funPrintHallTicket"], a[onclick*="funPrintHallTicket"]'));
        targetElements.forEach((el) => {
            if (el.dataset.unfuglyPdfBtnInjected === 'true') {
                // Ensure 70% width is maintained even if SP re-renders styles
                el.style.flex = '0 0 calc(70% - 6px)';
                el.style.width = 'calc(70% - 6px)';
                el.style.maxWidth = 'calc(70% - 6px)';
                return;
            }
            if (el.closest('#accordionSidenav, .sidenav, nav, thead, .card-header')) return;

            el.dataset.unfuglyPdfBtnInjected = 'true';

            const pdfBtn = document.createElement('button');
            pdfBtn.type = 'button';
            pdfBtn.id = 'unfugly-hallticket-download-btn';
            pdfBtn.className = 'unfugly-hallticket-pdf-btn';
            pdfBtn.title = '1-Click Direct Download Hall Ticket PDF via Unfugly';
            pdfBtn.innerHTML = `
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                <span>Download PDF(Unfugly)</span>
            `;

            // Wrap in 70% / 30% row container
            let parentRow = el.parentElement;
            if (!parentRow || !parentRow.classList.contains('unfugly-hallticket-btn-row')) {
                const row = document.createElement('div');
                row.className = 'unfugly-hallticket-btn-row';
                el.parentNode.insertBefore(row, el);
                row.appendChild(el);
                row.appendChild(pdfBtn);
            } else {
                parentRow.appendChild(pdfBtn);
            }

            // Official button takes 70% of the row width
            el.style.cssText = 'flex: 0 0 calc(70% - 6px) !important; width: calc(70% - 6px) !important; max-width: calc(70% - 6px) !important; box-sizing: border-box !important; text-align: left !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; display: inline-flex !important; align-items: center !important; padding: 8px 12px !important;';

            // Unfugly button takes 30% of the row width
            pdfBtn.style.cssText = 'flex: 0 0 calc(30% - 6px) !important; width: calc(30% - 6px) !important; max-width: calc(30% - 6px) !important; height: 38px !important; box-sizing: border-box !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 6px !important; background: #1E88E5 !important; color: #ffffff !important; border: none !important; border-radius: 6px !important; font-size: 12px !important; font-weight: 600 !important; cursor: pointer !important; white-space: nowrap !important; box-shadow: 0 2px 6px rgba(30,136,229,0.35) !important; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif !important; text-decoration: none !important;';

            // 1-Click Direct Download logic (no tab opening, no print dialog, pure 1-click download like webapp)
            pdfBtn.onclick = async (e) => {
                e.preventDefault();
                e.stopPropagation();

                const originalHtml = pdfBtn.innerHTML;
                try {
                    pdfBtn.disabled = true;
                    pdfBtn.style.opacity = '0.8';
                    pdfBtn.innerHTML = `
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="animation: spin 1s linear infinite;">
                            <circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="12"/>
                        </svg>
                        <span>Downloading...</span>
                    `;

                    const form = document.getElementById('frmStudentHallTicket') || document.querySelector('form[action*="StudentHallticketinner"]');
                    let bodyParams = '';
                    let actionUrl = 'https://sp.srmist.edu.in/srmiststudentportal/students/report/StudentHallticketinner.jsp';

                    if (form) {
                        actionUrl = form.action || actionUrl;
                        const inputs = {};
                        form.querySelectorAll('input').forEach(inp => {
                            if (inp.name) inputs[inp.name] = inp.value || '';
                        });
                        bodyParams = new URLSearchParams(inputs).toString();
                    }

                    const response = await fetch(actionUrl, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded'
                        },
                        body: bodyParams,
                        credentials: 'include'
                    });

                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }

                    const blob = await response.blob();
                    if (!blob || blob.size < 100) {
                        throw new Error('Downloaded file was empty');
                    }

                    // Direct browser file download (100% 1-click, exactly like webapp)
                    const blobUrl = window.URL.createObjectURL(blob);
                    const tempLink = document.createElement('a');
                    tempLink.href = blobUrl;
                    const resolvedNetId = resolveCurrentStudentNetId() || 'student';
                    tempLink.download = `HallTicket_${resolvedNetId.toUpperCase()}.pdf`;
                    document.body.appendChild(tempLink);
                    tempLink.click();
                    tempLink.remove();
                    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 15000);
                } catch (err) {
                    console.error('[UNFUGLY] Direct 1-click hall ticket download failed, falling back to portal print:', err);
                    if (typeof window.funPrintHallTicket === 'function') {
                        window.funPrintHallTicket();
                    } else {
                        const form = document.getElementById('frmStudentHallTicket');
                        if (form) form.submit();
                    }
                } finally {
                    pdfBtn.disabled = false;
                    pdfBtn.style.opacity = '1';
                    pdfBtn.innerHTML = originalHtml;
                }
            };
        });
    }

    checkAndInjectButtons();
    const observer = new MutationObserver(() => checkAndInjectButtons());
    observer.observe(document.body, { childList: true, subtree: true });
}

// =====================================================================
// 2. Exam Seats Extraction & Persistence
// Scrapes exam seating details (Hall No, Seat No) and persists to localStorage
// & database via background worker message passing.
// =====================================================================
function setupExamSeatsExtraction() {
    function extractAndSync() {
        if (window.location.href.includes('youLogin.jsp')) return;

        const tables = document.querySelectorAll('table');
        const extractedSeats = {};
        let foundSeats = false;

        tables.forEach((table) => {
            const headerCells = Array.from(table.querySelectorAll('thead th, tr:first-child th, tr:first-child td'));
            if (!headerCells.length) return;

            let codeIdx = -1;
            let dateIdx = -1;
            let hallIdx = -1;
            let seatIdx = -1;

            headerCells.forEach((th, idx) => {
                const t = (th.textContent || '').trim().toLowerCase();
                if (t.includes('course code') || t.includes('sub. code') || t.includes('subject code') || t === 'code') {
                    codeIdx = idx;
                } else if (t.includes('date') || t.includes('session') || t.includes('exam date')) {
                    dateIdx = idx;
                } else if (t.includes('hall') || t.includes('venue') || t.includes('room')) {
                    hallIdx = idx;
                } else if (t.includes('seat') || t.includes('seat no') || t.includes('seat number')) {
                    seatIdx = idx;
                }
            });

            if (codeIdx === -1 || seatIdx === -1) return;

            const rows = table.querySelectorAll('tbody tr, tr:not(:first-child)');
            rows.forEach((row) => {
                const cells = row.querySelectorAll('td');
                if (cells.length > Math.max(codeIdx, seatIdx)) {
                    const code = (cells[codeIdx].textContent || '').trim().toUpperCase();
                    const dateSession = dateIdx !== -1 && cells.length > dateIdx ? (cells[dateIdx].textContent || '').trim() : '';
                    const hallNo = hallIdx !== -1 && cells.length > hallIdx ? (cells[hallIdx].textContent || '').trim() : '';
                    const seatNo = (cells[seatIdx].textContent || '').trim();

                    if (code && seatNo && seatNo !== '-' && seatNo !== '--' && seatNo !== 'TBA' && seatNo !== 'N/A') {
                        const key = dateSession ? `${code}_${dateSession}` : code;
                        extractedSeats[key] = {
                            seatNo: seatNo,
                            hallNo: (hallNo && hallNo !== '-' && hallNo !== 'TBA') ? hallNo : ''
                        };
                        foundSeats = true;
                    }
                }
            });
        });

        if (!foundSeats || !Object.keys(extractedSeats).length) return;

        const netId = resolveCurrentStudentNetId();
        if (!netId || /^ra\d/i.test(netId)) {
            // Missing or invalid NetID: DO NOT persist
            return;
        }

        // Persist to unified unfuglyData_{netId}.overrides.examSeats (camelCase)
        try {
            const dataKey = `unfuglyData_${netId}`;
            const existingData = JSON.parse(localStorage.getItem(dataKey) || '{}');
            existingData.overrides = existingData.overrides || {};
            existingData.overrides.examSeats = {
                ...(existingData.overrides.examSeats || existingData.overrides.exam_seats || {}),
                ...extractedSeats
            };
            delete existingData.overrides.exam_seats;
            if (window.UnfuglySchema) {
                existingData.overrides.lastEdited = window.UnfuglySchema.getIstTimestamp();
                window.UnfuglySchema.trackUnfuglyEvent('exam_seats_sync', 'sp_extension', netId);
            }
            localStorage.setItem(dataKey, JSON.stringify(existingData));
            chrome.storage.local.set({ [dataKey]: existingData });
        } catch (_) {}

        chrome.runtime.sendMessage({
            action: 'sync_exam_seats_to_db',
            netId: netId,
            examSeats: extractedSeats
        });
    }

    extractAndSync();
    const observer = new MutationObserver(() => extractAndSync());
    observer.observe(document.body, { childList: true, subtree: true });
}

// =====================================================================
// 3. Cookie Capturing & Probing for Extension Auth
// Captures active Student Portal session cookies on authenticated pages
// and sends them to background worker via message passing.
// =====================================================================
function setupSpSessionCapture() {
    if (window.location.href.includes('youLogin.jsp')) return;

    let hasCaptured = false;

    function capture() {
        if (hasCaptured) return;
        const isPortalAuth = Boolean(document.querySelector('#accordionSidenav, .sidenav-footer, #StudentProfile, #frmStudentHallTicket'));
        if (!isPortalAuth) return;

        const netId = resolveCurrentStudentNetId();

        hasCaptured = true;
        chrome.runtime.sendMessage({
            action: 'capture_and_sync_sp_session',
            netId: netId || ''
        }, (response) => {
            if (response && response.authenticated && response.netId) {
                try {
                    sessionStorage.setItem('unfugly_cached_netid', response.netId);
                    localStorage.setItem('unfugly_student_netid', response.netId);
                } catch (_) {}
            }
        });
    }

    setTimeout(capture, 500);
    setTimeout(capture, 2000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        setupHallTicketDownload();
        setupExamSeatsExtraction();
        setupSpSessionCapture();
    });
} else {
    setupHallTicketDownload();
    setupExamSeatsExtraction();
    setupSpSessionCapture();
}

// =====================================================================
// Unfuglied Dark-Themed Full Dashboard for Student Portal (SP)
// =====================================================================

let isUnfugliedSpPageOpen = false;
let unfuglyRenderTimeout = null;
let spShowEditsFlag = true;
let spIsModifying = false;

function resolveCurrentRegNo() {
    try {
        const footerText = document.querySelector('.sidenav-footer, #layoutSidenav_nav')?.innerText || '';
        const footerMatch = footerText.match(/\b(RA\d{11,15})\b/i);
        if (footerMatch) return footerMatch[1].toUpperCase();
        const bodyText = document.body ? document.body.innerText : '';
        const bodyMatch = bodyText.match(/\b(RA\d{11,15})\b/i);
        if (bodyMatch) return bodyMatch[1].toUpperCase();
    } catch (_) {}
    return '';
}

function resolveStudentBatch(netId) {
    // 1. Always check live .sidenav-footer / DOM Registration Number FIRST (never stale across profiles!)
    try {
        const regNo = resolveCurrentRegNo();
        const regMatch = regNo.match(/^RA(\d{2})/i);
        if (regMatch && regMatch[1]) {
            const gradBatch = 2000 + parseInt(regMatch[1], 10) + 4;
            if (netId && netId !== 'student') {
                try { localStorage.setItem(`unfugly_student_batch_${netId}`, gradBatch.toString()); } catch (_) {}
            }
            return gradBatch;
        }
    } catch (_) {}

    // 2. Check live DOM for Personal Details Batch (e.g. "Batch : 2028" or "Batch: 2030")
    try {
        const bodyText = document.body ? document.body.innerText : '';
        const batchMatch = bodyText.match(/\bBatch\s*[:\-]?\s*(20\d{2})\b/i);
        if (batchMatch && batchMatch[1]) {
            const yr = parseInt(batchMatch[1], 10);
            if (yr >= 2022 && yr <= 2040) {
                if (netId && netId !== 'student') {
                    try { localStorage.setItem(`unfugly_student_batch_${netId}`, yr.toString()); } catch (_) {}
                }
                return yr;
            }
        }
    } catch (_) {}

    // 3. Per-NetID cached fallback (never global across different browser profiles/users)
    if (netId && netId !== 'student') {
        try {
            const cached = localStorage.getItem(`unfugly_student_batch_${netId}`);
            if (cached && /^\d{4}$/.test(cached)) return parseInt(cached, 10);
        } catch (_) {}
    }

    return 2028;
}

function isSpLoginPage() {
    const p = (window.location.pathname || '').toLowerCase();
    if (p.includes('youlogin.jsp') || p.includes('loginmanager') || p.includes('logout')) return true;
    if (!document.querySelector('#accordionSidenav, .sidenav-footer')) return true;
    return false;
}

// Keep the 5m SP extension JWT aligned with SP's active/idle lifecycle:
// clear immediately on login/logout pages or Logout.jsp clicks, and refresh every 60s only while active.
(function initSpSessionLifecycle() {
    const clearToken = () => {
        try { chrome.runtime.sendMessage({ action: 'clear_sp_extension_token' }, () => void chrome.runtime.lastError); } catch (_) {}
    };

    if (isSpLoginPage()) {
        clearToken();
        return;
    }

    let lastActivityAt = Date.now();
    let lastRefreshAt = 0;
    const IDLE_WINDOW_MS = 4 * 60 * 1000;
    const REFRESH_INTERVAL_MS = 60 * 1000;

    const markActive = () => { lastActivityAt = Date.now(); };
    ['click', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach((evt) => {
        document.addEventListener(evt, markActive, { passive: true });
    });

    document.addEventListener('click', (e) => {
        const link = e.target && e.target.closest ? e.target.closest('a[href*="Logout.jsp"]') : null;
        if (link) clearToken();
    }, true);

    setInterval(() => {
        if (isSpLoginPage()) {
            clearToken();
            return;
        }
        const now = Date.now();
        if (now - lastActivityAt < IDLE_WINDOW_MS && now - lastRefreshAt >= REFRESH_INTERVAL_MS) {
            lastRefreshAt = now;
            try { chrome.runtime.sendMessage({ action: 'refresh_sp_extension_token' }, () => void chrome.runtime.lastError); } catch (_) {}
        }
    }, REFRESH_INTERVAL_MS);
})();

function openUnfugliedSpPage() {
    if (isSpLoginPage()) {
        try { sessionStorage.removeItem('unfugly_sp_active_view'); } catch (_) {}
        return;
    }

    isUnfugliedSpPageOpen = true;
    try {
        sessionStorage.setItem('unfugly_sp_active_view', 'unfuglied');
    } catch (_) {}

    const unfugliedRow = document.getElementById('unfugly-tab-unfuglied-row');
    if (unfugliedRow) {
        unfugliedRow.style.background = '#2a2a2a';
    }
    const unfugliedTab = document.getElementById('unfugly-tab-unfuglied');
    if (unfugliedTab) {
        unfugliedTab.classList.add('active');
    }

    // Darken #layoutSidenav_content and hide portal footer to prevent white bar at bottom
    const sidenavContent = document.getElementById('layoutSidenav_content');
    if (sidenavContent) {
        if (sidenavContent.dataset.unfuglyOrigBg === undefined) {
            sidenavContent.dataset.unfuglyOrigBg = sidenavContent.style.backgroundColor || '';
        }
        sidenavContent.style.backgroundColor = '#141414';
        sidenavContent.querySelectorAll('footer').forEach((ft) => {
            if (ft.dataset.unfuglyOrigDisplay === undefined) {
                ft.dataset.unfuglyOrigDisplay = ft.style.display || '';
            }
            ft.style.display = 'none';
        });
    }

    const mainContainer = document.querySelector('#layoutSidenav_content main') ||
                          document.querySelector('#layoutSidenav_content') ||
                          document.querySelector('.container-fluid') ||
                          document.body;

    Array.from(mainContainer.children).forEach((child) => {
        if (child.id !== 'unfugly-sp-dashboard-root') {
            if (child.dataset.unfuglyOriginalDisplay === undefined) {
                child.dataset.unfuglyOriginalDisplay = child.style.display || '';
            }
            child.style.display = 'none';
        }
    });

    let root = document.getElementById('unfugly-sp-dashboard-root');
    if (!root) {
        root = document.createElement('div');
        root.id = 'unfugly-sp-dashboard-root';
        mainContainer.appendChild(root);
    }
    root.style.display = 'block';

    document.querySelectorAll('#accordionSidenav a:not(#unfugly-tab-unfuglied)').forEach((link) => {
        if (!link.dataset.unfuglyCloseBound) {
            link.dataset.unfuglyCloseBound = 'true';
            link.addEventListener('click', () => {
                try {
                    sessionStorage.setItem('unfugly_sp_active_view', 'portal');
                    const wrapper = link.closest('.unfugly-nav-item-wrapper');
                    const tabKey = wrapper?.dataset?.listId || link.id || link.textContent.trim();
                    sessionStorage.setItem('unfugly_sp_active_tab_key', tabKey);
                } catch (_) {}
                closeUnfugliedSpPage();
            });
        }
    });

    const netId = resolveCurrentStudentNetId() || 'student';
    renderSpUnfugliedDashboard(root, netId);
}

function closeUnfugliedSpPage() {
    isUnfugliedSpPageOpen = false;
    try {
        sessionStorage.setItem('unfugly_sp_active_view', 'portal');
    } catch (_) {}

    const unfugliedRow = document.getElementById('unfugly-tab-unfuglied-row');
    if (unfugliedRow) {
        unfugliedRow.style.background = '';
    }
    const unfugliedTab = document.getElementById('unfugly-tab-unfuglied');
    if (unfugliedTab) {
        unfugliedTab.classList.remove('active');
    }

    const sidenavContent = document.getElementById('layoutSidenav_content');
    if (sidenavContent) {
        sidenavContent.style.backgroundColor = sidenavContent.dataset.unfuglyOrigBg || '';
        sidenavContent.querySelectorAll('footer').forEach((ft) => {
            ft.style.display = ft.dataset.unfuglyOrigDisplay || '';
        });
    }

    const root = document.getElementById('unfugly-sp-dashboard-root');
    if (root) {
        root.style.display = 'none';
    }

    const mainContainer = document.querySelector('#layoutSidenav_content main') ||
                          document.querySelector('#layoutSidenav_content') ||
                          document.querySelector('.container-fluid') ||
                          document.body;

    Array.from(mainContainer.children).forEach((child) => {
        if (child.id !== 'unfugly-sp-dashboard-root') {
            child.style.display = child.dataset.unfuglyOriginalDisplay || '';
        }
    });
}

// ---------------------------------------------------------------------
// Inline API Fetchers for Student Portal (SP)
// ---------------------------------------------------------------------

async function fetchSpTimetableDataNatively() {
    try {
        const res = await fetch('https://sp.srmist.edu.in/srmiststudentportal/students/report/studentTimeTableDetails.jsp', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: 'iden=10&filter=&hdnFormDetails=1&csrfPreventionSalt=',
            credentials: 'include'
        });
        if (!res.ok) return null;
        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const tables = doc.querySelectorAll('table');
        if (tables.length < 2) return null;

        // Build unified courses map with course-level defaults + slotOverrides only when differing
        const courses = {};
        const courseTable = tables[1];
        Array.from(courseTable.querySelectorAll('tr')).slice(1).forEach((r) => {
            const tds = Array.from(r.querySelectorAll('td')).map((c) => c.textContent.replace(/\s+/g, ' ').trim());
            if (tds.length >= 6) {
                const code = tds[0];
                const title = tds[1];
                const credit = parseFloat(tds[2]) || tds[2] || '';
                const slotRaw = tds[3];
                const faculty = tds[4];
                const room = (tds.length >= 8 && tds[7])
                    ? tds[7].trim()
                    : (tds[6] || tds[5] || '').trim();
                const slotTokens = slotRaw.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

                if (!courses[code]) {
                    courses[code] = {
                        title,
                        credit,
                        faculty,
                        room,
                        slots: slotTokens
                    };
                } else {
                    const entry = courses[code];
                    slotTokens.forEach((tok) => {
                        if (!entry.slots.includes(tok)) entry.slots.push(tok);
                        if (room !== entry.room || faculty !== entry.faculty) {
                            entry.slotOverrides = entry.slotOverrides || {};
                            entry.slotOverrides[tok] = {
                                ...(room !== entry.room ? { room } : {}),
                                ...(faculty !== entry.faculty ? { faculty } : {})
                            };
                        }
                    });
                }
            }
        });

        const myTable = tables[0];
        const batchTable = tables.length >= 3 ? tables[2] : null;
        const myRowsAll = Array.from(myTable.querySelectorAll('tr'));
        const batchRowsAll = batchTable ? Array.from(batchTable.querySelectorAll('tr')) : [];

        const defaultTimes = [
            '08:00 - 08:50', '08:50 - 09:40', '09:45 - 10:35', '10:40 - 11:30',
            '11:35 - 12:25', '12:30 - 01:20', '01:25 - 02:15', '02:20 - 03:10',
            '03:10 - 04:00', '04:00 - 04:50', '04:50 - 05:30', '05:30 - 06:10'
        ];

        const days = [];
        myRowsAll.forEach((myR, rIdx) => {
            const firstCell = myR.querySelector('th, td');
            const dayText = firstCell ? firstCell.textContent.replace(/\s+/g, ' ').trim() : '';
            if (!dayText || !/^Day\s*\d+/i.test(dayText)) return;

            const batchR = batchRowsAll[rIdx];
            const myTds = Array.from(myR.querySelectorAll('td, th')).slice(1);
            const batchTds = batchR ? Array.from(batchR.querySelectorAll('td, th')).slice(1) : [];

            const dayCells = [];
            for (let hIdx = 0; hIdx < 12; hIdx++) {
                const myTd = myTds[hIdx];
                const batchTd = batchTds[hIdx];
                const rawCode = myTd ? myTd.textContent.replace(/\s+/g, ' ').trim() : '-';
                const slotText = batchTd ? batchTd.textContent.replace(/\s+/g, ' ').trim() : `P${hIdx + 1}`;
                const hasClass = rawCode !== '' && rawCode !== '-';

                if (hasClass) {
                    const tok = slotText.split(/[\/,\s]+/).map(t => t.trim().toUpperCase()).find(Boolean) || slotText;
                    dayCells.push(`${rawCode}|${tok}`);
                } else {
                    dayCells.push(slotText);
                }
            }
            days.push(dayCells);
        });

        return {
            timetable: { headers: defaultTimes, days },
            courses
        };
    } catch (e) {
        console.error('[UNFUGLY] Failed to fetch SP timetable natively:', e);
        return null;
    }
}

async function fetchSpAttendanceDataNatively() {
    try {
        const res = await fetch('https://sp.srmist.edu.in/srmiststudentportal/students/report/studentAttendanceDetails.jsp', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: 'iden=9&filter=&hdnFormDetails=1&csrfPreventionSalt=',
            credentials: 'include'
        });
        if (!res.ok) return { attendanceData: [], courseTitles: {} };
        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const targetTable = doc.querySelector('.table-responsive table, table');
        if (!targetTable) return { attendanceData: [], courseTitles: {} };

        let codeIdx = 0, descIdx = 1, maxIdx = 2, attIdx = 3, absIdx = 4;
        const theadTr = targetTable.querySelector('thead tr');
        if (theadTr) {
            Array.from(theadTr.querySelectorAll('th, td')).forEach((th, idx) => {
                const t = (th.textContent || '').trim().toLowerCase();
                if (t === 'code') codeIdx = idx;
                else if (t.includes('desc')) descIdx = idx;
                else if (t.includes('max') || t.includes('total hours')) maxIdx = idx;
                else if (t.includes('att') && !t.includes('percentage') && !t.includes('%')) attIdx = idx;
                else if (t.includes('absent')) absIdx = idx;
            });
        }

        const attendanceData = [];
        const courseTitles = {};
        targetTable.querySelectorAll('tbody tr').forEach((tr) => {
            const tds = tr.querySelectorAll('td');
            if (tds.length >= 5) {
                const firstCell = (tds[0]?.textContent || '').trim().toLowerCase();
                if (firstCell === 'total' || firstCell.startsWith('total')) return;

                const courseCode = (tds[codeIdx]?.textContent || '').trim();
                const courseTitle = (tds[descIdx]?.textContent || '').trim();
                const hoursConducted = parseInt((tds[maxIdx]?.textContent || '').trim(), 10) || 0;
                const attHours = parseInt((tds[attIdx]?.textContent || '').trim(), 10) || 0;
                const absentHours = absIdx !== -1 && tds[absIdx]
                    ? (parseInt((tds[absIdx]?.textContent || '').trim(), 10) || 0)
                    : Math.max(0, hoursConducted - attHours);

                if (courseCode) {
                    if (courseTitle) courseTitles[courseCode] = courseTitle;
                    attendanceData.push({
                        courseCode,
                        hoursConducted,
                        absentHours
                    });
                }
            }
        });
        return { attendanceData, courseTitles };
    } catch (e) {
        console.error('[UNFUGLY] Failed to fetch SP attendance natively:', e);
        return { attendanceData: [], courseTitles: {} };
    }
}

async function fetchSpInternalMarksDataNatively() {
    try {
        const res = await fetch('https://sp.srmist.edu.in/srmiststudentportal/students/report/studentInternalMarkDetails.jsp', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: 'iden=11&filter=&hdnFormDetails=1&csrfPreventionSalt=',
            credentials: 'include'
        });
        if (!res.ok) return { marksData: [], courseTitles: {} };
        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const subjects = [];
        const courseTitles = {};
        const rows = doc.querySelectorAll('.table-responsive table tbody tr, table tbody tr');
        rows.forEach((tr) => {
            const tds = Array.from(tr.querySelectorAll('td'));
            if (tds.length >= 3) {
                const code = tds[0].textContent.trim();
                const title = tds[1].textContent.trim();
                const markText = tds[2].textContent.trim();
                const parts = markText.split('/').map(s => s.trim());
                const obtained = parseFloat(parts[0]) || 0;
                const max = parseFloat(parts[1]) || 0;

                let subjectId = null;
                let status = 2;
                const btn = tr.querySelector('button');
                if (btn) {
                    const onclick = btn.getAttribute('onclick') || '';
                    const m = onclick.match(/funViewComponentWiseMarks\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*(\d+)\)/);
                    if (m) {
                        subjectId = m[1];
                        status = parseInt(m[4], 10);
                    }
                }

                if (code) {
                    if (title) courseTitles[code] = title;
                    subjects.push({ code, obtained, max, subjectId, status });
                }
            }
        });

        const marksData = await Promise.all(subjects.map(async (sub) => {
            const components = [];
            if (sub.subjectId) {
                try {
                    const compRes = await fetch('https://sp.srmist.edu.in/srmiststudentportal/students/report/studentInternalMarkDetailsInner.jsp', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                            'X-Requested-With': 'XMLHttpRequest'
                        },
                        body: `iden=1&hdnSubjectId=${sub.subjectId}&status=${sub.status || 2}`,
                        credentials: 'include'
                    });
                    if (compRes.ok) {
                        const compHtml = await compRes.text();
                        const compDoc = parser.parseFromString(compHtml, 'text/html');
                        compDoc.querySelectorAll('table tbody tr').forEach((ctr) => {
                            const cTds = Array.from(ctr.querySelectorAll('td')).map(td => td.textContent.replace(/\s+/g, ' ').trim());
                            if (cTds.length >= 3) {
                                const compName = cTds[1];
                                const markParts = cTds[2].split('/').map(s => s.trim());
                                const isAbsent = /absent|ab/i.test(markParts[0]);
                                const cObt = isAbsent ? 'Absent' : (parseFloat(markParts[0]) || 0);
                                const cMax = parseFloat(markParts[1]) || 0;
                                components.push({
                                    name: compName,
                                    obtained: cObt,
                                    max: cMax
                                });
                            }
                        });
                    }
                } catch (_) {}
            }

            return {
                courseCode: sub.code,
                components: components.length ? components : (sub.max ? [{ name: 'Total', obtained: sub.obtained, max: sub.max }] : [])
            };
        }));

        return { marksData, courseTitles };
    } catch (e) {
        console.error('[UNFUGLY] Failed to fetch SP internal marks natively:', e);
        return { marksData: [], courseTitles: {} };
    }
}

// ---------------------------------------------------------------------
// Unfuglied SP Dashboard Renderer (Unified camelCase Schema)
// ---------------------------------------------------------------------

async function renderSpUnfugliedDashboard(container, netId, options = {}) {
    const dataKey = `unfuglyData_${netId}`;
    let studentData = {};
    try {
        studentData = JSON.parse(localStorage.getItem(dataKey) || '{}');
    } catch (_) {}

    const batchYear = resolveStudentBatch(netId);
    const isOlderBatch = batchYear < 2030;

    let timetable = studentData.timetable || studentData.timetableJSON || null;
    let attendanceData = studentData.attendanceData || [];
    let marksData = studentData.marksData || [];
    let courses = studentData.courses || studentData.courseMap || {};

    const hasSyncedTtCourses = Boolean(
        studentData.academiaTimetableSynced === true &&
        Array.isArray(timetable?.days) &&
        timetable.days.some((d) => {
            const cells = Array.isArray(d) ? d : (d.slots || []);
            return cells.some((c) => (typeof c === 'string' && c.includes('|')) || (c && c.courseTitle));
        })
    );

    const renderFullView = () => {
        const stored = JSON.parse(localStorage.getItem(dataKey) || '{}');
        const currentEdits = stored.overrides?.timetableEdits || stored.overrides?.timetable_edits || {};

        container.innerHTML = `
            <div id="unfugly-dashboard-inner" style="background:#141414;color:#e0e0e0;min-height:100vh;padding:24px 32px;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',Roboto,sans-serif;box-sizing:border-box;">
                
                <!-- SECTION 1: Timetable -->
                <div id="unfugly-tt-section" style="margin-bottom:36px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
                        <div style="display:flex;align-items:center;">
                            <h2 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.2px;">Timetable</h2>
                            
                            <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:14px;padding:4px;display:inline-flex;align-items:center;gap:4px;margin-left:16px;">
                                <button type="button" id="unfugly-tt-pill-hide" style="background:${!spShowEditsFlag && !spIsModifying ? '#546E7A' : 'transparent'};color:${!spShowEditsFlag && !spIsModifying ? '#ffffff' : 'rgba(255,255,255,0.8)'};border:none;padding:6px 14px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;transition:all 0.2s ease;min-width:60px;">Hide</button>
                                <button type="button" id="unfugly-tt-pill-show" style="background:${spShowEditsFlag && !spIsModifying ? '#43A047' : 'transparent'};color:${spShowEditsFlag && !spIsModifying ? '#ffffff' : 'rgba(255,255,255,0.8)'};border:none;padding:6px 14px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;transition:all 0.2s ease;min-width:60px;">${spIsModifying ? 'Save' : 'Show'}</button>
                                <button type="button" id="unfugly-tt-pill-modify" style="background:${spIsModifying ? '#1E88E5' : 'transparent'};color:${spIsModifying ? '#ffffff' : 'rgba(255,255,255,0.8)'};border:none;padding:6px 14px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;transition:all 0.2s ease;min-width:60px;">Modify</button>
                            </div>
                        </div>

                        <div style="display:flex;align-items:center;gap:12px;">
                            ${isOlderBatch ? `
                                <button type="button" id="unfugly-btn-sync-academia" style="background:rgba(30,136,229,0.15);border:1px solid rgba(30,136,229,0.4);color:#60a5fa;border-radius:20px;padding:4px 14px;font-size:11.5px;font-weight:600;cursor:pointer;transition:all 0.15s ease;display:inline-flex;align-items:center;gap:6px;">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                                    </svg>
                                    <span>+ Sync Academia</span>
                                </button>
                            ` : ''}

                            <button type="button" id="unfugly-btn-tt-download" title="Download Timetable as PNG" style="width:32px;height:32px;border-radius:50%;background:#262626;color:#cbd5e1;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background 0.15s ease;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                                    <polyline points="7 10 12 15 17 10"/>
                                    <line x1="12" y1="15" x2="12" y2="3"/>
                                </svg>
                            </button>
                        </div>
                    </div>

                    <div id="unfugly-tt-body-wrapper">
                        <div style="text-align:center;color:#ffffff;font-size:13px;font-weight:500;margin:10px 0 8px 0;letter-spacing:0.2px;">
                            Your Personalized Timetable by Unfugly
                        </div>

                        <div style="position:relative;">
                            <div id="unfugly-tt-scroll-box" style="overflow-x:auto;${isOlderBatch && !hasSyncedTtCourses ? 'filter:blur(6px);pointer-events:none;user-select:none;opacity:0.65;' : ''}">
                                ${renderScreenshot1TimetableHtml(timetable, courses, currentEdits)}
                            </div>
                            ${isOlderBatch && !hasSyncedTtCourses ? `
                                <div id="unfugly-tt-sync-overlay" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(14,14,18,0.45);border-radius:10px;z-index:20;gap:10px;padding:20px;text-align:center;">
                                    <div style="font-size:14px;font-weight:700;color:#ffffff;">Timetable available on SRM Academia</div>
                                    <div style="font-size:12px;color:#cbd5e1;max-width:340px;">For batches before 2030, sync your personalized timetable from Academia.</div>
                                    <button type="button" id="unfugly-btn-sync-academia-overlay" style="background:#1E88E5;border:none;color:#ffffff;border-radius:20px;padding:8px 20px;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(30,136,229,0.4);">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                                        </svg>
                                        <span>+ Sync Academia Timetable</span>
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                </div>

                <!-- SECTION 2: Attendance -->
                <div id="unfugly-att-section" style="margin-bottom:36px;">
                    <div style="display:flex;align-items:center;margin-bottom:16px;">
                        <h2 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.2px;">Attendance</h2>
                        
                        <button type="button" id="unfugly-att-predict-btn" style="background:#252836;border:1px solid #3b4252;color:#a8d8ff;border-radius:20px;padding:4px 14px;font-size:11.5px;font-weight:600;cursor:pointer;margin-left:16px;display:inline-flex;align-items:center;gap:6px;transition:all 0.15s ease;">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="display:inline-block;vertical-align:-1px;margin-right:2px;">
                                <path d="M12 0L14.59 9.41L24 12L14.59 14.59L12 24L9.41 14.59L0 12L9.41 9.41L12 0Z"/>
                            </svg>
                            <span>Predict</span>
                        </button>
                    </div>

                    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:16px;">
                        ${renderScreenshot2AttendanceHtml(attendanceData, courses)}
                    </div>
                </div>

                <!-- SECTION 3: Marks -->
                <div id="unfugly-marks-section">
                    <h2 style="margin:0 0 16px 0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.2px;">Marks</h2>
                    
                    <div style="display:flex;flex-direction:column;gap:14px;">
                        ${renderScreenshot3MarksHtml(marksData, courses)}
                    </div>
                </div>

                <div id="unfugly-info-popover-root" style="display:none;position:fixed;z-index:99999;"></div>
            </div>
        `;

        setupScreenshotDashboardHandlers(container, netId, isOlderBatch, renderFullView);
    };

    renderFullView();

    if (options.skipFetch) return;

    clearTimeout(unfuglyRenderTimeout);
    unfuglyRenderTimeout = setTimeout(async () => {
        let hasNewData = false;
        const failedParts = [];
        let acadNeedsLogin = false;
        let acadWrongUserMsg = '';

        displayInfoMessage('Fetching latest data from SRM portal...', 4000, 'info');

        const [fetchedTt, fetchedAttRes, fetchedMarksRes] = await Promise.all([
            fetchSpTimetableDataNatively(),
            fetchSpAttendanceDataNatively(),
            fetchSpInternalMarksDataNatively()
        ]);

        // Seed course titles into unified courses map if missing (for <2030 batches before Academia sync)
        const mergeTitlesIntoCourses = (titlesMap) => {
            Object.entries(titlesMap || {}).forEach(([cCode, cTitle]) => {
                if (!courses[cCode]) {
                    courses[cCode] = { title: cTitle };
                } else if (!courses[cCode].title) {
                    courses[cCode].title = cTitle;
                }
            });
        };

        if (fetchedTt && fetchedTt.timetable?.days?.length) {
            timetable = fetchedTt.timetable;
            courses = Object.assign({}, courses, fetchedTt.courses || {});
            hasNewData = true;
        } else if (!isOlderBatch) {
            failedParts.push('Timetable');
        }

        if (fetchedAttRes && fetchedAttRes.attendanceData?.length) {
            attendanceData = fetchedAttRes.attendanceData;
            mergeTitlesIntoCourses(fetchedAttRes.courseTitles);
            hasNewData = true;
        } else {
            failedParts.push('Attendance');
        }

        if (fetchedMarksRes && fetchedMarksRes.marksData?.length) {
            marksData = fetchedMarksRes.marksData;
            mergeTitlesIntoCourses(fetchedMarksRes.courseTitles);
            hasNewData = true;
        } else {
            failedParts.push('Marks');
        }

        // For <2030 batches, fetch Academia timetable if logged in (and update DB)
        if (isOlderBatch) {
            await new Promise((resolve) => {
                chrome.runtime.sendMessage({
                    action: 'sync_academia_timetable',
                    netId: netId,
                    regNo: resolveCurrentRegNo()
                }, (acadRes) => {
                    if (!chrome.runtime.lastError && acadRes) {
                        if (acadRes.success) {
                            const parsed = parseAcademiaSyncPayloadsExternal(acadRes.courseRegRaw, acadRes.unifiedTtRaw);
                            if (parsed) {
                                timetable = parsed.timetable;
                                courses = Object.assign({}, courses, parsed.courses);
                                studentData.academiaTimetableSynced = true;
                                hasNewData = true;
                            } else {
                                failedParts.push('Timetable');
                            }
                        } else if (acadRes.wrongUser && acadRes.error) {
                            acadWrongUserMsg = acadRes.error;
                        } else if (acadRes.needsLogin) {
                            acadNeedsLogin = true;
                        } else {
                            failedParts.push('Timetable');
                        }
                    } else if (hasSyncedTtCourses) {
                        failedParts.push('Timetable');
                    }
                    resolve();
                });
            });
        }

        if (hasNewData) {
            const unifiedRecord = {
                profileData: {
                    ...(studentData.profileData || {}),
                    registrationNo: resolveCurrentRegNo() || studentData.profileData?.registrationNo || '',
                    batch: batchYear
                },
                courses,
                timetable,
                attendanceData,
                marksData,
                overrides: {
                    lastEdited: studentData.overrides?.lastEdited || (window.UnfuglySchema ? window.UnfuglySchema.getIstTimestamp() : ''),
                    timetableEdits: studentData.overrides?.timetableEdits || studentData.overrides?.timetable_edits || {},
                    examSeats: studentData.overrides?.examSeats || studentData.overrides?.exam_seats || {}
                },
                academiaTimetableSynced: Boolean(studentData.academiaTimetableSynced),
                lastUpdated: window.UnfuglySchema ? window.UnfuglySchema.getIstTimestamp() : new Date().toISOString()
            };

            try {
                localStorage.setItem(dataKey, JSON.stringify(unifiedRecord));
                chrome.storage.local.set({ [dataKey]: unifiedRecord });
                if (netId && netId !== 'student') {
                    chrome.runtime.sendMessage({
                        action: 'push_unified_sync',
                        netId,
                        profileData: unifiedRecord.profileData,
                        courses: unifiedRecord.courses,
                        timetable: unifiedRecord.timetable,
                        overrides: unifiedRecord.overrides,
                        source: 'sp_extension'
                    });
                }
            } catch (_) {}
            renderFullView();
        }

        if (failedParts.length === 0) {
            if (acadWrongUserMsg) {
                displayInfoMessage(acadWrongUserMsg, 6000, 'critical');
            } else if (acadNeedsLogin && hasSyncedTtCourses) {
                displayInfoMessage('Attendance & marks updated. Sign in to Academia to refresh timetable.', 4500, 'critical');
            } else {
                displayInfoMessage('All new data fetched and displayed!', 3000, 'success');
            }
        } else if (!hasNewData && failedParts.length >= 2) {
            displayInfoMessage('Failed to fetch portal data. Your session may have expired.', 5000, 'error');
        } else {
            displayInfoMessage(`Could not fetch ${failedParts.join(', ')}. Showing cached data.`, 5000, 'error');
        }
    }, 80);
}

function decodeZohoSanitizerExternal(rawText, marker) {
    const matches = [...rawText.matchAll(/pageSanitizer\.sanitize\(['"](.*?)['"]\);/sg)];
    let best = null;
    for (const m of matches) {
        if (m[1] && (!marker || m[1].includes(marker))) {
            best = m[1];
            break;
        }
    }
    if (!best && matches.length > 0) best = matches[0][1];
    if (!best) return null;
    const cleanHtml = best
        .replace(/\\x22/g, '"')
        .replace(/\\x27/g, "'")
        .replace(/\\\//g, '/')
        .replace(/\\n/g, '')
        .replace(/\\r/g, '')
        .replace(/\\t/g, '')
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\-/g, '-')
        .replace(/\\\\/g, '');
    return new DOMParser().parseFromString(cleanHtml, 'text/html');
}

function parseAcademiaSyncPayloadsExternal(courseRegRaw, unifiedTtRaw) {
    const regDoc = decodeZohoSanitizerExternal(courseRegRaw, 'course_tbl');
    const ttDoc = decodeZohoSanitizerExternal(unifiedTtRaw, 'table');
    if (!regDoc || !ttDoc) return null;

    const courses = {};
    const slotToCode = {};
    const regTable = regDoc.querySelector('table.course_tbl, table[border="1"]');
    if (regTable) {
        const headers = Array.from(regTable.querySelectorAll('tr:first-child th, tr:first-child td')).map(c => c.textContent.trim());
        const idx = (name) => headers.findIndex(h => h.toLowerCase().includes(name.toLowerCase()));
        const codeI = idx('course code');
        const titleI = idx('course title');
        const creditI = idx('credit');
        const facI = idx('faculty');
        const slotI = idx('slot');
        const roomI = idx('room');

        Array.from(regTable.querySelectorAll('tr')).slice(1).forEach(tr => {
            const tds = Array.from(tr.querySelectorAll('td')).map(td => td.textContent.replace(/\s+/g, ' ').trim());
            if (tds.length < 5) return;
            const code = (codeI >= 0 ? tds[codeI] : tds[1]) || '';
            const title = (titleI >= 0 ? tds[titleI] : tds[2]) || '';
            const credit = parseFloat(creditI >= 0 ? tds[creditI] : tds[3]) || (creditI >= 0 ? tds[creditI] : tds[3]) || '';
            const faculty = (facI >= 0 ? tds[facI] : tds[7]) || '';
            const slotRaw = (slotI >= 0 ? tds[slotI] : tds[8]) || '';
            const room = (roomI >= 0 ? tds[roomI] : tds[10]) || '';
            if (!code) return;

            const slotTokens = slotRaw.replace(/-$/, '').split(/[,\-]/).map(s => s.trim().toUpperCase()).filter(Boolean);
            slotTokens.forEach(tok => { slotToCode[tok] = code; });

            if (!courses[code]) {
                courses[code] = { title, credit, faculty, room, slots: slotTokens };
            } else {
                const entry = courses[code];
                slotTokens.forEach(tok => {
                    if (!entry.slots.includes(tok)) entry.slots.push(tok);
                    if (room !== entry.room || faculty !== entry.faculty) {
                        entry.slotOverrides = entry.slotOverrides || {};
                        entry.slotOverrides[tok] = {
                            ...(room !== entry.room ? { room } : {}),
                            ...(faculty !== entry.faculty ? { faculty } : {})
                        };
                    }
                });
            }
        });
    }

    const ttTable = ttDoc.querySelector('table[align="center"][border="5"]') || ttDoc.querySelector('table');
    const defaultTimes = [
        '08:00 - 08:50', '08:50 - 09:40', '09:45 - 10:35', '10:40 - 11:30',
        '11:35 - 12:25', '12:30 - 01:20', '01:25 - 02:15', '02:20 - 03:10',
        '03:10 - 04:00', '04:00 - 04:50', '04:50 - 05:30', '05:30 - 06:10'
    ];
    const days = [];
    if (ttTable) {
        Array.from(ttTable.querySelectorAll('tr')).forEach((tr) => {
            const cells = Array.from(tr.querySelectorAll('td, th'));
            if (!cells.length) return;
            const dayText = cells[0].textContent.replace(/\s+/g, ' ').trim();
            if (!/^Day\s*\d+/i.test(dayText)) return;

            const dayCells = [];
            for (let hIdx = 0; hIdx < 12; hIdx++) {
                const cell = cells[hIdx + 1];
                const rawText = cell ? cell.textContent.replace(/\s+/g, ' ').trim() : '';
                const cleanSlot = rawText.split('/')[0].trim().toUpperCase();
                const code = slotToCode[cleanSlot] || '';
                dayCells.push(code ? `${code}|${cleanSlot}` : (rawText || `P${hIdx + 1}`));
            }
            days.push(dayCells);
        });
    }

    if (!days.length) return null;
    return {
        timetable: { headers: defaultTimes, days },
        courses
    };
}

function getCourseColorFamily(title, code) {
    const lower = `${title} ${code}`.toLowerCase();
    if (lower.includes('network') || lower.includes('lab') || lower.includes('practical') || (code && (code.toUpperCase().endsWith('P') || code.toUpperCase().endsWith('J')))) {
        return { bg: '#5cb85c', text: '#000000' };
    }
    if (lower.includes('art') || lower.includes('community') || lower.includes('connect') || (code && code.toUpperCase().endsWith('L'))) {
        return { bg: '#1e88e5', text: '#ffffff' };
    }
    if (lower.includes('discrete') || lower.includes('math')) {
        return { bg: '#e2c98a', text: '#000000' };
    }
    return { bg: '#e0a96d', text: '#000000' };
}

function renderScreenshot1TimetableHtml(timetable, courses, timetableEdits) {
    const times = timetable?.headers && timetable.headers.length >= 8
        ? timetable.headers
        : [
            '08:00 - 08:50', '08:50 - 09:40', '09:45 - 10:35', '10:40 - 11:30',
            '11:35 - 12:25', '12:30 - 01:20', '01:25 - 02:15', '02:20 - 03:10',
            '03:10 - 04:00', '04:00 - 04:50', '04:50 - 05:30', '05:30 - 06:10'
        ];

    const rawDays = Array.isArray(timetable?.days) && timetable.days.length
        ? timetable.days
        : [[], [], [], [], []];

    let slotCounter = 1;

    return `
        <table style="width:100%;border-collapse:separate;border-spacing:2px;background:#000000;font-size:11px;table-layout:fixed;">
            <thead>
                <tr>
                    <th style="background:#F1948A;color:#000000;padding:8px 4px;font-weight:700;width:55px;text-align:center;border-radius:3px;">Time</th>
                    ${times.map((t) => `
                        <th style="background:#F1948A;color:#000000;padding:8px 2px;font-weight:600;font-size:10px;text-align:center;border-radius:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                            ${t}
                        </th>
                    `).join('')}
                </tr>
            </thead>
            <tbody>
                ${rawDays.slice(0, 5).map((dayEntry, dIdx) => {
                    const cells = Array.isArray(dayEntry) ? dayEntry : (dayEntry.slots || []);
                    return `
                    <tr>
                        <td style="background:#F8C471;color:#000000;font-weight:700;padding:8px 4px;text-align:center;border-radius:3px;vertical-align:middle;">
                            Day ${dIdx + 1}
                        </td>
                        ${times.map((_, sIdx) => {
                            const slotId = `slot-${slotCounter++}`;
                            const edit = (spShowEditsFlag && timetableEdits && timetableEdits[slotId]) ? timetableEdits[slotId] : null;
                            const rawCell = cells[sIdx];

                            let baseCode = '';
                            let baseSlot = `P${sIdx + 1}`;
                            let baseTitle = '';
                            let baseRoom = '';

                            if (typeof rawCell === 'string') {
                                if (rawCell.includes('|')) {
                                    [baseCode, baseSlot] = rawCell.split('|');
                                    const meta = window.UnfuglySchema
                                        ? window.UnfuglySchema.resolveCourseSlotMeta(courses, baseCode, baseSlot)
                                        : (courses?.[baseCode] || {});
                                    baseTitle = meta.title || baseCode;
                                    baseRoom = meta.room || '';
                                } else {
                                    baseSlot = rawCell || baseSlot;
                                }
                            } else if (rawCell && typeof rawCell === 'object') {
                                baseCode = rawCell.courseCode || '';
                                baseSlot = rawCell.slotCode || baseSlot;
                                baseTitle = rawCell.courseTitle || rawCell.courseCode || '';
                                baseRoom = rawCell.classroom || '';
                            }

                            const title = edit ? (edit.title || baseTitle) : baseTitle;
                            const room = edit ? (edit.room !== undefined ? edit.room : baseRoom) : baseRoom;

                            if (!title || title === '-') {
                                const outlineStyle = spIsModifying ? 'outline:1px dashed #60a5fa;cursor:pointer;' : '';
                                return `
                                    <td class="unfugly-tt-cell" data-slot-id="${slotId}" style="background:#2c2c2c;color:#777777;padding:8px 4px;text-align:center;border-radius:3px;vertical-align:middle;font-size:10px;position:relative;${outlineStyle}">
                                        ${baseSlot}
                                    </td>
                                `;
                            }

                            const bg = edit ? '#FBC02D' : getCourseColorFamily(title, baseCode).bg;
                            const txtColor = edit ? '#000000' : getCourseColorFamily(title, baseCode).text;
                            const outlineStyle = spIsModifying ? 'outline:1px dashed #60a5fa;cursor:pointer;' : 'cursor:default;';

                            return `
                                <td class="unfugly-tt-cell unfugly-occupied-slot" data-slot-id="${slotId}" style="background:${bg};color:${txtColor};padding:6px 4px;text-align:center;border-radius:3px;vertical-align:middle;position:relative;${outlineStyle}">
                                    ${spIsModifying && edit ? `<button type="button" class="unfugly-remove-edit-btn" data-slot-id="${slotId}" title="Remove edit" style="position:absolute;top:2px;right:2px;background:#E53935;color:#fff;border:none;border-radius:50%;width:16px;height:16px;font-size:11px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;">x</button>` : ''}
                                    <div style="font-weight:700;font-size:10.5px;line-height:1.2;color:${txtColor};word-break:break-word;">${title}</div>
                                    ${room ? `<div style="font-size:9px;font-weight:500;margin-top:2px;opacity:0.85;color:${txtColor};">Room: ${room}</div>` : ''}
                                </td>
                            `;
                        }).join('')}
                    </tr>
                `;
                }).join('')}
            </tbody>
        </table>
    `;
}

function renderScreenshot2AttendanceHtml(attendanceData, courses) {
    if (!attendanceData || !attendanceData.length) {
        return `
            <div style="grid-column:1/-1;padding:24px;text-align:center;color:#888888;background:#1e1e1e;border-radius:14px;">
                Loading attendance records from Student Portal...
            </div>
        `;
    }

    return attendanceData.map((item) => {
        const conducted = item.hoursConducted || 0;
        const absent = item.absentHours || 0;
        const attended = Math.max(0, conducted - absent);
        const pct = conducted > 0 ? (attended / conducted) * 100 : 0;
        const courseTitle = courses?.[item.courseCode]?.title || item.courseTitle || item.courseCode;

        let canSkip = 0;
        let needAttend = 0;
        if (conducted > 0) {
            if (pct >= 75) {
                canSkip = Math.max(0, Math.floor((attended / 0.75) - conducted));
            } else {
                needAttend = Math.max(0, Math.ceil((0.75 * conducted - attended) / 0.25));
            }
        }

        let statusText = '';
        let statusColor = '';
        let bgColor = '';

        if (item.isLocked) {
            statusColor = pct >= 75 ? '#81C784' : '#E57373';
            bgColor = pct >= 75 ? 'rgba(76,175,80,0.15)' : 'rgba(244,67,54,0.15)';
            statusText = 'Attendance Locked';
        } else if (canSkip === 0 && needAttend === 0) {
            statusColor = '#FBC02D';
            bgColor = 'rgba(251,192,45,0.15)';
            statusText = 'Can skip: 0';
        } else if (pct >= 75) {
            statusColor = '#81C784';
            bgColor = 'rgba(76,175,80,0.15)';
            statusText = `Can skip: ${canSkip}`;
        } else {
            statusColor = '#E57373';
            bgColor = 'rgba(244,67,54,0.15)';
            statusText = `Require: ${needAttend}`;
        }

        return `
            <div style="background:#1e1e1e;border-radius:14px;padding:20px;box-shadow:0 4px 12px rgba(0,0,0,0.3);display:flex;flex-direction:column;justify-content:space-between;min-height:140px;">
                <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                        <span style="font-size:12px;font-weight:600;color:#9e9e9e;">${item.courseCode}</span>
                        <span style="background:${bgColor};color:${statusColor};padding:3px 8px;border-radius:6px;font-size:12.5px;font-weight:700;">
                            ${pct.toFixed(2)}%
                        </span>
                    </div>

                    <div style="font-size:14px;font-weight:700;color:#ffffff;margin:8px 0 14px 0;line-height:1.3;text-transform:uppercase;">
                        ${courseTitle}
                    </div>
                </div>

                <div>
                    <div style="font-size:12px;color:#888888;margin-bottom:8px;">
                        Hours Conducted: <b style="color:#ffffff;">${conducted}</b> &nbsp;&nbsp;&nbsp;&nbsp; Hours Absent: <b style="color:#ffffff;">${absent}</b>
                    </div>

                    <div style="font-size:13px;font-weight:700;color:${statusColor};">
                        ${statusText}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function renderScreenshot3MarksHtml(marksData, courses) {
    if (!marksData || !marksData.length) {
        return `
            <div style="padding:24px;text-align:center;color:#888888;background:#1e1e1e;border-radius:14px;">
                Loading internal marks records from Student Portal...
            </div>
        `;
    }

    const getColor = (pct) => {
        if (pct >= 85) return '#81C784';
        if (pct >= 50) return '#FBC02D';
        return '#E57373';
    };

    const getInternalColor = (pct) => {
        if (pct >= 91) return '#81C784';
        if (pct >= 50) return '#FBC02D';
        return '#E57373';
    };

    return marksData.map((item, idx) => {
        const code = item.courseCode || item.CourseCode || '';
        const components = item.components || item.Components || [];

        let totalUploadedMax = 0;
        let totalObtained = 0;
        components.forEach((c) => {
            const cMax = parseFloat(c.max ?? c.MaxMarks) || 0;
            const obtRaw = c.obtained ?? c.ObtainedMarks;
            const cObt = obtRaw === 'Absent' ? 0 : (parseFloat(obtRaw) || 0);
            totalUploadedMax += cMax;
            totalObtained += cObt;
        });

        if (!totalUploadedMax) totalUploadedMax = 60;
        const displayObtained = Number(totalObtained.toFixed(2));
        const displayMax = Number(totalUploadedMax.toFixed(2));
        const pct = totalUploadedMax > 0 ? (totalObtained / totalUploadedMax) * 100 : 0;

        const codeUpper = code.trim().toUpperCase();
        const isFiftyFifty = codeUpper.startsWith('26');
        const internalCap = isFiftyFifty ? 50 : 60;
        const isInternal = /[PLNM]$/.test(codeUpper) || totalUploadedMax > internalCap;
        const categoryLabel = codeUpper.endsWith('P') ? 'Project Based'
            : codeUpper.endsWith('J') ? 'Joint Course'
            : codeUpper.endsWith('L') ? 'Practical'
            : (codeUpper.endsWith('N') || codeUpper.endsWith('M')) ? 'Mandatory Non-graded'
            : 'Theory';

        const colorFn = isInternal ? getInternalColor : getColor;
        const scoreColor = colorFn(pct);

        const info = (courses && (courses[code] || courses[code.replace(/[TPJLNM]$/, '')])) || {};
        const title = info.title || code;
        const credit = info.credit || 'N/A';
        const faculty = info.faculty || 'N/A';

        return `
            <div class="unfugly-marks-card" data-card-idx="${idx}" style="background:#1e1e1e;border-radius:14px;padding:18px 22px;box-shadow:0 4px 12px rgba(0,0,0,0.3);position:relative;">
                
                <div style="display:flex;align-items:center;justify-content:space-between;">
                    <div style="font-size:15px;font-weight:700;color:#ffffff;">
                        ${code} – ${title}
                    </div>

                    <div style="display:flex;align-items:center;">
                        <span style="font-size:14.5px;font-weight:700;color:${scoreColor};">
                            ${displayObtained} / ${displayMax}
                        </span>

                        <button type="button" class="unfugly-marks-info-btn" data-code="${code}" data-title="${title}" data-obtained="${displayObtained}" data-max="${displayMax}" data-credit="${credit}" data-faculty="${faculty}" data-internal="${isInternal}" data-fifty="${isFiftyFifty}" data-category="${categoryLabel}" title="Course info & grade projection" style="width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,0.08);color:#888888;border:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;margin-left:12px;font-size:12px;font-weight:700;">
                            i
                        </button>
                    </div>
                </div>

                <div style="font-size:11.5px;color:#888888;margin-top:3px;">
                    ${categoryLabel} ${isInternal ? '<span style="color:#FBC02D;">(Internal)</span>' : ''}
                </div>

                <div style="background:#2c2c2c;height:6px;border-radius:3px;margin:10px 0 14px 0;overflow:hidden;">
                    <div style="background:${scoreColor};height:100%;width:${Math.min(100, pct)}%;border-radius:3px;"></div>
                </div>

                ${components && components.length ? `
                    <div style="display:flex;flex-wrap:wrap;gap:8px;">
                        ${components.map((c) => {
                            const cMax = parseFloat(c.max ?? c.MaxMarks) || 0;
                            const obtRaw = c.obtained ?? c.ObtainedMarks;
                            const isAbsent = obtRaw === 'Absent';
                            const cObt = isAbsent ? 0 : (parseFloat(obtRaw) || 0);
                            const cRatio = !isAbsent && cMax > 0 ? (cObt / cMax) * 100 : 0;
                            const pillBg = isAbsent ? '#4a2020' : colorFn(cRatio);
                            const pillText = isAbsent ? '#e57373' : '#000000';
                            const obtFormatted = isAbsent ? 'Absent' : Number(cObt.toFixed(2));
                            const maxFormatted = Number(cMax.toFixed(2));
                            const compName = c.name || c.ComponentName || 'Test';

                            return `
                                <span style="background:${pillBg};color:${pillText};padding:4px 12px;border-radius:20px;font-size:11.5px;font-weight:600;display:inline-flex;align-items:center;">
                                    ${compName}: ${obtFormatted} / ${maxFormatted}
                                </span>
                            `;
                        }).join('')}
                    </div>
                ` : `
                    <div style="font-size:11.5px;color:#666666;">
                        Marks: ${displayObtained} / ${displayMax} (${pct.toFixed(1)}%)
                    </div>
                `}
            </div>
        `;
    }).join('');
}

function setupScreenshotDashboardHandlers(container, netId, isOlderBatch, reRenderFn) {
    const dataKey = `unfuglyData_${netId}`;

    const hidePill = container.querySelector('#unfugly-tt-pill-hide');
    const showPill = container.querySelector('#unfugly-tt-pill-show');
    const modifyPill = container.querySelector('#unfugly-tt-pill-modify');
    const slotCells = container.querySelectorAll('.unfugly-tt-cell');

    if (hidePill) {
        hidePill.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            spShowEditsFlag = false;
            spIsModifying = false;
            reRenderFn();
        };
    }

    if (showPill) {
        showPill.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (spIsModifying) {
                spIsModifying = false;
                spShowEditsFlag = true;
                const studentData = JSON.parse(localStorage.getItem(dataKey) || '{}');
                chrome.runtime.sendMessage({
                    action: 'sync_user_overrides',
                    netId: netId,
                    overrides: studentData.overrides || {}
                });
            } else {
                spShowEditsFlag = true;
            }
            reRenderFn();
        };
    }

    if (modifyPill) {
        modifyPill.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            spIsModifying = !spIsModifying;
            if (spIsModifying) spShowEditsFlag = true;
            reRenderFn();
        };
    }

    container.querySelectorAll('.unfugly-remove-edit-btn').forEach((rmBtn) => {
        rmBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const slotId = rmBtn.dataset.slotId;
            const studentData = JSON.parse(localStorage.getItem(dataKey) || '{}');
            if (studentData.overrides?.timetableEdits) {
                delete studentData.overrides.timetableEdits[slotId];
                studentData.overrides.lastEdited = window.UnfuglySchema ? window.UnfuglySchema.getIstTimestamp() : '';
                localStorage.setItem(dataKey, JSON.stringify(studentData));
                chrome.storage.local.set({ [dataKey]: studentData });
                chrome.runtime.sendMessage({
                    action: 'sync_user_overrides',
                    netId: netId,
                    overrides: studentData.overrides
                });
            }
            reRenderFn();
        };
    });

    slotCells.forEach((cell) => {
        cell.onclick = (e) => {
            if (!spIsModifying) return;
            if (e.target.closest('.unfugly-remove-edit-btn')) return;
            e.preventDefault();
            e.stopPropagation();
            const slotId = cell.dataset.slotId;
            const currentTitleEl = cell.querySelector('div:first-of-type');
            const currentRoomEl = cell.querySelector('div:nth-of-type(2)');

            const curTitle = currentTitleEl ? currentTitleEl.textContent.trim() : '';
            const curRoom = currentRoomEl ? currentRoomEl.textContent.replace(/^Room:\s*/i, '').trim() : '';

            const newTitle = prompt('Enter Course Title / Subject for slot:', curTitle);
            if (newTitle === null) return;

            const newRoom = prompt('Enter Classroom / Venue:', curRoom);

            const studentData = JSON.parse(localStorage.getItem(dataKey) || '{}');
            studentData.overrides = studentData.overrides || {};
            studentData.overrides.timetableEdits = studentData.overrides.timetableEdits || {};
            studentData.overrides.timetableEdits[slotId] = {
                title: newTitle.trim(),
                room: newRoom ? newRoom.trim() : ''
            };
            studentData.overrides.lastEdited = window.UnfuglySchema ? window.UnfuglySchema.getIstTimestamp() : '';

            localStorage.setItem(dataKey, JSON.stringify(studentData));
            chrome.storage.local.set({ [dataKey]: studentData });
            if (window.UnfuglySchema) window.UnfuglySchema.trackUnfuglyEvent('tt_edit', 'sp_extension', netId);
            chrome.runtime.sendMessage({
                action: 'sync_user_overrides',
                netId: netId,
                overrides: studentData.overrides
            });

            reRenderFn();
        };
    });

    const dlBtn = container.querySelector('#unfugly-btn-tt-download');
    if (dlBtn) {
        dlBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const tableElement = container.querySelector('#unfugly-tt-scroll-box table');
            if (!tableElement) return;

            if (typeof html2canvas === 'function') {
                dlBtn.style.opacity = '0.5';
                html2canvas(tableElement, {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: '#000000'
                }).then((canvas) => {
                    dlBtn.style.opacity = '1';
                    const image = canvas.toDataURL('image/png');
                    const link = document.createElement('a');
                    link.href = image;
                    link.download = `Timetable_${netId.toUpperCase()}.png`;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                    if (window.UnfuglySchema) window.UnfuglySchema.trackUnfuglyEvent('tt_download', 'sp_extension', netId);
                }).catch((err) => {
                    dlBtn.style.opacity = '1';
                    console.error('[UNFUGLY] html2canvas error:', err);
                });
            }
        };
    }

    const predictBtn = container.querySelector('#unfugly-att-predict-btn');
    if (predictBtn) {
        predictBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (window.UnfuglySchema) window.UnfuglySchema.trackUnfuglyEvent('predict_attendance', 'sp_extension', netId);
            if (typeof openPredictModal === 'function') {
                openPredictModal(netId);
            }
        };
    }

    const saveParsedAcademiaAndRender = (acadRes) => {
        const parsed = parseAcademiaSyncPayloadsExternal(acadRes.courseRegRaw, acadRes.unifiedTtRaw);
        if (!parsed) return false;

        try {
            const sd = JSON.parse(localStorage.getItem(dataKey) || '{}');
            sd.timetable = parsed.timetable;
            sd.courses = Object.assign({}, sd.courses || {}, parsed.courses);
            sd.academiaTimetableSynced = true;
            sd.lastUpdated = window.UnfuglySchema ? window.UnfuglySchema.getIstTimestamp() : new Date().toISOString();
            localStorage.setItem(dataKey, JSON.stringify(sd));
            chrome.storage.local.set({ [dataKey]: sd });
            if (netId && netId !== 'student') {
                chrome.runtime.sendMessage({
                    action: 'push_unified_sync',
                    netId,
                    courses: sd.courses,
                    timetable: sd.timetable,
                    source: 'sp_extension'
                });
            }
        } catch (_) {}
        return true;
    };

    const triggerAcademiaSync = (btnEl, defaultHtml) => {
        btnEl.disabled = true;
        btnEl.style.opacity = '0.7';
        btnEl.innerHTML = `<span>Syncing Academia...</span>`;

        chrome.runtime.sendMessage({
            action: 'sync_academia_timetable',
            netId: netId,
            regNo: resolveCurrentRegNo()
        }, (response) => {
            btnEl.disabled = false;
            btnEl.style.opacity = '1';
            btnEl.innerHTML = defaultHtml;

            if (chrome.runtime.lastError || !response) {
                displayInfoMessage('Could not reach extension service worker. Please reload the extension and try again.', 5000, 'error');
                return;
            }

            if (response.needsLogin) {
                let overlay = container.querySelector('#unfugly-tt-sync-overlay');
                let isTempModal = false;
                if (!overlay) {
                    const existingModal = document.getElementById('unfugly-acad-reauth-modal');
                    if (existingModal) existingModal.remove();
                    overlay = document.createElement('div');
                    overlay.id = 'unfugly-acad-reauth-modal';
                    overlay.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(0,0,0,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
                    document.body.appendChild(overlay);
                    isTempModal = true;
                }

                const defaultEmail = (netId && netId !== 'student') ? `${netId}@srmist.edu.in` : '';
                overlay.innerHTML = `
                    <div style="position:relative;background:#181a24;border:1px solid #2e344d;border-radius:12px;padding:18px 22px;width:320px;max-width:90%;box-shadow:0 8px 28px rgba(0,0,0,0.65);text-align:left;">
                        ${isTempModal ? `<button type="button" id="unfugly-acad-modal-close" aria-label="Close" style="position:absolute;top:10px;right:12px;background:transparent;border:none;color:#94a3b8;font-size:18px;line-height:1;cursor:pointer;">&times;</button>` : ''}
                        <div style="font-size:14px;font-weight:700;color:#ffffff;margin-bottom:4px;">Sign in to SRM Academia</div>
                        <div style="font-size:11.5px;color:#94a3b8;margin-bottom:12px;">Enter your Academia credentials to sync your timetable inline.</div>
                        <input type="text" id="unfugly-acad-email" value="${defaultEmail}" readonly disabled title="Locked to your logged-in SP NetID" style="width:100%;box-sizing:border-box;padding:8px 10px;margin-bottom:8px;border-radius:6px;border:1px solid #2c2c2c;background:#1f1f1f;color:#94a3b8;font-size:12px;outline:none;cursor:not-allowed;">
                        <input type="password" id="unfugly-acad-pass" placeholder="Academia Password" style="width:100%;box-sizing:border-box;padding:8px 10px;margin-bottom:10px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#ffffff;font-size:12px;outline:none;">
                        <div id="unfugly-acad-err" style="display:none;color:#ef4444;font-size:11.5px;margin-bottom:8px;"></div>
                        <button type="button" id="unfugly-acad-login-submit" style="width:100%;background:#1E88E5;border:none;color:#ffffff;border-radius:8px;padding:8px 14px;font-size:12.5px;font-weight:600;cursor:pointer;">Login &amp; Sync Timetable</button>
                    </div>
                `;

                if (isTempModal) {
                    const closeBtn = overlay.querySelector('#unfugly-acad-modal-close');
                    if (closeBtn) closeBtn.onclick = () => overlay.remove();
                    overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
                }

                const submitLoginBtn = overlay.querySelector('#unfugly-acad-login-submit');
                const emailInput = overlay.querySelector('#unfugly-acad-email');
                const passInput = overlay.querySelector('#unfugly-acad-pass');
                const errBox = overlay.querySelector('#unfugly-acad-err');

                submitLoginBtn.onclick = (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    const emailVal = emailInput.value.trim();
                    const passVal = passInput.value;
                    if (!emailVal || !passVal) {
                        errBox.textContent = 'Please enter your Academia password.';
                        errBox.style.display = 'block';
                        return;
                    }
                    errBox.style.display = 'none';
                    submitLoginBtn.disabled = true;
                    submitLoginBtn.textContent = 'Signing in & Syncing...';

                    chrome.runtime.sendMessage({
                        action: 'login_and_sync_academia',
                        netId: netId,
                        regNo: resolveCurrentRegNo(),
                        email: emailVal,
                        password: passVal
                    }, (loginRes) => {
                        submitLoginBtn.disabled = false;
                        submitLoginBtn.textContent = 'Login & Sync Timetable';

                        if (chrome.runtime.lastError || !loginRes) {
                            errBox.textContent = 'Service worker error. Please try again.';
                            errBox.style.display = 'block';
                            return;
                        }
                        if (!loginRes.success) {
                            errBox.textContent = loginRes.error || 'Academia login failed.';
                            errBox.style.display = 'block';
                            return;
                        }

                        if (!saveParsedAcademiaAndRender(loginRes)) {
                            errBox.textContent = 'Logged in, but could not parse Academia timetable.';
                            errBox.style.display = 'block';
                            return;
                        }

                        if (isTempModal) overlay.remove();
                        displayInfoMessage('Timetable synced from Academia!', 3000, 'success');
                        renderSpUnfugliedDashboard(container, netId, { skipFetch: true });
                    });
                };
                return;
            }

            if (!response.success) {
                displayInfoMessage('Academia sync failed: ' + (response.error || 'Unknown error'), 5000, 'error');
                return;
            }

            if (!saveParsedAcademiaAndRender(response)) {
                displayInfoMessage('Could not parse Academia timetable.', 5000, 'error');
                return;
            }

            displayInfoMessage('Timetable synced from Academia!', 3000, 'success');

            renderSpUnfugliedDashboard(container, netId, { skipFetch: true });
            const refreshedBtn = container.querySelector('#unfugly-btn-sync-academia');
            if (refreshedBtn) {
                refreshedBtn.innerHTML = '<span>Synced</span>';
                refreshedBtn.style.borderColor = 'rgba(16,185,129,0.5)';
                refreshedBtn.style.color = '#34d399';
                setTimeout(() => {
                    if (document.contains(refreshedBtn)) {
                        refreshedBtn.innerHTML = '<span>+ Sync Academia</span>';
                        refreshedBtn.style.borderColor = '';
                        refreshedBtn.style.color = '';
                    }
                }, 2500);
            }
        });
    };

    const syncOverlayBtn = container.querySelector('#unfugly-btn-sync-academia-overlay');
    if (syncOverlayBtn) {
        syncOverlayBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerAcademiaSync(syncOverlayBtn, '<span>+ Sync Academia Timetable</span>');
        };
    }

    const syncAcademiaBtn = container.querySelector('#unfugly-btn-sync-academia');
    if (syncAcademiaBtn) {
        syncAcademiaBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerAcademiaSync(syncAcademiaBtn, '<span>+ Sync Academia</span>');
        };
    }

    const popoverRoot = container.querySelector('#unfugly-info-popover-root');
    container.querySelectorAll('.unfugly-marks-info-btn').forEach((btn) => {
        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();

            const credit = btn.dataset.credit;
            const faculty = btn.dataset.faculty;
            const obtained = parseFloat(btn.dataset.obtained) || 0;
            const isInternal = btn.dataset.internal === 'true';
            const isFiftyFifty = btn.dataset.fifty === 'true';
            const categoryLabel = btn.dataset.category || 'Theory';
            const externalWeight = isFiftyFifty ? 50 : 40;

            const facultyUrl = convertFacultyNameToUrl(faculty);
            const rect = btn.getBoundingClientRect();

            const targetGrades = [
                { grade: 'O',  min: 91 },
                { grade: 'A+', min: 81 },
                { grade: 'A',  min: 71 },
                { grade: 'B+', min: 61 },
                { grade: 'B',  min: 56 },
                { grade: 'C',  min: 50 }
            ];

            const gradeRowsHtml = targetGrades.map((g) => {
                const reqTotal = g.min;
                const extNeededWeight = Math.max(0, reqTotal - obtained);
                const extNeeded75 = extNeededWeight > externalWeight ? 999 : Math.ceil(extNeededWeight * 75 / externalWeight);
                const impossible = extNeeded75 > 75;

                const rowColor = impossible ? '#ef4444' : (extNeeded75 <= 37 ? '#81c784' : '#64b5f6');
                const displayVal = impossible ? 'X' : `${extNeeded75}/75`;

                return `
                    <tr style="border-bottom:1px solid rgba(255,255,255,0.05);">
                        <td style="padding:4px 0;font-weight:700;color:#ffffff;">${g.grade}</td>
                        <td style="padding:4px 0;color:#94a3b8;text-align:center;">${g.min}</td>
                        <td style="padding:4px 0;text-align:right;font-weight:700;color:${rowColor};">${displayVal}</td>
                    </tr>
                `;
            }).join('');

            popoverRoot.innerHTML = `
                <div style="background:#181a27;border:1px solid #2e344d;border-radius:12px;padding:16px;box-shadow:0 8px 24px rgba(0,0,0,0.6);width:280px;color:#e0e0e0;font-size:12px;box-sizing:border-box;">
                    <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:8px;">Course Info</div>
                    <div style="margin-bottom:4px;color:#94a3b8;">Credit: <b style="color:#ffffff;">${credit}</b></div>
                    <div style="margin-bottom:4px;color:#94a3b8;">Faculty: ${facultyUrl ? `<a id="unfugly-faculty-link" href="${facultyUrl}" target="_blank" rel="noopener noreferrer" style="color:#64b5f6;text-decoration:none;cursor:pointer;">${faculty}</a>` : `<span style="color:#ffffff;">${faculty}</span>`}</div>
                    ${isOlderBatch && (credit === 'N/A' || faculty === 'N/A') ? `<div style="margin-bottom:6px;"><button type="button" id="unfugly-popover-sync-acad" style="background:rgba(30,136,229,0.15);border:1px solid rgba(30,136,229,0.4);color:#60a5fa;border-radius:12px;padding:2px 10px;font-size:11px;font-weight:600;cursor:pointer;">+ Sync Academia for Credit &amp; Faculty</button></div>` : ''}
                    <div style="margin-bottom:12px;color:#94a3b8;">Type: <span style="color:#ffffff;">${isInternal ? `${categoryLabel} (Internal)` : `${categoryLabel} (${isFiftyFifty ? '50+50' : '60+40'})`}</span></div>

                    <table style="width:100%;font-size:11px;border-collapse:collapse;margin-top:6px;">
                        <thead>
                            <tr style="color:#64748b;border-bottom:1px solid rgba(255,255,255,0.1);text-align:left;">
                                <th style="padding:4px 0;">Grade</th>
                                <th style="padding:4px 0;text-align:center;">Min Total</th>
                                <th style="padding:4px 0;text-align:right;">Need /75</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${gradeRowsHtml}
                        </tbody>
                    </table>
                </div>
            `;

            popoverRoot.style.display = 'block';
            const popHeight = popoverRoot.offsetHeight || 260;
            const topPos = (rect.bottom + 8 + popHeight > window.innerHeight)
                ? Math.max(10, rect.top - popHeight - 8)
                : rect.bottom + 8;
            const leftPos = Math.max(10, Math.min(window.innerWidth - 290, rect.right - 280));

            popoverRoot.style.top = `${topPos}px`;
            popoverRoot.style.left = `${leftPos}px`;

            const popSyncBtn = popoverRoot.querySelector('#unfugly-popover-sync-acad');
            if (popSyncBtn) {
                popSyncBtn.onclick = (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    popoverRoot.style.display = 'none';
                    const targetBtn = container.querySelector('#unfugly-btn-sync-academia-overlay') || container.querySelector('#unfugly-btn-sync-academia');
                    if (targetBtn) targetBtn.click();
                };
            }

            const facultyAnchor = popoverRoot.querySelector('#unfugly-faculty-link');
            if (facultyAnchor && facultyUrl) {
                facultyAnchor.onclick = (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    if (window.UnfuglySchema) window.UnfuglySchema.trackUnfuglyEvent('staff_finder_click', 'sp_extension', netId);
                    window.open(facultyUrl, '_blank', 'noopener,noreferrer');
                };
            }
        };
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#unfugly-info-popover-root') && !e.target.closest('.unfugly-marks-info-btn')) {
            if (popoverRoot) popoverRoot.style.display = 'none';
        }
    });
}

// ---------------------------------------------------------------------
// DOM Mutation Observer for SPA Page Stability
// ---------------------------------------------------------------------

let spObserverTimeout = null;
const spPageObserver = new MutationObserver(() => {
    clearTimeout(spObserverTimeout);
    spObserverTimeout = setTimeout(() => {
        try {
            const activeView = sessionStorage.getItem('unfugly_sp_active_view');
            if (isSpLoginPage()) {
                sessionStorage.removeItem('unfugly_sp_active_view');
                isUnfugliedSpPageOpen = false;
                return;
            }
            if (activeView === 'unfuglied' && isUnfugliedSpPageOpen) {
                const root = document.getElementById('unfugly-sp-dashboard-root');
                const main = document.querySelector('#layoutSidenav_content main') ||
                             document.querySelector('#layoutSidenav_content') ||
                             document.body;

                if (!root && main) {
                    openUnfugliedSpPage();
                } else if (root && main) {
                    Array.from(main.children).forEach((child) => {
                        if (child.id !== 'unfugly-sp-dashboard-root') {
                            child.style.display = 'none';
                        }
                    });
                    root.style.display = 'block';
                }
            }
        } catch (_) {}
    }, 150);
});

spPageObserver.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true
});

if (typeof sessionStorage !== 'undefined') {
    try {
        if (!isSpLoginPage() && sessionStorage.getItem('unfugly_sp_active_view') === 'unfuglied') {
            setTimeout(openUnfugliedSpPage, 300);
        }
    } catch (_) {}
}
