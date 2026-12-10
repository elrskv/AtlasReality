using System.Net;

namespace Atlas.Infrastructure.Network;

/// <summary>
/// One IPv4 address of an adapter of the PC that is up, is not a loopback or a tunnel and has a default gateway (spec B002,
/// clarification 6). An adapter with several addresses gives several records.
/// </summary>
/// <param name="Name">The name of the adapter, for the log and the report of the command.</param>
/// <param name="InterfaceIndex">The index of the adapter in the system; the gateway is asked for on this interface.</param>
/// <param name="Address">The IPv4 address of the PC on this adapter.</param>
/// <param name="Gateway">The default gateway of the adapter: the router.</param>
public sealed record NetworkAdapter(string Name, int InterfaceIndex, IPAddress Address, IPAddress Gateway);
