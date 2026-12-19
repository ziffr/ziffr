// The run is over: a change in Attio may start the next one. (A run that stops with an error leaves the lock, which
// expires by itself after 10 minutes.)
delete $getWorkflowStaticData('global').attioRun;
return $input.all();
