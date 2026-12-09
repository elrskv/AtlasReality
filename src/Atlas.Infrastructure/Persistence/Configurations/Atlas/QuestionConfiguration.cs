using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>Question</c> to <c>atlas.question</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class QuestionConfiguration : IEntityTypeConfiguration<Question>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.question</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<Question> builder)
    {
        builder.ToTable("question", "atlas", t => t.HasComment("The author's question and its short answer. Follow-up questions " +
            "suggested after an answer live here too"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.ParentId).HasComment("The question whose answer suggested this one");
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.Property(x => x.AskedAt).HasComment("When the author asked it. Null - suggested but not asked");
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
        builder.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentId);
    }
}
