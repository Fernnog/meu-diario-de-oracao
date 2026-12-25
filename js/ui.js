// ui.js
// Camada de visualização: manipulação segura do DOM, SVG lineares, acessibilidade e temas.

import { formatDateForDisplay, formatDateToISO, timeElapsed, calculateMilestones } from './utils.js';
import { MILESTONES } from './config.js';

// --- Ícones SVG lineares inline (chrome/UI) ---
const ICON_STAR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
const ICON_SUN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="5"></line><line x1="12" y1="19" x2="12" y2="22"></line><line x1="4.22" y1="4.22" x2="6.34" y2="6.34"></line><line x1="17.66" y1="17.66" x2="19.78" y2="19.78"></line><line x1="2" y1="12" x2="5" y2="12"></line><line x1="19" y1="12" x2="22" y2="12"></line></svg>';
const ICON_LINK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';
const ICON_TARGET = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="5"></circle><circle cx="12" cy="12" r="1"></circle></svg>';
const ICON_EDIT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>';
const ICON_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
const ICON_ALERT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
const ICON_SYNC = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path><polyline points="21 3 21 8 16 8"></polyline></svg>';
const ICON_CLOUD = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>';
const ICON_MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
const ICON_SUN_TOGGLE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="5"></line><line x1="12" y1="19" x2="12" y2="22"></line><line x1="4.22" y1="4.22" x2="6.34" y2="6.34"></line><line x1="17.66" y1="17.66" x2="19.78" y2="19.78"></line><line x1="2" y1="12" x2="5" y2="12"></line><line x1="19" y1="12" x2="22" y2="12"></line><line x1="4.22" y1="19.78" x2="6.34" y2="17.66"></line><line x1="17.66" y1="6.34" x2="19.78" y2="4.22"></line></svg>';

const CATEGORIES_LIST = [
    'Família', 'Pessoal', 'Igreja', 'Trabalho', 'Sonho',
    'Profético', 'Promessas', 'Esposa', 'Filhas',
    'Ministério de Intercessão', 'Outros'
];

// --- Segurança / Escape HTML ---
export function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// --- Tema Claro / Escuro ---
export function getActiveTheme() {
    const explicit = document.documentElement.getAttribute('data-theme');
    if (explicit === 'dark' || explicit === 'light') return explicit;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function initThemeToggle(buttonId = 'btnThemeToggle') {
    const btn = document.getElementById(buttonId);
    if (!btn) return;

    const renderButton = () => {
        const isDark = getActiveTheme() === 'dark';
        btn.innerHTML = isDark ? ICON_SUN_TOGGLE : ICON_MOON;
        const label = isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro';
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
    };

    renderButton();

    btn.addEventListener('click', () => {
        const nextTheme = getActiveTheme() === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', nextTheme);
        try {
            localStorage.setItem('prayerDiaryTheme', nextTheme);
        } catch (e) {
            // Sem persistência caso o navegador bloqueie storage
        }
        renderButton();
    });

    if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => {
            if (!document.documentElement.getAttribute('data-theme')) {
                renderButton();
            }
        };
        if (typeof mq.addEventListener === 'function') {
            mq.addEventListener('change', onChange);
        }
    }
}

// --- Notificações Toast ---
export function showToast(message, type = 'success') {
    const existingToast = document.querySelector('.app-toast');
    if (existingToast) {
        existingToast.remove();
    }

    const toast = document.createElement('div');
    toast.className = `app-toast toast--${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');

    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    if (type === 'error') {
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'toast-close-btn';
        closeButton.setAttribute('aria-label', 'Fechar notificação');
        closeButton.textContent = '×';
        closeButton.onclick = () => {
            toast.classList.remove('is-visible');
            setTimeout(() => toast.remove(), 300);
        };
        toast.appendChild(closeButton);
    }

    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('is-visible'), 10);

    if (type !== 'error') {
        setTimeout(() => {
            toast.classList.remove('is-visible');
            setTimeout(() => {
                if (document.body.contains(toast)) {
                    document.body.removeChild(toast);
                }
            }, 300);
        }, 3500);
    }
}

function isDateExpired(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) return false;
    const now = new Date();
    const todayLocalStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const deadlineLocal = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return deadlineLocal.getTime() < todayLocalStart.getTime();
}

export function formatOldObservationsLabel(count) {
    return count === 1
        ? 'Ver mais 1 observação antiga'
        : `Ver mais ${count} observações antigas`;
}

// --- Observações & Sub-alvos ---
function createObservationsHTML(observations, parentTargetId, dailyTargetsData = {}, isEditingEnabled = false, isReadOnly = false) {
    if (!Array.isArray(observations) || observations.length === 0) return '';

    const alwaysVisibleItems = observations.filter(obs => obs.isSubTarget);
    const collapsibleItems = observations
        .filter(obs => !obs.isSubTarget)
        .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));

    const recentVisibleItems = collapsibleItems.slice(0, 3);
    const olderHiddenItems = collapsibleItems.slice(3);

    let html = '<div class="observations">';

    const renderObservation = (obs) => {
        const originalIndex = observations.indexOf(obs);
        const safeText = escapeHtml(obs.text || '');

        if (obs.isSubTarget) {
            const isResolved = obs.subTargetStatus === 'resolved';
            const subTargetId = `${parentTargetId}_${originalIndex}`;
            const hasBeenPrayedToday = (dailyTargetsData?.completed || []).some(t => t.targetId === subTargetId);
            const prayButtonText = hasBeenPrayedToday ? '✓ Orado!' : 'Orei!';
            const prayButtonClass = `btn pray-button ${hasBeenPrayedToday ? 'prayed' : ''}`;
            const prayButtonDisabled = hasBeenPrayedToday ? 'disabled' : '';
            const safeSubTitle = escapeHtml(obs.subTargetTitle || '');

            const subTargetPrayButton = (!isResolved && !isReadOnly)
                ? `<button type="button" class="${prayButtonClass}" data-action="pray-sub-target" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}" ${prayButtonDisabled}>${prayButtonText}</button>`
                : '';

            const hasSubObservations = Array.isArray(obs.subObservations) && obs.subObservations.length > 0;
            const demoteButtonDisabled = hasSubObservations ? 'disabled' : '';
            const demoteButtonTitle = hasSubObservations
                ? 'Não é possível reverter um sub-alvo que já possui observações.'
                : 'Reverter para observação comum';

            let subTargetActions = '';
            if (isResolved) {
                subTargetActions = '<span class="resolved-tag">Respondido</span>';
            } else if (!isReadOnly) {
                subTargetActions = `
                    <button type="button" class="btn-small" data-action="add-sub-observation" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}">+ Observação</button>
                    <button type="button" class="btn-small resolve" data-action="resolve-sub-target" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}">Marcar Respondido</button>
                    <button type="button" class="btn-small demote" data-action="demote-sub-target" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}" ${demoteButtonDisabled} title="${escapeHtml(demoteButtonTitle)}">Reverter</button>
                `;
            }

            const editTitleBtn = (isEditingEnabled && !isReadOnly)
                ? ` <button type="button" class="edit-icon" data-action="edit-sub-target-title" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}" aria-label="Editar título do sub-alvo" title="Editar título do sub-alvo">${ICON_EDIT}</button>`
                : '';
            const editDetailsBtn = (isEditingEnabled && !isReadOnly)
                ? ` <button type="button" class="edit-icon" data-action="edit-sub-target-details" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}" aria-label="Editar detalhe do sub-alvo" title="Editar detalhe do sub-alvo">${ICON_EDIT}</button>`
                : '';

            let subObservationsHTML = '';
            if (hasSubObservations) {
                subObservationsHTML += '<div class="sub-observations-list">';
                const sortedSubObs = [...obs.subObservations].sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
                sortedSubObs.forEach(subObs => {
                    const originalSubObsIndex = obs.subObservations.indexOf(subObs);
                    const safeSubText = escapeHtml(subObs.text || '');
                    const editSubObsBtn = (isEditingEnabled && !isReadOnly)
                        ? ` <button type="button" class="edit-icon" data-action="edit-sub-observation" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}" data-sub-obs-index="${originalSubObsIndex}" aria-label="Editar observação do sub-alvo" title="Editar">${ICON_EDIT}</button>`
                        : '';
                    subObservationsHTML += `
                        <div class="sub-observation-item">
                            <strong>${formatDateForDisplay(subObs.date)}:</strong> ${safeSubText}${editSubObsBtn}
                        </div>`;
                });
                subObservationsHTML += '</div>';
            }

            return `
                <div class="observation-item sub-target ${isResolved ? 'resolved' : ''}">
                    <div class="sub-target-header">
                        <span class="sub-target-title">${ICON_TARGET}<span>${safeSubTitle}</span>${editTitleBtn}</span>
                        <div class="observation-actions">${subTargetActions}</div>
                    </div>
                    <p>${safeText}${editDetailsBtn} <span class="creation-date-tag">(${formatDateForDisplay(obs.date)})</span></p>
                    ${subTargetPrayButton ? `<div class="target-main-action">${subTargetPrayButton}</div>` : ''}
                    ${subObservationsHTML}
                </div>`;
        }

        const editBtn = isEditingEnabled
            ? ` <button type="button" class="edit-icon" data-action="edit-observation" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}" aria-label="Editar observação" title="Editar observação">${ICON_EDIT}</button>`
            : '';
        const promoteAction = !isReadOnly
            ? `<div class="observation-actions">
                <button type="button" class="btn-small promote" data-action="promote-observation" data-id="${escapeHtml(parentTargetId)}" data-obs-index="${originalIndex}">Promover a Sub-Alvo</button>
               </div>`
            : '';

        return `
            <div class="observation-item">
                <p><strong>${formatDateForDisplay(obs.date)}</strong> — ${safeText}${editBtn}</p>
                ${promoteAction}
            </div>`;
    };

    [...alwaysVisibleItems, ...recentVisibleItems].forEach(obs => {
        html += renderObservation(obs);
    });

    if (olderHiddenItems.length > 0) {
        html += `<div class="hidden-observations" data-count="${olderHiddenItems.length}"><div class="hidden-observations-inner">`;
        olderHiddenItems.forEach(obs => {
            html += renderObservation(obs);
        });
        html += '</div></div>';
        html += `<button type="button" class="toggle-observations-btn" data-action="toggle-observations" data-id="${escapeHtml(parentTargetId)}" aria-expanded="false">${formatOldObservationsLabel(olderHiddenItems.length)}</button>`;
    }

    return html + '</div>';
}

// --- Template Engine de Alvos ---
function createTargetHTML(target, config = {}, dailyTargetsData = {}) {
    const isEditingEnabled = config.isEditingEnabled === true;
    const isReadOnly = config.isReadOnly === true;
    const safeId = escapeHtml(target.id);
    const safeTitle = escapeHtml(target.title || 'Sem Título');
    const safeCategory = escapeHtml(target.category || '');
    const safeDetails = escapeHtml(target.details || '');

    let driveStatusHTML = '';
    if (config.showDriveStatus && target.driveStatus) {
        let icon = '';
        let title = '';
        let statusClass = '';
        let tagName = 'span';
        let actionAttribute = '';

        switch (target.driveStatus) {
            case 'syncing':
                icon = ICON_SYNC;
                title = 'Sincronizando com o Google Drive...';
                statusClass = 'syncing';
                break;
            case 'error':
                icon = ICON_ALERT;
                title = target.driveErrorMessage ? `Falha no backup: ${escapeHtml(target.driveErrorMessage)}` : 'Falha no backup do Drive.';
                statusClass = 'error';
                break;
            case 'synced':
                icon = ICON_CHECK;
                title = 'Backup sincronizado no Google Drive. Clique para abrir.';
                statusClass = 'synced';
                if (target.googleDocId) {
                    tagName = 'a';
                    actionAttribute = `href="https://docs.google.com/document/d/${encodeURIComponent(target.googleDocId)}" target="_blank" rel="noopener noreferrer"`;
                }
                break;
            case 'pending':
                icon = ICON_CLOUD;
                title = 'Sincronização pendente com o Drive.';
                statusClass = 'pending';
                break;
        }

        if (statusClass) {
            driveStatusHTML = `<${tagName} ${actionAttribute} class="drive-status-icon ${statusClass}" title="${title}" aria-label="${title}">${icon}</${tagName}>`;
        }
    }

    const kindIconHTML = config.isPriorityPanel
        ? `<span class="target-kind-icon" title="Alvo prioritário">${ICON_STAR}</span>`
        : (config.isDailyCard ? `<span class="target-kind-icon" title="Alvo do dia">${ICON_SUN}</span>` : '');

    const hasSubTargets = Array.isArray(target.observations) && target.observations.some(obs => obs.isSubTarget);
    const subTargetIndicatorIcon = hasSubTargets
        ? `<span class="sub-target-indicator" title="Este alvo contém sub-alvos" aria-label="Contém sub-alvos">${ICON_LINK}</span>`
        : '';

    const categoryTag = config.showCategory && target.category
        ? `<span class="category-tag">${safeCategory}</span>`
        : '';

    let deadlineTag = '';
    if (config.showDeadline && target.hasDeadline && target.deadlineDate) {
        const expired = isDateExpired(target.deadlineDate);
        const deadlineLabel = expired ? 'Vencido em' : 'Até';
        deadlineTag = `<span class="deadline-tag ${expired ? 'expired' : ''}">${deadlineLabel} ${formatDateForDisplay(target.deadlineDate)}</span>`;
    }

    const resolvedTag = config.showResolvedDate && target.resolved && target.resolutionDate
        ? `<span class="resolved-tag">Respondido em ${formatDateForDisplay(target.resolutionDate)}</span>`
        : '';

    const creationTag = config.showCreationDate
        ? `<span class="creation-date-tag">Desde ${formatDateForDisplay(target.date)}</span>`
        : '';

    const metaParts = [kindIconHTML, subTargetIndicatorIcon, categoryTag, deadlineTag, resolvedTag, creationTag, driveStatusHTML].filter(Boolean);
    const metaHTML = metaParts.length > 0 ? `<div class="target-meta">${metaParts.join('')}</div>` : '';

    const editTitleBtn = isEditingEnabled
        ? `<button type="button" class="edit-icon" data-action="edit-title" data-id="${safeId}" aria-label="Editar título" title="Editar título">${ICON_EDIT}</button>`
        : '';

    const editDetailsBtn = isEditingEnabled
        ? ` <button type="button" class="edit-icon" data-action="edit-details" data-id="${safeId}" aria-label="Editar detalhes" title="Editar detalhes">${ICON_EDIT}</button>`
        : '';

    const detailsPara = (config.showDetails && target.details)
        ? `<p class="target-details">${safeDetails}${editDetailsBtn}</p>`
        : (config.showDetails && isEditingEnabled ? `<p class="target-details"><span class="creation-date-tag">Sem detalhes</span>${editDetailsBtn}</p>` : '');

    const elapsedTimePara = config.showElapsedTime
        ? `<p class="target-info-line"><strong>Tempo decorrido:</strong> ${timeElapsed(target.date)}</p>`
        : '';
    const archivedDatePara = config.showArchivedDate && target.archivedDate
        ? `<p class="target-info-line"><strong>Arquivado em:</strong> ${formatDateForDisplay(target.archivedDate)}</p>`
        : '';
    const timeToResolutionPara = config.showTimeToResolution && target.date && target.resolutionDate
        ? `<p class="target-info-line"><strong>Tempo até resposta:</strong> ${timeElapsed(target.date, target.resolutionDate)}</p>`
        : '';

    let mainActionHTML = '';
    if (config.showPrayButton) {
        const hasBeenPrayedToday = (dailyTargetsData?.completed || []).some(t => t.id === target.id);
        const prayButtonText = hasBeenPrayedToday ? '✓ Orado!' : 'Orei!';
        const prayButtonClass = `btn pray-button ${hasBeenPrayedToday ? 'prayed' : ''}`;
        const prayButtonDisabled = hasBeenPrayedToday ? 'disabled' : '';
        const prayAction = config.isPriorityPanel ? 'pray-priority' : 'pray';

        mainActionHTML = `
            <div class="target-main-action">
                <button type="button" class="${prayButtonClass}" data-action="${prayAction}" data-id="${safeId}" ${prayButtonDisabled}>${prayButtonText}</button>
            </div>
        `;
    }

    let actionsHTML = '';
    if (config.showActions) {
        const priorityButtonClass = `btn toggle-priority ${target.isPriority ? 'is-priority' : ''}`;
        const priorityButtonText = target.isPriority ? 'Remover Prioridade' : 'Marcar Prioridade';

        const resolveButton = config.showResolveButton
            ? `<button type="button" class="btn resolved" data-action="resolve" data-id="${safeId}">Respondido</button>` : '';
        const addObservationButton = config.showAddObservationButton
            ? `<button type="button" class="btn add-observation" data-action="toggle-observation" data-id="${safeId}">+ Observação</button>` : '';
        const togglePriorityButton = config.showTogglePriorityButton
            ? `<button type="button" class="${priorityButtonClass}" data-action="toggle-priority" data-id="${safeId}">${priorityButtonText}</button>` : '';
        const deleteButton = config.showDeleteButton
            ? `<button type="button" class="btn delete" data-action="delete-archived" data-id="${safeId}">Excluir</button>` : '';

        const editDeadlineButton = config.showEditDeadlineButton
            ? `<button type="button" class="btn edit-deadline" data-action="edit-deadline" data-id="${safeId}">Editar Prazo</button>` : '';
        const editCategoryButton = config.showEditCategoryButton
            ? `<button type="button" class="btn edit-category" data-action="edit-category" data-id="${safeId}">Editar Categoria</button>` : '';
        const archiveButton = config.showArchiveButton
            ? `<button type="button" class="btn archive" data-action="archive" data-id="${safeId}">Arquivar</button>` : '';
        const downloadButton = config.showDownloadButton
            ? `<button type="button" class="btn download" data-action="download-target-pdf" data-id="${safeId}">Exportar PDF</button>` : '';

        if (config.useMoreMenu && (editDeadlineButton || editCategoryButton || archiveButton || downloadButton)) {
            actionsHTML = `
                <div class="target-actions">
                    ${resolveButton}
                    ${addObservationButton}
                    ${togglePriorityButton}
                    <details class="card-more-actions">
                        <summary class="btn secondary-outline-btn">Mais opções ▾</summary>
                        <div class="card-more-dropdown">
                            ${editDeadlineButton}
                            ${editCategoryButton}
                            ${archiveButton}
                            ${downloadButton}
                        </div>
                    </details>
                </div>`;
        } else {
            actionsHTML = `
                <div class="target-actions">
                    ${resolveButton}
                    ${addObservationButton}
                    ${togglePriorityButton}
                    ${editDeadlineButton}
                    ${editCategoryButton}
                    ${archiveButton}
                    ${downloadButton}
                    ${deleteButton}
                </div>`;
        }
    }

    const observationsHTML = config.showObservations
        ? createObservationsHTML(target.observations, target.id, dailyTargetsData, isEditingEnabled, isReadOnly)
        : '';

    const formsHTML = config.showForms
        ? `<div class="add-observation-form" style="display:none;"></div><div class="edit-category-form" style="display:none;"></div>`
        : '';

    return `
        ${metaHTML}
        <h3 class="target-title"><span class="target-title-text">${safeTitle}</span>${editTitleBtn}</h3>
        ${detailsPara}
        ${mainActionHTML}
        ${elapsedTimePara}
        ${archivedDatePara}
        ${timeToResolutionPara}
        <div class="inline-edit-container"></div>
        ${observationsHTML}
        ${actionsHTML}
        ${formsHTML}
    `;
}

// --- Renderização de Listas ---
export function renderPriorityTargets(allActiveTargets, dailyTargetsData) {
    const container = document.getElementById('priorityTargetsList');
    const section = document.getElementById('prioritySection');
    if (!container || !section) return;

    const priorityTargets = allActiveTargets.filter(target => target.isPriority);
    if (priorityTargets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo prioritário definido.</p>';
        return;
    }

    container.innerHTML = '';
    const config = {
        showCreationDate: true, showCategory: true, showDeadline: true, showDetails: true,
        showObservations: true, showActions: false, showPrayButton: true,
        isPriorityPanel: true, showForms: false, isEditingEnabled: false,
        showDriveStatus: true
    };

    priorityTargets.forEach(target => {
        const div = document.createElement('div');
        const isCompleted = dailyTargetsData?.completed?.some(t => t.id === target.id);
        div.dataset.targetId = target.id;

        if (isCompleted) {
            div.className = 'target priority-target-item completed-target fade-in-item';
            div.innerHTML = `<h3>${ICON_CHECK} <span>${escapeHtml(target.title || 'Alvo concluído')}</span></h3>`;
        } else {
            div.className = 'target priority-target-item fade-in-item';
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
        }
        container.appendChild(div);
    });
}

export function renderTargets(targets, total, page, perPage, dailyTargetsData = {}) {
    const container = document.getElementById('targetList');
    if (!container) return;
    container.innerHTML = '';

    if (targets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo de oração encontrado com os filtros atuais.</p>';
    } else {
        const config = {
            showCreationDate: true, showCategory: true, showDeadline: true, showDetails: true,
            showElapsedTime: true, showObservations: true, showActions: true,
            showResolveButton: true, showArchiveButton: true, showTogglePriorityButton: true,
            showAddObservationButton: true, showEditDeadlineButton: true, showEditCategoryButton: true,
            showDownloadButton: true, showForms: true, showPrayButton: false, isEditingEnabled: true,
            showDriveStatus: true, useMoreMenu: true
        };
        targets.forEach(target => {
            const div = document.createElement('div');
            div.className = 'target fade-in-item';
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    }
    renderPagination('mainPanel', page, total, perPage);
}

export function renderArchivedTargets(targets, total, page, perPage, dailyTargetsData = {}) {
    const container = document.getElementById('archivedList');
    if (!container) return;
    container.innerHTML = '';

    if (targets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo arquivado encontrado.</p>';
    } else {
        const config = {
            showCreationDate: true, showCategory: true, showResolvedDate: true,
            showDetails: true, showArchivedDate: true, showObservations: true,
            showActions: true, showDeleteButton: true,
            showDownloadButton: true, showForms: true, isEditingEnabled: true,
            showDriveStatus: true, isReadOnly: true
        };
        targets.forEach(target => {
            const div = document.createElement('div');
            div.className = `target archived fade-in-item ${target.resolved ? 'resolved' : ''}`;
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    }
    renderPagination('archivedPanel', page, total, perPage);
}

export function renderResolvedTargets(targets, total, page, perPage, dailyTargetsData = {}) {
    const container = document.getElementById('resolvedList');
    if (!container) return;
    container.innerHTML = '';

    if (targets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo respondido encontrado.</p>';
    } else {
        const config = {
            showCreationDate: true, showDetails: true,
            showCategory: true, showResolvedDate: true, showTimeToResolution: true,
            showObservations: true, showActions: true, showDownloadButton: true,
            showForms: false, isEditingEnabled: true,
            showDriveStatus: true, isReadOnly: true
        };
        targets.forEach(target => {
            const div = document.createElement('div');
            div.className = 'target resolved fade-in-item';
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    }
    renderPagination('resolvedPanel', page, total, perPage);
}

export function renderDailyTargets(pending, completed, dailyTargetsData, options = {}) {
    const container = document.getElementById('dailyTargets');
    if (!container) return;
    container.innerHTML = '';

    const summaryEl = document.getElementById('dailySummaryCounter');
    if (summaryEl) {
        const totalPending = dailyTargetsData?.pending ? dailyTargetsData.pending.length : pending.length;
        const totalCompleted = dailyTargetsData?.completed ? dailyTargetsData.completed.length : completed.length;
        const pendLabel = totalPending === 1 ? 'pendente' : 'pendentes';
        const compLabel = totalCompleted === 1 ? 'concluído' : 'concluídos';
        summaryEl.textContent = `Hoje: ${totalPending} ${pendLabel} · ${totalCompleted} ${compLabel}`;
    }

    const searchInput = document.getElementById('searchDaily');
    const hasSearchTerm = Boolean(searchInput && searchInput.value.trim().length > 0);
    const hasActiveCategory = Boolean(document.querySelector('#dailyCategoryFilters .category-filter-pill.active'));
    const isFiltering = hasSearchTerm || hasActiveCategory;

    if (pending.length === 0 && completed.length === 0) {
        container.innerHTML = isFiltering
            ? '<p class="empty-message">Nenhum alvo encontrado com os filtros atuais.</p>'
            : '<p class="empty-message">Nenhum alvo de oração selecionado para hoje.</p>';
        return;
    }

    if (pending.length > 0) {
        const config = {
            showCreationDate: true, showCategory: true, showDeadline: true, showDetails: true,
            showObservations: true, showActions: false, showPrayButton: true,
            showForms: false, isEditingEnabled: false, isDailyCard: true,
            showDriveStatus: true
        };
        pending.forEach(target => {
            const div = document.createElement('div');
            div.className = 'target fade-in-item';
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    } else if (completed.length > 0) {
        container.innerHTML = '<p class="empty-message">Você já orou por todos os alvos de hoje!</p>';
        if (!isFiltering && options.allowCompletionPopup) {
            displayCompletionPopup();
        }
    }

    if (completed.length > 0) {
        const completedTitle = document.createElement('h3');
        completedTitle.className = 'completed-section-title';
        completedTitle.textContent = 'Concluídos Hoje';
        container.appendChild(completedTitle);

        completed.forEach(target => {
            const div = document.createElement('div');
            const isSub = target.isSubTarget;
            div.className = 'target completed-target fade-in-item';
            div.dataset.targetId = target.id || target.targetId;
            div.innerHTML = `<h3>${ICON_CHECK} <span>${isSub ? '↳ ' : ''}${escapeHtml(target.title || 'Alvo concluído')}</span></h3>`;
            container.appendChild(div);
        });
    }
}

// --- Paginação ---
export function renderPagination(panelId, currentPage, totalItems, itemsPerPage) {
    const paginationDiv = document.getElementById(`pagination-${panelId}`);
    if (!paginationDiv) return;

    const totalPages = Math.ceil(totalItems / itemsPerPage);
    if (totalPages <= 1) {
        paginationDiv.classList.add('is-hidden');
        return;
    }

    paginationDiv.classList.remove('is-hidden');
    const prevDisabled = currentPage <= 1;
    const nextDisabled = currentPage >= totalPages;
    paginationDiv.innerHTML = `
        <a href="#" class="page-link ${prevDisabled ? 'disabled' : ''}" data-page="${currentPage - 1}" data-panel="${panelId}" ${prevDisabled ? 'aria-disabled="true" tabindex="-1"' : ''}>« Anterior</a>
        <span>Página ${currentPage} de ${totalPages}</span>
        <a href="#" class="page-link ${nextDisabled ? 'disabled' : ''}" data-page="${currentPage + 1}" data-panel="${panelId}" ${nextDisabled ? 'aria-disabled="true" tabindex="-1"' : ''}>Próxima »</a>
    `;
}

// --- Perseverança & Semana ---
export function updatePerseveranceUI(data, isNewRecord = false) {
    const { consecutiveDays = 0, recordDays = 0 } = data || {};
    const progressBar = document.getElementById('perseveranceProgressBar');
    const progressBarEl = document.getElementById('progressBarElement');
    const currentDaysEl = document.getElementById('currentDaysText');
    const recordDaysEl = document.getElementById('recordDaysText');
    const perseveranceSection = document.getElementById('perseveranceSection');
    const dailyWorkspace = document.getElementById('dailyWorkspace');
    const iconsContainer = document.getElementById('milestoneIconsArea');

    if (!progressBar || !currentDaysEl || !recordDaysEl || !perseveranceSection || !iconsContainer) return;

    if (!dailyWorkspace || !dailyWorkspace.classList.contains('is-hidden')) {
        perseveranceSection.classList.remove('is-hidden');
    }

    const percentage = recordDays > 0 ? Math.min((consecutiveDays / recordDays) * 100, 100) : 0;
    progressBar.style.width = `${percentage}%`;
    currentDaysEl.textContent = consecutiveDays;
    recordDaysEl.textContent = recordDays;

    if (progressBarEl) {
        progressBarEl.setAttribute('aria-valuenow', String(consecutiveDays));
        progressBarEl.setAttribute('aria-valuemax', String(Math.max(recordDays, 1)));
    }

    if (isNewRecord) {
        showToast(`Novo recorde de perseverança: ${recordDays} ${recordDays === 1 ? 'dia' : 'dias'}!`, 'success');
    }

    const achievedMilestones = calculateMilestones(consecutiveDays);
    iconsContainer.innerHTML = '';

    if (achievedMilestones.length > 0) {
        achievedMilestones.forEach(ms => {
            const group = document.createElement('div');
            group.className = 'milestone-group';
            const iconSpan = document.createElement('span');
            iconSpan.className = 'milestone-icon';
            iconSpan.textContent = ms.icon;
            group.appendChild(iconSpan);
            if (ms.count > 1) {
                const counterSpan = document.createElement('span');
                counterSpan.className = 'milestone-counter';
                counterSpan.textContent = `×${ms.count}`;
                group.appendChild(counterSpan);
            }
            iconsContainer.appendChild(group);
        });
    } else if (recordDays > 0) {
        iconsContainer.innerHTML = `<span class="milestone-legend">Retome sua sequência hoje! Seu recorde é de ${recordDays} ${recordDays === 1 ? 'dia' : 'dias'}.</span>`;
    } else {
        iconsContainer.innerHTML = '<span class="milestone-legend">Comece hoje para conquistar seu primeiro marco.</span>';
    }
}

export function updateWeeklyChart(data) {
    const { interactions = {} } = data || {};
    const now = new Date();
    const localDayOfWeek = now.getDay();
    const todayLocalStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const firstDayOfWeek = new Date(todayLocalStart);
    firstDayOfWeek.setDate(todayLocalStart.getDate() - localDayOfWeek);

    for (let i = 0; i < 7; i++) {
        const dayTick = document.getElementById(`day-${i}`);
        if (!dayTick) continue;

        const dayContainer = dayTick.parentElement;
        if (dayContainer) dayContainer.classList.remove('current-day-container');
        dayTick.className = 'day-tick';

        if (i === localDayOfWeek) {
            dayTick.classList.add('current-day');
            if (dayContainer) dayContainer.classList.add('current-day-container');
        }

        const currentTickDate = new Date(firstDayOfWeek);
        currentTickDate.setDate(firstDayOfWeek.getDate() + i);

        const localKey = `${currentTickDate.getFullYear()}-${String(currentTickDate.getMonth() + 1).padStart(2, '0')}-${String(currentTickDate.getDate()).padStart(2, '0')}`;
        const utcKey = `${currentTickDate.getUTCFullYear()}-${String(currentTickDate.getUTCMonth() + 1).padStart(2, '0')}-${String(currentTickDate.getUTCDate()).padStart(2, '0')}`;

        if (interactions[localKey] || interactions[utcKey]) {
            dayTick.classList.add('active');
        } else if (currentTickDate.getTime() < todayLocalStart.getTime()) {
            dayTick.classList.add('inactive');
        }
    }
}

export function resetPerseveranceUI() {
    updatePerseveranceUI({ consecutiveDays: 0, recordDays: 0 });
    document.getElementById('perseveranceSection')?.classList.add('is-hidden');
}

export function resetWeeklyChart() {
    updateWeeklyChart({});
}

// --- Controle de Painéis ---
export function showPanel(panelId) {
    const authSection = document.getElementById('authSection');
    const dailyWorkspace = document.getElementById('dailyWorkspace');
    const mainMenu = document.getElementById('mainMenu');
    const secondaryMenu = document.getElementById('secondaryMenu');
    const weeklyChart = document.getElementById('weeklyPerseveranceChart');
    const perseveranceSection = document.getElementById('perseveranceSection');
    const prioritySection = document.getElementById('prioritySection');
    const dailySection = document.getElementById('dailySection');
    const otherPanels = ['appContent', 'mainPanel', 'archivedPanel', 'resolvedPanel'];

    if (dailyWorkspace) dailyWorkspace.classList.add('is-hidden');
    if (prioritySection) prioritySection.classList.add('is-hidden');
    if (dailySection) dailySection.classList.add('is-hidden');
    if (weeklyChart) weeklyChart.classList.add('is-hidden');
    if (perseveranceSection) perseveranceSection.classList.add('is-hidden');
    otherPanels.forEach(id => document.getElementById(id)?.classList.add('is-hidden'));

    const isAuthView = panelId === 'authSection';
    if (isAuthView) {
        authSection?.classList.remove('is-hidden');
        mainMenu?.classList.add('is-hidden');
        secondaryMenu?.classList.add('is-hidden');
    } else {
        authSection?.classList.add('is-hidden');
        mainMenu?.classList.remove('is-hidden');
        secondaryMenu?.classList.remove('is-hidden');
    }

    if (panelId === 'dailySection') {
        dailyWorkspace?.classList.remove('is-hidden');
        prioritySection?.classList.remove('is-hidden');
        dailySection?.classList.remove('is-hidden');
        weeklyChart?.classList.remove('is-hidden');
        perseveranceSection?.classList.remove('is-hidden');
    } else if (!isAuthView) {
        document.getElementById(panelId)?.classList.remove('is-hidden');
    }

    document.querySelectorAll('#mainMenu .nav-tab').forEach(btn => {
        const isActive = btn.dataset.panel === panelId;
        btn.classList.toggle('active', isActive);
        if (isActive) {
            btn.setAttribute('aria-current', 'page');
        } else {
            btn.removeAttribute('aria-current');
        }
    });
}

export function updatePriorityPanelState(isCompleted) {
    const section = document.getElementById('prioritySection');
    if (!section) return;
    section.classList.toggle('completed', Boolean(isCompleted));
}

// --- Formulários Inline ---
export function toggleAddObservationForm(targetId, targetCard) {
    const card = targetCard || document.querySelector(`[data-target-id="${targetId}"]`);
    if (!card) return;

    const formDiv = card.querySelector('.add-observation-form');
    if (!formDiv) return;

    const isVisible = formDiv.style.display === 'block';
    const catForm = card.querySelector('.edit-category-form');
    if (catForm) {
        catForm.style.display = 'none';
        catForm.innerHTML = '';
    }

    if (isVisible) {
        formDiv.style.display = 'none';
        formDiv.innerHTML = '';
    } else {
        formDiv.innerHTML = `
            <label>Nova observação:
                <textarea class="obs-text-input" placeholder="Escreva a atualização..." rows="3"></textarea>
            </label>
            <label>Data:
                <input type="date" class="obs-date-input" value="${formatDateToISO(new Date())}">
            </label>
            <div class="inline-edit-form-actions form-actions">
                <button type="button" class="btn cancel-btn" data-action="cancel-inline-form">Cancelar</button>
                <button type="button" class="btn save-obs-btn" data-action="add-new-observation" data-id="${escapeHtml(targetId)}">Salvar Observação</button>
            </div>
        `;
        formDiv.style.display = 'block';
        formDiv.querySelector('.obs-text-input')?.focus();
    }
}

export function toggleEditCategoryForm(targetId, currentCategory = '', targetCard) {
    const card = targetCard || document.querySelector(`[data-target-id="${targetId}"]`);
    if (!card) return;

    const formDiv = card.querySelector('.edit-category-form');
    if (!formDiv) return;

    const isVisible = formDiv.style.display === 'block';
    const obsForm = card.querySelector('.add-observation-form');
    if (obsForm) {
        obsForm.style.display = 'none';
        obsForm.innerHTML = '';
    }

    if (isVisible) {
        formDiv.style.display = 'none';
        formDiv.innerHTML = '';
    } else {
        const optionsHTML = CATEGORIES_LIST.map(cat =>
            `<option value="${escapeHtml(cat)}" ${cat === currentCategory ? 'selected' : ''}>${escapeHtml(cat)}</option>`
        ).join('');

        formDiv.innerHTML = `
            <label>Nova categoria:
                <select class="cat-select-input">
                    <option value="">Nenhuma</option>
                    ${optionsHTML}
                </select>
            </label>
            <div class="form-actions">
                <button type="button" class="btn cancel-category-btn" data-action="cancel-inline-form">Cancelar</button>
                <button type="button" class="btn save-category-btn" data-action="save-category" data-id="${escapeHtml(targetId)}">Salvar Categoria</button>
            </div>
        `;
        formDiv.style.display = 'block';
        formDiv.querySelector('.cat-select-input')?.focus();
    }
}

export function toggleEditForm(type, targetId, options = {}) {
    const { currentValue = '', obsIndex = -1, subObsIndex = -1, saveAction, eventTarget } = options;

    document.querySelectorAll('.inline-edit-form').forEach(form => form.remove());

    const targetCard = eventTarget ? eventTarget.closest('.target') : document.querySelector(`[data-target-id="${targetId}"]`);
    if (!targetCard) return;

    let targetNode = null;
    let insertionPoint = 'afterend';

    if (type === 'Deadline' || type === 'Category') {
        targetNode = eventTarget ? eventTarget.closest('.target-actions') : targetCard.querySelector('.target-actions');
    } else if (type === 'Title') {
        targetNode = eventTarget ? eventTarget.closest('h3') : targetCard.querySelector('h3');
    } else if (type === 'Details') {
        targetNode = eventTarget ? eventTarget.closest('.target-details') : targetCard.querySelector('.target-details');
    } else if (
        type === 'Observation' ||
        type === 'SubTargetTitle' ||
        type === 'SubTargetDetails' ||
        type === 'PromoteObservation' ||
        type === 'AddSubObservation'
    ) {
        targetNode = eventTarget
            ? eventTarget.closest('.observation-item')
            : targetCard.querySelector(`[data-id="${targetId}"][data-obs-index="${obsIndex}"]`)?.closest('.observation-item');
        insertionPoint = 'appendChild';
    } else if (type === 'SubObservation') {
        targetNode = eventTarget
            ? eventTarget.closest('.sub-observation-item')
            : targetCard.querySelector(`[data-id="${targetId}"][data-obs-index="${obsIndex}"][data-sub-obs-index="${subObsIndex}"]`)?.closest('.sub-observation-item');
        insertionPoint = 'appendChild';
    }

    if (!targetNode) return;

    const formDiv = document.createElement('div');
    formDiv.className = 'inline-edit-form';
    let inputElement = '';
    let removeButtonHTML = '';

    if (type === 'Deadline') {
        const currentDateValue = currentValue ? formatDateToISO(currentValue) : '';
        inputElement = `<label>Novo prazo:<input type="date" class="inline-edit-input" value="${currentDateValue}"></label>`;
        removeButtonHTML = `<button type="button" class="btn-small remove-btn" data-action="remove-deadline" data-id="${escapeHtml(targetId)}">Remover Prazo</button>`;
    } else if (type === 'PromoteObservation') {
        inputElement = `<label>Título do novo sub-alvo:<input type="text" class="inline-edit-input" value="${escapeHtml(currentValue)}" placeholder="Ex.: Resposta sobre a consulta"></label>`;
    } else if (type === 'AddSubObservation') {
        inputElement = `<label>Nova observação para este sub-alvo:<textarea class="inline-edit-textarea" rows="3" placeholder="Escreva a atualização..."></textarea></label>`;
    } else {
        const isTextarea = type.includes('Details') || type.includes('Observation');
        inputElement = isTextarea
            ? `<textarea class="inline-edit-textarea" rows="3" placeholder="Digite aqui...">${escapeHtml(currentValue ?? '')}</textarea>`
            : `<input type="text" class="inline-edit-input" value="${escapeHtml(currentValue ?? '')}" placeholder="Digite o novo valor">`;
    }

    const finalSaveAction = saveAction || `save-${type.toLowerCase().replace(/\s+/g, '-')}`;
    const obsIndexAttr = obsIndex > -1 ? `data-obs-index="${obsIndex}"` : '';
    const subObsIndexAttr = subObsIndex > -1 ? `data-sub-obs-index="${subObsIndex}"` : '';
    const saveLabel = type === 'PromoteObservation' ? 'Promover' : 'Salvar';

    formDiv.innerHTML = `
        ${inputElement}
        <div class="form-actions">
            ${removeButtonHTML}
            <button type="button" class="btn-small cancel-btn" data-action="cancel-edit">Cancelar</button>
            <button type="button" class="btn-small save-btn" data-action="${finalSaveAction}" data-id="${escapeHtml(targetId)}" ${obsIndexAttr} ${subObsIndexAttr}>${saveLabel}</button>
        </div>
    `;

    if (insertionPoint === 'appendChild') {
        targetNode.appendChild(formDiv);
    } else {
        targetNode.insertAdjacentElement(insertionPoint, formDiv);
    }

    const inputField = formDiv.querySelector('input, textarea');
    if (inputField) {
        inputField.focus();
        if (inputField.select && inputField.type === 'text') inputField.select();
    }
}

// --- Toasts & Modais ---
export function showExpiredTargetsToast(expiredTargets) {
    const toast = document.getElementById('expiredToast');
    const messageEl = document.getElementById('expiredToastMessage');
    const closeBtn = document.getElementById('closeExpiredToast');
    if (!toast || !messageEl || !closeBtn || expiredTargets.length === 0) return;

    const count = expiredTargets.length;
    messageEl.textContent = `Você tem ${count} ${count > 1 ? 'alvos com prazo vencido' : 'alvo com prazo vencido'}!`;
    toast.classList.remove('hidden');

    closeBtn.onclick = () => toast.classList.add('hidden');
    setTimeout(() => toast.classList.add('hidden'), 8000);
}

export function toggleManualTargetModal(show) {
    const modal = document.getElementById('manualTargetModal');
    if (!modal) return;
    modal.classList.toggle('is-hidden', !show);

    if (show) {
        setTimeout(() => document.getElementById('manualTargetSearchInput')?.focus(), 40);
    } else {
        const input = document.getElementById('manualTargetSearchInput');
        if (input) {
            input.value = '';
            const clearBtn = input.closest('.search-input-wrapper')?.querySelector('.clear-search-btn');
            if (clearBtn) clearBtn.style.display = 'none';
        }
    }
}

export function renderManualSearchResults(results, searchTerm = '', suggestions = [], categories = [], activeCategory = null) {
    const container = document.getElementById('manualTargetSearchResults');
    const filtersContainer = document.getElementById('manualTargetCategoryFilters');
    if (!container || !filtersContainer) return;

    container.innerHTML = '';
    filtersContainer.innerHTML = '';

    if (categories.length > 0) {
        filtersContainer.innerHTML = categories.sort().map(cat => {
            const isActive = cat === activeCategory;
            return `<button type="button" class="category-filter-pill ${isActive ? 'active' : ''}" aria-pressed="${isActive}" data-action="filter-manual-by-category" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
        }).join('');
    }

    const renderItem = (target) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'manual-target-item';
        item.dataset.action = 'select-manual-target';
        item.dataset.id = target.id;

        const categoryTag = target.category
            ? `<span class="category-tag">${escapeHtml(target.category)}</span>`
            : '';
        const detailText = target.details
            ? `<span class="manual-target-detail">${escapeHtml(target.details)}</span>`
            : '';

        item.innerHTML = `
            <span class="manual-target-item-head">
                <span class="manual-target-title">${escapeHtml(target.title || 'Sem Título')}</span>
                ${categoryTag}
            </span>
            ${detailText}
        `;
        container.appendChild(item);
    };

    if (searchTerm.trim() !== '' || activeCategory) {
        if (results.length === 0) {
            container.innerHTML = '<p>Nenhum alvo encontrado com os filtros atuais.</p>';
        } else {
            results.forEach(renderItem);
        }
    } else if (suggestions.length > 0) {
        const heading = document.createElement('h3');
        heading.textContent = 'Sugestões Recentes';
        container.appendChild(heading);
        suggestions.forEach(renderItem);
    } else {
        container.innerHTML = '<p>Digite para buscar ou selecione uma categoria acima.</p>';
    }
}

export function renderCategoryFilters(containerId, categories = [], activeCategory = null) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const actionName = containerId === 'dailyCategoryFilters'
        ? 'filter-daily-by-category'
        : 'filter-main-by-category';

    container.innerHTML = '';
    if (categories.length > 0) {
        container.innerHTML = categories.sort().map(cat => {
            const isActive = cat === activeCategory;
            return `<button type="button" class="category-filter-pill ${isActive ? 'active' : ''}" aria-pressed="${isActive}" data-action="${actionName}" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
        }).join('');
    }
}

// --- Relatórios em Nova Aba ---
export function generateViewHTML(targets, pageTitle, selectedCategories = []) {
    const groupedTargets = {};
    const useGrouping = selectedCategories.length > 0;

    if (useGrouping) {
        for (const category of [...selectedCategories].sort()) {
            groupedTargets[category] = [];
        }
        if (targets.some(t => !t.category)) {
            groupedTargets['Sem Categoria'] = [];
        }
    }

    for (const target of targets) {
        if (useGrouping) {
            const category = target.category || 'Sem Categoria';
            if (groupedTargets[category]) groupedTargets[category].push(target);
        } else {
            if (!groupedTargets.all) groupedTargets.all = [];
            groupedTargets.all.push(target);
        }
    }

    let bodyContent = '';
    const categoriesToRender = useGrouping ? Object.keys(groupedTargets) : ['all'];

    for (const category of categoriesToRender) {
        if (groupedTargets[category] && groupedTargets[category].length > 0) {
            if (useGrouping) {
                bodyContent += `<h2 class="category-title">${escapeHtml(category)}</h2>`;
            }
            bodyContent += groupedTargets[category].map(target => `
                <div class="target-view-item">
                    <h3>${escapeHtml(target.title || 'Sem Título')}</h3>
                    ${target.details ? `<p><strong>Detalhes:</strong> ${escapeHtml(target.details)}</p>` : ''}
                    <p><strong>Desde:</strong> ${formatDateForDisplay(target.date)}</p>
                    ${target.observations && target.observations.length > 0 ? '<h4>Observações</h4>' + createObservationsHTML(target.observations, target.id, {}, false, true) : ''}
                </div>
            `).join('');
        }
    }

    if (bodyContent === '') {
        bodyContent = '<p>Nenhum alvo encontrado para os filtros selecionados.</p>';
    }

    return `
        <!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${escapeHtml(pageTitle)}</title>
        <style>
            body { font-family: system-ui, -apple-system, sans-serif; margin: 24px auto; max-width: 740px; padding: 0 16px; line-height: 1.6; color: #231C16; background: #F7F3EC; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #8C4E12; padding-bottom: 12px; margin-bottom: 24px; gap: 12px; }
            h1 { font-family: Georgia, serif; margin: 0; font-size: 1.6rem; }
            h2.category-title { font-family: Georgia, serif; font-size: 1.25rem; color: #6E3B0B; border-bottom: 1px solid #DFC39D; padding-bottom: 4px; margin-top: 28px; }
            h3 { margin: 0 0 6px; color: #231C16; }
            h4 { margin: 12px 0 6px; color: #54493E; }
            p { margin: 4px 0; color: #54493E; }
            .target-view-item { margin-bottom: 14px; padding: 14px 16px; border: 1px solid #E2D9C8; border-radius: 8px; background: #FFFDF9; }
            .observations { margin-top: 8px; padding-left: 12px; border-left: 2px solid #E2D9C8; }
            .observation-item { font-size: 0.92rem; margin-bottom: 6px; }
            .print-button { padding: 8px 16px; font-size: 0.875rem; background: #8C4E12; color: #FFFDF9; border: none; border-radius: 6px; cursor: pointer; font-weight: 600; }
            @media print { body { background: #FFF; } .no-print { display: none !important; } }
        </style>
        </head><body>
            <div class="header no-print">
                <h1>${escapeHtml(pageTitle)}</h1>
                <button class="print-button" onclick="window.print()">Imprimir</button>
            </div>
            <div class="report-content">${bodyContent}</div>
        </body></html>
    `;
}

export function generatePerseveranceReportHTML(data) {
    const milestonesHTML = MILESTONES.map(milestone => {
        if (data.consecutiveDays >= milestone.days) {
            return `<li class="achieved">${milestone.icon} ${escapeHtml(milestone.name)} (${milestone.days} dias) — <strong>Atingido</strong></li>`;
        }
        return `<li class="pending">${milestone.icon} ${escapeHtml(milestone.name)} (${milestone.days} dias) — faltam ${milestone.days - data.consecutiveDays} dia(s)</li>`;
    }).join('');

    let historyHTML = '';
    if (data.interactionDates && data.interactionDates.length > 0) {
        historyHTML = data.interactionDates
            .map(dateStr => `<li>${formatDateForDisplay(new Date(dateStr + 'T12:00:00Z'))}</li>`)
            .join('');
    } else {
        historyHTML = '<li>Nenhuma interação registrada na semana atual.</li>';
    }

    return `
        <!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório de Perseverança Pessoal</title>
        <style>
            body { font-family: system-ui, -apple-system, sans-serif; margin: 24px auto; max-width: 720px; padding: 0 16px; background: #F7F3EC; color: #231C16; line-height: 1.6; }
            .container { padding: 28px; background: #FFFDF9; border: 1px solid #E2D9C8; border-radius: 12px; }
            h1 { font-family: Georgia, serif; text-align: center; border-bottom: 2px solid #8C4E12; padding-bottom: 12px; margin: 0 0 20px; }
            h2 { font-family: Georgia, serif; color: #54493E; border-bottom: 1px solid #E2D9C8; padding-bottom: 6px; margin-top: 24px; }
            .stat-item { font-size: 1rem; margin-bottom: 8px; font-variant-numeric: tabular-nums; }
            ul { list-style: none; padding: 0; margin: 0; }
            li { background: #F7F3EC; border-left: 3px solid #CBBFA9; margin-bottom: 8px; padding: 10px 14px; border-radius: 6px; }
            li.achieved { border-left-color: #3B613E; background: #E6EFE5; color: #27472A; }
        </style>
        </head><body>
        <div class="container">
            <h1>Relatório de Perseverança Pessoal</h1>
            <h2>Resumo Geral</h2>
            <div class="stat-item"><strong>Sequência atual:</strong> ${escapeHtml(data.consecutiveDays)} dia(s)</div>
            <div class="stat-item"><strong>Recorde pessoal:</strong> ${escapeHtml(data.recordDays)} dia(s)</div>
            <div class="stat-item"><strong>Última interação:</strong> ${escapeHtml(data.lastInteractionDate)}</div>
            <h2>Marcos da Sequência Atual</h2>
            <ul>${milestonesHTML}</ul>
            <h2>Interações Recentes (Semana Atual)</h2>
            <ul>${historyHTML}</ul>
        </div>
        </body></html>
    `;
}

export function displayCompletionPopup() {
    const popup = document.getElementById('completionPopup');
    const verses = [
        '“Entrega o teu caminho ao Senhor; confia nele, e ele tudo fará.” — Salmos 37:5',
        '“Orai sem cessar.” — 1 Tessalonicenses 5:17',
        '“Pedi, e dar-se-vos-á; buscai, e encontrareis; batei, e abrir-se-vos-á.” — Mateus 7:7'
    ];
    if (popup) {
        popup.classList.remove('is-hidden');
        const popupVerseEl = popup.querySelector('#popupVerse');
        if (popupVerseEl) {
            popupVerseEl.textContent = verses[Math.floor(Math.random() * verses.length)];
        }
        const closeBtn = popup.querySelector('#closePopup');
        if (closeBtn) {
            closeBtn.onclick = () => popup.classList.add('is-hidden');
            closeBtn.focus();
        }
    }
}

export function updateAuthUI(user) {
    const loginIconWrapper = document.getElementById('loginIconWrapper');
    const emailAuthContainer = document.getElementById('emailAuthContainer');
    const authSection = document.getElementById('authSection');
    const userStatusTop = document.getElementById('userStatusTop');
    const btnLogoutTop = document.getElementById('btnLogoutTop');

    if (user) {
        authSection?.classList.add('is-hidden');
        if (userStatusTop) {
            const label = user.email || 'Conta conectada';
            userStatusTop.textContent = label;
            userStatusTop.setAttribute('title', label);
            userStatusTop.classList.remove('is-hidden');
        }
        btnLogoutTop?.classList.remove('is-hidden');
    } else {
        authSection?.classList.remove('is-hidden');
        loginIconWrapper?.classList.remove('is-hidden');
        emailAuthContainer?.classList.add('is-hidden');
        userStatusTop?.classList.add('is-hidden');
        btnLogoutTop?.classList.add('is-hidden');
    }
}

export function updateDriveStatusUI(status, message) {
    const driveStatusTop = document.getElementById('driveStatusTop');
    const btnConnectDrive = document.getElementById('btnConnectDrive');
    if (!driveStatusTop || !btnConnectDrive) return;

    driveStatusTop.classList.add('is-hidden');
    driveStatusTop.classList.remove('error', 'syncing');
    btnConnectDrive.classList.add('is-hidden');

    switch (status) {
        case 'hidden':
            break;
        case 'connected':
            driveStatusTop.textContent = message || 'Drive sincronizado';
            driveStatusTop.classList.remove('is-hidden');
            break;
        case 'error':
            driveStatusTop.textContent = message || 'Erro no Drive';
            driveStatusTop.classList.add('error');
            driveStatusTop.classList.remove('is-hidden');
            btnConnectDrive.classList.remove('is-hidden');
            break;
        case 'syncing':
            driveStatusTop.textContent = message || 'Sincronizando...';
            driveStatusTop.classList.add('syncing');
            driveStatusTop.classList.remove('is-hidden');
            break;
        case 'disconnected':
        default:
            btnConnectDrive.classList.remove('is-hidden');
            break;
    }
}

export function setupClearableSearchInputs() {
    const wrappers = document.querySelectorAll('.search-input-wrapper');

    wrappers.forEach(wrapper => {
        const input = wrapper.querySelector('input');
        const clearBtn = wrapper.querySelector('.clear-search-btn');
        if (!input || !clearBtn) return;

        const toggleBtn = () => {
            clearBtn.style.display = input.value.trim().length > 0 ? 'flex' : 'none';
        };

        const clearInput = () => {
            input.value = '';
            toggleBtn();
            input.focus();
            input.dispatchEvent(new Event('input', { bubbles: true }));
        };

        input.addEventListener('input', toggleBtn);
        clearBtn.addEventListener('click', clearInput);
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && input.value.trim().length > 0) {
                event.preventDefault();
                event.stopPropagation();
                clearInput();
            }
        });

        toggleBtn();
    });
}
