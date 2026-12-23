using UnityEngine;
using UnityEngine.Events;

public class PasswordLock : MonoBehaviour, IInteractable
{
    [Header("Dados")]
    [SerializeField]
    private PasswordLockData lockData;

    [Header("Eventos")]
    [SerializeField]
    private UnityEvent onUnlocked;

    private bool isUnlocked;

    public bool IsUnlocked => isUnlocked;

    public PasswordLockData Data => lockData;

    public void Interact()
    {
        if (isUnlocked)
        {
            Debug.Log(
                $"O cadeado {lockData.lockName} já está aberto."
            );
            return;
        }

        PasswordLockUI.Instance.Open(this);
    }

    public void TryUnlock(string password)
    {
        if (isUnlocked || lockData == null)
            return;

        if (password == lockData.correctPassword)
        {
            Unlock();
        }
        else
        {
            PasswordLockUI.Instance.ShowMessage(
                lockData.incorrectMessage
            );
        }
    }

    private void Unlock()
    {
        isUnlocked = true;

        Debug.Log(
            $"Cadeado desbloqueado: {lockData.lockId}"
        );

        onUnlocked?.Invoke();

        PasswordLockUI.Instance.ShowMessage(
            lockData.successMessage
        );

        PasswordLockUI.Instance.Close();
    }
}