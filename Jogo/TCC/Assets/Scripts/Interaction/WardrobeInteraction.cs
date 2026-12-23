
using UnityEngine;

public class WardrobeInteraction : MonoBehaviour, IInteractable
{
    public enum InteractionType
    {
        LeftDoor,
        RightDoor,
        InspectLeft,
        InspectRight
    }

    [SerializeField] private SlidingWardrobe wardrobe;
    [SerializeField] private InteractionType interactionType;

    public void Interact()
    {
        if (wardrobe == null)
            return;

        switch (interactionType)
        {
            case InteractionType.LeftDoor:
                wardrobe.ClickLeftDoor();
                break;

            case InteractionType.RightDoor:
                wardrobe.ClickRightDoor();
                break;

            case InteractionType.InspectLeft:
                wardrobe.InspectLeft();
                break;

            case InteractionType.InspectRight:
                wardrobe.InspectRight();
                break;
        }
    }
}
