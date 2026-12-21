# Implantação da API na VM do TCC

Pré-requisitos: VM Ubuntu x64 com Node.js 24 em /usr/local/bin/node, Docker Compose, usuário azureuser e SSH liberado apenas para o IP do operador.

## Transferir a versão atual

No **PowerShell local**, empacote apenas código, configurações de exemplo e fixtures. O comando usa o caminho absoluto da raiz do repositório, então funciona mesmo se o PowerShell abrir em System32. Cole o bloco inteiro para que um erro de empacotamento impeça o envio. Isso inclui os arquivos ainda não commitados, sem enviar .env, node_modules, uploads, credenciais ou resultados de testes.

```powershell
& {
    $repoTcc = 'C:\Users\NIT\Desktop\TCC\API-IA-NPC'
    $pacote = Join-Path $env:TEMP ("tcc-npc-" + [guid]::NewGuid() + ".tar.gz")
    tar.exe -czf $pacote -C $repoTcc ia-api/src ia-api/docker ia-api/deploy ia-api/scripts ia-api/fixtures ia-api/test ia-api/package.json ia-api/package-lock.json ia-api/.env.azure.example ia-api/.env.example ia-api/insomnia-ia-api.json ia-api/openapi.yaml
    if ($LASTEXITCODE -ne 0) { throw "Falha ao empacotar a API; nada foi enviado." }
    scp -i "$env:USERPROFILE\Downloads\vm-tcc-npc_key.pem" $pacote azureuser@20.226.13.246:~/tcc-npc.tar.gz
    if ($LASTEXITCODE -ne 0) { throw "Falha na transferência." }
}
```

Se a versão já estiver commitada e publicada, também é possível clonar essa revisão em ~/tcc-npc em vez de transferir um pacote. Não use o arquivo acima para atualizar uma implantação ativa sem antes preservar os dados.

## Instalar no Ubuntu

Execute na sessão SSH. Se usou Git, pule a extração:

```bash
mkdir -p ~/tcc-npc
tar -xzf ~/tcc-npc.tar.gz -C ~/tcc-npc
cd ~/tcc-npc/ia-api
mkdir -p uploads
umask 077
cp -n .env.azure.example .env
npm ci
npm test
```

Confirme que o .env ativo contém HOST e DEPENDENCY_BIND_HOST iguais a 127.0.0.1. Use --env-file .env em todos os comandos Compose para que o bind seja aplicado.

```bash
sudo systemctl enable --now docker
sudo docker compose --env-file .env -f docker/docker-compose.yml up -d
sudo docker compose --env-file .env -f docker/docker-compose.yml ps
sudo docker compose --env-file .env -f docker/docker-compose.yml exec ollama ollama pull qwen3:4b
sudo docker compose --env-file .env -f docker/docker-compose.yml exec ollama ollama pull qwen3:4b-instruct
sudo docker compose --env-file .env -f docker/docker-compose.yml exec ollama ollama pull nomic-embed-text

sudo install -m 644 deploy/azure/tcc-npc-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now tcc-npc-api
sudo systemctl status tcc-npc-api --no-pager
curl -fsS http://127.0.0.1:3000/health
```

Se o caminho do Node divergir, confira com command -v node e ajuste ExecStart na unidade. Consulte os logs com sudo journalctl -u tcc-npc-api -n 50. O health verifica a API, não confirma que a inferência funciona.

## Criar o primeiro administrador e os dados

Na VM, no diretório da API:

```bash
npm run admin:create -- admin-tcc@example.com "Administrador TCC"
```

Use um e-mail exclusivo da conta administrativa. O comando cria um jogador aprovado e emite um token Bearer com escopos admin e chat. Guarde o token imediatamente: apenas seu hash fica no banco. O comando não altera contas já existentes e não apaga dados. Se perder o primeiro token e não tiver outro admin, crie uma nova conta administrativa com e-mail distinto e use-a para revogar o token antigo.

No PowerShell, abra um segundo terminal para o túnel administrativo:

```powershell
ssh -N -L 13000:127.0.0.1:3000 -i "$env:USERPROFILE\Downloads\vm-tcc-npc_key.pem" azureuser@20.226.13.246
```

Com o túnel aberto, importe a [coleção do Insomnia](../../insomnia-ia-api.json) ou use o [contrato OpenAPI](../../openapi.yaml). Ajuste a URL base para http://127.0.0.1:13000 e use o cabeçalho Authorization: Bearer TOKEN_ADMIN nas chamadas administrativas.

1. Crie os NPCs reais com POST /npcs. Informe name, description e personality.
2. Envie documentos com POST /documents/upload em multipart/form-data, usando os IDs dos NPCs nos vínculos de conhecimento. Confira GET /documents/{id}/status antes de iniciar os testes. Use os formatos e exemplos do [guia operacional](../../../passo-a-passo-operacao.md).
3. Cadastre cada jogador com POST /players (name e email). Aprove com PATCH /admin/players/{id}/approve e emita seu token com POST /admin/players/{id}/token, corpo {"scopes":["chat"]}. Não distribua o token administrativo. Para revogar, liste os tokens com GET /admin/players/{id}/tokens e use DELETE /admin/tokens/{id}.
4. Teste POST /chat com o token do jogador e o corpo {"npcId":"ID_DO_NPC","sessionId":"UUID_DA_PARTIDA","message":"Pergunta do jogador"}. Reutilize o UUID na mesma partida. Verifique resposta baseada nos documentos e histórico com GET /chat/{npcId}/history?sessionId=UUID_DA_PARTIDA.

O comando npm run seed é **opcional e destrutivo**, para um ambiente descartável de demonstração. Não o execute depois de criar contas, NPCs ou documentos que deseja preservar.

## Publicar o chat e preparar a coleta

1. Configure um rótulo DNS no IP público da VM e instale o [Caddy](https://caddyserver.com/docs/install#debian-ubuntu-raspbian).
2. Copie o [modelo Caddyfile](./Caddyfile) para /etc/caddy/Caddyfile, substitua HOSTNAME_COMPLETO_DO_AZURE pelo DNS exibido no portal e libere TCP 80/443 no NSG. Não exponha 3000, 27017, 6333 ou 11434.
3. Rode sudo caddy validate --config /etc/caddy/Caddyfile e sudo systemctl reload caddy. Teste /health e /chat por HTTPS a partir do cliente real; /admin, /players, /npcs e /documents devem retornar 404 publicamente. Se o jogo precisar de uma listagem de NPCs, forneça apenas os dados necessários ao cliente; não publique fichas completas sem revisar seu conteúdo.
4. Antes dos convites, faça um piloto com 1 e 3 jogadores simultâneos, meça respostas e timeouts, e confirme que os serviços voltam depois de reiniciar a VM. O modelo 4B roda em CPU e pode produzir resultados diferentes do 120B remoto.
5. Preserve os volumes do MongoDB e do Qdrant e a pasta uploads. Não use docker compose down -v durante a coleta. Exporte e confira os dados antes de excluir a VM.
