using System;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.Events;

[Serializable]
public class FootballTeam
{
    public string id;
    public Sprite crest;
    public string[] players;
}

[Serializable]
public class FootballGoalAnswer
{
    public string player;
    [Range(1, 90)] public int minute = 1;
}

[Serializable]
public class FootballMatchAnswer
{
    public string homeTeamId;
    public string awayTeamId;
    public string competition;
    [Range(0, 4)] public int homeScore;
    [Range(0, 4)] public int awayScore;
    public FootballGoalAnswer[] homeGoals;
    public FootballGoalAnswer[] awayGoals;
}

[Serializable]
public class FootballGoalRowUI
{
    public GameObject root;
    public TMP_Text playerText;
    public TMP_InputField minuteInput;
}

public class FootballMatchPuzzle : MonoBehaviour, IInteractable
{
    [Header("Dados")]
    [SerializeField] private FootballTeam[] teams;
    [SerializeField] private string[] competitions = { "Carioca", "Brasileirão", "Sul-Americana", "Copa do Brasil", "Libertadores" };
    [SerializeField] private FootballMatchAnswer answer;

    [Header("Interface")]
    [SerializeField] private GameObject panel;
    [SerializeField] private SpriteRenderer homeCrest;
    [SerializeField] private SpriteRenderer awayCrest;
    [SerializeField] private TMP_Text homeScoreText;
    [SerializeField] private TMP_Text awayScoreText;
    [SerializeField] private TMP_Text competitionText;
    [SerializeField] private FootballGoalRowUI[] homeRows =
        new FootballGoalRowUI[MaxGoals];

    [SerializeField] private FootballGoalRowUI[] awayRows =
        new FootballGoalRowUI[MaxGoals];
    [SerializeField] private TMP_Text feedbackText;

    [Header("Eventos")]
    [SerializeField] private UnityEvent onSolved;

    private int homeTeamIndex, awayTeamIndex, competitionIndex;
    private int homeScore, awayScore;
    private int[] homePlayerIndices = new int[MaxGoals];
    private int[] awayPlayerIndices = new int[MaxGoals];
    private bool solved;
    public bool IsSolved => solved;
    private const int MaxGoals = 4;

    private void Awake()
    {
        if (panel != null) panel.SetActive(false);
        SetupInputs(homeRows);
        SetupInputs(awayRows);
    }

    private void SetupInputs(FootballGoalRowUI[] rows)
    {
        if (rows == null) return;
        foreach (var row in rows)
        {
            if (row == null || row.minuteInput == null) continue;
            row.minuteInput.contentType = TMP_InputField.ContentType.IntegerNumber;
            row.minuteInput.characterLimit = 3;
            row.minuteInput.onEndEdit.AddListener(value =>
            {
                var input = row.minuteInput;
                if (string.IsNullOrWhiteSpace(value)) return;
                int minute;
                if (!int.TryParse(value, out minute)) { input.SetTextWithoutNotify(""); return; }
                input.SetTextWithoutNotify(Mathf.Clamp(minute, 1, 90).ToString("00"));
            });
        }
    }

    public void Interact() => Open();
    public void Open()
    {
        if (panel == null) return;
        panel.SetActive(true);
        Refresh();
    }
    public void Close() { if (panel != null) panel.SetActive(false); }

    public void NextHomeTeam() { homeTeamIndex = Cycle(homeTeamIndex, teams == null ? 0 : teams.Length); ResetPlayers(true); Refresh(); }
    public void NextAwayTeam() { awayTeamIndex = Cycle(awayTeamIndex, teams == null ? 0 : teams.Length); ResetPlayers(false); Refresh(); }
    public void NextCompetition() { competitionIndex = Cycle(competitionIndex, competitions == null ? 0 : competitions.Length); Refresh(); }
    public void NextHomeScore()
    {
        NextScore(true);
    }

    public void NextAwayScore()
    {
        NextScore(false);
    }

    private void NextScore(bool home)
    {
        if (solved) return;

        if (home)
        {
            homeScore = (homeScore + 1) % (MaxGoals + 1);

            if (homeScore == 0)
                ResetPlayers(true);
        }
        else
        {
            awayScore = (awayScore + 1) % (MaxGoals + 1);

            if (awayScore == 0)
                ResetPlayers(false);
        }

        Refresh();
    }

    public void NextHomePlayer(int row) { NextPlayer(true, row); }
    public void NextAwayPlayer(int row) { NextPlayer(false, row); }

    private void NextPlayer(bool home, int row)
    {
        if (solved) return;

        var team = GetTeam(home);
        var indices = home ? homePlayerIndices : awayPlayerIndices;
        int score = home ? homeScore : awayScore;

        if (team == null ||
            team.players == null ||
            team.players.Length == 0 ||
            row < 0 ||
            row >= indices.Length ||
            row >= score)
        {
            return;
        }

        indices[row] = Cycle(indices[row], team.players.Length);

        Refresh();
    }

    private void ResetPlayers(bool home)
    {
        var indices = home ? homePlayerIndices : awayPlayerIndices;
        var rows = home ? homeRows : awayRows;

        Array.Clear(indices, 0, indices.Length);

        if (rows == null) return;

        foreach (var row in rows)
        {
            if (row == null) continue;

            if (row.playerText != null)
                row.playerText.text = "";

            if (row.minuteInput != null)
                row.minuteInput.SetTextWithoutNotify("");
        }
    }

    private static int Cycle(int index, int count) => count > 0 ? (index + 1) % count : 0;
    private FootballTeam GetTeam(bool home)
    {
        if (teams == null || teams.Length == 0) return null;
        return teams[Mathf.Clamp(home ? homeTeamIndex : awayTeamIndex, 0, teams.Length - 1)];
    }

    private void Refresh()
    {
        var home = GetTeam(true);
        var away = GetTeam(false);
        if (homeCrest != null) { homeCrest.sprite = home?.crest; homeCrest.enabled = home != null && home.crest != null; }
        if (awayCrest != null) { awayCrest.sprite = away?.crest; awayCrest.enabled = away != null && away.crest != null; }
        if (homeScoreText != null) homeScoreText.text = homeScore.ToString();
        if (awayScoreText != null) awayScoreText.text = awayScore.ToString();
        if (competitionText != null) competitionText.text = competitions != null && competitions.Length > 0 ? competitions[competitionIndex] : "—";
        RefreshRows(homeRows, home, homePlayerIndices, homeScore);
        RefreshRows(awayRows, away, awayPlayerIndices, awayScore);
    }

    private void RefreshRows(
        FootballGoalRowUI[] rows,
        FootballTeam team,
        int[] indices,
        int score)
    {
        if (rows == null) return;

        for (int i = 0; i < rows.Length; i++)
        {
            var row = rows[i];

            if (row == null) continue;

            bool visible = i < score && i < indices.Length;

            // Controla o jogador e sua área de clique
            if (row.root != null)
                row.root.SetActive(visible);

            // Controla individualmente o campo de minuto
            if (row.minuteInput != null)
                row.minuteInput.gameObject.SetActive(visible);

            // Atualiza o nome do jogador
            if (row.playerText != null)
            {
                row.playerText.text =
                    visible &&
                    team?.players != null &&
                    team.players.Length > 0

                    ? team.players[Mathf.Clamp(
                        indices[i],
                        0,
                        team.players.Length - 1)]

                    : "";
            }
        }
    }

    public void Submit()
    {
        if (solved || answer == null) return;
        var home = GetTeam(true);
        var away = GetTeam(false);
        bool correct = home != null && away != null && home.id == answer.homeTeamId && away.id == answer.awayTeamId
            && home.id != away.id && competitions != null && competitions.Length > 0
            && competitions[competitionIndex] == answer.competition
            && homeScore == answer.homeScore && awayScore == answer.awayScore
            && ValidateGoals(homeRows, home, homePlayerIndices, homeScore, answer.homeGoals)
            && ValidateGoals(awayRows, away, awayPlayerIndices, awayScore, answer.awayGoals);
        if (feedbackText != null) feedbackText.text = correct ? "Partida correta!" : "As informações não correspondem à partida.";
        if (!correct) return;
        solved = true;
        onSolved?.Invoke();
    }

    private static bool ValidateGoals(FootballGoalRowUI[] rows, FootballTeam team, int[] indices, int score, FootballGoalAnswer[] expected)
    {
        if (rows == null || expected == null || expected.Length != score || rows.Length < score || team?.players == null) return false;
        // Compara gols na ordem configurada. Cadastre a resposta em ordem cronológica por equipe.
        for (int i = 0; i < score; i++)
        {
            if (rows[i] == null || rows[i].minuteInput == null || expected[i] == null || team.players.Length == 0) return false;
            int minute;
            if (!int.TryParse(rows[i].minuteInput.text, out minute) || minute < 1 || minute > 90) return false;
            if (team.players[Mathf.Clamp(indices[i], 0, team.players.Length - 1)] != expected[i].player || minute != expected[i].minute) return false;
        }
        return true;
    }
}
