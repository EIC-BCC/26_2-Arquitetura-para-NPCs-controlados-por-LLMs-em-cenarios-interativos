using System;
using UnityEngine;

public class GameSessionManager : MonoBehaviour
{
    public static GameSessionManager Instance
    {
        get;
        private set;
    }

    public string SessionId { get; private set; }

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }

        Instance = this;

        DontDestroyOnLoad(gameObject);

        StartNewSession();
    }

    public void StartNewSession()
    {
        SessionId = Guid.NewGuid().ToString("D");

        Debug.Log("Game Session: " + SessionId);
    }

    public void LoadSession(string sessionId)
    {
        if (!Guid.TryParse(sessionId, out Guid id))
        {
            Debug.LogError("SessionId inválido.");
            return;
        }

        SessionId = id.ToString("D");
    }

    private void OnDestroy()
    {
        if (Instance == this)
            Instance = null;
    }
}