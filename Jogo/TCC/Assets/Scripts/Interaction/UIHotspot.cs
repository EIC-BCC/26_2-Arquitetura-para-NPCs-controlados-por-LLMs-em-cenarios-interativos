using UnityEngine;
using UnityEngine.EventSystems;

public class UIHotspot : MonoBehaviour,
    IPointerEnterHandler,
    IPointerExitHandler
{
    [SerializeField] private GameObject outline;

    private void Awake()
    {
        if (outline != null)
            outline.SetActive(false);
    }

    public void OnPointerEnter(PointerEventData eventData)
    {
        if (outline != null)
            outline.SetActive(true);
    }

    public void OnPointerExit(PointerEventData eventData)
    {
        if (outline != null)
            outline.SetActive(false);
    }

    private void OnDisable()
    {
        if (outline != null)
            outline.SetActive(false);
    }
}