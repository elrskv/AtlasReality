using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// The keys of the locks that keep one link kind per family and wording when two cards are written at once (spec B003, step 7 of "Написать
/// карточку"). The dictionary is compared without case and the database key is not, so the kind is looked up and created under this
/// lock. The hash is our own, as in <c>NameLockKeys</c>: a test checks the order of the keys without a database.
/// </summary>
internal static class LinkKindLockKeys
{
    /// <summary>First key of the advisory lock on a link kind (the second is <see cref="KeyOf"/>); see <c>IWriteTransaction</c>.</summary>
    public const int Kind = 5;

    /// <summary>The keys for the kinds a card writes: ascending, with no repeats; one lock covers two kinds that share a key.</summary>
    /// <param name="kinds">Family number and wording of each kind.</param>
    public static IReadOnlyList<int> Of(IEnumerable<(short FamilyId, string Label)> kinds) =>
        [.. kinds.Select(k => KeyOf(k.FamilyId, k.Label)).Distinct().Order()];

    /// <summary>
    /// The first four bytes of the SHA-256 of the UTF-8 text <c>"{family}:{wording}"</c>, the wording cleaned and in lower case, as a
    /// signed
    /// 32-bit number (big-endian).
    /// </summary>
    /// <param name="familyId">The family of the kind.</param>
    /// <param name="label">The wording; its case and the spaces around it and between words do not change the key.</param>
    public static int KeyOf(short familyId, string label)
    {
        string text = string.Create(CultureInfo.InvariantCulture, $"{familyId}:{LinkKindLabel.Clean(label).ToLowerInvariant()}");
        return BinaryPrimitives.ReadInt32BigEndian(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }
}
