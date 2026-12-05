# College Chalo

College Chalo helps verified adult Chandigarh University students, faculty and staff share car rides for their campus commute. A commuter can save their pickup, campus gate and schedule, then request seats on compatible trips in either direction.

**[Try the public prototype](https://college-chalo-cu.agilecherry8.chatgpt.site/)**

## Project status

| | Current state |
|---|---|
| **Public prototype** | Try Corridor A with fictional accounts, stops and rides. Bookings are stored in your browser profile. |
| **Private V1 pilot** | The application is implemented for invited, verified Chandigarh University members aged 18 and older. Before real onboarding, the campus operator must confirm the stops, approve pilot operation and complete a hosted two-phone rehearsal. |
| **Expansion plan** | Kharar and Morinda are targeted for March 2027, subject to route and operating approval. Chandigarh, Panchkula and Ludhiana are later phases. |

## Try a fictional booking

Open the [public prototype](https://college-chalo-cu.agilecherry8.chatgpt.site/) and choose **Priya · Faculty**. Use **Switch demo account** to move between passenger and driver, or open two tabs in the same browser profile to show both views together.

1. In Priya’s **Find a ride**, choose **GBP Crest → CU Gate No. 2** for tomorrow at **08:00 IST** and select **Find matching rides**. Meera’s sample car has two passenger seats. Turn on **Women-only rides** and search again if you want to try that filter.
2. Select **Request one seat** on Meera’s offer. Switch to **Meera · Faculty**, open **My trips**, and select **Accept**.
3. Switch back to Priya to see **Accepted**. The two profiles can also simulate checking in and completing the trip.

The sample ride follows tomorrow’s date in India. For a student booking, choose **Kabir · Student** and request a seat on Simran’s 08:05 ride. Compatible browsers can install the prototype through **Install College Chalo** or the browser’s home-screen action. Use fictional details throughout.

## How the private pilot works

| Stage | What a member can do |
|---|---|
| **Join** | Confirm you are 18 or older and sign in with a single-use email code. A designated reviewer confirms campus role and adult eligibility. Drivers need separate manual approvals for their actual licence and specific car, based on its papers, registration and photo. |
| **Match** | Choose a confirmed Corridor A pickup and supported campus gate. Trips match within 15 minutes. Students ordinarily ride with students, and faculty and staff form one group. Faculty may opt into carrying students after the campus operator enables that option. |
| **Book recurring trips** | Drivers can publish one car journey or repeat it daily or on selected weekdays for up to four weeks. Riders choose the dates they want from the same provider’s offer. |
| **Meet and board** | Accepted participants see the approved registration number and car photo, meeting instructions and duty contact. Both phones supply location within 150 metres of the configured pickup. The driver gets a six-digit code valid for two minutes and the passenger enters it to board. |
| **Share costs** | When the provider has set a per-seat contribution and entered a UPI ID, the passenger can review the amount and open their own UPI app from the booking. The transfer goes directly to the provider. The platform fee is zero and V1 carries no ads. |
| **Finish or get help** | Drivers can complete a boarded trip after its scheduled end. Profiles show a simple completed-ride count. SOS opens the 112 dialler and sends email alerts to saved trusted contacts. A trip link can be shared with limited details and an automatic expiry. The duty operator handles reports and private data requests. |

The campus operator must clear the direct cost-sharing arrangement with the competent Punjab transport authority and insurers before real use. Vehicles in V1 are cars. Bikes are a later decision pending clarification of the applicable Punjab rules. [Pilot operating guide](PILOT.md) · [Architecture and roadmap](docs/ARCHITECTURE.md)

## Run locally

Use **Node.js 24**. The server uses Node’s built-in SQLite support and runs directly from the checkout.

```sh
git clone https://github.com/ShreyanshGaur24/College-Chalo.git
cd College-Chalo
npm start
```

Open **http://127.0.0.1:3030**. For this server-based demo, use a normal window for Meera and a private window for Priya. They get separate sign-in cookies and share one SQLite database. The database persists across restarts. For a fresh rehearsal, use a new path such as `DB_PATH=data/rehearsal-02.sqlite npm start`.

To build the public browser version, run `node preview/build.mjs` and serve `dist/` at the root of a static host. The build verifies the downloaded sql.js engine checksum. For an offline build, point `SQL_JS_PATH` at a cached copy of that engine.

## Verification

The check commands below cover the server and browser experiences. Browser suites use fictional identities and local mail delivery. The private pilot additionally requires a hosted two-phone rehearsal with the approved staging configuration. [Current CI](https://github.com/ShreyanshGaur24/College-Chalo/actions/workflows/checks.yml)

```sh
npm run build
npm test

# Browser suites, from a Python virtual environment
python -m pip install playwright==1.56.0
python -m playwright install --with-deps chromium
python tests/staging.py
python tests/browser.py
node preview/build.mjs
python tests/preview.py
```

## Before inviting CU commuters

- **Campus team** designates the operator, reviewers, duty contact and coverage. Review the participant terms and privacy notice with the campus and legal teams. Confirm evidence handling, retention and privacy-request ownership. [Draft terms](static/terms.html) · [Draft privacy notice](static/privacy.html)
- **Route team** visits each proposed Corridor A pickup and campus gate. Record authorized stopping points, verified coordinates, realistic travel times and exact meeting instructions before opening any pickup.
- **Technical team** provisions HTTPS and persistent storage, configures an authorized email sender and runs the two-phone rehearsal. Rehearse boarding, SOS, locked-phone notifications and off-host backup recovery. [Private staging guide](deploy/STAGING.md)
