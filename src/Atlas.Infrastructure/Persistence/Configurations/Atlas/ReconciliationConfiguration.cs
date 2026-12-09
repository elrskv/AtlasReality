using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class ReconciliationConfiguration : IEntityTypeConfiguration<Reconciliation>
{
    public void Configure(EntityTypeBuilder<Reconciliation> builder)
    {
        builder.ToTable("reconciliation", "atlas", t => t.HasComment("Reconciliation: every knowledge the AI named in generated text - how it was named and what it resolved to"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Context).HasConversion<SnakeCaseEnumConverter<ReconciliationContext>>();
        builder.ToTable(t => t.HasCheckConstraint("ck_reconciliation_context", CheckSql.In<ReconciliationContext>("context")));
        builder.Property(x => x.Said).HasComment("The name exactly as the AI wrote it");
        builder.Property(x => x.Outcome).HasConversion<SnakeCaseEnumConverter<ReconciliationOutcome>>().HasComment("found - exists under this name; synonym - exists under another name; ambiguous - several match, waiting for a choice; created - not found, a new knowledge was created");
        builder.ToTable(t => t.HasCheckConstraint("ck_reconciliation_outcome", CheckSql.In<ReconciliationOutcome>("outcome")));
        builder.Property(x => x.ResolvedBy).HasConversion<SnakeCaseEnumConverter<ResolvedBy>>().HasComment("Who picked the knowledge for an ambiguous name");
        builder.ToTable(t => t.HasCheckConstraint("ck_reconciliation_resolved_by", CheckSql.In<ResolvedBy>("resolved_by")));
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasIndex(x => x.GenerationId);
        builder.HasIndex(x => x.Id).HasFilter("knowledge_id IS NULL");
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
    }
}
