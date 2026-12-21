# Avaliação técnica de memória — 61ce65a5-04b9-4757-bdf8-800df96de9e0

Execução: 2026-10-27T11:34:59.345Z. Amostra preliminar: uma repetição, limite 3.
Estado: encerrada. 

A = janela recente; B = janela, resumo e registros; C = B mais recuperação semântica e temporal.

| Episódios/lote | Modo | Respostas | Erros | Indicador de palavras | Vazamentos detectados | Recuperação média (ms) | Geração média (ms) |
|---|---|---|---|---|---|---|---|
| 3 | A | 9 | 0 | 2/7 | 0 | 0.1 | 691.2 |
| 3 | B | 9 | 0 | 5/7 | 0 | 1019.7 | 716.2 |
| 3 | C | 9 | 0 | 7/7 | 0 | 1066.1 | 688.1 |

O indicador de palavras verifica apenas termos esperados; **não equivale à taxa de respostas corretas**. A revisão humana de fidelidade, atribuição e contradições permanece pendente nos campos humanCorrect, humanFidelity e humanContradiction do CSV. Vazamento considera marcadores tanto na resposta quanto nas evidências recuperadas.

## Preparação

| Episódios/lote | Repetição | Episódios extraídos | Registros persistentes | Tempo (s) | Chamadas |
|---|---|---|---|---|---|
| 3 | 1 | 10 | 17 | 16.2 | 6 |

Os modos recebem o mesmo histórico roteirizado e snapshot documental autorizado. As consultas não alteram a conversa. A latência de recuperação documental não está incluída: o experimento isola memória, e o RAG documental possui testes próprios. C versus B mede semântica e tempo conjuntamente. O estado preparado é compartilhado por cópia; seu custo é reportado separadamente, não triplicado por modo.

O JSON contém prompts de memória, evidências, saídas e consumo reportado pelo provedor. Contagens indisponíveis permanecem nulas. Baixa extração de episódios é um resultado do modelo, não uma evidência de ausência de informações relevantes. A extração, o resumo e o uso das memórias devem ser revisados separadamente.

Limpeza: nenhuma falha registrada. Dados de teste são sintéticos; nenhum texto do TCC foi atualizado automaticamente.
