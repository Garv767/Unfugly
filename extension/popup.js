document.addEventListener('DOMContentLoaded', () => {
    const versionBadge = document.getElementById('ext-version');
    if (versionBadge && chrome?.runtime?.getManifest) {
        versionBadge.textContent = `v${chrome.runtime.getManifest().version}`;
    }

    const spEl = document.getElementById('sp-status');
    const acadEl = document.getElementById('acad-status');

    const setStatus = (el, active, text) => {
        if (!el) return;
        el.innerHTML = `<span class="dot ${active ? 'active' : ''}"></span><span style="color:${active ? '#81C784' : '#94a3b8'};">${text}</span>`;
    };

    chrome.storage.local.get(
        ['unfuglySpSession', 'unfuglySpSessionValid', 'unfuglyNetId', 'unfuglyAcadSession', 'unfuglyAcademiaCookieJar'],
        (res) => {
            const spValid = res.unfuglySpSession?.valid === true || res.unfuglySpSessionValid === true;
            const netId = res.unfuglySpSession?.netId || res.unfuglyNetId || '';
            setStatus(spEl, spValid, spValid ? (netId ? netId : 'Active') : 'Not signed in');

            const acadCookies = res.unfuglyAcadSession?.cookies || res.unfuglyAcademiaCookieJar;
            const acadActive = Array.isArray(acadCookies) && acadCookies.length > 0;
            setStatus(acadEl, acadActive, acadActive ? 'Cached' : 'Not synced');
        }
    );

    document.getElementById('open-sp')?.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://sp.srmist.edu.in' });
    });

    document.getElementById('open-academia')?.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://academia.srmist.edu.in' });
    });

    document.getElementById('open-webapp')?.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://unfugly.app' });
    });

    document.getElementById('open-convoy')?.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://convoy.unfugly.app' });
    });

    document.getElementById('open-whatsapp')?.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://chat.whatsapp.com/GlmnZ3g0Zb8IXFTa3tOImT' });
    });
});
