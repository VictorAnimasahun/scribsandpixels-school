# Nudge lesson ideas: real engineering from a live platform

Started 16 Dec 2026 at Victor's request. This is **source material, not finished lessons**: real problems from a live school platform (a Laravel app with real students, built with an AI assistant), how each was found, what fixed it and what the fix cost. Week writers can turn an entry into a lesson, a sandbox, a quiz question or a nudge.

**This repository is public.** Never add server names, accounts, paths to keys, student details, or a weakness that is still open on the live platform. Describe the problem and the method, not the address.

**"Systems" here** means the parts under the app's own logic: processes, files, clocks, locks, networks, databases and the shell. The platform is a web app, so there is no kernel or C work in these notes.

## How to use an entry
- It follows the production track's loop: **build → break on purpose → watch it fail → fix → explain the tradeoff** (`src/content/courses/fullstack-ml/production-track.md`).
- "Fits" names the week in `course.ts` where it belongs. The platform uses PHP and MySQL; translate to Python, Django and Postgres for the lesson.
- **Nudge idea** is a one-line prompt for the learner, something Nudge could show on a day that topic is due. None are wired into the app yet.
- Labs marked **Run** were run on 16 Dec 2026 and printed the output shown.

## The method used every time
1. **Reproduce it as the user.** Same page, same screen size, same account type. A report is a symptom, not a cause.
2. **Ask which layer is lying.** Browser, network, web server, code, database, disk or clock? Find one test that splits the list in half.
3. **Read the history.** `git log` and `git blame` often show when it started and why the code looks that way.
4. **Say the cause in one sentence, with evidence.** If you can't, you have a guess. Label it as one.
5. **Fix the cause, then look for its relatives.** The same mistake is usually in the next file too.
6. **Prove it.** Run the automatic tests, then use the real page in a real browser. Passing tests and "the page returned 200" don't show that a button can be seen.
7. **Ship it, check live, write it down.** The note is for whoever meets the next problem, including you.

## The toolbox
| Tool | What it's for | Everyday picture |
|---|---|---|
| `git status`, `git log`, `git show` | What changed, when and why | The shop's ledger |
| Automated tests (Pest here, `pytest` in Django) | Rules that must never break again | A checklist before the bus leaves |
| The same tests on the real database engine | Catches what the small local database lets through | Rehearsing in the actual hall |
| Headless Chrome driven by a script | Click through as a student and take screenshots | A mystery shopper |
| A smoke check that opens every page | Finds broken pages after a deploy | Switching on every light after rewiring |
| `rsync` over SSH | Copy only what changed to the server | Moving only the new stock |
| A shell script with `set -euo pipefail` | The deploy, the same way every time | A pilot's checklist that stops at the first "no" |
| cron + a scheduler | Run work at set times | An alarm clock for the server |
| Transactions, row locks, unique keys | Two people, one seat | One key for one room |
| `ffmpeg` as a child process | Join and convert audio | Hiring a specialist for one job |

---

## Case 1: Two students, one slot
**Fits:** Week 20 (transactions and concurrency), Week 21 (testing the race).

- **Problem:** two students book the same mentor time in the same second. Each request checks "is it free?", both hear "yes", and both save.
- **How to spot it:** look for *check, then act*, with a gap between. It almost never fails on your laptop, because you are one person.
- **Fix used:** open a transaction, lock the **mentor's** row, check again, then insert. The booking row can't be locked, because it doesn't exist yet. So you lock something that does exist and that both requests must pass through.
- **Tradeoff:** bookings for one mentor now queue behind each other. That's fine at this size. A unique key on (mentor, time) is cheaper, but only works when slots are fixed and never overlap.
- **Lesson idea:** reproduce the double booking with two threads, then fix it twice: once with a lock, once with a unique key. Write down which you'd choose and why.
- **Nudge idea:** "Two people press Book at the same second. What does your code do?"

**Run: the race, then a unique key** (Python, standard library only)
```python
import os, sqlite3, tempfile, threading

def book(safe):
    path = os.path.join(tempfile.mkdtemp(), "clinic.db")
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE booking (slot TEXT, who TEXT)")
    if safe:
        db.execute("CREATE UNIQUE INDEX one_per_slot ON booking (slot)")
    db.commit()
    both_checked = threading.Barrier(2)   # makes the unlucky timing happen every time

    def student(name):
        con = sqlite3.connect(path, timeout=5)
        free = con.execute("SELECT COUNT(*) FROM booking WHERE slot='10:00'").fetchone()[0] == 0
        both_checked.wait()
        if free:
            try:
                con.execute("INSERT INTO booking VALUES ('10:00', ?)", (name,))
                con.commit()
            except sqlite3.IntegrityError:
                pass   # the other student won: offer another time
        con.close()

    threads = [threading.Thread(target=student, args=(n,)) for n in ("Ada", "Bola")]
    [t.start() for t in threads]; [t.join() for t in threads]
    return db.execute("SELECT COUNT(*) FROM booking").fetchone()[0]

print("no rule:", book(False), "bookings for one slot")
print("unique key:", book(True), "booking for one slot")
```
```text
no rule: 2 bookings for one slot
unique key: 1 booking for one slot
```

## Case 2: The double click that starts two exams
**Fits:** Week 20, Week 22 (idempotency).

- **Problem:** a student double-clicks Start, or opens two tabs. Two attempts, two clocks, answers split between them.
- **Fix used:** an `open_key` column (student + test) with a **unique** rule. It is filled while the attempt is open and emptied when it's submitted; many empty values are allowed. The second start is refused by the database, and the code catches that and returns the first attempt.
- **Why it's good:** the rule lives in the one place every request passes through. Disabling the button in the browser helps, but is only a courtesy.
- **Related:** submitting is also safe to repeat. The code locks the attempt, sees it's already submitted and returns it unchanged. That is **idempotency**: doing it twice has the same result as doing it once.
- **Lesson idea:** list the buttons in your job board. For each, write what happens if it's pressed twice.
- **Nudge idea:** "Press your own Submit button twice, fast. What got saved?"

## Case 3: A reminder must go out once
**Fits:** Week 22 (background work).

- **Problem:** a job runs every five minutes to send class reminders. If one run is slow, the next starts while it's still working. Does everyone get two emails?
- **Fix used:** *claim before you send*. Insert a row saying "this person, this class, this reminder". A unique rule lets only one run succeed, and only the winner sends. If sending fails, the claim is removed, the failure is recorded and a later run tries again.
- **Second guard:** the scheduler won't start a job whose last run is still going.
- **Tradeoff:** if the program dies after claiming but before sending, nobody gets that reminder. Claiming *after* sending would risk two. Messages between systems can't promise "exactly once", so you choose which mistake you prefer. For a class reminder, one missed is rare and two looks careless. For a payment you'd design differently.
- **Nudge idea:** "Your job crashed halfway. Will running it again help, or hurt?"

**Run: four overlapping runs, one email**
```python
import os, sqlite3, tempfile, threading

path = os.path.join(tempfile.mkdtemp(), "jobs.db")
db = sqlite3.connect(path)
db.execute("CREATE TABLE sent (student TEXT, class_at TEXT, UNIQUE (student, class_at))")
db.commit()
emails = []

def run():
    con = sqlite3.connect(path, timeout=5)
    claimed = con.execute("INSERT OR IGNORE INTO sent VALUES ('Ada', 'Mon 18:00')").rowcount == 1
    con.commit()
    if claimed:
        emails.append("Ada: class at 18:00")
    con.close()

jobs = [threading.Thread(target=run) for _ in range(4)]
[j.start() for j in jobs]; [j.join() for j in jobs]
print(len(jobs), "runs,", len(emails), "email")
```
```text
4 runs, 1 email
```

## Case 4: Don't hold the lock while you wait
**Fits:** Week 20, Week 29.

- **Problem:** an AI marks a student's essay. That call can take many seconds, and a teacher may mark the same essay meanwhile. Whose mark wins?
- **Tempting mistake:** lock the row, call the AI, save, unlock. Everyone else waits on a stranger's server.
- **Fix used:** call the AI with **no lock**. Then open a short transaction, lock, look again, and if a teacher has marked it, keep the teacher's mark.
- **Rule to remember:** *lock late, look again, let go quickly.* Never do network work while holding a database lock.
- **Design point:** when the AI fails or gives no clear score, the work goes to a person. It never becomes a zero.
- **Nudge idea:** "What is your code holding while it waits?"

## Case 5: The 30-second recording that became 2 seconds
**Fits:** Week 10 (async), Week 29 (concurrency without threads).

- **Symptom:** a student records a full answer. It plays back fine, then the review page has a two-second clip.
- **Cause:** every recorder put its audio in **one shared list**. The browser delivers the audio only after recording stops, slightly later. By then the next task had emptied the list for itself, so the first recording was built from the second one's data.
- **Fix:** each recorder gets its own list, carried with that recorder. Also refuse to start a second recording while one is running.
- **The lesson inside:** JavaScript runs one thing at a time and you can *still* have a race. Any "later" callback that reads a shared variable is a suspect.
- **How it was found:** the first fix (clicks landing too early) was real but not the whole story. The second report led to the deeper cause. A fix that explains only some of the symptoms is not finished.
- **Nudge idea:** "Find one variable in your code that two callbacks share."

**Run: the same bug in Python's asyncio**
```python
import asyncio

async def record(task, seconds, chunks, saved):
    chunks.extend([task] * seconds)
    await asyncio.sleep(0.01)            # the "stopped" event arrives a little later
    saved[task] = chunks.count(task)

async def shared():
    saved, chunks = {}, []
    first = asyncio.create_task(record("task 1", 30, chunks, saved))
    await asyncio.sleep(0)               # task 1 has recorded, its save is still waiting
    chunks.clear()                       # task 2 "starts fresh" with the same list
    await record("task 2", 2, chunks, saved)
    await first
    return saved

async def private():
    saved = {}
    await asyncio.gather(record("task 1", 30, [], saved), record("task 2", 2, [], saved))
    return saved

print("shared list: ", asyncio.run(shared()))
print("private lists:", asyncio.run(private()))
```
```text
shared list:  {'task 1': 0, 'task 2': 2}
private lists: {'task 1': 30, 'task 2': 2}
```

## Case 6: Whose clock is it?
**Fits:** Week 10, Week 19 (never trust the browser), Week 32.

- **Problem:** a timed exam. If the browser owns the clock, a refresh gives more time, a sleeping laptop stops it, and anyone can edit it.
- **Design used:** the server stores one fact, the **deadline**. The browser only draws a countdown, corrected every time an answer is saved. Late saves get a 30-second grace period for slow networks, then the server refuses them and submits what it has.
- **Small but clever:** if the student vanishes, nothing has to "fire" at the deadline. The server closes the attempt the next time anyone touches it, and records the submit time as the deadline.
- **Tradeoff:** an abandoned attempt can stay "open" in the database until someone looks. Reports must allow for that.
- **Lesson idea:** build a countdown that subtracts one each second, put the laptop to sleep, and watch it lie. Rebuild it from a deadline.
- **Nudge idea:** "Store the deadline, not the seconds left."

## Case 7: The network drops in the middle of an exam
**Fits:** Week 8 (localStorage), Week 10, Week 32 (graceful degradation).

- **Design used:** each answer goes into a "not sent yet" list kept in the browser, then to the server. An answer leaves the list only when the server confirms **that same value**. If the student changed it while the save was travelling, the new value stays in the list and is sent next.
- **One save at a time,** so an old answer can't arrive after a newer one and replace it.
- **Tell the truth on screen:** "Saving…", "All answers saved", or "Not saved yet, no connection. Your answers are kept on this device."
- **Server side:** saving uses *insert or update* on (attempt, question), so sending the same answer twice is harmless. Retries are only safe because of this.
- **Lesson idea:** build a form that survives airplane mode. Test it by switching the network off while typing.
- **Nudge idea:** "Turn off your Wi-Fi and use your own app. What does it tell you?"

## Case 8: It worked on my database
**Fits:** Week 17 (databases), Week 21 (tests and CI).

- **Problem:** tests passed on SQLite, the small local database. The live site runs MySQL. Running the same tests on MySQL before launch found four bugs:
  1. A status word 23 letters long in a column 15 wide. SQLite ignores the length; MySQL refuses it. **Every mock exam would have failed at the last step.**
  2. Positions set to negative numbers in a column that only allows positive ones.
  3. MySQL's update count, as the app was connected, means *rows changed*, not *rows found*. Saving the same mark again returned 0, the code read that as "no such row" and added a duplicate.
  4. Imported values too long for several more columns.
- **Fix:** correct each one, and make it one command to run the suite on MySQL.
- **A harder version:** an earlier change to a live table stopped halfway. MySQL doesn't undo table changes, so step 1 (rename the old table) stayed and step 2 (create the new one) failed. For a while the table was missing. Put destructive steps last, and plan how to finish a half-run.
- **Lesson idea:** give learners a table with `VARCHAR(15)` and a 23-letter status. Run it on SQLite, then on Postgres.
- **Nudge idea:** "Name one difference between your laptop and your server."

## Case 9: One missing slash broke every test page
**Fits:** Week 15 (shipping), Week 23 (health checks), Week 28 (deployment).

- **Symptom:** right after a deploy, every test page showed an error. Everything else was fine.
- **Cause:** the copy command skipped folders named `tests`, meaning the automatic tests. It also skipped the folder of page templates that happened to be called `tests`.
- **Fix:** `--exclude="/tests"`. The slash pins the rule to the top folder.
- **How to catch it:** a smoke check that opens every page on the real data after each deploy and groups failures by cause, so many broken pages read as one line.
- **How the smoke check stays harmless:** each page is opened inside a transaction that is rolled back. Warning: a rollback undoes the *database*. It can't unsend an email or undelete a file.
- **Nudge idea:** "After your last deploy, which pages did you actually open?"

**Run: see it happen** (bash, with `rsync`)
```bash
cd "$(mktemp -d)"
mkdir -p app/tests app/views/tests
touch app/tests/unit.php app/views/tests/exam.html app/views/home.html
rsync -a --exclude="tests"  app/ loose/
rsync -a --exclude="/tests" app/ anchored/
echo "loose:";    (cd loose    && find . -type f | sort)
echo "anchored:"; (cd anchored && find . -type f | sort)
```
```text
loose:
./views/home.html
anchored:
./views/home.html
./views/tests/exam.html
```

## Case 10: The script that says "done" when it isn't
**Fits:** Week 15, Week 21, Week 28.

- **Idea:** every program ends with a number: 0 means it worked, anything else means it failed. Scripts depend on it.
- **The trap:** in `check | tail -3`, the shell reports the result of `tail`, which nearly always works. The failed check disappears.
- **Fix:** `set -euo pipefail` at the top of a script. But it applies only to *that* shell: a command sent to another machine over SSH runs in a new shell and needs its own.
- **Other habits from the deploy script:** it refuses to run if there are unsaved changes (`rsync` copies the folder, not the Git history), it lists anything it leaves out, and it has a `--dry-run`.
- **Nudge idea:** "How would you know if your script failed?"

**Run: the hidden failure**
```bash
bash -c 'false | tail -1; echo "without pipefail: $?"'
bash -c 'set -o pipefail; false | tail -1; echo "with pipefail: $?"'
```
```text
without pipefail: 0
with pipefail: 1
```

## Case 11: The disk filled up, and it wasn't photos
**Fits:** Week 4 (Git), Week 23, Week 28.

- **Symptom:** the hosting account hit its storage limit and things began to fail.
- **Cause:** the live folder was a Git checkout. Git keeps every version of every file, including large audio, and that history had grown to about 900 MB on a 2 GB account.
- **Fix:** check first that the server and the laptop matched, keep the history on GitHub and the laptop, and send the server only the files it runs.
- **A second clue:** one untouched video file failed to copy every time, at the same place. The copy tool compares size *and* time, and the time differed, so it kept trying to resend. Comparing by size alone stopped the resend. Why the transfer itself died was never proven, and the notes say so.
- **Tradeoff:** size-only comparison misses an edit that leaves a file the same length. Use it for a special case, not as a habit.
- **Lesson idea:** use `du -sh * .git | sort -h` to find what's filling a folder.
- **Nudge idea:** "What's the biggest thing in your project folder? Check."

## Case 12: Is the server down, or is it just me?
**Fits:** Week 15 (how a request travels), Week 23, Week 32.

- **Symptom:** the site and the remote login both timed out from one laptop. It looked like a total outage.
- **The test that split the list in half:** open the site on a phone using mobile data. It loaded. So the server was fine, and the problem was between that Wi-Fi and the server.
- **Cause:** the host's firewall had blocked that one internet address.
- **Workaround, then fix:** work through the phone's hotspot, then ask the host to lift the block.
- **What the error tells you:** *timed out* means no answer (often a firewall or a lost route). *Connection refused* means the machine answered and said no. *500* means you reached the app and the app failed.
- **Nudge idea:** "Timed out, refused, 500: three different doors. Which one are you at?"

## Case 13: The button was there, but nobody could see it
**Fits:** Week 9 (the DOM), Week 14 (accessibility), Week 32 (learning from mistakes).

- **Report 1:** a quiz had a "Hand in" button at the top and "Review and hand in" at the bottom. Two names for one action.
- **First fix:** call both "Submit", and hide the top one on the last question. Tests passed, the page was checked in a browser and it went live.
- **Report 2, minutes later:** the same person had only known how to finish *because of the top button*. The lower one was off the bottom of their screen. The tidy fix had removed the thing that worked.
- **Second fix:** keep the top button, and pin the bottom row to the screen. Then test at three window sizes, checking that the button is **on screen and not covered**, not merely on the page.
- **Two lessons:** ask what a thing does for people before removing it. And test the claim you care about: "it exists" and "I can see it" are different tests.
- **Nudge idea:** "Open your page on a small screen. Can you finish the task without scrolling?"

**Use: is it really visible?** (paste in the browser console; change the selector)
```js
const el = document.querySelector('button');
const r = el.getBoundingClientRect();
const inView = r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
const onTop = el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
console.log({ inView, onTop });
```

## Case 14: Borrowing another program, and a service that sometimes says no
**Fits:** Week 22 (retries), Week 29 (processes).

- **Job:** turn a script into a conversation recording, with one voice per speaker and a short pause between turns.
- **How it works:** ask a speech service for each line, make a short silence, then start `ffmpeg` as a **child process** to join the pieces. Passing the arguments as a list, not one long string, means a strange file name can't be read as a command. Ask for an error if the child fails (`check=True`), or a broken file will look like success.
- **Flaky service:** retry up to five times and wait longer each time. After the last try, *raise the error*. A retry that hides the final failure is worse than none.
- **What the simple version lacks:** random "jitter" in the wait, and a difference between "try again" errors and "this will never work" errors. Good exercise: add both.
- **Nudge idea:** "Your code retries. When does it give up, and who finds out?"

---

## Template for the next entry
```
## Case N: a title that names the surprise
**Fits:** week and topic.
- **Symptom / problem:** what a person saw.
- **How it was found:** the one test that split the list in half.
- **Cause:** one sentence, with evidence. Say if it's a guess.
- **Fix:** what changed.
- **Tradeoff:** what the fix costs.
- **Lesson idea:** build, break, fix.
- **Nudge idea:** one line.
- **Run:** a small lab, only with output you really saw.
```

## Log
- 16 Dec 2026: started with 14 cases, from work between September and December 2026.
