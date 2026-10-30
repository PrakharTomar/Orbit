-- Spy Among Us: 155 more word pairs, and no repeats for a group.
--
-- The pairs came round again and again: Orbit only avoided pairs already used in the same game, and
-- picked at random from all 66 every new game. Now there are 221, and the server remembers which pairs
-- each group has had (private.spy_used, one small row per pair) and deals the one the group has gone
-- longest without, so a group plays every pair before any repeats.

insert into private.spy_pairs (a, b) values
  ('Rasmalai', 'Rabri'),
  ('Chole bhature', 'Puri sabzi'),
  ('Aloo tikki', 'Aloo patties'),
  ('Kathi roll', 'Shawarma'),
  ('Poha', 'Upma'),
  ('Idli', 'Dhokla'),
  ('Kadhi', 'Dal makhani'),
  ('Paratha', 'Kulcha'),
  ('Butter chicken', 'Chicken tikka'),
  ('Rooh Afza', 'Rasna'),
  ('Frooti', 'Maaza'),
  ('Coca-Cola', 'Thums Up'),
  ('Kurkure', 'Lays'),
  ('Dairy Milk', 'KitKat'),
  ('Gajar halwa', 'Kheer'),
  ('Ladoo', 'Barfi'),
  ('Cold coffee', 'Milkshake'),
  ('Nimbu pani', 'Jaljeera'),
  ('Bread pakora', 'Sandwich'),
  ('Chowmein', 'Manchurian'),
  ('Sugarcane juice', 'Coconut water'),
  ('Popcorn', 'Nachos'),
  ('Burger', 'Wrap'),
  ('Brownie', 'Cupcake'),
  ('Pastry', 'Cheesecake'),
  ('Makhana', 'Peanuts'),
  ('Sev puri', 'Bhel puri'),
  ('Hakka noodles', 'Fried rice'),
  ('Tandoori roti', 'Rumali roti'),
  ('Chocolate', 'Toffee'),
  ('Connaught Place', 'Khan Market'),
  ('Hauz Khas', 'Cyber Hub'),
  ('Chandni Chowk', 'Karol Bagh'),
  ('Lajpat Nagar', 'Janpath'),
  ('Qutub Minar', 'Red Fort'),
  ('Lotus Temple', 'Akshardham'),
  ('Noida', 'Gurgaon'),
  ('Dilli Haat', 'Majnu ka Tilla'),
  ('Rajiv Chowk', 'Kashmere Gate'),
  ('North Campus', 'South Campus'),
  ('Airport', 'Railway station'),
  ('Jaipur', 'Udaipur'),
  ('Rishikesh', 'Haridwar'),
  ('Kasol', 'McLeodganj'),
  ('Ladakh', 'Spiti'),
  ('Andaman', 'Maldives'),
  ('Mumbai', 'Bangalore'),
  ('Hotel', 'Homestay'),
  ('Road trip', 'Train journey'),
  ('Beach', 'Hill station'),
  ('YouTube', 'Instagram Reels'),
  ('LinkedIn', 'Naukri'),
  ('Google Pay', 'PhonePe'),
  ('Spotify', 'JioSaavn'),
  ('Blinkit', 'Zepto'),
  ('Amazon', 'Flipkart'),
  ('Myntra', 'Ajio'),
  ('iPhone', 'Samsung'),
  ('Smartwatch', 'Fitness band'),
  ('Power bank', 'Charger'),
  ('Wi-Fi', 'Hotspot'),
  ('Voice note', 'Phone call'),
  ('Instagram story', 'WhatsApp status'),
  ('Meme', 'GIF'),
  ('Emoji', 'Sticker'),
  ('Zoom call', 'Google Meet'),
  ('Excel', 'Google Sheets'),
  ('ChatGPT', 'Google search'),
  ('Password', 'OTP'),
  ('Screenshot', 'Screen recording'),
  ('Earbuds', 'Neckband'),
  ('Alarm', 'Snooze'),
  ('Assignment', 'Project'),
  ('Attendance', 'Proxy'),
  ('Canteen', 'Mess'),
  ('Freshers party', 'College fest'),
  ('Semester exam', 'Class test'),
  ('Notes', 'Textbook'),
  ('Backbencher', 'Topper'),
  ('Placement', 'Campus interview'),
  ('Crush', 'Best friend'),
  ('Breakup', 'Ghosting'),
  ('Situationship', 'Relationship'),
  ('Roommate', 'Flatmate'),
  ('Landlord', 'Warden'),
  ('Night out', 'Sleepover'),
  ('Bunk', 'Half day'),
  ('Gossip', 'Rumour'),
  ('Overthinking', 'Daydreaming'),
  ('Procrastination', 'Laziness'),
  ('Jet lag', 'Food coma'),
  ('Sunday', 'Holiday'),
  ('Monday', 'Deadline'),
  ('Group chat', 'Family group'),
  ('Vlog', 'Podcast'),
  ('Sangeet', 'Reception'),
  ('Baraat', 'Varmala'),
  ('Lohri', 'Makar Sankranti'),
  ('Navratri', 'Durga Puja'),
  ('Garba', 'Dandiya'),
  ('IPL', 'World Cup'),
  ('Kabaddi', 'Kho-kho'),
  ('Chess', 'Sudoku'),
  ('UNO', 'Monopoly'),
  ('Antakshari', 'Dumb charades'),
  ('Truth or dare', 'Never have I ever'),
  ('Treasure hunt', 'Escape room'),
  ('Bowling', 'Go-karting'),
  ('Trekking', 'Camping'),
  ('Bonfire', 'Barbecue'),
  ('Concert', 'DJ night'),
  ('Stand-up comedy', 'Open mic'),
  ('Karaoke', 'Talent show'),
  ('Fog', 'Smog'),
  ('Monsoon', 'Winter'),
  ('Traffic jam', 'Red light'),
  ('Pothole', 'Speed breaker'),
  ('Power cut', 'Wi-Fi down'),
  ('Pressure cooker', 'Microwave'),
  ('Mixer grinder', 'Juicer'),
  ('Geyser', 'Room heater'),
  ('Ceiling fan', 'Table fan'),
  ('Inverter', 'Generator'),
  ('Sofa', 'Bean bag'),
  ('Pillow', 'Cushion'),
  ('Blanket', 'Razai'),
  ('Slippers', 'Sandals'),
  ('Sneakers', 'Loafers'),
  ('Hoodie', 'Sweatshirt'),
  ('Jeans', 'Joggers'),
  ('Jacket', 'Blazer'),
  ('Backpack', 'Sling bag'),
  ('Perfume', 'Deodorant'),
  ('Shampoo', 'Conditioner'),
  ('Toothpaste', 'Mouthwash'),
  ('Salon', 'Parlour'),
  ('Tattoo', 'Piercing'),
  ('Dog', 'Cat'),
  ('Pigeon', 'Crow'),
  ('Monkey', 'Langur'),
  ('Cow', 'Buffalo'),
  ('Mosquito', 'Housefly'),
  ('Lizard', 'Cockroach'),
  ('Peacock', 'Parrot'),
  ('Tiger', 'Lion'),
  ('Shark', 'Whale'),
  ('Nurse', 'Compounder'),
  ('Police', 'Security guard'),
  ('Chef', 'Halwai'),
  ('Influencer', 'YouTuber'),
  ('Singer', 'Rapper'),
  ('Web series', 'Movie'),
  ('Doraemon', 'Shinchan'),
  ('Chhota Bheem', 'Motu Patlu'),
  ('Cartoon', 'Anime');

create table if not exists private.spy_used (
  group_id uuid not null references public.groups (id) on delete cascade,
  a text not null,
  b text not null,
  used_at timestamptz not null default now(),
  primary key (group_id, a, b)
);

create or replace function public.spy_setup(rid uuid, crowd text, odd text, spies uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  players uuid[];
  spy uuid;
  a text;
  b text;
  secs int;
begin
  select * into r from public.game_rounds where id = rid for update;
  if r.id is null or not private.round_player(rid, uid) then
    raise exception 'You are not in that game';
  end if;
  if r.game_id <> 'spy' or r.status <> 'playing' or r.step_kind <> 'setup' then
    raise exception 'Not time to pick words';
  end if;
  if exists (select 1 from public.round_words where round_id = rid and match = r.match) then
    raise exception 'Words are already picked';
  end if;
  select array_agg(user_id order by joined_at) into players from public.round_players where round_id = rid;
  if crowd is null then
    if not private.round_host(r, uid) then
      raise exception 'Only the host can deal Orbit''s words';
    end if;
    -- A pair not used yet this session, and of those the one this group has gone longest without
    -- (never-played pairs first), so a group sees every pair before any comes round again.
    select p.a, p.b into a, b from private.spy_pairs p
      left join private.spy_used su on su.group_id = r.group_id and su.a = p.a and su.b = p.b
     order by exists (select 1 from public.round_words w where w.round_id = rid and w.word in (p.a, p.b)),
              su.used_at nulls first, random()
     limit 1;
    insert into private.spy_used (group_id, a, b) values (r.group_id, a, b)
      on conflict on constraint spy_used_pkey do update set used_at = now();
    if random() < 0.5 then
      select b, a into a, b;
    end if;
    spy := players[1 + floor(random() * array_length(players, 1))::int];
    insert into public.round_words (round_id, match, user_id, word, role)
      select rid, r.match, u, case when u = spy then b else a end, case when u = spy then 'spy' else 'crowd' end
        from unnest(players) u;
  else
    crowd := btrim(crowd);
    odd := btrim(odd);
    if crowd = '' or odd = '' or char_length(crowd) > 40 or char_length(odd) > 40 or lower(crowd) = lower(odd) then
      raise exception 'Type two different words';
    end if;
    if coalesce(cardinality(spies), 0) < 1 or uid = any (spies) or exists (select 1 from unnest(spies) s where not (s = any (players))) then
      raise exception 'Pick who gets the odd word';
    end if;
    if cardinality(players) - 1 - cardinality(spies) < 2 then
      raise exception 'At least two players need the main word';
    end if;
    insert into public.round_words (round_id, match, user_id, word, role)
      select rid, r.match, u,
             case when u = uid then null when u = any (spies) then odd else crowd end,
             case when u = uid then 'moderator' when u = any (spies) then 'spy' else 'crowd' end
        from unnest(players) u;
  end if;
  secs := nullif(r.settings ->> 'timer', '')::int;
  perform private.set_step(rid, jsonb_build_object(
    'match', r.match, 'step', r.step + 1, 'kind', 'clue1', 'seconds', secs,
    'data', jsonb_build_object('round', 1, 'base', r.step + 1), -- clue round n is step base + n - 1
    'users', (select jsonb_agg(w.user_id) from public.round_words w where w.round_id = rid and w.match = r.match and w.role <> 'moderator')
  ), uid);
end $$;
