using Atlas.Service.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class RouteStepConfiguration : IEntityTypeConfiguration<RouteStep>
{
    public void Configure(EntityTypeBuilder<RouteStep> builder)
    {
        builder.ToTable("route_step", "atlas", t => t.HasComment("A step of the route that answers a question. No knowledge until an ambiguous name is resolved"));
        builder.HasKey(x => new { x.QuestionId, x.Position });
        builder.Property(x => x.Why).HasComment("One sentence: why this step is in the route");
        builder.HasIndex(x => x.KnowledgeId);
        builder.HasOne<Question>().WithMany().HasForeignKey(x => x.QuestionId);
        builder.HasOne<Knowledge>().WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne<Reconciliation>().WithMany().HasForeignKey(x => x.ReconciliationId);
    }
}
