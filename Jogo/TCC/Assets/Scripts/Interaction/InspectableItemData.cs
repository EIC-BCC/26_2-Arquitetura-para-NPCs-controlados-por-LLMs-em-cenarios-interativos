using UnityEngine;

[CreateAssetMenu(
    fileName = "InspectableItem",
    menuName = "Game/Inspectable Item"
)]
public class InspectableItemData : ScriptableObject
{
    [Header("Identificação")]
    public string itemId;
    public string itemName;

    [Header("Frente")]
    public Sprite frontImage;

    [TextArea(3, 10)]
    public string frontText;

    [Header("Verso")]
    public Sprite backImage;

    [TextArea(3, 10)]
    public string backText;


    public bool CanFlip =>
        backImage != null;


    public bool CanReadFront =>
        !string.IsNullOrWhiteSpace(frontText);


    public bool CanReadBack =>
        !string.IsNullOrWhiteSpace(backText);


    public bool CanRead(bool showingBack)
    {
        return showingBack
            ? CanReadBack
            : CanReadFront;
    }


    public string GetText(bool showingBack)
    {
        return showingBack
            ? backText
            : frontText;
    }


    public Sprite GetImage(bool showingBack)
    {
        return showingBack
            ? backImage
            : frontImage;
    }
}