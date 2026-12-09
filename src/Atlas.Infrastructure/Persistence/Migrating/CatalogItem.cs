namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>One object of schema atlas as the catalog describes it: a table, column, constraint, index, view or function.</summary>
/// <param name="Definition">Everything except the name, so that the same object under another name has the same key.</param>
public sealed record CatalogItem(string Kind, string Table, string Name, string Definition)
{
    public string Key => $"{Kind} {Table} {Definition}";

    public override string ToString() => $"{Kind} {Table}.{Name}: {Definition}";
}
