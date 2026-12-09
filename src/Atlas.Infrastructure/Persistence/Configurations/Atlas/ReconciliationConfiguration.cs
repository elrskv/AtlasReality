using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>Reconciliation</c> to <c>atlas.reconciliation</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class ReconciliationConfiguration : IEntityTypeConfiguration<Reconciliation>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.reconciliation</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<Reconciliation> builder)
    {
        builder.ToTable("reconciliation", "atlas", t => t.HasComment("Reconciliation: every knowledge the AI named in generated text - " +
            "how it was named and what it resolved to"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Context).HasConversion<SnakeCaseEnumConverter<ReconciliationContext>>();
        builder.ToTable(t => t.HasCheckConstraint("ck_reconciliation_context", CheckSql.In<ReconciliationContext>("context")));
        builder.Property(x => x.Said).HasComment("The name exactly as the AI wrote it");
        builder.Property(x => x.Outcome)
            .HasConversion<SnakeCaseEnumConverter<ReconciliationOutcome>>()
            .HasComment("found - exists under this name; synonym - exists under another name; ambiguous - several match, waiting for a " +
                "choice; created - not found, a new knowledge was created");
        builder.ToTable(t => t.HasCheckConstraint("ck_reconciliation_outcome", CheckSql.In<ReconciliationOutcome>("outcome")));
        builder.Property(x => x.ResolvedBy)
            .HasConversion<SnakeCaseEnumConverter<ResolvedBy>>()
            .HasComment("Who picked the knowledge for an ambiguous name");
        builder.ToTable(t => t.HasCheckConstraint("ck_reconciliation_resolved_by", CheckSql.In<ResolvedBy>("resolved_by")));
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasIndex(x => x.GenerationId);
        // Finds the ambiguous names still waiting for a choice without scanning the table.
        builder.HasIndex(x => x.Id).HasFilter("knowledge_id IS NULL");
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
    }
}
