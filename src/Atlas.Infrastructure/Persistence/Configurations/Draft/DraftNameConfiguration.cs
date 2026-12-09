using Atlas.Service.Data.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Draft;

internal sealed class DraftNameConfiguration : IEntityTypeConfiguration<DraftName>
{
    public void Configure(EntityTypeBuilder<DraftName> builder)
    {
        builder.ToTable("name", "draft", t => t.ExcludeFromMigrations());
        builder.HasNoKey();
    }
}
