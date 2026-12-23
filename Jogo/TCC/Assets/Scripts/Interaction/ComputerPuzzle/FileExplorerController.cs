using UnityEngine;

public class FileExplorerController : MonoBehaviour
{
    [Header("References")]
    [SerializeField]
    private ComputerWindowManager windowManager;

    [SerializeField]
    private ProtectedFolderController protectedFolder;

    public void OpenProtectedFolder()
    {
        if (protectedFolder.IsUnlocked)
        {
            windowManager.OpenFinalAnswer();
        }
        else
        {
            protectedFolder.OpenDialog();
        }
    }
}