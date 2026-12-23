using UnityEngine;
using UnityEngine.EventSystems;

[RequireComponent(typeof(PolygonCollider2D))]
[RequireComponent(typeof(LineRenderer))]
public class InteractableHotspot :
    MonoBehaviour,
    IPointerEnterHandler,
    IPointerExitHandler,
    IPointerClickHandler
{
    [Header("Outline")]
    [SerializeField] private Color hoverColor = Color.red;
    [SerializeField] private float outlineWidth = 0.04f;

    [Header("Close-up")]
    [SerializeField] private GameObject objectToActivate;
    [SerializeField] private GameObject objectToDeactivate;
    [SerializeField] private WallManager wallManager;

    private PolygonCollider2D polygonCollider;
    private LineRenderer outline;

    private void Awake()
    {
        polygonCollider = GetComponent<PolygonCollider2D>();
        outline = GetComponent<LineRenderer>();

        SetupOutline();

        outline.enabled = false;
    }

    private void SetupOutline()
    {
        Vector2[] points = polygonCollider.points;

        outline.useWorldSpace = false;
        outline.loop = true;

        outline.positionCount = points.Length;

        for (int i = 0; i < points.Length; i++)
        {
            outline.SetPosition(
                i,
                new Vector3(
                    points[i].x,
                    points[i].y,
                    0f
                )
            );
        }

        outline.startWidth = outlineWidth;
        outline.endWidth = outlineWidth;

        outline.startColor = hoverColor;
        outline.endColor = hoverColor;
    }

    public void OnPointerEnter(PointerEventData eventData)
    {
        outline.enabled = true;

        CursorManager.Instance?.SetClickableCursor();
    }

    public void OnPointerExit(PointerEventData eventData)
    {
        outline.enabled = false;

        CursorManager.Instance?.SetDefaultCursor();
    }

    
    public void OnPointerClick(PointerEventData eventData)
    {
        Debug.Log("Clicou em: " + gameObject.name);

        outline.enabled = false;
        CursorManager.Instance?.SetDefaultCursor();

        IInteractable interactable = GetComponent<IInteractable>();

        if (interactable != null)
        {
            interactable.Interact();
            return;
        }

        // Verifica se está entrando ou saindo de um close-up
        if (wallManager != null)
        {
            if (objectToActivate != null &&
                objectToActivate.name == "Background")
            {
                // Voltando para a visão principal
                wallManager.SetCloseUpState(false);
            }
            else if (objectToDeactivate != null &&
                    objectToDeactivate.name == "Background")
            {
                // Entrando em um close-up
                wallManager.SetCloseUpState(true);
            }
        }

        // Desativa o objeto atual
        if (objectToDeactivate != null)
        {
            objectToDeactivate.SetActive(false);
        }

        // Ativa o próximo objeto
        if (objectToActivate != null)
        {
            objectToActivate.SetActive(true);
        }
    }

}