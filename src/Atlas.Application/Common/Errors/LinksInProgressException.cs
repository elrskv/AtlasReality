namespace Atlas.Application.Common.Errors;

/// <summary>The links of this knowledge are being searched for now; try again later (409, spec B004).</summary>
public sealed class LinksInProgressException()
    : AtlasException(ProblemCode.LinksInProgress, MessageKey.LinksInProgress.With());
