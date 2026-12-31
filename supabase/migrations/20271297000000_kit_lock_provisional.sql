-- A locked Starter Kit takes no Provisional value either (spec 0149), the same rule as for Observations. Add-only.
create trigger kit_guard before insert on provisional_values
  for each row execute function kit_guard_metric_rows();
