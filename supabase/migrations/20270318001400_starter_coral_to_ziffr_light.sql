-- Themes (GLOSSARY: Theme): new Workspaces start with Ziffr Light (spec 0079), so a Workspace whose team default is
-- still the starter Theme "Coral", exactly as Ziffr made it, moves to Ziffr Light. A Coral somebody changed (a colour,
-- a logo, a footer, a dark variant, anything) stays, and so does every other Theme, a Pack's Coral and a Workspace that
-- already has a Theme named Ziffr Light. `general-sans` is Inter by another name (Ziffr offers it no longer), so a
-- starter stored with it counts as unchanged. Idempotent.

-- A Workspace with the demo has Theme rows the demo guard protects.
select set_config('ziffr.demo_seed', 'on', true);
update themes set name = 'Ziffr Light', updated_at = now(), tokens = '{"canvas":"#F4F3EF","surface":"#FFFFFF","ink":"#1C1B18","muted":"#625F55","rule":"#E3E1D9","accent":"#2457C5","data":["#2457C5","#7A7466","#B06A0A","#7B52A8","#0F7391"],"good":"#23704A","bad":"#B3261E","band":"#E9E7E0","cover":"#1C1B18","coverText":"#F4F3EF","coverAccent":"#7FA6F0","soft":"#DFE8F8","fontHeading":"inter","fontBody":"inter","fontFigures":"inter","radius":12,"cards":"flat","dark":{"canvas":"#131210","surface":"#1C1B18","ink":"#F0EEE8","muted":"#AAA698","rule":"#34322B","accent":"#7FA6F0","data":["#7FA6F0","#9D998B","#E3AB4F","#B996DD","#55BCCB"],"good":"#9BE5BD","bad":"#F07A6C","band":"#2C2A25","cover":"#0B0B09","coverText":"#F0EEE8","coverAccent":"#7FA6F0","soft":"#223354"}}'
where name = 'Coral' and is_default and pack_install_id is null
  and replace(tokens::text, '"general-sans"', '"inter"')::jsonb = '{"canvas":"#F0EBE7","surface":"#FDFBF8","ink":"#221B19","muted":"#615955","rule":"#D9D3CF","accent":"#BB3D31","data":["#312926","#8C7B6E","#C7BFBA","#5E7C6B"],"good":"#21763C","bad":"#BE2323","band":"#E8E1DD","fontHeading":"inter","fontBody":"inter","fontFigures":"inter","radius":8,"cards":"paper"}'::jsonb
  and slides = '{"background_image":null,"logo":null,"logo_ratio":3,"logo_position":"top-right","logo_width":140,"footer":"","show_slide_number":true,"title_size":56,"body_size":24}'::jsonb
  and not exists (select 1 from themes t where t.workspace_id = themes.workspace_id and t.name = 'Ziffr Light');
select set_config('ziffr.demo_seed', 'off', true);
