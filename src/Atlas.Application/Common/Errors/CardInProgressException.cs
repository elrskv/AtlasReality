namespace Atlas.Application.Common.Errors;

/// <summary>The card of this knowledge is being written now; try again later (409, spec B003, clarification 2).</summary>
public sealed class CardInProgressException()
    : AtlasException(ProblemCode.CardInProgress, MessageKey.CardInProgress.With());
