-- Run after the TV-controlled flow migration in a transaction, then roll it back.
-- TV-only control, auto timers, the mission score window, phone skips, guards,
-- mission number, role secrecy, finale, auth and permissions.

-- Auto flow: mission -> 30-second score/check window -> discussion.
do $$
declare
  room jsonb; tv_key text; room_code text; test_room_id uuid;
  state jsonb; control jsonb; version integer; total integer;
begin
  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  perform public.game_join(room_code, 'player', 'Dana');
  perform public.game_join(room_code, 'player', 'Eve');
  perform public.game_join(room_code, 'player', 'Frank');
  select id into test_room_id from public.game_rooms where code = room_code;

  state := public.game2_state(room_code, 'tv', null, tv_key);
  version := (state->>'version')::integer;

  -- The TV token alone controls the lobby. No separate host is needed.
  control := public.game2_control(room_code, tv_key, 'set_traitors', '2', 'lobby', version);
  if not (control->>'applied')::boolean then raise exception 'set_traitors failed'; end if;
  if control->>'phase' <> 'lobby' then raise exception 'set_traitors changed the phase'; end if;
  if (control->>'missionNumber')::integer <> 0 then raise exception 'missionNumber did not start at 0'; end if;
  version := (control->>'version')::integer;

  -- An old expected version is a no-op and does not change the stored count.
  control := public.game2_control(room_code, tv_key, 'set_traitors', '3', 'lobby', version - 1);
  if (control->>'applied')::boolean or not (control->>'stale')::boolean then
    raise exception 'stale set_traitors was applied';
  end if;
  if (select traitor_count from public.game_rooms where id = test_room_id) <> 2 then
    raise exception 'stale set_traitors changed the count';
  end if;

  -- Start with the current lobby version. Auto flow starts mission 1.
  control := public.game2_control(room_code, tv_key, 'start_game', null, 'lobby', version);
  if control->>'phase' <> 'mission' then raise exception 'start_game did not start a mission'; end if;
  if (control->>'missionNumber')::integer <> 1 then raise exception 'missionNumber did not start at 1'; end if;
  if not (control->>'autoFlow')::boolean then raise exception 'start_game did not enable auto flow'; end if;
  if (control->>'winner') is not null then raise exception 'a 6-player game ended at start'; end if;

  -- Roles stay secret from the TV and host views.
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if exists (
    select 1 from jsonb_array_elements(state->'players') player where player ? 'role'
  ) then raise exception 'TV state exposed player roles'; end if;
  if state ? 'self' or state ? 'fellowTraitors' or state ? 'nightChoices' then
    raise exception 'TV state exposed a player-only field';
  end if;
  state := public.game2_state(room_code, 'player', 'Alice', null);
  if state->'self'->>'role' not in ('traitor', 'faithful') then
    raise exception 'player state lost the private role';
  end if;
  if not (state->>'canSkipTimer')::boolean then
    raise exception 'player could not skip the mission timer';
  end if;
  select count(*) into total from public.game_players
    where room_id = test_room_id and role = 'traitor';
  if total <> 2 then raise exception 'start_game did not assign the chosen traitor count'; end if;

  -- Mission expiry opens the timed score/check window, not discussion.
  update public.game_rooms set phase_ends_at = now() - interval '1 second'
    where id = test_room_id;
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'mission_complete' then
    raise exception 'expired mission did not open the score window';
  end if;
  if state->>'phaseEndsAt' is null then raise exception 'score window has no timer'; end if;
  if (state->>'missionNumber')::integer <> 1 then raise exception 'missionNumber changed without a new mission'; end if;
  version := (state->>'version')::integer;

  -- Phones cannot skip the score/check window.
  state := public.game2_state(room_code, 'player', 'Alice', null);
  if (state->>'canSkipTimer')::boolean then
    raise exception 'player could skip the score window';
  end if;
  control := public.game2_player_skip(room_code, 'Alice', 'mission_complete', version);
  if (control->>'applied')::boolean or control->>'reason' is null then
    raise exception 'player skipped the score window';
  end if;

  -- A second state request does not advance the future score timer.
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'mission_complete' or (state->>'version')::integer <> version then
    raise exception 'auto advance was not idempotent';
  end if;

  -- The score window expires into discussion.
  update public.game_rooms set phase_ends_at = now() - interval '1 second'
    where id = test_room_id;
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'discussion' then raise exception 'score window did not advance'; end if;
  version := (state->>'version')::integer;

  -- An alive player skips the round-table timer. A duplicate tap is stale.
  state := public.game2_state(room_code, 'player', 'Alice', null);
  if not (state->>'canSkipTimer')::boolean then
    raise exception 'player could not skip the round table';
  end if;
  control := public.game2_player_skip(room_code, 'Alice', 'discussion', version);
  if not (control->>'applied')::boolean or control->>'phase' <> 'vote' then
    raise exception 'player round-table skip failed';
  end if;
  control := public.game2_player_skip(room_code, 'Alice', 'discussion', version);
  if (control->>'applied')::boolean or not (control->>'stale')::boolean then
    raise exception 'duplicate player skip was applied';
  end if;

  -- round is the ballot epoch; missionNumber is separate.
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if (state->>'round')::integer <> 1 then raise exception 'discussion did not open round 1'; end if;
  if (state->>'missionNumber')::integer <> 1 then raise exception 'missionNumber moved with round'; end if;
  state := public.game2_state(room_code, 'player', 'Alice', null);
  if (state->>'canSkipTimer')::boolean then raise exception 'player could skip the vote'; end if;

  -- The TV cannot skip a phase that is waiting for ballots.
  control := public.game2_control(room_code, tv_key, 'skip', null, 'vote',
    (state->>'version')::integer);
  if (control->>'applied')::boolean or control->>'reason' is null then
    raise exception 'TV skipped the vote wait';
  end if;
end $$;

-- Phone mission skip, guarded duplicate, TV score-window advance, then finale.
do $$
declare
  room jsonb; tv_key text; room_code text; test_room_id uuid;
  state jsonb; control jsonb; version integer; mission_version integer;
  traitor_id uuid; traitor_name text; target uuid; voter record;
begin
  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  select id into test_room_id from public.game_rooms where code = room_code;

  state := public.game2_state(room_code, 'tv', null, tv_key);
  version := (state->>'version')::integer;
  control := public.game2_control(room_code, tv_key, 'start_game', '1', 'lobby', version);
  if control->>'phase' <> 'mission' or (control->>'winner') is not null then
    raise exception '3-player start failed';
  end if;
  version := (control->>'version')::integer;
  mission_version := version;

  -- A phone skip ends the mission timer and opens the score window.
  control := public.game2_player_skip(room_code, 'Alice', 'mission', version);
  if not (control->>'applied')::boolean or control->>'phase' <> 'mission_complete' then
    raise exception 'phone mission skip failed';
  end if;
  if control->>'phaseEndsAt' is null then raise exception 'phone mission skip lost the score timer'; end if;
  version := (control->>'version')::integer;

  -- A duplicate with the old mission guard must not skip the score window.
  control := public.game2_player_skip(room_code, 'Alice', 'mission', mission_version);
  if (control->>'applied')::boolean or not (control->>'stale')::boolean then
    raise exception 'duplicate mission skip was applied';
  end if;
  if control->>'phase' <> 'mission_complete' then
    raise exception 'duplicate mission skip also skipped the score window';
  end if;
  if (control->>'version')::integer <> version then
    raise exception 'duplicate mission skip changed state';
  end if;

  -- The TV advances the score window early.
  control := public.game2_control(room_code, tv_key, 'start_discussion', null,
    'mission_complete', version);
  if control->>'phase' <> 'discussion' then raise exception 'TV score advance failed'; end if;
  version := (control->>'version')::integer;
  control := public.game2_control(room_code, tv_key, 'skip', null, 'discussion', version);
  if control->>'phase' <> 'vote' then raise exception 'TV discussion skip failed'; end if;

  select id, name into traitor_id, traitor_name
    from public.game_players
    where room_id = test_room_id and role = 'traitor';

  -- Every living player votes. Two faithful vote for the traitor; the traitor
  -- votes for a faithful, so the traitor is the unique leader.
  for voter in
    select id, name from public.game_players
    where room_id = test_room_id and status = 'alive'
  loop
    if voter.id = traitor_id then
      select id into target from public.game_players
        where room_id = test_room_id and id <> traitor_id and status = 'alive'
        order by joined_at limit 1;
    else
      target := traitor_id;
    end if;
    perform public.game2_vote(room_code, voter.name, target);
  end loop;

  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'banishment' or state->>'selectedPlayer' <> traitor_name then
    raise exception 'traitor banishment did not start';
  end if;
  if state->>'revealedRole' is not null then
    raise exception 'role was revealed before the reveal phase';
  end if;

  -- The banishment timer auto-reveals the role and finds no traitors left.
  update public.game_rooms set phase_ends_at = now() - interval '1 second'
    where id = test_room_id;
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'revealed' or state->>'revealedRole' <> 'traitor' then
    raise exception 'auto reveal failed';
  end if;
  if state->>'winner' <> 'faithful' then raise exception 'no-traitor victory was not seen'; end if;
  if (select status from public.game_players where id = traitor_id) <> 'banished' then
    raise exception 'banished traitor was not marked banished';
  end if;

  -- A late reveal tap by the same player is a successful no-op after the timer.
  version := (state->>'version')::integer;
  perform public.game2_reveal(room_code, traitor_name);
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'revealed' or (state->>'version')::integer <> version then
    raise exception 'repeat reveal changed the room';
  end if;

  -- The reveal timer moves to the terminal finale. The public reveal remains.
  update public.game_rooms set phase_ends_at = now() - interval '1 second'
    where id = test_room_id;
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'finale' or state->>'winner' <> 'faithful' then
    raise exception 'faithful finale did not start';
  end if;
  if state->>'selectedPlayer' <> traitor_name or state->>'revealedRole' <> 'traitor' then
    raise exception 'finale lost the public reveal';
  end if;
  if state->>'phaseEndsAt' is not null then raise exception 'finale kept a timer'; end if;
end $$;

-- Auto defense gives the next defender a fresh minute, not the old deadline.
do $$
declare
  room jsonb; tv_key text; room_code text; test_room_id uuid;
  state jsonb; control jsonb; version integer; first_defender text;
  a uuid; b uuid; c uuid;
begin
  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  select id into test_room_id from public.game_rooms where code = room_code;
  select id into a from public.game_players where room_id = test_room_id and name = 'Alice';
  select id into b from public.game_players where room_id = test_room_id and name = 'Bob';
  select id into c from public.game_players where room_id = test_room_id and name = 'Charlie';

  state := public.game2_state(room_code, 'tv', null, tv_key);
  version := (state->>'version')::integer;
  control := public.game2_control(room_code, tv_key, 'start_game', '1', 'lobby', version);
  version := (control->>'version')::integer;
  control := public.game2_control(room_code, tv_key, 'skip', null, 'mission', version);
  version := (control->>'version')::integer;
  control := public.game2_control(room_code, tv_key, 'start_discussion', null,
    'mission_complete', version);
  version := (control->>'version')::integer;
  control := public.game2_control(room_code, tv_key, 'skip', null, 'discussion', version);
  if control->>'phase' <> 'vote' then raise exception 'auto tie setup did not reach vote'; end if;

  -- A three-way tie: each player votes for the next player.
  perform public.game2_vote(room_code, 'Alice', b);
  perform public.game2_vote(room_code, 'Bob', c);
  perform public.game2_vote(room_code, 'Charlie', a);
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'defense' then raise exception 'auto tie did not start defense'; end if;
  first_defender := state->>'defender';

  update public.game_rooms set phase_ends_at = now() - interval '3 minutes'
    where id = test_room_id;
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'defense' or state->>'defender' = first_defender then
    raise exception 'auto defense did not move to the next defender';
  end if;
  if (state->>'phaseEndsAt')::timestamptz <= (state->>'serverTime')::timestamptz then
    raise exception 'auto defense reused the expired deadline';
  end if;
end $$;

-- A TV session rejoining a legacy room with no traitors does not start night.
do $$
declare
  room jsonb; tv_key text; host_key text; room_code text; test_room_id uuid;
  state jsonb; control jsonb; version integer;
  traitor_id uuid; traitor_name text; target uuid; voter record;
begin
  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  host_key := public.game_join(room_code, 'host')->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  select id into test_room_id from public.game_rooms where code = room_code;

  perform public.game2_command(room_code, host_key, 'assign', '1');
  select id, name into traitor_id, traitor_name
    from public.game_players
    where room_id = test_room_id and role = 'traitor';
  perform public.game2_command(room_code, host_key, 'start_mission');
  perform public.game2_command(room_code, host_key, 'skip_mission');
  perform public.game2_command(room_code, host_key, 'start_discussion');
  update public.game_rooms set phase_ends_at = now() - interval '1 second'
    where id = test_room_id;
  perform public.game2_state(room_code, 'tv', null, tv_key);

  for voter in
    select id, name from public.game_players
    where room_id = test_room_id and status = 'alive'
  loop
    if voter.id = traitor_id then
      select id into target from public.game_players
        where room_id = test_room_id and id <> traitor_id and status = 'alive'
        order by joined_at limit 1;
    else
      target := traitor_id;
    end if;
    perform public.game2_vote(room_code, voter.name, target);
  end loop;

  perform public.game2_reveal(room_code, traitor_name);
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if state->>'phase' <> 'revealed' then raise exception 'legacy reveal failed'; end if;
  version := (state->>'version')::integer;

  control := public.game2_control(room_code, tv_key, 'start_night', null,
    'revealed', version);
  if control->>'phase' <> 'finale' or control->>'winner' <> 'faithful' then
    raise exception 'TV started night with no living traitors';
  end if;
end $$;

-- Start_game rejects too few players and parity.
do $$
declare
  room jsonb; tv_key text; room_code text; state jsonb; version integer;
begin
  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  state := public.game2_state(room_code, 'tv', null, tv_key);
  version := (state->>'version')::integer;
  begin
    perform public.game2_control(room_code, tv_key, 'start_game', '1', 'lobby', version);
    raise exception 'two-player game started';
  exception when others then
    if sqlerrm <> 'Need at least three players' then raise; end if;
  end;

  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  perform public.game_join(room_code, 'player', 'Dana');
  state := public.game2_state(room_code, 'tv', null, tv_key);
  version := (state->>'version')::integer;
  begin
    perform public.game2_control(room_code, tv_key, 'set_traitors', '2', 'lobby', version);
    raise exception 'parity traitor count was stored';
  exception when others then
    if sqlerrm <> 'Choose a minority of traitors and leave at least two faithful' then raise; end if;
  end;
  begin
    perform public.game2_control(room_code, tv_key, 'start_game', '2', 'lobby', version);
    raise exception 'parity game started';
  exception when others then
    if sqlerrm <> 'Choose a minority of traitors and leave at least two faithful' then raise; end if;
  end;
end $$;

-- Credentials are separated and negative permissions hold.
do $$
declare
  room jsonb; tv_key text; host_key text; room_code text;
  state jsonb; version integer; role_name text; private_function record;
begin
  room := public.game_create();
  room_code := room->>'code';
  tv_key := room->>'token';
  host_key := public.game_join(room_code, 'host')->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  state := public.game2_state(room_code, 'tv', null, tv_key);
  version := (state->>'version')::integer;

  -- A null token must not match a missing host token.
  begin
    perform public.game2_control(room_code, null, 'set_traitors', '1', 'lobby', version);
    raise exception 'null token was accepted by the TV RPC';
  exception when others then
    if sqlerrm <> 'TV session not recognized' then raise; end if;
  end;
  begin
    perform public.game2_control(room_code, host_key, 'set_traitors', '1', 'lobby', version);
    raise exception 'host token was accepted by the TV RPC';
  exception when others then
    if sqlerrm <> 'TV session not recognized' then raise; end if;
  end;
  perform public.game2_control(room_code, tv_key, 'set_traitors', '1', 'lobby', version);

  -- The legacy host RPC keeps the host credential and rejects the TV token.
  begin
    perform public.game2_command(room_code, tv_key, 'assign', '1');
    raise exception 'TV token was accepted by the host RPC';
  exception when others then
    if sqlerrm <> 'Host session not recognized' then raise; end if;
  end;
  perform public.game2_command(room_code, host_key, 'assign', '1');
  if (select phase from public.game_rooms where code = room_code) <> 'ready' then
    raise exception 'host RPC did not assign roles';
  end if;
  begin
    perform public.game2_command(room_code, null, 'assign', '1');
    raise exception 'null host token was accepted';
  exception when others then
    if sqlerrm <> 'Host session not recognized' then raise; end if;
  end;

  foreach role_name in array array['anon', 'authenticated'] loop
    if not has_function_privilege(role_name, 'public.game2_control(text,text,text,text,text,integer)', 'execute') then
      raise exception '% cannot execute game2_control', role_name;
    end if;
    if not has_function_privilege(role_name, 'public.game2_player_skip(text,text,text,integer)', 'execute') then
      raise exception '% cannot execute game2_player_skip', role_name;
    end if;
    if has_function_privilege(role_name, 'public.game2_advance(uuid)', 'execute') then
      raise exception '% can execute game2_advance', role_name;
    end if;
    if has_function_privilege(role_name, 'public.game_command(text,text,text,text)', 'execute') then
      raise exception '% can execute legacy game_command', role_name;
    end if;
    if has_function_privilege(role_name, 'public.game_vote(text,text,uuid)', 'execute') then
      raise exception '% can execute legacy game_vote', role_name;
    end if;
    if has_schema_privilege(role_name, 'game_private', 'usage') then
      raise exception '% can use game_private', role_name;
    end if;
    for private_function in
      select p.oid, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'game_private'
    loop
      if has_function_privilege(role_name, private_function.oid, 'execute') then
        raise exception '% can execute game_private.%', role_name, private_function.proname;
      end if;
    end loop;
  end loop;
end $$;
