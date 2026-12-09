using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class ClaimConfiguration : IEntityTypeConfiguration<Claim>
{
    public void Configure(EntityTypeBuilder<Claim> builder)
    {
        builder.ToTable("claim", "atlas", t => t.HasComment("Claim - the third layer of a link: one sentence about a link or about a knowledge itself"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.EpistemicStatus).HasConversion<SnakeCaseEnumConverter<EpistemicStatus>>().HasComment("Established, theory, hypothesis, interpretation. Null - the AI did not say");
        builder.ToTable(t => t.HasCheckConstraint("ck_claim_epistemic_status", CheckSql.In<EpistemicStatus>("epistemic_status")));
        builder.Property(x => x.Verification).HasConversion<SnakeCaseEnumConverter<Verification>>().HasDefaultValue(Verification.AiCreated);
        builder.ToTable(t => t.HasCheckConstraint("ck_claim_verification", CheckSql.In<Verification>("verification")));
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasIndex(x => x.LinkId).HasFilter("link_id IS NOT NULL");
        builder.HasIndex(x => x.KnowledgeId).HasFilter("knowledge_id IS NOT NULL");
        builder.ToTable(t => t.HasCheckConstraint("ck_claim_one_subject", "num_nonnulls(link_id, knowledge_id) = 1"));
        builder.HasOne(x => x.Link).WithMany().HasForeignKey(x => x.LinkId);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
    }
}
