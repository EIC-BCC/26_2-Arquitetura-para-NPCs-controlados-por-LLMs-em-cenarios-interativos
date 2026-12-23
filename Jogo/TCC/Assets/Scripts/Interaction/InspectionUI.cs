
using TMPro;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;
using System.Collections.Generic;

public class InspectionUI : MonoBehaviour
{
    public static InspectionUI Instance { get; private set; }

    [Header("UI")]
    [SerializeField] private GameObject inspectionCanvas;
    [SerializeField] private Image itemImage;

    [Header("Hints")]
    [SerializeField] private GameObject readHint;
    [SerializeField] private GameObject flipHint;

    [Header("Reading")]
    [SerializeField] private GameObject readPanel;
    [SerializeField] private TMP_Text readText;

    [Header("Navigation Hints")]
    [SerializeField] private GameObject previousHint;
    [SerializeField] private GameObject nextHint;

    private InspectableItemData currentItem;

    private List<InspectableItemData> currentItems = new();
    private int currentIndex;

    private bool showingBack;
    private bool isReading;

    public bool IsOpen =>
        inspectionCanvas.activeSelf;

    private void Awake()
    {
        Instance = this;

        inspectionCanvas.SetActive(false);
    }

    private void Update()
    {
        if (!IsOpen)
            return;

        HandleInput();
    }

    private void HandleInput()
    {
        if (Keyboard.current == null)
            return;

        if (Keyboard.current.escapeKey.wasPressedThisFrame)
        {
            Close();
            return;
        }

        if (Keyboard.current.fKey.wasPressedThisFrame)
        {
            Read();
        }

        if (Keyboard.current.qKey.wasPressedThisFrame ||
            Keyboard.current.eKey.wasPressedThisFrame)
        {
            Flip();
        }

        // Próximo item: D ou seta direita
        if (Keyboard.current.dKey.wasPressedThisFrame ||
            Keyboard.current.rightArrowKey.wasPressedThisFrame)
        {
            NextItem();
        }

        // Item anterior: A ou seta esquerda
        if (Keyboard.current.aKey.wasPressedThisFrame ||
            Keyboard.current.leftArrowKey.wasPressedThisFrame)
        {
            PreviousItem();
        }
    }

    // Abre um único item
    public void Open(InspectableItemData item)
    {
        if (item == null)
            return;

        currentItems = new List<InspectableItemData>
        {
            item
        };

        currentIndex = 0;

        inspectionCanvas.SetActive(true);

        ShowCurrentItem();
    }

    // Abre uma lista de itens
    public void Open(List<InspectableItemData> items)
    {
        if (items == null || items.Count == 0)
            return;

        currentItems = new List<InspectableItemData>();

        foreach (var item in items)
        {
            if (item != null)
                currentItems.Add(item);
        }

        if (currentItems.Count == 0)
            return;

        currentIndex = 0;

        inspectionCanvas.SetActive(true);

        ShowCurrentItem();
    }

    private void ShowCurrentItem()
    {
        if (currentItems == null ||
            currentIndex < 0 ||
            currentIndex >= currentItems.Count)
            return;

        currentItem = currentItems[currentIndex];

        // Cada item começa pela frente
        showingBack = false;
        isReading = false;

        UpdateCurrentFace();

        flipHint.SetActive(currentItem.CanFlip);

        UpdateNavigationHints();
    }

    private void UpdateCurrentFace()
    {
        if (currentItem == null)
            return;

        itemImage.sprite = currentItem.GetImage(showingBack);

        itemImage.preserveAspect = true;

        readHint.SetActive(
            currentItem.CanRead(showingBack)
        );

        // Fecha a leitura ao trocar de face ou item
        isReading = false;
        readPanel.SetActive(false);
    }

    private void UpdateNavigationHints()
    {
        bool hasMultipleItems =
            currentItems != null &&
            currentItems.Count > 1;

        if (previousHint != null)
        {
            previousHint.SetActive(
                hasMultipleItems && currentIndex > 0
            );
        }

        if (nextHint != null)
        {
            nextHint.SetActive(
                hasMultipleItems &&
                currentIndex < currentItems.Count - 1
            );
        }
    }

    public void NextItem()
    {
        if (currentItems == null ||
            currentIndex >= currentItems.Count - 1)
            return;

        currentIndex++;

        ShowCurrentItem();
    }

    public void PreviousItem()
    {
        if (currentItems == null || currentIndex <= 0)
            return;

        currentIndex--;

        ShowCurrentItem();
    }

    public void Flip()
    {
        if (currentItem == null)
            return;

        if (!currentItem.CanFlip)
            return;

        showingBack = !showingBack;

        UpdateCurrentFace();
    }

    public void Read()
    {
        if (currentItem == null)
            return;

        if (!currentItem.CanRead(showingBack))
            return;

        isReading = !isReading;

        readPanel.SetActive(isReading);

        if (isReading)
        {
            readText.text =
                currentItem.GetText(showingBack);
        }
    }

    public void Close()
    {
        inspectionCanvas.SetActive(false);

        currentItem = null;
        currentItems.Clear();
        currentIndex = 0;

        showingBack = false;
        isReading = false;

        // Opcional:
        // liberar movimento do jogador aqui.
    }
}
