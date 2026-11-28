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

      /* Rounded container filled completely with DodgerBlue */
      .unfugly-pinned-wrapper {
        background: dodgerblue !important;
        border: 2px solid dodgerblue !important;
        border-radius: 10px !important;
        margin: 8px 8px 12px 8px !important;
        padding: 6px 4px !important;
        box-shadow: 0 4px 14px rgba(30, 144, 255, 0.35) !important;
        box-sizing: border-box !important;
        transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
      }
      .unfugly-pinned-wrapper.drag-over-zone {
        background: #187bcd !important;
        box-shadow: 0 0 18px rgba(30, 144, 255, 0.75) !important;
      }
      .unfugly-pinned-wrapper .nav-link {
        color: #ffffff !important;
        font-weight: 600 !important;
      }
      .unfugly-pinned-wrapper .nav-link:hover {
        color: #f0f9ff !important;
      }
      .unfugly-pinned-wrapper .unfugly-drag-handle {
        color: rgba(255, 255, 255, 0.8) !important;
      }
      .unfugly-pinned-wrapper .unfugly-item-row:hover {
        background: rgba(255, 255, 255, 0.16) !important;
        border-radius: 6px !important;
      }
      .unfugly-pinned-wrapper .nav-link .nav-link-icon,
      .unfugly-pinned-wrapper .nav-link i,
      .unfugly-pinned-wrapper .nav-link svg {
        color: #ffffff !important;
        fill: currentColor !important;
      }
      .unfugly-pinned-wrapper .collapse .nav-link {
        color: #ffffff !important;
        opacity: 0.9 !important;
        padding-left: 28px !important;
      }
      .unfugly-pinned-wrapper .collapse .nav-link:hover {
        opacity: 1 !important;
        background: rgba(255, 255, 255, 0.14) !important;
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
        background: dodgerblue;
        box-shadow: 0 0 8px rgba(30, 144, 255, 0.9);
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

  function renderSidebarSections(pinnedIds, customOrder) {
    const allLinks = Array.from(accordion.querySelectorAll('a[id^="listId"]'));
    if (!allLinks.length) return;

    // Cache original portal index for each item so unpinned items stay in natural order
    allLinks.forEach((link, idx) => {
      if (!link.dataset.originalIndex) {
        link.dataset.originalIndex = idx.toString();
      }
    });

    // Create container elements if not present
    let pinnedWrapper = document.getElementById('unfugly-pinned-wrapper');
    if (!pinnedWrapper) {
      pinnedWrapper = document.createElement('div');
      pinnedWrapper.id = 'unfugly-pinned-wrapper';
      pinnedWrapper.className = 'unfugly-pinned-wrapper';
      pinnedWrapper.innerHTML = `<div class="unfugly-pinned-list" id="unfugly-pinned-list"></div>`;
    }

    let otherWrapper = document.getElementById('unfugly-other-wrapper');
    if (!otherWrapper) {
      otherWrapper = document.createElement('div');
      otherWrapper.id = 'unfugly-other-wrapper';
      otherWrapper.className = 'unfugly-other-wrapper';
      otherWrapper.innerHTML = `<div class="unfugly-other-list" id="unfugly-other-list"></div>`;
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

    // Create a map of item wrappers
    const itemMap = new Map();
    allLinks.forEach((link) => {
      let wrapper = link.closest('.unfugly-nav-item-wrapper');
      if (!wrapper) {
        wrapper = document.createElement('div');
        wrapper.className = 'unfugly-nav-item-wrapper';
        wrapper.dataset.listId = link.id;
        wrapper.dataset.originalIndex = link.dataset.originalIndex || '0';
        link.parentNode.insertBefore(wrapper, link);

        // Add Drag Handle Affordance on left
        const dragHandle = document.createElement('span');
        dragHandle.className = 'unfugly-drag-handle';
        dragHandle.title = 'Drag to reorder or move';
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
        wrapper.appendChild(dragHandle);
        wrapper.appendChild(link);

        // Add SVG Pin Control Button (NO EMOJIS)
        const controls = document.createElement('div');
        controls.className = 'unfugly-item-controls';

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'unfugly-pin-toggle-btn';
        pinBtn.title = 'Pin / Unpin Tab';
        pinBtn.innerHTML = `
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="17" x2="12" y2="22"></line>
            <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path>
          </svg>
        `;
        pinBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          togglePinTab(link.id, wrapper);
        };

        controls.appendChild(pinBtn);
        wrapper.appendChild(controls);

        setupDragAndDrop(wrapper);
      }
      itemMap.set(link.id, wrapper);
    });

    // Pinned section order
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
      if (!wrapper) return;
      const pinBtn = wrapper.querySelector('.unfugly-pin-toggle-btn');
      if (pinBtn) {
        pinBtn.classList.add('is-pinned');
        pinBtn.title = 'Unpin Tab';
      }
      pinnedList.appendChild(wrapper);
    });

    // Render remaining unpinned items strictly sorted by official portal order
    const unpinnedWrappers = [];
    allLinks.forEach((link) => {
      if (!pinnedIds.includes(link.id)) {
        const wrapper = itemMap.get(link.id);
        if (wrapper) unpinnedWrappers.push(wrapper);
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
      const pinBtn = wrapper.querySelector('.unfugly-pin-toggle-btn');
      if (pinBtn) {
        pinBtn.classList.remove('is-pinned');
        pinBtn.title = 'Pin to Top';
      }
      otherList.appendChild(wrapper);
    });
  }

  function togglePinTab(targetId, wrapper) {
    chrome.storage.local.get(['unfuglySpPinnedTabs', 'unfuglySpSidebarOrder'], (data) => {
      let pinnedIds = data.unfuglySpPinnedTabs;
      if (!Array.isArray(pinnedIds)) pinnedIds = [...DEFAULT_PINNED_IDS];

      const pinnedList = document.getElementById('unfugly-pinned-list');
      const otherList = document.getElementById('unfugly-other-list');
      if (!pinnedList || !otherList) return;

      const isCurrentlyPinned = pinnedIds.includes(targetId);

      if (isCurrentlyPinned) {
        // Move to unpinned section with detach animation
        pinnedIds = pinnedIds.filter((id) => id !== targetId);
        wrapper.classList.remove('unfugly-anim-attach');
        wrapper.classList.add('unfugly-anim-detach');

        setTimeout(() => {
          wrapper.classList.remove('unfugly-anim-detach');
          // Insert back in natural order strictly using OFFICIAL_PORTAL_ORDER
          const myId = wrapper.dataset.listId || '';
          const myOrderIdx = OFFICIAL_PORTAL_ORDER.indexOf(myId) !== -1
            ? OFFICIAL_PORTAL_ORDER.indexOf(myId)
            : parseInt(wrapper.dataset.originalIndex || '999', 10);

          const siblings = Array.from(otherList.children);
          let inserted = false;
          for (const sib of siblings) {
            const sibId = sib.dataset.listId || '';
            const sibOrderIdx = OFFICIAL_PORTAL_ORDER.indexOf(sibId) !== -1
              ? OFFICIAL_PORTAL_ORDER.indexOf(sibId)
              : parseInt(sib.dataset.originalIndex || '999', 10);
            if (sibOrderIdx > myOrderIdx) {
              otherList.insertBefore(wrapper, sib);
              inserted = true;
              break;
            }
          }
          if (!inserted) otherList.appendChild(wrapper);

          const pinBtn = wrapper.querySelector('.unfugly-pin-toggle-btn');
          if (pinBtn) {
            pinBtn.classList.remove('is-pinned');
            pinBtn.title = 'Pin to Top';
          }
          saveCurrentOrder();
        }, 150);
      } else {
        // Move to pinned section with attach animation
        pinnedIds.push(targetId);
        wrapper.classList.remove('unfugly-anim-detach');
        wrapper.classList.add('unfugly-anim-attach');

        setTimeout(() => {
          pinnedList.appendChild(wrapper);
          const pinBtn = wrapper.querySelector('.unfugly-pin-toggle-btn');
          if (pinBtn) {
            pinBtn.classList.add('is-pinned');
            pinBtn.title = 'Unpin Tab';
          }
          saveCurrentOrder();
          setTimeout(() => wrapper.classList.remove('unfugly-anim-attach'), 350);
        }, 150);
      }
    });
  }

  function saveCurrentOrder() {
    const pinnedList = document.getElementById('unfugly-pinned-list');
    const pinnedWrappers = pinnedList ? Array.from(pinnedList.querySelectorAll('.unfugly-nav-item-wrapper')) : [];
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

      // Check if dragged item switched between pinned and other
      const pinnedList = document.getElementById('unfugly-pinned-list');
      const pinBtn = draggedItem.querySelector('.unfugly-pin-toggle-btn');
      if (pinBtn && pinnedList) {
        if (draggedItem.parentElement === pinnedList) {
          pinBtn.classList.add('is-pinned');
          pinBtn.title = 'Unpin Tab';
        } else {
          pinBtn.classList.remove('is-pinned');
          pinBtn.title = 'Pin to Top';
        }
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
        margin-top: 6px;
        margin-bottom: 6px;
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
