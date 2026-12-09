using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Features.Stars;

/// <summary>A way from a knowledge to another: a link of its card or a candidate from the article.</summary>
/// <param name="To">The knowledge the way leads to.</param>
/// <param name="Name">Its title.</param>
/// <param name="Kind">Its kind; null when unknown.</param>
/// <param name="Family">Family of the link (<c>atlas.link_family.code</c>); null for a candidate the AI has not chosen.</param>
/// <param name="Label">How the card names the link; null for a candidate.</param>
public sealed record Way(int To, string Name, KnowledgeKind? Kind, string? Family, string? Label);
