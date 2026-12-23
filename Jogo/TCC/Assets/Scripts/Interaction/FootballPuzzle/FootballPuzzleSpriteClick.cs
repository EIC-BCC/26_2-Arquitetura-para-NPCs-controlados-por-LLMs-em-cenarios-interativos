using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

// Adicione a um GameObject com SpriteRenderer e Collider2D.
// Requer Physics2DRaycaster na camera e EventSystem na cena.
[RequireComponent(typeof(Collider2D))]
public class FootballPuzzleSpriteClick : MonoBehaviour, IPointerClickHandler
{
    [SerializeField] private UnityEvent onClick;
    public void OnPointerClick(PointerEventData eventData)
    {
        if (eventData.button == PointerEventData.InputButton.Left)
            onClick?.Invoke();
    }
}
