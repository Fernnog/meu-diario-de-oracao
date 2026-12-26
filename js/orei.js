// orei.js
// Responsabilidade: Renderizar o relatório de perseverança com escape XSS,
// busca com botão limpar, navegação funcional e alternância de tema.

import { initializeAuth, handleSignOut } from './auth.js';
import { fetchAllTargetsForReport, fetchInteractionCounts } from './firestore-service.js';
import { formatDateForDisplay, timeElapsed, escapeHTML, initThemeToggle } from './utils.js';
import { setupClearableSearchInputs } from './ui.js';

let currentReportPage = 1;
const itemsPerPage = 10;
let allTargetsForReport = [];
let filteredTargetsForReport = [];

function updateAuthUIReport(user) {
    const authStatus = document.getElementById('authStatusReport');
    const btnLogout = document.getElementById('btnLogoutReport');
    const mainMenu = document.getElementById('mainMenu');
    const mainReportContainer = document.getElementById('mainReportContainer');

    if (user) {
        if (authStatus) authStatus.textContent = `Conectado como ${user.email}`;
        if (btnLogout) btnLogout.style.display = 'inline-flex';
        if (mainMenu) mainMenu.style.display = 'flex';
        loadPerseveranceReport(user.uid);
    } else {
        if (authStatus) authStatus.textContent = 'Nenhum usuário autenticado. Faça login na página inicial.';
        if (btnLogout) btnLogout.style.display = 'none';
        if (mainMenu) mainMenu.style.display = 'none';
        if (mainReportContainer) mainReportContainer.style.display = 'none';
        const listEl = document.getElementById('reportList');
        const pagEl = document.getElementById('pagination');
        if (listEl) listEl.innerHTML = '';
        if (pagEl) pagEl.innerHTML = '';
    }
}

async function loadPerseveranceReport(userId) {
    const container = document.getElementById('mainReportContainer');
    const reportList = document.getElementById('reportList');
    if (container) container.style.display = 'block';
    if (reportList) reportList.innerHTML = '<p class="empty-message">Carregando relatório...</p>';

    try {
        const [targets, interactionCounts] = await Promise.all([
            fetchAllTargetsForReport(userId),
            fetchInteractionCounts(userId)
        ]);

        allTargetsForReport = targets.map(target => ({
            ...target,
            interactionCount: interactionCounts.get(target.id) || 0
        }));

        const filterAtivo = document.getElementById('filterAtivo');
        const filterArquivado = document.getElementById('filterArquivado');
        const filterRespondido = document.getElementById('filterRespondido');
        if (filterAtivo) filterAtivo.checked = true;
        if (filterArquivado) filterArquivado.checked = false;
        if (filterRespondido) filterRespondido.checked = false;

        applyFiltersAndRenderMainReport();
    } catch (error) {
        console.error('[Report Page] Erro ao carregar dados do relatório:', error);
        if (reportList) {
            reportList.innerHTML = '<p class="error-message">Não foi possível carregar o relatório. Tente novamente em instantes.</p>';
        }
    }
}

function applyFiltersAndRenderMainReport() {
    const searchInput = document.getElementById('searchReport');
    const searchTerm = (searchInput ? searchInput.value : '').toLowerCase().trim();
    const showAtivo = document.getElementById('filterAtivo')?.checked ?? true;
    const showArquivado = document.getElementById('filterArquivado')?.checked ?? false;
    const showRespondido = document.getElementById('filterRespondido')?.checked ?? false;

    filteredTargetsForReport = allTargetsForReport.filter(target => {
        const statusMatch =
            (showAtivo && target.status === 'ativo') ||
            (showArquivado && target.status === 'arquivado') ||
            (showRespondido && target.status === 'respondido');
        if (!statusMatch) return false;

        if (searchTerm) {
            const titleMatch = target.title?.toLowerCase().includes(searchTerm);
            const detailsMatch = target.details?.toLowerCase().includes(searchTerm);
            const categoryMatch = target.category?.toLowerCase().includes(searchTerm);
            return Boolean(titleMatch || detailsMatch || categoryMatch);
        }
        return true;
    });

    currentReportPage = 1;
    renderMainReportList();
}

function renderMainReportList() {
    const reportListDiv = document.getElementById('reportList');
    if (!reportListDiv) return;
    reportListDiv.innerHTML = '';

    const startIndex = (currentReportPage - 1) * itemsPerPage;
    const itemsToDisplay = filteredTargetsForReport.slice(startIndex, startIndex + itemsPerPage);

    if (itemsToDisplay.length === 0) {
        reportListDiv.innerHTML = '<p class="empty-message">Nenhum alvo encontrado com os filtros selecionados.</p>';
        renderReportPagination();
        return;
    }

    itemsToDisplay.forEach(target => {
        const itemDiv = document.createElement('article');
        itemDiv.classList.add('report-item');
        itemDiv.dataset.targetId = target.id;

        const allowedStatuses = new Set(['ativo', 'arquivado', 'respondido']);
        const safeStatusKey = allowedStatuses.has(target.status) ? target.status : 'ativo';
        const safeStatusLabel = escapeHTML(target.status || 'ativo');
        const safeTitle = escapeHTML(target.title || 'Sem título');
        const categoryTag = target.category
            ? `<span class="category-tag">${escapeHTML(target.category)}</span>`
            : '';

        let dateToShow = target.date;
        let dateLabel = 'Criado em';
        if (target.status === 'respondido' && target.resolutionDate) {
            dateToShow = target.resolutionDate;
            dateLabel = 'Respondido em';
        } else if (target.status === 'arquivado' && target.archivedDate) {
            dateToShow = target.archivedDate;
            dateLabel = 'Arquivado em';
        }

        const rawDetails = target.details ? String(target.details) : '';
        const snippet = rawDetails.length > 160 ? `${rawDetails.slice(0, 160)}...` : rawDetails;
        const detailsHTML = snippet
            ? `<p class="report-item-details">${escapeHTML(snippet)}</p>`
            : '';

        const count = Number(target.interactionCount) || 0;
        const metaTextHTML = target.isSubTargetReportItem
            ? '<span class="target-meta-text"><span class="meta-sep" aria-hidden="true">·</span>Sub-alvo</span>'
            : '';

        itemDiv.innerHTML = `
            <h3>${safeTitle}</h3>
            <div class="report-item-meta">
                <span class="status-tag status-${safeStatusKey}">${safeStatusLabel}</span>
                ${categoryTag}
                ${metaTextHTML}
            </div>
            <p>${dateLabel}: ${formatDateForDisplay(dateToShow)} (${timeElapsed(target.date)} desde criação)</p>
            ${detailsHTML}
            <div class="click-stats">
                <span>Interações registradas:</span>
                <strong>${count}</strong>
            </div>
        `;
        reportListDiv.appendChild(itemDiv);
    });

    renderReportPagination();
}

function renderReportPagination() {
    const paginationDiv = document.getElementById('pagination');
    if (!paginationDiv) return;
    paginationDiv.innerHTML = '';

    const totalPages = Math.ceil(filteredTargetsForReport.length / itemsPerPage);
    if (totalPages <= 1) {
        paginationDiv.style.display = 'none';
        return;
    }
    paginationDiv.style.display = 'flex';

    const scrollToReportTop = () => {
        const container = document.getElementById('mainReportContainer');
        if (container) {
            window.scrollTo({ top: Math.max(0, container.offsetTop - 16), behavior: 'smooth' });
        }
    };

    const prevLink = document.createElement('a');
    prevLink.href = '#';
    prevLink.textContent = '« Anterior';
    prevLink.className = `page-link ${currentReportPage <= 1 ? 'disabled' : ''}`;
    prevLink.addEventListener('click', (e) => {
        e.preventDefault();
        if (currentReportPage > 1) {
            currentReportPage--;
            renderMainReportList();
            scrollToReportTop();
        }
    });
    paginationDiv.appendChild(prevLink);

    const pageIndicator = document.createElement('span');
    pageIndicator.textContent = `Página ${currentReportPage} de ${totalPages}`;
    paginationDiv.appendChild(pageIndicator);

    const nextLink = document.createElement('a');
    nextLink.href = '#';
    nextLink.textContent = 'Próxima »';
    nextLink.className = `page-link ${currentReportPage >= totalPages ? 'disabled' : ''}`;
    nextLink.addEventListener('click', (e) => {
        e.preventDefault();
        if (currentReportPage < totalPages) {
            currentReportPage++;
            renderMainReportList();
            scrollToReportTop();
        }
    });
    paginationDiv.appendChild(nextLink);
}

document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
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
        window.location.href = 'index.html#mainPanel';
    });
    document.getElementById('viewArchivedButton')?.addEventListener('click', () => {
        window.location.href = 'index.html#archivedPanel';
    });
    document.getElementById('viewResolvedButton')?.addEventListener('click', () => {
        window.location.href = 'index.html#resolvedPanel';
    });
});
