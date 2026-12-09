using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

internal sealed class DraftNameConfiguration : IEntityTypeConfiguration<DraftName>
{
    public void Configure(EntityTypeBuilder<DraftName> builder)
    {
        builder.ToTable("name", "draft", t => t.ExcludeFromMigrations());
        builder.HasNoKey();
    }
}
