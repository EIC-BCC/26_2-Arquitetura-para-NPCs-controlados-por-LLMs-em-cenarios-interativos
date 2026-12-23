using UnityEngine;
using TMPro;
using UnityEngine.Events;
using System.Linq;

public class ProtectedFolderController : MonoBehaviour
{
    [Header("Controllers")]
    [SerializeField]
    private ComputerWindowManager windowManager;

    [Header("Configuração da senha")]
    [SerializeField]
    private string correctPassword = "Blue Prince";

    [Header("Dialog UI")]
    [SerializeField]
    private TMP_InputField passwordInput;

    [SerializeField]
    private TMP_Text errorText;

    [SerializeField]
    private TMP_Text hintText;

    [Header("Hint Settings")]
    [SerializeField]
    private int attemptsBeforeHint = 3;

    [SerializeField]
    private string passwordHint =
        "Dica: Meu jogo favorito na Steam.";

    [Header("Eventos")]
    [SerializeField]
    private UnityEvent onSolved;

    private int failedAttempts = 0;
    private bool isUnlocked = false;

    public bool IsUnlocked => isUnlocked;

    private void Awake()
    {
        passwordInput.onSubmit.AddListener(OnSubmit);
    }

    private void OnDestroy()
    {
        if (passwordInput != null)
        {
            passwordInput.onSubmit.RemoveListener(OnSubmit);
        }
    }

    public void OpenDialog()
    {
        if (isUnlocked)
        {
            windowManager.OpenFinalAnswer();
            return;
        }

        windowManager.OpenWindow(gameObject);

        passwordInput.text = "";

        errorText.gameObject.SetActive(false);

        hintText.text = passwordHint;

        hintText.gameObject.SetActive(
            failedAttempts >= attemptsBeforeHint
        );

        passwordInput.ActivateInputField();
    }

    public void CloseDialog()
    {
        passwordInput.text = "";

        errorText.gameObject.SetActive(false);

        windowManager.CloseWindow(gameObject);
    }

    private void OnSubmit(string value)
    {
        TryUnlock();
    }

    public void TryUnlock()
    {
        if (isUnlocked)
            return;

        string enteredPassword = passwordInput.text;

        if (string.IsNullOrWhiteSpace(enteredPassword))
            return;

        if (Normalize(enteredPassword) ==
            Normalize(correctPassword))
        {
            UnlockFolder();
        }
        else
        {
            RegisterFailedAttempt();
        }
    }

    private void RegisterFailedAttempt()
    {
        failedAttempts++;

        errorText.text = "Senha incorreta.";
        errorText.gameObject.SetActive(true);

        if (failedAttempts >= attemptsBeforeHint)
        {
            hintText.text = passwordHint;
            hintText.gameObject.SetActive(true);
        }

        passwordInput.text = "";
        passwordInput.ActivateInputField();
    }

    private void UnlockFolder()
    {
        isUnlocked = true;

        CloseDialog();

        windowManager.OpenFinalAnswer();

        onSolved?.Invoke();
    }

    private string Normalize(string value)
    {
        return new string(
            value.ToLowerInvariant()
                .Where(c => !char.IsWhiteSpace(c))
                .ToArray()
        );
    }
}