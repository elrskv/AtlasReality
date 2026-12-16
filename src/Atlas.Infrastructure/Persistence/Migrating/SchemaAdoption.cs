namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>
/// Adoption of a schema made before migrations (plan B001, the migrate command, step 2): constraints and indexes get the
/// names of the database standard. An object is renamed when the baseline has an object with the same definition under
/// another name. Rows are not touched.
/// </summary>
internal static class SchemaAdoption
{
    /// <summary>The <c>ALTER ... RENAME</c> statements that bring the names of an old schema to the standard.</summary>
    /// <param name="actual">The catalog of the database being adopted.</param>
    /// <param name="expected">The catalog the baseline migration creates.</param>
    public static IReadOnlyList<string> Renames(IReadOnlyList<CatalogItem> actual, IReadOnlyList<CatalogItem> expected)
    {
        var actualNames = actual.Select(i => (i.Kind, i.Table, i.Name)).ToHashSet();
        var expectedByKey = expected
            .Where(i => i.Kind is "constraint" or "index")
            .GroupBy(i => i.Key)
            // A key shared by several expected objects cannot say which to rename to: left alone, and the comparison reports it.
            .Where(g => g.Count() == 1)
            .ToDictionary(g => g.Key, g => g.Single(), StringComparer.Ordinal);

        var renames = new List<string>();
        foreach (CatalogItem item in actual.Where(i => i.Kind is "constraint" or "index"))
        {
            if (!expectedByKey.TryGetValue(item.Key, out CatalogItem? target) || target.Name == item.Name
                // Never rename onto a name the database already has.
                || actualNames.Contains((target.Kind, target.Table, target.Name)))
            {
                continue;
            }

            renames.Add(item.Kind == "constraint"
                ? $"ALTER TABLE atlas.{Quote(item.Table)} RENAME CONSTRAINT {Quote(item.Name)} TO {Quote(target.Name)};"
                : $"ALTER INDEX atlas.{Quote(item.Name)} RENAME TO {Quote(target.Name)};");
        }
        return renames;
    }

    // Names come from the catalog, not from a user; quoted all the same.
    private static string Quote(string name) => $"\"{name.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";
}
