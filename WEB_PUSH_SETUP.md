# Web Push setup (browser notifications)

The web app sends browser push notifications through the existing
`send-push` Edge Function and the `notification_prefs` / `user_push_tokens`
tables it shares with mobile. Pushes carry no payload: each browser holds
two subscriptions — messages (`/sw-msg.js`) and activity (`/sw-act.js`) —
and arrival on a subscription is itself the signal, so the matching service
worker shows a kind-specific notification with the right deep link.

## One-time setup

1. **Apply the migration** (adds `platform='web'` + the `category` column):
   `supabase db push` (or apply `supabase/migrations/0027_web_push.sql`).

2. **Generate a VAPID keypair** (run this yourself — the private half is a
   secret). Any machine with Node 16+ works:
   ```sh
   node -e "const {generateKeyPairSync}=require('crypto');const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256',publicKeyEncoding:{format:'jwk'},privateKeyEncoding:{format:'jwk'}});const pub=Buffer.concat([Buffer.from([4]),Buffer.from(publicKey.x,'base64'),Buffer.from(publicKey.y,'base64')]);console.log('VAPID PUBLIC :',pub.toString('base64url'));console.log('VAPID PRIVATE:',privateKey.d)"
   ```

3. **Frontend env**: set `VITE_VAPID_PUBLIC_KEY` to the public key
   (`.env.local` for dev; the Vercel dashboard for production).

4. **Function secrets + deploy**:
   ```sh
   supabase secrets set \
     PUSH_VAPID_PUBLIC_KEY='<public>' \
     PUSH_VAPID_PRIVATE_KEY='<private>' \
     PUSH_VAPID_SUBJECT='mailto:you@example.com'
   supabase functions deploy send-push
   ```

5. **Webhooks** (Supabase Dashboard → Database → Webhooks), same two the
   mobile push already needs:
   - `messages` INSERT → the `send-push` URL
   - `notifications` INSERT → the `send-push` URL

## Testing

1. Open the site, sign in, go to Settings → Notifications, and flip on
   “Notify me in this browser”. Accept the browser permission prompt.
2. From another account (or device), send yourself a message: a “New
   message” notification should arrive and open the inbox on tap.
3. Trigger activity (a like, comment, or request): a “New activity”
   notification should open the notifications page.

## Notes

- Push is strictly opt-in: nothing is registered until the Settings
  switch is flipped, and `push_enabled=false` stops all delivery.
- Expired subscriptions prune themselves (the function deletes endpoints
  the push service reports as gone).
- Disabling on one device removes only that device's registrations, but
  `push_enabled` is account-wide: turning push off anywhere pauses
  delivery everywhere until it is turned back on.
- iPhone Safari only supports Web Push in installed web apps (Add to
  Home Screen, iOS 16.4+). Unsupported browsers get an explanatory note
  instead of the toggle.
- Without the VAPID secrets, Expo (mobile) pushes still send and web
  subscriptions are skipped with a log line.
