using UnityEngine;

public class PuzzlesController : MonoBehaviour
{
    [Header("Puzzle Status")]
    [SerializeField] private bool puzzle1 = false;
    [SerializeField] private bool puzzle2 = false;
    [SerializeField] private bool puzzle3 = false;
    [SerializeField] private bool puzzle4 = false;
    [SerializeField] private bool finalCompleted = false;

    [Header("Hotspots")]
    [SerializeField] private GameObject pinpadHotspot;
    [SerializeField] private GameObject doorHotspot;

    [Header("Visual após puzzle final")]
    [SerializeField] private SpriteRenderer finalRenderer;
    [SerializeField] private Sprite finalSprite;

    private void Awake()
    {
        pinpadHotspot.SetActive(false);
        doorHotspot.SetActive(false);

        VerificarPuzzles();
    }

    public void PrimeiroPuzzle()
    {
        puzzle1 = true;
        VerificarPuzzles();
    }

    public void SegundoPuzzle()
    {
        puzzle2 = true;
        VerificarPuzzles();
    }

    public void TerceiroPuzzle()
    {
        puzzle3 = true;
        VerificarPuzzles();
    }

    public void QuartoPuzzle()
    {
        puzzle4 = true;
        VerificarPuzzles();
    }

    private void VerificarPuzzles()
    {
        if (puzzle1 && puzzle2 && puzzle3 && puzzle4
            && !doorHotspot.activeSelf && !finalCompleted)
        {
            pinpadHotspot.SetActive(true);
        }
    }

    public void PuzzleFinal()
    {
        if (!(puzzle1 && puzzle2 && puzzle3 && puzzle4))
            return;

        finalCompleted = true;

        pinpadHotspot.SetActive(false);
        doorHotspot.SetActive(true);

        // Atualiza o sprite após a conclusão do puzzle final.
        if (finalRenderer != null && finalSprite != null)
        {
            finalRenderer.sprite = finalSprite;
        }
    }
}