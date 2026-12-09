using Atlas.Service.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class VisitConfiguration : IEntityTypeConfiguration<Visit>
{
    public void Configure(EntityTypeBuilder<Visit> builder)
    {
        builder.ToTable("visit", "atlas", t => t.HasComment("The author's trail: where they went, when and from where. The sky shows only this"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.VisitedAt).HasDefaultValueSql("now()");
        builder.HasIndex(x => x.KnowledgeId);
        builder.HasIndex(x => x.VisitedAt);
        builder.HasOne<Knowledge>().WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne<Knowledge>().WithMany().HasForeignKey(x => x.FromKnowledgeId);
        builder.HasOne<Link>().WithMany().HasForeignKey(x => x.ViaLinkId);
        builder.HasOne<Question>().WithMany().HasForeignKey(x => x.QuestionId);
    }
}
