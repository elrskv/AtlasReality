using Atlas.Service.Data.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Draft;

internal sealed class DraftCandidateConfiguration : IEntityTypeConfiguration<DraftCandidate>
{
    public void Configure(EntityTypeBuilder<DraftCandidate> builder)
    {
        builder.ToTable("candidate", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => new { x.FromId, x.ToId });
    }
}
