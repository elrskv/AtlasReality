namespace Atlas.Infrastructure.Network;

/// <summary>The system's word that the addresses of the PC changed; a test raises it by hand.</summary>
public interface INetworkChanges
{
    /// <summary>Calls <paramref name="onChange"/> every time the addresses of the PC change, until the result is disposed.</summary>
    /// <param name="onChange">What to do on a change; it must not block.</param>
    IDisposable Subscribe(Action onChange);
}
