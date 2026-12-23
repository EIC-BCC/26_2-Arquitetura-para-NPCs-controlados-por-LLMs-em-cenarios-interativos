using UnityEngine;

[CreateAssetMenu(
    fileName = "PasswordLock",
    menuName = "Game/Password Lock"
)]
public class PasswordLockData : ScriptableObject
{
    [Header("Identificação")]
    public string lockId;
    public string lockName;

    [Header("Visual")]
    public Sprite lockImage;

    [Header("Senha")]
    [Min(1)]
    public int digitCount = 4;

    public string correctPassword = "0000";

    [Header("Mensagens")]
    public string incorrectMessage = "Senha incorreta";
    public string successMessage = "Cadeado desbloqueado!";
}