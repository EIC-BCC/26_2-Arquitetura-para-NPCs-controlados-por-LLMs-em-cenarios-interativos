using System;
using System.Collections;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

public class NpcApiClient : MonoBehaviour
{
    public static NpcApiClient Instance
    {
        get;
        private set;
    }

    [Header("API")]
    [SerializeField]
    private string baseUrl =
        "https://tcc-npc-api.brazilsouth.cloudapp.azure.com";

    [SerializeField]
    private int timeout = 120;

    [SerializeField]
    private int authenticationTimeout = 20;

    public bool HasToken =>
        PlayerAuthManager.Instance != null &&
        PlayerAuthManager.Instance.IsAuthenticated;

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(this);
            return;
        }

        Instance = this;

        DontDestroyOnLoad(gameObject);
    }

    public IEnumerator ValidateToken(
        string token,
        string npcId,
        string sessionId,
        Action onSuccess,
        Action<string> onError)
    {
        string path = GetHistoryPath(npcId, sessionId);

        yield return ExecuteRequest<ChatHistory>(
            path,
            UnityWebRequest.kHttpVerbGET,
            null,
            token,
            authenticationTimeout,

            history =>
            {
                if (history.npcId != npcId ||
                    history.messages == null)
                {
                    onError?.Invoke(
                        "Resposta inválida do servidor."
                    );

                    return;
                }

                onSuccess?.Invoke();
            },

            (statusCode, error) =>
            {
                if (statusCode == 401 ||
                    statusCode == 403)
                {
                    onError?.Invoke("Token Inexistente");
                }
                else
                {
                    onError?.Invoke(error);
                }
            }
        );
    }

    public IEnumerator SendMessage(
        string npcId,
        string sessionId,
        string message,
        Action<ChatReply> onSuccess,
        Action<string> onError)
    {
        ChatRequest body = new ChatRequest
        {
            npcId = npcId,
            sessionId = sessionId,
            message = message
        };

        string json = JsonUtility.ToJson(body);

        yield return ExecuteRequest<ChatReply>(
            "/chat",
            UnityWebRequest.kHttpVerbPOST,
            json,
            GetPlayerToken(),
            timeout,
            onSuccess,
            (statusCode, error) =>
                onError?.Invoke(error)
        );
    }

    public IEnumerator GetHistory(
        string npcId,
        string sessionId,
        Action<ChatHistory> onSuccess,
        Action<string> onError)
    {
        string path = GetHistoryPath(npcId, sessionId);

        yield return ExecuteRequest<ChatHistory>(
            path,
            UnityWebRequest.kHttpVerbGET,
            null,
            GetPlayerToken(),
            timeout,
            onSuccess,
            (statusCode, error) =>
                onError?.Invoke(error)
        );
    }

    private string GetPlayerToken()
    {
        if (PlayerAuthManager.Instance == null)
            return null;

        return PlayerAuthManager.Instance.PlayerToken;
    }

    private string GetHistoryPath(
        string npcId,
        string sessionId)
    {
        return
            $"/chat/{UnityWebRequest.EscapeURL(npcId)}/history" +
            $"?sessionId={UnityWebRequest.EscapeURL(sessionId)}";
    }

    private IEnumerator ExecuteRequest<T>(
        string path,
        string method,
        string json,
        string token,
        int requestTimeout,
        Action<T> onSuccess,
        Action<long, string> onError)
        where T : class
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            onError?.Invoke(
                401,
                "Token Inexistente"
            );

            yield break;
        }

        string url = baseUrl.TrimEnd('/') + path;

        using (UnityWebRequest request =
            new UnityWebRequest(url, method))
        {
            request.downloadHandler =
                new DownloadHandlerBuffer();

            request.SetRequestHeader(
                "Authorization",
                "Bearer " + token
            );

            request.SetRequestHeader(
                "Accept",
                "application/json"
            );

            request.timeout = requestTimeout;

            if (json != null)
            {
                request.uploadHandler =
                    new UploadHandlerRaw(
                        Encoding.UTF8.GetBytes(json)
                    );

                request.SetRequestHeader(
                    "Content-Type",
                    "application/json"
                );
            }

            yield return request.SendWebRequest();

            if (request.result !=
                UnityWebRequest.Result.Success)
            {
                Debug.LogWarning(
                    $"API Error: {request.responseCode} - " +
                    request.error
                );

                onError?.Invoke(
                    request.responseCode,
                    GetErrorMessage(request.responseCode)
                );

                yield break;
            }

            T result = null;

            try
            {
                result = JsonUtility.FromJson<T>(
                    request.downloadHandler.text
                );
            }
            catch (Exception exception)
            {
                Debug.LogError(exception.Message);
            }

            if (result == null)
            {
                onError?.Invoke(
                    request.responseCode,
                    "Resposta inválida da API."
                );

                yield break;
            }

            onSuccess?.Invoke(result);
        }
    }

    private string GetErrorMessage(long statusCode)
    {
        switch (statusCode)
        {
            case 400:
                return "Dados da requisição inválidos.";

            case 401:
                return "Token Inexistente";

            case 403:
                return "Jogador sem autorização.";

            case 404:
                return "NPC ou endpoint não encontrado.";

            case 409:
                return "Conversa ocupada ou alterada.";

            case 500:
            case 503:
                return "Servidor temporariamente indisponível.";

            case 0:
                return "Não foi possível conectar ao servidor.";

            default:
                return "Não foi possível confirmar a operação.";
        }
    }

    private void OnDestroy()
    {
        if (Instance == this)
            Instance = null;
    }
}