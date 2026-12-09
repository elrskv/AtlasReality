using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;

namespace Atlas.Infrastructure.Persistence;

/// <summary>What both contexts share: the author's layer and the conventions of the schema.</summary>
internal static class AtlasModel
{
    /// <summary>Conventions of both contexts.</summary>
    /// <param name="builder">The convention builder of the context.</param>
    public static void ConfigureConventions(ModelConfigurationBuilder builder) =>
        // Indexes are declared explicitly, as in the schema; EF Core would add one to every foreign key.
        builder.Conventions.Remove<ForeignKeyIndexConvention>();

    /// <summary>Maps the schema <c>atlas</c>: configurations of the layer and the naming and delete rules of its foreign keys.</summary>
    /// <param name="builder">The model builder of the context.</param>
    public static void ApplyAuthorsLayer(ModelBuilder builder)
    {
        // Only the configurations of the Atlas namespace; the Draft ones are added by the read context alone.
        builder.HasDefaultSchema("atlas");
        builder.ApplyConfigurationsFromAssembly(typeof(AtlasModel).Assembly,
            t => t.Namespace == typeof(Configurations.Atlas.KnowledgeConfiguration).Namespace);

        foreach (IMutableForeignKey? key in builder.Model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()))
        {
            // Nothing in the author's layer is deleted (database standard, section 4): no cascades.
            key.DeleteBehavior = DeleteBehavior.NoAction;
            // fk_<table>_<principal table>_<columns> (database standard, section 2). Set here: by convention the
            // principal's part of the name comes from the DbSet (generations), not from the table.
            string columns = string.Join("_", key.Properties.Select(p => p.GetColumnName()));
            key.SetConstraintName($"fk_{key.DeclaringEntityType.GetTableName()}_{key.PrincipalEntityType.GetTableName()}_{columns}");
        }
    }
}
