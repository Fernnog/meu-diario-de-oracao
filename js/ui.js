// ui.js
// Responsável por toda a manipulação do DOM e renderização da interface.
// Inclui escape XSS real, títulos em primeiro lugar, estados acessíveis,
// diálogos internos (substituindo confirm/prompt nativos) e suporte claro/escuro.

import {
    formatDateForDisplay,
    formatDateToISO,
    timeElapsed,
    calculateMilestones,
    escapeHTML,
    formatMultilineHTML
} from './utils.js';
import { MILESTONES } from './config.js';

const EDIT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>';

// --- Notificações Toast ---

/**
 * Exibe uma notificação toast no topo da tela (sem colidir com barra flutuante ou teclado).
 * @param {string} message
 * @param {'success' | 'error' | 'info'} [type='success']
 */
export function showToast(message, type = 'success') {
    const existingToast = document.querySelector('.app-toast');
    if (existingToast) existingToast.remove();

    const safeType = ['success', 'error', 'info'].includes(type) ? type : 'info';
    const toast = document.createElement('div');
    toast.className = `app-toast toast--${safeType}`;
    toast.setAttribute('role', safeType === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', safeType === 'error' ? 'assertive' : 'polite');

    const textSpan = document.createElement('span');
    textSpan.textContent = String(message ?? '');
    toast.appendChild(textSpan);

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'toast-close-btn';
    closeButton.textContent = '×';
    closeButton.setAttribute('aria-label', 'Fechar aviso');
    closeButton.onclick = () => {
        toast.classList.remove('is-visible');
        setTimeout(() => toast.remove(), 220);
    };
    toast.appendChild(closeButton);

    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));

    if (safeType !== 'error') {
        setTimeout(() => {
            toast.classList.remove('is-visible');
            setTimeout(() => {
                if (document.body.contains(toast)) toast.remove();
            }, 240);
        }, 3500);
    }
}

// --- Diálogos Internos Acessíveis (substituem confirm() e prompt() nativos) ---

function openAppDialog({ title, message, showInput = false, defaultValue = '', confirmText = 'Confirmar', cancelText = 'Cancelar', placeholder = '' }) {
    const modal = document.getElementById('appDialogModal');
    const titleEl = document.getElementById('appDialogTitle');
    const messageEl = document.getElementById('appDialogMessage');
    const inputWrap = document.getElementById('appDialogInputWrap');
    const inputEl = document.getElementById('appDialogInput');
    const confirmBtn = document.getElementById('appDialogConfirm');
    const cancelBtn = document.getElementById('appDialogCancel');

    if (!modal || !titleEl || !messageEl || !confirmBtn || !cancelBtn) {
        if (showInput) {
            return Promise.resolve(window.prompt(message, defaultValue));
        }
        return Promise.resolve(window.confirm(message));
    }

    const previousFocus = document.activeElement;
    titleEl.textContent = title || 'Confirmar ação';
    messageEl.textContent = message || '';
    confirmBtn.textContent = confirmText;
    cancelBtn.textContent = cancelText;

    if (inputWrap && inputEl) {
        inputWrap.style.display = showInput ? 'block' : 'none';
        inputEl.value = showInput ? (defaultValue ?? '') : '';
        inputEl.placeholder = placeholder || '';
    }

    modal.style.display = 'flex';

    return new Promise((resolve) => {
        const cleanup = () => {
            modal.style.display = 'none';
            confirmBtn.removeEventListener('click', onConfirm);
            cancelBtn.removeEventListener('click', onCancel);
            modal.removeEventListener('click', onBackdrop);
            document.removeEventListener('keydown', onKeydown);
            if (previousFocus && typeof previousFocus.focus === 'function') {
                previousFocus.focus();
            }
        };

        const onConfirm = () => {
            const result = showInput ? (inputEl ? inputEl.value : '') : true;
            cleanup();
            resolve(result);
        };

        const onCancel = () => {
            cleanup();
            resolve(showInput ? null : false);
        };

        const onBackdrop = (event) => {
            if (event.target === modal) onCancel();
        };

        const onKeydown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onCancel();
            } else if (event.key === 'Enter' && showInput && event.target === inputEl) {
                event.preventDefault();
                onConfirm();
            }
        };

        confirmBtn.addEventListener('click', onConfirm);
        cancelBtn.addEventListener('click', onCancel);
        modal.addEventListener('click', onBackdrop);
        document.addEventListener('keydown', onKeydown);

        requestAnimationFrame(() => {
            if (showInput && inputEl) {
                inputEl.focus();
                inputEl.select();
            } else {
                confirmBtn.focus();
            }
        });
    });
}

export function showConfirmDialog(message, options = {}) {
    return openAppDialog({
        title: options.title || 'Confirmar ação',
        message,
        showInput: false,
        confirmText: options.confirmText || 'Confirmar',
        cancelText: options.cancelText || 'Cancelar'
    });
}

export function showPromptDialog(message, defaultValue = '', options = {}) {
    return openAppDialog({
        title: options.title || 'Informar texto',
        message,
        showInput: true,
        defaultValue,
        placeholder: options.placeholder || '',
        confirmText: options.confirmText || 'Salvar',
        cancelText: options.cancelText || 'Cancelar'
    });
}

function isDateExpired(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) return false;
    const now = new Date();
    const todayUTCStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return date.getTime() < todayUTCStart.getTime();
}

// --- Observações e Sub-alvos ---

function createObservationsHTML(observations, parentTargetId, dailyTargetsData = {}, isEditingEnabled = false) {
    if (!Array.isArray(observations) || observations.length === 0) return '';

    const safeParentId = escapeHTML(parentTargetId);
    const subTargetItems = observations.filter(obs => obs.isSubTarget);
    const collapsibleItems = observations
        .filter(obs => !obs.isSubTarget)
        .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));

    const recentVisibleItems = collapsibleItems.slice(0, 3);
    const olderHiddenItems = collapsibleItems.slice(3);

    const renderObservation = (obs) => {
        const originalIndex = observations.indexOf(obs);
        const safeText = formatMultilineHTML(obs.text || '');

        if (obs.isSubTarget) {
            const isResolved = obs.subTargetStatus === 'resolved';
            const subTargetId = `${parentTargetId}_${originalIndex}`;
            const hasBeenPrayedToday = (dailyTargetsData.completed || []).some(t => t.targetId === subTargetId);
            const prayButtonText = hasBeenPrayedToday ? 'Orado ✓' : 'Orei!';
            const prayButtonClass = `btn pray-button ${hasBeenPrayedToday ? 'prayed' : ''}`;
            const prayButtonDisabled = hasBeenPrayedToday ? 'disabled' : '';
            const subTargetPrayButton = `<button type="button" class="${prayButtonClass}" data-action="pray-sub-target" data-id="${safeParentId}" data-obs-index="${originalIndex}" ${prayButtonDisabled}>${prayButtonText}</button>`;
            const hasSubObservations = Array.isArray(obs.subObservations) && obs.subObservations.length > 0;
            const demoteButtonDisabled = hasSubObservations ? 'disabled' : '';
            const demoteButtonTitle = hasSubObservations
                ? 'Não é possível reverter um sub-alvo que já possui observações.'
                : 'Reverter para observação comum';

            const editTitleIcon = isEditingEnabled
                ? `<button type="button" class="edit-icon" data-action="edit-sub-target-title" data-id="${safeParentId}" data-obs-index="${originalIndex}" aria-label="Editar título do sub-alvo" title="Editar título">${EDIT_SVG}</button>`
                : '';
            const editDetailsIcon = isEditingEnabled
                ? `<button type="button" class="edit-icon" data-action="edit-sub-target-details" data-id="${safeParentId}" data-obs-index="${originalIndex}" aria-label="Editar detalhes do sub-alvo" title="Editar detalhes">${EDIT_SVG}</button>`
                : '';

            let subObservationsHTML = '';
            if (hasSubObservations) {
                subObservationsHTML += '<div class="sub-observations-list">';
                const sortedSubObs = [...obs.subObservations].sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
                sortedSubObs.forEach(subObs => {
                    const originalSubObsIndex = obs.subObservations.indexOf(subObs);
                    const safeSubText = formatMultilineHTML(subObs.text || '');
                    const editSubObsIcon = isEditingEnabled
                        ? `<button type="button" class="edit-icon" data-action="edit-sub-observation" data-id="${safeParentId}" data-obs-index="${originalIndex}" data-sub-obs-index="${originalSubObsIndex}" aria-label="Editar sub-observação" title="Editar">${EDIT_SVG}</button>`
                        : '';
                    subObservationsHTML += `
                        <div class="sub-observation-item">
                            <strong>${formatDateForDisplay(subObs.date)}:</strong> ${safeSubText}${editSubObsIcon}
                        </div>`;
                });
                subObservationsHTML += '</div>';
            }

            return `
                <div class="observation-item sub-target ${isResolved ? 'resolved' : ''}">
                    <div class="sub-target-header">
                        <span class="sub-target-title">${escapeHTML(obs.subTargetTitle || 'Sub-alvo')}${editTitleIcon}</span>
                        ${isResolved ? '<span class="resolved-tag">Respondido</span>' : ''}
                    </div>
                    <p class="sub-target-body"><em>${safeText}</em>${editDetailsIcon}</p>
                    <div class="sub-target-origin">Origem: ${formatDateForDisplay(obs.date)}</div>
                    <div class="sub-target-footer">
                        ${!isResolved ? subTargetPrayButton : ''}
                        <div class="sub-target-actions">
                            ${!isResolved ? `
                                <button type="button" class="btn-small" data-action="add-sub-observation" data-id="${safeParentId}" data-obs-index="${originalIndex}">+ Observação</button>
                                <button type="button" class="btn-small resolve" data-action="resolve-sub-target" data-id="${safeParentId}" data-obs-index="${originalIndex}">Respondido</button>
                            ` : ''}
                            <button type="button" class="btn-small demote" data-action="demote-sub-target" data-id="${safeParentId}" data-obs-index="${originalIndex}" ${demoteButtonDisabled} title="${demoteButtonTitle}">Reverter</button>
                        </div>
                    </div>
                    ${subObservationsHTML}
                </div>`;
        }

        const editIcon = isEditingEnabled
            ? `<button type="button" class="edit-icon" data-action="edit-observation" data-id="${safeParentId}" data-obs-index="${originalIndex}" aria-label="Editar observação" title="Editar observação">${EDIT_SVG}</button>`
            : '';

        return `
            <div class="observation-item timeline-entry">
                <p><strong>${formatDateForDisplay(obs.date)}:</strong> ${safeText}${editIcon}</p>
                <div class="observation-actions">
                    <button type="button" class="btn-small promote" data-action="promote-observation" data-id="${safeParentId}" data-obs-index="${originalIndex}">Promover a sub-alvo</button>
                </div>
            </div>`;
    };

    let html = `
        <div class="observations-section">
            <div class="observations-header">
                <span class="observations-label">Histórico de registros</span>
            </div>`;

    if (subTargetItems.length > 0) {
        html += `<div class="sub-targets-group">${subTargetItems.map(renderObservation).join('')}</div>`;
    }

    if (collapsibleItems.length > 0) {
        html += '<div class="observations-timeline">';
        html += recentVisibleItems.map(renderObservation).join('');
        if (olderHiddenItems.length > 0) {
            html += `<div class="hidden-observations">${olderHiddenItems.map(renderObservation).join('')}</div>`;
            html += `<button type="button" class="toggle-observations-btn" data-action="toggle-observations" data-id="${safeParentId}" aria-expanded="false">Ver mais ${olderHiddenItems.length} ${olderHiddenItems.length === 1 ? 'antiga' : 'antigas'}</button>`;
        }
        html += '</div>';
    }

    return `${html}</div>`;
}

// --- Template de Cartão de Alvo (TÍTULO PRIMEIRO, METADADOS ABAIXO) ---

function createTargetHTML(target, config = {}, dailyTargetsData = {}) {
    const isEditingEnabled = config.isEditingEnabled === true;
    const safeId = escapeHTML(target.id);
    const safeTitle = escapeHTML(target.title || 'Sem título');

    let driveStatusHTML = '';
    if (config.showDriveStatus) {
        let icon = '';
        let title = '';
        let statusClass = '';
        let tagName = 'span';
        let actionAttribute = '';

        switch (target.driveStatus) {
            case 'syncing':
                icon = '↻';
                title = 'Sincronizando com o Google Drive...';
                statusClass = 'syncing';
                break;
            case 'error':
                icon = '!';
                title = 'Falha no backup com o Drive.';
                statusClass = 'error';
                break;
            case 'synced':
                icon = '✓';
                title = 'Backup sincronizado no Google Drive. Abrir documento.';
                statusClass = 'synced';
                if (target.googleDocId) {
                    tagName = 'a';
                    const safeDocId = encodeURIComponent(String(target.googleDocId));
                    actionAttribute = `href="https://docs.google.com/document/d/${safeDocId}" target="_blank" rel="noopener noreferrer"`;
                }
                break;
            case 'pending':
            default:
                icon = '·';
                title = 'Backup pendente no Drive.';
                statusClass = 'pending';
                break;
        }

        if (statusClass) {
            driveStatusHTML = `<${tagName} ${actionAttribute} class="drive-status-icon ${statusClass}" title="${escapeHTML(title)}" aria-label="${escapeHTML(title)}">${icon}</${tagName}>`;
        }
    }

    const editTitleIcon = isEditingEnabled
        ? `<button type="button" class="edit-icon" data-action="edit-title" data-id="${safeId}" aria-label="Editar título" title="Editar título">${EDIT_SVG}</button>`
        : '';
    const editDetailsIcon = isEditingEnabled
        ? `<button type="button" class="edit-icon" data-action="edit-details" data-id="${safeId}" aria-label="Editar detalhes" title="Editar detalhes">${EDIT_SVG}</button>`
        : '';

    const hasSubTargets = Array.isArray(target.observations) && target.observations.some(obs => obs.isSubTarget);
    const metaParts = [];
    if (config.showCategory && target.category) {
        metaParts.push(`<span class="category-tag">${escapeHTML(target.category)}</span>`);
    }
    const metaTextParts = [];
    if (config.showCreationDate) {
        metaTextParts.push(`Criado em ${formatDateForDisplay(target.date)}`);
    }
    if (hasSubTargets) {
        metaTextParts.push('<span title="Este alvo contém sub-alvos">Com sub-alvos</span>');
    }
    if (metaTextParts.length > 0) {
        metaParts.push(`<span class="target-meta-text">${metaTextParts.join('<span class="meta-sep" aria-hidden="true">·</span>')}</span>`);
    }
    if (config.showDeadline && target.hasDeadline && target.deadlineDate) {
        const expiredClass = isDateExpired(target.deadlineDate) ? 'expired' : '';
        metaParts.push(`<span class="deadline-tag ${expiredClass}">Prazo: ${formatDateForDisplay(target.deadlineDate)}</span>`);
    }
    if (config.showResolvedDate && target.resolved && target.resolutionDate) {
        metaParts.push(`<span class="resolved-tag">Respondido em ${formatDateForDisplay(target.resolutionDate)}</span>`);
    }

    const metaHTML = metaParts.length > 0 ? `<div class="target-meta">${metaParts.join('')}</div>` : '';
    const detailsText = target.details ? formatMultilineHTML(target.details) : 'Sem detalhes.';
    const detailsPara = config.showDetails
        ? `<p class="target-details">${detailsText}${editDetailsIcon}</p>`
        : '';
    const elapsedTimePara = config.showElapsedTime
        ? `<p class="target-sub-meta"><strong>Tempo decorrido:</strong> ${timeElapsed(target.date)}</p>`
        : '';
    const archivedDatePara = config.showArchivedDate && target.archivedDate
        ? `<p class="target-sub-meta"><strong>Arquivado em:</strong> ${formatDateForDisplay(target.archivedDate)}</p>`
        : '';
    const timeToResolutionPara = config.showTimeToResolution && target.date && target.resolutionDate
        ? `<p class="target-sub-meta"><strong>Tempo até resposta:</strong> ${timeElapsed(target.date, target.resolutionDate)}</p>`
        : '';

    let mainActionHTML = '';
    if (config.showPrayButton) {
        const hasBeenPrayedToday = (dailyTargetsData.completed || []).some(t => t.id === target.id);
        const prayButtonText = hasBeenPrayedToday ? 'Orado ✓' : 'Orei!';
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
        const priorityButtonText = target.isPriority ? 'Remover prioridade' : 'Priorizar';
        const buttons = [];

        if (config.showResolveButton) buttons.push(`<button type="button" class="btn resolved" data-action="resolve" data-id="${safeId}">Respondido</button>`);
        if (config.showAddObservationButton) buttons.push(`<button type="button" class="btn add-observation" data-action="toggle-observation" data-id="${safeId}">Observação</button>`);
        if (config.showTogglePriorityButton) buttons.push(`<button type="button" class="${priorityButtonClass}" data-action="toggle-priority" data-id="${safeId}">${priorityButtonText}</button>`);
        if (config.showEditCategoryButton) buttons.push(`<button type="button" class="btn edit-category" data-action="edit-category" data-id="${safeId}">Categoria</button>`);
        if (config.showEditDeadlineButton) buttons.push(`<button type="button" class="btn edit-deadline" data-action="edit-deadline" data-id="${safeId}">Prazo</button>`);
        if (config.showDownloadButton) buttons.push(`<button type="button" class="btn download" data-action="download-target-pdf" data-id="${safeId}">Baixar PDF</button>`);
        if (config.showArchiveButton) buttons.push(`<button type="button" class="btn archive" data-action="archive" data-id="${safeId}">Arquivar</button>`);
        if (config.showDeleteButton) buttons.push(`<button type="button" class="btn delete" data-action="delete-archived" data-id="${safeId}">Excluir</button>`);

        if (buttons.length > 0) {
            actionsHTML = `<div class="target-actions">${buttons.join('')}</div>`;
        }
    }

    const observationsHTML = config.showObservations
        ? createObservationsHTML(target.observations, target.id, dailyTargetsData, isEditingEnabled)
        : '';

    const formsHTML = config.showForms
        ? `<div class="add-observation-form" style="display:none;"></div>
           <div class="edit-category-form" style="display:none;"></div>`
        : '';

    return `
        <div class="target-header">
            <h3 class="target-title">${safeTitle}${editTitleIcon}</h3>
            ${driveStatusHTML}
        </div>
        ${metaHTML}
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
        section.style.display = 'none';
        container.innerHTML = '';
        return;
    }

    const dailySection = document.getElementById('dailySection');
    if (dailySection && dailySection.style.display !== 'none') {
        section.style.display = 'block';
    }
    container.innerHTML = '';

    const config = {
        showCreationDate: true, showCategory: true, showDeadline: true, showDetails: true,
        showObservations: true, showActions: false, showPrayButton: true,
        isPriorityPanel: true, showForms: true, isEditingEnabled: false,
        showDriveStatus: true
    };

    priorityTargets.forEach(target => {
        const div = document.createElement('article');
        const isCompleted = dailyTargetsData?.completed?.some(t => t.id === target.id);
        div.dataset.targetId = target.id;

        if (isCompleted) {
            div.className = 'target priority-target-item completed-target';
            div.innerHTML = `<h3>${escapeHTML(target.title || 'Alvo concluído')}</h3><span class="completed-status-label">Orado ✓</span>`;
        } else {
            div.className = 'target priority-target-item';
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
        }

        container.appendChild(div);
    });
}

export function renderTargets(targets, total, page, perPage, dailyTargetsData) {
    const container = document.getElementById('targetList');
    if (!container) return;
    container.innerHTML = '';

    if (targets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo ativo encontrado com os filtros atuais.</p>';
    } else {
        const config = {
            showCreationDate: true, showCategory: true, showDeadline: true, showDetails: true,
            showElapsedTime: true, showObservations: true, showActions: true,
            showResolveButton: true, showArchiveButton: true, showTogglePriorityButton: true,
            showAddObservationButton: true, showEditDeadlineButton: true, showEditCategoryButton: true,
            showDownloadButton: true, showForms: true, showPrayButton: false, isEditingEnabled: true,
            showDriveStatus: true
        };
        targets.forEach(target => {
            const div = document.createElement('article');
            div.className = 'target';
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    }
    renderPagination('mainPanel', page, total, perPage);
}

export function renderArchivedTargets(targets, total, page, perPage, dailyTargetsData) {
    const container = document.getElementById('archivedList');
    if (!container) return;
    container.innerHTML = '';

    if (targets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo arquivado encontrado.</p>';
    } else {
        targets.forEach(target => {
            const div = document.createElement('article');
            div.className = `target archived ${target.resolved ? 'resolved' : ''}`;
            div.dataset.targetId = target.id;

            const config = {
                showCreationDate: true, showCategory: true, showResolvedDate: true,
                showDetails: true, showArchivedDate: true, showObservations: true,
                showActions: true, showDeleteButton: true,
                showDownloadButton: true, showForms: true, isEditingEnabled: true,
                showDriveStatus: true
            };
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    }
    renderPagination('archivedPanel', page, total, perPage);
}

export function renderResolvedTargets(targets, total, page, perPage) {
    const container = document.getElementById('resolvedList');
    if (!container) return;
    container.innerHTML = '';

    if (targets.length === 0) {
        container.innerHTML = '<p class="empty-message">Nenhum alvo respondido encontrado.</p>';
    } else {
        const config = {
            showCategory: true, showCreationDate: true, showResolvedDate: true,
            showTimeToResolution: true, showDetails: true, showObservations: true,
            showActions: true, showDownloadButton: true,
            showForms: true, isEditingEnabled: true,
            showDriveStatus: true
        };
        targets.forEach(target => {
            const div = document.createElement('article');
            div.className = 'target resolved';
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config);
            container.appendChild(div);
        });
    }
    renderPagination('resolvedPanel', page, total, perPage);
}

export function renderDailyTargets(pending, completed, dailyTargetsData) {
    const container = document.getElementById('dailyTargets');
    if (!container) return;
    container.innerHTML = '';

    const searchInput = document.getElementById('searchDaily');
    const hasSearchTerm = Boolean(searchInput && searchInput.value.trim().length > 0);
    const hasActiveCategory = Boolean(document.querySelector('#dailyCategoryFilters .category-filter-pill.active'));
    const isFiltering = hasSearchTerm || hasActiveCategory;

    if (pending.length === 0 && completed.length === 0) {
        container.innerHTML = isFiltering
            ? '<p class="empty-message">Nenhum alvo de hoje corresponde aos filtros atuais.</p>'
            : '<p class="empty-message">Nenhum alvo selecionado para hoje. Use "+ Adicionar manual" ou "Sortear novos".</p>';
        return;
    }

    if (pending.length > 0) {
        const config = {
            showCreationDate: true, showCategory: true, showDeadline: true, showDetails: true,
            showObservations: true, showActions: false, showPrayButton: true,
            showForms: true, isEditingEnabled: false,
            showDriveStatus: true
        };
        pending.forEach(target => {
            const div = document.createElement('article');
            div.className = 'target';
            div.dataset.targetId = target.id;
            div.innerHTML = createTargetHTML(target, config, dailyTargetsData);
            container.appendChild(div);
        });
    } else if (completed.length > 0) {
        container.innerHTML = '<p class="empty-message">Você já orou por todos os alvos de hoje.</p>';
        if (!isFiltering) {
            displayCompletionPopup();
        }
    }

    if (completed.length > 0) {
        const completedTitle = document.createElement('h3');
        completedTitle.className = 'completed-section-title';
        completedTitle.textContent = `Concluídos hoje (${completed.length})`;
        container.appendChild(completedTitle);

        completed.forEach(target => {
            const div = document.createElement('div');
            const isSub = Boolean(target.isSubTarget);
            div.className = 'target completed-target';
            div.dataset.targetId = target.id || target.targetId;
            div.innerHTML = `<h3>${isSub ? '↳ ' : ''}${escapeHTML(target.title || 'Alvo concluído')}</h3><span class="completed-status-label">Orado ✓</span>`;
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
        paginationDiv.style.display = 'none';
        return;
    }

    paginationDiv.style.display = 'flex';
    paginationDiv.innerHTML = `
        <a href="#" class="page-link ${currentPage <= 1 ? 'disabled' : ''}" data-page="${currentPage - 1}" data-panel="${escapeHTML(panelId)}">« Anterior</a>
        <span>Página ${currentPage} de ${totalPages}</span>
        <a href="#" class="page-link ${currentPage >= totalPages ? 'disabled' : ''}" data-page="${currentPage + 1}" data-panel="${escapeHTML(panelId)}">Próxima »</a>
    `;
}

// --- Perseverança e Semana ---

export function updatePerseveranceUI(data, isNewRecord = false) {
    const { consecutiveDays = 0, recordDays = 0 } = data;
    const progressBar = document.getElementById('perseveranceProgressBar');
    const currentDaysEl = document.getElementById('currentDaysText');
    const recordDaysEl = document.getElementById('recordDaysText');
    const perseveranceSection = document.getElementById('perseveranceSection');
    const iconsContainer = document.getElementById('milestoneIconsArea');

    if (!progressBar || !currentDaysEl || !recordDaysEl || !perseveranceSection || !iconsContainer) return;

    perseveranceSection.style.display = 'block';

    const percentage = recordDays > 0 ? Math.min((consecutiveDays / recordDays) * 100, 100) : 0;
    progressBar.style.width = `${percentage}%`;
    currentDaysEl.textContent = consecutiveDays;
    recordDaysEl.textContent = recordDays;

    if (isNewRecord) {
        progressBar.classList.add('new-record-animation');
        setTimeout(() => progressBar.classList.remove('new-record-animation'), 2000);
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
    } else {
        iconsContainer.innerHTML = '<span class="milestone-legend" style="margin:0;">Primeiro marco em 7 dias</span>';
    }
}

export function updateWeeklyChart(data) {
    const { interactions = {} } = data;
    const now = new Date();
    const localDayOfWeek = now.getDay();
    const todayUTCStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const firstDayOfWeek = new Date(now);
    firstDayOfWeek.setDate(now.getDate() - localDayOfWeek);
    firstDayOfWeek.setHours(0, 0, 0, 0);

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
        const dateStringUTC = `${currentTickDate.getUTCFullYear()}-${String(currentTickDate.getUTCMonth() + 1).padStart(2, '0')}-${String(currentTickDate.getUTCDate()).padStart(2, '0')}`;

        if (interactions[dateStringUTC]) {
            dayTick.classList.add('active');
        } else if (currentTickDate.getTime() < todayUTCStart.getTime()) {
            dayTick.classList.add('inactive');
        }
    }
}

export function resetPerseveranceUI() {
    updatePerseveranceUI({ consecutiveDays: 0, recordDays: 0 });
    const perseveranceSection = document.getElementById('perseveranceSection');
    if (perseveranceSection) perseveranceSection.style.display = 'none';
}

export function resetWeeklyChart() {
    updateWeeklyChart({});
}

// --- Alternância de Painéis e Estado da Aba Ativa ---

export function showPanel(panelId) {
    const allPanels = ['appContent', 'dailySection', 'mainPanel', 'archivedPanel', 'resolvedPanel', 'prioritySection'];
    const mainMenuElements = ['mainMenu', 'secondaryMenu'];
    const dailyRelatedElements = ['perseveranceStrip', 'weeklyPerseveranceChart', 'perseveranceSection', 'sectionSeparator'];

    [...allPanels, ...mainMenuElements, ...dailyRelatedElements].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    const panelEl = document.getElementById(panelId);
    if (panelEl) panelEl.style.display = 'block';

    const authSection = document.getElementById('authSection');
    const isLoggedIn = !authSection || authSection.classList.contains('hidden');
    if (isLoggedIn) {
        const mainMenu = document.getElementById('mainMenu');
        const secondaryMenu = document.getElementById('secondaryMenu');
        if (mainMenu) mainMenu.style.display = 'flex';
        if (secondaryMenu) secondaryMenu.style.display = 'flex';
    }

    document.querySelectorAll('#mainMenu .nav-tab').forEach(tab => {
        const isCurrent = tab.dataset.panel === panelId;
        tab.classList.toggle('is-active', isCurrent);
        if (isCurrent) {
            tab.setAttribute('aria-current', 'page');
        } else {
            tab.removeAttribute('aria-current');
        }
    });

    if (panelId === 'dailySection') {
        const strip = document.getElementById('perseveranceStrip');
        const weekly = document.getElementById('weeklyPerseveranceChart');
        const perseverance = document.getElementById('perseveranceSection');
        if (strip) strip.style.display = 'grid';
        if (weekly) weekly.style.display = 'block';
        if (perseverance) perseverance.style.display = 'block';

        const priorityList = document.getElementById('priorityTargetsList');
        const priorityEl = document.getElementById('prioritySection');
        if (priorityEl && priorityList && priorityList.children.length > 0) {
            priorityEl.style.display = 'block';
        }
    }
}

export function updatePriorityPanelState(isCompleted) {
    const section = document.getElementById('prioritySection');
    if (!section) return;
    section.classList.toggle('completed', Boolean(isCompleted));
}

// --- Formulários Inline ---

export function toggleAddObservationForm(targetId, targetCard) {
    const card = targetCard || document.querySelector(`[data-target-id="${CSS.escape(targetId)}"]`);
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
        const safeId = escapeHTML(targetId);
        formDiv.innerHTML = `
            <label>Nova observação
                <textarea class="obs-text-input" placeholder="Escreva sua anotação..." rows="3"></textarea>
            </label>
            <label>Data
                <input type="date" class="obs-date-input" value="${formatDateToISO(new Date())}">
            </label>
            <div class="inline-form-actions">
                <button type="button" class="btn btn-primary" data-action="add-new-observation" data-id="${safeId}">Salvar observação</button>
                <button type="button" class="btn cancel-btn" data-action="cancel-inline-form">Cancelar</button>
            </div>
        `;
        formDiv.style.display = 'block';
        formDiv.querySelector('.obs-text-input')?.focus();
    }
}

export function toggleEditCategoryForm(targetId, currentCategory = '', targetCard) {
    const card = targetCard || document.querySelector(`[data-target-id="${CSS.escape(targetId)}"]`);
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
        const categories = ['Família', 'Pessoal', 'Igreja', 'Trabalho', 'Sonho', 'Profético', 'Promessas', 'Esposa', 'Filhas', 'Ministério de Intercessão', 'Outros'];
        const optionsHTML = categories.map(cat =>
            `<option value="${escapeHTML(cat)}" ${cat === currentCategory ? 'selected' : ''}>${escapeHTML(cat)}</option>`
        ).join('');
        const safeId = escapeHTML(targetId);

        formDiv.innerHTML = `
            <label>Nova categoria
                <select class="cat-select-input">
                    <option value="">-- Nenhuma --</option>
                    ${optionsHTML}
                </select>
            </label>
            <div class="inline-form-actions">
                <button type="button" class="btn save-category-btn" data-action="save-category" data-id="${safeId}">Salvar categoria</button>
                <button type="button" class="btn cancel-category-btn" data-action="cancel-inline-form">Cancelar</button>
            </div>
        `;
        formDiv.style.display = 'block';
        formDiv.querySelector('.cat-select-input')?.focus();
    }
}

export function toggleEditForm(type, targetId, options = {}) {
    const { currentValue = '', obsIndex = -1, subObsIndex = -1, saveAction, eventTarget } = options;

    document.querySelectorAll('.inline-edit-form').forEach(form => form.remove());

    const targetCard = eventTarget
        ? eventTarget.closest('.target')
        : document.querySelector(`[data-target-id="${CSS.escape(targetId)}"]`);
    if (!targetCard) return;

    let targetNode = null;
    let insertionPoint = 'afterend';

    if (type === 'Deadline' || type === 'Category') {
        targetNode = eventTarget ? eventTarget.closest('.target-actions') : targetCard.querySelector('.target-actions');
    } else if (type === 'Title') {
        targetNode = eventTarget ? eventTarget.closest('.target-header') : targetCard.querySelector('.target-header');
    } else if (type === 'Details') {
        targetNode = eventTarget ? eventTarget.closest('.target-details') : targetCard.querySelector('.target-details');
    } else if (type === 'Observation' || type === 'SubTargetTitle' || type === 'SubTargetDetails') {
        targetNode = eventTarget
            ? eventTarget.closest('.observation-item')
            : targetCard.querySelector(`[data-id="${CSS.escape(targetId)}"][data-obs-index="${obsIndex}"]`)?.closest('.observation-item');
        insertionPoint = 'appendChild';
    } else if (type === 'SubObservation') {
        targetNode = eventTarget
            ? eventTarget.closest('.sub-observation-item')
            : targetCard.querySelector(`[data-id="${CSS.escape(targetId)}"][data-obs-index="${obsIndex}"][data-sub-obs-index="${subObsIndex}"]`)?.closest('.sub-observation-item');
        insertionPoint = 'appendChild';
    }

    if (!targetNode) return;

    const formDiv = document.createElement('div');
    formDiv.className = 'inline-edit-form';
    const safeId = escapeHTML(targetId);
    let inputElement = '';
    let removeButtonHTML = '';

    if (type === 'Deadline') {
        const currentDateValue = currentValue ? formatDateToISO(currentValue) : '';
        inputElement = `<label>Novo prazo<input type="date" class="inline-edit-input" value="${escapeHTML(currentDateValue)}"></label>`;
        removeButtonHTML = `<button type="button" class="btn-small remove-btn" data-action="remove-deadline" data-id="${safeId}">Remover prazo</button>`;
    } else {
        const isTextarea = type.includes('Details') || type.includes('Observation');
        inputElement = isTextarea
            ? `<textarea class="inline-edit-textarea" rows="3" placeholder="Digite aqui...">${escapeHTML(currentValue ?? '')}</textarea>`
            : `<input type="text" class="inline-edit-input" value="${escapeHTML(currentValue ?? '')}" placeholder="Digite o novo valor">`;
    }

    const finalSaveAction = escapeHTML(saveAction || `save-${type.toLowerCase().replace(' ', '-')}`);
    const obsIndexAttr = obsIndex > -1 ? `data-obs-index="${obsIndex}"` : '';
    const subObsIndexAttr = subObsIndex > -1 ? `data-sub-obs-index="${subObsIndex}"` : '';

    formDiv.innerHTML = `
        ${inputElement}
        <div class="form-actions">
            ${removeButtonHTML}
            <button type="button" class="btn-small cancel-btn" data-action="cancel-edit">Cancelar</button>
            <button type="button" class="btn-small save-btn" data-action="${finalSaveAction}" data-id="${safeId}" ${obsIndexAttr} ${subObsIndexAttr}>Salvar</button>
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

// --- Avisos e Modais ---

export function showExpiredTargetsToast(expiredTargets) {
    const toast = document.getElementById('expiredToast');
    const messageEl = document.getElementById('expiredToastMessage');
    const closeBtn = document.getElementById('closeExpiredToast');

    if (!toast || !messageEl || !closeBtn || expiredTargets.length === 0) return;

    const count = expiredTargets.length;
    messageEl.textContent = `Você tem ${count} alvo${count > 1 ? 's' : ''} com prazo vencido.`;
    toast.classList.remove('hidden');

    closeBtn.onclick = () => toast.classList.add('hidden');
    setTimeout(() => toast.classList.add('hidden'), 8000);
}

export function toggleManualTargetModal(show) {
    const modal = document.getElementById('manualTargetModal');
    if (!modal) return;

    modal.style.display = show ? 'flex' : 'none';
    if (show) {
        requestAnimationFrame(() => document.getElementById('manualTargetSearchInput')?.focus());
    } else {
        const input = document.getElementById('manualTargetSearchInput');
        if (input) input.value = '';
    }
}

export function renderManualSearchResults(results, searchTerm = '', suggestions = [], categories = []) {
    const container = document.getElementById('manualTargetSearchResults');
    const filtersContainer = document.getElementById('manualTargetCategoryFilters');
    if (!container || !filtersContainer) return;

    container.innerHTML = '';
    filtersContainer.innerHTML = '';

    if (categories.length > 0) {
        filtersContainer.innerHTML = categories.map(cat =>
            `<button type="button" class="category-filter-pill" data-action="filter-manual-by-category" data-category="${escapeHTML(cat)}">${escapeHTML(cat)}</button>`
        ).join('');
    }

    const renderItem = (target) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'manual-target-item';
        item.dataset.action = 'select-manual-target';
        item.dataset.id = target.id;

        const categoryTag = target.category ? `<span class="category-tag">${escapeHTML(target.category)}</span>` : '';
        item.innerHTML = `
            <span class="manual-target-item-head">
                <h4>${escapeHTML(target.title || 'Sem título')}</h4>
                ${categoryTag}
            </span>
            <span class="manual-target-item-desc">${escapeHTML(target.details || 'Sem detalhes.')}</span>
        `;
        container.appendChild(item);
    };

    if (searchTerm.trim() !== '') {
        if (results.length === 0) {
            container.innerHTML = '<p class="empty-message">Nenhum alvo encontrado com esse termo.</p>';
        } else {
            results.forEach(renderItem);
        }
    } else if (suggestions.length > 0) {
        container.innerHTML = '<h3>Sugestões recentes</h3>';
        suggestions.forEach(renderItem);
    } else {
        container.innerHTML = '<p class="empty-message">Digite para buscar ou escolha uma categoria acima.</p>';
    }
}

export function toggleDateRangeModal(show) {
    const modal = document.getElementById('dateRangeModal');
    if (modal) {
        modal.style.display = show ? 'flex' : 'none';
        if (show) {
            const today = new Date();
            const lastMonth = new Date();
            lastMonth.setMonth(today.getMonth() - 1);
            const endEl = document.getElementById('endDate');
            const startEl = document.getElementById('startDate');
            if (endEl) endEl.value = formatDateToISO(today);
            if (startEl) startEl.value = formatDateToISO(lastMonth);
        }
    }
}

export function toggleCategoryModal(show, allTargets = []) {
    const modal = document.getElementById('categorySelectionModal');
    if (!modal) return;
    modal.style.display = show ? 'flex' : 'none';
    if (!show) return;

    const container = document.getElementById('categoryCheckboxesContainer');
    if (!container) return;
    container.innerHTML = '';

    const categories = [...new Set(allTargets.map(t => t.category).filter(Boolean))];
    if (categories.length === 0) {
        container.innerHTML = '<p>Nenhuma categoria encontrada nos seus alvos.</p>';
    } else {
        categories.sort().forEach(category => {
            const safeCat = escapeHTML(category);
            container.innerHTML += `
                <div class="category-checkbox-item">
                    <input type="checkbox" id="cat-${safeCat}" value="${safeCat}" checked>
                    <label for="cat-${safeCat}">${safeCat}</label>
                </div>
            `;
        });
    }
}

export function renderCategoryFilters(containerId, categories = []) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const actionName = containerId === 'dailyCategoryFilters' ? 'filter-daily-by-category' : 'filter-main-by-category';
    container.innerHTML = '';
    if (categories.length > 0) {
        container.innerHTML = [...categories].sort().map(cat =>
            `<button type="button" class="category-filter-pill" data-action="${actionName}" data-category="${escapeHTML(cat)}">${escapeHTML(cat)}</button>`
        ).join('');
    }
}

// --- Relatórios em Janela de Impressão (XSS protegido) ---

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
                bodyContent += `<h2 class="category-title">${escapeHTML(category)}</h2>`;
            }
            bodyContent += groupedTargets[category].map(target => {
                const obsList = Array.isArray(target.observations) && target.observations.length > 0
                    ? '<h4>Observações</h4><ul>' + target.observations.map(obs =>
                        `<li><strong>${formatDateForDisplay(obs.date)}:</strong> ${formatMultilineHTML(obs.text || '')}</li>`
                    ).join('') + '</ul>'
                    : '';
                return `
                    <article class="target-view-item">
                        <h3>${escapeHTML(target.title || 'Sem título')}</h3>
                        <p><strong>Detalhes:</strong> ${formatMultilineHTML(target.details || 'N/A')}</p>
                        <p class="meta">Criado em ${formatDateForDisplay(target.date)}${target.category ? ` · ${escapeHTML(target.category)}` : ''}</p>
                        ${obsList}
                    </article>
                `;
            }).join('');
        }
    }

    if (!bodyContent) {
        bodyContent = '<p>Nenhum alvo encontrado para os filtros selecionados.</p>';
    }

    const safeTitle = escapeHTML(pageTitle || 'Alvos de Oração');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeTitle}</title>
    <style>
        body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 24px; line-height: 1.55; color: #221F1A; background: #EFECE5; }
        .sheet { max-width: 760px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E6E2D8; border-radius: 12px; padding: 24px; }
        .header { display: flex; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid #E6E2D8; padding-bottom: 12px; margin-bottom: 20px; }
        h1 { margin: 0; font-family: Georgia, serif; font-size: 1.4rem; }
        h2.category-title { font-family: Georgia, serif; font-size: 1.15rem; color: #7A4412; border-bottom: 1px solid #DFC39D; padding-bottom: 4px; margin-top: 24px; }
        .target-view-item { padding: 14px 0; border-bottom: 1px solid #E6E2D8; }
        .target-view-item:last-child { border-bottom: none; }
        h3 { margin: 0 0 6px; font-family: Georgia, serif; color: #221F1A; }
        p { margin: 4px 0; color: #534C43; }
        .meta { font-size: 0.82rem; color: #665E53; }
        ul { margin: 8px 0 0; padding-left: 18px; color: #534C43; }
        .print-button { padding: 8px 14px; font-size: 0.875rem; background: #8A4F16; color: #FFFFFF; border: none; border-radius: 8px; cursor: pointer; }
        @media print { body { background: #FFFFFF; margin: 0; } .sheet { border: none; padding: 0; } .no-print { display: none !important; } }
    </style>
</head>
<body>
    <div class="sheet">
        <div class="header">
            <h1>${safeTitle}</h1>
            <button class="print-button no-print" onclick="window.print()">Imprimir</button>
        </div>
        ${bodyContent}
    </div>
</body>
</html>`;
}

export function generatePerseveranceReportHTML(data) {
    const consecutiveDays = Number(data.consecutiveDays) || 0;
    const recordDays = Number(data.recordDays) || 0;
    const milestonesHTML = MILESTONES.map(milestone => {
        if (consecutiveDays >= milestone.days) {
            return `<li class="achieved">${escapeHTML(milestone.icon)} ${escapeHTML(milestone.name)} (${milestone.days} dias) — <strong>Atingido</strong></li>`;
        }
        return `<li class="pending">${escapeHTML(milestone.icon)} ${escapeHTML(milestone.name)} (${milestone.days} dias) — faltam ${milestone.days - consecutiveDays} dia(s)</li>`;
    }).join('');

    const historyHTML = Array.isArray(data.interactionDates) && data.interactionDates.length > 0
        ? data.interactionDates.map(dateStr => `<li>${formatDateForDisplay(new Date(`${dateStr}T12:00:00Z`))}</li>`).join('')
        : '<li>Nenhuma interação registrada na semana atual.</li>';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Relatório de Perseverança Pessoal</title>
    <style>
        body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 24px; background: #EFECE5; color: #221F1A; }
        .container { max-width: 720px; margin: auto; padding: 28px; background: #FFFFFF; border: 1px solid #E6E2D8; border-radius: 12px; }
        h1 { margin: 0 0 18px; font-family: Georgia, serif; color: #221F1A; border-bottom: 1px solid #E6E2D8; padding-bottom: 12px; }
        h2 { margin: 22px 0 10px; font-family: Georgia, serif; font-size: 1.15rem; color: #7A4412; }
        .stat-item { font-size: 0.98rem; margin-bottom: 8px; color: #534C43; }
        ul { list-style: none; padding: 0; margin: 0; }
        li { background: #F7F5F0; border-left: 3px solid #CEC7B8; margin-bottom: 6px; padding: 10px 14px; border-radius: 6px; color: #221F1A; }
        li.achieved { border-left-color: #2D6A4F; background: #EEF6F1; }
    </style>
</head>
<body>
    <div class="container">
        <h1>Relatório de Perseverança Pessoal</h1>
        <h2>Resumo geral</h2>
        <div class="stat-item"><strong>Sequência atual:</strong> ${consecutiveDays} dia(s)</div>
        <div class="stat-item"><strong>Recorde pessoal:</strong> ${recordDays} dia(s)</div>
        <div class="stat-item"><strong>Última interação:</strong> ${escapeHTML(data.lastInteractionDate || 'Nenhuma')}</div>
        <h2>Marcos da sequência atual</h2>
        <ul>${milestonesHTML}</ul>
        <h2>Interações recentes (semana atual)</h2>
        <ul>${historyHTML}</ul>
    </div>
</body>
</html>`;
}

export function displayCompletionPopup() {
    const popup = document.getElementById('completionPopup');
    const verses = [
        '“Entrega o teu caminho ao Senhor; confia nele, e ele tudo fará.” — Salmos 37:5',
        '“Orai sem cessar.” — 1 Tessalonicenses 5:17',
        '“Pedi, e dar-se-vos-á; buscai, e encontrareis; batei, e abrir-se-vos-á.” — Mateus 7:7'
    ];
    if (!popup) return;
    popup.style.display = 'flex';
    const popupVerseEl = popup.querySelector('#popupVerse');
    if (popupVerseEl) {
        popupVerseEl.textContent = verses[Math.floor(Math.random() * verses.length)];
    }
    const closeBtn = popup.querySelector('#closePopup');
    if (closeBtn) closeBtn.onclick = () => { popup.style.display = 'none'; };
}

// --- Autenticação e Status do Drive ---

export function updateAuthUI(user) {
    const loginIconWrapper = document.getElementById('loginIconWrapper');
    const emailAuthContainer = document.getElementById('emailAuthContainer');
    const authSection = document.getElementById('authSection');
    const userStatusTop = document.getElementById('userStatusTop');
    const btnLogoutTop = document.getElementById('btnLogoutTop');
    const btnConnectDrive = document.getElementById('btnConnectDrive');
    const driveStatusTop = document.getElementById('driveStatusTop');

    if (user) {
        if (authSection) authSection.classList.add('hidden');
        if (userStatusTop) {
            userStatusTop.textContent = 'Logado';
            userStatusTop.style.display = 'inline-flex';
        }
        if (btnLogoutTop) btnLogoutTop.style.display = 'inline-flex';
    } else {
        if (authSection) authSection.classList.remove('hidden');
        if (loginIconWrapper) loginIconWrapper.style.display = 'inline-flex';
        if (emailAuthContainer) emailAuthContainer.style.display = 'none';
        if (userStatusTop) userStatusTop.style.display = 'none';
        if (btnLogoutTop) btnLogoutTop.style.display = 'none';
        if (btnConnectDrive) btnConnectDrive.style.display = 'none';
        if (driveStatusTop) driveStatusTop.style.display = 'none';
    }
}

export function updateDriveStatusUI(status, message) {
    const driveStatusTop = document.getElementById('driveStatusTop');
    const btnConnectDrive = document.getElementById('btnConnectDrive');
    if (!driveStatusTop || !btnConnectDrive) return;

    const authSection = document.getElementById('authSection');
    const isLoggedOut = authSection && !authSection.classList.contains('hidden');

    driveStatusTop.style.display = 'none';
    btnConnectDrive.style.display = 'none';

    if (isLoggedOut) return;

    switch (status) {
        case 'connected':
            driveStatusTop.textContent = message || 'Drive conectado ✓';
            driveStatusTop.className = 'top-pill-btn drive-status-top';
            driveStatusTop.style.display = 'inline-flex';
            break;
        case 'error':
            driveStatusTop.textContent = message || 'Erro no Drive';
            driveStatusTop.className = 'top-pill-btn drive-status-top error';
            driveStatusTop.style.display = 'inline-flex';
            btnConnectDrive.style.display = 'inline-flex';
            break;
        case 'syncing':
            driveStatusTop.textContent = message || 'Sincronizando...';
            driveStatusTop.className = 'top-pill-btn drive-status-top syncing';
            driveStatusTop.style.display = 'inline-flex';
            break;
        case 'disconnected':
        default:
            btnConnectDrive.style.display = 'inline-flex';
            break;
    }
}

export function updateVersionInfo(version) {
    const versionEl = document.getElementById('versionInfo');
    if (versionEl) {
        versionEl.textContent = `v${version}`;
        versionEl.style.display = 'inline-block';
    }
}

export function toggleChangelogModal(show) {
    const modal = document.getElementById('changelogModal');
    if (modal) modal.style.display = show ? 'flex' : 'none';
}

export function showChangelogModal(currentVersion, changelogObject = {}) {
    const titleEl = document.getElementById('changelogModalTitle');
    const bodyEl = document.getElementById('changelogModalBody');
    if (!titleEl || !bodyEl) return;

    titleEl.textContent = 'Histórico de novidades';
    const sortedVersions = Object.keys(changelogObject).sort().reverse();
    let fullHistoryHtml = '';

    if (sortedVersions.length > 0) {
        sortedVersions.forEach(version => {
            const changes = changelogObject[version];
            if (Array.isArray(changes) && changes.length > 0) {
                fullHistoryHtml += `<h3>Versão ${escapeHTML(version)}</h3>`;
                fullHistoryHtml += '<ul>' + changes.map(change => `<li>${escapeHTML(change)}</li>`).join('') + '</ul>';
            }
        });
        bodyEl.innerHTML = fullHistoryHtml;
    } else {
        bodyEl.innerHTML = '<p>Nenhum histórico de alterações foi encontrado.</p>';
    }

    toggleChangelogModal(true);
}

// --- Busca com Botão Limpar e Tecla ESC ---

export function setupClearableSearchInputs() {
    document.querySelectorAll('.search-input-wrapper').forEach(wrapper => {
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
            if (event.key === 'Escape' && input.value.length > 0) {
                event.preventDefault();
                clearInput();
            }
        });

        toggleBtn();
    });
}
