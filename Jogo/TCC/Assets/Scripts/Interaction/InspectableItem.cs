using System.Collections.Generic;
using UnityEngine;

public class InspectableItem : MonoBehaviour, IInteractable
{
    [Header("Item individual (compatibilidade)")]
    [SerializeField]
    private InspectableItemData itemData;

    [Header("Lista de itens")]
    [SerializeField]
    private List<InspectableItemData> items = new();

    public void Interact()
    {
        // Se houver uma lista configurada, utiliza a lista.
        if (items != null && items.Count > 0)
        {
            InspectionUI.Instance.Open(items);
            return;
        }

        // Caso contrário, mantém o funcionamento antigo.
        if (itemData != null)
        {
            InspectionUI.Instance.Open(itemData);
            return;
        }

        Debug.LogWarning(
            $"Nenhum item configurado em {gameObject.name}"
        );
    }
}