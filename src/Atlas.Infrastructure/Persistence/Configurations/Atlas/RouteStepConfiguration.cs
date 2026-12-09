using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

internal sealed class RouteStepConfiguration : IEntityTypeConfiguration<RouteStep>
{
    public void Configure(EntityTypeBuilder<RouteStep> builder)
    {
        builder.ToTable("route_step", "atlas", t => t.HasComment("A step of the route that answers a question. No knowledge until an ambiguous name is resolved"));
        builder.HasKey(x => new { x.QuestionId, x.Position });
        builder.Property(x => x.Why).HasComment("One sentence: why this step is in the route");
        builder.HasIndex(x => x.KnowledgeId);
        builder.HasOne(x => x.Question).WithMany().HasForeignKey(x => x.QuestionId);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne(x => x.Reconciliation).WithMany().HasForeignKey(x => x.ReconciliationId);
    }
}
