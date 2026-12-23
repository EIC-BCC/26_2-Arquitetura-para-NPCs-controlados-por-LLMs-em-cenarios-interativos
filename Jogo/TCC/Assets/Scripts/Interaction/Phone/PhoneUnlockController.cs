using UnityEngine;
using UnityEngine.UI;
using System.Collections;

public class PhoneUnlockController : MonoBehaviour
{
    [Header("Password")]
    [SerializeField] private string correctPassword = "1234";
    [SerializeField] private int passwordLength = 4;

    [Header("Password Dots")]
    [SerializeField] private Image[] passwordDots;

    [Header("Dot Sprites")]
    [SerializeField] private Sprite emptyDotSprite;
    [SerializeField] private Sprite filledDotSprite;

    [Header("Wrong Password Animation")]
    [SerializeField] private RectTransform passwordDotsContainer;
    [SerializeField] private float shakeDistance = 15f;
    [SerializeField] private float shakeDuration = 0.05f;
    [SerializeField] private int shakeCount = 3;

    private bool isAnimating;

    private string currentInput = "";

    private void OnEnable()
    {
        ClearPassword();
    }

    public void PressNumber(string number)
    {
        if (isAnimating)
            return;

        if (currentInput.Length >= passwordLength)
            return;

        currentInput += number;

        UpdateDots();

        if (currentInput.Length == passwordLength)
        {
            CheckPassword();
        }
    }

    public void DeleteNumber()
    {
        if (isAnimating)
            return;

        if (currentInput.Length == 0)
            return;

        currentInput =
            currentInput.Substring(0, currentInput.Length - 1);

        UpdateDots();
    }

    private void UpdateDots()
    {
        for (int i = 0; i < passwordDots.Length; i++)
        {
            if (i < currentInput.Length)
            {
                passwordDots[i].sprite = filledDotSprite;
            }
            else
            {
                passwordDots[i].sprite = emptyDotSprite;
            }
        }
    }

    private void CheckPassword()
    {
        if (currentInput == correctPassword)
        {
            PhoneUI.Instance.GoToHomeScreen();
        }
        else
        {
            StartCoroutine(WrongPasswordAnimation());
        }
    }

    private IEnumerator WrongPasswordAnimation()
    {
        isAnimating = true;

        Vector2 originalPosition =
            passwordDotsContainer.anchoredPosition;

        for (int i = 0; i < shakeCount; i++)
        {
            // Esquerda
            passwordDotsContainer.anchoredPosition =
                originalPosition + Vector2.left * shakeDistance;

            yield return new WaitForSeconds(shakeDuration);

            // Direita
            passwordDotsContainer.anchoredPosition =
                originalPosition + Vector2.right * shakeDistance;

            yield return new WaitForSeconds(shakeDuration);
        }

        // Volta exatamente para a posição original
        passwordDotsContainer.anchoredPosition =
            originalPosition;

        ClearPassword();

        isAnimating = false;
    }

    private void ClearPassword()
    {
        currentInput = "";

        UpdateDots();
    }
}