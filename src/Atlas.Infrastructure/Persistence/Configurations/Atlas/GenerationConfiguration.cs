using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>Generation</c> to <c>atlas.generation</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class GenerationConfiguration : IEntityTypeConfiguration<Generation>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.generation</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<Generation> builder)
    {
        builder.ToTable("generation", "atlas", t => t.HasComment("One AI call. Everything produced by it points here: description, " +
            "links, claims, reconciliation, answer to a question"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Purpose)
            .HasConversion<SnakeCaseEnumConverter<GenerationPurpose>>()
            .HasComment("card - description and links of a knowledge; verify - second verification pass; route - answer and route for a " +
                "question");
        builder.ToTable(t => t.HasCheckConstraint("ck_generation_purpose", CheckSql.In<GenerationPurpose>("purpose")));
        builder.Property(x => x.StartedAt).HasDefaultValueSql("now()");
        // jsonb: the whole reply of the command is stored as received (section 60).
        builder.Property(x => x.RawOutput).HasColumnType("jsonb").HasComment("The AI response as received, kept for debugging");
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
    }
}
