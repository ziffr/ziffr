// Ziffr did not take the values (spec 0043): the one node where a delivery that cannot succeed ends. It fails the run on purpose,
// with Ziffr's reason, so that n8n shows the run as failed and an Error Trigger or error workflow can tell a person. To tell
// someone yourself instead, turn on the setting that continues after an error in this node and wire it on to Slack or mail.
const gave = $input.first().json;
if (gave.why !== undefined) throw new Error('Ziffr did not take the values (try ' + gave.tries + '): ' + gave.why);
return [];
