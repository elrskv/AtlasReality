using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Atlas.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
/// <summary>
/// A knowledge is visited once: <c>ix_visit_knowledge_id</c> becomes unique (spec B001 1.3, clarification 11). Refuses, and
/// changes nothing, if some knowledge already has two visits: which row stays is the author's decision.
/// </summary>
public partial class UniqueVisit : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Written by hand: stop before touching anything if the new unique index could not be built.
        migrationBuilder.Sql("""
            DO $$
            DECLARE duplicates text;
            BEGIN
                SELECT string_agg(knowledge_id || ' (' || n || ' rows)', ', ' ORDER BY knowledge_id) INTO duplicates
                FROM (SELECT knowledge_id, count(*) AS n FROM atlas.visit GROUP BY knowledge_id HAVING count(*) > 1) d;
                IF duplicates IS NOT NULL THEN
                    RAISE EXCEPTION 'atlas.visit has several visits of one knowledge, nothing was changed: %', duplicates;
                END IF;
            END
            $$;
            """);

        migrationBuilder.DropIndex(
            name: "ix_visit_knowledge_id",
            schema: "atlas",
            table: "visit");

        migrationBuilder.CreateIndex(
            name: "ix_visit_knowledge_id",
            schema: "atlas",
            table: "visit",
            column: "knowledge_id",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_visit_knowledge_id",
            schema: "atlas",
            table: "visit");

        migrationBuilder.CreateIndex(
            name: "ix_visit_knowledge_id",
            schema: "atlas",
            table: "visit",
            column: "knowledge_id");
    }
}
