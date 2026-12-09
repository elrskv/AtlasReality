using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

internal sealed class DraftKindConfiguration : IEntityTypeConfiguration<DraftKind>
{
    public void Configure(EntityTypeBuilder<DraftKind> builder)
    {
        builder.ToTable("kind", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.KnowledgeId);
    }
}
