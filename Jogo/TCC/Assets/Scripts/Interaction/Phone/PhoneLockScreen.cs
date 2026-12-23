using System;
using System.Globalization;
using TMPro;
using UnityEngine;

public class PhoneLockScreen : MonoBehaviour
{
    [Header("Texts")]
    [SerializeField] private TMP_Text dateText;
    [SerializeField] private TMP_Text timeText;

    private int lastMinute = -1;
    private int lastDay = -1;

    private void OnEnable()
    {
        UpdateDateTime();
    }

    private void Update()
    {
        DateTime now = DateTime.Now;

        // Só atualiza quando o minuto ou o dia mudar
        if (now.Minute != lastMinute || now.Day != lastDay)
        {
            UpdateDateTime();
        }
    }

    private void UpdateDateTime()
    {
        DateTime now = DateTime.Now;

        CultureInfo ptBR = new CultureInfo("pt-BR");

        string dayOfWeek = now
            .ToString("ddd", ptBR)
            .Replace(".", "");

        string month = now
            .ToString("MMM", ptBR)
            .Replace(".", "");

        dateText.text =
            $"{Capitalize(dayOfWeek)}. {now.Day} de {month}.";

        timeText.text =
            now.ToString("HH:mm");

        lastMinute = now.Minute;
        lastDay = now.Day;
    }

    private string Capitalize(string text)
    {
        if (string.IsNullOrEmpty(text))
            return text;

        return char.ToUpper(text[0]) + text.Substring(1);
    }
}