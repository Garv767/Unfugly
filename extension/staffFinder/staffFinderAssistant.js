// staffFinderAssistant.js
// Runs only on https://www.srmist.edu.in/staff-finder/*

(function () {
    /**
     * Waits for an element matching the selector to appear in the DOM.
     * @param {string} selector
     * @param {number} timeout
     * @returns {Promise<HTMLElement>}
     */
    function waitForElement(selector, timeout = 10000) {
        return new Promise((resolve, reject) => {
            const el = document.querySelector(selector);
            if (el) return resolve(el);

            const observer = new MutationObserver(() => {
                const el = document.querySelector(selector);
                if (el) {
                    resolve(el);
                    observer.disconnect();
                }
            });

            observer.observe(document.body || document.documentElement, {
                childList: true,
                subtree: true
            });

            setTimeout(() => {
                observer.disconnect();
                reject(new Error(`[Unfugly] Element ${selector} not found within ${timeout}ms`));
            }, timeout);
        });
    }

    const params = new URLSearchParams(window.location.search);
    const rawFaculty = params.get('unfugly_faculty');
    const faculty = rawFaculty
        ? rawFaculty.replace(/\b(Dr|Mr|Mrs|Ms|Prof)\.\s*/gi, '$1. ').replace(/\s+/g, ' ').trim()
        : null;
    
    if (faculty) {
        console.log(`[Unfugly] Auto-populating staff finder search for: "${faculty}"`);
        
        // Show non-intrusive indicator
        const badge = document.createElement('div');
        badge.id = 'unfugly-staff-finder-indicator';
        badge.style.cssText = `
            position: fixed;
            bottom: 24px;
            right: 24px;
            background: rgba(18, 18, 24, 0.95);
            border: 1px solid rgba(30, 144, 255, 0.4);
            color: #fff;
            padding: 10px 18px;
            border-radius: 12px;
            font-size: 13px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            box-shadow: 0 8px 32px rgba(0,0,0,0.4);
            z-index: 999999;
            display: flex;
            align-items: center;
            gap: 10px;
            animation: fadeIn 0.2s ease-out;
        `;
        badge.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1E90FF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            <span>Unfugly: Auto-searching for <b>${faculty}</b>...</span>
        `;
        document.body.appendChild(badge);

        waitForElement('input[name="faculty"]')
            .then(input => {
                const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                if (nativeInputValueSetter) {
                    nativeInputValueSetter.call(input, faculty);
                } else {
                    input.value = faculty;
                }

                input.focus();
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));

                // Scope strictly to the Staff Finder form so we never submit the WordPress header ?s= search form
                const targetForm = input.closest('form');
                const submitBtn = targetForm
                    ? targetForm.querySelector('button.submit_button[name="submit_button"], button.submit_button, button[type="submit"], input[type="submit"]')
                    : document.querySelector('.submit_bottom_container button.submit_button');

                setTimeout(() => {
                    if (submitBtn) {
                        console.log('[Unfugly] Clicking Staff Finder submit button...');
                        submitBtn.click();
                    } else if (targetForm) {
                        if (typeof targetForm.requestSubmit === 'function') {
                            targetForm.requestSubmit();
                        } else {
                            targetForm.submit();
                        }
                    }
                }, 100);

                setTimeout(() => {
                    badge.style.opacity = '0';
                    badge.style.transition = 'opacity 0.5s ease-out';
                    setTimeout(() => badge.remove(), 500);
                }, 3000);
            })
            .catch(err => {
                console.warn(err.message);
                badge.innerHTML = `<span>Unfugly: Could not auto-search (${err.message})</span>`;
                setTimeout(() => badge.remove(), 4000);
            });
    }
})();
