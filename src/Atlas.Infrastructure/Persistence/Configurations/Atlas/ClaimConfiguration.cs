using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>Claim</c> to <c>atlas.claim</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class ClaimConfiguration : IEntityTypeConfiguration<Claim>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.claim</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<Claim> builder)
    {
        builder.ToTable("claim", "atlas", t => t.HasComment("Claim - the third layer of a link: one sentence about a link or about a " +
            "knowledge itself"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.EpistemicStatus)
            .HasConversion<SnakeCaseEnumConverter<EpistemicStatus>>()
            .HasComment("Established, theory, hypothesis, interpretation. Null - the AI did not say");
        // Check constraints take their text from the code enums (CheckSql), so the list of codes lives in one place.
        builder.ToTable(t => t.HasCheckConstraint("ck_claim_epistemic_status", CheckSql.In<EpistemicStatus>("epistemic_status")));
        builder.Property(x => x.Verification).HasConversion<SnakeCaseEnumConverter<Verification>>().HasDefaultValue(Verification.AiCreated);
        builder.ToTable(t => t.HasCheckConstraint("ck_claim_verification", CheckSql.In<Verification>("verification")));
        // Moments are set by the database, not by the application (backend standard, section 11).
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        // Partial indexes: only one of the two subjects is set per row, so each index skips the nulls.
        builder.HasIndex(x => x.LinkId).HasFilter("link_id IS NOT NULL");
        builder.HasIndex(x => x.KnowledgeId).HasFilter("knowledge_id IS NOT NULL");
        // A claim is about a link or about a knowledge, never both and never neither.
        builder.ToTable(t => t.HasCheckConstraint("ck_claim_one_subject", "num_nonnulls(link_id, knowledge_id) = 1"));
        builder.HasOne(x => x.Link).WithMany().HasForeignKey(x => x.LinkId);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
    }
}
