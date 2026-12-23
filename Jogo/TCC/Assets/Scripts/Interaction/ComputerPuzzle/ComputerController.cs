using UnityEngine;

public class ComputerController : MonoBehaviour, IInteractable
{
    [Header("Computer HUD")]
    [SerializeField] private GameObject computerHUD;

    [Header("Windows Screens")]
    [SerializeField] private GameObject lockScreen;
    [SerializeField] private GameObject windowsLoginScreen;
    [SerializeField] private GameObject desktop;

    [Header("Canvas")]
    [SerializeField]
    private GameObject computerCanvas;

    private bool isOpen = false;
    private bool isLoggedIn = false;

    public bool IsOpen => isOpen;
    public bool IsLoggedIn => isLoggedIn;

    private void Awake()
    {
        isOpen = false;
        isLoggedIn = false;

        ShowLockScreen();

        computerHUD.SetActive(false);
    }

    public void Interact()
    {
        OpenComputer();
    }

    public void OpenComputer()
    {
        if (isOpen)
            return;

        isOpen = true;
        isLoggedIn = false;

        ShowLockScreen();

        computerHUD.SetActive(true);
    }

    public void CloseComputer()
    {
        if (!isOpen)
            return;

        isOpen = false;
        isLoggedIn = false;

        computerHUD.SetActive(false);

        ShowLockScreen();
        computerCanvas.SetActive(false);
    }

    public void UnlockScreen()
    {
        if (isLoggedIn)
        {
            ShowDesktop();
        }
        else
        {
            ShowLoginScreen();
        }
    }

    public void CompleteLogin()
    {
        isLoggedIn = true;

        ShowDesktop();
    }

    public void ShowLockScreen()
    {
        SetScreen(lockScreen);
    }

    public void ShowLoginScreen()
    {
        SetScreen(windowsLoginScreen);
    }

    public void ShowDesktop()
    {
        SetScreen(desktop);
    }

    private void SetScreen(GameObject screen)
    {
        lockScreen.SetActive(screen == lockScreen);

        windowsLoginScreen.SetActive(
            screen == windowsLoginScreen
        );

        desktop.SetActive(screen == desktop);
    }
}