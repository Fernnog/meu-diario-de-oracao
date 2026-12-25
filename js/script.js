// script.js — Orquestrador Principal da Aplicação

import * as Auth from './auth.js';
import * as Service from './firestore-service.js';
import * as UI from './ui.js';
import { initializeFloatingNav, updateFloatingNavVisibility } from './floating-nav.js';
import { formatDateForDisplay, formatDateToISO, generateAndDownloadPdf } from './utils.js';
import * as GoogleDriveService from './google-drive-service.js';

const ALLOWED_PANELS = ['dailySection', 'appContent', 'mainPanel', 'archivedPanel', 'resolvedPanel'];

function setupAutoGrowTextarea(selector) {
    document.body.addEventListener('input', (event) => {
        if (event.target.matches(selector)) {
            const textarea = event.target;
            textarea.style.height = 'auto';
            textarea.style.overflowY = 'hidden';
            textarea.style.height = `${textarea.scrollHeight}px`;
            if (textarea.scrollHeight > textarea.clientHeight) {
                textarea.style.overflowY = 'auto';
            }
        }
    });
}

function getInitialState() {
    return {
        user: null,
        prayerTargets: [],
        archivedTargets: [],
        resolvedTargets: [],
        perseveranceData: { consecutiveDays: 0, recordDays: 0, lastInteractionDate: null },
        weeklyPrayerData: { weekId: null, interactions: {} },
        dailyTargets: { pending: [], completed: [], targetIds: [] },
        pagination: {
            mainPanel: { currentPage: 1, targetsPerPage: 10 },
            archivedPanel: { currentPage: 1, targetsPerPage: 10 },
            resolvedPanel: { currentPage: 1, targetsPerPage: 10 }
        },
        filters: {
            mainPanel: { searchTerm: '', showDeadlineOnly: false, showExpiredOnly: false, activeCategory: null },
            archivedPanel: { searchTerm: '' },
            resolvedPanel: { searchTerm: '' },
            dailyPanel: { searchTerm: '', activeCategory: null },
            manualModal: { searchTerm: '', activeCategory: null }
        },
        completionPopupShownToday: false,
        isDriveEnabled: false
    };
}

let state = getInitialState();

function getISODateString(date) {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function setDefaultNewTargetDate() {
    const dateInput = document.getElementById('date');
    if (dateInput && !dateInput.value) {
        dateInput.value = formatDateToISO(new Date());
    }
}

function checkSearchTermMatch(target, searchTerm) {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return Boolean(
        (target.title && target.title.toLowerCase().includes(term)) ||
        (target.details && target.details.toLowerCase().includes(term)) ||
        (target.category && target.category.toLowerCase().includes(term)) ||
        (target.observations && target.observations.some(obs =>
            (obs.text && obs.text.toLowerCase().includes(term)) ||
            (obs.subTargetTitle && obs.subTargetTitle.toLowerCase().includes(term))
        ))
    );
}

function hideSplashScreen() {
    const splash = document.getElementById('splashScreen');
    if (splash) {
        splash.classList.add('hidden');
    }
}

function refreshCategoryFilterPills() {
    const activeCategories = [...new Set(state.prayerTargets.map(t => t.category).filter(Boolean))];
    if (state.filters.mainPanel.activeCategory && !activeCategories.includes(state.filters.mainPanel.activeCategory)) {
        state.filters.mainPanel.activeCategory = null;
    }
    UI.renderCategoryFilters('mainCategoryFilters', activeCategories, state.filters.mainPanel.activeCategory);

    const allDailyTargets = [...state.dailyTargets.pending, ...state.dailyTargets.completed];
    const dailyCategories = [...new Set(allDailyTargets.map(t => t.category).filter(Boolean))];
    if (state.filters.dailyPanel.activeCategory && !dailyCategories.includes(state.filters.dailyPanel.activeCategory)) {
        state.filters.dailyPanel.activeCategory = null;
    }
    UI.renderCategoryFilters('dailyCategoryFilters', dailyCategories, state.filters.dailyPanel.activeCategory);
}

function removeTargetFromDailyLists(targetId) {
    state.dailyTargets.pending = state.dailyTargets.pending.filter(t => t.id !== targetId);
    state.dailyTargets.completed = state.dailyTargets.completed.filter(t => (t.id || t.targetId) !== targetId);
    state.dailyTargets.targetIds = state.dailyTargets.targetIds.filter(id => id !== targetId);
}

function resetFilterDOMInputs() {
    ['searchDaily', 'searchMain', 'searchArchived', 'searchResolved'].forEach(id => {
        const input = document.getElementById(id);
        if (input) {
            input.value = '';
            const clearBtn = input.closest('.search-input-wrapper')?.querySelector('.clear-search-btn');
            if (clearBtn) clearBtn.style.display = 'none';
        }
    });
    ['showDeadlineOnly', 'showExpiredOnlyMain'].forEach(id => {
        const checkbox = document.getElementById(id);
        if (checkbox) checkbox.checked = false;
    });
}

// --- Google Drive Sync ---
const syncDebounceTimers = new Map();

const findTargetInState = (targetId) => {
    let target = state.prayerTargets.find(t => t.id === targetId);
    if (target) return { target, isArchived: false, panelId: 'mainPanel' };
    target = state.archivedTargets.find(t => t.id === targetId);
    if (target) return { target, isArchived: true, panelId: 'archivedPanel' };
    target = state.resolvedTargets.find(t => t.id === targetId);
    if (target) return { target, isArchived: true, panelId: 'resolvedPanel' };
    return { target: null, isArchived: null, panelId: null };
};

async function syncTarget(targetId) {
    if (!state.isDriveEnabled) return;

    const { target, isArchived, panelId } = findTargetInState(targetId);
    if (!target) return;

    try {
        target.driveStatus = 'syncing';
        delete target.driveErrorMessage;
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender();
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);

        const result = await GoogleDriveService.backupTargetToDrive(target, target.googleDocId);
        if (result.success && result.docId !== target.googleDocId) {
            await Service.updateTargetField(state.user.uid, targetId, isArchived, { googleDocId: result.docId });
            target.googleDocId = result.docId;
        }
        target.driveStatus = 'synced';
    } catch (error) {
        console.error(`[Sync] Erro ao sincronizar '${target.title}':`, error);
        target.driveStatus = 'error';
        target.driveErrorMessage = error?.message || 'Erro desconhecido';
        UI.showToast(`Erro ao sincronizar "${target.title}" com o Drive.`, 'error');
    } finally {
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender();
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    }
}

function requestSync(targetId) {
    if (!state.isDriveEnabled) return;
    if (syncDebounceTimers.has(targetId)) {
        clearTimeout(syncDebounceTimers.get(targetId));
    }
    const timer = setTimeout(() => {
        syncTarget(targetId);
        syncDebounceTimers.delete(targetId);
    }, 2000);
    syncDebounceTimers.set(targetId, timer);
}

async function handleForceSync() {
    if (!state.user) return;
    if (!state.isDriveEnabled) {
        UI.showToast('Conecte-se ao Google Drive para sincronizar.', 'info');
        return;
    }

    if (!confirm('Deseja sincronizar todos os alvos com o Google Drive agora?')) return;

    const forceSyncButton = document.getElementById('forceDriveSyncButton');
    if (forceSyncButton) forceSyncButton.disabled = true;

    UI.updateDriveStatusUI('syncing', 'Iniciando sincronização...');
    UI.showToast('Iniciando sincronização com o Drive...', 'info');

    const allTargetsToSync = [...state.prayerTargets, ...state.archivedTargets, ...state.resolvedTargets];
    allTargetsToSync.forEach(t => {
        t.driveStatus = 'pending';
        delete t.driveErrorMessage;
    });

    applyFiltersAndRender('mainPanel');
    applyFiltersAndRender('archivedPanel');
    applyFiltersAndRender('resolvedPanel');
    applyDailyFiltersAndRender();
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);

    let hasErrors = false;
    try {
        for (let i = 0; i < allTargetsToSync.length; i++) {
            const target = allTargetsToSync[i];
            UI.updateDriveStatusUI('syncing', `Sincronizando ${i + 1} de ${allTargetsToSync.length}...`);
            await new Promise(resolve => setTimeout(resolve, 200));
            await syncTarget(target.id);
            if (target.driveStatus === 'error') hasErrors = true;
        }
        UI.showToast(
            hasErrors ? 'Sincronização concluída com alguns erros.' : 'Sincronização concluída com sucesso!',
            hasErrors ? 'error' : 'success'
        );
    } catch (error) {
        console.error('Erro inesperado durante sincronização em massa:', error);
        UI.showToast('Erro inesperado durante a sincronização.', 'error');
        hasErrors = true;
    } finally {
        UI.updateDriveStatusUI(hasErrors ? 'error' : 'connected', hasErrors ? 'Falha em itens' : 'Drive sincronizado');
        if (forceSyncButton) forceSyncButton.disabled = false;
    }
}

function checkAndCollapsePriorityPanel() {
    if (!state.user || !state.prayerTargets.length) {
        UI.updatePriorityPanelState(false);
        return;
    }
    const priorityTargets = state.prayerTargets.filter(t => t.isPriority);
    if (priorityTargets.length === 0) {
        UI.updatePriorityPanelState(false);
        return;
    }
    const completedTargetIds = new Set(state.dailyTargets.completed.map(t => t.id || t.targetId));
    const allPrioritiesCompleted = priorityTargets.every(pTarget => completedTargetIds.has(pTarget.id));
    UI.updatePriorityPanelState(allPrioritiesCompleted);
}

// --- Filtros e Renderização ---
function applyDailyFiltersAndRender(allowPopupCheck = false) {
    const { searchTerm, activeCategory } = state.filters.dailyPanel;
    const filterFn = (target) => {
        if (activeCategory && target.category !== activeCategory) return false;
        return checkSearchTermMatch(target, searchTerm);
    };

    const filteredPending = state.dailyTargets.pending.filter(filterFn);
    const filteredCompleted = state.dailyTargets.completed.filter(filterFn);

    const canShowPopup = Boolean(
        allowPopupCheck &&
        !state.completionPopupShownToday &&
        !searchTerm &&
        !activeCategory &&
        state.dailyTargets.pending.length === 0 &&
        state.dailyTargets.completed.length > 0
    );

    UI.renderDailyTargets(filteredPending, filteredCompleted, state.dailyTargets, {
        allowCompletionPopup: canShowPopup
    });

    if (canShowPopup) {
        state.completionPopupShownToday = true;
    }

    updateFloatingNavVisibility(state);
}

function applyFiltersAndRender(panelId) {
    if (!panelId || !state.pagination[panelId] || !state.filters[panelId]) return;

    const panelState = state.pagination[panelId];
    const panelFilters = state.filters[panelId];
    let sourceData = [];

    if (panelId === 'mainPanel') sourceData = state.prayerTargets;
    if (panelId === 'archivedPanel') sourceData = state.archivedTargets;
    if (panelId === 'resolvedPanel') sourceData = state.resolvedTargets;

    const filteredData = sourceData.filter(target => {
        if (!checkSearchTermMatch(target, panelFilters.searchTerm)) return false;

        if (panelId === 'mainPanel') {
            if (panelFilters.activeCategory && target.category !== panelFilters.activeCategory) return false;

            const now = new Date();
            const todayLocalStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            if (panelFilters.showDeadlineOnly && !target.hasDeadline) return false;
            if (panelFilters.showExpiredOnly) {
                if (!target.hasDeadline || !target.deadlineDate) return false;
                const deadlineLocal = new Date(
                    target.deadlineDate.getUTCFullYear(),
                    target.deadlineDate.getUTCMonth(),
                    target.deadlineDate.getUTCDate()
                );
                if (deadlineLocal.getTime() >= todayLocalStart.getTime()) return false;
            }
        }
        return true;
    });

    const { currentPage, targetsPerPage } = panelState;
    const totalPages = Math.max(1, Math.ceil(filteredData.length / targetsPerPage));
    if (currentPage > totalPages) {
        panelState.currentPage = totalPages;
    }
    const startIndex = (panelState.currentPage - 1) * targetsPerPage;
    const paginatedData = filteredData.slice(startIndex, startIndex + targetsPerPage);

    switch (panelId) {
        case 'mainPanel':
            UI.renderTargets(paginatedData, filteredData.length, panelState.currentPage, targetsPerPage, state.dailyTargets);
            break;
        case 'archivedPanel':
            UI.renderArchivedTargets(paginatedData, filteredData.length, panelState.currentPage, targetsPerPage, state.dailyTargets);
            break;
        case 'resolvedPanel':
            UI.renderResolvedTargets(paginatedData, filteredData.length, panelState.currentPage, targetsPerPage, state.dailyTargets);
            break;
    }
}

function updateManualModalResults() {
    const dailyTargetIds = new Set(state.dailyTargets.targetIds || []);
    const availableTargets = state.prayerTargets.filter(target => !dailyTargetIds.has(target.id));
    const categories = [...new Set(availableTargets.map(t => t.category).filter(Boolean))];
    const { searchTerm, activeCategory } = state.filters.manualModal;

    if (searchTerm.trim() === '' && !activeCategory) {
        const suggestedTargets = [...availableTargets]
            .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
            .slice(0, 5);
        UI.renderManualSearchResults([], '', suggestedTargets, categories, null);
        return;
    }

    const filtered = availableTargets.filter(t => {
        if (activeCategory && t.category !== activeCategory) return false;
        return checkSearchTermMatch(t, searchTerm);
    });
    UI.renderManualSearchResults(filtered, searchTerm, [], categories, activeCategory);
}

// --- Carga Inicial & Logout ---
async function loadDataForUser(user) {
    try {
        const [prayerData, archivedData, perseveranceData, weeklyData] = await Promise.all([
            Service.fetchPrayerTargets(user.uid),
            Service.fetchArchivedTargets(user.uid),
            Service.loadPerseveranceData(user.uid),
            Service.loadWeeklyPrayerData(user.uid)
        ]);

        if (perseveranceData.lastInteractionDate) {
            const today = new Date();
            const yesterday = new Date();
            yesterday.setUTCDate(today.getUTCDate() - 1);
            const todayStr = getISODateString(today);
            const yesterdayStr = getISODateString(yesterday);
            const lastDateStr = getISODateString(perseveranceData.lastInteractionDate);

            if (lastDateStr !== todayStr && lastDateStr !== yesterdayStr) {
                await Service.resetConsecutiveDays(user.uid);
                perseveranceData.consecutiveDays = 0;
                UI.showToast('Sua sequência foi reiniciada por inatividade.', 'info');
            }
        }

        const initialDriveStatus = state.isDriveEnabled ? 'pending' : null;
        state.user = user;
        state.prayerTargets = prayerData.map(t => ({ ...t, driveStatus: initialDriveStatus }));
        const allArchived = archivedData.map(t => ({ ...t, driveStatus: initialDriveStatus }));
        state.archivedTargets = allArchived.filter(t => !t.resolved);
        state.resolvedTargets = allArchived.filter(t => t.resolved);

        state.perseveranceData = perseveranceData;
        state.weeklyPrayerData = weeklyData;
        state.dailyTargets = await Service.loadDailyTargets(user.uid, state.prayerTargets);
        state.completionPopupShownToday = state.dailyTargets.pending.length === 0 && state.dailyTargets.completed.length > 0;

        refreshCategoryFilterPills();

        const params = new URLSearchParams(window.location.search);
        const requestedPanel = params.get('panel');
        const initialPanel = ALLOWED_PANELS.includes(requestedPanel) ? requestedPanel : 'dailySection';

        applyFiltersAndRender('mainPanel');
        applyFiltersAndRender('archivedPanel');
        applyFiltersAndRender('resolvedPanel');
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        UI.showPanel(initialPanel);
        applyDailyFiltersAndRender(false);
        UI.updatePerseveranceUI(state.perseveranceData);
        UI.updateWeeklyChart(state.weeklyPrayerData);
        setDefaultNewTargetDate();

        if (state.isDriveEnabled) {
            UI.updateDriveStatusUI('connected');
        } else {
            UI.updateDriveStatusUI('disconnected');
        }

        const now = new Date();
        const todayLocalStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const expiredTargets = state.prayerTargets.filter(target => {
            if (!target.hasDeadline || !target.deadlineDate) return false;
            const deadlineLocal = new Date(
                target.deadlineDate.getUTCFullYear(),
                target.deadlineDate.getUTCMonth(),
                target.deadlineDate.getUTCDate()
            );
            return deadlineLocal.getTime() < todayLocalStart.getTime();
        });
        if (expiredTargets.length > 0) {
            UI.showExpiredTargetsToast(expiredTargets);
        }

        checkAndCollapsePriorityPanel();
        updateFloatingNavVisibility(state);
    } catch (error) {
        console.error('[App] Erro crítico ao carregar dados:', error);
        UI.showToast('Ocorreu um erro ao carregar seus dados.', 'error');
        handleLogoutState();
    } finally {
        hideSplashScreen();
    }
}

function handleLogoutState() {
    state = getInitialState();
    resetFilterDOMInputs();
    UI.renderTargets([], 0, 1, 10, state.dailyTargets);
    UI.renderArchivedTargets([], 0, 1, 10, state.dailyTargets);
    UI.renderResolvedTargets([], 0, 1, 10, state.dailyTargets);
    UI.renderDailyTargets([], [], state.dailyTargets);
    UI.renderPriorityTargets([], state.dailyTargets);
    UI.resetPerseveranceUI();
    UI.resetWeeklyChart();
    UI.showPanel('authSection');
    UI.updateDriveStatusUI('hidden');
    updateFloatingNavVisibility(state);
}

// --- Ações Principais ---
async function handleAddNewTarget(event) {
    event.preventDefault();
    if (!state.user) return UI.showToast('Você precisa estar logado.', 'error');

    const title = document.getElementById('title').value.trim();
    if (!title) return UI.showToast('O título é obrigatório.', 'error');

    const hasDeadline = document.getElementById('hasDeadline').checked;
    const deadlineValue = document.getElementById('deadlineDate').value;
    if (hasDeadline && !deadlineValue) return UI.showToast('Selecione uma data limite.', 'error');

    const dateValue = document.getElementById('date').value || formatDateToISO(new Date());
    const newTargetData = {
        title,
        details: document.getElementById('details').value.trim(),
        date: new Date(dateValue + 'T12:00:00Z'),
        hasDeadline,
        deadlineDate: hasDeadline ? new Date(deadlineValue + 'T12:00:00Z') : null,
        category: document.getElementById('categorySelect').value,
        observations: [],
        resolved: false,
        isPriority: document.getElementById('isPriority').checked,
        googleDocId: null
    };

    try {
        const newId = await Service.addNewPrayerTarget(state.user.uid, newTargetData);
        const createdTarget = {
            ...newTargetData,
            id: newId,
            driveStatus: state.isDriveEnabled ? 'pending' : null
        };

        state.prayerTargets.unshift(createdTarget);
        state.prayerTargets.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));

        document.getElementById('prayerForm').reset();
        document.getElementById('deadlineContainer').classList.add('is-hidden');
        setDefaultNewTargetDate();

        refreshCategoryFilterPills();
        state.pagination.mainPanel.currentPage = 1;
        applyFiltersAndRender('mainPanel');
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        checkAndCollapsePriorityPanel();
        UI.showPanel('mainPanel');
        updateFloatingNavVisibility(state);
        UI.showToast('Alvo adicionado com sucesso!', 'success');

        if (state.isDriveEnabled && newId) {
            syncTarget(newId);
        }
    } catch (error) {
        console.error('Erro ao adicionar novo alvo:', error);
        UI.showToast('Falha ao adicionar alvo: ' + error.message, 'error');
    }
}

async function handlePray(targetId) {
    const targetToPray = state.prayerTargets.find(t => t.id === targetId);
    if (!targetToPray || state.dailyTargets.completed.some(t => t.id === targetId)) return;

    const targetIndex = state.dailyTargets.pending.findIndex(t => t.id === targetId);
    if (targetIndex > -1) {
        const [movedTarget] = state.dailyTargets.pending.splice(targetIndex, 1);
        state.dailyTargets.completed.push(movedTarget);
    } else {
        state.dailyTargets.completed.push(targetToPray);
    }

    const targetEls = document.querySelectorAll(`[data-target-id="${targetId}"]`);
    let willAnimate = false;
    targetEls.forEach(el => {
        if (!el.classList.contains('completed-target')) {
            el.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
            el.classList.add('collapsing-state');
            willAnimate = true;
        }
    });

    if (willAnimate) {
        await new Promise(resolve => setTimeout(resolve, 350));
    }

    applyDailyFiltersAndRender(true);
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    checkAndCollapsePriorityPanel();
    UI.showToast(`Oração por "${targetToPray.title}" registrada!`, 'success');

    try {
        await Service.updateDailyTargetStatus(state.user.uid, targetId, true);
        const { isNewRecord } = await Service.recordUserInteraction(state.user.uid, state.perseveranceData, state.weeklyPrayerData);
        const [perseveranceData, weeklyData] = await Promise.all([
            Service.loadPerseveranceData(state.user.uid),
            Service.loadWeeklyPrayerData(state.user.uid)
        ]);
        state.perseveranceData = perseveranceData;
        state.weeklyPrayerData = weeklyData;
        UI.updatePerseveranceUI(state.perseveranceData, isNewRecord);
        UI.updateWeeklyChart(state.weeklyPrayerData);

        if (targetToPray.isPriority) {
            const priorityTargets = state.prayerTargets.filter(t => t.isPriority);
            const allPriorityPrayed = priorityTargets.length > 0 && priorityTargets.every(p =>
                state.dailyTargets.completed.some(c => c.id === p.id)
            );
            if (allPriorityPrayed) {
                setTimeout(() => {
                    UI.showToast('Todos os alvos prioritários de hoje foram orados!', 'info');
                }, 400);
            }
        }
    } catch (error) {
        console.error("Erro ao processar 'Orei!':", error);
        UI.showToast('Erro ao registrar oração. Desfazendo.', 'error');
        const completedIndex = state.dailyTargets.completed.findIndex(t => t.id === targetId);
        if (completedIndex > -1) {
            const [revertedTarget] = state.dailyTargets.completed.splice(completedIndex, 1);
            if (state.dailyTargets.targetIds.includes(targetId)) {
                state.dailyTargets.pending.unshift(revertedTarget);
            }
        }
        applyDailyFiltersAndRender(false);
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        checkAndCollapsePriorityPanel();
    }
}

async function handleResolveTarget(target) {
    if (!confirm('Marcar este alvo como respondido?')) return;
    const index = state.prayerTargets.findIndex(t => t.id === target.id);
    if (index === -1) return;

    const prevDailySnapshot = {
        pending: [...state.dailyTargets.pending],
        completed: [...state.dailyTargets.completed],
        targetIds: [...state.dailyTargets.targetIds]
    };

    const [targetToResolve] = state.prayerTargets.splice(index, 1);
    targetToResolve.resolved = true;
    targetToResolve.resolutionDate = new Date();
    state.resolvedTargets.unshift(targetToResolve);
    removeTargetFromDailyLists(target.id);

    refreshCategoryFilterPills();
    applyFiltersAndRender('mainPanel');
    applyFiltersAndRender('resolvedPanel');
    applyDailyFiltersAndRender(false);
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    checkAndCollapsePriorityPanel();

    try {
        await Service.markAsResolved(state.user.uid, targetToResolve);
        UI.showToast('Alvo marcado como respondido!', 'success');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Erro ao salvar a alteração. A ação será desfeita.', 'error');
        state.resolvedTargets.shift();
        state.prayerTargets.splice(index, 0, targetToResolve);
        state.dailyTargets = prevDailySnapshot;
        refreshCategoryFilterPills();
        applyFiltersAndRender('mainPanel');
        applyFiltersAndRender('resolvedPanel');
        applyDailyFiltersAndRender(false);
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        checkAndCollapsePriorityPanel();
    }
}

async function handleArchiveTarget(target) {
    if (!confirm('Arquivar este alvo?')) return;
    const index = state.prayerTargets.findIndex(t => t.id === target.id);
    if (index === -1) return;

    const prevDailySnapshot = {
        pending: [...state.dailyTargets.pending],
        completed: [...state.dailyTargets.completed],
        targetIds: [...state.dailyTargets.targetIds]
    };

    const [targetToArchive] = state.prayerTargets.splice(index, 1);
    targetToArchive.archived = true;
    targetToArchive.archivedDate = new Date();
    state.archivedTargets.unshift(targetToArchive);
    removeTargetFromDailyLists(target.id);

    refreshCategoryFilterPills();
    applyFiltersAndRender('mainPanel');
    applyFiltersAndRender('archivedPanel');
    applyDailyFiltersAndRender(false);
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    checkAndCollapsePriorityPanel();

    try {
        await Service.archiveTarget(state.user.uid, targetToArchive);
        UI.showToast('Alvo arquivado.', 'info');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Erro ao salvar a alteração. A ação será desfeita.', 'error');
        state.archivedTargets.shift();
        state.prayerTargets.splice(index, 0, targetToArchive);
        state.dailyTargets = prevDailySnapshot;
        refreshCategoryFilterPills();
        applyFiltersAndRender('mainPanel');
        applyFiltersAndRender('archivedPanel');
        applyDailyFiltersAndRender(false);
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        checkAndCollapsePriorityPanel();
    }
}

async function handleDeleteArchivedTarget(targetId) {
    if (!confirm('EXCLUIR PERMANENTEMENTE? Esta ação não pode ser desfeita.')) return;
    const index = state.archivedTargets.findIndex(t => t.id === targetId);
    if (index === -1) return;

    const [deletedTarget] = state.archivedTargets.splice(index, 1);
    applyFiltersAndRender('archivedPanel');

    try {
        await Service.deleteArchivedTarget(state.user.uid, targetId);
        UI.showToast('Alvo excluído permanentemente.', 'info');
    } catch (error) {
        UI.showToast('Erro ao excluir. O item será restaurado.', 'error');
        state.archivedTargets.splice(index, 0, deletedTarget);
        applyFiltersAndRender('archivedPanel');
    }
}

async function handleAddObservation(target, isArchived, panelId, targetCard) {
    if (!targetCard) return;
    const text = targetCard.querySelector('.obs-text-input')?.value.trim() || '';
    const dateStr = targetCard.querySelector('.obs-date-input')?.value || '';
    if (!text || !dateStr) return UI.showToast('Preencha o texto e a data.', 'error');

    const newObservation = { text, date: new Date(dateStr + 'T12:00:00Z'), isSubTarget: false };
    if (!target.observations) target.observations = [];
    target.observations.push(newObservation);

    UI.toggleAddObservationForm(target.id, targetCard);
    applyFiltersAndRender(panelId);
    applyDailyFiltersAndRender(false);
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);

    try {
        await Service.addObservationToTarget(state.user.uid, target.id, isArchived, newObservation);
        UI.showToast('Observação adicionada.', 'success');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Falha ao salvar. A alteração será desfeita.', 'error');
        target.observations.pop();
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender(false);
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    }
}

async function handleSaveCategory(target, isArchived, panelId, targetCard) {
    if (!targetCard) return;
    const newCategory = targetCard.querySelector('.cat-select-input')?.value || '';
    const oldCategory = target.category;

    target.category = newCategory;
    UI.toggleEditCategoryForm(target.id, '', targetCard);
    refreshCategoryFilterPills();
    applyFiltersAndRender(panelId);
    applyDailyFiltersAndRender(false);
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);

    try {
        await Service.updateTargetField(state.user.uid, target.id, isArchived, { category: newCategory });
        UI.showToast('Categoria atualizada.', 'success');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Falha ao salvar. A alteração foi desfeita.', 'error');
        target.category = oldCategory;
        refreshCategoryFilterPills();
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender(false);
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    }
}

async function handleTogglePriority(target) {
    const newStatus = !target.isPriority;
    const oldStatus = target.isPriority;

    target.isPriority = newStatus;
    applyFiltersAndRender('mainPanel');
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    checkAndCollapsePriorityPanel();

    try {
        await Service.updateTargetField(state.user.uid, target.id, false, { isPriority: newStatus });
        UI.showToast(newStatus ? 'Alvo marcado como prioritário.' : 'Alvo removido dos prioritários.', 'info');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Erro ao salvar. A alteração foi desfeita.', 'error');
        target.isPriority = oldStatus;
        applyFiltersAndRender('mainPanel');
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        checkAndCollapsePriorityPanel();
    }
}

// --- Ponto de Entrada ---
document.addEventListener('DOMContentLoaded', () => {
    UI.initThemeToggle('btnThemeToggle');
    UI.setupClearableSearchInputs();
    setDefaultNewTargetDate();

    Auth.initializeAuth(async (user) => {
        if (user) {
            UI.updateAuthUI(user);
            await loadDataForUser(user);
        } else {
            UI.updateAuthUI(null);
            handleLogoutState();
            hideSplashScreen();
        }
    });

    // Login acessível (<form> único submit, sem listener click duplicado)
    document.getElementById('loginIconWrapper')?.addEventListener('click', () => {
        document.getElementById('loginIconWrapper')?.classList.add('is-hidden');
        const form = document.getElementById('emailAuthContainer');
        form?.classList.remove('is-hidden');
        document.getElementById('loginEmail')?.focus();
    });

    document.getElementById('emailAuthContainer')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value.trim();
        if (!email || !password) return UI.showToast('Preencha e-mail e senha.', 'error');

        try {
            await Auth.signInWithEmailAndPassword(email, password);
            const passInput = document.getElementById('loginPassword');
            if (passInput) passInput.value = '';
        } catch (error) {
            UI.showToast('Credenciais inválidas.', 'error');
        }
    });

    // Conexão Google Drive (com guarda de autenticação)
    document.getElementById('btnConnectDrive')?.addEventListener('click', async () => {
        if (!state.user) return UI.showToast('Faça login antes de conectar ao Drive.', 'info');
        try {
            UI.updateDriveStatusUI('syncing', 'Conectando...');
            await GoogleDriveService.authorizeDrive();
            state.isDriveEnabled = true;
            UI.updateDriveStatusUI('connected');
            UI.showToast('Drive conectado com sucesso!', 'success');
            handleForceSync();
        } catch (error) {
            console.error('Erro no GIS:', error);
            UI.updateDriveStatusUI('disconnected');
            UI.showToast(error?.message || 'Erro ao conectar com o Drive.', 'error');
        }
    });

    // Formulário novo alvo
    document.getElementById('prayerForm')?.addEventListener('submit', handleAddNewTarget);
    document.getElementById('hasDeadline')?.addEventListener('change', e => {
        document.getElementById('deadlineContainer')?.classList.toggle('is-hidden', !e.target.checked);
    });

    // Ações diárias
    document.getElementById('refreshDaily')?.addEventListener('click', async () => {
        if (!state.user) return;
        if (!confirm('Deseja gerar uma nova lista de alvos para hoje? A lista atual será substituída.')) return;
        try {
            await Service.forceGenerateDailyTargets(state.user.uid, state.prayerTargets);
            state.dailyTargets = await Service.loadDailyTargets(state.user.uid, state.prayerTargets);
            state.completionPopupShownToday = false;
            refreshCategoryFilterPills();
            applyDailyFiltersAndRender(false);
            UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
            checkAndCollapsePriorityPanel();
            UI.showToast('Nova lista gerada!', 'success');
        } catch (error) {
            UI.showToast('Erro ao renovar a lista do dia.', 'error');
        }
    });

    document.getElementById('copyDaily')?.addEventListener('click', async () => {
        const pending = state.dailyTargets.pending;
        if (!pending || pending.length === 0) {
            UI.showToast('Não há alvos pendentes para copiar.', 'info');
            return;
        }
        const text = pending.map(t => `- ${t.title}`).join('\n');
        try {
            await navigator.clipboard.writeText(text);
            UI.showToast('Alvos pendentes copiados!', 'success');
        } catch (error) {
            UI.showToast('Não foi possível copiar automaticamente.', 'error');
        }
    });

    document.getElementById('viewDaily')?.addEventListener('click', () => {
        const allTargets = [...state.dailyTargets.pending, ...state.dailyTargets.completed];
        const html = UI.generateViewHTML(allTargets, 'Alvos do Dia');
        const newWindow = window.open();
        if (!newWindow) {
            UI.showToast('Pop-up bloqueado pelo navegador. Permita pop-ups para visualizar.', 'error');
            return;
        }
        newWindow.document.write(html);
        newWindow.document.close();
    });

    document.getElementById('searchDaily')?.addEventListener('input', e => {
        state.filters.dailyPanel.searchTerm = e.target.value;
        applyDailyFiltersAndRender(false);
    });

    // Modal Manual (Bottom Sheet mobile)
    document.getElementById('addManualTargetButton')?.addEventListener('click', () => {
        state.filters.manualModal = { searchTerm: '', activeCategory: null };
        updateManualModalResults();
        UI.toggleManualTargetModal(true);
    });

    document.getElementById('closeManualTargetModal')?.addEventListener('click', () => UI.toggleManualTargetModal(false));

    document.getElementById('manualTargetModal')?.addEventListener('click', (event) => {
        if (event.target.id === 'manualTargetModal') {
            UI.toggleManualTargetModal(false);
        }
    });

    document.getElementById('completionPopup')?.addEventListener('click', (event) => {
        if (event.target.id === 'completionPopup') {
            document.getElementById('completionPopup')?.classList.add('is-hidden');
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        const manualModal = document.getElementById('manualTargetModal');
        if (manualModal && !manualModal.classList.contains('is-hidden')) {
            UI.toggleManualTargetModal(false);
            return;
        }
        const popup = document.getElementById('completionPopup');
        if (popup && !popup.classList.contains('is-hidden')) {
            popup.classList.add('is-hidden');
            return;
        }
        document.querySelectorAll('details[open]').forEach(d => d.removeAttribute('open'));
    });

    let manualSearchDebounceTimer;
    document.getElementById('manualTargetSearchInput')?.addEventListener('input', e => {
        clearTimeout(manualSearchDebounceTimer);
        manualSearchDebounceTimer = setTimeout(() => {
            state.filters.manualModal.searchTerm = e.target.value;
            updateManualModalResults();
        }, 250);
    });

    // Buscas e checkboxes dos painéis
    ['searchMain', 'searchArchived', 'searchResolved'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', e => {
            const panelId = id.replace('search', '').toLowerCase() + 'Panel';
            state.filters[panelId].searchTerm = e.target.value;
            state.pagination[panelId].currentPage = 1;
            applyFiltersAndRender(panelId);
        });
    });

    ['showDeadlineOnly', 'showExpiredOnlyMain'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', e => {
            const filterName = id === 'showDeadlineOnly' ? 'showDeadlineOnly' : 'showExpiredOnly';
            state.filters.mainPanel[filterName] = e.target.checked;
            state.pagination.mainPanel.currentPage = 1;
            applyFiltersAndRender('mainPanel');
        });
    });

    setupAutoGrowTextarea('textarea');

    // Delegação centralizada de cliques
    document.body.addEventListener('click', async e => {
        const actionElement = e.target.closest('[data-action], [data-page]');
        if (!actionElement) {
            if (!e.target.closest('details.header-more-menu') && !e.target.closest('details.card-more-actions')) {
                document.querySelectorAll('details[open]').forEach(d => d.removeAttribute('open'));
            }
            return;
        }

        const { action, id, page, panel, obsIndex, subObsIndex } = actionElement.dataset;

        // Fecha <details> pai ao acionar opção interna
        const parentDetails = actionElement.closest('details');
        if (parentDetails && actionElement.tagName !== 'SUMMARY') {
            parentDetails.removeAttribute('open');
        }

        if (!state.user && action && action !== 'logout' && action !== 'toggle-theme') return;

        if (action === 'logout') {
            Auth.handleSignOut();
            return;
        }

        if (action === 'show-panel') {
            e.preventDefault();
            if (ALLOWED_PANELS.includes(panel)) {
                UI.showPanel(panel);
                if (panel === 'appContent') setDefaultNewTargetDate();
                updateFloatingNavVisibility(state);
            }
            return;
        }

        if (action === 'force-sync') {
            e.preventDefault();
            handleForceSync();
            return;
        }

        if (action === 'view-perseverance-report') {
            e.preventDefault();
            const reportData = {
                ...state.perseveranceData,
                lastInteractionDate: state.perseveranceData.lastInteractionDate
                    ? formatDateForDisplay(state.perseveranceData.lastInteractionDate)
                    : 'Nenhuma',
                interactionDates: Object.keys(state.weeklyPrayerData.interactions || {})
            };
            const html = UI.generatePerseveranceReportHTML(reportData);
            const newWindow = window.open();
            if (!newWindow) {
                UI.showToast('Pop-up bloqueado pelo navegador. Permita pop-ups para abrir o relatório.', 'error');
                return;
            }
            newWindow.document.write(html);
            newWindow.document.close();
            return;
        }

        if (action === 'view-interaction-report') {
            e.preventDefault();
            window.location.href = 'orei.html';
            return;
        }

        if (page && panel) {
            e.preventDefault();
            if (actionElement.classList.contains('disabled')) return;
            state.pagination[panel].currentPage = parseInt(page, 10);
            applyFiltersAndRender(panel);
            return;
        }

        if (action === 'cancel-edit') {
            actionElement.closest('.inline-edit-form')?.remove();
            return;
        }

        if (action === 'cancel-inline-form') {
            const formDiv = actionElement.closest('.add-observation-form, .edit-category-form');
            if (formDiv) {
                formDiv.style.display = 'none';
                formDiv.innerHTML = '';
            }
            return;
        }

        if (action === 'filter-manual-by-category') {
            const category = actionElement.dataset.category;
            state.filters.manualModal.activeCategory =
                state.filters.manualModal.activeCategory === category ? null : category;
            updateManualModalResults();
            return;
        }

        if (action === 'filter-main-by-category') {
            const category = actionElement.dataset.category;
            const currentFilter = state.filters.mainPanel.activeCategory;
            state.filters.mainPanel.activeCategory = category === currentFilter ? null : category;
            document.querySelectorAll('#mainCategoryFilters .category-filter-pill').forEach(pill => {
                const isActive = pill.dataset.category === state.filters.mainPanel.activeCategory;
                pill.classList.toggle('active', isActive);
                pill.setAttribute('aria-pressed', String(isActive));
            });
            state.pagination.mainPanel.currentPage = 1;
            applyFiltersAndRender('mainPanel');
            return;
        }

        if (action === 'filter-daily-by-category') {
            const category = actionElement.dataset.category;
            const currentFilter = state.filters.dailyPanel.activeCategory;
            state.filters.dailyPanel.activeCategory = category === currentFilter ? null : category;
            document.querySelectorAll('#dailyCategoryFilters .category-filter-pill').forEach(pill => {
                const isActive = pill.dataset.category === state.filters.dailyPanel.activeCategory;
                pill.classList.toggle('active', isActive);
                pill.setAttribute('aria-pressed', String(isActive));
            });
            applyDailyFiltersAndRender(false);
            return;
        }

        if (!action || !id) return;

        const { target, isArchived, panelId } = findTargetInState(id);
        if (!target && !['select-manual-target', 'add-new-observation'].includes(action)) return;

        const targetCard = actionElement.closest('.target');

        switch (action) {
            case 'pray':
            case 'pray-priority':
                await handlePray(id);
                break;
            case 'resolve':
                await handleResolveTarget(target);
                break;
            case 'archive':
                await handleArchiveTarget(target);
                break;
            case 'delete-archived':
                await handleDeleteArchivedTarget(id);
                break;
            case 'toggle-observation':
                UI.toggleAddObservationForm(id, targetCard);
                break;
            case 'toggle-observations': {
                const hiddenContainer = targetCard?.querySelector('.hidden-observations');
                if (hiddenContainer) {
                    const isVisible = hiddenContainer.classList.toggle('visible');
                    actionElement.setAttribute('aria-expanded', String(isVisible));
                    const count = parseInt(hiddenContainer.dataset.count, 10)
                        || hiddenContainer.querySelectorAll('.observation-item').length;
                    actionElement.textContent = isVisible ? 'Ver menos' : UI.formatOldObservationsLabel(count);
                }
                break;
            }
            case 'add-new-observation':
                if (target) await handleAddObservation(target, isArchived, panelId, targetCard);
                break;
            case 'edit-title':
                if (target) UI.toggleEditForm('Title', id, { currentValue: target.title, saveAction: 'save-title', eventTarget: actionElement });
                break;
            case 'edit-details':
                if (target) UI.toggleEditForm('Details', id, { currentValue: target.details, saveAction: 'save-details', eventTarget: actionElement });
                break;
            case 'edit-observation':
                if (target?.observations?.[obsIndex]) UI.toggleEditForm('Observation', id, { currentValue: target.observations[obsIndex].text, obsIndex, saveAction: 'save-observation', eventTarget: actionElement });
                break;
            case 'edit-sub-target-title':
                if (target?.observations?.[obsIndex]) UI.toggleEditForm('SubTargetTitle', id, { currentValue: target.observations[obsIndex].subTargetTitle, obsIndex, saveAction: 'save-sub-target-title', eventTarget: actionElement });
                break;
            case 'edit-sub-target-details':
                if (target?.observations?.[obsIndex]) UI.toggleEditForm('SubTargetDetails', id, { currentValue: target.observations[obsIndex].text, obsIndex, saveAction: 'save-sub-target-details', eventTarget: actionElement });
                break;
            case 'edit-sub-observation': {
                const subObs = target?.observations?.[obsIndex]?.subObservations?.[subObsIndex];
                if (subObs) UI.toggleEditForm('SubObservation', id, { currentValue: subObs.text, obsIndex, subObsIndex, saveAction: 'save-sub-observation', eventTarget: actionElement });
                break;
            }
            case 'save-title': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newTitle = form.querySelector('input').value.trim();
                if (!newTitle || newTitle === target.title) { form.remove(); break; }
                const oldTitle = target.title;
                target.title = newTitle;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateTargetField(state.user.uid, id, isArchived, { title: newTitle });
                    UI.showToast('Título atualizado!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.title = oldTitle;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao atualizar o título.', 'error');
                }
                break;
            }
            case 'save-details': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newDetails = form.querySelector('textarea').value.trim();
                if (newDetails === (target.details || '')) { form.remove(); break; }
                const oldDetails = target.details;
                target.details = newDetails;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateTargetField(state.user.uid, id, isArchived, { details: newDetails });
                    UI.showToast('Detalhes atualizados!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.details = oldDetails;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao atualizar os detalhes.', 'error');
                }
                break;
            }
            case 'save-observation': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newText = form.querySelector('textarea').value.trim();
                if (!newText || newText === target.observations[obsIndex].text) { form.remove(); break; }
                const oldText = target.observations[obsIndex].text;
                target.observations[obsIndex].text = newText;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIndex, { text: newText });
                    UI.showToast('Observação atualizada!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.observations[obsIndex].text = oldText;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao atualizar a observação.', 'error');
                }
                break;
            }
            case 'save-sub-target-title':
            case 'save-sub-target-details': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newText = form.querySelector('input, textarea').value.trim();
                const obsToUpdate = target.observations[obsIndex];
                const fieldToUpdate = action === 'save-sub-target-title' ? 'subTargetTitle' : 'text';
                if (!newText || newText === obsToUpdate[fieldToUpdate]) { form.remove(); break; }
                const oldText = obsToUpdate[fieldToUpdate];
                obsToUpdate[fieldToUpdate] = newText;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIndex, { [fieldToUpdate]: newText });
                    UI.showToast('Sub-alvo atualizado!', 'success');
                    requestSync(id);
                } catch (error) {
                    obsToUpdate[fieldToUpdate] = oldText;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao atualizar sub-alvo.', 'error');
                }
                break;
            }
            case 'save-sub-observation': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newText = form.querySelector('textarea').value.trim();
                const subObsToUpdate = target.observations[obsIndex].subObservations[subObsIndex];
                if (!newText || newText === subObsToUpdate.text) { form.remove(); break; }
                const oldText = subObsToUpdate.text;
                subObsToUpdate.text = newText;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateSubObservationInTarget(state.user.uid, id, isArchived, obsIndex, subObsIndex, { text: newText });
                    UI.showToast('Observação do sub-alvo atualizada!', 'success');
                    requestSync(id);
                } catch (error) {
                    subObsToUpdate.text = oldText;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao atualizar observação.', 'error');
                }
                break;
            }
            case 'edit-deadline':
                if (target) UI.toggleEditForm('Deadline', id, { currentValue: target.deadlineDate, saveAction: 'save-deadline', eventTarget: actionElement });
                break;
            case 'save-deadline': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newDeadlineStr = form.querySelector('input[type="date"]').value;
                if (!newDeadlineStr) break;
                const newDeadlineDate = new Date(newDeadlineStr + 'T12:00:00Z');
                const oldDeadlineDate = target.deadlineDate;
                const oldHasDeadline = target.hasDeadline;
                target.deadlineDate = newDeadlineDate;
                target.hasDeadline = true;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateTargetField(state.user.uid, target.id, isArchived, { hasDeadline: true, deadlineDate: newDeadlineDate });
                    UI.showToast('Prazo atualizado!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.deadlineDate = oldDeadlineDate;
                    target.hasDeadline = oldHasDeadline;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao salvar prazo.', 'error');
                }
                break;
            }
            case 'remove-deadline': {
                if (!target || !confirm('Tem certeza que deseja remover o prazo deste alvo?')) break;
                const oldDeadlineDate = target.deadlineDate;
                const oldHasDeadline = target.hasDeadline;
                target.deadlineDate = null;
                target.hasDeadline = false;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateTargetField(state.user.uid, target.id, isArchived, { hasDeadline: false, deadlineDate: null });
                    UI.showToast('Prazo removido.', 'info');
                    requestSync(id);
                } catch (error) {
                    target.deadlineDate = oldDeadlineDate;
                    target.hasDeadline = oldHasDeadline;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao remover prazo.', 'error');
                }
                break;
            }
            case 'edit-category':
                UI.toggleEditCategoryForm(id, target?.category, targetCard);
                break;
            case 'save-category':
                await handleSaveCategory(target, isArchived, panelId, targetCard);
                break;
            case 'toggle-priority':
                await handleTogglePriority(target);
                break;
            case 'download-target-pdf':
                if (target) {
                    generateAndDownloadPdf(target);
                    UI.showToast(`Gerando PDF para "${target.title}"...`, 'info');
                }
                break;
            case 'select-manual-target':
                try {
                    const targetToAdd = state.prayerTargets.find(t => t.id === id);
                    if (!targetToAdd) throw new Error('Alvo selecionado não foi encontrado nos dados locais.');
                    UI.toggleManualTargetModal(false);
                    UI.showToast('Adicionando alvo à lista do dia...', 'info');
                    await Service.addManualTargetToDailyList(state.user.uid, id);
                    state.dailyTargets.targetIds.push(id);
                    state.dailyTargets.pending.unshift(targetToAdd);
                    state.completionPopupShownToday = false;
                    refreshCategoryFilterPills();
                    applyDailyFiltersAndRender(false);
                    UI.showToast(`"${targetToAdd.title}" foi incluído no topo da lista!`, 'success');
                } catch (error) {
                    console.error('Erro ao adicionar alvo manualmente:', error);
                    UI.showToast(error.message, 'error');
                }
                break;

            // Formulário inline substituindo window.prompt()
            case 'promote-observation': {
                const idx = parseInt(obsIndex, 10);
                const obs = target?.observations?.[idx];
                if (!obs) break;
                UI.toggleEditForm('PromoteObservation', id, {
                    currentValue: (obs.text || '').substring(0, 60),
                    obsIndex: idx,
                    saveAction: 'confirm-promote-observation',
                    eventTarget: actionElement
                });
                break;
            }
            case 'confirm-promote-observation': {
                const form = actionElement.closest('.inline-edit-form');
                const idx = parseInt(obsIndex, 10);
                const newTitle = form?.querySelector('input')?.value.trim();
                if (!newTitle) return UI.showToast('Informe um título para o sub-alvo.', 'error');

                const updatedObservationData = {
                    isSubTarget: true,
                    subTargetTitle: newTitle,
                    subTargetStatus: 'active',
                    interactionCount: 0,
                    subObservations: []
                };
                const originalObservation = { ...target.observations[idx] };
                Object.assign(target.observations[idx], updatedObservationData);
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, idx, updatedObservationData);
                    UI.showToast('Observação promovida a sub-alvo!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.observations[idx] = originalObservation;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Falha ao salvar. A alteração foi desfeita.', 'error');
                }
                break;
            }
            case 'pray-sub-target': {
                try {
                    actionElement.disabled = true;
                    actionElement.textContent = '✓ Orado!';
                    actionElement.classList.add('prayed');
                    const idx = parseInt(obsIndex, 10);
                    const subTargetId = `${id}_${idx}`;
                    const { target: parentTarget } = findTargetInState(id);
                    if (parentTarget && !state.dailyTargets.completed.some(c => c.targetId === subTargetId)) {
                        state.dailyTargets.completed.push({
                            targetId: subTargetId,
                            isSubTarget: true,
                            title: parentTarget.observations[idx]?.subTargetTitle
                        });
                    }
                    applyDailyFiltersAndRender(false);
                    await Service.recordInteractionForSubTarget(state.user.uid, subTargetId);
                    const { isNewRecord } = await Service.recordUserInteraction(state.user.uid, state.perseveranceData, state.weeklyPrayerData);
                    const [perseveranceData, weeklyData] = await Promise.all([
                        Service.loadPerseveranceData(state.user.uid),
                        Service.loadWeeklyPrayerData(state.user.uid)
                    ]);
                    state.perseveranceData = perseveranceData;
                    state.weeklyPrayerData = weeklyData;
                    UI.updatePerseveranceUI(state.perseveranceData, isNewRecord);
                    UI.updateWeeklyChart(state.weeklyPrayerData);
                    UI.showToast('Interação com sub-alvo registrada!', 'success');
                } catch (error) {
                    UI.showToast('Falha ao registrar interação. Tente novamente.', 'error');
                    actionElement.disabled = false;
                    actionElement.textContent = 'Orei!';
                    actionElement.classList.remove('prayed');
                }
                break;
            }
            case 'demote-sub-target': {
                if (!confirm('Reverter este sub-alvo para uma observação comum?')) break;
                const idx = parseInt(obsIndex, 10);
                const originalSubTarget = { ...target.observations[idx] };
                const updatedObservation = { ...originalSubTarget, isSubTarget: false };
                delete updatedObservation.subTargetTitle;
                delete updatedObservation.subTargetStatus;
                delete updatedObservation.interactionCount;
                delete updatedObservation.subObservations;
                target.observations[idx] = updatedObservation;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, idx, updatedObservation);
                    UI.showToast('Sub-alvo revertido para observação.', 'info');
                    requestSync(id);
                } catch (error) {
                    target.observations[idx] = originalSubTarget;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Erro ao reverter. A alteração foi desfeita.', 'error');
                }
                break;
            }
            case 'resolve-sub-target': {
                if (!confirm('Marcar este sub-alvo como respondido?')) break;
                const idx = parseInt(obsIndex, 10);
                const originalSubTarget = { ...target.observations[idx] };
                Object.assign(target.observations[idx], { subTargetStatus: 'resolved' });
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, idx, { subTargetStatus: 'resolved' });
                    UI.showToast('Sub-alvo marcado como respondido!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.observations[idx] = originalSubTarget;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Erro ao salvar. A alteração foi desfeita.', 'error');
                }
                break;
            }
            case 'add-sub-observation': {
                const idx = parseInt(obsIndex, 10);
                if (!target?.observations?.[idx]) break;
                UI.toggleEditForm('AddSubObservation', id, {
                    currentValue: '',
                    obsIndex: idx,
                    saveAction: 'confirm-add-sub-observation',
                    eventTarget: actionElement
                });
                break;
            }
            case 'confirm-add-sub-observation': {
                const form = actionElement.closest('.inline-edit-form');
                const idx = parseInt(obsIndex, 10);
                const text = form?.querySelector('textarea')?.value.trim();
                if (!text) return UI.showToast('Escreva a observação antes de salvar.', 'error');

                const newSubObservation = { text, date: new Date() };
                const subTarget = target.observations[idx];
                if (!Array.isArray(subTarget.subObservations)) subTarget.subObservations = [];
                subTarget.subObservations.push(newSubObservation);
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender(false);
                UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                try {
                    await Service.addSubObservationToTarget(state.user.uid, id, isArchived, idx, newSubObservation);
                    UI.showToast('Observação adicionada ao sub-alvo.', 'success');
                    requestSync(id);
                } catch (error) {
                    subTarget.subObservations.pop();
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender(false);
                    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
                    UI.showToast('Erro ao salvar. A alteração foi desfeita.', 'error');
                }
                break;
            }
        }
    });

    initializeFloatingNav(state);
});
