using Atlas.Service.Data.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Draft;

internal sealed class DraftKindConfiguration : IEntityTypeConfiguration<DraftKind>
{
    public void Configure(EntityTypeBuilder<DraftKind> builder)
    {
        builder.ToTable("kind", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.KnowledgeId);
    }
}
