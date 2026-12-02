# Nine-Box Talent Calibration

[![CI](https://github.com/davecthomas/nine-box/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/davecthomas/nine-box/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/davecthomas/nine-box)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Hosting%20%C2%B7%20Functions%20%C2%B7%20Firestore-ffca28?logo=firebase&logoColor=black)

A web app where reviewers place each person on a nine-box grid (performance × potential) for a calibration date. Each person's dev manager makes the final call; the app marks that manager's placement in the Compare input table, and the Final call tab shows one grid with each person where their manager placed them, plus a list of people still waiting on their manager.

## Features

- **My grid:** each reviewer drags people onto the grid. A dot marks the exact spot, and labels move aside with a line back to their dot so names don't cover each other.
- **Compare input:** every reviewer's placements on one grid, plus a table with 1–100 performance and potential scores, the average and the spread, sorted by score or disagreement.
- **Final call:** each person where their manager placed them, and who is still waiting on their manager.
- **Calibration notes:** one per person per date, saved as you type.
- **Discussion timer:** a 2-minute timer on the Compare tab, with +1 minute.
- **Reviewer links:** open straight into one reviewer's grid.
- **Calibration links:** open a saved date straight on its Compare input or Final call tab (`?date=2026-11-17&tab=final`).
- **Export:** copy or download any grid as a PNG, or download a PDF with the grid and the notes.

## Stack

- Front end: React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, lucide icons
- Hosting: Firebase Hosting
- API: Hono, served by one Cloud Function (`api`) in production and by Node locally
- Database: Firestore in production; a JSON file in `.data/` locally
- Sign-in: Firebase Authentication with Google

## Architecture

### System

The browser app and the API are one Firebase project. Locally, the same Hono app runs under Node and keeps data in a JSON file.

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>views · TanStack Query · src/lib/api.ts"]
  end

  subgraph Google["Firebase and Google Cloud"]
    Auth["Firebase Auth<br/>Google sign-in"]
    Hosting["Firebase Hosting<br/>dist/"]
    Fn["Cloud Function: api<br/>Hono app, server/app.ts"]
    Secret[("Secret Manager<br/>NINEBOX_CONFIG")]
    FS[("Firestore<br/>calibrations/{date}/placements<br/>calibrations/{date}/notes<br/>managers")]
    CloudId["Cloud Identity API<br/>Google Group check"]
  end

  subgraph Local["Local: npm run dev"]
    Vite["Vite :5173<br/>proxies /api"]
    Node["Node :8787<br/>server/dev.ts, same Hono app"]
    People["config/people.json"]
    Json[("MemoryStore<br/>.data/store.json")]
  end

  SPA -->|Google popup| Auth
  SPA -->|"page, assets, /api/** with __session"| Hosting
  Hosting -->|"rewrite /api/**"| Fn
  Fn -->|"verify ID token, issue and check session cookie"| Auth
  Fn -->|"group membership, at sign-in only"| CloudId
  Fn -->|people config| Secret
  Fn -->|FirestoreStore| FS

  SPA -.->|dev| Vite
  Vite -.-> Node
  Node -.->|people config| People
  Node -.-> Json
```

### Data model

People come from the config. Placements, notes and manager changes go through the `Store` interface (`server/store.ts`), which has one implementation for Firestore and one for local JSON and tests.

```mermaid
classDiagram
  direction LR

  class AppConfig {
    reviewers: Reviewer[]
    employees: Employee[]
  }
  class Reviewer {
    name: string
    manager: boolean
    fullView: boolean
  }
  class Employee {
    name: string
    manager: string
  }
  class Calibration {
    id: string
    updatedAt: string
    placements: number
  }
  class Placement {
    reviewer: string
    employee: string
    box: BoxId
    x: number
    y: number
    also: BoxId[]
    updatedAt: string
  }
  class Note {
    employee: string
    text: string
    updatedAt: string
  }
  class BoxId {
    <<enumeration>>
    potential-gem
    high-potential
    star
    inconsistent
    core-player
    high-performer
    risk
    average-performer
    solid-performer
  }

  class Store {
    <<interface>>
    managerOverrides()
    setManager(employee, manager)
    calibrations()
    deleteCalibration(id)
    placements(cal)
    place(cal, placement) updatedAt
    unplace(cal, reviewer, employee)
    clearReviewer(cal, reviewer)
    notes(cal)
    setNote(cal, employee, text) updatedAt
  }
  class FirestoreStore {
    -db: Firestore
    +create(databaseId)$ FirestoreStore
  }
  class MemoryStore {
    -file: string
  }

  AppConfig "1" *-- "1..8" Reviewer
  AppConfig "1" *-- "1..*" Employee
  Employee "*" --> "0..1" Reviewer : manager
  Calibration "1" o-- "*" Placement
  Calibration "1" o-- "*" Note
  Placement "*" --> "1" Reviewer : reviewer
  Placement "*" --> "1" Employee : employee
  Placement --> BoxId : box, also
  Note "*" --> "1" Employee : employee
  Store <|.. FirestoreStore
  Store <|.. MemoryStore
  Store ..> Calibration
  Store ..> Placement
  Store ..> Note
```

A placement is keyed by date, reviewer and person, so each reviewer has at most one spot for each person on each date. A note is keyed by date and person.

### Saving a placement

What happens when a reviewer drops a name on their grid, deployed:

```mermaid
sequenceDiagram
  autonumber
  actor R as Reviewer
  participant G as GridView
  participant Q as usePlacements<br/>(src/lib/store.ts)
  participant H as Firebase Hosting
  participant A as Hono app<br/>(Cloud Function api)
  participant S as FirestoreStore
  participant F as Firestore

  R->>G: drop a name on the grid
  G->>G: spotAt(x, y) gives box, x, y, also
  G->>Q: place(reviewer, employee, spot)
  Q->>Q: show the new spot right away
  Q->>H: PUT /api/calibrations/{date}/placements/{reviewer}/{employee}
  H->>A: rewrite /api/** to the api function
  A->>A: requireUser checks the __session cookie
  A->>A: check date, reviewer and person against the people config
  A->>A: validate body: box, x and y in -0.5..1.5, also
  A->>S: place(date, placement)
  S->>F: batch: touch calibrations/{date}, set placements/{reviewer, employee}
  F-->>S: write time
  S-->>A: updatedAt
  A-->>Q: 200 Placement
  Q->>H: GET /api/calibrations/{date}/placements
  H-->>Q: every reviewer's placements
  Q->>Q: drop the local copy, show "Saved"
  Note over Q,H: Open tabs poll this GET every 4 s
  alt the save fails
    A-->>Q: 400, 401 or 500
    Q->>G: undo the move, show "Couldn't save that move. Try again."
  end
```

## Your data

The repo holds no data. Everything about your people stays on your machine or in your own Firebase project, and git ignores all of it:

| What | Where | Ignored by |
|---|---|---|
| Reviewers and the people being calibrated | `config/people.json` | `.gitignore` |
| Local placements, notes and manager changes | `.data/store.json` | `.gitignore` |
| Sign-in settings (your Google Group and email domain) | `.env`, `functions/.env` | `.gitignore` |
| Your Firebase project ID | `.firebaserc` | `.gitignore` |

### 1. Add your people

```sh
cp config/people.example.json config/people.json
```

Then edit `config/people.json`:

```json
{
  "reviewers": [
    { "name": "Avery", "manager": true, "fullView": true },
    { "name": "Blake", "manager": true },
    { "name": "Casey" }
  ],
  "employees": [
    { "name": "Person One", "manager": "Avery" },
    { "name": "Person Two", "manager": "" }
  ]
}
```

- `reviewers`: everyone who gives input, at most 8. Names must be unique.
  - `manager: true` means they can be someone's manager.
  - `fullView: true` means their reviewer link opens the whole app (every vote, Compare and Saved) with their name picked, instead of only their own grid.
  - Each reviewer gets a color from a fixed palette, in the order listed. The palette is checked for color-blind readers in light and dark mode.
- `employees`: the people being calibrated. Each has a default `manager`, which must be a reviewer with `manager: true`, or `""` for none.

The local server reads the file at start, so restart `npm run dev` after editing it. Placements, notes and manager changes are made in the app. Manager changes are saved per calibration and override the default from this file.

### 2. Deployed: store the same file as a secret

In production the file's contents live in the `NINEBOX_CONFIG` secret in Secret Manager, never in the repo:

```sh
npx firebase functions:secrets:set NINEBOX_CONFIG --data-file config/people.json
npx firebase deploy --only functions
```

Run both commands again whenever the people change.

### 3. Set who can sign in

```sh
cp .env.example .env                       # local
cp functions/.env.example functions/.env   # deployed
```

Set `ACCESS_GROUP` to the Google Group whose members may sign in, and `ALLOWED_DOMAIN` to your Google Workspace email domain. Sign-in stays closed until both are set.

## Sign-in

People sign in with a Google account on `ALLOWED_DOMAIN`. Only members of the Google Group in `ACCESS_GROUP` (`functions/.env`) get in, so access is managed in Google Groups.

1. The browser signs in through a Firebase Auth Google popup. The popup also asks for read access to Google Groups.
2. It sends the Firebase ID token and the Google access token to `POST /api/auth/session`.
3. The server checks that the ID token is fresh, came from Google sign-in, and has a verified email on `ALLOWED_DOMAIN`. It checks that the access token belongs to the same person. Then it asks Google's Cloud Identity API, using that person's own token, whether they are in the group.
4. Only then does it issue a Firebase session cookie (`__session`, the only cookie Firebase Hosting passes to functions). Sessions last 12 hours. Removing someone from the group takes effect when their session ends.

Sign-in is always on when deployed. Locally it is off unless `NINEBOX_AUTH=on`.

## Run locally

```sh
npm install
cp config/people.example.json config/people.json   # then add your people (see Your data)
npm run dev
```

Open http://localhost:5173. The API runs on port 8787 and Vite forwards `/api` to it. Data is stored in `.data/store.json`; delete it to start over.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

`npm test` runs the API tests against the in-memory store. CI (`.github/workflows/ci.yml`) runs all three on every push to `main` and on every pull request.

`npm run test:firestore` runs the same tests against real Firestore, in a separate database called `nine-box-test` that it empties before and after. It never touches the default database, which holds the real data. One-time setup:

```sh
gcloud firestore databases create --database=nine-box-test --location=nam5 --project=<project-id>
gcloud auth application-default login
```

The project comes from `.firebaserc` (set by `firebase use`) or `GOOGLE_CLOUD_PROJECT`. Set `NINEBOX_FIRESTORE_DATABASE` to use a different test database.

## API

All routes are under `/api`. With sign-in on, every route except `/auth/*` and `/health` needs a session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/auth/me` | Whether sign-in is on, and who is signed in |
| POST | `/auth/session` | Turn a Google sign-in into a session: `{ "idToken", "accessToken" }` |
| POST | `/auth/logout` | Sign out |
| GET | `/config` | Reviewers and people, with each person's current manager |
| PUT | `/managers/:employee` | Set a person's manager: `{ "manager": "Name" }`, or `""` for none |
| GET | `/calibrations` | Saved calibration dates with placement counts |
| DELETE | `/calibrations/:date` | Delete a date and all its placements |
| GET | `/calibrations/:date/placements` | Every reviewer's placements for a date |
| PUT | `/calibrations/:date/placements/:reviewer/:employee` | Save a placement: `{ "box", "x", "y", "also"? }`. See below. |
| DELETE | `/calibrations/:date/placements/:reviewer/:employee` | Remove one placement |
| DELETE | `/calibrations/:date/placements/:reviewer` | Remove all of a reviewer's placements for a date |
| GET | `/calibrations/:date/notes` | Calibration notes for a date: `[{ "employee", "text", "updatedAt" }]` |
| PUT | `/calibrations/:date/notes/:employee` | Save a person's note: `{ "text" }`, at most 5,000 characters. Blank text deletes it |

Dates are `YYYY-MM-DD`. A placement is a dot, stored as a fraction of its box's field (the area below the title), so the grid renders the same at any screen size. `box` is the box under the dot. A dot may sit over a box's title or on a box line, so `x` and `y` can fall a little outside 0 to 1 (the API accepts -0.5 to 1.5). `also` lists the other boxes within 14px of the dot, so a dot on a line counts in both boxes. On screen each name is a label beside its dot; `shared/labels.ts` moves labels apart and draws a leader line back to the dot when a label has to move.

## Export

Each grid (My grid, Compare input, Final call) can be copied or downloaded as a PNG, or downloaded as a PDF. The PDF is US Letter, always in light colors so it prints well: the grid on the first page, then the calibration notes for everyone on that grid who has one, by name, with where they sit. On a reviewer link, where notes aren't shown, the PDF holds the grid alone. It uses jsPDF, loaded on first use, with the built-in Helvetica font, so characters that font can't show (emoji, non-Latin scripts) print as "?" (`shared/pdfText.ts`).

## Reviewer links

`/?reviewer=Avery` opens straight into that reviewer's grid, plus the Final call tab with each person where their manager placed them, and shows nothing else: no other reviewers, no Compare tab, and no sign of how other reviewers placed people. Add `&date=2026-11-20` to open a given calibration date. A reviewer with `fullView: true` gets the whole app instead, with their name picked. The Saved calibrations tab lists a link for each reviewer. These links are a convenience, not access control: anyone signed in can open the plain link.

## Scores

The Compare tab turns each placement into two scores from 1 to 100 across the whole grid: performance (left to right) and potential (bottom to top). Each box covers a third of each axis, so 33 and 67 are the box lines. A name can't reach the grid's outer edge, so the outer box on each side is stretched until the farthest a name can go reads 1 or 100. A reviewer's overall score is the average of the two. For each person the table shows every reviewer's dot on a small grid and on a 1–100 line, the average score, and the spread between the highest and lowest score. The code is in `shared/scores.ts`.

## Deploy (Firebase)

One-time setup, in a Google Cloud project owned by your Google Workspace:

1. Create a Firebase project on that Google Cloud project and move it to the Blaze plan. Cloud Functions and Secret Manager need Blaze.
2. Set the OAuth consent screen to Internal.
3. Authentication: turn on the Google provider. Add any custom domain under Authorized domains.
4. Firestore: create the default database in Native mode.
5. Enable the Cloud Identity API in the project.
6. Add a Web app under Project settings, so Hosting can serve the web config.
7. Point the CLI at the project, and store the people config as a secret:

   ```sh
   npx firebase login
   npx firebase use --add <project-id>
   npx firebase functions:secrets:set NINEBOX_CONFIG --data-file config/people.json
   ```

8. Create `functions/.env` from `functions/.env.example` (see Your data).

Then deploy everything: Hosting, the `api` function, and Firestore rules.

```sh
npm run deploy
```

`firebase.json` builds both parts before upload. Hosting sends `/api/**` to the `api` function and everything else to the SPA. Firestore rules block all browser access; only the function reads and writes data.

After you change `config/people.json`, set the secret again and redeploy the function (see Your data).

## Local-only files

`artifact/` is gitignored, for any single-file build of the app that embeds real names. Keep it out of the repo.

## License

[MIT](LICENSE)
