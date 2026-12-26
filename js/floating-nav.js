// floating-nav.js
// Responsabilidade: Gerenciar a barra flutuante de atalhos de rolagem
// na tela inicial quando houver alvos visíveis.

const floatingNav = document.getElementById('floatingNav');

function getAnchors() {
    return document.querySelectorAll('#prioritySection .target, #dailySection .target');
}

function isDailySectionVisible() {
    const daily = document.getElementById('dailySection');
    return Boolean(daily && daily.style.display !== 'none');
}

function updateArrowButtonsState() {
    const anchors = getAnchors();
    const upButton = document.querySelector('.up-btn');
    const downButton = document.querySelector('.down-btn');

    if (anchors.length < 2) {
        upButton?.classList.add('disabled');
        downButton?.classList.add('disabled');
        return;
    }

    const anchorPositions = Array.from(anchors).map(el => el.offsetTop);
    const firstAnchorPosition = anchorPositions[0];
    const lastAnchorPosition = anchorPositions[anchorPositions.length - 1];
    const currentPosition = window.scrollY;

    if (currentPosition <= firstAnchorPosition - 10) {
        upButton?.classList.add('disabled');
    } else {
        upButton?.classList.remove('disabled');
    }

    if (currentPosition >= lastAnchorPosition - 10) {
        downButton?.classList.add('disabled');
    } else {
        downButton?.classList.remove('disabled');
    }
}

function toggleVisibility(state) {
    if (!floatingNav) return;

    const shouldBeVisible = Boolean(
        state.user &&
        state.prayerTargets &&
        state.prayerTargets.length > 0 &&
        isDailySectionVisible()
    );

    if (!shouldBeVisible) {
        floatingNav.classList.add('hidden');
        return;
    }

    const buffer = 48;
    const isNearBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - buffer);
    const isScrollable = document.documentElement.scrollHeight > window.innerHeight + 120;

    if (!isScrollable || isNearBottom) {
        floatingNav.classList.add('hidden');
    } else {
        floatingNav.classList.remove('hidden');
    }

    updateArrowButtonsState();
}

function scrollToNextTarget(direction) {
    const anchors = getAnchors();
    if (anchors.length === 0) return;

    const anchorPositions = Array.from(anchors).map(el => el.offsetTop);
    const currentPosition = window.scrollY;

    let targetPosition = null;
    if (direction === 'down') {
        targetPosition = anchorPositions.find(pos => pos > currentPosition + 4) ?? null;
    } else {
        const previousAnchor = [...anchorPositions].reverse().find(pos => pos < currentPosition - 4);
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

export function initializeFloatingNav(state) {
    if (!floatingNav) return;
    setupClickListeners();
    window.addEventListener('scroll', () => toggleVisibility(state), { passive: true });
    window.addEventListener('resize', () => toggleVisibility(state), { passive: true });
    toggleVisibility(state);
}

export function updateFloatingNavVisibility(state) {
    toggleVisibility(state);
}
