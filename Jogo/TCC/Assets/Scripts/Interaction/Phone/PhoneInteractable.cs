using UnityEngine;

public class PhoneInteractable : MonoBehaviour, IInteractable
{
    public void Interact()
    {
        PhoneUI.Instance.Open();
    }
}