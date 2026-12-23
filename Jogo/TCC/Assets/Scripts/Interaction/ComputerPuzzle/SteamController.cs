using UnityEngine;
using TMPro;
using System.Linq;

public class SteamController : MonoBehaviour
{
    [Header("Screens")]
    [SerializeField] private GameObject steamLogin;
    [SerializeField] private GameObject steamLibrary;

    [Header("Login UI")]
    [SerializeField] private TMP_InputField usernameInput;
    [SerializeField] private TMP_InputField passwordInput;
    [SerializeField] private TMP_Text errorText;
    [SerializeField] private TMP_Text hintText;

    [Header("Credentials")]
    [SerializeField] private string username = "bruno_br37";
    [SerializeField] private string correctPassword = "minions";

    [Header("Hint")]
    [SerializeField] private int attemptsBeforeHint = 3;

    [SerializeField]
    private string passwordHint = "Personagens Preferido";

    private int failedAttempts;
    private bool isLoggedIn;

    public bool IsLoggedIn => isLoggedIn;

    private void Awake()
    {
        usernameInput.text = username;
        usernameInput.readOnly = true;

        errorText.text = "";
        hintText.text = "";

        hintText.gameObject.SetActive(false);

        ShowLogin();
    }

    public void TryLogin()
    {
        if (isLoggedIn)
            return;

        string password = passwordInput.text;

        if (string.IsNullOrWhiteSpace(password))
            return;

        if (Normalize(password) == Normalize(correctPassword))
        {
            CompleteLogin();
        }
        else
        {
            HandleFailedAttempt();
        }
    }

    private string Normalize(string value)
    {
        return new string(
            value.ToLowerInvariant()
                .Where(c => !char.IsWhiteSpace(c))
                .ToArray()
        );
    }

    private void HandleFailedAttempt()
    {
        failedAttempts++;

        errorText.text = "Nome de usuário ou senha incorretos.";

        passwordInput.text = "";
        passwordInput.ActivateInputField();

        if (failedAttempts >= attemptsBeforeHint)
        {
            hintText.text = "Dica: " + passwordHint;
            hintText.gameObject.SetActive(true);
        }
    }

    private void CompleteLogin()
    {
        isLoggedIn = true;

        errorText.text = "";
        passwordInput.text = "";

        ShowLibrary();
    }

    private void ShowLogin()
    {
        steamLogin.SetActive(true);
        steamLibrary.SetActive(false);
    }

    private void ShowLibrary()
    {
        steamLogin.SetActive(false);
        steamLibrary.SetActive(true);
    }
}