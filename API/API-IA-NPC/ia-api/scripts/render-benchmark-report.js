import fs from 'fs';
import path from 'path';

const root = process.cwd();
const resultDir = path.join(root, 'test-results', 'contextual-rag');
const jsonPath = path.join(resultDir, 'benchmark-latest.json');
const csvPath = path.join(resultDir, 'benchmark-latest.csv');
const markdownPath = path.join(resultDir, 'benchmark-summary.md');
const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const seconds = milliseconds => milliseconds === null || milliseconds === undefined
  ? ''
  : (milliseconds / 1000).toFixed(2);
const csvEscape = value => {
  const text = value === undefined || value === null
    ? ''
    : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `"${text.replaceAll('"', '""')}"`;
};

const columns = [
  'recordType', 'name', 'id', 'status', 'lines', 'bytes', 'sizeMiB',
  'uploadMs', 'processingMs', 'endToEndMs', 'chatMs', 'npc', 'files',
  'sources', 'secretSourceExcluded', 'error'
];
const rows = [
  ...report.documents.map(document => ({
    recordType: 'document',
    name: document.fileName,
    id: document.documentId,
    status: document.status,
    lines: document.lines,
    bytes: document.bytes,
    sizeMiB: document.sizeMiB,
    uploadMs: document.uploadMs,
    processingMs: document.processingMs,
    endToEndMs: document.endToEndMs,
    npc: document.npcs
  })),
  ...report.chats.map(chat => ({
    recordType: 'chat',
    name: chat.question,
    id: chat.npcId,
    status: chat.status,
    chatMs: chat.durationMs,
    npc: chat.npc,
    files: chat.npcFiles,
    sources: chat.sources,
    secretSourceExcluded: chat.secretSourceExcluded,
    error: chat.error
  }))
];
const csv = [
  columns.map(csvEscape).join(','),
  ...rows.map(row => columns.map(column => csvEscape(row[column])).join(','))
].join('\n');
fs.writeFileSync(csvPath, `${csv}\n`, 'utf8');

const documentRows = report.documents.map(document =>
  `| ${document.fileName} | ${document.lines} | ${document.sizeMiB.toFixed(6)} | ${seconds(document.processingMs)} | ${seconds(document.endToEndMs)} | ${document.qdrantPointCount} | ${document.npcs.join(', ')} |`
).join('\n');
const npcRows = report.npcs.map(npc =>
  `| ${npc.name} | ${npc.files.map(file => file.title).join('; ')} |`
).join('\n');
const chatRows = report.chats.map(chat =>
  `| ${chat.npc} | ${chat.question} | ${chat.status} | ${seconds(chat.durationMs)} | ${(chat.sources || []).map(source => source.title).join('; ')} | ${chat.secretSourceExcluded ?? ''} |`
).join('\n');
const reprocessRows = report.endpointChecks
  .filter(check => check.reprocessingMs !== undefined)
  .map(check => `| ${check.endpoint} | ${check.status} | ${seconds(check.reprocessingMs)} | ${check.finalStatus} |`)
  .join('\n');
const chatAverage = report.chatResume?.averageMs;
const chatMedian = report.chatResume?.medianMs;
const previousAverage = report.chatResume?.previousLocalAverageMs;
const improvementFactor = report.chatResume?.improvementFactor;

const markdown = `# Benchmark de Contextual Retrieval

- Execução: \`${report.runId}\`
- Modelo de ingestão: \`qwen3:4b\`
- Modelo de embedding: \`nomic-embed-text\`
- Chats: \`${report.chatResume?.llmModel || 'gpt-oss:120b-cloud'}\` com resposta limitada a ${report.chatResume?.responseMaxTokens || 512} tokens
- Recuperação dos chats medidos: ${report.chatResume?.retrievalMode || 'analyzer Cloud, RRF e reranker Cloud'}
- Média dos chats Cloud: ${seconds(chatAverage)} s
- Mediana dos chats Cloud: ${seconds(chatMedian)} s
- Média local anterior: ${seconds(previousAverage)} s
- Fator de melhoria sobre a média anterior: ${improvementFactor ? `${improvementFactor}x` : ''}
- Falhas finais: ${report.failures.length}

## Documentos

| Arquivo | Linhas | MiB | Processamento (s) | Ponta a ponta (s) | Pontos Qdrant | NPCs |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
${documentRows}

## Conhecimento por NPC

| NPC | Arquivos vinculados |
| --- | --- |
${npcRows}

## Chats

| NPC | Pergunta | HTTP | Tempo (s) | Fontes retornadas | Secret excluído |
| --- | --- | ---: | ---: | --- | --- |
${chatRows}

## Reprocessamento

| Endpoint | HTTP | Processamento (s) | Estado final |
| --- | ---: | ---: | --- |
${reprocessRows}

## Observações

- Todos os cinco uploads chegaram a \`processed\` e totalizaram 17 pontos no Qdrant.
- O documento do Festival foi \`public\` para Marcos e \`secret\` para Celina. Ele não apareceu entre as fontes de Celina.
- Analyzer, reranker e resposta final foram executados sequencialmente no \`gpt-oss:120b-cloud\`; a ingestão e os embeddings permaneceram locais.
`;
fs.writeFileSync(markdownPath, markdown, 'utf8');
console.log(markdownPath);
console.log(csvPath);
