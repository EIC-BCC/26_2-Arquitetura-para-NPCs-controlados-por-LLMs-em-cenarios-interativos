using UnityEngine;

public class PlayerAuthManager : MonoBehaviour
{
    public static PlayerAuthManager Instance
    {
        get;
        private set;
    }

    public string PlayerToken { get; private set; }

    public bool IsAuthenticated =>
        !string.IsNullOrWhiteSpace(PlayerToken);

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }

        Instance = this;

        DontDestroyOnLoad(gameObject);
    }

    public void SetToken(string token)
    {
        PlayerToken = token?.Trim();
    }

    public void ClearToken()
    {
        PlayerToken = null;
    }

    private void OnDestroy()
    {
        if (Instance == this)
            Instance = null;
    }
}