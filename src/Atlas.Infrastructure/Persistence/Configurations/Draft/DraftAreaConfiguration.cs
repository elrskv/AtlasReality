using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

internal sealed class DraftAreaConfiguration : IEntityTypeConfiguration<DraftArea>
{
    public void Configure(EntityTypeBuilder<DraftArea> builder)
    {
        builder.ToTable("area", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.KnowledgeId);
    }
}
