using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class KnowledgeConfiguration : IEntityTypeConfiguration<Knowledge>
{
    public void Configure(EntityTypeBuilder<Knowledge> builder)
    {
        builder.ToTable("knowledge", "atlas", t => t.HasComment("Knowledge: one row per thing that can be named. The id is issued once and never changes on a draft reload"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Title).HasComment("Main name. For Wikipedia knowledge it is refreshed on reload");
        builder.Property(x => x.Origin).HasConversion<SnakeCaseEnumConverter<KnowledgeOrigin>>().HasComment("Where it came from: wikipedia - an article exists; ai - named by the AI, no article (\"outside the registry\"); author - created by the author");
        builder.ToTable(t => t.HasCheckConstraint("ck_knowledge_origin", CheckSql.In<KnowledgeOrigin>("origin")));
        builder.Property(x => x.Kind).HasConversion<SnakeCaseEnumConverter<KnowledgeKind>>().HasComment("Kind of knowledge. Null - not determined (needs Wikidata)");
        builder.ToTable(t => t.HasCheckConstraint("ck_knowledge_kind", CheckSql.In<KnowledgeKind>("kind")));
        builder.Property(x => x.KindSource).HasConversion<SnakeCaseEnumConverter<KindSource>>().HasComment("How the kind was obtained: Wikidata class, rule, or AI");
        builder.ToTable(t => t.HasCheckConstraint("ck_knowledge_kind_source", CheckSql.In<KindSource>("kind_source")));
        builder.Property(x => x.WikiPageId).HasComment("Russian Wikipedia page id. The reload matches knowledge by it; null for knowledge outside the registry");
        builder.Property(x => x.WikidataId).HasComment("Wikidata id without the Q prefix. Null until page_props is loaded");
        builder.Property(x => x.MergedIntoId).HasComment("This knowledge was found to be the same as another one: everything is redirected there");
        builder.Property(x => x.GoneAt).HasComment("The article disappeared from the dump on this date. The knowledge and everything created about it stay");
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasIndex(x => x.WikiPageId).IsUnique().HasFilter("wiki_page_id IS NOT NULL");
        builder.ToTable(t => t.HasCheckConstraint("ck_knowledge_kind_with_source", "(kind IS NULL) = (kind_source IS NULL)"));
        builder.HasOne(x => x.MergedInto).WithMany().HasForeignKey(x => x.MergedIntoId);
    }
}
