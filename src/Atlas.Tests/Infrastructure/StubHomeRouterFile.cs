using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;

namespace Atlas.Tests.Infrastructure;

/// <summary>The file of the router, in memory: no folder, nothing on disk.</summary>
public sealed class StubHomeRouterFile(PhysicalAddress? remembered = null) : IHomeRouterFile
{
    public PhysicalAddress? Remembered { get; set; } = remembered;

    /// <summary>When set, the folder counts as outside <c>data</c>: every call refuses with this message, as the real file does.</summary>
    public string? Refusal { get; set; }

    public int Writes { get; private set; }

    public int Reads { get; private set; }

    public int Checks { get; private set; }

    public void CheckFolder()
    {
        Checks++;
        Refuse();
    }

    public PhysicalAddress? Read()
    {
        Reads++;
        Refuse();
        return Remembered;
    }

    public void Write(PhysicalAddress mac)
    {
        Refuse();
        Remembered = mac;
        Writes++;
    }

    private void Refuse()
    {
        if (Refusal is not null)
        {
            throw new InvalidOperationException(Refusal);
        }
    }
}
