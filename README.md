# Arquitetura para NPCs Controlados por LLMs em Cenários Interativos

> Projeto de Trabalho de Conclusão de Curso (TCC) — **Saia do Meu Quarto!**

Este repositório reúne a implementação de uma arquitetura que integra modelos de linguagem de grande escala (LLMs) a personagens não jogáveis (NPCs) em um jogo 2D de exploração e resolução de enigmas desenvolvido na Unity. A API fornece diálogo, controle de acesso, recuperação de conhecimento (RAG) e memória conversacional persistente.

O objetivo deste documento é permitir que outra pessoa instale os componentes, execute a API e abra o jogo **localmente no Windows**. Os comandos foram derivados dos arquivos do repositório, mas **não constituem um teste ponta a ponta realizado em uma instalação limpa**. A preparação dos NPCs específicos do escape room exige uma etapa adicional descrita abaixo.

## Sumário

1. [Arquitetura](#arquitetura)
2. [Estrutura do repositório](#estrutura-do-repositório)
3. [Pré-requisitos](#pré-requisitos)
4. [Executar a API localmente](#executar-a-api-localmente)
5. [Preparar os dados do jogo](#preparar-os-dados-do-jogo)
6. [Abrir e executar o jogo na Unity](#abrir-e-executar-o-jogo-na-unity)
7. [Endpoints e testes](#endpoints-e-testes)
8. [Solução de problemas](#solução-de-problemas)
9. [Documentação complementar](#documentação-complementar)

## Arquitetura

```text
Unity 2D (jogo)
    │ HTTPS/HTTP + Bearer token + sessionId
    ▼
Node.js / Express (:3000)
    ├── MongoDB (:27017) — jogadores, tokens, NPCs, documentos e conversas
    ├── Qdrant (:6333) — embeddings, recuperação e memórias episódicas
    └── Ollama (:11434) — embeddings, análise da consulta, reranking e geração
```

O RAG combina busca vetorial e lexical (BM25), fusão de rankings por RRF e reranking por modelo de linguagem; o conhecimento recuperado é filtrado conforme o NPC. A memória pode operar em três modos (`MEMORY_MODE=A`, `B` ou `C`), sendo `C` o modo híbrido padrão: mensagens recentes, resumo, registros e episódios.

**Observação:** a versão atual do backend utiliza diretamente a API HTTP do Ollama (`/api/generate`, `/api/chat` e `/api/embeddings`). A execução padrão documentada aqui **não exige LiteLLM, Python nem uma chave de provedor externo**.

## Estrutura do repositório

```text
.
├── API/
│   └── API-IA-NPC/
│       ├── readme.md                     # documentação detalhada da API
│       └── ia-api/
│           ├── .env.example
│           ├── package.json
│           ├── docker/docker-compose.yml
│           ├── fixtures/escape-room/     # perfis e conhecimento dos NPCs do jogo
│           ├── scripts/
│           │   ├── create-admin.js
│           │   ├── seed.js               # demonstração: NÃO cadastra os NPCs do jogo
│           │   └── publicar-escape-room.ps1
│           ├── openapi.yaml
│           └── src/
├── Jogo/
│   └── TCC/                              # projeto Unity (abrir esta pasta no Hub)
│       ├── Assets/
│       ├── Packages/
│       └── ProjectSettings/
└── Monografia/
```

## Pré-requisitos

- [Git](https://git-scm.com/download/win)
- [Node.js](https://nodejs.org/) e npm, em versão compatível com as dependências do `package.json` (recomenda-se uma versão LTS atual)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), com Docker Compose e o mecanismo de containers iniciado
- [Unity Hub](https://unity.com/download) e **Unity Editor 6000.3.9f1**, versão indicada em `Jogo/TCC/ProjectSettings/ProjectVersion.txt`
- PowerShell para os exemplos do Windows

O Compose incluído inicia **MongoDB 7**, **Qdrant** e **Ollama** em containers. Portanto, não é necessário instalar esses três serviços separadamente. Para operar modelos em nuvem via Ollama, podem ser necessários login e acesso ao serviço; modelos locais exigem CPU/RAM ou GPU suficientes.

## Executar a API localmente

### 1. Clonar o projeto

```powershell
git clone https://github.com/EIC-BCC/26_2-Arquitetura-para-NPCs-controlados-por-LLMs-em-cenarios-interativos.git
cd 26_2-Arquitetura-para-NPCs-controlados-por-LLMs-em-cenarios-interativos
cd API/API-IA-NPC/ia-api
```

Se o projeto utilizar objetos [Git LFS](https://git-lfs.com/), instale o Git LFS e execute `git lfs pull` na raiz após o clone para garantir os assets completos.

### 2. Subir os serviços de infraestrutura

```powershell
docker compose -f docker/docker-compose.yml up -d
docker compose -f docker/docker-compose.yml ps
```

O Compose expõe as portas `27017`, `6333` e `11434`. O arquivo atual publica as interfaces em `0.0.0.0` por padrão. Para restringi-las ao próprio computador, defina a variável de ambiente **antes de subir** os containers:

```powershell
$env:DEPENDENCY_BIND_HOST = '127.0.0.1'
docker compose -f docker/docker-compose.yml up -d
```

Se a infraestrutura já tiver sido criada com outra configuração, recrie os containers com `docker compose -f docker/docker-compose.yml up -d --force-recreate` (sem `down -v`, que apagaria os volumes).

### 3. Baixar os modelos no Ollama

O `.env.example` original utiliza `gpt-oss:120b-cloud` para a geração de respostas, o analisador de consultas e o reranker, `qwen3:4b` para contextualização e `nomic-embed-text` para embeddings.

```powershell
docker exec ia-api-ollama ollama pull nomic-embed-text
docker exec ia-api-ollama ollama pull qwen3:4b
```

**Opção A — configuração próxima ao padrão do repositório (modelo cloud):**

```powershell
docker exec -it ia-api-ollama ollama signin
docker exec ia-api-ollama ollama pull gpt-oss:120b-cloud
```

O funcionamento dessa opção depende do acesso à conta/serviço cloud do Ollama; consulte as condições atuais do provedor.

**Opção B — somente modelos locais:** escolha e baixe um modelo que sua máquina consiga executar, por exemplo:

```powershell
docker exec ia-api-ollama ollama pull llama3.1:8b
```

Depois, configure `LLM_MODEL`, `QUERY_ANALYZER_MODEL`, `RERANKER_MODEL` e `MEMORY_MODEL` para o modelo escolhido. **Atenção:** os caminhos de análise de consulta, reranking e memória pedem saídas JSON estruturadas. Um modelo local diferente não está validado como substituto equivalente e pode exigir ajuste dos limites de tokens ou produzir resultados distintos.

### 4. Configurar o `.env`

```powershell
Copy-Item .env.example .env
notepad .env
```

Substitua os marcadores de host/porta pelas URLs dos serviços locais (o arquivo de exemplo contém valores como `porta`, não URLs prontas):

```dotenv
PORT=3000
MONGO_URI=mongodb://127.0.0.1:27017/ia-api
QDRANT_URL=http://127.0.0.1:6333
OLLAMA_URL=http://127.0.0.1:11434

LLM_MODEL=gpt-oss:120b-cloud
EMBEDDING_MODEL=nomic-embed-text
CONTEXTUALIZATION_MODEL=qwen3:4b
QUERY_ANALYZER_MODEL=gpt-oss:120b-cloud
RERANKER_MODEL=gpt-oss:120b-cloud
MEMORY_MODE=C
```

Mantenha os demais parâmetros do `.env.example`, personalizando-os conforme os recursos do ambiente. Em particular, os parâmetros de tempo e de RAG podem ser relevantes em máquinas lentas. O arquivo `.env` deve permanecer **fora do controle de versão**; não publique credenciais nem tokens.

Para a opção 100% local, substitua as quatro referências a `gpt-oss:120b-cloud` pelo nome do modelo local baixado e configure `MEMORY_MODEL` caso deseje um modelo específico para a extração de memória.

### 5. Instalar dependências e iniciar a API

```powershell
npm ci
npm run dev
```

Alternativamente, `npm start` inicia a API sem o reinício automático do `nodemon`.

Em **outro terminal**:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
```

Uma resposta JSON com `status: "OK"` indica que a API está aceitando requisições. Esse teste sozinho **não garante** que os modelos, documentos e NPCs do jogo já estejam configurados.

## Preparar os dados do jogo

### Entenda a diferença entre os dados de demonstração e os NPCs do escape room

O comando abaixo **não é o passo necessário para configurar o jogo**:

```powershell
npm run seed
```

Ele cria dois NPCs de demonstração (`João Investigador` e `Dona Maria`), jogadores de teste e documentos fictícios. **É destrutivo:** apaga jogadores, NPCs, documentos, tokens de acesso e recria a coleção `documents` do Qdrant. Utilize-o somente em um banco descartável de teste — não depois de preparar os NPCs do jogo.

O jogo utiliza NPCs específicos cujos `npcId` já estão associados a assets do Unity. O script `scripts/publicar-escape-room.ps1` também espera que esses NPCs **já existam, com IDs determinados**, antes de publicar os documentos. Os quatro perfis encontram-se em `fixtures/escape-room/`.

### 1. Criar um administrador

Com o MongoDB iniciado e o `.env` configurado, execute:

```powershell
npm run admin:create -- admin@exemplo.com "Administrador Local"
```

Guarde o token administrativo exibido no terminal. O comando precisa de um e-mail ainda não cadastrado e não converte um jogador existente em administrador.

### 2. Cadastrar os NPCs do jogo

**Lacuna de automação da versão atual:** o repositório contém os perfis e o script de publicação de documentos, mas não apresenta um script completo para provisionar os quatro NPCs com os mesmos IDs esperados pelo Unity e pelo script de publicação.

A rota `POST /npcs` gera um novo MongoDB ObjectId, portanto cadastrar NPCs apenas por ela **não** preserva os IDs codificados nos assets do jogo. Para executar a integração sem alterar os assets, é necessário provisionar as quatro entradas correspondentes no MongoDB (com seus nomes, descrições e personalidades), usando os IDs presentes no script `scripts/publicar-escape-room.ps1` e nos assets de `Jogo/TCC/Assets/Data/PhoneContacts/`.

Como alternativa, pode-se criar os NPCs pela API e depois atualizar os `npcId` nos assets do Unity **e** o mapa de IDs do script de publicação. Essa alternativa requer revisão de todas as referências aos NPCs dentro do projeto antes de testar o jogo.

Não execute um script de inserção improvisado contra um banco com dados existentes. Idealmente, crie um script dedicado de inicialização dos NPCs para tornar essa etapa reproduzível e segura.

### 3. Publicar os documentos dos NPCs

Depois que os quatro NPCs corretos estiverem cadastrados, execute na pasta `ia-api`:

```powershell
powershell -File scripts/publicar-escape-room.ps1 -BaseUrl http://127.0.0.1:3000 -Preview
```

A opção `-Preview` mostra os documentos planejados e não faz upload. Para iniciar o processamento real:

```powershell
powershell -File scripts/publicar-escape-room.ps1 -BaseUrl http://127.0.0.1:3000
```

O script solicita o token administrativo, verifica os IDs esperados, envia os documentos, aguarda a indexação e atualiza os perfis narrativos. A ingestão usa o Ollama e pode ser demorada em computadores modestos. Se algum documento falhar, consulte `GET /documents/{id}/status` e os logs da API antes de reexecutar.

### 4. Gerar um token de jogador

Os endpoints administrativos estão documentados em `API/API-IA-NPC/ia-api/openapi.yaml`. O fluxo é: criar um jogador (`POST /players`), aprová-lo (`PATCH /admin/players/{id}/approve`) e emitir token (`POST /admin/players/{id}/token`). Todos os endpoints administrativos requerem o token do administrador no cabeçalho `Authorization: Bearer TOKEN`.

O jogo solicita **o token do jogador** ao iniciar. Os tokens são opacos e são exibidos apenas na emissão; guarde o valor em local seguro. Não publique tokens no README ou no Git.

## Abrir e executar o jogo na Unity

1. Abra o **Unity Hub** e escolha **Add project from disk** (adicionar projeto existente).
2. Selecione a pasta **`Jogo/TCC`** — não a raiz do repositório.
3. Utilize o editor **Unity `6000.3.9f1`** indicado pelo projeto. Aguarde a importação dos pacotes de `Packages/manifest.json`.
4. Abra a cena `Assets/Scenes/AuthScene.unity` (ela aparece como primeira cena em `EditorBuildSettings.asset`). Outras cenas existentes são `MainMenu.unity`, `RoomScene.unity` e `CreditsScene.unity`.
5. No Inspector, encontre o GameObject com o componente **`NpcApiClient`** e altere o campo serializado `Base Url` da URL hospedada na Azure para **`http://127.0.0.1:3000`**. A alteração apenas no valor padrão do script não garante alteração do valor já salvo na cena/prefab.
6. Verifique se os componentes `PlayerAuthManager`, `GameSessionManager` e `NpcApiClient` estão presentes nas cenas/prefabs de inicialização e se os campos de autenticação têm referências válidas.
7. Verifique os campos `Game Scene Name` em `PlayerAuthController` e `MainMenuController`: o padrão dos scripts é **`GameScene`**, mas o arquivo disponível no projeto é **`RoomScene.unity`**. Se o Inspector não tiver uma substituição válida, defina **`RoomScene`**.
8. Entre no Play Mode pela cena de autenticação e informe um token de jogador aprovado e ativo. O Unity validará o token consultando o histórico de chat de um NPC.

A comunicação do cliente está implementada em `Jogo/TCC/Assets/Scripts/NPCs/NpcApiClient.cs`, que envia `Authorization: Bearer <token>` e inclui um UUID `sessionId` por partida. O endereço `localhost` só funciona quando o jogo e a API estão na **mesma máquina**; para jogar em outro computador, use o IP acessível do computador que executa a API e configure rede/firewall adequadamente.

### Build para Windows

Na Unity, abra **File > Build Profiles** (ou a janela de Build correspondente à versão instalada), selecione Windows e confira as cenas incluídas e sua ordem. Gere o executável para uma pasta de saída fora de `Assets/`. **Distribua a pasta completa do build**, não apenas o `.exe`.

## Endpoints e testes

| Método | Endpoint | Finalidade |
| --- | --- | --- |
| `GET` | `/health` | Verificar se a API está online |
| `GET` | `/npcs` | Listar NPCs cadastrados |
| `POST` | `/players` | Criar jogador pendente |
| `GET` | `/admin/players` | Listar jogadores (admin) |
| `PATCH` | `/admin/players/:id/approve` | Aprovar jogador (admin) |
| `POST` | `/admin/players/:id/token` | Emitir token (admin) |
| `POST` | `/chat` | Conversar com NPC (token de jogador) |
| `GET` | `/chat/:npcId/history?sessionId=UUID` | Consultar histórico autenticado |
| `GET` | `/documents/:id/status` | Acompanhar indexação |

Exemplo de envio de mensagem em PowerShell, com valores reais fornecidos pelo seu ambiente:

```powershell
$token = Read-Host 'Token do jogador'
$npcId = Read-Host 'ObjectId do NPC'
$sessionId = [guid]::NewGuid().ToString()
$headers = @{ Authorization = "Bearer $token" }
$body = @{ npcId = $npcId; sessionId = $sessionId; message = 'Olá! Você pode me ajudar?' } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/chat' -Method Post -Headers $headers -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

A documentação completa dos contratos e respostas HTTP está em [`API/API-IA-NPC/ia-api/openapi.yaml`](API/API-IA-NPC/ia-api/openapi.yaml).

## Solução de problemas

| Sintoma | Verificações recomendadas |
| --- | --- |
| `ECONNREFUSED` no MongoDB/Qdrant/Ollama | Confira `docker compose -f docker/docker-compose.yml ps`, as portas e o `.env`. |
| `/health` funciona, mas chat falha | A rota de saúde não testa Ollama, Qdrant, autorização ou NPCs. Consulte logs e `/npcs`. |
| Erro `401` ou `403` | Verifique se o token foi emitido, está ativo e pertence a jogador aprovado. |
| `404` em NPC | O ID usado no Unity não existe no MongoDB local; confira a etapa de provisionamento. |
| Processamento do documento falhou | Confira os modelos baixados, conexão Ollama/Qdrant, status do documento e logs. |
| Tempo de resposta muito longo | Verifique recursos de CPU/GPU/RAM, modelo selecionado e timeouts do `.env`. |
| Unity ainda chama Azure | Modifique o valor **serializado no Inspector** do `NpcApiClient`, não apenas o padrão em C#. |
| Cena não encontrada (`GameScene`) | Confira os nomes serializados dos controladores; o projeto contém `RoomScene.unity`. |
| Texturas/sprites faltantes após clone | Verifique instalação do Git LFS, `git lfs pull` e erros no Console da Unity. |
| Porta já em uso | Verifique processos locais e containers existentes antes de subir outra instância. |

Para interromper somente a infraestrutura Docker:

```powershell
docker compose -f docker/docker-compose.yml down
```

**Não use `down -v` sem intenção explícita de apagar os volumes persistidos** de MongoDB, Qdrant e Ollama.

## Documentação complementar

- [Documentação detalhada da API](API/API-IA-NPC/readme.md)
- [Contrato OpenAPI](API/API-IA-NPC/ia-api/openapi.yaml)
- [Arquitetura e avaliação da memória](API/API-IA-NPC/ia-api/MEMORY.md)
- [Configuração de implantação na Azure](API/API-IA-NPC/ia-api/deploy/azure/README.md)
- [Perfis e documentos do escape room](API/API-IA-NPC/ia-api/fixtures/escape-room/)

## Estado de reprodutibilidade

**API e serviços:** há instruções operacionais e arquivos de configuração no repositório. **Jogo completo com todos os NPCs e puzzles:** exige a criação dos NPCs com os IDs esperados pelos assets e script de publicação. Recomenda-se implementar um provisionador idempotente para reduzir essa etapa manual e validar a execução ponta a ponta em uma máquina limpa.

*Projeto acadêmico de TCC. Verifique autorização e privacidade dos dados narrativos antes de disponibilizar uma implantação pública.*
