using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

internal sealed class DraftLoadConfiguration : IEntityTypeConfiguration<DraftLoad>
{
    public void Configure(EntityTypeBuilder<DraftLoad> builder)
    {
        builder.ToTable("draft_load", "atlas", t => t.HasComment("Log of draft reloads: what arrived and what changed in the knowledge registry"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.LoadedAt).HasDefaultValueSql("now()");
    }
}
