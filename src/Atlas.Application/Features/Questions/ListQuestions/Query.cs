using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions.ListQuestions;

/// <summary>Asked questions, newest first, by pages. Suggested but not asked ones are not in it.</summary>
/// <param name="Page">Page number from 1.</param>
/// <param name="Size">Page size from 1 to 200.</param>
public sealed record Query(int Page, int Size) : IQuery<IReadOnlyList<QuestionSummary>>;

/// <summary>Handler of <see cref="Query"/>: one paged LINQ query over the read context.</summary>
internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, IReadOnlyList<QuestionSummary>>
{
    /// <summary>Returns one page of asked questions.</summary>
    /// <param name="query">The page and its size.</param>
    /// <param name="ct">Cancels the read.</param>
    public async Task<IReadOnlyList<QuestionSummary>> Handle(Query query, CancellationToken ct)
    {
        // Computed in long: the product of page and size can pass int, which Skip takes.
        long offset = ((long)query.Page - 1) * query.Size;
        if (offset > int.MaxValue)
        {
            // Far past the end of any list: the same empty page as a page past the end.
            return [];
        }

        return await db.Questions
            // A question without AskedAt is a suggestion nobody asked.
            .Where(q => q.AskedAt != null)
            .OrderByDescending(q => q.AskedAt)
            // The id breaks a tie of equal times, so the pages never shift between requests.
            .ThenByDescending(q => q.Id)
            .Skip((int)offset)
            .Take(query.Size)
            .Select(q => new QuestionSummary(q.Id, q.Body, q.AskedAt!.Value))
            .ToListAsync(ct);
    }
}
