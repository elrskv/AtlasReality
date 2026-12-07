-- Probe 010: one-off code that puts the results of probes 007 and 009 into the author's layer.
-- Not part of the proposal: in the product the application code does this. Lives in its own schema, probe.

\encoding UTF8
drop schema if exists probe cascade;
create schema probe;
comment on schema probe is 'One-off code of probe 010. Not part of the product schema';

-- Reconciles one name: finds the knowledge, creates a new one if needed, writes the reconciliation row.
create function probe.reconcile(p_generation integer, p_context text, p_said text) returns integer
language plpgsql as $$
declare
    n       text := atlas.norm(p_said);
    ids     integer[];
    exact   integer[];
    any_hit boolean;
    kid     integer;
    outc    text;
    rid     integer;
begin
    -- disambiguation pages (record_kind = 1) do not count as knowledge; everything else does
    select array_agg(distinct l.knowledge_id) filter (where coalesce(a.record_kind, 0) <> 1),
           array_agg(distinct l.knowledge_id) filter (where coalesce(a.record_kind, 0) <> 1 and atlas.norm(k.title) = n),
           count(*) > 0
      into ids, exact, any_hit
    from atlas.name_lookup l
    join atlas.knowledge k on k.id = l.knowledge_id
    left join draft.article a on a.knowledge_id = l.knowledge_id
    where l.norm = n;

    if cardinality(exact) = 1 then
        kid := exact[1]; outc := 'found';
    elsif cardinality(ids) = 1 then
        kid := ids[1]; outc := 'synonym';
    elsif any_hit then
        outc := 'ambiguous';
    else
        insert into atlas.knowledge (title, origin) values (p_said, 'ai') returning id into kid;
        insert into atlas.name (knowledge_id, name, norm, source) values (kid, p_said, n, 'ai');
        outc := 'created';
    end if;
    insert into atlas.reconciliation (generation_id, context, said, outcome, knowledge_id)
    values (p_generation, p_context, p_said, outc, kid) returning id into rid;
    return rid;
end $$;

-- Entering a knowledge: description, mentions, links with kind and claim.
create function probe.load_card(j jsonb) returns integer
language plpgsql as $$
declare
    kid  integer;
    gid  integer;
    r    jsonb;
    rid  integer;
    tid  integer;
    fid  smallint;
    lkid integer;
    lid  integer;
    orig text;
begin
    select k.id into strict kid
    from atlas.knowledge k join draft.article a on a.knowledge_id = k.id
    where k.title = j->>'title' and a.record_kind = 0;
    insert into atlas.generation (purpose, model, prompt_version, knowledge_id, raw_output)
    values ('card', j->>'model', j->>'prompt', kid, j) returning id into gid;
    update atlas.description set is_current = false where knowledge_id = kid and is_current;
    insert into atlas.description (knowledge_id, generation_id, body) values (kid, gid, j->>'description');
    for r in select * from jsonb_array_elements(j->'mentions') loop
        perform probe.reconcile(gid, 'description', r->>'to');
    end loop;
    for r in select * from jsonb_array_elements(j->'links') loop
        rid := probe.reconcile(gid, 'link', r->>'to');
        select knowledge_id into tid from atlas.reconciliation where id = rid;
        continue when tid is null or tid = kid;
        select id into strict fid from atlas.link_family where label = r->>'family';
        insert into atlas.link_kind (family_id, label) values (fid, r->>'kind') on conflict (family_id, label) do nothing;
        select id into strict lkid from atlas.link_kind where family_id = fid and label = r->>'kind';
        orig := case when not exists (select 1 from draft.candidate where from_id = kid and to_id = tid) then 'ai'
                     when r->>'mark' = 'список' then 'article' else 'both' end;
        lid := null;
        insert into atlas.link (from_id, to_id, kind_id, origin, generation_id) values (kid, tid, lkid, orig, gid)
        on conflict (from_id, to_id, kind_id) where retired_at is null do nothing
        returning id into lid;
        if lid is not null then
            insert into atlas.claim (link_id, body, generation_id) values (lid, r->>'claim', gid);
        end if;
    end loop;
    return gid;
end $$;

-- Question: answer and route. walk = true - the author 'walked' the route, the trail is written.
create function probe.load_route(j jsonb) returns integer
language plpgsql as $$
declare
    gid  integer;
    qid  integer;
    r    jsonb;
    pos  integer;
    rid  integer;
    kid  integer;
    prev integer;
begin
    insert into atlas.generation (purpose, model, prompt_version, raw_output)
    values ('route', j->>'model', j->>'prompt', j) returning id into gid;
    insert into atlas.question (body, answer, generation_id, asked_at)
    values (j->>'q', j->>'answer', gid, now()) returning id into qid;
    for r, pos in select * from jsonb_array_elements(j->'steps') with ordinality loop
        rid := probe.reconcile(gid, 'route', r->>'name');
        select knowledge_id into kid from atlas.reconciliation where id = rid;
        insert into atlas.route_step (question_id, position, knowledge_id, reconciliation_id, why)
        values (qid, pos, kid, rid, r->>'why');
        if (j->>'walk')::boolean and kid is not null then
            insert into atlas.visit (knowledge_id, from_knowledge_id, question_id) values (kid, prev, qid);
            prev := kid;
        end if;
    end loop;
    return qid;
end $$;
