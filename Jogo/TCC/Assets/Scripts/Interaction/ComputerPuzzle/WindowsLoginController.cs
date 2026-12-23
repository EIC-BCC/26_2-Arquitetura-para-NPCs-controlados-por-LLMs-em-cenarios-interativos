using UnityEngine;
using TMPro;

public class WindowsLoginController : MonoBehaviour
{
    private int tries;
    [Header("References")]
    [SerializeField] private ComputerController computer;

    [Header("UI")]
    [SerializeField] private TMP_InputField passwordInput;
    [SerializeField] private TMP_Text errorText;
    [SerializeField] private TMP_Text hintText;

    [Header("Password")]
    [SerializeField] private string correctPassword;

    private void OnEnable()
    {
        passwordInput.text = "";
        errorText.text = "";
    }

    public void TryLogin()
    {
        string password = passwordInput.text;
        
        if (password == correctPassword)
        {
            tries = 0;
            errorText.text = "";
            passwordInput.text = "";
            hintText.text = "";

            computer.CompleteLogin();
        }
        else
        {
            errorText.text = "Senha incorreta. Tente novamente.";

            passwordInput.text = "";
            passwordInput.ActivateInputField();
            tries++;
            if (tries >= 3)
            {
                hintText.text = "Dica: Ano";
            }

        }
    }
}