// floating-nav.js
// Gerencia o navegador flutuante (mobile, apenas na visão diária com >= 2 alvos).

const floatingNav = document.getElementById('floatingNav');
let scrollRafPending = false;

function getAnchors() {
    return document.querySelectorAll('#prioritySection .target, #dailySection .target');
}

function getElementDocumentTop(el) {
    return el.getBoundingClientRect().top + window.scrollY;
}

function isDailyViewVisible() {
    const dailyWorkspace = document.getElementById('dailyWorkspace');
    const dailySection = document.getElementById('dailySection');
    if (!dailyWorkspace || !dailySection) return false;
    return !dailyWorkspace.classList.contains('is-hidden') && !dailySection.classList.contains('is-hidden');
}

function updateArrowButtonsState() {
    const anchors = getAnchors();
    const upButton = floatingNav?.querySelector('.up-btn');
    const downButton = floatingNav?.querySelector('.down-btn');

    if (anchors.length < 2) {
        upButton?.classList.add('disabled');
        downButton?.classList.add('disabled');
        upButton?.setAttribute('aria-disabled', 'true');
        downButton?.setAttribute('aria-disabled', 'true');
        return;
    }

    const anchorPositions = Array.from(anchors).map(getElementDocumentTop);
    const firstAnchorPosition = anchorPositions[0];
    const lastAnchorPosition = anchorPositions[anchorPositions.length - 1];
    const currentPosition = window.scrollY;

    if (currentPosition <= firstAnchorPosition - 90) {
        upButton?.classList.add('disabled');
        upButton?.setAttribute('aria-disabled', 'true');
    } else {
        upButton?.classList.remove('disabled');
        upButton?.removeAttribute('aria-disabled');
    }

    if (currentPosition >= lastAnchorPosition - 90) {
        downButton?.classList.add('disabled');
        downButton?.setAttribute('aria-disabled', 'true');
    } else {
        downButton?.classList.remove('disabled');
        downButton?.removeAttribute('aria-disabled');
    }
}

function toggleVisibility(state) {
    if (!floatingNav) return;

    const isMobileViewport = window.innerWidth < 1024;
    const anchors = getAnchors();
    const hasEnoughAnchors = anchors.length >= 2;
    const shouldBeVisibleBasedOnState = Boolean(
        state?.user &&
        state?.prayerTargets?.length > 0 &&
        isMobileViewport &&
        isDailyViewVisible() &&
        hasEnoughAnchors
    );

    if (!shouldBeVisibleBasedOnState) {
        floatingNav.classList.add('hidden');
        return;
    }

    const buffer = 48;
    const isNearBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - buffer);
    if (isNearBottom) {
        floatingNav.classList.add('hidden');
    } else {
        floatingNav.classList.remove('hidden');
    }

    updateArrowButtonsState();
}

function scrollToNextTarget(direction) {
    const anchors = getAnchors();
    if (anchors.length === 0) return;

    const headerOffset = 80;
    const anchorPositions = Array.from(anchors).map(el => Math.max(0, getElementDocumentTop(el) - headerOffset));
    const currentPosition = window.scrollY;
    let targetPosition = null;

    if (direction === 'down') {
        targetPosition = anchorPositions.find(pos => pos > currentPosition + 8) ?? null;
    } else {
        const previousAnchor = [...anchorPositions].reverse().find(pos => pos < currentPosition - 8);
        if (previousAnchor !== undefined) {
            targetPosition = previousAnchor;
        }
    }

    if (targetPosition !== null) {
        window.scrollTo({ top: targetPosition, behavior: 'smooth' });
    }
}

function setupClickListeners() {
    if (!floatingNav) return;

    floatingNav.addEventListener('click', (event) => {
        const clickedElement = event.target.closest('.nav-btn');
        if (!clickedElement) return;

        event.preventDefault();
        if (clickedElement.classList.contains('disabled')) return;

        const action = clickedElement.dataset.action;
        const href = clickedElement.getAttribute('href');

        if (action === 'scroll-up' || action === 'scroll-down') {
            scrollToNextTarget(action === 'scroll-up' ? 'up' : 'down');
            return;
        }

        if (href) {
            const targetId = href.substring(1);
            if (targetId === 'top') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            const targetElement = document.getElementById(targetId);
            if (targetElement) {
                targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    });
}

function scheduleToggle(state) {
    if (scrollRafPending) return;
    scrollRafPending = true;
    window.requestAnimationFrame(() => {
        scrollRafPending = false;
        toggleVisibility(state);
    });
}

export function initializeFloatingNav(state) {
    if (!floatingNav) return;
    setupClickListeners();
    window.addEventListener('scroll', () => scheduleToggle(state), { passive: true });
    window.addEventListener('resize', () => scheduleToggle(state), { passive: true });
    toggleVisibility(state);
}

export function updateFloatingNavVisibility(state) {
    toggleVisibility(state);
}
