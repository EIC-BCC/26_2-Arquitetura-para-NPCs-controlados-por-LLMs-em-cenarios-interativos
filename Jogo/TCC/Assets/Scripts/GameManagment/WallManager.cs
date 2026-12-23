
using UnityEngine;

public class WallManager : MonoBehaviour
{
    [Header("Paredes do quarto")]
    [SerializeField] private GameObject[] walls;

    [Header("HUD de navegação")]
    [SerializeField] private GameObject navigationHUD;

    [Header("Configuração inicial")]
    [SerializeField] private int initialWall = 0;

    private int currentWallIndex;
    private bool isInCloseUp = false;

    private void Start()
    {
        if (walls == null || walls.Length == 0)
        {
            Debug.LogError("Nenhuma parede configurada!");
            return;
        }

        currentWallIndex = Mathf.Clamp(
            initialWall, 0, walls.Length - 1
        );

        for (int i = 0; i < walls.Length; i++)
        {
            if (walls[i] != null)
                walls[i].SetActive(i == currentWallIndex);
        }

        UpdateNavigationHUD();
    }

    public void NextWall()
    {
        if (isInCloseUp) return;

        int nextIndex = (currentWallIndex + 1) % walls.Length;
        ChangeWall(nextIndex);
    }

    public void PreviousWall()
    {
        if (isInCloseUp) return;

        int previousIndex =
            (currentWallIndex - 1 + walls.Length) % walls.Length;

        ChangeWall(previousIndex);
    }

    private void ChangeWall(int newIndex)
    {
        if (walls[currentWallIndex] != null)
            walls[currentWallIndex].SetActive(false);

        currentWallIndex = newIndex;

        if (walls[currentWallIndex] != null)
            walls[currentWallIndex].SetActive(true);
    }

    public void SetCloseUpState(bool active)
    {
        isInCloseUp = active;
        UpdateNavigationHUD();
    }

    private void UpdateNavigationHUD()
    {
        if (navigationHUD != null)
            navigationHUD.SetActive(!isInCloseUp);
    }
}
