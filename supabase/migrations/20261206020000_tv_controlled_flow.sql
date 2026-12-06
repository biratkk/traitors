-- TV-controlled continuous flow.
--
-- The TV may now use its existing TV token to control the game. A new
-- start_game action turns on auto flow: timers carry the game from phase to
-- phase with no separate host. Legacy host commands keep their old behaviour
-- (auto_flow = false) and their old phase transitions.
--
-- Every phase change bumps version. game2_control and game2_player_skip take
-- optional expected phase/version guards so duplicate taps and stale polls are
-- no-ops. Auto advance is idempotent because it only steps a phase whose timer
-- has expired, while holding the room row lock.
alter table public.game_rooms
  add column version integer not null default 0,
  add column mission_number integer not null default 0,
  add column auto_flow boolean not null default false,
  add column winner text check (winner is null or winner in ('faithful', 'traitor'));

-- Only auto-flow games get the brief's simple win check. Legacy host games
-- keep their existing phases so the existing SQL suites and manual host flow
-- continue to work.
create function game_private.game2_winner(room_id_input uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare traitors integer; faithful integer;
begin
  select count(*) filter (where role = 'traitor'),
         count(*) filter (where role = 'faithful')
    into traitors, faithful
    from public.game_players
    where room_id = room_id_input and status = 'alive';
  if traitors = 0 then return 'faithful'; end if;
  if traitors >= faithful then return 'traitor'; end if;
  return null;
end $$;

-- Apply the transition for the current phase. force_input ignores the timer
-- and is used by the TV's manual skip. A phase that is waiting for ballots or
-- night choices cannot be forced.
create function game_private.game2_step(room_id_input uuid, force_input boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; w text; selected_role text;
begin
  select * into r from public.game_rooms where id = room_id_input for update;
  if not found or r.phase = 'finale' then return false; end if;
  if not force_input and (r.phase_ends_at is null or r.phase_ends_at > now()) then
    return false;
  end if;

  if r.phase = 'mission' then
    if r.auto_flow then
      -- The TV shows the mission solution during this timed score/check window.
      update public.game_rooms
        set phase = 'mission_complete', phase_ends_at = now() + interval '30 seconds',
            version = version + 1
        where id = r.id;
    else
      update public.game_rooms
        set phase = 'mission_complete', phase_ends_at = null,
            version = version + 1
        where id = r.id;
    end if;
    return true;
  elsif r.phase = 'mission_complete' then
    update public.game_rooms
      set phase = 'discussion', phase_ends_at = now() + interval '5 minutes',
          version = version + 1
      where id = r.id;
    return true;
  elsif r.phase = 'discussion' then
    update public.game_rooms
      set phase = 'vote', phase_ends_at = null, round = round + 1,
          version = version + 1
      where id = r.id;
    return true;
  elsif r.phase = 'defense' then
    if r.defender_index < cardinality(r.candidates) then
      update public.game_rooms
        set defender_index = defender_index + 1,
            -- Legacy host suites keep the old catch-up from the expired
            -- deadline. Auto flow gives the next defender a fresh minute now.
            phase_ends_at = case
              when force_input or r.auto_flow then now() + interval '1 minute'
              else r.phase_ends_at + interval '1 minute'
            end,
            version = version + 1
        where id = r.id;
    else
      update public.game_rooms
        set phase = 'revote', phase_ends_at = null, round = round + 1,
            version = version + 1
        where id = r.id;
    end if;
    return true;
  elsif r.phase = 'blindfold' then
    update public.game_players
      set status = 'killed'
      where room_id = r.id and id = r.selected_player and status = 'alive';
    if r.auto_flow then
      w := game_private.game2_winner(r.id);
    else
      w := null;
    end if;
    update public.game_rooms
      set phase = 'morning',
          phase_ends_at = case when r.auto_flow then now() + interval '30 seconds' else null end,
          winner = w, version = version + 1
      where id = r.id;
    return true;
  elsif r.phase = 'morning' then
    if r.winner is not null then
      update public.game_rooms
        set phase = 'finale', phase_ends_at = null, version = version + 1
        where id = r.id;
    else
      update public.game_rooms
        set phase = 'mission', mission_number = mission_number + 1,
            phase_ends_at = now() + interval '5 minutes',
            selected_player = null, revealed_role = null, candidates = '{}',
            winner = null, version = version + 1
        where id = r.id;
    end if;
    return true;
  elsif r.phase = 'revealed' then
    if r.winner is not null then
      update public.game_rooms
        set phase = 'finale', phase_ends_at = null, version = version + 1
        where id = r.id;
    else
      update public.game_rooms
        set phase = 'night', phase_ends_at = null, selected_player = null,
            revealed_role = null, round = round + 1, version = version + 1
        where id = r.id;
    end if;
    return true;
  elsif r.phase = 'banishment' then
    if r.selected_player is null then return false; end if;
    select role into selected_role
      from public.game_players
      where room_id = r.id and id = r.selected_player;
    update public.game_players
      set status = 'banished'
      where room_id = r.id and id = r.selected_player and status = 'alive';
    if r.auto_flow then
      w := game_private.game2_winner(r.id);
    else
      w := null;
    end if;
    update public.game_rooms
      set phase = 'revealed', revealed_role = selected_role,
          phase_ends_at = case when r.auto_flow then now() + interval '30 seconds' else null end,
          winner = w, version = version + 1
      where id = r.id;
    return true;
  end if;
  return false;
end $$;

create or replace function public.game2_advance(room_id_input uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  loop
    if not game_private.game2_step(room_id_input, false) then exit; end if;
  end loop;
end $$;

create function game_private.game2_control_result(
  room_id_input uuid,
  applied_input boolean,
  stale_input boolean,
  reason_input text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms;
begin
  select * into r from public.game_rooms where id = room_id_input;
  return jsonb_build_object(
    'applied', applied_input, 'stale', stale_input, 'reason', reason_input,
    'phase', r.phase, 'version', r.version, 'missionNumber', r.mission_number,
    'phaseEndsAt', r.phase_ends_at, 'winner', r.winner,
    'autoFlow', r.auto_flow, 'serverTime', now()
  );
end $$;

create function game_private.game2_control(
  code_input text,
  token_input text,
  command_input text,
  value_input text default null,
  expected_phase text default null,
  expected_version integer default null,
  allow_host_input boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; total integer; n integer;
begin
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found then raise exception 'Room code not found'; end if;

  -- The new TV RPC is TV-token only. The legacy host RPC keeps its host
  -- token. Reject a null token explicitly: IS DISTINCT FROM would otherwise
  -- treat a missing host token and a missing input as equal.
  if allow_host_input then
    if token_input is null or r.host_token is null
       or r.host_token::text is distinct from token_input then
      raise exception 'Host session not recognized';
    end if;
  else
    if token_input is null or r.tv_token::text is distinct from token_input then
      raise exception 'TV session not recognized';
    end if;
    -- New UI mutations must carry an explicit stale guard.
    if expected_phase is null or expected_version is null then
      raise exception 'Expected phase and version are required';
    end if;
  end if;

  -- Resolve any expired timer before comparing the caller's expected phase.
  perform public.game2_advance(r.id);
  select * into r from public.game_rooms where id = r.id;
  if (expected_phase is not null and expected_phase is distinct from r.phase)
     or (expected_version is not null and expected_version is distinct from r.version) then
    return game_private.game2_control_result(r.id, false, true, 'The game has moved on');
  end if;

  -- A TV session may rejoin an older autoFlow=false room. Do not start night
  -- with no living traitors; end the game instead. The legacy host RPC keeps
  -- its old path so the existing host suites are unchanged.
  if not allow_host_input and r.phase = 'revealed' and r.winner is null
     and not exists (
       select 1 from public.game_players
       where room_id = r.id and role = 'traitor' and status = 'alive'
     ) then
    update public.game_rooms
      set phase = 'finale', winner = 'faithful', phase_ends_at = null,
          version = version + 1
      where id = r.id;
    return game_private.game2_control_result(r.id, true, false, null);
  end if;

  if command_input = 'set_traitors' then
    if r.phase <> 'lobby' then raise exception 'Choose traitors before the game starts'; end if;
    begin n := value_input::integer;
    exception when others then raise exception 'Choose the number of traitors'; end;
    select count(*) into total from public.game_players
      where room_id = r.id and status = 'alive';
    if total < 3 then raise exception 'Need at least three players'; end if;
    if n is null or n < 1 or n > (total - 1) / 2 then
      raise exception 'Choose a minority of traitors and leave at least two faithful';
    end if;
    update public.game_rooms
      set traitor_count = n, version = version + 1
      where id = r.id;
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'start_game' then
    if r.phase <> 'lobby' then raise exception 'The game has already started'; end if;
    select count(*) into total from public.game_players
      where room_id = r.id and status = 'alive';
    if total < 3 then raise exception 'Need at least three players'; end if;
    if value_input is null or trim(value_input) = '' then
      n := r.traitor_count;
    else
      begin n := value_input::integer;
      exception when others then raise exception 'Choose the number of traitors'; end;
    end if;
    if n is null or n < 1 or n > (total - 1) / 2 then
      raise exception 'Choose a minority of traitors and leave at least two faithful';
    end if;
    update public.game_players set role = 'faithful' where room_id = r.id;
    update public.game_players set role = 'traitor'
      where id in (
        select id from public.game_players
        where room_id = r.id and status = 'alive'
        order by random() limit n
      );
    update public.game_rooms
      set traitor_count = n, auto_flow = true, phase = 'mission',
          mission_number = mission_number + 1,
          phase_ends_at = now() + interval '5 minutes',
          selected_player = null, revealed_role = null, candidates = '{}',
          winner = null, version = version + 1
      where id = r.id;
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'assign' then
    if r.phase <> 'lobby' then raise exception 'Roles are already assigned'; end if;
    select count(*) into total from public.game_players
      where room_id = r.id and status = 'alive';
    begin n := value_input::integer;
    exception when others then raise exception 'Choose the number of traitors'; end;
    if n is null or n < 1 or n >= total then
      raise exception 'Choose at least one traitor and leave at least one faithful';
    end if;
    update public.game_players set role = 'traitor'
      where id in (
        select id from public.game_players
        where room_id = r.id and status = 'alive'
        order by random() limit n
      );
    update public.game_rooms
      set phase = 'ready', traitor_count = n, auto_flow = false,
          winner = null, version = version + 1
      where id = r.id;
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'start_mission' then
    if r.phase = 'ready' then
      update public.game_rooms
        set phase = 'mission', mission_number = mission_number + 1,
            phase_ends_at = now() + interval '5 minutes',
            selected_player = null, revealed_role = null, candidates = '{}',
            winner = null, version = version + 1
        where id = r.id;
    elsif r.phase = 'morning' then
      perform game_private.game2_step(r.id, true);
    else
      raise exception 'That action is not available now';
    end if;
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'skip_mission' then
    if r.phase <> 'mission' then raise exception 'That action is not available now'; end if;
    perform game_private.game2_step(r.id, true);
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'start_discussion' then
    if r.phase <> 'mission_complete' then
      raise exception 'That action is not available now';
    end if;
    perform game_private.game2_step(r.id, true);
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'start_night' then
    if r.phase <> 'revealed' then raise exception 'That action is not available now'; end if;
    perform game_private.game2_step(r.id, true);
    return game_private.game2_control_result(r.id, true, false, null);

  elsif command_input = 'skip' then
    if game_private.game2_step(r.id, true) then
      return game_private.game2_control_result(r.id, true, false, null);
    end if;
    return game_private.game2_control_result(
      r.id, false, false, 'That step cannot be skipped now'
    );

  elsif command_input = 'reveal' then
    if r.phase <> 'banishment' then raise exception 'There is no role to reveal'; end if;
    if game_private.game2_step(r.id, true) then
      return game_private.game2_control_result(r.id, true, false, null);
    end if;
    return game_private.game2_control_result(
      r.id, false, false, 'There is no role to reveal'
    );

  else
    raise exception 'Unknown game action';
  end if;
end $$;

create function game_private.game2_player_skip(
  code_input text,
  name_input text,
  expected_phase text default null,
  expected_version integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; p public.game_players;
begin
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found then raise exception 'Room code not found'; end if;
  select * into p from public.game_players
    where room_id = r.id and lower(name) = lower(trim(coalesce(name_input, '')));
  if not found then raise exception 'Player not found'; end if;
  if p.status <> 'alive' then raise exception 'You cannot skip'; end if;
  if expected_phase is null or expected_version is null then
    raise exception 'Expected phase and version are required';
  end if;
  update public.game_players set last_seen = now() where id = p.id;

  perform public.game2_advance(r.id);
  select * into r from public.game_rooms where id = r.id;
  if expected_phase is distinct from r.phase
     or expected_version is distinct from r.version then
    return game_private.game2_control_result(r.id, false, true, 'The game has moved on');
  end if;
  if r.phase not in ('mission', 'discussion') then
    return game_private.game2_control_result(
      r.id, false, false, 'That timer cannot be skipped now'
    );
  end if;
  perform game_private.game2_step(r.id, true);
  return game_private.game2_control_result(r.id, true, false, null);
end $$;

create or replace function game_private.game2_command(
  code_input text,
  token_input text,
  command_input text,
  value_input text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.game2_control(
    code_input, token_input, command_input, value_input, null, null, true
  );
end $$;

create or replace function game_private.game2_state(
  code_input text,
  kind_input text,
  name_input text default null,
  token_input text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; p public.game_players; result jsonb; choices jsonb;
  selected_name text; defender_name text; ballot_received integer;
begin
  -- Lock and validate before advancing. game_private.game_state still performs
  -- the final role/presence build after the advance, so it is called once only.
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found then raise exception 'Room code not found'; end if;
  if kind_input = 'player' then
    select * into p from public.game_players
      where room_id = r.id and lower(name) = lower(trim(coalesce(name_input, '')));
    if not found then raise exception 'Player not found'; end if;
    update public.game_players set last_seen = now() where id = p.id;
  elsif kind_input = 'host' then
    if r.host_token is null or r.host_token::text is distinct from token_input then
      raise exception 'Host session not recognized';
    end if;
  elsif kind_input = 'tv' then
    if r.tv_token::text is distinct from token_input then
      raise exception 'TV session not recognized';
    end if;
  else raise exception 'Invalid participant type'; end if;
  perform public.game2_advance(r.id);
  select * into r from public.game_rooms where id = r.id;
  result := game_private.game_state(code_input, kind_input, name_input, token_input);
  select name into selected_name
    from public.game_players where id = r.selected_player and room_id = r.id;
  select name into defender_name
    from public.game_players where id = r.candidates[r.defender_index] and room_id = r.id;
  select count(*) into ballot_received
    from public.game_votes
    where room_id = r.id and round = r.round and phase = r.phase;
  result := result || jsonb_build_object(
    'phaseEndsAt', r.phase_ends_at, 'serverTime', now(), 'defender', defender_name,
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by joined_at) from public.game_players where room_id = r.id and id = any(r.candidates)), '[]'::jsonb),
    'selectedPlayer', case when r.phase in ('banishment','revealed','morning','finale') then selected_name else null end,
    'revealedRole', case when r.phase in ('revealed','finale') then r.revealed_role else null end,
    'received', case when r.phase in ('vote','revote') then ballot_received else (result->>'received')::integer end,
    'version', r.version, 'missionNumber', r.mission_number,
    'autoFlow', r.auto_flow, 'winner', r.winner
  );
  if kind_input = 'player' then
    select * into p from public.game_players
      where room_id = r.id and lower(name) = lower(trim(name_input));
    result := result || jsonb_build_object(
      'isSelected', r.phase = 'banishment' and p.id = r.selected_player,
      'canSkipTimer', p.status = 'alive' and r.phase in ('mission', 'discussion')
    );
    if r.phase = 'night' and p.role = 'traitor' and p.status = 'alive' then
      select coalesce(jsonb_agg(jsonb_build_object('name', voter.name, 'targetId', choice.target, 'targetName', target.name, 'locked', choice.locked) order by voter.joined_at), '[]'::jsonb)
        into choices from public.game_night_choices choice
        join public.game_players voter on voter.id = choice.voter
        join public.game_players target on target.id = choice.target
        where choice.room_id = r.id and choice.round = r.round;
      result := result || jsonb_build_object(
        'nightChoices', choices,
        'nightLocked', exists(select 1 from public.game_night_choices where room_id = r.id and round = r.round and voter = p.id and locked)
      );
    end if;
  end if;
  return result;
end $$;

create or replace function game_private.game2_vote(
  code_input text,
  name_input text,
  target_input uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; current_player public.game_players;
  target_player public.game_players; eligible integer; received integer; leaders uuid[];
begin
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found then raise exception 'Room code not found'; end if;
  perform public.game2_advance(r.id);
  select * into r from public.game_rooms where id = r.id;
  if r.phase not in ('vote','revote') then raise exception 'Voting is not open'; end if;
  select * into current_player from public.game_players
    where room_id = r.id and lower(name) = lower(trim(name_input));
  if not found or current_player.status <> 'alive' then raise exception 'You cannot vote'; end if;
  select * into target_player from public.game_players
    where room_id = r.id and id = target_input and status = 'alive';
  if not found or target_player.id = current_player.id
     or (r.phase = 'revote' and not (target_player.id = any(r.candidates))) then
    raise exception 'Choose an eligible player';
  end if;
  insert into public.game_votes(room_id, round, phase, voter, target)
    values (r.id, r.round, r.phase, current_player.id, target_player.id);
  select count(*) into eligible from public.game_players
    where room_id = r.id and status = 'alive';
  select count(*) into received from public.game_votes
    where room_id = r.id and round = r.round and phase = r.phase;
  if received = eligible then
    select array_agg(q.target order by q.joined_at) into leaders from (
      select v.target, p.joined_at
      from public.game_votes v join public.game_players p on p.id = v.target
      where v.room_id = r.id and v.round = r.round and v.phase = r.phase
      group by v.target, p.joined_at
      having count(*) = (
        select max(counts.n) from (
          select count(*) n from public.game_votes
          where room_id = r.id and round = r.round and phase = r.phase
          group by target
        ) counts
      )
    ) q;
    if cardinality(leaders) = 1 then
      update public.game_rooms
        set phase = 'banishment', selected_player = leaders[1],
            phase_ends_at = case when r.auto_flow then now() + interval '45 seconds' else null end,
            candidates = '{}', version = version + 1
        where id = r.id;
    else
      update public.game_rooms
        set phase = 'defense', candidates = leaders, defender_index = 1,
            phase_ends_at = now() + interval '1 minute', version = version + 1
        where id = r.id;
    end if;
  end if;
exception when unique_violation then raise exception 'Your choice is already locked';
end $$;

create or replace function game_private.game2_reveal(
  code_input text,
  name_input text
) returns void language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; p public.game_players;
begin
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found then raise exception 'Room code not found'; end if;
  if r.phase not in ('banishment', 'revealed') or r.selected_player is null then
    raise exception 'There is no role to reveal';
  end if;
  select * into p from public.game_players
    where room_id = r.id and lower(name) = lower(trim(name_input));
  if not found or p.id <> r.selected_player then
    raise exception 'Only the banished player can reveal their role';
  end if;
  -- If the auto timer already revealed this same player, the tap is a no-op.
  if r.phase = 'revealed' then return; end if;
  -- The shared step owns the reveal, the status change, the winner check and
  -- the auto timer. This function only verifies the selected phone identity.
  if not game_private.game2_step(r.id, true) then
    raise exception 'There is no role to reveal';
  end if;
end $$;

create or replace function game_private.game2_night_lock(
  code_input text,
  name_input text
) returns void language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; current_player public.game_players;
  eligible integer; selected integer; distinct_targets integer; locked_count integer;
  victim uuid;
begin
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found or r.phase <> 'night' then raise exception 'Night choices are not open'; end if;
  select * into current_player from public.game_players
    where room_id = r.id and lower(name) = lower(trim(name_input))
      and role = 'traitor' and status = 'alive';
  if not found then raise exception 'Only living traitors can lock a choice'; end if;
  select count(*) into eligible from public.game_players
    where room_id = r.id and role = 'traitor' and status = 'alive';
  select count(*), count(distinct target), min(target::text)::uuid
    into selected, distinct_targets, victim
    from public.game_night_choices
    where room_id = r.id and round = r.round;
  if selected <> eligible or distinct_targets <> 1 then
    raise exception 'All traitors must choose the same victim before locking in';
  end if;
  update public.game_night_choices
    set locked = true
    where room_id = r.id and round = r.round and voter = current_player.id and not locked;
  if not found then raise exception 'Your choice is already locked'; end if;
  select count(*) into locked_count from public.game_night_choices
    where room_id = r.id and round = r.round and locked;
  if locked_count = eligible then
    update public.game_rooms
      set phase = 'blindfold', selected_player = victim,
          phase_ends_at = now() + interval '40 seconds', version = version + 1
      where id = r.id;
  end if;
end $$;

-- Public wrappers keep the expiry check before any side effect.
create function public.game2_control(
  code_input text,
  token_input text,
  command_input text,
  value_input text default null,
  expected_phase text default null,
  expected_version integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  return game_private.game2_control(
    code_input, token_input, command_input, value_input,
    expected_phase, expected_version, false
  );
end $$;

create function public.game2_player_skip(
  code_input text,
  name_input text,
  expected_phase text default null,
  expected_version integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  return game_private.game2_player_skip(
    code_input, name_input, expected_phase, expected_version
  );
end $$;

revoke all on function game_private.game2_winner(uuid),
  game_private.game2_step(uuid, boolean),
  game_private.game2_control_result(uuid, boolean, boolean, text),
  game_private.game2_control(text, text, text, text, text, integer, boolean),
  game_private.game2_player_skip(text, text, text, integer)
  from public, anon, authenticated;
revoke all on function public.game2_advance(uuid) from public, anon, authenticated;
revoke all on function public.game2_control(text, text, text, text, text, integer),
  public.game2_player_skip(text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.game2_control(text, text, text, text, text, integer),
  public.game2_player_skip(text, text, text, integer)
  to anon, authenticated;
