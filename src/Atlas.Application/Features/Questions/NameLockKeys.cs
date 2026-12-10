using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// The keys of the locks that keep one new knowledge per name when two questions meet the same unknown name at once (spec B001,
/// clarification 24). The hash is our own, not the database's <c>hashtext</c>: the order of the keys is computed here and a test checks
/// it without a database.
/// </summary>
internal static class NameLockKeys
{
    /// <summary>First key of the advisory lock on a new name (the second is <see cref="KeyOf"/>); see <c>IWriteTransaction</c>.</summary>
    public const int Kind = 4;

    /// <summary>
    /// The keys for the normal forms of names: ascending, with no repeats. Two normal forms may share a key; one lock then covers both.
    /// </summary>
    /// <param name="norms">The normal forms (<c>atlas.norm</c>) of the new names of one question.</param>
    public static IReadOnlyList<int> Of(IEnumerable<string> norms) => [.. norms.Select(KeyOf).Distinct().Order()];

    /// <summary>The first four bytes of the SHA-256 of the UTF-8 normal form, as a signed 32-bit number (big-endian).</summary>
    /// <param name="norm">The normal form of a name.</param>
    public static int KeyOf(string norm) => BinaryPrimitives.ReadInt32BigEndian(SHA256.HashData(Encoding.UTF8.GetBytes(norm)));
}
