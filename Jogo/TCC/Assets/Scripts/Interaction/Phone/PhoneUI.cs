using UnityEngine;
using TMPro;
using System.Globalization;
using UnityEngine.UI;
using System;

public enum PhoneScreen
{
    LockScreen,
    UnlockScreen,
    HomeScreen,
    Messages,
    NewConversation,
    Chat
}

public class PhoneUI : MonoBehaviour
{
    public static PhoneUI Instance { get; private set; }

    [Header("Phone")]
    [SerializeField] private GameObject phoneCanvas;

    [Header("Screens")]
    [SerializeField] private GameObject lockScreen;
    [SerializeField] private GameObject unlockScreen;
    [SerializeField] private GameObject homeScreen;
    [SerializeField] private GameObject messagesScreen;
    [SerializeField] private GameObject newConversationScreen;
    [SerializeField] private GameObject chatScreen;

    [Header("Hud")]
    [SerializeField] private GameObject hud;
    [SerializeField] private GameObject hudText;
    [SerializeField] private Image hudImage;
    [SerializeField] private TMP_Text timeText;


    [Header("Hud Sprites")]
    [SerializeField] private Sprite hudNoTimeSprite;
    [SerializeField] private Sprite hudTimeSprite;

    private int lastMinute = -1;



    public bool IsOpen => phoneCanvas.activeSelf;

    private PhoneScreen currentScreen;

    private void Awake()
    {
        Instance = this;

        phoneCanvas.SetActive(false);
    }

    public void Open()
    {
        phoneCanvas.SetActive(true);
        hud.SetActive(true);
        UpdateDateTime();
        ShowScreen(PhoneScreen.LockScreen);
    }

    public void Close()
    {
        phoneCanvas.SetActive(false);
    }

    public void ShowScreen(PhoneScreen screen)
    {
        currentScreen = screen;

        lockScreen.SetActive(false);
        unlockScreen.SetActive(false);
        homeScreen.SetActive(false);
        messagesScreen.SetActive(false);
        newConversationScreen.SetActive(false);
        chatScreen.SetActive(false);

        switch (screen)
        {
            case PhoneScreen.LockScreen:
                lockScreen.SetActive(true);
                hudText.SetActive(false);
                hudImage.sprite = hudNoTimeSprite;
                break;

            case PhoneScreen.UnlockScreen:
                unlockScreen.SetActive(true);
                hudText.SetActive(false);
                hudImage.sprite = hudNoTimeSprite;
                break;

            case PhoneScreen.HomeScreen:
                homeScreen.SetActive(true);
                hudText.SetActive(true);
                hudImage.sprite = hudTimeSprite;
                break;

            case PhoneScreen.Messages:
                messagesScreen.SetActive(true);
                hudText.SetActive(true);
                hudImage.sprite = hudTimeSprite;
                break;

            case PhoneScreen.NewConversation:
                newConversationScreen.SetActive(true);
                hudText.SetActive(true);
                hudImage.sprite = hudTimeSprite;
                break;

            case PhoneScreen.Chat:
                chatScreen.SetActive(true);
                hudText.SetActive(true);
                hudImage.sprite = hudTimeSprite;
                break;
        }
    }
    public void GoToLockScreen()
    {
        ShowScreen(PhoneScreen.LockScreen);
    }

    public void GoToUnlockScreen()
    {
        ShowScreen(PhoneScreen.UnlockScreen);
    }

    public void GoToHomeScreen()
    {
        ShowScreen(PhoneScreen.HomeScreen);
    }

    public void GoToMessages()
    {
        ShowScreen(PhoneScreen.Messages);
    }

    public void GoToNewConversation()
    {
        ShowScreen(PhoneScreen.NewConversation);
    }

    public void GoToChat()
    {
        ShowScreen(PhoneScreen.Chat);
    }

    private void Update()
    {
        DateTime now = DateTime.Now;

        // Só atualiza quando o minuto ou o dia mudar
        if (now.Minute != lastMinute)
        {
            UpdateDateTime();
        }
    }

    private void UpdateDateTime()
    {
        DateTime now = DateTime.Now;

        timeText.text =
            now.ToString("HH:mm");
    }
}