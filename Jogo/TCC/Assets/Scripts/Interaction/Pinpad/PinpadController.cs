using UnityEngine.Events;
using System.Collections;
using TMPro;
using UnityEngine;

public class PinpadController : MonoBehaviour
{
    [Header("Configuração")]
    [SerializeField] private string correctPassword = "1234";

    [Header("Inputs")]
    [SerializeField] private TMP_Text[] inputs = new TMP_Text[4];
    [SerializeField] private GameObject inputsContainer;

    [Header("Hotspots")]
    [SerializeField] private GameObject pinpadHotspots;
    [SerializeField] private GameObject returnHotspot;

    [Header("Resposta")]
    [SerializeField] private GameObject responseObject;

    [Header("Animação")]
    [SerializeField] private Color errorColor = Color.red;
    [SerializeField] private Color successColor = Color.green;
    [SerializeField] private int blinkCount = 3;
    [SerializeField] private float blinkInterval = 0.25f;

    [Header("Eventos")]
    [SerializeField]
    private UnityEvent onSolved;

    private string currentPassword = "";
    private Color[] originalColors;

    private bool isProcessing;
    private bool isUnlocked;

    private void Awake()
    {
        originalColors = new Color[inputs.Length];

        for (int i = 0; i < inputs.Length; i++)
        {
            if (inputs[i] != null)
                originalColors[i] = inputs[i].color;
        }

        ResetInputs();

        if (responseObject != null)
            responseObject.SetActive(false);
    }

    public void PressKey(string key)
    {
        if (isProcessing || isUnlocked)
            return;

        if (key == "*")
        {
            ResetInputs();
            return;
        }

        if (key == "#")
        {
            VerifyPassword();
            return;
        }

        if (key.Length != 1 || !char.IsDigit(key[0]))
            return;

        if (currentPassword.Length >= inputs.Length)
            return;

        currentPassword += key;
        UpdateInputs();
    }

    private void UpdateInputs()
    {
        for (int i = 0; i < inputs.Length; i++)
        {
            if (inputs[i] == null)
                continue;

            inputs[i].text = i < currentPassword.Length
                ? currentPassword[i].ToString()
                : "-";
        }
    }

    private void ResetInputs()
    {
        currentPassword = "";

        for (int i = 0; i < inputs.Length; i++)
        {
            if (inputs[i] == null)
                continue;

            inputs[i].text = "-";

            if (originalColors != null &&
                i < originalColors.Length)
            {
                inputs[i].color = originalColors[i];
            }
        }
    }

    private void VerifyPassword()
    {
        if (currentPassword.Length != inputs.Length)
            return;

        bool correct = currentPassword == correctPassword;

        StartCoroutine(ShowResult(correct));
    }

    private IEnumerator ShowResult(bool correct)
    {
        isProcessing = true;

        SetHotspotsEnabled(false);

        returnHotspot.SetActive(false);

        string message = correct ? "OKAY" : "ERRO";
        Color resultColor = correct ? successColor : errorColor;

        // Exibe a mensagem nos quatro inputs.
        for (int i = 0; i < inputs.Length; i++)
        {
            if (inputs[i] == null)
                continue;

            inputs[i].text = message[i].ToString();
            inputs[i].color = resultColor;
        }

        // Pisca três vezes.
        for (int blink = 0; blink < blinkCount; blink++)
        {
            SetInputsVisible(true);
            yield return new WaitForSeconds(blinkInterval);

            SetInputsVisible(false);
            yield return new WaitForSeconds(blinkInterval);
        }

        if (correct)
        {
            onSolved?.Invoke();
            isUnlocked = true;

            if (inputsContainer != null)
                inputsContainer.SetActive(false);

            if (responseObject != null)
                responseObject.SetActive(true);

            
            
        }
        else
        {
            SetInputsVisible(true);
            ResetInputs();

            SetHotspotsEnabled(true);
        }

        isProcessing = false;
        returnHotspot.SetActive(true);
    }
    private void SetInputsVisible(bool visible)
    {
        foreach (TMP_Text input in inputs)
        {
            if (input != null)
                input.enabled = visible;
        }
    }

    private void SetHotspotsEnabled(bool enabled)
    {
        if (pinpadHotspots == null)
            return;

        // Desativa apenas os colliders dos botões.
        Collider2D[] colliders =
            pinpadHotspots.GetComponentsInChildren<Collider2D>(true);

        foreach (Collider2D collider in colliders)
        {
            collider.enabled = enabled;
        }
    }
}
