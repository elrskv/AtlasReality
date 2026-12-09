using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>Maps <c>Link</c> to <c>atlas.link</c> exactly as the baseline migration made it (spec B001, T15; database standard).</summary>
internal sealed class LinkConfiguration : IEntityTypeConfiguration<Link>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.link</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<Link> builder)
    {
        builder.ToTable("link", "atlas", t => t.HasComment("Link between two knowledge rows that the AI chose or added. Article links " +
            "nobody chose live in draft.candidate"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Origin)
            .HasConversion<SnakeCaseEnumConverter<LinkOrigin>>()
            .HasComment("article - the AI picked it from the article links; ai - the AI added it, the article has no such link; both - " +
                "the AI named it on its own and the article has it too");
        builder.ToTable(t => t.HasCheckConstraint("ck_link_origin", CheckSql.In<LinkOrigin>("origin")));
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.Property(x => x.RetiredAt)
            .HasComment("The link was withdrawn by a later generation. Never deleted: the trail may point to it");
        // Unique among live links only: a withdrawn link (retired_at) may be proposed again later.
        builder.HasIndex(x => new { x.FromId, x.ToId, x.KindId }).IsUnique().HasFilter("retired_at IS NULL");
        builder.HasIndex(x => x.ToId);
        builder.ToTable(t => t.HasCheckConstraint("ck_link_not_to_itself", "from_id <> to_id"));
        builder.HasOne(x => x.From).WithMany().HasForeignKey(x => x.FromId);
        builder.HasOne(x => x.To).WithMany().HasForeignKey(x => x.ToId);
        builder.HasOne(x => x.Kind).WithMany().HasForeignKey(x => x.KindId);
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
    }
}
