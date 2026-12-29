# Stock

A small, self-hosted inventory for the parts in my DIY corner. I keep ordering things I already have, and
forgetting what I ordered. Stock should answer one question before I check out: do I have this already?

![Searching for a screw: the answer is yes, 14 in drawer C-01, next to a screw made of points](docs/screenshot.jpg)

It runs, and it is young. The interface is in German for now.

Type "esp32" and it answers: yes, three, in drawer A-01. A cloud of points takes the shape of the part. Type `30 M3x8`, press Enter, type the next thing: what you already have is suggested and counted up, so two ESP32 are one entry with a two. A photo is optional. You can also check a shopping list
before you order, keep track of what is still in the mail, print a QR label for every drawer. Every change
can be taken back.

## Run it

```bash
docker compose up -d
```

Or without Docker, with Node 24 or newer:

```bash
npm ci
npm start
```

Then open http://localhost:8753. The data lives in `data/` (in Docker, the `data` volume).

Stock has no login. Keep it in your home network or behind a VPN, or put an authenticating proxy in front.
The camera button needs HTTPS or localhost; choosing a photo works everywhere.

With `ANTHROPIC_API_KEY` set, Claude Haiku names the parts in your photos and compares shopping lists by
meaning. Those photos and your part names are then sent to Anthropic, and it costs a little. Without a key
you type the names yourself and the check compares words. The recognition has been tested against a
stand-in only, not yet with real photos.

## Where it is going

The [plan](docs/plan.md) has the details, and the [wish list](docs/wishes.md) shows what people ask of
tools like this.

If you want something mature today, look at [Homebox](https://github.com/sysadminsmedia/homebox),
[InvenTree](https://github.com/inventree/InvenTree) or [Part-DB](https://github.com/Part-DB/Part-DB-server).

## How this is made

This is an openly vibe-coded side project. An AI assistant writes it, I say what it should do and decide
what stays. More in [how this is made](docs/how-this-is-made.md).

Ideas and bugs go into the [issues](https://github.com/ProfessorEngineergit/stock/issues). MIT licensed.
