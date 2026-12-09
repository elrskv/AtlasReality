using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

internal sealed class DraftAreaTieConfiguration : IEntityTypeConfiguration<DraftAreaTie>
{
    public void Configure(EntityTypeBuilder<DraftAreaTie> builder)
    {
        builder.ToTable("area_tie", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => new { x.KnowledgeId, x.NodeId });
    }
}
