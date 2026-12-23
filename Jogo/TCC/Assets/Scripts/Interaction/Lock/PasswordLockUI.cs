
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;

public class PasswordLockUI : MonoBehaviour
{
    public static PasswordLockUI Instance { get; private set; }

    [Header("UI")]
    [SerializeField] private GameObject lockPanel;
    [SerializeField] private Image lockImage;

    [Header("Dígitos")]
    [SerializeField] private TMP_Text[] digitTexts;

    [Header("Mensagens")]
    [SerializeField] private GameObject messagePanel;
    [SerializeField] private TMP_Text messageText;

    private PasswordLock currentLock;
    private int[] digits;

    // Hotspots que estavam ativos antes de abrir o HUD
    private readonly List<InteractableHotspot> disabledHotspots = new();
    private readonly List<Collider2D> disabledColliders = new();

    public bool IsOpen =>
        lockPanel != null && lockPanel.activeSelf;

    private void Awake()
    {
        Instance = this;

        lockPanel.SetActive(false);

        if (messagePanel != null)
            messagePanel.SetActive(false);
    }

    private void Update()
    {
        if (!IsOpen)
            return;

        if (Keyboard.current != null &&
            Keyboard.current.escapeKey.wasPressedThisFrame)
        {
            Close();
        }
    }

    public void Open(PasswordLock passwordLock)
    {
        if (passwordLock == null ||
            passwordLock.Data == null)
            return;

        if (passwordLock.IsUnlocked)
            return;

        currentLock = passwordLock;

        PasswordLockData data = currentLock.Data;

        digits = new int[data.digitCount];

        lockImage.sprite = data.lockImage;
        lockImage.preserveAspect = true;

        for (int i = 0; i < digitTexts.Length; i++)
        {
            bool active = i < data.digitCount;
            digitTexts[i].gameObject.SetActive(active);
        }

        if (messagePanel != null)
            messagePanel.SetActive(false);

        // Desativa os hotspots antes de abrir o HUD
        DisableHotspots();

        lockPanel.SetActive(true);

        UpdateDigits();
    }

    public void Close()
    {
        lockPanel.SetActive(false);

        currentLock = null;
        digits = null;

        if (messagePanel != null)
            messagePanel.SetActive(false);

        // Restaura os hotspots permitidos
        RestoreHotspots();
    }

    private void DisableHotspots()
    {
        disabledHotspots.Clear();

        InteractableHotspot[] hotspots =
            FindObjectsByType<InteractableHotspot>(
                FindObjectsSortMode.None
            );

        foreach (InteractableHotspot hotspot in hotspots)
        {
            if (hotspot == null || !hotspot.isActiveAndEnabled)
                continue;

            disabledHotspots.Add(hotspot);

            // Desativa apenas o componente de interação
            hotspot.enabled = false;

            // Esconde o contorno de hover
            LineRenderer outline =
                hotspot.GetComponent<LineRenderer>();

            if (outline != null)
                outline.enabled = false;
            
            Collider2D collider = hotspot.GetComponent<Collider2D>();

            if (collider != null && collider.enabled)
            {
                disabledColliders.Add(collider);
                collider.enabled = false;
            }
        }

        CursorManager.Instance?.SetDefaultCursor();
    }

    private void RestoreHotspots()
    {
        foreach (InteractableHotspot hotspot in disabledHotspots)
        {
            if (hotspot == null)
                continue;

            // Não reativa hotspots de cadeados abertos
            PasswordLock passwordLock =
                hotspot.GetComponent<PasswordLock>();

            if (passwordLock != null && passwordLock.IsUnlocked)
                continue;

            // Não reativa componentes em objetos inativos
            if (!hotspot.gameObject.activeInHierarchy)
                continue;

            hotspot.enabled = true;
        }
        foreach (Collider2D collider in disabledColliders)
        {
            if (collider == null)
                continue;

            PasswordLock passwordLock =
                collider.GetComponent<PasswordLock>();

            if (passwordLock != null && passwordLock.IsUnlocked)
                continue;

            if (!collider.gameObject.activeInHierarchy)
                continue;

            collider.enabled = true;
        }

        disabledColliders.Clear();

        disabledHotspots.Clear();
    }

    public void IncreaseDigit(int index)
    {
        if (!IsValidIndex(index))
            return;

        digits[index] = (digits[index] + 1) % 10;

        UpdateDigits();
        HideMessage();
    }

    public void DecreaseDigit(int index)
    {
        if (!IsValidIndex(index))
            return;

        digits[index] = (digits[index] + 9) % 10;

        UpdateDigits();
        HideMessage();
    }

    private bool IsValidIndex(int index)
    {
        return IsOpen &&
               digits != null &&
               index >= 0 &&
               index < digits.Length;
    }

    private void UpdateDigits()
    {
        if (digits == null)
            return;

        for (int i = 0; i < digits.Length; i++)
        {
            if (i >= digitTexts.Length)
                break;

            digitTexts[i].text = digits[i].ToString();
        }
    }

    public void SubmitPassword()
    {
        if (currentLock == null || digits == null)
            return;

        string password = "";

        foreach (int digit in digits)
        {
            password += digit.ToString();
        }

        currentLock.TryUnlock(password);
    }

    public void ShowMessage(string message)
    {
        if (messagePanel == null || messageText == null)
            return;

        messageText.text = message;
        messagePanel.SetActive(true);
    }

    private void HideMessage()
    {
        if (messagePanel != null)
            messagePanel.SetActive(false);
    }
}
