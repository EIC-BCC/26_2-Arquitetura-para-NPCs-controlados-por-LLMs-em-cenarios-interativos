
using UnityEngine;

public class PinpadKey : MonoBehaviour, IInteractable
{
    [SerializeField] private PinpadController controller;
    [SerializeField] private string key;

    public void Interact()
    {
        if (controller != null)
            controller.PressKey(key);
    }
}
