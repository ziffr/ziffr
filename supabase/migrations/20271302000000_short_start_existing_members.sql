-- Nothing opens for people who were members before First Steps gave joiners a short start (spec 0151). The migration
-- before this one set short_start for every membership with a past accepted Invitation, which would have led long-standing
-- members to the invited welcome after the upgrade. All memberships that exist now are cleared; new ones still get it.
select set_config('ziffr.demo_seed', 'on', true);
update memberships set short_start = false where short_start;
