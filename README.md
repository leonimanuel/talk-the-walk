# talk-the-walk

Go for a walk, talk to Claude about your work, come home to drafted job application answers.

Finding jobs is the easy part now. Then every form asks you to "describe a time when", and you stare at the box. Most people can tell that story fine out loud. So tell it out loud.

You give Claude the job links. It reads the application questions and keeps them to itself. Then you walk, and it asks about your work like a curious friend, and it doesn't let you get away with a vague answer:

> **You:** I don't know, I just like building stuff for people.
>
> **Claude:** Who was the last person you built something for?
>
> **You:** This woman on the translation team. She wanted an export button.
>
> **Claude:** That sounds easy to just say yes to. What made you hesitate?

(Made-up example. Yours will be better.)

When you say "I'm done", it writes up the answers from what you said. Anything you didn't cover stays blank and waits for the next walk.

## Install

**On your phone or claude.ai:** download [walk.zip](https://github.com/leonimanuel/talk-the-walk/releases/latest/download/walk.zip) and upload it at [claude.ai/customize/skills/yours](https://claude.ai/customize/skills/yours).

**In Claude Code:**

```
/plugin marketplace add leonimanuel/talk-the-walk
/plugin install talk-the-walk@talk-the-walk
```

## Use

1. Before you leave, type "let's walk" and paste a few job links. If Claude can't open one, paste its questions instead.
2. Switch to voice, put your headphones in, go outside.
3. Say "I'm done" when you're done.

It also gives you a list of the stories you told. Keep it, and paste it in next time.

## What it won't do

- Make things up. If you didn't say it, it isn't in the answer.
- Write an answer when the form says not to use AI. It tells you which ones are yours.
- Submit anything. You press the button.

## The form reader

One script does the boring part, and it works without Claude (Node 18+, no dependencies):

```
node skills/walk/scripts/form-questions.mjs https://jobs.ashbyhq.com/<company>/<job-id>
```

It prints the written questions, the optional cover letter and any rule about using AI, as JSON. It reads Greenhouse, Ashby and Lever. LinkedIn and Amazon want a login, so for those you paste.

## Status

Brand new (New Year's Eve 2026). The form reader works on real postings. The voice part hasn't had a long walk yet, so do a short one first, and check whether your phone keeps the conversation going with the screen locked.

MIT
