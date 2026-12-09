using Atlas.Service.Data.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Draft;

internal sealed class DraftAreaConfiguration : IEntityTypeConfiguration<DraftArea>
{
    public void Configure(EntityTypeBuilder<DraftArea> builder)
    {
        builder.ToTable("area", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.KnowledgeId);
    }
}
