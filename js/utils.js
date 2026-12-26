// utils.js
// Responsabilidade: Conter funções utilitárias puras e reutilizáveis em toda a aplicação.

import { MILESTONES } from './config.js';

const THEME_STORAGE_KEY = 'prayer_journal_theme';

/**
 * Escapa caracteres especiais HTML para evitar XSS preservando
 * acentos do português, "&", aspas e texto legível.
 * @param {*} value
 * @returns {string}
 */
export function escapeHTML(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Escapa HTML e preserva quebras de linha como <br>.
 * @param {*} value
 * @returns {string}
 */
export function formatMultilineHTML(value) {
    return escapeHTML(value).replace(/\r?\n/g, '<br>');
}

/**
 * Atualiza o ícone SVG, o aria-label e a meta theme-color de acordo com o tema ativo.
 */
function applyThemeVisuals(theme, buttonEl) {
    document.documentElement.dataset.theme = theme;
    const meta = document.getElementById('themeColorMeta');
    if (meta) {
        meta.setAttribute('content', theme === 'dark' ? '#141210' : '#F5F4F0');
    }
    if (!buttonEl) return;

    const isDark = theme === 'dark';
    const label = isDark ? 'Ativar modo claro' : 'Ativar modo escuro';
    buttonEl.setAttribute('aria-label', label);
    buttonEl.setAttribute('title', label);
    buttonEl.innerHTML = isDark
        ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>'
        : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
}

/**
 * Inicializa o botão de alternância claro/escuro compartilhado entre index.html e orei.html.
 * @param {string} [buttonId='btnThemeToggle']
 */
export function initThemeToggle(buttonId = 'btnThemeToggle') {
    const btn = document.getElementById(buttonId);
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    applyThemeVisuals(current, btn);

    if (btn) {
        btn.addEventListener('click', () => {
            const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            try {
                localStorage.setItem(THEME_STORAGE_KEY, next);
            } catch (e) {
                // Ignora indisponibilidade de localStorage (ex.: modo privado restrito)
            }
            applyThemeVisuals(next, btn);
        });
    }

    if (window.matchMedia) {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemChange = (event) => {
            let saved = null;
            try {
                saved = localStorage.getItem(THEME_STORAGE_KEY);
            } catch (e) {
                saved = null;
            }
            if (!saved) {
                applyThemeVisuals(event.matches ? 'dark' : 'light', btn);
            }
        };
        if (media.addEventListener) media.addEventListener('change', onSystemChange);
    }
}

/**
 * Formata um objeto Date para exibição ao usuário (ex: 27/10/2023).
 * Utiliza toLocaleDateString para respeitar o fuso horário local do usuário na exibição.
 * @param {Date} date - Objeto Date a ser formatado.
 * @returns {string} - A data formatada.
 */
export function formatDateForDisplay(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) return 'Data Inválida';
    // O timeZone: 'UTC' garante que a data (dia, mês, ano) seja interpretada como foi salva,
    // evitando que um timestamp do início do dia em UTC se torne o dia anterior em fusos como o do Brasil.
    return date.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC'
    });
}

/**
 * Formata um objeto Date para o formato ISO (YYYY-MM-DD) para uso em inputs <input type="date">.
 * Utiliza métodos UTC para manter consistência com a lógica do back-end.
 * @param {Date} date - Objeto Date a ser formatado.
 * @returns {string} - A data no formato YYYY-MM-DD.
 */
export function formatDateToISO(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
        const today = new Date();
        const year = today.getUTCFullYear();
        const month = String(today.getUTCMonth() + 1).padStart(2, '0');
        const day = String(today.getUTCDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Calcula o tempo decorrido entre duas datas de forma humanizada.
 * @param {Date} startDate - A data inicial.
 * @param {Date} [endDate=new Date()] - A data final (padrão: agora).
 * @returns {string} - O tempo decorrido (ex: "3 dias", "2 meses").
 */
export function timeElapsed(startDate, endDate = new Date()) {
    if (!startDate || !(startDate instanceof Date) || isNaN(startDate.getTime())) return 'Tempo desconhecido';
    let diffInSeconds = Math.floor((endDate.getTime() - startDate.getTime()) / 1000);
    if (diffInSeconds < 0) diffInSeconds = 0;

    if (diffInSeconds < 60) return `${diffInSeconds} seg`;
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) return `${diffInMinutes} min`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours} hr`;
    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 30) return `${diffInDays} dias`;
    const diffInMonths = Math.floor(diffInDays / 30.44);
    if (diffInMonths < 12) return `${diffInMonths} meses`;
    return `${Math.floor(diffInDays / 365.25)} anos`;
}

/**
 * (NOVA FUNÇÃO)
 * Calcula os marcos cumulativos com base em um número de dias, seguindo as regras de negócio.
 * Esta função é uma implementação direta da melhoria arquitetural da "Prioridade 2".
 * @param {number} consecutiveDays - O total de dias consecutivos.
 * @returns {Array<{icon: string, count: number}>} - Um array com os marcos alcançados e seus contadores.
 */
export function calculateMilestones(consecutiveDays) {
    let remainingDays = consecutiveDays;
    const achievedMilestones = [];

    // Validação de entrada para garantir que o cálculo não falhe
    if (typeof remainingDays !== 'number' || remainingDays < 0) {
        return [];
    }

    // O loop itera sobre os marcos definidos em config.js (já em ordem de precedência)
    for (const milestone of MILESTONES) {
        // Verifica se o usuário tem dias suficientes para atingir o marco atual
        if (remainingDays >= milestone.days) {
            let count = 0;
            // Se o marco for do tipo 'principal', ele pode ser acumulado (empilhado)
            if (milestone.type === 'principal') {
                count = Math.floor(remainingDays / milestone.days);
                // O "troco" é o que sobra para o próximo cálculo
                remainingDays %= milestone.days;
            } else { // Se for do tipo 'etapa', só é contado uma vez
                count = 1;
                remainingDays -= milestone.days;
            }

            // Adiciona o marco à lista de resultados apenas se ele foi conquistado
            if (count > 0) {
                 achievedMilestones.push({ icon: milestone.icon, count: count });
            }
        }
    }
    
    return achievedMilestones;
}

/**
 * Gera e inicia o download de um PDF para um alvo de oração.
 * @param {object} target - O objeto do alvo a ser exportado.
 */
export function generateAndDownloadPdf(target, onError) {
    // Assegura que a biblioteca jsPDF foi carregada
    if (!window.jspdf) {
        console.error("jsPDF não está carregado!");
        if (typeof onError === 'function') {
            onError("Não foi possível gerar o PDF. A biblioteca de exportação não foi carregada.");
        }
        return false;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 15;
    let y = 20; // Posição vertical inicial

    // Título do Documento
    doc.setFontSize(18);
    doc.text(target.title, margin, y);
    y += 10;

    // Informações Gerais
    doc.setFontSize(11);
    doc.text(`Categoria: ${target.category || 'N/A'}`, margin, y);
    y += 7;
    doc.text(`Data de Criação: ${formatDateForDisplay(target.date)}`, margin, y);
    y += 10;
    doc.line(margin, y - 5, 200, y - 5); // Linha separadora

    // Detalhes
    doc.setFontSize(14);
    doc.text("Detalhes:", margin, y);
    y += 8;
    doc.setFontSize(11);
    // O método 'splitTextToSize' quebra o texto longo em várias linhas automaticamente
    const detailsLines = doc.splitTextToSize(target.details || 'Sem detalhes.', 180);
    doc.text(detailsLines, margin, y);
    y += (detailsLines.length * 5) + 5; // Aumenta o 'y' baseado no número de linhas
    doc.line(margin, y - 2, 200, y - 2);

    // Observações
    y += 8;
    doc.setFontSize(14);
    doc.text("Histórico de Observações:", margin, y);
    y += 8;
    doc.setFontSize(11);

    if (target.observations && target.observations.length > 0) {
        const sortedObs = [...target.observations].sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0));
        sortedObs.forEach(obs => {
            const obsText = `[${formatDateForDisplay(obs.date)}] ${obs.text}`;
            const obsLines = doc.splitTextToSize(obsText, 180);
            
            // Verifica se há espaço na página
            if (y + (obsLines.length * 5) > 280) {
                doc.addPage();
                y = 20; // Reseta a posição na nova página
            }

            doc.text(obsLines, margin, y);
            y += (obsLines.length * 5) + 3;
        });
    } else {
        doc.text("Nenhuma observação registrada.", margin, y);
    }

    // Gera o nome do arquivo e salva
    const fileName = `${(target.title || 'alvo_oracao').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.pdf`;
    doc.save(fileName);
    return true;
}
