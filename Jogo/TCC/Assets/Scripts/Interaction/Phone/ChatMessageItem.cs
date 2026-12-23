using TMPro;
using UnityEngine;

public class ChatMessageItem : MonoBehaviour
{
    [Header("UI")]
    [SerializeField]
    private TMP_Text messageText;

    [SerializeField]
    private TMP_Text timeText;

    public void Setup(string message, string time)
    {
        messageText.text = message;
        timeText.text = time;
    }
}