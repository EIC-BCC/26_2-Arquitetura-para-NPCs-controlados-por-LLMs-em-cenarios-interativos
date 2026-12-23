using UnityEngine;

public class ComputerWindowManager : MonoBehaviour
{
    [Header("Windows")]
    [SerializeField] private GameObject fileExplorerWindow;
    [SerializeField] private GameObject discordWindow;
    [SerializeField] private GameObject steamWindow;
    [SerializeField] private GameObject finalAnswerWindow;

    private void Awake()
    {
        CloseAllWindows();
    }

    public void OpenWindow(GameObject window)
    {
        if (window == null)
            return;

        window.SetActive(true);
        BringToFront(window);
    }

    public void CloseWindow(GameObject window)
    {
        if (window == null)
            return;

        window.SetActive(false);
    }

    public void MinimizeWindow(GameObject window)
    {
        CloseWindow(window);
    }

    public void BringToFront(GameObject window)
    {
        if (window == null)
            return;

        window.transform.SetAsLastSibling();
    }

    public void OpenFileExplorer()
    {
        OpenWindow(fileExplorerWindow);
    }

    public void OpenDiscord()
    {
        OpenWindow(discordWindow);
    }

    public void OpenSteam()
    {
        OpenWindow(steamWindow);
    }

    public void OpenFinalAnswer()
    {
        OpenWindow(finalAnswerWindow);
    }

    public void CloseAllWindows()
    {
        CloseWindow(fileExplorerWindow);
        CloseWindow(discordWindow);
        CloseWindow(steamWindow);
        CloseWindow(finalAnswerWindow);
    }
}