using UnityEngine;

[CreateAssetMenu(
    fileName = "NewPhoneContact",
    menuName = "Phone/Contact"
)]
public class PhoneContactData : ScriptableObject
{
    [Header("Identification")]
    public string npcId;
    public string phoneNumber;

    [Header("Display")]
    public string displayName;
    public Sprite profilePicture;
}