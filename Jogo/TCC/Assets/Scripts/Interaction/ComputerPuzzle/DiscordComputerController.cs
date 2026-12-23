
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;
using TMPro;
using System.Collections;

public class DiscordComputerController : MonoBehaviour
{
    [System.Serializable]
    public class DiscordMessage
    {
        public string sender;

        [TextArea(2, 5)]
        public string message;
    }

    [Header("Chat UI")]
    [SerializeField] private Transform chatContent;
    [SerializeField] private GameObject messagePrefab;
    [SerializeField] private TMP_InputField messageInput;
    [SerializeField] private ScrollRect scrollRect;

    [Header("Initial Conversation")]
    [SerializeField] private DiscordMessage[] initialMessages;

    [Header("User")]
    [SerializeField] private string playerName = "Jonathans21";
    [SerializeField] private string npcName = "Guss";

    [Header("Profile Pictures")]
    [SerializeField] private Sprite playerPhoto;
    [SerializeField] private Sprite npcPhoto;

    [Header("Status")]
    [SerializeField] private TMP_Text statusText;
    [SerializeField] private Button sendButton;

    [Header("Events")]
    [SerializeField] private UnityEvent<string> onMessageSent;
    [SerializeField] private UnityEvent onChatOpened;

    private Coroutine scrollCoroutine;

    private bool canSend;

    public string NpcName => npcName;

    private void Awake()
    {
        messageInput.onSubmit.AddListener(OnSubmit);

        LoadInitialConversation();

        SetInputEnabled(false);
    }

    private void OnEnable()
    {
        UpdateScroll();

        onChatOpened?.Invoke();
    }

    private void OnDisable()
    {
        if (scrollCoroutine != null)
        {
            StopCoroutine(scrollCoroutine);
            scrollCoroutine = null;
        }
    }

    private void OnDestroy()
    {
        if (messageInput != null)
        {
            messageInput.onSubmit.RemoveListener(OnSubmit);
        }
    }

    private void OnSubmit(string value)
    {
        Debug.Log("[Discord] Enter reconhecido: " + value);

        SendMessage();
    }

    private void LoadInitialConversation()
    {
        if (initialMessages == null)
            return;

        foreach (DiscordMessage message in initialMessages)
        {
            AddMessage(message.sender, message.message);
        }
    }

    
    public void SendMessage()
    {
        Debug.Log("[Discord] Tentando enviar mensagem.");

        if (!canSend)
        {
            Debug.LogWarning(
                "[Discord] Envio bloqueado: canSend = false"
            );

            return;
        }

        string message = messageInput.text.Trim();

        if (string.IsNullOrWhiteSpace(message))
        {
            Debug.LogWarning(
                "[Discord] Mensagem vazia."
            );

            return;
        }

        SetInputEnabled(false);

        AddMessage(playerName, message);

        messageInput.text = "";

        Debug.Log("[Discord] Disparando onMessageSent.");

        onMessageSent?.Invoke(message);
    }


    public void ReceiveNPCMessage(string message)
    {
        AddMessage(npcName, message);
    }

    public void AddPlayerMessage(string message)
    {
        AddMessage(playerName, message);
    }

    public void AddMessage(string sender, string message)
    {
        GameObject messageObject = Instantiate(
            messagePrefab,
            chatContent
        );

        TMP_Text senderText = messageObject
            .transform.Find("Sender/SenderText")
            .GetComponent<TMP_Text>();

        TMP_Text messageText = messageObject
            .transform.Find("MessageText")
            .GetComponent<TMP_Text>();

        Image photoSender = messageObject
            .transform.Find("Sender/PhotoMask/PhotoSender")
            .GetComponent<Image>();

        senderText.text = sender;
        messageText.text = message;

        photoSender.sprite = sender == playerName
            ? playerPhoto
            : npcPhoto;

        UpdateScroll();
    }

    public void ReplaceHistory(ChatHistory history)
    {
        ClearMessages();

        LoadInitialConversation();

        if (history.messages != null)
        {
            foreach (HistoryMessage message in history.messages)
            {
                if (message.role == "user")
                {
                    AddPlayerMessage(message.content);
                }
                else if (message.role == "assistant")
                {
                    ReceiveNPCMessage(message.content);
                }
            }
        }

        UpdateScroll();
    }

    private void ClearMessages()
    {
        foreach (Transform child in chatContent)
        {
            child.gameObject.SetActive(false);

            Destroy(child.gameObject);
        }
    }

    public void SetInputEnabled(bool enabled)
    {
        canSend = enabled;

        messageInput.interactable = enabled;

        if (sendButton != null)
        {
            sendButton.interactable = enabled;
        }
    }

    public void SetStatus(string status)
    {
        if (statusText != null)
        {
            statusText.text = status;
        }
    }

    public void RestoreDraft(string message)
    {
        messageInput.text = message;
    }

    public void FocusInput()
    {
        if (isActiveAndEnabled && canSend)
        {
            messageInput.ActivateInputField();
        }
    }

    private void UpdateScroll()
    {
        if (!isActiveAndEnabled)
            return;

        if (scrollCoroutine != null)
        {
            StopCoroutine(scrollCoroutine);
        }

        scrollCoroutine = StartCoroutine(ScrollToBottom());
    }

    private IEnumerator ScrollToBottom()
    {
        yield return null;

        Canvas.ForceUpdateCanvases();

        LayoutRebuilder.ForceRebuildLayoutImmediate(
            (RectTransform)chatContent
        );

        scrollRect.verticalNormalizedPosition = 0f;

        scrollCoroutine = null;
    }
}
