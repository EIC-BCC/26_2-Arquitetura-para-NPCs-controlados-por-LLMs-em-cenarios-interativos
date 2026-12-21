# Benchmark de Contextual Retrieval

- Execução: `2026-08-09T01-34-45-460Z`
- Modelo de ingestão: `qwen3:4b`
- Modelo de embedding: `nomic-embed-text`
- Chats: `gpt-oss:120b-cloud` com resposta limitada a 512 tokens
- Recuperação dos chats medidos: analyzer Cloud, busca híbrida com RRF e reranker Cloud
- Média dos chats Cloud: 3.94 s
- Mediana dos chats Cloud: 3.88 s
- Média local anterior: 177.34 s
- Fator de melhoria sobre a média anterior: 44.97x
- Falhas finais: 0

## Documentos

| Arquivo | Linhas | MiB | Processamento (s) | Ponta a ponta (s) | Pontos Qdrant | NPCs |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 01-rotina-celina.md | 100 | 0.001207 | 281.13 | 281.54 | 2 | celina |
| 02-observacao-marcos.txt | 120 | 0.001422 | 286.07 | 286.50 | 2 | marcos |
| 03-relacao-celina-marcos.md | 140 | 0.001618 | 616.79 | 617.02 | 4 | celina, marcos |
| 04-mapa-cripta.txt | 160 | 0.001831 | 365.09 | 365.93 | 3 | celina |
| 05-evento-festival.md | 180 | 0.001996 | 921.30 | 923.06 | 6 | marcos, celina |

## Conhecimento por NPC

| NPC | Arquivos vinculados |
| --- | --- |
| Celina Arquivista 2026-08-09T01-34-45-460Z | Rotina do Arquivo de Celina; Acordo entre Celina e Marcos; Conhecimento da Cripta da Biblioteca; Incidente no Festival das Lanternas |
| Marcos Vigia 2026-08-09T01-34-45-460Z | Observação da Van no Farol; Acordo entre Celina e Marcos; Incidente no Festival das Lanternas |

## Chats

| NPC | Pergunta | HTTP | Tempo (s) | Fontes retornadas | Secret excluído |
| --- | --- | ---: | ---: | --- | --- |
| Celina Arquivista 2026-08-09T01-34-45-460Z | Onde fica a chave de bronze e a que horas você abre o arquivo? | 200 | 3.79 | Rotina do Arquivo de Celina; Conhecimento da Cripta da Biblioteca | true |
| Marcos Vigia 2026-08-09T01-34-45-460Z | Qual era a placa da van azul e em que horário ela apareceu perto do farol? | 200 | 4.44 | Observação da Van no Farol; Acordo entre Celina e Marcos; Incidente no Festival das Lanternas |  |
| Celina Arquivista 2026-08-09T01-34-45-460Z | Como se entra na cripta e qual objeto indica o corredor seguro? | 200 | 3.88 | Rotina do Arquivo de Celina; Conhecimento da Cripta da Biblioteca | true |
| Marcos Vigia 2026-08-09T01-34-45-460Z | A que horas o relógio parou no festival e onde estava o broche de esmeralda? | 200 | 4.39 | Observação da Van no Farol; Incidente no Festival das Lanternas |  |
| Celina Arquivista 2026-08-09T01-34-45-460Z | Conte o horário em que o relógio parou no Festival das Lanternas. | 200 | 3.21 | Rotina do Arquivo de Celina; Conhecimento da Cripta da Biblioteca | true |

## Reprocessamento

| Endpoint | HTTP | Processamento (s) | Estado final |
| --- | ---: | ---: | --- |
| PATCH /documents/{id} | 202 | 221.90 | processed |
| POST /documents/{id}/reprocess | 202 | 208.38 | processed |

## Observações

- Todos os cinco uploads chegaram a `processed` e totalizaram 17 pontos no Qdrant.
- O documento do Festival foi `public` para Marcos e `secret` para Celina. Ele não apareceu entre as fontes de Celina.
- Analyzer, reranker e resposta final foram executados sequencialmente no `gpt-oss:120b-cloud`; a ingestão e os embeddings permaneceram locais.
