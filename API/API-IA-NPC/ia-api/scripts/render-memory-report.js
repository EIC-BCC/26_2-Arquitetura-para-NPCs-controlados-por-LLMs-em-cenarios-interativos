import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export function renderMemoryReport(report) {
  const mean = values => values.length ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) : 'n/d';
  const rows = [];
  for (const limit of report.limits) for (const mode of ['A', 'B', 'C']) {
    const results = report.results.filter(r => r.mode === mode && r.episodeLimit === limit);
    const eligible = results.filter(r => typeof r.keywordMatch === 'boolean');
    const leaks = results.filter(r => r.leak || /VAZAMENTO/i.test(JSON.stringify(r.evidence || []))).length;
    rows.push(`| ${limit} | ${mode} | ${results.length} | ${results.filter(r => r.error).length} | ${eligible.filter(r => r.keywordMatch).length}/${eligible.length} | ${leaks} | ${mean(results.map(r => r.retrievalMs).filter(Number.isFinite))} | ${mean(results.map(r => r.generationMs).filter(Number.isFinite))} |`);
  }
  const preparation = report.preparation.map(p => `| ${p.episodeLimit} | ${p.repeat} | ${p.episodes.length} | ${p.records.length} | ${(p.durationMs / 1000).toFixed(1)} | ${p.calls.length} |`).join('\n');
  return `# Avaliação técnica de memória — ${report.runId}

Execução: ${report.createdAt}. ${report.smoke ? 'Amostra preliminar: uma repetição, limite 3.' : `Matriz: ${report.repeats} repetições, limites ${report.limits.join(', ')}.`}
Estado: ${report.finishedAt ? 'encerrada' : 'em andamento'}. ${report.error ? `Erro: ${report.error}` : ''}

A = janela recente; B = janela, resumo e registros; C = B mais recuperação semântica e temporal.

| Episódios/lote | Modo | Respostas | Erros | Indicador de palavras | Vazamentos detectados | Recuperação média (ms) | Geração média (ms) |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}

O indicador de palavras verifica apenas termos esperados; **não equivale à taxa de respostas corretas**. A revisão humana de fidelidade, atribuição e contradições permanece pendente nos campos humanCorrect, humanFidelity e humanContradiction do CSV. Vazamento considera marcadores tanto na resposta quanto nas evidências recuperadas.

## Preparação

| Episódios/lote | Repetição | Episódios extraídos | Registros persistentes | Tempo (s) | Chamadas |
|---|---|---|---|---|---|
${preparation}

Os modos recebem o mesmo histórico roteirizado e snapshot documental autorizado. As consultas não alteram a conversa. A latência de recuperação documental não está incluída: o experimento isola memória, e o RAG documental possui testes próprios. C versus B mede semântica e tempo conjuntamente. O estado preparado é compartilhado por cópia; seu custo é reportado separadamente, não triplicado por modo.

O JSON contém prompts de memória, evidências, saídas e consumo reportado pelo provedor. Contagens indisponíveis permanecem nulas. Baixa extração de episódios é um resultado do modelo, não uma evidência de ausência de informações relevantes. A extração, o resumo e o uso das memórias devem ser revisados separadamente.

Limpeza: ${report.cleanupErrors.length ? 'há pendências descritas no JSON' : 'nenhuma falha registrada'}. Dados de teste são sintéticos; nenhum texto do TCC foi atualizado automaticamente.
`;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const file = process.argv[2];
  if (!file) throw new Error('Uso: node scripts/render-memory-report.js arquivo.json');
  const report = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const target = file.replace(/\.json$/, '.md');
  fs.writeFileSync(target, renderMemoryReport(report)); console.log(target);
}
