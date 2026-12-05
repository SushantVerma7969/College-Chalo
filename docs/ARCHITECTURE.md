# College Chalo architecture

College Chalo has a public, fictional prototype and an invite-only pilot application for verified Chandigarh University adults. The first real pilot is limited to approved cars and operator-confirmed stops on Corridor A. The architecture screenshots describe a possible future platform. This document records what runs today and what to prioritize next.

## What runs today

```mermaid
flowchart LR
    subgraph Demo[Public prototype]
        Site[Static host] --> UI[Fictional ride interface]
        UI --> Local[Browser transport and sql.js]
        Local --> Cache[(IndexedDB per browser profile)]
    end
    subgraph Pilot[Private pilot]
        Phone[Pilot browser] --> Proxy[Caddy HTTPS]
        Proxy --> Node[Node.js 24 HTTP service]
        Node --> DB[(SQLite on persistent disk)]
        Node --> Mail[Resend or sendmail]
    end
```

| Surface | Implementation |
| --- | --- |
| **Public prototype** | `preview/build.mjs` packages the shared HTML, CSS, JavaScript and ride rules with a fictional SQLite seed. `preview/transport.js` runs the rules in the browser with sql.js. Tabs in the same browser profile share the IndexedDB snapshot and can act as different fictional members. Separate browser profiles have separate state. The prototype needs only a static host. |
| **Local classroom server** | `npm start` runs the same ride UI with an HTTP transport, fictional profiles and a local SQLite file. Browser sessions share bookings through that server. |
| **Private pilot** | `server.ts` serves the mobile web interface and `/api/*` operations from one Node process. SQLite migrations, foreign keys and transactions protect shared ride and seat state. The pilot uses a dedicated database, HTTPS origin and invite list. Authorized reviewers and moderators have separate duties. |

### Private pilot flows

- **Identity** uses invite filtering and an email sign-in code. A separate manual decision checks the member’s campus role and age eligibility. Offering a car ride adds independent dated driver and vehicle approvals. The operator inspects licences and vehicle papers outside the app. A reviewed car photo and registration are available to the accepted participants.
- **Matching** uses configured pickup and gate stops, ride direction, a 15-minute window, approved campus communities, remaining seats and applicable preferences. Single and recurring rides share the same booking rules. Grouped date requests and seat acceptance run inside SQLite transactions.
- **Boarding** compares each phone’s reported position and accuracy with the approved stop and checks a short-lived code. The application retains arrival and boarding events and times. Raw phone positions are used for the current check. Optional expiring trip links expose the scheduled trip details and status.
- **Safety and settlement** use a phone dialler link for 112, trusted-contact email and a duty operator’s report queue. Booking notifications use an SQLite outbox with retries. An optional per-seat contribution opens the rider’s UPI app with the provider’s entered ID and amount, and the UPI app handles the transfer. The operator verifies provider payee ownership outside the app.

The database records approvals, bookings, moderation and delivery state. A consistent SQLite snapshot supports backup and restore. The pilot needs an authorized campus operator, genuine route configuration, a real mail sender, approved data-handling terms and a successful two-phone rehearsal before opening to real members. [Pilot operations](../PILOT.md) · [Staging and recovery](../deploy/STAGING.md)

## Next decisions

1. **Rehearse on one managed pilot host.** Keep Node.js and SQLite behind an HTTPS reverse proxy with persistent storage. Set the access policy and confirm the reviewer and operator accounts. Check externally reachable health, invite and revocation handling, locked-phone notifications, concurrent seat requests and off-host restore. Verify actual pickup coordinates, travel times and meeting instructions with the route owner.
2. **Connect only authorized campus records.** Agree on the roster source, adult eligibility evidence, manual approval roles and a revocation process before automating checks. Keep paper documents outside the app. Keep raw phone location out of storage, application logs and notification payloads. Agree on retention, backup expiry and an authenticated process for requests to access, correct or delete data.
3. **Validate the mobile web experience first.** The public prototype has an installable web app manifest and a service worker that caches its fictional app shell. Test home-screen behavior on target phones, then validate the private pilot over HTTPS. Keep live account, booking and review responses off service-worker caches. Evaluate opt-in web push after email delivery and support operations are proven. Test notification delivery on locked devices.
4. **Scale after the pilot provides evidence.** Retain rule-based matching on the verified corridor. Consider PostgreSQL when multiple application instances, stronger availability or managed database operations become necessary. At that point move protected assets to access-controlled managed storage if operations require it, with authenticated access and documented expiry. Preserve seat transactions and test migration and recovery before switching.

Keep the public site on fictional data while the private pilot is rehearsed. Regional expansion and a wider production launch require measured corridor demand, confirmed permissions and an operator who can support them. The current booking problem is covered by explicit matching rules and has no machine-learning dependency.
