using UnityEngine;

public class CursorManager : MonoBehaviour
{
    public static CursorManager Instance { get; private set; }

    [Header("Cursor Textures")]
    [SerializeField] private Texture2D defaultCursor;
    [SerializeField] private Texture2D clickableCursor;

    [Header("Hotspots")]
    [SerializeField] private Vector2 defaultHotspot;
    [SerializeField] private Vector2 clickableHotspot;

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }

        Instance = this;

        SetDefaultCursor();
    }

    public void SetDefaultCursor()
    {
        Cursor.SetCursor(
            defaultCursor,
            defaultHotspot,
            CursorMode.Auto
        );
    }

    public void SetClickableCursor()
    {
        Cursor.SetCursor(
            clickableCursor,
            clickableHotspot,
            CursorMode.Auto
        );
    }
}