namespace Atlas.Application.Features.Cards;

/// <summary>A knowledge the article of the star links to, named as the request to the AI names it.</summary>
/// <param name="Id">The knowledge number.</param>
/// <param name="Title">Its title.</param>
public sealed record Candidate(int Id, string Title);

/// <summary>A link family as the request lists it: the code the AI writes and the Russian label that explains it.</summary>
/// <param name="Id">Key in <c>atlas.link_family</c>.</param>
/// <param name="Code">The stable code.</param>
/// <param name="Label">The Russian label.</param>
public sealed record LinkFamilyInfo(short Id, string Code, string Label);

/// <summary>What the request to the AI and the write of a card need to know about the star.</summary>
/// <param name="KnowledgeId">The star.</param>
/// <param name="Title">Its title.</param>
/// <param name="ArticleStart">The start of its article; null for a knowledge without one.</param>
/// <param name="Candidates">Up to a hundred article links in the order of their weight as first ways (probe 018).</param>
/// <param name="Families">The link families, in the order of the compass.</param>
/// <param name="Taken">Targets of the live links the star already has (traces of the probe on a star without a description).</param>
/// <param name="Proposed">Targets of the live links of the call for links (B004), in the order of the compass; empty when none.</param>
public sealed record CardSource(
    int KnowledgeId,
    string Title,
    string? ArticleStart,
    IReadOnlyList<Candidate> Candidates,
    IReadOnlyList<LinkFamilyInfo> Families,
    IReadOnlySet<int> Taken,
    IReadOnlyList<Candidate> Proposed);
