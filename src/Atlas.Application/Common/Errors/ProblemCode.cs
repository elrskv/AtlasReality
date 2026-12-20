namespace Atlas.Application.Common.Errors;

/// <summary>Kinds of expected failure. The code is the <c>type</c> of the answer: clients tell failures apart by it.</summary>
public enum ProblemCode
{
    /// <summary>The input is wrong (400).</summary>
    InvalidInput,
    /// <summary>There is no such question or knowledge (404).</summary>
    NotFound,
    /// <summary>The AI did not answer in time (504).</summary>
    AiTimeout,
    /// <summary>The AI answered in a form that cannot be read (502).</summary>
    AiBadAnswer,
    /// <summary>The AI cannot be reached (502).</summary>
    AiUnavailable,
    /// <summary>A step back along an empty trail (409).</summary>
    NothingBehind,
    /// <summary>The answer to this question is still being written (409).</summary>
    QuestionInProgress,
    /// <summary>The submission number is taken by another question (422).</summary>
    SubmissionMismatch,
    /// <summary>The card of this knowledge is being written now (409).</summary>
    CardInProgress,
    /// <summary>The links of this knowledge are being searched for now (409).</summary>
    LinksInProgress,
    /// <summary>The knowledge has no card (404).</summary>
    CardMissing,
    /// <summary>This instance does not check cards, or the request is a trial one (409).</summary>
    VerificationOff,
    /// <summary>The daily cap of checks is spent (409).</summary>
    VerificationCap,
    /// <summary>A dry run was asked on a database that is not a copy (403).</summary>
    DryRunForbidden,
}
