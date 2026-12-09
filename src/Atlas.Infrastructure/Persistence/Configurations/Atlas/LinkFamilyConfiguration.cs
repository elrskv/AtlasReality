using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

internal sealed class LinkFamilyConfiguration : IEntityTypeConfiguration<LinkFamily>
{
    public void Configure(EntityTypeBuilder<LinkFamily> builder)
    {
        builder.ToTable("link_family", "atlas", t => t.HasComment("Link family - the first layer of a link. The rows are data, not structure: the list can change without touching the schema"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Label).HasComment("Label shown to the reader, in the language of the atlas content");
        builder.HasAlternateKey(x => x.Code);
        builder.HasAlternateKey(x => x.Label);
        builder.HasData(
            new LinkFamily { Id = 1, Code = "structure", Label = "устройство", Position = 1 },
            new LinkFamily { Id = 2, Code = "cause", Label = "причина", Position = 2 },
            new LinkFamily { Id = 3, Code = "explanation", Label = "объяснение", Position = 3 },
            new LinkFamily { Id = 4, Code = "history", Label = "история", Position = 4 },
            new LinkFamily { Id = 5, Code = "application", Label = "применение", Position = 5 },
            new LinkFamily { Id = 6, Code = "kinship_dispute", Label = "родство и спор", Position = 6 });
    }
}
