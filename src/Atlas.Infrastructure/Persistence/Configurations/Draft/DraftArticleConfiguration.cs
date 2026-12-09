using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>
/// Maps <c>DraftArticle</c> to <c>draft.article</c>, read only; the table is made by the loading scripts, not by a migration.
/// </summary>
internal sealed class DraftArticleConfiguration : IEntityTypeConfiguration<DraftArticle>
{
    /// <summary>Table name and key of <c>draft.article</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<DraftArticle> builder)
    {
        // ExcludeFromMigrations: a migration must never create or alter the draft (ADR 0003).
        builder.ToTable("article", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.KnowledgeId);
    }
}
