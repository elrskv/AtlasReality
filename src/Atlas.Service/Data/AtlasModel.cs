using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;

namespace Atlas.Service.Data;

/// <summary>What both contexts share: the author's layer and the conventions of the schema.</summary>
internal static class AtlasModel
{
    public static void ConfigureConventions(ModelConfigurationBuilder builder) =>
        // Indexes are declared explicitly, as in the schema; EF Core would add one to every foreign key.
        builder.Conventions.Remove<ForeignKeyIndexConvention>();

    public static void ApplyAuthorsLayer(ModelBuilder builder)
    {
        builder.HasDefaultSchema("atlas");
        builder.ApplyConfigurationsFromAssembly(typeof(AtlasModel).Assembly,
            t => t.Namespace == typeof(Configurations.Atlas.KnowledgeConfiguration).Namespace);

        // Nothing in the author's layer is deleted (database standard, section 4): no cascades.
        foreach (var key in builder.Model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()))
            key.DeleteBehavior = DeleteBehavior.NoAction;
    }
}
