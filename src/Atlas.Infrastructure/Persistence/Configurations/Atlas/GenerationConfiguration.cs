using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class GenerationConfiguration : IEntityTypeConfiguration<Generation>
{
    public void Configure(EntityTypeBuilder<Generation> builder)
    {
        builder.ToTable("generation", "atlas", t => t.HasComment("One AI call. Everything produced by it points here: description, links, claims, reconciliation, answer to a question"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Purpose).HasConversion<SnakeCaseEnumConverter<GenerationPurpose>>().HasComment("card - description and links of a knowledge; verify - second verification pass; route - answer and route for a question");
        builder.ToTable(t => t.HasCheckConstraint("ck_generation_purpose", CheckSql.In<GenerationPurpose>("purpose")));
        builder.Property(x => x.StartedAt).HasDefaultValueSql("now()");
        builder.Property(x => x.RawOutput).HasColumnType("jsonb").HasComment("The AI response as received, kept for debugging");
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
    }
}
