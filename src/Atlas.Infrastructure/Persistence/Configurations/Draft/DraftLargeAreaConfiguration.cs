using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

internal sealed class DraftLargeAreaConfiguration : IEntityTypeConfiguration<DraftLargeArea>
{
    public void Configure(EntityTypeBuilder<DraftLargeArea> builder)
    {
        builder.ToTable("large_area", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.Code);
    }
}
