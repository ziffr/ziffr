// NetSuite sign-in (OAuth 2.0 client credentials): the claims the node "Sign the claims" signs with the private key of the credential.
// Neither the client ID nor the certificate ID is a secret; the key is, and it is in the credential only.
// The signed claims and the token they buy are sent to the address of the Settings, so only a netsuite.com one is taken.
const s = $('Settings').first().json;
const address = String(s.instanceUrl ?? '').trim();
if (!@@ADDRESS@@.test(address)) throw new Error('Settings: instanceUrl is your NetSuite REST address, such as https://1234567.suitetalk.api.netsuite.com (a sandbox is 1234567-sb1).');
const clientId = String(s.clientId ?? '').trim();
const certificateId = String(s.certificateId ?? '').trim();
if (!/^[A-Za-z0-9_-]{16,128}$/.test(clientId)) throw new Error('Settings: clientId is the client ID of your NetSuite integration record.');
if (!/^[A-Za-z0-9_-]{8,128}$/.test(certificateId)) throw new Error('Settings: certificateId is the Certificate ID NetSuite shows for your certificate mapping.');
const now = Math.floor(Date.now() / 1000);
const aud = address.replace(/\/+$/, '') + '/services/rest/auth/oauth2/v1/token';
// NetSuite wants a life of less than 60 minutes; five are plenty, a minute back covers a clock that runs ahead.
return [{ json: { certificateId, tokenUrl: aud, claims: { iss: clientId, scope: 'rest_webservices', aud, iat: now - 60, exp: now + 300 } } }];
