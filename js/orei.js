// orei.js — Relatório por Alvo (contratos e navegação unificados)

import { initializeAuth, handleSignOut } from './auth.js';
import { fetchAllTargetsForReport, fetchInteractionCounts } from './firestore-service.js';
import { formatDateForDisplay, timeElapsed } from './utils.js';
import { escapeHtml, setupClearableSearchInputs, initThemeToggle } from './ui.js';

let currentReportPage = 1;
const itemsPerPage = 10;
let allTargetsForReport = [];
let filteredTargetsForReport = [];

function updateAuthUIReport(user) {
    const authStatus = document.getElementById('authStatusReport');
    const btnLogout = document.getElementById('btnLogoutReport');
    const mainMenu = document.getElementById('mainMenu');
    const mainReportContainer = document.getElementById('mainReportContainer');
    const unauthBox = document.getElementById('unauthenticatedReportBox');

    if (user) {
        authStatus.textContent = user.email || 'Conectado';
        authStatus.setAttribute('title', user.email || 'Conectado');
        btnLogout.classList.remove('is-hidden');
        mainMenu?.classList.remove('is-hidden');
        unauthBox?.classList.add('is-hidden');
        loadPerseveranceReport(user.uid);
    } else {
        authStatus.textContent = 'Desconectado';
        authStatus.removeAttribute('title');
        btnLogout.classList.add('is-hidden');
        mainMenu?.classList.add('is-hidden');
        mainReportContainer?.classList.add('is-hidden');
        unauthBox?.classList.remove('is-hidden');
        document.getElementById('reportList').innerHTML = '';
        document.getElementById('pagination').innerHTML = '';
    }
}

async function loadPerseveranceReport(userId) {
    const mainReportContainer = document.getElementById('mainReportContainer');
    const reportList = document.getElementById('reportList');
    mainReportContainer?.classList.remove('is-hidden');
    reportList.innerHTML = '<p class="empty-message">Carregando relatório...</p>';

    try {
        const [targets, interactionCounts] = await Promise.all([
            fetchAllTargetsForReport(userId),
            fetchInteractionCounts(userId)
        ]);

        allTargetsForReport = targets.map(target => ({
            ...target,
            interactionCount: interactionCounts.get(target.id) || 0
        }));

        document.getElementById('filterAtivo').checked = true;
        document.getElementById('filterArquivado').checked = false;
        document.getElementById('filterRespondido').checked = false;
        applyFiltersAndRenderMainReport();
    } catch (error) {
        console.error('[Report Page] Erro ao carregar dados do relatório:', error);
        reportList.innerHTML = '<p class="error-message">Erro ao carregar o relatório.</p>';
    }
}

function applyFiltersAndRenderMainReport() {
    const searchTerm = document.getElementById('searchReport').value.toLowerCase();
    const showAtivo = document.getElementById('filterAtivo').checked;
    const showArquivado = document.getElementById('filterArquivado').checked;
    const showRespondido = document.getElementById('filterRespondido').checked;

    filteredTargetsForReport = allTargetsForReport.filter(target => {
        const statusMatch = (showAtivo && target.status === 'ativo') ||
            (showArquivado && target.status === 'arquivado') ||
            (showRespondido && target.status === 'respondido');
        if (!statusMatch) return false;

        if (searchTerm) {
            const titleMatch = target.title?.toLowerCase().includes(searchTerm);
            const detailsMatch = target.details?.toLowerCase().includes(searchTerm);
            const categoryMatch = target.category?.toLowerCase().includes(searchTerm);
            return titleMatch || detailsMatch || categoryMatch;
        }
        return true;
    });

    currentReportPage = 1;
    renderMainReportList();
}

function renderMainReportList() {
    const reportListDiv = document.getElementById('reportList');
    reportListDiv.innerHTML = '';

    const startIndex = (currentReportPage - 1) * itemsPerPage;
    const itemsToDisplay = filteredTargetsForReport.slice(startIndex, startIndex + itemsPerPage);

    if (itemsToDisplay.length === 0) {
        reportListDiv.innerHTML = '<p class="empty-message">Nenhum alvo encontrado com os filtros selecionados.</p>';
        renderReportPagination();
        return;
    }

    itemsToDisplay.forEach(target => {
        const itemDiv = document.createElement('div');
        itemDiv.classList.add('report-item');
        itemDiv.dataset.targetId = target.id;

        const safeStatus = escapeHtml(target.status);
        const statusTag = `<span class="status-tag status-${safeStatus}">${safeStatus}</span>`;
        const categoryTag = target.category ? `<span class="category-tag">${escapeHtml(target.category)}</span>` : '';
        const count = Number(target.interactionCount || 0);
        const unitLabel = count === 1 ? 'vez' : 'vezes';

        let dateToShow = target.date;
        let dateLabel = 'Desde';
        if (target.status === 'respondido' && target.resolutionDate) {
            dateToShow = target.resolutionDate;
            dateLabel = 'Respondido em';
        } else if (target.status === 'arquivado' && target.archivedDate) {
            dateToShow = target.archivedDate;
            dateLabel = 'Arquivado em';
        }

        const safeDetails = target.details
            ? `<p class="report-item-details">${escapeHtml(target.details.substring(0, 180))}${target.details.length > 180 ? '...' : ''}</p>`
            : '';

        itemDiv.innerHTML = `
            <div class="report-item-header">
                <div class="report-item-title-group">
                    ${statusTag}
                    ${categoryTag}
                    <h3>${escapeHtml(target.title || 'Sem Título')}</h3>
                </div>
                <span class="interaction-badge">Orações: ${count} ${unitLabel}</span>
            </div>
            <p>${dateLabel} ${formatDateForDisplay(dateToShow)} · ${timeElapsed(target.date)} desde criação</p>
            ${safeDetails}
        `;
        reportListDiv.appendChild(itemDiv);
    });

    renderReportPagination();
}

function renderReportPagination() {
    const paginationDiv = document.getElementById('pagination');
    const totalPages = Math.ceil(filteredTargetsForReport.length / itemsPerPage);
    paginationDiv.innerHTML = '';

    if (totalPages <= 1) {
        paginationDiv.classList.add('is-hidden');
        return;
    }
    paginationDiv.classList.remove('is-hidden');

    const prevLink = document.createElement('a');
    prevLink.href = '#';
    prevLink.textContent = '« Anterior';
    prevLink.classList.add('page-link');
    if (currentReportPage <= 1) {
        prevLink.classList.add('disabled');
        prevLink.setAttribute('aria-disabled', 'true');
        prevLink.setAttribute('tabindex', '-1');
    } else {
        prevLink.addEventListener('click', (e) => {
            e.preventDefault();
            currentReportPage--;
            renderMainReportList();
            window.scrollTo({ top: document.getElementById('mainReportContainer').offsetTop - 80, behavior: 'smooth' });
        });
    }
    paginationDiv.appendChild(prevLink);

    const pageIndicator = document.createElement('span');
    pageIndicator.textContent = `Página ${currentReportPage} de ${totalPages}`;
    paginationDiv.appendChild(pageIndicator);

    const nextLink = document.createElement('a');
    nextLink.href = '#';
    nextLink.textContent = 'Próxima »';
    nextLink.classList.add('page-link');
    if (currentReportPage >= totalPages) {
        nextLink.classList.add('disabled');
        nextLink.setAttribute('aria-disabled', 'true');
        nextLink.setAttribute('tabindex', '-1');
    } else {
        nextLink.addEventListener('click', (e) => {
            e.preventDefault();
            currentReportPage++;
            renderMainReportList();
            window.scrollTo({ top: document.getElementById('mainReportContainer').offsetTop - 80, behavior: 'smooth' });
        });
    }
    paginationDiv.appendChild(nextLink);
}

document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle('btnThemeToggle');
    setupClearableSearchInputs();
    initializeAuth(updateAuthUIReport);

    document.getElementById('btnLogoutReport')?.addEventListener('click', () => {
        handleSignOut()
            .then(() => { window.location.href = 'index.html'; })
            .catch((error) => console.error('Erro ao sair:', error));
    });

    document.getElementById('searchReport')?.addEventListener('input', applyFiltersAndRenderMainReport);
    document.getElementById('filterAtivo')?.addEventListener('change', applyFiltersAndRenderMainReport);
    document.getElementById('filterArquivado')?.addEventListener('change', applyFiltersAndRenderMainReport);
    document.getElementById('filterRespondido')?.addEventListener('change', applyFiltersAndRenderMainReport);

    document.getElementById('backToMainButton')?.addEventListener('click', () => {
        window.location.href = 'index.html';
    });
    document.getElementById('viewAllTargetsButton')?.addEventListener('click', () => {
        window.location.href = 'index.html?panel=mainPanel';
    });
    document.getElementById('viewArchivedButton')?.addEventListener('click', () => {
        window.location.href = 'index.html?panel=archivedPanel';
    });
    document.getElementById('viewResolvedButton')?.addEventListener('click', () => {
        window.location.href = 'index.html?panel=resolvedPanel';
    });
});
