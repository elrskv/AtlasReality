namespace Atlas.Application.Features.Cards;

/// <summary>
/// Reads what the request to the AI and the write of a card need to know about the star (SQL on the draft, so the reader lives in
/// Infrastructure; ADR 0003). Read only: it sees what is committed.
/// </summary>
public interface ICardSourceReader
{
    /// <summary>The title, the start of the article, the candidates, the families and the targets already linked.</summary>
    /// <param name="id">The knowledge number, already followed through the merges.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <returns>The source; null when there is no such knowledge.</returns>
    Task<CardSource?> ReadAsync(int id, CancellationToken ct);

    /// <summary>Which of the targets the article of the star links to: all its links, not only the first hundred.</summary>
    /// <param name="id">The star.</param>
    /// <param name="targets">Numbers of the knowledge the AI chose as targets.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <returns>The targets that stand in <c>draft.candidate</c> from the star.</returns>
    Task<IReadOnlySet<int>> ArticleLinksAsync(int id, IReadOnlyCollection<int> targets, CancellationToken ct);
}
