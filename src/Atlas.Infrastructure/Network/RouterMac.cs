using System.Globalization;
using System.Net.NetworkInformation;

namespace Atlas.Infrastructure.Network;

/// <summary>The text form of the MAC address of the router: six hex pairs with hyphens, upper case (the form of the file).</summary>
public static class RouterMac
{
    /// <summary>The text of the address.</summary>
    /// <param name="mac">The address.</param>
    public static string Format(PhysicalAddress mac)
        =>
        string.Join('-', mac.GetAddressBytes().Select(b => b.ToString("X2", CultureInfo.InvariantCulture)));

    /// <summary>True for an address a router can have: six bytes, not all zero (what an empty neighbour entry holds).</summary>
    /// <param name="mac">The address to check.</param>
    public static bool IsUsable(PhysicalAddress mac)
        => mac.GetAddressBytes() is { Length: 6 } bytes && bytes.Any(b => b != 0);

    /// <summary>
    /// Reads six hex pairs separated by hyphens or colons, or twelve hex digits; anything else, or all zeros, is not an address.
    /// </summary>
    /// <param name="text">The text of the file.</param>
    /// <param name="mac">The address when the text is one.</param>
    public static bool TryParse(string? text, out PhysicalAddress mac)
    {
        mac = PhysicalAddress.None;
        string digits = (text ?? "").Trim().Replace("-", "", StringComparison.Ordinal).Replace(":", "", StringComparison.Ordinal);
        if (digits.Length != 12 || !digits.All(char.IsAsciiHexDigit))
        {
            return false;
        }

        var parsed = PhysicalAddress.Parse(digits);
        if (!IsUsable(parsed))
        {
            return false;
        }

        mac = parsed;
        return true;
    }
}
