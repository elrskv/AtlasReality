using Atlas.Infrastructure.Persistence.Migrating;

namespace Atlas.Tests.Data.Migrating;

public sealed class SchemaAdoptionTests
{
    private static readonly CatalogItem[] Expected =
    [
        new("constraint", "link", "pk_link", "p PRIMARY KEY (id)"),
        new("index", "link", "ix_link_to_id", "CREATE INDEX ON atlas.link USING btree (to_id)"),
        new("constraint", "link", "ck_link_not_to_itself", "c CHECK ((from_id <> to_id))"),
    ];

    [Fact]
    public void Objects_with_the_same_definition_get_the_standard_names()
    {
        CatalogItem[] actual =
        [
            new("constraint", "link", "link_pkey", "p PRIMARY KEY (id)"),
            new("index", "link", "link_to", "CREATE INDEX ON atlas.link USING btree (to_id)"),
            new("constraint", "link", "ck_link_not_to_itself", "c CHECK ((from_id <> to_id))"),
        ];

        Assert.Equal(
            [
                """ALTER TABLE atlas."link" RENAME CONSTRAINT "link_pkey" TO "pk_link";""",
                """ALTER INDEX atlas."link_to" RENAME TO "ix_link_to_id";""",
            ],
            SchemaAdoption.Renames(actual, Expected));
    }

    [Fact]
    public void An_object_with_another_definition_is_not_renamed_and_stays_a_difference()
    {
        CatalogItem[] actual = [new("constraint", "link", "link_check", "c CHECK ((from_id < to_id))")];

        Assert.Empty(SchemaAdoption.Renames(actual, Expected));
        Assert.Contains(SchemaCatalog.Differences(actual, Expected), line => line.Contains("link_check", StringComparison.Ordinal));
    }
}
