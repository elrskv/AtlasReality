using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// The adapters of the PC from the system. The MAC of the gateway is read by <c>ResolveIpNetEntry2</c> of <c>iphlpapi</c> (no
/// administrator rights, a real re-check at every call, probe 028; <c>GetIpNetEntry2</c> is not used: the neighbour entry the system
/// keeps is not a confirmation). Not Windows: no adapters, so no home address (spec B002, plan 1.1, "Components").
/// </summary>
public sealed partial class WindowsNetworkAdapters : INetworkAdapters
{
    /// <summary>A hard limit for one question to the router; probe 028: a silent address holds the call for about four seconds.</summary>
    public static readonly TimeSpan ResolveLimit = TimeSpan.FromSeconds(5);

    private const ushort FamilyIPv4 = 2;
    private const int NoError = 0;

    /// <inheritdoc />
    public IReadOnlyList<NetworkAdapter> List()
    {
        if (!OperatingSystem.IsWindows())
        {
            return [];
        }

        List<NetworkAdapter> found = [];
        foreach (NetworkInterface adapter in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (adapter.OperationalStatus != OperationalStatus.Up
                || adapter.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel)
            {
                continue;
            }

            IPInterfaceProperties properties = adapter.GetIPProperties();
            IPAddress? gateway = properties.GatewayAddresses
                .Select(g => g.Address)
                .FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork && !a.Equals(IPAddress.Any));
            if (gateway is null)
            {
                continue;
            }

            int index = properties.GetIPv4Properties().Index;
            found.AddRange(properties.UnicastAddresses
                .Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork)
                .Select(a => new NetworkAdapter(adapter.Name, index, a.Address, gateway)));
        }

        return found;
    }

    /// <inheritdoc />
    public PhysicalAddress? ResolveGatewayMac(NetworkAdapter adapter)
    {
        if (!OperatingSystem.IsWindows())
        {
            return null;
        }

        // The call may hold the thread for seconds when the router is silent: it runs apart and the answer is waited for a limited time.
        return Await(Task.Run(() => Resolve(adapter)), ResolveLimit);
    }

    /// <summary>
    /// Waits for the question a limited time. A question that did not come back, or failed, is "no answer" (null), never an
    /// <see cref="AggregateException"/> of the task; an all-zero address is no answer either.
    /// </summary>
    /// <param name="call">The question, already started.</param>
    /// <param name="limit">The longest wait.</param>
    internal static PhysicalAddress? Await(Task<PhysicalAddress?> call, TimeSpan limit)
    {
        // WaitAny, not Wait: Wait rethrows what a faulted task holds as an AggregateException, and here a failure is "no answer".
        if (Task.WaitAny([call], limit) < 0 || !call.IsCompletedSuccessfully)
        {
            return null;
        }

        return call.Result is { } mac && RouterMac.IsUsable(mac) ? mac : null;
    }

    private static PhysicalAddress? Resolve(NetworkAdapter adapter)
    {
        byte[] gateway = adapter.Gateway.GetAddressBytes();
        var row = new NeighborRow { Family = FamilyIPv4, InterfaceIndex = (uint)adapter.InterfaceIndex };
        row.Address0 = gateway[0];
        row.Address1 = gateway[1];
        row.Address2 = gateway[2];
        row.Address3 = gateway[3];
        // Any code but 0 is "not confirmed": the router is silent, or the call is refused.
        if (ResolveIpNetEntry2(ref row, IntPtr.Zero) != NoError || row.MacLength != 6)
        {
            return null;
        }

        return new PhysicalAddress([row.Mac0, row.Mac1, row.Mac2, row.Mac3, row.Mac4, row.Mac5]);
    }

    [LibraryImport("iphlpapi.dll")]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static partial int ResolveIpNetEntry2(ref NeighborRow row, IntPtr sourceAddress);

    // MIB_IPNET_ROW2 of the system, laid out by offsets: only the IPv4 case is used (the 28-byte address union comes first).
    [StructLayout(LayoutKind.Explicit, Size = 88)]
    private struct NeighborRow
    {
        [FieldOffset(0)]
        public ushort Family;

        [FieldOffset(4)]
        public byte Address0;

        [FieldOffset(5)]
        public byte Address1;

        [FieldOffset(6)]
        public byte Address2;

        [FieldOffset(7)]
        public byte Address3;

        [FieldOffset(28)]
        public uint InterfaceIndex;

        [FieldOffset(40)]
        public byte Mac0;

        [FieldOffset(41)]
        public byte Mac1;

        [FieldOffset(42)]
        public byte Mac2;

        [FieldOffset(43)]
        public byte Mac3;

        [FieldOffset(44)]
        public byte Mac4;

        [FieldOffset(45)]
        public byte Mac5;

        [FieldOffset(72)]
        public uint MacLength;
    }
}
