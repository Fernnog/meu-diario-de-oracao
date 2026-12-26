// script.js (Orquestrador Principal da Aplicação)
// Responsabilidade: Gerenciar estado, autenticação, eventos e coordenação entre
// UI, Firestore e Google Drive sem duplicação de utilitários.

import * as Auth from './auth.js';
import * as Service from './firestore-service.js';
import * as UI from './ui.js';
import { initializeFloatingNav, updateFloatingNavVisibility } from './floating-nav.js';
import { formatDateForDisplay, generateAndDownloadPdf, initThemeToggle } from './utils.js';
import * as GoogleDriveService from './google-drive-service.js';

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

// --- ESTADO DA APLICAÇÃO ---
let state = {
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
        mainPanel: { searchTerm: '', showDeadlineOnly: false, showExpiredOnly: false, startDate: null, endDate: null, activeCategory: null },
        archivedPanel: { searchTerm: '', startDate: null, endDate: null },
        resolvedPanel: { searchTerm: '' },
        dailyPanel: { searchTerm: '', activeCategory: null }
    },
    isDriveEnabled: false
};

const VALID_PANELS = new Set(['dailySection', 'mainPanel', 'archivedPanel', 'resolvedPanel', 'appContent']);

function getInitialPanelFromHash() {
    const hash = (window.location.hash || '').replace(/^#/, '');
    return VALID_PANELS.has(hash) ? hash : 'dailySection';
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
    if (splash) splash.classList.add('hidden');
}

function openGeneratedReport(htmlContent) {
    const newWindow = window.open('', '_blank');
    if (newWindow && newWindow.document) {
        newWindow.document.open();
        newWindow.document.write(htmlContent);
        newWindow.document.close();
        return;
    }

    // Fallback seguro quando o navegador (ex.: celular Android) bloqueia pop-ups
    try {
        const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
        UI.showToast('Permita abrir novas abas no navegador para visualizar o relatório.', 'info');
    }
}

// --- SINCRONIZAÇÃO COM GOOGLE DRIVE ---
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

        const result = await GoogleDriveService.backupTargetToDrive(target, target.googleDocId);
        if (result.success && result.docId !== target.googleDocId) {
            await Service.updateTargetField(state.user.uid, targetId, isArchived, { googleDocId: result.docId });
            target.googleDocId = result.docId;
        }
        target.driveStatus = 'synced';
    } catch (error) {
        console.error(`[App] Erro ao sincronizar '${target.title}':`, error);
        target.driveStatus = 'error';
        UI.showToast(`Erro ao sincronizar "${target.title}" com o Drive.`, 'error');
    } finally {
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender();
    }
}

function requestSync(targetId) {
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
    if (!state.isDriveEnabled) {
        UI.showToast('Conecte-se ao Google Drive antes de sincronizar.', 'info');
        return;
    }

    const confirmed = await UI.showConfirmDialog(
        'Deseja sincronizar todos os alvos com o Google Drive agora?',
        { title: 'Sincronizar com Drive', confirmText: 'Sincronizar' }
    );
    if (!confirmed) return;

    const forceSyncButton = document.getElementById('forceDriveSyncButton');
    if (forceSyncButton) forceSyncButton.disabled = true;

    UI.updateDriveStatusUI('syncing', 'Sincronizando...');
    UI.showToast('Iniciando sincronização completa...', 'info');

    const allTargetsToSync = [...state.prayerTargets, ...state.archivedTargets, ...state.resolvedTargets];
    allTargetsToSync.forEach(t => {
        t.driveStatus = 'pending';
        delete t.driveErrorMessage;
    });

    applyFiltersAndRender('mainPanel');
    applyFiltersAndRender('archivedPanel');
    applyFiltersAndRender('resolvedPanel');
    applyDailyFiltersAndRender();

    let hasErrors = false;
    try {
        for (let i = 0; i < allTargetsToSync.length; i++) {
            const target = allTargetsToSync[i];
            UI.updateDriveStatusUI('syncing', `Sincronizando ${i + 1}/${allTargetsToSync.length}`);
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
        UI.showToast('Ocorreu um erro inesperado durante a sincronização.', 'error');
        hasErrors = true;
    } finally {
        UI.updateDriveStatusUI(hasErrors ? 'error' : 'connected', hasErrors ? 'Falha na sincronização' : undefined);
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

// --- FILTROS E RENDERIZAÇÃO ---

function applyDailyFiltersAndRender() {
    const { searchTerm, activeCategory } = state.filters.dailyPanel;
    const filterFn = (target) => {
        if (activeCategory && target.category !== activeCategory) return false;
        return checkSearchTermMatch(target, searchTerm);
    };

    const filteredPending = state.dailyTargets.pending.filter(filterFn);
    const filteredCompleted = state.dailyTargets.completed.filter(filterFn);
    UI.renderDailyTargets(filteredPending, filteredCompleted, state.dailyTargets);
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
            const todayUTCStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
            if (panelFilters.showDeadlineOnly && !target.hasDeadline) return false;
            if (panelFilters.showExpiredOnly) {
                if (!target.hasDeadline || !target.deadlineDate || target.deadlineDate.getTime() >= todayUTCStart.getTime()) {
                    return false;
                }
            }
        }

        if (panelFilters.startDate) {
            const startDate = new Date(`${panelFilters.startDate}T00:00:00Z`);
            if (target.date < startDate) return false;
        }
        if (panelFilters.endDate) {
            const endDate = new Date(`${panelFilters.endDate}T23:59:59Z`);
            if (target.date > endDate) return false;
        }

        return true;
    });

    const { currentPage, targetsPerPage } = panelState;
    const startIndex = (currentPage - 1) * targetsPerPage;
    const paginatedData = filteredData.slice(startIndex, startIndex + targetsPerPage);

    switch (panelId) {
        case 'mainPanel': UI.renderTargets(paginatedData, filteredData.length, currentPage, targetsPerPage, state.dailyTargets); break;
        case 'archivedPanel': UI.renderArchivedTargets(paginatedData, filteredData.length, currentPage, targetsPerPage, state.dailyTargets); break;
        case 'resolvedPanel': UI.renderResolvedTargets(paginatedData, filteredData.length, currentPage, targetsPerPage); break;
    }
}

async function loadDataForUser(user, targetPanelOverride = null) {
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

            const todayStr = Service.getISODateString(today);
            const yesterdayStr = Service.getISODateString(yesterday);
            const lastDateStr = Service.getISODateString(perseveranceData.lastInteractionDate);

            if (lastDateStr !== todayStr && lastDateStr !== yesterdayStr) {
                await Service.resetConsecutiveDays(user.uid);
                perseveranceData.consecutiveDays = 0;
                UI.showToast('Sua sequência de perseverança foi reiniciada por inatividade.', 'info');
            }
        }

        state.user = user;
        state.prayerTargets = prayerData.map(t => ({ ...t, driveStatus: 'pending' }));
        const allArchived = archivedData.map(t => ({ ...t, driveStatus: 'pending' }));
        state.archivedTargets = allArchived.filter(t => !t.resolved);
        state.resolvedTargets = allArchived.filter(t => t.resolved);

        const activeCategories = [...new Set(state.prayerTargets.map(t => t.category).filter(Boolean))];
        UI.renderCategoryFilters('mainCategoryFilters', activeCategories);

        state.perseveranceData = perseveranceData;
        state.weeklyPrayerData = weeklyData;
        state.dailyTargets = await Service.loadDailyTargets(user.uid, state.prayerTargets);

        const allDailyTargets = [...state.dailyTargets.pending, ...state.dailyTargets.completed];
        const dailyCategories = [...new Set(allDailyTargets.map(t => t.category).filter(Boolean))];
        UI.renderCategoryFilters('dailyCategoryFilters', dailyCategories);

        applyFiltersAndRender('mainPanel');
        applyFiltersAndRender('archivedPanel');
        applyFiltersAndRender('resolvedPanel');
        applyDailyFiltersAndRender();

        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
        UI.updatePerseveranceUI(state.perseveranceData);
        UI.updateWeeklyChart(state.weeklyPrayerData);

        const initialPanel = targetPanelOverride || getInitialPanelFromHash();
        UI.showPanel(initialPanel);

        if (state.isDriveEnabled) {
            UI.showToast('Iniciando sincronização com o Google Drive...', 'info');
            handleForceSync();
        } else {
            UI.updateDriveStatusUI('disconnected');
        }

        const now = new Date();
        const todayUTCStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const expiredTargets = state.prayerTargets.filter(target =>
            target.hasDeadline && target.deadlineDate && target.deadlineDate.getTime() < todayUTCStart.getTime()
        );
        if (expiredTargets.length > 0) {
            UI.showExpiredTargetsToast(expiredTargets);
        }

        checkAndCollapsePriorityPanel();
        updateFloatingNavVisibility(state);
    } catch (error) {
        console.error('[App] Erro ao carregar dados do usuário:', error);
        UI.showToast('Ocorreu um erro ao carregar seus dados. Tente recarregar a página.', 'error');
        handleLogoutState();
    } finally {
        hideSplashScreen();
    }
}

function handleLogoutState() {
    state = {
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
            mainPanel: { searchTerm: '', showDeadlineOnly: false, showExpiredOnly: false, startDate: null, endDate: null, activeCategory: null },
            archivedPanel: { searchTerm: '', startDate: null, endDate: null },
            resolvedPanel: { searchTerm: '' },
            dailyPanel: { searchTerm: '', activeCategory: null }
        },
        isDriveEnabled: false
    };
    UI.renderTargets([], 0, 1, 10);
    UI.renderArchivedTargets([], 0, 1, 10);
    UI.renderResolvedTargets([], 0, 1, 10);
    UI.renderDailyTargets([], []);
    UI.resetPerseveranceUI();
    UI.resetWeeklyChart();
    UI.showPanel('authSection');
    UI.updateDriveStatusUI('disconnected');
    updateFloatingNavVisibility(state);
}

async function handleAddNewTarget(event) {
    event.preventDefault();
    if (!state.user) return UI.showToast('Você precisa estar conectado.', 'error');
    const title = document.getElementById('title').value.trim();
    if (!title) return UI.showToast('O título é obrigatório.', 'error');
    const hasDeadline = document.getElementById('hasDeadline').checked;
    const deadlineValue = document.getElementById('deadlineDate').value;
    if (hasDeadline && !deadlineValue) return UI.showToast('Selecione uma data para o prazo.', 'error');
    const isPriority = document.getElementById('isPriority').checked;

    const newTarget = {
        title,
        details: document.getElementById('details').value.trim(),
        date: new Date(`${document.getElementById('date').value}T12:00:00Z`),
        hasDeadline,
        deadlineDate: hasDeadline ? new Date(`${deadlineValue}T12:00:00Z`) : null,
        category: document.getElementById('categorySelect').value,
        observations: [],
        resolved: false,
        isPriority,
        googleDocId: null
    };

    try {
        await Service.addNewPrayerTarget(state.user.uid, newTarget);
        UI.showToast('Alvo adicionado com sucesso!', 'success');
        document.getElementById('prayerForm').reset();
        document.getElementById('deadlineContainer').style.display = 'none';

        await loadDataForUser(state.user, 'mainPanel');

        const newTargetInState = state.prayerTargets.find(t => t.title === newTarget.title && !t.googleDocId);
        if (newTargetInState && state.isDriveEnabled) {
            await syncTarget(newTargetInState.id);
        }
    } catch (error) {
        console.error('Erro ao adicionar novo alvo:', error);
        UI.showToast(`Falha ao adicionar alvo: ${error.message}`, 'error');
    }
}

// --- HANDLERS DE AÇÃO ---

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

    const targetEls = document.querySelectorAll(`[data-target-id="${CSS.escape(targetId)}"]`);
    let willAnimate = false;
    targetEls.forEach(el => {
        if (!el.classList.contains('completed-target')) {
            el.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
            el.classList.add('collapsing-state');
            willAnimate = true;
        }
    });

    if (willAnimate) {
        await new Promise(resolve => setTimeout(resolve, 260));
    }

    applyDailyFiltersAndRender();
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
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
            const allPriorityPrayed = priorityTargets.every(p => state.dailyTargets.completed.some(c => c.id === p.id));
            if (allPriorityPrayed) {
                setTimeout(() => {
                    UI.showToast('Todos os alvos prioritários de hoje foram orados!', 'info');
                }, 400);
            }
        }
    } catch (error) {
        console.error('Erro ao processar oração:', error);
        UI.showToast('Erro ao registrar oração. Desfazendo.', 'error');
        const completedIndex = state.dailyTargets.completed.findIndex(t => t.id === targetId);
        if (completedIndex > -1) {
            const [revertedTarget] = state.dailyTargets.completed.splice(completedIndex, 1);
            if (state.dailyTargets.targetIds.includes(targetId)) {
                state.dailyTargets.pending.unshift(revertedTarget);
            }
        }
        applyDailyFiltersAndRender();
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    }
}

async function handleResolveTarget(target) {
    const confirmed = await UI.showConfirmDialog(
        `Marcar "${target.title}" como respondido?`,
        { title: 'Alvo respondido', confirmText: 'Marcar respondido' }
    );
    if (!confirmed) return;

    const index = state.prayerTargets.findIndex(t => t.id === target.id);
    if (index === -1) return;

    const [targetToResolve] = state.prayerTargets.splice(index, 1);
    targetToResolve.resolved = true;
    targetToResolve.resolutionDate = new Date();
    state.resolvedTargets.unshift(targetToResolve);
    applyFiltersAndRender('mainPanel');
    applyFiltersAndRender('resolvedPanel');

    try {
        await Service.markAsResolved(state.user.uid, targetToResolve);
        UI.showToast('Alvo marcado como respondido!', 'success');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Erro ao salvar a alteração. A ação foi desfeita.', 'error');
        state.resolvedTargets.shift();
        state.prayerTargets.splice(index, 0, targetToResolve);
        applyFiltersAndRender('mainPanel');
        applyFiltersAndRender('resolvedPanel');
    }
}

async function handleArchiveTarget(target) {
    const confirmed = await UI.showConfirmDialog(
        `Arquivar o alvo "${target.title}"?`,
        { title: 'Arquivar alvo', confirmText: 'Arquivar' }
    );
    if (!confirmed) return;

    const index = state.prayerTargets.findIndex(t => t.id === target.id);
    if (index === -1) return;

    const [targetToArchive] = state.prayerTargets.splice(index, 1);
    targetToArchive.archived = true;
    targetToArchive.archivedDate = new Date();
    state.archivedTargets.unshift(targetToArchive);
    applyFiltersAndRender('mainPanel');
    applyFiltersAndRender('archivedPanel');

    try {
        await Service.archiveTarget(state.user.uid, targetToArchive);
        UI.showToast('Alvo arquivado.', 'info');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Erro ao salvar a alteração. A ação foi desfeita.', 'error');
        state.archivedTargets.shift();
        state.prayerTargets.splice(index, 0, targetToArchive);
        applyFiltersAndRender('mainPanel');
        applyFiltersAndRender('archivedPanel');
    }
}

async function handleDeleteArchivedTarget(targetId) {
    const confirmed = await UI.showConfirmDialog(
        'Excluir este alvo permanentemente? Esta ação não pode ser desfeita.',
        { title: 'Excluir alvo', confirmText: 'Excluir permanentemente' }
    );
    if (!confirmed) return;

    const index = state.archivedTargets.findIndex(t => t.id === targetId);
    if (index === -1) return;

    const [deletedTarget] = state.archivedTargets.splice(index, 1);
    applyFiltersAndRender('archivedPanel');

    try {
        await Service.deleteArchivedTarget(state.user.uid, targetId);
        UI.showToast('Alvo excluído permanentemente.', 'info');
    } catch (error) {
        UI.showToast('Erro ao excluir. O item foi restaurado.', 'error');
        state.archivedTargets.splice(index, 0, deletedTarget);
        applyFiltersAndRender('archivedPanel');
    }
}

async function handleAddObservation(target, isArchived, panelId, targetCard) {
    if (!targetCard) return;
    const textInput = targetCard.querySelector('.obs-text-input');
    const dateInput = targetCard.querySelector('.obs-date-input');

    const text = textInput ? textInput.value.trim() : '';
    const dateStr = dateInput ? dateInput.value : '';
    if (!text || !dateStr) return UI.showToast('Preencha o texto e a data.', 'error');

    const newObservation = { text, date: new Date(`${dateStr}T12:00:00Z`), isSubTarget: false };
    if (!target.observations) target.observations = [];
    target.observations.push(newObservation);

    UI.toggleAddObservationForm(target.id, targetCard);
    applyFiltersAndRender(panelId);
    if (state.dailyTargets.pending.find(t => t.id === target.id) || state.dailyTargets.completed.find(t => t.id === target.id)) {
        applyDailyFiltersAndRender();
    }

    try {
        await Service.addObservationToTarget(state.user.uid, target.id, isArchived, newObservation);
        UI.showToast('Observação adicionada.', 'success');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Falha ao salvar. A alteração foi desfeita.', 'error');
        target.observations.pop();
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender();
    }
}

async function handleSaveCategory(target, isArchived, panelId, targetCard) {
    if (!targetCard) return;
    const selectEl = targetCard.querySelector('.cat-select-input');
    const newCategory = selectEl ? selectEl.value : '';
    const oldCategory = target.category;

    target.category = newCategory;
    UI.toggleEditCategoryForm(target.id, '', targetCard);
    applyFiltersAndRender(panelId);
    applyDailyFiltersAndRender();

    try {
        await Service.updateTargetField(state.user.uid, target.id, isArchived, { category: newCategory });
        UI.showToast('Categoria atualizada.', 'success');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Falha ao salvar. A alteração foi desfeita.', 'error');
        target.category = oldCategory;
        applyFiltersAndRender(panelId);
        applyDailyFiltersAndRender();
    }
}

async function handleTogglePriority(target) {
    const newStatus = !target.isPriority;
    const oldStatus = target.isPriority;

    target.isPriority = newStatus;
    applyFiltersAndRender('mainPanel');
    UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);

    try {
        await Service.updateTargetField(state.user.uid, target.id, false, { isPriority: newStatus });
        UI.showToast(newStatus ? 'Alvo marcado como prioritário.' : 'Alvo removido dos prioritários.', 'info');
        requestSync(target.id);
    } catch (error) {
        UI.showToast('Erro ao salvar. A alteração foi desfeita.', 'error');
        target.isPriority = oldStatus;
        applyFiltersAndRender('mainPanel');
        UI.renderPriorityTargets(state.prayerTargets, state.dailyTargets);
    }
}

// --- INICIALIZAÇÃO ---
document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    UI.setupClearableSearchInputs();

    // Tempo limite de segurança para evitar splash travada em conexões lentas
    const splashFallbackTimer = setTimeout(hideSplashScreen, 4000);

    Auth.initializeAuth(async (user) => {
        clearTimeout(splashFallbackTimer);
        if (user) {
            UI.updateAuthUI(user);
            try {
                await loadDataForUser(user);
            } catch (error) {
                console.error('[App] Erro crítico ao carregar dados.', error);
                handleLogoutState();
                hideSplashScreen();
            }
        } else {
            UI.updateAuthUI(null);
            handleLogoutState();
            hideSplashScreen();
        }
    });

    document.getElementById('loginIconWrapper')?.addEventListener('click', () => {
        const wrapper = document.getElementById('loginIconWrapper');
        const container = document.getElementById('emailAuthContainer');
        if (wrapper) wrapper.style.display = 'none';
        if (container) container.style.display = 'block';
        document.getElementById('loginEmail')?.focus();
    });

    document.getElementById('emailAuthForm')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value.trim();
        if (!email || !password) return UI.showToast('Preencha e-mail e senha.', 'error');

        try {
            await Auth.signInWithEmailAndPassword(email, password);
            const passInput = document.getElementById('loginPassword');
            if (passInput) passInput.value = '';
        } catch (error) {
            UI.showToast('Credenciais inválidas. Confira seu e-mail e senha.', 'error');
        }
    });

    document.getElementById('btnConnectDrive')?.addEventListener('click', async () => {
        try {
            UI.updateDriveStatusUI('syncing', 'Conectando...');
            await GoogleDriveService.authorizeDrive();
            state.isDriveEnabled = true;
            UI.updateDriveStatusUI('connected');
            UI.showToast('Drive conectado com sucesso!', 'success');
            handleForceSync();
        } catch (error) {
            console.error('Erro ao conectar Drive:', error);
            UI.updateDriveStatusUI('disconnected');
            UI.showToast(error.message || 'Erro ao conectar com o Google Drive.', 'error');
        }
    });

    document.getElementById('prayerForm')?.addEventListener('submit', handleAddNewTarget);

    document.getElementById('refreshDaily')?.addEventListener('click', async () => {
        const confirmed = await UI.showConfirmDialog(
            'Deseja sortear uma nova lista de alvos para hoje? A lista atual será substituída.',
            { title: 'Sortear novos alvos', confirmText: 'Sortear' }
        );
        if (!confirmed) return;
        await Service.forceGenerateDailyTargets(state.user.uid, state.prayerTargets);
        await loadDataForUser(state.user, 'dailySection');
        UI.showToast('Nova lista gerada!', 'success');
    });

    document.getElementById('copyDaily')?.addEventListener('click', async () => {
        const text = state.dailyTargets.pending.map(t => `- ${t.title}`).join('\n');
        if (!text) return UI.showToast('Não há alvos pendentes para copiar.', 'info');
        try {
            await navigator.clipboard.writeText(text);
            UI.showToast('Alvos pendentes copiados!', 'success');
        } catch (error) {
            UI.showToast('Não foi possível acessar a área de transferência.', 'error');
        }
    });

    document.getElementById('viewDaily')?.addEventListener('click', () => {
        const allTargets = [...state.dailyTargets.pending, ...state.dailyTargets.completed];
        const html = UI.generateViewHTML(allTargets, 'Alvos do Dia');
        openGeneratedReport(html);
    });

    document.getElementById('searchDaily')?.addEventListener('input', e => {
        state.filters.dailyPanel.searchTerm = e.target.value;
        applyDailyFiltersAndRender();
    });

    document.getElementById('addManualTargetButton')?.addEventListener('click', () => {
        const dailyTargetIds = new Set(state.dailyTargets.targetIds || []);
        const availableTargets = state.prayerTargets.filter(target => !dailyTargetIds.has(target.id));
        const suggestedTargets = [...availableTargets]
            .sort((a, b) => b.date.getTime() - a.date.getTime())
            .slice(0, 3);
        const categories = [...new Set(availableTargets.map(t => t.category).filter(Boolean))];
        UI.renderManualSearchResults([], '', suggestedTargets, categories);
        UI.toggleManualTargetModal(true);
    });

    document.getElementById('hasDeadline')?.addEventListener('change', e => {
        const deadlineContainer = document.getElementById('deadlineContainer');
        if (deadlineContainer) deadlineContainer.style.display = e.target.checked ? 'block' : 'none';
    });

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

    document.getElementById('closeManualTargetModal')?.addEventListener('click', () => UI.toggleManualTargetModal(false));
    document.getElementById('manualTargetModal')?.addEventListener('click', (event) => {
        if (event.target.id === 'manualTargetModal') UI.toggleManualTargetModal(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        const manualModal = document.getElementById('manualTargetModal');
        if (manualModal && manualModal.style.display === 'flex') {
            UI.toggleManualTargetModal(false);
        }
        const completionPopup = document.getElementById('completionPopup');
        if (completionPopup && completionPopup.style.display === 'flex') {
            completionPopup.style.display = 'none';
        }
    });

    let manualSearchDebounceTimer;
    document.getElementById('manualTargetSearchInput')?.addEventListener('input', e => {
        clearTimeout(manualSearchDebounceTimer);
        manualSearchDebounceTimer = setTimeout(() => {
            const searchTerm = e.target.value.toLowerCase();
            const dailyTargetIds = new Set(state.dailyTargets.targetIds || []);
            const availableTargets = state.prayerTargets.filter(target => !dailyTargetIds.has(target.id));
            const categories = [...new Set(availableTargets.map(t => t.category).filter(Boolean))];

            if (searchTerm.trim() === '') {
                const suggestedTargets = availableTargets
                    .sort((a, b) => b.date.getTime() - a.date.getTime())
                    .slice(0, 3);
                UI.renderManualSearchResults([], searchTerm, suggestedTargets, categories);
            } else {
                const filtered = availableTargets.filter(t =>
                    t.title.toLowerCase().includes(searchTerm) ||
                    (t.details && t.details.toLowerCase().includes(searchTerm)) ||
                    (t.category && t.category.toLowerCase().includes(searchTerm))
                );
                UI.renderManualSearchResults(filtered, searchTerm, [], categories);
            }
        }, 250);
    });

    setupAutoGrowTextarea('textarea');

    // --- DELEGAÇÃO DE EVENTOS ---
    document.body.addEventListener('click', async e => {
        const actionElement = e.target.closest('[data-action], [data-page]');
        if (!actionElement) return;

        const { action, id, page, panel, obsIndex, subObsIndex } = actionElement.dataset;
        if (!state.user && action && action !== 'logout') return;

        if (action === 'logout') {
            Auth.handleSignOut();
            return;
        }

        if (action === 'show-panel') {
            e.preventDefault();
            const targetPanel = actionElement.dataset.panel;
            UI.showPanel(targetPanel);
            window.history.replaceState(null, '', targetPanel === 'dailySection' ? window.location.pathname : `#${targetPanel}`);
            updateFloatingNavVisibility(state);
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
            openGeneratedReport(UI.generatePerseveranceReportHTML(reportData));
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
            const form = actionElement.closest('.inline-edit-form');
            if (form) form.remove();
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
            const searchInput = document.getElementById('manualTargetSearchInput');
            if (searchInput) {
                searchInput.value = actionElement.dataset.category;
                searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            return;
        }

        if (action === 'filter-main-by-category') {
            const category = actionElement.dataset.category;
            if (category === state.filters.mainPanel.activeCategory) {
                state.filters.mainPanel.activeCategory = null;
                actionElement.classList.remove('active');
            } else {
                state.filters.mainPanel.activeCategory = category;
                document.querySelectorAll('#mainCategoryFilters .category-filter-pill').forEach(pill => pill.classList.remove('active'));
                actionElement.classList.add('active');
            }
            state.pagination.mainPanel.currentPage = 1;
            applyFiltersAndRender('mainPanel');
            return;
        }

        if (action === 'filter-daily-by-category') {
            const category = actionElement.dataset.category;
            if (category === state.filters.dailyPanel.activeCategory) {
                state.filters.dailyPanel.activeCategory = null;
                actionElement.classList.remove('active');
            } else {
                state.filters.dailyPanel.activeCategory = category;
                document.querySelectorAll('#dailyCategoryFilters .category-filter-pill').forEach(pill => pill.classList.remove('active'));
                actionElement.classList.add('active');
            }
            applyDailyFiltersAndRender();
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
                checkAndCollapsePriorityPanel();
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
                const hiddenContainer = targetCard ? targetCard.querySelector('.hidden-observations') : null;
                if (hiddenContainer) {
                    const isVisible = hiddenContainer.classList.toggle('visible');
                    actionElement.setAttribute('aria-expanded', String(isVisible));
                    const count = hiddenContainer.children.length;
                    actionElement.textContent = isVisible
                        ? 'Ver menos'
                        : `Ver mais ${count} ${count === 1 ? 'antiga' : 'antigas'}`;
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
                if (target && target.observations[obsIndex]) {
                    UI.toggleEditForm('Observation', id, { currentValue: target.observations[obsIndex].text, obsIndex, saveAction: 'save-observation', eventTarget: actionElement });
                }
                break;
            case 'edit-sub-target-title':
                if (target && target.observations[obsIndex]) {
                    UI.toggleEditForm('SubTargetTitle', id, { currentValue: target.observations[obsIndex].subTargetTitle, obsIndex, saveAction: 'save-sub-target-title', eventTarget: actionElement });
                }
                break;
            case 'edit-sub-target-details':
                if (target && target.observations[obsIndex]) {
                    UI.toggleEditForm('SubTargetDetails', id, { currentValue: target.observations[obsIndex].text, obsIndex, saveAction: 'save-sub-target-details', eventTarget: actionElement });
                }
                break;
            case 'edit-sub-observation': {
                const subObs = target?.observations[obsIndex]?.subObservations?.[subObsIndex];
                if (subObs) {
                    UI.toggleEditForm('SubObservation', id, { currentValue: subObs.text, obsIndex, subObsIndex, saveAction: 'save-sub-observation', eventTarget: actionElement });
                }
                break;
            }
            case 'save-title': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newTitle = form.querySelector('input').value.trim();
                if (newTitle === '' || newTitle === target.title) { form.remove(); break; }
                const oldTitle = target.title;
                target.title = newTitle;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateTargetField(state.user.uid, id, isArchived, { title: newTitle });
                    UI.showToast('Título atualizado!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.title = oldTitle;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Falha ao atualizar o título.', 'error');
                }
                break;
            }
            case 'save-details': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newDetails = form.querySelector('textarea').value.trim();
                if (newDetails === target.details) { form.remove(); break; }
                const oldDetails = target.details;
                target.details = newDetails;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateTargetField(state.user.uid, id, isArchived, { details: newDetails });
                    UI.showToast('Detalhes atualizados!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.details = oldDetails;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Falha ao atualizar os detalhes.', 'error');
                }
                break;
            }
            case 'save-observation': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newText = form.querySelector('textarea').value.trim();
                if (newText === '' || newText === target.observations[obsIndex].text) { form.remove(); break; }
                const oldText = target.observations[obsIndex].text;
                target.observations[obsIndex].text = newText;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIndex, { text: newText });
                    UI.showToast('Observação atualizada!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.observations[obsIndex].text = oldText;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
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
                if (newText === '' || newText === obsToUpdate[fieldToUpdate]) { form.remove(); break; }
                const oldText = obsToUpdate[fieldToUpdate];
                obsToUpdate[fieldToUpdate] = newText;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIndex, { [fieldToUpdate]: newText });
                    UI.showToast('Sub-alvo atualizado!', 'success');
                    requestSync(id);
                } catch (error) {
                    obsToUpdate[fieldToUpdate] = oldText;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Falha ao atualizar sub-alvo.', 'error');
                }
                break;
            }
            case 'save-sub-observation': {
                const form = actionElement.closest('.inline-edit-form');
                if (!form || !target) break;
                const newText = form.querySelector('textarea').value.trim();
                const subObsToUpdate = target.observations[obsIndex].subObservations[subObsIndex];
                if (newText === '' || newText === subObsToUpdate.text) { form.remove(); break; }
                const oldText = subObsToUpdate.text;
                subObsToUpdate.text = newText;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateSubObservationInTarget(state.user.uid, id, isArchived, obsIndex, subObsIndex, { text: newText });
                    UI.showToast('Observação do sub-alvo atualizada!', 'success');
                    requestSync(id);
                } catch (error) {
                    subObsToUpdate.text = oldText;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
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
                const newDeadlineDate = new Date(`${newDeadlineStr}T12:00:00Z`);
                const oldDeadlineDate = target.deadlineDate;
                const oldHasDeadline = target.hasDeadline;
                target.deadlineDate = newDeadlineDate;
                target.hasDeadline = true;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateTargetField(state.user.uid, target.id, isArchived, { hasDeadline: true, deadlineDate: newDeadlineDate });
                    UI.showToast('Prazo atualizado!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.deadlineDate = oldDeadlineDate;
                    target.hasDeadline = oldHasDeadline;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Falha ao salvar prazo.', 'error');
                }
                break;
            }
            case 'remove-deadline': {
                if (!target) break;
                const confirmed = await UI.showConfirmDialog(
                    'Deseja remover o prazo deste alvo?',
                    { title: 'Remover prazo', confirmText: 'Remover' }
                );
                if (!confirmed) break;
                const oldDeadlineDate = target.deadlineDate;
                const oldHasDeadline = target.hasDeadline;
                target.deadlineDate = null;
                target.hasDeadline = false;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateTargetField(state.user.uid, target.id, isArchived, { hasDeadline: false, deadlineDate: null });
                    UI.showToast('Prazo removido.', 'info');
                    requestSync(id);
                } catch (error) {
                    target.deadlineDate = oldDeadlineDate;
                    target.hasDeadline = oldHasDeadline;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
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
                    const ok = generateAndDownloadPdf(target, (msg) => UI.showToast(msg, 'error'));
                    if (ok) UI.showToast(`PDF de "${target.title}" gerado!`, 'success');
                }
                break;
            case 'select-manual-target':
                try {
                    const targetToAdd = state.prayerTargets.find(t => t.id === id);
                    if (!targetToAdd) throw new Error('Alvo selecionado não foi encontrado.');
                    UI.toggleManualTargetModal(false);
                    await Service.addManualTargetToDailyList(state.user.uid, id);
                    state.dailyTargets.targetIds.push(id);
                    state.dailyTargets.pending.unshift(targetToAdd);
                    const allDailyTargets = [...state.dailyTargets.pending, ...state.dailyTargets.completed];
                    const dailyCategories = [...new Set(allDailyTargets.map(t => t.category).filter(Boolean))];
                    UI.renderCategoryFilters('dailyCategoryFilters', dailyCategories);
                    applyDailyFiltersAndRender();
                    UI.showToast(`"${targetToAdd.title}" adicionado à lista de hoje!`, 'success');
                } catch (error) {
                    console.error('Erro ao adicionar alvo manualmente:', error);
                    UI.showToast(error.message || 'Erro ao adicionar alvo.', 'error');
                }
                break;
            case 'promote-observation': {
                const obsIdx = parseInt(obsIndex, 10);
                if (!target.observations[obsIdx]) break;
                const newTitle = await UI.showPromptDialog(
                    'Qual será o título deste novo sub-alvo?',
                    target.observations[obsIdx].text.substring(0, 50),
                    { title: 'Promover a sub-alvo', confirmText: 'Promover' }
                );
                if (!newTitle || newTitle.trim() === '') break;

                const updatedObservationData = {
                    isSubTarget: true,
                    subTargetTitle: newTitle.trim(),
                    subTargetStatus: 'active',
                    interactionCount: 0,
                    subObservations: []
                };
                const originalObservation = { ...target.observations[obsIdx] };
                Object.assign(target.observations[obsIdx], updatedObservationData);
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIdx, updatedObservationData);
                    UI.showToast('Observação promovida a sub-alvo!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.observations[obsIdx] = originalObservation;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Falha ao salvar. A alteração foi desfeita.', 'error');
                }
                break;
            }
            case 'pray-sub-target': {
                try {
                    actionElement.disabled = true;
                    actionElement.textContent = 'Orado ✓';
                    actionElement.classList.add('prayed');
                    const subTargetId = `${id}_${obsIndex}`;
                    const { target: parentTarget } = findTargetInState(id);
                    if (parentTarget) {
                        state.dailyTargets.completed.push({
                            targetId: subTargetId,
                            isSubTarget: true,
                            title: parentTarget.observations[obsIndex].subTargetTitle
                        });
                    }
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
                const confirmed = await UI.showConfirmDialog(
                    'Reverter este sub-alvo para uma observação comum?',
                    { title: 'Reverter sub-alvo', confirmText: 'Reverter' }
                );
                if (!confirmed) break;
                const obsIdx = parseInt(obsIndex, 10);
                const originalSubTarget = { ...target.observations[obsIdx] };
                const updatedObservation = { ...originalSubTarget, isSubTarget: false };
                delete updatedObservation.subTargetTitle;
                delete updatedObservation.subTargetStatus;
                delete updatedObservation.interactionCount;
                delete updatedObservation.subObservations;
                target.observations[obsIdx] = updatedObservation;
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIdx, updatedObservation);
                    UI.showToast('Sub-alvo revertido para observação.', 'info');
                    requestSync(id);
                } catch (error) {
                    target.observations[obsIdx] = originalSubTarget;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Erro ao reverter. A alteração foi desfeita.', 'error');
                }
                break;
            }
            case 'resolve-sub-target': {
                const confirmed = await UI.showConfirmDialog(
                    'Marcar este sub-alvo como respondido?',
                    { title: 'Sub-alvo respondido', confirmText: 'Marcar respondido' }
                );
                if (!confirmed) break;
                const obsIdx = parseInt(obsIndex, 10);
                const originalSubTarget = { ...target.observations[obsIdx] };
                const updatedObservation = { subTargetStatus: 'resolved' };
                Object.assign(target.observations[obsIdx], updatedObservation);
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.updateObservationInTarget(state.user.uid, id, isArchived, obsIdx, updatedObservation);
                    UI.showToast('Sub-alvo marcado como respondido!', 'success');
                    requestSync(id);
                } catch (error) {
                    target.observations[obsIdx] = originalSubTarget;
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Erro ao salvar. A alteração foi desfeita.', 'error');
                }
                break;
            }
            case 'add-sub-observation': {
                const text = await UI.showPromptDialog(
                    'Digite a nova observação para este sub-alvo:',
                    '',
                    { title: 'Nova sub-observação', confirmText: 'Adicionar' }
                );
                if (!text || text.trim() === '') break;
                const obsIdx = parseInt(obsIndex, 10);
                const newSubObservation = { text: text.trim(), date: new Date() };
                const subTarget = target.observations[obsIdx];
                if (!Array.isArray(subTarget.subObservations)) subTarget.subObservations = [];
                subTarget.subObservations.push(newSubObservation);
                applyFiltersAndRender(panelId);
                applyDailyFiltersAndRender();
                try {
                    await Service.addSubObservationToTarget(state.user.uid, id, isArchived, obsIdx, newSubObservation);
                    UI.showToast('Observação adicionada ao sub-alvo.', 'success');
                    requestSync(id);
                } catch (error) {
                    subTarget.subObservations.pop();
                    applyFiltersAndRender(panelId);
                    applyDailyFiltersAndRender();
                    UI.showToast('Erro ao salvar. A alteração foi desfeita.', 'error');
                }
                break;
            }
        }
    });

    initializeFloatingNav(state);
});
