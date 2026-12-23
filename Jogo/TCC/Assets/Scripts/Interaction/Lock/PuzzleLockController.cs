
using UnityEngine;
using UnityEngine.Events;

public class PuzzleLockController : MonoBehaviour, IInteractable
{
    [Header("Cadeados")]
    [SerializeField] private PasswordLock heartLock;
    [SerializeField] private PasswordLock dogLock;

    [Header("Hotspots")]
    [SerializeField] private GameObject heartLockHotspot;
    [SerializeField] private GameObject dogLockHotspot;
    [SerializeField] private GameObject boxHotspot;

    [Header("Imagem da gaveta")]
    [SerializeField] private SpriteRenderer drawerRenderer;

    [Header("Sprites dos estados")]
    [SerializeField] private Sprite bothLockedSprite;
    [SerializeField] private Sprite heartUnlockedSprite;
    [SerializeField] private Sprite dogUnlockedSprite;
    [SerializeField] private Sprite bothUnlockedSprite;

    [Header("Abertura da caixa")]
    [SerializeField] private UnityEvent onBoxOpened;

    [Header("Conclusão do puzzle")]
    [SerializeField] private UnityEvent onSolved;

    private bool solved;
    private bool boxOpened;

    public bool CanOpen =>
        heartLock != null &&
        dogLock != null &&
        heartLock.IsUnlocked &&
        dogLock.IsUnlocked;

    private void Start()
    {
        UpdatePuzzleState();
    }

    // Chamado quando qualquer cadeado é desbloqueado
    public void CheckLocks()
    {
        UpdatePuzzleState();

        if (CanOpen && !solved)
        {
            solved = true;

            Debug.Log("Primeiro puzzle concluído!");

            onSolved?.Invoke();
        }
    }

    private void UpdatePuzzleState()
    {
        if (heartLock == null || dogLock == null)
            return;

        bool heartOpen = heartLock.IsUnlocked;
        bool dogOpen = dogLock.IsUnlocked;

        // Atualiza o sprite da gaveta
        UpdateDrawerSprite(heartOpen, dogOpen);

        // Desativa hotspots dos cadeados abertos
        if (heartLockHotspot != null)
            heartLockHotspot.SetActive(!heartOpen);

        if (dogLockHotspot != null)
            dogLockHotspot.SetActive(!dogOpen);

        // Ativa a hotspot da caixa somente
        // quando ambos os cadeados estiverem abertos
        if (boxHotspot != null)
            boxHotspot.SetActive(
                heartOpen && dogOpen && !boxOpened
            );
    }

    private void UpdateDrawerSprite(bool heartOpen, bool dogOpen)
    {
        if (drawerRenderer == null)
            return;

        if (heartOpen && dogOpen)
        {
            drawerRenderer.sprite = bothUnlockedSprite;
        }
        else if (heartOpen)
        {
            drawerRenderer.sprite = heartUnlockedSprite;
        }
        else if (dogOpen)
        {
            drawerRenderer.sprite = dogUnlockedSprite;
        }
        else
        {
            drawerRenderer.sprite = bothLockedSprite;
        }
    }

    // Executado ao clicar na caixa
    public void Interact()
    {
        if (boxOpened)
            return;

        if (!CanOpen)
        {
            Debug.Log("A caixa ainda está trancada!");
            return;
        }

        OpenBox();
    }

    private void OpenBox()
    {
        boxOpened = true;

        Debug.Log("Caixa aberta!");

        onBoxOpened?.Invoke();

        // Desativa a hotspot após abrir a caixa
        if (boxHotspot != null)
            boxHotspot.SetActive(false);
    }
}
