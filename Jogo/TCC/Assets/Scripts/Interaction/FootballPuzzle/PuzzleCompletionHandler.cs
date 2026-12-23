using UnityEngine;

public class PuzzleCompletionHandler : MonoBehaviour
{
    [Header("Alteração visual")]
    [SerializeField] private SpriteRenderer targetRenderer;
    [SerializeField] private Sprite solvedSprite;

    [Header("Objetos a destruir")]
    [SerializeField] private GameObject[] objectsToDestroy;

    private bool completed;

    public void CompletePuzzle()
    {
        if (completed)
            return;

        completed = true;

        // Substitui o sprite
        if (targetRenderer != null && solvedSprite != null)
        {
            targetRenderer.sprite = solvedSprite;
        }

        // Destrói os elementos do puzzle
        foreach (GameObject obj in objectsToDestroy)
        {
            if (obj != null)
            {
                Destroy(obj);
            }
        }
    }
}