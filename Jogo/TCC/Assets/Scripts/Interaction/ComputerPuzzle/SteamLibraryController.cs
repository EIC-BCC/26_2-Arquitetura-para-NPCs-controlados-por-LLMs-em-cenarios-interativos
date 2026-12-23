using UnityEngine;
using UnityEngine.UI;
using TMPro;

public class SteamLibraryController : MonoBehaviour
{
    [System.Serializable]
    public class SteamGame
    {
        public string gameName;

        public Sprite cover;

        [TextArea(2, 5)]
        public string description;

        public bool isFavorite;

        public Button gameButton;

        public GameObject favoriteStar;
    }

    [Header("Games")]
    [SerializeField] private SteamGame[] games;

    [Header("Game Details")]
    [SerializeField] private TMP_Text gameTitle;
    [SerializeField] private TMP_Text gameDescription;
    [SerializeField] private Image gameCover;

    private void Start()
    {
        InitializeGames();

        if (games.Length > 0)
            SelectGame(0);
    }

    private void InitializeGames()
    {
        for (int i = 0; i < games.Length; i++)
        {
            int index = i;

            SteamGame game = games[i];

            if (game.favoriteStar != null)
            {
                game.favoriteStar.SetActive(game.isFavorite);
            }

            if (game.gameButton != null)
            {
                game.gameButton.onClick.AddListener(
                    () => SelectGame(index)
                );
            }
        }
    }

    public void SelectGame(int index)
    {
        if (index < 0 || index >= games.Length)
            return;

        SteamGame game = games[index];

        gameTitle.text = game.gameName;
        gameDescription.text = game.description;
        gameCover.sprite = game.cover;
    }

    public string GetFavoriteGameName()
    {
        foreach (SteamGame game in games)
        {
            if (game.isFavorite)
                return game.gameName;
        }

        return string.Empty;
    }
}