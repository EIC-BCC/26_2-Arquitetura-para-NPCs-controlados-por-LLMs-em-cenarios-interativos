
using TMPro;
using UnityEngine;
using UnityEngine.UI;

public class ChatListItem : MonoBehaviour
{
    [Header("UI References")]
    [SerializeField] private Image profilePicture;
    [SerializeField] private TMP_Text contactName;
    [SerializeField] private TMP_Text lastMessage;
    [SerializeField] private TMP_Text timeText;

    private PhoneContactData contact;

    public string NpcId => contact != null
        ? contact.npcId
        : null;

    public void Setup(PhoneContactData contactData)
    {
        contact = contactData;

        contactName.text = contact.displayName;

        profilePicture.sprite = contact.profilePicture;
        profilePicture.preserveAspect = true;

        SetLastMessage(null, null);
    }

    public void SetLastMessage(
        string message,
        string time)
    {
        bool hasMessage = !string.IsNullOrEmpty(message);

        lastMessage.text = hasMessage
            ? message
            : "Nenhuma mensagem";

        timeText.text = hasMessage
            ? (time ?? "")
            : "";
    }

    public void OpenChat()
    {
        if (contact == null)
        {
            Debug.LogError("ChatListItem sem contato configurado.");
            return;
        }

        if (PhoneChatController.Instance == null)
        {
            Debug.LogError("PhoneChatController não inicializado.");
            return;
        }

        Debug.Log("Abrindo chat com NPC: " + contact.npcId);

        PhoneChatController.Instance.OpenChat(contact);
    }
}
