
using System.Collections;
using UnityEngine;

public class DiscordChatController : MonoBehaviour
{
    [Header("NPC")]
    [SerializeField]
    private string npcId;

    [Header("Discord UI")]
    [SerializeField]
    private DiscordComputerController discordUI;

    private NpcApiClient apiClient =>
        NpcApiClient.Instance;

    private string sessionId =>
        GameSessionManager.Instance.SessionId;

    private bool isWaiting;
    private bool isLoadingHistory;
    private bool needsHistorySync = true;

    public void OpenChat()
    {
        if (isWaiting || isLoadingHistory)
            return;

        if (!ValidateConfiguration())
            return;

        StartCoroutine(LoadHistoryRoutine());
    }

    
    public void SendMessage(string message)
    {
        Debug.Log("[DiscordChatController] Mensagem recebida: " + message);

        Debug.Log(
            $"isWaiting: {isWaiting} | " +
            $"isLoadingHistory: {isLoadingHistory} | " +
            $"needsHistorySync: {needsHistorySync}"
        );

        if (isWaiting ||
            isLoadingHistory ||
            needsHistorySync)
        {
            Debug.LogWarning("[DiscordChatController] Envio bloqueado.");
            return;
        }

        if (!ValidateConfiguration())
        {
            Debug.LogError("[DiscordChatController] Configuração inválida.");

            discordUI.RestoreDraft(message);
            return;
        }

        if (string.IsNullOrWhiteSpace(message))
        {
            Debug.LogWarning("[DiscordChatController] Mensagem vazia.");
            return;
        }

        Debug.Log("[DiscordChatController] Iniciando coroutine de envio.");

        StartCoroutine(SendMessageRoutine(message));
    }

    private bool ValidateConfiguration()
    {
        if (discordUI == null)
        {
            Debug.LogError("Discord UI não configurada.");
            return false;
        }

        if (apiClient == null ||
            GameSessionManager.Instance == null)
        {
            discordUI.SetStatus(
                "Gerenciadores não inicializados."
            );

            discordUI.SetInputEnabled(false);

            return false;
        }

        if (!apiClient.HasToken)
        {
            discordUI.SetStatus(
                "Jogador não autenticado."
            );

            discordUI.SetInputEnabled(false);

            return false;
        }

        if (string.IsNullOrWhiteSpace(npcId))
        {
            discordUI.SetStatus(
                "NPC não configurado."
            );

            discordUI.SetInputEnabled(false);

            return false;
        }

        return true;
    }

    private IEnumerator LoadHistoryRoutine()
    {
        isLoadingHistory = true;

        discordUI.SetInputEnabled(false);

        discordUI.SetStatus(
            "Carregando mensagens..."
        );

        yield return apiClient.GetHistory(
            npcId,
            sessionId,

            history =>
            {
                if (history.npcId != npcId ||
                    history.messages == null)
                {
                    needsHistorySync = true;

                    discordUI.SetStatus(
                        "Histórico inválido."
                    );

                    return;
                }

                discordUI.ReplaceHistory(history);

                needsHistorySync = false;

                discordUI.SetStatus("");
            },

            error =>
            {
                needsHistorySync = true;

                discordUI.SetStatus(error);
            }
        );

        isLoadingHistory = false;

        UpdateInputState();
    }

    private IEnumerator SendMessageRoutine(string message)
    {
        isWaiting = true;

        discordUI.SetInputEnabled(false);

        discordUI.SetStatus(
            discordUI.NpcName + " está digitando..."
        );

        bool success = false;

        string requestError = "";

        Debug.Log("[Discord API] Iniciando requisição POST /chat");
        Debug.Log("[Discord API] NPC ID: " + npcId);
        Debug.Log("[Discord API] Session ID: " + sessionId);
        Debug.Log("[Discord API] Mensagem: " + message);

        yield return apiClient.SendMessage(
            npcId,
            sessionId,
            message,

            response =>
            {
                if (response.npcId != npcId ||
                    string.IsNullOrWhiteSpace(response.message))
                {
                    requestError = "Resposta inválida da API.";
                    return;
                }

                success = true;

                discordUI.ReceiveNPCMessage(
                    response.message
                );
                Debug.Log("[Discord API] Resposta recebida: " + response.message);
            },

            error =>
            {
                requestError = error;
            }
        );

        // Recupera o histórico oficial da API,
        // evitando mensagens duplicadas.
        needsHistorySync = true;

        yield return LoadHistoryRoutine();

        isWaiting = false;

        if (!success)
        {
            discordUI.RestoreDraft(message);

            if (needsHistorySync)
            {
                discordUI.SetStatus(
                    "Falha na sincronização. Reabra o Discord."
                );
            }
            else
            {
                discordUI.SetStatus(
                    "Envio não confirmado. Confira o histórico."
                );
            }

            Debug.LogWarning(requestError);
        }
        else if (needsHistorySync)
        {
            discordUI.SetStatus(
                "Falha na sincronização. Reabra o Discord."
            );
        }

        UpdateInputState();

        discordUI.FocusInput();
    }

    private void UpdateInputState()
    {
        bool canSend =
            !isWaiting &&
            !isLoadingHistory &&
            !needsHistorySync;

        discordUI.SetInputEnabled(canSend);
    }
}
