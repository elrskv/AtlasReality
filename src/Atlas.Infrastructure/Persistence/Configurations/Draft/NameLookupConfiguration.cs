using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>The view is created by SQL in migration 0001; here it is only read.</summary>
internal sealed class NameLookupConfiguration : IEntityTypeConfiguration<NameLookup>
{
    public void Configure(EntityTypeBuilder<NameLookup> builder)
    {
        builder.ToView("name_lookup", "atlas");
        builder.HasNoKey();
    }
}
