-- Run after the room-expiry migration in a transaction, then roll it back.
do $$
declare
  created_room jsonb;
  room_code text;
  test_room_id uuid;
  tv_key text;
begin
  created_room := public.game_create();
  room_code := created_room->>'code';
  tv_key := created_room->>'token';
  select id into test_room_id from public.game_rooms where game_rooms.code = room_code;

  -- A room inside the 24-hour window still accepts joins and reads.
  update public.game_rooms set created_at = clock_timestamp() - interval '23 hours 59 minutes' where id = test_room_id;
  perform public.game_join(room_code, 'host');
  perform public.game_join(room_code, 'player', 'Alice');
  perform public.game2_state(room_code, 'tv', null, tv_key);

  -- Activity must not move the creation time or extend the fixed expiry.
  if (select created_at from public.game_rooms where id = test_room_id) > clock_timestamp() - interval '23 hours 58 minutes' then
    raise exception 'Activity moved the room creation time';
  end if;

  update public.game_rooms set created_at = clock_timestamp() - interval '24 hours' where id = test_room_id;
  begin
    perform public.game2_state(room_code, 'tv', null, tv_key);
    raise exception 'Expired state was accepted';
  exception when others then
    if sqlerrm <> 'This game has expired. Create a new game.' then raise; end if;
  end;

  -- Expiry rejects access. It does not delete the room or its data.
  if not exists (select 1 from public.game_rooms where id = test_room_id) then
    raise exception 'Expired room was deleted';
  end if;
  if not exists (select 1 from public.game_players where game_players.room_id = test_room_id and name = 'Alice') then
    raise exception 'Expired room players were deleted';
  end if;
end $$;

do $$
declare
  created_room jsonb;
  room_code text;
  test_room_id uuid;
  tv_key text;
  host_key text;
  player_id uuid;
  state jsonb;
begin
  created_room := public.game_create();
  room_code := created_room->>'code';
  tv_key := created_room->>'token';
  select id into test_room_id from public.game_rooms where game_rooms.code = room_code;

  -- The room code is enough for the host and TV to recover their existing tokens.
  host_key := public.game_join(room_code, 'host')->>'token';
  if host_key is null or length(host_key) = 0 then raise exception 'Host token was not created'; end if;
  if public.game_join(room_code, 'host')->>'token' <> host_key then raise exception 'Host did not recover the existing token'; end if;
  if public.game_join(room_code, 'tv')->>'token' <> tv_key then raise exception 'TV did not recover the existing token'; end if;

  -- Players recover by name. Case and surrounding spaces do not create a new player.
  if public.game_join(room_code, 'player', 'Alice')->>'name' <> 'Alice' then raise exception 'Player join failed'; end if;
  select id into player_id from public.game_players where game_players.room_id = test_room_id and name = 'Alice';
  if public.game_join(room_code, 'player', '  alice  ')->>'name' <> 'Alice' then raise exception 'Player name recovery failed'; end if;
  if (select count(*) from public.game_players where game_players.room_id = test_room_id) <> 1 then raise exception 'Name recovery created a duplicate player'; end if;

  perform public.game_join(room_code, 'player', 'Bob');
  perform public.game_join(room_code, 'player', 'Charlie');
  perform public.game_join(room_code, 'player', 'Dana');
  perform public.game2_command(room_code, host_key, 'assign', '2');

  -- A returning player keeps their identity and secret role.
  state := public.game2_state(room_code, 'player', ' alice ', null);
  if (state->'self'->>'id')::uuid <> player_id then raise exception 'Player recovery lost the player identity'; end if;
  if state->'self'->>'role' not in ('traitor', 'faithful') then raise exception 'Player recovery lost the role'; end if;

  -- Host and TV state must not expose roles.
  state := public.game2_state(room_code, 'host', null, host_key);
  if exists (select 1 from jsonb_array_elements(state->'players') player where player ? 'role') then
    raise exception 'Host state exposed player roles';
  end if;
  if state ? 'self' or state ? 'fellowTraitors' or state ? 'nightChoices' then
    raise exception 'Host state exposed a player-only field';
  end if;
  state := public.game2_state(room_code, 'tv', null, tv_key);
  if exists (select 1 from jsonb_array_elements(state->'players') player where player ? 'role') then
    raise exception 'TV state exposed player roles';
  end if;
end $$;

do $$
declare
  role_name text;
  private_function record;
  allowed_signature text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if has_schema_privilege(role_name, 'game_private', 'usage') then
      raise exception '% can use schema game_private', role_name;
    end if;
    for private_function in
      select p.oid, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'game_private'
    loop
      if has_function_privilege(role_name, private_function.oid, 'execute') then
        raise exception '% can execute game_private.%', role_name, private_function.proname;
      end if;
    end loop;

    foreach allowed_signature in array array[
      'public.game_create()',
      'public.game_join(text,text,text,text)',
      'public.game_state(text,text,text,text)',
      'public.game_close(text,text)',
      'public.game2_state(text,text,text,text)',
      'public.game2_command(text,text,text,text)',
      'public.game2_vote(text,text,uuid)',
      'public.game2_reveal(text,text)',
      'public.game2_night_choice(text,text,uuid)',
      'public.game2_night_lock(text,text)'
    ] loop
      if not has_function_privilege(role_name, allowed_signature, 'execute') then
        raise exception '% cannot execute %', role_name, allowed_signature;
      end if;
    end loop;

    -- The legacy actions and the internal advance helper stay private.
    if has_function_privilege(role_name, 'public.game_command(text,text,text,text)', 'execute') then
      raise exception '% can execute legacy game_command', role_name;
    end if;
    if has_function_privilege(role_name, 'public.game_vote(text,text,uuid)', 'execute') then
      raise exception '% can execute legacy game_vote', role_name;
    end if;
    if has_function_privilege(role_name, 'public.game2_advance(uuid)', 'execute') then
      raise exception '% can execute game2_advance directly', role_name;
    end if;
  end loop;
end $$;

do $$
declare
  created_room jsonb;
  room_code text;
  test_room_id uuid;
  tv_key text;
  host_key text;
  player_id uuid;
  statement text;
  statements text[];
  expired_message constant text := 'This game has expired. Create a new game.';
begin
  created_room := public.game_create();
  room_code := created_room->>'code';
  tv_key := created_room->>'token';
  select id into test_room_id from public.game_rooms where game_rooms.code = room_code;
  host_key := public.game_join(room_code, 'host')->>'token';
  perform public.game_join(room_code, 'player', 'Alice');
  select id into player_id from public.game_players where game_players.room_id = test_room_id and name = 'Alice';

  update public.game_rooms set created_at = clock_timestamp() - interval '24 hours' where id = test_room_id;

  -- Every public game read and action that takes a room code must reject expiry.
  statements := array[
    format('select public.game_join(%L, %L, %L, %L)', room_code, 'host', null, null),
    format('select public.game_join(%L, %L, %L, %L)', room_code, 'tv', null, null),
    format('select public.game_join(%L, %L, %L, %L)', room_code, 'player', 'Alice', null),
    format('select public.game_state(%L, %L, %L, %L)', room_code, 'tv', null, tv_key),
    format('select public.game_command(%L, %L, %L, %L)', room_code, host_key, 'assign', '2'),
    format('select public.game_vote(%L, %L, %L::uuid)', room_code, 'Alice', player_id),
    format('select public.game_close(%L, %L)', room_code, tv_key),
    format('select public.game2_state(%L, %L, %L, %L)', room_code, 'tv', null, tv_key),
    format('select public.game2_command(%L, %L, %L, %L)', room_code, host_key, 'assign', '2'),
    format('select public.game2_vote(%L, %L, %L::uuid)', room_code, 'Alice', player_id),
    format('select public.game2_reveal(%L, %L)', room_code, 'Alice'),
    format('select public.game2_night_choice(%L, %L, %L::uuid)', room_code, 'Alice', player_id),
    format('select public.game2_night_lock(%L, %L)', room_code, 'Alice')
  ];

  foreach statement in array statements loop
    begin
      execute statement;
      raise exception 'Expired public action was accepted: %', statement;
    exception when others then
      if sqlerrm <> expired_message then raise; end if;
    end;
  end loop;

  if not exists (select 1 from public.game_rooms where id = test_room_id) then
    raise exception 'Expired room was deleted';
  end if;
end $$;
