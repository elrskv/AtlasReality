using System.Net;
using System.Net.NetworkInformation;

namespace Atlas.Infrastructure.Network;

/// <summary>The home network the service listens in: the address of the PC there and the router that was confirmed at launch.</summary>
/// <param name="Address">The home address; the second endpoint of Kestrel.</param>
/// <param name="RouterMac">The MAC of the gateway of the adapter this address is on; equal to the remembered one.</param>
public sealed record HomeNetwork(IPAddress Address, PhysicalAddress RouterMac);
