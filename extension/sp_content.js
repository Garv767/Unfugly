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
    'listId137',  // Subject Registration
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

      /* Pinned Container: Intentional Dark Slate with #1E88E5 Accent */
      .unfugly-pinned-wrapper {
        background: #0f172a !important;
        border: 2px solid #1E88E5 !important;
        border-radius: 10px !important;
        margin: 8px 8px 12px 8px !important;
        padding: 6px 4px 8px 4px !important;
        box-shadow: 0 4px 16px rgba(15, 23, 42, 0.45), 0 0 10px rgba(30, 136, 229, 0.25) !important;
        box-sizing: border-box !important;
        transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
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
        background: #1e293b !important;
        box-shadow: 0 0 18px rgba(30, 136, 229, 0.6) !important;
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
        background: rgba(30, 136, 229, 0.14) !important;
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
        background: rgba(30, 136, 229, 0.12) !important;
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
        <div class="unfugly-pinned-header">
          <span class="unfugly-pinned-title">Unfugly</span>
        </div>
        <div class="unfugly-pinned-list" id="unfugly-pinned-list"></div>
      `;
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
    let cleaned = trimmed.replace(/\s*\(?\d+\)?.*$/, '').trim();

    // 2. Separate glued camelCase names (e.g. "Manoj KumarRana" -> "Manoj Kumar Rana")
    cleaned = cleaned.replace(/([a-z])([A-Z])/g, '$1 $2');

    // 3. Remove common honorifics/titles at the beginning (case-insensitive)
    cleaned = cleaned.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').trim();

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
// =====================================================================
function resolveCurrentStudentNetId() {
    // 1. From .sidenav-footer
    const footer = document.querySelector('.sidenav-footer, footer');
    if (footer) {
        const netIdMatch = (footer.textContent || '').match(/([a-zA-Z]{2}\d{13}|\b[a-zA-Z]{2}\d{4,}\b)/);
        if (netIdMatch) return netIdMatch[1].toUpperCase();
    }
    // 2. From cached login user in sessionStorage
    const cachedUser = sessionStorage.getItem('unfugly_cached_login_user');
    if (cachedUser) return cachedUser.trim().toUpperCase();

    // 3. From localStorage unfuglyData_* keys
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i) || '';
            if (k.startsWith('unfuglyData_') && k !== 'unfuglyData_calendar') {
                return k.replace('unfuglyData_', '').toUpperCase();
            }
        }
    } catch (_) {}

    return null;
}

// =====================================================================
// 1. Hall Ticket Direct PDF Download Button
// Injects a direct "Download PDF" button right beside the original hyperlink
// on StudentHallticket.jsp and adds a print button on StudentHallticketinner.jsp.
// =====================================================================
function setupHallTicketDownload() {
    function injectStyles() {
        if (document.getElementById('unfugly-hallticket-styles')) return;
        const style = document.createElement('style');
        style.id = 'unfugly-hallticket-styles';
        style.textContent = `
            .unfugly-hallticket-pdf-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: #1E88E5;
                color: #ffffff !important;
                border: none;
                border-radius: 6px;
                padding: 5px 12px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                margin-left: 8px;
                box-shadow: 0 2px 6px rgba(30, 136, 229, 0.35);
                transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
                vertical-align: middle;
                text-decoration: none !important;
            }
            .unfugly-hallticket-pdf-btn:hover {
                background: #1565C0;
                color: #ffffff !important;
                box-shadow: 0 4px 12px rgba(30, 136, 229, 0.5);
                transform: translateY(-1px);
            }
            .unfugly-hallticket-pdf-btn:active {
                transform: translateY(0);
            }
            .unfugly-hallticket-pdf-btn svg {
                pointer-events: none;
            }
            @media print {
                .unfugly-hallticket-pdf-btn,
                .unfugly-floating-pdf-btn-container {
                    display: none !important;
                }
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    injectStyles();

    // Floating print button if directly viewing StudentHallticketinner.jsp
    if (window.location.href.includes('StudentHallticketinner') && !document.getElementById('unfugly-floating-hallticket-btn')) {
        const floatingContainer = document.createElement('div');
        floatingContainer.id = 'unfugly-floating-hallticket-btn';
        floatingContainer.className = 'unfugly-floating-pdf-btn-container';
        floatingContainer.style.cssText = 'position:fixed;top:16px;right:24px;z-index:999999;';
        floatingContainer.innerHTML = `
            <button type="button" class="unfugly-hallticket-pdf-btn" style="padding:8px 16px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,0.35);">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                <span>Download / Print PDF</span>
            </button>
        `;
        const btn = floatingContainer.querySelector('button');
        if (btn) btn.onclick = () => window.print();
        document.body.appendChild(floatingContainer);
    }

    function checkAndInjectButtons() {
        const candidates = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
        candidates.forEach((el) => {
            if (el.dataset.unfuglyPdfBtnInjected) return;
            const text = (el.textContent || el.value || '').trim().toLowerCase();
            const href = (el.getAttribute('href') || '').toLowerCase();
            const onclick = (el.getAttribute('onclick') || '').toLowerCase();

            const isHallTicketLink =
                text.includes('hall ticket') ||
                text.includes('hallticket') ||
                href.includes('studenthallticketinner') ||
                onclick.includes('studenthallticketinner') ||
                onclick.includes('hallticket');

            if (isHallTicketLink) {
                el.dataset.unfuglyPdfBtnInjected = 'true';

                const pdfBtn = document.createElement('button');
                pdfBtn.type = 'button';
                pdfBtn.className = 'unfugly-hallticket-pdf-btn';
                pdfBtn.title = 'Direct Download Official Hall Ticket PDF';
                pdfBtn.innerHTML = `
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                    <span>Download PDF</span>
                `;

                pdfBtn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();

                    // Determine target URL
                    let targetUrl = 'https://sp.srmist.edu.in/srmiststudentportal/students/report/StudentHallticketinner.jsp';
                    if (el.getAttribute('href') && !el.getAttribute('href').startsWith('javascript:')) {
                        targetUrl = el.getAttribute('href');
                    } else if (el.getAttribute('onclick')) {
                        const m = el.getAttribute('onclick').match(/['"]([^'"]*StudentHallticketinner[^'"]*)['"]/i);
                        if (m && m[1]) targetUrl = m[1];
                    }

                    // Print-friendly background iframe trigger
                    const iframe = document.createElement('iframe');
                    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
                    iframe.src = targetUrl;
                    iframe.onload = () => {
                        try {
                            const style = iframe.contentDocument.createElement('style');
                            style.textContent = `
                                @page { size: A4 portrait; margin: 8mm; }
                                body { margin: 0; background: #fff !important; }
                                @media print { .no-print, header, footer { display: none !important; } }
                            `;
                            iframe.contentDocument.head.appendChild(style);

                            setTimeout(() => {
                                iframe.contentWindow.focus();
                                iframe.contentWindow.print();
                                setTimeout(() => iframe.remove(), 60000);
                            }, 350);
                        } catch (_) {
                            window.open(targetUrl, '_blank');
                        }
                    };
                    document.body.appendChild(iframe);
                };

                // Insert directly beside the original hyperlink
                if (el.nextSibling) {
                    el.parentNode.insertBefore(pdfBtn, el.nextSibling);
                } else {
                    el.parentNode.appendChild(pdfBtn);
                }
            }
        });
    }

    checkAndInjectButtons();
    const observer = new MutationObserver(() => checkAndInjectButtons());
    observer.observe(document.body, { childList: true, subtree: true });
}

// =====================================================================
// 2. Exam Seats Extraction & Persistence
// Scrapes exam seating details (Hall No, Seat No) whenever opened and available,
// persists to localStorage['unfuglyData_{netid}'].overrides.exam_seats and
// localStorage['unfugly_cached_exam_seats'], and syncs to backend database.
// =====================================================================
function setupExamSeatsExtraction() {
    function extractAndSync() {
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

        const resolvedNetId = resolveCurrentStudentNetId();
        if (!resolvedNetId) return;
        const netIdLower = resolvedNetId.toLowerCase();

        // 1. Add to localStorage unfuglyData_{netid} under overrides.exam_seats
        try {
            const dataKey = `unfuglyData_${netIdLower}`;
            const existingData = JSON.parse(localStorage.getItem(dataKey) || '{}');
            existingData.overrides = existingData.overrides || {};
            existingData.overrides.exam_seats = existingData.overrides.exam_seats || {};
            Object.assign(existingData.overrides.exam_seats, extractedSeats);
            localStorage.setItem(dataKey, JSON.stringify(existingData));
        } catch (_) {}

        // 2. Also save to unfugly_cached_exam_seats for webapp ExamsPage instant access
        try {
            const cachedKey = 'unfugly_cached_exam_seats';
            const existingCache = JSON.parse(localStorage.getItem(cachedKey) || '{}');
            Object.assign(existingCache, extractedSeats);
            localStorage.setItem(cachedKey, JSON.stringify(existingCache));
        } catch (_) {}

        // 3. Sync to DB by append via background script
        chrome.runtime.sendMessage({
            action: 'sync_exam_seats_to_db',
            netId: resolvedNetId,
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
// and sends them to background.js for probing and backend auth handshake.
// =====================================================================
function setupSpSessionCapture() {
    if (window.location.href.includes('youLogin.jsp')) return;

    let hasCaptured = false;

    function capture() {
        if (hasCaptured) return;
        const netId = resolveCurrentStudentNetId();
        if (netId || document.querySelector('#accordionSidenav, .sidenav-footer')) {
            hasCaptured = true;
            chrome.runtime.sendMessage({
                action: 'capture_and_sync_sp_session',
                netId: netId || ''
            });
        }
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
