// What a phone needs to send its bank messages to Rokda (docs/decisions.md,
// "Bank messages arrive by themselves").
export const CAPTURE_URL = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/sms-capture`;

// The forwarder sends only a message this matches, so a one-time code never
// leaves the phone. The server leaves out what is not a payment, and any code
// that gets past this (supabase/functions/sms-capture/bankSms.js).
export const ANDROID_FILTER = '(?si)^(?!.*(\\botp\\b|one.?time.?(pass|pin|code)|(verification|activation|security) code)).*(\\b(aed|inr|usd|rs|dhs?)\\b|\\b(aed|inr|usd|rs)[ .]?\\d|debited|credited)';

// The settings file "SMS to URL Forwarder" for Android imports, in the form
// its own Export writes (version 2.4.0, ForwardingConfig.toJson). The same
// `key` each time, so a second import replaces the rule, never adds to it.
export function androidRules(phoneKey) {
  return JSON.stringify([
    {
      key: 'rokda',
      sender: '*',
      is_sender_regex: false,
      sms_filter: ANDROID_FILTER,
      url: CAPTURE_URL,
      sim_slot: 0,
      template: '{"text":"%text%","receivedStamp":%receivedStamp%}',
      headers: JSON.stringify({ 'X-Rokda-Key': phoneKey }),
      retries_number: 10,
      ignore_ssl: false,
      chunked_mode: false,
      is_sms_enabled: true,
      sign_hmac_sha256: false,
      store_failed: true,
      local_mode: false,
    },
  ]);
}
