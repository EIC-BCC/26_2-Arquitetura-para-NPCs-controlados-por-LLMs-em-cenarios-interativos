
using UnityEngine;

[RequireComponent(typeof(AudioSource))]
public class UIAudioManager : MonoBehaviour
{
    public static UIAudioManager Instance { get; private set; }

    [Header("Sons padrão")]
    [SerializeField] private AudioClip hoverSound;
    [SerializeField] private AudioClip defaultClickSound;

    [Header("Volume")]
    [Range(0f, 1f)]
    [SerializeField] private float hoverVolume = 0.5f;

    [Range(0f, 1f)]
    [SerializeField] private float clickVolume = 0.7f;

    private AudioSource audioSource;

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }

        Instance = this;

        audioSource = GetComponent<AudioSource>();

        audioSource.playOnAwake = false;
        audioSource.loop = false;
        audioSource.spatialBlend = 0f;
    }

    public void PlayHover()
    {
        if (hoverSound == null)
            return;

        audioSource.PlayOneShot(hoverSound, hoverVolume);
    }

    public void PlayClick(AudioClip customSound = null)
    {
        AudioClip sound = customSound != null
            ? customSound
            : defaultClickSound;

        if (sound == null)
            return;

        audioSource.PlayOneShot(sound, clickVolume);
    }
}
