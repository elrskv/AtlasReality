using System.Globalization;
using System.Net;
using System.Net.Sockets;

namespace Atlas.Infrastructure.Network;

/// <summary>The private IPv4 ranges the home address may come from: 10/8, 172.16/12, 192.168/16 (spec B002, clarification 6).</summary>
public static class PrivateAddress
{
    /// <summary>True for an IPv4 address of a private range.</summary>
    /// <param name="address">The address to check.</param>
    public static bool IsPrivate(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetwork)
        {
            return false;
        }

        byte[] b = address.GetAddressBytes();
        return b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168);
    }

    /// <summary>
    /// Reads a private IPv4 address in the plain form <c>a.b.c.d</c>. Short forms the system accepts (<c>192.168.1</c>), a port, a
    /// scope and spaces inside are not an address here.
    /// </summary>
    /// <param name="text">The text of the setting.</param>
    /// <param name="address">The address when the text is one.</param>
    public static bool TryParse(string? text, out IPAddress address)
    {
        address = IPAddress.None;
        string[] parts = (text ?? "").Trim().Split('.');
        if (parts.Length != 4 || !parts.All(IsOctet) || !IPAddress.TryParse(string.Join('.', parts), out IPAddress? parsed))
        {
            return false;
        }

        address = parsed;
        return IsPrivate(parsed);
    }

    private static bool IsOctet(string part)
    {
        // A leading zero is refused: some parsers read 010 as octal, so "192.168.010.1" is not the address it looks like.
        return part.Length is >= 1 and <= 3 && part.All(char.IsAsciiDigit) && (part.Length == 1 || part[0] != '0')
            && int.Parse(part, CultureInfo.InvariantCulture) <= 255;
    }
}
