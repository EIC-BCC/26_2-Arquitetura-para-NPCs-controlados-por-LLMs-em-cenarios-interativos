
using UnityEngine;

public class SlidingWardrobe : MonoBehaviour
{
    public enum WardrobeState
    {
        Closed,
        LeftOpen,
        RightOpen
    }

    [Header("Sprites")]
    [SerializeField] private SpriteRenderer background;
    [SerializeField] private Sprite closedSprite;
    [SerializeField] private Sprite leftOpenSprite;
    [SerializeField] private Sprite rightOpenSprite;

    [Header("Hotspots")]
    [SerializeField] private GameObject door1;
    [SerializeField] private GameObject door2;
    [SerializeField] private GameObject openLeft;
    [SerializeField] private GameObject openRight;

    [Header("Close-ups")]
    [SerializeField] private GameObject closeUpLeft;
    [SerializeField] private GameObject closeUpRight;
    [SerializeField] private GameObject backgroundObject;
    [SerializeField] private WallManager wallManager;

    private WardrobeState currentState = WardrobeState.Closed;

    private void Start()
    {
        UpdateWardrobe();
    }

    public void ClickLeftDoor()
    {
        if (currentState == WardrobeState.Closed)
            currentState = WardrobeState.LeftOpen;
        else if (currentState == WardrobeState.RightOpen)
            currentState = WardrobeState.Closed;

        UpdateWardrobe();
    }

    public void ClickRightDoor()
    {
        if (currentState == WardrobeState.Closed)
            currentState = WardrobeState.RightOpen;
        else if (currentState == WardrobeState.LeftOpen)
            currentState = WardrobeState.Closed;

        UpdateWardrobe();
    }

    public void InspectLeft()
    {
        if (currentState != WardrobeState.LeftOpen)
            return;

        OpenCloseUp(closeUpLeft);
    }

    public void InspectRight()
    {
        if (currentState != WardrobeState.RightOpen)
            return;

        OpenCloseUp(closeUpRight);
    }

    private void OpenCloseUp(GameObject closeUp)
    {
        if (closeUp == null || backgroundObject == null)
            return;

        wallManager?.SetCloseUpState(true);

        closeUp.SetActive(true);
        backgroundObject.SetActive(false);
    }

    private void UpdateWardrobe()
    {
        switch (currentState)
        {
            case WardrobeState.Closed:
                background.sprite = closedSprite;
                break;

            case WardrobeState.LeftOpen:
                background.sprite = leftOpenSprite;
                break;

            case WardrobeState.RightOpen:
                background.sprite = rightOpenSprite;
                break;
        }

        door1.SetActive(currentState != WardrobeState.LeftOpen);
        door2.SetActive(currentState != WardrobeState.RightOpen);

        openLeft.SetActive(currentState == WardrobeState.LeftOpen);
        openRight.SetActive(currentState == WardrobeState.RightOpen);
    }
}
