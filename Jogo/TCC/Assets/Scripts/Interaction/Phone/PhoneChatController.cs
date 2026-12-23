using System;
using System.Globalization;
using System.Collections;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

public class PhoneChatController : MonoBehaviour
{
    public static PhoneChatController Instance
    {
        get;
        private set;
    }

    private NpcApiClient apiClient =>
        NpcApiClient.Instance;

    private string sessionId =>
        GameSessionManager.Instance.SessionId;

    [Header("Controllers")]
    [SerializeField]
    private ChatListController chatListController;

    [Header("Header")]
    [SerializeField]
    private Image profilePicture;

    [SerializeField]
    private TMP_Text contactName;

    [Header("Messages")]
    [SerializeField]
    private Transform chatContent;

    [SerializeField]
    private ScrollRect chatScrollRect;

    [SerializeField]
    private ChatMessageItem playerMessagePrefab;

    [SerializeField]
    private ChatMessageItem npcMessagePrefab;

    [Header("Input")]
    [SerializeField]
    private TMP_InputField messageInput;

    [SerializeField]
    private Button sendButton;

    [SerializeField]
    private TMP_Text typingText;

    private PhoneContactData currentContact;

    private class ChatMessage
    {
        public string text;
        public string time;
        public bool isPlayer;
    }

    private Dictionary<string, List<ChatMessage>> conversations =
        new Dictionary<string, List<ChatMessage>>();

    private Dictionary<string, string> drafts =
        new Dictionary<string, string>();

    private Dictionary<string, string> errors =
        new Dictionary<string, string>();

    private HashSet<string> pendingResponses =
        new HashSet<string>();

    private HashSet<string> loadingHistory =
        new HashSet<string>();

    private HashSet<string> needsHistorySync =
        new HashSet<string>();

    private void Awake()
    {
        Instance = this;
    }

    private void OnDestroy()
    {
        if (Instance == this)
            Instance = null;
    }

    public void OpenChat(PhoneContactData contact)
    {
        if (contact == null)
            return;

        if (apiClient == null ||
            GameSessionManager.Instance == null)
        {
            Debug.LogError(
                "Gerenciadores globais não inicializados."
            );

            return;
        }

        if (!apiClient.HasToken)
        {
            Debug.LogError(
                "Jogador não autenticado."
            );

            return;
        }

        SaveCurrentDraft();

        currentContact = contact;

        string npcId = contact.npcId;

        chatListController.AddConversation(contact);

        EnsureConversation(npcId);

        profilePicture.sprite = contact.profilePicture;
        profilePicture.preserveAspect = true;

        contactName.text = contact.displayName;

        messageInput.text = drafts.ContainsKey(npcId)
            ? drafts[npcId]
            : "";

        PhoneUI.Instance.GoToChat();

        RenderConversation();

        if (!pendingResponses.Contains(npcId) &&
            !loadingHistory.Contains(npcId))
        {
            StartCoroutine(
                LoadHistoryRoutine(npcId)
            );
        }

        UpdateInputState();
    }

    private void EnsureConversation(string npcId)
    {
        if (!conversations.ContainsKey(npcId))
        {
            conversations[npcId] =
                new List<ChatMessage>();
        }
    }

    private bool IsCurrentContact(string npcId)
    {
        return currentContact != null &&
               currentContact.npcId == npcId;
    }

    private IEnumerator LoadHistoryRoutine(string npcId)
    {
        if (loadingHistory.Contains(npcId))
            yield break;

        loadingHistory.Add(npcId);

        UpdateInputState();

        yield return apiClient.GetHistory(
            npcId,
            sessionId,

            history =>
            {
                if (history.messages == null ||
                    history.npcId != npcId)
                {
                    needsHistorySync.Add(npcId);

                    errors[npcId] =
                        "Histórico inválido.";

                    return;
                }

                ReplaceHistory(npcId, history);

                needsHistorySync.Remove(npcId);

                errors.Remove(npcId);
            },

            error =>
            {
                needsHistorySync.Add(npcId);

                errors[npcId] = error;
            }
        );

        loadingHistory.Remove(npcId);

        UpdateInputState();
    }

    private void ReplaceHistory(
        string npcId,
        ChatHistory history)
    {
        EnsureConversation(npcId);

        List<ChatMessage> messages =
            conversations[npcId];

        messages.Clear();

        foreach (HistoryMessage message in history.messages)
        {
            if (message.role != "user" &&
                message.role != "assistant")
            {
                continue;
            }

            messages.Add(new ChatMessage
            {
                text = message.content,
                time = FormatTimestamp(message.timestamp),
                isPlayer = message.role == "user"
            });
        }

        UpdateConversationPreview(npcId);

        if (IsCurrentContact(npcId))
        {
            RenderConversation();
        }
    }

    public void SendCurrentMessage()
    {
        if (currentContact == null)
            return;

        string npcId = currentContact.npcId;

        if (pendingResponses.Contains(npcId) ||
            loadingHistory.Contains(npcId) ||
            needsHistorySync.Contains(npcId))
        {
            return;
        }

        string message = messageInput.text.Trim();

        if (string.IsNullOrWhiteSpace(message))
            return;

        errors.Remove(npcId);

        messageInput.text = "";

        drafts[npcId] = "";

        pendingResponses.Add(npcId);

        AddMessage(
            npcId,
            message,
            true,
            DateTime.Now.ToString("HH:mm")
        );

        UpdateInputState();

        StartCoroutine(
            SendMessageRoutine(npcId, message)
        );
    }

    private IEnumerator SendMessageRoutine(
        string npcId,
        string message)
    {
        bool success = false;

        ChatReply reply = null;

        string requestError = null;

        yield return apiClient.SendMessage(
            npcId,
            sessionId,
            message,

            response =>
            {
                if (response.npcId != npcId ||
                    string.IsNullOrWhiteSpace(response.message))
                {
                    requestError =
                        "Resposta inválida da API.";

                    return;
                }

                success = true;

                reply = response;
            },

            error =>
            {
                requestError = error;
            }
        );

        if (success)
        {
            AddMessage(
                npcId,
                reply.message,
                false,
                FormatTimestamp(reply.timestamp)
            );
        }
        else
        {
            errors[npcId] = requestError;

            drafts[npcId] = message;

            if (IsCurrentContact(npcId))
            {
                messageInput.text = message;
            }
        }

        // Sincroniza com o histórico oficial da API.
        needsHistorySync.Add(npcId);

        yield return LoadHistoryRoutine(npcId);

        pendingResponses.Remove(npcId);

        if (!success)
        {
            errors[npcId] = needsHistorySync.Contains(npcId)
                ? "Falha na sincronização. Reabra o chat."
                : "Envio não confirmado. Confira o histórico.";
        }

        UpdateInputState();
    }

    private void AddMessage(
        string npcId,
        string message,
        bool isPlayer,
        string time)
    {
        EnsureConversation(npcId);

        ChatMessage chatMessage = new ChatMessage
        {
            text = message,
            time = time,
            isPlayer = isPlayer
        };

        conversations[npcId].Add(chatMessage);

        UpdateConversationPreview(npcId);

        if (IsCurrentContact(npcId))
        {
            CreateMessageItem(chatMessage);

            ScrollToBottom();
        }
    }

    private void UpdateConversationPreview(string npcId)
    {
        List<ChatMessage> messages =
            conversations[npcId];

        if (messages.Count == 0)
        {
            chatListController.UpdateConversation(
                npcId,
                "",
                ""
            );

            return;
        }

        ChatMessage lastMessage =
            messages[messages.Count - 1];

        chatListController.UpdateConversation(
            npcId,
            lastMessage.text,
            lastMessage.time
        );
    }

    private void RenderConversation()
    {
        ClearMessages();

        if (currentContact == null)
            return;

        string npcId = currentContact.npcId;

        EnsureConversation(npcId);

        foreach (ChatMessage message in conversations[npcId])
        {
            CreateMessageItem(message);
        }

        ScrollToBottom();
    }

    private void CreateMessageItem(ChatMessage message)
    {
        ChatMessageItem prefab = message.isPlayer
            ? playerMessagePrefab
            : npcMessagePrefab;

        ChatMessageItem item = Instantiate(
            prefab,
            chatContent
        );

        item.Setup(
            message.text,
            message.time
        );
    }

    private void ClearMessages()
    {
        foreach (Transform child in chatContent)
        {
            child.gameObject.SetActive(false);

            Destroy(child.gameObject);
        }
    }

    private void SaveCurrentDraft()
    {
        if (currentContact == null)
            return;

        drafts[currentContact.npcId] =
            messageInput.text;
    }

    private void UpdateInputState()
    {
        if (currentContact == null)
        {
            sendButton.interactable = false;

            messageInput.interactable = false;

            typingText.text = "";

            return;
        }

        string npcId = currentContact.npcId;

        bool isWaiting =
            pendingResponses.Contains(npcId);

        bool isLoading =
            loadingHistory.Contains(npcId);

        bool requiresSync =
            needsHistorySync.Contains(npcId);

        sendButton.interactable =
            !isWaiting &&
            !isLoading &&
            !requiresSync;

        messageInput.interactable =
            !isWaiting &&
            !isLoading;

        if (isWaiting)
        {
            typingText.text =
                currentContact.displayName +
                " está digitando...";
        }
        else if (isLoading)
        {
            typingText.text =
                "Carregando mensagens...";
        }
        else if (errors.ContainsKey(npcId))
        {
            typingText.text = errors[npcId];
        }
        else
        {
            typingText.text = "";
        }
    }

    private string FormatTimestamp(string timestamp)
    {
        if (DateTimeOffset.TryParse(
            timestamp,
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out DateTimeOffset date))
        {
            return date.ToLocalTime().ToString("HH:mm");
        }

        return "";
    }

    private void ScrollToBottom()
    {
        if (chatScrollRect.gameObject.activeInHierarchy)
        {
            StartCoroutine(
                ScrollToBottomRoutine()
            );
        }
    }

    private IEnumerator ScrollToBottomRoutine()
    {
        yield return null;

        Canvas.ForceUpdateCanvases();

        chatScrollRect.verticalNormalizedPosition = 0f;
    }

    public void GoBack()
    {
        SaveCurrentDraft();

        currentContact = null;

        PhoneUI.Instance.GoToMessages();
    }
}