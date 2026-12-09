using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace Atlas.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class Baseline : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.EnsureSchema(
            name: "atlas");

        // Name normalization: trimmed, single spaces, lower case, ё as е. Every norm column is atlas.norm(name).
        migrationBuilder.Sql("""
            CREATE FUNCTION atlas.norm(text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                RETURN replace(lower(regexp_replace(btrim($1), '\s+', ' ', 'g')), 'ё', 'е');
            """);

        migrationBuilder.CreateTable(
            name: "draft_load",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                dump_name = table.Column<string>(type: "text", nullable: false),
                loaded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                articles = table.Column<int>(type: "integer", nullable: false),
                names = table.Column<int>(type: "integer", nullable: false),
                candidates = table.Column<int>(type: "integer", nullable: false),
                knowledge_new = table.Column<int>(type: "integer", nullable: false),
                knowledge_gone = table.Column<int>(type: "integer", nullable: false),
                knowledge_back = table.Column<int>(type: "integer", nullable: false),
                renamed = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_draft_load", x => x.id);
            },
            comment: "Log of draft reloads: what arrived and what changed in the knowledge registry");

        migrationBuilder.CreateTable(
            name: "knowledge",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                title = table.Column<string>(type: "text", nullable: false, comment: "Main name. For Wikipedia knowledge it is refreshed on reload"),
                origin = table.Column<string>(type: "text", nullable: false, comment: "Where it came from: wikipedia - an article exists; ai - named by the AI, no article (\"outside the registry\"); author - created by the author"),
                kind = table.Column<string>(type: "text", nullable: true, comment: "Kind of knowledge. Null - not determined (needs Wikidata)"),
                kind_source = table.Column<string>(type: "text", nullable: true, comment: "How the kind was obtained: Wikidata class, rule, or AI"),
                wiki_page_id = table.Column<int>(type: "integer", nullable: true, comment: "Russian Wikipedia page id. The reload matches knowledge by it; null for knowledge outside the registry"),
                wikidata_id = table.Column<int>(type: "integer", nullable: true, comment: "Wikidata id without the Q prefix. Null until page_props is loaded"),
                merged_into_id = table.Column<int>(type: "integer", nullable: true, comment: "This knowledge was found to be the same as another one: everything is redirected there"),
                gone_at = table.Column<DateOnly>(type: "date", nullable: true, comment: "The article disappeared from the dump on this date. The knowledge and everything created about it stay"),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_knowledge", x => x.id);
                table.CheckConstraint("ck_knowledge_kind", "kind IN ('person', 'place', 'work', 'organization', 'event', 'natural_object', 'artifact', 'concept', 'overview')");
                table.CheckConstraint("ck_knowledge_kind_source", "kind_source IN ('wikidata', 'rule', 'ai')");
                table.CheckConstraint("ck_knowledge_kind_with_source", "(kind IS NULL) = (kind_source IS NULL)");
                table.CheckConstraint("ck_knowledge_origin", "origin IN ('wikipedia', 'ai', 'author')");
                table.ForeignKey(
                    name: "fk_knowledge_knowledge_merged_into_id",
                    column: x => x.merged_into_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
            },
            comment: "Knowledge: one row per thing that can be named. The id is issued once and never changes on a draft reload");

        migrationBuilder.CreateTable(
            name: "link_family",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<short>(type: "smallint", nullable: false),
                code = table.Column<string>(type: "text", nullable: false),
                label = table.Column<string>(type: "text", nullable: false, comment: "Label shown to the reader, in the language of the atlas content"),
                position = table.Column<short>(type: "smallint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_link_family", x => x.id);
                table.UniqueConstraint("ak_link_family_code", x => x.code);
                table.UniqueConstraint("ak_link_family_label", x => x.label);
            },
            comment: "Link family - the first layer of a link. The rows are data, not structure: the list can change without touching the schema");

        migrationBuilder.CreateTable(
            name: "generation",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                purpose = table.Column<string>(type: "text", nullable: false, comment: "card - description and links of a knowledge; verify - second verification pass; route - answer and route for a question"),
                model = table.Column<string>(type: "text", nullable: false),
                prompt_version = table.Column<string>(type: "text", nullable: true),
                knowledge_id = table.Column<int>(type: "integer", nullable: true),
                started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                duration_ms = table.Column<int>(type: "integer", nullable: true),
                raw_output = table.Column<string>(type: "jsonb", nullable: true, comment: "The AI response as received, kept for debugging")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_generation", x => x.id);
                table.CheckConstraint("ck_generation_purpose", "purpose IN ('card', 'verify', 'route')");
                table.ForeignKey(
                    name: "fk_generation_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
            },
            comment: "One AI call. Everything produced by it points here: description, links, claims, reconciliation, answer to a question");

        migrationBuilder.CreateTable(
            name: "name",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                knowledge_id = table.Column<int>(type: "integer", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                norm = table.Column<string>(type: "text", nullable: false, comment: "atlas.norm(name)"),
                source = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_name", x => x.id);
                table.UniqueConstraint("ak_name_knowledge_id_norm", x => new { x.knowledge_id, x.norm });
                table.CheckConstraint("ck_name_source", "source IN ('ai', 'author')");
                table.ForeignKey(
                    name: "fk_name_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
            },
            comment: "Names that Wikipedia does not have: names of knowledge outside the registry, variants from the AI and the author. Wikipedia names live in draft.name");

        migrationBuilder.CreateTable(
            name: "link_kind",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                family_id = table.Column<short>(type: "smallint", nullable: false),
                label = table.Column<string>(type: "text", nullable: false),
                reverse_label = table.Column<string>(type: "text", nullable: true, comment: "Label when the link is seen from its other end"),
                same_as_id = table.Column<int>(type: "integer", nullable: true, comment: "This wording was folded into another one: links are not rewritten, the other label is shown"),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_link_kind", x => x.id);
                table.UniqueConstraint("ak_link_kind_family_id_label", x => new { x.family_id, x.label });
                table.ForeignKey(
                    name: "fk_link_kind_link_family_family_id",
                    column: x => x.family_id,
                    principalSchema: "atlas",
                    principalTable: "link_family",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_link_kind_link_kind_same_as_id",
                    column: x => x.same_as_id,
                    principalSchema: "atlas",
                    principalTable: "link_kind",
                    principalColumn: "id");
            },
            comment: "Link kind - the second layer. A growing dictionary: every new wording from the AI is added here");

        migrationBuilder.CreateTable(
            name: "description",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                knowledge_id = table.Column<int>(type: "integer", nullable: false),
                generation_id = table.Column<int>(type: "integer", nullable: false),
                body = table.Column<string>(type: "text", nullable: false),
                verification = table.Column<string>(type: "text", nullable: false, defaultValue: "ai_created", comment: "Verification step: created by AI, re-checked by AI, has a source, verified by a human"),
                is_current = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_description", x => x.id);
                table.CheckConstraint("ck_description_verification", "verification IN ('ai_created', 'ai_verified', 'has_source', 'human_verified')");
                table.ForeignKey(
                    name: "fk_description_generation_generation_id",
                    column: x => x.generation_id,
                    principalSchema: "atlas",
                    principalTable: "generation",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_description_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
            },
            comment: "Description of a knowledge written by the AI. Old versions are kept: one is current, the rest stay");

        migrationBuilder.CreateTable(
            name: "question",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                body = table.Column<string>(type: "text", nullable: false),
                answer = table.Column<string>(type: "text", nullable: true),
                generation_id = table.Column<int>(type: "integer", nullable: true),
                parent_id = table.Column<int>(type: "integer", nullable: true, comment: "The question whose answer suggested this one"),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                asked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true, comment: "When the author asked it. Null - suggested but not asked")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_question", x => x.id);
                table.ForeignKey(
                    name: "fk_question_generation_generation_id",
                    column: x => x.generation_id,
                    principalSchema: "atlas",
                    principalTable: "generation",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_question_question_parent_id",
                    column: x => x.parent_id,
                    principalSchema: "atlas",
                    principalTable: "question",
                    principalColumn: "id");
            },
            comment: "The author's question and its short answer. Follow-up questions suggested after an answer live here too");

        migrationBuilder.CreateTable(
            name: "reconciliation",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                generation_id = table.Column<int>(type: "integer", nullable: false),
                context = table.Column<string>(type: "text", nullable: false),
                said = table.Column<string>(type: "text", nullable: false, comment: "The name exactly as the AI wrote it"),
                outcome = table.Column<string>(type: "text", nullable: false, comment: "found - exists under this name; synonym - exists under another name; ambiguous - several match, waiting for a choice; created - not found, a new knowledge was created"),
                knowledge_id = table.Column<int>(type: "integer", nullable: true),
                resolved_by = table.Column<string>(type: "text", nullable: true, comment: "Who picked the knowledge for an ambiguous name"),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_reconciliation", x => x.id);
                table.CheckConstraint("ck_reconciliation_context", "context IN ('description', 'link', 'route')");
                table.CheckConstraint("ck_reconciliation_outcome", "outcome IN ('found', 'synonym', 'ambiguous', 'created')");
                table.CheckConstraint("ck_reconciliation_resolved_by", "resolved_by IN ('ai', 'author')");
                table.ForeignKey(
                    name: "fk_reconciliation_generation_generation_id",
                    column: x => x.generation_id,
                    principalSchema: "atlas",
                    principalTable: "generation",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_reconciliation_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
            },
            comment: "Reconciliation: every knowledge the AI named in generated text - how it was named and what it resolved to");

        migrationBuilder.CreateTable(
            name: "link",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                from_id = table.Column<int>(type: "integer", nullable: false),
                to_id = table.Column<int>(type: "integer", nullable: false),
                kind_id = table.Column<int>(type: "integer", nullable: false),
                origin = table.Column<string>(type: "text", nullable: false, comment: "article - the AI picked it from the article links; ai - the AI added it, the article has no such link; both - the AI named it on its own and the article has it too"),
                generation_id = table.Column<int>(type: "integer", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                retired_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true, comment: "The link was withdrawn by a later generation. Never deleted: the trail may point to it")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_link", x => x.id);
                table.CheckConstraint("ck_link_not_to_itself", "from_id <> to_id");
                table.CheckConstraint("ck_link_origin", "origin IN ('article', 'ai', 'both')");
                table.ForeignKey(
                    name: "fk_link_generation_generation_id",
                    column: x => x.generation_id,
                    principalSchema: "atlas",
                    principalTable: "generation",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_link_knowledge_from_id",
                    column: x => x.from_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_link_knowledge_to_id",
                    column: x => x.to_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_link_link_kind_kind_id",
                    column: x => x.kind_id,
                    principalSchema: "atlas",
                    principalTable: "link_kind",
                    principalColumn: "id");
            },
            comment: "Link between two knowledge rows that the AI chose or added. Article links nobody chose live in draft.candidate");

        migrationBuilder.CreateTable(
            name: "route_step",
            schema: "atlas",
            columns: table => new
            {
                question_id = table.Column<int>(type: "integer", nullable: false),
                position = table.Column<short>(type: "smallint", nullable: false),
                knowledge_id = table.Column<int>(type: "integer", nullable: true),
                reconciliation_id = table.Column<int>(type: "integer", nullable: false),
                why = table.Column<string>(type: "text", nullable: true, comment: "One sentence: why this step is in the route")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_route_step", x => new { x.question_id, x.position });
                table.ForeignKey(
                    name: "fk_route_step_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_route_step_question_question_id",
                    column: x => x.question_id,
                    principalSchema: "atlas",
                    principalTable: "question",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_route_step_reconciliation_reconciliation_id",
                    column: x => x.reconciliation_id,
                    principalSchema: "atlas",
                    principalTable: "reconciliation",
                    principalColumn: "id");
            },
            comment: "A step of the route that answers a question. No knowledge until an ambiguous name is resolved");

        migrationBuilder.CreateTable(
            name: "claim",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                link_id = table.Column<int>(type: "integer", nullable: true),
                knowledge_id = table.Column<int>(type: "integer", nullable: true),
                body = table.Column<string>(type: "text", nullable: false),
                epistemic_status = table.Column<string>(type: "text", nullable: true, comment: "Established, theory, hypothesis, interpretation. Null - the AI did not say"),
                verification = table.Column<string>(type: "text", nullable: false, defaultValue: "ai_created"),
                generation_id = table.Column<int>(type: "integer", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_claim", x => x.id);
                table.CheckConstraint("ck_claim_epistemic_status", "epistemic_status IN ('established', 'theory', 'hypothesis', 'interpretation')");
                table.CheckConstraint("ck_claim_one_subject", "num_nonnulls(link_id, knowledge_id) = 1");
                table.CheckConstraint("ck_claim_verification", "verification IN ('ai_created', 'ai_verified', 'has_source', 'human_verified')");
                table.ForeignKey(
                    name: "fk_claim_generation_generation_id",
                    column: x => x.generation_id,
                    principalSchema: "atlas",
                    principalTable: "generation",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_claim_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_claim_link_link_id",
                    column: x => x.link_id,
                    principalSchema: "atlas",
                    principalTable: "link",
                    principalColumn: "id");
            },
            comment: "Claim - the third layer of a link: one sentence about a link or about a knowledge itself");

        migrationBuilder.CreateTable(
            name: "visit",
            schema: "atlas",
            columns: table => new
            {
                id = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                knowledge_id = table.Column<int>(type: "integer", nullable: false),
                visited_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                from_knowledge_id = table.Column<int>(type: "integer", nullable: true),
                via_link_id = table.Column<int>(type: "integer", nullable: true),
                question_id = table.Column<int>(type: "integer", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_visit", x => x.id);
                table.ForeignKey(
                    name: "fk_visit_knowledge_from_knowledge_id",
                    column: x => x.from_knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_visit_knowledge_knowledge_id",
                    column: x => x.knowledge_id,
                    principalSchema: "atlas",
                    principalTable: "knowledge",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_visit_link_via_link_id",
                    column: x => x.via_link_id,
                    principalSchema: "atlas",
                    principalTable: "link",
                    principalColumn: "id");
                table.ForeignKey(
                    name: "fk_visit_question_question_id",
                    column: x => x.question_id,
                    principalSchema: "atlas",
                    principalTable: "question",
                    principalColumn: "id");
            },
            comment: "The author's trail: where they went, when and from where. The sky shows only this");

        migrationBuilder.InsertData(
            schema: "atlas",
            table: "link_family",
            columns: new[] { "id", "code", "label", "position" },
            values: new object[,]
            {
                { (short)1, "structure", "устройство", (short)1 },
                { (short)2, "cause", "причина", (short)2 },
                { (short)3, "explanation", "объяснение", (short)3 },
                { (short)4, "history", "история", (short)4 },
                { (short)5, "application", "применение", (short)5 },
                { (short)6, "kinship_dispute", "родство и спор", (short)6 }
            });

        migrationBuilder.CreateIndex(
            name: "ix_claim_knowledge_id",
            schema: "atlas",
            table: "claim",
            column: "knowledge_id",
            filter: "knowledge_id IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "ix_claim_link_id",
            schema: "atlas",
            table: "claim",
            column: "link_id",
            filter: "link_id IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "ix_description_knowledge_id",
            schema: "atlas",
            table: "description",
            column: "knowledge_id",
            unique: true,
            filter: "is_current");

        migrationBuilder.CreateIndex(
            name: "ix_knowledge_wiki_page_id",
            schema: "atlas",
            table: "knowledge",
            column: "wiki_page_id",
            unique: true,
            filter: "wiki_page_id IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "ix_link_from_id_to_id_kind_id",
            schema: "atlas",
            table: "link",
            columns: new[] { "from_id", "to_id", "kind_id" },
            unique: true,
            filter: "retired_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_link_to_id",
            schema: "atlas",
            table: "link",
            column: "to_id");

        migrationBuilder.CreateIndex(
            name: "ix_name_norm",
            schema: "atlas",
            table: "name",
            column: "norm");

        migrationBuilder.CreateIndex(
            name: "ix_reconciliation_generation_id",
            schema: "atlas",
            table: "reconciliation",
            column: "generation_id");

        migrationBuilder.CreateIndex(
            name: "ix_reconciliation_id",
            schema: "atlas",
            table: "reconciliation",
            column: "id",
            filter: "knowledge_id IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_route_step_knowledge_id",
            schema: "atlas",
            table: "route_step",
            column: "knowledge_id");

        migrationBuilder.CreateIndex(
            name: "ix_visit_knowledge_id",
            schema: "atlas",
            table: "visit",
            column: "knowledge_id");

        migrationBuilder.CreateIndex(
            name: "ix_visit_visited_at",
            schema: "atlas",
            table: "visit",
            column: "visited_at");

        // Every name of a knowledge, from the draft and from the author's layer. Needs draft.name (loading scripts).
        migrationBuilder.Sql("""
            CREATE VIEW atlas.name_lookup AS
                SELECT norm, knowledge_id, name, 'draft'::text AS layer FROM draft.name
                UNION ALL
                SELECT norm, knowledge_id, name, 'atlas'::text AS layer FROM atlas.name;
            COMMENT ON VIEW atlas.name_lookup IS 'All names of both layers - reconciliation searches here';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DROP VIEW atlas.name_lookup;");

        migrationBuilder.DropTable(
            name: "claim",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "description",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "draft_load",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "name",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "route_step",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "visit",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "reconciliation",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "link",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "question",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "link_kind",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "generation",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "link_family",
            schema: "atlas");

        migrationBuilder.DropTable(
            name: "knowledge",
            schema: "atlas");

        migrationBuilder.Sql("DROP FUNCTION atlas.norm(text);");
    }
}
