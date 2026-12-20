using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Domain;
using Atlas.Domain.Reconciling;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// What a card and a "more" write alike: the call, the description, the links with their kinds, claims and reconciliation, the
/// reconciliation of the names in the text, the knowledge made for new names (plan B003, "Правила строк"). Adds rows to the write
/// entrance; the handler saves them in its transaction.
/// </summary>
internal interface ICardRows
{
    /// <summary>
    /// Takes the locks of the link kinds (kind 5, keys ascending, all at once) and reads the kinds of the families of the links under
    /// them: a card written at the same moment has committed its kinds, and they are seen now. Must be called in the write transaction
    /// after the locks of the names (kind 4), so that the order of the locks is the same everywhere.
    /// </summary>
    /// <param name="transaction">The write transaction of this request.</param>
    /// <param name="links">The links to be written.</param>
    /// <param name="ct">Cancels the wait for the locks and the read.</param>
    Task<LinkKindMap> LockKindsAsync(IWriteTransaction transaction, IReadOnlyCollection<CardLinkRow> links, CancellationToken ct);

    /// <summary>
    /// Adds to the write entrance the call (<c>card</c>), the current description, the links, their claims, the reconciliation of each
    /// link and of each mention, and the knowledge made for the names that are new. The previous description of the knowledge, if any,
    /// must already be set aside by the caller.
    /// </summary>
    /// <param name="input">What the AI wrote and what its names resolved to.</param>
    /// <param name="kinds">What <see cref="LockKindsAsync"/> returned.</param>
    /// <param name="ct">Cancels the read of the links of the article.</param>
    Task<AttachedCard> AttachAsync(CardRowsInput input, LinkKindMap kinds, CancellationToken ct);

    /// <summary>
    /// Sets aside every live link of the knowledge: the traces of the probe that a star without a description still holds, retired
    /// before the new links are written so that their targets are free. The rows stay. Saved alone: EF Core does not promise the order
    /// of the commands of one save, and the unique index of the live links must see the retiring first.
    /// </summary>
    /// <param name="id">The knowledge the links start from.</param>
    /// <param name="ct">Cancels the read and the save.</param>
    Task RetireLiveLinksAsync(int id, CancellationToken ct);

    /// <summary>
    /// Adds to the write entrance the call (<c>links</c>), the links, their claims, the reconciliation of each link and the knowledge
    /// made for the names that are new: no description and no mentions.
    /// </summary>
    /// <param name="input">What the AI wrote and what its names resolved to.</param>
    /// <param name="kinds">What <see cref="LockKindsAsync"/> returned.</param>
    /// <param name="ct">Cancels the read of the links of the article.</param>
    Task<AttachedLinks> AttachLinksAsync(LinksRowsInput input, LinkKindMap kinds, CancellationToken ct);
}

/// <summary>A link of the card ready to be written: what the AI said, its family and what the target resolved to.</summary>
/// <param name="Answer">The link as the AI named it.</param>
/// <param name="FamilyId">The family of <paramref name="Answer"/>, found by its code.</param>
/// <param name="Target">The resolution of the title of the target.</param>
internal sealed record CardLinkRow(CardAnswerLink Answer, short FamilyId, Resolution Target);

/// <summary>What <see cref="ICardRows.AttachAsync"/> writes.</summary>
/// <param name="KnowledgeId">The star.</param>
/// <param name="PromptVersion">The version of the request, stored with the call.</param>
/// <param name="Reply">The reply of the AI: the model and the duration are stored.</param>
/// <param name="RawJson">The accepted object of the answer, stored as <c>raw_output</c>.</param>
/// <param name="Body">The text of the new description with its marks.</param>
/// <param name="Links">The links after selection, in the order of the answer.</param>
/// <param name="Mentions">The resolutions of the names marked in the text, one per distinct name.</param>
internal sealed record CardRowsInput(
    int KnowledgeId,
    string PromptVersion,
    AiReply Reply,
    string RawJson,
    string Body,
    IReadOnlyList<CardLinkRow> Links,
    IReadOnlyList<Resolution> Mentions);

/// <summary>What <see cref="ICardRows.AttachLinksAsync"/> writes.</summary>
/// <param name="KnowledgeId">The star.</param>
/// <param name="PromptVersion">The version of the request, stored with the call.</param>
/// <param name="Reply">The reply of the AI: the model and the duration are stored.</param>
/// <param name="RawJson">The accepted object of the answer, stored as <c>raw_output</c>.</param>
/// <param name="Links">The links after selection, in the order of the answer.</param>
internal sealed record LinksRowsInput(
    int KnowledgeId, string PromptVersion, AiReply Reply, string RawJson, IReadOnlyList<CardLinkRow> Links);

/// <summary>A link with the rows that go with it.</summary>
/// <param name="Link">The link row.</param>
/// <param name="Claim">Its claim.</param>
/// <param name="Reconciliation">The reconciliation of the title of its target.</param>
internal sealed record AttachedLink(Link Link, Claim Claim, Reconciliation Reconciliation);

/// <summary>The rows added for a card, before they are saved.</summary>
/// <param name="Generation">The call.</param>
/// <param name="Description">The new current description.</param>
/// <param name="Links">The links with their claims and reconciliation, in the order of the input.</param>
/// <param name="Mentions">The reconciliation rows of the marked names.</param>
/// <param name="Created">The knowledge made for new names, each once.</param>
internal sealed record AttachedCard(
    Generation Generation,
    Description Description,
    IReadOnlyList<AttachedLink> Links,
    IReadOnlyList<Reconciliation> Mentions,
    IReadOnlyList<Knowledge> Created);

/// <summary>The rows added for the proposed links, before they are saved.</summary>
/// <param name="Generation">The call.</param>
/// <param name="Links">The links with their claims and reconciliation, in the order of the input.</param>
/// <param name="Created">The knowledge made for new names, each once.</param>
internal sealed record AttachedLinks(Generation Generation, IReadOnlyList<AttachedLink> Links, IReadOnlyList<Knowledge> Created);

/// <summary>
/// The link kinds of the families of a card: the ones the dictionary has and the ones made now. A wording is looked up without regard
/// to case, the oldest kind wins, and a wording that stands twice is made once.
/// </summary>
internal sealed class LinkKindMap(IEnumerable<LinkKind> existing)
{
    private readonly List<LinkKind> _kinds = [.. existing];

    /// <summary>The kind of the family with the wording (case ignored); null when the dictionary has none.</summary>
    /// <param name="familyId">The family.</param>
    /// <param name="label">The wording as the AI wrote it.</param>
    public LinkKind? Find(short familyId, string label)
    {
        string clean = LinkKindLabel.Clean(label);
        return _kinds.Find(k => k.FamilyId == familyId && string.Equals(k.Label, clean, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Remembers a kind made now, so that the next link with the same wording takes it.</summary>
    /// <param name="kind">The new kind.</param>
    public void Add(LinkKind kind) => _kinds.Add(kind);
}
