# Recording the example letter

The start page and `letter/#demo` show one example letter. Until you record it, it's a typed placeholder.
Writing it takes about five minutes, the rest another five.

**The example is public.** Everyone who visits the site sees it, and it's in the repository.

## 1. Start

On the Mac, in the project folder:

```bash
npm run dev
```

The terminal shows a line starting with `Network:`. On the iPad (same Wi-Fi), open that address in Safari with `write/` at the end,
for example `http://192.168.1.20:5173/write/`. Type the `http://`.

Start a **New letter** and call it **Example**. The name isn't published, it only decides how the file is called.
If you already have a letter called Example, take another name and use it below.

## 2. Settings

- **Format:** portrait. It fits a phone and the start page.
- **Front:** any ready-made card, for example *Winter night*. Write “For you” on it, or leave it. No photo.
- **Back:** *Fountain pen*, size *M*, *Navy*. Only the Pencil, no typed text.
- **Length:** one page, about 9 to 12 lines, 40 to 70 words. Stay between the dashed lines at the sides, and leave a line
  free after the greeting. Don't add space at the bottom.

Write as big as the lines suggest. On a phone the sheet is only about 6 cm wide, so small writing gets hard to read.

## 3. What to write

Something a stranger is glad to read, in your own words. Three ideas to start from:

**A – a normal letter** (59 words)

> Hi,
>
> I wanted to write you a proper letter for once, not another message. It took me about five minutes, and I crossed out one word.
>
> You can see how I wrote it: where I was quick, and where I had to think about the next word.
>
> Now it's your turn. Who hasn't heard from you in a while?

**B – short and warm** (45 words)

> Hello you,
>
> this is my real handwriting. It isn't very neat, but it's mine.
>
> I think that's why letters are nice. Somebody sat down, took a pen and thought of you for a few minutes.
>
> That's all I wanted to say. Have a good day!

**C – a thank-you** (53 words)

> Dear friend,
>
> thank you for the coffee, for listening, and for not saying “I told you so”.
>
> I never say these things out loud, so I'm writing them down. It's easier with a pen in my hand.
>
> Next time the coffee is on me. And the cake too, if you still have room.

Only write what's true: text A says you crossed something out, so do it or leave the sentence away.

**Leave out:** names (also yours, unless you want it there), addresses, phone numbers, places, dates, and anything about a real person.
A small drawing at the end is nice.

## 4. Writing

Take your time. The replay always takes 20 to 30 seconds: pauses are cut to almost nothing, only the rhythm inside the strokes stays.
So you can stop, think and drink something in between. Undo and the eraser are fine too, what's gone isn't replayed.

Everything is shown in the order you wrote it. If you add something above later, it also appears later.

Look at it with **Preview**. The line at the edge of the screen should say it's saved *in this browser and on the computer*.
If it only says *in this browser*, the Mac wasn't reachable: check the Wi-Fi and draw one more dot.
You don't have to press **Save**.

## 5. Make it the example

On the Mac, in the same folder, in a second terminal window:

```bash
node scripts/use-recording.mjs letters/drafts/example.json
```

It takes this one letter, leaves out its link, name and dates, and writes `examples/demo.json`.
It stops if there is no handwriting or if there are photos, and says what else looks odd.
Add `--dry-run` to only check. The greeting is “Something landed for you, friend.”; `--name "…"` changes the last word.

**Written somewhere else?** Use **Download backup** in the list on the write page, bring the file to the Mac (AirDrop) and name the letter:

```bash
node scripts/use-recording.mjs ~/Downloads/letters-backup-2027-01-01.json --letter "Example"
```

The other letters in the backup aren't used or shown. Delete the backup file afterwards, it can be read by anyone who has it.

## 6. Check

- `http://localhost:5173/`: the letter writes itself, once
- `http://localhost:5173/letter/#demo`: front, turning, replay
- both once on a phone, with the address from step 1
- `node scripts/use-recording.mjs --status` says `RECORDED`

Read it one last time as if a stranger had it. Then commit `examples/demo.json`, and only that file.

## Not happy with it?

Open **Example** again, press **Clear** on the back, write it again and repeat step 5. The new one replaces the old one.
Once it's committed, the old one stays in the git history, so check before you commit.

`npm run demo` makes the typed placeholder. It never overwrites a recording unless you add `-- --force`.
