
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

[RequireComponent(typeof(Button))]
public class UIButtonCursor : MonoBehaviour,
    IPointerEnterHandler,
    IPointerExitHandler
{
    private Button button;

    private void Awake()
    {
        button = GetComponent<Button>();
    }

    public void OnPointerEnter(PointerEventData eventData)
    {
        if (button == null || !button.IsActive() ||
            !button.IsInteractable())
            return;

        CursorManager.Instance?.SetClickableCursor();
    }

    public void OnPointerExit(PointerEventData eventData)
    {
        CursorManager.Instance?.SetDefaultCursor();
    }

    private void OnDisable()
    {
        CursorManager.Instance?.SetDefaultCursor();
    }
}
