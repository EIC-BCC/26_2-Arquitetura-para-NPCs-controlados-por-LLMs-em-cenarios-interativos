param(
    [string]$BaseUrl = 'http://127.0.0.1:13000',
    [datetime]$KnowledgeDate = [datetime]::Today,
    [ValidateRange(1, 120)]
    [int]$MaxWaitMinutes = 20,
    [switch]$Preview
)

$ErrorActionPreference = 'Stop'
$base = $BaseUrl.TrimEnd('/')
$root = Join-Path $PSScriptRoot '../fixtures/escape-room'
$ids = [ordered]@{
    ana = '6b11e5c82e93acfb2f5a5ec2'
    breno = '6b11e5c82e93acfb2f5a5ec3'
    leo = '6b11e5c82e93acfb2f5a5ec4'
    gustavo = '6b11e5c82e93acfb2f5a5ec5'
}

$documents = @(
    @{ File = 'organizacao-das-pistas.md'; Type = 'observation'; Npcs = @($ids.Keys); Source = 'observed'; Visibility = 'public' }
    @{ File = 'ana-pets.md'; Type = 'personal_info'; Npcs = @('ana') }
    @{ File = 'ana-bruno-informacoes-pessoais.md'; Type = 'personal_info'; Npcs = @('ana') }
    @{ File = 'breno/flamengo-informacoes-gerais.md'; Type = 'document'; Npcs = @('breno'); Source = 'read'; Visibility = 'public'; Event = 'breno-flamengo-geral' }
    @{ File = 'leo-familia-do-bruno.md'; Type = 'personal_info'; Npcs = @('leo') }
    @{ File = 'leo-homenagem-a-danny.md'; Type = 'observation'; Npcs = @('leo'); Source = 'observed' }
    @{ File = 'leo-gostos-danny.md'; Type = 'personal_info'; Npcs = @('leo') }
    @{ File = 'leo-musicas.md'; Type = 'personal_info'; Npcs = @('leo') }
    @{ File = 'gustavo-jogos-do-bruno.md'; Type = 'personal_info'; Npcs = @('gustavo') }
    @{ File = 'gustavo-personagens-do-bruno.md'; Type = 'personal_info'; Npcs = @('gustavo') }
)
$documents += @(Get-ChildItem -LiteralPath (Join-Path $root 'breno') -File |
    Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}\.md$' } |
    Sort-Object Name | ForEach-Object {
        @{ File = "breno/$($_.Name)"; Type = 'event'; Npcs = @('breno'); Source = 'read'; Event = "flamengo-$($_.BaseName)" }
    })

$profiles = @{}
foreach ($name in $ids.Keys) {
    $profiles[$name] = Get-Content -LiteralPath (Join-Path $root "$name-perfil.json") -Raw -Encoding UTF8
    $null = ConvertFrom-Json -InputObject $profiles[$name]
}
foreach ($item in $documents) {
    $item.Path = (Get-Item -LiteralPath (Join-Path $root $item.File)).FullName
}
$unmapped = Get-ChildItem -LiteralPath $root -Filter '*.md' -File -Recurse |
    Where-Object { $_.FullName -notin $documents.Path }
if ($unmapped) { throw "Documentos sem mapeamento: $($unmapped.Name -join ', ')" }

if ($Preview) {
    $documents | ForEach-Object {
        [pscustomobject]@{ File = $_.File; Type = $_.Type; NPCs = $_.Npcs -join ', ' }
    } | Format-Table -AutoSize
    return
}

function Invoke-ApiJson($method, $path, $payload) {
    $parameters = @{ Method = $method; Uri = "$base$path"; Headers = $headers; TimeoutSec = 30 }
    if ($null -ne $payload) {
        $parameters.ContentType = 'application/json; charset=utf-8'
        $parameters.Body = [Text.Encoding]::UTF8.GetBytes($payload)
    }
    Invoke-RestMethod @parameters
}

function Wait-Document($id, $name) {
    $deadline = (Get-Date).AddMinutes($MaxWaitMinutes)
    do {
        $state = Invoke-ApiJson Get "/documents/$id/status"
        if ($state.status -eq 'processed') { return }
        if ($state.status -notin @('pending', 'processing')) {
            throw "$name ($id): $($state.status) - $($state.errorMessage)"
        }
        Start-Sleep -Seconds 5
    } while ((Get-Date) -lt $deadline)
    throw "$name ($id) ainda em processamento. Confira o status antes de reenviar."
}

$token = Read-Host 'Token administrativo (sem Bearer)'
$headers = @{ Authorization = "Bearer $($token.Trim())" }
$null = Invoke-ApiJson Get '/admin/players'
foreach ($name in $ids.Keys) {
    $npc = Invoke-ApiJson Get "/npcs/$($ids[$name])"
    if ($npc.name -ne $name) { throw "ID inesperado para $name ($($ids[$name]))." }
}

$existing = (Invoke-ApiJson Get '/documents').documents
Add-Type -AssemblyName System.Net.Http
$client = New-Object System.Net.Http.HttpClient
$client.Timeout = [TimeSpan]::FromSeconds(60)
$client.DefaultRequestHeaders.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $token.Trim())
try {
    foreach ($item in $documents) {
        $fileName = [IO.Path]::GetFileName($item.Path)
        $eventId = if ($item.Event) { $item.Event } else { [IO.Path]::GetFileNameWithoutExtension($item.Path) }
        if ($fileName -eq 'organizacao-das-pistas.md') { $eventId = 'escape-room-organizacao' }
        $title = ((Get-Content -LiteralPath $item.Path -Encoding UTF8 -TotalCount 1) -replace '^#+\s*', '').Trim()
        $bindings = @(
            foreach ($name in $item.Npcs) {
                @{
                    npcId = $ids[$name]
                    sourceType = if ($item.Source) { $item.Source } else { 'experienced' }
                    visibility = if ($item.Visibility) { $item.Visibility } else { 'restricted' }
                    knowledgeDate = $KnowledgeDate.ToString('yyyy-MM-dd')
                }
            }
        )
        $matches = @($existing | Where-Object { $_.eventId -eq $eventId -or $_.originalName -eq $fileName })
        if ($matches.Count -gt 1) { throw "Mais de um registro corresponde a $fileName. Resolva a duplicidade antes de continuar." }
        if ($matches.Count -eq 1) {
            $document = $matches[0]
            $id = $document._id
            $currentIds = @($document.allowedNpcIds | ForEach-Object { [string]$_._id })
            $expectedIds = @($bindings | ForEach-Object { $_.npcId })
            if ((($currentIds | Sort-Object) -join ',') -ne (($expectedIds | Sort-Object) -join ',')) {
                if ($document.status -in @('pending', 'processing')) { Wait-Document $id $fileName }
                $payload = @{ knowledgeBindings = $bindings } | ConvertTo-Json -Depth 5 -Compress
                $null = Invoke-ApiJson Patch "/documents/$id" $payload
                Write-Host "$fileName -> $id (vinculos atualizados; arquivo existente mantido)"
            } else {
                Write-Host "$fileName -> $id (ja enviado; arquivo existente mantido)"
            }
        } else {
            $form = New-Object System.Net.Http.MultipartFormDataContent
            try {
                $fields = @{
                    title = $title
                    documentType = $item.Type
                    eventId = $eventId
                    knowledgeBindings = ConvertTo-Json -InputObject $bindings -Depth 5 -Compress
                }
                foreach ($field in $fields.GetEnumerator()) {
                    $form.Add((New-Object System.Net.Http.StringContent([string]$field.Value)), $field.Key)
                }
                $part = New-Object System.Net.Http.StreamContent([IO.File]::OpenRead($item.Path))
                $form.Add($part, 'file', $fileName)
                $response = $client.PostAsync("$base/documents/upload", $form).GetAwaiter().GetResult()
                try {
                    $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
                    if (-not $response.IsSuccessStatusCode) {
                        throw "$fileName - HTTP $([int]$response.StatusCode): $body"
                    }
                    $id = (ConvertFrom-Json -InputObject $body).document.id
                } finally { $response.Dispose() }
            } finally { $form.Dispose() }
            Write-Host "$fileName -> $id (enviado)"
        }
        Wait-Document $id $fileName
        foreach ($name in $item.Npcs) {
            $npc = Invoke-ApiJson Get "/npcs/$($ids[$name])"
            if ($id -notin @($npc.allowedDocuments | ForEach-Object { [string]$_._id })) {
                throw "$fileName processado, mas o vinculo com $name nao foi confirmado."
            }
        }
        Write-Host "  Processado e vinculado: $($item.Npcs -join ', ')"
    }
    foreach ($name in $ids.Keys) {
        $null = Invoke-ApiJson Patch "/npcs/$($ids[$name])" $profiles[$name]
        Write-Host "Perfil atualizado: $name ($($ids[$name]))"
    }
} finally {
    $client.Dispose()
}
