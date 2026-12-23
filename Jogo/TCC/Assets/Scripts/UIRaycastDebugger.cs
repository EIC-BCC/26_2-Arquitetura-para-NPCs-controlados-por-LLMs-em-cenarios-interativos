
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;

public class UIRaycastDebugger : MonoBehaviour
{
    private void Update()
    {
        if (Mouse.current == null ||
            EventSystem.current == null)
            return;

        if (!Mouse.current.leftButton.wasPressedThisFrame)
            return;

        PointerEventData pointerData =
            new PointerEventData(EventSystem.current)
            {
                position = Mouse.current.position.ReadValue()
            };

        List<RaycastResult> results = new();

        EventSystem.current.RaycastAll(pointerData, results);

        Debug.Log("=== OBJETOS SOB O CLIQUE ===");

        foreach (RaycastResult result in results)
        {
            Debug.Log(
                $"{result.gameObject.name} | " +
                $"Raycaster: {result.module.GetType().Name}"
            );
        }
    }
}
