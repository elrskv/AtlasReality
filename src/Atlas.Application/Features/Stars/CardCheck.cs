namespace Atlas.Application.Features.Stars;

/// <summary>
/// Where the second pass stands for the current description of a card (spec B003, "Опрос из неба"). In JSON: <c>pending</c>,
/// <c>deferred</c>, <c>done</c>, <c>failed</c>, <c>none</c>.
/// </summary>
public enum CardCheck
{
    /// <summary>The card waits for its check or is being checked: the sky keeps asking.</summary>
    Pending,

    /// <summary>The daily cap is spent: the next day's rescan picks the card up.</summary>
    Deferred,

    /// <summary>The check is done: the description is <c>ai_verified</c>.</summary>
    Done,

    /// <summary>The last attempt failed; the author may ask again.</summary>
    Failed,

    /// <summary>No check will start by itself: the instance does not write, or a card of the probe stands as it is.</summary>
    None,
}
