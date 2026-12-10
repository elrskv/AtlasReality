namespace Atlas.Domain;

/// <summary>
/// The author's question and its short answer. Follow-up questions suggested after an answer live here too. Table <c>atlas.question</c>.
/// </summary>
public sealed class Question
{
    /// <summary>Database-issued key of the question.</summary>
    public int Id { get; private set; }

    /// <summary>The question text.</summary>
    public string Body { get; set; } = "";

    /// <summary>The short answer; null for a suggested question that was not asked yet.</summary>
    public string? Answer { get; set; }

    /// <summary>The AI call that answered the question; null until it is answered.</summary>
    public int? GenerationId { get; set; }

    /// <summary>Navigation to <see cref="GenerationId"/>.</summary>
    public Generation? Generation { get; set; }

    /// <summary>The question this one was suggested after; null for a question the author typed.</summary>
    public int? ParentId { get; set; }

    /// <summary>Navigation to <see cref="ParentId"/>.</summary>
    public Question? Parent { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>
    /// When the author asked it; null for a suggestion nobody asked. Set by the application through <c>TimeProvider</c> at
    /// microsecond precision (standard backend, section 11).
    /// </summary>
    public DateTimeOffset? AskedAt { get; set; }

    /// <summary>
    /// The number the sky sent with the question as <c>Idempotency-Key</c>; null for a question without one and for a suggestion
    /// nobody asked. Unique among questions (spec B001, clarification 17).
    /// </summary>
    public Guid? SubmissionId { get; set; }

    /// <summary>
    /// The fingerprint of the submission, text <c>v1:&lt;hex&gt;</c>: the version and a hash of the question text or of the suggestion
    /// asked. Set together with <see cref="SubmissionId"/>, never alone.
    /// </summary>
    public string? SubmissionFingerprint { get; set; }
}
