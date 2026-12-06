-- Keep implementation functions out of the RPC surface. Public wrappers retain
-- the existing signatures and grants, and check expiry before any side effects.
create schema game_private;
revoke all on schema game_private from public, anon, authenticated;

create function game_private.active_room(code_input text)
returns public.game_rooms language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms;
begin
  -- Match the action RPCs' room-first lock order, including presence updates.
  select * into r from public.game_rooms
    where code = upper(trim(code_input)) for update;
  if not found then raise exception 'Room code not found'; end if;
  -- Use wall-clock time after acquiring the lock, not transaction start time.
  -- Expiry is fixed at creation + 24 hours; activity never extends it.
  if r.created_at + interval '24 hours' <= clock_timestamp() then
    raise exception 'This game has expired. Create a new game.';
  end if;
  return r;
end $$;
revoke all on function game_private.active_room(text) from public, anon, authenticated;

create or replace function public.game_join(code_input text, kind_input text, name_input text default null, token_input text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.game_rooms; p public.game_players; token uuid;
begin
  r := game_private.active_room(code_input);
  if kind_input = 'host' then
    if r.host_token is null then
      update public.game_rooms set host_token = gen_random_uuid() where id = r.id returning host_token into token;
    else
      token := r.host_token;
    end if;
    return jsonb_build_object('code', r.code, 'token', token);
  elsif kind_input = 'tv' then
    return jsonb_build_object('code', r.code, 'token', r.tv_token);
  elsif kind_input = 'player' then
    if length(trim(coalesce(name_input, ''))) < 1 or length(trim(name_input)) > 24 then raise exception 'Enter a name of 1 to 24 characters'; end if;
    select * into p from public.game_players where room_id = r.id and lower(name) = lower(trim(name_input));
    if not found then
      if r.phase <> 'lobby' then raise exception 'The game has already started'; end if;
      if (select count(*) from public.game_players where room_id = r.id) >= 16 then raise exception 'This game is full'; end if;
      insert into public.game_players(room_id, name) values (r.id, trim(name_input)) returning * into p;
    else
      update public.game_players set last_seen = now() where id = p.id;
    end if;
    return jsonb_build_object('code', r.code, 'name', p.name);
  end if;
  raise exception 'Invalid participant type';
end $$;

alter function public.game_state(text,text,text,text) set schema game_private;
alter function public.game_command(text,text,text,text) set schema game_private;
alter function public.game_vote(text,text,uuid) set schema game_private;
alter function public.game_close(text,text) set schema game_private;
alter function public.game2_state(text,text,text,text) set schema game_private;
alter function public.game2_command(text,text,text,text) set schema game_private;
alter function public.game2_vote(text,text,uuid) set schema game_private;
alter function public.game2_reveal(text,text) set schema game_private;
alter function public.game2_night_choice(text,text,uuid) set schema game_private;
alter function public.game2_night_lock(text,text) set schema game_private;
revoke all on all functions in schema game_private from public, anon, authenticated;
-- The guided-round migration keeps this internal helper private. Repeat the
-- revoke here so this migration cannot make game2_advance directly callable.
revoke all on function public.game2_advance(uuid) from public, anon, authenticated;

create function public.game_state(code_input text, kind_input text, name_input text default null, token_input text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  return game_private.game_state(code_input, kind_input, name_input, token_input);
end $$;

create function public.game_command(code_input text, token_input text, command_input text, value_input text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game_command(code_input, token_input, command_input, value_input);
end $$;

create function public.game_vote(code_input text, name_input text, target_input uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game_vote(code_input, name_input, target_input);
end $$;

create function public.game_close(code_input text, token_input text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game_close(code_input, token_input);
end $$;

create function public.game2_state(code_input text, kind_input text, name_input text default null, token_input text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  return game_private.game2_state(code_input, kind_input, name_input, token_input);
end $$;

create function public.game2_command(code_input text, token_input text, command_input text, value_input text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game2_command(code_input, token_input, command_input, value_input);
end $$;

create function public.game2_vote(code_input text, name_input text, target_input uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game2_vote(code_input, name_input, target_input);
end $$;

create function public.game2_reveal(code_input text, name_input text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game2_reveal(code_input, name_input);
end $$;

create function public.game2_night_choice(code_input text, name_input text, target_input uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game2_night_choice(code_input, name_input, target_input);
end $$;

create function public.game2_night_lock(code_input text, name_input text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform game_private.active_room(code_input);
  perform game_private.game2_night_lock(code_input, name_input);
end $$;

revoke all on function public.game_create(), public.game_join(text,text,text,text),
  public.game_state(text,text,text,text), public.game_command(text,text,text,text),
  public.game_vote(text,text,uuid), public.game_close(text,text), public.game2_state(text,text,text,text),
  public.game2_command(text,text,text,text), public.game2_vote(text,text,uuid), public.game2_reveal(text,text),
  public.game2_night_choice(text,text,uuid), public.game2_night_lock(text,text) from public, anon, authenticated;
-- Legacy actions stay private, as required by the guided-round migration.
grant execute on function public.game_create(), public.game_join(text,text,text,text),
  public.game_state(text,text,text,text), public.game_close(text,text),
  public.game2_state(text,text,text,text), public.game2_command(text,text,text,text),
  public.game2_vote(text,text,uuid), public.game2_reveal(text,text),
  public.game2_night_choice(text,text,uuid), public.game2_night_lock(text,text) to anon, authenticated;
