using System.Collections.Generic;
using UnityEngine;

public class ChatListController : MonoBehaviour
{
    [Header("UI")]
    [SerializeField] private Transform chatListContent;
    [SerializeField] private ChatListItem chatListItemPrefab;

    [Header("Debug")]
    [SerializeField] private PhoneContactData testContact;

    private Dictionary<string, ChatListItem> chatItems =
        new Dictionary<string, ChatListItem>();

    [ContextMenu("Test Add Conversation")]
    private void TestAddConversation()
    {
        AddConversation(testContact);
    }

    [ContextMenu("Test Update Last Message")]
    private void TestUpdateLastMessage()
    {
        if (testContact == null)
            return;

        UpdateConversation(
            testContact.npcId,
            "Você sabe onde ele estava ontem?",
            "19:42"
        );
    }

    public void AddConversation(PhoneContactData contact)
    {
        if (contact == null)
            return;

        // Impede conversas duplicadas
        if (chatItems.ContainsKey(contact.npcId))
            return;

        ChatListItem item = Instantiate(
            chatListItemPrefab,
            chatListContent
        );

        item.Setup(contact);

        chatItems.Add(contact.npcId, item);
    }

    public void UpdateConversation(
        string npcId,
        string message,
        string time)
    {
        if (chatItems.TryGetValue(npcId, out ChatListItem item))
        {
            item.SetLastMessage(message, time);
        }
    }
}