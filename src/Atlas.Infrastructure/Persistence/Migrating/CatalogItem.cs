namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>One object of schema atlas as the catalog describes it: a table, column, constraint, index, view or function.</summary>
/// <param name="Kind">table, column, constraint, index, view or function.</param>
/// <param name="Table">The table the object belongs to; empty for a function.</param>
/// <param name="Name">The name in the catalog; may differ between databases for the same object.</param>
/// <param name="Definition">Everything except the name, so that the same object under another name has the same key.</param>
internal sealed record CatalogItem(string Kind, string Table, string Name, string Definition)
{
    /// <summary>Identity of the object without its name: two objects with the same key are the same object under different names.</summary>
    public string Key => $"{Kind} {Table} {Definition}";

    /// <summary>One line for the report: kind, table, name and definition.</summary>
    public override string ToString() => $"{Kind} {Table}.{Name}: {Definition}";
}
