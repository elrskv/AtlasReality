using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>
/// Maps <c>NameLookup</c> to the view <c>atlas.name_lookup</c>. The view is created by SQL in migration 0001; here it is only read.
/// </summary>
internal sealed class NameLookupConfiguration : IEntityTypeConfiguration<NameLookup>
{
    /// <summary>The view name and its key.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<NameLookup> builder)
    {
        builder.ToView("name_lookup", "atlas");
        builder.HasNoKey();
    }
}
