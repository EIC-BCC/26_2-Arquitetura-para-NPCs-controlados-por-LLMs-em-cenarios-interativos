using System.Text.RegularExpressions;
using TMPro;
using UnityEngine;

public class NewConversationController : MonoBehaviour
{
    [Header("Contacts")]
    [SerializeField]
    private PhoneContactData[] contacts;

    [Header("Controllers")]
    [SerializeField]
    private ChatListController chatListController;

    [SerializeField]
    private PhoneChatController phoneChatController;

    [Header("UI")]
    [SerializeField]
    private TMP_InputField phoneNumberInput;

    [SerializeField]
    private TMP_Text errorText;

    private void OnEnable()
    {
        phoneNumberInput.text = "";
        errorText.text = "";
    }

    public void StartConversation()
    {
        string number = NormalizePhoneNumber(
            phoneNumberInput.text
        );

        if (string.IsNullOrEmpty(number))
        {
            errorText.text = "Digite um número.";
            return;
        }

        PhoneContactData contact = FindContact(number);

        if (contact == null)
        {
            errorText.text = "Número não encontrado.";
            return;
        }

        errorText.text = "";

        chatListController.AddConversation(contact);

        phoneChatController.OpenChat(contact);
    }

    private PhoneContactData FindContact(string number)
    {
        foreach (PhoneContactData contact in contacts)
        {
            if (contact == null)
                continue;

            string contactNumber = NormalizePhoneNumber(
                contact.phoneNumber
            );

            if (contactNumber == number)
                return contact;
        }

        return null;
    }

    private string NormalizePhoneNumber(string number)
    {
        return Regex.Replace(number ?? "", @"\D", "");
    }

    public void GoBack()
    {
        PhoneUI.Instance.GoToMessages();
    }
}