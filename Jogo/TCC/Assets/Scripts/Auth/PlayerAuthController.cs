using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;

public class PlayerAuthController : MonoBehaviour
{
    [Header("Authentication")]
    [SerializeField]
    private PhoneContactData validationContact;

    [Header("UI")]
    [SerializeField]
    private TMP_InputField tokenInput;

    [SerializeField]
    private TMP_Text errorText;

    [SerializeField]
    private TMP_Text loadingText;

    [SerializeField]
    private Button startButton;

    [Header("Scenes")]
    [SerializeField]
    private string gameSceneName = "GameScene";

    private bool isAuthenticating;

    private void Start()
    {
        errorText.text = "";

        SetLoading(false);

        if (PlayerAuthManager.Instance.IsAuthenticated)
        {
            SceneManager.LoadScene(gameSceneName);
        }
    }

    public void Authenticate()
    {
        if (isAuthenticating)
            return;

        string token = tokenInput.text.Trim();

        errorText.text = "";

        if (string.IsNullOrWhiteSpace(token))
        {
            errorText.text = "Token Inexistente";
            return;
        }

        if (validationContact == null ||
            string.IsNullOrWhiteSpace(validationContact.npcId))
        {
            errorText.text =
                "Erro na configuração do jogo.";

            Debug.LogError(
                "NPC de validação não configurado."
            );

            return;
        }

        StartCoroutine(
            AuthenticateRoutine(token)
        );
    }

    private IEnumerator AuthenticateRoutine(string token)
    {
        SetLoading(true);

        bool success = false;

        string authenticationError = null;

        string sessionId =
            GameSessionManager.Instance.SessionId;

        yield return NpcApiClient.Instance.ValidateToken(
            token,
            validationContact.npcId,
            sessionId,

            () =>
            {
                success = true;
            },

            error =>
            {
                authenticationError = error;
            }
        );

        if (success)
        {
            PlayerAuthManager.Instance.SetToken(token);

            tokenInput.text = "";

            SceneManager.LoadScene(gameSceneName);

            yield break;
        }

        errorText.text = authenticationError;

        SetLoading(false);
    }

    private void SetLoading(bool loading)
    {
        isAuthenticating = loading;

        tokenInput.interactable = !loading;

        startButton.interactable = !loading;

        loadingText.gameObject.SetActive(loading);
    }
}