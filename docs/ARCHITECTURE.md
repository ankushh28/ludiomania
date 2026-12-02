# Architecture

Diagrams are [Mermaid](https://mermaid.js.org): GitHub draws them in the page.

## The pieces

```mermaid
flowchart LR
  subgraph Browser
    Web["Next.js app<br/>(React, Zustand, Framer Motion)"]
    SW["Service worker<br/>(offline page only)"]
  end
  Caddy["Caddy<br/>HTTPS, www redirect"]
  subgraph Server["Game server node (Express + Socket.IO)"]
    HTTP["REST routes"]
    Sockets["Socket layer"]
    Rooms["RoomService<br/>(rooms in memory)"]
    Engine["Shared engine<br/>(packages/shared)"]
  end
  Mongo[("MongoDB")]
  Redis[("Redis (optional)<br/>room directory, RPC, adapter")]
  Resend["Resend<br/>(email)"]

  Web -->|HTTPS| Caddy --> Web
  Web -->|REST + WebSocket| Caddy
  Caddy --> HTTP
  Caddy --> Sockets
  Sockets --> Rooms --> Engine
  HTTP --> Mongo
  Rooms -->|results, snapshots| Mongo
  Rooms -. several nodes .-> Redis
  HTTP --> Resend
  Web -. imports .-> Engine
```

- **One rule engine, used twice.** `packages/shared` is pure TypeScript with no I/O. The server runs it for online games; the browser runs the same code for offline games and replays.
- **The server decides.** Clients send intents (`game:roll`, `game:move`). The server checks the turn and the rules, rolls the dice with the operating system's secure random generator, and sends back events and the new state.
- **A room lives in the memory of one node.** With `REDIS_URL` set, a directory in Redis says which node owns each room, and commands for a room are forwarded to its owner. Games are snapshotted to MongoDB every few hundred milliseconds, so another node can adopt them if one dies.

## One turn of an online game

```mermaid
sequenceDiagram
  participant P as Player's browser
  participant S as Socket layer
  participant R as RoomService
  participant E as Engine
  participant O as Other players
  P->>P: tap dice (dice starts tumbling at once)
  P->>S: game:roll
  S->>R: roll(userId)
  R->>R: is it this player's turn?
  R->>E: applyRoll(state, secureRandom)
  E-->>R: new state + events (rolled, skipped, ...)
  R->>R: record step for the replay, schedule bots and timers
  R-->>S: events, then state
  S-->>P: ack ok
  S-->>P: game:events, game:state
  S-->>O: game:events, game:state
  P->>P: animate the events one by one, announce them to screen readers
```

## When a game ends

```mermaid
flowchart TD
  A[Engine reports game over] --> B[RoomService.finish]
  B --> C["onFinish: Match saved with its replay"]
  C --> D["Coins, XP, counters, missions<br/>(atomic updates + Transaction rows)"]
  D --> E[Achievements unlocked and pushed to the player]
  B --> F[Snapshot deleted, directory entry kept until players leave]
```

## Data model

```mermaid
erDiagram
  User ||--o{ Transaction : "coin and gem ledger"
  User ||--o| AvatarImage : "profile picture"
  User ||--o{ AuthToken : "reset and confirm links"
  User ||--o{ Friendship : "requester or recipient"
  User ||--o{ Report : "reporter or target"
  User ||--o{ Activity : "one row per active day"
  User }o--o{ Tournament : "players"
  User ||--o{ AdminLog : "staff actions"
  Match }o--o{ User : "players (by id and name)"
  Tournament }o--o{ Match : "plays 1v1 rooms"
  GameSnapshot ||--|| Match : "same room code while playing"
  TournamentTemplate ||--o{ Tournament : "launch"
  Announcement }o--|| User : "created by"
  CatalogOverride }o--|| User : "updated by"

  User {
    string name
    string email
    string provider
    string role
    int coins
    int diamonds
    int xp
    bool banned
    date bannedUntil
    date deletedAt
  }
  Match {
    string code
    string mode
    json replay "rolls, moves, departures"
    date endedAt
  }
  Transaction { string kind "purchase spin daily match tournament" }
```

Deleting an account keeps the `User` row as an anonymous shell (name "Deleted player", no email or sign-in details), because the ledger, match history and other players' reports point at it.

## Where to look

| Question | File |
|---|---|
| What are the game rules? | `packages/shared/src/engine.ts` |
| How do rooms, timers and bots work? | `apps/server/src/rooms.ts` |
| How do commands reach the node that owns a room? | `apps/server/src/gateway.ts`, `lib/rpc.ts` |
| Which HTTP routes exist? | [API.md](API.md) |
| Which realtime events exist? | [SOCKETS.md](SOCKETS.md) |
| What does each setting do? | [CONFIGURATION.md](CONFIGURATION.md) |
| How does the game screen get its data? | `apps/web/src/store/game.ts` (the one place events become animations) |
