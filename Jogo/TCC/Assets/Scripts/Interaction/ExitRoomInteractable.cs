using UnityEngine;
using UnityEngine.SceneManagement;

public class ExitRoomInteractable : MonoBehaviour, IInteractable
{
    [SerializeField]
    private string creditsSceneName = "CreditsScene";

    public void Interact()
    {
        SceneManager.LoadScene(creditsSceneName);
    }
}