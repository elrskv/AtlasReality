using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

internal sealed class DraftArticleConfiguration : IEntityTypeConfiguration<DraftArticle>
{
    public void Configure(EntityTypeBuilder<DraftArticle> builder)
    {
        builder.ToTable("article", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.KnowledgeId);
    }
}
