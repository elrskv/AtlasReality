namespace Atlas.Service.Platform.Errors;

/// <summary>Kinds of expected failure. The code is the <c>type</c> of the answer: clients tell failures apart by it.</summary>
public enum ProblemCode
{
    InvalidInput,
    NotFound,
    AiTimeout,
    AiBadAnswer,
    AiUnavailable,
    NothingBehind,
}
