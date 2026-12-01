# Custom game sounds (optional)

The game already makes its own funny shouts, air horns and drum hits in the browser, so this folder can stay empty.

To use your own recordings, put audio files here and list them in `manifest.json` (name of the moment -> file name, for example `{ "cut": "cut.mp3" }`). A listed file replaces the built-in sound. `.mp3`, `.ogg` and `.wav` all work. Keep them short (under 3 seconds). Only use recordings you have the right to use: famous meme clips are usually copyrighted.

| Name in manifest.json | When it plays |
|---|---|
| `six` | Someone rolls a 6 |
| `one` | You roll a 1 |
| `enter` | A token leaves the yard and enters the board |
| `cut` | A token is cut (sent back to the yard) |
| `gotCut` | Your token is cut |
| `home` | A token reaches home |
| `win` | You win the game |
| `lose` | You lose the game |
| `threeSixes` | Three sixes in a row: the turn is lost |
| `skip` | Your turn is skipped (no move possible or time ran out) |
| `turn` | It is your turn |
| `dice` | The dice roll |
| `step` | A token moves one square |
| `click` | A button is pressed |
| `reward` | A reward or achievement |

Example: save a clip as `apps/web/public/sounds/cut.mp3`, set `manifest.json` to `{ "cut": "cut.mp3" }`, rebuild and redeploy, and it plays whenever a token is cut.
