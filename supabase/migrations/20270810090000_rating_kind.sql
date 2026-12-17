-- Rating kind and Scale (GLOSSARY: Rating, Scale, Step; spec 0122, slice 1). A Metric is a Number (every Metric until now) or a
-- Rating, whose values are Steps of a Scale. Two columns, a constant default and a nullable one, so no row is touched and the demo guard
-- has nothing to refuse. The Scale is fixed from the moment the Metric exists: the trigger below refuses a change of `kind` or `scale`
-- for everyone, owners, the API and the service role alike, because no past value may ever change its meaning. The core validates a
-- Scale in full (labels, numbers, limits: rating-scale.ts); the checks here are a second wall for its shape and size.
alter table metrics
  add column kind text not null default 'number' check (kind in ('number', 'rating')),
  add column scale jsonb check (scale is null or (jsonb_typeof(scale) = 'array' and jsonb_array_length(scale) between 2 and 12 and length(scale::text) <= 1024)),
  add constraint metrics_scale_iff_rating check ((kind = 'rating') = (scale is not null));

create function metrics_scale_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.kind is distinct from old.kind or new.scale is distinct from old.scale then
    raise exception using errcode = 'ZF541', message = 'The kind and the Scale of a Metric cannot be changed.';
  end if;
  return new;
end;
$$;
create trigger metrics_scale_fixed before update on metrics
  for each row execute function metrics_scale_fixed();
