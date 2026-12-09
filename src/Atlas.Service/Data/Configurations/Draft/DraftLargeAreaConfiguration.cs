using Atlas.Service.Data.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Draft;

internal sealed class DraftLargeAreaConfiguration : IEntityTypeConfiguration<DraftLargeArea>
{
    public void Configure(EntityTypeBuilder<DraftLargeArea> builder)
    {
        builder.ToTable("large_area", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.Code);
    }
}
