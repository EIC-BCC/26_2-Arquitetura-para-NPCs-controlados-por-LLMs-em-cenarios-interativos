using UnityEngine;
using UnityEngine.SceneManagement;

public class CreditsController : MonoBehaviour
{
    [Header("Evaluation")]
    [SerializeField]
    private string evaluationURL;

    [Header("Scenes")]
    [SerializeField]
    private string mainMenuSceneName = "MainMenu";

    public void OpenEvaluation()
    {
        if (string.IsNullOrWhiteSpace(evaluationURL))
        {
            Debug.LogWarning(
                "URL do formulário não configurada."
            );

            return;
        }

        Application.OpenURL(evaluationURL);
    }

    public void ReturnToMainMenu()
    {
        SceneManager.LoadScene(mainMenuSceneName);
    }

    public void QuitGame()
    {
        Application.Quit();
    }
}