using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>RouteStep</c> to <c>atlas.route_step</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class RouteStepConfiguration : IEntityTypeConfiguration<RouteStep>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.route_step</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<RouteStep> builder)
    {
        builder.ToTable("route_step", "atlas", t => t.HasComment("A step of the route that answers a question. No knowledge until an " +
            "ambiguous name is resolved"));
        // The key is the place in the route: a question has steps 1, 2, 3...
        builder.HasKey(x => new { x.QuestionId, x.Position });
        builder.Property(x => x.Why).HasComment("One sentence: why this step is in the route");
        builder.HasIndex(x => x.KnowledgeId);
        builder.HasOne(x => x.Question).WithMany().HasForeignKey(x => x.QuestionId);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne(x => x.Reconciliation).WithMany().HasForeignKey(x => x.ReconciliationId);
    }
}
