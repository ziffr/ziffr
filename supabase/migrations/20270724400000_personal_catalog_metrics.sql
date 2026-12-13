-- More Personal entries in the Metric Catalog (ticket #2931; GLOSSARY: Metric Catalog): 22 Metrics for private life, in
-- plain words: body, mind and habits, money and home, learning. They sit beside the Personal entries that exist (Body
-- weight, Hours of sleep, Screen time, Spending and the rest), which are not repeated. No entry carries a Target Range:
-- a range is the person's own to set. Add-only and safe to run again: rows are matched by name. No demo row is touched.
insert into catalog_metrics (category,name,description,calculation_note,unit,format,decimals,period,submission_rule,polarity,aggregation,target_min,target_max,sources) values
  ('Personal','Sleep score','The score your watch or app gives last night''s sleep, 0 to 100.','Average of the scores in the period.','points','number',0,'day','overwrite','higher','average',null,null,'{web_form,mail}'),
  ('Personal','Resting heart rate','Beats per minute at rest, as your watch or cuff shows it.','Your own reading at rest, not during a workout.','bpm','number',0,'day','overwrite','lower','average',null,null,'{web_form,mail}'),
  ('Personal','Steps','Steps walked in the day.','Steps added up over the period.','steps','number',0,'day','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Workouts','Training sessions done in the period.','One session is one workout, however long.','sessions','number',0,'week','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Active minutes','Minutes of movement that raised your heart rate.','Minutes added up over the period.','min','number',0,'day','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Water','Litres of water drunk in the day.','Water only; count tea and coffee as you like, but the same way each day.','l','number',1,'day','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Blood pressure (top number)','The top number of your blood pressure reading, at your usual time.','The top number only, taken at the same time each day.','mmHg','number',0,'day','overwrite','target','average',null,null,'{web_form,mail}'),
  ('Personal','Body fat','Share of body fat from your scale.','The scale''s own reading; the last one in the period counts.','%','number',1,'week','overwrite','lower','last',null,null,'{web_form,mail}'),
  ('Personal','Mood','How the day felt, 1 (bad) to 5 (very good).','Your own mark for the day.','score','number',1,'day','overwrite','higher','average',null,null,'{web_form,mail}'),
  ('Personal','Energy','How energetic you felt, 1 (drained) to 5 (full of energy).','Your own mark for the day.','score','number',1,'day','overwrite','higher','average',null,null,'{web_form,mail}'),
  ('Personal','Stress','How stressful the day was, 1 (calm) to 5 (very stressful).','Your own mark for the day.','score','number',1,'day','overwrite','lower','average',null,null,'{web_form,mail}'),
  ('Personal','Meditation','Minutes of meditation or quiet breathing.','Minutes added up over the period.','min','number',0,'day','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Reading','Minutes spent reading.','Minutes added up over the period.','min','number',0,'day','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Alcohol-free days','Days in the week without alcohol.','A day counts when you had none.','days','number',0,'week','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Days a habit was kept','Days the habit you track was done. Name it in the Metric, for example Stretching.','A day counts when you did the habit.','days','number',0,'week','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Gratitude entries','Times you wrote down something you are thankful for.','Each note counts once.','entries','number',0,'week','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Net worth','What you own less what you owe, at the end of the month.','The amount on the last day of the month.','€','currency',0,'month','overwrite','higher','last',null,null,'{web_form,mail}'),
  ('Personal','Home energy use','Electricity or heating used, from the meter.','The meter reading difference over the month.','kWh','number',0,'month','overwrite','lower','sum',null,null,'{web_form,mail}'),
  ('Personal','Tidy home minutes','Time spent keeping the home in order.','Minutes added up over the week.','min','number',0,'week','overwrite','target','sum',null,null,'{web_form,mail}'),
  ('Personal','Time with family and friends','Hours spent with people you care about.','Hours added up over the week.','h','number',1,'week','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Study time','Hours of study or practice, for example a language or an instrument.','Hours added up over the week.','h','number',1,'week','overwrite','higher','sum',null,null,'{web_form,mail}'),
  ('Personal','Books finished','Books read to the end.','A book counts when you reach the last page.','books','number',0,'quarter','overwrite','higher','sum',null,null,'{web_form,mail}')
on conflict (name) do nothing;
