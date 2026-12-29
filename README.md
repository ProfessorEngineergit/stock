# Stock

A small, self-hosted inventory for the parts in my DIY corner. I keep ordering things I already have, and
forgetting what I ordered. Stock should answer one question before I check out: do I have this already?

![The mockup: search, counts and parts with their drawers](docs/mockup.jpg)

There is no app yet. What you can try today is a clickable mockup with invented data, in German for now.
The camera recognition in it is faked: every scan finds the same three things.

```bash
python3 -m http.server 8753 --directory mockup
```

Then open http://localhost:8753.

## Where it is going

Take a photo of a part or a whole drawer and tick off what was recognised. Paste a shopping cart before you
order. Know which drawer it is in, and what is still in the mail. The [plan](docs/plan.md) has the details,
and the [wish list](docs/wishes.md) shows what people ask of tools like this.

If you want something mature today, look at [Homebox](https://github.com/sysadminsmedia/homebox),
[InvenTree](https://github.com/inventree/InvenTree) or [Part-DB](https://github.com/Part-DB/Part-DB-server).

## How this is made

This is an openly vibe-coded side project. An AI assistant writes it, I say what it should do and decide
what stays. More in [how this is made](docs/how-this-is-made.md).

Ideas and bugs go into the [issues](https://github.com/ProfessorEngineergit/stock/issues). MIT licensed.
