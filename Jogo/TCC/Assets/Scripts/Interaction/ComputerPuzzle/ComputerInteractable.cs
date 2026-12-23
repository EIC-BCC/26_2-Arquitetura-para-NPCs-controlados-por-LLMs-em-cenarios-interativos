using UnityEngine;

public class ComputerInteractable : MonoBehaviour, IInteractable
{
    [SerializeField]
    private ComputerController computerController;

    [SerializeField]
    private GameObject computerCanvas;

    public void Interact()
    {
        computerCanvas.SetActive(true);

        computerController.OpenComputer();
    }
}